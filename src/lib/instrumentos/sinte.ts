import type {
  CategoriaInstrumento,
  DefinicionInstrumento,
  DefParametro,
  EscalaParametro,
  PresetInstrumento,
} from '@/lib/instrumentos/tipos';
import { frecuenciaNota } from '@/lib/instrumentos/tipos';
import {
  apagarRapido,
  atacar,
  congelar,
  crearGestorVoces,
  dbAGanancia,
  gananciaVelocidad,
  liberar,
  MODOS_VOCES,
  type OpcionesVoz,
  type Voz,
} from '@/lib/instrumentos/voces';

// Diggin' Synth: sintetizador sustractivo propio (sin samples, así que no pesa nada y no
// tiene licencias). Por voz: oscilador A con unísono (supersaw), oscilador B, sub, ruido,
// filtro de 12 o 24 dB con su envolvente, envolvente de tono (el «drop» del 808), LFO a
// tono y a filtro, y glide. Después de las voces, saturación y anchura estéreo.

const ONDAS = ['Seno', 'Triángulo', 'Sierra', 'Cuadrada'] as const;
const TIPOS_ONDA: readonly OscillatorType[] = ['sine', 'triangle', 'sawtooth', 'square'];
const FILTROS = ['LP 12', 'LP 24', 'HP', 'BP'] as const;

const par = (
  id: string,
  nombre: string,
  grupo: string,
  minimo: number,
  maximo: number,
  porDefecto: number,
  escala: EscalaParametro = 'lineal',
  extra: Partial<DefParametro> = {},
): DefParametro => ({ id, nombre, grupo, minimo, maximo, porDefecto, escala, ...extra });

const PARAMETROS: readonly DefParametro[] = [
  par('ondaA', 'Onda', 'Oscilador A', 0, 3, 2, 'opciones', { opciones: ONDAS }),
  par('unisono', 'Unísono', 'Oscilador A', 1, 7, 1),
  par('desafinado', 'Desafinar', 'Oscilador A', 0, 100, 18, 'lineal', { unidad: 'ct' }),
  par('anchura', 'Anchura', 'Oscilador A', 0, 1, 0.7, 'lineal', { unidad: '%' }),
  par('nivelA', 'Nivel', 'Oscilador A', 0, 1, 0.8, 'lineal', { unidad: '%' }),
  par('ondaB', 'Onda', 'Oscilador B', 0, 3, 3, 'opciones', { opciones: ONDAS }),
  par('semitonosB', 'Semitonos', 'Oscilador B', -24, 24, 0, 'lineal', {
    unidad: 'st',
    bipolar: true,
  }),
  par('finoB', 'Fino', 'Oscilador B', -50, 50, 7, 'lineal', { unidad: 'ct', bipolar: true }),
  par('nivelB', 'Nivel', 'Oscilador B', 0, 1, 0, 'lineal', { unidad: '%' }),
  par('sub', 'Sub', 'Sub y ruido', 0, 1, 0, 'lineal', { unidad: '%' }),
  par('ruido', 'Ruido', 'Sub y ruido', 0, 1, 0, 'lineal', { unidad: '%' }),
  par('tipoFiltro', 'Tipo', 'Filtro', 0, 3, 1, 'opciones', { opciones: FILTROS }),
  par('corte', 'Corte', 'Filtro', 30, 20000, 6000, 'log', { unidad: 'Hz' }),
  par('resonancia', 'Resonancia', 'Filtro', 0.3, 18, 1, 'log', { decimales: 1 }),
  par('envFiltro', 'Envolvente', 'Filtro', -4, 6, 0, 'lineal', {
    unidad: 'oct',
    decimales: 1,
    bipolar: true,
  }),
  par('seguimiento', 'Seguir tecla', 'Filtro', 0, 1, 0.3, 'lineal', { unidad: '%' }),
  par('velFiltro', 'Vel. → filtro', 'Filtro', 0, 1, 0.3, 'lineal', { unidad: '%' }),
  par('ataqueF', 'Ataque', 'Env. filtro', 0.001, 5, 0.005, 'log', { unidad: 's' }),
  par('caidaF', 'Caída', 'Env. filtro', 0.01, 8, 0.4, 'log', { unidad: 's' }),
  par('sostenidoF', 'Sostenido', 'Env. filtro', 0, 1, 0.3, 'lineal', { unidad: '%' }),
  par('liberacionF', 'Liberación', 'Env. filtro', 0.01, 8, 0.3, 'log', { unidad: 's' }),
  par('ataque', 'Ataque', 'Env. volumen', 0.001, 8, 0.003, 'log', { unidad: 's' }),
  par('caida', 'Caída', 'Env. volumen', 0.01, 10, 0.5, 'log', { unidad: 's' }),
  par('sostenido', 'Sostenido', 'Env. volumen', 0, 1, 0.8, 'lineal', { unidad: '%' }),
  par('liberacion', 'Liberación', 'Env. volumen', 0.01, 10, 0.25, 'log', { unidad: 's' }),
  par('tonoEnv', 'Caída de tono', 'Tono', -24, 36, 0, 'lineal', { unidad: 'st', bipolar: true }),
  par('tonoTiempo', 'Tiempo', 'Tono', 0.005, 1, 0.05, 'log', { unidad: 's' }),
  par('velocidadLfo', 'Velocidad', 'LFO', 0.05, 20, 5, 'log', { unidad: 'Hz' }),
  par('vibrato', 'Vibrato', 'LFO', 0, 100, 0, 'lineal', { unidad: 'ct' }),
  par('lfoFiltro', 'A filtro', 'LFO', 0, 3, 0, 'lineal', { unidad: 'oct', decimales: 1 }),
  par('retrasoLfo', 'Retraso', 'LFO', 0, 3, 0.3, 'lineal', { unidad: 's' }),
  par('modo', 'Modo', 'Voces', 0, 2, 0, 'opciones', { opciones: ['Poli', 'Mono', 'Legato'] }),
  par('polifonia', 'Voces', 'Voces', 1, 16, 8),
  par('glide', 'Glide', 'Voces', 0, 1, 0.08, 'lineal', { unidad: 's' }),
  par('velVolumen', 'Vel. → volumen', 'Voces', 0, 1, 0.5, 'lineal', { unidad: '%' }),
  par('vocal', 'Cantidad', 'Vocal', 0, 1, 0, 'lineal', { unidad: '%' }),
  par('vocalDesde', 'Vocal inicial', 'Vocal', 0, 4, 0, 'lineal', { decimales: 1 }),
  par('vocalHasta', 'Vocal final', 'Vocal', 0, 4, 2, 'lineal', { decimales: 1 }),
  par('tiempoVocal', 'Tiempo', 'Vocal', 0.01, 2, 0.25, 'log', { unidad: 's' }),
  par('saturacion', 'Saturación', 'Salida', 0, 1, 0, 'lineal', { unidad: '%' }),
  par('ganancia', 'Ganancia', 'Salida', -24, 12, 0, 'lineal', {
    unidad: 'dB',
    decimales: 1,
    bipolar: true,
  }),
];

/** Curva de saturación suave (tanh), normalizada para no subir el volumen de pico. */
const curvaSaturacion = (cantidad: number): Float32Array<ArrayBuffer> => {
  const k = 1 + cantidad * 24;
  const puntos = 2048;
  const curva = new Float32Array(puntos);
  for (let i = 0; i < puntos; i += 1) {
    const x = (i / (puntos - 1)) * 2 - 1;
    curva[i] = Math.tanh(k * x) / Math.tanh(k);
  }
  return curva;
};

/** Ruido blanco de 2 s, compartido por todas las voces del instrumento. */
const crearRuido = (contexto: BaseAudioContext): AudioBuffer => {
  const buffer = contexto.createBuffer(1, contexto.sampleRate * 2, contexto.sampleRate);
  const datos = buffer.getChannelData(0);
  for (let i = 0; i < datos.length; i += 1) datos[i] = Math.random() * 2 - 1;
  return buffer;
};

type P = (id: string) => number;

/** Formantes (F1, F2, F3 en Hz) de las vocales U, O, A, E, I: la sección «Vocal». */
const VOCALES: readonly (readonly [number, number, number])[] = [
  [325, 700, 2530],
  [450, 800, 2830],
  [730, 1090, 2440],
  [530, 1840, 2480],
  [270, 2290, 3010],
];
const ANCHOS_FORMANTE = [80, 100, 140] as const;
const NIVELES_FORMANTE = [1, 0.6, 0.3] as const;

/** Formantes de una posición entre vocales (0 = U … 4 = I), interpolando. */
const formantes = (posicion: number): readonly number[] => {
  const p = Math.min(4, Math.max(0, posicion));
  const a = VOCALES[Math.floor(p)] ?? VOCALES[0];
  const b = VOCALES[Math.min(4, Math.floor(p) + 1)] ?? a;
  const t = p - Math.floor(p);
  return [0, 1, 2].map((i) => (a?.[i] ?? 500) * (1 - t) + (b?.[i] ?? 500) * t);
};

/** Una voz del sinte: crea sus osciladores y su filtro, y los suelta al terminar. */
const crearVozSinte = (
  contexto: BaseAudioContext,
  destino: AudioNode,
  p: P,
  ruido: AudioBuffer,
  nota: number,
  velocidad: number,
  cuando: number,
  opciones: OpcionesVoz,
): Voz => {
  const v = Math.min(127, Math.max(1, velocidad)) / 127;
  const fuentes: AudioScheduledSourceNode[] = [];
  const nodos: AudioNode[] = [];
  /** Osciladores con su relación con la frecuencia de la nota (para el glide). */
  const afinables: { oscilador: OscillatorNode; factor: number }[] = [];
  const mezcla = contexto.createGain();
  nodos.push(mezcla);

  // Desviación de tono común (envolvente de tono y vibrato), en céntimos
  const desvio = contexto.createConstantSource();
  desvio.offset.value = 0;
  fuentes.push(desvio);
  const tonoEnv = p('tonoEnv');
  if (tonoEnv !== 0) {
    desvio.offset.setValueAtTime(tonoEnv * 100, cuando);
    desvio.offset.setTargetAtTime(0, cuando, p('tonoTiempo') / 3);
  }

  const frecuenciaInicial = frecuenciaNota(opciones.desde ?? nota);
  const oscilador = (tipo: OscillatorType, factor: number, desafino: number): OscillatorNode => {
    const osc = contexto.createOscillator();
    osc.type = tipo;
    osc.frequency.value = frecuenciaInicial * factor;
    osc.detune.value = desafino;
    desvio.connect(osc.detune);
    afinables.push({ oscilador: osc, factor });
    fuentes.push(osc);
    return osc;
  };

  // Oscilador A con unísono: las copias se reparten en afinación y en el estéreo
  const nivelA = p('nivelA');
  const unisono = Math.max(1, Math.round(p('unisono')));
  if (nivelA > 0) {
    const ganancia = contexto.createGain();
    ganancia.gain.value = nivelA / Math.sqrt(unisono);
    ganancia.connect(mezcla);
    nodos.push(ganancia);
    for (let i = 0; i < unisono; i += 1) {
      const posicion = unisono === 1 ? 0 : (i / (unisono - 1)) * 2 - 1;
      const osc = oscilador(
        TIPOS_ONDA[Math.round(p('ondaA'))] ?? 'sawtooth',
        1,
        posicion * p('desafinado'),
      );
      if (unisono > 1) {
        const panorama = contexto.createStereoPanner();
        panorama.pan.value = posicion * p('anchura');
        osc.connect(panorama).connect(ganancia);
        nodos.push(panorama);
      } else osc.connect(ganancia);
    }
  }
  const nivelB = p('nivelB');
  if (nivelB > 0) {
    const ganancia = contexto.createGain();
    ganancia.gain.value = nivelB;
    oscilador(
      TIPOS_ONDA[Math.round(p('ondaB'))] ?? 'square',
      2 ** (Math.round(p('semitonosB')) / 12),
      p('finoB'),
    )
      .connect(ganancia)
      .connect(mezcla);
    nodos.push(ganancia);
  }
  const sub = p('sub');
  if (sub > 0) {
    const ganancia = contexto.createGain();
    ganancia.gain.value = sub;
    oscilador('sine', 0.5, 0).connect(ganancia).connect(mezcla);
    nodos.push(ganancia);
  }
  const nivelRuido = p('ruido');
  if (nivelRuido > 0) {
    const fuente = contexto.createBufferSource();
    fuente.buffer = ruido;
    fuente.loop = true;
    const ganancia = contexto.createGain();
    ganancia.gain.value = nivelRuido * 0.5;
    fuente.connect(ganancia).connect(mezcla);
    fuentes.push(fuente);
    nodos.push(ganancia);
  }

  // Glide desde la nota anterior
  if (opciones.desde !== undefined && (opciones.glide ?? 0) > 0)
    for (const { oscilador: osc, factor } of afinables)
      osc.frequency.setTargetAtTime(
        frecuenciaNota(nota) * factor,
        cuando,
        (opciones.glide ?? 0) / 4,
      );

  // Filtro: corte con seguimiento de tecla, velocidad y brillo de la nota del secuenciador
  const tipoFiltro = Math.round(p('tipoFiltro'));
  const filtros: BiquadFilterNode[] = [];
  const etapas = tipoFiltro === 1 ? 2 : 1;
  for (let i = 0; i < etapas; i += 1) {
    const filtro = contexto.createBiquadFilter();
    filtro.type = tipoFiltro === 2 ? 'highpass' : tipoFiltro === 3 ? 'bandpass' : 'lowpass';
    filtro.Q.value = i === 0 ? p('resonancia') : 0.5;
    filtros.push(filtro);
    nodos.push(filtro);
  }
  const brillo = opciones.variacion?.brillo ?? 1;
  const corteBase = Math.min(
    20000,
    Math.max(
      30,
      p('corte') *
        2 ** (((nota - 60) / 12) * p('seguimiento')) *
        2 ** (-p('velFiltro') * 2 * (1 - v)) *
        16 ** (brillo - 1),
    ),
  );
  const envFiltro = p('envFiltro');
  const pico = Math.min(20000, Math.max(30, corteBase * 2 ** envFiltro));
  for (const filtro of filtros) {
    if (envFiltro === 0) filtro.frequency.value = corteBase;
    else {
      const sostenido = corteBase * (pico / corteBase) ** p('sostenidoF');
      filtro.frequency.setValueAtTime(corteBase, cuando);
      filtro.frequency.exponentialRampToValueAtTime(pico, cuando + p('ataqueF'));
      filtro.frequency.setTargetAtTime(sostenido, cuando + p('ataqueF'), p('caidaF') / 4);
    }
  }
  let ultimo: AudioNode = mezcla;
  for (const filtro of filtros) {
    ultimo.connect(filtro);
    ultimo = filtro;
  }

  // Vocal: filtro de formantes que pasa de una vocal a otra al atacar (tipo talkbox)
  const vocal = p('vocal');
  if (vocal > 0) {
    const vocalizado = contexto.createGain();
    const seco = contexto.createGain();
    seco.gain.value = 1 - vocal;
    ultimo.connect(seco).connect(vocalizado);
    const desde = formantes(p('vocalDesde'));
    const hasta = formantes(p('vocalHasta'));
    for (let i = 0; i < 3; i += 1) {
      const banda = contexto.createBiquadFilter();
      banda.type = 'bandpass';
      const f0 = desde[i] ?? 500;
      banda.frequency.setValueAtTime(f0, cuando);
      banda.frequency.linearRampToValueAtTime(hasta[i] ?? 500, cuando + p('tiempoVocal'));
      banda.Q.value = f0 / (ANCHOS_FORMANTE[i] ?? 100);
      const nivel = contexto.createGain();
      nivel.gain.value = vocal * (NIVELES_FORMANTE[i] ?? 0.3) * 4;
      ultimo.connect(banda).connect(nivel).connect(vocalizado);
      nodos.push(banda, nivel);
    }
    nodos.push(vocalizado, seco);
    ultimo = vocalizado;
  }

  // LFO a tono (vibrato) y a filtro, que entra poco a poco tras el retraso
  const vibrato = p('vibrato');
  const lfoFiltro = p('lfoFiltro');
  if (vibrato > 0 || lfoFiltro > 0) {
    const lfo = contexto.createOscillator();
    lfo.frequency.value = p('velocidadLfo');
    const entrada = contexto.createGain();
    entrada.gain.setValueAtTime(0, cuando);
    entrada.gain.linearRampToValueAtTime(1, cuando + 0.01 + p('retrasoLfo'));
    lfo.connect(entrada);
    fuentes.push(lfo);
    nodos.push(entrada);
    if (vibrato > 0) {
      const cantidad = contexto.createGain();
      cantidad.gain.value = vibrato;
      entrada.connect(cantidad).connect(desvio.offset);
      nodos.push(cantidad);
    }
    if (lfoFiltro > 0)
      for (const filtro of filtros) {
        const cantidad = contexto.createGain();
        cantidad.gain.value = corteBase * (2 ** lfoFiltro - 1) * 0.5;
        entrada.connect(cantidad).connect(filtro.frequency);
        nodos.push(cantidad);
      }
  }

  // Envolvente de volumen
  const envolvente = contexto.createGain();
  const nivel = gananciaVelocidad(velocidad, p('velVolumen')) * 0.25 * dbAGanancia(p('ganancia'));
  const adsr = {
    ataque: p('ataque'),
    decaimiento: p('caida'),
    sostenido: p('sostenido'),
    liberacion: p('liberacion'),
  };
  atacar(envolvente.gain, cuando, adsr, nivel);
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
  for (const fuente of fuentes) fuente.start(cuando);

  const avisos: (() => void)[] = [];
  let terminada = false;
  desvio.onended = () => {
    if (terminada) return;
    terminada = true;
    for (const fuente of fuentes) fuente.disconnect();
    for (const nodo of nodos) nodo.disconnect();
    for (const aviso of avisos) aviso();
  };
  const parar = (fin: number): void => {
    for (const fuente of fuentes) {
      try {
        fuente.stop(fin + 0.01);
      } catch {
        // Ya parada
      }
    }
  };

  return {
    nota,
    soltar: (t) => {
      // El filtro también se cierra en la liberación
      if (envFiltro !== 0)
        for (const filtro of filtros) {
          congelar(filtro.frequency, t);
          filtro.frequency.setTargetAtTime(corteBase, t, p('liberacionF') / 4);
        }
      parar(liberar(envolvente.gain, t, adsr.liberacion));
    },
    cortar: (t) => parar(apagarRapido(envolvente.gain, t)),
    deslizar: (nueva, t, tiempo) => {
      for (const { oscilador: osc, factor } of afinables) {
        congelar(osc.frequency, t);
        osc.frequency.setTargetAtTime(
          frecuenciaNota(nueva) * factor,
          t,
          Math.max(0.005, tiempo) / 4,
        );
      }
    },
    alTerminar: (aviso) => {
      if (terminada) aviso();
      else avisos.push(aviso);
    },
  };
};

type OpcionesSinte = {
  id: string;
  nombre: string;
  categoria: CategoriaInstrumento;
  descripcion: string;
  presets: readonly PresetInstrumento[];
};

/** Un instrumento hecho con el motor del Diggin' Synth y sus propios presets. */
export const crearSinte = (opciones: OpcionesSinte): DefinicionInstrumento => {
  return {
    id: opciones.id,
    nombre: opciones.nombre,
    categoria: opciones.categoria,
    descripcion: opciones.descripcion,
    origen: "Diggin' Synth · síntesis propia",
    // Los presets cambian sobre los valores base (no sobre el primero), y el primero es el
    // sonido con el que se crea el canal
    parametros: PARAMETROS,
    presets: opciones.presets,
    rango: { desde: 12, hasta: 108 },
    crear: (contexto, salida, _entorno) => {
      let parametros: Record<string, number> = {};
      const p: P = (id) =>
        parametros[id] ?? PARAMETROS.find((def) => def.id === id)?.porDefecto ?? 0;
      const ruido = crearRuido(contexto);

      // Después de las voces: saturación
      const saturacion = contexto.createWaveShaper();
      saturacion.oversample = '4x';
      const compensacion = contexto.createGain();
      saturacion.connect(compensacion).connect(salida);
      let cantidadSaturacion = -1;

      const gestor = crearGestorVoces(
        contexto,
        () => ({
          polifonia: p('polifonia'),
          modo: MODOS_VOCES[Math.round(p('modo'))] ?? 'poli',
          glide: p('glide'),
        }),
        (nota, velocidad, cuando, opcionesVoz) =>
          crearVozSinte(contexto, saturacion, p, ruido, nota, velocidad, cuando, opcionesVoz),
      );

      return {
        preparar: () => Promise.resolve(),
        notaOn: gestor.notaOn,
        notaOff: gestor.notaOff,
        tocar: gestor.tocar,
        sostener: gestor.sostener,
        pararTodo: gestor.pararTodo,
        notasSonando: gestor.notasSonando,
        configurar: (nuevos) => {
          parametros = { ...nuevos };
          const cantidad = p('saturacion');
          if (cantidad !== cantidadSaturacion) {
            cantidadSaturacion = cantidad;
            saturacion.curve = cantidad <= 0 ? null : curvaSaturacion(cantidad);
            // La saturación sube el volumen medio: se compensa un poco
            compensacion.gain.value = 1 / (1 + cantidad * 1.2);
          }
        },
        destruir: () => {
          gestor.pararTodo();
          window.setTimeout(() => {
            saturacion.disconnect();
            compensacion.disconnect();
          }, 2000);
        },
      };
    },
  };
};
