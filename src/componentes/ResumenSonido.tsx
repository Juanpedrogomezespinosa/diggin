import { useFiltros } from '@/hooks/useGenerador';
import { etiquetasResumen } from '@/lib/resumen';
import { irABloque } from '@/stores/interfaz';

/** Etiquetas con el sonido actual. Al pulsar una, salta a su bloque en "Sonido". */
export const ResumenSonido = () => {
  const filtros = useFiltros();
  return (
    <ul aria-label="Resumen del sonido" className="flex flex-wrap gap-1.5">
      {etiquetasResumen(filtros).map(({ texto, bloque }) => (
        <li key={bloque}>
          <button
            type="button"
            onClick={() => irABloque(bloque)}
            title="Ir a este ajuste"
            className="rounded-md bg-superficie px-2 py-0.5 text-xs text-texto transition-colors hover:bg-superficie-alta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento"
          >
            {texto}
          </button>
        </li>
      ))}
    </ul>
  );
};
