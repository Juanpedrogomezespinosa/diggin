import { FUNDIDO_MS, type MuestrasAudio } from '@/lib/audio/exportarWav';

// Motor de audio del sampler: un único AudioContext para toda la página.
// Solo se usa en el navegador (las islas que lo importan van con client:only).

let contexto: AudioContext | null = null;

/** Audios decodificados, por id de audio. Se guardan aquí y no en un store porque pesan mucho. */
const decodificados = new Map<string, AudioBuffer>();

/** Devuelve el AudioContext, creándolo la primera vez. En iPhone solo arranca tras un toque. */
export const obtenerContexto = (): AudioContext => {
  contexto ??= new AudioContext();
  if (contexto.state === 'suspended') void contexto.resume();
  return contexto;
};

/** Decodifica un audio (MP3, WAV, M4A…) y lo guarda en caché con su id. */
export const decodificarAudio = async (id: string, datos: Blob): Promise<AudioBuffer> => {
  const enCache = decodificados.get(id);
  if (enCache !== undefined) return enCache;
  const buffer = await obtenerContexto().decodeAudioData(await datos.arrayBuffer());
  decodificados.set(id, buffer);
  return buffer;
};

export const obtenerDecodificado = (id: string): AudioBuffer | undefined => decodificados.get(id);

/** Libera los audios decodificados que ya no están en el proyecto. */
export const olvidarDecodificados = (idsVigentes: ReadonlySet<string>): void => {
  for (const id of decodificados.keys()) {
    if (!idsVigentes.has(id)) decodificados.delete(id);
  }
};

/** Convierte un AudioBuffer en muestras para las funciones puras (WAV, detección de inicio). */
export const muestrasDe = (buffer: AudioBuffer): MuestrasAudio => ({
  frecuencia: buffer.sampleRate,
  canales: Array.from({ length: buffer.numberOfChannels }, (_, canal) =>
    buffer.getChannelData(canal),
  ),
});

type Reproduccion = {
  fuente: AudioBufferSourceNode;
  ganancia: GainNode;
  /** Momento del reloj del contexto en que empezó a sonar. */
  arranque: number;
  inicio: number;
  fin: number;
  bucle: boolean;
};

let actual: Reproduccion | null = null;

/** Para lo que esté sonando, con un fundido corto para que no haga clic. */
export const detener = (): void => {
  if (actual === null) return;
  const { fuente, ganancia } = actual;
  actual = null;
  const ahora = obtenerContexto().currentTime;
  const fundido = FUNDIDO_MS / 1000;
  ganancia.gain.cancelScheduledValues(ahora);
  ganancia.gain.setValueAtTime(ganancia.gain.value, ahora);
  ganancia.gain.linearRampToValueAtTime(0, ahora + fundido);
  fuente.stop(ahora + fundido + 0.005);
};

/**
 * Reproduce el tramo [inicio, fin) de un audio, una vez o en bucle.
 * Llama a alTerminar cuando acaba solo (no cuando se para a mano o en bucle).
 */
export const reproducirTramo = (
  buffer: AudioBuffer,
  inicio: number,
  fin: number,
  bucle: boolean,
  alTerminar?: () => void,
): void => {
  detener();
  const ctx = obtenerContexto();
  const fuente = ctx.createBufferSource();
  const ganancia = ctx.createGain();
  fuente.buffer = buffer;
  fuente.connect(ganancia).connect(ctx.destination);

  const ahora = ctx.currentTime;
  const duracion = Math.max(0, fin - inicio);
  const fundido = Math.min(FUNDIDO_MS / 1000, duracion / 2);
  ganancia.gain.setValueAtTime(0, ahora);
  ganancia.gain.linearRampToValueAtTime(1, ahora + fundido);

  if (bucle) {
    fuente.loop = true;
    fuente.loopStart = inicio;
    fuente.loopEnd = fin;
    fuente.start(ahora, inicio);
  } else {
    ganancia.gain.setValueAtTime(1, ahora + duracion - fundido);
    ganancia.gain.linearRampToValueAtTime(0, ahora + duracion);
    fuente.start(ahora, inicio, duracion);
  }

  const reproduccion: Reproduccion = { fuente, ganancia, arranque: ahora, inicio, fin, bucle };
  actual = reproduccion;
  fuente.onended = () => {
    if (actual !== reproduccion) return;
    actual = null;
    alTerminar?.();
  };
};

/** true si hay un tramo sonando. */
export const estaSonando = (): boolean => actual !== null;

/** Segundo del audio que está sonando ahora, o null si no suena nada. */
export const posicionReproduccion = (): number | null => {
  if (actual === null) return null;
  const { arranque, inicio, fin, bucle } = actual;
  const transcurrido = Math.max(0, obtenerContexto().currentTime - arranque);
  const duracion = fin - inicio;
  if (duracion <= 0) return inicio;
  return bucle ? inicio + (transcurrido % duracion) : Math.min(fin, inicio + transcurrido);
};
