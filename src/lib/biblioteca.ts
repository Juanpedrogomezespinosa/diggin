import { DESCRIPTORES_ANIMO } from '@/datos/descriptores';
import { DATOS_ESTILOS } from '@/datos/estilos';
import { INSTRUMENTOS, type Familia } from '@/datos/instrumentos';
import {
  ETIQUETAS_CATEGORIA,
  IDS_PUNTOS_PARTIDA,
  PUNTOS_PARTIDA,
  filtrosDePunto,
  type CategoriaGaleria,
  type IdPuntoPartida,
} from '@/datos/puntosPartida';
import { normalizar } from '@/lib/texto';
import type { Animo } from '@/tipos/filtros';

export const RANGOS_TEMPO = ['lento', 'medio', 'rapido'] as const;
export type RangoTempo = (typeof RANGOS_TEMPO)[number];

export const ETIQUETAS_TEMPO: Record<RangoTempo, string> = {
  lento: 'Lento (menos de 86 BPM)',
  medio: 'Medio (86–100 BPM)',
  rapido: 'Rápido (más de 100 BPM)',
};

const rangoDeTempo = (bpm: number): RangoTempo => {
  if (bpm < 86) return 'lento';
  return bpm <= 100 ? 'medio' : 'rapido';
};

/** Criterios de la biblioteca. "todos" (o texto vacío) = sin filtrar por ese criterio. */
export type CriteriosBiblioteca = {
  texto: string;
  escena: CategoriaGaleria | 'todos';
  tempo: RangoTempo | 'todos';
  animo: Animo | 'todos';
  familia: Familia | 'todos';
};

export const CRITERIOS_VACIOS: CriteriosBiblioteca = {
  texto: '',
  escena: 'todos',
  tempo: 'todos',
  animo: 'todos',
  familia: 'todos',
};

/**
 * Texto en el que busca el buscador de cada preset: nombre, descripción, escena,
 * inspiraciones (artistas y discos), estilo, instrumentos y ánimos.
 * Se calcula una sola vez porque la biblioteca no cambia en tiempo de ejecución.
 */
const TEXTO_BUSCABLE: Record<IdPuntoPartida, string> = Object.fromEntries(
  IDS_PUNTOS_PARTIDA.map((id) => {
    const preset = PUNTOS_PARTIDA[id];
    const filtros = filtrosDePunto(id);
    const partes = [
      preset.nombre,
      preset.descripcion,
      ETIQUETAS_CATEGORIA[preset.categoria],
      ...preset.inspiraciones,
      DATOS_ESTILOS[filtros.estilo].etiqueta,
      ...[filtros.principal, ...filtros.capas].map(
        (instrumento) => INSTRUMENTOS[instrumento].etiqueta,
      ),
      ...filtros.animos.map((animo) => DESCRIPTORES_ANIMO[animo].etiqueta),
    ];
    return [id, normalizar(partes.join(' '))];
  }),
) as Record<IdPuntoPartida, string>;

/**
 * Filtra la biblioteca. Función pura. El texto se divide en palabras y todas
 * tienen que aparecer (por ejemplo, "falsalarma piano").
 */
export const filtrarBiblioteca = (criterios: CriteriosBiblioteca): IdPuntoPartida[] => {
  const palabras = normalizar(criterios.texto)
    .split(/\s+/)
    .filter((palabra) => palabra.length > 0);
  return IDS_PUNTOS_PARTIDA.filter((id) => {
    const preset = PUNTOS_PARTIDA[id];
    const filtros = filtrosDePunto(id);
    if (criterios.escena !== 'todos' && preset.categoria !== criterios.escena) return false;
    if (criterios.tempo !== 'todos' && rangoDeTempo(filtros.bpm) !== criterios.tempo) return false;
    if (criterios.animo !== 'todos' && !filtros.animos.includes(criterios.animo)) return false;
    if (
      criterios.familia !== 'todos' &&
      INSTRUMENTOS[filtros.principal].familia !== criterios.familia
    ) {
      return false;
    }
    const buscable = TEXTO_BUSCABLE[id];
    return palabras.every((palabra) => buscable.includes(palabra));
  });
};

/** true si hay algún criterio activo. */
export const hayCriterios = (criterios: CriteriosBiblioteca): boolean =>
  criterios.texto.trim().length > 0 ||
  criterios.escena !== 'todos' ||
  criterios.tempo !== 'todos' ||
  criterios.animo !== 'todos' ||
  criterios.familia !== 'todos';
