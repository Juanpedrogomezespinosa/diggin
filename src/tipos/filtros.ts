import type { IdInstrumento } from '@/datos/instrumentos';
import type { IdReferencia } from '@/datos/referenciasArtistas';

// Listas de opciones. Los tipos se derivan de ellas para poder recorrerlas en la UI.

export const ESTILOS = [
  'boombap',
  'swing2000s',
  'oscuro',
  'hardcore',
  'midwestDoubleTime',
  'ny90s',
  'epicoOrquestal',
  'horrorcore',
  'gFunk',
  'jazzRap',
  'countryRap',
  'flamencoRap',
  'grime',
] as const;
export type Estilo = (typeof ESTILOS)[number];

export const FEELS = ['normal', 'halfTime', 'doubleTime'] as const;
export type Feel = (typeof FEELS)[number];

export const TONICAS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
export type Tonica = (typeof TONICAS)[number];

/** Modo de la tonalidad. "libre" quita la tonalidad del prompt. */
export const MODOS = ['mayor', 'menor', 'libre'] as const;
export type Modo = (typeof MODOS)[number];

export const ANIMOS = ['melancolico', 'agresivo', 'nostalgico', 'tenso', 'epico', 'sucio'] as const;
export type Animo = (typeof ANIMOS)[number];

export const TEXTURAS = ['cinta', 'vinilo', 'sp1200', 'limpio', 'saturado'] as const;
export type Textura = (typeof TEXTURAS)[number];

export const EXCLUSIONES = [
  'sinPercusion',
  'sinBateria',
  'sinVoces',
  'sinBajo',
  'sinReverb',
] as const;
export type Exclusion = (typeof EXCLUSIONES)[number];

export const PLANTILLAS = [
  'soloRepeticionCapa',
  'soloPuro',
  'capasProgresivas',
  'idaYVuelta',
] as const;
export type Plantilla = (typeof PLANTILLAS)[number];

/** Duración de la estructura: corta (unos 30 s) o larga (unos 3 minutos). */
export const DURACIONES = ['corta', 'larga'] as const;
export type Duracion = (typeof DURACIONES)[number];

/** Bloques que el modo sorpresa puede cambiar. Los bloqueados (candado) se respetan. */
export const BLOQUES_SORPRESA = [
  'estilo',
  'tempo',
  'tonalidad',
  'caracter',
  'instrumentos',
] as const;
export type BloqueSorpresa = (typeof BLOQUES_SORPRESA)[number];

/**
 * Tipos de sección:
 * - solo: suenan solo los instrumentos indicados ("nothing else playing").
 * - repeticion: se repiten los mismos compases de la sección anterior.
 * - capa: entran instrumentos nuevos sobre los anteriores.
 * - variacion: los mismos instrumentos tocan una variación de la melodía sobre los mismos acordes.
 * - breakdown: el resto se calla y quedan los indicados, escasos y suaves.
 */
export const TIPOS_SECCION = ['solo', 'repeticion', 'capa', 'variacion', 'breakdown'] as const;
export type TipoSeccion = (typeof TIPOS_SECCION)[number];

export type Seccion = {
  id: string;
  tipo: TipoSeccion;
  compases: number;
  /** Instrumentos que suenan en la sección (todos, no solo los nuevos). */
  instrumentos: IdInstrumento[];
};

/** Estado completo de los filtros. */
export type Filtros = {
  estilo: Estilo;
  bpm: number;
  feel: Feel;
  /** Porcentaje de swing, de 0 a 100. */
  swing: number;
  tonica: Tonica;
  modo: Modo;
  animos: Animo[];
  texturas: Textura[];
  exclusiones: Exclusion[];
  referencias: IdReferencia[];
  /** Instrumento que suena solo en las secciones limpias. */
  principal: IdInstrumento;
  /** Instrumentos que entran después del principal. */
  capas: IdInstrumento[];
  plantilla: Plantilla;
  /** Duración con la que se generan las secciones al aplicar una plantilla. */
  duracion: Duracion;
  secciones: Seccion[];
  /** Semilla del último modo sorpresa, para poder repetirlo. null = ninguna. */
  semilla: number | null;
};

/** Ajustes recomendados para la interfaz de música de Gemini. */
export type AjustesGemini = {
  duracion: 'Corta' | 'Estándar';
  voces: 'Instrumental';
  genero: 'Personalizado';
};

/** Sección ya calculada, con sus tiempos reales, para pintar la línea de tiempo. */
export type Tramo = {
  inicio: number;
  fin: number;
  tipo: TipoSeccion;
  /** Etiquetas en español de los instrumentos que suenan. */
  instrumentos: string[];
};

export type ResultadoPrompt = {
  /** Texto para pegar en Gemini, en inglés. */
  prompt: string;
  ajustes: AjustesGemini;
  /** Duración total de la estructura, en segundos. */
  duracionSegundos: number;
  tramos: Tramo[];
  /** Avisos para la UI, en español. No bloquean la generación. */
  avisos: string[];
};

export type Preset = {
  id: string;
  nombre: string;
  filtros: Filtros;
  creadoEn: number;
};

export type EntradaHistorial = {
  id: string;
  fecha: number;
  filtros: Filtros;
  prompt: string;
  duracionSegundos: number;
  funciono: boolean;
  /** Nota libre del usuario sobre el resultado. */
  nota: string;
};
