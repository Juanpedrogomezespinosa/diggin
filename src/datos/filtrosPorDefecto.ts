import { generarSecciones } from '@/datos/plantillas';
import type { Filtros } from '@/tipos/filtros';

// Valores que reproducen el prompt que funcionó en Gemini.
export const FILTROS_POR_DEFECTO: Filtros = {
  estilo: 'boombap',
  bpm: 90,
  feel: 'normal',
  swing: 0,
  tonica: 'A',
  modo: 'menor',
  animos: ['melancolico'],
  texturas: ['vinilo'],
  exclusiones: ['sinPercusion', 'sinVoces', 'sinBajo'],
  referencias: [],
  principal: 'rhodes',
  capas: ['seccionCuerdas'],
  plantilla: 'soloRepeticionCapa',
  duracion: 'corta',
  secciones: generarSecciones('soloRepeticionCapa', 'rhodes', ['seccionCuerdas'], 'corta', 90),
  semilla: null,
};
