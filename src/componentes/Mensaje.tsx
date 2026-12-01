import { useEffect } from 'react';
import { useStorePersistido } from '@/hooks/useStorePersistido';
import { $mensaje, ocultarMensaje } from '@/stores/interfaz';

/** Tiempo que se muestra un mensaje, en milisegundos. */
const DURACION_MENSAJE = 2500;

/** Mensaje breve en la parte superior de la pantalla ("Prompt copiado"…). */
export const Mensaje = () => {
  // Puede emitirse un mensaje antes de que esta isla se hidrate (al abrir un enlace compartido)
  const mensaje = useStorePersistido($mensaje, null);

  useEffect(() => {
    if (mensaje === null) return;
    const temporizador = window.setTimeout(ocultarMensaje, DURACION_MENSAJE);
    return () => window.clearTimeout(temporizador);
  }, [mensaje]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-4 z-40 flex justify-center px-4"
    >
      {mensaje !== null && (
        <p
          key={mensaje.id}
          className="rounded-lg border border-salvia bg-panel px-4 py-2 text-sm text-texto shadow-lg shadow-black/40"
        >
          {mensaje.texto}
        </p>
      )}
    </div>
  );
};
