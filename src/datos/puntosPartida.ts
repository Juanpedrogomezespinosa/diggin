import { FILTROS_POR_DEFECTO } from '@/datos/filtrosPorDefecto';
import { generarSecciones } from '@/datos/plantillas';
import type { Exclusion, Filtros } from '@/tipos/filtros';

// Galería de presets: configuraciones listas para cargar o para generar variaciones.

export const CATEGORIAS_GALERIA = ['soul', 'jazz', 'oscuro', 'epico'] as const;
export type CategoriaGaleria = (typeof CATEGORIAS_GALERIA)[number];

export const ETIQUETAS_CATEGORIA: Record<CategoriaGaleria, string> = {
  soul: 'Soul',
  jazz: 'Jazz',
  oscuro: 'Oscuro y hardcore',
  epico: 'Épico orquestal',
};

export type DatosPuntoPartida = {
  readonly nombre: string;
  readonly descripcion: string;
  readonly categoria: CategoriaGaleria;
  /** Cambios sobre los filtros por defecto. Las secciones se generan a partir de ellos. */
  readonly cambios: Omit<Partial<Filtros>, 'secciones' | 'semilla'>;
};

/** Sin percusión ni bajo, pero con voces: para los presets que usan coro. */
const SIN_PERCUSION_NI_BAJO: Exclusion[] = ['sinPercusion', 'sinBajo'];

// Para añadir un preset, añade su id aquí y sus datos en PUNTOS_PARTIDA.
export const IDS_PUNTOS_PARTIDA = [
  'soulMelancolico',
  'guitarraSoul',
  'loFiDilla',
  'psicodeliaMadlib',
  'jazzNocturno',
  'vientosPeteRock',
  'cineOscuro',
  'cokaNostraTerror',
  'cokaNostraOrgano',
  'horrorClavecin',
  'jmtFlamencoBelico',
  'jmtCoroOperistico',
  'jmtOrienteOscuro',
  'marchaFaraones',
  'cuerdasEpicas',
] as const;
export type IdPuntoPartida = (typeof IDS_PUNTOS_PARTIDA)[number];

export const PUNTOS_PARTIDA: Record<IdPuntoPartida, DatosPuntoPartida> = {
  // --- Soul ---
  soulMelancolico: {
    nombre: 'Soul melancólico',
    descripcion: 'Rhodes y cuerdas, vinilo, 90 BPM',
    categoria: 'soul',
    cambios: {
      estilo: 'boombap',
      bpm: 90,
      tonica: 'A',
      modo: 'menor',
      animos: ['melancolico'],
      texturas: ['vinilo'],
      principal: 'rhodes',
      capas: ['seccionCuerdas'],
      plantilla: 'soloRepeticionCapa',
    },
  },
  guitarraSoul: {
    nombre: 'Guitarra soul 2000s',
    descripcion: 'Guitarra eléctrica y flauta, cinta, 94 BPM',
    categoria: 'soul',
    cambios: {
      estilo: 'swing2000s',
      bpm: 94,
      tonica: 'G',
      modo: 'mayor',
      animos: ['nostalgico'],
      texturas: ['cinta'],
      principal: 'guitarraElectrica',
      capas: ['flauta'],
      plantilla: 'soloRepeticionCapa',
    },
  },
  loFiDilla: {
    nombre: 'Rhodes con swing',
    descripcion: 'Rhodes suelto y pad, cinta, 88 BPM, 55 % swing',
    categoria: 'soul',
    cambios: {
      estilo: 'swing2000s',
      bpm: 88,
      swing: 55,
      tonica: 'F',
      modo: 'menor',
      animos: ['nostalgico', 'melancolico'],
      texturas: ['cinta'],
      referencias: ['jDilla'],
      principal: 'rhodes',
      capas: ['pad'],
      plantilla: 'idaYVuelta',
    },
  },
  psicodeliaMadlib: {
    nombre: 'Psicodelia polvorienta',
    descripcion: 'Flauta y órgano, cinta y vinilo, 92 BPM',
    categoria: 'soul',
    cambios: {
      estilo: 'boombap',
      bpm: 92,
      tonica: 'E',
      modo: 'menor',
      animos: ['sucio', 'nostalgico'],
      texturas: ['cinta', 'vinilo'],
      referencias: ['madlib'],
      principal: 'flauta',
      capas: ['organo'],
      plantilla: 'capasProgresivas',
    },
  },

  // --- Jazz ---
  jazzNocturno: {
    nombre: 'Jazz NY de noche',
    descripcion: 'Piano y saxofón, vinilo y cinta, 88 BPM',
    categoria: 'jazz',
    cambios: {
      estilo: 'ny90s',
      bpm: 88,
      tonica: 'Eb',
      modo: 'mayor',
      animos: ['nostalgico'],
      texturas: ['vinilo', 'cinta'],
      principal: 'piano',
      capas: ['saxofon'],
      plantilla: 'idaYVuelta',
    },
  },
  vientosPeteRock: {
    nombre: 'Vientos soul-jazz',
    descripcion: 'Saxofón y trompeta, vinilo, 94 BPM',
    categoria: 'jazz',
    cambios: {
      estilo: 'ny90s',
      bpm: 94,
      tonica: 'Bb',
      modo: 'mayor',
      animos: ['nostalgico'],
      texturas: ['vinilo'],
      referencias: ['peteRock'],
      principal: 'saxofon',
      capas: ['trompeta'],
      plantilla: 'soloRepeticionCapa',
    },
  },

  // --- Oscuro y hardcore ---
  cineOscuro: {
    nombre: 'Cine oscuro',
    descripcion: 'Piano, cello y órgano, SP-1200, 70 BPM',
    categoria: 'oscuro',
    cambios: {
      estilo: 'oscuro',
      bpm: 70,
      tonica: 'D',
      modo: 'menor',
      animos: ['tenso', 'melancolico'],
      texturas: ['sp1200'],
      principal: 'piano',
      capas: ['cello', 'organo'],
      plantilla: 'capasProgresivas',
    },
  },
  cokaNostraTerror: {
    nombre: 'Terror de gánsteres',
    descripcion: 'Al estilo La Coka Nostra: piano, cuerdas y órgano, saturado, 88 BPM',
    categoria: 'oscuro',
    cambios: {
      estilo: 'oscuro',
      bpm: 88,
      tonica: 'E',
      modo: 'menor',
      animos: ['agresivo', 'tenso'],
      texturas: ['sp1200', 'saturado'],
      referencias: ['laCokaNostra'],
      principal: 'piano',
      capas: ['seccionCuerdas', 'organo'],
      plantilla: 'capasProgresivas',
    },
  },
  cokaNostraOrgano: {
    nombre: 'Órgano de pesadilla',
    descripcion: 'Al estilo La Coka Nostra: órgano y cello, vinilo saturado, 84 BPM',
    categoria: 'oscuro',
    cambios: {
      estilo: 'oscuro',
      bpm: 84,
      tonica: 'Db',
      modo: 'menor',
      animos: ['tenso', 'sucio'],
      texturas: ['vinilo', 'saturado'],
      referencias: ['laCokaNostra'],
      principal: 'organo',
      capas: ['cello'],
      plantilla: 'idaYVuelta',
    },
  },
  horrorClavecin: {
    nombre: 'Clavecín maldito',
    descripcion: 'Clavecín y coro sin letra, SP-1200, 80 BPM',
    categoria: 'oscuro',
    cambios: {
      estilo: 'oscuro',
      bpm: 80,
      tonica: 'F',
      modo: 'menor',
      animos: ['tenso', 'sucio'],
      texturas: ['sp1200'],
      referencias: ['laCokaNostra'],
      principal: 'clavecin',
      capas: ['coro'],
      exclusiones: SIN_PERCUSION_NI_BAJO,
      plantilla: 'idaYVuelta',
    },
  },

  // --- Épico orquestal ---
  jmtFlamencoBelico: {
    nombre: 'Flamenco bélico',
    descripcion: 'Al estilo Jedi Mind Tricks: guitarra flamenca, cuerdas y trompeta, 90 BPM',
    categoria: 'epico',
    cambios: {
      estilo: 'epicoOrquestal',
      bpm: 90,
      tonica: 'D',
      modo: 'menor',
      animos: ['epico', 'agresivo'],
      texturas: ['vinilo'],
      referencias: ['jediMindTricks'],
      principal: 'guitarraFlamenca',
      capas: ['seccionCuerdas', 'trompeta'],
      plantilla: 'capasProgresivas',
    },
  },
  jmtCoroOperistico: {
    nombre: 'Coro operístico',
    descripcion: 'Al estilo Jedi Mind Tricks: cuerdas, coro y piano, 86 BPM',
    categoria: 'epico',
    cambios: {
      estilo: 'epicoOrquestal',
      bpm: 86,
      tonica: 'Bb',
      modo: 'menor',
      animos: ['epico', 'melancolico'],
      texturas: ['vinilo'],
      referencias: ['jediMindTricks'],
      principal: 'seccionCuerdas',
      capas: ['coro', 'piano'],
      exclusiones: SIN_PERCUSION_NI_BAJO,
      plantilla: 'soloRepeticionCapa',
    },
  },
  jmtOrienteOscuro: {
    nombre: 'Oriente oscuro',
    descripcion: 'Al estilo Jedi Mind Tricks: oud y violín, cinta, 92 BPM',
    categoria: 'epico',
    cambios: {
      estilo: 'epicoOrquestal',
      bpm: 92,
      tonica: 'A',
      modo: 'menor',
      animos: ['tenso', 'epico'],
      texturas: ['cinta'],
      referencias: ['jediMindTricks'],
      principal: 'oud',
      capas: ['violin'],
      plantilla: 'idaYVuelta',
    },
  },
  marchaFaraones: {
    nombre: 'Marcha de los faraones',
    descripcion: 'Al estilo Army of the Pharaohs: trompeta, cuerdas y trombón, 93 BPM',
    categoria: 'epico',
    cambios: {
      estilo: 'epicoOrquestal',
      bpm: 93,
      tonica: 'C',
      modo: 'menor',
      animos: ['epico', 'agresivo'],
      texturas: ['saturado'],
      referencias: ['armyOfThePharaohs'],
      principal: 'trompeta',
      capas: ['seccionCuerdas', 'trombon'],
      plantilla: 'capasProgresivas',
    },
  },
  cuerdasEpicas: {
    nombre: 'Cuerdas épicas',
    descripcion: 'Al estilo Snowgoons: cuerdas, trompeta y cello, 84 BPM',
    categoria: 'epico',
    cambios: {
      estilo: 'epicoOrquestal',
      bpm: 84,
      tonica: 'C',
      modo: 'menor',
      animos: ['epico'],
      texturas: ['limpio'],
      referencias: ['snowgoons'],
      principal: 'seccionCuerdas',
      capas: ['trompeta', 'cello'],
      plantilla: 'capasProgresivas',
    },
  },
};

/** Filtros completos de un preset de la galería, con sus secciones generadas. */
export const filtrosDePunto = (id: IdPuntoPartida): Filtros => {
  const filtros: Filtros = { ...FILTROS_POR_DEFECTO, ...PUNTOS_PARTIDA[id].cambios, semilla: null };
  return {
    ...filtros,
    secciones: generarSecciones(filtros.plantilla, filtros.principal, filtros.capas),
  };
};
