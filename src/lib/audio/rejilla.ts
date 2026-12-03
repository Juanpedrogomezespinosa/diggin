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

/** Duración de un pulso (negra), en segundos. */
export const duracionPulso = (tempo: Tempo): number => 60 / tempo.bpm;

/** Duración de un compás, en segundos. */
export const duracionCompas = (tempo: Tempo): number =>
  tempo.pulsosPorCompas * duracionPulso(tempo);

/** Distancia entre dos puntos de la rejilla para una resolución. */
export const duracionResolucion = (resolucion: ResolucionIman, tempo: Tempo): number => {
  switch (resolucion) {
    case 'compas':
      return duracionCompas(tempo);
    case 'pulso':
      return duracionPulso(tempo);
    case 'corchea':
      return duracionPulso(tempo) / 2;
    case 'semicorchea':
      return duracionPulso(tempo) / 4;
  }
};

/** Momento en que empieza el compás n (el 0 es el primero), en segundos desde el inicio del archivo. */
export const inicioCompas = (compas: number, tempo: Tempo, desfaseInicio: number): number =>
  desfaseInicio + compas * duracionCompas(tempo);

export type LineaRejilla = {
  tiempo: number;
  /** Número de compás, empezando en 1. Negativo o 0 antes del primer compás real. */
  compas: number;
  /** true si la línea marca el inicio de un compás; false si es un pulso intermedio. */
  esCompas: boolean;
};

/**
 * Líneas de la rejilla entre 0 y la duración del audio, alineadas con el desfase de inicio.
 * Incluye las líneas anteriores al primer compás, si el desfase deja sitio.
 */
export const lineasRejilla = (
  duracionAudio: number,
  tempo: Tempo,
  desfaseInicio: number,
): LineaRejilla[] => {
  const pulso = duracionPulso(tempo);
  if (!(pulso > 0) || !(duracionAudio > 0)) return [];
  const lineas: LineaRejilla[] = [];
  // Primer pulso dentro del audio, contando hacia atrás desde el desfase
  const primero = Math.ceil((0 - desfaseInicio) / pulso - 1e-9);
  for (let indice = primero; ; indice += 1) {
    const tiempo = desfaseInicio + indice * pulso;
    if (tiempo > duracionAudio + 1e-9) break;
    const posicion =
      ((indice % tempo.pulsosPorCompas) + tempo.pulsosPorCompas) % tempo.pulsosPorCompas;
    lineas.push({
      tiempo,
      compas: Math.floor(indice / tempo.pulsosPorCompas) + 1,
      esCompas: posicion === 0,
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
  tempo: Tempo,
  desfaseInicio: number,
  duracionAudio: number,
): number => {
  const paso = duracionResolucion(resolucion, tempo);
  if (!(paso > 0)) return tiempo;
  const ajustado = desfaseInicio + Math.round((tiempo - desfaseInicio) / paso) * paso;
  return Math.min(duracionAudio, Math.max(0, ajustado));
};
