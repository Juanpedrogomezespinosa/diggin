import type {
  DefinicionInstrumento,
  DefParametro,
  EscalaParametro,
} from '@/lib/instrumentos/tipos';
import { frecuenciaNota } from '@/lib/instrumentos/tipos';
import {
  apagarRapido,
  crearGestorVoces,
  dbAGanancia,
  gananciaVelocidad,
  liberar,
  MODOS_VOCES,
  type OpcionesVoz,
  type Voz,
} from '@/lib/instrumentos/voces';

// Teclas eléctricas modeladas (sin samples): un piano eléctrico de púas tipo Rhodes hecho
// con FM (un par de operadores para el cuerpo y otro para el «ding» de la púa) y un órgano
// de ruedas con drawbars, percusión y leslie. Los jRhodes y similares no tienen licencia
// comercial, así que estos se sintetizan.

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

const curvaSaturacion = (cantidad: number): Float32Array<ArrayBuffer> => {
  const k = 1 + cantidad * 10;
  const curva = new Float32Array(1024);
  for (let i = 0; i < curva.length; i += 1) {
    const x = (i / (curva.length - 1)) * 2 - 1;
    curva[i] = Math.tanh(k * x) / Math.tanh(k);
  }
  return curva;
};

type P = (id: string) => number;

/** Los nodos que se crean y se sueltan juntos en una voz. */
const crearRecogida = () => {
  const fuentes: AudioScheduledSourceNode[] = [];
  const nodos: AudioNode[] = [];
  const avisos: (() => void)[] = [];
  let terminada = false;
  return {
    fuentes,
    nodos,
    alTerminar: (aviso: () => void): void => {
      if (terminada) aviso();
      else avisos.push(aviso);
    },
    vigilar: (fuente: AudioScheduledSourceNode): void => {
      fuente.onended = () => {
        if (terminada) return;
        terminada = true;
        for (const otra of fuentes) otra.disconnect();
        for (const nodo of nodos) nodo.disconnect();
        for (const aviso of avisos) aviso();
      };
    },
    parar: (fin: number): void => {
      for (const fuente of fuentes) {
        try {
          fuente.stop(fin + 0.01);
        } catch {
          // Ya parada
        }
      }
    },
  };
};

// --- Piano eléctrico ---

const PARAMETROS_EP: readonly DefParametro[] = [
  par('brillo', 'Brillo', 'Tono', 0, 1, 0.45, 'lineal', { unidad: '%' }),
  par('pua', 'Púa', 'Tono', 0, 1, 0.35, 'lineal', { unidad: '%' }),
  par('ladrido', 'Ladrido', 'Tono', 0, 1, 0.3, 'lineal', { unidad: '%' }),
  par('caida', 'Caída', 'Envolvente', 0.5, 12, 4, 'log', { unidad: 's' }),
  par('liberacion', 'Liberación', 'Envolvente', 0.02, 3, 0.25, 'log', { unidad: 's' }),
  par('tremolo', 'Tremolo', 'Tremolo', 0, 1, 0, 'lineal', { unidad: '%' }),
  par('velocidadTremolo', 'Velocidad', 'Tremolo', 0.5, 10, 4.5, 'log', { unidad: 'Hz' }),
  par('estereo', 'Autopan', 'Tremolo', 0, 1, 1, 'interruptor'),
  par('desafinado', 'Desafinar', 'Tono', 0, 20, 3, 'lineal', { unidad: 'ct' }),
  par('velVolumen', 'Vel. → volumen', 'Voces', 0, 1, 0.75, 'lineal', { unidad: '%' }),
  par('polifonia', 'Voces', 'Voces', 1, 32, 24),
  par('ganancia', 'Ganancia', 'Voces', -24, 12, 0, 'lineal', {
    unidad: 'dB',
    decimales: 1,
    bipolar: true,
  }),
];

const vozPianoElectrico = (
  contexto: BaseAudioContext,
  destino: AudioNode,
  p: P,
  nota: number,
  velocidad: number,
  cuando: number,
  opciones: OpcionesVoz,
): Voz => {
  const r = crearRecogida();
  const v = Math.min(127, Math.max(1, velocidad)) / 127;
  const f = frecuenciaNota(nota);
  // Las notas agudas se apagan antes, como en el instrumento real
  const caida = p('caida') * 2 ** (-(nota - 60) / 24);
  const salida = contexto.createGain();
  r.nodos.push(salida);

  /** Un operador portador modulado por otro (FM): devuelve la ganancia del portador. */
  const parFm = (
    razonPortador: number,
    razonModulador: number,
    indice: number,
    caidaIndice: number,
    nivel: number,
    caidaNivel: number,
    desafino: number,
  ): void => {
    const portador = contexto.createOscillator();
    const modulador = contexto.createOscillator();
    portador.frequency.value = f * razonPortador;
    portador.detune.value = desafino;
    modulador.frequency.value = f * razonModulador;
    const profundidad = contexto.createGain();
    // Índice de modulación en Hz: más fuerte, más brillo (el «bark» del Rhodes)
    profundidad.gain.setValueAtTime(indice * f * razonModulador, cuando);
    profundidad.gain.setTargetAtTime(indice * f * razonModulador * 0.15, cuando, caidaIndice);
    modulador.connect(profundidad).connect(portador.frequency);
    const ganancia = contexto.createGain();
    ganancia.gain.setValueAtTime(0, cuando);
    ganancia.gain.linearRampToValueAtTime(nivel, cuando + 0.002);
    ganancia.gain.setTargetAtTime(0, cuando + 0.002, caidaNivel);
    portador.connect(ganancia).connect(salida);
    r.fuentes.push(portador, modulador);
    r.nodos.push(profundidad, ganancia);
  };

  const brillo = p('brillo');
  // Cuerpo: portador y modulador 1:1, el índice sube con la fuerza
  parFm(1, 1, (0.3 + brillo * 1.8) * (0.25 + v * v), 0.35, 0.8, caida / 3, -p('desafinado'));
  // Segunda capa algo desafinada para el batido natural
  parFm(1, 1, (0.2 + brillo) * v, 0.6, 0.25, caida / 2.5, p('desafinado'));
  // Púa: un parcial muy agudo que se apaga enseguida
  parFm(14, 1, 0.5, 0.05, 0.12 * p('pua') * (0.3 + v), 0.04 + 0.08 * (1 - v), 0);

  let ultimo: AudioNode = salida;
  // Ladrido: saturación que solo se nota tocando fuerte
  const ladrido = p('ladrido') * v * v;
  if (ladrido > 0.02) {
    const saturacion = contexto.createWaveShaper();
    saturacion.curve = curvaSaturacion(ladrido);
    ultimo.connect(saturacion);
    ultimo = saturacion;
    r.nodos.push(saturacion);
  }

  const envolvente = contexto.createGain();
  const nivel = gananciaVelocidad(velocidad, p('velVolumen')) * 0.28 * dbAGanancia(p('ganancia'));
  envolvente.gain.value = nivel;
  ultimo.connect(envolvente);
  r.nodos.push(envolvente);
  ultimo = envolvente;
  const pan = opciones.variacion?.pan ?? 0;
  if (pan !== 0) {
    const panorama = contexto.createStereoPanner();
    panorama.pan.value = pan;
    ultimo.connect(panorama);
    ultimo = panorama;
    r.nodos.push(panorama);
  }
  ultimo.connect(destino);
  for (const fuente of r.fuentes) fuente.start(cuando);
  const primera = r.fuentes[0];
  if (primera !== undefined) r.vigilar(primera);
  // Sin soltar, la nota se apaga sola al terminar su caída
  r.parar(cuando + caida * 4);

  return {
    nota,
    soltar: (t) => r.parar(liberar(envolvente.gain, t, p('liberacion'))),
    cortar: (t) => r.parar(apagarRapido(envolvente.gain, t)),
    alTerminar: r.alTerminar,
  };
};

/** Tremolo o autopan a la salida del instrumento (como el de los Rhodes Suitcase). */
const crearTremolo = (contexto: BaseAudioContext, salida: AudioNode) => {
  const entrada = contexto.createGain();
  const volumen = contexto.createGain();
  const panorama = contexto.createStereoPanner();
  entrada.connect(volumen).connect(panorama).connect(salida);
  const lfo = contexto.createOscillator();
  const aVolumen = contexto.createGain();
  const aPanorama = contexto.createGain();
  lfo.connect(aVolumen).connect(volumen.gain);
  lfo.connect(aPanorama).connect(panorama.pan);
  lfo.start();
  return {
    entrada,
    ajustar: (profundidad: number, velocidad: number, estereo: boolean): void => {
      const t = contexto.currentTime;
      lfo.frequency.setTargetAtTime(velocidad, t, 0.05);
      aPanorama.gain.setTargetAtTime(estereo ? profundidad * 0.8 : 0, t, 0.05);
      aVolumen.gain.setTargetAtTime(estereo ? 0 : profundidad * 0.45, t, 0.05);
      volumen.gain.setTargetAtTime(estereo ? 1 : 1 - profundidad * 0.45, t, 0.05);
    },
    destruir: (): void => {
      lfo.stop();
      entrada.disconnect();
      panorama.disconnect();
    },
  };
};

export const PIANO_ELECTRICO: DefinicionInstrumento = {
  id: 'piano-electrico',
  nombre: 'Piano eléctrico',
  categoria: 'teclas',
  descripcion: 'Piano de púas tipo Rhodes modelado: cuerpo, ding de la púa, ladrido y tremolo.',
  origen: 'Modelado con síntesis FM propia',
  parametros: PARAMETROS_EP,
  rango: { desde: 21, hasta: 108 },
  presets: [
    { id: 'clasico', nombre: 'Clásico', parametros: {} },
    {
      id: 'suitcase',
      nombre: 'Suitcase (autopan)',
      parametros: { tremolo: 0.6, velocidadTremolo: 4, estereo: 1, brillo: 0.4 },
    },
    {
      id: 'neo-soul',
      nombre: 'Neo soul',
      parametros: { brillo: 0.3, pua: 0.25, ladrido: 0.15, tremolo: 0.25, velocidadTremolo: 3 },
    },
    {
      id: 'ladrador',
      nombre: 'Ladrador (fuerte)',
      parametros: { brillo: 0.75, ladrido: 0.8, pua: 0.5 },
    },
    {
      id: 'lofi',
      nombre: 'Lo-fi oscuro',
      parametros: { brillo: 0.15, pua: 0.1, ladrido: 0, caida: 2.5, desafinado: 9 },
    },
  ],
  crear: (contexto, salida) => {
    let parametros: Record<string, number> = {};
    const p: P = (id) =>
      parametros[id] ?? PARAMETROS_EP.find((def) => def.id === id)?.porDefecto ?? 0;
    const tremolo = crearTremolo(contexto, salida);
    const gestor = crearGestorVoces(
      contexto,
      () => ({ polifonia: p('polifonia'), modo: 'poli', glide: 0 }),
      (nota, velocidad, cuando, opciones) =>
        vozPianoElectrico(contexto, tremolo.entrada, p, nota, velocidad, cuando, opciones),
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
        tremolo.ajustar(p('tremolo'), p('velocidadTremolo'), p('estereo') >= 0.5);
      },
      destruir: () => {
        gestor.pararTodo();
        window.setTimeout(tremolo.destruir, 1000);
      },
    };
  },
};

// --- Órgano de ruedas ---

/** Pies de cada drawbar, como múltiplos de la fundamental. */
const DRAWBARS = [
  { id: 'd16', nombre: "16'", razon: 0.5 },
  { id: 'd513', nombre: "5⅓'", razon: 1.5 },
  { id: 'd8', nombre: "8'", razon: 1 },
  { id: 'd4', nombre: "4'", razon: 2 },
  { id: 'd223', nombre: "2⅔'", razon: 3 },
  { id: 'd2', nombre: "2'", razon: 4 },
  { id: 'd135', nombre: "1⅗'", razon: 5 },
  { id: 'd113', nombre: "1⅓'", razon: 6 },
  { id: 'd1', nombre: "1'", razon: 8 },
] as const;

const PARAMETROS_ORGANO: readonly DefParametro[] = [
  ...DRAWBARS.map((d, i) =>
    par(d.id, d.nombre, 'Drawbars', 0, 8, [8, 8, 8, 0, 0, 0, 0, 0, 0][i] ?? 0),
  ),
  par('percusion', 'Percusión', 'Percusión', 0, 2, 0, 'opciones', {
    opciones: ['No', '2ª', '3ª'],
  }),
  par('caidaPercusion', 'Caída', 'Percusión', 0.1, 1.5, 0.3, 'log', { unidad: 's' }),
  par('clic', 'Clic', 'Percusión', 0, 1, 0.3, 'lineal', { unidad: '%' }),
  par('leslie', 'Leslie', 'Leslie', 0, 2, 1, 'opciones', {
    opciones: ['Parado', 'Lento', 'Rápido'],
  }),
  par('profundidadLeslie', 'Profundidad', 'Leslie', 0, 1, 0.6, 'lineal', { unidad: '%' }),
  par('saturacion', 'Saturación', 'Salida', 0, 1, 0.2, 'lineal', { unidad: '%' }),
  par('polifonia', 'Voces', 'Salida', 1, 32, 16),
  par('ganancia', 'Ganancia', 'Salida', -24, 12, 0, 'lineal', {
    unidad: 'dB',
    decimales: 1,
    bipolar: true,
  }),
];

const vozOrgano = (
  contexto: BaseAudioContext,
  destino: AudioNode,
  p: P,
  nota: number,
  cuando: number,
  primeraNota: boolean,
): Voz => {
  const r = crearRecogida();
  const f = frecuenciaNota(nota);
  const mezcla = contexto.createGain();
  r.nodos.push(mezcla);
  let total = 0;
  for (const d of DRAWBARS) {
    const nivel = p(d.id) / 8;
    // Cada paso del drawbar son unos 3 dB
    if (nivel <= 0 || f * d.razon > 16000) continue;
    const amplitud = 10 ** (((p(d.id) - 8) * 3) / 20);
    const osc = contexto.createOscillator();
    osc.frequency.value = f * d.razon;
    const ganancia = contexto.createGain();
    ganancia.gain.value = amplitud;
    osc.connect(ganancia).connect(mezcla);
    r.fuentes.push(osc);
    r.nodos.push(ganancia);
    total += amplitud;
  }
  // Percusión: solo en la primera nota de un legato, como en el original
  const percusion = Math.round(p('percusion'));
  if (percusion > 0 && primeraNota) {
    const osc = contexto.createOscillator();
    osc.frequency.value = f * (percusion === 1 ? 2 : 3);
    const ganancia = contexto.createGain();
    ganancia.gain.setValueAtTime(0.6, cuando);
    ganancia.gain.setTargetAtTime(0, cuando, p('caidaPercusion') / 4);
    osc.connect(ganancia).connect(mezcla);
    r.fuentes.push(osc);
    r.nodos.push(ganancia);
    total += 0.3;
  }
  const envolvente = contexto.createGain();
  const nivel = (0.32 / Math.max(1, Math.sqrt(total))) * dbAGanancia(p('ganancia'));
  // El órgano no tiene envolvente: entra y sale casi al instante, con un pequeño clic
  envolvente.gain.setValueAtTime(0, cuando);
  envolvente.gain.linearRampToValueAtTime(nivel * (1 + p('clic') * 0.6), cuando + 0.003);
  envolvente.gain.setTargetAtTime(nivel, cuando + 0.003, 0.01);
  mezcla.connect(envolvente).connect(destino);
  r.nodos.push(envolvente);
  for (const fuente of r.fuentes) fuente.start(cuando);
  const primera = r.fuentes[0];
  if (primera !== undefined) r.vigilar(primera);
  return {
    nota,
    soltar: (t) => r.parar(liberar(envolvente.gain, t, 0.03)),
    cortar: (t) => r.parar(apagarRapido(envolvente.gain, t)),
    alTerminar: r.alTerminar,
  };
};

/** Leslie: vibrato (retardo modulado) y trémolo con giro estéreo, lento o rápido. */
const crearLeslie = (contexto: BaseAudioContext, salida: AudioNode) => {
  const entrada = contexto.createGain();
  const saturacion = contexto.createWaveShaper();
  saturacion.oversample = '2x';
  const retardo = contexto.createDelay(0.02);
  retardo.delayTime.value = 0.004;
  const volumen = contexto.createGain();
  const panorama = contexto.createStereoPanner();
  entrada.connect(saturacion).connect(retardo).connect(volumen).connect(panorama).connect(salida);
  const rotor = contexto.createOscillator();
  const aRetardo = contexto.createGain();
  const aVolumen = contexto.createGain();
  const aPanorama = contexto.createGain();
  rotor.connect(aRetardo).connect(retardo.delayTime);
  rotor.connect(aVolumen).connect(volumen.gain);
  rotor.connect(aPanorama).connect(panorama.pan);
  rotor.start();
  return {
    entrada,
    ajustar: (modo: number, profundidad: number, cantidad: number): void => {
      const t = contexto.currentTime;
      // El rotor tarda en acelerar y frenar, como el de verdad
      const velocidad = modo === 2 ? 6.7 : modo === 1 ? 0.8 : 0;
      rotor.frequency.setTargetAtTime(Math.max(0.01, velocidad), t, modo === 2 ? 0.6 : 1.2);
      const d = modo === 0 ? 0 : profundidad;
      aRetardo.gain.setTargetAtTime(0.0012 * d, t, 0.1);
      aVolumen.gain.setTargetAtTime(0.18 * d, t, 0.1);
      volumen.gain.setTargetAtTime(1 - 0.18 * d, t, 0.1);
      aPanorama.gain.setTargetAtTime(0.6 * d, t, 0.1);
      saturacion.curve = cantidad <= 0 ? null : curvaSaturacion(cantidad * 1.5);
    },
    destruir: (): void => {
      rotor.stop();
      entrada.disconnect();
      panorama.disconnect();
    },
  };
};

export const ORGANO_ELECTRICO: DefinicionInstrumento = {
  id: 'organo-electrico',
  nombre: 'Órgano de ruedas',
  categoria: 'teclas',
  descripcion: 'Órgano tipo B3 modelado: 9 drawbars, percusión, clic y leslie.',
  origen: 'Modelado con síntesis aditiva propia',
  parametros: PARAMETROS_ORGANO,
  rango: { desde: 24, hasta: 96 },
  presets: [
    { id: 'gospel', nombre: 'Gospel (888)', parametros: {} },
    {
      id: 'jazz',
      nombre: 'Jazz (percusión)',
      parametros: { d16: 8, d513: 8, d8: 8, percusion: 2, leslie: 1, saturacion: 0.1 },
    },
    {
      id: 'completo',
      nombre: 'Todo abierto (rápido)',
      parametros: {
        d16: 8,
        d513: 8,
        d8: 8,
        d4: 8,
        d223: 8,
        d2: 8,
        d135: 8,
        d113: 8,
        d1: 8,
        leslie: 2,
        saturacion: 0.4,
      },
    },
    {
      id: 'suave',
      nombre: 'Suave (flauta)',
      parametros: {
        d16: 0,
        d513: 0,
        d8: 8,
        d4: 4,
        leslie: 1,
        profundidadLeslie: 0.4,
        saturacion: 0,
      },
    },
    {
      id: 'rock',
      nombre: 'Rock sucio',
      parametros: { d16: 8, d513: 8, d8: 8, d4: 6, d2: 4, leslie: 2, saturacion: 0.8, clic: 0.6 },
    },
  ],
  crear: (contexto, salida) => {
    let parametros: Record<string, number> = {};
    const p: P = (id) =>
      parametros[id] ?? PARAMETROS_ORGANO.find((def) => def.id === id)?.porDefecto ?? 0;
    const leslie = crearLeslie(contexto, salida);
    let sonando = 0;
    const gestor = crearGestorVoces(
      contexto,
      () => ({ polifonia: p('polifonia'), modo: MODOS_VOCES[0] ?? 'poli', glide: 0 }),
      (nota, _velocidad, cuando) => {
        const voz = vozOrgano(contexto, leslie.entrada, p, nota, cuando, sonando === 0);
        sonando += 1;
        voz.alTerminar(() => {
          sonando = Math.max(0, sonando - 1);
        });
        return voz;
      },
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
        leslie.ajustar(Math.round(p('leslie')), p('profundidadLeslie'), p('saturacion'));
      },
      destruir: () => {
        gestor.pararTodo();
        window.setTimeout(leslie.destruir, 1000);
      },
    };
  },
};
