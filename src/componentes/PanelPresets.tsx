import { useId, useState, type KeyboardEvent } from 'react';
import { BibliotecaPresets } from '@/componentes/BibliotecaPresets';
import { ListaVariantes } from '@/componentes/ListaVariantes';
import { claseBoton, claseBotonPeligro, claseInput, clasePanel } from '@/componentes/ui/clases';
import { IDS_PUNTOS_PARTIDA } from '@/datos/puntosPartida';
import { useStorePersistido } from '@/hooks/useStorePersistido';
import { generarSemilla } from '@/lib/aleatorio';
import { variacionesDeFiltros } from '@/lib/variaciones';
import { $filtros } from '@/stores/generador';
import { mostrarMensaje } from '@/stores/interfaz';
import { $presets, borrarPreset, guardarPreset } from '@/stores/persistencia';
import type { Filtros, Preset } from '@/tipos/filtros';

const SIN_PRESETS: Preset[] = [];

const PESTANAS = ['galeria', 'mios'] as const;
type PestanaPresets = (typeof PESTANAS)[number];

/** Presets guardados por el usuario, con la opción de generar variaciones de cada uno. */
const MisPresets = () => {
  const presets = useStorePersistido($presets, SIN_PRESETS);
  const [nombre, setNombre] = useState('');
  const [pendienteBorrar, setPendienteBorrar] = useState<string | null>(null);
  const [variando, setVariando] = useState<{ id: string; variantes: Filtros[] } | null>(null);
  const idNombre = useId();

  const nombreExiste = presets.some((preset) => preset.nombre === nombre.trim());
  const presetVariando = presets.find((preset) => preset.id === variando?.id);

  const variar = (preset: Preset): void => {
    setVariando({
      id: preset.id,
      variantes: variacionesDeFiltros(preset.filtros, generarSemilla(), 4),
    });
  };

  return (
    <div className="space-y-4">
      <form
        className="flex gap-2"
        onSubmit={(evento) => {
          evento.preventDefault();
          guardarPreset(nombre, $filtros.get());
          mostrarMensaje(`Preset "${nombre.trim()}" guardado`);
          setNombre('');
        }}
      >
        <label htmlFor={idNombre} className="sr-only">
          Nombre del preset
        </label>
        <input
          id={idNombre}
          type="text"
          placeholder="Guarda la configuración actual con un nombre"
          value={nombre}
          onChange={(evento) => setNombre(evento.target.value)}
          className={claseInput}
        />
        <button type="submit" className={claseBoton} disabled={nombre.trim().length === 0}>
          {nombreExiste ? 'Sobrescribir' : 'Guardar'}
        </button>
      </form>

      {presets.length === 0 ? (
        <p className="text-sm text-texto-suave">Todavía no hay presets guardados.</p>
      ) : (
        <ul className="space-y-2">
          {presets.map((preset) => (
            <li
              key={preset.id}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-fondo/60 p-3 ${
                variando?.id === preset.id ? 'border-acento' : 'border-borde'
              }`}
            >
              <span className="font-medium">{preset.nombre}</span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={claseBoton}
                  onClick={() => {
                    $filtros.set(preset.filtros);
                    mostrarMensaje(`Cargado: ${preset.nombre}`);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                >
                  Cargar
                </button>
                <button type="button" className={claseBoton} onClick={() => variar(preset)}>
                  Variaciones
                </button>
                {pendienteBorrar === preset.id ? (
                  <>
                    <button
                      type="button"
                      className={claseBotonPeligro}
                      onClick={() => {
                        borrarPreset(preset.id);
                        setPendienteBorrar(null);
                        if (variando?.id === preset.id) setVariando(null);
                      }}
                    >
                      Confirmar borrado
                    </button>
                    <button
                      type="button"
                      className={claseBoton}
                      onClick={() => setPendienteBorrar(null)}
                    >
                      Cancelar
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className={claseBoton}
                    onClick={() => setPendienteBorrar(preset.id)}
                  >
                    Borrar
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {variando !== null && presetVariando !== undefined && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Variaciones de "{presetVariando.nombre}"</h3>
            <div className="flex gap-2">
              <button type="button" className={claseBoton} onClick={() => variar(presetVariando)}>
                Otras 4
              </button>
              <button type="button" className={claseBoton} onClick={() => setVariando(null)}>
                Cerrar
              </button>
            </div>
          </div>
          <ListaVariantes variantes={variando.variantes} />
        </div>
      )}
    </div>
  );
};

/** Panel de presets: la galería de presets listos y los presets propios. */
export const PanelPresets = () => {
  const [activa, setActiva] = useState<PestanaPresets>('galeria');
  const presets = useStorePersistido($presets, SIN_PRESETS);
  const idBase = useId();

  const etiquetas: Record<PestanaPresets, string> = {
    galeria: `Biblioteca (${IDS_PUNTOS_PARTIDA.length})`,
    mios: `Mis presets (${presets.length})`,
  };

  const alPulsarTecla = (evento: KeyboardEvent<HTMLDivElement>): void => {
    if (evento.key !== 'ArrowLeft' && evento.key !== 'ArrowRight') return;
    evento.preventDefault();
    setActiva(activa === 'galeria' ? 'mios' : 'galeria');
  };

  return (
    <section aria-labelledby="titulo-presets" className={clasePanel}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="titulo-presets" className="text-lg font-semibold">
          Presets
        </h2>
        <div
          role="tablist"
          aria-label="Presets"
          onKeyDown={alPulsarTecla}
          className="flex gap-1 rounded-lg bg-fondo/60 p-1"
        >
          {PESTANAS.map((pestana) => (
            <button
              key={pestana}
              type="button"
              role="tab"
              id={`${idBase}-pestana-${pestana}`}
              aria-selected={activa === pestana}
              aria-controls={`${idBase}-panel-${pestana}`}
              tabIndex={activa === pestana ? 0 : -1}
              onClick={() => setActiva(pestana)}
              className={`rounded-md px-3 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento ${
                activa === pestana
                  ? 'bg-superficie text-texto'
                  : 'text-texto-suave hover:bg-panel hover:text-texto'
              }`}
            >
              {etiquetas[pestana]}
            </button>
          ))}
        </div>
      </div>

      <div
        role="tabpanel"
        id={`${idBase}-panel-${activa}`}
        aria-labelledby={`${idBase}-pestana-${activa}`}
      >
        {activa === 'galeria' ? <BibliotecaPresets /> : <MisPresets />}
      </div>
    </section>
  );
};
