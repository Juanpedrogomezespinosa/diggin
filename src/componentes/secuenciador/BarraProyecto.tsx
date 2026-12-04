import { useStore } from '@nanostores/react';
import { useEffect, useState } from 'react';
import { claseBoton, clasePanel } from '@/componentes/ui/clases';
import { ESCALAS, NOMBRES_TONICA } from '@/lib/musica/teoria';
import { BPM_SECUENCIADOR } from '@/lib/secuenciador/formato';
import { bpmDe } from '@/stores/pads';
import { $proyecto, COMPAS, cambiarCompas, cambiarTonalidad } from '@/stores/sampler';
import { cambiarBpm } from '@/stores/secuenciador';

const claseSelect = 'rounded-md border border-borde-fuerte bg-fondo px-2 py-1 text-sm';

/**
 * Configuración general de la canción: tonalidad, tempo y compás. Va en la cabecera de
 * la playlist (`incrustada`) o suelta, como un panel.
 */
export const BarraProyecto = ({
  incrustada = false,
  conNombre = true,
}: {
  incrustada?: boolean;
  /** En el escritorio el nombre ya está en el selector de proyecto. */
  conNombre?: boolean;
}) => {
  const proyecto = useStore($proyecto);
  const bpm = proyecto === null ? 90 : bpmDe(proyecto);
  const [textoBpm, setTextoBpm] = useState(String(bpm));
  useEffect(() => setTextoBpm(String(bpm)), [bpm]);
  if (proyecto === null) return null;
  const { tonalidad } = proyecto;
  const propio = proyecto.secuenciador.bpm !== null;

  const aplicarBpm = (): void => {
    const valor = Number.parseFloat(textoBpm.replace(',', '.'));
    if (Number.isFinite(valor)) cambiarBpm(valor);
    else setTextoBpm(String(bpm));
  };

  return (
    <section
      aria-label="Proyecto"
      className={
        incrustada
          ? 'flex flex-wrap items-center gap-x-4 gap-y-2'
          : `${clasePanel} flex flex-wrap items-center gap-x-4 gap-y-2 !space-y-0 !py-2`
      }
    >
      {conNombre && (
        <span className="max-w-64 truncate font-semibold" title={proyecto.nombre}>
          {proyecto.nombre}
        </span>
      )}
      <label className="flex items-center gap-1 text-sm">
        <span className="text-texto-suave">Tonalidad</span>
        <select
          className={claseSelect}
          value={tonalidad.tonica}
          onChange={(evento) => cambiarTonalidad({ tonica: Number(evento.target.value) })}
          aria-label="Tónica"
        >
          {NOMBRES_TONICA.map((nombre, tonica) => (
            <option key={nombre} value={tonica}>
              {nombre}
            </option>
          ))}
        </select>
        <select
          className={claseSelect}
          value={tonalidad.escala}
          onChange={(evento) =>
            cambiarTonalidad({
              escala: ESCALAS.find((e) => e.id === evento.target.value)?.id ?? tonalidad.escala,
            })
          }
          aria-label="Escala"
          title="El piano roll resalta las notas de esta escala y puede ajustar las notas a ella"
        >
          {ESCALAS.map((escala) => (
            <option key={escala.id} value={escala.id}>
              {escala.nombre}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-1 text-sm">
        <span className="text-texto-suave">BPM</span>
        <input
          type="text"
          inputMode="decimal"
          value={textoBpm}
          onChange={(evento) => setTextoBpm(evento.target.value)}
          onBlur={aplicarBpm}
          onKeyDown={(evento) => {
            if (evento.key === 'Enter') evento.currentTarget.blur();
          }}
          aria-label={`Tempo, de ${BPM_SECUENCIADOR.minimo} a ${BPM_SECUENCIADOR.maximo} BPM`}
          className="w-20 rounded-md border border-borde-fuerte bg-fondo px-2 py-1 font-mono text-sm"
        />
      </label>
      {propio && (
        <button
          type="button"
          className={`${claseBoton} !px-2 !py-1 !text-xs`}
          onClick={() => cambiarBpm(null)}
          title="Vuelve al tempo del audio del sampler"
        >
          Tempo del sampler
        </button>
      )}
      <label className="flex items-center gap-1 text-sm">
        <span className="text-texto-suave">Compás</span>
        <select
          className={claseSelect}
          value={proyecto.tempo.pulsosPorCompas}
          onChange={(evento) => cambiarCompas(Number(evento.target.value))}
          title="Pulsos por compás: mueve el metrónomo, la precuenta y la rejilla del sampler"
        >
          {Array.from(
            { length: COMPAS.maximo - COMPAS.minimo + 1 },
            (_, i) => COMPAS.minimo + i,
          ).map((pulsos) => (
            <option key={pulsos} value={pulsos}>
              {pulsos}/4
            </option>
          ))}
        </select>
      </label>
    </section>
  );
};
