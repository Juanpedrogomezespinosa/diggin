import { DATOS_ESTILOS } from '@/datos/estilos';
import {
  IDS_INSTRUMENTOS,
  INSTRUMENTOS,
  type Familia,
  type IdInstrumento,
} from '@/datos/instrumentos';
import { generarSecciones } from '@/datos/plantillas';
import { TONICAS, type Filtros, type Modo } from '@/tipos/filtros';

/** Semilla máxima (entero positivo de 32 bits con signo). */
export const SEMILLA_MAXIMA = 2_147_483_647;

/** Familias que pueden hacer de instrumento principal o de capa en el modo sorpresa. */
export const FAMILIAS_MELODICAS: readonly Familia[] = [
  'teclas',
  'cuerdas',
  'vientos',
  'cuerdaPulsada',
];

const MODOS_SORPRESA: readonly Modo[] = ['mayor', 'menor'];

/** Generador pseudoaleatorio con semilla (mulberry32). Devuelve números en [0, 1). */
export const crearAleatorio = (semilla: number): (() => number) => {
  let estado = semilla >>> 0;
  return () => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
};

/** Limita una semilla a un entero entre 0 y SEMILLA_MAXIMA. */
export const limitarSemilla = (semilla: number): number =>
  Math.min(SEMILLA_MAXIMA, Math.max(0, Math.trunc(semilla)));

/** Genera una semilla nueva no reproducible (usa Math.random). */
export const generarSemilla = (): number => Math.floor(Math.random() * SEMILLA_MAXIMA) + 1;

const enteroEntre = (azar: () => number, minimo: number, maximo: number): number =>
  minimo + Math.floor(azar() * (maximo - minimo + 1));

const elegir = <T>(azar: () => number, opciones: readonly T[]): T => {
  const valor = opciones[Math.floor(azar() * opciones.length)];
  if (valor === undefined) throw new Error('No hay opciones para elegir');
  return valor;
};

export const instrumentosMelodicos = (): IdInstrumento[] =>
  IDS_INSTRUMENTOS.filter((id) => FAMILIAS_MELODICAS.includes(INSTRUMENTOS[id].familia));

/**
 * Modo sorpresa: aleatoriza tónica, modo, BPM (dentro del rango del estilo),
 * instrumento principal y una capa, y regenera las secciones con la plantilla
 * actual. La misma semilla con los mismos filtros de entrada da siempre el
 * mismo resultado.
 */
export const generarSorpresa = (filtros: Filtros, semilla: number): Filtros => {
  const semillaLimitada = limitarSemilla(semilla);
  const azar = crearAleatorio(semillaLimitada);
  const estilo = DATOS_ESTILOS[filtros.estilo];
  const candidatos = instrumentosMelodicos();

  const bpm = enteroEntre(azar, estilo.bpmMinimo, estilo.bpmMaximo);
  const tonica = elegir(azar, TONICAS);
  const modo = elegir(azar, MODOS_SORPRESA);
  const principal = elegir(azar, candidatos);
  const capa = elegir(
    azar,
    candidatos.filter((id) => id !== principal),
  );

  return {
    ...filtros,
    bpm,
    tonica,
    modo,
    principal,
    capas: [capa],
    secciones: generarSecciones(filtros.plantilla, principal, [capa]),
    semilla: semillaLimitada,
  };
};
