// Canales de instrumento del Channel Rack (como los de FL Studio): cada uno lleva un
// instrumento (un plugin nativo: sampler, sinte, piano…) con sus parámetros, va a su pista
// de la mesa y tiene sus notas en los patrones de su grupo, junto a las de los pads.

/** Canales de instrumento por grupo, como mucho. */
export const CANALES_POR_GRUPO = 16;
/** Nota MIDI de referencia: en los patrones, el tono 0 de un instrumento es el Do central. */
export const NOTA_BASE_INSTRUMENTO = 60;
/** Tono de las notas de un instrumento, en semitonos sobre el Do central (Do0 a Do8). */
export const TONO_INSTRUMENTO = { minimo: -48, maximo: 48 } as const;
export const VOLUMEN_CANAL = { minimo: -60, maximo: 6 } as const;
export const LARGO_NOMBRE_CANAL = 40;

/** Sonido del instrumento Sampler: un tramo de un audio del proyecto (o del kit). */
export type FuenteSampler = {
  audio: string;
  inicio: number;
  fin: number;
  nombre: string;
};

export type CanalInstrumento = {
  id: string;
  nombre: string;
  /** Grupo (banco) al que pertenece: sus notas van en los patrones de ese grupo. */
  banco: number;
  /** Id del instrumento (el plugin). */
  instrumento: string;
  /** Preset de partida, para enseñarlo; los parámetros pueden haber cambiado después. */
  preset: string | null;
  parametros: Record<string, number>;
  /** Solo para el Sampler: qué sonido toca. */
  fuente: FuenteSampler | null;
  /** Pista de la mesa (null = el máster). */
  pista: string | null;
  /** En dB. */
  volumen: number;
  /** De -1 a 1. */
  pan: number;
  silenciado: boolean;
};

/** Nota MIDI que suena con un tono del patrón. */
export const notaMidi = (tono: number): number => NOTA_BASE_INSTRUMENTO + tono;

/** Clave de un canal en los solos del secuenciador (los pads usan «banco-índice»). */
export const claveCanal = (id: string): string => `canal:${id}`;
