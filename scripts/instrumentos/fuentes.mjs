// Bancos de samples de los instrumentos nativos: de dónde sale cada uno (carpeta dentro de
// DIGGIN_SAMPLES), cómo se leen la nota y la capa de velocidad del nombre de archivo y cómo
// se procesan. Solo librerías de dominio público o CC0, para poder vender la app.
//
// Descarga de las fuentes (solo los archivos que se usan, sin git):
//   Splendid Grand Piano · github.com/sfzinstruments/SplendidGrandPiano (dominio público, Akai)
//   VCSL · github.com/sgossner/VCSL (CC0, Versilian Studios)
//   VSCO 2 CE · github.com/sgossner/VSCO-2-CE (CC0, Versilian Studios)

const VCSL = { licencia: 'CC0 1.0', origen: 'Versilian Community Sample Library (VCSL)' };
const VSCO = { licencia: 'CC0 1.0', origen: 'Versilian Studios Chamber Orchestra 2 CE' };

/** Largo útil de un sample de piano: las graves suenan más tiempo. */
const largoPiano = (maximo, minimo) => (nota) =>
  maximo - ((Math.min(108, Math.max(21, nota)) - 21) / 87) * (maximo - minimo);

export const INSTRUMENTOS = [
  // --- Teclas ---
  {
    id: 'piano-cola',
    nombre: 'Piano de cola (Splendid Grand)',
    licencia: 'Dominio público',
    origen: 'Splendid Grand Piano (Akai), mapeado por sfzinstruments',
    carpeta: 'splendid/Samples',
    patron: /^(?<capa>FF|MF|Mf|Mp|PP)%20(?<nota>[A-G](?:%23)?-?\d)\.flac$/,
    capas: { pp: [0, 45], mp: [46, 78], mf: [79, 106], ff: [107, 127] },
    doCero: 24,
    rango: [21, 108],
    duracion: largoPiano(9, 3),
  },
  {
    id: 'piano-vertical',
    nombre: 'Piano vertical (Yamaha)',
    ...VCSL,
    carpeta: 'vcsl/Chordophones/Zithers/Upright Piano, Yamaha/Sustains',
    patron: /Upright1_Sus_(?<nota>[A-G]#?-?\d)_vl(?<capa>\d)_rr(?<rr>\d)\.wav$/,
    capas: { 1: [0, 55], 2: [56, 96], 3: [97, 127] },
    rango: [21, 108],
    duracion: largoPiano(8, 3),
  },
  {
    id: 'piano-fm',
    nombre: 'Piano FM (TX81Z)',
    ...VCSL,
    carpeta: 'vcsl/Electrophones/TX81Z/FM Piano',
    patron: /FMPiano_(?<nota>[A-G]#?-?\d)_vl(?<capa>\d)\.wav$/,
    capas: { 1: [0, 55], 2: [56, 96], 3: [97, 127] },
    rango: [12, 108],
    duracion: () => 5,
  },
  {
    id: 'vibrafono',
    nombre: 'Vibráfono',
    ...VCSL,
    carpeta: 'vcsl/Idiophones/Struck Idiophones/Vibraphone',
    patron: /Vibes_(?<tipo>soft|hard)_(?<nota>[A-G]#?\d)_v(?<v>\d)_rr(?<rr>\d)_Main\.wav$/,
    capaDe: ({ tipo, v }) => `${tipo}${v}`,
    capas: { soft1: [0, 50], soft2: [51, 92], hard3: [93, 127] },
    rango: [41, 96],
    duracion: () => 6,
  },
  {
    id: 'marimba',
    nombre: 'Marimba',
    ...VCSL,
    carpeta: 'vcsl/Idiophones/Struck Idiophones/Marimba',
    patron: /Marimba_hit_Outrigger_(?<nota>[A-G]#?\d)_(?<capa>soft|med|loud)_(?<rr>\d+)\.wav$/,
    capas: { soft: [0, 55], med: [56, 96], loud: [97, 127] },
    rango: [36, 96],
    duracion: () => 2.5,
  },
  {
    id: 'organo-tubos',
    nombre: 'Órgano de tubos',
    ...VCSL,
    carpeta: 'vcsl/Aerophones/Edge-blown Aerophones/Pipe Organ/Quiet',
    patron: /NT5_Man3Quiet_(?<nota>[A-G]#?\d)_rr1\.wav$/,
    rango: [24, 96],
    duracion: () => 5,
    bucle: [0.35, 0.9],
  },

  // --- Orquesta ---
  {
    id: 'cuerdas',
    nombre: 'Cuerdas (sección)',
    ...VSCO,
    partes: [
      {
        carpeta: 'vsco/Strings/Solo Contrabass/SusVib',
        patron: /SusVib_(?<nota>[A-G]#?\d)_v(?<v>\d)_rr(?<rr>\d)\.wav$/,
        capaDe: ({ v }) => ({ 1: 'suave', 3: 'fuerte' })[v],
        raices: [0, 35],
      },
      {
        carpeta: 'vsco/Strings/Cello Section/susvib',
        patron: /susvib_(?<nota>[A-G]#?\d)_v(?<v>\d)_(?<rr>\d)\.wav$/,
        capaDe: ({ v }) => ({ 1: 'suave', 3: 'fuerte' })[v],
        raices: [36, 50],
      },
      {
        carpeta: 'vsco/Strings/Viola Section/susvib',
        patron: /susvib_(?<nota>[A-G]#?\d)_v(?<v>\d)_(?<rr>\d)\.wav$/,
        capaDe: ({ v }) => ({ 1: 'suave', 2: 'fuerte' })[v],
        raices: [51, 58],
      },
      {
        carpeta: 'vsco/Strings/Violin Section/susVib',
        patron: /susVib_(?<nota>[A-G]#?\d)_v(?<v>\d)\.wav$/,
        capaDe: ({ v }) => ({ 1: 'suave', 2: 'fuerte' })[v],
        raices: [59, 127],
      },
    ],
    capas: { suave: [0, 85], fuerte: [86, 127] },
    normalizarPorParte: true,
    rango: [24, 100],
    duracion: () => 6,
    bucle: [0.35, 0.9],
  },
  {
    id: 'cuerdas-pizzicato',
    nombre: 'Cuerdas pizzicato',
    ...VSCO,
    partes: [
      {
        carpeta: 'vsco/Strings/Solo Contrabass/Pizz',
        patron: /Pizz_(?<nota>[A-G]#?\d)_v(?<v>\d)_rr(?<rr>\d)\.wav$/,
        capaDe: ({ v }) => ({ 1: 'suave', 3: 'fuerte' })[v],
        raices: [0, 35],
      },
      {
        carpeta: 'vsco/Strings/Cello Section/pizzT',
        patron: /pizzT_(?<nota>[A-G]#?\d)_v(?<v>\d)_RR(?<rr>\d)\.wav$/,
        capaDe: ({ v }) => ({ 1: 'suave', 2: 'fuerte' })[v],
        raices: [36, 50],
      },
      {
        carpeta: 'vsco/Strings/Viola Section/pizz',
        patron: /pizz_(?<nota>[A-G]#?\d)_v(?<v>\d)_rr(?<rr>\d)\.wav$/,
        capaDe: ({ v }) => ({ 1: 'suave', 2: 'fuerte' })[v],
        raices: [51, 58],
      },
      {
        carpeta: 'vsco/Strings/Violin Section/Pizz',
        patron: /Pizz_(?<nota>[A-G]#?\d)_v(?<v>\d)_rr(?<rr>\d)\.wav$/,
        capaDe: ({ v }) => ({ 1: 'suave', 2: 'fuerte' })[v],
        raices: [59, 127],
      },
    ],
    capas: { suave: [0, 85], fuerte: [86, 127] },
    normalizarPorParte: true,
    rango: [24, 100],
    duracion: () => 2.5,
  },
  {
    id: 'cuerdas-spiccato',
    nombre: 'Cuerdas spiccato',
    ...VSCO,
    partes: [
      {
        carpeta: 'vsco/Strings/Cello Section/spic',
        patron: /spic_(?<nota>[A-G]#?\d)_v(?<v>\d)_RR(?<rr>\d)\.wav$/,
        capaDe: ({ v }) => ({ 1: 'suave', 2: 'fuerte' })[v],
        raices: [0, 50],
      },
      {
        carpeta: 'vsco/Strings/Viola Section/spic',
        patron: /spic_(?<nota>[A-G]#?\d)_v(?<v>\d)_rr(?<rr>\d)\.wav$/,
        capaDe: ({ v }) => ({ 1: 'suave', 2: 'fuerte' })[v],
        raices: [51, 58],
      },
      {
        carpeta: 'vsco/Strings/Violin Section/Spic',
        patron: /Spic_(?<nota>[A-G]#?\d)_v(?<v>\d)_rr(?<rr>\d)\.wav$/,
        capaDe: ({ v }) => ({ 1: 'suave', 2: 'fuerte' })[v],
        raices: [59, 127],
      },
    ],
    capas: { suave: [0, 85], fuerte: [86, 127] },
    normalizarPorParte: true,
    rango: [33, 100],
    duracion: () => 1.2,
  },
  {
    id: 'metales',
    nombre: 'Metales (sección)',
    ...VSCO,
    partes: [
      {
        carpeta: 'vsco/Brass/Tuba/sus',
        patron: /sus_(?<nota>[A-G]#?\d)_v(?<v>\d)_rr(?<rr>\d)_Mid\.wav$/,
        capaDe: ({ v }) => ({ 1: 'suave', 3: 'fuerte' })[v],
        raices: [0, 33],
      },
      {
        carpeta: 'vsco/Brass/Tenor Trombone/sus',
        patron: /sus_(?<nota>[A-G]#?\d)_v(?<v>\d)_(?<rr>\d)\.wav$/,
        capaDe: ({ v }) => ({ 1: 'suave', 3: 'fuerte' })[v],
        raices: [34, 52],
      },
      {
        carpeta: 'vsco/Brass/Trumpet/sus',
        patron: /sus_(?<nota>[A-G]#?\d)_v(?<v>\d)_rr(?<rr>\d)\.wav$/,
        capaDe: ({ v }) => ({ 1: 'suave', 3: 'fuerte' })[v],
        raices: [53, 127],
      },
    ],
    capas: { suave: [0, 85], fuerte: [86, 127] },
    normalizarPorParte: true,
    rango: [28, 88],
    duracion: () => 5,
    bucle: [0.4, 0.9],
  },
  {
    id: 'metales-cortos',
    nombre: 'Metales cortos',
    ...VSCO,
    partes: [
      {
        carpeta: 'vsco/Brass/Tenor Trombone/stac',
        patron: /stac_(?<nota>[A-G]#?\d)_v(?<v>\d)_rr(?<rr>\d)\.wav$/,
        capaDe: ({ v }) => ({ 1: 'suave', 4: 'fuerte' })[v],
        raices: [0, 52],
      },
      {
        carpeta: 'vsco/Brass/Trumpet/stac',
        patron: /stac_(?<nota>[A-G]#?\d)_v(?<v>\d)_rr(?<rr>\d)\.wav$/,
        capaDe: ({ v }) => ({ 1: 'suave', 3: 'fuerte' })[v],
        raices: [53, 127],
      },
    ],
    capas: { suave: [0, 85], fuerte: [86, 127] },
    normalizarPorParte: true,
    rango: [33, 88],
    duracion: () => 1.2,
  },
  {
    id: 'trompas',
    nombre: 'Trompas',
    ...VSCO,
    carpeta: 'vsco/Brass/F Horn/sus',
    patron: /sus_(?<nota>[A-G]#?\d)_v(?<v>\d)_(?<rr>\d)\.wav$/,
    capaDe: ({ v }) => ({ 1: 'suave', 3: 'fuerte' })[v],
    capas: { suave: [0, 85], fuerte: [86, 127] },
    rango: [33, 81],
    duracion: () => 5,
    bucle: [0.4, 0.9],
  },
  {
    id: 'flauta',
    nombre: 'Flauta',
    ...VSCO,
    carpeta: 'vsco/Woodwinds/Flute/susvib',
    patron: /susvib_(?<nota>[A-G]#?\d)_v1_(?<rr>\d)\.wav$/,
    rango: [58, 100],
    duracion: () => 5,
    bucle: [0.4, 0.9],
  },
  {
    id: 'clarinete',
    nombre: 'Clarinete',
    ...VSCO,
    carpeta: 'vsco/Woodwinds/Clarinet/susLong',
    patron: /susLong_(?<nota>[A-G]#?\d)_v(?<v>\d)_rr(?<rr>\d)_sum\.wav$/,
    capaDe: ({ v }) => ({ 1: 'suave', 3: 'fuerte' })[v],
    capas: { suave: [0, 85], fuerte: [86, 127] },
    rango: [48, 94],
    duracion: () => 5,
    bucle: [0.4, 0.9],
  },
  {
    id: 'oboe',
    nombre: 'Oboe',
    ...VSCO,
    carpeta: 'vsco/Woodwinds/Oboe/Vib',
    patron: /Vib_(?<nota>[A-G]#?\d)_v(?<v>\d)_Main\.wav$/,
    capaDe: ({ v }) => ({ 1: 'suave', 3: 'fuerte' })[v],
    capas: { suave: [0, 85], fuerte: [86, 127] },
    rango: [56, 93],
    duracion: () => 5,
    bucle: [0.4, 0.9],
  },
  {
    id: 'saxo-tenor',
    nombre: 'Saxo tenor',
    ...VCSL,
    carpeta: 'vcsl/Aerophones/Reed Aerophones/Tenor Saxophone/Vibrato',
    patron: /Vib_Main_(?<nota>[A-G]#?\d)_var(?<rr>\d)\.wav$/,
    rango: [42, 84],
    duracion: () => 5,
    bucle: [0.4, 0.9],
  },
];
