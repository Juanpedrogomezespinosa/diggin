import { obtenerContexto } from '@/lib/audio/motor';
import type { Sonido } from '@/lib/editor/operaciones';

// Grabación desde el micrófono o una entrada de audio, sin compresión: un AudioWorklet
// copia cada bloque de muestras tal cual llega. MediaRecorder no sirve aquí porque
// comprime (Opus) y retrasa el principio.

/** Código del worklet. Va en un Blob para no tener que servir otro archivo. */
const CODIGO_WORKLET = `
class CapturaDiggin extends AudioWorkletProcessor {
  process(entradas) {
    const entrada = entradas[0];
    if (entrada && entrada.length > 0) this.port.postMessage(entrada.map((canal) => canal.slice()));
    return true;
  }
}
registerProcessor('captura-diggin', CapturaDiggin);
`;

let moduloCargado: Promise<void> | null = null;

/** Nombre del procesador de captura, para crear el AudioWorkletNode. */
export const PROCESADOR_CAPTURA = 'captura-diggin';

/** Carga el worklet de captura (una sola vez). También lo usa el resampleo de los pads. */
export const cargarModulo = (contexto: AudioContext): Promise<void> => {
  moduloCargado ??= (async () => {
    const url = URL.createObjectURL(new Blob([CODIGO_WORKLET], { type: 'text/javascript' }));
    try {
      await contexto.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
  })();
  moduloCargado.catch(() => {
    moduloCargado = null;
  });
  return moduloCargado;
};

export type EntradaAudio = { id: string; nombre: string };

/** Entradas de audio disponibles. Sin permiso concedido, los nombres vienen vacíos. */
export const listarEntradas = async (): Promise<EntradaAudio[]> => {
  if (navigator.mediaDevices?.enumerateDevices === undefined) return [];
  const dispositivos = await navigator.mediaDevices.enumerateDevices();
  return dispositivos
    .filter((dispositivo) => dispositivo.kind === 'audioinput')
    .map((dispositivo, indice) => ({
      id: dispositivo.deviceId,
      nombre: dispositivo.label || `Entrada ${indice + 1}`,
    }));
};

export type Grabadora = {
  /** Para y devuelve lo grabado. */
  parar: () => Sonido;
  /** Para sin quedarse con nada. */
  cancelar: () => void;
};

export type AvisosGrabacion = {
  /** Cada bloque: segundos grabados y pico del bloque (0 a 1), para el medidor. */
  alAvanzar: (segundos: number, pico: number) => void;
};

/**
 * Empieza a grabar. Pide permiso para el micrófono la primera vez. Sin cancelación de eco
 * ni control de ganancia automático: se graba la señal tal cual.
 */
export const empezarGrabacion = async (
  idEntrada: string | null,
  { alAvanzar }: AvisosGrabacion,
): Promise<Grabadora> => {
  const contexto = obtenerContexto();
  const flujo = await navigator.mediaDevices.getUserMedia({
    audio: {
      ...(idEntrada === null ? {} : { deviceId: { exact: idEntrada } }),
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: { ideal: 2 },
    },
  });
  try {
    await cargarModulo(contexto);
  } catch (error) {
    for (const pista of flujo.getTracks()) pista.stop();
    throw error;
  }

  const fuente = contexto.createMediaStreamSource(flujo);
  const captura = new AudioWorkletNode(contexto, PROCESADOR_CAPTURA, {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    channelCountMode: 'explicit',
    channelCount: Math.min(2, Math.max(1, fuente.channelCount)),
  });
  // Salida muda: el nodo tiene que estar conectado al destino para que el navegador lo procese
  const mudo = contexto.createGain();
  mudo.gain.value = 0;
  fuente.connect(captura).connect(mudo).connect(contexto.destination);

  const bloques: Float32Array[][] = [];
  let muestras = 0;
  captura.port.onmessage = (evento: MessageEvent<Float32Array[]>) => {
    const bloque = evento.data;
    bloques.push(bloque);
    muestras += bloque[0]?.length ?? 0;
    let pico = 0;
    for (const canal of bloque) for (const valor of canal) pico = Math.max(pico, Math.abs(valor));
    alAvanzar(muestras / contexto.sampleRate, pico);
  };

  const liberar = (): void => {
    captura.port.onmessage = null;
    fuente.disconnect();
    captura.disconnect();
    mudo.disconnect();
    for (const pista of flujo.getTracks()) pista.stop();
  };

  return {
    parar: () => {
      liberar();
      return unirBloques(bloques, muestras, contexto.sampleRate);
    },
    cancelar: liberar,
  };
};

/** Junta los bloques que manda el worklet en un sonido continuo. */
export const unirBloques = (
  bloques: readonly Float32Array[][],
  muestras: number,
  frecuencia: number,
): Sonido => {
  const numeroCanales = Math.max(1, ...bloques.map((bloque) => bloque.length));
  const canales = Array.from({ length: numeroCanales }, () => new Float32Array(muestras));
  let posicion = 0;
  for (const bloque of bloques) {
    canales.forEach((canal, indice) => {
      const origen = bloque[indice] ?? bloque[0];
      if (origen !== undefined) canal.set(origen, posicion);
    });
    posicion += bloque[0]?.length ?? 0;
  }
  return { frecuencia, canales };
};
