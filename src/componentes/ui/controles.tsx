import { useId, type ReactNode } from 'react';

export type Opcion<T extends string> = {
  valor: T;
  etiqueta: string;
};

const claseLeyenda = 'mb-2 text-sm font-medium text-zinc-300';

// Las opciones se pintan como "píldoras": el input queda oculto visualmente
// pero accesible, y el foco de teclado se muestra en la píldora.
const clasePildora =
  'inline-flex cursor-pointer items-center rounded-full border border-zinc-700 bg-zinc-900 px-3 py-1 text-sm text-zinc-300 transition-colors select-none hover:border-zinc-500 peer-checked:border-emerald-500 peer-checked:bg-emerald-500/15 peer-checked:text-emerald-200 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-emerald-400 peer-disabled:cursor-not-allowed peer-disabled:opacity-40';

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
};

export const GrupoCasillas = <T extends string>({
  leyenda,
  opciones,
  seleccion,
  alAlternar,
  motivoDesactivado = null,
  ayuda,
}: PropsGrupoCasillas<T>) => {
  const idDescripcion = useId();
  const descripcion = motivoDesactivado ?? ayuda;
  return (
    <fieldset
      disabled={motivoDesactivado !== null}
      aria-describedby={descripcion === undefined ? undefined : idDescripcion}
    >
      <legend className={claseLeyenda}>{leyenda}</legend>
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
          className={`mt-1.5 text-xs ${motivoDesactivado === null ? 'text-zinc-500' : 'text-amber-300'}`}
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
        <label htmlFor={id} className="text-sm font-medium text-zinc-300">
          {etiqueta}
        </label>
        <span className="font-mono text-sm text-emerald-300">{formatear(valor)}</span>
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
        className="w-full accent-emerald-500"
      />
      {ayuda !== undefined && (
        <p id={idAyuda} className="mt-0.5 text-xs text-zinc-500">
          {ayuda}
        </p>
      )}
    </div>
  );
};

type PropsSeccion = {
  titulo: string;
  children: ReactNode;
};

export const Seccion = ({ titulo, children }: PropsSeccion) => (
  <section className="space-y-4 border-t border-zinc-800 pt-5 first:border-t-0 first:pt-0">
    <h3 className="text-xs font-semibold tracking-wider text-zinc-500 uppercase">{titulo}</h3>
    {children}
  </section>
);
