import { useStore } from '@nanostores/react';
import { useStorePersistido } from '@/hooks/useStorePersistido';
import { mostrarMensaje } from '@/stores/interfaz';
import { $historial, $ultimoCopiado, marcarFunciono } from '@/stores/persistencia';
import type { EntradaHistorial } from '@/tipos/filtros';

const SIN_ENTRADAS: EntradaHistorial[] = [];

const claseBoton =
  'rounded-md border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento';

/** Valorar el último prompt copiado sin bajar al historial. */
export const ValoracionRapida = () => {
  const idUltimo = useStore($ultimoCopiado);
  const historial = useStorePersistido($historial, SIN_ENTRADAS);
  const entrada = historial.find((elemento) => elemento.id === idUltimo);
  if (entrada === undefined) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-borde bg-fondo/60 px-3 py-2 text-sm">
      <span className="text-texto">¿Funcionó el último prompt copiado?</span>
      <div className="ml-auto flex gap-1.5">
        <button
          type="button"
          aria-pressed={entrada.funciono}
          onClick={() => {
            marcarFunciono(entrada.id, true);
            mostrarMensaje('Marcado como "Funcionó"');
          }}
          className={`${claseBoton} ${
            entrada.funciono
              ? 'border-salvia bg-salvia/15 text-salvia-claro'
              : 'border-borde-fuerte text-texto hover:bg-superficie'
          }`}
        >
          <span aria-hidden="true">👍 </span>Sí
        </button>
        <button
          type="button"
          onClick={() => {
            marcarFunciono(entrada.id, false);
            $ultimoCopiado.set(null);
            mostrarMensaje('Anotado. Prueba una variación rápida');
          }}
          className={`${claseBoton} border-borde-fuerte text-texto hover:bg-superficie`}
        >
          <span aria-hidden="true">👎 </span>No
        </button>
        <button
          type="button"
          onClick={() => $ultimoCopiado.set(null)}
          aria-label="Cerrar valoración"
          className={`${claseBoton} border-transparent text-texto-suave hover:bg-superficie`}
        >
          ✕
        </button>
      </div>
    </div>
  );
};
