import { useId, useState } from 'react';
import { BotonCopiar } from '@/componentes/ui/BotonCopiar';
import { claseBoton, claseBotonPeligro, claseInput, clasePanel } from '@/componentes/ui/clases';
import { useStorePersistido } from '@/hooks/useStorePersistido';
import { LIMITE_HISTORIAL, LIMITE_NOTA } from '@/lib/almacenamiento';
import { formatearTiempo } from '@/lib/duracion';
import { resumenFiltros } from '@/lib/resumen';
import { $filtros } from '@/stores/generador';
import { $historial, actualizarNota, marcarFunciono, vaciarHistorial } from '@/stores/persistencia';
import { usarEntradaEnProyecto } from '@/stores/promptsProyecto';
import type { EntradaHistorial } from '@/tipos/filtros';

const formatoFecha = new Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeStyle: 'short' });

const SIN_ENTRADAS: EntradaHistorial[] = [];

type PropsEntrada = {
  entrada: EntradaHistorial;
};

const Entrada = ({ entrada }: PropsEntrada) => {
  const idNota = useId();
  return (
    <li
      className={`space-y-2 rounded-lg border p-3 ${entrada.funciono ? 'border-salvia' : 'border-borde'} bg-fondo/60`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">{resumenFiltros(entrada.filtros)}</span>
        <time dateTime={new Date(entrada.fecha).toISOString()} className="text-xs text-texto-suave">
          {formatoFecha.format(entrada.fecha)} · {formatearTiempo(entrada.duracionSegundos)}
        </time>
      </div>
      <details>
        <summary className="cursor-pointer text-xs text-texto-suave">Ver prompt</summary>
        <p className="mt-1 font-mono text-xs break-words whitespace-pre-wrap text-texto">
          {entrada.prompt}
        </p>
      </details>
      <div>
        <label htmlFor={idNota} className="sr-only">
          Nota sobre el resultado
        </label>
        <input
          id={idNota}
          type="text"
          maxLength={LIMITE_NOTA}
          placeholder="Nota: qué salió, qué cambiar…"
          value={entrada.nota}
          onChange={(evento) => actualizarNota(entrada.id, evento.target.value)}
          className={claseInput}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm text-texto">
          <input
            type="checkbox"
            checked={entrada.funciono}
            onChange={(evento) => marcarFunciono(entrada.id, evento.target.checked)}
            className="size-4 accent-acento"
          />
          Funcionó en Gemini
        </label>
        <div className="flex gap-2">
          <button
            type="button"
            className={claseBoton}
            onClick={() => $filtros.set(entrada.filtros)}
          >
            Restaurar filtros
          </button>
          <button
            type="button"
            className={claseBoton}
            onClick={() => usarEntradaEnProyecto(entrada.id)}
            title="El prompt queda guardado en el proyecto y el sampler corta por secciones el audio que cargues"
          >
            Usar en este proyecto
          </button>
          <BotonCopiar texto={entrada.prompt} etiqueta="prompt del historial" />
        </div>
      </div>
    </li>
  );
};

export const PanelHistorial = () => {
  const historial = useStorePersistido($historial, SIN_ENTRADAS);
  const [confirmarVaciar, setConfirmarVaciar] = useState(false);
  const [soloFuncionaron, setSoloFuncionaron] = useState(false);

  const visibles = soloFuncionaron ? historial.filter((entrada) => entrada.funciono) : historial;

  return (
    <section aria-labelledby="titulo-historial" className={clasePanel}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="titulo-historial" className="text-lg font-semibold">
          Historial{' '}
          <span className="text-sm font-normal text-texto-suave">
            ({historial.length}/{LIMITE_HISTORIAL})
          </span>
        </h2>
        {historial.length > 0 &&
          (confirmarVaciar ? (
            <div className="flex gap-2">
              <button
                type="button"
                className={claseBotonPeligro}
                onClick={() => {
                  vaciarHistorial();
                  setConfirmarVaciar(false);
                }}
              >
                Confirmar vaciado
              </button>
              <button
                type="button"
                className={claseBoton}
                onClick={() => setConfirmarVaciar(false)}
              >
                Cancelar
              </button>
            </div>
          ) : (
            <button type="button" className={claseBoton} onClick={() => setConfirmarVaciar(true)}>
              Vaciar
            </button>
          ))}
      </div>

      {historial.length > 0 && (
        <label className="flex items-center gap-2 text-sm text-texto">
          <input
            type="checkbox"
            checked={soloFuncionaron}
            onChange={(evento) => setSoloFuncionaron(evento.target.checked)}
            className="size-4 accent-acento"
          />
          Ver solo los que funcionaron
        </label>
      )}

      {historial.length === 0 ? (
        <p className="text-sm text-texto-suave">
          Vacío. Las entradas se añaden al copiar el prompt.
        </p>
      ) : visibles.length === 0 ? (
        <p className="text-sm text-texto-suave">Todavía no has marcado ninguno como "Funcionó".</p>
      ) : (
        <ul className="space-y-3">
          {visibles.map((entrada) => (
            <Entrada key={entrada.id} entrada={entrada} />
          ))}
        </ul>
      )}
    </section>
  );
};
