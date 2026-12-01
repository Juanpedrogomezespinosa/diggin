export type DatosReferencia = {
  /** Nombre del artista. Solo se muestra en la UI; nunca va al texto de Sound. */
  readonly nombre: string;
  /** Descriptores sonoros en inglés que sustituyen al nombre en el prompt. */
  readonly descriptores: readonly string[];
};

// Para añadir una referencia, añade una entrada aquí. Los descriptores no
// deben mencionar percusión ni vocabulario de canción completa.
export const REFERENCIAS_ARTISTAS = {
  djPremier: {
    nombre: 'DJ Premier',
    descriptores: ['chopped jazz stabs', 'gritty and punchy phrasing'],
  },
  peteRock: {
    nombre: 'Pete Rock',
    descriptores: ['warm horn-laced soul', 'mellow jazz chords'],
  },
  jDilla: {
    nombre: 'J Dilla',
    descriptores: ['off-grid loose timing', 'hazy warm soul chords'],
  },
  madlib: {
    nombre: 'Madlib',
    descriptores: ['obscure psychedelic soul', 'lo-fi dusty character'],
  },
  alchemist: {
    nombre: 'The Alchemist',
    descriptores: ['eerie psychedelic loop', 'cinematic tension'],
  },
  ninthWonder: {
    nombre: '9th Wonder',
    descriptores: ['lush chopped soul', 'warm and uplifting'],
  },
  havoc: {
    nombre: 'Havoc',
    descriptores: ['bleak haunting piano', 'cold menacing atmosphere'],
  },
  rza: {
    nombre: 'RZA',
    descriptores: ['eerie cinematic strings', 'dusty detuned piano'],
  },
  nujabes: {
    nombre: 'Nujabes',
    descriptores: ['airy jazzy melancholy', 'gentle flowing piano'],
  },
} as const satisfies Record<string, DatosReferencia>;

export type IdReferencia = keyof typeof REFERENCIAS_ARTISTAS;

export const IDS_REFERENCIAS = Object.keys(REFERENCIAS_ARTISTAS) as IdReferencia[];
