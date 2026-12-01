import { LineaTiempo } from '@/componentes/LineaTiempo';
import { ResumenSonido } from '@/componentes/ResumenSonido';
import { ValoracionRapida } from '@/componentes/ValoracionRapida';
import { Variaciones } from '@/componentes/Variaciones';
import { BotonCopiar } from '@/componentes/ui/BotonCopiar';
import { clasePanel } from '@/componentes/ui/clases';
import { useResultado } from '@/hooks/useGenerador';
import { formatearTiempo } from '@/lib/duracion';
import { copiarEnlaceConfiguracion, copiarPromptActual } from '@/stores/acciones';
import { $filtros, $resultado } from '@/stores/generador';
import { registrarEnHistorial } from '@/stores/persistencia';

/** Al copiar, el prompt se guarda en el historial con los filtros actuales. */
const alCopiar = (): void => registrarEnHistorial($filtros.get(), $resultado.get());

type PropsBotonGemini = {
  compacto?: boolean;
};

/** Copia el prompt y abre Gemini en otra pestaña. */
const BotonGemini = ({ compacto = false }: PropsBotonGemini) => (
  <button
    type="button"
    onClick={() => void copiarPromptActual(true)}
    title="Atajo: G"
    className="shrink-0 rounded-lg border border-acento/60 px-4 py-2 text-sm font-semibold text-acento-claro transition-colors hover:bg-acento/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento"
  >
    {compacto ? 'Gemini' : 'Copiar y abrir Gemini'} <span aria-hidden="true">↗</span>
    <span className="sr-only"> (se abre en otra pestaña)</span>
  </button>
);

export const ResultadoPrompt = () => {
  const { prompt, ajustes, avisos, duracionSegundos, tramos } = useResultado();

  const filasAjustes: [string, string][] = [
    ['Duración', ajustes.duracion],
    ['Voces', ajustes.voces],
    ['Género', ajustes.genero],
  ];

  return (
    <>
      <section aria-labelledby="titulo-resultado" className={clasePanel}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="titulo-resultado" className="text-lg font-semibold">
            Prompt para Gemini
          </h2>
          <div className="flex flex-wrap gap-2">
            <BotonCopiar
              texto={prompt}
              etiqueta="prompt"
              variante="principal"
              alCopiar={alCopiar}
            />
            <BotonGemini />
          </div>
        </div>

        <ResumenSonido />
        <LineaTiempo tramos={tramos} duracionSegundos={duracionSegundos} />
        <Variaciones />
        <ValoracionRapida />

        <div className="rounded-lg border border-borde bg-fondo/60 p-3">
          <p className="mb-2 text-xs font-semibold tracking-wide text-texto-suave uppercase">
            Ajustes en Gemini
          </p>
          <dl className="grid grid-cols-3 gap-2 text-sm">
            {filasAjustes.map(([nombre, valor]) => (
              <div key={nombre}>
                <dt className="text-xs text-texto-suave">{nombre}</dt>
                <dd className="font-medium text-acento-claro">{valor}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div role="status" aria-live="polite">
          {avisos.length > 0 && (
            <ul className="space-y-1 rounded-lg border border-aviso/40 bg-aviso/10 p-3 text-sm text-aviso">
              {avisos.map((aviso) => (
                <li key={aviso} className="flex gap-2">
                  <span aria-hidden="true">⚠</span>
                  <span>{aviso}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-lg border border-borde bg-fondo/60 p-3">
          <p className="mb-1.5 text-xs font-semibold tracking-wide text-texto-suave uppercase">
            Prompt
          </p>
          <p className="font-mono text-sm leading-relaxed break-words whitespace-pre-wrap text-texto">
            {prompt}
          </p>
        </div>
        <div className="-mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-texto-suave">
          <span>{prompt.length} caracteres · Al copiar se guarda en el historial</span>
          <button
            type="button"
            onClick={() => void copiarEnlaceConfiguracion()}
            className="rounded-md px-2 py-1 text-texto underline-offset-2 hover:text-acento-claro hover:underline focus-visible:outline-2 focus-visible:outline-acento"
          >
            Copiar enlace a esta configuración
          </button>
        </div>
      </section>

      {/* Móvil: barra fija para copiar sin hacer scroll hasta el prompt */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-borde bg-fondo/95 px-4 py-3 backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2">
          <p className="text-xs text-texto-suave">
            <span className="font-mono text-texto">{formatearTiempo(duracionSegundos)}</span> ·{' '}
            {ajustes.duracion}
          </p>
          <div className="flex gap-2">
            <BotonCopiar
              texto={prompt}
              etiqueta="prompt"
              variante="principal"
              alCopiar={alCopiar}
            />
            <BotonGemini compacto />
          </div>
        </div>
      </div>
    </>
  );
};
