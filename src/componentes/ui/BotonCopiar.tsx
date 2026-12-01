import { useEffect, useRef, useState } from 'react';

type EstadoCopia = 'inicial' | 'copiado' | 'error';

type Props = {
  texto: string;
  /** Nombre del campo, para lectores de pantalla ("Copiar Sound"). */
  etiqueta: string;
  /** Se llama solo si la copia ha funcionado. */
  alCopiar?: (() => void) | undefined;
};

const TEXTOS: Record<EstadoCopia, string> = {
  inicial: 'Copiar',
  copiado: '¡Copiado!',
  error: 'Error al copiar',
};

export const BotonCopiar = ({ texto, etiqueta, alCopiar }: Props) => {
  const [estado, setEstado] = useState<EstadoCopia>('inicial');
  const temporizador = useRef<number | undefined>(undefined);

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
      className={`shrink-0 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:opacity-40 ${
        estado === 'copiado'
          ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
          : 'border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
      }`}
    >
      <span aria-live="polite">{TEXTOS[estado]}</span>
      <span className="sr-only"> {etiqueta}</span>
    </button>
  );
};
