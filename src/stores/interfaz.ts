import { atom } from 'nanostores';
import { idBloque, type BloquePanel } from '@/lib/resumen';

// Estado de la interfaz compartido entre islas (no se guarda en localStorage).

export const PESTANAS = ['sonido', 'estructura'] as const;
export type Pestana = (typeof PESTANAS)[number];

/** Pestaña activa de la columna izquierda. */
export const $pestana = atom<Pestana>('sonido');

export type Mensaje = { texto: string; id: number };

/** Mensaje breve que se muestra arriba de la pantalla. null = ninguno. */
export const $mensaje = atom<Mensaje | null>(null);

export const mostrarMensaje = (texto: string): void => {
  // El id cambia en cada llamada para que el mismo texto vuelva a mostrarse
  $mensaje.set({ texto, id: Date.now() });
};

export const ocultarMensaje = (): void => {
  $mensaje.set(null);
};

/** Abre la pestaña "Sonido" y lleva el foco al bloque indicado. */
export const irABloque = (bloque: BloquePanel): void => {
  $pestana.set('sonido');
  // Se espera un ciclo para que la pestaña se haya pintado
  window.setTimeout(() => {
    const elemento = document.getElementById(idBloque(bloque));
    if (elemento === null) return;
    elemento.scrollIntoView({ behavior: 'smooth', block: 'start' });
    elemento.querySelector<HTMLElement>('input, select, button')?.focus({ preventScroll: true });
  }, 0);
};
