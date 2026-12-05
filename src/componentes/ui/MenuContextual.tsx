import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export type OpcionMenu =
  | {
      texto: string;
      accion: () => void;
      atajo?: string;
      desactivada?: boolean;
      peligrosa?: boolean;
    }
  | 'separador';

type Props = {
  x: number;
  y: number;
  titulo?: string;
  opciones: readonly OpcionMenu[];
  alCerrar: () => void;
};

/**
 * Menú del clic derecho: aparece donde está el ratón (sin salirse de la pantalla), se maneja
 * con las flechas y Enter y se cierra con Escape o al hacer clic fuera.
 */
export const MenuContextual = ({ x, y, titulo, opciones, alCerrar }: Props) => {
  const menu = useRef<HTMLDivElement>(null);
  const [posicion, setPosicion] = useState({ x, y });

  // Que no se salga por la derecha ni por abajo
  useLayoutEffect(() => {
    const caja = menu.current?.getBoundingClientRect();
    if (caja === undefined) return;
    setPosicion({
      x: Math.max(4, Math.min(x, window.innerWidth - caja.width - 4)),
      y: Math.max(4, Math.min(y, window.innerHeight - caja.height - 4)),
    });
    menu.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }, [x, y]);

  useEffect(() => {
    const fuera = (evento: PointerEvent): void => {
      if (!(evento.target instanceof Node) || !menu.current?.contains(evento.target)) alCerrar();
    };
    const tecla = (evento: KeyboardEvent): void => {
      if (evento.key === 'Escape') {
        evento.stopPropagation();
        alCerrar();
      }
    };
    window.addEventListener('pointerdown', fuera, true);
    window.addEventListener('keydown', tecla, true);
    window.addEventListener('blur', alCerrar);
    return () => {
      window.removeEventListener('pointerdown', fuera, true);
      window.removeEventListener('keydown', tecla, true);
      window.removeEventListener('blur', alCerrar);
    };
  }, [alCerrar]);

  /** Flechas arriba y abajo entre las opciones activas. */
  const mover = (direccion: 1 | -1): void => {
    const botones = [
      ...(menu.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []),
    ];
    const actual = botones.findIndex((boton) => boton === document.activeElement);
    botones[(actual + direccion + botones.length) % botones.length]?.focus();
  };

  return createPortal(
    <div
      ref={menu}
      role="menu"
      aria-label={titulo}
      className="fixed z-[1000] min-w-52 rounded-md border border-borde-fuerte bg-superficie py-1 text-xs shadow-xl"
      style={{ left: posicion.x, top: posicion.y }}
      onContextMenu={(evento) => evento.preventDefault()}
      onKeyDown={(evento) => {
        if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
          evento.preventDefault();
          mover(evento.key === 'ArrowDown' ? 1 : -1);
        }
      }}
    >
      {titulo !== undefined && (
        <div className="truncate px-3 pt-1 pb-1.5 text-[11px] text-texto-suave">{titulo}</div>
      )}
      {opciones.map((opcion, indice) =>
        opcion === 'separador' ? (
          <div key={indice} role="separator" className="my-1 border-t border-borde" />
        ) : (
          <button
            key={indice}
            type="button"
            role="menuitem"
            disabled={opcion.desactivada}
            onClick={() => {
              alCerrar();
              opcion.accion();
            }}
            className={`flex w-full items-center justify-between gap-6 px-3 py-1.5 text-left outline-none hover:bg-acento/25 focus:bg-acento/25 disabled:opacity-40 disabled:hover:bg-transparent ${
              opcion.peligrosa === true ? 'text-red-400' : ''
            }`}
          >
            <span>{opcion.texto}</span>
            {opcion.atajo !== undefined && <span className="text-texto-suave">{opcion.atajo}</span>}
          </button>
        ),
      )}
    </div>,
    document.body,
  );
};
