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
  /** Pad del grupo (0 a 15). */
  fila: number;
  /** Dónde empieza, en pasos (semicorcheas) con decimales: puede caer fuera de la rejilla. */
  inicio: number;
  /** Cuánto dura, en pasos. En "Una vez" el pad suena entero igualmente. */
  duracion: number;
  /** Semitonos sobre el tono del pad (piano roll y modo teclado). */
  tono: number;
  /** 1 a 127. */
  velocidad: number;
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
};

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

export const crearNota = (datos: Omit<Nota, 'id'>): Nota => ({ id: crearId(), ...datos });

/** Paso de la rejilla al que pertenece una nota (el más cercano), dentro del patrón. */
export const pasoDeNota = (nota: Nota, largo: number): number =>
  ((Math.round(nota.inicio) % largo) + largo) % largo;

/** Notas de una casilla del Channel Rack: las del pad que caen más cerca de ese paso. */
export const notasEnCasilla = (patron: Patron, fila: number, paso: number): Nota[] =>
  patron.notas.filter(
    (nota) =>
      nota.fila === fila &&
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
});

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
