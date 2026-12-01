import { crearEnlace } from '@/lib/enlace';
import { copiarTexto } from '@/lib/portapapeles';
import { $filtros, $resultado } from '@/stores/generador';
import { mostrarMensaje } from '@/stores/interfaz';
import { registrarEnHistorial } from '@/stores/persistencia';

export const URL_GEMINI = 'https://gemini.google.com/app';

/**
 * Copia el prompt actual y lo guarda en el historial. Con abrirGemini, además
 * abre Gemini en otra pestaña (después de copiar: si se abre antes, la página
 * pierde el foco y el navegador bloquea el portapapeles).
 */
export const copiarPromptActual = async (abrirGemini: boolean): Promise<void> => {
  const resultado = $resultado.get();
  const copiado = await copiarTexto(resultado.prompt);
  if (!copiado) {
    mostrarMensaje('No se pudo copiar: el navegador ha bloqueado el portapapeles');
    return;
  }
  registrarEnHistorial($filtros.get(), resultado);
  if (abrirGemini) {
    window.open(URL_GEMINI, '_blank', 'noopener,noreferrer');
    mostrarMensaje('Prompt copiado. Pégalo en Gemini → Música');
  } else {
    mostrarMensaje('Prompt copiado');
  }
};

/** Copia un enlace que abre la herramienta con la configuración actual. */
export const copiarEnlaceConfiguracion = async (): Promise<void> => {
  const enlace = crearEnlace($filtros.get(), window.location.origin + window.location.pathname);
  const copiado = await copiarTexto(enlace);
  mostrarMensaje(
    copiado
      ? 'Enlace copiado: guárdalo o compártelo para recuperar esta configuración'
      : 'No se pudo copiar el enlace',
  );
};
