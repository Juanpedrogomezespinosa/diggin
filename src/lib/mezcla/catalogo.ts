// Catálogo de efectos: los de la mesa de mezclas y los de directo de la MPD. Cada efecto
// tiene sus controles, con valores de 0 a 1 que `texto` enseña en unidades.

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
  'eq',
  'limitador',
  'saturacion',
  'chorus',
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

const milisegundos = (segundos: number): string =>
  segundos >= 1
    ? `${segundos.toFixed(2).replace('.', ',')} s`
    : `${Math.round(segundos * 1000)} ms`;

/** Ataque del compresor: de 0,1 ms a 100 ms (logarítmico). */
export const ataqueCompresor = (valor: number): number => 0.0001 * 1000 ** valor;
/** Relajación del compresor y del limitador: de 10 ms a 1 s (logarítmico). */
export const relajacionCompresor = (valor: number): number => 0.01 * 100 ** valor;
/** Ganancia de una banda del EQ: de -18 dB a +18 dB (0,5 = 0 dB). */
export const gananciaEqDb = (valor: number): number => (valor - 0.5) * 36;
const gananciaEq = (valor: number): string => {
  const db = gananciaEqDb(valor);
  return Math.abs(db) < 0.05 ? '0 dB' : `${db > 0 ? '+' : ''}${db.toFixed(1).replace('.', ',')} dB`;
};
/** Anchura (Q) de los medios del EQ: de 0,3 (ancha) a 8 (estrecha). */
export const anchoEq = (valor: number): number => 0.3 * (8 / 0.3) ** valor;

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
      { nombre: 'Ataque', porDefecto: 0.49, texto: (v) => milisegundos(ataqueCompresor(v)) },
      {
        nombre: 'Relajación',
        porDefecto: 0.65,
        texto: (v) => milisegundos(relajacionCompresor(v)),
      },
      { nombre: 'Rodilla', porDefecto: 0.2, texto: (v) => `${Math.round(v * 30)} dB` },
    ],
  },
  delay: {
    nombre: 'Delay',
    parametros: [
      { nombre: 'Tiempo', porDefecto: 0.6, texto: (v) => divisionEfecto(v).texto },
      { nombre: 'Realimentación', porDefecto: 0.4, texto: porcentaje },
      { nombre: 'Mezcla', porDefecto: 0.35, texto: porcentaje },
      { nombre: 'Filtro', porDefecto: 0.826, texto: hercios },
      { nombre: 'Ping-pong', porDefecto: 0, texto: (v) => (v >= 0.5 ? 'sí' : 'no') },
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
      { nombre: 'Pre-delay', porDefecto: 0, texto: (v) => `${Math.round(v * 200)} ms` },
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
  eq: {
    nombre: 'EQ paramétrico',
    parametros: [
      { nombre: 'Paso alto', porDefecto: 0, texto: (v) => (v < 0.01 ? 'apagado' : hercios(v)) },
      { nombre: 'Graves', porDefecto: 0.5, texto: gananciaEq },
      { nombre: 'Frec. medios 1', porDefecto: 0.43, texto: hercios },
      { nombre: 'Medios 1', porDefecto: 0.5, texto: gananciaEq },
      { nombre: 'Frec. medios 2', porDefecto: 0.7, texto: hercios },
      { nombre: 'Medios 2', porDefecto: 0.5, texto: gananciaEq },
      { nombre: 'Agudos', porDefecto: 0.5, texto: gananciaEq },
      { nombre: 'Paso bajo', porDefecto: 1, texto: (v) => (v > 0.99 ? 'apagado' : hercios(v)) },
      {
        nombre: 'Anchura',
        porDefecto: 0.4,
        texto: (v) => `Q ${anchoEq(v).toFixed(1).replace('.', ',')}`,
      },
    ],
  },
  limitador: {
    nombre: 'Limitador',
    parametros: [
      {
        nombre: 'Empuje',
        porDefecto: 0.2,
        texto: (v) => `+${(v * 18).toFixed(1).replace('.', ',')} dB`,
      },
      {
        nombre: 'Techo',
        porDefecto: 0.9,
        texto: (v) => `${(-(1 - v) * 10).toFixed(1).replace('.', ',')} dB`,
      },
      { nombre: 'Relajación', porDefecto: 0.3, texto: (v) => milisegundos(relajacionCompresor(v)) },
    ],
  },
  saturacion: {
    nombre: 'Saturación',
    parametros: [
      { nombre: 'Empuje', porDefecto: 0.3, texto: porcentaje },
      { nombre: 'Tono', porDefecto: 0.8, texto: hercios },
      { nombre: 'Mezcla', porDefecto: 1, texto: porcentaje },
    ],
  },
  chorus: {
    nombre: 'Chorus',
    parametros: [
      {
        nombre: 'Velocidad',
        porDefecto: 0.3,
        texto: (v) => `${(0.1 + v * 4.9).toFixed(1).replace('.', ',')} Hz`,
      },
      { nombre: 'Profundidad', porDefecto: 0.4, texto: porcentaje },
      { nombre: 'Mezcla', porDefecto: 0.5, texto: porcentaje },
    ],
  },
};

/** Un efecto puesto en un hueco: su tipo, si está encendido y sus controles (de 0 a 1). */
export type Efecto = { tipo: TipoEfecto; activo: boolean; parametros: number[] };

export const crearEfecto = (tipo: TipoEfecto): Efecto => {
  const parametros = EFECTOS[tipo].parametros;
  return {
    tipo,
    activo: tipo !== 'ninguno',
    parametros: parametros.map((parametro) => parametro.porDefecto),
  };
};

/**
 * Controles del efecto completos: los que falten (proyectos de antes, que tenían 3) toman
 * su valor por defecto, para que el sonido no cambie.
 */
export const completarParametros = (tipo: TipoEfecto, valores: readonly number[]): number[] =>
  EFECTOS[tipo].parametros.map((parametro, indice) => {
    const valor = valores[indice];
    return typeof valor === 'number' && Number.isFinite(valor)
      ? Math.min(1, Math.max(0, valor))
      : parametro.porDefecto;
  });
