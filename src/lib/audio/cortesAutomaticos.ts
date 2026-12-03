import { crearAleatorio, elegir, enteroEntre } from '@/lib/aleatorio';
import { construirPrompt } from '@/lib/construirPrompt';
import type { MuestrasAudio } from '@/lib/audio/exportarWav';
import { duracionCompas, inicioCompas } from '@/lib/audio/rejilla';
import type { Corte, Tempo } from '@/lib/proyecto/formato';
import type { Filtros, TipoSeccion } from '@/tipos/filtros';

/** Sección del prompt medida en compases, que es lo que de verdad toca Gemini. */
export type SeccionCompases = {
  tipo: TipoSeccion;
  compases: number;
  /** Etiquetas en español de los instrumentos que suenan. */
  instrumentos: string[];
};

/**
 * Divisiones de la rejilla para cortar, de la más gruesa a la más fina.
 * Las finas sirven para cortar golpes (pulso) y micro samples (corchea y semicorchea).
 */
export const DIVISIONES = [
  'compas4',
  'compas2',
  'compas',
  'pulso',
  'corchea',
  'semicorchea',
] as const;
export type Division = (typeof DIVISIONES)[number];

export const ETIQUETAS_DIVISION: Record<Division, string> = {
  compas4: 'Compases de 4 en 4',
  compas2: 'Compases de 2 en 2',
  compas: 'Compases',
  pulso: 'Pulsos (1/4)',
  corchea: 'Corcheas (1/8)',
  semicorchea: 'Semicorcheas (1/16)',
};

/** Divisiones que tienen sentido para trocear un corte que ya existe. */
export const DIVISIONES_TROCEO: readonly Division[] = ['compas', 'pulso', 'corchea', 'semicorchea'];

/** Más cortes que esto bloquearía la página; para archivos largos, mejor trocear un corte. */
export const MAXIMO_CORTES = 1000;

/** Cantidades de la sorpresa: uno, dos o los cuatro bancos de 16 pads. */
export const CANTIDADES_SORPRESA = [16, 32, 64] as const;
export type CantidadSorpresa = (typeof CANTIDADES_SORPRESA)[number];

/** Duración de una división, en pulsos. */
export const pulsosDivision = (division: Division, tempo: Tempo): number => {
  switch (division) {
    case 'compas4':
      return 4 * tempo.pulsosPorCompas;
    case 'compas2':
      return 2 * tempo.pulsosPorCompas;
    case 'compas':
      return tempo.pulsosPorCompas;
    case 'pulso':
      return 1;
    case 'corchea':
      return 0.5;
    case 'semicorchea':
      return 0.25;
  }
};

const segundosPulsos = (pulsos: number, tempo: Tempo): number => (pulsos * 60) / tempo.bpm;

/** Las secciones que se quedan en menos de esto al final del audio no se convierten en corte. */
const DURACION_MINIMA_SECCION = 0.25;

/** Ningún corte dura menos que esto (una semicorchea a 300 BPM dura 50 ms). */
export const DURACION_MINIMA_CORTE = 0.02;

/**
 * Secciones en compases a partir de los filtros del generador.
 *
 * Se usan los tramos de construirPrompt para omitir exactamente las mismas secciones
 * que el prompt (las que se quedan sin instrumentos válidos). Las marcas de los tramos
 * van redondeadas al segundo, así que los compases se recuperan del acumulado: con un
 * BPM entero de 40 a 200, un compás dura al menos 1,2 s y el error de redondeo (como
 * mucho 0,5 s) nunca llega a medio compás.
 */
export const seccionesDesdeFiltros = (filtros: Filtros): SeccionCompases[] => {
  const { tramos, prompt } = construirPrompt(filtros);
  // El BPM que vio Gemini es el del prompt (entero y limitado), no el de los filtros sin más
  const bpmPrompt = Number.parseInt(/at (\d+) BPM/.exec(prompt)?.[1] ?? '', 10);
  const bpm = Number.isFinite(bpmPrompt) ? bpmPrompt : filtros.bpm;
  const segundosCompas = (4 * 60) / bpm;
  let anterior = 0;
  return tramos.map((tramo) => {
    const acumulado = Math.round(tramo.fin / segundosCompas);
    const compases = Math.max(1, acumulado - anterior);
    anterior = acumulado;
    return { tipo: tramo.tipo, compases, instrumentos: tramo.instrumentos };
  });
};

const nombreSeccion = (seccion: SeccionCompases, numero: number): string => {
  const quienes =
    seccion.tipo === 'capa' ? seccion.instrumentos.join(' + ') : seccion.instrumentos.join(', ');
  const prefijo =
    seccion.tipo === 'repeticion' ? 'Repetición: ' : seccion.tipo === 'solo' ? 'Solo: ' : '';
  return `${numero} · ${prefijo}${quienes}`;
};

/** Un tramo es limpio si suena un único instrumento (el mismo criterio que la línea de tiempo). */
const esLimpia = (seccion: SeccionCompases): boolean => seccion.instrumentos.length === 1;

type Parametros = {
  /** null si el audio no viene de un prompt: entonces solo se puede cortar por la rejilla. */
  secciones: readonly SeccionCompases[] | null;
  tempo: Tempo;
  desfaseInicio: number;
  duracionAudio: number;
  idAudio: string;
  /** Genera los ids de los cortes; se inyecta para que la función siga siendo pura. */
  crearId: () => string;
};

type Intervalo = { inicio: number; fin: number };

/** Recorta un intervalo al audio. null si queda fuera o dura menos del mínimo. */
const recortar = (
  { inicio, fin }: Intervalo,
  duracionAudio: number,
  minimo: number,
): Intervalo | null => {
  const inicioRecortado = Math.max(0, inicio);
  const finRecortado = Math.min(duracionAudio, fin);
  return finRecortado - inicioRecortado >= minimo
    ? { inicio: inicioRecortado, fin: finRecortado }
    : null;
};

/** Para cada compás de la estructura (desde 0), si pertenece a un tramo limpio. */
const compasesLimpios = (secciones: readonly SeccionCompases[] | null): boolean[] =>
  (secciones ?? []).flatMap((seccion) =>
    Array.from({ length: seccion.compases }, () => esLimpia(seccion)),
  );

/** Un tramo [pulsoInicio, pulsoFin) es limpio si todos los compases que toca lo son. */
const tramoLimpio = (
  limpios: readonly boolean[],
  pulsoInicio: number,
  pulsoFin: number,
  tempo: Tempo,
): boolean => {
  const primero = Math.floor(pulsoInicio / tempo.pulsosPorCompas + 1e-9);
  const ultimo = Math.ceil(pulsoFin / tempo.pulsosPorCompas - 1e-9) - 1;
  if (primero < 0 || ultimo < primero) return false;
  for (let compas = primero; compas <= ultimo; compas += 1) {
    if (limpios[compas] !== true) return false;
  }
  return true;
};

/**
 * Posición musical de un pulso (desde 0), al estilo de los DAW: compás.pulso.subdivisión.
 * La subdivisión solo aparece si hace falta (corcheas y semicorcheas).
 */
const posicion = (pulso: number, division: Division, tempo: Tempo): string => {
  const compas = Math.floor(pulso / tempo.pulsosPorCompas + 1e-9) + 1;
  const enCompas = pulso - (compas - 1) * tempo.pulsosPorCompas;
  const numeroPulso = Math.floor(enCompas + 1e-9) + 1;
  const fraccion = enCompas - (numeroPulso - 1);
  if (division === 'corchea') return `${compas}.${numeroPulso}.${Math.round(fraccion * 2) + 1}`;
  if (division === 'semicorchea') return `${compas}.${numeroPulso}.${Math.round(fraccion * 4) + 1}`;
  return `${compas}.${numeroPulso}`;
};

const nombreRejilla = (pulso: number, division: Division, tempo: Tempo): string => {
  const compas = Math.floor(pulso / tempo.pulsosPorCompas + 1e-9) + 1;
  const compases = pulsosDivision(division, tempo) / tempo.pulsosPorCompas;
  switch (division) {
    case 'compas4':
    case 'compas2':
      return `Compases ${compas}–${compas + compases - 1}`;
    case 'compas':
      return `Compás ${compas}`;
    default:
      return posicion(pulso, division, tempo);
  }
};

/**
 * Un corte por sección del prompt, en compases exactos según el tempo del sampler.
 * Si el audio sigue después de la estructura, se añade un corte con el resto.
 */
export const cortesPorSecciones = ({
  secciones,
  tempo,
  desfaseInicio,
  duracionAudio,
  idAudio,
  crearId,
}: Parametros): Corte[] => {
  if (secciones === null || secciones.length === 0) return [];
  const cortes: Corte[] = [];
  let compasActual = 0;
  secciones.forEach((seccion, indice) => {
    const intervalo = recortar(
      {
        inicio: inicioCompas(compasActual, tempo, desfaseInicio),
        fin: inicioCompas(compasActual + seccion.compases, tempo, desfaseInicio),
      },
      duracionAudio,
      DURACION_MINIMA_SECCION,
    );
    compasActual += seccion.compases;
    if (intervalo === null) return;
    cortes.push({
      id: crearId(),
      audio: idAudio,
      nombre: nombreSeccion(seccion, indice + 1),
      ...intervalo,
      origen: 'seccion',
      limpio: esLimpia(seccion),
    });
  });

  const finEstructura = inicioCompas(compasActual, tempo, desfaseInicio);
  // Solo merece la pena si queda al menos un compás de audio
  if (duracionAudio - finEstructura >= duracionCompas(tempo)) {
    cortes.push({
      id: crearId(),
      audio: idAudio,
      nombre: 'Después de la estructura',
      inicio: finEstructura,
      fin: duracionAudio,
      origen: 'seccion',
      limpio: false,
    });
  }
  return cortes;
};

/** Cuántos cortes saldrían al cortar todo el audio con una división, sin generarlos. */
export const contarCortesRejilla = (
  division: Division,
  tempo: Tempo,
  desfaseInicio: number,
  duracionAudio: number,
): number => {
  const paso = segundosPulsos(pulsosDivision(division, tempo), tempo);
  return paso > 0 ? Math.max(0, Math.ceil((duracionAudio - desfaseInicio) / paso)) : 0;
};

/**
 * Un corte por cada división de la rejilla, desde el primer compás real hasta el final.
 * Si hay secciones del prompt, los cortes dentro de un tramo limpio se marcan como limpios.
 */
export const cortesPorRejilla = (parametros: Parametros, division: Division): Corte[] => {
  const { secciones, tempo, desfaseInicio, duracionAudio, idAudio, crearId } = parametros;
  const limpios = compasesLimpios(secciones);
  const pulsosPaso = pulsosDivision(division, tempo);
  // Un resto al final de menos de media división no merece un corte propio
  const minimo = Math.max(DURACION_MINIMA_CORTE, segundosPulsos(pulsosPaso, tempo) / 2);

  const cortes: Corte[] = [];
  for (let indice = 0; ; indice += 1) {
    const pulsoInicio = indice * pulsosPaso;
    const inicio = desfaseInicio + segundosPulsos(pulsoInicio, tempo);
    if (inicio >= duracionAudio || cortes.length >= MAXIMO_CORTES) break;
    const intervalo = recortar(
      { inicio, fin: desfaseInicio + segundosPulsos(pulsoInicio + pulsosPaso, tempo) },
      duracionAudio,
      minimo,
    );
    if (intervalo === null) continue;
    cortes.push({
      id: crearId(),
      audio: idAudio,
      nombre: nombreRejilla(pulsoInicio, division, tempo),
      ...intervalo,
      origen: 'rejilla',
      limpio: tramoLimpio(limpios, pulsoInicio, pulsoInicio + pulsosPaso, tempo),
    });
  }
  return cortes;
};

/**
 * Divide un corte en trozos de una división, empezando por su inicio.
 * Si el corte no cabe en un número exacto de trozos, el último es más corto.
 */
export const trocearCorte = (
  corte: Corte,
  division: Division,
  tempo: Tempo,
  crearId: () => string,
): Corte[] => {
  const paso = segundosPulsos(pulsosDivision(division, tempo), tempo);
  if (!(paso > 0)) return [corte];
  const trozos: Corte[] = [];
  for (let inicio = corte.inicio; inicio < corte.fin - DURACION_MINIMA_CORTE; inicio += paso) {
    trozos.push({
      ...corte,
      id: crearId(),
      nombre: `${corte.nombre} · ${trozos.length + 1}`,
      inicio,
      fin: Math.min(corte.fin, inicio + paso),
      origen: 'troceo',
    });
    if (trozos.length >= MAXIMO_CORTES) break;
  }
  return trozos.length > 0 ? trozos : [corte];
};

type ParametrosSorpresa = Parametros & {
  /** La misma semilla da siempre los mismos cortes. */
  semilla: number;
  cantidad: number;
};

/** Intentos para colocar cada corte sin pisar a otro antes de permitir que se solapen. */
const INTENTOS_SIN_SOLAPE = 40;

/**
 * Cortes al azar para inspirarse: posiciones en la rejilla de semicorcheas y duraciones
 * de 1/16 a 2 compases. Se intenta que no se solapen; si el audio no da para tantos, se solapan.
 */
export const cortesSorpresa = (parametros: ParametrosSorpresa): Corte[] => {
  const { secciones, tempo, desfaseInicio, duracionAudio, idAudio, crearId } = parametros;
  const azar = crearAleatorio(parametros.semilla);
  const limpios = compasesLimpios(secciones);
  const pulsosDisponibles =
    Math.floor(((duracionAudio - desfaseInicio) * tempo.bpm) / 60 / 0.25 + 1e-9) * 0.25;
  const duraciones = [0.25, 0.5, 1, 2, tempo.pulsosPorCompas, 2 * tempo.pulsosPorCompas].filter(
    (pulsos) => pulsos <= pulsosDisponibles,
  );
  if (duraciones.length === 0) return [];

  const ocupados: { inicio: number; fin: number }[] = [];
  const solapa = (inicio: number, fin: number): boolean =>
    ocupados.some((otro) => inicio < otro.fin - 1e-9 && otro.inicio < fin - 1e-9);

  for (let numero = 0; numero < parametros.cantidad; numero += 1) {
    let elegido: { inicio: number; fin: number } | null = null;
    for (let intento = 0; intento <= INTENTOS_SIN_SOLAPE; intento += 1) {
      const duracion = elegir(azar, duraciones);
      const huecos = Math.round((pulsosDisponibles - duracion) / 0.25);
      const inicio = enteroEntre(azar, 0, Math.max(0, huecos)) * 0.25;
      const candidato = { inicio, fin: inicio + duracion };
      if (!solapa(candidato.inicio, candidato.fin) || intento === INTENTOS_SIN_SOLAPE) {
        elegido = candidato;
        break;
      }
    }
    if (elegido !== null) ocupados.push(elegido);
  }

  return ocupados
    .sort((a, b) => a.inicio - b.inicio)
    .map((tramo, indice) => ({
      id: crearId(),
      audio: idAudio,
      nombre: `Sorpresa ${indice + 1} · ${posicion(tramo.inicio, 'semicorchea', tempo)}`,
      inicio: desfaseInicio + segundosPulsos(tramo.inicio, tempo),
      fin: Math.min(duracionAudio, desfaseInicio + segundosPulsos(tramo.fin, tempo)),
      origen: 'sorpresa',
      limpio: tramoLimpio(limpios, tramo.inicio, tramo.fin, tempo),
    }));
};

/** Por debajo de este nivel se considera silencio al buscar el primer sonido, en dBFS. */
export const UMBRAL_INICIO_DB = -50;

/**
 * Momento en que empieza a sonar algo, en segundos: sirve como desfase de inicio.
 * Los MP3 suelen empezar con unas décimas de silencio que no forman parte del primer compás.
 */
export const detectarInicio = (
  audio: MuestrasAudio,
  umbralDb: number = UMBRAL_INICIO_DB,
): number => {
  const umbral = 10 ** (umbralDb / 20);
  const longitud = audio.canales[0]?.length ?? 0;
  for (let indice = 0; indice < longitud; indice += 1) {
    for (const canal of audio.canales) {
      if (Math.abs(canal[indice] ?? 0) > umbral) return indice / audio.frecuencia;
    }
  }
  return 0;
};
