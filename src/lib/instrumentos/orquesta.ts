import { crearMultisample } from '@/lib/instrumentos/multisample';

// Orquesta de samples CC0 (VSCO 2 CE y VCSL, de Versilian Studios). Las secciones de
// cuerda y metal reparten el teclado entre sus instrumentos (contrabajo, chelos, violas y
// violines; tuba, trombón y trompeta). Los sostenidos llevan bucle: suenan mientras se pulse.

const VSCO = 'VSCO 2 CE · CC0 (Versilian Studios)';
const VCSL = 'VCSL · CC0 (Versilian Studios)';

export const CUERDAS = crearMultisample({
  id: 'cuerdas',
  nombre: 'Cuerdas (sección)',
  categoria: 'orquesta',
  descripcion: 'Sección de cuerda con vibrato: contrabajo, chelos, violas y violines.',
  origen: VSCO,
  banco: { id: 'cuerdas', megas: 3 },
  rango: { desde: 24, hasta: 100 },
  porDefecto: {
    ganancia: 3,
    ataque: 0.12,
    liberacion: 0.7,
    velocidadFiltro: 0.45,
    velocidadVolumen: 0.5,
  },
  presets: [
    { id: 'lentas', nombre: 'Entrada lenta', parametros: { ataque: 0.8, liberacion: 1.5 } },
    { id: 'oscuras', nombre: 'Oscuras', parametros: { corte: 2500, ataque: 0.3 } },
    {
      id: 'staccato',
      nombre: 'Cortas',
      parametros: { ataque: 0.02, decaimiento: 0.4, sostenido: 0, liberacion: 0.2 },
    },
  ],
});

export const CUERDAS_PIZZICATO = crearMultisample({
  id: 'cuerdas-pizzicato',
  nombre: 'Cuerdas pizzicato',
  categoria: 'orquesta',
  descripcion: 'Cuerdas pellizcadas, con dos tomas por nota.',
  origen: VSCO,
  banco: { id: 'cuerdas-pizzicato', megas: 1.4 },
  rango: { desde: 24, hasta: 100 },
  sinBucle: true,
  porDefecto: { ganancia: 6, liberacion: 0.3, velocidadVolumen: 0.5 },
});

export const CUERDAS_SPICCATO = crearMultisample({
  id: 'cuerdas-spiccato',
  nombre: 'Cuerdas spiccato',
  categoria: 'orquesta',
  descripcion: 'Golpes cortos de arco: ostinatos y stabs.',
  origen: VSCO,
  banco: { id: 'cuerdas-spiccato', megas: 0.8 },
  rango: { desde: 33, hasta: 100 },
  sinBucle: true,
  porDefecto: { liberacion: 0.2, velocidadVolumen: 0.55 },
});

export const METALES = crearMultisample({
  id: 'metales',
  nombre: 'Metales (sección)',
  categoria: 'orquesta',
  descripcion: 'Tuba, trombón y trompeta sostenidos.',
  origen: VSCO,
  banco: { id: 'metales', megas: 2.2 },
  rango: { desde: 28, hasta: 88 },
  porDefecto: {
    ganancia: 2,
    ataque: 0.04,
    liberacion: 0.4,
    velocidadFiltro: 0.6,
    velocidadVolumen: 0.5,
  },
});

export const METALES_CORTOS = crearMultisample({
  id: 'metales-cortos',
  nombre: 'Metales cortos',
  categoria: 'orquesta',
  descripcion: 'Trombón y trompeta en staccato: los stabs del soul y del rap.',
  origen: VSCO,
  banco: { id: 'metales-cortos', megas: 0.8 },
  rango: { desde: 33, hasta: 88 },
  sinBucle: true,
  porDefecto: { ganancia: 6, liberacion: 0.2, velocidadVolumen: 0.5 },
});

export const TROMPAS = crearMultisample({
  id: 'trompas',
  nombre: 'Trompas',
  categoria: 'orquesta',
  descripcion: 'Trompa en fa sostenida, épica y redonda.',
  origen: VSCO,
  banco: { id: 'trompas', megas: 1.2 },
  rango: { desde: 33, hasta: 81 },
  porDefecto: { ataque: 0.06, liberacion: 0.5, velocidadFiltro: 0.6 },
});

export const FLAUTA = crearMultisample({
  id: 'flauta',
  nombre: 'Flauta',
  categoria: 'orquesta',
  descripcion: 'Flauta travesera con vibrato.',
  origen: VSCO,
  banco: { id: 'flauta', megas: 1 },
  rango: { desde: 58, hasta: 100 },
  porDefecto: { ganancia: 6, ataque: 0.04, liberacion: 0.35, polifonia: 8 },
});

export const CLARINETE = crearMultisample({
  id: 'clarinete',
  nombre: 'Clarinete',
  categoria: 'orquesta',
  descripcion: 'Clarinete sostenido, con dos dinámicas.',
  origen: VSCO,
  banco: { id: 'clarinete', megas: 1.7 },
  rango: { desde: 48, hasta: 94 },
  porDefecto: { ataque: 0.03, liberacion: 0.3, polifonia: 8 },
});

export const OBOE = crearMultisample({
  id: 'oboe',
  nombre: 'Oboe',
  categoria: 'orquesta',
  descripcion: 'Oboe con vibrato.',
  origen: VSCO,
  banco: { id: 'oboe', megas: 1.4 },
  rango: { desde: 56, hasta: 93 },
  porDefecto: { ataque: 0.03, liberacion: 0.3, polifonia: 8 },
});

export const SAXO_TENOR = crearMultisample({
  id: 'saxo-tenor',
  nombre: 'Saxo tenor',
  categoria: 'orquesta',
  descripcion: 'Saxo tenor con vibrato: frases de jazz y soul.',
  origen: VCSL,
  banco: { id: 'saxo-tenor', megas: 1.4 },
  rango: { desde: 42, hasta: 84 },
  porDefecto: { ganancia: 7, ataque: 0.02, liberacion: 0.3, modo: 2, glide: 0.04, polifonia: 4 },
});

export const TUBA_STACCATO = crearMultisample({
  id: 'tuba-staccato',
  nombre: 'Tuba staccato',
  categoria: 'orquesta',
  descripcion:
    'Tuba en notas cortas, con cuatro tomas por nota: bajos de marcha y de trap orquestal.',
  origen: VSCO,
  banco: { id: 'tuba-staccato', megas: 0.6 },
  rango: { desde: 26, hasta: 70 },
  sinBucle: true,
  porDefecto: { liberacion: 0.15, velocidadVolumen: 0.5 },
});

export const CAMPANAS_TUBULARES = crearMultisample({
  id: 'campanas-tubulares',
  nombre: 'Campanas tubulares',
  categoria: 'orquesta',
  descripcion: 'Campanas de orquesta con su resonancia larga, en dos dinámicas.',
  origen: VCSL,
  banco: { id: 'campanas-tubulares', megas: 3 },
  rango: { desde: 48, hasta: 96 },
  sinBucle: true,
  porDefecto: { liberacion: 2.5, velocidadVolumen: 0.55 },
  presets: [
    { id: 'apagadas', nombre: 'Apagadas', parametros: { liberacion: 0.6, corte: 4000 } },
    { id: 'lejanas', nombre: 'Lejanas', parametros: { corte: 2500, ataque: 0.01, liberacion: 4 } },
  ],
});
