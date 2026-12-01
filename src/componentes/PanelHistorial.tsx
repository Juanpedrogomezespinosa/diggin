import { useState } from 'react';
import { BotonCopiar } from '@/componentes/ui/BotonCopiar';
import { claseBoton, claseBotonPeligro, clasePanel } from '@/componentes/ui/clases';
import { DESCRIPTORES_MODO } from '@/datos/descriptores';
import { DATOS_ESTILOS } from '@/datos/estilos';
import { INSTRUMENTOS } from '@/datos/instrumentos';
import { DATOS_TONICAS } from '@/datos/tonicas';
import { useStorePersistido } from '@/hooks/useStorePersistido';
import { LIMITE_HISTORIAL } from '@/lib/almacenamiento';
import { formatearTiempo } from '@/lib/duracion';
import { $filtros } from '@/stores/generador';
import { $historial, marcarFunciono, vaciarHistorial } from '@/stores/persistencia';
import type { EntradaHistorial, Filtros } from '@/tipos/filtros';

const formatoFecha = new Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeStyle: 'short' });

const SIN_ENTRADAS: EntradaHistorial[] = [];

const resumen = (filtros: Filtros): string => {
  const tonalidad =
    filtros.modo === 'libre'
      ? 'Tonalidad libre'
      : `${DATOS_TONICAS[filtros.tonica].etiqueta} ${DESCRIPTORES_MODO[filtros.modo].etiqueta.toLowerCase()}`;
  return `${INSTRUMENTOS[filtros.principal].etiqueta} · ${DATOS_ESTILOS[filtros.estilo].etiqueta} · ${filtros.bpm} BPM · ${tonalidad}`;
};

export const PanelHistorial = () => {
  const historial = useStorePersistido($historial, SIN_ENTRADAS);
  const [confirmarVaciar, setConfirmarVaciar] = useState(false);

  return (
    <section aria-labelledby="titulo-historial" className={clasePanel}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="titulo-historial" className="text-lg font-semibold">
          Historial{' '}
          <span className="text-sm font-normal text-zinc-500">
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

      {historial.length === 0 ? (
        <p className="text-sm text-zinc-500">Vacío. Las entradas se añaden al copiar el prompt.</p>
      ) : (
        <ul className="space-y-3">
          {historial.map((entrada) => (
            <li
              key={entrada.id}
              className={`rounded-lg border p-3 ${entrada.funciono ? 'border-emerald-600/60' : 'border-zinc-800'} bg-zinc-950/60`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium">{resumen(entrada.filtros)}</span>
                <time
                  dateTime={new Date(entrada.fecha).toISOString()}
                  className="text-xs text-zinc-500"
                >
                  {formatoFecha.format(entrada.fecha)} · {formatearTiempo(entrada.duracionSegundos)}
                </time>
              </div>
              <details className="mt-2">
                <summary className="cursor-pointer text-xs text-zinc-400">Ver prompt</summary>
                <p className="mt-1 font-mono text-xs break-words whitespace-pre-wrap text-zinc-300">
                  {entrada.prompt}
                </p>
              </details>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-sm text-zinc-300">
                  <input
                    type="checkbox"
                    checked={entrada.funciono}
                    onChange={(evento) => marcarFunciono(entrada.id, evento.target.checked)}
                    className="size-4 accent-emerald-500"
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
                  <BotonCopiar texto={entrada.prompt} etiqueta="prompt del historial" />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
