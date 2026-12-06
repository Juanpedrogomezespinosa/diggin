import { crearMultisample } from '@/lib/instrumentos/multisample';

// Teclas de samples (dominio público y CC0). Los bancos se preparan con
// scripts/instrumentos/preparar.mjs; los megas son lo que se descarga la primera vez.

export const PIANO_COLA = crearMultisample({
  id: 'piano-cola',
  nombre: 'Piano de cola',
  categoria: 'teclas',
  descripcion: 'Steinway con 4 capas de velocidad (Splendid Grand Piano).',
  origen: 'Splendid Grand Piano · dominio público (Akai)',
  banco: { id: 'piano-cola', megas: 16 },
  rango: { desde: 21, hasta: 108 },
  sinBucle: true,
  porDefecto: { liberacion: 0.35, velocidadFiltro: 0.25, velocidadVolumen: 0.55 },
  presets: [
    { id: 'brillante', nombre: 'Brillante', parametros: { velocidadFiltro: 0, ganancia: 1 } },
    {
      id: 'suave',
      nombre: 'Suave (felt)',
      parametros: { corte: 2200, velocidadFiltro: 0.6, ataque: 0.01 },
    },
    { id: 'lofi', nombre: 'Lo-fi', parametros: { corte: 3200, afinacion: -18, liberacion: 0.6 } },
  ],
});

export const PIANO_VERTICAL = crearMultisample({
  id: 'piano-vertical',
  nombre: 'Piano vertical',
  categoria: 'teclas',
  descripcion:
    'Yamaha vertical con 3 capas y dos tomas por nota: íntimo, perfecto para samples soul.',
  origen: 'VCSL · CC0 (Versilian Studios)',
  banco: { id: 'piano-vertical', megas: 5.5 },
  rango: { desde: 21, hasta: 108 },
  sinBucle: true,
  porDefecto: { liberacion: 0.3, velocidadVolumen: 0.55 },
  presets: [
    {
      id: 'polvo',
      nombre: 'Disco viejo',
      parametros: { corte: 2600, resonancia: 1.2, afinacion: -25 },
    },
  ],
});

export const PIANO_FM = crearMultisample({
  id: 'piano-fm',
  nombre: 'Piano FM (TX81Z)',
  categoria: 'teclas',
  descripcion: 'Piano eléctrico FM de los 80 grabado de un Yamaha TX81Z.',
  origen: 'VCSL · CC0 (Versilian Studios)',
  banco: { id: 'piano-fm', megas: 3.4 },
  rango: { desde: 12, hasta: 108 },
  sinBucle: true,
  porDefecto: { liberacion: 0.4, velocidadVolumen: 0.6 },
});

export const VIBRAFONO = crearMultisample({
  id: 'vibrafono',
  nombre: 'Vibráfono',
  categoria: 'teclas',
  descripcion: 'Baquetas blandas (flojo) y duras (fuerte).',
  origen: 'VCSL · CC0 (Versilian Studios)',
  banco: { id: 'vibrafono', megas: 2.6 },
  rango: { desde: 41, hasta: 96 },
  sinBucle: true,
  porDefecto: { liberacion: 1.2, velocidadVolumen: 0.5 },
});

export const MARIMBA = crearMultisample({
  id: 'marimba',
  nombre: 'Marimba',
  categoria: 'teclas',
  descripcion: 'Marimba con 3 capas de velocidad.',
  origen: 'VCSL · CC0 (Versilian Studios)',
  banco: { id: 'marimba', megas: 0.9 },
  rango: { desde: 36, hasta: 96 },
  sinBucle: true,
  porDefecto: { liberacion: 0.5, velocidadVolumen: 0.5 },
});

export const ORGANO_TUBOS = crearMultisample({
  id: 'organo-tubos',
  nombre: 'Órgano de tubos',
  categoria: 'teclas',
  descripcion: 'Registro suave de un órgano de iglesia, sostenido mientras se pulsa.',
  origen: 'VCSL · CC0 (Ivy Audio / Versilian Studios)',
  banco: { id: 'organo-tubos', megas: 1.4 },
  rango: { desde: 24, hasta: 96 },
  porDefecto: { ataque: 0.04, liberacion: 0.6, velocidadVolumen: 0.2, velocidadFiltro: 0 },
});
