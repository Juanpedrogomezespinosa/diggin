import { ETIQUETAS_TIPO_SECCION } from '@/datos/descriptores';
import { formatearTiempo } from '@/lib/duracion';
import type { Tramo } from '@/tipos/filtros';

type Props = {
  tramos: readonly Tramo[];
  duracionSegundos: number;
};

/** Un tramo con un solo instrumento es un sample limpio. */
const esLimpio = (tramo: Tramo): boolean => tramo.instrumentos.length === 1;

const describir = (tramo: Tramo, indice: number): string =>
  `Sección ${indice + 1}, ${formatearTiempo(tramo.inicio)}–${formatearTiempo(tramo.fin)}, ${ETIQUETAS_TIPO_SECCION[tramo.tipo].toLowerCase()}: ${tramo.instrumentos.join(', ')}`;

/** Barra con las secciones proporcionales a su duración. En verde, los tramos limpios para samplear. */
export const LineaTiempo = ({ tramos, duracionSegundos }: Props) => {
  if (tramos.length === 0 || duracionSegundos === 0) return null;

  return (
    <figure>
      <figcaption className="mb-1.5 flex items-baseline justify-between text-xs text-texto-suave">
        <span className="font-semibold tracking-wide uppercase">Línea de tiempo</span>
        <span className="font-mono">{formatearTiempo(duracionSegundos)}</span>
      </figcaption>
      <ol className="flex h-11 w-full gap-0.5 overflow-hidden rounded-md">
        {tramos.map((tramo, indice) => (
          <li
            key={`${tramo.inicio}-${indice}`}
            style={{ flex: `${tramo.fin - tramo.inicio} 1 0%` }}
            title={describir(tramo, indice)}
            className={`flex min-w-0 flex-col justify-center px-1.5 text-[11px] leading-tight ${
              esLimpio(tramo) ? 'bg-salvia text-fondo' : 'bg-superficie-alta text-texto'
            }`}
          >
            <span className="sr-only">{describir(tramo, indice)}</span>
            <span aria-hidden="true" className="truncate font-semibold">
              {tramo.instrumentos.join(' + ')}
            </span>
            <span aria-hidden="true" className="truncate font-mono opacity-80">
              {formatearTiempo(tramo.inicio)}
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-texto-suave">
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 rounded-sm bg-salvia" />
          Un instrumento: listo para samplear
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 rounded-sm bg-superficie-alta" />
          Varios instrumentos
        </span>
      </div>
    </figure>
  );
};
