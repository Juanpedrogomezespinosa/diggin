// Kit de batería sintetizado, estilo 808/909: cada sonido se genera una vez con un
// OfflineAudioContext y se guarda en caché. Sin samples ni licencias. En los pads, una
// muestra del kit tiene `audio: "kit:<id>"` y no pasa por el tempo ni el tono del proyecto.

import { RECORTE_COMPLETO, type Pad } from '@/lib/pads/formato';

export const PREFIJO_KIT = 'kit:';

export const SONIDOS_KIT = [
  { id: 'bombo', nombre: 'Bombo' },
  { id: 'caja', nombre: 'Caja' },
  { id: 'clap', nombre: 'Clap' },
  { id: 'rim', nombre: 'Rim' },
  { id: 'bombo808', nombre: 'Bombo 808' },
  { id: 'chasquido', nombre: 'Chasquido' },
  { id: 'charlesCerrado', nombre: 'Charles cerrado' },
  { id: 'charlesAbierto', nombre: 'Charles abierto' },
  { id: 'tomGrave', nombre: 'Tom grave' },
  { id: 'tomMedio', nombre: 'Tom medio' },
  { id: 'tomAgudo', nombre: 'Tom agudo' },
  { id: 'platillo', nombre: 'Platillo' },
  { id: 'conga', nombre: 'Conga' },
  { id: 'cencerro', nombre: 'Cencerro' },
  { id: 'shaker', nombre: 'Shaker' },
  { id: 'zap', nombre: 'Zap' },
] as const;
export type IdSonidoKit = (typeof SONIDOS_KIT)[number]['id'];

export const esAudioKit = (audio: string): boolean => audio.startsWith(PREFIJO_KIT);

const idDeAudio = (audio: string): IdSonidoKit | undefined => {
  const id = audio.slice(PREFIJO_KIT.length);
  return SONIDOS_KIT.find((sonido) => sonido.id === id)?.id;
};

const FRECUENCIA = 44100;

type Receta = { duracion: number; sintetizar: (contexto: OfflineAudioContext) => void };

const ruido = (contexto: OfflineAudioContext, duracion: number): AudioBufferSourceNode => {
  const buffer = contexto.createBuffer(
    1,
    Math.ceil(duracion * contexto.sampleRate),
    contexto.sampleRate,
  );
  const datos = buffer.getChannelData(0);
  for (let i = 0; i < datos.length; i += 1) datos[i] = Math.random() * 2 - 1;
  const fuente = contexto.createBufferSource();
  fuente.buffer = buffer;
  return fuente;
};

/** Envolvente de golpe: sube en 1 ms y cae exponencialmente. */
const golpe = (contexto: OfflineAudioContext, pico: number, caida: number, desde = 0): GainNode => {
  const ganancia = contexto.createGain();
  ganancia.gain.setValueAtTime(0, desde);
  ganancia.gain.linearRampToValueAtTime(pico, desde + 0.001);
  ganancia.gain.exponentialRampToValueAtTime(0.0001, desde + caida);
  return ganancia;
};

const filtro = (
  contexto: OfflineAudioContext,
  tipo: BiquadFilterType,
  frecuencia: number,
  q = 0.7,
): BiquadFilterNode => {
  const nodo = contexto.createBiquadFilter();
  nodo.type = tipo;
  nodo.frequency.value = frecuencia;
  nodo.Q.value = q;
  return nodo;
};

/** Oscilador con un barrido de tono, para bombos y toms. */
const barrido = (
  contexto: OfflineAudioContext,
  tipo: OscillatorType,
  desde: number,
  hasta: number,
  tiempo: number,
): OscillatorNode => {
  const oscilador = contexto.createOscillator();
  oscilador.type = tipo;
  oscilador.frequency.setValueAtTime(desde, 0);
  oscilador.frequency.exponentialRampToValueAtTime(hasta, tiempo);
  return oscilador;
};

const tom = (desde: number, hasta: number): Receta => ({
  duracion: 0.5,
  sintetizar: (c) => {
    const o = barrido(c, 'sine', desde, hasta, 0.25);
    o.connect(golpe(c, 0.9, 0.45)).connect(c.destination);
    o.start(0);
  },
});

/** Charles: seis cuadradas desafinadas (como la 808) por un paso alto. */
const charles = (caida: number): Receta => ({
  duracion: caida + 0.05,
  sintetizar: (c) => {
    const salida = golpe(c, 0.35, caida);
    const paso = filtro(c, 'highpass', 7000);
    const banda = filtro(c, 'bandpass', 10000, 0.8);
    for (const f of [205.3, 304.4, 369.6, 522.7, 540, 800]) {
      const o = c.createOscillator();
      o.type = 'square';
      o.frequency.value = f * 2;
      o.connect(banda);
      o.start(0);
    }
    banda.connect(paso).connect(salida).connect(c.destination);
  },
});

const RECETAS: Record<IdSonidoKit, Receta> = {
  bombo: {
    duracion: 0.6,
    sintetizar: (c) => {
      const o = barrido(c, 'sine', 160, 45, 0.09);
      o.connect(golpe(c, 1, 0.55)).connect(c.destination);
      o.start(0);
      const clic = ruido(c, 0.01);
      clic
        .connect(filtro(c, 'highpass', 3000))
        .connect(golpe(c, 0.3, 0.008))
        .connect(c.destination);
      clic.start(0);
    },
  },
  bombo808: {
    duracion: 1.4,
    sintetizar: (c) => {
      const o = barrido(c, 'sine', 70, 44, 0.12);
      const saturacion = c.createWaveShaper();
      const curva = new Float32Array(1024);
      for (let i = 0; i < curva.length; i += 1) curva[i] = Math.tanh(((i / 1023) * 2 - 1) * 2.2);
      saturacion.curve = curva;
      o.connect(saturacion)
        .connect(golpe(c, 0.9, 1.35))
        .connect(c.destination);
      o.start(0);
    },
  },
  caja: {
    duracion: 0.35,
    sintetizar: (c) => {
      const o = barrido(c, 'triangle', 240, 170, 0.06);
      o.connect(golpe(c, 0.7, 0.12)).connect(c.destination);
      o.start(0);
      const r = ruido(c, 0.35);
      r.connect(filtro(c, 'highpass', 1500))
        .connect(golpe(c, 0.6, 0.25))
        .connect(c.destination);
      r.start(0);
    },
  },
  clap: {
    duracion: 0.4,
    sintetizar: (c) => {
      const banda = filtro(c, 'bandpass', 1200, 1.2);
      const r = ruido(c, 0.4);
      r.connect(banda);
      // Tres palmadas casi a la vez y la cola
      for (const desde of [0, 0.011, 0.022])
        banda.connect(golpe(c, 0.8, desde + 0.012, desde)).connect(c.destination);
      banda.connect(golpe(c, 0.6, 0.3, 0.03)).connect(c.destination);
      r.start(0);
    },
  },
  rim: {
    duracion: 0.08,
    sintetizar: (c) => {
      const o = c.createOscillator();
      o.type = 'square';
      o.frequency.value = 1700;
      o.connect(filtro(c, 'bandpass', 1700, 3))
        .connect(golpe(c, 0.8, 0.04))
        .connect(c.destination);
      o.start(0);
    },
  },
  chasquido: {
    duracion: 0.12,
    sintetizar: (c) => {
      const r = ruido(c, 0.12);
      r.connect(filtro(c, 'bandpass', 2600, 2))
        .connect(golpe(c, 0.9, 0.07))
        .connect(c.destination);
      r.start(0);
    },
  },
  charlesCerrado: charles(0.06),
  charlesAbierto: charles(0.45),
  tomGrave: tom(130, 80),
  tomMedio: tom(190, 120),
  tomAgudo: tom(270, 180),
  platillo: {
    duracion: 1.6,
    sintetizar: (c) => {
      const r = ruido(c, 1.6);
      r.connect(filtro(c, 'highpass', 5000))
        .connect(golpe(c, 0.35, 1.5))
        .connect(c.destination);
      r.start(0);
    },
  },
  conga: {
    duracion: 0.3,
    sintetizar: (c) => {
      const o = barrido(c, 'sine', 340, 270, 0.05);
      o.connect(golpe(c, 0.9, 0.25)).connect(c.destination);
      o.start(0);
    },
  },
  cencerro: {
    duracion: 0.4,
    sintetizar: (c) => {
      const banda = filtro(c, 'bandpass', 800, 2);
      for (const f of [540, 800]) {
        const o = c.createOscillator();
        o.type = 'square';
        o.frequency.value = f;
        o.connect(banda);
        o.start(0);
      }
      banda.connect(golpe(c, 0.5, 0.35)).connect(c.destination);
    },
  },
  shaker: {
    duracion: 0.15,
    sintetizar: (c) => {
      const r = ruido(c, 0.15);
      const g = c.createGain();
      g.gain.setValueAtTime(0, 0);
      g.gain.linearRampToValueAtTime(0.5, 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, 0.12);
      r.connect(filtro(c, 'highpass', 6000))
        .connect(g)
        .connect(c.destination);
      r.start(0);
    },
  },
  zap: {
    duracion: 0.2,
    sintetizar: (c) => {
      const o = barrido(c, 'sine', 1400, 90, 0.12);
      o.connect(golpe(c, 0.7, 0.18)).connect(c.destination);
      o.start(0);
    },
  },
};

/** Todos los sonidos con el mismo pico, sin saturar. */
const PICO_KIT = 0.85;

const normalizar = (buffer: AudioBuffer): AudioBuffer => {
  let pico = 0;
  for (let canal = 0; canal < buffer.numberOfChannels; canal += 1)
    for (const valor of buffer.getChannelData(canal)) pico = Math.max(pico, Math.abs(valor));
  if (pico === 0) return buffer;
  const factor = PICO_KIT / pico;
  for (let canal = 0; canal < buffer.numberOfChannels; canal += 1) {
    const datos = buffer.getChannelData(canal);
    for (let i = 0; i < datos.length; i += 1) datos[i] = (datos[i] ?? 0) * factor;
  }
  return buffer;
};

const enCache = new Map<IdSonidoKit, Promise<AudioBuffer>>();

/** Sonido del kit para un audio "kit:<id>". null si el id no existe. */
export const sonidoKit = (audio: string): Promise<AudioBuffer> | null => {
  const id = idDeAudio(audio);
  if (id === undefined) return null;
  let promesa = enCache.get(id);
  if (promesa === undefined) {
    const receta = RECETAS[id];
    const contexto = new OfflineAudioContext(
      1,
      Math.ceil(receta.duracion * FRECUENCIA),
      FRECUENCIA,
    );
    receta.sintetizar(contexto);
    promesa = contexto.startRendering().then(normalizar);
    enCache.set(id, promesa);
  }
  return promesa;
};

export const duracionKit = (id: IdSonidoKit): number => RECETAS[id].duracion;

/** Los 16 pads de un grupo con el kit (los charles se cortan entre sí, como en una caja de ritmos). */
export const padsConKit = (pads: readonly Pad[]): Pad[] =>
  pads.map((pad, indice) => {
    const sonido = SONIDOS_KIT[indice];
    if (sonido === undefined) return pad;
    return {
      ...pad,
      recorte: RECORTE_COMPLETO,
      grupo: sonido.id === 'charlesCerrado' || sonido.id === 'charlesAbierto' ? 8 : 0,
      muestra: {
        corte: '',
        audio: `${PREFIJO_KIT}${sonido.id}`,
        inicio: 0,
        fin: duracionKit(sonido.id),
        nombre: sonido.nombre,
      },
    };
  });
