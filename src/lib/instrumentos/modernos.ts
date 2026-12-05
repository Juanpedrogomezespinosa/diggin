import { PIANO_ELECTRICO } from '@/lib/instrumentos/electricos';
import { crearHibrido } from '@/lib/instrumentos/hibrido';
import { CUERDAS, METALES } from '@/lib/instrumentos/orquesta';
import { DIGGIN_SYNTH, PADS_SINTE } from '@/lib/instrumentos/presetsSinte';
import { PIANO_COLA, PIANO_VERTICAL, VIBRAFONO } from '@/lib/instrumentos/teclas';

// Instrumentos modernos «tipo Kontakt»: capas de la biblioteca con macros (tono, desgaste,
// espacio) y presets pensados para producir, no para imitar una orquesta.

export const PIANO_FIELTRO = crearHibrido({
  id: 'piano-fieltro',
  nombre: 'Piano de fieltro',
  categoria: 'modernos',
  descripcion: 'Piano vertical apagado con fieltro, íntimo y cercano, con su sala.',
  capaA: {
    definicion: PIANO_VERTICAL,
    preset: 'normal',
    ajustes: { corte: 1700, velocidadFiltro: 0.7, velocidadVolumen: 0.45, ataque: 0.004 },
  },
  macros: { tono: 6000, espacio: 0.35, tamano: 2.2, liberacion: 0.35, ganancia: -3 },
  presets: [
    { id: 'cerca', nombre: 'Muy cerca', parametros: { espacio: 0.12, tono: 9000 } },
    { id: 'recuerdo', nombre: 'Recuerdo (lo-fi)', parametros: { desgaste: 0.55, tono: 3500 } },
    { id: 'sala', nombre: 'Sala grande', parametros: { espacio: 0.7, tamano: 6, liberacion: 0.6 } },
  ],
});

export const TECLAS_LOFI = crearHibrido({
  id: 'teclas-lofi',
  nombre: 'Teclas lo-fi',
  categoria: 'modernos',
  descripcion: 'Piano eléctrico de cinta gastada: wow, saturación y vinilo.',
  capaA: { definicion: PIANO_ELECTRICO, preset: 'neo-soul' },
  macros: {
    tono: 3800,
    desgaste: 0.55,
    espacio: 0.25,
    tamano: 1.8,
    liberacion: 0.25,
    ganancia: -1,
  },
  presets: [
    { id: 'cassette', nombre: 'Cassette', parametros: { desgaste: 0.8, tono: 2800 } },
    { id: 'limpio', nombre: 'Casi limpio', parametros: { desgaste: 0.2, tono: 7000 } },
  ],
});

export const PIANO_LOFI = crearHibrido({
  id: 'piano-lofi',
  nombre: 'Piano lo-fi',
  categoria: 'modernos',
  descripcion: 'Piano de cola sampleado de un disco viejo, con vinilo y cinta.',
  capaA: { definicion: PIANO_COLA, preset: 'normal', ajustes: { afinacion: -12 } },
  macros: { tono: 3200, desgaste: 0.6, espacio: 0.2, tamano: 1.5, liberacion: 0.3, ganancia: 0 },
});

export const CUERDAS_CINE = crearHibrido({
  id: 'cuerdas-cine',
  nombre: 'Cuerdas cinemáticas',
  categoria: 'modernos',
  descripcion: 'Sección de cuerda con un pad sintético debajo y una sala enorme.',
  capaA: { definicion: CUERDAS, preset: 'lentas' },
  capaB: { definicion: PADS_SINTE, preset: 'calido', octava: -1, nivel: -4 },
  macros: { mezcla: 0.3, espacio: 0.55, tamano: 5, ataque: 0.35, liberacion: 0.55, ganancia: -4 },
  presets: [
    { id: 'oscuras', nombre: 'Oscuras', parametros: { tono: 2200, mezcla: 0.45 } },
    { id: 'epicas', nombre: 'Épicas (ataque rápido)', parametros: { ataque: 0.1, mezcla: 0.2 } },
  ],
});

export const PIANO_PAD = crearHibrido({
  id: 'piano-pad',
  nombre: 'Piano y pad',
  categoria: 'modernos',
  descripcion: 'Piano de cola con un pad brillante que entra detrás: baladas y trap melódico.',
  capaA: { definicion: PIANO_COLA, preset: 'normal' },
  capaB: { definicion: PADS_SINTE, preset: 'brillante', nivel: -8 },
  macros: { mezcla: 0.35, espacio: 0.4, tamano: 3.5, liberacion: 0.4, ganancia: -4.5 },
});

export const CAMPANAS_SUENO = crearHibrido({
  id: 'campanas-sueno',
  nombre: 'Campanas de sueño',
  categoria: 'modernos',
  descripcion: 'Vibráfono y campana sintética, con mucho aire.',
  capaA: { definicion: VIBRAFONO, preset: 'normal' },
  capaB: { definicion: DIGGIN_SYNTH, preset: 'campana', octava: 1, nivel: -6 },
  macros: { mezcla: 0.35, espacio: 0.6, tamano: 4.5, desgaste: 0.15, ganancia: 4 },
});

export const METALES_HIBRIDOS = crearHibrido({
  id: 'metales-hibridos',
  nombre: 'Metales híbridos',
  categoria: 'modernos',
  descripcion: 'Sección de metales reforzada con metales sinte: grande y moderna.',
  capaA: { definicion: METALES, preset: 'normal' },
  capaB: { definicion: DIGGIN_SYNTH, preset: 'metales', nivel: -6 },
  macros: { mezcla: 0.3, espacio: 0.35, tamano: 3, ganancia: -8 },
});
