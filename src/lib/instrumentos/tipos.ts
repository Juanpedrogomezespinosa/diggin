// Interfaz común de los instrumentos (los "plugins"): el estudio solo habla con ellos a
// través de esto, así que un instrumento nativo, uno de samples o, más adelante, un plugin
// externo (Web Audio Modules) encajan igual. Parecido a lo que hace un VST: notas,
// parámetros con nombre y rango, presets y un estado que se guarda con el proyecto.

import type { FuenteSampler } from '@/lib/instrumentos/formato';
import { nombreNota } from '@/lib/pads/midi';

export const CATEGORIAS_INSTRUMENTO = [
  'sampler',
  'bajos',
  'sintes',
  'teclas',
  'atmosferas',
  'orquesta',
  'modernos',
] as const;
export type CategoriaInstrumento = (typeof CATEGORIAS_INSTRUMENTO)[number];

export const NOMBRES_CATEGORIA: Record<CategoriaInstrumento, string> = {
  sampler: 'Sampler',
  bajos: 'Bajos',
  sintes: 'Sintes',
  teclas: 'Teclas',
  atmosferas: 'Atmósferas y pads',
  orquesta: 'Orquesta',
  modernos: 'Modernos',
};

/** Cómo se ve y se mueve un parámetro: ruleta lineal, logarítmica (frecuencias) o selector. */
export type EscalaParametro = 'lineal' | 'log' | 'opciones' | 'interruptor';

export type DefParametro = {
  id: string;
  nombre: string;
  /** Sección del panel (Oscilador, Filtro, Envolvente…). */
  grupo: string;
  minimo: number;
  maximo: number;
  porDefecto: number;
  escala: EscalaParametro;
  /** Para los selectores: el texto de cada valor (0, 1, 2…). */
  opciones?: readonly string[];
  /** Unidad para enseñar el valor: Hz, s, dB, %, st (semitonos), ct (céntimos)… */
  unidad?: string;
  /** Decimales al enseñarlo. */
  decimales?: number;
  /** Rango que gira hacia los dos lados desde el centro (afinación, paneo…). */
  bipolar?: boolean;
};

export type Parametros = Readonly<Record<string, number>>;

export type PresetInstrumento = {
  id: string;
  nombre: string;
  /** Solo hace falta lo que cambia respecto a los valores por defecto. */
  parametros: Parametros;
};

/** Cambios de una nota del secuenciador (los mismos que en los pads). */
export type VariacionNota = { pan?: number; brillo?: number };

/** Lo que el estudio le da a un instrumento al crearlo. */
export type EntornoInstrumento = {
  /** Audio de un tramo del proyecto (o del kit), para el Sampler. */
  sonidoDeFuente: (fuente: FuenteSampler) => Promise<AudioBuffer | null>;
  /** Carga un banco de samples (con su progreso). */
  cargarBanco: (id: string) => Promise<BancoCargado>;
};

/** Una zona de un banco: un sample que cubre unas notas y unas velocidades. */
export type ZonaCargada = {
  buffer: AudioBuffer;
  raiz: number;
  desde: number;
  hasta: number;
  velDesde: number;
  velHasta: number;
  /** En segundos, si el sample tiene un bucle para sostener la nota. */
  bucle: { inicio: number; fin: number } | null;
  /** Ganancia de la zona, en dB (para igualar capas). */
  ganancia: number;
};

export type BancoCargado = { id: string; zonas: ZonaCargada[] };

export type InstanciaInstrumento = {
  /** Prepara lo que haga falta (samples, tablas). Se puede tocar antes, pero sin sonido. */
  preparar: () => Promise<void>;
  /** Nota pulsada (en directo). */
  notaOn: (nota: number, velocidad: number, cuando: number) => void;
  /** Nota soltada (en directo). */
  notaOff: (nota: number, cuando: number) => void;
  /** Nota con duración conocida (secuenciador). */
  tocar: (
    nota: number,
    velocidad: number,
    cuando: number,
    duracion: number,
    variacion?: VariacionNota,
  ) => void;
  /** Pedal de sustain. */
  sostener: (pisado: boolean, cuando: number) => void;
  pararTodo: () => void;
  /** Parámetros nuevos (ya completos y limitados). */
  configurar: (parametros: Parametros) => void;
  /** Solo para el Sampler: el sonido nuevo. */
  cambiarFuente?: (fuente: FuenteSampler | null) => void;
  /** Notas sonando ahora mismo (para el teclado en pantalla). */
  notasSonando: () => ReadonlySet<number>;
  destruir: () => void;
};

export type DefinicionInstrumento = {
  id: string;
  nombre: string;
  categoria: CategoriaInstrumento;
  descripcion: string;
  /** Origen de los samples y su licencia, o «Síntesis de Diggin'». */
  origen: string;
  /** Si usa un banco de samples que se descarga la primera vez. */
  banco?: { id: string; megas: number };
  parametros: readonly DefParametro[];
  presets: readonly PresetInstrumento[];
  /** Nota más grave y más aguda que tiene sentido tocar (para el teclado en pantalla). */
  rango: { desde: number; hasta: number };
  crear: (
    contexto: BaseAudioContext,
    salida: AudioNode,
    entorno: EntornoInstrumento,
  ) => InstanciaInstrumento;
};

/** Los parámetros con todos sus valores, dentro de su rango. */
export const completarParametros = (
  definicion: DefinicionInstrumento,
  parametros: Parametros,
): Record<string, number> => {
  const completos: Record<string, number> = {};
  for (const def of definicion.parametros) {
    const valor = parametros[def.id];
    completos[def.id] =
      typeof valor === 'number' && Number.isFinite(valor)
        ? Math.min(def.maximo, Math.max(def.minimo, valor))
        : def.porDefecto;
  }
  return completos;
};

/** Los parámetros de un preset (lo que no cambia, por defecto). */
export const parametrosDePreset = (
  definicion: DefinicionInstrumento,
  idPreset: string | null,
): Record<string, number> =>
  completarParametros(
    definicion,
    definicion.presets.find((preset) => preset.id === idPreset)?.parametros ?? {},
  );

/** El valor de un parámetro como texto (para el panel y los títulos). */
export const textoValor = (def: DefParametro, valor: number): string => {
  if (def.escala === 'opciones') return def.opciones?.[Math.round(valor)] ?? String(valor);
  if (def.escala === 'interruptor') return valor >= 0.5 ? 'Sí' : 'No';
  const unidad = def.unidad ?? '';
  if (unidad === 'nota') return nombreNota(Math.round(valor));
  if (unidad === 'Hz' && valor >= 1000) return `${(valor / 1000).toFixed(1)} kHz`;
  if (unidad === 's' && valor < 1) return `${Math.round(valor * 1000)} ms`;
  if (unidad === '%') return `${Math.round(valor * 100)} %`;
  const decimales = def.decimales ?? (Math.abs(def.maximo - def.minimo) <= 2 ? 2 : 0);
  const texto = valor.toFixed(decimales);
  return unidad === '' ? texto : `${texto} ${unidad}`;
};

/** De un valor a la fracción del recorrido de su ruleta (0 a 1), y al revés. */
export const fraccionDeValor = (def: DefParametro, valor: number): number => {
  if (def.escala === 'log' && def.minimo > 0)
    return Math.log(valor / def.minimo) / Math.log(def.maximo / def.minimo);
  return (valor - def.minimo) / (def.maximo - def.minimo);
};

export const valorDeFraccion = (def: DefParametro, fraccion: number): number => {
  const f = Math.min(1, Math.max(0, fraccion));
  if (def.escala === 'log' && def.minimo > 0) return def.minimo * (def.maximo / def.minimo) ** f;
  const valor = def.minimo + f * (def.maximo - def.minimo);
  if (def.escala === 'opciones' || def.escala === 'interruptor') return Math.round(valor);
  return valor;
};

/** Frecuencia de una nota MIDI (La4 = 69 = 440 Hz). */
export const frecuenciaNota = (nota: number): number => 440 * 2 ** ((nota - 69) / 12);
