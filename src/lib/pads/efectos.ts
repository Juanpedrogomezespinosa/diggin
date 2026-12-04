import {
  EFECTOS,
  ataqueCompresor,
  divisionEfecto,
  frecuenciaLog,
  relajacionCompresor,
  type Efecto,
  type TipoEfecto,
} from '@/lib/mezcla/catalogo';
import { bandasDe, ponerBanda } from '@/lib/mezcla/bandas';

// Efectos de los buses y del máster de los pads, con nodos de Web Audio. El lo-fi y el
// stutter necesitan tocar muestra a muestra: van en un AudioWorklet cargado desde un Blob.

const CODIGO_WORKLETS = `
class LofiDiggin extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'bits', defaultValue: 16, minValue: 1, maxValue: 16, automationRate: 'k-rate' },
      { name: 'factor', defaultValue: 1, minValue: 1, maxValue: 64, automationRate: 'k-rate' },
    ];
  }
  constructor() { super(); this.retenido = [0, 0]; this.contador = 0; }
  process(entradas, salidas, p) {
    const entrada = entradas[0] || [];
    const salida = salidas[0];
    const paso = 2 / Math.pow(2, p.bits[0]);
    const factor = Math.max(1, Math.round(p.factor[0]));
    const n = salida[0].length;
    let contador = this.contador;
    for (let i = 0; i < n; i += 1) {
      if (contador === 0) {
        for (let c = 0; c < salida.length; c += 1) {
          const canal = entrada[c] || entrada[0];
          const x = canal ? canal[i] : 0;
          this.retenido[c] = Math.round(x / paso) * paso;
        }
      }
      for (let c = 0; c < salida.length; c += 1) salida[c][i] = this.retenido[c] || 0;
      contador = (contador + 1) % factor;
    }
    this.contador = contador;
    return true;
  }
}
registerProcessor('lofi-diggin', LofiDiggin);

class StutterDiggin extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'longitud', defaultValue: 4800, minValue: 32, maxValue: 400000, automationRate: 'k-rate' },
      { name: 'retener', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }
  constructor() {
    super();
    this.tam = Math.floor(sampleRate * 8);
    this.memoria = [new Float32Array(this.tam), new Float32Array(this.tam)];
    this.escritura = 0;
    this.reteniendo = false;
    this.inicio = 0;
    this.posicion = 0;
    this.largo = 1;
  }
  process(entradas, salidas, p) {
    const entrada = entradas[0] || [];
    const salida = salidas[0];
    const n = salida[0].length;
    const retener = p.retener[0] >= 0.5;
    if (retener && !this.reteniendo) {
      this.largo = Math.max(32, Math.min(this.tam - 1, Math.round(p.longitud[0])));
      this.inicio = (this.escritura - this.largo + this.tam) % this.tam;
      this.posicion = 0;
    }
    this.reteniendo = retener;
    // Fundido de 64 muestras en cada vuelta para que el bucle no haga clic
    const fundido = Math.min(64, Math.floor(this.largo / 4));
    for (let c = 0; c < salida.length; c += 1) {
      const canal = entrada[c] || entrada[0];
      const memoria = this.memoria[c % 2];
      const fuera = salida[c];
      for (let i = 0; i < n; i += 1) {
        const x = canal ? canal[i] : 0;
        if (!retener) {
          memoria[(this.escritura + i) % this.tam] = x;
          fuera[i] = x;
        } else {
          const k = (this.posicion + i) % this.largo;
          let g = 1;
          if (k < fundido) g = k / fundido;
          else if (k > this.largo - fundido) g = (this.largo - k) / fundido;
          fuera[i] = memoria[(this.inicio + k) % this.tam] * g;
        }
      }
    }
    if (retener) this.posicion = (this.posicion + n) % this.largo;
    else this.escritura = (this.escritura + n) % this.tam;
    return true;
  }
}
registerProcessor('stutter-diggin', StutterDiggin);
`;

const cargados = new WeakMap<BaseAudioContext, Promise<void>>();

/** Carga los worklets de los efectos. Hay que esperarlo antes de crear ranuras. */
export const prepararEfectos = (contexto: BaseAudioContext): Promise<void> => {
  let pendiente = cargados.get(contexto);
  if (pendiente === undefined) {
    const url = URL.createObjectURL(new Blob([CODIGO_WORKLETS], { type: 'text/javascript' }));
    pendiente = contexto.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
    pendiente.catch(() => cargados.delete(contexto));
    cargados.set(contexto, pendiente);
  }
  return pendiente;
};

/** Un efecto montado: lo que entra por `entrada` sale procesado por `salida`. */
type Montaje = {
  entrada: AudioNode;
  salida: AudioNode;
  ajustar: (parametros: readonly number[], bpm: number) => void;
  destruir: () => void;
};

const SUAVIZADO = 0.02;

const poner = (parametro: AudioParam, valor: number, contexto: BaseAudioContext): void => {
  parametro.setTargetAtTime(valor, contexto.currentTime, SUAVIZADO);
};

/** Mezcla seco y procesado dentro del efecto (para "Mezcla"). */
const conMezcla = (
  contexto: BaseAudioContext,
  entrada: AudioNode,
  procesado: AudioNode,
): { salida: GainNode; mezclar: (valor: number) => void } => {
  const salida = contexto.createGain();
  const seco = contexto.createGain();
  const humedo = contexto.createGain();
  entrada.connect(seco).connect(salida);
  procesado.connect(humedo).connect(salida);
  return {
    salida,
    mezclar: (valor) => {
      // Mezcla de igual potencia
      poner(seco.gain, Math.cos((valor * Math.PI) / 2), contexto);
      poner(humedo.gain, Math.sin((valor * Math.PI) / 2), contexto);
    },
  };
};

const segundosDivision = (valor: number, bpm: number): number =>
  (divisionEfecto(valor).pulsos * 60) / Math.max(20, bpm);

/** Respuesta al impulso de una sala: ruido estéreo que se apaga en `segundos`. */
const respuestaSala = (contexto: BaseAudioContext, segundos: number): AudioBuffer => {
  const longitud = Math.max(1, Math.round(contexto.sampleRate * segundos));
  const buffer = contexto.createBuffer(2, longitud, contexto.sampleRate);
  for (let canal = 0; canal < 2; canal += 1) {
    const datos = buffer.getChannelData(canal);
    for (let i = 0; i < longitud; i += 1) {
      const t = i / longitud;
      datos[i] = (Math.random() * 2 - 1) * (1 - t) ** 3 * Math.exp(-t * 2);
    }
  }
  return buffer;
};

/** Ruido de vinilo: soplido suave con chasquidos sueltos, en bucle. */
const ruidoVinilo = (contexto: BaseAudioContext): AudioBuffer => {
  const longitud = contexto.sampleRate * 4;
  const buffer = contexto.createBuffer(2, longitud, contexto.sampleRate);
  for (let canal = 0; canal < 2; canal += 1) {
    const datos = buffer.getChannelData(canal);
    let anterior = 0;
    for (let i = 0; i < longitud; i += 1) {
      // Ruido rosado aproximado (filtrado) muy bajo
      anterior = anterior * 0.97 + (Math.random() * 2 - 1) * 0.03;
      let valor = anterior * 0.6;
      if (Math.random() < 0.00012) valor += (Math.random() * 2 - 1) * 0.9;
      datos[i] = valor;
    }
  }
  return buffer;
};

const montar = (contexto: BaseAudioContext, tipo: TipoEfecto): Montaje => {
  const entrada = contexto.createGain();
  switch (tipo) {
    case 'ninguno':
      return {
        entrada,
        salida: entrada,
        ajustar: () => undefined,
        destruir: () => entrada.disconnect(),
      };

    case 'filtroDj':
    case 'isolator':
    case 'eq': {
      // Ecualizadores: sus filtros salen de `bandasDe` (los mismos que dibuja el editor)
      const filtros = bandasDe(tipo, [], contexto.sampleRate).map(() =>
        contexto.createBiquadFilter(),
      );
      let anterior: AudioNode = entrada;
      for (const filtro of filtros) anterior = anterior.connect(filtro);
      const ultimo = anterior;
      // El filtro DJ tiene «Mezcla»; los otros dos, no
      const conSuMezcla = tipo === 'filtroDj' ? conMezcla(contexto, entrada, ultimo) : null;
      return {
        entrada,
        salida: conSuMezcla?.salida ?? ultimo,
        ajustar: (parametros) => {
          const bandas = bandasDe(tipo, parametros, contexto.sampleRate);
          filtros.forEach((filtro, indice) => {
            const banda = bandas[indice];
            if (banda !== undefined) ponerBanda(filtro, banda, contexto.currentTime);
          });
          conSuMezcla?.mezclar(parametros[2] ?? 1);
        },
        destruir: () => {
          entrada.disconnect();
          for (const filtro of filtros) filtro.disconnect();
          conSuMezcla?.salida.disconnect();
        },
      };
    }

    case 'lofi': {
      const lofi = new AudioWorkletNode(contexto, 'lofi-diggin', { outputChannelCount: [2] });
      const tono = contexto.createBiquadFilter();
      tono.type = 'lowpass';
      entrada.connect(lofi).connect(tono);
      return {
        entrada,
        salida: tono,
        ajustar: ([bits = 0.5, muestreo = 0.4, filtro = 0.7]) => {
          lofi.parameters.get('bits')?.setValueAtTime(16 - bits * 12, contexto.currentTime);
          lofi.parameters.get('factor')?.setValueAtTime(1 + muestreo * 15, contexto.currentTime);
          poner(tono.frequency, frecuenciaLog(filtro), contexto);
        },
        destruir: () => {
          entrada.disconnect();
          lofi.disconnect();
          tono.disconnect();
        },
      };
    }

    case 'vinilo': {
      const retardo = contexto.createDelay(0.05);
      retardo.delayTime.value = 0.01;
      const oscilador = contexto.createOscillator();
      oscilador.frequency.value = 0.55;
      const profundidad = contexto.createGain();
      oscilador.connect(profundidad).connect(retardo.delayTime);
      const graves = contexto.createBiquadFilter();
      graves.type = 'highpass';
      const agudos = contexto.createBiquadFilter();
      agudos.type = 'lowpass';
      const salida = contexto.createGain();
      entrada.connect(retardo).connect(graves).connect(agudos).connect(salida);
      const ruido = contexto.createBufferSource();
      ruido.buffer = ruidoVinilo(contexto);
      ruido.loop = true;
      const volumenRuido = contexto.createGain();
      ruido.connect(volumenRuido).connect(salida);
      oscilador.start();
      ruido.start();
      return {
        entrada,
        salida,
        ajustar: ([nivelRuido = 0.4, wow = 0.3, desgaste = 0.4]) => {
          poner(volumenRuido.gain, nivelRuido * 0.12, contexto);
          poner(profundidad.gain, wow * 0.004, contexto);
          poner(graves.frequency, 30 + desgaste * 250, contexto);
          poner(agudos.frequency, 18000 - desgaste * 14000, contexto);
        },
        destruir: () => {
          oscilador.stop();
          ruido.stop();
          for (const nodo of [
            entrada,
            retardo,
            oscilador,
            profundidad,
            graves,
            agudos,
            ruido,
            volumenRuido,
            salida,
          ]) {
            nodo.disconnect();
          }
        },
      };
    }

    case 'compresor': {
      const compresor = contexto.createDynamicsCompressor();
      const ganancia = contexto.createGain();
      entrada.connect(compresor).connect(ganancia);
      return {
        entrada,
        salida: ganancia,
        ajustar: ([
          umbral = 0.5,
          ratio = 0.4,
          salida = 0.3,
          ataque = 0.49,
          relajacion = 0.65,
          rodilla = 0.2,
        ]) => {
          poner(compresor.threshold, -umbral * 50, contexto);
          poner(compresor.ratio, 1 + ratio * 19, contexto);
          poner(ganancia.gain, 10 ** ((salida * 24) / 20), contexto);
          poner(compresor.attack, ataqueCompresor(ataque), contexto);
          poner(compresor.release, relajacionCompresor(relajacion), contexto);
          poner(compresor.knee, rodilla * 30, contexto);
        },
        destruir: () => {
          entrada.disconnect();
          compresor.disconnect();
          ganancia.disconnect();
        },
      };
    }

    case 'delay': {
      // Normal: un retardo que se realimenta. Ping-pong: dos retardos cruzados, uno por
      // lado, así cada repetición salta de un altavoz al otro.
      const retardo = contexto.createDelay(8);
      const realimentacion = contexto.createGain();
      const color = contexto.createBiquadFilter();
      color.type = 'lowpass';
      entrada.connect(retardo);
      retardo.connect(color).connect(realimentacion).connect(retardo);
      const normal = contexto.createGain();
      color.connect(normal);

      const mono = contexto.createGain();
      mono.channelCount = 1;
      mono.channelCountMode = 'explicit';
      mono.channelInterpretation = 'speakers';
      const izquierdo = contexto.createDelay(8);
      const derecho = contexto.createDelay(8);
      const colorIzquierdo = contexto.createBiquadFilter();
      const colorDerecho = contexto.createBiquadFilter();
      colorIzquierdo.type = 'lowpass';
      colorDerecho.type = 'lowpass';
      const vueltaIzquierda = contexto.createGain();
      const vueltaDerecha = contexto.createGain();
      const union = contexto.createChannelMerger(2);
      const pingPong = contexto.createGain();
      entrada.connect(mono).connect(izquierdo);
      izquierdo.connect(colorIzquierdo);
      colorIzquierdo.connect(union, 0, 0);
      colorIzquierdo.connect(vueltaDerecha).connect(derecho);
      derecho.connect(colorDerecho);
      colorDerecho.connect(union, 0, 1);
      colorDerecho.connect(vueltaIzquierda).connect(izquierdo);
      union.connect(pingPong);

      const procesado = contexto.createGain();
      normal.connect(procesado);
      pingPong.connect(procesado);
      const { salida, mezclar } = conMezcla(contexto, entrada, procesado);
      return {
        entrada,
        salida,
        ajustar: ([tiempo = 0.6, fb = 0.4, mezcla = 0.35, filtro = 0.826, ping = 0], bpm) => {
          const segundos = Math.min(8, segundosDivision(tiempo, bpm));
          const enPingPong = ping >= 0.5;
          for (const nodo of [retardo, izquierdo, derecho])
            poner(nodo.delayTime, segundos, contexto);
          for (const nodo of [realimentacion, vueltaIzquierda, vueltaDerecha])
            poner(nodo.gain, fb * 0.92, contexto);
          for (const nodo of [color, colorIzquierdo, colorDerecho])
            poner(nodo.frequency, frecuenciaLog(filtro), contexto);
          poner(normal.gain, enPingPong ? 0 : 1, contexto);
          poner(pingPong.gain, enPingPong ? 1 : 0, contexto);
          // Apagado, la parte que no suena deja de recibir (no se acumula)
          poner(mono.gain, enPingPong ? 1 : 0, contexto);
          mezclar(mezcla);
        },
        destruir: () => {
          for (const nodo of [
            entrada,
            retardo,
            realimentacion,
            color,
            normal,
            mono,
            izquierdo,
            derecho,
            colorIzquierdo,
            colorDerecho,
            vueltaIzquierda,
            vueltaDerecha,
            union,
            pingPong,
            procesado,
            salida,
          ])
            nodo.disconnect();
        },
      };
    }

    case 'reverb': {
      const preRetardo = contexto.createDelay(1);
      const sala = contexto.createConvolver();
      const tono = contexto.createBiquadFilter();
      tono.type = 'lowpass';
      entrada.connect(preRetardo).connect(sala).connect(tono);
      const { salida, mezclar } = conMezcla(contexto, entrada, tono);
      let tamano = -1;
      return {
        entrada,
        salida,
        ajustar: ([nuevoTamano = 0.5, filtro = 0.7, mezcla = 0.3, pre = 0]) => {
          poner(preRetardo.delayTime, pre * 0.2, contexto);
          // Regenerar la sala cuesta: solo si el tamaño cambia de verdad
          if (Math.abs(nuevoTamano - tamano) > 0.04) {
            tamano = nuevoTamano;
            sala.buffer = respuestaSala(contexto, 0.3 + nuevoTamano * 5.7);
          }
          poner(tono.frequency, frecuenciaLog(filtro), contexto);
          mezclar(mezcla);
        },
        destruir: () => {
          for (const nodo of [entrada, preRetardo, sala, tono, salida]) nodo.disconnect();
        },
      };
    }

    case 'stutter': {
      const stutter = new AudioWorkletNode(contexto, 'stutter-diggin', { outputChannelCount: [2] });
      entrada.connect(stutter);
      const { salida, mezclar } = conMezcla(contexto, entrada, stutter);
      return {
        entrada,
        salida,
        ajustar: ([longitud = 0.3, retener = 0, mezcla = 1], bpm) => {
          const ahora = contexto.currentTime;
          stutter.parameters
            .get('longitud')
            ?.setValueAtTime(segundosDivision(longitud, bpm) * contexto.sampleRate, ahora);
          stutter.parameters.get('retener')?.setValueAtTime(retener, ahora);
          // Sin retener, todo pasa seco: la mezcla solo cuenta mientras repite
          mezclar(retener >= 0.5 ? mezcla : 0);
        },
        destruir: () => {
          entrada.disconnect();
          stutter.disconnect();
          salida.disconnect();
        },
      };
    }

    case 'limitador': {
      // Empuje → compresor muy rápido con ratio máximo → recorte suave justo en el techo,
      // para que nada pase de ahí aunque el compresor llegue tarde.
      const empuje = contexto.createGain();
      const compresor = contexto.createDynamicsCompressor();
      compresor.ratio.value = 20;
      compresor.knee.value = 0;
      compresor.attack.value = 0.001;
      const antesDelTecho = contexto.createGain();
      const recorte = contexto.createWaveShaper();
      recorte.curve = curvaRecorte();
      recorte.oversample = '4x';
      const techo = contexto.createGain();
      entrada
        .connect(empuje)
        .connect(compresor)
        .connect(antesDelTecho)
        .connect(recorte)
        .connect(techo);
      return {
        entrada,
        salida: techo,
        ajustar: ([nuevoEmpuje = 0.2, nuevoTecho = 0.9, relajacion = 0.3]) => {
          const techoDb = -(1 - nuevoTecho) * 10;
          poner(empuje.gain, 10 ** ((nuevoEmpuje * 18) / 20), contexto);
          poner(compresor.threshold, techoDb - 1, contexto);
          poner(compresor.release, relajacionCompresor(relajacion), contexto);
          poner(antesDelTecho.gain, 10 ** (-techoDb / 20), contexto);
          poner(techo.gain, 10 ** (techoDb / 20), contexto);
        },
        destruir: () => {
          for (const nodo of [entrada, empuje, compresor, antesDelTecho, recorte, techo])
            nodo.disconnect();
        },
      };
    }

    case 'saturacion': {
      // Saturación de cinta: tanh, con el volumen compensado para que no suba sin más
      const empuje = contexto.createGain();
      const forma = contexto.createWaveShaper();
      forma.curve = curvaSaturacion();
      forma.oversample = '4x';
      const compensacion = contexto.createGain();
      const tono = contexto.createBiquadFilter();
      tono.type = 'lowpass';
      entrada.connect(empuje).connect(forma).connect(compensacion).connect(tono);
      const { salida, mezclar } = conMezcla(contexto, entrada, tono);
      return {
        entrada,
        salida,
        ajustar: ([nuevoEmpuje = 0.3, filtro = 0.8, mezcla = 1]) => {
          const ganancia = 1 + nuevoEmpuje * 15;
          poner(empuje.gain, ganancia / 16, contexto);
          poner(compensacion.gain, 1 / Math.sqrt(ganancia), contexto);
          poner(tono.frequency, frecuenciaLog(filtro), contexto);
          mezclar(mezcla);
        },
        destruir: () => {
          for (const nodo of [entrada, empuje, forma, compensacion, tono, salida])
            nodo.disconnect();
        },
      };
    }

    case 'chorus': {
      // Dos retardos cortos (uno por lado) que un oscilador lento mueve en contra
      const separar = contexto.createChannelSplitter(2);
      const unir = contexto.createChannelMerger(2);
      const izquierdo = contexto.createDelay(0.1);
      const derecho = contexto.createDelay(0.1);
      izquierdo.delayTime.value = 0.015;
      derecho.delayTime.value = 0.015;
      const oscilador = contexto.createOscillator();
      const profundidad = contexto.createGain();
      const invertida = contexto.createGain();
      invertida.gain.value = -1;
      oscilador.connect(profundidad);
      profundidad.connect(izquierdo.delayTime);
      profundidad.connect(invertida).connect(derecho.delayTime);
      oscilador.start();
      entrada.connect(separar);
      separar.connect(izquierdo, 0);
      separar.connect(derecho, 1);
      izquierdo.connect(unir, 0, 0);
      derecho.connect(unir, 0, 1);
      const { salida, mezclar } = conMezcla(contexto, entrada, unir);
      return {
        entrada,
        salida,
        ajustar: ([velocidad = 0.3, nuevaProfundidad = 0.4, mezcla = 0.5]) => {
          poner(oscilador.frequency, 0.1 + velocidad * 4.9, contexto);
          poner(profundidad.gain, nuevaProfundidad * 0.006, contexto);
          mezclar(mezcla);
        },
        destruir: () => {
          oscilador.stop();
          for (const nodo of [
            entrada,
            separar,
            unir,
            izquierdo,
            derecho,
            oscilador,
            profundidad,
            invertida,
            salida,
          ])
            nodo.disconnect();
        },
      };
    }
  }
};

/** Recorte suave: lineal hasta 0,9 y se curva hasta quedarse en 1. */
const curvaRecorte = (): Float32Array<ArrayBuffer> => {
  const curva = new Float32Array(4096);
  for (let i = 0; i < curva.length; i += 1) {
    const x = (i / (curva.length - 1)) * 2 - 1;
    const signo = Math.sign(x);
    const absoluto = Math.abs(x);
    curva[i] = absoluto <= 0.9 ? x : signo * (0.9 + 0.1 * Math.tanh((absoluto - 0.9) / 0.1));
  }
  return curva;
};

/**
 * tanh entre -16 y 16: el shaper solo lee de -1 a 1, así que la entrada llega dividida
 * entre 16 y la curva lo deshace.
 */
const curvaSaturacion = (): Float32Array<ArrayBuffer> => {
  const curva = new Float32Array(4096);
  for (let i = 0; i < curva.length; i += 1) {
    const x = (i / (curva.length - 1)) * 32 - 16;
    curva[i] = Math.tanh(x);
  }
  return curva;
};

/**
 * Una ranura de efecto (un hueco de una pista de la mesa): cambia de efecto sin cortar el
 * sonido que pasa por ella y, apagada o vacía, deja pasar el audio tal cual.
 */
export type Ranura = {
  entrada: GainNode;
  /** Sale después del volumen de la ranura. */
  salida: GainNode;
  configurar: (efecto: Efecto, volumenDb: number, bpm: number) => void;
  destruir: () => void;
};

export const crearRanura = (contexto: BaseAudioContext): Ranura => {
  const entrada = contexto.createGain();
  const seco = contexto.createGain();
  const humedo = contexto.createGain();
  const salida = contexto.createGain();
  entrada.connect(seco).connect(salida);
  humedo.connect(salida);
  let tipo: TipoEfecto | null = null;
  let montaje: Montaje | null = null;

  return {
    entrada,
    salida,
    configurar: (efecto, volumenDb, bpm) => {
      if (efecto.tipo !== tipo) {
        montaje?.destruir();
        tipo = efecto.tipo;
        montaje = montar(contexto, efecto.tipo);
        entrada.connect(montaje.entrada);
        montaje.salida.connect(humedo);
      }
      montaje?.ajustar(efecto.parametros, bpm);
      const activo =
        efecto.activo && efecto.tipo !== 'ninguno' && EFECTOS[efecto.tipo].parametros.length > 0;
      poner(seco.gain, activo ? 0 : 1, contexto);
      poner(humedo.gain, activo ? 1 : 0, contexto);
      poner(salida.gain, 10 ** (volumenDb / 20), contexto);
    },
    destruir: () => {
      montaje?.destruir();
      for (const nodo of [entrada, seco, humedo, salida]) nodo.disconnect();
    },
  };
};
