import { TONO_INSTRUMENTO, type CanalInstrumento } from '@/lib/instrumentos/formato';
import { BANCOS, PADS_POR_BANCO } from '@/lib/pads/formato';

// Secuenciador (/secuenciador), mezcla de FL Studio y Maschine: cada banco de pads es un
// grupo con sus patrones; el patrón activo de cada grupo suena a la vez que los de los
// demás. Un patrón es una lista de notas: el Channel Rack y el piano roll son dos vistas
// de la misma lista. Una nota puede caer fuera de la rejilla y durar lo que quiera.

/** Pasos que puede tener un patrón (en semicorcheas). */
export const LARGOS_PATRON = [16, 32, 64] as const;
export type LargoPatron = (typeof LARGOS_PATRON)[number];
/** Lo más largo que puede ser un patrón, en pasos. Acortarlo no borra las notas de fuera. */
export const PASOS_MAXIMOS = 64;
/** Notas como mucho en un patrón. */
export const NOTAS_MAXIMAS = 4096;
/** Tono de una nota respecto al del pad, en semitonos. */
export const TONO_NOTA = { minimo: -24, maximo: 24 } as const;
/** Lo más corta que puede ser una nota, en pasos. */
export const DURACION_MINIMA = 0.05;
export const PASOS_POR_PULSO = 4;

export const VELOCIDAD_POR_DEFECTO = 100;
export const BPM_SECUENCIADOR = { minimo: 40, maximo: 240 } as const;
export const SWING_SECUENCIADOR = { minimo: 0.5, maximo: 0.75 } as const;

/**
 * Rejillas de cuantización, en pasos (semicorcheas). "libre" no cuantiza: el golpe se
 * queda donde cayó (con su desplazamiento dentro del paso).
 */
export const REJILLAS_CUANTIZACION = [
  { id: 'libre', texto: 'Sin cuantizar', pasos: 0 },
  { id: '1/4', texto: '1/4', pasos: 4 },
  { id: '1/8', texto: '1/8', pasos: 2 },
  { id: '1/8T', texto: '1/8T', pasos: 4 / 3 },
  { id: '1/16', texto: '1/16', pasos: 1 },
  { id: '1/16T', texto: '1/16T', pasos: 2 / 3 },
  { id: '1/32', texto: '1/32', pasos: 0.5 },
] as const;
export type IdRejilla = (typeof REJILLAS_CUANTIZACION)[number]['id'];

export type Cuantizacion = {
  rejilla: IdRejilla;
  /** De 0 a 1: cuánto se acerca el golpe a la rejilla (1 = del todo, como en una MPC). */
  fuerza: number;
};

export const CUANTIZACION_POR_DEFECTO: Cuantizacion = { rejilla: '1/16', fuerza: 1 };

/** Lo más lejos que puede caer una nota de su paso, en fracción de paso. */
export const DESPLAZAMIENTO_MAXIMO = 0.5;

/**
 * Cuantiza una posición (en pasos, con decimales) y la reparte en paso entero y
 * desplazamiento (-0,5 a 0,5 del paso).
 */
export const cuantizarPosicion = (
  posicion: number,
  { rejilla, fuerza }: Cuantizacion,
): { paso: number; desplazamiento: number } => {
  const pasos = REJILLAS_CUANTIZACION.find((r) => r.id === rejilla)?.pasos ?? 0;
  const destino = pasos > 0 ? Math.round(posicion / pasos) * pasos : posicion;
  const final = posicion + (destino - posicion) * Math.min(1, Math.max(0, fuerza));
  const paso = Math.round(final);
  const desplazamiento = Math.round((final - paso) * 1000) / 1000;
  return { paso, desplazamiento };
};

export type Nota = {
  id: string;
  /** Pad del grupo (0 a 15). En las notas de un canal de instrumento, -1. */
  fila: number;
  /** Canal de instrumento al que pertenece (su id), o null si es de un pad. */
  canal: string | null;
  /** Dónde empieza, en pasos (semicorcheas) con decimales: puede caer fuera de la rejilla. */
  inicio: number;
  /** Cuánto dura, en pasos. En "Una vez" el pad suena entero igualmente. */
  duracion: number;
  /**
   * Semitonos sobre el tono del pad (piano roll y modo teclado). En un instrumento, sobre
   * el Do central.
   */
  tono: number;
  /** 1 a 127. */
  velocidad: number;
  /** De 1 a 100: probabilidad de que suene en cada vuelta (100 = siempre). */
  probabilidad: number;
  /** Golpes repetidos dentro de la nota (1 = uno solo; 2 a 8 = redoble, como los ratchets). */
  ratchet: number;
  /** Paneo de la nota, sumado al del pad: de -1 (izquierda) a 1 (derecha). */
  paneo: number;
  /** De 0 a 1: filtro paso bajo de la nota (1 = abierto, sin filtro). */
  brillo: number;
};

/** Lo que hace falta para crear una nota: los parámetros extra tienen valor por defecto. */
export type DatosNota = Omit<
  Nota,
  'id' | 'canal' | 'probabilidad' | 'ratchet' | 'paneo' | 'brillo'
> &
  Partial<Pick<Nota, 'canal' | 'probabilidad' | 'ratchet' | 'paneo' | 'brillo'>>;

/**
 * Una fila del Channel Rack: un pad del grupo (su índice) o un canal de instrumento (su id).
 * El rack, el piano roll y las herramientas trabajan sobre filas.
 */
export type Fila = number | string;

export const esDeFila = (nota: Nota, fila: Fila): boolean =>
  typeof fila === 'string' ? nota.canal === fila : nota.canal === null && nota.fila === fila;

/** Los campos de una nota nueva que dicen a qué fila pertenece. */
export const datosDeFila = (fila: Fila): { fila: number; canal: string | null } =>
  typeof fila === 'string' ? { fila: -1, canal: fila } : { fila, canal: null };

/** Fila a la que pertenece una nota. */
export const filaDeNota = (nota: Nota): Fila => nota.canal ?? nota.fila;

/** Hasta dónde llega el tono de una nota: los pads ±2 octavas; los instrumentos, Do0 a Do8. */
export const limitesTono = (fila: Fila): { minimo: number; maximo: number } =>
  typeof fila === 'string' ? TONO_INSTRUMENTO : TONO_NOTA;

/** Parámetros de cada nota que se editan en el carril de abajo del rack y del piano roll. */
export const PARAMETROS_NOTA = [
  { id: 'velocidad', nombre: 'Velocidad', minimo: 1, maximo: 127, porDefecto: 100, bipolar: false },
  {
    id: 'probabilidad',
    nombre: 'Probabilidad',
    minimo: 1,
    maximo: 100,
    porDefecto: 100,
    bipolar: false,
  },
  { id: 'ratchet', nombre: 'Ratchet', minimo: 1, maximo: 8, porDefecto: 1, bipolar: false },
  { id: 'paneo', nombre: 'Paneo', minimo: -1, maximo: 1, porDefecto: 0, bipolar: true },
  { id: 'brillo', nombre: 'Filtro', minimo: 0, maximo: 1, porDefecto: 1, bipolar: false },
] as const;
export type IdParametroNota = (typeof PARAMETROS_NOTA)[number]['id'];

/** El valor de un parámetro como texto, para los títulos. */
export const textoParametro = (id: IdParametroNota, valor: number): string => {
  switch (id) {
    case 'velocidad':
      return `velocidad ${Math.round(valor)}`;
    case 'probabilidad':
      return `${Math.round(valor)} % de las veces`;
    case 'ratchet':
      return valor <= 1 ? 'sin ratchet' : `ratchet ×${Math.round(valor)}`;
    case 'paneo':
      return Math.abs(valor) < 0.01
        ? 'paneo al centro'
        : `paneo ${Math.round(Math.abs(valor) * 100)} % ${valor < 0 ? 'izq.' : 'der.'}`;
    case 'brillo':
      return valor >= 0.999 ? 'filtro abierto' : `filtro ${Math.round(valor * 100)} %`;
  }
};

/** Valor de un parámetro en fracción de su rango (0 abajo, 1 arriba): para dibujar las barras. */
export const fraccionParametro = (id: IdParametroNota, valor: number): number => {
  const p = PARAMETROS_NOTA.find((candidato) => candidato.id === id);
  if (p === undefined) return 0;
  return (valor - p.minimo) / (p.maximo - p.minimo);
};

/** Al revés: de una altura (0 a 1) al valor del parámetro, ya ajustado. */
export const parametroDeFraccion = (id: IdParametroNota, fraccion: number): number => {
  const p = PARAMETROS_NOTA.find((candidato) => candidato.id === id);
  if (p === undefined) return 0;
  const f = Math.min(1, Math.max(0, fraccion));
  return limitarParametro(id, p.minimo + f * (p.maximo - p.minimo));
};

/** Un parámetro con su valor ajustado a su rango (el ratchet y la velocidad, enteros). */
export const limitarParametro = (id: IdParametroNota, valor: number): number => {
  const parametro = PARAMETROS_NOTA.find((p) => p.id === id);
  if (parametro === undefined || !Number.isFinite(valor)) return 0;
  const limitado = Math.min(parametro.maximo, Math.max(parametro.minimo, valor));
  return id === 'paneo' || id === 'brillo'
    ? Math.round(limitado * 100) / 100
    : Math.round(limitado);
};

export type Patron = {
  id: string;
  nombre: string;
  /** Grupo (banco de pads) al que pertenece. */
  banco: number;
  largo: LargoPatron;
  notas: Nota[];
};

export type ConfiguracionSecuenciador = {
  /** null = el tempo del proyecto. */
  bpm: number | null;
  /** 0,5 = recto; 0,75 = swing máximo. */
  swing: number;
  patrones: Patron[];
  /** Patrón que suena en cada grupo (id), o null. */
  activos: (string | null)[];
  /** Pads silenciados en el secuenciador, por grupo. */
  silenciados: boolean[][];
  cuantizacion: Cuantizacion;
  /** La playlist (como la de FL): clips de patrón colocados en pistas. */
  clips: Clip[];
  /** Nombre y silencio de cada pista de la playlist. */
  pistas: Pista[];
  /** «patron»: suenan los patrones activos en bucle. «cancion»: suena la playlist. */
  modo: ModoSecuenciador;
  /** Canales de instrumento (sinte, piano, sampler…) de todos los grupos. */
  canales: CanalInstrumento[];
};

export const MODOS_SECUENCIADOR = ['patron', 'cancion'] as const;
export type ModoSecuenciador = (typeof MODOS_SECUENCIADOR)[number];

/** Un clip de la playlist: un patrón en una pista, desde `inicio` y durante `largo` pasos. */
export type Clip = {
  id: string;
  /** Id del patrón. Si el clip es más largo que el patrón, el patrón se repite. */
  patron: string;
  pista: number;
  inicio: number;
  largo: number;
  /** Pasos del patrón que se saltan al empezar (al cortar un clip, la segunda mitad). */
  desfase: number;
  /** Un clip silenciado se ve apagado y no suena. */
  silenciado: boolean;
};

export type Pista = { nombre: string; silenciada: boolean };

export const PISTAS_PLAYLIST = 16;

export const crearPistas = (): Pista[] =>
  Array.from({ length: PISTAS_PLAYLIST }, (_, indice) => ({
    nombre: `Pista ${indice + 1}`,
    silenciada: false,
  }));
export const CLIPS_MAXIMOS = 2000;
/** Hasta dónde se puede poner un clip: 512 compases de 4/4. */
export const PASOS_PLAYLIST = 8192;

export const crearId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export const crearIdPatron = crearId;

export const crearPatron = (banco: number, nombre: string): Patron => ({
  id: crearId(),
  nombre,
  banco,
  largo: 16,
  notas: [],
});

export const crearNota = (datos: DatosNota): Nota => ({
  id: crearId(),
  canal: null,
  probabilidad: 100,
  ratchet: 1,
  paneo: 0,
  brillo: 1,
  ...datos,
});

/** Paso de la rejilla al que pertenece una nota (el más cercano), dentro del patrón. */
export const pasoDeNota = (nota: Nota, largo: number): number =>
  ((Math.round(nota.inicio) % largo) + largo) % largo;

/** Notas de una casilla del Channel Rack: las de la fila que caen más cerca de ese paso. */
export const notasEnCasilla = (patron: Patron, fila: Fila, paso: number): Nota[] =>
  patron.notas.filter(
    (nota) =>
      esDeFila(nota, fila) &&
      nota.inicio < patron.largo + 0.5 &&
      pasoDeNota(nota, patron.largo) === paso,
  );

/** Índice de las notas de un patrón por paso de la rejilla, para el reloj (en caché). */
const indices = new WeakMap<Nota[], { largo: number; porPaso: Map<number, Nota[]> }>();
export const notasPorPaso = (patron: Patron): Map<number, Nota[]> => {
  const guardado = indices.get(patron.notas);
  if (guardado !== undefined && guardado.largo === patron.largo) return guardado.porPaso;
  const porPaso = new Map<number, Nota[]>();
  for (const nota of patron.notas) {
    // Las notas que quedan fuera del largo (al acortar el patrón) no suenan
    if (nota.inicio >= patron.largo + 0.5) continue;
    const paso = pasoDeNota(nota, patron.largo);
    const lista = porPaso.get(paso);
    if (lista === undefined) porPaso.set(paso, [nota]);
    else lista.push(nota);
  }
  indices.set(patron.notas, { largo: patron.largo, porPaso });
  return porPaso;
};

export const crearConfiguracionSecuenciador = (): ConfiguracionSecuenciador => ({
  bpm: null,
  swing: 0.5,
  patrones: [],
  activos: BANCOS.map(() => null),
  silenciados: BANCOS.map(() => Array.from({ length: PADS_POR_BANCO }, () => false)),
  cuantizacion: CUANTIZACION_POR_DEFECTO,
  clips: [],
  pistas: crearPistas(),
  modo: 'patron',
  canales: [],
});

/** Canales de instrumento de un grupo, en su orden. */
export const canalesDeGrupo = (
  configuracion: ConfiguracionSecuenciador,
  banco: number,
): CanalInstrumento[] => configuracion.canales.filter((canal) => canal.banco === banco);

// --- Playlist ---

/** Pasos que dura la canción: hasta el final del último clip (0 si no hay ninguno). */
export const largoCancion = (configuracion: ConfiguracionSecuenciador): number =>
  configuracion.clips.reduce((fin, clip) => Math.max(fin, clip.inicio + clip.largo), 0);

/**
 * Qué patrones suenan en un grupo en un paso (contado desde el Play) y en qué paso de cada
 * uno: en modo patrón, el activo en bucle; en modo canción, los de los clips que pasan por
 * ahí (la canción da la vuelta al terminar).
 */
export const patronesEnPaso = (
  configuracion: ConfiguracionSecuenciador,
  banco: number,
  paso: number,
  /** Pistas con solo: si hay alguna, solo suenan esas. */
  solos: ReadonlySet<number> = new Set(),
): { patron: Patron; paso: number }[] => {
  if (configuracion.modo === 'cancion') {
    const total = largoCancion(configuracion);
    if (total === 0) return [];
    const posicion = ((paso % total) + total) % total;
    const lista: { patron: Patron; paso: number }[] = [];
    for (const clip of configuracion.clips) {
      if (posicion < clip.inicio || posicion >= clip.inicio + clip.largo) continue;
      if (clip.silenciado || configuracion.pistas[clip.pista]?.silenciada === true) continue;
      if (solos.size > 0 && !solos.has(clip.pista)) continue;
      const patron = configuracion.patrones.find((p) => p.id === clip.patron);
      if (patron === undefined || patron.banco !== banco) continue;
      lista.push({ patron, paso: (posicion - clip.inicio + clip.desfase) % patron.largo });
    }
    return lista;
  }
  const patron = patronActivo(configuracion, banco);
  if (patron === undefined) return [];
  return [{ patron, paso: ((paso % patron.largo) + patron.largo) % patron.largo }];
};

/** "A1", "A2"…: el siguiente nombre libre del grupo. */
export const siguienteNombrePatron = (
  configuracion: ConfiguracionSecuenciador,
  banco: number,
): string => {
  const letra = BANCOS[banco] ?? '?';
  const usados = new Set(configuracion.patrones.map((patron) => patron.nombre));
  let numero = 1;
  while (usados.has(`${letra}${numero}`)) numero += 1;
  return `${letra}${numero}`;
};

export const patronActivo = (
  configuracion: ConfiguracionSecuenciador,
  banco: number,
): Patron | undefined => {
  const id = configuracion.activos[banco];
  return id === null || id === undefined
    ? undefined
    : configuracion.patrones.find((patron) => patron.id === id);
};
