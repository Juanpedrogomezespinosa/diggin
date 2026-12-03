import { audiosDeEdicion, type ProyectoEdicion } from '@/lib/editor/formato';
import { validarEdicion } from '@/lib/editor/validar';
import {
  ALMACEN_AUDIOS,
  ALMACEN_EDICIONES,
  abrirBase,
  completar,
  esperar,
} from '@/lib/proyecto/almacen';

// Ediciones del editor en la misma base de IndexedDB que el sampler. Sus audios (el
// original y las grabaciones) van al mismo almacén de audios, cada uno con su id.

type RegistroEdicion = {
  id: string;
  edicion: ProyectoEdicion;
  /** Duración del audio tal como quedó, para la lista (sin tener que reconstruirlo). */
  duracionSegundos: number;
};

export type ResumenEdicion = {
  id: string;
  nombre: string;
  nombreOriginal: string;
  duracionSegundos: number;
  operaciones: number;
  modificadoEn: string;
};

const esRegistro = (
  valor: unknown,
): valor is { id: string; edicion: unknown; duracionSegundos?: unknown } =>
  typeof valor === 'object' &&
  valor !== null &&
  typeof (valor as { id?: unknown }).id === 'string' &&
  'edicion' in valor;

export const guardarEdicion = async (
  id: string,
  edicion: ProyectoEdicion,
  duracionSegundos: number,
): Promise<void> => {
  const base = await abrirBase();
  const transaccion = base.transaction(ALMACEN_EDICIONES, 'readwrite');
  const registro: RegistroEdicion = { id, edicion, duracionSegundos };
  transaccion.objectStore(ALMACEN_EDICIONES).put(registro);
  await completar(transaccion);
};

export const listarEdiciones = async (): Promise<ResumenEdicion[]> => {
  const base = await abrirBase();
  const registros = await esperar(
    base.transaction(ALMACEN_EDICIONES).objectStore(ALMACEN_EDICIONES).getAll(),
  );
  const resumenes: ResumenEdicion[] = [];
  for (const registro of registros as unknown[]) {
    if (!esRegistro(registro)) continue;
    const validada = validarEdicion(registro.edicion);
    if (validada === null) continue;
    const { edicion } = validada;
    resumenes.push({
      id: registro.id,
      nombre: edicion.nombre,
      nombreOriginal: edicion.nombreOriginal,
      duracionSegundos:
        typeof registro.duracionSegundos === 'number' ? registro.duracionSegundos : 0,
      operaciones: edicion.posicion,
      modificadoEn: edicion.modificadoEn,
    });
  }
  return resumenes.sort((a, b) => b.modificadoEn.localeCompare(a.modificadoEn));
};

export type EdicionGuardada = {
  edicion: ProyectoEdicion;
  /** Audios por id: el original y las grabaciones que sigan en el historial. */
  archivos: Map<string, Blob>;
  avisos: string[];
};

/** null si no existe, está dañada o falta el audio original. */
export const leerEdicion = async (id: string): Promise<EdicionGuardada | null> => {
  const base = await abrirBase();
  const registro: unknown = await esperar(
    base.transaction(ALMACEN_EDICIONES).objectStore(ALMACEN_EDICIONES).get(id),
  );
  if (!esRegistro(registro)) return null;
  const validada = validarEdicion(registro.edicion);
  if (validada === null) return null;
  const { avisos } = validada;
  let { edicion } = validada;

  const almacen = base.transaction(ALMACEN_AUDIOS).objectStore(ALMACEN_AUDIOS);
  const archivos = new Map<string, Blob>();
  await Promise.all(
    audiosDeEdicion(edicion).map(async (idAudio) => {
      const archivo: unknown = await esperar(almacen.get(idAudio));
      if (archivo instanceof Blob) archivos.set(idAudio, archivo);
    }),
  );
  if (!archivos.has(edicion.idAudio)) return null;

  // Si falta una grabación, el historial se corta justo antes de ella
  const rota = edicion.operaciones.findIndex(
    (operacion) => operacion.tipo === 'grabar' && !archivos.has(operacion.idAudio),
  );
  if (rota !== -1) {
    edicion = {
      ...edicion,
      operaciones: edicion.operaciones.slice(0, rota),
      posicion: Math.min(edicion.posicion, rota),
    };
    avisos.push('Faltaba una grabación: el historial se ha cortado justo antes de ella.');
  }
  return { edicion, archivos, avisos };
};

/** Cambia solo el nombre, sin tocar la fecha (para que la lista no se reordene). */
export const renombrarEdicionGuardada = async (id: string, nombre: string): Promise<void> => {
  const base = await abrirBase();
  const transaccion = base.transaction(ALMACEN_EDICIONES, 'readwrite');
  const almacen = transaccion.objectStore(ALMACEN_EDICIONES);
  const registro: unknown = await esperar(almacen.get(id));
  if (!esRegistro(registro) || typeof registro.edicion !== 'object' || registro.edicion === null) {
    return;
  }
  almacen.put({ ...registro, edicion: { ...registro.edicion, nombre } });
  await completar(transaccion);
};

/** Borra una edición y todos sus audios. */
export const eliminarEdicion = async (id: string): Promise<void> => {
  const base = await abrirBase();
  const registro: unknown = await esperar(
    base.transaction(ALMACEN_EDICIONES).objectStore(ALMACEN_EDICIONES).get(id),
  );
  const validada = esRegistro(registro) ? validarEdicion(registro.edicion) : null;
  const transaccion = base.transaction([ALMACEN_EDICIONES, ALMACEN_AUDIOS], 'readwrite');
  transaccion.objectStore(ALMACEN_EDICIONES).delete(id);
  if (validada !== null) {
    for (const idAudio of audiosDeEdicion(validada.edicion)) {
      transaccion.objectStore(ALMACEN_AUDIOS).delete(idAudio);
    }
  }
  await completar(transaccion);
};

/**
 * Borra grabaciones que ya no usa ninguna operación (se grabó y luego se deshizo y se
 * hizo otra cosa). El original no se toca.
 */
export const borrarAudiosHuerfanos = async (ids: readonly string[]): Promise<void> => {
  if (ids.length === 0) return;
  const base = await abrirBase();
  const transaccion = base.transaction(ALMACEN_AUDIOS, 'readwrite');
  for (const idAudio of ids) transaccion.objectStore(ALMACEN_AUDIOS).delete(idAudio);
  await completar(transaccion);
};
