import { useId, type ReactNode } from 'react';

export type Opcion<T extends string> = {
  valor: T;
  etiqueta: string;
};

const claseLeyenda = 'mb-2 text-sm font-medium text-texto';

// Las opciones se pintan como "píldoras": el input queda oculto visualmente
// pero accesible, y el foco de teclado se muestra en la píldora.
const clasePildora =
  'inline-flex cursor-pointer items-center rounded-full border border-borde-fuerte bg-panel px-3 py-1 text-sm text-texto transition-colors select-none hover:border-texto-suave peer-checked:border-acento peer-checked:bg-acento/15 peer-checked:text-acento-claro peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-acento peer-disabled:cursor-not-allowed peer-disabled:opacity-40';

type PropsGrupoRadios<T extends string> = {
  leyenda: string;
  opciones: readonly Opcion<T>[];
  valor: T;
  alCambiar: (valor: T) => void;
};

export const GrupoRadios = <T extends string>({
  leyenda,
  opciones,
  valor,
  alCambiar,
}: PropsGrupoRadios<T>) => {
  const nombre = useId();
  return (
    <fieldset>
      <legend className={claseLeyenda}>{leyenda}</legend>
      <div className="flex flex-wrap gap-2">
        {opciones.map((opcion) => (
          <label key={opcion.valor}>
            <input
              type="radio"
              name={nombre}
              value={opcion.valor}
              checked={opcion.valor === valor}
              onChange={() => alCambiar(opcion.valor)}
              className="peer sr-only"
            />
            <span className={clasePildora}>{opcion.etiqueta}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
};

type PropsGrupoCasillas<T extends string> = {
  leyenda: string;
  opciones: readonly Opcion<T>[];
  seleccion: readonly T[];
  alAlternar: (valor: T) => void;
  /** Si tiene texto, el grupo entero se desactiva y se muestra el motivo. */
  motivoDesactivado?: string | null;
  ayuda?: string;
  /** Oculta la leyenda visualmente (sigue disponible para lectores de pantalla). */
  leyendaOculta?: boolean;
};

export const GrupoCasillas = <T extends string>({
  leyenda,
  opciones,
  seleccion,
  alAlternar,
  motivoDesactivado = null,
  ayuda,
  leyendaOculta = false,
}: PropsGrupoCasillas<T>) => {
  const idDescripcion = useId();
  const descripcion = motivoDesactivado ?? ayuda;
  return (
    <fieldset
      disabled={motivoDesactivado !== null}
      aria-describedby={descripcion === undefined ? undefined : idDescripcion}
    >
      <legend className={leyendaOculta ? 'sr-only' : claseLeyenda}>{leyenda}</legend>
      <div className="flex flex-wrap gap-2">
        {opciones.map((opcion) => (
          <label key={opcion.valor}>
            <input
              type="checkbox"
              value={opcion.valor}
              checked={seleccion.includes(opcion.valor)}
              onChange={() => alAlternar(opcion.valor)}
              className="peer sr-only"
            />
            <span className={clasePildora}>{opcion.etiqueta}</span>
          </label>
        ))}
      </div>
      {descripcion !== undefined && (
        <p
          id={idDescripcion}
          className={`mt-1.5 text-xs ${motivoDesactivado === null ? 'text-texto-suave' : 'text-aviso'}`}
        >
          {descripcion}
        </p>
      )}
    </fieldset>
  );
};

type PropsDeslizador = {
  etiqueta: string;
  valor: number;
  minimo: number;
  maximo: number;
  paso?: number;
  alCambiar: (valor: number) => void;
  formatear?: (valor: number) => string;
  ayuda?: string;
};

export const Deslizador = ({
  etiqueta,
  valor,
  minimo,
  maximo,
  paso = 1,
  alCambiar,
  formatear = String,
  ayuda,
}: PropsDeslizador) => {
  const id = useId();
  const idAyuda = useId();
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between">
        <label htmlFor={id} className="text-sm font-medium text-texto">
          {etiqueta}
        </label>
        <span className="font-mono text-sm text-acento-claro">{formatear(valor)}</span>
      </div>
      <input
        id={id}
        type="range"
        min={minimo}
        max={maximo}
        step={paso}
        value={valor}
        aria-valuetext={formatear(valor)}
        aria-describedby={ayuda === undefined ? undefined : idAyuda}
        onChange={(evento) => alCambiar(Number(evento.target.value))}
        className="w-full accent-acento"
      />
      {ayuda !== undefined && (
        <p id={idAyuda} className="mt-0.5 text-xs text-texto-suave">
          {ayuda}
        </p>
      )}
    </div>
  );
};

type PropsSeccion = {
  titulo: string;
  children: ReactNode;
  /** Id del bloque, para poder saltar a él desde el resumen. */
  id?: string | undefined;
  /** Control opcional junto al título (por ejemplo, el candado de la sorpresa). */
  accion?: ReactNode;
};

export const Seccion = ({ titulo, children, id, accion }: PropsSeccion) => (
  <section
    id={id}
    className="scroll-mt-6 space-y-4 border-t border-borde pt-5 first:border-t-0 first:pt-0"
  >
    <div className="flex items-center justify-between gap-2">
      <h3 className="text-xs font-semibold tracking-wider text-texto-suave uppercase">{titulo}</h3>
      {accion}
    </div>
    {children}
  </section>
);

type GrupoOpciones<T extends string> = {
  titulo: string;
  opciones: readonly Opcion<T>[];
};

type PropsGrupoRadiosAgrupado<T extends string> = {
  leyenda: string;
  grupos: readonly GrupoOpciones<T>[];
  valor: T;
  alCambiar: (valor: T) => void;
};

/** Un único grupo de radios (una sola elección) con las opciones separadas por apartados. */
export const GrupoRadiosAgrupado = <T extends string>({
  leyenda,
  grupos,
  valor,
  alCambiar,
}: PropsGrupoRadiosAgrupado<T>) => {
  const nombre = useId();
  return (
    <fieldset>
      <legend className={claseLeyenda}>{leyenda}</legend>
      <div className="space-y-2">
        {grupos.map((grupo) => (
          <div key={grupo.titulo} className="flex flex-wrap items-center gap-2">
            <span className="w-28 shrink-0 text-xs text-texto-suave">{grupo.titulo}</span>
            {grupo.opciones.map((opcion) => (
              <label key={opcion.valor}>
                <input
                  type="radio"
                  name={nombre}
                  value={opcion.valor}
                  checked={opcion.valor === valor}
                  onChange={() => alCambiar(opcion.valor)}
                  className="peer sr-only"
                />
                <span className={clasePildora}>{opcion.etiqueta}</span>
              </label>
            ))}
          </div>
        ))}
      </div>
    </fieldset>
  );
};

type PropsContador = {
  etiqueta: string;
  valor: number;
  minimo: number;
  maximo: number;
  alCambiar: (valor: number) => void;
  formatear?: (valor: number) => string;
};

const claseBotonContador =
  'px-2.5 py-1 text-sm text-texto hover:bg-superficie-alta focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-acento disabled:cursor-not-allowed disabled:opacity-30';

/** Valor numérico con botones − y +. */
export const Contador = ({
  etiqueta,
  valor,
  minimo,
  maximo,
  alCambiar,
  formatear = String,
}: PropsContador) => (
  <div
    role="group"
    aria-label={etiqueta}
    className="inline-flex items-center overflow-hidden rounded-md border border-borde-fuerte bg-panel"
  >
    <button
      type="button"
      className={claseBotonContador}
      disabled={valor <= minimo}
      onClick={() => alCambiar(valor - 1)}
      aria-label={`Restar uno a ${etiqueta.toLowerCase()}`}
    >
      −
    </button>
    <span className="min-w-24 px-1 text-center font-mono text-sm text-texto" aria-live="polite">
      {formatear(valor)}
    </span>
    <button
      type="button"
      className={claseBotonContador}
      disabled={valor >= maximo}
      onClick={() => alCambiar(valor + 1)}
      aria-label={`Sumar uno a ${etiqueta.toLowerCase()}`}
    >
      +
    </button>
  </div>
);
