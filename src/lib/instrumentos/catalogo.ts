import { BAJOS_SINTE, DIGGIN_SYNTH, PADS_SINTE } from '@/lib/instrumentos/presetsSinte';
import { ORGANO_ELECTRICO, PIANO_ELECTRICO } from '@/lib/instrumentos/electricos';
import {
  CLARINETE,
  CUERDAS,
  CUERDAS_PIZZICATO,
  CUERDAS_SPICCATO,
  FLAUTA,
  METALES,
  METALES_CORTOS,
  OBOE,
  SAXO_TENOR,
  TROMPAS,
  TUBA_STACCATO,
  CAMPANAS_TUBULARES,
} from '@/lib/instrumentos/orquesta';
import { TEXTURAS } from '@/lib/instrumentos/granular';
import {
  CAMPANAS_SUENO,
  CUERDAS_CINE,
  METALES_HIBRIDOS,
  PIANO_FIELTRO,
  PIANO_LOFI,
  PIANO_PAD,
  TECLAS_LOFI,
} from '@/lib/instrumentos/modernos';
import { SAMPLER } from '@/lib/instrumentos/sampler';
import { WEST_COAST } from '@/lib/instrumentos/westCoast';
import {
  MARIMBA,
  ORGANO_TUBOS,
  PIANO_COLA,
  PIANO_FM,
  PIANO_VERTICAL,
  VIBRAFONO,
} from '@/lib/instrumentos/teclas';
import type { DefinicionInstrumento } from '@/lib/instrumentos/tipos';

// Todos los instrumentos nativos de Diggin'. Para añadir uno, se escribe su definición
// (parámetros, presets y cómo crea sus voces) y se pone aquí.

export const INSTRUMENTOS: readonly DefinicionInstrumento[] = [
  SAMPLER,
  BAJOS_SINTE,
  DIGGIN_SYNTH,
  WEST_COAST,
  PADS_SINTE,
  PIANO_COLA,
  PIANO_VERTICAL,
  PIANO_ELECTRICO,
  PIANO_FM,
  ORGANO_ELECTRICO,
  ORGANO_TUBOS,
  VIBRAFONO,
  MARIMBA,
  CUERDAS,
  CUERDAS_PIZZICATO,
  CUERDAS_SPICCATO,
  METALES,
  METALES_CORTOS,
  TROMPAS,
  FLAUTA,
  CLARINETE,
  OBOE,
  SAXO_TENOR,
  TUBA_STACCATO,
  CAMPANAS_TUBULARES,
  PIANO_FIELTRO,
  PIANO_LOFI,
  TECLAS_LOFI,
  PIANO_PAD,
  CUERDAS_CINE,
  CAMPANAS_SUENO,
  METALES_HIBRIDOS,
  TEXTURAS,
];

export const definicionDe = (id: string): DefinicionInstrumento | undefined =>
  INSTRUMENTOS.find((definicion) => definicion.id === id);
