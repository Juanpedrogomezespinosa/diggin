import { BANCOS, PADS_POR_BANCO } from '@/lib/pads/formato';
import {
  BPM_SECUENCIADOR,
  CUANTIZACION_POR_DEFECTO,
  DESPLAZAMIENTO_MAXIMO,
  LARGOS_PATRON,
  REJILLAS_CUANTIZACION,
  PASOS_MAXIMOS,
  SWING_SECUENCIADOR,
  DURACION_MINIMA,
  NOTAS_MAXIMAS,
  TONO_NOTA,
  VELOCIDAD_POR_DEFECTO,
  crearConfiguracionSecuenciador,
  crearId,
  CLIPS_MAXIMOS,
  PASOS_PLAYLIST,
  PISTAS_PLAYLIST,
  crearPistas,
  MODOS_SECUENCIADOR,
  type Clip,
  type ConfiguracionSecuenciador,
  type Cuantizacion,
  type Nota,
  type Patron,
} from '@/lib/secuenciador/formato';

// Valida el secuenciador de un proyecto. Los proyectos de antes se abren con él vacío.

type Objeto = Record<string, unknown>;

const esObjeto = (valor: unknown): valor is Objeto =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor);

const limitar = (valor: unknown, minimo: number, maximo: number, porDefecto: number): number =>
  typeof valor === 'number' && Number.isFinite(valor)
    ? Math.min(maximo, Math.max(minimo, valor))
    : porDefecto;

const validarCuantizacion = (valor: unknown): Cuantizacion => {
  if (!esObjeto(valor)) return CUANTIZACION_POR_DEFECTO;
  return {
    rejilla:
      REJILLAS_CUANTIZACION.find((rejilla) => rejilla.id === valor['rejilla'])?.id ??
      CUANTIZACION_POR_DEFECTO.rejilla,
    fuerza: limitar(valor['fuerza'], 0, 1, 1),
  };
};

const validarNota = (valor: unknown): Nota | null => {
  if (!esObjeto(valor)) return null;
  const fila = valor['fila'];
  const inicio = valor['inicio'];
  if (
    typeof fila !== 'number' ||
    !Number.isInteger(fila) ||
    fila < 0 ||
    fila >= PADS_POR_BANCO ||
    typeof inicio !== 'number' ||
    !Number.isFinite(inicio)
  )
    return null;
  return {
    id: typeof valor['id'] === 'string' && valor['id'] !== '' ? valor['id'] : crearId(),
    fila,
    inicio: limitar(inicio, -DESPLAZAMIENTO_MAXIMO, PASOS_MAXIMOS - DURACION_MINIMA, 0),
    duracion: limitar(valor['duracion'], DURACION_MINIMA, PASOS_MAXIMOS, 1),
    tono: Math.round(limitar(valor['tono'], TONO_NOTA.minimo, TONO_NOTA.maximo, 0)),
    velocidad: Math.round(limitar(valor['velocidad'], 1, 127, VELOCIDAD_POR_DEFECTO)),
    probabilidad: Math.round(limitar(valor['probabilidad'], 1, 100, 100)),
    ratchet: Math.round(limitar(valor['ratchet'], 1, 8, 1)),
    paneo: limitar(valor['paneo'], -1, 1, 0),
    brillo: limitar(valor['brillo'], 0, 1, 1),
  };
};

/** Patrones de antes de las notas: una tabla de 16 filas × 64 pasos con velocidades. */
const notasDeTabla = (pasos: unknown, desplazamientos: unknown): Nota[] => {
  const filas = Array.isArray(pasos) ? (pasos as unknown[]) : [];
  const filasDesplazamiento = Array.isArray(desplazamientos) ? (desplazamientos as unknown[]) : [];
  const notas: Nota[] = [];
  filas.slice(0, PADS_POR_BANCO).forEach((crudos, fila) => {
    if (!Array.isArray(crudos)) return;
    const desplazamientosFila = Array.isArray(filasDesplazamiento[fila])
      ? (filasDesplazamiento[fila] as unknown[])
      : [];
    (crudos as unknown[]).slice(0, PASOS_MAXIMOS).forEach((velocidad, paso) => {
      const v = Math.round(limitar(velocidad, 0, 127, 0));
      if (v <= 0) return;
      const desplazamiento = limitar(
        desplazamientosFila[paso],
        -DESPLAZAMIENTO_MAXIMO,
        DESPLAZAMIENTO_MAXIMO,
        0,
      );
      notas.push({
        id: crearId(),
        fila,
        inicio: paso + desplazamiento,
        duracion: 1,
        tono: 0,
        velocidad: v,
        probabilidad: 100,
        ratchet: 1,
        paneo: 0,
        brillo: 1,
      });
    });
  });
  return notas;
};

const validarPatron = (valor: unknown): Patron | null => {
  if (!esObjeto(valor)) return null;
  const banco = valor['banco'];
  if (typeof banco !== 'number' || !Number.isInteger(banco) || banco < 0 || banco >= BANCOS.length)
    return null;
  const notas = Array.isArray(valor['notas'])
    ? (valor['notas'] as unknown[]).map(validarNota).filter((nota): nota is Nota => nota !== null)
    : notasDeTabla(valor['pasos'], valor['desplazamientos']);
  return {
    id: typeof valor['id'] === 'string' && valor['id'] !== '' ? valor['id'] : crearId(),
    nombre: typeof valor['nombre'] === 'string' ? valor['nombre'] : 'Patrón',
    banco,
    largo: LARGOS_PATRON.find((largo) => largo === valor['largo']) ?? 16,
    notas: notas.slice(0, NOTAS_MAXIMAS),
  };
};

/**
 * Clips de la playlist. Los proyectos de antes tenían escenas encadenadas (`cancion`): cada
 * bloque pasa a ser un clip por grupo, en la pista de su grupo.
 */
const validarClips = (valor: Record<string, unknown>, patrones: readonly Patron[]): Clip[] => {
  const largoDe = new Map(patrones.map((patron) => [patron.id, patron.largo]));
  if (Array.isArray(valor['clips']))
    return (valor['clips'] as unknown[])
      .map((crudo): Clip | null => {
        if (!esObjeto(crudo)) return null;
        const patron = crudo['patron'];
        if (typeof patron !== 'string' || !largoDe.has(patron)) return null;
        return {
          id: typeof crudo['id'] === 'string' && crudo['id'] !== '' ? crudo['id'] : crearId(),
          patron,
          pista: Math.round(limitar(crudo['pista'], 0, PISTAS_PLAYLIST - 1, 0)),
          inicio: Math.round(limitar(crudo['inicio'], 0, PASOS_PLAYLIST - 1, 0)),
          largo: Math.round(limitar(crudo['largo'], 1, PASOS_PLAYLIST, largoDe.get(patron) ?? 16)),
          desfase: Math.round(limitar(crudo['desfase'], 0, PASOS_MAXIMOS - 1, 0)),
          silenciado: crudo['silenciado'] === true,
        };
      })
      .filter((clip): clip is Clip => clip !== null)
      .slice(0, CLIPS_MAXIMOS);
  // Conversión de la canción por escenas
  const escenas = new Map<string, unknown[]>();
  for (const crudo of Array.isArray(valor['escenas']) ? (valor['escenas'] as unknown[]) : [])
    if (esObjeto(crudo) && typeof crudo['id'] === 'string' && Array.isArray(crudo['patrones']))
      escenas.set(crudo['id'], crudo['patrones'] as unknown[]);
  const clips: Clip[] = [];
  let inicio = 0;
  for (const crudo of Array.isArray(valor['cancion']) ? (valor['cancion'] as unknown[]) : []) {
    if (!esObjeto(crudo)) continue;
    const lista = escenas.get(String(crudo['escena']));
    if (lista === undefined) continue;
    const ids = BANCOS.map((_, banco) => lista[banco]).map((id) =>
      typeof id === 'string' && largoDe.has(id) ? id : null,
    );
    const vuelta = Math.max(16, ...ids.map((id) => (id === null ? 0 : (largoDe.get(id) ?? 0))));
    const largo = vuelta * Math.round(limitar(crudo['repeticiones'], 1, 16, 1));
    ids.forEach((id, banco) => {
      if (id !== null)
        clips.push({
          id: crearId(),
          patron: id,
          pista: banco,
          inicio,
          largo,
          desfase: 0,
          silenciado: false,
        });
    });
    inicio += largo;
  }
  return clips.slice(0, CLIPS_MAXIMOS);
};

export const validarSecuenciador = (valor: unknown): ConfiguracionSecuenciador => {
  const base = crearConfiguracionSecuenciador();
  if (!esObjeto(valor)) return base;
  const patrones = (Array.isArray(valor['patrones']) ? (valor['patrones'] as unknown[]) : [])
    .map(validarPatron)
    .filter((patron): patron is Patron => patron !== null);
  const ids = new Set(patrones.map((patron) => patron.id));
  const activos = Array.isArray(valor['activos']) ? (valor['activos'] as unknown[]) : [];
  const clips = validarClips(valor, patrones);
  const silenciados = Array.isArray(valor['silenciados'])
    ? (valor['silenciados'] as unknown[])
    : [];
  return {
    bpm:
      valor['bpm'] === null || valor['bpm'] === undefined
        ? null
        : limitar(valor['bpm'], BPM_SECUENCIADOR.minimo, BPM_SECUENCIADOR.maximo, 90),
    swing: limitar(valor['swing'], SWING_SECUENCIADOR.minimo, SWING_SECUENCIADOR.maximo, 0.5),
    patrones,
    activos: BANCOS.map((_, banco) => {
      const id = activos[banco];
      return typeof id === 'string' && ids.has(id) ? id : null;
    }),
    silenciados: BANCOS.map((_, banco) => {
      const fila = Array.isArray(silenciados[banco]) ? (silenciados[banco] as unknown[]) : [];
      return Array.from({ length: PADS_POR_BANCO }, (_, pad) => fila[pad] === true);
    }),
    cuantizacion: validarCuantizacion(valor['cuantizacion']),
    clips,
    pistas: crearPistas().map((pista, indice) => {
      const crudo = Array.isArray(valor['pistas']) ? (valor['pistas'] as unknown[])[indice] : null;
      if (!esObjeto(crudo)) return pista;
      return {
        nombre:
          typeof crudo['nombre'] === 'string' && crudo['nombre'].trim() !== ''
            ? crudo['nombre'].slice(0, 30)
            : pista.nombre,
        silenciada: crudo['silenciada'] === true,
      };
    }),
    modo: MODOS_SECUENCIADOR.find((modo) => modo === valor['modo']) ?? 'patron',
  };
};
