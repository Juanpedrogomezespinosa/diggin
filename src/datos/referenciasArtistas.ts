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
  jediMindTricks: {
    nombre: 'Jedi Mind Tricks',
    descriptores: ['dramatic orchestral grandeur', 'war-film tension'],
  },
  laCokaNostra: {
    nombre: 'La Coka Nostra',
    descriptores: ['menacing horror-film atmosphere', 'grim and heavy'],
  },
  armyOfThePharaohs: {
    nombre: 'Army of the Pharaohs',
    descriptores: ['dark epic underground sound', 'ominous and militant'],
  },
  snowgoons: {
    nombre: 'Snowgoons',
    descriptores: ['epic battle-ready orchestral sound', 'cinematic and triumphant'],
  },
  apolloBrown: {
    nombre: 'Apollo Brown',
    descriptores: ['chopped Detroit soul', 'warm and gritty'],
  },
  statikSelektah: {
    nombre: 'Statik Selektah',
    descriptores: ['crisp East Coast soul horns', 'classic and polished'],
  },
  griselda: {
    nombre: 'Griselda',
    descriptores: ['grimy minimalist soul loop', 'cold, eerie and raw'],
  },
  strangeMusic: {
    nombre: 'Tech N9ne / Strange Music',
    descriptores: ['dark theatrical intensity', 'sinister carnival tension'],
  },
  drDre: {
    nombre: 'Dr. Dre',
    descriptores: ['polished West Coast production', 'smooth and menacing'],
  },
  rittz: {
    nombre: 'Rittz',
    descriptores: ['Southern country soul', 'heartfelt and weathered'],
  },
  loyleCarner: {
    nombre: 'Loyle Carner / Tom Misch',
    descriptores: ['warm jazzy neo-soul', 'tender and intimate'],
  },
  highFocus: {
    nombre: 'High Focus',
    descriptores: ['dusty UK underground sound', 'cheeky and grimy'],
  },
  jefeDeLaM: {
    nombre: 'Jefe de la M',
    descriptores: ['dark epic street orchestration', 'gritty and cinematic'],
  },
  falsalarma: {
    nombre: 'Falsalarma',
    descriptores: ['soulful melancholic strings', 'poetic and nostalgic'],
  },
  juaninacka: {
    nombre: 'Juaninacka',
    descriptores: ['Andalusian soul and rock flavour', 'raw and streetwise'],
  },
  kaseO: {
    nombre: 'Kase.O / Violadores del Verso',
    descriptores: ['refined jazzy soul', 'playful and smooth'],
  },
  sfdk: {
    nombre: 'SFDK / Acción Sánchez',
    descriptores: ['funky Sevillian soul', 'warm and swaggering'],
  },
} as const satisfies Record<string, DatosReferencia>;

export type IdReferencia = keyof typeof REFERENCIAS_ARTISTAS;

export const IDS_REFERENCIAS = Object.keys(REFERENCIAS_ARTISTAS) as IdReferencia[];
