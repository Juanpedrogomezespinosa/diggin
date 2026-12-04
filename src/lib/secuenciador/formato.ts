import { BANCOS, PADS_POR_BANCO } from '@/lib/pads/formato';

// Secuenciador de pasos (/secuenciador), mezcla de FL Studio y Maschine: cada banco de
// pads es un grupo con sus patrones; el patrón activo de cada grupo suena a la vez que
// los de los demás. Cada patrón tiene una fila de pasos por pad.

/** Pasos que puede tener un patrón (en semicorcheas). */
export const LARGOS_PATRON = [16, 32, 64] as const;
export type LargoPatron = (typeof LARGOS_PATRON)[number];
/** Se guardan siempre 64 pasos: acortar un patrón no borra lo que queda fuera. */
export const PASOS_MAXIMOS = 64;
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

export type Patron = {
  id: string;
  nombre: string;
  /** Grupo (banco de pads) al que pertenece. */
  banco: number;
  largo: LargoPatron;
  /** 16 filas (una por pad) de 64 pasos: velocidad de 1 a 127, 0 = sin nota. */
  pasos: number[][];
  /** Mismo tamaño que `pasos`: desplazamiento de cada nota dentro de su paso (-0,5 a 0,5). */
  desplazamientos: number[][];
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

export const crearFilas = (): number[][] =>
  Array.from({ length: PADS_POR_BANCO }, () => Array.from({ length: PASOS_MAXIMOS }, () => 0));

export const crearIdPatron = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `patron-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export const crearPatron = (banco: number, nombre: string): Patron => ({
  id: crearIdPatron(),
  nombre,
  banco,
  largo: 16,
  pasos: crearFilas(),
  desplazamientos: crearFilas(),
});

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
