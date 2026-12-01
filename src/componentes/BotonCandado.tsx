import { useStorePersistido } from '@/hooks/useStorePersistido';
import { BLOQUEOS_POR_DEFECTO } from '@/lib/aleatorio';
import { $bloqueos, alternarBloqueo } from '@/stores/generador';
import type { BloqueSorpresa } from '@/tipos/filtros';

type Props = {
  bloque: BloqueSorpresa;
  /** Nombre del bloque en minúsculas, para el texto accesible ("la tonalidad"). */
  nombre: string;
};

/** Candado de un bloque: si está cerrado, la sorpresa no lo cambia. */
export const BotonCandado = ({ bloque, nombre }: Props) => {
  const bloqueos = useStorePersistido($bloqueos, BLOQUEOS_POR_DEFECTO);
  const bloqueado = bloqueos.includes(bloque);

  return (
    <button
      type="button"
      aria-pressed={bloqueado}
      onClick={() => alternarBloqueo(bloque)}
      title={
        bloqueado ? 'La sorpresa no cambia este bloque' : 'La sorpresa puede cambiar este bloque'
      }
      className={`flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento ${
        bloqueado
          ? 'border-aviso/60 bg-aviso/10 text-aviso'
          : 'border-borde-fuerte text-texto-suave hover:border-texto-suave hover:text-texto'
      }`}
    >
      <span aria-hidden="true">{bloqueado ? '🔒' : '🔓'}</span>
      {bloqueado ? 'Fijo' : 'Sorpresa'}
      <span className="sr-only">
        {bloqueado ? `: la sorpresa no cambia ${nombre}` : `: la sorpresa puede cambiar ${nombre}`}
      </span>
    </button>
  );
};
