import SignalsmithStretch from 'signalsmith-stretch';
import type { Rejilla } from '@/lib/audio/rejilla';
import type { Transformacion } from '@/lib/proyecto/formato';

// Tempo y tono: el audio se procesa sin sonar (OfflineAudioContext) con Signalsmith
// Stretch y el resultado se reproduce o se exporta como cualquier otro audio. Así lo que
// se escucha es exactamente lo que se exporta, y los bucles cuadran a la muestra.

/** Un punto del mapa de tiempos: tal segundo del original suena en tal segundo del resultado. */
export type PuntoMapa = { entrada: number; salida: number };

/** true si la transformación cambia algo: si no, se usa el audio original tal cual. */
export const transformacionActiva = (transformacion: Transformacion): boolean =>
  transformacion.bpmDestino !== null || transformacion.semitonos !== 0;

/**
 * Mapa de tiempos de un tramo del original. Con un tempo de destino, cada tramo entre dos
 * pulsos de la rejilla pasa a durar exactamente un pulso del tempo de destino: si la
 * música derivaba (Gemini rara vez toca a un tempo exacto), el resultado queda clavado.
 * Con la rejilla fija, la velocidad es la misma en todo el tramo.
 */
export const mapaTiempos = (
  rejilla: Rejilla,
  inicio: number,
  fin: number,
  bpmDestino: number | null,
): PuntoMapa[] => {
  if (bpmDestino === null || !(bpmDestino > 0)) {
    return [
      { entrada: inicio, salida: 0 },
      { entrada: fin, salida: fin - inicio },
    ];
  }
  const segundosPulso = 60 / bpmDestino;
  const pulsoInicial = rejilla.pulso(inicio);
  const pulsoFinal = rejilla.pulso(fin);
  const punto = (entrada: number, pulso: number): PuntoMapa => ({
    entrada,
    salida: (pulso - pulsoInicial) * segundosPulso,
  });
  const puntos = [punto(inicio, pulsoInicial)];
  // Un punto en cada pulso entero del tramo: entre ellos la velocidad es constante
  for (let pulso = Math.floor(pulsoInicial) + 1; pulso < pulsoFinal - 1e-6; pulso += 1) {
    if (pulso - pulsoInicial < 1e-6) continue;
    puntos.push(punto(rejilla.tiempo(pulso), pulso));
  }
  puntos.push(punto(fin, pulsoFinal));
  return puntos;
};

/** Duración del resultado, en segundos. */
export const duracionSalida = (mapa: readonly PuntoMapa[]): number => mapa.at(-1)?.salida ?? 0;

/** Velocidad media: segundos del original por segundo del resultado (más de 1 = más rápido). */
export const velocidadMedia = (mapa: readonly PuntoMapa[]): number => {
  const primero = mapa[0];
  const ultimo = mapa.at(-1);
  if (primero === undefined || ultimo === undefined || ultimo.salida <= primero.salida) return 1;
  return (ultimo.entrada - primero.entrada) / (ultimo.salida - primero.salida);
};

/** Interpola en el mapa: de un segundo del resultado al segundo del original, o al revés. */
const interpolar = (
  mapa: readonly PuntoMapa[],
  valor: number,
  desde: keyof PuntoMapa,
  hasta: keyof PuntoMapa,
): number => {
  const primero = mapa[0];
  if (primero === undefined) return valor;
  for (let indice = 1; indice < mapa.length; indice += 1) {
    const a = mapa[indice - 1] ?? primero;
    const b = mapa[indice] ?? a;
    if (valor <= b[desde] || indice === mapa.length - 1) {
      const tramo = b[desde] - a[desde];
      const proporcion = tramo > 0 ? (valor - a[desde]) / tramo : 0;
      return a[hasta] + Math.min(1, Math.max(0, proporcion)) * (b[hasta] - a[hasta]);
    }
  }
  return primero[hasta];
};

export const entradaEn = (mapa: readonly PuntoMapa[], salida: number): number =>
  interpolar(mapa, salida, 'salida', 'entrada');

export const salidaEn = (mapa: readonly PuntoMapa[], entrada: number): number =>
  interpolar(mapa, entrada, 'entrada', 'salida');

/**
 * Semitonos que se aplican. "Conservar tono": los elegidos. "Como un vinilo": además, el
 * tono sube o baja con la velocidad media, como al acelerar un disco o una SP-404. La
 * corrección pulso a pulso no altera el tono: solo la velocidad media.
 */
export const semitonosEfectivos = (
  transformacion: Transformacion,
  mapa: readonly PuntoMapa[],
): number =>
  transformacion.semitonos +
  (transformacion.modo === 'vinilo' ? 12 * Math.log2(velocidadMedia(mapa)) : 0);

/** Margen al final del procesado, para que salga la cola del algoritmo. */
const MARGEN_SEGUNDOS = 0.5;

/**
 * Retraso del resultado respecto a lo programado, en segundos. Signalsmith compensa su
 * latencia al leer la entrada, pero la salida llega con este retraso: se recorta.
 * Medido con un impulso en el navegador (ver la prueba del sampler).
 */
let retrasoMedido: number | null = null;

const medirRetraso = async (frecuencia: number): Promise<number> => {
  if (retrasoMedido !== null) return retrasoMedido;
  // Un impulso en el segundo 0,5 de un audio de 1,5 s, procesado sin cambios
  const longitud = Math.round(frecuencia * 1.5);
  const canal = new Float32Array(longitud);
  const posicion = Math.round(frecuencia * 0.5);
  for (let i = 0; i < 64; i += 1) canal[posicion + i] = Math.exp(-i / 8);
  const contexto = new OfflineAudioContext(1, longitud + Math.round(frecuencia), frecuencia);
  const nodo = await SignalsmithStretch(contexto, {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [1],
  });
  nodo.connect(contexto.destination);
  await nodo.addBuffers([canal]);
  await nodo.schedule({ active: true, output: 0, input: 0, rate: 1, semitones: 0 });
  const salida = (await contexto.startRendering()).getChannelData(0);
  let maximo = 0;
  let donde = posicion;
  for (let i = 0; i < salida.length; i += 1) {
    const valor = Math.abs(salida[i] ?? 0);
    if (valor > maximo) {
      maximo = valor;
      donde = i;
    }
  }
  retrasoMedido = Math.max(0, (donde - posicion) / frecuencia);
  return retrasoMedido;
};

/**
 * Procesa el tramo [inicio, fin) de un audio según el mapa de tiempos y los semitonos.
 * Fuera del tramo la entrada es silencio: el resultado suena como el corte, sin colas de
 * lo que hay antes o después.
 */
export const procesarTramo = async (
  buffer: AudioBuffer,
  inicio: number,
  fin: number,
  mapa: readonly PuntoMapa[],
  semitonos: number,
): Promise<AudioBuffer> => {
  const frecuencia = buffer.sampleRate;
  const canales = Math.min(2, buffer.numberOfChannels);
  const retraso = await medirRetraso(frecuencia);
  const total = duracionSalida(mapa);
  const muestrasSalida = Math.max(1, Math.round(total * frecuencia));
  const contexto = new OfflineAudioContext(
    canales,
    muestrasSalida + Math.ceil((retraso + MARGEN_SEGUNDOS) * frecuencia),
    frecuencia,
  );
  const nodo = await SignalsmithStretch(contexto, {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [canales],
  });
  nodo.connect(contexto.destination);

  // Solo el tramo: los tiempos de entrada del nodo cuentan desde su comienzo
  const desde = Math.max(0, Math.floor(inicio * frecuencia));
  const hasta = Math.min(buffer.length, Math.ceil(fin * frecuencia));
  await nodo.addBuffers(
    Array.from({ length: canales }, (_, canal) => buffer.getChannelData(canal).slice(desde, hasta)),
  );
  const relativo = (segundos: number): number => segundos - desde / frecuencia;
  const velocidadTramo = (indice: number): number => {
    const a = mapa[indice];
    const b = mapa[indice + 1];
    if (a === undefined || b === undefined || b.salida <= a.salida) return 1;
    return (b.entrada - a.entrada) / (b.salida - a.salida);
  };

  const primero = mapa[0];
  await nodo.schedule({
    active: true,
    output: 0,
    input: relativo(primero?.entrada ?? inicio),
    rate: velocidadTramo(0),
    semitones: semitonos,
  });
  // Cada cambio de velocidad se programa en su momento: el render se pausa en cada pulso
  const cuanto = 128 / frecuencia;
  let ultimaPausa = 0;
  for (let indice = 1; indice < mapa.length - 1; indice += 1) {
    const salida = mapa[indice]?.salida ?? 0;
    const momento = Math.round(salida / cuanto) * cuanto;
    if (momento <= ultimaPausa || momento >= contexto.length / frecuencia) continue;
    ultimaPausa = momento;
    const rate = velocidadTramo(indice);
    void contexto.suspend(momento).then(async () => {
      const ahora = contexto.currentTime;
      await nodo.schedule({ output: ahora, input: relativo(entradaEn(mapa, ahora)), rate });
      await contexto.resume();
    });
  }

  const renderizado = await contexto.startRendering();
  nodo.disconnect();
  // Se quita el retraso del algoritmo y la cola que sobra
  const resultado = new AudioBuffer({
    length: muestrasSalida,
    numberOfChannels: canales,
    sampleRate: frecuencia,
  });
  const salto = Math.round(retraso * frecuencia);
  for (let canal = 0; canal < canales; canal += 1) {
    resultado.copyToChannel(
      renderizado.getChannelData(canal).subarray(salto, salto + muestrasSalida),
      canal,
    );
  }
  return resultado;
};
