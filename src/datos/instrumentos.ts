export const FAMILIAS = [
  'teclas',
  'cuerdas',
  'vientos',
  'cuerdaPulsada',
  'bajo',
  'voces',
  'percusion',
  'texturas',
] as const;
export type Familia = (typeof FAMILIAS)[number];

export const ETIQUETAS_FAMILIA: Record<Familia, string> = {
  teclas: 'Teclas',
  cuerdas: 'Cuerdas',
  vientos: 'Vientos',
  cuerdaPulsada: 'Cuerda pulsada',
  bajo: 'Bajo',
  voces: 'Voces',
  percusion: 'Percusión',
  texturas: 'Texturas',
};

export type DatosInstrumento = {
  readonly familia: Familia;
  /** Etiqueta para la UI, en español. */
  readonly etiqueta: string;
  /** Término en inglés que se usa en el texto de Sound. */
  readonly termino: string;
};

// Para añadir un instrumento, añade una entrada aquí. El id es la clave.
export const INSTRUMENTOS = {
  piano: { familia: 'teclas', etiqueta: 'Piano', termino: 'piano' },
  rhodes: { familia: 'teclas', etiqueta: 'Rhodes', termino: 'Rhodes electric piano' },
  organo: { familia: 'teclas', etiqueta: 'Órgano', termino: 'organ' },
  pad: { familia: 'teclas', etiqueta: 'Pad', termino: 'synth pad' },
  lead: { familia: 'teclas', etiqueta: 'Lead', termino: 'synth lead' },
  clavecin: { familia: 'teclas', etiqueta: 'Clavecín', termino: 'harpsichord' },
  vibrafono: { familia: 'teclas', etiqueta: 'Vibráfono', termino: 'vibraphone' },
  campanas: { familia: 'teclas', etiqueta: 'Campanas', termino: 'tubular bells' },
  sinteMoog: {
    familia: 'teclas',
    etiqueta: 'Lead G-funk (Moog)',
    termino: 'whiny high-pitched Moog synth lead',
  },
  sinteCuadrado: {
    familia: 'teclas',
    etiqueta: 'Lead cuadrado (grime)',
    termino: 'cold square-wave synth lead',
  },

  violin: { familia: 'cuerdas', etiqueta: 'Violín', termino: 'violin' },
  cello: { familia: 'cuerdas', etiqueta: 'Cello', termino: 'cello' },
  pizzicato: { familia: 'cuerdas', etiqueta: 'Pizzicato', termino: 'pizzicato strings' },
  seccionCuerdas: { familia: 'cuerdas', etiqueta: 'Sección de cuerdas', termino: 'string section' },

  trompeta: { familia: 'vientos', etiqueta: 'Trompeta', termino: 'trumpet' },
  saxofon: { familia: 'vientos', etiqueta: 'Saxofón', termino: 'saxophone' },
  trombon: { familia: 'vientos', etiqueta: 'Trombón', termino: 'trombone' },
  flauta: { familia: 'vientos', etiqueta: 'Flauta', termino: 'flute' },

  guitarraAcustica: {
    familia: 'cuerdaPulsada',
    etiqueta: 'Guitarra acústica',
    termino: 'acoustic guitar',
  },
  guitarraElectrica: {
    familia: 'cuerdaPulsada',
    etiqueta: 'Guitarra eléctrica',
    termino: 'electric guitar',
  },
  guitarraFlamenca: {
    familia: 'cuerdaPulsada',
    etiqueta: 'Guitarra flamenca',
    termino: 'Spanish flamenco guitar',
  },
  arpa: { familia: 'cuerdaPulsada', etiqueta: 'Arpa', termino: 'harp' },
  oud: { familia: 'cuerdaPulsada', etiqueta: 'Oud', termino: 'Middle Eastern oud' },
  guitarraJazz: {
    familia: 'cuerdaPulsada',
    etiqueta: 'Guitarra jazz',
    termino: 'clean jazz guitar',
  },
  guitarraSlide: {
    familia: 'cuerdaPulsada',
    etiqueta: 'Guitarra slide',
    termino: 'bluesy slide guitar',
  },
  banjo: { familia: 'cuerdaPulsada', etiqueta: 'Banjo', termino: 'banjo' },

  bajoElectrico: { familia: 'bajo', etiqueta: 'Bajo eléctrico', termino: 'electric bass' },
  bajoSintetizador: { familia: 'bajo', etiqueta: 'Bajo de sintetizador', termino: 'synth bass' },
  contrabajo: { familia: 'bajo', etiqueta: 'Contrabajo', termino: 'upright bass' },

  soulVocal: { familia: 'voces', etiqueta: 'Soul vocal chopeado', termino: 'chopped soul vocal' },
  coro: { familia: 'voces', etiqueta: 'Coro', termino: 'wordless choir' },
  vocalChops: { familia: 'voces', etiqueta: 'Vocal chops', termino: 'wordless vocal chops' },

  bombo: { familia: 'percusion', etiqueta: 'Bombo', termino: 'kick drum' },
  caja: { familia: 'percusion', etiqueta: 'Caja', termino: 'snare' },
  hihats: { familia: 'percusion', etiqueta: 'Hi-hats', termino: 'hi-hats' },
  palmas: { familia: 'percusion', etiqueta: 'Palmas', termino: 'claps' },
  percusionMenor: {
    familia: 'percusion',
    etiqueta: 'Percusión menor',
    termino: 'shakers and congas',
  },

  viniloCrackle: { familia: 'texturas', etiqueta: 'Vinilo con crackle', termino: 'vinyl crackle' },
  ruidoCinta: { familia: 'texturas', etiqueta: 'Ruido de cinta', termino: 'tape hiss' },
  ambientPads: { familia: 'texturas', etiqueta: 'Ambient pads', termino: 'ambient pads' },
} as const satisfies Record<string, DatosInstrumento>;

export type IdInstrumento = keyof typeof INSTRUMENTOS;

export const IDS_INSTRUMENTOS = Object.keys(INSTRUMENTOS) as IdInstrumento[];

export const instrumentosDeFamilia = (familia: Familia): IdInstrumento[] =>
  IDS_INSTRUMENTOS.filter((id) => INSTRUMENTOS[id].familia === familia);
