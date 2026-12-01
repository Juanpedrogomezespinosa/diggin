import { useEffect, useRef, useState } from 'react';

type EstadoCopia = 'inicial' | 'copiado' | 'error';

type Props = {
  texto: string;
  /** Nombre del campo, para lectores de pantalla ("Copiar prompt"). */
  etiqueta: string;
  /** Se llama solo si la copia ha funcionado. */
  alCopiar?: (() => void) | undefined;
  /** "principal" = botón grande y destacado. */
  variante?: 'normal' | 'principal';
};

const TEXTOS: Record<EstadoCopia, string> = {
  inicial: 'Copiar',
  copiado: '¡Copiado!',
  error: 'Error al copiar',
};

const CLASES_VARIANTE = {
  normal: {
    base: 'rounded-md px-2.5 py-1 text-xs',
    inicial: 'border-borde-fuerte bg-superficie text-texto hover:bg-superficie-alta',
    copiado: 'border-salvia bg-salvia/15 text-salvia-claro',
  },
  principal: {
    base: 'rounded-lg px-4 py-2 text-sm font-semibold',
    inicial: 'border-acento bg-acento text-fondo hover:bg-acento-claro',
    copiado: 'border-salvia bg-salvia text-fondo',
  },
} as const;

export const BotonCopiar = ({ texto, etiqueta, alCopiar, variante = 'normal' }: Props) => {
  const [estado, setEstado] = useState<EstadoCopia>('inicial');
  const temporizador = useRef<number | undefined>(undefined);
  const clases = CLASES_VARIANTE[variante];

  useEffect(() => () => window.clearTimeout(temporizador.current), []);

  const copiar = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(texto);
      setEstado('copiado');
      alCopiar?.();
    } catch {
      setEstado('error');
    }
    window.clearTimeout(temporizador.current);
    temporizador.current = window.setTimeout(() => setEstado('inicial'), 2000);
  };

  return (
    <button
      type="button"
      onClick={() => void copiar()}
      disabled={texto.length === 0}
      className={`shrink-0 border font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento disabled:cursor-not-allowed disabled:opacity-40 ${clases.base} ${
        estado === 'copiado' ? clases.copiado : clases.inicial
      }`}
    >
      <span aria-live="polite">{TEXTOS[estado]}</span>
      <span className={variante === 'principal' ? '' : 'sr-only'}> {etiqueta}</span>
    </button>
  );
};
