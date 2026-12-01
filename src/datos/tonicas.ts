import type { Tonica } from '@/tipos/filtros';

export type DatosTonica = {
  /** Etiqueta para la UI, en español. */
  readonly etiqueta: string;
  /** Nombre en inglés para el prompt. */
  readonly termino: string;
};

export const DATOS_TONICAS: Record<Tonica, DatosTonica> = {
  C: { etiqueta: 'Do', termino: 'C' },
  Db: { etiqueta: 'Re♭', termino: 'D-flat' },
  D: { etiqueta: 'Re', termino: 'D' },
  Eb: { etiqueta: 'Mi♭', termino: 'E-flat' },
  E: { etiqueta: 'Mi', termino: 'E' },
  F: { etiqueta: 'Fa', termino: 'F' },
  Gb: { etiqueta: 'Fa♯', termino: 'F-sharp' },
  G: { etiqueta: 'Sol', termino: 'G' },
  Ab: { etiqueta: 'La♭', termino: 'A-flat' },
  A: { etiqueta: 'La', termino: 'A' },
  Bb: { etiqueta: 'Si♭', termino: 'B-flat' },
  B: { etiqueta: 'Si', termino: 'B' },
};
