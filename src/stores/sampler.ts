import { strToU8, zipSync, type Zippable } from 'fflate';
import { atom } from 'nanostores';
import { generarSemilla, limitarSemilla } from '@/lib/aleatorio';
import { escribirJson, leerJson } from '@/lib/almacenamiento';
import {
  DURACION_MINIMA_CORTE,
  MAXIMO_CORTES,
  contarCortesRejilla,
  cortesPorRejilla,
  cortesPorSecciones,
  cortesSorpresa,
  detectarInicio,
  seccionesDesdeFiltros,
  trocearCorte,
  type Division,
} from '@/lib/audio/cortesAutomaticos';
import { codificarWav, nombreArchivoSeguro } from '@/lib/audio/exportarWav';
import {
  decodificarAudio,
  detener,
  muestrasDe,
  obtenerDecodificado,
  olvidarDecodificados,
  reproducirTramo,
} from '@/lib/audio/motor';
import { detectarPulsos } from '@/lib/audio/pulsos';
import {
  entradaEn,
  mapaTiempos,
  procesarTramo,
  salidaEn,
  semitonosEfectivos,
  transformacionActiva,
} from '@/lib/audio/transformar';
import {
  ajustarARejilla,
  crearRejilla,
  duracionResolucionEn,
  pulsoMasCercano,
  type Rejilla,
  type ResolucionIman,
} from '@/lib/audio/rejilla';
import {
  eliminarProyecto,
  guardarAudio,
  guardarProyecto,
  leerProyecto,
  listarProyectos,
  pedirPersistencia,
  renombrarProyectoGuardado,
  type ResumenProyecto,
} from '@/lib/proyecto/almacen';
import {
  descargarArchivo,
  elegirArchivoGuardar,
  esCancelacion,
  escribirEnArchivo,
  puedeElegirArchivo,
} from '@/lib/proyecto/archivo';
import { desempaquetarProyecto, empaquetarProyecto } from '@/lib/proyecto/empaquetar';
import { validarProyecto } from '@/lib/proyecto/validar';
import {
  BPM_SAMPLER_MAXIMO,
  BPM_SAMPLER_MINIMO,
  CARPETA_AUDIO,
  EXTENSION_PROYECTO,
  TIPO_MIME_PROYECTO,
  crearProyecto,
  extensionAudio,
  type AudioProyecto,
  type Corte,
  type ModoRejilla,
  type Proyecto,
  type Recorte,
  type Transformacion,
  BPM_SAMPLER_MAXIMO as BPM_DESTINO_MAXIMO,
  BPM_SAMPLER_MINIMO as BPM_DESTINO_MINIMO,
  SEMITONOS_MAXIMOS,
  TRANSFORMACION_NEUTRA,
  LARGO_NOTAS_PROYECTO,
  type InstrumentoProyecto,
} from '@/lib/proyecto/formato';
import { padsConKit } from '@/lib/secuenciador/kit';
import {
  BANCOS,
  PADS_POR_BANCO,
  RECORTE_COMPLETO,
  nombrePad,
  type ConfiguracionPads,
} from '@/lib/pads/formato';
import type { ConfiguracionSecuenciador } from '@/lib/secuenciador/formato';
import type { Tonalidad } from '@/lib/musica/teoria';
import { mostrarMensaje } from '@/stores/interfaz';
import { registrarReceptor, traspasar } from '@/stores/traspasos';

// Estado del sampler compartido entre sus islas.

/** Proyecto abierto. null = ninguno todavía. */
export const $proyecto = atom<Proyecto | null>(null);

/** Id del proyecto abierto en el almacén del navegador. null = sin guardar todavía. */
export const $idProyecto = atom<string | null>(null);

/** Proyectos guardados en el navegador, del más reciente al más antiguo. */
export const $proyectos = atom<readonly ResumenProyecto[]>([]);

/** Nombre del .diggin en el que se guardó el proyecto abierto durante esta sesión. */
export const $archivoDiggin = atom<string | null>(null);

/** Archivos de audio originales (sin decodificar), por id de audio. */
export const $archivos = atom<ReadonlyMap<string, Blob>>(new Map());

export type EstadoCarga =
  { tipo: 'inactivo' } | { tipo: 'cargando'; texto: string } | { tipo: 'error'; texto: string };

export const $estadoCarga = atom<EstadoCarga>({ tipo: 'inactivo' });

export const $corteSeleccionado = atom<string | null>(null);

/**
 * Cortes marcados para exportarlos o borrarlos juntos. Es distinto del corte elegido
 * (el que se escucha y se edita) y no se guarda en el proyecto: dura lo que la sesión.
 */
export const $cortesMarcados = atom<ReadonlySet<string>>(new Set());

export type Iman = { activo: boolean; resolucion: ResolucionIman };
export const $iman = atom<Iman>({ activo: true, resolucion: 'pulso' });

/** Con el bucle activado, al elegir un corte suena en bucle al momento. */
export const $bucle = atom(false);

/** Corte que está sonando en el motor (no en la forma de onda). null = ninguno. */
export const $corteSonando = atom<string | null>(null);

/** Semilla de la última sorpresa, para poder repetirla. */
export const $ultimaSemilla = atom<number | null>(null);

/**
 * Cómo se generaron los cortes. Mientras no se editen a mano, al cambiar el BPM
 * o el desfase se vuelven a calcular solos. null = hay cortes editados a mano.
 */
export type ModoCortes = { tipo: 'secciones' } | { tipo: 'rejilla'; division: Division };
export const $modoCortes = atom<ModoCortes | null>(null);

// --- Deshacer ---

/** Rejilla del audio principal: lo que hay que recuperar al deshacer un cambio en ella. */
type EstadoRejilla = Pick<AudioProyecto, 'desfaseInicio' | 'pulsos' | 'rejilla' | 'recorte'> & {
  bpm: number;
};

/** Lo que recupera "deshacer": los cortes, cómo se generaron y la rejilla. */
type EstadoCortes = { cortes: Corte[]; modo: ModoCortes | null; rejilla: EstadoRejilla | null };

const LIMITE_DESHACER = 30;

/** Estados anteriores de los cortes, del más antiguo al más reciente. */
export const $pilaDeshacer = atom<readonly EstadoCortes[]>([]);

const guardarParaDeshacer = (): void => {
  const proyecto = $proyecto.get();
  if (proyecto === null) return;
  $pilaDeshacer.set(
    [
      ...$pilaDeshacer.get(),
      { cortes: proyecto.cortes, modo: $modoCortes.get(), rejilla: estadoRejilla(proyecto) },
    ].slice(-LIMITE_DESHACER),
  );
};

const crearId = (): string => crypto.randomUUID();

const estadoRejilla = (proyecto: Proyecto): EstadoRejilla | null => {
  const audio = audioPrincipal(proyecto);
  return audio === undefined
    ? null
    : {
        desfaseInicio: audio.desfaseInicio,
        pulsos: audio.pulsos,
        rejilla: audio.rejilla,
        recorte: audio.recorte,
        bpm: proyecto.tempo.bpm,
      };
};

/** Cambia la rejilla del audio principal (y el BPM) sin tocar los cortes. */
const ponerRejilla = (cambio: Partial<EstadoRejilla>): void => {
  modificarProyecto((proyecto) => {
    const [audio, ...resto] = proyecto.audios;
    if (audio === undefined) return proyecto;
    const { bpm, ...delAudio } = cambio;
    return {
      ...proyecto,
      tempo: bpm === undefined ? proyecto.tempo : { ...proyecto.tempo, bpm },
      audios: [{ ...audio, ...delAudio }, ...resto],
    };
  });
};

/** Aplica un cambio al proyecto abierto y actualiza la fecha de modificación. */
const modificarProyecto = (cambio: (proyecto: Proyecto) => Proyecto): void => {
  const proyecto = $proyecto.get();
  if (proyecto === null) return;
  $proyecto.set({ ...cambio(proyecto), modificadoEn: new Date().toISOString() });
};

/** Sustituye los cortes. Si el seleccionado ya no existe, se deselecciona. */
const ponerCortes = (cortes: Corte[], modo: ModoCortes | null): void => {
  modificarProyecto((proyecto) => ({ ...proyecto, cortes }));
  $modoCortes.set(modo);
  const seleccionado = $corteSeleccionado.get();
  if (seleccionado !== null && !cortes.some((corte) => corte.id === seleccionado)) {
    $corteSeleccionado.set(null);
  }
  // Los marcados que ya no existen se olvidan
  const marcados = $cortesMarcados.get();
  if (marcados.size > 0) {
    const ids = new Set(cortes.map((corte) => corte.id));
    const quedan = [...marcados].filter((id) => ids.has(id));
    if (quedan.length !== marcados.size) $cortesMarcados.set(new Set(quedan));
  }
};

/** Cambio hecho a mano: se puede deshacer y los cortes dejan de recalcularse solos. */
const cambiarCortesAMano = (cambio: (cortes: Corte[]) => Corte[]): void => {
  const proyecto = $proyecto.get();
  if (proyecto === null) return;
  guardarParaDeshacer();
  ponerCortes(cambio(proyecto.cortes), null);
};

export const deshacer = (): void => {
  const pila = $pilaDeshacer.get();
  const anterior = pila.at(-1);
  if (anterior === undefined) return;
  $pilaDeshacer.set(pila.slice(0, -1));
  detenerCorte();
  if (anterior.rejilla !== null) ponerRejilla(anterior.rejilla);
  ponerCortes(anterior.cortes, anterior.modo);
  mostrarMensaje('Deshecho');
};

/** Audio principal del proyecto. En la fase 1 hay como mucho uno. */
export const audioPrincipal = (proyecto: Proyecto | null): AudioProyecto | undefined =>
  proyecto?.audios[0];

/** Rejilla del audio principal: la que sigue la música o la de tempo fijo. */
export const rejillaDe = (proyecto: Proyecto | null): Rejilla | null => {
  const audio = audioPrincipal(proyecto);
  return proyecto === null || audio === undefined ? null : crearRejilla(proyecto.tempo, audio);
};

/** Parte útil del audio: el recorte, o el audio entero. */
export const zonaDe = (audio: AudioProyecto): Recorte =>
  audio.recorte ?? { inicio: 0, fin: audio.duracionSegundos };

const parametrosCortes = (proyecto: Proyecto, audio: AudioProyecto) => ({
  secciones: proyecto.diggin === null ? null : seccionesDesdeFiltros(proyecto.diggin.filtros),
  rejilla: crearRejilla(proyecto.tempo, audio),
  // Los cortes automáticos solo salen dentro del recorte
  duracionAudio: zonaDe(audio).fin,
  inicioZona: zonaDe(audio).inicio,
  idAudio: audio.id,
  crearId,
});

/**
 * Genera los cortes automáticos y sustituye los que hubiera. Si saldrían demasiados
 * (un archivo largo cortado a semicorcheas), avisa y no cambia nada.
 */
export const generarCortes = (modo: ModoCortes, recordar = true): boolean => {
  const proyecto = $proyecto.get();
  const audio = audioPrincipal(proyecto);
  if (proyecto === null || audio === undefined) return false;
  if (modo.tipo === 'rejilla') {
    const cuantos = contarCortesRejilla(
      modo.division,
      crearRejilla(proyecto.tempo, audio),
      zonaDe(audio).fin,
      zonaDe(audio).inicio,
    );
    if (cuantos > MAXIMO_CORTES) {
      mostrarMensaje(
        `Saldrían ${cuantos.toLocaleString('es-ES')} cortes (máximo ${MAXIMO_CORTES}). Elige un corte y trocéalo.`,
      );
      return false;
    }
  }
  if (recordar) guardarParaDeshacer();
  const parametros = parametrosCortes(proyecto, audio);
  ponerCortes(
    modo.tipo === 'secciones'
      ? cortesPorSecciones(parametros)
      : cortesPorRejilla(parametros, modo.division),
    modo,
  );
  return true;
};

/** Si los cortes siguen siendo automáticos, los recalcula con el tempo y el desfase actuales. */
const recalcularSiAutomaticos = (): void => {
  const modo = $modoCortes.get();
  // No se guarda para deshacer: si no, cada flecha del BPM llenaría la pila
  if (modo !== null) generarCortes(modo, false);
};

/**
 * Sustituye los cortes por otros al azar. Sin semilla, se genera una nueva;
 * con la misma semilla, salen los mismos cortes.
 */
export const sorprender = (cantidad: number, semilla?: number): void => {
  const proyecto = $proyecto.get();
  const audio = audioPrincipal(proyecto);
  if (proyecto === null || audio === undefined) return;
  const semillaUsada = semilla === undefined ? generarSemilla() : limitarSemilla(semilla);
  guardarParaDeshacer();
  detenerCorte();
  ponerCortes(
    cortesSorpresa({ ...parametrosCortes(proyecto, audio), semilla: semillaUsada, cantidad }),
    null,
  );
  $ultimaSemilla.set(semillaUsada);
};

// --- Proyecto ---

const reiniciarEdicion = (): void => {
  detenerCorte();
  $modoCortes.set(null);
  $corteSeleccionado.set(null);
  $cortesMarcados.set(new Set());
  $pilaDeshacer.set([]);
};

// --- Guardado automático en el navegador ---

/** Último proyecto abierto, para volver a él al entrar o recargar. */
const CLAVE_PROYECTO_ACTUAL = 'diggin:v2:sampler:actual';
/** Espera tras el último cambio antes de guardar, para no escribir con cada flecha. */
const ESPERA_GUARDADO_MS = 300;

let guardadoPendiente: ReturnType<typeof setTimeout> | null = null;
/** Cuenta los cambios y el último que IndexedDB confirmó: si difieren, hay algo sin guardar. */
let versionCambios = 0;
let versionGuardada = 0;
let avisoErrorMostrado = false;

export const refrescarProyectos = async (): Promise<void> => {
  try {
    $proyectos.set(await listarProyectos());
  } catch {
    $proyectos.set([]);
  }
};

/** Guarda ya el proyecto abierto (con o sin audio). */
export const guardarAhora = async (): Promise<void> => {
  if (guardadoPendiente !== null) clearTimeout(guardadoPendiente);
  guardadoPendiente = null;
  const id = $idProyecto.get();
  const proyecto = $proyecto.get();
  if (id === null || proyecto === null) return;
  const version = versionCambios;
  try {
    await guardarProyecto(id, proyecto);
    versionGuardada = Math.max(versionGuardada, version);
    avisoErrorMostrado = false;
    await refrescarProyectos();
  } catch {
    // Se avisa una vez; si vuelve a funcionar, se avisará del siguiente fallo
    if (!avisoErrorMostrado) {
      mostrarMensaje(
        'No se ha podido guardar el proyecto en el navegador. Revisa el espacio libre.',
      );
      avisoErrorMostrado = true;
    }
  }
};

const programarGuardado = (): void => {
  versionCambios += 1;
  if (guardadoPendiente !== null) clearTimeout(guardadoPendiente);
  guardadoPendiente = setTimeout(() => void guardarAhora(), ESPERA_GUARDADO_MS);
};

/**
 * Copia de emergencia al salir de la página. IndexedDB es asíncrono y el navegador puede
 * cortar la escritura al recargar o cerrar; localStorage escribe al momento. El proyecto
 * sin audio ocupa poco (el audio ya se guardó al cargarlo).
 */
const CLAVE_COPIA_SALIDA = 'diggin:v2:sampler:copia-salida';

const guardarCopiaSalida = (): void => {
  const id = $idProyecto.get();
  const proyecto = $proyecto.get();
  const sinGuardar = versionCambios !== versionGuardada;
  if (!sinGuardar || id === null || proyecto === null) return;
  escribirJson(CLAVE_COPIA_SALIDA, { id, proyecto });
};

/** Si quedó una copia de emergencia más reciente que lo guardado, la pasa a IndexedDB. */
const recuperarCopiaSalida = async (): Promise<void> => {
  const copia = leerJson(CLAVE_COPIA_SALIDA);
  escribirJson(CLAVE_COPIA_SALIDA, null);
  if (typeof copia !== 'object' || copia === null) return;
  const { id, proyecto } = copia as { id?: unknown; proyecto?: unknown };
  if (typeof id !== 'string') return;
  const validado = validarProyecto(proyecto);
  const guardado = $proyectos.get().find((resumen) => resumen.id === id);
  if (!validado.valido || guardado === undefined) return;
  if (validado.proyecto.modificadoEn <= guardado.modificadoEn) return;
  try {
    await guardarProyecto(id, validado.proyecto);
    await refrescarProyectos();
  } catch {
    // Si no se puede, queda lo último que se guardó en IndexedDB
  }
};

if (typeof window !== 'undefined') {
  $proyecto.listen(programarGuardado);
  // Lo que llega del editor o de un resampleo pasa a ser el audio del sampler del proyecto
  registrarReceptor('sampler', (archivo, nombre) =>
    cargarAudio(new File([archivo], `${nombre}.wav`, { type: 'audio/wav' })),
  );
  // Al cerrar o cambiar de página: copia al momento y, por si da tiempo, guardado normal
  window.addEventListener('pagehide', () => {
    guardarCopiaSalida();
    void guardarAhora();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return;
    guardarCopiaSalida();
    void guardarAhora();
  });
}

const recordarActual = (id: string | null): void => escribirJson(CLAVE_PROYECTO_ACTUAL, id);

/** Abre un proyecto guardado: lee sus audios, los decodifica y lo deja listo. */
export const abrirProyecto = async (id: string): Promise<boolean> => {
  await guardarAhora();
  detenerCorte();
  $estadoCarga.set({ tipo: 'cargando', texto: 'Abriendo el proyecto…' });
  try {
    const guardado = await leerProyecto(id);
    if (guardado === null) {
      $estadoCarga.set({ tipo: 'inactivo' });
      mostrarMensaje('No se ha podido abrir el proyecto: no existe o está dañado.');
      return false;
    }
    for (const [idAudio, archivo] of guardado.archivos) await decodificarAudio(idAudio, archivo);
    olvidarDecodificados(new Set(guardado.archivos.keys()));
    $idProyecto.set(id);
    $archivoDiggin.set(manejadores.get(id)?.name ?? null);
    $archivos.set(guardado.archivos);
    $proyecto.set(guardado.proyecto);
    reiniciarEdicion();
    recordarActual(id);
    $estadoCarga.set({ tipo: 'inactivo' });
    if (guardado.avisos.length > 0) mostrarMensaje(guardado.avisos.join(' '));
    return true;
  } catch {
    $estadoCarga.set({
      tipo: 'error',
      texto: 'No se ha podido abrir el proyecto guardado en el navegador.',
    });
    return false;
  }
};

/** Descarga como .diggin un proyecto guardado en el navegador, sin abrirlo. */
export const exportarProyectoGuardado = async (id: string): Promise<void> => {
  try {
    await guardarAhora();
    const guardado = await leerProyecto(id);
    if (guardado === null) {
      mostrarMensaje('No se ha podido leer el proyecto.');
      return;
    }
    const bytes = new Map<string, Uint8Array>();
    for (const [idAudio, archivo] of guardado.archivos) {
      bytes.set(idAudio, new Uint8Array(await archivo.arrayBuffer()));
    }
    const zip = empaquetarProyecto(guardado.proyecto, bytes);
    const nombre = nombreArchivoSeguro(guardado.proyecto.nombre, EXTENSION_PROYECTO.slice(1));
    descargarArchivo(
      new Blob([zip as Uint8Array<ArrayBuffer>], { type: TIPO_MIME_PROYECTO }),
      nombre,
    );
    mostrarMensaje(`Descargado "${nombre}"`);
  } catch {
    mostrarMensaje('No se ha podido exportar el proyecto.');
  }
};

/** Lo que pide el formulario de proyecto nuevo de la bienvenida. */
export type DatosProyectoNuevo = {
  nombre: string;
  bpm: number;
  pulsosPorCompas: number;
  tonalidad: Tonalidad;
  /** La plantilla de grupos por colores, o la mesa vacía. */
  plantillaMezcla: boolean;
  /** El kit 808/909 en el grupo A. */
  kit: boolean;
  notas: string;
  instrumentos: InstrumentoProyecto[];
};

/** Crea un proyecto vacío (sin audio), lo deja abierto y guardado, y devuelve su id. */
export const crearProyectoNuevo = async (datos: DatosProyectoNuevo): Promise<string> => {
  await guardarAhora();
  detenerCorte();
  const base = crearProyecto(
    datos.nombre.trim().slice(0, LARGO_NOMBRE_PROYECTO) || 'Proyecto sin nombre',
  );
  const proyecto: Proyecto = {
    ...base,
    notas: datos.notas.slice(0, LARGO_NOTAS_PROYECTO),
    instrumentos: datos.instrumentos,
    tempo: { bpm: datos.bpm, pulsosPorCompas: datos.pulsosPorCompas },
    tonalidad: datos.tonalidad,
    // El tempo del proyecto: el sampler puede detectar otro en su audio sin cambiarlo
    secuenciador: { ...base.secuenciador, bpm: datos.bpm },
    pads: {
      ...base.pads,
      bancos: base.pads.bancos.map((lista, banco) =>
        banco === 0 && datos.kit ? padsConKit(lista) : lista,
      ),
      mezclador: datos.plantillaMezcla
        ? base.pads.mezclador
        : { pistas: [], master: base.pads.mezclador.master },
    },
  };
  const id = crearId();
  $idProyecto.set(id);
  $archivoDiggin.set(null);
  $archivos.set(new Map());
  $proyecto.set(proyecto);
  reiniciarEdicion();
  recordarActual(id);
  await guardarAhora();
  return id;
};

/**
 * Al entrar en el estudio: abre el proyecto de la dirección (?proyecto=) o el último que
 * se abrió. false si no hay ninguno (entonces se vuelve a la bienvenida).
 */
let arranque: Promise<boolean> | null = null;
export const arrancarEstudio = (): Promise<boolean> => (arranque ??= arrancarUnaVez());

const arrancarUnaVez = async (): Promise<boolean> => {
  await refrescarProyectos();
  await recuperarCopiaSalida();
  const pedido = new URLSearchParams(window.location.search).get('proyecto');
  const actual = pedido ?? leerJson(CLAVE_PROYECTO_ACTUAL);
  if (typeof actual !== 'string' || !$proyectos.get().some((resumen) => resumen.id === actual))
    return false;
  if ($idProyecto.get() === actual && $proyecto.get() !== null) return true;
  return abrirProyecto(actual);
};

/** El proyecto que se abrirá al entrar en el estudio. */
export const elegirProyectoParaEstudio = (id: string): void => recordarActual(id);

/** Cierra el proyecto abierto (queda guardado) y vuelve a la zona de carga. */
export const nuevoProyecto = async (): Promise<void> => {
  await guardarAhora();
  detenerCorte();
  $idProyecto.set(null);
  $archivoDiggin.set(null);
  $proyecto.set(null);
  $archivos.set(new Map());
  reiniciarEdicion();
  recordarActual(null);
  $estadoCarga.set({ tipo: 'inactivo' });
};

/** Borra para siempre un proyecto guardado. Si es el abierto, se cierra. */
/** Longitud máxima del nombre de un proyecto. */
export const LARGO_NOMBRE_PROYECTO = 80;

/**
 * Renombra un proyecto, esté abierto o no. Un nombre vacío no se acepta: se queda el
 * anterior. No entra en "deshacer", que es solo para los cortes y la rejilla.
 */
export const renombrarProyecto = async (id: string, nombre: string): Promise<void> => {
  const limpio = nombre.trim().slice(0, LARGO_NOMBRE_PROYECTO);
  if (limpio.length === 0) return;
  if ($idProyecto.get() === id) {
    // El abierto se guarda como cualquier otro cambio (y la lista se refresca al guardar)
    if ($proyecto.get()?.nombre !== limpio) {
      modificarProyecto((proyecto) => ({ ...proyecto, nombre: limpio }));
    }
    return;
  }
  try {
    await renombrarProyectoGuardado(id, limpio);
    await refrescarProyectos();
  } catch {
    mostrarMensaje('No se ha podido cambiar el nombre del proyecto.');
  }
};

export const borrarProyecto = async (id: string): Promise<void> => {
  if ($idProyecto.get() === id) {
    if (guardadoPendiente !== null) clearTimeout(guardadoPendiente);
    guardadoPendiente = null;
    await nuevoProyecto();
  }
  try {
    await eliminarProyecto(id);
    mostrarMensaje('Proyecto eliminado');
  } catch {
    mostrarMensaje('No se ha podido eliminar el proyecto.');
  }
  await refrescarProyectos();
};

/** El sampler arranca con el estudio: abre el proyecto una sola vez. */
export const arrancarSampler = async (): Promise<void> => {
  await arrancarEstudio();
};

const EXTENSIONES_AUDIO = /\.(mp3|wav|wave|m4a|mp4|aac|ogg|oga|opus|webm|flac|aif|aiff)$/i;

export const esArchivoAudio = (archivo: File): boolean =>
  archivo.type.startsWith('audio/') || EXTENSIONES_AUDIO.test(archivo.name);

const nombreSinExtension = (nombre: string): string => nombre.replace(/\.[^.]+$/, '');

/**
 * Carga un audio. Si el proyecto abierto espera su audio (viene del historial), lo recibe;
 * si no, se crea un proyecto nuevo y el anterior queda guardado. El audio se guarda en el
 * navegador. Detecta el desfase de inicio y, si el proyecto viene de un prompt, corta por
 * secciones.
 */
export const cargarAudio = async (archivo: File): Promise<void> => {
  if (!esArchivoAudio(archivo)) {
    $estadoCarga.set({ tipo: 'error', texto: `"${archivo.name}" no parece un archivo de audio.` });
    return;
  }
  detenerCorte();
  $estadoCarga.set({ tipo: 'cargando', texto: `Decodificando "${archivo.name}"…` });

  const id = crearId();
  let duracionSegundos: number;
  let desfaseInicio: number;
  try {
    const buffer = await decodificarAudio(id, archivo);
    duracionSegundos = buffer.duration;
    desfaseInicio = detectarInicio(muestrasDe(buffer));
  } catch {
    $estadoCarga.set({
      tipo: 'error',
      texto: `El navegador no ha podido decodificar "${archivo.name}". Prueba con MP3 o WAV.`,
    });
    return;
  }

  const audio: AudioProyecto = {
    id,
    archivo: `${CARPETA_AUDIO}${id}.${extensionAudio(archivo.type, archivo.name)}`,
    tipo: archivo.type,
    nombreOriginal: archivo.name,
    origen: ($proyecto.get()?.diggin ?? null) === null ? 'importado' : 'gemini',
    duracionSegundos,
    desfaseInicio,
    pulsos: null,
    rejilla: 'fija',
    recorte: null,
  };

  // Con un proyecto abierto, el audio pasa a ser el del sampler de ese proyecto. Si ya
  // tenía otro, sus cortes se van, pero los pads que lo usan lo conservan (y su audio)
  await guardarAhora();
  const actual = $proyecto.get();
  const base = actual ?? crearProyecto(nombreSinExtension(archivo.name));
  const idProyecto = $idProyecto.get() ?? crearId();
  try {
    await guardarAudio(id, archivo);
    void pedirPersistencia();
  } catch {
    mostrarMensaje('No se ha podido guardar el audio en el navegador: si recargas, se perderá.');
  }
  const enPads = new Set(
    base.pads.bancos.flatMap((lista) =>
      lista.flatMap((pad) => (pad.muestra === null ? [] : [pad.muestra.audio])),
    ),
  );
  const conservados = base.audios.filter((viejo) => enPads.has(viejo.id));
  const archivosConservados = [...$archivos.get()].filter(([idAudio]) => enPads.has(idAudio));
  if (actual === null) {
    $idProyecto.set(idProyecto);
    $archivoDiggin.set(null);
    recordarActual(idProyecto);
  }
  $proyecto.set({
    ...base,
    audios: [audio, ...conservados],
    cortes: [],
    modificadoEn: new Date().toISOString(),
  });
  $archivos.set(new Map([[id, archivo], ...archivosConservados]));
  olvidarDecodificados(new Set([id, ...archivosConservados.map(([idAudio]) => idAudio)]));
  $estadoCarga.set({ tipo: 'inactivo' });
  reiniciarEdicion();

  await analizarRitmo(false);
  if (base.diggin !== null) generarCortes({ tipo: 'secciones' }, false);
};

// --- Archivos .diggin ---

/**
 * Archivo elegido al guardar cada proyecto, para que ⌘S vuelva a escribir en él sin
 * preguntar. Solo con el selector de Chrome y Edge, y solo mientras la página está abierta.
 */
const manejadores = new Map<string, FileSystemFileHandle>();

/**
 * Guarda el proyecto abierto como .diggin (un ZIP con proyecto.json y los audios).
 * La primera vez pregunta dónde; después, ⌘S escribe en el mismo archivo. Con
 * `comoNuevo` vuelve a preguntar. Sin selector (Safari, Firefox), se descarga.
 */
export const guardarDiggin = async (comoNuevo = false): Promise<void> => {
  const id = $idProyecto.get();
  const proyecto = $proyecto.get();
  if (id === null || proyecto === null) return;
  const nombreSugerido = nombreArchivoSeguro(proyecto.nombre, EXTENSION_PROYECTO.slice(1));

  // Con el selector, se pregunta antes de empaquetar: el navegador exige que la
  // pregunta salga justo después de la pulsación del usuario
  let manejador = comoNuevo ? undefined : manejadores.get(id);
  if (manejador === undefined && puedeElegirArchivo()) {
    try {
      manejador = await elegirArchivoGuardar(
        nombreSugerido,
        "Proyecto de Diggin'",
        TIPO_MIME_PROYECTO,
        EXTENSION_PROYECTO,
      );
    } catch (error) {
      if (!esCancelacion(error)) mostrarMensaje('No se ha podido elegir dónde guardar.');
      return;
    }
  }

  try {
    const bytes = new Map<string, Uint8Array>();
    for (const [idAudio, archivo] of $archivos.get()) {
      bytes.set(idAudio, new Uint8Array(await archivo.arrayBuffer()));
    }
    const zip = empaquetarProyecto(proyecto, bytes);
    const datos = new Blob([zip as Uint8Array<ArrayBuffer>], { type: TIPO_MIME_PROYECTO });
    if (manejador === undefined) {
      descargarArchivo(datos, nombreSugerido);
      mostrarMensaje(`Descargado "${nombreSugerido}"`);
      return;
    }
    await escribirEnArchivo(manejador, datos);
    manejadores.set(id, manejador);
    $archivoDiggin.set(manejador.name);
    mostrarMensaje(`Guardado en "${manejador.name}"`);
  } catch {
    mostrarMensaje('No se ha podido guardar el archivo .diggin.');
  }
};

export const esArchivoDiggin = (archivo: File): boolean =>
  archivo.name.toLowerCase().endsWith(EXTENSION_PROYECTO);

/**
 * Abre un .diggin como proyecto nuevo de la lista. Los audios reciben ids nuevos: así,
 * abrir dos veces el mismo archivo da dos proyectos que no comparten audio, y eliminar
 * uno no rompe el otro.
 */
export const abrirDiggin = async (archivo: File): Promise<void> => {
  await guardarAhora();
  detenerCorte();
  $estadoCarga.set({ tipo: 'cargando', texto: `Abriendo "${archivo.name}"…` });
  const resultado = desempaquetarProyecto(new Uint8Array(await archivo.arrayBuffer()));
  if (!resultado.valido) {
    $estadoCarga.set({ tipo: 'error', texto: resultado.error });
    return;
  }
  const idsNuevos = new Map(resultado.proyecto.audios.map((audio) => [audio.id, crearId()]));
  const nuevoIdDe = (idViejo: string): string => idsNuevos.get(idViejo) ?? idViejo;
  const proyecto: Proyecto = {
    ...resultado.proyecto,
    // Recién abierto: sale el primero en Mis proyectos
    modificadoEn: new Date().toISOString(),
    audios: resultado.proyecto.audios.map((audio) => {
      const id = nuevoIdDe(audio.id);
      return {
        ...audio,
        id,
        archivo: `${CARPETA_AUDIO}${id}.${extensionAudio(audio.tipo, audio.nombreOriginal)}`,
      };
    }),
    cortes: resultado.proyecto.cortes.map((corte) => ({ ...corte, audio: nuevoIdDe(corte.audio) })),
    // Los pads guardan el audio de su muestra: también cambia de id
    pads: {
      ...resultado.proyecto.pads,
      bancos: resultado.proyecto.pads.bancos.map((lista) =>
        lista.map((pad) =>
          pad.muestra === null
            ? pad
            : { ...pad, muestra: { ...pad.muestra, audio: nuevoIdDe(pad.muestra.audio) } },
        ),
      ),
    },
  };

  const archivos = new Map<string, Blob>();
  try {
    for (const audio of resultado.proyecto.audios) {
      const datos = resultado.archivos.get(audio.id);
      if (datos === undefined) continue;
      const id = nuevoIdDe(audio.id);
      const blob = new Blob([datos as Uint8Array<ArrayBuffer>], { type: audio.tipo });
      await decodificarAudio(id, blob);
      archivos.set(id, blob);
    }
  } catch {
    $estadoCarga.set({
      tipo: 'error',
      texto: 'El navegador no ha podido decodificar el audio del proyecto.',
    });
    return;
  }

  try {
    for (const [id, blob] of archivos) await guardarAudio(id, blob);
    void pedirPersistencia();
  } catch {
    mostrarMensaje('No se ha podido guardar el proyecto en el navegador: si recargas, se perderá.');
  }

  const idProyecto = crearId();
  olvidarDecodificados(new Set(archivos.keys()));
  $idProyecto.set(idProyecto);
  $archivoDiggin.set(null);
  recordarActual(idProyecto);
  $archivos.set(archivos);
  $proyecto.set(proyecto);
  reiniciarEdicion();
  $estadoCarga.set({ tipo: 'inactivo' });
  mostrarMensaje(
    resultado.avisos.length > 0 ? resultado.avisos.join(' ') : `Abierto "${archivo.name}"`,
  );
};

/** Abre lo que se suelte o elija: un proyecto .diggin o un audio. */
export const abrirArchivo = (archivo: File): Promise<void> =>
  esArchivoDiggin(archivo) ? abrirDiggin(archivo) : cargarAudio(archivo);

// --- Tempo, desfase e imán ---

// --- Rejilla: pulsos, tempo e inicio ---

/** Cambios de rejilla seguidos (flechas, arrastres) que cuentan como un solo paso de deshacer. */
const AGRUPAR_DESHACER_MS = 1500;
let ultimoCambioRejilla = 0;

const guardarRejillaParaDeshacer = (): void => {
  const ahora = Date.now();
  if (ahora - ultimoCambioRejilla > AGRUPAR_DESHACER_MS) guardarParaDeshacer();
  ultimoCambioRejilla = ahora;
};

/** El pulso más cercano a un tiempo, si la rejilla sigue la música. */
const pegarAPulso = (audio: AudioProyecto, segundos: number): number => {
  if (audio.rejilla !== 'musica' || audio.pulsos === null || audio.pulsos.length === 0) {
    return segundos;
  }
  return audio.pulsos[pulsoMasCercano(audio.pulsos, segundos)] ?? segundos;
};

/**
 * Busca los pulsos de la música y activa la rejilla que los sigue. El compás 1 se pone
 * en el primer pulso que suena. Si no se encuentra un pulso claro, se queda la rejilla fija.
 */
export const analizarRitmo = async (recordar = true): Promise<boolean> => {
  const proyecto = $proyecto.get();
  const audio = audioPrincipal(proyecto);
  const buffer = audio === undefined ? undefined : obtenerDecodificado(audio.id);
  if (proyecto === null || audio === undefined || buffer === undefined) return false;
  $estadoCarga.set({ tipo: 'cargando', texto: 'Buscando el pulso de la música…' });
  // Deja que se pinte el aviso antes del cálculo, que ocupa el navegador un momento
  await new Promise((resolver) => setTimeout(resolver, 30));
  const canales = Array.from({ length: buffer.numberOfChannels }, (_, canal) =>
    buffer.getChannelData(canal),
  );
  const resultado = detectarPulsos(
    canales,
    buffer.sampleRate,
    proyecto.diggin?.filtros.bpm ?? null,
  );
  $estadoCarga.set({ tipo: 'inactivo' });
  if (resultado === null) {
    mostrarMensaje('No se ha encontrado un pulso claro: se usa la rejilla de tempo fijo.');
    return false;
  }
  // El compás 1, en el primer pulso que coincide con el comienzo del sonido (o después)
  const comienzo = detectarInicio(muestrasDe(buffer));
  const primero =
    resultado.pulsos.find((pulso) => pulso >= comienzo - 0.03) ?? resultado.pulsos[0] ?? 0;
  if (recordar) guardarParaDeshacer();
  ponerRejilla({
    pulsos: resultado.pulsos,
    rejilla: 'musica',
    desfaseInicio: primero,
    bpm: Math.round(resultado.bpmMedio * 100) / 100,
  });
  recalcularSiAutomaticos();
  return true;
};

/** Cambia entre la rejilla que sigue la música y la de tempo fijo. */
export const cambiarModoRejilla = async (modo: ModoRejilla): Promise<void> => {
  const audio = audioPrincipal($proyecto.get());
  if (audio === undefined || audio.rejilla === modo) return;
  if (modo === 'musica' && audio.pulsos === null) {
    await analizarRitmo();
    return;
  }
  guardarParaDeshacer();
  ponerRejilla({
    rejilla: modo,
    desfaseInicio:
      modo === 'musica'
        ? pegarAPulso({ ...audio, rejilla: modo }, audio.desfaseInicio)
        : audio.desfaseInicio,
  });
  recalcularSiAutomaticos();
};

/** Cambia el BPM de la rejilla fija. No toca los filtros originales del prompt. */
export const cambiarBpm = (bpm: number): void => {
  if (!Number.isFinite(bpm)) return;
  const limitado = Math.min(BPM_SAMPLER_MAXIMO, Math.max(BPM_SAMPLER_MINIMO, bpm));
  ponerRejilla({ bpm: Math.round(limitado * 100) / 100 });
  recalcularSiAutomaticos();
};

/**
 * ÷2 y ×2. Con la rejilla fija, cambia el BPM. Con la que sigue la música, quita un pulso
 * de cada dos o añade uno entre cada dos: sirve cuando la detección toma la corchea por la
 * negra o al revés.
 */
export const escalarTempo = (factor: 0.5 | 2): void => {
  const proyecto = $proyecto.get();
  const audio = audioPrincipal(proyecto);
  if (proyecto === null || audio === undefined) return;
  if (audio.rejilla !== 'musica' || audio.pulsos === null) {
    cambiarBpm(proyecto.tempo.bpm * factor);
    return;
  }
  const { pulsos } = audio;
  const cero = pulsoMasCercano(pulsos, audio.desfaseInicio);
  const nuevos =
    factor === 0.5
      ? pulsos.filter((_, indice) => (indice - cero) % 2 === 0)
      : pulsos.flatMap((pulso, indice) => {
          const siguiente = pulsos[indice + 1];
          return siguiente === undefined ? [pulso] : [pulso, (pulso + siguiente) / 2];
        });
  if (nuevos.length < 2) return;
  guardarParaDeshacer();
  ponerRejilla({ pulsos: nuevos, bpm: Math.round(proyecto.tempo.bpm * factor * 100) / 100 });
  recalcularSiAutomaticos();
};

/** Fija el inicio de la rejilla del audio principal, sin tocar los cortes. */
const ponerDesfase = (segundos: number): void => {
  ponerRejilla({ desfaseInicio: segundos });
};

/**
 * Mueve el inicio del compás 1, en segundos. Con la rejilla que sigue la música, el
 * compás 1 se pega al pulso más cercano y los cortes hechos a mano se quedan donde están
 * (siguen sobre sus golpes). Con la rejilla fija, la rejilla entera se desplaza y los
 * cortes también: los automáticos se recalculan y los editados se mueven lo mismo, para
 * que el patrón siga cuadrando. Se puede deshacer.
 */
export const cambiarDesfase = (segundos: number): void => {
  const proyecto = $proyecto.get();
  const audio = audioPrincipal(proyecto);
  if (proyecto === null || audio === undefined || !Number.isFinite(segundos)) return;
  const limitado =
    Math.round(
      pegarAPulso(audio, Math.min(audio.duracionSegundos, Math.max(0, segundos))) * 10000,
    ) / 10000;
  const delta = limitado - audio.desfaseInicio;
  if (delta === 0) return;

  guardarRejillaParaDeshacer();
  ponerDesfase(limitado);

  const modo = $modoCortes.get();
  if (modo !== null) {
    generarCortes(modo, false);
    return;
  }
  if (audio.rejilla === 'musica') return;
  // Rejilla fija y cortes editados: todos se desplazan lo mismo; los que se salen se recortan
  const desplazados = proyecto.cortes
    .map((corte) => ({
      ...corte,
      inicio: Math.max(0, corte.inicio + delta),
      fin: Math.min(audio.duracionSegundos, corte.fin + delta),
    }))
    .filter((corte) => corte.fin - corte.inicio >= DURACION_MINIMA_CORTE);
  ponerCortes(desplazados, null);
  // Si sonaba un corte en bucle, sigue sonando en su sitio nuevo
  const sonando = $corteSonando.get();
  if (sonando !== null && $bucle.get()) escucharCorte(sonando, true);
};

/** Separación mínima que se deja entre un pulso corregido a mano y sus vecinos. */
const SEPARACION_MINIMA_PULSOS = 0.03;

/**
 * Corrige a mano un pulso de la rejilla que sigue la música (el índice es el de la lista
 * de pulsos). Los cortes automáticos se recalculan; los hechos a mano no se tocan.
 */
export const moverPulso = (indice: number, segundos: number): void => {
  const audio = audioPrincipal($proyecto.get());
  if (audio === undefined || audio.pulsos === null) return;
  const { pulsos } = audio;
  const actual = pulsos[indice];
  if (actual === undefined || !Number.isFinite(segundos)) return;
  const minimo = (pulsos[indice - 1] ?? Number.NEGATIVE_INFINITY) + SEPARACION_MINIMA_PULSOS;
  const maximo = (pulsos[indice + 1] ?? Number.POSITIVE_INFINITY) - SEPARACION_MINIMA_PULSOS;
  const nuevo = Math.min(maximo, Math.max(minimo, Math.max(0, segundos)));
  if (Math.abs(nuevo - actual) < 1e-4) return;
  guardarParaDeshacer();
  const nuevos = pulsos.map((pulso, otro) => (otro === indice ? nuevo : pulso));
  // Si era el pulso del compás 1, el inicio se va con él
  ponerRejilla({
    pulsos: nuevos,
    desfaseInicio: Math.abs(actual - audio.desfaseInicio) < 1e-6 ? nuevo : audio.desfaseInicio,
  });
  recalcularSiAutomaticos();
};

export const alternarIman = (): void => {
  const iman = $iman.get();
  $iman.set({ ...iman, activo: !iman.activo });
};

export const cambiarResolucionIman = (resolucion: ResolucionIman): void => {
  $iman.set({ ...$iman.get(), resolucion });
};

/** Ajusta un intervalo a la rejilla si el imán está activo. null si queda demasiado corto. */
const ajustarIntervalo = (inicio: number, fin: number): { inicio: number; fin: number } | null => {
  const proyecto = $proyecto.get();
  const audio = audioPrincipal(proyecto);
  if (proyecto === null || audio === undefined) return null;
  const iman = $iman.get();
  // Los cortes no salen del recorte
  const zona = zonaDe(audio);
  const dentro = (tiempo: number): number => Math.min(zona.fin, Math.max(zona.inicio, tiempo));
  let nuevoInicio = dentro(Math.min(inicio, fin));
  let nuevoFin = dentro(Math.max(inicio, fin));
  if (iman.activo) {
    const rejilla = crearRejilla(proyecto.tempo, audio);
    const ajustar = (tiempo: number): number =>
      dentro(ajustarARejilla(tiempo, iman.resolucion, rejilla, audio.duracionSegundos));
    nuevoInicio = ajustar(nuevoInicio);
    nuevoFin = ajustar(nuevoFin);
    // Si el imán junta los dos bordes, el corte ocupa al menos una división
    if (nuevoFin - nuevoInicio < DURACION_MINIMA_CORTE) {
      nuevoFin = dentro(nuevoInicio + duracionResolucionEn(nuevoInicio, iman.resolucion, rejilla));
    }
  }
  return nuevoFin - nuevoInicio >= DURACION_MINIMA_CORTE
    ? { inicio: nuevoInicio, fin: nuevoFin }
    : null;
};

// --- Edición de cortes ---

export const seleccionarCorte = (id: string | null): void => {
  $corteSeleccionado.set(id);
};

/** Añade un corte dibujado a mano y lo selecciona. */
export const anadirCorte = (inicio: number, fin: number): void => {
  const proyecto = $proyecto.get();
  const audio = audioPrincipal(proyecto);
  const intervalo = ajustarIntervalo(inicio, fin);
  if (proyecto === null || audio === undefined || intervalo === null) return;
  const corte: Corte = {
    id: crearId(),
    audio: audio.id,
    nombre: `Corte ${proyecto.cortes.length + 1}`,
    ...intervalo,
    origen: 'manual',
    limpio: false,
  };
  cambiarCortesAMano((cortes) =>
    [...cortes, corte].sort((a, b) => a.inicio - b.inicio || a.fin - b.fin),
  );
  $corteSeleccionado.set(corte.id);
};

/** Mueve o redimensiona un corte. El imán se aplica aquí. */
export const moverCorte = (id: string, inicio: number, fin: number): void => {
  const intervalo = ajustarIntervalo(inicio, fin);
  if (intervalo === null) return;
  cambiarCortesAMano((cortes) =>
    cortes
      .map((corte) => (corte.id === id ? { ...corte, ...intervalo } : corte))
      .sort((a, b) => a.inicio - b.inicio || a.fin - b.fin),
  );
  // Si estaba sonando en bucle, sigue sonando con los bordes nuevos
  if ($corteSonando.get() === id && $bucle.get()) escucharCorte(id, true);
};

export const renombrarCorte = (id: string, nombre: string): void => {
  const limpio = nombre.trim().slice(0, 80);
  if (limpio.length === 0) return;
  cambiarCortesAMano((cortes) =>
    cortes.map((corte) => (corte.id === id ? { ...corte, nombre: limpio } : corte)),
  );
};

export const borrarCorte = (id: string): void => {
  if ($corteSonando.get() === id) detenerCorte();
  cambiarCortesAMano((cortes) => cortes.filter((corte) => corte.id !== id));
};

// --- Marcar varios cortes ---

/** Último corte marcado o desmarcado: el punto de partida de Mayús + clic. */
let ultimoMarcado: string | null = null;

/** Marca o desmarca un corte. */
export const alternarMarca = (id: string): void => {
  const marcados = new Set($cortesMarcados.get());
  if (marcados.has(id)) marcados.delete(id);
  else marcados.add(id);
  $cortesMarcados.set(marcados);
  ultimoMarcado = id;
};

/**
 * Mayús + clic: lleva a todos los cortes entre el último tocado y este al estado que
 * tendrá este (marcados si estaba sin marcar, y al revés).
 */
export const marcarRango = (id: string): void => {
  const cortes = $proyecto.get()?.cortes ?? [];
  const hasta = cortes.findIndex((corte) => corte.id === id);
  const desde = cortes.findIndex((corte) => corte.id === ultimoMarcado);
  if (hasta === -1 || desde === -1) {
    alternarMarca(id);
    return;
  }
  const marcar = !$cortesMarcados.get().has(id);
  const marcados = new Set($cortesMarcados.get());
  for (const corte of cortes.slice(Math.min(desde, hasta), Math.max(desde, hasta) + 1)) {
    if (marcar) marcados.add(corte.id);
    else marcados.delete(corte.id);
  }
  $cortesMarcados.set(marcados);
  ultimoMarcado = id;
};

/** Marca todos los cortes o, si ya lo están todos, ninguno. */
export const alternarMarcarTodos = (): void => {
  const cortes = $proyecto.get()?.cortes ?? [];
  const todos = cortes.length > 0 && cortes.every((corte) => $cortesMarcados.get().has(corte.id));
  $cortesMarcados.set(todos ? new Set() : new Set(cortes.map((corte) => corte.id)));
};

export const quitarMarcas = (): void => {
  $cortesMarcados.set(new Set());
};

/** Borra los cortes marcados. Se puede deshacer. */
export const borrarMarcados = (): void => {
  const marcados = $cortesMarcados.get();
  if (marcados.size === 0) return;
  const sonando = $corteSonando.get();
  if (sonando !== null && marcados.has(sonando)) detenerCorte();
  cambiarCortesAMano((cortes) => cortes.filter((corte) => !marcados.has(corte.id)));
  $cortesMarcados.set(new Set());
};

/** Borra todos los cortes. Se puede deshacer. */
export const borrarTodos = (): void => {
  if (($proyecto.get()?.cortes.length ?? 0) === 0) return;
  detenerCorte();
  cambiarCortesAMano(() => []);
  $cortesMarcados.set(new Set());
};

/** Divide un corte en trozos de una división (por ejemplo, un compás en 16 semicorcheas). */
export const trocear = (id: string, division: Division): void => {
  const proyecto = $proyecto.get();
  const corte = proyecto?.cortes.find((candidato) => candidato.id === id);
  if (proyecto === null || corte === undefined) return;
  const audio = audioPrincipal(proyecto);
  if (audio === undefined) return;
  const trozos = trocearCorte(corte, division, crearRejilla(proyecto.tempo, audio), crearId);
  if (proyecto.cortes.length - 1 + trozos.length > MAXIMO_CORTES) {
    mostrarMensaje(`Saldrían más de ${MAXIMO_CORTES} cortes. Borra algunos antes de trocear.`);
    return;
  }
  if ($corteSonando.get() === id) detenerCorte();
  cambiarCortesAMano((cortes) => cortes.flatMap((otro) => (otro.id === id ? trozos : [otro])));
  $corteSeleccionado.set(trozos[0]?.id ?? null);
};

// --- Escucha ---

// --- Tempo y tono ---

/** Lo que marca $corteSonando mientras suena el audio entero procesado (no es un corte). */
export const AUDIO_ENTERO = '__audio-entero__';

/** Un tramo listo para sonar: el original o el procesado con el tempo y el tono. */
type TramoSonoro = {
  buffer: AudioBuffer;
  inicio: number;
  fin: number;
  /** null si es el original; si no, traduce un segundo del procesado al original. */
  aOriginal: ((segundos: number) => number) | null;
  /** Del original al procesado (para empezar a sonar desde un punto). */
  aProcesado: (segundos: number) => number;
};

/** Tramos ya procesados, para no repetir el cálculo al escuchar o exportar otra vez. */
const procesados = new Map<string, Promise<AudioBuffer>>();
const LIMITE_PROCESADOS = 24;

/**
 * El tramo [inicio, fin) de un audio tal como suena con el tempo y el tono del proyecto.
 * Si no hay transformación, es el original sin tocar.
 */
const tramoSonoro = async (
  idAudio: string,
  inicio: number,
  fin: number,
): Promise<TramoSonoro | null> => {
  const proyecto = $proyecto.get();
  const audio = proyecto?.audios.find((candidato) => candidato.id === idAudio);
  const buffer = obtenerDecodificado(idAudio);
  if (proyecto === null || audio === undefined || buffer === undefined) return null;
  const { transformacion } = proyecto;
  // Un sonido suelto (un bombo puesto en un pad) suena tal cual, como el kit
  if (!transformacionActiva(transformacion) || audio.origen === 'sonido') {
    return { buffer, inicio, fin, aOriginal: null, aProcesado: (segundos) => segundos };
  }
  const mapa = mapaTiempos(
    crearRejilla(proyecto.tempo, audio),
    inicio,
    fin,
    transformacion.bpmDestino,
  );
  const semitonos = semitonosEfectivos(transformacion, mapa);
  const clave = JSON.stringify([
    idAudio,
    semitonos.toFixed(4),
    mapa.map(({ entrada, salida }) => [entrada.toFixed(5), salida.toFixed(5)]),
  ]);
  let pendiente = procesados.get(clave);
  if (pendiente === undefined) {
    pendiente = procesarTramo(buffer, inicio, fin, mapa, semitonos);
    procesados.set(clave, pendiente);
    // Si falla, que se pueda reintentar
    pendiente.catch(() => procesados.delete(clave));
    if (procesados.size > LIMITE_PROCESADOS) {
      const masAntiguo = procesados.keys().next().value;
      if (masAntiguo !== undefined) procesados.delete(masAntiguo);
    }
  }
  const procesado = await pendiente;
  return {
    buffer: procesado,
    inicio: 0,
    fin: procesado.duration,
    aOriginal: (segundos) => entradaEn(mapa, segundos),
    aProcesado: (segundos) => salidaEn(mapa, segundos),
  };
};

/**
 * tramoSonoro con aviso: si hay que procesar, se ve "Procesando…" mientras tanto.
 * Devuelve null si falla (y avisa).
 */
const prepararTramo = async (
  idAudio: string,
  inicio: number,
  fin: number,
  texto = 'Procesando el tempo y el tono…',
): Promise<TramoSonoro | null> => {
  const proyecto = $proyecto.get();
  const hayQueProcesar = proyecto !== null && transformacionActiva(proyecto.transformacion);
  if (hayQueProcesar) $estadoCarga.set({ tipo: 'cargando', texto });
  try {
    return await tramoSonoro(idAudio, inicio, fin);
  } catch {
    mostrarMensaje('No se ha podido procesar el audio con este tempo y tono.');
    return null;
  } finally {
    if (hayQueProcesar) $estadoCarga.set({ tipo: 'inactivo' });
  }
};

/** Cada escucha nueva invalida las que estuvieran procesándose todavía. */
let turnoEscucha = 0;

export const detenerCorte = (): void => {
  turnoEscucha += 1;
  detener();
  $corteSonando.set(null);
};

/** Reproduce un corte una vez o en bucle; lo que estuviera sonando se para. */
export const escucharCorte = (id: string, bucle: boolean = $bucle.get()): void => {
  const corte = $proyecto.get()?.cortes.find((candidato) => candidato.id === id);
  if (corte === undefined) return;
  turnoEscucha += 1;
  const turno = turnoEscucha;
  void prepararTramo(corte.audio, corte.inicio, corte.fin).then((tramo) => {
    if (tramo === null || turno !== turnoEscucha) return;
    reproducirTramo(
      tramo.buffer,
      tramo.inicio,
      tramo.fin,
      bucle,
      () => $corteSonando.set(null),
      tramo.aOriginal,
    );
    $corteSonando.set(id);
  });
};

/**
 * Reproduce el audio entero (o el recorte) con el tempo y el tono, desde un segundo del
 * original. Sin transformación, lo reproduce la forma de onda y esto no hace falta.
 */
export const reproducirAudioProcesado = (desde: number): void => {
  const audio = audioPrincipal($proyecto.get());
  if (audio === undefined) return;
  const { inicio, fin } = zonaDe(audio);
  turnoEscucha += 1;
  const turno = turnoEscucha;
  void prepararTramo(audio.id, inicio, fin).then((tramo) => {
    if (tramo === null || turno !== turnoEscucha) return;
    const arranque = desde >= inicio && desde < fin - 0.05 ? tramo.aProcesado(desde) : 0;
    reproducirTramo(
      tramo.buffer,
      arranque,
      tramo.fin,
      false,
      () => $corteSonando.set(null),
      tramo.aOriginal,
    );
    $corteSonando.set(AUDIO_ENTERO);
  });
};

/** true si el tempo o el tono del proyecto cambian lo que suena. */
export const hayTransformacion = (proyecto: Proyecto | null): boolean =>
  proyecto !== null && transformacionActiva(proyecto.transformacion);

/**
 * Cambia el tempo de destino, el tono o el modo. No entra en "deshacer": es un ajuste de
 * escucha y exportación, no una edición de los cortes.
 */
export const cambiarTransformacion = (cambio: Partial<Transformacion>): void => {
  const proyecto = $proyecto.get();
  if (proyecto === null) return;
  const nueva = { ...proyecto.transformacion, ...cambio };
  if (nueva.bpmDestino !== null) {
    if (!Number.isFinite(nueva.bpmDestino)) return;
    nueva.bpmDestino =
      Math.round(
        Math.min(BPM_DESTINO_MAXIMO, Math.max(BPM_DESTINO_MINIMO, nueva.bpmDestino)) * 100,
      ) / 100;
  }
  if (!Number.isFinite(nueva.semitonos)) return;
  nueva.semitonos =
    Math.round(Math.min(SEMITONOS_MAXIMOS, Math.max(-SEMITONOS_MAXIMOS, nueva.semitonos)) * 100) /
    100;
  modificarProyecto((actual) => ({ ...actual, transformacion: nueva }));
  // Lo que suena pasa a sonar con el ajuste nuevo
  const sonando = $corteSonando.get();
  if (sonando === AUDIO_ENTERO) detenerCorte();
  else if (sonando !== null && $bucle.get()) escucharCorte(sonando, true);
};

export const restablecerTransformacion = (): void => {
  cambiarTransformacion(TRANSFORMACION_NEUTRA);
};

export const alternarBucle = (): void => {
  const activo = !$bucle.get();
  $bucle.set(activo);
  const sonando = $corteSonando.get();
  // Al cambiar el modo, lo que suena pasa a sonar en bucle o se para
  if (sonando !== null) {
    if (activo) escucharCorte(sonando, true);
    else detenerCorte();
  }
};

// --- Recorte del audio ---

/** Duración mínima de un recorte, en segundos. */
const RECORTE_MINIMO = 0.05;

/**
 * Recorta el audio principal: solo se trabaja con [inicio, fin). El archivo no se toca.
 * Los cortes que quedan fuera se borran y los que cruzan un borde se ajustan; todo se
 * puede deshacer. null quita el recorte.
 */
export const recortarAudio = (recorte: Recorte | null, conIman = false): void => {
  const proyecto = $proyecto.get();
  const audio = audioPrincipal(proyecto);
  if (proyecto === null || audio === undefined) return;
  let nuevo: Recorte | null = null;
  if (recorte !== null) {
    // Desde los tiradores de la onda, los bordes se pegan a la rejilla si el imán está activo
    const iman = $iman.get();
    const rejilla = crearRejilla(proyecto.tempo, audio);
    const ajustar = (tiempo: number): number =>
      conIman && iman.activo
        ? ajustarARejilla(tiempo, iman.resolucion, rejilla, audio.duracionSegundos)
        : tiempo;
    const inicio = Math.max(0, ajustar(Math.min(recorte.inicio, recorte.fin)));
    const fin = Math.min(audio.duracionSegundos, ajustar(Math.max(recorte.inicio, recorte.fin)));
    if (fin - inicio < RECORTE_MINIMO) return;
    // Un recorte que abarca el audio entero es lo mismo que no tenerlo
    nuevo = inicio <= 1e-4 && fin >= audio.duracionSegundos - 1e-4 ? null : { inicio, fin };
  }
  const anterior = audio.recorte;
  if (
    (nuevo === null && anterior === null) ||
    (nuevo !== null &&
      anterior !== null &&
      Math.abs(nuevo.inicio - anterior.inicio) < 1e-4 &&
      Math.abs(nuevo.fin - anterior.fin) < 1e-4)
  ) {
    return;
  }
  detenerCorte();
  guardarParaDeshacer();
  ponerRejilla({ recorte: nuevo });

  const modo = $modoCortes.get();
  if (modo !== null) {
    // Los automáticos se recalculan dentro del recorte nuevo
    generarCortes(modo, false);
    return;
  }
  if (nuevo === null) return;
  const { inicio, fin } = nuevo;
  const dentro = proyecto.cortes
    .map((corte) => ({
      ...corte,
      inicio: Math.max(inicio, corte.inicio),
      fin: Math.min(fin, corte.fin),
    }))
    .filter((corte) => corte.fin - corte.inicio >= DURACION_MINIMA_CORTE);
  ponerCortes(dentro, null);
};

/** Recorta el audio al corte elegido: te quedas solo con ese trozo. */
export const recortarAlCorteElegido = (): void => {
  const corte = $proyecto.get()?.cortes.find(({ id }) => id === $corteSeleccionado.get());
  if (corte !== undefined) recortarAudio({ inicio: corte.inicio, fin: corte.fin });
};

/** Exporta la parte recortada del audio como WAV, con el tempo y el tono del proyecto. */
export const exportarRecorte = async (): Promise<void> => {
  const proyecto = $proyecto.get();
  const audio = audioPrincipal(proyecto);
  if (proyecto === null || audio === undefined) return;
  const { inicio, fin } = zonaDe(audio);
  const wav = await wavDeTramo(audio.id, inicio, fin);
  if (wav === null) return;
  descargarArchivo(
    new Blob([wav], { type: 'audio/wav' }),
    nombreArchivoSeguro(`${proyecto.nombre} - recorte`, 'wav'),
  );
};

// --- Exportar ---

/** WAV de un tramo tal como suena: con el tempo y el tono del proyecto. */
const wavDeTramo = async (
  idAudio: string,
  inicio: number,
  fin: number,
  texto?: string,
): Promise<Uint8Array<ArrayBuffer> | null> => {
  const tramo = await prepararTramo(idAudio, inicio, fin, texto);
  return tramo === null ? null : codificarWav(muestrasDe(tramo.buffer), tramo.inicio, tramo.fin);
};

export const exportarCorte = async (id: string): Promise<void> => {
  const corte = $proyecto.get()?.cortes.find((candidato) => candidato.id === id);
  if (corte === undefined) return;
  const wav = await wavDeTramo(corte.audio, corte.inicio, corte.fin);
  if (wav !== null) {
    descargarArchivo(
      new Blob([wav], { type: 'audio/wav' }),
      nombreArchivoSeguro(corte.nombre, 'wav'),
    );
  }
};

/** Texto del LEEME de los ZIP: tempo (y tono) con que salen los cortes. */
const textoTempo = (proyecto: Proyecto): string => {
  const sigueMusica = audioPrincipal(proyecto)?.rejilla === 'musica';
  const { bpmDestino, semitonos, modo } = proyecto.transformacion;
  const original = `${proyecto.tempo.bpm} BPM${sigueMusica ? ' de media' : ''}`;
  const lineas = [
    bpmDestino === null
      ? `Tempo: ${original}.`
      : `Tempo: ${bpmDestino} BPM (el original iba a ${original}${sigueMusica ? ', cuadrado pulso a pulso' : ''}).`,
  ];
  if (semitonos !== 0) lineas.push(`Tono: ${semitonos > 0 ? '+' : ''}${semitonos} semitonos.`);
  if (bpmDestino !== null && modo === 'vinilo') {
    lineas.push('Modo vinilo: el tono sigue a la velocidad, como al acelerar un disco.');
  }
  return lineas.join('\n');
};

/**
 * Exporta cortes como WAV dentro de un ZIP: todos o solo los marcados. Llevan el mismo
 * número que en la lista, para encontrarlos.
 */
export const exportarCortes = async (soloMarcados: boolean): Promise<void> => {
  const proyecto = $proyecto.get();
  if (proyecto === null || proyecto.cortes.length === 0) return;
  const marcados = $cortesMarcados.get();
  if (soloMarcados && marcados.size === 0) return;
  const digitos = String(proyecto.cortes.length).length;
  const contenido: Zippable = {};
  const elegidos = proyecto.cortes
    .map((corte, indice) => ({ corte, indice }))
    .filter(({ corte }) => !soloMarcados || marcados.has(corte.id));
  for (const [posicion, { corte, indice }] of elegidos.entries()) {
    // Uno detrás de otro: procesar muchos a la vez llenaría la memoria
    const wav = await wavDeTramo(
      corte.audio,
      corte.inicio,
      corte.fin,
      `Procesando ${posicion + 1} de ${elegidos.length}…`,
    );
    if (wav === null) return;
    const numero = String(indice + 1).padStart(digitos, '0');
    // Los WAV casi no se comprimen: se guardan tal cual para ir más rápido
    contenido[nombreArchivoSeguro(`${numero} ${corte.nombre}`, 'wav')] = [wav, { level: 0 }];
  }
  contenido['LEEME.txt'] = strToU8(
    `Cortes de "${proyecto.nombre}" exportados con Diggin'.\n${textoTempo(proyecto)}\n`,
  );
  const zip = zipSync(contenido);
  descargarArchivo(
    new Blob([zip], { type: 'application/zip' }),
    nombreArchivoSeguro(`${proyecto.nombre} - ${soloMarcados ? 'marcados' : 'cortes'}`, 'zip'),
  );
};

export const exportarTodos = (): Promise<void> => exportarCortes(false);

// --- Editor ---

/**
 * Abre el editor con el audio de un corte o, sin corte, con la parte recortada del audio.
 * Va tal como suena (con el tempo y el tono del proyecto). El proyecto queda guardado.
 */
export const editarEnEditor = async (idCorte: string | null): Promise<void> => {
  const proyecto = $proyecto.get();
  const audio = audioPrincipal(proyecto);
  if (proyecto === null || audio === undefined) return;
  const corte =
    idCorte === null ? undefined : proyecto.cortes.find((candidato) => candidato.id === idCorte);
  if (idCorte !== null && corte === undefined) return;
  const { inicio, fin } = corte ?? zonaDe(audio);
  const wav = await wavDeTramo(corte?.audio ?? audio.id, inicio, fin);
  if (wav === null) return;
  detenerCorte();
  try {
    await guardarAhora();
    await traspasar(
      'editor',
      new Blob([wav], { type: 'audio/wav' }),
      corte === undefined ? proyecto.nombre : `${proyecto.nombre} - ${corte.nombre}`,
    );
  } catch {
    mostrarMensaje('No se ha podido pasar el audio al editor.');
  }
};

// --- Pads (/pads) ---

/** Cambia el secuenciador del proyecto abierto. Se guarda como cualquier otro cambio. */
export const cambiarSecuenciador = (
  cambio: (secuenciador: ConfiguracionSecuenciador) => ConfiguracionSecuenciador,
): void => {
  modificarProyecto((proyecto) => ({ ...proyecto, secuenciador: cambio(proyecto.secuenciador) }));
};

// --- Configuración general del proyecto (barra «Proyecto») ---

export const cambiarTonalidad = (cambio: Partial<Tonalidad>): void =>
  modificarProyecto((proyecto) => ({
    ...proyecto,
    tonalidad: { ...proyecto.tonalidad, ...cambio },
  }));

export const COMPAS = { minimo: 2, maximo: 12 } as const;

/** Pulsos por compás (3 = 3/4, 4 = 4/4…). Mueve también la rejilla del sampler. */
export const cambiarCompas = (pulsos: number): void => {
  const limitado = Math.round(Math.min(COMPAS.maximo, Math.max(COMPAS.minimo, pulsos)));
  modificarProyecto((proyecto) => ({
    ...proyecto,
    tempo: { ...proyecto.tempo, pulsosPorCompas: limitado },
  }));
};

/**
 * Añade un sonido suelto al proyecto (para ponerlo en un pad): se guarda con el proyecto,
 * en el navegador y dentro del .diggin. Devuelve su id y duración, o null si no se puede.
 */
export const anadirSonidoSuelto = async (
  archivo: File,
): Promise<{ id: string; duracion: number; nombre: string } | null> => {
  const proyecto = $proyecto.get();
  if (proyecto === null) return null;
  if (!esArchivoAudio(archivo)) {
    mostrarMensaje(`"${archivo.name}" no parece un archivo de audio.`);
    return null;
  }
  const id = crearId();
  let duracion: number;
  try {
    duracion = (await decodificarAudio(id, archivo)).duration;
  } catch {
    mostrarMensaje(
      `El navegador no ha podido decodificar "${archivo.name}". Prueba con WAV o MP3.`,
    );
    return null;
  }
  try {
    await guardarAudio(id, archivo);
  } catch {
    mostrarMensaje('No se ha podido guardar el sonido en el navegador: si recargas, se perderá.');
  }
  const audio: AudioProyecto = {
    id,
    archivo: `${CARPETA_AUDIO}${id}.${extensionAudio(archivo.type, archivo.name)}`,
    tipo: archivo.type,
    nombreOriginal: archivo.name,
    origen: 'sonido',
    duracionSegundos: duracion,
    desfaseInicio: 0,
    pulsos: null,
    rejilla: 'fija',
    recorte: null,
  };
  $archivos.set(new Map([...$archivos.get(), [id, archivo]]));
  modificarProyecto((actual) => ({ ...actual, audios: [...actual.audios, audio] }));
  return { id, duracion, nombre: nombreSinExtension(archivo.name) };
};

/** Cambia los pads del proyecto abierto. Se guarda como cualquier otro cambio. */
export const cambiarPads = (cambio: (pads: ConfiguracionPads) => ConfiguracionPads): void => {
  modificarProyecto((proyecto) => ({ ...proyecto, pads: cambio(proyecto.pads) }));
};

/**
 * Pone un corte en un pad. Sin pad indicado, en el primero libre (de A1 a D16).
 * Devuelve el nombre del pad ("A5") o null si no cabe o no existe el corte.
 */
export const asignarCorteAPad = (
  idCorte: string,
  destino?: { banco: number; indice: number },
): string | null => {
  const proyecto = $proyecto.get();
  const corte = proyecto?.cortes.find((candidato) => candidato.id === idCorte);
  if (proyecto === null || corte === undefined) return null;
  let lugar = destino ?? null;
  if (lugar === null) {
    for (let banco = 0; banco < BANCOS.length && lugar === null; banco += 1) {
      const indice = proyecto.pads.bancos[banco]?.findIndex((pad) => pad.muestra === null) ?? -1;
      if (indice !== -1) lugar = { banco, indice };
    }
  }
  if (lugar === null || lugar.indice < 0 || lugar.indice >= PADS_POR_BANCO) {
    mostrarMensaje('Los 64 pads están ocupados. Vacía alguno en la página de pads.');
    return null;
  }
  const { banco, indice } = lugar;
  cambiarPads((pads) => ({
    ...pads,
    bancos: pads.bancos.map((pads, b) =>
      b !== banco
        ? pads
        : pads.map((pad, i) =>
            i !== indice
              ? pad
              : {
                  ...pad,
                  // Muestra nueva: el recorte del pad vuelve a ser la muestra entera
                  recorte: RECORTE_COMPLETO,
                  muestra: {
                    corte: corte.id,
                    audio: corte.audio,
                    inicio: corte.inicio,
                    fin: corte.fin,
                    nombre: corte.nombre,
                  },
                },
          ),
    ),
  }));
  return nombrePad(banco, indice);
};

/** Para el botón "→ Pad" de la lista de cortes. */
export const mandarCorteAPad = (idCorte: string): void => {
  const pad = asignarCorteAPad(idCorte);
  if (pad !== null) mostrarMensaje(`Asignado al pad ${pad}`);
};

type LugarPad = { banco: number; indice: number };

/**
 * Asigna varios cortes de golpe: el primero al primer lugar, el segundo al segundo… Lo
 * que no quepa se queda fuera. Devuelve cuántos se han asignado y el rango ("A1–A8").
 */
export const asignarCortesAPads = (
  ids: readonly string[],
  lugares: readonly LugarPad[],
): { cuantos: number; rango: string } => {
  const proyecto = $proyecto.get();
  if (proyecto === null) return { cuantos: 0, rango: '' };
  const cortes = ids.flatMap((id) => proyecto.cortes.filter((corte) => corte.id === id));
  const porPad = new Map<string, (typeof cortes)[number]>();
  cortes.slice(0, lugares.length).forEach((corte, posicion) => {
    const lugar = lugares[posicion];
    if (lugar !== undefined) porPad.set(`${lugar.banco}-${lugar.indice}`, corte);
  });
  if (porPad.size === 0) return { cuantos: 0, rango: '' };
  cambiarPads((pads) => ({
    ...pads,
    bancos: pads.bancos.map((lista, banco) =>
      lista.map((pad, indice) => {
        const corte = porPad.get(`${banco}-${indice}`);
        return corte === undefined
          ? pad
          : {
              ...pad,
              recorte: RECORTE_COMPLETO,
              muestra: {
                corte: corte.id,
                audio: corte.audio,
                inicio: corte.inicio,
                fin: corte.fin,
                nombre: corte.nombre,
              },
            };
      }),
    ),
  }));
  const primero = lugares[0];
  const ultimo = lugares[porPad.size - 1];
  const rango =
    primero === undefined || ultimo === undefined
      ? ''
      : porPad.size === 1
        ? nombrePad(primero.banco, primero.indice)
        : `${nombrePad(primero.banco, primero.indice)}–${nombrePad(ultimo.banco, ultimo.indice)}`;
  return { cuantos: porPad.size, rango };
};

/** Pads vacíos de A1 a D16, en orden. */
const padsLibres = (pads: ConfiguracionPads): LugarPad[] =>
  pads.bancos.flatMap((lista, banco) =>
    lista.flatMap((pad, indice) => (pad.muestra === null ? [{ banco, indice }] : [])),
  );

/** "→ Pads" de los cortes marcados: van en orden a los pads vacíos. */
export const mandarMarcadosAPads = (): void => {
  const proyecto = $proyecto.get();
  if (proyecto === null) return;
  const marcados = $cortesMarcados.get();
  const ids = proyecto.cortes.filter((corte) => marcados.has(corte.id)).map((corte) => corte.id);
  const libres = padsLibres(proyecto.pads);
  const { cuantos } = asignarCortesAPads(ids, libres);
  if (cuantos === 0) {
    mostrarMensaje('Los 64 pads están ocupados. Vacía alguno en la página de pads.');
    return;
  }
  const nombres = libres.slice(0, cuantos).map(({ banco, indice }) => nombrePad(banco, indice));
  mostrarMensaje(
    `${cuantos} ${cuantos === 1 ? 'corte asignado' : 'cortes asignados'} (${nombres[0]}${cuantos > 1 ? ` a ${nombres[nombres.length - 1]}` : ''})${
      cuantos < ids.length ? `; ${ids.length - cuantos} no caben` : ''
    }`,
  );
};

/**
 * El tramo [inicio, fin) de un audio tal como suena en el proyecto (con su tempo y tono),
 * en un AudioBuffer propio que empieza en 0. null si no se puede preparar.
 */
export const sonidoDeTramo = async (
  idAudio: string,
  inicio: number,
  fin: number,
): Promise<AudioBuffer | null> => {
  const tramo = await tramoSonoro(idAudio, inicio, fin).catch(() => null);
  if (tramo === null) return null;
  const { buffer } = tramo;
  const frecuencia = buffer.sampleRate;
  const a = Math.max(0, Math.round(tramo.inicio * frecuencia));
  const b = Math.min(buffer.length, Math.round(tramo.fin * frecuencia));
  if (a === 0 && b === buffer.length) return buffer;
  const copia = new AudioBuffer({
    length: Math.max(1, b - a),
    numberOfChannels: buffer.numberOfChannels,
    sampleRate: frecuencia,
  });
  for (let canal = 0; canal < buffer.numberOfChannels; canal += 1) {
    copia.getChannelData(canal).set(buffer.getChannelData(canal).subarray(a, b));
  }
  return copia;
};

/** Los pads arrancan con el estudio: abre el proyecto una sola vez. */
export const arrancarPads = async (): Promise<void> => {
  await arrancarEstudio();
};
