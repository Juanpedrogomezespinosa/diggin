// Escalas y acordes para el piano roll y la tonalidad del proyecto. Las notas son números
// MIDI (60 = C3) y las tónicas, clases de nota de 0 (C) a 11 (B).

export const NOMBRES_TONICA = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
] as const;

export const ESCALAS = [
  { id: 'mayor', nombre: 'Mayor', intervalos: [0, 2, 4, 5, 7, 9, 11] },
  { id: 'menor', nombre: 'Menor natural', intervalos: [0, 2, 3, 5, 7, 8, 10] },
  { id: 'menorArmonica', nombre: 'Menor armónica', intervalos: [0, 2, 3, 5, 7, 8, 11] },
  { id: 'menorMelodica', nombre: 'Menor melódica', intervalos: [0, 2, 3, 5, 7, 9, 11] },
  { id: 'dorica', nombre: 'Dórica', intervalos: [0, 2, 3, 5, 7, 9, 10] },
  { id: 'frigia', nombre: 'Frigia', intervalos: [0, 1, 3, 5, 7, 8, 10] },
  { id: 'lidia', nombre: 'Lidia', intervalos: [0, 2, 4, 6, 7, 9, 11] },
  { id: 'mixolidia', nombre: 'Mixolidia', intervalos: [0, 2, 4, 5, 7, 9, 10] },
  { id: 'locria', nombre: 'Locria', intervalos: [0, 1, 3, 5, 6, 8, 10] },
  { id: 'pentaMayor', nombre: 'Pentatónica mayor', intervalos: [0, 2, 4, 7, 9] },
  { id: 'pentaMenor', nombre: 'Pentatónica menor', intervalos: [0, 3, 5, 7, 10] },
  { id: 'blues', nombre: 'Blues', intervalos: [0, 3, 5, 6, 7, 10] },
  { id: 'cromatica', nombre: 'Cromática', intervalos: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
] as const;
export type IdEscala = (typeof ESCALAS)[number]['id'];
export const IDS_ESCALA = ESCALAS.map((escala) => escala.id);

export type Tonalidad = { tonica: number; escala: IdEscala };
export const TONALIDAD_POR_DEFECTO: Tonalidad = { tonica: 0, escala: 'menor' };

export const ACORDES = [
  { id: 'mayor', nombre: 'Mayor', intervalos: [0, 4, 7] },
  { id: 'menor', nombre: 'Menor', intervalos: [0, 3, 7] },
  { id: 'disminuido', nombre: 'Disminuido', intervalos: [0, 3, 6] },
  { id: 'aumentado', nombre: 'Aumentado', intervalos: [0, 4, 8] },
  { id: 'sus2', nombre: 'Sus2', intervalos: [0, 2, 7] },
  { id: 'sus4', nombre: 'Sus4', intervalos: [0, 5, 7] },
  { id: 'quinta', nombre: 'Quinta (power)', intervalos: [0, 7, 12] },
  { id: 'sexta', nombre: '6', intervalos: [0, 4, 7, 9] },
  { id: 'menorSexta', nombre: 'm6', intervalos: [0, 3, 7, 9] },
  { id: 'septima', nombre: '7', intervalos: [0, 4, 7, 10] },
  { id: 'mayorSeptima', nombre: 'maj7', intervalos: [0, 4, 7, 11] },
  { id: 'menorSeptima', nombre: 'm7', intervalos: [0, 3, 7, 10] },
  { id: 'semidisminuido', nombre: 'm7♭5', intervalos: [0, 3, 6, 10] },
  { id: 'disminuidoSeptima', nombre: 'dim7', intervalos: [0, 3, 6, 9] },
  { id: 'add9', nombre: 'add9', intervalos: [0, 4, 7, 14] },
  { id: 'novena', nombre: '9', intervalos: [0, 4, 7, 10, 14] },
  { id: 'mayorNovena', nombre: 'maj9', intervalos: [0, 4, 7, 11, 14] },
  { id: 'menorNovena', nombre: 'm9', intervalos: [0, 3, 7, 10, 14] },
  { id: 'menorOncena', nombre: 'm11', intervalos: [0, 3, 7, 10, 14, 17] },
] as const;
export type IdAcorde = (typeof ACORDES)[number]['id'];

/**
 * Qué pone un clic en el piano roll: una nota, un acorde fijo o un acorde de la escala
 * (tríada o cuatriada que sale de apilar terceras dentro de la escala, como en FL).
 */
export type Herramienta =
  { tipo: 'nota' } | { tipo: 'acorde'; acorde: IdAcorde } | { tipo: 'diatonico'; notas: 3 | 4 };

/** Opciones de acorde: una nota, acordes de la escala o acordes fijos (piano roll y directo). */
export const OPCIONES_ACORDE: readonly { id: string; texto: string; herramienta: Herramienta }[] = [
  { id: 'nota', texto: 'Nota', herramienta: { tipo: 'nota' } },
  {
    id: 'triada',
    texto: 'Acorde de la escala (3)',
    herramienta: { tipo: 'diatonico', notas: 3 },
  },
  {
    id: 'cuatriada',
    texto: 'Acorde de la escala (4)',
    herramienta: { tipo: 'diatonico', notas: 4 },
  },
  ...ACORDES.map((acorde) => ({
    id: acorde.id,
    texto: `Acorde ${acorde.nombre}`,
    herramienta: { tipo: 'acorde', acorde: acorde.id } as const,
  })),
];

export const herramientaDe = (id: string): Herramienta =>
  OPCIONES_ACORDE.find((opcion) => opcion.id === id)?.herramienta ?? { tipo: 'nota' };

const claseDe = (nota: number): number => ((nota % 12) + 12) % 12;

const intervalosDe = (escala: IdEscala): readonly number[] =>
  ESCALAS.find((candidata) => candidata.id === escala)?.intervalos ?? [];

export const enEscala = (nota: number, { tonica, escala }: Tonalidad): boolean =>
  intervalosDe(escala).includes(claseDe(nota - tonica));

/** La nota de la escala más cercana (si empata, la de abajo). */
export const ajustarAEscala = (nota: number, tonalidad: Tonalidad): number => {
  for (let distancia = 0; distancia < 12; distancia += 1) {
    if (enEscala(nota - distancia, tonalidad)) return nota - distancia;
    if (enEscala(nota + distancia, tonalidad)) return nota + distancia;
  }
  return nota;
};

/** Grados de la escala hacia arriba desde `nota` (que se ajusta antes a la escala). */
const subirGrados = (nota: number, grados: number, tonalidad: Tonalidad): number => {
  let actual = ajustarAEscala(nota, tonalidad);
  for (let i = 0; i < grados; i += 1) {
    actual += 1;
    while (!enEscala(actual, tonalidad)) actual += 1;
  }
  return actual;
};

/**
 * Notas del acorde sobre `raiz`, en el orden de abajo arriba. La inversión sube las
 * notas de abajo una octava.
 */
export const notasAcorde = (
  raiz: number,
  herramienta: Herramienta,
  tonalidad: Tonalidad,
  inversion = 0,
): number[] => {
  let notas: number[];
  if (herramienta.tipo === 'nota') return [raiz];
  if (herramienta.tipo === 'acorde') {
    const intervalos = ACORDES.find((a) => a.id === herramienta.acorde)?.intervalos ?? [0];
    notas = intervalos.map((intervalo) => raiz + intervalo);
  } else {
    const base = ajustarAEscala(raiz, tonalidad);
    notas = Array.from({ length: herramienta.notas }, (_, i) =>
      subirGrados(base, i * 2, tonalidad),
    );
  }
  for (let i = 0; i < inversion % notas.length; i += 1) {
    const [primera, ...resto] = notas;
    if (primera !== undefined) notas = [...resto, primera + 12];
  }
  return notas;
};

/** Notas de la escala (clases de nota, desde la tónica). */
export const intervalosEscala = (escala: IdEscala): readonly number[] => intervalosDe(escala);

/**
 * Nota MIDI de un grado de la escala (0 = tónica; 7 = tónica una octava arriba en una
 * escala de 7 notas; admite negativos), con la tónica en la octava de `base`.
 */
export const notaDeGrado = ({ tonica, escala }: Tonalidad, grado: number, base: number): number => {
  const intervalos = intervalosDe(escala);
  const largo = intervalos.length || 1;
  const octava = Math.floor(grado / largo);
  const indice = ((grado % largo) + largo) % largo;
  const tonicaBase = base - claseDe(base - tonica);
  return tonicaBase + octava * 12 + (intervalos[indice] ?? 0);
};

/** Grado (con octavas) de una nota de la escala respecto a la tónica de la octava de `base`. */
export const gradoDeNota = (tonalidad: Tonalidad, nota: number, base: number): number => {
  const ajustada = ajustarAEscala(nota, tonalidad);
  const largo = intervalosDe(tonalidad.escala).length || 1;
  for (let grado = -largo * 6; grado <= largo * 6; grado += 1)
    if (notaDeGrado(tonalidad, grado, base) === ajustada) return grado;
  return 0;
};

/** Nombre corto de la tonalidad, por ejemplo "A Menor natural". */
export const textoTonalidad = ({ tonica, escala }: Tonalidad): string =>
  `${NOMBRES_TONICA[tonica] ?? '?'} ${ESCALAS.find((e) => e.id === escala)?.nombre ?? ''}`;
