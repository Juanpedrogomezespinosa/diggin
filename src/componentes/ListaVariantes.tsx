import { LineaTiempo } from '@/componentes/LineaTiempo';
import { BotonCopiar } from '@/componentes/ui/BotonCopiar';
import { claseBoton } from '@/componentes/ui/clases';
import { construirPrompt } from '@/lib/construirPrompt';
import { resumenFiltros } from '@/lib/resumen';
import { $filtros } from '@/stores/generador';
import { mostrarMensaje } from '@/stores/interfaz';
import { registrarEnHistorial } from '@/stores/persistencia';
import type { Filtros } from '@/tipos/filtros';

type Props = {
  variantes: readonly Filtros[];
};

/** Lleva una variación al editor y sube al principio de la página para verla. */
const editar = (variante: Filtros, numero: number): void => {
  $filtros.set(variante);
  mostrarMensaje(`Variación ${numero} cargada en el editor`);
  window.scrollTo({ top: 0, behavior: 'smooth' });
};

/** Variaciones con su línea de tiempo y botones para editar o copiar. */
export const ListaVariantes = ({ variantes }: Props) => (
  <ol className="grid gap-3 md:grid-cols-2">
    {variantes.map((variante, indice) => {
      const resultado = construirPrompt(variante);
      const numero = indice + 1;
      return (
        <li
          key={`${variante.semilla ?? 0}-${variante.tonica}-${variante.bpm}-${indice}`}
          className="space-y-3 rounded-lg border border-borde bg-fondo/60 p-3"
        >
          <p className="text-sm font-medium">
            <span className="text-texto-suave">{numero}. </span>
            {resumenFiltros(variante)}
          </p>
          <LineaTiempo tramos={resultado.tramos} duracionSegundos={resultado.duracionSegundos} />
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={claseBoton} onClick={() => editar(variante, numero)}>
              Editar
            </button>
            <BotonCopiar
              texto={resultado.prompt}
              etiqueta={`prompt de la variación ${numero}`}
              alCopiar={() => registrarEnHistorial(variante, resultado)}
            />
          </div>
        </li>
      );
    })}
  </ol>
);
