import { atom } from 'nanostores';
import { escribirJson, leerJson } from '@/lib/almacenamiento';
import { codificarWav, nombreArchivoSeguro } from '@/lib/audio/exportarWav';
import {
  decodificarAudio,
  detener,
  muestrasDe,
  olvidarDecodificados,
  reproducirTramo,
} from '@/lib/audio/motor';
import { procesarTramo } from '@/lib/audio/transformar';
import {
  borrarAudiosHuerfanos,
  eliminarEdicion,
  guardarEdicion,
  leerEdicion,
  listarEdiciones,
  renombrarEdicionGuardada,
  type ResumenEdicion,
} from '@/lib/editor/almacen';
import { crearMotorEdicion } from '@/lib/editor/aplicar';
import {
  audiosDeEdicion,
  crearEdicion,
  type Curva,
  type DireccionFundido,
  type Filtro,
  type Operacion,
  type ProyectoEdicion,
  type Tramo,
} from '@/lib/editor/formato';
import {
  empezarGrabacion,
  listarEntradas,
  type EntradaAudio,
  type Grabadora,
} from '@/lib/editor/grabar';
import { duracionDe, type Sonido } from '@/lib/editor/operaciones';
import {
  guardarAudio,
  guardarTraspaso,
  pedirPersistencia,
  recogerTraspaso,
} from '@/lib/proyecto/almacen';
import { descargarArchivo } from '@/lib/proyecto/archivo';
import { mostrarMensaje } from '@/stores/interfaz';

// Estado del editor de audio (/editor), compartido entre sus islas.

export const $ediciones = atom<readonly ResumenEdicion[]>([]);
export const $idEdicion = atom<string | null>(null);
export const $edicion = atom<ProyectoEdicion | null>(null);
/** El audio tal como está en la posición actual del historial. */
export const $sonido = atom<Sonido | null>(null);
/** Tramo elegido con el ratón. null = ninguno (las operaciones van a todo el audio). */
export const $seleccion = atom<Tramo | null>(null);
/** Punto donde se pega, se inserta o empieza a sonar si no hay selección. */
export const $cursor = atom(0);
/** Lo copiado: un tramo del audio tal como estaba en un paso del historial. */
export const $portapapeles = atom<{ paso: number; tramo: Tramo } | null>(null);
export const $sonando = atom(false);
export const $bucle = atom(false);

export type EstadoEditor =
  { tipo: 'inactivo' } | { tipo: 'cargando'; texto: string } | { tipo: 'error'; texto: string };
export const $estado = atom<EstadoEditor>({ tipo: 'inactivo' });

export type EstadoGrabacion =
  | { tipo: 'inactivo' }
  | { tipo: 'preparando' }
  | { tipo: 'grabando'; segundos: number; pico: number };
export const $grabacion = atom<EstadoGrabacion>({ tipo: 'inactivo' });
export const $entradas = atom<readonly EntradaAudio[]>([]);
/** Entrada elegida para grabar. null = la predeterminada del sistema. */
export const $idEntrada = atom<string | null>(null);

// Límites de los valores de las operaciones
export const LIMITES = {
  silencio: { minimo: 0.01, maximo: 60 },
  ganancia: { minimo: -48, maximo: 24 },
  normalizar: { minimo: -24, maximo: 0 },
  velocidad: { minimo: 0.25, maximo: 4 },
  semitonos: { minimo: -24, maximo: 24 },
  frecuencia: { minimo: 20, maximo: 20000 },
} as const;

export const LARGO_NOMBRE_EDICION = 80;
/** Una selección más corta que esto cuenta como un clic: no hay selección. */
export const SELECCION_MINIMA = 0.002;

const CLAVE_EDICION_ACTUAL = 'diggin:v2:editor:actual';

const crearId = (): string => crypto.randomUUID();
const limitar = (valor: number, minimo: number, maximo: number): number =>
  Math.min(maximo, Math.max(minimo, valor));

// --- Audio de la edición abierta ---

/** Archivos de la edición abierta: el original y las grabaciones. */
let archivos = new Map<string, Blob>();

/** AudioBuffer para reproducir cada audio; se crea al primer uso. */
const buffers = new WeakMap<Sonido, AudioBuffer>();

const bufferDe = (sonido: Sonido): AudioBuffer => {
  const enCache = buffers.get(sonido);
  if (enCache !== undefined) return enCache;
  const buffer = new AudioBuffer({
    length: Math.max(1, sonido.canales[0]?.length ?? 0),
    numberOfChannels: Math.max(1, sonido.canales.length),
    sampleRate: sonido.frecuencia,
  });
  sonido.canales.forEach((canal, indice) => buffer.getChannelData(indice).set(canal));
  buffers.set(sonido, buffer);
  return buffer;
};

const motor = crearMotorEdicion({
  audio: async (idAudio) => {
    const archivo = archivos.get(idAudio);
    if (archivo === undefined) throw new Error(`Falta el audio ${idAudio}`);
    return muestrasDe(await decodificarAudio(idAudio, archivo));
  },
  estirar: async (pieza, velocidad, semitonos) => {
    const duracion = duracionDe(pieza);
    if (duracion <= 0) return pieza;
    const mapa = [
      { entrada: 0, salida: 0 },
      { entrada: duracion, salida: duracion / velocidad },
    ];
    return muestrasDe(await procesarTramo(bufferDe(pieza), 0, duracion, mapa, semitonos));
  },
});

/** Todo lo que cambia el audio va en fila, para que dos operaciones no se pisen. */
let fila: Promise<unknown> = Promise.resolve();
const enFila = <T>(trabajo: () => Promise<T>): Promise<T> => {
  const resultado = fila.then(trabajo, trabajo);
  fila = resultado.catch(() => undefined);
  return resultado;
};

/** Muestra "Procesando…" solo si tarda: las operaciones rápidas no parpadean. */
const conAviso = async <T>(texto: string, trabajo: () => Promise<T>): Promise<T> => {
  const temporizador = window.setTimeout(() => $estado.set({ tipo: 'cargando', texto }), 150);
  try {
    return await trabajo();
  } finally {
    window.clearTimeout(temporizador);
    if ($estado.get().tipo === 'cargando') $estado.set({ tipo: 'inactivo' });
  }
};

export const duracionActual = (): number => {
  const sonido = $sonido.get();
  return sonido === null ? 0 : duracionDe(sonido);
};

/** Lo que tocan las operaciones: la selección o, si no hay, todo el audio. */
export const tramoObjetivo = (): Tramo => $seleccion.get() ?? { inicio: 0, fin: duracionActual() };

// --- Guardado ---

let avisoErrorMostrado = false;

const guardar = async (): Promise<void> => {
  const id = $idEdicion.get();
  const edicion = $edicion.get();
  if (id === null || edicion === null) return;
  try {
    await guardarEdicion(id, edicion, duracionActual());
    avisoErrorMostrado = false;
    await refrescarEdiciones();
  } catch {
    if (!avisoErrorMostrado) {
      avisoErrorMostrado = true;
      mostrarMensaje('No se ha podido guardar la edición en el navegador.');
    }
  }
};

export const refrescarEdiciones = async (): Promise<void> => {
  try {
    $ediciones.set(await listarEdiciones());
  } catch {
    $estado.set({
      tipo: 'error',
      texto:
        'El navegador no deja guardar ediciones (¿modo privado?). Puedes editar, pero no se guardará.',
    });
  }
};

// --- Abrir, crear, cerrar ---

const ponerSeleccion = (seleccion: Tramo | null): void => {
  const duracion = duracionActual();
  if (seleccion === null) {
    $seleccion.set(null);
    return;
  }
  const inicio = limitar(Math.min(seleccion.inicio, seleccion.fin), 0, duracion);
  const fin = limitar(Math.max(seleccion.inicio, seleccion.fin), 0, duracion);
  $seleccion.set(fin - inicio < SELECCION_MINIMA ? null : { inicio, fin });
};

export const seleccionar = (seleccion: Tramo | null): void => ponerSeleccion(seleccion);

export const ponerCursor = (segundos: number): void => {
  $cursor.set(limitar(segundos, 0, duracionActual()));
};

export const seleccionarTodo = (): void => {
  const duracion = duracionActual();
  if (duracion > 0) ponerSeleccion({ inicio: 0, fin: duracion });
};

const abrirEnMemoria = async (
  id: string,
  edicion: ProyectoEdicion,
  nuevosArchivos: Map<string, Blob>,
): Promise<void> => {
  pararReproduccion();
  archivos = nuevosArchivos;
  olvidarDecodificados(new Set(audiosDeEdicion(edicion)));
  motor.reiniciar(edicion.idAudio, edicion.operaciones);
  const sonido = await conAviso('Reconstruyendo la edición…', () =>
    motor.estadoEn(edicion.posicion),
  );
  $idEdicion.set(id);
  $edicion.set(edicion);
  $sonido.set(sonido);
  $seleccion.set(null);
  $cursor.set(0);
  $portapapeles.set(null);
  escribirJson(CLAVE_EDICION_ACTUAL, id);
};

export const abrirEdicion = async (id: string): Promise<boolean> => {
  if ($grabacion.get().tipo !== 'inactivo') return false;
  try {
    const guardada = await leerEdicion(id);
    if (guardada === null) {
      mostrarMensaje('No se ha podido abrir la edición: está dañada o falta su audio.');
      return false;
    }
    await enFila(() => abrirEnMemoria(id, guardada.edicion, guardada.archivos));
    for (const aviso of guardada.avisos) mostrarMensaje(aviso);
    return true;
  } catch {
    mostrarMensaje('No se ha podido abrir la edición.');
    return false;
  }
};

/** Cierra la edición abierta (queda guardada) y vuelve a la zona de carga. */
export const cerrarEdicion = (): void => {
  pararReproduccion();
  $idEdicion.set(null);
  $edicion.set(null);
  $sonido.set(null);
  $seleccion.set(null);
  $portapapeles.set(null);
  archivos = new Map();
  escribirJson(CLAVE_EDICION_ACTUAL, null);
};

const nombreSinExtension = (nombre: string): string => nombre.replace(/\.[^.]+$/, '');

/** Crea una edición nueva a partir de un archivo de audio y la abre. */
export const crearDesdeArchivo = async (
  archivo: Blob,
  nombreArchivo: string,
  nombre: string = nombreSinExtension(nombreArchivo),
): Promise<boolean> => {
  const idAudio = crearId();
  $estado.set({ tipo: 'cargando', texto: `Decodificando "${nombreArchivo}"…` });
  let duracion: number;
  try {
    duracion = (await decodificarAudio(idAudio, archivo)).duration;
  } catch {
    $estado.set({
      tipo: 'error',
      texto: `El navegador no ha podido decodificar "${nombreArchivo}". Prueba con MP3 o WAV.`,
    });
    return false;
  }
  const edicion = crearEdicion(
    nombre.slice(0, LARGO_NOMBRE_EDICION) || 'Edición',
    idAudio,
    nombreArchivo,
  );
  const id = crearId();
  try {
    await guardarAudio(idAudio, archivo);
    await guardarEdicion(id, edicion, duracion);
    void pedirPersistencia();
  } catch {
    mostrarMensaje('No se ha podido guardar en el navegador: la edición no se conservará.');
  }
  $estado.set({ tipo: 'inactivo' });
  await enFila(() => abrirEnMemoria(id, edicion, new Map([[idAudio, archivo]])));
  await refrescarEdiciones();
  return true;
};

const EXTENSIONES_AUDIO = /\.(mp3|wav|wave|m4a|mp4|aac|ogg|oga|opus|webm|flac|aif|aiff)$/i;

export const esArchivoAudio = (archivo: File): boolean =>
  archivo.type.startsWith('audio/') || EXTENSIONES_AUDIO.test(archivo.name);

export const cargarArchivo = async (archivo: File): Promise<void> => {
  if (!esArchivoAudio(archivo)) {
    $estado.set({ tipo: 'error', texto: `"${archivo.name}" no parece un archivo de audio.` });
    return;
  }
  await crearDesdeArchivo(archivo, archivo.name);
};

export const renombrarEdicion = async (id: string, nombre: string): Promise<void> => {
  const limpio = nombre.trim().slice(0, LARGO_NOMBRE_EDICION);
  if (limpio.length === 0) return;
  const abierta = $edicion.get();
  if (id === $idEdicion.get() && abierta !== null) {
    $edicion.set({ ...abierta, nombre: limpio });
    await guardar();
    return;
  }
  try {
    await renombrarEdicionGuardada(id, limpio);
  } catch {
    mostrarMensaje('No se ha podido cambiar el nombre.');
  }
  await refrescarEdiciones();
};

export const borrarEdicion = async (id: string): Promise<void> => {
  if (id === $idEdicion.get()) cerrarEdicion();
  try {
    await eliminarEdicion(id);
  } catch {
    mostrarMensaje('No se ha podido borrar la edición.');
  }
  await refrescarEdiciones();
};

/**
 * Al cargar la página: si llega un audio del sampler ("Editar en el editor"), se crea una
 * edición con él; si no, se reabre la última.
 */
export const arrancarEditor = async (): Promise<void> => {
  await refrescarEdiciones();
  const parametros = new URLSearchParams(window.location.search);
  const idTraspaso = parametros.get('traspaso');
  if (idTraspaso !== null) {
    // Se quita de la URL para que al recargar no se intente recoger otra vez
    window.history.replaceState(null, '', window.location.pathname);
    try {
      const traspaso = await recogerTraspaso(idTraspaso);
      if (traspaso !== null) {
        await crearDesdeArchivo(traspaso.archivo, `${traspaso.nombre}.wav`, traspaso.nombre);
        return;
      }
    } catch {
      // Si no está, se sigue como siempre
    }
    mostrarMensaje('No ha llegado el audio del sampler. Vuelve a intentarlo desde allí.');
  }
  const actual = leerJson(CLAVE_EDICION_ACTUAL);
  if (typeof actual === 'string' && $ediciones.get().some((resumen) => resumen.id === actual)) {
    await abrirEdicion(actual);
  }
};

// --- Historial ---

type Despues = (antes: { duracion: number }, despues: { duracion: number }) => void;

/** Añade una operación detrás de la posición actual (lo que se podía rehacer se descarta). */
const hacer = (operacion: Operacion, despues: Despues, texto = 'Procesando…'): Promise<void> =>
  enFila(async () => {
    const id = $idEdicion.get();
    const edicion = $edicion.get();
    if (id === null || edicion === null) return;
    pararReproduccion();
    const descartadas = edicion.operaciones.slice(edicion.posicion);
    const operaciones = [...edicion.operaciones.slice(0, edicion.posicion), operacion];
    const nueva: ProyectoEdicion = {
      ...edicion,
      operaciones,
      posicion: operaciones.length,
      modificadoEn: new Date().toISOString(),
    };
    const duracionAntes = duracionActual();
    motor.cambiarOperaciones(operaciones);
    let sonido: Sonido;
    try {
      sonido = await conAviso(texto, () => motor.estadoEn(operaciones.length));
    } catch {
      motor.cambiarOperaciones(edicion.operaciones);
      mostrarMensaje('No se ha podido aplicar la operación.');
      return;
    }
    if ($idEdicion.get() !== id) return;
    // Lo copiado de un paso que ya no existe deja de valer
    const portapapeles = $portapapeles.get();
    if (portapapeles !== null && portapapeles.paso > edicion.posicion) $portapapeles.set(null);
    $edicion.set(nueva);
    $sonido.set(sonido);
    despues({ duracion: duracionAntes }, { duracion: duracionDe(sonido) });
    $cursor.set(limitar($cursor.get(), 0, duracionDe(sonido)));
    // Las grabaciones de lo descartado ya no se pueden recuperar
    const huerfanas = descartadas.flatMap((descartada) =>
      descartada.tipo === 'grabar' ? [descartada.idAudio] : [],
    );
    for (const idAudio of huerfanas) archivos.delete(idAudio);
    void borrarAudiosHuerfanos(huerfanas).catch(() => undefined);
    await guardar();
  });

/** Va a un paso del historial: 0 es el original. */
export const irAPaso = (paso: number): Promise<void> =>
  enFila(async () => {
    const id = $idEdicion.get();
    const edicion = $edicion.get();
    if (id === null || edicion === null) return;
    const destino = limitar(Math.round(paso), 0, edicion.operaciones.length);
    if (destino === edicion.posicion) return;
    pararReproduccion();
    let sonido: Sonido;
    try {
      sonido = await conAviso('Reconstruyendo…', () => motor.estadoEn(destino));
    } catch {
      mostrarMensaje('No se ha podido ir a ese paso.');
      return;
    }
    if ($idEdicion.get() !== id) return;
    $edicion.set({ ...edicion, posicion: destino });
    $sonido.set(sonido);
    ponerSeleccion($seleccion.get());
    $cursor.set(limitar($cursor.get(), 0, duracionDe(sonido)));
    await guardar();
  });

export const deshacer = (): Promise<void> => irAPaso(($edicion.get()?.posicion ?? 0) - 1);
export const rehacer = (): Promise<void> => irAPaso(($edicion.get()?.posicion ?? 0) + 1);

// --- Operaciones ---

const mantenerSeleccion: Despues = () => undefined;

/** Tras insertar algo en `en` (o en lugar de `reemplazar`), se selecciona lo insertado. */
const seleccionarInsertado =
  (en: number, reemplazar: Tramo | null): Despues =>
  (antes, despues) => {
    const inicio = reemplazar?.inicio ?? en;
    const fin = (reemplazar?.fin ?? en) + despues.duracion - antes.duracion;
    ponerSeleccion({ inicio, fin });
    $cursor.set(inicio);
  };

export const borrarSeleccion = (): Promise<void> => {
  const seleccion = $seleccion.get();
  if (seleccion === null) return Promise.resolve();
  return hacer({ tipo: 'borrar', tramo: seleccion }, () => {
    $seleccion.set(null);
    $cursor.set(seleccion.inicio);
  });
};

export const recortarASeleccion = (): Promise<void> => {
  const seleccion = $seleccion.get();
  if (seleccion === null) return Promise.resolve();
  return hacer({ tipo: 'recortar', tramo: seleccion }, () => {
    $seleccion.set(null);
    $cursor.set(0);
  });
};

export const copiar = (): void => {
  const seleccion = $seleccion.get();
  const edicion = $edicion.get();
  if (seleccion === null || edicion === null) return;
  $portapapeles.set({ paso: edicion.posicion, tramo: seleccion });
  mostrarMensaje('Copiado');
};

export const cortar = (): Promise<void> => {
  if ($seleccion.get() === null) return Promise.resolve();
  copiar();
  return borrarSeleccion();
};

/** Pega en el cursor o, si hay selección, en su lugar. */
export const pegar = (): Promise<void> => {
  const portapapeles = $portapapeles.get();
  if (portapapeles === null) return Promise.resolve();
  const en = $cursor.get();
  const reemplazar = $seleccion.get();
  return hacer(
    { tipo: 'pegar', en, reemplazar, fuente: portapapeles },
    seleccionarInsertado(en, reemplazar),
  );
};

export const silenciar = (): Promise<void> =>
  hacer({ tipo: 'silenciar', tramo: tramoObjetivo() }, mantenerSeleccion);

export const insertarSilencio = (segundos: number): Promise<void> => {
  const duracion = limitar(segundos, LIMITES.silencio.minimo, LIMITES.silencio.maximo);
  const en = $seleccion.get()?.inicio ?? $cursor.get();
  return hacer({ tipo: 'insertarSilencio', en, duracion }, seleccionarInsertado(en, null));
};

export const aplicarGanancia = (db: number): Promise<void> => {
  const valor = limitar(db, LIMITES.ganancia.minimo, LIMITES.ganancia.maximo);
  if (valor === 0) return Promise.resolve();
  return hacer({ tipo: 'ganancia', tramo: tramoObjetivo(), db: valor }, mantenerSeleccion);
};

export const normalizar = (picoDb: number): Promise<void> =>
  hacer(
    {
      tipo: 'normalizar',
      tramo: tramoObjetivo(),
      picoDb: limitar(picoDb, LIMITES.normalizar.minimo, LIMITES.normalizar.maximo),
    },
    mantenerSeleccion,
  );

export const aplicarFundido = (direccion: DireccionFundido, curva: Curva): Promise<void> =>
  hacer({ tipo: 'fundido', tramo: tramoObjetivo(), direccion, curva }, mantenerSeleccion);

export const quitarDc = (): Promise<void> =>
  hacer({ tipo: 'quitarDc', tramo: tramoObjetivo() }, mantenerSeleccion);

export const invertir = (): Promise<void> =>
  hacer({ tipo: 'invertir', tramo: tramoObjetivo() }, mantenerSeleccion);

/** `velocidad` 1,25 = un 25 % más rápido. El tono va aparte, en semitonos. */
export const aplicarTempoTono = (velocidad: number, semitonos: number): Promise<void> => {
  const v = limitar(velocidad, LIMITES.velocidad.minimo, LIMITES.velocidad.maximo);
  const s = limitar(semitonos, LIMITES.semitonos.minimo, LIMITES.semitonos.maximo);
  if (Math.abs(v - 1) < 1e-6 && Math.abs(s) < 1e-6) return Promise.resolve();
  const tramo = tramoObjetivo();
  return hacer(
    { tipo: 'tempoTono', tramo, velocidad: v, semitonos: s },
    seleccionarInsertado(tramo.inicio, tramo),
    'Cambiando el tempo y el tono…',
  );
};

export const aplicarFiltro = (filtro: Filtro, frecuencia: number): Promise<void> =>
  hacer(
    {
      tipo: 'filtro',
      tramo: tramoObjetivo(),
      filtro,
      frecuencia: limitar(frecuencia, LIMITES.frecuencia.minimo, LIMITES.frecuencia.maximo),
    },
    mantenerSeleccion,
  );

// --- Reproducción ---

export const pararReproduccion = (): void => {
  if (!$sonando.get()) return;
  detener();
  $sonando.set(false);
};

/** Suena la selección (en bucle si está activado) o, sin selección, desde el cursor. */
export const reproducir = (desde?: number): void => {
  const sonido = $sonido.get();
  if (sonido === null) return;
  const duracion = duracionDe(sonido);
  const seleccion = $seleccion.get();
  const [inicio, fin, bucle] =
    desde === undefined && seleccion !== null
      ? [seleccion.inicio, seleccion.fin, $bucle.get()]
      : [desde ?? $cursor.get(), duracion, false];
  if (fin - inicio <= 0) return;
  reproducirTramo(bufferDe(sonido), inicio, fin, bucle, () => $sonando.set(false));
  $sonando.set(true);
};

export const alternarReproduccion = (): void => {
  if ($sonando.get()) pararReproduccion();
  else reproducir();
};

export const alternarBucle = (): void => {
  $bucle.set(!$bucle.get());
  if ($sonando.get() && $seleccion.get() !== null) reproducir();
};

// --- Exportar y enviar ---

const wavDe = (tramo: Tramo): Blob | null => {
  const sonido = $sonido.get();
  if (sonido === null || tramo.fin <= tramo.inicio) return null;
  // Sin fundido: se exporta exactamente lo que hay
  return new Blob([codificarWav(sonido, tramo.inicio, tramo.fin, 0)], { type: 'audio/wav' });
};

export const exportarWav = (soloSeleccion: boolean): void => {
  const edicion = $edicion.get();
  const seleccion = $seleccion.get();
  if (edicion === null) return;
  const tramo =
    soloSeleccion && seleccion !== null ? seleccion : { inicio: 0, fin: duracionActual() };
  const wav = wavDe(tramo);
  if (wav === null) return;
  const nombre =
    soloSeleccion && seleccion !== null ? `${edicion.nombre} - selección` : edicion.nombre;
  descargarArchivo(wav, nombreArchivoSeguro(nombre, 'wav'));
};

/** Abre el sampler con un proyecto nuevo hecho con este audio (o con la selección). */
export const enviarAlSampler = async (): Promise<void> => {
  const edicion = $edicion.get();
  if (edicion === null) return;
  const seleccion = $seleccion.get();
  const wav = wavDe(seleccion ?? { inicio: 0, fin: duracionActual() });
  if (wav === null) return;
  pararReproduccion();
  try {
    const id = await guardarTraspaso({ nombre: edicion.nombre, archivo: wav });
    window.location.href = `/sampler?traspaso=${encodeURIComponent(id)}`;
  } catch {
    mostrarMensaje('No se ha podido pasar el audio al sampler.');
  }
};

// --- Grabar ---

let grabadora: Grabadora | null = null;

export const refrescarEntradas = async (): Promise<void> => {
  try {
    const entradas = await listarEntradas();
    $entradas.set(entradas);
    const elegida = $idEntrada.get();
    if (elegida !== null && !entradas.some((entrada) => entrada.id === elegida))
      $idEntrada.set(null);
  } catch {
    $entradas.set([]);
  }
};

export const elegirEntrada = (id: string | null): void => $idEntrada.set(id);

export const empezarAGrabar = async (): Promise<void> => {
  if ($grabacion.get().tipo !== 'inactivo') return;
  if (navigator.mediaDevices?.getUserMedia === undefined) {
    mostrarMensaje('Este navegador no deja grabar audio.');
    return;
  }
  pararReproduccion();
  $grabacion.set({ tipo: 'preparando' });
  try {
    grabadora = await empezarGrabacion($idEntrada.get(), {
      alAvanzar: (segundos, pico) => $grabacion.set({ tipo: 'grabando', segundos, pico }),
    });
    $grabacion.set({ tipo: 'grabando', segundos: 0, pico: 0 });
    // Con el permiso concedido ya se ven los nombres de las entradas
    void refrescarEntradas();
  } catch (error) {
    grabadora = null;
    $grabacion.set({ tipo: 'inactivo' });
    const denegado = error instanceof DOMException && error.name === 'NotAllowedError';
    mostrarMensaje(
      denegado
        ? 'Sin permiso para el micrófono: actívalo en la barra de direcciones del navegador.'
        : 'No se ha podido empezar a grabar con esa entrada.',
    );
  }
};

export const cancelarGrabacion = (): void => {
  grabadora?.cancelar();
  grabadora = null;
  $grabacion.set({ tipo: 'inactivo' });
};

const fechaCorta = (): string =>
  new Date().toLocaleString('es', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

/**
 * Para y se queda con lo grabado. Con una edición abierta, se inserta en el cursor (o en
 * lugar de la selección); si no, se crea una edición nueva con la grabación.
 */
export const pararGrabacion = async (): Promise<void> => {
  if (grabadora === null) return;
  const sonido = grabadora.parar();
  grabadora = null;
  $grabacion.set({ tipo: 'inactivo' });
  const duracion = duracionDe(sonido);
  if (duracion < 0.05) {
    mostrarMensaje('La grabación ha salido vacía.');
    return;
  }
  const archivo = new Blob([codificarWav(sonido, 0, duracion, 0)], { type: 'audio/wav' });
  const nombre = `Grabación ${fechaCorta()}`;

  if ($edicion.get() === null) {
    await crearDesdeArchivo(archivo, `${nombre}.wav`, nombre);
    return;
  }
  const idAudio = crearId();
  archivos.set(idAudio, archivo);
  try {
    await guardarAudio(idAudio, archivo);
  } catch {
    mostrarMensaje('No se ha podido guardar la grabación en el navegador.');
  }
  const en = $cursor.get();
  const reemplazar = $seleccion.get();
  await hacer(
    { tipo: 'grabar', en, reemplazar, idAudio },
    seleccionarInsertado(en, reemplazar),
    'Insertando la grabación…',
  );
};
