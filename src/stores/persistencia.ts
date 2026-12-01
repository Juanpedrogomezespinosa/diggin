import { atom } from 'nanostores';
import {
  CLAVE_BLOQUEOS,
  CLAVE_HISTORIAL,
  CLAVE_PRESETS,
  CLAVE_SESION,
  LIMITE_HISTORIAL,
  LIMITE_NOTA,
  escribirJson,
  leerBloqueos,
  leerHistorial,
  leerPresets,
  leerSesion,
} from '@/lib/almacenamiento';
import { leerFiltrosDeHash } from '@/lib/enlace';
import { $bloqueos, $filtros } from '@/stores/generador';
import { mostrarMensaje } from '@/stores/interfaz';
import type { EntradaHistorial, Filtros, Preset, ResultadoPrompt } from '@/tipos/filtros';

export const $presets = atom<Preset[]>([]);
export const $historial = atom<EntradaHistorial[]>([]);

/** Id de la última entrada copiada, para valorarla sin bajar al historial. */
export const $ultimoCopiado = atom<string | null>(null);

let cargado = false;

/** Si la URL trae una configuración compartida, la carga y limpia el hash. */
const cargarDesdeEnlace = (): boolean => {
  const deEnlace = leerFiltrosDeHash(window.location.hash);
  if (deEnlace === null) return false;
  $filtros.set(deEnlace);
  // Se limpia el hash para que al recargar no se pise lo que hayas cambiado después
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  mostrarMensaje('Configuración cargada desde el enlace');
  return true;
};

/**
 * Carga la configuración (de un enlace compartido o de la última sesión), los
 * candados, los presets y el historial desde localStorage, y empieza a guardar
 * los cambios. Las islas la llaman a través de useStorePersistido para no
 * romper la hidratación.
 */
export const cargarPersistencia = (): void => {
  if (cargado || typeof window === 'undefined') return;
  cargado = true;

  if (!cargarDesdeEnlace()) {
    const sesion = leerSesion();
    if (sesion !== null) $filtros.set(sesion);
  }
  // Pegar un enlace en una pestaña donde la app ya está abierta solo cambia el hash
  window.addEventListener('hashchange', cargarDesdeEnlace);

  const bloqueos = leerBloqueos();
  if (bloqueos !== null) $bloqueos.set(bloqueos);
  $presets.set(leerPresets());
  $historial.set(leerHistorial());
  $filtros.listen((filtros) => escribirJson(CLAVE_SESION, filtros));
  $bloqueos.listen((lista) => escribirJson(CLAVE_BLOQUEOS, lista));
  $presets.listen((presets) => escribirJson(CLAVE_PRESETS, presets));
  $historial.listen((historial) => escribirJson(CLAVE_HISTORIAL, historial));
};

// --- Presets ---

/** Guarda un preset. Si ya existe uno con el mismo nombre, sustituye sus filtros. */
export const guardarPreset = (nombre: string, filtros: Filtros): void => {
  cargarPersistencia();
  const nombreLimpio = nombre.trim();
  if (nombreLimpio.length === 0) return;
  const presets = $presets.get();
  const existente = presets.find((preset) => preset.nombre === nombreLimpio);
  if (existente) {
    $presets.set(
      presets.map((preset) => (preset.id === existente.id ? { ...preset, filtros } : preset)),
    );
    return;
  }
  $presets.set([
    ...presets,
    { id: crypto.randomUUID(), nombre: nombreLimpio, filtros, creadoEn: Date.now() },
  ]);
};

export const borrarPreset = (id: string): void => {
  $presets.set($presets.get().filter((preset) => preset.id !== id));
};

// --- Historial ---

/** Añade una entrada al principio. No repite la entrada si el prompt es idéntico al último. */
export const registrarEnHistorial = (filtros: Filtros, resultado: ResultadoPrompt): void => {
  // Garantiza que no se sobrescribe un historial guardado que aún no se ha leído
  cargarPersistencia();
  const historial = $historial.get();
  const ultima = historial[0];
  if (ultima?.prompt === resultado.prompt) {
    $ultimoCopiado.set(ultima.id);
    return;
  }
  const entrada: EntradaHistorial = {
    id: crypto.randomUUID(),
    fecha: Date.now(),
    filtros,
    prompt: resultado.prompt,
    duracionSegundos: resultado.duracionSegundos,
    funciono: false,
    nota: '',
  };
  $historial.set([entrada, ...historial].slice(0, LIMITE_HISTORIAL));
  $ultimoCopiado.set(entrada.id);
};

export const marcarFunciono = (id: string, funciono: boolean): void => {
  $historial.set(
    $historial.get().map((entrada) => (entrada.id === id ? { ...entrada, funciono } : entrada)),
  );
};

export const vaciarHistorial = (): void => {
  $historial.set([]);
};

export const actualizarNota = (id: string, nota: string): void => {
  $historial.set(
    $historial
      .get()
      .map((entrada) =>
        entrada.id === id ? { ...entrada, nota: nota.slice(0, LIMITE_NOTA) } : entrada,
      ),
  );
};
