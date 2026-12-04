import { crearEfecto, type Efecto } from '@/lib/mezcla/catalogo';

// Mesa de mezclas, como el mezclador de FL: pistas libres (cada pad elige la suya), cada
// una con 8 huecos de efecto, volumen, panorama y su salida (el máster u otra pista, que
// así hace de bus o de grupo) y envíos a pistas de efectos compartidos.

export const HUECOS_EFECTO = 8;
export const PISTAS_MEZCLA_MAXIMAS = 48;
export const ENVIOS_MAXIMOS = 4;
/** Colores de las pistas (se guarda el índice). */
export const COLORES_PISTA = [
  { nombre: 'Rojo', hex: '#ef4444' },
  { nombre: 'Naranja', hex: '#f97316' },
  { nombre: 'Amarillo', hex: '#facc15' },
  { nombre: 'Verde', hex: '#22c55e' },
  { nombre: 'Azul', hex: '#3b82f6' },
  { nombre: 'Morado', hex: '#a855f7' },
  { nombre: 'Rosa', hex: '#ec4899' },
  { nombre: 'Blanco', hex: '#f5f5f5' },
  { nombre: 'Negro', hex: '#0a0a0a' },
] as const;
export const ROJO = 0;
export const NARANJA = 1;
export const AMARILLO = 2;
export const VERDE = 3;
export const AZUL = 4;
export const MORADO = 5;
export const ROSA = 6;
export const BLANCO = 7;
export const NEGRO = 8;
export const colorPista = (indice: number): string =>
  (COLORES_PISTA[indice] ?? COLORES_PISTA[0]).hex;
export const LIMITES_MEZCLA = {
  volumen: { minimo: -60, maximo: 12 },
  pan: { minimo: -1, maximo: 1 },
  envio: { minimo: 0, maximo: 1 },
} as const;

/** Hueco de efecto: vacío (null) o con un efecto. */
export type Hueco = Efecto | null;

export type Envio = {
  /** Id de la pista que recibe (una pista de efectos: reverb, delay…). */
  destino: string;
  /** Cuánto se manda, de 0 a 1 (después del fader). */
  nivel: number;
};

export type PistaMezcla = {
  id: string;
  nombre: string;
  /** Índice en COLORES_PISTA. */
  color: number;
  /** dB. */
  volumen: number;
  pan: number;
  silenciada: boolean;
  /** Pista a la que va su sonido (bus o grupo), o null para el máster. */
  salida: string | null;
  envios: Envio[];
  efectos: Hueco[];
};

export type Mezclador = {
  pistas: PistaMezcla[];
  master: { volumen: number; efectos: Hueco[] };
};

/** Las pistas «Bus 1» y «Bus 2» tienen estos ids: son las que manejan las ruletas de la MPD. */
export const ID_BUS_1 = 'bus1';
export const ID_BUS_2 = 'bus2';

export const huecosVacios = (): Hueco[] => Array.from({ length: HUECOS_EFECTO }, () => null);

export const crearPistaMezcla = (id: string, nombre: string, color = 0): PistaMezcla => ({
  id,
  nombre,
  color,
  volumen: 0,
  pan: 0,
  silenciada: false,
  salida: null,
  envios: [],
  efectos: huecosVacios(),
});

/** Con un efecto en el primer hueco. */
const conEfecto = (pista: PistaMezcla, efecto: Efecto): PistaMezcla => ({
  ...pista,
  efectos: [efecto, ...pista.efectos.slice(1)],
});

/** Efecto con algunos controles cambiados (por su posición). */
const efectoCon = (tipo: Efecto['tipo'], cambios: Record<number, number>): Efecto => {
  const efecto = crearEfecto(tipo);
  return {
    ...efecto,
    parametros: efecto.parametros.map((valor, indice) => cambios[indice] ?? valor),
  };
};

/** Los buses de la plantilla, de izquierda a derecha: van a los faders de la MPD. */
export const BUSES_PLANTILLA = [
  { id: 'bus-bateria', nombre: 'Bus Batería' },
  { id: 'bus-bajo', nombre: 'Bus Bajo' },
  { id: 'bus-samples', nombre: 'Bus Samples' },
  { id: 'bus-fx', nombre: 'Bus FX' },
] as const;
const [BUS_BATERIA, BUS_BAJO, BUS_SAMPLES, BUS_FX] = BUSES_PLANTILLA;

type GrupoPlantilla = {
  color: number;
  bus: { id: string; nombre: string } | null;
  pistas: { id: string; nombre: string; efecto?: Efecto }[];
};

/**
 * Plantilla de mezcla: los grupos de izquierda a derecha, cada uno de su color y con su
 * bus (en negro) al final. Las pistas «Delay» y «Reverb» del grupo FX son las de las
 * ruletas de la MPD (los antiguos Bus 1 y Bus 2).
 */
const GRUPOS_PLANTILLA: GrupoPlantilla[] = [
  {
    color: ROJO,
    bus: BUS_BATERIA,
    pistas: [
      { id: 'bombo', nombre: 'Bombo' },
      { id: 'caja', nombre: 'Caja' },
      { id: 'clap', nombre: 'Clap' },
      { id: 'hihat', nombre: 'Hihat' },
      { id: 'hihat2', nombre: 'Hihat 2' },
      { id: 'ohat', nombre: 'Open hat' },
      { id: 'percs', nombre: 'Percs' },
      { id: 'ride', nombre: 'Ride' },
      { id: 'break', nombre: 'Break' },
      { id: 'tom', nombre: 'Tom' },
      { id: 'crash', nombre: 'Crash' },
      { id: 'reverse', nombre: 'Reverse' },
    ],
  },
  {
    color: AMARILLO,
    bus: BUS_BAJO,
    pistas: [
      { id: 'bass', nombre: 'Bass' },
      // Paralelas: el bajo les manda por envío y las tres salen por el bus
      {
        id: 'bass-distorsion',
        nombre: 'Bass distorsión',
        efecto: efectoCon('saturacion', { 0: 0.75, 1: 0.6, 2: 1 }),
      },
      {
        id: 'bass-comp',
        nombre: 'Bass comp',
        efecto: efectoCon('compresor', { 0: 0.7, 1: 0.85, 2: 0.25, 3: 0.2, 4: 0.4 }),
      },
    ],
  },
  {
    color: VERDE,
    bus: BUS_SAMPLES,
    pistas: [
      { id: 'sample', nombre: 'Sample' },
      { id: 'sample2', nombre: 'Sample 2' },
      { id: 'sample-vocal', nombre: 'Sample vocal' },
      { id: 'sample-vocal2', nombre: 'Sample vocal 2' },
    ],
  },
  { color: AZUL, bus: null, pistas: [{ id: 'teclas', nombre: 'Teclas' }] },
  { color: ROSA, bus: null, pistas: [{ id: 'sintes', nombre: 'Sintetizadores' }] },
  { color: NARANJA, bus: null, pistas: [{ id: 'cuerdas', nombre: 'Cuerdas' }] },
  { color: MORADO, bus: null, pistas: [{ id: 'vientos', nombre: 'Vientos' }] },
  {
    color: BLANCO,
    bus: BUS_FX,
    pistas: [
      { id: ID_BUS_1, nombre: 'Delay', efecto: crearEfecto('delay') },
      { id: ID_BUS_2, nombre: 'Reverb', efecto: crearEfecto('reverb') },
    ],
  },
];

export const crearMezclador = (): Mezclador => {
  const pistas: PistaMezcla[] = [];
  for (const grupo of GRUPOS_PLANTILLA) {
    for (const datos of grupo.pistas) {
      const pista = {
        ...crearPistaMezcla(datos.id, datos.nombre, grupo.color),
        salida: grupo.bus?.id ?? null,
      };
      pistas.push(datos.efecto === undefined ? pista : conEfecto(pista, datos.efecto));
    }
    if (grupo.bus !== null) pistas.push(crearPistaMezcla(grupo.bus.id, grupo.bus.nombre, NEGRO));
  }
  const bajo = pistas.find((pista) => pista.id === 'bass');
  if (bajo !== undefined)
    bajo.envios = [
      { destino: 'bass-distorsion', nivel: 0.3 },
      { destino: 'bass-comp', nivel: 0.3 },
    ];
  return { pistas, master: { volumen: 0, efectos: huecosVacios() } };
};

/**
 * Pista de la plantilla que le toca a un pad por el nombre de su sonido (null si ninguna).
 * Los cortes de un sample sin nombre reconocible van a «Sample».
 */
export const pistaPorNombre = (nombre: string, esCorte: boolean): string | null => {
  const n = nombre
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const tiene = (...palabras: string[]): boolean => palabras.some((palabra) => n.includes(palabra));
  if (tiene('reverse', 'rev ')) return 'reverse';
  if (tiene('bombo', 'kick', 'bd')) return 'bombo';
  if (tiene('caja', 'snare', 'rim')) return 'caja';
  if (tiene('clap', 'palmada')) return 'clap';
  if (tiene('abierto', 'open', 'ohat', 'oh ')) return 'ohat';
  if (tiene('charles', 'hihat', 'hi-hat', 'hat', 'hh')) return 'hihat';
  if (tiene('ride')) return 'ride';
  if (tiene('crash', 'platillo', 'cymbal')) return 'crash';
  if (tiene('tom')) return 'tom';
  if (tiene('break')) return 'break';
  if (
    tiene(
      'conga',
      'bongo',
      'cencerro',
      'cowbell',
      'shaker',
      'perc',
      'chasquido',
      'snap',
      'zap',
      'tamb',
    )
  )
    return 'percs';
  if (tiene('bass', 'bajo', '808')) return 'bass';
  if (tiene('vocal', 'voz', 'vox')) return 'sample-vocal';
  if (tiene('teclas', 'keys', 'piano', 'rhodes')) return 'teclas';
  if (tiene('synth', 'sinte', 'pad ', 'lead')) return 'sintes';
  if (tiene('cuerda', 'string', 'violin')) return 'cuerdas';
  if (tiene('viento', 'brass', 'sax', 'trompeta', 'flauta', 'horn')) return 'vientos';
  return esCorte ? 'sample' : null;
};

/** La cadena de salidas de una pista (sus buses, en orden), sin contarla a ella. */
export const cadenaSalida = (mezclador: Mezclador, id: string): string[] => {
  const cadena: string[] = [];
  let actual = mezclador.pistas.find((pista) => pista.id === id)?.salida ?? null;
  while (actual !== null && !cadena.includes(actual) && actual !== id) {
    cadena.push(actual);
    actual = mezclador.pistas.find((pista) => pista.id === actual)?.salida ?? null;
  }
  return cadena;
};

/**
 * Pistas a las que puede ir el sonido de `id` (salida o envío) sin hacer un círculo: ni
 * ella misma ni ninguna que ya le mande su sonido.
 */
export const destinosPosibles = (mezclador: Mezclador, id: string): PistaMezcla[] =>
  mezclador.pistas.filter(
    (pista) =>
      pista.id !== id &&
      !cadenaSalida(mezclador, pista.id).includes(id) &&
      !pista.envios.some((envio) => envio.destino === id),
  );

/**
 * Pistas que se oyen con los solos puestos: las que tienen solo, las que les mandan su
 * sonido, los buses por los que sale y las pistas de efectos a las que manda (para que el
 * solo suene como en la mezcla). null si no hay ningún solo.
 */
export const pistasAudibles = (
  mezclador: Mezclador,
  solos: ReadonlySet<string>,
): ReadonlySet<string> | null => {
  if (solos.size === 0) return null;
  const audibles = new Set<string>();
  for (const id of solos) {
    audibles.add(id);
    for (const bus of cadenaSalida(mezclador, id)) audibles.add(bus);
  }
  for (const pista of mezclador.pistas)
    if (cadenaSalida(mezclador, pista.id).some((bus) => solos.has(bus))) audibles.add(pista.id);
  // Las pistas de efectos a las que mandan (la reverb del solo también se oye), y sus buses
  for (const pista of mezclador.pistas)
    if (audibles.has(pista.id))
      for (const envio of pista.envios) {
        audibles.add(envio.destino);
        for (const bus of cadenaSalida(mezclador, envio.destino)) audibles.add(bus);
      }
  return audibles;
};
