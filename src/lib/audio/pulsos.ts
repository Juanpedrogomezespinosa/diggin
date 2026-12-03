// Detección de los pulsos reales de un audio: dónde cae cada negra, aunque el tempo
// varíe (Gemini y los músicos no tocan con metrónomo).
//
// 1. Envolvente de ataques: cuánto "aparece" de nuevo en el espectro en cada instante.
// 2. Tempo aproximado por autocorrelación de la envolvente.
// 3. Seguimiento de pulsos con programación dinámica (D. Ellis, 2007): elige la serie de
//    pulsos que mejor cae sobre los ataques sin alejarse mucho del tempo de un pulso a otro.
// 4. Afinado: cada pulso se lleva al ataque más cercano si lo hay; si no, se coloca
//    siguiendo el tempo de sus vecinos para que no tiemble.

/** Frecuencia a la que se analiza: suficiente para ver ataques y el doble de rápido que 44,1 kHz. */
const FRECUENCIA_ANALISIS = 22050;
const TAMANO_VENTANA = 1024;
/** 128 muestras a 22 050 Hz: un valor de la envolvente cada 5,8 ms. */
const SALTO = 128;

const BPM_MINIMO = 60;
const BPM_MAXIMO = 180;
/** Cuánto castiga el seguimiento que un pulso se aleje del tempo (más alto, más rígido). */
const RIGIDEZ_TEMPO = 100;
/** Distancia máxima a la que se busca un ataque para afinar un pulso, en segundos. */
const VENTANA_AFINADO = 0.035;
/** Ventana ampliada, solo para ataques muy claros (golpes que la curva suave no alcanza). */
const VENTANA_AFINADO_AMPLIA = 0.07;
/** Subida mínima, en dB, para aceptar un ataque en la ventana ampliada. */
const SUBIDA_ATAQUE_CLARO_DB = 10;
/** Fuerza mínima del ataque (en desviaciones típicas de la envolvente) para afinar con él. */
const FUERZA_MINIMA_ATAQUE = 1;

export type Envolvente = {
  valores: Float32Array;
  /** Valores por segundo. */
  marcosPorSegundo: number;
  /** Segundo al que corresponde el valor 0 (el centro de la primera ventana). */
  retraso: number;
};

export type ResultadoPulsos = {
  /** Segundo en que cae cada pulso, en orden. */
  pulsos: number[];
  /** Tempo medio en BPM, solo orientativo. */
  bpmMedio: number;
};

/** Mezcla a mono y baja a la frecuencia de análisis (media de cada bloque, que ya filtra). */
export const prepararMono = (
  canales: readonly Float32Array[],
  frecuencia: number,
): Float32Array => {
  const factor = Math.max(1, Math.round(frecuencia / FRECUENCIA_ANALISIS));
  const longitud = canales[0]?.length ?? 0;
  const salida = new Float32Array(Math.floor(longitud / factor));
  const peso = 1 / (factor * Math.max(1, canales.length));
  for (let indice = 0; indice < salida.length; indice += 1) {
    let suma = 0;
    for (const canal of canales) {
      for (let paso = 0; paso < factor; paso += 1) suma += canal[indice * factor + paso] ?? 0;
    }
    salida[indice] = suma * peso;
  }
  return salida;
};

/** FFT radix-2 en el sitio. La longitud debe ser potencia de 2. */
const fft = (real: Float64Array, imaginaria: Float64Array): void => {
  const n = real.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const r = real[i] ?? 0;
      real[i] = real[j] ?? 0;
      real[j] = r;
      const m = imaginaria[i] ?? 0;
      imaginaria[i] = imaginaria[j] ?? 0;
      imaginaria[j] = m;
    }
  }
  for (let tramo = 2; tramo <= n; tramo <<= 1) {
    const angulo = (-2 * Math.PI) / tramo;
    const wr = Math.cos(angulo);
    const wi = Math.sin(angulo);
    const mitad = tramo >> 1;
    for (let i = 0; i < n; i += tramo) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < mitad; k += 1) {
        const a = i + k;
        const b = a + mitad;
        const br = real[b] ?? 0;
        const bi = imaginaria[b] ?? 0;
        const tr = br * cr - bi * ci;
        const ti = br * ci + bi * cr;
        const ar = real[a] ?? 0;
        const ai = imaginaria[a] ?? 0;
        real[b] = ar - tr;
        imaginaria[b] = ai - ti;
        real[a] = ar + tr;
        imaginaria[a] = ai + ti;
        const siguiente = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = siguiente;
      }
    }
  }
};

/**
 * Envolvente de ataques por flujo espectral: en cada instante, cuánto ha crecido el
 * espectro (en escala logarítmica) respecto al anterior. Se le quita la media local y se
 * normaliza, así que un valor de 1 es un ataque de fuerza típica.
 */
export const envolventeAtaques = (mono: Float32Array, frecuencia: number): Envolvente => {
  const marcos = Math.max(0, Math.floor((mono.length - TAMANO_VENTANA) / SALTO));
  const bins = TAMANO_VENTANA / 2;
  const ventana = Float64Array.from(
    { length: TAMANO_VENTANA },
    (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / TAMANO_VENTANA),
  );
  const real = new Float64Array(TAMANO_VENTANA);
  const imaginaria = new Float64Array(TAMANO_VENTANA);
  let anterior = new Float64Array(bins);
  let actual = new Float64Array(bins);
  const flujo = new Float32Array(marcos);

  for (let marco = 0; marco < marcos; marco += 1) {
    const origen = marco * SALTO;
    for (let i = 0; i < TAMANO_VENTANA; i += 1) {
      real[i] = (mono[origen + i] ?? 0) * (ventana[i] ?? 0);
      imaginaria[i] = 0;
    }
    fft(real, imaginaria);
    let suma = 0;
    for (let k = 1; k < bins; k += 1) {
      // Compresión logarítmica suave: con más, un hi-hat flojo pesaría casi como un bombo
      // y el seguimiento podría engancharse a los contratiempos
      const magnitud = Math.log1p(Math.hypot(real[k] ?? 0, imaginaria[k] ?? 0));
      actual[k] = magnitud;
      const crecimiento = magnitud - (anterior[k] ?? 0);
      if (crecimiento > 0) suma += crecimiento;
    }
    flujo[marco] = suma;
    [anterior, actual] = [actual, anterior];
  }

  // Media móvil de 1 s para quitar el nivel de fondo
  const marcosPorSegundo = frecuencia / SALTO;
  const radio = Math.round(marcosPorSegundo / 2);
  const valores = new Float32Array(marcos);
  let acumulado = 0;
  let cuantos = 0;
  for (let i = 0; i < Math.min(marcos, radio); i += 1) {
    acumulado += flujo[i] ?? 0;
    cuantos += 1;
  }
  for (let i = 0; i < marcos; i += 1) {
    const entra = i + radio;
    if (entra < marcos) {
      acumulado += flujo[entra] ?? 0;
      cuantos += 1;
    }
    const sale = i - radio - 1;
    if (sale >= 0) {
      acumulado -= flujo[sale] ?? 0;
      cuantos -= 1;
    }
    valores[i] = Math.max(0, (flujo[i] ?? 0) - acumulado / Math.max(1, cuantos));
  }
  let cuadrados = 0;
  for (const valor of valores) cuadrados += valor * valor;
  const desviacion = Math.sqrt(cuadrados / Math.max(1, marcos)) || 1;
  for (let i = 0; i < marcos; i += 1) valores[i] = (valores[i] ?? 0) / desviacion;

  return { valores, marcosPorSegundo, retraso: TAMANO_VENTANA / 2 / frecuencia };
};

/** Valor de la envolvente en una posición con decimales (interpolación lineal). */
const valorEn = (valores: Float32Array, posicion: number): number => {
  const base = Math.floor(posicion);
  const fraccion = posicion - base;
  return (valores[base] ?? 0) * (1 - fraccion) + (valores[base + 1] ?? 0) * fraccion;
};

/** Cuánto se parece la envolvente a sí misma desplazada 1, 2 y 4 pulsos de este tempo. */
const puntuacionTempo = (envolvente: Envolvente, bpm: number): number => {
  const { valores, marcosPorSegundo } = envolvente;
  const periodo = (60 / bpm) * marcosPorSegundo;
  let suma = 0;
  for (let i = 0; i < valores.length; i += 1) {
    const valor = valores[i] ?? 0;
    if (valor === 0) continue;
    suma +=
      valor *
      (valorEn(valores, i + periodo) +
        valorEn(valores, i + 2 * periodo) / 2 +
        valorEn(valores, i + 4 * periodo) / 4);
  }
  return suma;
};

/** Preferencia suave por los tempos habituales al samplear (centrada en 100 BPM). */
const preferencia = (bpm: number): number => Math.exp(-0.5 * (Math.log2(bpm / 100) / 0.9) ** 2);

/**
 * Tempo aproximado. Con una pista (el BPM del prompt), manda el tempo cercano a ella si la
 * música lo respalda; si no, su mitad o su doble. Sin pista, se prefieren tempos de 70 a 140.
 */
export const estimarTempo = (envolvente: Envolvente, pista: number | null): number => {
  const puntuaciones: { bpm: number; puntuacion: number }[] = [];
  for (let bpm = BPM_MINIMO; bpm <= BPM_MAXIMO; bpm += 0.5) {
    puntuaciones.push({ bpm, puntuacion: puntuacionTempo(envolvente, bpm) });
  }
  const mejorDe = (lista: { bpm: number; puntuacion: number }[]) =>
    lista.reduce<{ bpm: number; puntuacion: number } | null>(
      (a, b) => (a === null || b.puntuacion > a.puntuacion ? b : a),
      null,
    );
  const ponderado = mejorDe(
    puntuaciones.map(({ bpm, puntuacion }) => ({ bpm, puntuacion: puntuacion * preferencia(bpm) })),
  );
  const maximo = mejorDe(puntuaciones)?.puntuacion ?? 0;
  let elegido = ponderado === null ? null : puntuaciones.find(({ bpm }) => bpm === ponderado.bpm);
  if (pista !== null && pista > 0) {
    for (const objetivo of [pista, pista / 2, pista * 2]) {
      const cercano = mejorDe(
        puntuaciones.filter(({ bpm }) => Math.abs(bpm / objetivo - 1) <= 0.1),
      );
      if (cercano !== null && cercano.puntuacion >= maximo * 0.5) {
        elegido = cercano;
        break;
      }
    }
  }
  if (elegido === null || elegido === undefined) return 100;
  // Afinado a 0,05 BPM alrededor del elegido
  let fino = elegido;
  for (let bpm = elegido.bpm - 0.5; bpm <= elegido.bpm + 0.5; bpm += 0.05) {
    const puntuacion = puntuacionTempo(envolvente, bpm);
    if (puntuacion > fino.puntuacion) fino = { bpm, puntuacion };
  }
  return fino.bpm;
};

/** Seguimiento de pulsos: devuelve los marcos de la envolvente en que cae cada pulso. */
const seguirPulsos = (envolvente: Envolvente, bpm: number): number[] => {
  const { valores, marcosPorSegundo } = envolvente;
  const n = valores.length;
  const periodo = (60 / bpm) * marcosPorSegundo;
  if (n === 0 || !(periodo > 1)) return [];
  const puntos = new Float64Array(n);
  const anterior = new Int32Array(n).fill(-1);
  const desdeMin = Math.round(periodo / 2);
  const desdeMax = Math.round(periodo * 2);
  for (let i = 0; i < n; i += 1) {
    let mejor = Number.NEGATIVE_INFINITY;
    let elegido = -1;
    for (let distancia = desdeMin; distancia <= desdeMax; distancia += 1) {
      const j = i - distancia;
      if (j < 0) break;
      const castigo = -RIGIDEZ_TEMPO * Math.log(distancia / periodo) ** 2;
      const candidato = (puntos[j] ?? 0) + castigo;
      if (candidato > mejor) {
        mejor = candidato;
        elegido = j;
      }
    }
    puntos[i] = (valores[i] ?? 0) + (elegido >= 0 ? mejor : 0);
    anterior[i] = elegido;
  }
  // El último pulso es el de mejor puntuación dentro del último periodo
  let ultimo = Math.max(0, n - Math.round(periodo));
  for (let i = ultimo; i < n; i += 1) if ((puntos[i] ?? 0) > (puntos[ultimo] ?? 0)) ultimo = i;
  const marcos: number[] = [];
  for (let i = ultimo; i >= 0; i = anterior[i] ?? -1) marcos.push(i);
  return marcos.reverse();
};

/** Pulsos a cada lado que se usan para suavizar la curva de tempo. */
const RADIO_SUAVIZADO = 4;

/**
 * Suaviza los pulsos: cada uno se recoloca en la recta que mejor pasa por sus vecinos.
 * El tempo de una canción cambia poco a poco; los saltos bruscos son errores del seguimiento.
 * Se hace en dos pasadas, y en la segunda se ignoran los pulsos que se alejaban mucho.
 */
const suavizar = (tiempos: readonly number[]): number[] => {
  let actuales = [...tiempos];
  for (let pasada = 0; pasada < 2; pasada += 1) {
    const previos = actuales;
    actuales = previos.map((_, indice) => {
      const desde = Math.max(0, indice - RADIO_SUAVIZADO);
      const hasta = Math.min(previos.length - 1, indice + RADIO_SUAVIZADO);
      let n = 0;
      let sk = 0;
      let st = 0;
      let skk = 0;
      let skt = 0;
      for (let k = desde; k <= hasta; k += 1) {
        const t = previos[k] ?? 0;
        // En la segunda pasada, los que se alejaban más de 40 ms de su recta no cuentan
        if (pasada === 1 && k !== indice && Math.abs(t - (tiempos[k] ?? t)) > 0.04) continue;
        n += 1;
        sk += k;
        st += t;
        skk += k * k;
        skt += k * t;
      }
      const denominador = n * skk - sk * sk;
      if (n < 3 || denominador === 0) return previos[indice] ?? 0;
      const pendiente = (n * skt - sk * st) / denominador;
      return (st - pendiente * sk) / n + pendiente * indice;
    });
  }
  return actuales;
};

/** Para localizar un ataque: energía de lo que viene contra la de lo que había. */
const ANTES_ATAQUE = 0.025;
const DESPUES_ATAQUE = 0.008;
/** Subida mínima de energía para considerar que hay un ataque, en dB. */
const SUBIDA_MINIMA_DB = 6;

/** Suma acumulada de los cuadrados, para medir la energía de cualquier tramo al momento. */
const energiaAcumulada = (mono: Float32Array): Float64Array => {
  const acumulada = new Float64Array(mono.length + 1);
  for (let i = 0; i < mono.length; i += 1) {
    acumulada[i + 1] = (acumulada[i] ?? 0) + (mono[i] ?? 0) ** 2;
  }
  return acumulada;
};

/**
 * Busca el comienzo exacto de un ataque cerca de un tiempo, en la propia onda: el punto
 * en que la energía de los 8 ms siguientes más supera a la de los 25 ms anteriores.
 * Comparar con un tramo largo de antes evita confundir con un golpe el vaivén rápido de
 * un pad o un bajo. Devuelve null si no hay ataque claro.
 */
const ataqueEnOnda = (
  acumulada: Float64Array,
  frecuencia: number,
  tiempo: number,
  ventana: number,
  subidaMinima = SUBIDA_MINIMA_DB,
): number | null => {
  const total = acumulada.length - 1;
  const antes = Math.round(ANTES_ATAQUE * frecuencia);
  const despues = Math.round(DESPUES_ATAQUE * frecuencia);
  const desde = Math.max(antes, Math.round((tiempo - ventana) * frecuencia));
  const hasta = Math.min(total - despues, Math.round((tiempo + ventana) * frecuencia));
  const media = (inicio: number, fin: number): number =>
    ((acumulada[fin] ?? 0) - (acumulada[inicio] ?? 0)) / Math.max(1, fin - inicio);
  let mejor = -1;
  let mejorSubida = subidaMinima;
  // Cada 0,5 ms basta: el ataque se localiza con más precisión de la que se oye
  const paso = Math.max(1, Math.round(frecuencia * 0.0005));
  for (let punto = desde; punto <= hasta; punto += paso) {
    const subida =
      10 *
      Math.log10((media(punto, punto + despues) + 1e-10) / (media(punto - antes, punto) + 1e-10));
    if (subida > mejorSubida) {
      mejorSubida = subida;
      mejor = punto;
    }
  }
  return mejor === -1 ? null : mejor / frecuencia;
};

/**
 * Afina los pulsos: se suaviza la curva de tempo y, donde hay un ataque claro muy cerca
 * (un golpe de batería, una nota), el pulso se lleva a su comienzo exacto.
 */
const afinarPulsos = (
  envolvente: Envolvente,
  mono: Float32Array,
  frecuencia: number,
  marcos: readonly number[],
): number[] => {
  const { valores, marcosPorSegundo, retraso } = envolvente;
  const suaves = suavizar(marcos.map((marco) => marco / marcosPorSegundo + retraso));
  const radio = Math.round(VENTANA_AFINADO_AMPLIA * marcosPorSegundo);
  const acumulada = energiaAcumulada(mono);
  const ataques = suaves.map((tiempo) => {
    // Solo se busca el ataque si la envolvente ve uno claro cerca
    const centro = Math.round((tiempo - retraso) * marcosPorSegundo);
    let fuerza = 0;
    for (
      let i = Math.max(0, centro - radio);
      i <= Math.min(valores.length - 1, centro + radio);
      i += 1
    ) {
      fuerza = Math.max(fuerza, valores[i] ?? 0);
    }
    return fuerza < FUERZA_MINIMA_ATAQUE
      ? null
      : (ataqueEnOnda(
          acumulada,
          frecuencia,
          tiempo,
          VENTANA_AFINADO_AMPLIA,
          SUBIDA_ATAQUE_CLARO_DB,
        ) ?? ataqueEnOnda(acumulada, frecuencia, tiempo, VENTANA_AFINADO));
  });
  // El análisis espectral desplaza todos los pulsos más o menos lo mismo: los que no tienen
  // ataque se corrigen con lo que se han desplazado, en mediana, los que sí lo tienen
  const desvios = ataques
    .map((ataque, indice) => (ataque === null ? null : ataque - (suaves[indice] ?? 0)))
    .filter((desvio): desvio is number => desvio !== null)
    .sort((a, b) => a - b);
  const correccion = desvios[Math.floor(desvios.length / 2)] ?? 0;
  const afinados = suaves.map((tiempo, indice) => ataques[indice] ?? tiempo + correccion);

  // Por seguridad, en orden y separados al menos un tercio del periodo medio
  const periodoMedio =
    afinados.length > 1 ? ((afinados.at(-1) ?? 0) - (afinados[0] ?? 0)) / (afinados.length - 1) : 0;
  const limpio: number[] = [];
  for (const tiempo of afinados) {
    const previo = limpio.at(-1);
    if (previo === undefined || tiempo - previo >= periodoMedio / 3) limpio.push(tiempo);
  }
  return limpio;
};

/** Tempo medio a partir de los pulsos (mediana de los intervalos, que ignora los raros). */
export const bpmDePulsos = (pulsos: readonly number[]): number => {
  const intervalos = pulsos
    .slice(1)
    .map((tiempo, indice) => tiempo - (pulsos[indice] ?? 0))
    .sort((a, b) => a - b);
  const mediana = intervalos[Math.floor(intervalos.length / 2)];
  return mediana === undefined || mediana <= 0 ? 0 : 60 / mediana;
};

/**
 * Detecta los pulsos de un audio. `pista` es el BPM esperado (el del prompt), si se sabe.
 * Devuelve null si el audio es demasiado corto o no tiene pulso reconocible.
 */
export const detectarPulsos = (
  canales: readonly Float32Array[],
  frecuencia: number,
  pista: number | null,
): ResultadoPulsos | null => {
  const factor = Math.max(1, Math.round(frecuencia / FRECUENCIA_ANALISIS));
  const mono = prepararMono(canales, frecuencia);
  const frecuenciaMono = frecuencia / factor;
  const envolvente = envolventeAtaques(mono, frecuenciaMono);
  if (envolvente.valores.length < envolvente.marcosPorSegundo * 4) return null;
  const bpm = estimarTempo(envolvente, pista);
  const pulsos = afinarPulsos(envolvente, mono, frecuenciaMono, seguirPulsos(envolvente, bpm));
  if (pulsos.length < 8) return null;
  return { pulsos, bpmMedio: bpmDePulsos(pulsos) };
};
