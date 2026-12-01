import { useId, useState } from 'react';
import { claseBoton, claseBotonPeligro, claseInput, clasePanel } from '@/componentes/ui/clases';
import { useStorePersistido } from '@/hooks/useStorePersistido';
import { $filtros } from '@/stores/generador';
import { $presets, borrarPreset, guardarPreset } from '@/stores/persistencia';
import type { Preset } from '@/tipos/filtros';

const SIN_PRESETS: Preset[] = [];

export const PanelPresets = () => {
  const presets = useStorePersistido($presets, SIN_PRESETS);
  const [nombre, setNombre] = useState('');
  const [pendienteBorrar, setPendienteBorrar] = useState<string | null>(null);
  const idNombre = useId();

  const nombreExiste = presets.some((preset) => preset.nombre === nombre.trim());

  return (
    <section aria-labelledby="titulo-presets" className={clasePanel}>
      <h2 id="titulo-presets" className="text-lg font-semibold">
        Presets
      </h2>

      <form
        className="flex gap-2"
        onSubmit={(evento) => {
          evento.preventDefault();
          guardarPreset(nombre, $filtros.get());
          setNombre('');
        }}
      >
        <label htmlFor={idNombre} className="sr-only">
          Nombre del preset
        </label>
        <input
          id={idNombre}
          type="text"
          placeholder="Nombre del preset"
          value={nombre}
          onChange={(evento) => setNombre(evento.target.value)}
          className={claseInput}
        />
        <button type="submit" className={claseBoton} disabled={nombre.trim().length === 0}>
          {nombreExiste ? 'Sobrescribir' : 'Guardar'}
        </button>
      </form>

      {presets.length === 0 ? (
        <p className="text-sm text-zinc-500">Todavía no hay presets guardados.</p>
      ) : (
        <ul className="space-y-2">
          {presets.map((preset) => (
            <li
              key={preset.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 p-3"
            >
              <span className="font-medium">{preset.nombre}</span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={claseBoton}
                  onClick={() => $filtros.set(preset.filtros)}
                >
                  Cargar
                </button>
                {pendienteBorrar === preset.id ? (
                  <>
                    <button
                      type="button"
                      className={claseBotonPeligro}
                      onClick={() => {
                        borrarPreset(preset.id);
                        setPendienteBorrar(null);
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
    </section>
  );
};
