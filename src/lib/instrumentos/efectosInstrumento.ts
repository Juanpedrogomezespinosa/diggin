// Efectos que llevan dentro los instrumentos híbridos (como los de un Kontakt): tono,
// desgaste lo-fi (wow & flutter, saturación y ruido de vinilo) y espacio (reverb de
// convolución con una respuesta generada, sin samples ni licencias).

/** Respuesta al impulso de una sala: ruido estéreo que se apaga exponencialmente. */
const crearRespuesta = (contexto: BaseAudioContext, segundos: number): AudioBuffer => {
  const largo = Math.floor(contexto.sampleRate * segundos);
  const buffer = contexto.createBuffer(2, largo, contexto.sampleRate);
  for (let canal = 0; canal < 2; canal += 1) {
    const datos = buffer.getChannelData(canal);
    for (let i = 0; i < largo; i += 1) {
      const t = i / largo;
      // Las primeras reflexiones algo más densas y la cola, cada vez más oscura
      datos[i] = (Math.random() * 2 - 1) * (1 - t) ** 3 * (i < 400 ? i / 400 : 1);
    }
  }
  return buffer;
};

/** Ruido de vinilo: soplido suave y chasquidos sueltos, en bucle. */
const crearVinilo = (contexto: BaseAudioContext): AudioBuffer => {
  const largo = contexto.sampleRate * 4;
  const buffer = contexto.createBuffer(2, largo, contexto.sampleRate);
  for (let canal = 0; canal < 2; canal += 1) {
    const datos = buffer.getChannelData(canal);
    let anterior = 0;
    for (let i = 0; i < largo; i += 1) {
      // Soplido filtrado (ruido rosado aproximado)
      anterior = anterior * 0.97 + (Math.random() * 2 - 1) * 0.03;
      datos[i] = anterior * 0.6;
    }
    for (let k = 0; k < 40; k += 1) {
      const posicion = Math.floor(Math.random() * (largo - 200));
      const fuerza = (Math.random() * 0.6 + 0.2) * (Math.random() < 0.15 ? 2.5 : 1);
      for (let j = 0; j < 60; j += 1)
        datos[posicion + j] =
          (datos[posicion + j] ?? 0) + fuerza * (Math.random() * 2 - 1) * (1 - j / 60) ** 2;
    }
  }
  return buffer;
};

const curvaSaturacion = (cantidad: number): Float32Array<ArrayBuffer> => {
  const k = 1 + cantidad * 8;
  const curva = new Float32Array(1024);
  for (let i = 0; i < curva.length; i += 1) {
    const x = (i / (curva.length - 1)) * 2 - 1;
    curva[i] = Math.tanh(k * x) / Math.tanh(k);
  }
  return curva;
};

export type AjustesEfectos = {
  /** Corte del paso bajo, en Hz. */
  tono: number;
  /** 0 a 1: wow & flutter, saturación y vinilo. */
  desgaste: number;
  /** 0 a 1: cantidad de reverb. */
  espacio: number;
  /** Segundos de cola de la reverb. */
  tamano: number;
};

export type CadenaEfectos = {
  entrada: AudioNode;
  ajustar: (ajustes: AjustesEfectos) => void;
  /** El vinilo solo suena mientras suena el instrumento. */
  actividad: (cuando: number, hasta: number | null) => void;
  destruir: () => void;
};

export const crearCadenaEfectos = (
  contexto: BaseAudioContext,
  salida: AudioNode,
): CadenaEfectos => {
  const entrada = contexto.createGain();
  const filtro = contexto.createBiquadFilter();
  filtro.type = 'lowpass';
  filtro.Q.value = 0.6;
  // Wow & flutter: un retardo corto cuyo tiempo se mueve despacio (wow) y deprisa (flutter)
  const retardo = contexto.createDelay(0.05);
  retardo.delayTime.value = 0.012;
  const wow = contexto.createOscillator();
  wow.frequency.value = 0.55;
  const flutter = contexto.createOscillator();
  flutter.frequency.value = 7.5;
  const cantidadWow = contexto.createGain();
  const cantidadFlutter = contexto.createGain();
  wow.connect(cantidadWow).connect(retardo.delayTime);
  flutter.connect(cantidadFlutter).connect(retardo.delayTime);
  const saturacion = contexto.createWaveShaper();
  saturacion.oversample = '2x';
  // La saturación sube el nivel de las señales flojas: se compensa para que el desgaste
  // ensucie sin hacer saltar el volumen
  const compensacion = contexto.createGain();
  const seco = contexto.createGain();
  const mojado = contexto.createGain();
  const reverb = contexto.createConvolver();
  entrada.connect(filtro).connect(retardo).connect(saturacion).connect(compensacion);
  compensacion.connect(seco).connect(salida);
  compensacion.connect(reverb).connect(mojado).connect(salida);

  const vinilo = contexto.createBufferSource();
  vinilo.buffer = crearVinilo(contexto);
  vinilo.loop = true;
  const puertaVinilo = contexto.createGain();
  puertaVinilo.gain.value = 0;
  const nivelVinilo = contexto.createGain();
  vinilo.connect(puertaVinilo).connect(nivelVinilo).connect(salida);
  wow.start();
  flutter.start();
  vinilo.start();

  let tamanoActual = -1;
  let desgasteActual = -1;
  return {
    entrada,
    ajustar: ({ tono, desgaste, espacio, tamano }) => {
      const t = contexto.currentTime;
      filtro.frequency.setTargetAtTime(tono, t, 0.02);
      cantidadWow.gain.setTargetAtTime(0.0025 * desgaste, t, 0.05);
      cantidadFlutter.gain.setTargetAtTime(0.00025 * desgaste, t, 0.05);
      if (desgaste !== desgasteActual) {
        desgasteActual = desgaste;
        saturacion.curve = desgaste <= 0.02 ? null : curvaSaturacion(desgaste);
        compensacion.gain.value = desgaste <= 0.02 ? 1 : 1 / Math.sqrt(1 + desgaste * 8);
      }
      nivelVinilo.gain.setTargetAtTime(0.05 * desgaste, t, 0.05);
      seco.gain.setTargetAtTime(1 - espacio * 0.45, t, 0.03);
      mojado.gain.setTargetAtTime(espacio * 0.9, t, 0.03);
      // Rehacer la sala solo si cambia de verdad el tamaño
      if (Math.abs(tamano - tamanoActual) > 0.05) {
        tamanoActual = tamano;
        reverb.buffer = crearRespuesta(contexto, tamano);
      }
    },
    actividad: (cuando, hasta) => {
      puertaVinilo.gain.cancelScheduledValues(cuando);
      puertaVinilo.gain.setTargetAtTime(1, cuando, 0.05);
      if (hasta !== null) puertaVinilo.gain.setTargetAtTime(0, hasta, 0.4);
    },
    destruir: () => {
      wow.stop();
      flutter.stop();
      vinilo.stop();
      entrada.disconnect();
      mojado.disconnect();
      seco.disconnect();
      nivelVinilo.disconnect();
    },
  };
};
