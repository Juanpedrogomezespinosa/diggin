import type { Animo, Feel, Modo, Textura, TipoSeccion } from '@/tipos/filtros';

export type Descriptor = {
  /** Etiqueta para la UI, en español. */
  readonly etiqueta: string;
  /** Término en inglés para el prompt. Vacío = no se añade nada. */
  readonly termino: string;
};

export const DESCRIPTORES_FEEL: Record<Feel, Descriptor> = {
  normal: { etiqueta: 'Normal', termino: '' },
  halfTime: { etiqueta: 'Half-time', termino: 'a half-time feel' },
  doubleTime: { etiqueta: 'Double-time', termino: 'a double-time feel' },
};

export const DESCRIPTORES_MODO: Record<Modo, Descriptor> = {
  mayor: { etiqueta: 'Mayor', termino: 'major' },
  menor: { etiqueta: 'Menor', termino: 'minor' },
  libre: { etiqueta: 'Libre', termino: '' },
};

export const DESCRIPTORES_ANIMO: Record<Animo, Descriptor> = {
  melancolico: { etiqueta: 'Melancólico', termino: 'melancholic' },
  agresivo: { etiqueta: 'Agresivo', termino: 'aggressive' },
  nostalgico: { etiqueta: 'Nostálgico', termino: 'nostalgic' },
  tenso: { etiqueta: 'Tenso', termino: 'tense' },
  epico: { etiqueta: 'Épico', termino: 'epic' },
  sucio: { etiqueta: 'Sucio', termino: 'gritty' },
};

export const DESCRIPTORES_TEXTURA: Record<Textura, Descriptor> = {
  cinta: { etiqueta: 'Cinta / casete', termino: 'tape wow/flutter' },
  vinilo: { etiqueta: 'Vinilo con crackle', termino: 'vinyl crackle' },
  sp1200: { etiqueta: 'SP-1200 sucio', termino: 'gritty 12-bit SP-1200 grit' },
  limpio: { etiqueta: 'Limpio digital', termino: 'a clean digital sound' },
  saturado: { etiqueta: 'Saturado', termino: 'a saturated, overdriven tone' },
};

export const ETIQUETAS_TIPO_SECCION: Record<TipoSeccion, string> = {
  solo: 'Solo',
  repeticion: 'Repetición',
  capa: 'Entra capa',
  variacion: 'Variación',
  breakdown: 'Breakdown',
};
