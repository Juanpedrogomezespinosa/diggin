import { useStore } from '@nanostores/react';
import { useEffect } from 'react';
import { $deshacer, descartarDeshacer, deshacerRegeneracion } from '@/stores/generador';

/** Tiempo que se muestra el aviso, en milisegundos. */
const DURACION_AVISO = 8000;

/** Aviso flotante para deshacer una regeneración que ha borrado retoques manuales. */
export const AvisoDeshacer = () => {
  const anterior = useStore($deshacer);

  useEffect(() => {
    if (anterior === null) return;
    const temporizador = window.setTimeout(descartarDeshacer, DURACION_AVISO);
    return () => window.clearTimeout(temporizador);
  }, [anterior]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-20 z-30 flex justify-center px-4 lg:bottom-6"
    >
      {anterior !== null && (
        <div className="pointer-events-auto flex items-center gap-3 rounded-lg border border-borde-fuerte bg-panel px-4 py-2.5 text-sm shadow-lg shadow-black/40">
          <span>Secciones regeneradas: se han perdido tus retoques.</span>
          <button
            type="button"
            onClick={deshacerRegeneracion}
            className="rounded-md px-2 py-1 font-semibold text-acento-claro hover:bg-superficie focus-visible:outline-2 focus-visible:outline-acento"
          >
            Deshacer
          </button>
          <button
            type="button"
            onClick={descartarDeshacer}
            aria-label="Cerrar aviso"
            className="rounded-md px-1.5 py-1 text-texto-suave hover:bg-superficie focus-visible:outline-2 focus-visible:outline-acento"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
};
