import { useStore } from '@nanostores/react';
import { CampoCopiable } from '@/componentes/ui/CampoCopiable';
import { clasePanel } from '@/componentes/ui/clases';
import { formatearTiempo } from '@/lib/duracion';
import { $filtros, $resultado } from '@/stores/generador';
import { registrarEnHistorial } from '@/stores/persistencia';

export const ResultadoPrompt = () => {
  const resultado = useStore($resultado);
  const { prompt, ajustes, avisos, duracionSegundos } = resultado;

  const filasAjustes: [string, string][] = [
    ['Duración', ajustes.duracion],
    ['Voces', ajustes.voces],
    ['Género', ajustes.genero],
  ];

  return (
    <section aria-labelledby="titulo-resultado" className={clasePanel}>
      <h2 id="titulo-resultado" className="text-lg font-semibold">
        Prompt para Gemini
      </h2>

      <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
        <p className="mb-2 text-xs font-semibold tracking-wide text-zinc-400 uppercase">
          Ajustes en Gemini
        </p>
        <dl className="grid grid-cols-3 gap-2 text-sm">
          {filasAjustes.map(([nombre, valor]) => (
            <div key={nombre}>
              <dt className="text-xs text-zinc-500">{nombre}</dt>
              <dd className="font-medium text-emerald-200">{valor}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div role="status" aria-live="polite">
        {avisos.length > 0 && (
          <ul className="space-y-1 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200">
            {avisos.map((aviso) => (
              <li key={aviso} className="flex gap-2">
                <span aria-hidden="true">⚠</span>
                <span>{aviso}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <CampoCopiable
        etiqueta="Prompt"
        valor={prompt}
        multilinea
        alCopiar={() => registrarEnHistorial($filtros.get(), resultado)}
      />
      <p className="-mt-2 text-xs text-zinc-500">
        Duración de la estructura: {formatearTiempo(duracionSegundos)} · Al copiar el prompt se
        guarda en el historial.
      </p>
    </section>
  );
};
