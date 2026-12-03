import { useStore } from '@nanostores/react';
import { clasePanel } from '@/componentes/ui/clases';
import { describirOperacion } from '@/lib/editor/formato';
import { $edicion, $estado, irAPaso } from '@/stores/editor';

/**
 * Lista de lo hecho, con el paso actual marcado. Se puede saltar a cualquier paso; lo que
 * queda por detrás se puede rehacer hasta que se haga algo nuevo.
 */
export const HistorialEdicion = () => {
  const edicion = useStore($edicion);
  const estado = useStore($estado);
  if (edicion === null) return null;
  const { operaciones, posicion } = edicion;
  const pasos = [
    { paso: 0, texto: `Original · ${edicion.nombreOriginal}` },
    ...operaciones.map((operacion, indice) => ({
      paso: indice + 1,
      texto: describirOperacion(operacion),
    })),
  ];

  return (
    <section aria-labelledby="titulo-historial-edicion" className={`${clasePanel} !space-y-2`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="titulo-historial-edicion" className="text-lg font-semibold">
          Historial
        </h2>
        <p className="text-xs text-texto-suave">
          Paso {posicion} de {operaciones.length}. Clic en un paso para volver a él.
        </p>
      </div>
      <ol className="max-h-72 space-y-0.5 overflow-y-auto pr-1 text-sm">
        {pasos.map(({ paso, texto }) => {
          const actual = paso === posicion;
          const futuro = paso > posicion;
          return (
            <li key={paso}>
              <button
                type="button"
                disabled={estado.tipo === 'cargando'}
                aria-current={actual ? 'step' : undefined}
                onClick={() => void irAPaso(paso)}
                className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left transition-colors hover:bg-superficie-alta ${
                  actual
                    ? 'bg-acento/15 font-medium text-texto'
                    : futuro
                      ? 'text-texto-suave/60 line-through decoration-texto-suave/30'
                      : 'text-texto-suave'
                }`}
              >
                <span className="w-6 shrink-0 text-right font-mono text-xs">{paso}</span>
                <span className="truncate">{texto}</span>
                {futuro && <span className="ml-auto shrink-0 text-xs no-underline">rehacer</span>}
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
};
