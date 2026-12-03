import type { Tempo } from '@/lib/proyecto/formato';

/** Resoluciones del imán, de la más gruesa a la más fina. */
export const RESOLUCIONES_IMAN = ['compas', 'pulso', 'corchea', 'semicorchea'] as const;
export type ResolucionIman = (typeof RESOLUCIONES_IMAN)[number];

export const ETIQUETAS_RESOLUCION: Record<ResolucionIman, string> = {
  compas: 'Compás',
  pulso: 'Pulso (1/4)',
  corchea: '1/8',
  semicorchea: '1/16',
};

/**
 * Rejilla: dónde cae cada pulso (negra) en el audio. El pulso 0 es el comienzo del
 * compás 1; los pulsos admiten decimales (0,5 es la corchea siguiente) y negativos
 * (antes del compás 1).
 */
export type Rejilla = {
  pulsosPorCompas: number;
  /** Segundo del audio en que cae un pulso. */
  tiempo: (pulso: number) => number;
  /** Pulso (con decimales) que cae en un segundo del audio. */
  pulso: (tiempo: number) => number;
};

/** Rejilla de tempo fijo: un BPM y el momento en que empieza el compás 1. */
export const rejillaFija = (tempo: Tempo, desfaseInicio: number): Rejilla => {
  const segundosPulso = 60 / tempo.bpm;
  return {
    pulsosPorCompas: tempo.pulsosPorCompas,
    tiempo: (pulso) => desfaseInicio + pulso * segundosPulso,
    pulso: (tiempo) => (tiempo - desfaseInicio) / segundosPulso,
  };
};

/** Índice del pulso más cercano a un tiempo (los pulsos van en orden). */
export const pulsoMasCercano = (pulsos: readonly number[], tiempo: number): number => {
  let bajo = 0;
  let alto = pulsos.length - 1;
  while (bajo < alto) {
    const medio = (bajo + alto) >> 1;
    if ((pulsos[medio] ?? 0) < tiempo) bajo = medio + 1;
    else alto = medio;
  }
  const anterior = bajo - 1;
  return anterior >= 0 &&
    Math.abs((pulsos[anterior] ?? 0) - tiempo) <= Math.abs((pulsos[bajo] ?? 0) - tiempo)
    ? anterior
    : bajo;
};

/** Intervalos de los extremos que se promedian para prolongar la rejilla más allá de los pulsos. */
const INTERVALOS_EXTREMO = 4;

/**
 * Rejilla que sigue la música: pasa exactamente por los pulsos detectados y reparte las
 * corcheas y semicorcheas entre cada dos. Antes del primero y después del último se
 * prolonga con el tempo de los extremos. El compás 1 empieza en el pulso más cercano al
 * desfase de inicio.
 */
export const rejillaVariable = (
  pulsos: readonly number[],
  desfaseInicio: number,
  pulsosPorCompas: number,
): Rejilla => {
  const cero = pulsoMasCercano(pulsos, desfaseInicio);
  const ultimo = pulsos.length - 1;
  const periodoMedio = (desde: number, hasta: number): number =>
    ((pulsos[hasta] ?? 0) - (pulsos[desde] ?? 0)) / Math.max(1, hasta - desde);
  const periodoInicial = periodoMedio(0, Math.min(ultimo, INTERVALOS_EXTREMO));
  const periodoFinal = periodoMedio(Math.max(0, ultimo - INTERVALOS_EXTREMO), ultimo);

  const tiempo = (pulso: number): number => {
    const indice = pulso + cero;
    if (indice <= 0) return (pulsos[0] ?? 0) + indice * periodoInicial;
    if (indice >= ultimo) return (pulsos[ultimo] ?? 0) + (indice - ultimo) * periodoFinal;
    const base = Math.floor(indice);
    const inicio = pulsos[base] ?? 0;
    return inicio + (indice - base) * ((pulsos[base + 1] ?? inicio) - inicio);
  };

  const pulso = (segundos: number): number => {
    const primero = pulsos[0] ?? 0;
    const final = pulsos[ultimo] ?? 0;
    if (segundos <= primero) return (segundos - primero) / periodoInicial - cero;
    if (segundos >= final) return ultimo + (segundos - final) / periodoFinal - cero;
    // Búsqueda binaria del tramo entre dos pulsos
    let bajo = 0;
    let alto = ultimo;
    while (alto - bajo > 1) {
      const medio = (bajo + alto) >> 1;
      if ((pulsos[medio] ?? 0) <= segundos) bajo = medio;
      else alto = medio;
    }
    const inicio = pulsos[bajo] ?? 0;
    const fin = pulsos[alto] ?? inicio;
    return bajo + (fin > inicio ? (segundos - inicio) / (fin - inicio) : 0) - cero;
  };

  return { pulsosPorCompas, tiempo, pulso };
};

/** La rejilla de un audio del proyecto: la que sigue la música si tiene pulsos y está activa. */
export const crearRejilla = (
  tempo: Tempo,
  audio: { desfaseInicio: number; pulsos: readonly number[] | null; rejilla: 'musica' | 'fija' },
): Rejilla =>
  audio.rejilla === 'musica' && audio.pulsos !== null && audio.pulsos.length >= 2
    ? rejillaVariable(audio.pulsos, audio.desfaseInicio, tempo.pulsosPorCompas)
    : rejillaFija(tempo, audio.desfaseInicio);

/** Distancia entre dos puntos de la rejilla para una resolución, en pulsos. */
export const pulsosResolucion = (resolucion: ResolucionIman, pulsosPorCompas: number): number => {
  switch (resolucion) {
    case 'compas':
      return pulsosPorCompas;
    case 'pulso':
      return 1;
    case 'corchea':
      return 0.5;
    case 'semicorchea':
      return 0.25;
  }
};

/** Cuánto dura en segundos una resolución alrededor de un momento del audio. */
export const duracionResolucionEn = (
  tiempo: number,
  resolucion: ResolucionIman,
  rejilla: Rejilla,
): number => {
  const pulso = rejilla.pulso(tiempo);
  return (
    rejilla.tiempo(pulso + pulsosResolucion(resolucion, rejilla.pulsosPorCompas)) -
    rejilla.tiempo(pulso)
  );
};

/** Duración media de un compás en la rejilla, para decidir cuántos números caben. */
export const duracionCompasMedia = (rejilla: Rejilla, duracionAudio: number): number => {
  const pulsos = rejilla.pulso(duracionAudio) - rejilla.pulso(0);
  return pulsos > 0 ? (duracionAudio / pulsos) * rejilla.pulsosPorCompas : 0;
};

/** Compás (desde 1) en que cae un momento del audio. El margen evita errores de redondeo. */
export const compasEn = (tiempo: number, rejilla: Rejilla): number =>
  Math.floor(rejilla.pulso(tiempo) / rejilla.pulsosPorCompas + 1e-6) + 1;

export type LineaRejilla = {
  tiempo: number;
  /** Número de compás, empezando en 1. Negativo o 0 antes del primer compás real. */
  compas: number;
  /** true si la línea marca el inicio de un compás; false si es un pulso intermedio. */
  esCompas: boolean;
  /** Pulso de la línea (el 0 es el compás 1). */
  pulso: number;
};

/** Una línea por pulso entre 0 y la duración del audio, incluidas las de antes del compás 1. */
export const lineasRejilla = (duracionAudio: number, rejilla: Rejilla): LineaRejilla[] => {
  if (!(duracionAudio > 0)) return [];
  const primero = Math.ceil(rejilla.pulso(0) - 1e-9);
  const ultimo = Math.floor(rejilla.pulso(duracionAudio) + 1e-9);
  const { pulsosPorCompas } = rejilla;
  const lineas: LineaRejilla[] = [];
  for (let pulso = primero; pulso <= ultimo; pulso += 1) {
    const posicion = ((pulso % pulsosPorCompas) + pulsosPorCompas) % pulsosPorCompas;
    lineas.push({
      tiempo: rejilla.tiempo(pulso),
      compas: Math.floor(pulso / pulsosPorCompas) + 1,
      esCompas: posicion === 0,
      pulso,
    });
  }
  return lineas;
};

/**
 * Lleva un tiempo al punto de la rejilla más cercano (imán), dentro de [0, duración].
 * Si el punto más cercano se sale del audio, devuelve el extremo.
 */
export const ajustarARejilla = (
  tiempo: number,
  resolucion: ResolucionIman,
  rejilla: Rejilla,
  duracionAudio: number,
): number => {
  const paso = pulsosResolucion(resolucion, rejilla.pulsosPorCompas);
  const ajustado = rejilla.tiempo(Math.round(rejilla.pulso(tiempo) / paso) * paso);
  return Math.min(duracionAudio, Math.max(0, ajustado));
};
