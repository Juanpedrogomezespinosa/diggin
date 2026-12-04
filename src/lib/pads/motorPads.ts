import { crearRanura, prepararEfectos, type Ranura } from '@/lib/pads/efectos';
import {
  RANURAS_EFECTO,
  adsrEfectiva,
  type ConfiguracionPads,
  type RanuraEfecto,
  type Variacion,
} from '@/lib/pads/formato';

// Motor de los pads: cada golpe es una voz (buffer → filtro → envolvente → velocidad →
// panorama) que va al máster o a un bus de efectos. Todo se programa en el reloj del
// AudioContext, así que el Note Repeat cae exacto aunque el hilo principal vaya cargado.

/** Voces a la vez como mucho. Si se pasa, se corta la más antigua. */
const POLIFONIA = 48;
/** Fundido al cortar una voz (otra del mismo pad o de su grupo), en segundos. */
const CORTE_RAPIDO = 0.006;

export type Disparo = {
  banco: number;
  indice: number;
  /** 1 a 127. */
  velocidad: number;
  /** Momento en el reloj del contexto. Por defecto, ya. */
  cuando?: number;
  variacion?: Variacion;
};

type Voz = {
  id: number;
  clave: string;
  /** Tono con que suena: las del mismo pad con otro tono no se cortan (acordes). */
  semitonos: number;
  grupo: number;
  fuente: AudioBufferSourceNode;
  envolvente: GainNode;
  nodos: AudioNode[];
  /** Si espera a que se suelte el pad para apagarse. */
  sostenida: boolean;
  liberacion: number;
  /** Ya se está apagando (soltada o cortada). */
  apagandose: boolean;
  terminada: boolean;
};

export const clavePad = (banco: number, indice: number): string => `${banco}-${indice}`;

const invertidos = new WeakMap<AudioBuffer, AudioBuffer>();

const alReves = (buffer: AudioBuffer): AudioBuffer => {
  const enCache = invertidos.get(buffer);
  if (enCache !== undefined) return enCache;
  const copia = new AudioBuffer({
    length: buffer.length,
    numberOfChannels: buffer.numberOfChannels,
    sampleRate: buffer.sampleRate,
  });
  for (let canal = 0; canal < buffer.numberOfChannels; canal += 1) {
    const datos = buffer.getChannelData(canal).slice();
    datos.reverse();
    copia.getChannelData(canal).set(datos);
  }
  invertidos.set(buffer, copia);
  return copia;
};

export type MotorPads = {
  configurar: (configuracion: ConfiguracionPads, bpm: number) => void;
  /** Sonido de cada pad, por su clave. */
  ponerSonido: (clave: string, buffer: AudioBuffer | null) => void;
  tieneSonido: (clave: string) => boolean;
  /** Devuelve el id de la voz, para soltarla sola, o -1 si no ha sonado. */
  disparar: (disparo: Disparo) => number;
  /** Suelta una voz concreta (fin de una nota larga o de una tecla en modo teclado). */
  soltarVoz: (id: number, cuando?: number) => void;
  /** El pad se ha soltado: las voces que esperaban (mantener o bucle) se apagan. */
  soltar: (banco: number, indice: number, cuando?: number) => void;
  /** true si el pad tiene alguna voz sonando que no se esté apagando. */
  estaSonando: (banco: number, indice: number) => boolean;
  pararTodo: () => void;
  ahora: () => number;
  /** Sonido cargado en un pad (sin reverse ni recorte), para dibujarlo. */
  sonidoDe: (clave: string) => AudioBuffer | undefined;
  /** Salida del máster, ya con los efectos: de aquí se graba el resampleo. */
  salida: AudioNode;
};

export const crearMotorPads = async (
  contexto: AudioContext,
  alCambiarSonando: (sonando: ReadonlySet<string>) => void,
): Promise<MotorPads> => {
  await prepararEfectos(contexto);
  const ranuras = Object.fromEntries(
    RANURAS_EFECTO.map((ranura) => [ranura, crearRanura(contexto)]),
  ) as Record<RanuraEfecto, Ranura>;
  // Los buses van al máster y el máster, a los altavoces
  ranuras.bus1.salida.connect(ranuras.master.entrada);
  ranuras.bus2.salida.connect(ranuras.master.entrada);
  ranuras.master.salida.connect(contexto.destination);

  let configuracion: ConfiguracionPads | null = null;
  const sonidos = new Map<string, AudioBuffer>();
  const voces: Voz[] = [];

  const avisar = (): void => {
    alCambiarSonando(new Set(voces.filter((voz) => !voz.terminada).map((voz) => voz.clave)));
  };

  const apagar = (voz: Voz, cuando: number, duracion: number): void => {
    if (voz.terminada) return;
    voz.apagandose = true;
    const g = voz.envolvente.gain;
    g.cancelAndHoldAtTime(cuando);
    g.linearRampToValueAtTime(0, cuando + duracion);
    try {
      voz.fuente.stop(cuando + duracion + 0.005);
    } catch {
      // Ya estaba parada
    }
  };

  const quitar = (voz: Voz): void => {
    if (voz.terminada) return;
    voz.terminada = true;
    for (const nodo of voz.nodos) nodo.disconnect();
    const indice = voces.indexOf(voz);
    if (indice !== -1) voces.splice(indice, 1);
    avisar();
  };

  let contadorVoces = 0;

  const disparar = ({ banco, indice, velocidad, cuando, variacion }: Disparo): number => {
    const pad = configuracion?.bancos[banco]?.[indice];
    const clave = clavePad(banco, indice);
    const original = sonidos.get(clave);
    if (configuracion === null || pad === undefined || original === undefined) return -1;
    const t = Math.max(contexto.currentTime, cuando ?? contexto.currentTime);
    const semitonosVoz = variacion?.semitonos ?? 0;

    // El mismo pad con el mismo tono se corta a sí mismo, y los de su grupo se cortan entre sí
    for (const voz of voces) {
      if (
        (voz.clave === clave && voz.semitonos === semitonosVoz) ||
        (pad.grupo > 0 && voz.grupo === pad.grupo && voz.clave !== clave)
      )
        apagar(voz, t, CORTE_RAPIDO);
    }
    // Límite de voces
    const vivas = voces.filter((voz) => !voz.terminada);
    if (vivas.length >= POLIFONIA) {
      const vieja = vivas[0];
      if (vieja !== undefined) apagar(vieja, t, CORTE_RAPIDO);
    }

    const buffer = pad.reverse ? alReves(original) : original;
    // Recorte: al revés, el tramo [inicio, fin] queda en [1 - fin, 1 - inicio]
    const desdeFraccion = pad.reverse ? 1 - pad.recorte.fin : pad.recorte.inicio;
    const desplazamiento = Math.max(0, desdeFraccion * buffer.duration);
    const duracionTramo = Math.max(
      0.001,
      Math.min(
        buffer.duration - desplazamiento,
        (pad.recorte.fin - pad.recorte.inicio) * buffer.duration,
      ),
    );
    const fuente = contexto.createBufferSource();
    fuente.buffer = buffer;
    const semitonos = (variacion?.semitonos ?? 0) + pad.semitonos + pad.afinacion / 100;
    fuente.playbackRate.value = 2 ** (semitonos / 12);
    const nodos: AudioNode[] = [fuente];
    let ultimo: AudioNode = fuente;

    const frecuencia = variacion?.frecuencia;
    if (pad.filtro !== 'ninguno' || frecuencia !== undefined) {
      const filtro = contexto.createBiquadFilter();
      filtro.type = pad.filtro === 'pasoAlto' ? 'highpass' : 'lowpass';
      filtro.frequency.value = frecuencia ?? pad.frecuencia;
      filtro.Q.value = pad.resonancia;
      ultimo.connect(filtro);
      ultimo = filtro;
      nodos.push(filtro);
    }

    // Filtro de la nota (secuenciador): paso bajo de 80 Hz a 20 kHz, en escala exponencial
    const brillo = variacion?.brillo;
    if (brillo !== undefined && brillo < 0.999) {
      const filtroNota = contexto.createBiquadFilter();
      filtroNota.type = 'lowpass';
      filtroNota.frequency.value = 80 * (20000 / 80) ** Math.max(0, brillo);
      filtroNota.Q.value = 0.7;
      ultimo.connect(filtroNota);
      ultimo = filtroNota;
      nodos.push(filtroNota);
    }

    const adsr = adsrEfectiva(configuracion, banco, pad);
    const ataque = Math.max(0.001, variacion?.ataque ?? adsr.ataque);
    const decaimiento = Math.max(0.001, variacion?.decaimiento ?? adsr.decaimiento);
    const envolvente = contexto.createGain();
    const g = envolvente.gain;
    g.setValueAtTime(0, t);
    g.linearRampToValueAtTime(1, t + ataque);
    g.linearRampToValueAtTime(adsr.sostenido, t + ataque + decaimiento);
    ultimo.connect(envolvente);
    nodos.push(envolvente);

    const nivel = contexto.createGain();
    const v = Math.min(127, Math.max(1, variacion?.velocidad ?? velocidad)) / 127;
    // Curva suave: los golpes flojos se oyen, pero hay recorrido
    nivel.gain.value = v ** 1.6 * 10 ** (pad.volumen / 20);
    const panorama = contexto.createStereoPanner();
    panorama.pan.value = Math.min(1, Math.max(-1, pad.pan + (variacion?.pan ?? 0)));
    envolvente.connect(nivel).connect(panorama);
    nodos.push(nivel, panorama);
    const destino = pad.bus === 'ninguno' ? ranuras.master.entrada : ranuras[pad.bus].entrada;
    panorama.connect(destino);

    const sostenida = pad.modo !== 'unaVez';
    if (pad.modo === 'bucle') {
      fuente.loop = true;
      fuente.loopStart = desplazamiento;
      fuente.loopEnd = desplazamiento + duracionTramo;
      fuente.start(t, desplazamiento);
    } else {
      fuente.start(t, desplazamiento, duracionTramo);
    }
    if (pad.modo !== 'bucle') {
      // Al llegar al final del sonido, la liberación termina justo con él
      const fin = t + duracionTramo / fuente.playbackRate.value;
      const liberacion = Math.min(adsr.liberacion, Math.max(0, fin - t - ataque));
      if (!sostenida) {
        g.setValueAtTime(adsr.sostenido, Math.max(t + ataque + decaimiento, fin - liberacion));
        g.linearRampToValueAtTime(0, fin);
      }
      fuente.stop(fin + 0.01);
    }

    contadorVoces += 1;
    const voz: Voz = {
      id: contadorVoces,
      clave,
      semitonos: semitonosVoz,
      grupo: pad.grupo,
      fuente,
      envolvente,
      nodos,
      sostenida,
      liberacion: Math.max(0.005, adsr.liberacion),
      apagandose: false,
      terminada: false,
    };
    fuente.onended = () => quitar(voz);
    voces.push(voz);
    avisar();
    return voz.id;
  };

  return {
    configurar: (nueva, bpm) => {
      configuracion = nueva;
      for (const ranura of RANURAS_EFECTO) {
        ranuras[ranura].configurar(nueva.efectos[ranura], nueva.volumenes[ranura], bpm);
      }
    },
    ponerSonido: (clave, buffer) => {
      if (buffer === null) sonidos.delete(clave);
      else sonidos.set(clave, buffer);
    },
    tieneSonido: (clave) => sonidos.has(clave),
    disparar,
    soltarVoz: (id, cuando) => {
      const voz = voces.find((candidata) => candidata.id === id);
      if (voz === undefined || !voz.sostenida || voz.apagandose) return;
      apagar(voz, Math.max(contexto.currentTime, cuando ?? contexto.currentTime), voz.liberacion);
    },
    soltar: (banco, indice, cuando) => {
      const clave = clavePad(banco, indice);
      const t = Math.max(contexto.currentTime, cuando ?? contexto.currentTime);
      for (const voz of voces)
        if (voz.clave === clave && voz.sostenida) apagar(voz, t, voz.liberacion);
    },
    estaSonando: (banco, indice) => {
      const clave = clavePad(banco, indice);
      return voces.some((voz) => voz.clave === clave && !voz.terminada && !voz.apagandose);
    },
    pararTodo: () => {
      for (const voz of [...voces]) apagar(voz, contexto.currentTime, CORTE_RAPIDO);
    },
    ahora: () => contexto.currentTime,
    sonidoDe: (clave) => sonidos.get(clave),
    salida: ranuras.master.salida,
  };
};
