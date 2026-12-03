import type { MuestrasAudio } from '@/lib/audio/exportarWav';
import type { Curva, DireccionFundido, Filtro, Tramo } from '@/lib/editor/formato';

// Operaciones del editor sobre muestras. Son puras: devuelven un audio nuevo y no tocan
// el de entrada, porque los pasos anteriores se guardan en caché para deshacer al instante.

export type Sonido = MuestrasAudio;

/** Rampa en los bordes de un tramo al cambiar su volumen, para que no haga clic. */
const RAMPA_BORDE_MS = 2;

export const duracionDe = (sonido: Sonido): number =>
  (sonido.canales[0]?.length ?? 0) / sonido.frecuencia;

const longitudDe = (sonido: Sonido): number => sonido.canales[0]?.length ?? 0;

/** Muestra que corresponde a un segundo, dentro del audio. */
export const muestraEn = (sonido: Sonido, segundos: number): number =>
  Math.min(longitudDe(sonido), Math.max(0, Math.round(segundos * sonido.frecuencia)));

/** Tramo en muestras [a, b), dentro del audio. */
const limites = (sonido: Sonido, tramo: Tramo): [number, number] => {
  const a = muestraEn(sonido, tramo.inicio);
  return [a, Math.max(a, muestraEn(sonido, tramo.fin))];
};

const copiar = (sonido: Sonido): Sonido => ({
  frecuencia: sonido.frecuencia,
  canales: sonido.canales.map((canal) => canal.slice()),
});

/** Une trozos de audio de los mismos canales, en orden. */
const unir = (frecuencia: number, numeroCanales: number, trozos: readonly Sonido[]): Sonido => {
  const total = trozos.reduce((suma, trozo) => suma + longitudDe(trozo), 0);
  const canales = Array.from({ length: numeroCanales }, () => new Float32Array(total));
  let posicion = 0;
  for (const trozo of trozos) {
    canales.forEach((canal, indice) => {
      const origen = trozo.canales[indice] ?? trozo.canales[0];
      if (origen !== undefined) canal.set(origen, posicion);
    });
    posicion += longitudDe(trozo);
  }
  return { frecuencia, canales };
};

/** Las muestras [a, b) del audio, sin copiar. */
const trozo = (sonido: Sonido, a: number, b: number): Sonido => ({
  frecuencia: sonido.frecuencia,
  canales: sonido.canales.map((canal) => canal.subarray(a, b)),
});

const silencio = (frecuencia: number, numeroCanales: number, muestras: number): Sonido => ({
  frecuencia,
  canales: Array.from({ length: numeroCanales }, () => new Float32Array(muestras)),
});

/**
 * Adapta un audio a los canales del proyecto: de mono a estéreo se duplica y de estéreo a
 * mono se mezcla. La frecuencia ya coincide: el navegador decodifica y graba a la suya.
 */
export const adaptarCanales = (sonido: Sonido, numeroCanales: number): Sonido => {
  if (sonido.canales.length === numeroCanales) return sonido;
  const longitud = longitudDe(sonido);
  if (numeroCanales === 1) {
    const mezcla = new Float32Array(longitud);
    for (const canal of sonido.canales) {
      for (let i = 0; i < longitud; i += 1) mezcla[i] = (mezcla[i] ?? 0) + (canal[i] ?? 0);
    }
    for (let i = 0; i < longitud; i += 1) mezcla[i] = (mezcla[i] ?? 0) / sonido.canales.length;
    return { frecuencia: sonido.frecuencia, canales: [mezcla] };
  }
  return {
    frecuencia: sonido.frecuencia,
    canales: Array.from(
      { length: numeroCanales },
      (_, indice) => sonido.canales[indice] ?? sonido.canales[0] ?? new Float32Array(longitud),
    ),
  };
};

// --- Edición ---

export const borrar = (sonido: Sonido, tramo: Tramo): Sonido => {
  const [a, b] = limites(sonido, tramo);
  return unir(sonido.frecuencia, sonido.canales.length, [
    trozo(sonido, 0, a),
    trozo(sonido, b, longitudDe(sonido)),
  ]);
};

/** Se queda solo con el tramo. */
export const recortar = (sonido: Sonido, tramo: Tramo): Sonido => {
  const [a, b] = limites(sonido, tramo);
  return copiar(trozo(sonido, a, b));
};

/** Copia del tramo, para pegarlo. */
export const extraer = (sonido: Sonido, tramo: Tramo): Sonido => recortar(sonido, tramo);

export const insertarSilencio = (sonido: Sonido, en: number, duracion: number): Sonido => {
  const punto = muestraEn(sonido, en);
  return unir(sonido.frecuencia, sonido.canales.length, [
    trozo(sonido, 0, punto),
    silencio(sonido.frecuencia, sonido.canales.length, Math.round(duracion * sonido.frecuencia)),
    trozo(sonido, punto, longitudDe(sonido)),
  ]);
};

/** Mete un audio en un punto, o en lugar de un tramo si se da `reemplazar`. */
export const insertar = (
  sonido: Sonido,
  en: number,
  reemplazar: Tramo | null,
  pieza: Sonido,
): Sonido => {
  const [a, b] =
    reemplazar === null
      ? [muestraEn(sonido, en), muestraEn(sonido, en)]
      : limites(sonido, reemplazar);
  return unir(sonido.frecuencia, sonido.canales.length, [
    trozo(sonido, 0, a),
    adaptarCanales(pieza, sonido.canales.length),
    trozo(sonido, b, longitudDe(sonido)),
  ]);
};

// --- Volumen ---

/**
 * Multiplica cada muestra del tramo por `ganancia(posición)`, con la posición de 0 a 1
 * dentro del tramo. Si `rampas`, el cambio entra y sale en 2 ms para no hacer clic
 * (salvo en el principio o el final del audio, donde no hay nada con que empalmar).
 */
const cambiarVolumen = (
  sonido: Sonido,
  tramo: Tramo,
  ganancia: (posicion: number) => number,
  rampas: boolean,
): Sonido => {
  const resultado = copiar(sonido);
  const [a, b] = limites(sonido, tramo);
  const largo = b - a;
  if (largo === 0) return resultado;
  const rampa = rampas
    ? Math.min(Math.floor(largo / 2), Math.round((RAMPA_BORDE_MS / 1000) * sonido.frecuencia))
    : 0;
  const rampaInicio = a > 0 ? rampa : 0;
  const rampaFin = b < longitudDe(sonido) ? rampa : 0;
  for (let i = 0; i < largo; i += 1) {
    let g = ganancia(largo === 1 ? 0 : i / (largo - 1));
    // Mezcla con la ganancia 1 en los bordes
    const peso = Math.min(
      rampaInicio > 0 ? i / rampaInicio : 1,
      rampaFin > 0 ? (largo - 1 - i) / rampaFin : 1,
      1,
    );
    g = 1 + (g - 1) * peso;
    for (const canal of resultado.canales) canal[a + i] = (canal[a + i] ?? 0) * g;
  }
  return resultado;
};

export const silenciar = (sonido: Sonido, tramo: Tramo): Sonido =>
  cambiarVolumen(sonido, tramo, () => 0, true);

export const decibeliosAFactor = (db: number): number => 10 ** (db / 20);

export const ganancia = (sonido: Sonido, tramo: Tramo, db: number): Sonido => {
  const factor = decibeliosAFactor(db);
  return cambiarVolumen(sonido, tramo, () => factor, true);
};

/** Valor absoluto más alto del tramo, en todos los canales. */
export const picoDe = (sonido: Sonido, tramo: Tramo): number => {
  const [a, b] = limites(sonido, tramo);
  let pico = 0;
  for (const canal of sonido.canales) {
    for (let i = a; i < b; i += 1) pico = Math.max(pico, Math.abs(canal[i] ?? 0));
  }
  return pico;
};

/** Sube o baja el tramo para que su pico quede en `picoDb` (0 dB = el máximo). */
export const normalizar = (sonido: Sonido, tramo: Tramo, picoDb: number): Sonido => {
  const pico = picoDe(sonido, tramo);
  if (pico === 0) return copiar(sonido);
  const factor = decibeliosAFactor(picoDb) / pico;
  return cambiarVolumen(sonido, tramo, () => factor, true);
};

/** Forma del fundido de entrada: de 0 a 1 según avanza. La de salida es la misma al revés. */
export const formaCurva = (curva: Curva, x: number): number => {
  switch (curva) {
    case 'lineal':
      return x;
    case 'exponencial':
      // Empieza despacio y acaba deprisa: suena más natural al oído que la lineal
      return x * x;
    case 's':
      return 0.5 - 0.5 * Math.cos(Math.PI * x);
  }
};

export const fundido = (
  sonido: Sonido,
  tramo: Tramo,
  direccion: DireccionFundido,
  curva: Curva,
): Sonido =>
  cambiarVolumen(
    sonido,
    tramo,
    (x) => formaCurva(curva, direccion === 'entrada' ? x : 1 - x),
    false,
  );

/** Quita el desplazamiento de continua (DC): resta la media de cada canal en el tramo. */
export const quitarDc = (sonido: Sonido, tramo: Tramo): Sonido => {
  const resultado = copiar(sonido);
  const [a, b] = limites(sonido, tramo);
  if (b <= a) return resultado;
  for (const canal of resultado.canales) {
    let suma = 0;
    for (let i = a; i < b; i += 1) suma += canal[i] ?? 0;
    const media = suma / (b - a);
    for (let i = a; i < b; i += 1) canal[i] = (canal[i] ?? 0) - media;
  }
  return resultado;
};

// --- Efectos ---

/**
 * En los bordes del tramo, pasa del original al procesado en 2 ms: sin esto, cortar en
 * mitad de una onda hace clic. Donde el tramo toca el principio o el final, no hace falta.
 */
const fundirBordes = (original: Sonido, procesado: Sonido, a: number, b: number): void => {
  const rampa = Math.min(
    Math.floor((b - a) / 2),
    Math.round((RAMPA_BORDE_MS / 1000) * original.frecuencia),
  );
  if (rampa === 0) return;
  procesado.canales.forEach((canal, indice) => {
    const fuente = original.canales[indice];
    if (fuente === undefined) return;
    for (let i = 0; i < rampa; i += 1) {
      const peso = i / rampa;
      if (a > 0) canal[a + i] = (fuente[a + i] ?? 0) * (1 - peso) + (canal[a + i] ?? 0) * peso;
      if (b < fuente.length) {
        const j = b - 1 - i;
        canal[j] = (fuente[j] ?? 0) * (1 - peso) + (canal[j] ?? 0) * peso;
      }
    }
  });
};

/** Reverse: el tramo suena al revés. */
export const invertir = (sonido: Sonido, tramo: Tramo): Sonido => {
  const resultado = copiar(sonido);
  const [a, b] = limites(sonido, tramo);
  for (const canal of resultado.canales) canal.subarray(a, b).reverse();
  fundirBordes(sonido, resultado, a, b);
  return resultado;
};

type Coeficientes = { b0: number; b1: number; b2: number; a1: number; a2: number };

/** Biquad de Butterworth (Q = 0,707), con las fórmulas del "Audio EQ Cookbook". */
const coeficientes = (filtro: Filtro, frecuencia: number, muestreo: number): Coeficientes => {
  const w0 = (2 * Math.PI * Math.min(frecuencia, muestreo * 0.49)) / muestreo;
  const alfa = Math.sin(w0) / (2 * Math.SQRT1_2);
  const coseno = Math.cos(w0);
  const a0 = 1 + alfa;
  const [b0, b1, b2] =
    filtro === 'pasoBajo'
      ? [(1 - coseno) / 2, 1 - coseno, (1 - coseno) / 2]
      : [(1 + coseno) / 2, -(1 + coseno), (1 + coseno) / 2];
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: (-2 * coseno) / a0, a2: (1 - alfa) / a0 };
};

/** Pasa el filtro una vez sobre las muestras [a, b) del canal, en su sitio. */
const pasarBiquad = (canal: Float32Array, a: number, b: number, c: Coeficientes): void => {
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = a; i < b; i += 1) {
    const x0 = canal[i] ?? 0;
    const y0 = c.b0 * x0 + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    canal[i] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }
};

/** Filtro paso bajo o paso alto de 24 dB/octava (dos biquads seguidos) sobre el tramo. */
export const filtrar = (
  sonido: Sonido,
  tramo: Tramo,
  filtro: Filtro,
  frecuencia: number,
): Sonido => {
  const resultado = copiar(sonido);
  const [a, b] = limites(sonido, tramo);
  const c = coeficientes(filtro, frecuencia, sonido.frecuencia);
  for (const canal of resultado.canales) {
    pasarBiquad(canal, a, b, c);
    pasarBiquad(canal, a, b, c);
  }
  fundirBordes(sonido, resultado, a, b);
  return resultado;
};
