import { useEffect } from 'react';
import { generarSemilla } from '@/lib/aleatorio';
import { copiarPromptActual } from '@/stores/acciones';
import { aplicarSorpresa } from '@/stores/generador';
import { $pestana, mostrarMensaje } from '@/stores/interfaz';
import { tecladoDe } from '@/stores/ventanas';

/** Tipos de input en los que sí se escribe texto: ahí no se interceptan las teclas sueltas. */
const INPUTS_SIN_TEXTO = ['checkbox', 'radio', 'range', 'button', 'submit', 'reset'];

const estaEscribiendo = (objetivo: EventTarget | null): boolean => {
  if (!(objetivo instanceof HTMLElement)) return false;
  if (objetivo instanceof HTMLInputElement) return !INPUTS_SIN_TEXTO.includes(objetivo.type);
  return (
    objetivo instanceof HTMLTextAreaElement ||
    objetivo instanceof HTMLSelectElement ||
    objetivo.isContentEditable
  );
};

/**
 * Atajos de teclado globales:
 * ⌘/Ctrl + Enter copia el prompt · G copia y abre Gemini · S sorpresa · 1 y 2 cambian de pestaña.
 */
export const Atajos = () => {
  useEffect(() => {
    const alPulsar = (evento: KeyboardEvent): void => {
      // En el estudio, las teclas son de la ventana con teclado propio que esté delante
      if (!tecladoDe('prompts')) return;
      if ((evento.metaKey || evento.ctrlKey) && evento.key === 'Enter') {
        evento.preventDefault();
        void copiarPromptActual(false);
        return;
      }
      if (evento.metaKey || evento.ctrlKey || evento.altKey || estaEscribiendo(evento.target)) {
        return;
      }
      switch (evento.key.toLowerCase()) {
        case 'g':
          void copiarPromptActual(true);
          break;
        case 's':
          aplicarSorpresa(generarSemilla());
          mostrarMensaje('Sorpresa aplicada');
          break;
        case '1':
          $pestana.set('sonido');
          break;
        case '2':
          $pestana.set('estructura');
          break;
        default:
          return;
      }
      evento.preventDefault();
    };

    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  }, []);

  return null;
};
