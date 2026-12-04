import { crearConfiguracionPads, type ConfiguracionPads } from '@/lib/pads/formato';
import {
  crearConfiguracionSecuenciador,
  type ConfiguracionSecuenciador,
} from '@/lib/secuenciador/formato';

import { TONALIDAD_POR_DEFECTO, type Tonalidad } from '@/lib/musica/teoria';
import { TONICAS, type Filtros } from '@/tipos/filtros';

/** Identificador del formato dentro de proyecto.json. */
export const FORMATO_PROYECTO = 'diggin-proyecto';

/** Versión actual del formato. Súbela solo si cambia la estructura de forma incompatible. */
export const VERSION_PROYECTO = 1;

export const EXTENSION_PROYECTO = '.diggin';
export const TIPO_MIME_PROYECTO = 'application/x-diggin';
export const NOMBRE_JSON = 'proyecto.json';
export const CARPETA_AUDIO = 'audio/';

/**
 * Rejilla de un audio: la que sigue los pulsos detectados en la música o una de tempo
 * fijo (BPM e inicio). La fija sirve para audios hechos con metrónomo o sin pulso claro.
 */
export const MODOS_REJILLA = ['musica', 'fija'] as const;
export type ModoRejilla = (typeof MODOS_REJILLA)[number];

/** De dónde viene un audio del proyecto. */
/** «sonido»: un sonido suelto puesto en un pad (un bombo, una caja): no pasa por el tempo ni el tono. */
export const ORIGENES_AUDIO = ['gemini', 'importado', 'sonido'] as const;
export type OrigenAudio = (typeof ORIGENES_AUDIO)[number];

/** Cómo se creó un corte: por sección del prompt, por la rejilla, al azar, troceando otro o a mano. */
export const ORIGENES_CORTE = ['seccion', 'rejilla', 'sorpresa', 'troceo', 'manual'] as const;
export type OrigenCorte = (typeof ORIGENES_CORTE)[number];

/** Datos del generador de los que sale el audio. null si el audio no viene de un prompt. */
export type DatosDiggin = {
  /** Id de la entrada del historial, si se abrió desde ahí. */
  idHistorial: string | null;
  prompt: string;
  filtros: Filtros;
};

export type Tempo = {
  /** BPM fino del audio real; puede llevar decimales para ajustar la rejilla. */
  bpm: number;
  pulsosPorCompas: number;
};

export type AudioProyecto = {
  id: string;
  /** Ruta dentro del ZIP, por ejemplo "audio/a1.mp3". */
  archivo: string;
  /** Tipo MIME del archivo original. */
  tipo: string;
  nombreOriginal: string;
  origen: OrigenAudio;
  duracionSegundos: number;
  /** Segundos desde el principio del archivo hasta el primer compás real. */
  desfaseInicio: number;
  /** Segundo en que cae cada pulso de la música, en orden. null = sin detectar. */
  pulsos: number[] | null;
  rejilla: ModoRejilla;
  /**
   * Parte del audio con la que se trabaja, en segundos del archivo original. El archivo
   * se guarda entero: quitar el recorte lo deja todo como estaba. null = el audio entero.
   */
  recorte: Recorte | null;
};

export type Recorte = { inicio: number; fin: number };

export type Corte = {
  id: string;
  /** Id del audio al que pertenece. */
  audio: string;
  nombre: string;
  /** Segundos desde el principio del archivo. */
  inicio: number;
  fin: number;
  origen: OrigenCorte;
  /** Suena un solo instrumento: tramo limpio para samplear. */
  limpio: boolean;
};

/** Instrumentos que se quieren meter en el proyecto (para los instrumentos nativos). */
export const INSTRUMENTOS_PROYECTO = [
  'bajo',
  'teclas',
  'sintes',
  'cuerdas',
  'vientos',
  'guitarra',
  'voces',
  'atmosferas',
] as const;
export type InstrumentoProyecto = (typeof INSTRUMENTOS_PROYECTO)[number];
export const ETIQUETAS_INSTRUMENTO: Record<InstrumentoProyecto, string> = {
  bajo: 'Bajo / 808',
  teclas: 'Teclas (piano, Rhodes…)',
  sintes: 'Sintetizadores',
  cuerdas: 'Cuerdas',
  vientos: 'Vientos',
  guitarra: 'Guitarra',
  voces: 'Voces',
  atmosferas: 'Atmósferas / pads',
};
export const LARGO_NOTAS_PROYECTO = 2000;

export type Proyecto = {
  formato: typeof FORMATO_PROYECTO;
  version: number;
  nombre: string;
  /** La idea del beat, referencias, artista… (texto libre). */
  notas: string;
  /** Instrumentos que se quieren meter (los nativos llegarán más adelante). */
  instrumentos: InstrumentoProyecto[];
  /** Fechas en formato ISO 8601. */
  creadoEn: string;
  modificadoEn: string;
  diggin: DatosDiggin | null;
  tempo: Tempo;
  /** Tonalidad de la canción: la escala que resalta el piano roll. */
  tonalidad: Tonalidad;
  /** Tempo de destino y tono con que suena y se exporta todo el proyecto. */
  transformacion: Transformacion;
  audios: AudioProyecto[];
  cortes: Corte[];
  /** Los 4 bancos de pads, sus efectos y envolventes (página /pads). */
  pads: ConfiguracionPads;
  /** Patrones de pasos de cada grupo de pads (página /secuenciador). */
  secuenciador: ConfiguracionSecuenciador;
  // Reservados para las fases siguientes. En la versión 1 se guardan tal cual.
  patrones: unknown[];
  mezclador: unknown;
  pistas: unknown[];
};

/**
 * "conservar": tempo y tono independientes. "vinilo": como acelerar un disco, el tono
 * sube o baja con la velocidad (más los semitonos que se elijan).
 */
export const MODOS_TONO = ['conservar', 'vinilo'] as const;
export type ModoTono = (typeof MODOS_TONO)[number];

export type Transformacion = {
  /** BPM al que se lleva el audio. null = el tempo original. */
  bpmDestino: number | null;
  /** Cambio de tono en semitonos (admite decimales para afinar). */
  semitonos: number;
  modo: ModoTono;
};

export const SEMITONOS_MAXIMOS = 12;

export const TRANSFORMACION_NEUTRA: Transformacion = {
  bpmDestino: null,
  semitonos: 0,
  modo: 'conservar',
};

export const BPM_SAMPLER_MINIMO = 20;
export const BPM_SAMPLER_MAXIMO = 300;
export const BPM_POR_DEFECTO = 90;
export const PULSOS_POR_DEFECTO = 4;

/** Proyecto vacío con un nombre y, opcionalmente, los datos del generador. */
/** La tonalidad del prompt, si la tiene; si no, la de por defecto. */
export const tonalidadDeFiltros = (diggin: DatosDiggin | null): Tonalidad => {
  if (diggin === null || diggin.filtros.modo === 'libre') return TONALIDAD_POR_DEFECTO;
  const tonica = TONICAS.indexOf(diggin.filtros.tonica);
  return {
    tonica: tonica < 0 ? TONALIDAD_POR_DEFECTO.tonica : tonica,
    escala: diggin.filtros.modo === 'mayor' ? 'mayor' : 'menor',
  };
};

export const crearProyecto = (nombre: string, diggin: DatosDiggin | null = null): Proyecto => {
  const ahora = new Date().toISOString();
  return {
    formato: FORMATO_PROYECTO,
    version: VERSION_PROYECTO,
    nombre,
    notas: '',
    instrumentos: [],
    creadoEn: ahora,
    modificadoEn: ahora,
    diggin,
    tempo: { bpm: diggin?.filtros.bpm ?? BPM_POR_DEFECTO, pulsosPorCompas: PULSOS_POR_DEFECTO },
    tonalidad: tonalidadDeFiltros(diggin),
    transformacion: TRANSFORMACION_NEUTRA,
    audios: [],
    cortes: [],
    pads: crearConfiguracionPads(),
    secuenciador: crearConfiguracionSecuenciador(),
    patrones: [],
    mezclador: null,
    pistas: [],
  };
};

/** Extensión de archivo a partir del tipo MIME o del nombre original. */
export const extensionAudio = (tipo: string, nombreOriginal: string): string => {
  const delNombre = /\.([a-z0-9]{2,4})$/i.exec(nombreOriginal)?.[1];
  if (delNombre !== undefined) return delNombre.toLowerCase();
  const porTipo: Record<string, string> = {
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'audio/wave': 'wav',
    'audio/mp4': 'm4a',
    'audio/x-m4a': 'm4a',
    'audio/aac': 'aac',
    'audio/ogg': 'ogg',
    'audio/webm': 'webm',
    'audio/flac': 'flac',
  };
  return porTipo[tipo] ?? 'bin';
};
