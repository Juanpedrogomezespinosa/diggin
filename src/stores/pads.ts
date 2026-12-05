import { atom } from 'nanostores';
import { escribirJson, leerJson } from '@/lib/almacenamiento';
import { codificarWav, nombreArchivoSeguro } from '@/lib/audio/exportarWav';
import { obtenerContexto } from '@/lib/audio/motor';
import type { Sonido } from '@/lib/editor/operaciones';
import {
  BANCOS,
  DIVISIONES_REPEAT,
  FILTROS_PAD,
  GRUPOS_CORTE,
  MODOS_DISPARO,
  PADS_POR_BANCO,
  RECORTE_COMPLETO,
  RECORTE_MINIMO,
  adsrEfectiva,
  ajustesDe,
  frecuenciaLog,
  nombrePad,
  variacion16Niveles,
  type Adsr,
  type AjustesPad,
  type ConfiguracionPads,
  type MuestraPad,
  type Pad,
  type Parametro16Niveles,
  type RecortePad,
} from '@/lib/pads/formato';
import { clavePad, crearMotorPads, type MotorPads } from '@/lib/pads/motorPads';
import {
  MAPA_POR_DEFECTO,
  MMC,
  PASOS_ASISTENTE,
  DESTINOS_FADERS_ANTIGUOS,
  DESTINOS_FADERS_BUSES,
  asignacionDe,
  asignar,
  describirControl,
  describirDestino,
  describirMensaje,
  esRecMmc,
  interpretarMidi,
  mismoControl,
  padDeNota,
  quitarAsignacion,
  validarMapa,
  type Accion,
  type Control,
  type Destino,
  type MapaMidi,
  type MensajeMidi,
  type PropiedadPad,
} from '@/lib/pads/midi';
import {
  DURACION_MAXIMA_RESAMPLEO,
  capturarNodo,
  recortarSilencios,
  type Captura,
} from '@/lib/pads/resamplear';
import { descargarArchivo } from '@/lib/proyecto/archivo';
import type { Proyecto } from '@/lib/proyecto/formato';
import type { ConfiguracionSecuenciador } from '@/lib/secuenciador/formato';
import {
  PREFIJO_KIT,
  duracionKit,
  esAudioKit,
  sonidoKit,
  type IdSonidoKit,
} from '@/lib/secuenciador/kit';
import { mostrarMensaje } from '@/stores/interfaz';
import { traspasar } from '@/stores/traspasos';
import {
  $solosMezcla,
  cambiarEfectoRanura,
  cambiarVolumen,
  cambiarVolumenRanura,
} from '@/stores/mezcla';
import {
  $idProyecto,
  $proyecto,
  anadirSonidoSuelto,
  arrancarPads,
  asignarCorteAPad,
  asignarCortesAPads,
  cambiarPads,
  cambiarSecuenciador,
  guardarAhora,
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

/** Tempo de los pads y del secuenciador: el del secuenciador, si tiene, o el del proyecto. */
export const bpmDe = (proyecto: Proyecto): number =>
  proyecto.secuenciador.bpm ?? proyecto.transformacion.bpmDestino ?? proyecto.tempo.bpm;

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
  cambiarPad(lugar, (pad) => ({ ...pad, muestra: null, recorte: RECORTE_COMPLETO }));

// --- Cambiar el sonido de un pad (navegador de sonidos) ---

/** Fijado, el pad elegido no cambia al tocar otros: el editor se queda en el que estás. */
export const $fijarElegido = atom(false);

/** De dónde sale el sonido nuevo de un pad: el kit, un corte del sampler o un archivo. */
export type FuenteSonido =
  | { tipo: 'kit'; id: IdSonidoKit; nombre: string }
  | { tipo: 'corte'; id: string }
  | { tipo: 'archivo'; archivo: File };

/**
 * Cambia el sonido de un pad y conserva sus ajustes (volumen, tono, envolvente, efectos).
 * Se puede deshacer.
 */
export const ponerSonidoEnPad = async (lugar: Lugar, fuente: FuenteSonido): Promise<void> => {
  const pad = nombrePad(lugar.banco, lugar.indice);
  if (fuente.tipo === 'corte') {
    if (asignarCorteAPad(fuente.id, lugar) !== null) mostrarMensaje(`Corte puesto en ${pad}`);
    return;
  }
  let muestra: MuestraPad;
  if (fuente.tipo === 'kit') {
    muestra = {
      corte: '',
      audio: `${PREFIJO_KIT}${fuente.id}`,
      inicio: 0,
      fin: duracionKit(fuente.id),
      nombre: fuente.nombre,
    };
  } else {
    const suelto = await anadirSonidoSuelto(fuente.archivo);
    if (suelto === null) return;
    muestra = {
      corte: '',
      audio: suelto.id,
      inicio: 0,
      fin: suelto.duracion,
      nombre: suelto.nombre,
    };
  }
  cambiarPad(lugar, (actual) => ({ ...actual, muestra, recorte: RECORTE_COMPLETO }));
  mostrarMensaje(`${muestra.nombre} en ${pad} (⌘Z lo deshace)`);
};

let previa: AudioBufferSourceNode | null = null;

/** Escucha un sonido del kit antes de ponerlo, sin tocar ningún pad. */
export const escucharKit = async (id: IdSonidoKit): Promise<void> => {
  const buffer = await sonidoKit(`${PREFIJO_KIT}${id}`);
  if (buffer === null || buffer === undefined) return;
  const contexto = obtenerContexto();
  previa?.stop();
  previa = contexto.createBufferSource();
  previa.buffer = buffer;
  previa.connect(contexto.destination);
  previa.start();
};

/** Vacía los 16 pads de un banco (sus ajustes se quedan). */
export const vaciarBanco = (banco: number): void =>
  cambiarPads((pads) => ({
    ...pads,
    bancos: pads.bancos.map((lista, b) =>
      b !== banco
        ? lista
        : lista.map((pad) => ({ ...pad, muestra: null, recorte: RECORTE_COMPLETO })),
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

/** Mete todo el banco en su grupo o lo saca, según cómo esté (botón de la MPD). */
export const alternarUnPadALaVez = (banco: number = $bancoVisible.get()): void => {
  const proyecto = $proyecto.get();
  if (proyecto === null) return;
  const dentro = padsEnGrupo(proyecto, banco) !== PADS_POR_BANCO;
  ponerGrupoBanco(banco, dentro);
  mostrarMensaje(`Un pad a la vez en el banco ${BANCOS[banco] ?? ''}: ${dentro ? 'sí' : 'no'}`);
};

// --- Copiar ajustes ---
// Los ajustes son el sonido del pad (volumen, tono, filtro, envolvente, bus…), sin su
// muestra, su recorte ni su grupo de corte.

export const $ajustesCopiados = atom<{ desde: Lugar; ajustes: AjustesPad } | null>(null);

export const copiarAjustes = (lugar: Lugar): void => {
  const pad = padEn($proyecto.get(), lugar);
  if (pad === undefined) return;
  $ajustesCopiados.set({ desde: lugar, ajustes: ajustesDe(pad) });
  mostrarMensaje(`Ajustes de ${nombrePad(lugar.banco, lugar.indice)} copiados`);
};

export const pegarAjustes = (lugar: Lugar): void => {
  const copiados = $ajustesCopiados.get();
  if (copiados === null) return;
  cambiarPad(lugar, (pad) => ({ ...pad, ...copiados.ajustes }));
  mostrarMensaje(
    `Ajustes de ${nombrePad(copiados.desde.banco, copiados.desde.indice)} pegados en ${nombrePad(lugar.banco, lugar.indice)}`,
  );
};

/** Pone los ajustes de un pad en los otros 15 de su banco. */
export const ajustesAlBanco = (lugar: Lugar): void => {
  const pad = padEn($proyecto.get(), lugar);
  if (pad === undefined) return;
  const ajustes = ajustesDe(pad);
  cambiarPads((pads) => ({
    ...pads,
    bancos: pads.bancos.map((lista, b) =>
      b !== lugar.banco ? lista : lista.map((otro) => ({ ...otro, ...ajustes })),
    ),
  }));
  mostrarMensaje(
    `Ajustes de ${nombrePad(lugar.banco, lugar.indice)} en todo el banco ${BANCOS[lugar.banco] ?? ''}`,
  );
};

// --- Recorte dentro del pad ---

/** Cambia el recorte del pad, sin dejar que el inicio pase del fin. */
export const cambiarRecorte = (lugar: Lugar, recorte: RecortePad): void => {
  const inicio = Math.min(1 - RECORTE_MINIMO, Math.max(0, recorte.inicio));
  const fin = Math.max(inicio + RECORTE_MINIMO, Math.min(1, recorte.fin));
  cambiarPad(lugar, (pad) => ({ ...pad, recorte: { inicio, fin } }));
};

/** Sonido cargado en un pad (sin recorte ni reverse), para dibujar su onda. */
export const sonidoDePad = ({ banco, indice }: Lugar): AudioBuffer | undefined =>
  motor?.sonidoDe(clavePad(banco, indice));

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

/** Pico de una pista de la mesa (o del máster), para los medidores. */
export const nivelMezcla = (pista: string | 'master'): number => motor?.nivel(pista) ?? 0;

/** Si el motor de audio (pads y mesa) está listo: hasta entonces no suena nada. */
export const $motorListo = atom(false);

/** Entrada de una pista de la mesa (null = el máster), o null si el motor aún no está. */
export const entradaMezcla = (pista: string | null): AudioNode | null =>
  motor?.entradaMezcla(pista) ?? null;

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
    // El kit sintetizado no pasa por el tempo ni el tono del proyecto
    const buffer = esAudioKit(muestra.audio)
      ? await (sonidoKit(muestra.audio)?.catch(() => null) ?? null)
      : await sonidoDeTramo(muestra.audio, muestra.inicio, muestra.fin);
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
  sinHistorial = true;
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
  sinHistorial = false;
};

// --- Deshacer ---
// Se guardan los pads y los patrones del secuenciador antes de cada cambio. Los cambios
// seguidos (mover un deslizador o un knob de la MPD) cuentan como uno solo, y una pasada
// de grabación del secuenciador, también.

const LIMITE_HISTORIAL = 100;
const AGRUPAR_MS = 700;

export const $historialPads = atom<{ deshacer: number; rehacer: number }>({
  deshacer: 0,
  rehacer: 0,
});

type Instantanea = { pads: ConfiguracionPads; secuenciador: ConfiguracionSecuenciador };

let pilaDeshacer: Instantanea[] = [];
let pilaRehacer: Instantanea[] = [];
let anterior: Instantanea | null = null;
/** Mientras hay un grupo abierto, todos los cambios se deshacen de una vez. */
let grupoAbierto = false;
let apuntadoEnGrupo = false;
let identidadAnterior: string | null = null;
let ultimoApunte = 0;
/** Mientras está activo, los cambios no se apuntan (deshacer, rehacer y vínculos). */
let sinHistorial = false;

const publicarHistorial = (): void =>
  $historialPads.set({ deshacer: pilaDeshacer.length, rehacer: pilaRehacer.length });

/** Abre o cierra un grupo de cambios que se deshacen juntos (una pasada de grabación). */
export const agruparHistorial = (activo: boolean): void => {
  grupoAbierto = activo;
  apuntadoEnGrupo = false;
  ultimoApunte = 0;
};

const apuntarHistorial = (proyecto: Proyecto | null): void => {
  // Otro proyecto: su historial empieza de cero
  const identidad = proyecto === null ? null : `${$idProyecto.get() ?? ''}|${proyecto.creadoEn}`;
  if (identidad !== identidadAnterior) {
    identidadAnterior = identidad;
    anterior =
      proyecto === null ? null : { pads: proyecto.pads, secuenciador: proyecto.secuenciador };
    pilaDeshacer = [];
    pilaRehacer = [];
    publicarHistorial();
    return;
  }
  if (
    proyecto === null ||
    (proyecto.pads === anterior?.pads && proyecto.secuenciador === anterior.secuenciador)
  )
    return;
  const previo = anterior;
  anterior = { pads: proyecto.pads, secuenciador: proyecto.secuenciador };
  if (sinHistorial || previo === null) return;
  const ahora = performance.now();
  const apuntar = grupoAbierto
    ? !apuntadoEnGrupo
    : ahora - ultimoApunte > AGRUPAR_MS || pilaDeshacer.length === 0;
  if (apuntar) {
    pilaDeshacer.push(previo);
    if (pilaDeshacer.length > LIMITE_HISTORIAL) pilaDeshacer.shift();
    apuntadoEnGrupo = true;
  }
  ultimoApunte = ahora;
  pilaRehacer = [];
  publicarHistorial();
};

const restaurar = (desde: Instantanea[], hacia: Instantanea[]): boolean => {
  const proyecto = $proyecto.get();
  const destino = desde.pop();
  if (proyecto === null || destino === undefined) return false;
  hacia.push({ pads: proyecto.pads, secuenciador: proyecto.secuenciador });
  sinHistorial = true;
  cambiarPads(() => destino.pads);
  cambiarSecuenciador(() => destino.secuenciador);
  sinHistorial = false;
  ultimoApunte = 0;
  publicarHistorial();
  return true;
};

export const deshacerPads = (): void => {
  if (!restaurar(pilaDeshacer, pilaRehacer)) mostrarMensaje('No hay nada que deshacer');
};

export const rehacerPads = (): void => {
  if (!restaurar(pilaRehacer, pilaDeshacer)) mostrarMensaje('No hay nada que rehacer');
};

let ultimaConfiguracion: ConfiguracionPads | null = null;
let ultimoBpm = 0;
let ultimosSolos: ReadonlySet<string> | null = null;

const alCambiarProyecto = (proyecto: Proyecto | null): void => {
  if (proyecto === null || motor === null) return;
  const bpm = bpmDe(proyecto);
  const solos = $solosMezcla.get();
  if (proyecto.pads !== ultimaConfiguracion || bpm !== ultimoBpm || solos !== ultimosSolos) {
    ultimaConfiguracion = proyecto.pads;
    ultimoBpm = bpm;
    ultimosSolos = solos;
    motor.configurar(proyecto.pads, bpm, solos);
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
  $motorListo.set(true);
  $proyecto.subscribe(apuntarHistorial);
  $proyecto.subscribe(alCambiarProyecto);
  $solosMezcla.subscribe(() => alCambiarProyecto($proyecto.get()));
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
  /** Tono del golpe (modo teclado), en semitonos. */
  semitonos: number;
  /** Para el Note Repeat: siguiente paso de la rejilla. */
  paso: number;
  /** Voces que ha hecho sonar, para soltarlas al levantar el dedo. */
  voces: number[];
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

// --- Enganches para el secuenciador ---

type Interceptor = (fuente: string, lugar: Lugar, velocidad: number) => boolean;
let interceptor: Interceptor | null = null;
/** Si devuelve true, el golpe no suena: se lo queda quien lo intercepta. */
export const interceptarPads = (nuevo: Interceptor | null): void => {
  interceptor = nuevo;
};

type OyenteGolpe = (
  fuente: string,
  lugar: Lugar,
  velocidad: number,
  momento: number,
  semitonos: number,
) => void;
const oyentesGolpes = new Set<OyenteGolpe>();
/** Avisa de cada golpe que suena (para grabarlo en un patrón). */
export const escucharGolpes = (oyente: OyenteGolpe): void => {
  oyentesGolpes.add(oyente);
};

type OyenteSuelta = (fuente: string, momento: number) => void;
const oyentesSueltas = new Set<OyenteSuelta>();
/** Avisa cuando se suelta un pad (para grabar la duración de la nota). */
export const escucharSueltas = (oyente: OyenteSuelta): void => {
  oyentesSueltas.add(oyente);
};

type Programador = (ahora: number, anticipacion: number) => void;
const programadores = new Set<Programador>();
/** Se llama en cada vuelta del programador, con el reloj del audio. */
export const registrarProgramador = (programador: Programador): void => {
  programadores.add(programador);
};

type OyenteTransporte = (sonando: boolean, momento: number) => void;
const oyentesTransporte = new Set<OyenteTransporte>();
export const escucharTransporte = (oyente: OyenteTransporte): void => {
  oyentesTransporte.add(oyente);
};

/**
 * Golpe programado desde el secuenciador. En "Mientras pulsas" y "Bucle" el pad se suelta
 * al cabo de `duracion` segundos, como una nota de un paso.
 */
export const dispararProgramado = (
  lugar: Lugar,
  velocidad: number,
  cuando: number,
  duracion: number,
  {
    semitonos = 0,
    pan = 0,
    brillo = 1,
  }: { semitonos?: number; pan?: number; brillo?: number } = {},
): void => {
  const pad = padEn($proyecto.get(), lugar);
  if (motor === null || pad === undefined) return;
  const id = motor.disparar({
    ...lugar,
    velocidad,
    cuando,
    variacion: {
      ...(semitonos === 0 ? {} : { semitonos }),
      ...(pan === 0 ? {} : { pan }),
      ...(brillo >= 0.999 ? {} : { brillo }),
    },
  });
  if (id >= 0 && pad.modo !== 'unaVez') motor.soltarVoz(id, cuando + duracion);
};

export const ahoraAudio = (): number => motor?.ahora() ?? obtenerContexto().currentTime;

const disparar = (pulsado: Pulsado, cuando?: number): void => {
  if (motor === null) return;
  const { dieciseisNiveles } = $interpretacion.get();
  const variacion =
    pulsado.nivel === null ? {} : variacion16Niveles(dieciseisNiveles.parametro, pulsado.nivel);
  const semitonos = (variacion.semitonos ?? 0) + pulsado.semitonos;
  const id = motor.disparar({
    ...pulsado.objetivo,
    velocidad: pulsado.velocidad,
    ...(cuando === undefined ? {} : { cuando }),
    variacion: { ...variacion, ...(semitonos === 0 ? {} : { semitonos }) },
  });
  if (id >= 0) pulsado.voces.push(id);
};

/** Golpe en un pad, venga del ratón, del teclado o de la MPD. */
export const pulsarPad = (
  fuente: string,
  { banco, indice }: Lugar,
  velocidad: number,
  semitonos = 0,
): void => {
  const proyecto = $proyecto.get();
  if (proyecto === null || motor === null) return;
  void obtenerContexto();
  // El secuenciador puede quedarse el golpe (modo pasos: los pads son los 16 pasos)
  if (interceptor !== null && interceptor(fuente, { banco, indice }, velocidad)) return;
  $bancoVisible.set(banco);
  if ($eligiendoGrupo.get() && fuente !== 'editor') {
    alternarPadEnGrupo({ banco, indice });
    return;
  }
  // Resampleo armado: empieza a grabar con este golpe
  if ($resampleo.get().tipo === 'armado') empezarCaptura();
  const { fullLevel, dieciseisNiveles, repeat } = $interpretacion.get();
  const con16 = dieciseisNiveles.activo;
  if (!con16 && !$fijarElegido.get()) $padElegido.set({ banco, indice });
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
    semitonos,
    paso: 0,
    voces: [],
  };
  // Si la misma fuente sigue pulsada (no llegó la suelta), se suelta antes
  if (pulsados.has(fuente)) soltarPad(fuente);
  disparar(pulsado);
  for (const oyente of oyentesGolpes)
    oyente(fuente, objetivo, pulsado.velocidad, motor.ahora(), semitonos);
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
  pulsados.delete(fuente);
  // Solo se sueltan las voces de este golpe: otra tecla del mismo pad sigue sonando
  for (const id of pulsado?.voces ?? []) motor?.soltarVoz(id);
  // Se avisa aunque el golpe lo interceptara el secuenciador (modo teclado)
  const momento = motor?.ahora() ?? 0;
  for (const oyente of oyentesSueltas) oyente(fuente, momento);
};

export const pararTodo = (): void => {
  pulsados.clear();
  motor?.pararTodo();
};

// --- Programador: Note Repeat y reloj MIDI ---

const INTERVALO_PROGRAMADOR_MS = 20;
/** Margen al dar Play, para que el primer paso no llegue tarde. */
const RETRASO_ARRANQUE = 0.05;
const ANTICIPACION = 0.1;

const programar = (): void => {
  if (motor === null) return;
  const ahora = motor.ahora();
  if ($interpretacion.get().repeat.activo) {
    for (const [fuente, pulsado] of pulsados) {
      let momento = momentoPaso(pulsado.paso);
      // Si el hilo se ha atascado, no se dispara todo lo atrasado de golpe
      if (momento < ahora - 0.05) {
        pulsado.paso = Math.floor((ahora - origenRejilla) / segundosRepeat()) + 1;
        momento = momentoPaso(pulsado.paso);
      }
      while (momento < ahora + ANTICIPACION) {
        disparar(pulsado, momento);
        // Los golpes del Note Repeat también se graban en el secuenciador
        for (const oyente of oyentesGolpes)
          oyente(fuente, pulsado.objetivo, pulsado.velocidad, momento, pulsado.semitonos);
        pulsado.paso += 1;
        momento = momentoPaso(pulsado.paso);
      }
    }
  }
  programarReloj();
  for (const programador of programadores) programador(ahora, ANTICIPACION);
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

/**
 * Si los faders del banco A ya estaban aprendidos con el asistente (llevaban el Bus 2),
 * pasan a los buses de la mesa sin volver a aprenderlos. Devuelve cuántos ha cambiado.
 */
export const faderesABuses = (): number => {
  let mapa = $mapa.get();
  let cambiados = 0;
  DESTINOS_FADERS_ANTIGUOS.forEach((antiguo, indice) => {
    const asignacion = asignacionDe(mapa, antiguo);
    const nuevo = DESTINOS_FADERS_BUSES[indice];
    if (asignacion === undefined || nuevo === undefined) return;
    mapa = asignar(mapa, asignacion.control, nuevo);
    cambiados += 1;
  });
  if (cambiados > 0) guardarMapa(mapa);
  return cambiados;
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

/** true entre Play y Stop. */
export const $transporteEnMarcha = atom(false);

/**
 * Play: arranca el reloj MIDI (para el Note Repeat de la MPD), la rejilla del repeat y el
 * secuenciador. `retraso` deja sitio a una precuenta.
 */
export const transportePlay = (retraso: number = RETRASO_ARRANQUE): void => {
  origenRejilla = (motor?.ahora() ?? 0) + retraso;
  $transporteEnMarcha.set(true);
  for (const oyente of oyentesTransporte) oyente(true, origenRejilla);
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
  $transporteEnMarcha.set(false);
  for (const oyente of oyentesTransporte) oyente(false, motor?.ahora() ?? 0);
  pararTodo();
  if ($relojActivo.get()) salidaReloj()?.send([0xfc]);
  $relojActivo.set(false);
};

export const alternarReloj = (): void => {
  if ($relojActivo.get()) transporteStop();
  else transportePlay();
};

// --- Botones de la MPD: Play, Stop, Rec y acciones ---
// Cada página decide qué hace Rec (en /pads, resamplear; en /secuenciador, grabar el
// patrón) y las acciones del secuenciador.

type ManejadorBoton = () => void;
let manejadorPlay: ManejadorBoton | null = null;
const manejadoresAccion = new Map<Accion | 'grabar', ManejadorBoton>();

/** Lo que hacen Play y Rec en esta página, y las acciones asignables. */
export const registrarBotones = (botones: {
  play?: ManejadorBoton;
  grabar?: ManejadorBoton;
  acciones?: Partial<Record<Accion, ManejadorBoton>>;
}): void => {
  if (botones.play !== undefined) manejadorPlay = botones.play;
  if (botones.grabar !== undefined) manejadoresAccion.set('grabar', botones.grabar);
  for (const [que, manejador] of Object.entries(botones.acciones ?? {}) as [
    Accion,
    ManejadorBoton,
  ][])
    manejadoresAccion.set(que, manejador);
};

/** Play de la MPD: si ya está en marcha, no vuelve a empezar. */
const pulsarPlay = (): void => {
  if (manejadorPlay !== null) manejadorPlay();
  else if (!$transporteEnMarcha.get()) transportePlay();
};

const ejecutarAccion = (que: Accion | 'grabar'): void => {
  const manejador = manejadoresAccion.get(que);
  if (manejador !== undefined) manejador();
  else if (que === 'grabar') alternarResampleo();
  else if (que === 'deshacer') deshacerPads();
  else if (que === 'rehacer') rehacerPads();
  else mostrarMensaje('Esa acción es del secuenciador: ábrelo en /secuenciador');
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
      cambiarEfectoRanura(destino.ranura, (efecto) => ({
        ...efecto,
        parametros: efecto.parametros.map((actual, indice) =>
          indice === destino.parametro ? valor : actual,
        ),
      }));
      return;
    case 'volumenRanura':
      cambiarVolumenRanura(destino.ranura, desdeFader(valor));
      return;
    case 'volumenPista':
      if ($proyecto.get()?.pads.mezclador.pistas.some((pista) => pista.id === destino.pista))
        cambiarVolumen(destino.pista, desdeFader(valor));
      return;
    case 'activarEfecto':
      boton(() =>
        cambiarEfectoRanura(destino.ranura, (efecto) => ({ ...efecto, activo: !efecto.activo })),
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
        else if (destino.que === 'unPadALaVez') alternarUnPadALaVez();
        else if (destino.que === 'resamplear') alternarResampleo();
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
            case 'bus': {
              // Máster → cada pista de la mesa → máster
              const pistas = [
                null,
                ...($proyecto.get()?.pads.mezclador.pistas.map((pista) => pista.id) ?? []),
              ];
              return { ...pad, pista: ciclar(pistas, pad.pista) };
            }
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
      boton(
        destino.accion === 'play'
          ? pulsarPlay
          : destino.accion === 'stop'
            ? transporteStop
            : () => ejecutarAccion('grabar'),
      );
      return;
    case 'accion':
      boton(() => ejecutarAccion(destino.que));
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
    pulsarPlay();
    return;
  }
  if (mensaje.tipo === 'parada' || (mensaje.tipo === 'mmc' && mensaje.numero === MMC.parar)) {
    transporteStop();
    return;
  }
  // Rec de la MPD en modo MMC: lo que haga Rec en esta página
  if (mensaje.tipo === 'mmc' && esRecMmc(mensaje.numero)) {
    ejecutarAccion('grabar');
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

// --- Resampleo ---
// Graba lo que suena por los pads, con los efectos de los buses y del máster, como un
// audio nuevo que se puede escuchar, descargar o mandar al sampler o al editor.

export type EstadoResampleo =
  | { tipo: 'inactivo' }
  | { tipo: 'preparando' }
  /** Esperando al primer golpe de pad para empezar. */
  | { tipo: 'armado' }
  | { tipo: 'grabando'; segundos: number; pico: number }
  | { tipo: 'listo'; segundos: number; nombre: string };

export const $resampleo = atom<EstadoResampleo>({ tipo: 'inactivo' });
/** Si está activo, la grabación espera al primer golpe de pad (y no graba el silencio). */
export const $resampleoAlTocar = atom(true);
export const $escuchandoResampleo = atom(false);

let captura: Captura | null = null;
let resultado: { sonido: Sonido; wav: Blob } | null = null;
let fuenteEscucha: AudioBufferSourceNode | null = null;
/** Para no actualizar la pantalla con cada bloque de 128 muestras. */
let ultimoAviso = 0;
let picoPendiente = 0;

const AVISO_MS = 80;

const avanzarResampleo = (segundos: number, pico: number): void => {
  picoPendiente = Math.max(picoPendiente, pico);
  const ahora = performance.now();
  if (ahora - ultimoAviso < AVISO_MS) return;
  ultimoAviso = ahora;
  $resampleo.set({ tipo: 'grabando', segundos, pico: picoPendiente });
  picoPendiente = 0;
  if (segundos >= DURACION_MAXIMA_RESAMPLEO) pararResampleo();
};

const empezarCaptura = (): void => {
  if (captura === null) return;
  captura.empezar();
  $resampleo.set({ tipo: 'grabando', segundos: 0, pico: 0 });
};

/** Prepara la grabación: empieza ya o, con "al tocar", en el primer golpe de pad. */
export const grabarResampleo = async (): Promise<void> => {
  const estado = $resampleo.get().tipo;
  if (motor === null || estado === 'grabando' || estado === 'armado' || estado === 'preparando')
    return;
  pararEscuchaResampleo();
  $resampleo.set({ tipo: 'preparando' });
  try {
    captura = await capturarNodo(obtenerContexto(), motor.salida, avanzarResampleo);
  } catch {
    $resampleo.set({ tipo: 'inactivo' });
    mostrarMensaje('El navegador no ha podido preparar la grabación.');
    return;
  }
  if ($resampleoAlTocar.get()) $resampleo.set({ tipo: 'armado' });
  else empezarCaptura();
};

const nombreResampleo = (): string => {
  const proyecto = $proyecto.get();
  const hora = new Date().toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
  return `${proyecto?.nombre ?? 'Pads'} - resampleo ${hora}`;
};

/** Para la grabación y se queda con lo grabado, sin el silencio de los bordes. */
export const pararResampleo = (): void => {
  const estado = $resampleo.get().tipo;
  if (captura === null || (estado !== 'grabando' && estado !== 'armado')) return;
  const grabado = captura.parar();
  captura = null;
  const sonido = estado === 'armado' ? null : recortarSilencios(grabado, $resampleoAlTocar.get());
  if (sonido === null) {
    $resampleo.set({ tipo: 'inactivo' });
    mostrarMensaje(estado === 'armado' ? 'Grabación cancelada' : 'No ha sonado nada: no hay audio');
    return;
  }
  const largo = sonido.canales[0]?.length ?? 0;
  const segundos = largo / sonido.frecuencia;
  resultado = {
    sonido,
    wav: new Blob([codificarWav(sonido, 0, segundos, 0)], { type: 'audio/wav' }),
  };
  $resampleo.set({ tipo: 'listo', segundos, nombre: nombreResampleo() });
};

/** Botón de grabar (o Rec de la MPD): empieza, o para si ya está grabando o armado. */
export const alternarResampleo = (): void => {
  const estado = $resampleo.get().tipo;
  if (estado === 'grabando' || estado === 'armado') pararResampleo();
  else void grabarResampleo();
};

export const pararEscuchaResampleo = (): void => {
  try {
    fuenteEscucha?.stop();
  } catch {
    // Ya estaba parada
  }
  fuenteEscucha = null;
  $escuchandoResampleo.set(false);
};

/** Escucha lo grabado directamente por los altavoces (sin pasar por los efectos). */
export const escucharResampleo = (): void => {
  if (fuenteEscucha !== null) {
    pararEscuchaResampleo();
    return;
  }
  if (resultado === null) return;
  const contexto = obtenerContexto();
  const { sonido } = resultado;
  const buffer = new AudioBuffer({
    length: Math.max(1, sonido.canales[0]?.length ?? 0),
    numberOfChannels: sonido.canales.length,
    sampleRate: sonido.frecuencia,
  });
  sonido.canales.forEach((canal, indice) => buffer.getChannelData(indice).set(canal));
  const fuente = contexto.createBufferSource();
  fuente.buffer = buffer;
  fuente.connect(contexto.destination);
  fuente.onended = () => {
    if (fuenteEscucha === fuente) pararEscuchaResampleo();
  };
  fuente.start();
  fuenteEscucha = fuente;
  $escuchandoResampleo.set(true);
};

export const descargarResampleo = (): void => {
  const estado = $resampleo.get();
  if (resultado === null || estado.tipo !== 'listo') return;
  descargarArchivo(resultado.wav, nombreArchivoSeguro(estado.nombre, 'wav'));
};

/** Manda lo grabado al sampler (proyecto nuevo) o al editor. El proyecto queda guardado. */
export const mandarResampleo = async (destino: 'sampler' | 'editor'): Promise<void> => {
  const estado = $resampleo.get();
  if (resultado === null || estado.tipo !== 'listo') return;
  pararEscuchaResampleo();
  pararTodo();
  try {
    await guardarAhora();
    await traspasar(destino, resultado.wav, estado.nombre);
  } catch {
    mostrarMensaje(`No se ha podido pasar el audio al ${destino}.`);
  }
};

export const descartarResampleo = (): void => {
  pararEscuchaResampleo();
  resultado = null;
  $resampleo.set({ tipo: 'inactivo' });
};
