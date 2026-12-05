import { crearAleatorio } from '@/lib/aleatorio';
import {
  crearId,
  datosDeFila,
  esDeFila,
  type DatosNota,
  type Fila,
  type Nota,
} from '@/lib/secuenciador/formato';
import { normalizar } from '@/lib/texto';

// Herramientas de patrón del Channel Rack: desplazar, duplicar, rellenar cada N pasos,
// humanizar y batería aleatoria. Son funciones puras sobre la lista de notas.

/** Mueve las notas (de una fila o de todas) `pasos` a izquierda o derecha, dando la vuelta. */
export const desplazarNotas = (
  notas: readonly Nota[],
  largo: number,
  pasos: number,
  fila: Fila | null,
): Nota[] =>
  notas.map((nota) =>
    fila !== null && !esDeFila(nota, fila)
      ? nota
      : { ...nota, inicio: (((nota.inicio + pasos) % largo) + largo) % largo },
  );

/** Copia las notas detrás de sí mismas: el patrón pasa a durar el doble. */
export const duplicarNotas = (notas: readonly Nota[], largo: number): Nota[] => [
  ...notas,
  ...notas
    .filter((nota) => nota.inicio < largo)
    .map((nota) => ({ ...nota, id: crearId(), inicio: nota.inicio + largo })),
];

/** Un golpe cada `cada` pasos en la fila (el «Fill each» de FL), desde `desde`. */
export const rellenarCada = (fila: Fila, largo: number, cada: number, desde = 0): DatosNota[] => {
  const datos: DatosNota[] = [];
  for (let paso = desde; paso < largo; paso += Math.max(1, cada))
    datos.push({ ...datosDeFila(fila), inicio: paso, duracion: 1, tono: 0, velocidad: 100 });
  return datos;
};

export type OpcionesHumanizar = {
  /** Desplazamiento máximo, en pasos (0,1 = una décima de semicorchea). */
  tiempo: number;
  /** Variación máxima de velocidad (de 0 a 127). */
  velocidad: number;
  semilla: number;
};

/** Pequeñas variaciones de tiempo y velocidad, para que no suene a máquina. */
export const humanizarNotas = (
  notas: readonly Nota[],
  incluir: (nota: Nota) => boolean,
  { tiempo, velocidad, semilla }: OpcionesHumanizar,
): Nota[] => {
  const azar = crearAleatorio(semilla);
  return notas.map((nota) => {
    if (!incluir(nota)) return nota;
    // Más cerca del centro que de los extremos (suma de dos tiradas)
    const desvio = (azar() + azar() - 1) * tiempo;
    const cambioVelocidad = (azar() + azar() - 1) * velocidad;
    return {
      ...nota,
      inicio: Math.max(0, nota.inicio + desvio),
      velocidad: Math.round(Math.min(127, Math.max(1, nota.velocidad + cambioVelocidad))),
    };
  });
};

// --- Batería aleatoria ---

export const ROLES_BATERIA = [
  'bombo',
  'caja',
  'charles',
  'abierto',
  'platillo',
  'tom',
  'percusion',
] as const;
export type RolBateria = (typeof ROLES_BATERIA)[number];

const PALABRAS_ROL: readonly (readonly [RolBateria, readonly string[]])[] = [
  ['abierto', ['abierto', 'open', 'oh']],
  ['charles', ['charles', 'hat', 'hh', 'hihat', 'shaker']],
  ['bombo', ['bombo', 'kick', 'bd', '808']],
  ['caja', ['caja', 'snare', 'sd', 'clap', 'palmas', 'rim', 'chasquido', 'snap']],
  ['platillo', ['platillo', 'crash', 'ride', 'cymbal', 'plato']],
  ['tom', ['tom']],
];

/** Qué hace un pad en una batería, por su nombre (si no se sabe, percusión). */
export const rolDePad = (nombre: string): RolBateria => {
  const texto = normalizar(nombre);
  const palabras = texto.split(/[^a-z0-9]+/).filter((p) => p !== '');
  for (const [rol, claves] of PALABRAS_ROL)
    if (claves.some((clave) => palabras.includes(clave) || texto.includes(clave))) return rol;
  return 'percusion';
};

/**
 * Golpes de un pad según su papel: bombo en los tiempos fuertes con alguna síncopa, caja
 * en 2 y 4 con notas fantasma, charles en corcheas o semicorcheas con acentos…
 * `densidad` de 0 a 1 decide cuánto relleno lleva.
 */
export const bateriaAleatoria = (
  fila: number,
  rol: RolBateria,
  largo: number,
  densidad: number,
  semilla: number,
): DatosNota[] => {
  const azar = crearAleatorio(semilla);
  const datos: DatosNota[] = [];
  const golpe = (inicio: number, velocidad: number, extra: Partial<DatosNota> = {}): void => {
    datos.push({
      fila,
      inicio,
      duracion: 1,
      tono: 0,
      velocidad: Math.round(Math.min(127, Math.max(1, velocidad + (azar() - 0.5) * 12))),
      ...extra,
    });
  };
  // Las decisiones de un compás se repiten, con alguna variación en el último
  const decisiones = Array.from({ length: 16 }, () => azar());
  const enCompas = (paso: number): number => decisiones[paso % 16] ?? 0;
  const ultimoCompas = (paso: number): boolean => paso >= largo - 16;
  for (let paso = 0; paso < largo; paso += 1) {
    const enPulso = paso % 4;
    const tirada = ultimoCompas(paso) && azar() < 0.3 ? azar() : enCompas(paso);
    switch (rol) {
      case 'bombo':
        if (paso % 16 === 0) golpe(paso, 118);
        else if (paso % 16 === 8 && tirada < 0.7) golpe(paso, 108);
        else if (enPulso !== 0 && tirada < densidad * 0.25) golpe(paso, 96);
        break;
      case 'caja':
        if (paso % 8 === 4) golpe(paso, 112);
        // Notas fantasma
        else if (tirada < densidad * 0.15) golpe(paso, 42);
        break;
      case 'charles': {
        const corcheas = densidad < 0.5;
        if (corcheas ? paso % 2 === 0 : true) {
          const velocidad = enPulso === 0 ? 104 : enPulso === 2 ? 84 : 64;
          // De vez en cuando un roll corto
          const ratchet = !corcheas && tirada < densidad * 0.12 ? (tirada < 0.04 ? 3 : 2) : 1;
          golpe(paso, velocidad, { ratchet });
        }
        break;
      }
      case 'abierto':
        if (enPulso === 2 && tirada < 0.25 + densidad * 0.3) golpe(paso, 92, { duracion: 2 });
        break;
      case 'platillo':
        if (paso === 0) golpe(paso, 110, { duracion: 4 });
        break;
      case 'tom':
        if (ultimoCompas(paso) && paso % 16 >= 12 && tirada < 0.4 + densidad * 0.4) golpe(paso, 96);
        break;
      default:
        if (enPulso !== 0 && tirada < densidad * 0.3) golpe(paso, 80);
    }
  }
  return datos;
};
