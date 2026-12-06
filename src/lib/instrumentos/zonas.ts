import type { ZonaCargada } from '@/lib/instrumentos/tipos';
import {
  apagarRapido,
  atacar,
  congelar,
  dbAGanancia,
  gananciaVelocidad,
  liberar,
  type Adsr,
  type OpcionesVoz,
  type Voz,
} from '@/lib/instrumentos/voces';

// Voz que toca un sample (una zona) a la altura de la nota: fuente → filtro paso bajo →
// envolvente → panorama. La usan el Sampler y los instrumentos de samples (pianos,
// cuerdas…). Si la zona tiene bucle, la nota se sostiene mientras se mantenga pulsada.

export type AjustesZona = {
  adsr: Adsr;
  /** Céntimos de afinación. */
  afinacion: number;
  /** Corte del filtro, en Hz (20000 = abierto). */
  corte: number;
  resonancia: number;
  /** De 0 a 1: cuánto oscurecen el sonido las notas flojas. */
  velocidadFiltro: number;
  /** De 0 a 1: cuánto bajan de volumen las notas flojas. */
  velocidadVolumen: number;
  /** Ganancia general, en dB. */
  ganancia: number;
  /** Si la nota se apaga al acabarse el sample aunque siga pulsada (pianos, plucks). */
  sinBucle?: boolean;
  /** Fracción del sample (0 a 1) donde empieza a sonar (para recortar el ataque). */
  inicio?: number;
};

/** La zona que mejor toca una nota con una velocidad. Con varias iguales, se van turnando. */
export const elegirZona = (
  zonas: readonly ZonaCargada[],
  nota: number,
  velocidad: number,
  turno: number,
): ZonaCargada | undefined => {
  if (zonas.length === 0) return undefined;
  const distanciaNota = (zona: ZonaCargada): number =>
    nota < zona.desde ? zona.desde - nota : nota > zona.hasta ? nota - zona.hasta : 0;
  const distanciaVel = (zona: ZonaCargada): number =>
    velocidad < zona.velDesde
      ? zona.velDesde - velocidad
      : velocidad > zona.velHasta
        ? velocidad - zona.velHasta
        : 0;
  let mejor = Infinity;
  for (const zona of zonas)
    mejor = Math.min(mejor, distanciaNota(zona) * 1000 + distanciaVel(zona));
  const candidatas = zonas.filter(
    (zona) => distanciaNota(zona) * 1000 + distanciaVel(zona) === mejor,
  );
  // Round robin: las zonas iguales (mismas notas y velocidades) se alternan
  return candidatas[turno % candidatas.length];
};

export const crearVozZona = (
  contexto: BaseAudioContext,
  destino: AudioNode,
  zona: ZonaCargada,
  nota: number,
  velocidad: number,
  cuando: number,
  ajustes: AjustesZona,
  opciones: OpcionesVoz = {},
): Voz => {
  const fuente = contexto.createBufferSource();
  fuente.buffer = zona.buffer;
  const tono = (destinoNota: number): number =>
    2 ** ((destinoNota - zona.raiz + ajustes.afinacion / 100) / 12);
  if (opciones.desde !== undefined && (opciones.glide ?? 0) > 0) {
    fuente.playbackRate.setValueAtTime(tono(opciones.desde), cuando);
    fuente.playbackRate.setTargetAtTime(tono(nota), cuando, (opciones.glide ?? 0) / 4);
  } else {
    fuente.playbackRate.value = tono(nota);
  }

  // Las notas flojas, más oscuras (como al tocar flojo un instrumento real)
  const v = Math.min(127, Math.max(1, velocidad)) / 127;
  const brilloNota = opciones.variacion?.brillo ?? 1;
  const corte = Math.min(
    20000,
    ajustes.corte * 2 ** (-ajustes.velocidadFiltro * 3 * (1 - v)) * 80 ** (brilloNota - 1),
  );
  const nodos: AudioNode[] = [fuente];
  let ultimo: AudioNode = fuente;
  if (corte < 19500) {
    const filtro = contexto.createBiquadFilter();
    filtro.type = 'lowpass';
    filtro.frequency.value = Math.max(30, corte);
    filtro.Q.value = ajustes.resonancia;
    ultimo.connect(filtro);
    ultimo = filtro;
    nodos.push(filtro);
  }
  const envolvente = contexto.createGain();
  const nivel =
    gananciaVelocidad(velocidad, ajustes.velocidadVolumen) *
    dbAGanancia(ajustes.ganancia + zona.ganancia);
  atacar(envolvente.gain, cuando, ajustes.adsr, nivel);
  ultimo.connect(envolvente);
  nodos.push(envolvente);
  ultimo = envolvente;
  const pan = opciones.variacion?.pan ?? 0;
  if (pan !== 0) {
    const panorama = contexto.createStereoPanner();
    panorama.pan.value = Math.min(1, Math.max(-1, pan));
    ultimo.connect(panorama);
    ultimo = panorama;
    nodos.push(panorama);
  }
  ultimo.connect(destino);

  const desplazamiento = Math.min(
    zona.buffer.duration - 0.001,
    Math.max(0, (ajustes.inicio ?? 0) * zona.buffer.duration),
  );
  if (zona.bucle !== null && ajustes.sinBucle !== true) {
    fuente.loop = true;
    fuente.loopStart = zona.bucle.inicio;
    fuente.loopEnd = zona.bucle.fin;
  }
  fuente.start(cuando, desplazamiento);

  const avisos: (() => void)[] = [];
  let terminada = false;
  fuente.onended = () => {
    if (terminada) return;
    terminada = true;
    for (const nodo of nodos) nodo.disconnect();
    for (const aviso of avisos) aviso();
  };
  const parar = (fin: number): void => {
    try {
      fuente.stop(fin + 0.01);
    } catch {
      // Ya parada
    }
  };

  return {
    nota,
    soltar: (t) => parar(liberar(envolvente.gain, t, ajustes.adsr.liberacion)),
    cortar: (t) => parar(apagarRapido(envolvente.gain, t)),
    deslizar: (nueva, t, tiempo) => {
      congelar(fuente.playbackRate, t);
      fuente.playbackRate.setTargetAtTime(tono(nueva), t, Math.max(0.005, tiempo) / 4);
    },
    alTerminar: (aviso) => {
      if (terminada) aviso();
      else avisos.push(aviso);
    },
  };
};
