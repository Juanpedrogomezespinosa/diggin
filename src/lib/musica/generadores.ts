import { crearAleatorio } from '@/lib/aleatorio';
import {
  enEscala,
  gradoDeNota,
  intervalosEscala,
  notaDeGrado,
  type Tonalidad,
} from '@/lib/musica/teoria';

// Generadores del piano roll: progresiones, acordes, arpegios, rolls de charles y melodías.
// Todo sale de la tonalidad del proyecto y de una semilla: la misma semilla da lo mismo.
// Las posiciones van en pasos (semicorcheas) y las notas en números MIDI absolutos.

export type NotaGenerada = { inicio: number; duracion: number; nota: number; velocidad: number };

/** Nota de entrada (las elegidas en el piano roll), ya en MIDI absoluto. */
export type NotaEntrada = NotaGenerada;

const azarCon = (semilla: number) => crearAleatorio(semilla);

const limitarVelocidad = (v: number): number => Math.round(Math.min(127, Math.max(1, v)));

/** Elige un valor con pesos (los pesos no tienen que sumar 1). */
const elegirConPeso = <T>(azar: () => number, opciones: readonly (readonly [T, number])[]): T => {
  const total = opciones.reduce((suma, [, peso]) => suma + peso, 0);
  let tirada = azar() * total;
  for (const [valor, peso] of opciones) {
    tirada -= peso;
    if (tirada <= 0) return valor;
  }
  const ultima = opciones[opciones.length - 1];
  if (ultima === undefined) throw new Error('Sin opciones');
  return ultima[0];
};

/** Acorde de la escala sobre un grado: terceras apiladas (3 o 4 notas). */
const acordeDeGrado = (
  tonalidad: Tonalidad,
  grado: number,
  notas: number,
  base: number,
): number[] => Array.from({ length: notas }, (_, i) => notaDeGrado(tonalidad, grado + i * 2, base));

/**
 * Conducción de voces: entre las inversiones y octavas del acorde, la que queda más cerca
 * del anterior (así los acordes no saltan, como los tocaría un pianista).
 */
const voicingCercano = (
  acorde: readonly number[],
  anterior: readonly number[] | null,
): number[] => {
  if (anterior === null || anterior.length === 0) return [...acorde];
  const centro = anterior.reduce((suma, n) => suma + n, 0) / anterior.length;
  let mejor = [...acorde];
  let distancia = Number.POSITIVE_INFINITY;
  for (let inversion = 0; inversion < acorde.length; inversion += 1) {
    const invertido = acorde.map((n, i) => (i < inversion ? n + 12 : n)).sort((a, b) => a - b);
    for (const octava of [-12, 0, 12]) {
      const candidato = invertido.map((n) => n + octava);
      const media = candidato.reduce((suma, n) => suma + n, 0) / candidato.length;
      if (Math.abs(media - centro) < distancia) {
        distancia = Math.abs(media - centro);
        mejor = candidato;
      }
    }
  }
  return mejor;
};

// --- Progresiones ---

export const PROGRESIONES = [
  { id: 'aleatoria', nombre: 'Aleatoria (con reglas de armonía)', grados: [] },
  { id: 'pop', nombre: 'Pop · I–V–vi–IV', grados: [0, 4, 5, 3] },
  { id: 'epica', nombre: 'Épica · i–VI–III–VII', grados: [0, 5, 2, 6] },
  { id: 'andaluza', nombre: 'Andaluza · i–VII–VI–V', grados: [0, 6, 5, 4] },
  { id: 'soul', nombre: 'Soul · i–iv–v–i', grados: [0, 3, 4, 0] },
  { id: 'lofi', nombre: 'Lo-fi · IV–iii–ii–I', grados: [3, 2, 1, 0] },
  { id: 'jazz', nombre: 'Jazz · ii–V–I–I', grados: [1, 4, 0, 0] },
  { id: 'oscura', nombre: 'Oscura · i–ii–v–i', grados: [0, 1, 4, 0] },
  { id: 'trap', nombre: 'Trap · i–i–VI–V', grados: [0, 0, 5, 4] },
] as const;
export type IdProgresion = (typeof PROGRESIONES)[number]['id'];

/** A qué grados suele ir cada grado (armonía funcional), con su peso. */
const SIGUIENTES: Record<number, readonly (readonly [number, number])[]> = {
  0: [
    [3, 3],
    [4, 3],
    [5, 3],
    [1, 2],
    [2, 1],
    [6, 1],
  ],
  1: [
    [4, 5],
    [6, 2],
    [3, 1],
  ],
  2: [
    [5, 4],
    [3, 3],
    [1, 1],
  ],
  3: [
    [4, 4],
    [0, 3],
    [1, 2],
    [6, 1],
  ],
  4: [
    [0, 6],
    [5, 3],
    [3, 1],
  ],
  5: [
    [3, 4],
    [1, 3],
    [4, 2],
    [2, 1],
  ],
  6: [
    [0, 4],
    [2, 2],
    [5, 2],
  ],
};

export const RITMOS_ACORDE = ['sostenido', 'pulsos', 'stabs'] as const;
export type RitmoAcorde = (typeof RITMOS_ACORDE)[number];
export const TEXTO_RITMO_ACORDE: Record<RitmoAcorde, string> = {
  sostenido: 'Sostenidos',
  pulsos: 'En cada pulso',
  stabs: 'Stabs sincopados',
};

export type OpcionesProgresion = {
  tonalidad: Tonalidad;
  progresion: IdProgresion;
  compases: number;
  pasosPorCompas: number;
  acordesPorCompas: 1 | 2;
  notasPorAcorde: 3 | 4;
  /** Nota alrededor de la que van los acordes. */
  base: number;
  ritmo: RitmoAcorde;
  /** Añade la fundamental una octava abajo. */
  conBajo: boolean;
  semilla: number;
};

export const generarProgresion = (o: OpcionesProgresion): NotaGenerada[] => {
  const azar = azarCon(o.semilla);
  const total = o.compases * o.acordesPorCompas;
  const grados: number[] = [];
  const fija = PROGRESIONES.find((p) => p.id === o.progresion)?.grados ?? [];
  for (let i = 0; i < total; i += 1) {
    if (fija.length > 0) grados.push(fija[i % fija.length] ?? 0);
    else if (i === 0) grados.push(0);
    else if (i === total - 1)
      grados.push(
        elegirConPeso(azar, [
          [0, 3],
          [4, 2],
        ]),
      );
    else grados.push(elegirConPeso(azar, SIGUIENTES[grados[i - 1] ?? 0] ?? [[0, 1]]));
  }
  const largoAcorde = o.pasosPorCompas / o.acordesPorCompas;
  // Golpes de los stabs: un ritmo por compás, sacado de la semilla y repetido
  const stabs = Array.from({ length: largoAcorde }, (_, paso) =>
    paso === 0 ? true : azar() < (paso % 2 === 0 ? 0.35 : 0.2),
  );
  const notas: NotaGenerada[] = [];
  let anterior: number[] | null = null;
  grados.forEach((grado, i) => {
    const voicing = voicingCercano(
      acordeDeGrado(o.tonalidad, grado, o.notasPorAcorde, o.base),
      anterior,
    );
    anterior = voicing;
    const inicio = i * largoAcorde;
    const golpes: { inicio: number; duracion: number }[] = [];
    if (o.ritmo === 'sostenido') golpes.push({ inicio, duracion: largoAcorde });
    else if (o.ritmo === 'pulsos')
      for (let p = 0; p < largoAcorde; p += 4) golpes.push({ inicio: inicio + p, duracion: 3 });
    else
      stabs.forEach((suena, p) => {
        if (suena) golpes.push({ inicio: inicio + p, duracion: 1 });
      });
    for (const golpe of golpes) {
      const velocidad = limitarVelocidad(92 + (azar() - 0.5) * 16);
      for (const nota of voicing) notas.push({ ...golpe, nota, velocidad });
      if (o.conBajo)
        notas.push({
          ...golpe,
          nota: notaDeGrado(o.tonalidad, grado, o.base) - 12,
          velocidad: limitarVelocidad(velocidad + 6),
        });
    }
  });
  return notas;
};

// --- Acordes sobre notas ---

/**
 * Convierte cada nota en el acorde de la escala que sale de ella (la nota queda de
 * fundamental). Con conducción de voces, las inversiones van cerca unas de otras.
 */
export const acordesSobreNotas = (
  entrada: readonly NotaEntrada[],
  tonalidad: Tonalidad,
  notasPorAcorde: 3 | 4,
  conducir: boolean,
): NotaGenerada[] => {
  const ordenadas = [...entrada].sort((a, b) => a.inicio - b.inicio);
  const notas: NotaGenerada[] = [];
  let anterior: number[] | null = null;
  for (const nota of ordenadas) {
    const grado = gradoDeNota(tonalidad, nota.nota, nota.nota);
    const acorde = acordeDeGrado(tonalidad, grado, notasPorAcorde, nota.nota);
    const voicing: number[] = conducir ? voicingCercano(acorde, anterior) : acorde;
    anterior = voicing;
    for (const n of voicing) notas.push({ ...nota, nota: n });
  }
  return notas;
};

// --- Arpegios ---

export const PATRONES_ARPEGIO = ['arriba', 'abajo', 'arribaAbajo', 'aleatorio', 'acorde'] as const;
export type PatronArpegio = (typeof PATRONES_ARPEGIO)[number];
export const TEXTO_PATRON_ARPEGIO: Record<PatronArpegio, string> = {
  arriba: 'Arriba',
  abajo: 'Abajo',
  arribaAbajo: 'Arriba y abajo',
  aleatorio: 'Aleatorio',
  acorde: 'Fundamental y acorde',
};

export type OpcionesArpegio = {
  tonalidad: Tonalidad;
  patron: PatronArpegio;
  /** Cada cuánto suena una nota, en pasos (0,5 = 1/32; 1 = 1/16; 2 = 1/8…). */
  paso: number;
  /** Octavas que recorre (1 a 3). */
  octavas: number;
  /** De 0,1 a 1: cuánto dura cada nota respecto al paso. */
  gate: number;
  semilla: number;
};

/**
 * Arpegia las notas: las que empiezan a la vez son un acorde y se tocan una a una durante
 * lo que dura. Una nota sola se arpegia con su acorde de la escala.
 */
export const arpegiar = (entrada: readonly NotaEntrada[], o: OpcionesArpegio): NotaGenerada[] => {
  const azar = azarCon(o.semilla);
  const grupos = new Map<number, NotaEntrada[]>();
  for (const nota of entrada) {
    const clave = Math.round(nota.inicio * 100) / 100;
    grupos.set(clave, [...(grupos.get(clave) ?? []), nota]);
  }
  const notas: NotaGenerada[] = [];
  for (const [inicio, grupo] of grupos) {
    let alturas = [...new Set(grupo.map((n) => n.nota))].sort((a, b) => a - b);
    if (alturas.length === 1 && alturas[0] !== undefined) {
      const raiz = alturas[0];
      alturas = acordeDeGrado(o.tonalidad, gradoDeNota(o.tonalidad, raiz, raiz), 3, raiz);
    }
    const escalera: number[] = [];
    for (let octava = 0; octava < Math.max(1, o.octavas); octava += 1)
      for (const altura of alturas) escalera.push(altura + octava * 12);
    let orden: number[];
    switch (o.patron) {
      case 'abajo':
        orden = [...escalera].reverse();
        break;
      case 'arribaAbajo':
        orden = [...escalera, ...escalera.slice(1, -1).reverse()];
        break;
      case 'acorde':
        // Fundamental y luego el resto, alternando (como un Alberti)
        orden = escalera.flatMap((n, i) => (i === 0 ? [] : [escalera[0] ?? n, n]));
        if (orden.length === 0) orden = escalera;
        break;
      default:
        orden = escalera;
    }
    const duracion = Math.max(...grupo.map((n) => n.duracion));
    const velocidad = Math.max(...grupo.map((n) => n.velocidad));
    const golpes = Math.max(1, Math.floor(duracion / o.paso + 0.001));
    for (let i = 0; i < golpes; i += 1) {
      const nota =
        o.patron === 'aleatorio'
          ? (escalera[Math.floor(azar() * escalera.length)] ?? alturas[0] ?? 60)
          : (orden[i % orden.length] ?? 60);
      notas.push({
        inicio: inicio + i * o.paso,
        duracion: Math.max(0.05, o.paso * o.gate),
        nota,
        // El primer golpe de cada pulso, un poco más fuerte
        velocidad: limitarVelocidad(
          velocidad * ((inicio + i * o.paso) % 4 === 0 ? 1 : 0.85) + (azar() - 0.5) * 8,
        ),
      });
    }
  }
  return notas;
};

// --- Rolls de charles ---

export type OpcionesRolls = {
  desde: number;
  hasta: number;
  /** Ritmo base en pasos: 2 = corcheas, 1 = semicorcheas. */
  base: number;
  /** De 0 a 1: cuántos golpes base se convierten en roll. */
  densidad: number;
  /** Tono de la nota (la del pad, normalmente). */
  nota: number;
  /** Los rolls suben de tono, como en el trap. */
  subirTono: boolean;
  semilla: number;
};

/** Subdivisiones de un roll: cuántos golpes caben en un golpe base. */
const TIPOS_ROLL = [
  [2, 4],
  [3, 4],
  [4, 2],
  [6, 1],
] as const;

/**
 * Charles de trap: un ritmo base con acentos y, al azar, rolls (tresillos, fusas…) con
 * crescendo y, si se quiere, subiendo de tono. A veces el roll ocupa dos golpes base.
 */
export const generarRolls = (o: OpcionesRolls): NotaGenerada[] => {
  const azar = azarCon(o.semilla);
  const notas: NotaGenerada[] = [];
  let posicion = o.desde;
  while (posicion < o.hasta - 0.001) {
    const enPulso = Math.abs(posicion % 4) < 0.001;
    const acento = enPulso ? 112 : 84;
    // Los rolls caen más en la segunda mitad del compás, como en los beats de trap
    const probabilidad = o.densidad * (posicion % 16 >= 8 ? 1.3 : 0.7);
    if (posicion > o.desde && azar() < probabilidad) {
      const golpesBase = azar() < 0.3 && posicion + o.base * 2 <= o.hasta ? 2 : 1;
      const subdivision = elegirConPeso(azar, TIPOS_ROLL);
      const golpes = subdivision * golpesBase;
      const largo = (o.base * golpesBase) / golpes;
      for (let i = 0; i < golpes; i += 1) {
        const avance = i / Math.max(1, golpes - 1);
        notas.push({
          inicio: posicion + i * largo,
          duracion: Math.max(0.05, largo * 0.9),
          nota: o.nota + (o.subirTono ? Math.round(avance * 5) : 0),
          velocidad: limitarVelocidad(58 + avance * 54 + (azar() - 0.5) * 8),
        });
      }
      posicion += o.base * golpesBase;
      continue;
    }
    notas.push({
      inicio: posicion,
      duracion: Math.max(0.05, o.base * 0.5),
      nota: o.nota,
      velocidad: limitarVelocidad(acento + (azar() - 0.5) * 14),
    });
    posicion += o.base;
  }
  return notas;
};

// --- Melodías ---

export type OpcionesMelodia = {
  tonalidad: Tonalidad;
  compases: number;
  pasosPorCompas: number;
  /** Rejilla en pasos: 1 = semicorcheas, 2 = corcheas. */
  rejilla: number;
  /** De 0 a 1: cuántas notas (0,2 tranquila, 0,8 muy movida). */
  densidad: number;
  /** Nota central de la melodía. */
  base: number;
  /** Semitonos hacia arriba y hacia abajo que puede alejarse de la base. */
  rango: number;
  semilla: number;
};

/**
 * Melodía en la escala con forma de frase: un motivo (compás A), su repetición, una
 * variación (A') y un final que resuelve en la tónica, como se compone una frase de 4
 * compases. Casi todo son pasos de grado, con algún salto y vuelta; en los tiempos fuertes
 * prefiere notas del acorde de tónica.
 */
export const generarMelodia = (o: OpcionesMelodia): NotaGenerada[] => {
  const azar = azarCon(o.semilla);
  const largoEscala = intervalosEscala(o.tonalidad.escala).length || 7;
  const minimo = o.base - o.rango;
  const maximo = o.base + o.rango;

  // Ritmo del motivo (un compás): los tiempos fuertes suenan más a menudo
  const ritmoMotivo: number[] = [];
  for (let paso = 0; paso < o.pasosPorCompas; paso += o.rejilla) {
    const fuerza = paso % 4 === 0 ? 1.4 : paso % 2 === 0 ? 1 : 0.6;
    if (paso === 0 || azar() < o.densidad * fuerza) ritmoMotivo.push(paso);
  }

  const gradoEnRango = (grado: number): number => {
    let g = grado;
    while (notaDeGrado(o.tonalidad, g, o.base) > maximo) g -= largoEscala;
    while (notaDeGrado(o.tonalidad, g, o.base) < minimo) g += largoEscala;
    return g;
  };

  /** Camina por la escala desde `grado`: devuelve los grados de cada golpe. */
  const caminar = (desde: number, golpes: readonly number[]): number[] => {
    const grados: number[] = [];
    let actual = desde;
    let saltoPendiente = 0;
    for (const paso of golpes) {
      if (grados.length > 0) {
        if (saltoPendiente !== 0) {
          // Tras un salto, se vuelve por grado en sentido contrario
          actual -= Math.sign(saltoPendiente);
          saltoPendiente = 0;
        } else {
          const movimiento = elegirConPeso(azar, [
            [1, 3],
            [-1, 3],
            [2, 1.4],
            [-2, 1.4],
            [0, 1],
            [3, 0.4],
            [-3, 0.4],
            [4, 0.3],
            [-4, 0.3],
          ]);
          actual += movimiento;
          if (Math.abs(movimiento) >= 3) saltoPendiente = movimiento;
        }
        // En los tiempos fuertes, mejor una nota del acorde de tónica (grados 0, 2 y 4)
        if (paso % 4 === 0) {
          const enAcorde = ((actual % largoEscala) + largoEscala) % largoEscala;
          if (![0, 2, 4].includes(enAcorde) && azar() < 0.65) actual += azar() < 0.5 ? 1 : -1;
        }
      }
      actual = gradoEnRango(actual);
      grados.push(actual);
    }
    return grados;
  };

  const motivo = caminar(0, ritmoMotivo);
  const notas: NotaGenerada[] = [];
  for (let compas = 0; compas < o.compases; compas += 1) {
    const enFrase = compas % 4;
    const ultimo = compas === o.compases - 1;
    let ritmo = ritmoMotivo;
    let grados: number[];
    if (enFrase === 0) grados = motivo;
    else if (enFrase === 1 && !ultimo)
      // Repetición con el final cambiado
      grados = [...motivo.slice(0, -1), ...caminar(motivo[motivo.length - 1] ?? 0, [0])];
    else if (enFrase === 2 && !ultimo)
      // Variación: el motivo una tercera arriba (o abajo si no cabe)
      grados = motivo.map((g) => gradoEnRango(g + 2));
    else {
      // Cadencia: notas que bajan hacia la tónica y la tónica larga al final
      ritmo = ritmoMotivo.filter((p) => p < o.pasosPorCompas / 2);
      if (ritmo.length === 0) ritmo = [0];
      const llegada = gradoEnRango(0);
      grados = ritmo.map((_, i) => gradoEnRango(llegada + (ritmo.length - i)));
      ritmo = [...ritmo, o.pasosPorCompas / 2];
      grados = [...grados, llegada];
    }
    ritmo.forEach((paso, i) => {
      const siguiente = ritmo[i + 1] ?? o.pasosPorCompas;
      const legato = azar() < 0.75;
      const nota = notaDeGrado(o.tonalidad, grados[i] ?? 0, o.base);
      if (!enEscala(nota, o.tonalidad)) return;
      notas.push({
        inicio: compas * o.pasosPorCompas + paso,
        duracion: Math.max(0.5, (siguiente - paso) * (legato ? 0.95 : 0.5)),
        nota,
        velocidad: limitarVelocidad((paso % 4 === 0 ? 104 : 88) + (azar() - 0.5) * 14),
      });
    });
  }
  return notas;
};
