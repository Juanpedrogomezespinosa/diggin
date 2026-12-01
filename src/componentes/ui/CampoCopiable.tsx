import { BotonCopiar } from '@/componentes/ui/BotonCopiar';

type Props = {
  etiqueta: string;
  valor: string;
  /** Texto que se muestra si el valor está vacío (por ejemplo, "Auto"). */
  textoVacio?: string;
  multilinea?: boolean;
  alCopiar?: (() => void) | undefined;
};

/** Campo de solo lectura con su botón de copiar. */
export const CampoCopiable = ({
  etiqueta,
  valor,
  textoVacio = '—',
  multilinea = false,
  alCopiar,
}: Props) => (
  <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
    <div className="mb-1.5 flex items-center justify-between gap-2">
      <span className="text-xs font-semibold tracking-wide text-zinc-400 uppercase">
        {etiqueta}
      </span>
      <BotonCopiar texto={valor} etiqueta={etiqueta} alCopiar={alCopiar} />
    </div>
    <p
      className={`font-mono text-sm break-words whitespace-pre-wrap ${valor.length === 0 ? 'text-zinc-500 italic' : 'text-zinc-100'} ${
        multilinea ? 'leading-relaxed' : ''
      }`}
    >
      {valor.length === 0 ? textoVacio : valor}
    </p>
    {multilinea && valor.length > 0 && (
      <p className="mt-2 text-right text-xs text-zinc-500">{valor.length} caracteres</p>
    )}
  </div>
);
