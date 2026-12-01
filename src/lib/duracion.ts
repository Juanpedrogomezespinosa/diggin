/** Duración aproximada de una pista "Corta" en Gemini, en segundos. Pendiente de verificar. */
export const DURACION_CORTA = 30;

/** Margen sobre DURACION_CORTA: hasta aquí se recomienda "Corta" con aviso de que puede cortar el final. */
export const MARGEN_CORTA = 5;

/** Duración de N compases de 4/4 a un BPM dado, en segundos. */
export const duracionCompases = (compases: number, bpm: number): number =>
  (compases * 4 * 60) / bpm;

/** Convierte segundos a formato m:ss (por ejemplo, 75 → "1:15"). */
export const formatearTiempo = (segundos: number): string => {
  const total = Math.max(0, Math.round(Number.isFinite(segundos) ? segundos : 0));
  const minutos = Math.floor(total / 60);
  const resto = total % 60;
  return `${minutos}:${String(resto).padStart(2, '0')}`;
};
