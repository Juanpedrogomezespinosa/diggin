import { PROCESADOR_CAPTURA, cargarModulo, unirBloques } from '@/lib/editor/grabar';
import type { Sonido } from '@/lib/editor/operaciones';

// Resampleo, como en la SP-404: graba lo que sale por el máster de los pads (con los
// efectos de los buses y del máster) sin compresión, con el mismo worklet que la
// grabación del editor.

/** Lo más largo que se graba, en segundos. Pasado eso, se para solo. */
export const DURACION_MAXIMA_RESAMPLEO = 10 * 60;

export type Captura = {
  /** Empieza a guardar lo que llega. Hasta entonces, la captura escucha pero no guarda. */
  empezar: () => void;
  /** Para y devuelve lo grabado. */
  parar: () => Sonido;
  cancelar: () => void;
};

export const capturarNodo = async (
  contexto: AudioContext,
  nodo: AudioNode,
  alAvanzar: (segundos: number, pico: number) => void,
): Promise<Captura> => {
  await cargarModulo(contexto);
  const captura = new AudioWorkletNode(contexto, PROCESADOR_CAPTURA, {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    channelCountMode: 'explicit',
    channelCount: 2,
  });
  // Salida muda: el nodo tiene que llegar al destino para que el navegador lo procese
  const mudo = contexto.createGain();
  mudo.gain.value = 0;
  nodo.connect(captura);
  captura.connect(mudo).connect(contexto.destination);

  const bloques: Float32Array[][] = [];
  let muestras = 0;
  let empezada = false;
  captura.port.onmessage = (evento: MessageEvent<Float32Array[]>) => {
    if (!empezada) return;
    const bloque = evento.data;
    bloques.push(bloque);
    muestras += bloque[0]?.length ?? 0;
    let pico = 0;
    for (const canal of bloque) for (const valor of canal) pico = Math.max(pico, Math.abs(valor));
    alAvanzar(muestras / contexto.sampleRate, pico);
  };

  const liberar = (): void => {
    captura.port.onmessage = null;
    try {
      nodo.disconnect(captura);
    } catch {
      // Ya estaba desconectado
    }
    captura.disconnect();
    mudo.disconnect();
  };

  return {
    empezar: () => {
      empezada = true;
    },
    parar: () => {
      liberar();
      return unirBloques(bloques, muestras, contexto.sampleRate);
    },
    cancelar: liberar,
  };
};

/** Umbral por debajo del cual se considera silencio al recortar los bordes (-60 dB). */
const UMBRAL_SILENCIO = 10 ** (-60 / 20);

const primeraSonora = (canal: Float32Array): number => {
  for (let indice = 0; indice < canal.length; indice += 1)
    if (Math.abs(canal[indice] ?? 0) > UMBRAL_SILENCIO) return indice;
  return -1;
};

const ultimaSonora = (canal: Float32Array): number => {
  for (let indice = canal.length - 1; indice >= 0; indice -= 1)
    if (Math.abs(canal[indice] ?? 0) > UMBRAL_SILENCIO) return indice;
  return -1;
};

/**
 * Quita el silencio del final (la cola de los efectos se respeta hasta que cae por debajo
 * de -60 dB) y, con `inicio`, también el del principio. null si todo es silencio.
 */
export const recortarSilencios = (sonido: Sonido, inicio: boolean): Sonido | null => {
  const largo = sonido.canales[0]?.length ?? 0;
  const ultima = Math.max(-1, ...sonido.canales.map(ultimaSonora));
  if (ultima < 0) return null;
  const primeras = sonido.canales.map(primeraSonora).filter((indice) => indice >= 0);
  // Un poco de margen para que los bordes no queden secos
  const desde = inicio
    ? Math.max(0, Math.min(...primeras) - Math.round(sonido.frecuencia * 0.002))
    : 0;
  const hasta = Math.min(largo, ultima + Math.round(sonido.frecuencia * 0.05));
  return {
    frecuencia: sonido.frecuencia,
    canales: sonido.canales.map((canal) => canal.slice(desde, hasta)),
  };
};
