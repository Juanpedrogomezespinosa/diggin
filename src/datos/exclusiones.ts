import type { Exclusion } from '@/tipos/filtros';

export type DatosExclusion = {
  readonly etiqueta: string;
  /** Términos en inglés para la frase final ("There are no drums… at any point."). */
  readonly terminos: readonly string[];
};

// Listas cortas a propósito: muchas negaciones seguidas confunden al modelo.
export const DATOS_EXCLUSIONES: Record<Exclusion, DatosExclusion> = {
  sinPercusion: { etiqueta: 'Sin percusión', terminos: ['no drums', 'no percussion'] },
  sinBateria: { etiqueta: 'Sin batería', terminos: ['no drums'] },
  sinVoces: { etiqueta: 'Sin voces', terminos: ['no vocals'] },
  sinBajo: { etiqueta: 'Sin bajo', terminos: ['no bass'] },
  sinReverb: { etiqueta: 'Sin reverb excesiva', terminos: ['no heavy reverb'] },
};
