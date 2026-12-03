import { strToU8, zipSync, type Zippable } from 'fflate';
import { atom } from 'nanostores';
import { generarSemilla, limitarSemilla } from '@/lib/aleatorio';
import { leerHistorial } from '@/lib/almacenamiento';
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
import { ajustarARejilla, duracionResolucion, type ResolucionIman } from '@/lib/audio/rejilla';
import { descargarArchivo } from '@/lib/proyecto/archivo';
import {
  BPM_SAMPLER_MAXIMO,
  BPM_SAMPLER_MINIMO,
  CARPETA_AUDIO,
  crearProyecto,
  extensionAudio,
  type AudioProyecto,
  type Corte,
  type Proyecto,
} from '@/lib/proyecto/formato';
import { resumenFiltros } from '@/lib/resumen';
import { mostrarMensaje } from '@/stores/interfaz';

// Estado del sampler compartido entre sus islas.

/** Proyecto abierto. null = ninguno todavía. */
export const $proyecto = atom<Proyecto | null>(null);

/** Archivos de audio originales (sin decodificar), por id de audio. */
export const $archivos = atom<ReadonlyMap<string, Blob>>(new Map());

export type EstadoCarga =
  { tipo: 'inactivo' } | { tipo: 'cargando'; texto: string } | { tipo: 'error'; texto: string };

export const $estadoCarga = atom<EstadoCarga>({ tipo: 'inactivo' });

export const $corteSeleccionado = atom<string | null>(null);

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

type EstadoCortes = { cortes: Corte[]; modo: ModoCortes | null };

const LIMITE_DESHACER = 30;

/** Estados anteriores de los cortes, del más antiguo al más reciente. */
export const $pilaDeshacer = atom<readonly EstadoCortes[]>([]);

const guardarParaDeshacer = (): void => {
  const proyecto = $proyecto.get();
  if (proyecto === null) return;
  $pilaDeshacer.set(
    [...$pilaDeshacer.get(), { cortes: proyecto.cortes, modo: $modoCortes.get() }].slice(
      -LIMITE_DESHACER,
    ),
  );
};

const crearId = (): string => crypto.randomUUID();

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
  ponerCortes(anterior.cortes, anterior.modo);
  mostrarMensaje('Deshecho');
};

/** Audio principal del proyecto. En la fase 1 hay como mucho uno. */
export const audioPrincipal = (proyecto: Proyecto | null): AudioProyecto | undefined =>
  proyecto?.audios[0];

const parametrosCortes = (proyecto: Proyecto, audio: AudioProyecto) => ({
  secciones: proyecto.diggin === null ? null : seccionesDesdeFiltros(proyecto.diggin.filtros),
  tempo: proyecto.tempo,
  desfaseInicio: audio.desfaseInicio,
  duracionAudio: audio.duracionSegundos,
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
      proyecto.tempo,
      audio.desfaseInicio,
      audio.duracionSegundos,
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
  $pilaDeshacer.set([]);
};

/** Empieza un proyecto con el prompt de una entrada del historial, a la espera del audio. */
export const iniciarDesdeHistorial = (idHistorial: string): boolean => {
  const entrada = leerHistorial().find((candidata) => candidata.id === idHistorial);
  if (entrada === undefined) {
    mostrarMensaje('No se ha encontrado esa entrada del historial');
    return false;
  }
  $proyecto.set(
    crearProyecto(resumenFiltros(entrada.filtros), {
      idHistorial,
      prompt: entrada.prompt,
      filtros: entrada.filtros,
    }),
  );
  $archivos.set(new Map());
  reiniciarEdicion();
  return true;
};

const EXTENSIONES_AUDIO = /\.(mp3|wav|wave|m4a|mp4|aac|ogg|oga|opus|webm|flac|aif|aiff)$/i;

export const esArchivoAudio = (archivo: File): boolean =>
  archivo.type.startsWith('audio/') || EXTENSIONES_AUDIO.test(archivo.name);

const nombreSinExtension = (nombre: string): string => nombre.replace(/\.[^.]+$/, '');

/**
 * Carga un audio en el proyecto (o crea uno nuevo). En la fase 1 el proyecto tiene un
 * único audio: si ya había uno, se sustituye junto con sus cortes. Detecta el desfase de
 * inicio y, si el proyecto viene de un prompt, corta por secciones.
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
  };

  const base = $proyecto.get() ?? crearProyecto(nombreSinExtension(archivo.name));
  $proyecto.set({ ...base, audios: [audio], cortes: [], modificadoEn: new Date().toISOString() });
  $archivos.set(new Map([[id, archivo]]));
  olvidarDecodificados(new Set([id]));
  $estadoCarga.set({ tipo: 'inactivo' });
  reiniciarEdicion();

  if (base.diggin !== null) generarCortes({ tipo: 'secciones' }, false);
};

// --- Tempo, desfase e imán ---

/** Cambia el BPM fino del audio. No toca los filtros originales del prompt. */
export const cambiarBpm = (bpm: number): void => {
  if (!Number.isFinite(bpm)) return;
  const limitado = Math.min(BPM_SAMPLER_MAXIMO, Math.max(BPM_SAMPLER_MINIMO, bpm));
  modificarProyecto((proyecto) => ({
    ...proyecto,
    tempo: { ...proyecto.tempo, bpm: Math.round(limitado * 100) / 100 },
  }));
  recalcularSiAutomaticos();
};

/** Cambia el desfase de inicio del audio principal, en segundos. */
export const cambiarDesfase = (segundos: number): void => {
  if (!Number.isFinite(segundos)) return;
  modificarProyecto((proyecto) => {
    const [audio, ...resto] = proyecto.audios;
    if (audio === undefined) return proyecto;
    const limitado = Math.min(audio.duracionSegundos, Math.max(0, segundos));
    return {
      ...proyecto,
      audios: [{ ...audio, desfaseInicio: Math.round(limitado * 10000) / 10000 }, ...resto],
    };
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
  let nuevoInicio = Math.max(0, Math.min(inicio, fin));
  let nuevoFin = Math.min(audio.duracionSegundos, Math.max(inicio, fin));
  if (iman.activo) {
    const ajustar = (tiempo: number): number =>
      ajustarARejilla(
        tiempo,
        iman.resolucion,
        proyecto.tempo,
        audio.desfaseInicio,
        audio.duracionSegundos,
      );
    nuevoInicio = ajustar(nuevoInicio);
    nuevoFin = ajustar(nuevoFin);
    // Si el imán junta los dos bordes, el corte ocupa al menos una división
    if (nuevoFin - nuevoInicio < DURACION_MINIMA_CORTE) {
      nuevoFin = Math.min(
        audio.duracionSegundos,
        nuevoInicio + duracionResolucion(iman.resolucion, proyecto.tempo),
      );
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

/** Divide un corte en trozos de una división (por ejemplo, un compás en 16 semicorcheas). */
export const trocear = (id: string, division: Division): void => {
  const proyecto = $proyecto.get();
  const corte = proyecto?.cortes.find((candidato) => candidato.id === id);
  if (proyecto === null || corte === undefined) return;
  const trozos = trocearCorte(corte, division, proyecto.tempo, crearId);
  if (proyecto.cortes.length - 1 + trozos.length > MAXIMO_CORTES) {
    mostrarMensaje(`Saldrían más de ${MAXIMO_CORTES} cortes. Borra algunos antes de trocear.`);
    return;
  }
  if ($corteSonando.get() === id) detenerCorte();
  cambiarCortesAMano((cortes) => cortes.flatMap((otro) => (otro.id === id ? trozos : [otro])));
  $corteSeleccionado.set(trozos[0]?.id ?? null);
};

// --- Escucha ---

export const detenerCorte = (): void => {
  detener();
  $corteSonando.set(null);
};

/** Reproduce un corte una vez o en bucle; lo que estuviera sonando se para. */
export const escucharCorte = (id: string, bucle: boolean = $bucle.get()): void => {
  const proyecto = $proyecto.get();
  const corte = proyecto?.cortes.find((candidato) => candidato.id === id);
  const buffer = corte === undefined ? undefined : obtenerDecodificado(corte.audio);
  if (corte === undefined || buffer === undefined) return;
  reproducirTramo(buffer, corte.inicio, corte.fin, bucle, () => $corteSonando.set(null));
  $corteSonando.set(id);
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

// --- Exportar ---

const wavDeCorte = (corte: Corte): Blob | null => {
  const buffer = obtenerDecodificado(corte.audio);
  if (buffer === undefined) return null;
  return new Blob([codificarWav(muestrasDe(buffer), corte.inicio, corte.fin)], {
    type: 'audio/wav',
  });
};

export const exportarCorte = (id: string): void => {
  const corte = $proyecto.get()?.cortes.find((candidato) => candidato.id === id);
  if (corte === undefined) return;
  const wav = wavDeCorte(corte);
  if (wav !== null) descargarArchivo(wav, nombreArchivoSeguro(corte.nombre, 'wav'));
};

/** Exporta todos los cortes como WAV dentro de un ZIP, numerados en orden. */
export const exportarTodos = (): void => {
  const proyecto = $proyecto.get();
  if (proyecto === null || proyecto.cortes.length === 0) return;
  const digitos = String(proyecto.cortes.length).length;
  const contenido: Zippable = {};
  proyecto.cortes.forEach((corte, indice) => {
    const buffer = obtenerDecodificado(corte.audio);
    if (buffer === undefined) return;
    const numero = String(indice + 1).padStart(digitos, '0');
    // Los WAV casi no se comprimen: se guardan tal cual para ir más rápido
    contenido[nombreArchivoSeguro(`${numero} ${corte.nombre}`, 'wav')] = [
      codificarWav(muestrasDe(buffer), corte.inicio, corte.fin),
      { level: 0 },
    ];
  });
  contenido['LEEME.txt'] = strToU8(
    `Cortes de "${proyecto.nombre}" exportados con Diggin'.\nTempo: ${proyecto.tempo.bpm} BPM.\n`,
  );
  const zip = zipSync(contenido);
  descargarArchivo(
    new Blob([zip], { type: 'application/zip' }),
    nombreArchivoSeguro(`${proyecto.nombre} - cortes`, 'zip'),
  );
};
