// Pads del proyecto del sampler, al estilo de una SP-404 o una MPC: 4 bancos de 16 pads,
// cada uno con un corte, su sonido y su envolvente, y la mesa de mezclas por la que suenan.

export const BANCOS = ['A', 'B', 'C', 'D'] as const;
export type Banco = (typeof BANCOS)[number];
export const PADS_POR_BANCO = 16;

/** Grupos de corte (choke): un pad corta a los demás de su grupo. 0 = sin grupo. */
export const GRUPOS_CORTE = 8;

/**
 * "unaVez": suena entero aunque se suelte. "mantener": suena mientras se pulsa.
 * "bucle": se repite hasta volver a pulsarlo.
 */
export const MODOS_DISPARO = ['unaVez', 'mantener', 'bucle'] as const;
export type ModoDisparo = (typeof MODOS_DISPARO)[number];
export const ETIQUETAS_MODO_DISPARO: Record<ModoDisparo, string> = {
  unaVez: 'Una vez',
  mantener: 'Mientras pulsas',
  bucle: 'Bucle',
};

export const FILTROS_PAD = ['ninguno', 'pasoBajo', 'pasoAlto'] as const;
export type FiltroPad = (typeof FILTROS_PAD)[number];
export const ETIQUETAS_FILTRO_PAD: Record<FiltroPad, string> = {
  ninguno: 'Sin filtro',
  pasoBajo: 'Paso bajo',
  pasoAlto: 'Paso alto',
};

/** Envolvente: tiempos en segundos y sostenido de 0 a 1. */
export type Adsr = { ataque: number; decaimiento: number; sostenido: number; liberacion: number };

export const ADSR_NEUTRA: Adsr = {
  ataque: 0.002,
  decaimiento: 0.2,
  sostenido: 1,
  liberacion: 0.03,
};

export const LIMITES_ADSR = {
  ataque: { minimo: 0, maximo: 4 },
  decaimiento: { minimo: 0, maximo: 4 },
  sostenido: { minimo: 0, maximo: 1 },
  liberacion: { minimo: 0, maximo: 8 },
} as const;

/** Lo que suena en un pad: un corte del proyecto. Se guarda su tramo por si el corte desaparece. */
export type MuestraPad = {
  /** Id del corte vinculado. Si ya no existe, se usa el tramo guardado. */
  corte: string;
  audio: string;
  inicio: number;
  fin: number;
  nombre: string;
};

/**
 * Parte de la muestra que suena, en fracciones de su duración (0 = principio, 1 = final).
 * Va aparte del corte: recortar en el pad no cambia el corte del sampler.
 */
export type RecortePad = { inicio: number; fin: number };

export const RECORTE_COMPLETO: RecortePad = { inicio: 0, fin: 1 };

/** Lo más corto que puede quedar un recorte, en fracción de la muestra. */
export const RECORTE_MINIMO = 0.005;

export const esRecorteCompleto = (recorte: RecortePad): boolean =>
  recorte.inicio <= 0 && recorte.fin >= 1;

export type Pad = {
  muestra: MuestraPad | null;
  recorte: RecortePad;
  /** Volumen en dB (0 = tal cual). */
  volumen: number;
  /** De -1 (izquierda) a 1 (derecha). */
  pan: number;
  semitonos: number;
  /** Afinación fina en centésimas de semitono. */
  afinacion: number;
  reverse: boolean;
  modo: ModoDisparo;
  /** Grupo de corte, 0 = ninguno. */
  grupo: number;
  filtro: FiltroPad;
  /** Frecuencia de corte en Hz. */
  frecuencia: number;
  /** Resonancia (Q) del filtro. */
  resonancia: number;
  /** null = hereda la del banco (o la global). */
  adsr: Adsr | null;
  /** Pista de la mesa de mezclas por la que sale (su id), o null para el máster. */
  pista: string | null;
  /** Nota MIDI que suena con el tono original (60 = C3): da nombre a las notas del piano roll. */
  notaRaiz: number;
};

export const LIMITES_PAD = {
  volumen: { minimo: -60, maximo: 12 },
  pan: { minimo: -1, maximo: 1 },
  semitonos: { minimo: -24, maximo: 24 },
  afinacion: { minimo: -100, maximo: 100 },
  frecuencia: { minimo: 20, maximo: 20000 },
  resonancia: { minimo: 0.1, maximo: 20 },
  notaRaiz: { minimo: 24, maximo: 96 },
} as const;

export const crearPad = (): Pad => ({
  muestra: null,
  recorte: RECORTE_COMPLETO,
  volumen: 0,
  pan: 0,
  semitonos: 0,
  afinacion: 0,
  reverse: false,
  modo: 'unaVez',
  grupo: 0,
  filtro: 'ninguno',
  frecuencia: 2000,
  resonancia: 0.7,
  adsr: null,
  pista: null,
  notaRaiz: 60,
});

/**
 * Ajustes de sonido de un pad, para copiarlos a otros: todo menos la muestra, su recorte y
 * el grupo de corte (que lo lleva "Un pad a la vez").
 */
export type AjustesPad = Omit<Pad, 'muestra' | 'recorte' | 'grupo'>;

export const ajustesDe = ({ muestra: _m, recorte: _r, grupo: _g, ...ajustes }: Pad): AjustesPad =>
  ajustes;

// --- Efectos ---

import { frecuenciaLog } from '@/lib/mezcla/catalogo';
import { crearMezclador, type Mezclador } from '@/lib/mezcla/formato';

export {
  DIVISIONES_EFECTO,
  EFECTOS,
  TIPOS_EFECTO,
  crearEfecto,
  divisionEfecto,
  frecuenciaLog,
  valorIsolator,
  type Efecto,
  type ParametroEfecto,
  type TipoEfecto,
} from '@/lib/mezcla/catalogo';

/**
 * Efectos que manejan las ruletas de la MPD (los destinos de MIDI learn): el primer hueco
 * de las pistas «Bus 1» y «Bus 2» de la mesa y del máster.
 */
export const RANURAS_EFECTO = ['bus1', 'bus2', 'master'] as const;
export type RanuraEfecto = (typeof RANURAS_EFECTO)[number];
export const ETIQUETAS_RANURA: Record<RanuraEfecto, string> = {
  bus1: 'Delay',
  bus2: 'Reverb',
  master: 'Máster',
};

/** Todo lo de los pads de un proyecto. */
export type ConfiguracionPads = {
  /** 4 bancos de 16 pads. */
  bancos: Pad[][];
  /** Envolvente de cada banco. null = hereda la global. */
  adsrBancos: (Adsr | null)[];
  adsrGlobal: Adsr;
  /** La mesa de mezclas: pistas, sus efectos y el máster. */
  mezclador: Mezclador;
};

export const crearConfiguracionPads = (): ConfiguracionPads => ({
  bancos: BANCOS.map(() => Array.from({ length: PADS_POR_BANCO }, crearPad)),
  adsrBancos: BANCOS.map(() => null),
  adsrGlobal: ADSR_NEUTRA,
  mezclador: crearMezclador(),
});

/** Envolvente que usa un pad: la suya, la de su banco o la global. */
export const adsrEfectiva = (configuracion: ConfiguracionPads, banco: number, pad: Pad): Adsr =>
  pad.adsr ?? configuracion.adsrBancos[banco] ?? configuracion.adsrGlobal;

/** Tipo de dato al arrastrar un pad (su clave «banco-índice»): a otro pad o a la mesa. */
export const ARRASTRE_PAD = 'application/x-diggin-pad';

/** Lee el pad arrastrado, o null si lo arrastrado no es un pad. */
export const padArrastrado = (datos: DataTransfer): { banco: number; indice: number } | null => {
  const [banco, indice] = datos.getData(ARRASTRE_PAD).split('-').map(Number);
  return banco === undefined || indice === undefined || Number.isNaN(banco) || Number.isNaN(indice)
    ? null
    : { banco, indice };
};

/** "A1" … "D16". */
export const nombrePad = (banco: number, indice: number): string =>
  `${BANCOS[banco] ?? '?'}${indice + 1}`;

// --- 16 Levels ---

export const PARAMETROS_16_NIVELES = [
  'velocidad',
  'tono',
  'filtro',
  'ataque',
  'decaimiento',
] as const;
export type Parametro16Niveles = (typeof PARAMETROS_16_NIVELES)[number];
export const ETIQUETAS_16_NIVELES: Record<Parametro16Niveles, string> = {
  velocidad: 'Velocidad',
  tono: 'Tono',
  filtro: 'Filtro',
  ataque: 'Ataque',
  decaimiento: 'Decaimiento',
};

/** Variación que aplica el nivel `nivel` (0 a 15) de 16 Levels. */
export type Variacion = {
  velocidad?: number;
  semitonos?: number;
  frecuencia?: number;
  ataque?: number;
  decaimiento?: number;
  /** Paneo sumado al del pad (notas del secuenciador). */
  pan?: number;
  /** De 0 a 1: filtro paso bajo extra (1 = abierto). */
  brillo?: number;
};

export const variacion16Niveles = (parametro: Parametro16Niveles, nivel: number): Variacion => {
  const x = Math.min(15, Math.max(0, nivel));
  switch (parametro) {
    case 'velocidad':
      return { velocidad: Math.round(((x + 1) / 16) * 127) };
    case 'tono':
      // Como en la MPC: del pad 1 al 16, de -8 a +7 semitonos; el pad 9 es el tono original
      return { semitonos: x - 8 };
    case 'filtro':
      return { frecuencia: frecuenciaLog(0.25 + (x / 15) * 0.75) };
    case 'ataque':
      return { ataque: (x / 15) ** 2 * 1.5 };
    case 'decaimiento':
      return { decaimiento: 0.02 + (x / 15) ** 2 * 2 };
  }
};

// --- Note Repeat ---

export const DIVISIONES_REPEAT = [
  { texto: '1/4', pulsos: 1 },
  { texto: '1/4T', pulsos: 2 / 3 },
  { texto: '1/8', pulsos: 0.5 },
  { texto: '1/8T', pulsos: 1 / 3 },
  { texto: '1/16', pulsos: 0.25 },
  { texto: '1/16T', pulsos: 1 / 6 },
  { texto: '1/32', pulsos: 0.125 },
  { texto: '1/32T', pulsos: 1 / 12 },
] as const;
