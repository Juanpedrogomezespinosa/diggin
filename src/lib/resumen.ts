import { DESCRIPTORES_MODO } from '@/datos/descriptores';
import { DATOS_ESTILOS } from '@/datos/estilos';
import { DATOS_EXCLUSIONES } from '@/datos/exclusiones';
import { INSTRUMENTOS } from '@/datos/instrumentos';
import { DATOS_TONICAS } from '@/datos/tonicas';
import type { Filtros } from '@/tipos/filtros';

/** Bloques del panel Sonido a los que se puede saltar desde el resumen. */
export const BLOQUES_PANEL = [
  'estilo',
  'tempo',
  'tonalidad',
  'caracter',
  'instrumentos',
  'exclusiones',
] as const;
export type BloquePanel = (typeof BLOQUES_PANEL)[number];

/** Id del elemento HTML de cada bloque, para poder saltar a él. */
export const idBloque = (bloque: BloquePanel): string => `bloque-${bloque}`;

export const textoTonalidad = (filtros: Filtros): string =>
  filtros.modo === 'libre'
    ? 'Tonalidad libre'
    : `${DATOS_TONICAS[filtros.tonica].etiqueta} ${DESCRIPTORES_MODO[filtros.modo].etiqueta.toLowerCase()}`;

/** Etiquetas cortas del sonido actual, cada una con el bloque que la controla. */
export const etiquetasResumen = (filtros: Filtros): { texto: string; bloque: BloquePanel }[] => {
  const instrumentos = [filtros.principal, ...filtros.capas]
    .map((id) => INSTRUMENTOS[id].etiqueta)
    .join(' + ');
  const exclusiones = filtros.exclusiones
    .map((exclusion) => DATOS_EXCLUSIONES[exclusion].etiqueta.toLowerCase())
    .join(', ');
  return [
    { texto: DATOS_ESTILOS[filtros.estilo].etiqueta, bloque: 'estilo' },
    { texto: `${filtros.bpm} BPM`, bloque: 'tempo' },
    { texto: textoTonalidad(filtros), bloque: 'tonalidad' },
    { texto: instrumentos, bloque: 'instrumentos' },
    ...(exclusiones.length > 0 ? [{ texto: exclusiones, bloque: 'exclusiones' as const }] : []),
  ];
};

/** Resumen en una línea, para el historial y las variaciones en lote. */
export const resumenFiltros = (filtros: Filtros): string =>
  `${INSTRUMENTOS[filtros.principal].etiqueta} · ${DATOS_ESTILOS[filtros.estilo].etiqueta} · ${filtros.bpm} BPM · ${textoTonalidad(filtros)}`;
