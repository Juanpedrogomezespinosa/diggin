// Pads del proyecto del sampler, al estilo de una SP-404 o una MPC: 4 bancos de 16 pads,
// cada uno con un corte, su sonido y su envolvente, más 2 buses de efectos y un máster.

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

export const BUSES = ['ninguno', 'bus1', 'bus2'] as const;
export type Bus = (typeof BUSES)[number];
export const ETIQUETAS_BUS: Record<Bus, string> = {
  ninguno: 'Directo al máster',
  bus1: 'Bus 1',
  bus2: 'Bus 2',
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
  bus: Bus;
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
  bus: 'ninguno',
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

export const TIPOS_EFECTO = [
  'ninguno',
  'filtroDj',
  'isolator',
  'lofi',
  'vinilo',
  'compresor',
  'delay',
  'reverb',
  'stutter',
] as const;
export type TipoEfecto = (typeof TIPOS_EFECTO)[number];

/** Un parámetro de un efecto. El valor guardado va de 0 a 1; `texto` lo muestra en unidades. */
export type ParametroEfecto = {
  nombre: string;
  porDefecto: number;
  texto: (valor: number) => string;
};

const porcentaje = (valor: number): string => `${Math.round(valor * 100)} %`;
const decibelios = (valor: number): string => {
  const db = valorIsolator(valor);
  return db <= -40 ? 'corte' : `${db > 0 ? '+' : ''}${db.toFixed(1).replace('.', ',')} dB`;
};

/** Isolator: 0 corta la banda, 0,8 la deja igual y 1 la sube 6 dB. */
export const valorIsolator = (valor: number): number =>
  valor >= 0.8 ? ((valor - 0.8) / 0.2) * 6 : valor <= 0.02 ? -60 : -40 + (valor / 0.8) * 40;

/** Divisiones del delay y del stutter, en pulsos. */
export const DIVISIONES_EFECTO = [
  { texto: '1/32', pulsos: 0.125 },
  { texto: '1/16T', pulsos: 1 / 6 },
  { texto: '1/16', pulsos: 0.25 },
  { texto: '1/8T', pulsos: 1 / 3 },
  { texto: '1/16·', pulsos: 0.375 },
  { texto: '1/8', pulsos: 0.5 },
  { texto: '1/4T', pulsos: 2 / 3 },
  { texto: '1/8·', pulsos: 0.75 },
  { texto: '1/4', pulsos: 1 },
  { texto: '1/4·', pulsos: 1.5 },
  { texto: '1/2', pulsos: 2 },
  { texto: '1 compás', pulsos: 4 },
] as const;

export const divisionEfecto = (valor: number): (typeof DIVISIONES_EFECTO)[number] =>
  DIVISIONES_EFECTO[
    Math.min(DIVISIONES_EFECTO.length - 1, Math.floor(valor * DIVISIONES_EFECTO.length))
  ] ?? DIVISIONES_EFECTO[0];

/** Frecuencia de 20 Hz a 20 kHz en escala logarítmica. */
export const frecuenciaLog = (valor: number): number =>
  20 * 1000 ** Math.min(1, Math.max(0, valor));
const hercios = (valor: number): string => {
  const f = frecuenciaLog(valor);
  return f >= 1000 ? `${(f / 1000).toFixed(1).replace('.', ',')} kHz` : `${Math.round(f)} Hz`;
};

export const EFECTOS: Record<
  TipoEfecto,
  { nombre: string; parametros: readonly ParametroEfecto[] }
> = {
  ninguno: { nombre: 'Sin efecto', parametros: [] },
  filtroDj: {
    nombre: 'Filtro DJ',
    parametros: [
      {
        nombre: 'Corte',
        porDefecto: 0.5,
        texto: (v) =>
          Math.abs(v - 0.5) < 0.02
            ? 'abierto'
            : v < 0.5
              ? `PB ${porcentaje(1 - v * 2)}`
              : `PA ${porcentaje(v * 2 - 1)}`,
      },
      { nombre: 'Resonancia', porDefecto: 0.3, texto: porcentaje },
      { nombre: 'Mezcla', porDefecto: 1, texto: porcentaje },
    ],
  },
  isolator: {
    nombre: 'Isolator',
    parametros: [
      { nombre: 'Graves', porDefecto: 0.8, texto: decibelios },
      { nombre: 'Medios', porDefecto: 0.8, texto: decibelios },
      { nombre: 'Agudos', porDefecto: 0.8, texto: decibelios },
    ],
  },
  lofi: {
    nombre: 'Lo-fi',
    parametros: [
      { nombre: 'Bits', porDefecto: 0.5, texto: (v) => `${Math.round(16 - v * 12)} bits` },
      { nombre: 'Muestreo', porDefecto: 0.4, texto: (v) => `÷${Math.round(1 + v * 15)}` },
      { nombre: 'Tono', porDefecto: 0.7, texto: hercios },
    ],
  },
  vinilo: {
    nombre: 'Vinilo',
    parametros: [
      { nombre: 'Ruido', porDefecto: 0.4, texto: porcentaje },
      { nombre: 'Wow', porDefecto: 0.3, texto: porcentaje },
      { nombre: 'Desgaste', porDefecto: 0.4, texto: porcentaje },
    ],
  },
  compresor: {
    nombre: 'Compresor',
    parametros: [
      { nombre: 'Umbral', porDefecto: 0.5, texto: (v) => `${Math.round(-v * 50)} dB` },
      {
        nombre: 'Ratio',
        porDefecto: 0.4,
        texto: (v) => `${(1 + v * 19).toFixed(1).replace('.', ',')}:1`,
      },
      { nombre: 'Ganancia', porDefecto: 0.3, texto: (v) => `+${Math.round(v * 24)} dB` },
    ],
  },
  delay: {
    nombre: 'Delay',
    parametros: [
      { nombre: 'Tiempo', porDefecto: 0.6, texto: (v) => divisionEfecto(v).texto },
      { nombre: 'Realimentación', porDefecto: 0.4, texto: porcentaje },
      { nombre: 'Mezcla', porDefecto: 0.35, texto: porcentaje },
    ],
  },
  reverb: {
    nombre: 'Reverb',
    parametros: [
      {
        nombre: 'Tamaño',
        porDefecto: 0.5,
        texto: (v) => `${(0.3 + v * 5.7).toFixed(1).replace('.', ',')} s`,
      },
      { nombre: 'Tono', porDefecto: 0.7, texto: hercios },
      { nombre: 'Mezcla', porDefecto: 0.3, texto: porcentaje },
    ],
  },
  stutter: {
    nombre: 'Stutter',
    parametros: [
      { nombre: 'Longitud', porDefecto: 0.3, texto: (v) => divisionEfecto(v).texto },
      { nombre: 'Retener', porDefecto: 0, texto: (v) => (v >= 0.5 ? 'repitiendo' : 'libre') },
      { nombre: 'Mezcla', porDefecto: 1, texto: porcentaje },
    ],
  },
};

export type Efecto = { tipo: TipoEfecto; activo: boolean; parametros: [number, number, number] };

export const RANURAS_EFECTO = ['bus1', 'bus2', 'master'] as const;
export type RanuraEfecto = (typeof RANURAS_EFECTO)[number];
export const ETIQUETAS_RANURA: Record<RanuraEfecto, string> = {
  bus1: 'Bus 1',
  bus2: 'Bus 2',
  master: 'Máster',
};

export const crearEfecto = (tipo: TipoEfecto): Efecto => {
  const parametros = EFECTOS[tipo].parametros;
  return {
    tipo,
    activo: tipo !== 'ninguno',
    parametros: [
      parametros[0]?.porDefecto ?? 0.5,
      parametros[1]?.porDefecto ?? 0.5,
      parametros[2]?.porDefecto ?? 0.5,
    ],
  };
};

/** Todo lo de los pads de un proyecto. */
export type ConfiguracionPads = {
  /** 4 bancos de 16 pads. */
  bancos: Pad[][];
  /** Envolvente de cada banco. null = hereda la global. */
  adsrBancos: (Adsr | null)[];
  adsrGlobal: Adsr;
  efectos: Record<RanuraEfecto, Efecto>;
  /** Volumen de cada ranura de efecto (lo que entra en el máster), en dB. */
  volumenes: Record<RanuraEfecto, number>;
};

export const crearConfiguracionPads = (): ConfiguracionPads => ({
  bancos: BANCOS.map(() => Array.from({ length: PADS_POR_BANCO }, crearPad)),
  adsrBancos: BANCOS.map(() => null),
  adsrGlobal: ADSR_NEUTRA,
  efectos: {
    bus1: crearEfecto('delay'),
    bus2: crearEfecto('reverb'),
    master: crearEfecto('ninguno'),
  },
  volumenes: { bus1: 0, bus2: 0, master: 0 },
});

/** Envolvente que usa un pad: la suya, la de su banco o la global. */
export const adsrEfectiva = (configuracion: ConfiguracionPads, banco: number, pad: Pad): Adsr =>
  pad.adsr ?? configuracion.adsrBancos[banco] ?? configuracion.adsrGlobal;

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
