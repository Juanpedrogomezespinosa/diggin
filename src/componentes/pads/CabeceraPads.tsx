import { useStore } from '@nanostores/react';
import { useEffect } from 'react';
import { clasePanel } from '@/componentes/ui/clases';
import { $cargandoPads, arrancarPaginaPads, bpmDe } from '@/stores/pads';
import { $estadoCarga, $idProyecto, $proyecto, $proyectos, abrirProyecto } from '@/stores/sampler';

/** Proyecto del sampler con el que trabajan los pads, y cambiar a otro. */
export const CabeceraPads = () => {
  const proyecto = useStore($proyecto);
  const idProyecto = useStore($idProyecto);
  const proyectos = useStore($proyectos);
  const estado = useStore($estadoCarga);
  const cargando = useStore($cargandoPads);

  useEffect(() => {
    void arrancarPaginaPads();
  }, []);

  return (
    <section
      aria-label="Proyecto"
      className={`${clasePanel} flex flex-wrap items-center gap-3 !space-y-0`}
    >
      {proyecto === null ? (
        <p className="text-sm text-texto-suave">
          {proyectos.length === 0
            ? 'Todavía no hay proyectos. Carga un audio en el sampler, córtalo y vuelve: los cortes se asignan a los pads.'
            : 'Elige un proyecto del sampler para tocar sus cortes en los pads.'}
        </p>
      ) : (
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{proyecto.nombre}</p>
          <p className="text-xs text-texto-suave">
            {proyecto.cortes.length} cortes · {bpmDe(proyecto).toLocaleString('es')} BPM
            {proyecto.transformacion.bpmDestino !== null || proyecto.transformacion.semitonos !== 0
              ? ' · con el tempo y el tono del sampler'
              : ''}
          </p>
        </div>
      )}
      <label className="ml-auto flex items-center gap-2 text-sm">
        <span className="text-texto-suave">Proyecto</span>
        <select
          className="max-w-72 rounded-md border border-borde-fuerte bg-fondo px-2 py-1 text-sm"
          value={idProyecto ?? ''}
          disabled={estado.tipo === 'cargando'}
          onChange={(evento) => {
            if (evento.target.value !== '') void abrirProyecto(evento.target.value);
            evento.target.blur();
          }}
        >
          <option value="" disabled>
            Elige un proyecto…
          </option>
          {proyectos.map((resumen) => (
            <option key={resumen.id} value={resumen.id}>
              {resumen.nombre} ({resumen.cortes} cortes)
            </option>
          ))}
        </select>
      </label>
      {(cargando || estado.tipo === 'cargando') && (
        <span className="text-xs text-texto-suave" role="status">
          Preparando los sonidos…
        </span>
      )}
    </section>
  );
};
