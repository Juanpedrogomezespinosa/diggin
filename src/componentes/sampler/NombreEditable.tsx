import { useState } from 'react';
import { claseInput } from '@/componentes/ui/clases';

type Props = {
  nombre: string;
  /** Texto para lectores de pantalla, por ejemplo "Nombre del proyecto". */
  etiqueta: string;
  largoMaximo: number;
  alGuardar: (nombre: string) => void;
  /** Clases del texto cuando no se está editando. */
  claseTexto?: string;
  /** Si el botón ✎ se muestra siempre o solo al pasar por encima. */
  lapizVisible?: boolean;
};

/**
 * Un nombre que se cambia con doble clic o con el botón ✎. Enter (o salir del campo)
 * guarda y Esc cancela. Si se deja vacío, se queda el anterior.
 */
export const NombreEditable = ({
  nombre,
  etiqueta,
  largoMaximo,
  alGuardar,
  claseTexto = '',
  lapizVisible = false,
}: Props) => {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(nombre);

  const empezar = (): void => {
    setTexto(nombre);
    setEditando(true);
  };
  const guardar = (): void => {
    setEditando(false);
    const limpio = texto.trim();
    if (limpio.length > 0 && limpio !== nombre) alGuardar(limpio);
  };

  if (editando) {
    return (
      <input
        autoFocus
        aria-label={etiqueta}
        value={texto}
        maxLength={largoMaximo}
        onChange={(evento) => setTexto(evento.target.value)}
        onFocus={(evento) => evento.target.select()}
        onBlur={guardar}
        onKeyDown={(evento) => {
          if (evento.key === 'Enter') guardar();
          if (evento.key === 'Escape') {
            // Que Esc no llegue a los atajos del sampler (pararía el audio)
            evento.stopPropagation();
            setEditando(false);
          }
        }}
        onClick={(evento) => evento.stopPropagation()}
        className={`${claseInput} !py-0.5`}
      />
    );
  }

  return (
    <span className="group flex min-w-0 items-center gap-1.5">
      <span
        className={`truncate ${claseTexto}`}
        title="Doble clic para renombrar"
        onDoubleClick={empezar}
      >
        {nombre}
      </span>
      <button
        type="button"
        aria-label={`Renombrar: ${nombre}`}
        title="Renombrar"
        onClick={(evento) => {
          evento.stopPropagation();
          empezar();
        }}
        className={`shrink-0 rounded px-1 text-xs text-texto-suave hover:text-texto focus-visible:opacity-100 ${
          lapizVisible ? '' : 'opacity-0 group-hover:opacity-100'
        }`}
      >
        ✎
      </button>
    </span>
  );
};
