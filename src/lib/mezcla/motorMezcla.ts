import { crearEfecto, type Efecto } from '@/lib/mezcla/catalogo';
import { pistasAudibles, type Hueco, type Mezclador } from '@/lib/mezcla/formato';
import { crearRanura, type Ranura } from '@/lib/pads/efectos';

// Motor de la mesa de mezclas, con nodos de Web Audio. Cada pista:
// entrada → 8 huecos de efecto → fader → panorama → silencio/solo → salida (máster o bus),
// y de después del fader salen los envíos a las pistas de efectos. El máster:
// entrada → 8 huecos → fader → altavoces (y lo que se graba al resamplear o exportar).

const SUAVIZADO = 0.02;
const VACIO: Efecto = { ...crearEfecto('ninguno'), activo: false };

type Canal = {
  entrada: GainNode;
  huecos: Ranura[];
  fader: GainNode;
  /** Solo en las pistas: el máster no tiene panorama. */
  panorama: StereoPannerNode | null;
  silencio: GainNode;
  medidor: AnalyserNode;
  envios: Map<string, GainNode>;
  /** A qué está conectada su salida ahora ('master' o el id de una pista) y su nodo. */
  conectadaA: string | null;
  nodoSalida: AudioNode | null;
};

export type MotorMezcla = {
  /** Por donde entra el sonido de una pista (null o una pista que no existe: el máster). */
  entradaDe: (pista: string | null) => AudioNode;
  configurar: (mezclador: Mezclador, bpm: number, solos: ReadonlySet<string>) => void;
  /** Pico del último instante, de 0 a 1 o más (pasa de 1 si satura). */
  nivel: (pista: string | 'master') => number;
  /** La salida del máster, ya con sus efectos y su fader. */
  salida: AudioNode;
};

export const crearMotorMezcla = (contexto: BaseAudioContext): MotorMezcla => {
  const poner = (parametro: AudioParam, valor: number): void => {
    parametro.setTargetAtTime(valor, contexto.currentTime, SUAVIZADO);
  };

  const crearCanal = (conPanorama: boolean): Canal => {
    const entrada = contexto.createGain();
    const huecos: Ranura[] = [];
    const fader = contexto.createGain();
    const panorama = conPanorama ? contexto.createStereoPanner() : null;
    const silencio = contexto.createGain();
    const medidor = contexto.createAnalyser();
    medidor.fftSize = 512;
    // Los huecos se crean al usarse por primera vez (casi todos van vacíos)
    entrada.connect(fader);
    if (panorama === null) fader.connect(silencio);
    else fader.connect(panorama).connect(silencio);
    silencio.connect(medidor);
    return {
      entrada,
      huecos,
      fader,
      panorama,
      silencio,
      medidor,
      envios: new Map(),
      conectadaA: null,
      nodoSalida: null,
    };
  };

  /** Pone la cadena de huecos hasta el último ocupado; los de detrás no se crean. */
  const ponerHuecos = (canal: Canal, huecos: readonly Hueco[], bpm: number): void => {
    let ultimo = -1;
    huecos.forEach((hueco, indice) => {
      if (hueco !== null) ultimo = indice;
    });
    if (ultimo + 1 > canal.huecos.length) {
      // Hacen falta más: se rehace la cadena entrada → huecos → fader
      canal.entrada.disconnect();
      for (const ranura of canal.huecos) ranura.salida.disconnect();
      while (canal.huecos.length < ultimo + 1) canal.huecos.push(crearRanura(contexto));
      let anterior: AudioNode = canal.entrada;
      for (const ranura of canal.huecos) {
        anterior.connect(ranura.entrada);
        anterior = ranura.salida;
      }
      anterior.connect(canal.fader);
    }
    canal.huecos.forEach((ranura, indice) => ranura.configurar(huecos[indice] ?? VACIO, 0, bpm));
  };

  const master = crearCanal(false);
  master.silencio.connect(contexto.destination);
  const pistas = new Map<string, Canal>();

  const destruirCanal = (canal: Canal): void => {
    for (const ranura of canal.huecos) ranura.destruir();
    for (const envio of canal.envios.values()) envio.disconnect();
    for (const nodo of [canal.entrada, canal.fader, canal.panorama, canal.silencio, canal.medidor])
      nodo?.disconnect();
  };

  const datos = new Float32Array(512);

  return {
    entradaDe: (pista) => (pista === null ? master : (pistas.get(pista) ?? master)).entrada,
    configurar: (mezclador, bpm, solos) => {
      const ids = new Set(mezclador.pistas.map((pista) => pista.id));
      // Pistas borradas fuera; las nuevas, dentro
      for (const [id, canal] of pistas)
        if (!ids.has(id)) {
          destruirCanal(canal);
          pistas.delete(id);
        }
      for (const pista of mezclador.pistas)
        if (!pistas.has(pista.id)) pistas.set(pista.id, crearCanal(true));

      const audibles = pistasAudibles(mezclador, solos);
      for (const pista of mezclador.pistas) {
        const canal = pistas.get(pista.id);
        if (canal === undefined) continue;
        ponerHuecos(canal, pista.efectos, bpm);
        poner(canal.fader.gain, pista.volumen <= -60 ? 0 : 10 ** (pista.volumen / 20));
        if (canal.panorama !== null) poner(canal.panorama.pan, pista.pan);
        const suena = !pista.silenciada && (audibles === null || audibles.has(pista.id));
        poner(canal.silencio.gain, suena ? 1 : 0);

        // Salida: al máster o a otra pista (bus o grupo)
        const salida = pista.salida !== null && pistas.has(pista.salida) ? pista.salida : 'master';
        if (canal.conectadaA !== salida) {
          if (canal.nodoSalida !== null) canal.silencio.disconnect(canal.nodoSalida);
          const nodo = (salida === 'master' ? master : (pistas.get(salida) ?? master)).entrada;
          canal.silencio.connect(nodo);
          canal.conectadaA = salida;
          canal.nodoSalida = nodo;
        }

        // Envíos (después del fader y del panorama, y callados si la pista lo está)
        const destinos = new Set(pista.envios.map((envio) => envio.destino));
        for (const [destino, nodo] of canal.envios)
          if (!destinos.has(destino) || !pistas.has(destino)) {
            nodo.disconnect();
            canal.envios.delete(destino);
          }
        for (const envio of pista.envios) {
          const receptor = pistas.get(envio.destino);
          if (receptor === undefined) continue;
          let nodo = canal.envios.get(envio.destino);
          if (nodo === undefined) {
            nodo = contexto.createGain();
            nodo.gain.value = 0;
            canal.silencio.connect(nodo).connect(receptor.entrada);
            canal.envios.set(envio.destino, nodo);
          }
          poner(nodo.gain, envio.nivel);
        }
      }
      ponerHuecos(master, mezclador.master.efectos, bpm);
      poner(
        master.fader.gain,
        mezclador.master.volumen <= -60 ? 0 : 10 ** (mezclador.master.volumen / 20),
      );
    },
    nivel: (pista) => {
      const canal = pista === 'master' ? master : pistas.get(pista);
      if (canal === undefined) return 0;
      canal.medidor.getFloatTimeDomainData(datos);
      let pico = 0;
      for (const valor of datos) pico = Math.max(pico, Math.abs(valor));
      return pico;
    },
    salida: master.silencio,
  };
};
