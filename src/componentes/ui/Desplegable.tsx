import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { normalizar } from '@/lib/texto';

export type OpcionDesplegable<T extends string> = {
  valor: T;
  etiqueta: string;
  /** Número de resultados con esta opción. Si es 0, la opción se muestra atenuada. */
  cuenta?: number | undefined;
};

type Props<T extends string> = {
  etiqueta: string;
  opciones: readonly OpcionDesplegable<T>[];
  valor: T;
  alCambiar: (valor: T) => void;
  /** Valor que significa "sin filtrar". Con cualquier otro, el botón se resalta. */
  valorNeutro?: T | undefined;
};

/**
 * Desplegable propio (patrón ARIA de listbox): flechas, Inicio/Fin, Enter, Escape
 * y búsqueda por la primera letra. Se cierra al hacer clic fuera.
 */
export const Desplegable = <T extends string>({
  etiqueta,
  opciones,
  valor,
  alCambiar,
  valorNeutro,
}: Props<T>) => {
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(0);
  const contenedor = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  const idBase = useId();
  const idEtiqueta = `${idBase}-etiqueta`;
  const idLista = `${idBase}-lista`;
  const idOpcion = (indice: number): string => `${idBase}-opcion-${indice}`;

  const indiceSeleccionado = Math.max(
    0,
    opciones.findIndex((opcion) => opcion.valor === valor),
  );
  const seleccionada = opciones[indiceSeleccionado];
  const resaltado = valorNeutro !== undefined && valor !== valorNeutro;

  const abrir = (): void => {
    setActivo(indiceSeleccionado);
    setAbierto(true);
  };

  const cerrar = (devolverFoco: boolean): void => {
    setAbierto(false);
    if (devolverFoco) boton.current?.focus();
  };

  const elegir = (indice: number): void => {
    const opcion = opciones[indice];
    if (opcion !== undefined) alCambiar(opcion.valor);
    cerrar(true);
  };

  // Al abrir, el foco pasa a la lista para manejarla con el teclado
  useEffect(() => {
    if (abierto) lista.current?.focus();
  }, [abierto]);

  // La opción activa siempre visible al moverse con el teclado
  useEffect(() => {
    if (!abierto) return;
    document.getElementById(idOpcion(activo))?.scrollIntoView({ block: 'nearest' });
  }, [abierto, activo]);

  // Cerrar al hacer clic fuera
  useEffect(() => {
    if (!abierto) return;
    const alPulsarFuera = (evento: MouseEvent): void => {
      if (!contenedor.current?.contains(evento.target as Node)) cerrar(false);
    };
    document.addEventListener('mousedown', alPulsarFuera);
    return () => document.removeEventListener('mousedown', alPulsarFuera);
  }, [abierto]);

  const alPulsarTeclaBoton = (evento: KeyboardEvent<HTMLButtonElement>): void => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(evento.key)) {
      evento.preventDefault();
      abrir();
    }
  };

  const alPulsarTeclaLista = (evento: KeyboardEvent<HTMLUListElement>): void => {
    const ultimo = opciones.length - 1;
    switch (evento.key) {
      case 'ArrowDown':
        setActivo(Math.min(ultimo, activo + 1));
        break;
      case 'ArrowUp':
        setActivo(Math.max(0, activo - 1));
        break;
      case 'Home':
        setActivo(0);
        break;
      case 'End':
        setActivo(ultimo);
        break;
      case 'Enter':
      case ' ':
        elegir(activo);
        break;
      case 'Escape':
        cerrar(true);
        break;
      case 'Tab':
        cerrar(false);
        return;
      default: {
        // Saltar a la siguiente opción que empiece por la letra pulsada
        if (evento.key.length !== 1) return;
        const letra = normalizar(evento.key);
        const siguientes = [...opciones.slice(activo + 1), ...opciones.slice(0, activo + 1)];
        const encontrada = siguientes.find((opcion) =>
          normalizar(opcion.etiqueta).startsWith(letra),
        );
        if (encontrada !== undefined) setActivo(opciones.indexOf(encontrada));
        break;
      }
    }
    evento.preventDefault();
  };

  return (
    <div ref={contenedor} className="relative">
      <span id={idEtiqueta} className="mb-1 block text-xs font-medium text-texto-suave">
        {etiqueta}
      </span>
      <button
        ref={boton}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={abierto}
        aria-controls={idLista}
        aria-labelledby={`${idEtiqueta} ${idBase}-valor`}
        onClick={() => (abierto ? cerrar(false) : abrir())}
        onKeyDown={alPulsarTeclaBoton}
        className={`flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento ${
          resaltado
            ? 'border-acento/70 bg-acento/10 text-acento-claro'
            : 'border-borde-fuerte bg-fondo text-texto hover:border-texto-suave'
        }`}
      >
        <span id={`${idBase}-valor`} className="truncate">
          {seleccionada?.etiqueta}
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          className={`size-4 shrink-0 transition-transform ${abierto ? 'rotate-180' : ''}`}
        >
          <path
            d="M5 7.5 10 12.5 15 7.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {abierto && (
        <ul
          ref={lista}
          id={idLista}
          role="listbox"
          tabIndex={-1}
          aria-labelledby={idEtiqueta}
          aria-activedescendant={idOpcion(activo)}
          onKeyDown={alPulsarTeclaLista}
          className="absolute z-30 mt-1 max-h-72 w-max max-w-[min(24rem,calc(100vw-2rem))] min-w-full overflow-auto rounded-lg border border-borde-fuerte bg-panel p-1 shadow-xl shadow-black/50 focus:outline-none"
        >
          {opciones.map((opcion, indice) => {
            const elegida = opcion.valor === valor;
            const vacia = opcion.cuenta === 0;
            return (
              <li
                key={opcion.valor}
                id={idOpcion(indice)}
                role="option"
                aria-selected={elegida}
                onMouseEnter={() => setActivo(indice)}
                onMouseDown={(evento) => evento.preventDefault()}
                onClick={() => elegir(indice)}
                className={`flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm ${
                  indice === activo ? 'bg-superficie-alta' : ''
                } ${elegida ? 'font-semibold text-acento-claro' : 'text-texto'} ${
                  vacia && !elegida ? 'opacity-45' : ''
                }`}
              >
                <span aria-hidden="true" className="w-4 shrink-0 text-acento">
                  {elegida ? '✓' : ''}
                </span>
                <span className="flex-1 truncate">{opcion.etiqueta}</span>
                {opcion.cuenta !== undefined && (
                  <span className="shrink-0 rounded bg-fondo px-1.5 py-0.5 font-mono text-xs text-texto-suave">
                    {opcion.cuenta}
                    <span className="sr-only">{opcion.cuenta === 1 ? ' preset' : ' presets'}</span>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
