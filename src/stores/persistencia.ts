import { atom } from 'nanostores';
import {
  CLAVE_HISTORIAL,
  CLAVE_PRESETS,
  LIMITE_HISTORIAL,
  escribirJson,
  leerHistorial,
  leerPresets,
} from '@/lib/almacenamiento';
import type { EntradaHistorial, Filtros, Preset, ResultadoPrompt } from '@/tipos/filtros';

export const $presets = atom<Preset[]>([]);
export const $historial = atom<EntradaHistorial[]>([]);

let cargado = false;

/**
 * Carga presets e historial desde localStorage y empieza a guardar los cambios.
 * Las islas la llaman a través de useStorePersistido para no romper la hidratación.
 */
export const cargarPersistencia = (): void => {
  if (cargado || typeof window === 'undefined') return;
  cargado = true;
  $presets.set(leerPresets());
  $historial.set(leerHistorial());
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
  if (historial[0]?.prompt === resultado.prompt) return;
  const entrada: EntradaHistorial = {
    id: crypto.randomUUID(),
    fecha: Date.now(),
    filtros,
    prompt: resultado.prompt,
    duracionSegundos: resultado.duracionSegundos,
    funciono: false,
  };
  $historial.set([entrada, ...historial].slice(0, LIMITE_HISTORIAL));
};

export const marcarFunciono = (id: string, funciono: boolean): void => {
  $historial.set(
    $historial.get().map((entrada) => (entrada.id === id ? { ...entrada, funciono } : entrada)),
  );
};

export const vaciarHistorial = (): void => {
  $historial.set([]);
};
