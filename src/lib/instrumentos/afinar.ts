// Detección de la nota de un sonido (algoritmo YIN, de Cheveigné y Kawahara): se busca el
// periodo que mejor se repite en varias ventanas del sonido y se vota la nota. Sirve para
// que el Sampler sepa su nota raíz y suene afinado con la tonalidad del proyecto.

export type NotaDetectada = {
  /** Nota MIDI con decimales (60,3 = Do central 30 céntimos alto). */
  nota: number;
  /** De 0 a 1: qué parte de las ventanas coinciden en la nota. */
  confianza: number;
};

const UMBRAL_YIN = 0.15;
const FRECUENCIA = { minima: 30, maxima: 2000 } as const;

/** Frecuencia de una ventana, o null si no hay un tono claro. */
const yin = (
  datos: Float32Array,
  desde: number,
  largo: number,
  frecuenciaMuestreo: number,
): number | null => {
  const tauMin = Math.floor(frecuenciaMuestreo / FRECUENCIA.maxima);
  const tauMax = Math.min(
    Math.floor(frecuenciaMuestreo / FRECUENCIA.minima),
    Math.floor(largo / 2),
  );
  if (tauMax <= tauMin + 2) return null;
  const diferencia = new Float32Array(tauMax + 1);
  for (let tau = 1; tau <= tauMax; tau += 1) {
    let suma = 0;
    for (let i = 0; i < largo - tauMax; i += 1) {
      const d = (datos[desde + i] ?? 0) - (datos[desde + i + tau] ?? 0);
      suma += d * d;
    }
    diferencia[tau] = suma;
  }
  // Diferencia normalizada acumulada
  const normalizada = new Float32Array(tauMax + 1);
  normalizada[0] = 1;
  let acumulada = 0;
  for (let tau = 1; tau <= tauMax; tau += 1) {
    acumulada += diferencia[tau] ?? 0;
    normalizada[tau] = acumulada === 0 ? 1 : ((diferencia[tau] ?? 0) * tau) / acumulada;
  }
  let elegido = -1;
  for (let tau = tauMin; tau <= tauMax; tau += 1) {
    if ((normalizada[tau] ?? 1) < UMBRAL_YIN) {
      while (tau + 1 <= tauMax && (normalizada[tau + 1] ?? 1) < (normalizada[tau] ?? 1)) tau += 1;
      elegido = tau;
      break;
    }
  }
  if (elegido <= 0) return null;
  // Interpolación parabólica para afinar al céntimo
  const a = normalizada[elegido - 1] ?? 0;
  const b = normalizada[elegido] ?? 0;
  const c = normalizada[elegido + 1] ?? 0;
  const divisor = a - 2 * b + c;
  const ajuste = divisor === 0 ? 0 : (a - c) / (2 * divisor);
  return frecuenciaMuestreo / (elegido + ajuste);
};

/** Mezcla los canales en uno. */
const mono = (buffer: AudioBuffer): Float32Array => {
  const salida = new Float32Array(buffer.length);
  for (let canal = 0; canal < buffer.numberOfChannels; canal += 1) {
    const datos = buffer.getChannelData(canal);
    for (let i = 0; i < datos.length; i += 1)
      salida[i] = (salida[i] ?? 0) + (datos[i] ?? 0) / buffer.numberOfChannels;
  }
  return salida;
};

/**
 * Nota del tramo [inicio, fin] (en segundos) del sonido. Se salta el ataque (que suele ser
 * ruido) y analiza hasta 12 ventanas repartidas por el cuerpo del sonido.
 */
export const detectarNota = (
  buffer: AudioBuffer,
  inicio = 0,
  fin = buffer.duration,
): NotaDetectada | null => {
  const datos = mono(buffer);
  const sr = buffer.sampleRate;
  const largo = 2048;
  const desde = Math.floor((inicio + Math.min(0.06, (fin - inicio) * 0.15)) * sr);
  const hasta = Math.min(datos.length, Math.floor(fin * sr)) - largo;
  if (hasta <= desde) return null;
  const ventanas = Math.min(12, Math.max(1, Math.floor((hasta - desde) / largo)));
  const notas: number[] = [];
  for (let v = 0; v < ventanas; v += 1) {
    const posicion = Math.floor(desde + ((hasta - desde) * v) / ventanas);
    // Ventanas en silencio, fuera
    let energia = 0;
    for (let i = 0; i < largo; i += 1) energia += (datos[posicion + i] ?? 0) ** 2;
    if (energia / largo < 1e-6) continue;
    const frecuencia = yin(datos, posicion, largo, sr);
    if (frecuencia !== null) notas.push(69 + 12 * Math.log2(frecuencia / 440));
  }
  if (notas.length === 0) return null;
  // Voto por semitono (los armónicos y los errores de octava quedan en minoría)
  const votos = new Map<number, number[]>();
  for (const nota of notas) {
    const clave = Math.round(nota);
    votos.set(clave, [...(votos.get(clave) ?? []), nota]);
  }
  const [, ganadoras] = [...votos].sort((a, b) => b[1].length - a[1].length)[0] ?? [0, []];
  if (ganadoras.length === 0) return null;
  const media = ganadoras.reduce((suma, nota) => suma + nota, 0) / ganadoras.length;
  return { nota: media, confianza: ganadoras.length / Math.max(notas.length, ventanas) };
};
