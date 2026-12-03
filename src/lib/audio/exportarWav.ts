/** Muestras de audio sin depender de AudioBuffer, para poder usarlo fuera del navegador. */
export type MuestrasAudio = {
  /** Muestras por segundo, por ejemplo 44100. */
  frecuencia: number;
  /** Un Float32Array por canal, con valores entre -1 y 1. */
  canales: readonly Float32Array[];
};

/** Fundido de entrada y salida para evitar clics en los bordes del corte, en milisegundos. */
export const FUNDIDO_MS = 3;

const BYTES_POR_MUESTRA = 2;
const TAMANO_CABECERA = 44;

/**
 * Codifica un tramo [inicio, fin) en segundos como WAV PCM de 16 bits.
 * Aplica un fundido corto al principio y al final para que el corte no haga clic.
 */
export const codificarWav = (
  audio: MuestrasAudio,
  inicio: number,
  fin: number,
  fundidoMs: number = FUNDIDO_MS,
): Uint8Array<ArrayBuffer> => {
  const numeroCanales = Math.max(1, audio.canales.length);
  const totalMuestras = audio.canales[0]?.length ?? 0;
  const primera = Math.min(totalMuestras, Math.max(0, Math.round(inicio * audio.frecuencia)));
  const ultima = Math.min(totalMuestras, Math.max(primera, Math.round(fin * audio.frecuencia)));
  const longitud = ultima - primera;
  const muestrasFundido = Math.min(
    Math.floor(longitud / 2),
    Math.round((fundidoMs / 1000) * audio.frecuencia),
  );

  const bytesDatos = longitud * numeroCanales * BYTES_POR_MUESTRA;
  const buffer = new ArrayBuffer(TAMANO_CABECERA + bytesDatos);
  const vista = new DataView(buffer);
  const escribirTexto = (posicion: number, texto: string): void => {
    for (let indice = 0; indice < texto.length; indice += 1) {
      vista.setUint8(posicion + indice, texto.charCodeAt(indice));
    }
  };

  // Cabecera RIFF/WAVE estándar
  escribirTexto(0, 'RIFF');
  vista.setUint32(4, 36 + bytesDatos, true);
  escribirTexto(8, 'WAVE');
  escribirTexto(12, 'fmt ');
  vista.setUint32(16, 16, true); // tamaño del bloque fmt
  vista.setUint16(20, 1, true); // PCM
  vista.setUint16(22, numeroCanales, true);
  vista.setUint32(24, audio.frecuencia, true);
  vista.setUint32(28, audio.frecuencia * numeroCanales * BYTES_POR_MUESTRA, true);
  vista.setUint16(32, numeroCanales * BYTES_POR_MUESTRA, true);
  vista.setUint16(34, 8 * BYTES_POR_MUESTRA, true);
  escribirTexto(36, 'data');
  vista.setUint32(40, bytesDatos, true);

  let posicion = TAMANO_CABECERA;
  for (let indice = 0; indice < longitud; indice += 1) {
    const ganancia =
      muestrasFundido === 0
        ? 1
        : Math.min(1, indice / muestrasFundido, (longitud - 1 - indice) / muestrasFundido);
    for (let canal = 0; canal < numeroCanales; canal += 1) {
      const muestra = (audio.canales[canal]?.[primera + indice] ?? 0) * ganancia;
      const limitada = Math.max(-1, Math.min(1, muestra));
      vista.setInt16(posicion, limitada < 0 ? limitada * 0x8000 : limitada * 0x7fff, true);
      posicion += BYTES_POR_MUESTRA;
    }
  }
  return new Uint8Array(buffer);
};

/** Nombre de archivo seguro a partir del nombre de un corte. */
export const nombreArchivoSeguro = (nombre: string, extension: string): string => {
  const limpio = nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // quita las tildes
    .replace(/[^a-zA-Z0-9 ._+\-–·]/g, '')
    .replace(/^\.+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return `${limpio.length > 0 ? limpio : 'corte'}.${extension}`;
};
