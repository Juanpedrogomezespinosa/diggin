import { atom } from 'nanostores';
import { escribirJson, leerJson } from '@/lib/almacenamiento';
import { obtenerContexto } from '@/lib/audio/motor';
import {
  BANCOS,
  BUSES,
  DIVISIONES_REPEAT,
  FILTROS_PAD,
  GRUPOS_CORTE,
  LIMITES_PAD,
  MODOS_DISPARO,
  PADS_POR_BANCO,
  adsrEfectiva,
  crearEfecto,
  frecuenciaLog,
  variacion16Niveles,
  type Adsr,
  type ConfiguracionPads,
  type Efecto,
  type MuestraPad,
  type Pad,
  type Parametro16Niveles,
  type RanuraEfecto,
  type TipoEfecto,
} from '@/lib/pads/formato';
import { clavePad, crearMotorPads, type MotorPads } from '@/lib/pads/motorPads';
import {
  MAPA_POR_DEFECTO,
  MMC,
  PASOS_ASISTENTE,
  asignar,
  describirControl,
  describirDestino,
  describirMensaje,
  interpretarMidi,
  mismoControl,
  padDeNota,
  quitarAsignacion,
  validarMapa,
  type Control,
  type Destino,
  type MapaMidi,
  type MensajeMidi,
  type PropiedadPad,
} from '@/lib/pads/midi';
import type { Proyecto } from '@/lib/proyecto/formato';
import { mostrarMensaje } from '@/stores/interfaz';
import {
  $proyecto,
  arrancarPads,
  asignarCortesAPads,
  cambiarPads,
  sonidoDeTramo,
} from '@/stores/sampler';

// Estado de la página de pads (/pads). Los pads son parte del proyecto del sampler
// (`proyecto.pads`); aquí está lo que no se guarda en el proyecto: lo que suena, el modo
// de interpretación y el MIDI (el mapa sí se guarda, en el navegador).

export type Lugar = { banco: number; indice: number };

export const $bancoVisible = atom(0);
export const $padElegido = atom<Lugar>({ banco: 0, indice: 0 });
/** Claves ("banco-indice") de los pads que están sonando, para iluminarlos. */
export const $padsSonando = atom<ReadonlySet<string>>(new Set());
/** Pads que tienen sonido cargado. */
export const $padsListos = atom<ReadonlySet<string>>(new Set());
export const $cargandoPads = atom(false);

export type Interpretacion = {
  /** Todos los golpes a velocidad máxima. */
  fullLevel: boolean;
  dieciseisNiveles: { activo: boolean; origen: Lugar; parametro: Parametro16Niveles };
  repeat: { activo: boolean; division: number; swing: number };
};

export const $interpretacion = atom<Interpretacion>({
  fullLevel: false,
  dieciseisNiveles: { activo: false, origen: { banco: 0, indice: 0 }, parametro: 'velocidad' },
  repeat: { activo: false, division: 4, swing: 0.5 },
});

export const SWING = { minimo: 0.5, maximo: 0.75 } as const;

// --- Proyecto ---

export const bpmDe = (proyecto: Proyecto): number =>
  proyecto.transformacion.bpmDestino ?? proyecto.tempo.bpm;

export type MuestraVigente = MuestraPad & { vinculada: boolean };

/**
 * Lo que suena en un pad: el corte vinculado tal como está ahora en el sampler o, si el
 * corte ya no existe, el tramo que se guardó al asignarlo.
 */
export const muestraVigente = (proyecto: Proyecto, pad: Pad): MuestraVigente | null => {
  if (pad.muestra === null) return null;
  const corte = proyecto.cortes.find((candidato) => candidato.id === pad.muestra?.corte);
  if (corte === undefined) return { ...pad.muestra, vinculada: false };
  return {
    corte: corte.id,
    audio: corte.audio,
    inicio: corte.inicio,
    fin: corte.fin,
    nombre: corte.nombre,
    vinculada: true,
  };
};

const padEn = (proyecto: Proyecto | null, { banco, indice }: Lugar): Pad | undefined =>
  proyecto?.pads.bancos[banco]?.[indice];

export const cambiarPad = ({ banco, indice }: Lugar, cambio: (pad: Pad) => Pad): void => {
  cambiarPads((pads) => ({
    ...pads,
    bancos: pads.bancos.map((lista, b) =>
      b !== banco ? lista : lista.map((pad, i) => (i === indice ? cambio(pad) : pad)),
    ),
  }));
};

export const vaciarPad = (lugar: Lugar): void =>
  cambiarPad(lugar, (pad) => ({ ...pad, muestra: null }));

/** Vacía los 16 pads de un banco (sus ajustes se quedan). */
export const vaciarBanco = (banco: number): void =>
  cambiarPads((pads) => ({
    ...pads,
    bancos: pads.bancos.map((lista, b) =>
      b !== banco ? lista : lista.map((pad) => ({ ...pad, muestra: null })),
    ),
  }));

/**
 * Pone todos los cortes del proyecto en orden a partir del pad 1 del banco: el primer
 * corte en el pad 1, el segundo en el 2… Si hay más de 16, siguen en los bancos de después.
 */
export const repartirCortes = (banco: number): void => {
  const proyecto = $proyecto.get();
  if (proyecto === null || proyecto.cortes.length === 0) return;
  const lugares: Lugar[] = [];
  for (let b = banco; b < BANCOS.length; b += 1) {
    for (let indice = 0; indice < PADS_POR_BANCO; indice += 1) lugares.push({ banco: b, indice });
  }
  const ids = proyecto.cortes.map((corte) => corte.id);
  const { cuantos, rango } = asignarCortesAPads(ids, lugares);
  if (cuantos === 0) return;
  $padElegido.set({ banco, indice: 0 });
  mostrarMensaje(
    `${cuantos} ${cuantos === 1 ? 'corte' : 'cortes'} en ${rango}${
      cuantos < ids.length
        ? ` (${ids.length - cuantos} no caben a partir del banco ${BANCOS[banco] ?? ''})`
        : ''
    }`,
  );
};

// --- Grupo de corte del banco ---
// Cada banco tiene su grupo (A el 1, B el 2…): los pads que están en él se cortan entre
// sí, así que al tocar uno se calla el anterior, como para samplear frase a frase.

export const grupoDelBanco = (banco: number): number => banco + 1;

/** Cuántos pads del banco están en su grupo. */
export const padsEnGrupo = (proyecto: Proyecto, banco: number): number =>
  proyecto.pads.bancos[banco]?.filter((pad) => pad.grupo === grupoDelBanco(banco)).length ?? 0;

/** Mete los 16 pads del banco en su grupo, o los saca a todos. */
export const ponerGrupoBanco = (banco: number, dentro: boolean): void =>
  cambiarPads((pads) => ({
    ...pads,
    bancos: pads.bancos.map((lista, b) =>
      b !== banco
        ? lista
        : lista.map((pad) =>
            dentro
              ? { ...pad, grupo: grupoDelBanco(banco) }
              : pad.grupo === grupoDelBanco(banco)
                ? { ...pad, grupo: 0 }
                : pad,
          ),
    ),
  }));

export const alternarPadEnGrupo = (lugar: Lugar): void =>
  cambiarPad(lugar, (pad) => ({
    ...pad,
    grupo: pad.grupo === grupoDelBanco(lugar.banco) ? 0 : grupoDelBanco(lugar.banco),
  }));

/** Mientras está activo, tocar un pad (ratón, teclado o MPD) lo mete o lo saca del grupo. */
export const $eligiendoGrupo = atom(false);

/** Intercambia dos pads (arrastrar un pad sobre otro). */
export const intercambiarPads = (a: Lugar, b: Lugar): void => {
  const proyecto = $proyecto.get();
  const padA = padEn(proyecto, a);
  const padB = padEn(proyecto, b);
  if (padA === undefined || padB === undefined) return;
  cambiarPad(a, () => padB);
  cambiarPad(b, () => padA);
  $padElegido.set(b);
};

export const cambiarAdsrBanco = (banco: number, adsr: Adsr | null): void =>
  cambiarPads((pads) => ({
    ...pads,
    adsrBancos: pads.adsrBancos.map((actual, b) => (b === banco ? adsr : actual)),
  }));

export const cambiarAdsrGlobal = (adsr: Adsr): void =>
  cambiarPads((pads) => ({ ...pads, adsrGlobal: adsr }));

export const cambiarEfecto = (ranura: RanuraEfecto, cambio: (efecto: Efecto) => Efecto): void =>
  cambiarPads((pads) => ({
    ...pads,
    efectos: { ...pads.efectos, [ranura]: cambio(pads.efectos[ranura]) },
  }));

export const cambiarTipoEfecto = (ranura: RanuraEfecto, tipo: TipoEfecto): void =>
  cambiarEfecto(ranura, () => crearEfecto(tipo));

export const cambiarVolumenRanura = (ranura: RanuraEfecto, db: number): void =>
  cambiarPads((pads) => ({
    ...pads,
    volumenes: {
      ...pads.volumenes,
      [ranura]: Math.min(LIMITES_PAD.volumen.maximo, Math.max(LIMITES_PAD.volumen.minimo, db)),
    },
  }));

// --- Motor y sonidos ---

let motor: MotorPads | null = null;
/** Qué tramo tiene cargado cada pad, para no recalcularlo si no cambia. */
const cargados = new Map<string, string>();
let turnoCarga = 0;

const claveSonido = (proyecto: Proyecto, muestra: MuestraVigente): string =>
  JSON.stringify([
    muestra.audio,
    muestra.inicio.toFixed(5),
    muestra.fin.toFixed(5),
    proyecto.transformacion,
    proyecto.tempo,
  ]);

/** Prepara el sonido de los pads que han cambiado (con el tempo y el tono del proyecto). */
const sincronizarSonidos = async (proyecto: Proyecto): Promise<void> => {
  if (motor === null) return;
  const turno = (turnoCarga += 1);
  const pendientes: { clave: string; muestra: MuestraVigente; sonido: string }[] = [];
  proyecto.pads.bancos.forEach((lista, banco) =>
    lista.forEach((pad, indice) => {
      const clave = clavePad(banco, indice);
      const muestra = muestraVigente(proyecto, pad);
      if (muestra === null) {
        if (cargados.has(clave)) {
          cargados.delete(clave);
          motor?.ponerSonido(clave, null);
        }
        return;
      }
      const sonido = claveSonido(proyecto, muestra);
      if (cargados.get(clave) !== sonido) pendientes.push({ clave, muestra, sonido });
    }),
  );
  if (pendientes.length === 0) {
    $padsListos.set(new Set(cargados.keys()));
    return;
  }
  $cargandoPads.set(true);
  for (const { clave, muestra, sonido } of pendientes) {
    const buffer = await sonidoDeTramo(muestra.audio, muestra.inicio, muestra.fin);
    if (turno !== turnoCarga) return;
    motor.ponerSonido(clave, buffer);
    if (buffer === null) cargados.delete(clave);
    else cargados.set(clave, sonido);
  }
  $padsListos.set(new Set(cargados.keys()));
  $cargandoPads.set(false);
};

/**
 * Si un corte vinculado ha cambiado en el sampler, se actualiza el tramo guardado en el
 * pad: así, si luego se borra el corte, el pad sigue sonando igual.
 */
const actualizarVinculos = (proyecto: Proyecto): void => {
  const cambia = proyecto.pads.bancos.some((lista) =>
    lista.some((pad) => {
      const vigente = muestraVigente(proyecto, pad);
      return (
        vigente !== null &&
        vigente.vinculada &&
        (vigente.inicio !== pad.muestra?.inicio ||
          vigente.fin !== pad.muestra.fin ||
          vigente.nombre !== pad.muestra.nombre)
      );
    }),
  );
  if (!cambia) return;
  cambiarPads((pads) => ({
    ...pads,
    bancos: pads.bancos.map((lista) =>
      lista.map((pad) => {
        const vigente = muestraVigente(proyecto, pad);
        if (vigente === null || !vigente.vinculada) return pad;
        const { vinculada: _vinculada, ...muestra } = vigente;
        return { ...pad, muestra };
      }),
    ),
  }));
};

let ultimaConfiguracion: ConfiguracionPads | null = null;
let ultimoBpm = 0;

const alCambiarProyecto = (proyecto: Proyecto | null): void => {
  if (proyecto === null || motor === null) return;
  const bpm = bpmDe(proyecto);
  if (proyecto.pads !== ultimaConfiguracion || bpm !== ultimoBpm) {
    ultimaConfiguracion = proyecto.pads;
    ultimoBpm = bpm;
    motor.configurar(proyecto.pads, bpm);
  }
  void sincronizarSonidos(proyecto);
  actualizarVinculos(proyecto);
};

export const arrancarPaginaPads = async (): Promise<void> => {
  try {
    motor = await crearMotorPads(obtenerContexto(), (sonando) => $padsSonando.set(sonando));
  } catch {
    mostrarMensaje('El navegador no ha podido preparar el audio de los pads.');
    return;
  }
  $proyecto.subscribe(alCambiarProyecto);
  await arrancarPads();
  window.setInterval(programar, INTERVALO_PROGRAMADOR_MS);
  void conectarMidi(false);
};

// --- Tocar ---

type Pulsado = {
  /** Lo que suena de verdad (con 16 Levels es el pad de origen). */
  objetivo: Lugar;
  velocidad: number;
  nivel: number | null;
  /** Para el Note Repeat: siguiente paso de la rejilla. */
  paso: number;
};

/** Pads pulsados ahora, por fuente ("teclado:KeyA", "midi:36", "raton:0"). */
const pulsados = new Map<string, Pulsado>();
/** Origen de la rejilla del Note Repeat en el reloj del contexto. */
let origenRejilla = 0;

const segundosRepeat = (): number => {
  const proyecto = $proyecto.get();
  const division = DIVISIONES_REPEAT[$interpretacion.get().repeat.division] ?? DIVISIONES_REPEAT[4];
  return (division.pulsos * 60) / (proyecto === null ? 90 : bpmDe(proyecto));
};

/** Momento del paso `paso` de la rejilla, con swing en los pasos impares. */
const momentoPaso = (paso: number): number => {
  const intervalo = segundosRepeat();
  const swing = paso % 2 === 1 ? ($interpretacion.get().repeat.swing - 0.5) * 2 * intervalo : 0;
  return origenRejilla + paso * intervalo + swing;
};

const disparar = (pulsado: Pulsado, cuando?: number): void => {
  const { dieciseisNiveles } = $interpretacion.get();
  motor?.disparar({
    ...pulsado.objetivo,
    velocidad: pulsado.velocidad,
    ...(cuando === undefined ? {} : { cuando }),
    ...(pulsado.nivel === null
      ? {}
      : { variacion: variacion16Niveles(dieciseisNiveles.parametro, pulsado.nivel) }),
  });
};

/** Golpe en un pad, venga del ratón, del teclado o de la MPD. */
export const pulsarPad = (fuente: string, { banco, indice }: Lugar, velocidad: number): void => {
  const proyecto = $proyecto.get();
  if (proyecto === null || motor === null) return;
  void obtenerContexto();
  $bancoVisible.set(banco);
  if ($eligiendoGrupo.get() && fuente !== 'editor') {
    alternarPadEnGrupo({ banco, indice });
    return;
  }
  const { fullLevel, dieciseisNiveles, repeat } = $interpretacion.get();
  const con16 = dieciseisNiveles.activo;
  if (!con16) $padElegido.set({ banco, indice });
  const objetivo = con16 ? dieciseisNiveles.origen : { banco, indice };
  const pad = padEn(proyecto, objetivo);
  if (pad === undefined) return;

  // En bucle, el segundo golpe lo para
  if (pad.modo === 'bucle' && motor.estaSonando(objetivo.banco, objetivo.indice)) {
    motor.soltar(objetivo.banco, objetivo.indice);
    return;
  }
  const pulsado: Pulsado = {
    objetivo,
    velocidad: fullLevel ? 127 : Math.max(1, Math.min(127, velocidad)),
    nivel: con16 ? indice : null,
    paso: 0,
  };
  disparar(pulsado);
  if (repeat.activo) {
    const ahora = motor.ahora();
    const intervalo = segundosRepeat();
    if (pulsados.size === 0 && ahora - origenRejilla > intervalo * 64) origenRejilla = ahora;
    pulsado.paso = Math.floor((ahora - origenRejilla) / intervalo) + 1;
  }
  pulsados.set(fuente, pulsado);
};

export const soltarPad = (fuente: string): void => {
  const pulsado = pulsados.get(fuente);
  if (pulsado === undefined) return;
  pulsados.delete(fuente);
  const sigue = [...pulsados.values()].some(
    (otro) =>
      otro.objetivo.banco === pulsado.objetivo.banco &&
      otro.objetivo.indice === pulsado.objetivo.indice,
  );
  if (!sigue) motor?.soltar(pulsado.objetivo.banco, pulsado.objetivo.indice);
};

export const pararTodo = (): void => {
  pulsados.clear();
  motor?.pararTodo();
};

// --- Programador: Note Repeat y reloj MIDI ---

const INTERVALO_PROGRAMADOR_MS = 20;
const ANTICIPACION = 0.1;

const programar = (): void => {
  if (motor === null) return;
  const ahora = motor.ahora();
  if ($interpretacion.get().repeat.activo) {
    for (const pulsado of pulsados.values()) {
      let momento = momentoPaso(pulsado.paso);
      // Si el hilo se ha atascado, no se dispara todo lo atrasado de golpe
      if (momento < ahora - 0.05) {
        pulsado.paso = Math.floor((ahora - origenRejilla) / segundosRepeat()) + 1;
        momento = momentoPaso(pulsado.paso);
      }
      while (momento < ahora + ANTICIPACION) {
        disparar(pulsado, momento);
        pulsado.paso += 1;
        momento = momentoPaso(pulsado.paso);
      }
    }
  }
  programarReloj();
};

export const cambiarInterpretacion = (cambio: (actual: Interpretacion) => Interpretacion): void => {
  $interpretacion.set(cambio($interpretacion.get()));
};

export const alternarFullLevel = (): void =>
  cambiarInterpretacion((actual) => ({ ...actual, fullLevel: !actual.fullLevel }));

export const alternarRepeat = (): void =>
  cambiarInterpretacion((actual) => ({
    ...actual,
    repeat: { ...actual.repeat, activo: !actual.repeat.activo },
  }));

/** Activa 16 Levels con el pad elegido como origen, o lo desactiva. */
export const alternar16Niveles = (): void =>
  cambiarInterpretacion((actual) => ({
    ...actual,
    dieciseisNiveles: {
      ...actual.dieciseisNiveles,
      activo: !actual.dieciseisNiveles.activo,
      origen: actual.dieciseisNiveles.activo ? actual.dieciseisNiveles.origen : $padElegido.get(),
    },
  }));

// --- MIDI ---

export type EstadoMidi =
  | { tipo: 'apagado' }
  | { tipo: 'sinSoporte' }
  | { tipo: 'pidiendo' }
  | { tipo: 'denegado' }
  | {
      tipo: 'listo';
      entradas: string[];
      salidas: { id: string; nombre: string }[];
      sysex: boolean;
    };

export const $midi = atom<EstadoMidi>({ tipo: 'apagado' });
export const $idSalidaReloj = atom<string | null>(null);
export const $relojActivo = atom(false);
export const $mapa = atom<MapaMidi>(MAPA_POR_DEFECTO);
export const $aprendiendo = atom<Destino | null>(null);
export const $detectandoPads = atom(false);
export const $asistente = atom<{ paso: number; capturados: Control[] } | null>(null);
export type EntradaMonitor = { id: number; texto: string; dispositivo: string };
export const $monitor = atom<readonly EntradaMonitor[]>([]);

const CLAVE_MAPA = 'diggin:v2:pads:midi';
const CLAVE_SALIDA_RELOJ = 'diggin:v2:pads:salida-reloj';
const LIMITE_MONITOR = 40;

let acceso: MIDIAccess | null = null;
let contadorMonitor = 0;

const guardarMapa = (mapa: MapaMidi): void => {
  $mapa.set(mapa);
  escribirJson(CLAVE_MAPA, mapa);
};

const refrescarDispositivos = (): void => {
  if (acceso === null) return;
  const entradas = [...acceso.inputs.values()].map((entrada) => entrada.name ?? 'Entrada MIDI');
  const salidas = [...acceso.outputs.values()].map((salida) => ({
    id: salida.id,
    nombre: salida.name ?? 'Salida MIDI',
  }));
  $midi.set({ tipo: 'listo', entradas, salidas, sysex: acceso.sysexEnabled });
  for (const entrada of acceso.inputs.values()) {
    entrada.onmidimessage = (evento) => {
      if (evento.data !== null) recibirMidi(evento.data, entrada.name ?? '');
    };
  }
  // La salida del reloj: la elegida o, si no, la primera que parezca una MPD
  const elegida = $idSalidaReloj.get();
  if (elegida === null || !salidas.some((salida) => salida.id === elegida)) {
    const guardada = leerJson(CLAVE_SALIDA_RELOJ);
    const mpd =
      salidas.find((salida) => salida.id === guardada) ??
      salidas.find((salida) => /mpd/i.test(salida.nombre));
    $idSalidaReloj.set(mpd?.id ?? null);
  }
};

/**
 * Pide acceso al MIDI. Con `sysex`, también recibe el transporte en modo MMC (Chrome pide
 * un permiso aparte para eso).
 */
export const conectarMidi = async (sysex: boolean): Promise<void> => {
  $mapa.set(validarMapa(leerJson(CLAVE_MAPA)));
  if (typeof navigator.requestMIDIAccess !== 'function') {
    $midi.set({ tipo: 'sinSoporte' });
    return;
  }
  $midi.set({ tipo: 'pidiendo' });
  try {
    acceso = await navigator.requestMIDIAccess({ sysex });
    acceso.onstatechange = refrescarDispositivos;
    refrescarDispositivos();
  } catch {
    $midi.set({ tipo: 'denegado' });
  }
};

export const elegirSalidaReloj = (id: string | null): void => {
  $idSalidaReloj.set(id);
  escribirJson(CLAVE_SALIDA_RELOJ, id);
};

// Reloj MIDI: 24 pulsos por negra, programados con la marca de tiempo de Web MIDI
let siguienteTick = 0;

const salidaReloj = (): MIDIOutput | null => {
  const id = $idSalidaReloj.get();
  return id === null ? null : (acceso?.outputs.get(id) ?? null);
};

const programarReloj = (): void => {
  if (!$relojActivo.get()) return;
  const salida = salidaReloj();
  const proyecto = $proyecto.get();
  if (salida === null || proyecto === null) return;
  const intervaloMs = 60000 / bpmDe(proyecto) / 24;
  const ahora = performance.now();
  if (siguienteTick < ahora - 50) siguienteTick = ahora;
  while (siguienteTick < ahora + ANTICIPACION * 1000) {
    salida.send([0xf8], siguienteTick);
    siguienteTick += intervaloMs;
  }
};

/** Play: arranca el reloj MIDI (para el Note Repeat de la MPD) y la rejilla del repeat. */
export const transportePlay = (): void => {
  origenRejilla = motor?.ahora() ?? 0;
  const salida = salidaReloj();
  if (salida !== null) {
    salida.send([0xfa]);
    siguienteTick = performance.now();
    $relojActivo.set(true);
  } else {
    $relojActivo.set(false);
  }
};

export const transporteStop = (): void => {
  pararTodo();
  if ($relojActivo.get()) salidaReloj()?.send([0xfc]);
  $relojActivo.set(false);
};

export const alternarReloj = (): void => {
  if ($relojActivo.get()) transporteStop();
  else transportePlay();
};

// --- Recibir ---

/** Distingue botones momentáneos de los que conmutan: ver `debeActuarBoton`. */
const ultimaPulsacion = new Map<string, number>();

/**
 * Un botón de la MPD puede ser momentáneo (127 al pulsar, 0 al soltar enseguida) o de
 * conmutar (127 una vez, 0 la siguiente). Se actúa en cada 127 y en los 0 que llegan
 * mucho después del último 127: así sirve para los dos sin configurar nada.
 */
const debeActuarBoton = (control: Control, valor: number): boolean => {
  const clave = describirControl(control);
  const ahora = performance.now();
  if (valor >= 64) {
    ultimaPulsacion.set(clave, ahora);
    return true;
  }
  const anterior = ultimaPulsacion.get(clave);
  return anterior === undefined || ahora - anterior > 400;
};

const desdeFader = (valor: number): number =>
  valor <= 0 ? -60 : Math.max(-60, 40 * Math.log10(valor) + 6);

const ciclar = <T>(lista: readonly T[], actual: T): T =>
  lista[(lista.indexOf(actual) + 1) % lista.length] ?? actual;

const cambiarPropiedadElegido = (propiedad: PropiedadPad, valor: number): void => {
  const lugar = $padElegido.get();
  const proyecto = $proyecto.get();
  if (proyecto === null) return;
  const conAdsr = (pad: Pad, cambio: Partial<Adsr>): Pad => ({
    ...pad,
    adsr: { ...adsrEfectiva(proyecto.pads, lugar.banco, pad), ...cambio },
  });
  cambiarPad(lugar, (pad) => {
    switch (propiedad) {
      case 'volumen':
        return { ...pad, volumen: desdeFader(valor) };
      case 'pan':
        return { ...pad, pan: Math.round((valor * 2 - 1) * 100) / 100 };
      case 'semitonos':
        return { ...pad, semitonos: Math.round(valor * 48 - 24) };
      case 'afinacion':
        return { ...pad, afinacion: Math.round(valor * 200 - 100) };
      case 'frecuencia':
        return {
          ...pad,
          frecuencia: Math.round(frecuenciaLog(valor)),
          filtro: pad.filtro === 'ninguno' ? 'pasoBajo' : pad.filtro,
        };
      case 'resonancia':
        return { ...pad, resonancia: Math.round(0.1 * 200 ** valor * 100) / 100 };
      case 'ataque':
        return conAdsr(pad, { ataque: valor ** 2 * 2 });
      case 'decaimiento':
        return conAdsr(pad, { decaimiento: valor ** 2 * 4 });
      case 'sostenido':
        return conAdsr(pad, { sostenido: valor });
      case 'liberacion':
        return conAdsr(pad, { liberacion: valor ** 2 * 4 });
    }
  });
};

/** Ejecuta lo asignado a un control. `valor` de 0 a 1. */
const aplicarDestino = (
  destino: Destino,
  valor: number,
  control: Control,
  esNota: boolean,
): void => {
  const boton = (accion: () => void): void => {
    if (esNota ? valor > 0 : debeActuarBoton(control, Math.round(valor * 127))) accion();
  };
  switch (destino.tipo) {
    case 'pad': {
      const fuente = `midi:${describirControl(control)}`;
      if (valor > 0) pulsarPad(fuente, destino, Math.round(valor * 127));
      else soltarPad(fuente);
      return;
    }
    case 'efecto':
      cambiarEfecto(destino.ranura, (efecto) => {
        const parametros: [number, number, number] = [...efecto.parametros];
        if (destino.parametro >= 0 && destino.parametro < 3) parametros[destino.parametro] = valor;
        return { ...efecto, parametros };
      });
      return;
    case 'volumenRanura':
      cambiarVolumenRanura(destino.ranura, desdeFader(valor));
      return;
    case 'activarEfecto':
      boton(() =>
        cambiarEfecto(destino.ranura, (efecto) => ({ ...efecto, activo: !efecto.activo })),
      );
      return;
    case 'padElegido':
      cambiarPropiedadElegido(destino.propiedad, valor);
      return;
    case 'alternar':
      boton(() => {
        if (destino.que === 'fullLevel') alternarFullLevel();
        else if (destino.que === 'dieciseisNiveles') alternar16Niveles();
        else if (destino.que === 'repeat') alternarRepeat();
        else cambiarPad($padElegido.get(), (pad) => ({ ...pad, reverse: !pad.reverse }));
      });
      return;
    case 'ciclar':
      boton(() =>
        cambiarPad($padElegido.get(), (pad) => {
          switch (destino.que) {
            case 'modo':
              return { ...pad, modo: ciclar(MODOS_DISPARO, pad.modo) };
            case 'filtro':
              return { ...pad, filtro: ciclar(FILTROS_PAD, pad.filtro) };
            case 'bus':
              return { ...pad, bus: ciclar(BUSES, pad.bus) };
            case 'grupo':
              return { ...pad, grupo: (pad.grupo + 1) % (GRUPOS_CORTE + 1) };
          }
        }),
      );
      return;
    case 'repeat':
      cambiarInterpretacion((actual) => ({
        ...actual,
        repeat:
          destino.propiedad === 'division'
            ? {
                ...actual.repeat,
                division: Math.min(
                  DIVISIONES_REPEAT.length - 1,
                  Math.floor(valor * DIVISIONES_REPEAT.length),
                ),
              }
            : { ...actual.repeat, swing: SWING.minimo + valor * (SWING.maximo - SWING.minimo) },
      }));
      return;
    case 'transporte':
      boton(destino.accion === 'play' ? transportePlay : transporteStop);
      return;
    case 'panico':
      boton(pararTodo);
  }
};

const anotarMonitor = (mensaje: MensajeMidi, dispositivo: string): void => {
  contadorMonitor += 1;
  $monitor.set(
    [
      { id: contadorMonitor, texto: describirMensaje(mensaje), dispositivo },
      ...$monitor.get(),
    ].slice(0, LIMITE_MONITOR),
  );
};

/** Paso del asistente: guarda controles distintos hasta tener los del paso. */
const capturarAsistente = (control: Control): void => {
  const asistente = $asistente.get();
  const paso = asistente === null ? undefined : PASOS_ASISTENTE[asistente.paso];
  if (asistente === null || paso === undefined) return;
  if (asistente.capturados.some((capturado) => mismoControl(capturado, control))) return;
  const capturados = [...asistente.capturados, control];
  if (capturados.length < paso.destinos.length) {
    $asistente.set({ ...asistente, capturados });
    return;
  }
  let mapa = $mapa.get();
  paso.destinos.forEach((destino, indice) => {
    const capturado = capturados[indice];
    if (capturado !== undefined) mapa = asignar(mapa, capturado, destino);
  });
  guardarMapa(mapa);
  siguientePasoAsistente();
};

export const empezarAsistente = (): void => {
  $aprendiendo.set(null);
  $asistente.set({ paso: 0, capturados: [] });
};

export const siguientePasoAsistente = (): void => {
  const asistente = $asistente.get();
  if (asistente === null) return;
  if (asistente.paso + 1 >= PASOS_ASISTENTE.length) {
    $asistente.set(null);
    mostrarMensaje('MPD226 mapeada');
    return;
  }
  $asistente.set({ paso: asistente.paso + 1, capturados: [] });
};

export const cancelarAsistente = (): void => $asistente.set(null);

export const aprender = (destino: Destino | null): void => {
  $asistente.set(null);
  $aprendiendo.set(destino);
};

export const olvidarAsignacion = (destino: Destino): void =>
  guardarMapa(quitarAsignacion($mapa.get(), destino));

export const detectarPads = (): void => $detectandoPads.set(!$detectandoPads.get());

export const restablecerMapa = (): void => guardarMapa(MAPA_POR_DEFECTO);

const recibirMidi = (datos: Uint8Array, dispositivo: string): void => {
  const mensaje = interpretarMidi(datos);
  if (mensaje.tipo !== 'reloj') anotarMonitor(mensaje, dispositivo);

  // Transporte: Start/Stop de MIDI o MMC
  if (
    mensaje.tipo === 'inicio' ||
    mensaje.tipo === 'continuar' ||
    (mensaje.tipo === 'mmc' && (mensaje.numero === MMC.play || mensaje.numero === MMC.playDiferido))
  ) {
    transportePlay();
    return;
  }
  if (mensaje.tipo === 'parada' || (mensaje.tipo === 'mmc' && mensaje.numero === MMC.parar)) {
    transporteStop();
    return;
  }

  const esNota = mensaje.tipo === 'notaOn' || mensaje.tipo === 'notaOff';
  if (!esNota && mensaje.tipo !== 'cc') return;
  const control: Control = {
    tipo: esNota ? 'nota' : 'cc',
    canal: mensaje.canal,
    numero: mensaje.numero,
  };

  if ($detectandoPads.get() && mensaje.tipo === 'notaOn') {
    guardarMapa({ ...$mapa.get(), notaBase: mensaje.numero, canalPads: null });
    $detectandoPads.set(false);
    mostrarMensaje(`Pads detectados: A1 es la nota ${mensaje.numero}`);
    return;
  }
  if ($asistente.get() !== null) {
    // En el asistente se ignoran los pads y las sueltas
    if (
      mensaje.tipo === 'cc' ||
      (mensaje.tipo === 'notaOn' && padDeNota($mapa.get(), mensaje.canal, mensaje.numero) === null)
    ) {
      capturarAsistente(control);
    }
    return;
  }
  const aprendiendo = $aprendiendo.get();
  if (aprendiendo !== null && mensaje.tipo !== 'notaOff') {
    guardarMapa(asignar($mapa.get(), control, aprendiendo));
    $aprendiendo.set(null);
    mostrarMensaje(`${describirDestino(aprendiendo)} → ${describirControl(control)}`);
    return;
  }

  const asignacion = $mapa
    .get()
    .asignaciones.find((candidata) => mismoControl(candidata.control, control));
  const valor = mensaje.tipo === 'notaOff' ? 0 : mensaje.valor / 127;
  if (asignacion !== undefined) {
    aplicarDestino(asignacion.destino, valor, control, esNota);
    return;
  }
  if (!esNota) return;
  const pad = padDeNota($mapa.get(), mensaje.canal, mensaje.numero);
  if (pad === null) return;
  const fuente = `midi:${mensaje.canal}:${mensaje.numero}`;
  if (mensaje.tipo === 'notaOn') pulsarPad(fuente, pad, mensaje.valor);
  else soltarPad(fuente);
};

/** Para las pruebas desde la consola y el monitor: inyecta un mensaje como si llegara de la MPD. */
export const simularMidi = (datos: number[]): void =>
  recibirMidi(Uint8Array.from(datos), 'simulado');
