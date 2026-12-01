import { useState } from 'react';
import { ListaVariantes } from '@/componentes/ListaVariantes';
import { claseBoton, clasePanel } from '@/componentes/ui/clases';
import { generarSemilla, generarSorpresa } from '@/lib/aleatorio';
import { $bloqueos, $filtros } from '@/stores/generador';
import type { Filtros } from '@/tipos/filtros';

/** Número de variaciones por lote. */
const TAMANO_LOTE = 4;

/**
 * Genera varias variaciones a la vez (con la sorpresa y sus candados), cada una
 * con su botón de copiar. Pensado para sesiones en las que generas varios samples seguidos.
 */
export const PanelLote = () => {
  const [variantes, setVariantes] = useState<Filtros[]>([]);

  const generarLote = (): void => {
    const base = generarSemilla();
    const actuales = $filtros.get();
    const bloqueos = $bloqueos.get();
    setVariantes(
      Array.from({ length: TAMANO_LOTE }, (_, indice) =>
        generarSorpresa(actuales, base + indice, bloqueos),
      ),
    );
  };

  return (
    <section aria-labelledby="titulo-lote" className={clasePanel}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="titulo-lote" className="text-lg font-semibold">
            Variaciones en lote
          </h2>
          <p className="text-xs text-texto-suave">
            {TAMANO_LOTE} prompts a partir de tu configuración. Respeta los candados de la sorpresa.
          </p>
        </div>
        <button type="button" className={claseBoton} onClick={generarLote}>
          {variantes.length === 0 ? `Generar ${TAMANO_LOTE} variaciones` : `Otras ${TAMANO_LOTE}`}
        </button>
      </div>

      {variantes.length > 0 && <ListaVariantes variantes={variantes} />}
    </section>
  );
};
