import { useEffect, useId, useState } from 'react';
import { claseInput } from '@/componentes/ui/clases';

type PropsCampo = {
  etiqueta: string;
  valor: number;
  decimales: number;
  paso: number;
  sufijo: string;
  alCambiar: (valor: number) => void;
};

/**
 * Campo numérico que acepta decimales con coma o punto. El valor se aplica al salir
 * del campo o al pulsar Enter, para no recalcular los cortes con cada tecla.
 */
export const CampoNumero = ({
  etiqueta,
  valor,
  decimales,
  paso,
  sufijo,
  alCambiar,
}: PropsCampo) => {
  const id = useId();
  const [texto, setTexto] = useState(valor.toFixed(decimales));
  useEffect(() => setTexto(valor.toFixed(decimales)), [valor, decimales]);

  const aplicar = (): void => {
    const numero = Number.parseFloat(texto.replace(',', '.'));
    if (Number.isFinite(numero)) alCambiar(numero);
    else setTexto(valor.toFixed(decimales));
  };

  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="text-sm text-texto-suave">
        {etiqueta}
      </label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={texto}
        onChange={(evento) => setTexto(evento.target.value)}
        onBlur={aplicar}
        onKeyDown={(evento) => {
          if (evento.key === 'Enter') aplicar();
          if (evento.key === 'ArrowUp' || evento.key === 'ArrowDown') {
            evento.preventDefault();
            alCambiar(valor + (evento.key === 'ArrowUp' ? paso : -paso));
          }
        }}
        className={`${claseInput} !w-24 text-right font-mono`}
      />
      <span className="text-sm text-texto-suave">{sufijo}</span>
    </div>
  );
};
