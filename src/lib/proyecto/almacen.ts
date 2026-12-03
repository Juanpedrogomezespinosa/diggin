import type { Proyecto } from '@/lib/proyecto/formato';
import { validarProyecto } from '@/lib/proyecto/validar';

// Proyectos del sampler guardados en IndexedDB, con sus audios. localStorage no sirve
// aquí: admite unos 5 MB de texto y un solo audio de Gemini ya ocupa varios MB.

const NOMBRE_BASE = 'diggin-sampler';
const VERSION_BASE = 1;
const ALMACEN_PROYECTOS = 'proyectos';
const ALMACEN_AUDIOS = 'audios';

/** Registro de un proyecto. El id es del almacén, no del formato .diggin. */
type RegistroProyecto = { id: string; proyecto: Proyecto };

/** Lo que muestra la lista de proyectos, sin cargar los audios. */
export type ResumenProyecto = {
  id: string;
  nombre: string;
  nombreAudio: string | null;
  duracionSegundos: number;
  cortes: number;
  bpm: number;
  modificadoEn: string;
  /** Entrada del historial de la que salió, para no duplicar el proyecto al reabrirla. */
  idHistorial: string | null;
};

export type ProyectoGuardado = {
  proyecto: Proyecto;
  archivos: Map<string, Blob>;
  avisos: string[];
};

let conexion: Promise<IDBDatabase> | null = null;

const abrirBase = (): Promise<IDBDatabase> => {
  conexion ??= new Promise((resolver, rechazar) => {
    const peticion = indexedDB.open(NOMBRE_BASE, VERSION_BASE);
    peticion.onupgradeneeded = () => {
      const base = peticion.result;
      if (!base.objectStoreNames.contains(ALMACEN_PROYECTOS)) {
        base.createObjectStore(ALMACEN_PROYECTOS, { keyPath: 'id' });
      }
      if (!base.objectStoreNames.contains(ALMACEN_AUDIOS)) base.createObjectStore(ALMACEN_AUDIOS);
    };
    peticion.onsuccess = () => resolver(peticion.result);
    peticion.onerror = () => {
      conexion = null;
      rechazar(peticion.error ?? new Error('No se ha podido abrir IndexedDB'));
    };
  });
  return conexion;
};

/** Convierte una petición de IndexedDB en promesa. */
const esperar = <T>(peticion: IDBRequest<T>): Promise<T> =>
  new Promise((resolver, rechazar) => {
    peticion.onsuccess = () => resolver(peticion.result);
    peticion.onerror = () => rechazar(peticion.error ?? new Error('Error de IndexedDB'));
  });

/** Espera a que una transacción termine de escribir. */
const completar = (transaccion: IDBTransaction): Promise<void> =>
  new Promise((resolver, rechazar) => {
    transaccion.oncomplete = () => resolver();
    transaccion.onerror = () => rechazar(transaccion.error ?? new Error('Error de IndexedDB'));
    transaccion.onabort = () => rechazar(transaccion.error ?? new Error('Escritura cancelada'));
  });

/**
 * Pide al navegador que no borre estos datos aunque falte espacio (Safari borra los
 * de webs que no visitas en semanas). Si no lo concede, todo funciona igual.
 */
export const pedirPersistencia = async (): Promise<void> => {
  try {
    if ((await navigator.storage?.persisted?.()) === false) await navigator.storage.persist();
  } catch {
    // Sin la API de almacenamiento, se sigue igual
  }
};

/** Guarda o actualiza un proyecto (sin sus audios). */
export const guardarProyecto = async (id: string, proyecto: Proyecto): Promise<void> => {
  const base = await abrirBase();
  const transaccion = base.transaction(ALMACEN_PROYECTOS, 'readwrite');
  const registro: RegistroProyecto = { id, proyecto };
  transaccion.objectStore(ALMACEN_PROYECTOS).put(registro);
  await completar(transaccion);
};

/**
 * Cambia el nombre de un proyecto guardado que no está abierto. Se toca solo el nombre,
 * sobre el registro tal cual, para no alterar nada más de lo guardado. No cambia la fecha
 * de modificación: así la lista no se reordena bajo el cursor.
 */
export const renombrarProyectoGuardado = async (id: string, nombre: string): Promise<void> => {
  const base = await abrirBase();
  const transaccion = base.transaction(ALMACEN_PROYECTOS, 'readwrite');
  const almacen = transaccion.objectStore(ALMACEN_PROYECTOS);
  const registro: unknown = await esperar(almacen.get(id));
  if (
    !esRegistro(registro) ||
    typeof registro.proyecto !== 'object' ||
    registro.proyecto === null
  ) {
    return;
  }
  almacen.put({ ...registro, proyecto: { ...registro.proyecto, nombre } });
  await completar(transaccion);
};

/** Guarda el archivo original de un audio. Solo hace falta una vez por audio. */
export const guardarAudio = async (idAudio: string, archivo: Blob): Promise<void> => {
  const base = await abrirBase();
  const transaccion = base.transaction(ALMACEN_AUDIOS, 'readwrite');
  transaccion.objectStore(ALMACEN_AUDIOS).put(archivo, idAudio);
  await completar(transaccion);
};

const esRegistro = (valor: unknown): valor is { id: string; proyecto: unknown } =>
  typeof valor === 'object' &&
  valor !== null &&
  typeof (valor as { id?: unknown }).id === 'string' &&
  'proyecto' in valor;

/** Lista de proyectos guardados, del más reciente al más antiguo. */
export const listarProyectos = async (): Promise<ResumenProyecto[]> => {
  const base = await abrirBase();
  const registros = await esperar(
    base.transaction(ALMACEN_PROYECTOS).objectStore(ALMACEN_PROYECTOS).getAll(),
  );
  const resumenes: ResumenProyecto[] = [];
  for (const registro of registros as unknown[]) {
    if (!esRegistro(registro)) continue;
    const validado = validarProyecto(registro.proyecto);
    if (!validado.valido) continue;
    const { proyecto } = validado;
    const audio = proyecto.audios[0];
    resumenes.push({
      id: registro.id,
      nombre: proyecto.nombre,
      nombreAudio: audio?.nombreOriginal ?? null,
      duracionSegundos: audio?.duracionSegundos ?? 0,
      cortes: proyecto.cortes.length,
      bpm: proyecto.tempo.bpm,
      modificadoEn: proyecto.modificadoEn,
      idHistorial: proyecto.diggin?.idHistorial ?? null,
    });
  }
  return resumenes.sort((a, b) => b.modificadoEn.localeCompare(a.modificadoEn));
};

/**
 * Lee un proyecto con sus audios. Si falta algún audio, sus cortes se descartan y se avisa.
 * null si el proyecto no existe o está dañado.
 */
export const leerProyecto = async (id: string): Promise<ProyectoGuardado | null> => {
  const base = await abrirBase();
  const registro: unknown = await esperar(
    base.transaction(ALMACEN_PROYECTOS).objectStore(ALMACEN_PROYECTOS).get(id),
  );
  if (!esRegistro(registro)) return null;
  const validado = validarProyecto(registro.proyecto);
  if (!validado.valido) return null;
  const { proyecto, avisos } = validado;

  const almacenAudios = base.transaction(ALMACEN_AUDIOS).objectStore(ALMACEN_AUDIOS);
  const leidos = await Promise.all(
    proyecto.audios.map(async (audio) => {
      const archivo: unknown = await esperar(almacenAudios.get(audio.id));
      return [audio.id, archivo instanceof Blob ? archivo : null] as const;
    }),
  );
  const archivos = new Map<string, Blob>();
  for (const [idAudio, archivo] of leidos) if (archivo !== null) archivos.set(idAudio, archivo);

  const faltan = proyecto.audios.filter((audio) => !archivos.has(audio.id));
  if (faltan.length === 0) return { proyecto, archivos, avisos };
  const idsFaltan = new Set(faltan.map((audio) => audio.id));
  return {
    proyecto: {
      ...proyecto,
      audios: proyecto.audios.filter((audio) => !idsFaltan.has(audio.id)),
      cortes: proyecto.cortes.filter((corte) => !idsFaltan.has(corte.audio)),
    },
    archivos,
    avisos: [...avisos, `Faltan ${faltan.length} audios del proyecto: se han quitado sus cortes.`],
  };
};

/** Borra un proyecto y sus audios. */
export const eliminarProyecto = async (id: string): Promise<void> => {
  const base = await abrirBase();
  const registro: unknown = await esperar(
    base.transaction(ALMACEN_PROYECTOS).objectStore(ALMACEN_PROYECTOS).get(id),
  );
  const idsAudios =
    esRegistro(registro) && typeof registro.proyecto === 'object' && registro.proyecto !== null
      ? ((registro.proyecto as { audios?: unknown }).audios ?? [])
      : [];
  const transaccion = base.transaction([ALMACEN_PROYECTOS, ALMACEN_AUDIOS], 'readwrite');
  transaccion.objectStore(ALMACEN_PROYECTOS).delete(id);
  if (Array.isArray(idsAudios)) {
    for (const audio of idsAudios as unknown[]) {
      const idAudio = (audio as { id?: unknown } | null)?.id;
      if (typeof idAudio === 'string') transaccion.objectStore(ALMACEN_AUDIOS).delete(idAudio);
    }
  }
  await completar(transaccion);
};
