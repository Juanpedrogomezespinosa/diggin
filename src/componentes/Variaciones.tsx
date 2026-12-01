import { ETIQUETAS_VARIACION, VARIACIONES } from '@/lib/variaciones';
import { variar } from '@/stores/generador';

/** Botones para iterar sin volver a los filtros. */
export const Variaciones = () => (
  <div role="group" aria-label="Variaciones rápidas" className="flex flex-wrap gap-1.5">
    {VARIACIONES.map((variacion) => (
      <button
        key={variacion}
        type="button"
        onClick={() => variar(variacion)}
        className="rounded-full border border-borde-fuerte bg-superficie px-3 py-1 text-xs font-medium text-texto transition-colors hover:border-acento hover:text-acento-claro focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento"
      >
        {ETIQUETAS_VARIACION[variacion]}
      </button>
    ))}
  </div>
);
