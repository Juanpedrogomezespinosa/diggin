import { DATOS_ESTILOS } from '@/datos/estilos';
import {
  IDS_INSTRUMENTOS,
  INSTRUMENTOS,
  type Familia,
  type IdInstrumento,
} from '@/datos/instrumentos';
import { generarSecciones } from '@/datos/plantillas';
import {
  ANIMOS,
  ESTILOS,
  TEXTURAS,
  TONICAS,
  type BloqueSorpresa,
  type Filtros,
  type Modo,
} from '@/tipos/filtros';

/** Semilla máxima (entero positivo de 32 bits con signo). */
export const SEMILLA_MAXIMA = 2_147_483_647;

/** Familias que pueden hacer de instrumento principal o de capa en el modo sorpresa. */
export const FAMILIAS_MELODICAS: readonly Familia[] = [
  'teclas',
  'cuerdas',
  'vientos',
  'cuerdaPulsada',
];

/** Por defecto, la sorpresa mantiene el estilo y el carácter. */
export const BLOQUEOS_POR_DEFECTO: BloqueSorpresa[] = ['estilo', 'caracter'];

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

export const enteroEntre = (azar: () => number, minimo: number, maximo: number): number =>
  minimo + Math.floor(azar() * (maximo - minimo + 1));

export const elegir = <T>(azar: () => number, opciones: readonly T[]): T => {
  const valor = opciones[Math.floor(azar() * opciones.length)];
  if (valor === undefined) throw new Error('No hay opciones para elegir');
  return valor;
};

export const instrumentosMelodicos = (): IdInstrumento[] =>
  IDS_INSTRUMENTOS.filter((id) => FAMILIAS_MELODICAS.includes(INSTRUMENTOS[id].familia));

/**
 * Modo sorpresa: aleatoriza los bloques que no están bloqueados (estilo, tempo,
 * tonalidad, carácter e instrumentos). Las exclusiones nunca cambian.
 *
 * Todos los valores se sacan siempre en el mismo orden, así que una semilla da
 * lo mismo en cada bloque aunque cambien los candados. La misma semilla con los
 * mismos filtros y candados da siempre el mismo resultado.
 */
export const generarSorpresa = (
  filtros: Filtros,
  semilla: number,
  bloqueados: readonly BloqueSorpresa[] = BLOQUEOS_POR_DEFECTO,
): Filtros => {
  const semillaLimitada = limitarSemilla(semilla);
  const azar = crearAleatorio(semillaLimitada);
  const libre = (bloque: BloqueSorpresa): boolean => !bloqueados.includes(bloque);
  const candidatos = instrumentosMelodicos();

  const estiloAzar = elegir(azar, ESTILOS);
  const estilo = libre('estilo') ? estiloAzar : filtros.estilo;
  const rango = DATOS_ESTILOS[estilo];
  const bpmAzar = enteroEntre(azar, rango.bpmMinimo, rango.bpmMaximo);
  const tonicaAzar = elegir(azar, TONICAS);
  const modoAzar = elegir(azar, MODOS_SORPRESA);
  const animoAzar = elegir(azar, ANIMOS);
  const segundoAnimoAzar = elegir(azar, ANIMOS);
  const dosAnimos = azar() < 0.5;
  const texturaAzar = elegir(azar, TEXTURAS);
  const principalAzar = elegir(azar, candidatos);
  const capaAzar = elegir(
    azar,
    candidatos.filter((id) => id !== principalAzar),
  );

  const principal = libre('instrumentos') ? principalAzar : filtros.principal;
  const capas = libre('instrumentos') ? [capaAzar] : filtros.capas;

  return {
    ...filtros,
    estilo,
    bpm: libre('tempo') ? bpmAzar : filtros.bpm,
    tonica: libre('tonalidad') ? tonicaAzar : filtros.tonica,
    modo: libre('tonalidad') ? modoAzar : filtros.modo,
    animos: libre('caracter')
      ? [...new Set(dosAnimos ? [animoAzar, segundoAnimoAzar] : [animoAzar])]
      : filtros.animos,
    texturas: libre('caracter') ? [texturaAzar] : filtros.texturas,
    principal,
    capas,
    secciones: libre('instrumentos')
      ? generarSecciones(
          filtros.plantilla,
          principal,
          capas,
          filtros.duracion,
          libre('tempo') ? bpmAzar : filtros.bpm,
        )
      : filtros.secciones,
    semilla: semillaLimitada,
  };
};
