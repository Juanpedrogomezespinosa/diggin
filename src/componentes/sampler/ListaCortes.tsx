import { useStore } from '@nanostores/react';
import { useEffect, useRef, useState } from 'react';
import { claseBoton, claseInput, clasePanel } from '@/componentes/ui/clases';
import {
  DIVISIONES_TROCEO,
  ETIQUETAS_DIVISION,
  type Division,
} from '@/lib/audio/cortesAutomaticos';
import type { Rejilla } from '@/lib/audio/rejilla';
import type { Corte } from '@/lib/proyecto/formato';
import {
  $bucle,
  $corteSeleccionado,
  $corteSonando,
  $cortesMarcados,
  $proyecto,
  alternarMarca,
  alternarMarcarTodos,
  borrarCorte,
  borrarMarcados,
  borrarTodos,
  detenerCorte,
  editarEnEditor,
  mandarCorteAPad,
  mandarMarcadosAPads,
  escucharCorte,
  exportarCorte,
  exportarCortes,
  marcarRango,
  quitarMarcas,
  rejillaDe,
  renombrarCorte,
  seleccionarCorte,
  trocear,
} from '@/stores/sampler';

const claseBotonPequeno = `${claseBoton} !px-2 !py-1 !text-xs`;

/** Duración en lenguaje musical cuando cae en la rejilla (1/16, 1 compás…); si no, en segundos. */
const duracionMusical = (corte: Corte, rejilla: Rejilla): string => {
  const pulsos = rejilla.pulso(corte.fin) - rejilla.pulso(corte.inicio);
  const exacto = (valor: number): boolean => Math.abs(pulsos - valor) < 0.02;
  if (exacto(0.25)) return '1/16';
  if (exacto(0.5)) return '1/8';
  if (exacto(1)) return '1 pulso';
  if (exacto(2)) return '2 pulsos';
  const compases = pulsos / rejilla.pulsosPorCompas;
  const redondeo = Math.round(compases);
  // Se compara el redondeo: 0,9999999 compases por coma flotante también es 1 compás
  if (Math.abs(compases - redondeo) < 0.005 && redondeo >= 1) {
    return redondeo === 1 ? '1 compás' : `${redondeo} compases`;
  }
  return `${(corte.fin - corte.inicio).toFixed(2)} s`;
};

type PropsFila = {
  corte: Corte;
  numero: number;
  rejilla: Rejilla;
  elegido: boolean;
  sonando: boolean;
  marcado: boolean;
};

const Fila = ({ corte, numero, rejilla, elegido, sonando, marcado }: PropsFila) => {
  const [editando, setEditando] = useState(false);
  const [nombre, setNombre] = useState(corte.nombre);
  const fila = useRef<HTMLLIElement>(null);

  // Al elegir un corte desde la onda o con las flechas, la lista lo muestra.
  // Se desplaza solo la lista: scrollIntoView movería también la página entera
  useEffect(() => {
    const elemento = fila.current;
    const lista = elemento?.parentElement;
    if (!elegido || elemento === null || lista === null || lista === undefined) return;
    // La lista es "relative": offsetTop se mide desde ella
    const arriba = elemento.offsetTop;
    const abajo = arriba + elemento.offsetHeight;
    if (arriba < lista.scrollTop) lista.scrollTop = arriba;
    else if (abajo > lista.scrollTop + lista.clientHeight) {
      lista.scrollTop = abajo - lista.clientHeight;
    }
  }, [elegido]);

  const guardarNombre = (): void => {
    setEditando(false);
    if (nombre.trim() !== corte.nombre) renombrarCorte(corte.id, nombre);
    else setNombre(corte.nombre);
  };

  return (
    <li
      ref={fila}
      onClick={() => seleccionarCorte(corte.id)}
      className={`flex flex-wrap items-center gap-2 rounded-md border px-2 py-1.5 ${
        elegido
          ? 'border-acento bg-acento/10'
          : marcado
            ? 'border-transparent bg-superficie-alta/60'
            : 'border-transparent hover:bg-superficie'
      }`}
    >
      <input
        type="checkbox"
        checked={marcado}
        readOnly
        aria-label={`Marcar ${corte.nombre}`}
        title="Marcar · Mayús + clic: marcar un rango"
        onClick={(evento) => {
          evento.stopPropagation();
          if (evento.shiftKey) marcarRango(corte.id);
          else alternarMarca(corte.id);
        }}
        className="size-4 shrink-0 cursor-pointer accent-acento"
      />
      <span className="w-8 text-right font-mono text-xs text-texto-suave">{numero}</span>
      <span
        aria-label={corte.limpio ? 'Tramo limpio' : undefined}
        className={`size-2.5 shrink-0 rounded-sm ${corte.limpio ? 'bg-salvia' : 'bg-superficie-alta'}`}
      />
      <div className="min-w-40 flex-1">
        {editando ? (
          <input
            autoFocus
            aria-label="Nombre del corte"
            value={nombre}
            maxLength={80}
            onChange={(evento) => setNombre(evento.target.value)}
            onBlur={guardarNombre}
            onKeyDown={(evento) => {
              if (evento.key === 'Enter') guardarNombre();
              if (evento.key === 'Escape') {
                setNombre(corte.nombre);
                setEditando(false);
              }
            }}
            className={`${claseInput} !py-0.5`}
          />
        ) : (
          <button
            type="button"
            className="truncate text-left text-sm"
            title="Doble clic para renombrar"
            onDoubleClick={() => {
              setNombre(corte.nombre);
              setEditando(true);
            }}
          >
            {corte.nombre}
          </button>
        )}
      </div>
      <span className="w-20 font-mono text-xs text-texto-suave">{corte.inicio.toFixed(3)} s</span>
      <span className="w-20 text-xs text-texto-suave">{duracionMusical(corte, rejilla)}</span>
      <div className="flex items-center gap-1" onClick={(evento) => evento.stopPropagation()}>
        <button
          type="button"
          className={claseBotonPequeno}
          aria-label={sonando ? `Parar ${corte.nombre}` : `Escuchar ${corte.nombre}`}
          onClick={() => {
            seleccionarCorte(corte.id);
            if (sonando) detenerCorte();
            else escucharCorte(corte.id);
          }}
        >
          {sonando ? 'Parar' : 'Escuchar'}
        </button>
        <label className="sr-only" htmlFor={`trocear-${corte.id}`}>
          Trocear {corte.nombre}
        </label>
        <select
          id={`trocear-${corte.id}`}
          value=""
          onChange={(evento) => {
            const division = DIVISIONES_TROCEO.find(
              (opcion): opcion is Division => opcion === evento.target.value,
            );
            if (division !== undefined) trocear(corte.id, division);
          }}
          className={`${claseInput} !w-auto !px-2 !py-1 !text-xs`}
        >
          <option value="">Trocear…</option>
          {DIVISIONES_TROCEO.map((division) => (
            <option key={division} value={division}>
              en {ETIQUETAS_DIVISION[division].toLowerCase()}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={claseBotonPequeno}
          aria-label={`Exportar ${corte.nombre} a WAV`}
          onClick={() => exportarCorte(corte.id)}
        >
          WAV
        </button>
        <button
          type="button"
          className={claseBotonPequeno}
          aria-label={`Editar ${corte.nombre} en el editor`}
          title="Abre el editor con este corte, tal como suena"
          onClick={() => void editarEnEditor(corte.id)}
        >
          Editar
        </button>
        <button
          type="button"
          className={claseBotonPequeno}
          aria-label={`Asignar ${corte.nombre} al primer pad libre`}
          title="Lo pone en el primer pad libre (de A1 a D16)"
          onClick={() => mandarCorteAPad(corte.id)}
        >
          → Pad
        </button>
        <button
          type="button"
          className={claseBotonPequeno}
          aria-label={`Borrar ${corte.nombre}`}
          onClick={() => borrarCorte(corte.id)}
        >
          Borrar
        </button>
      </div>
    </li>
  );
};

/** Lista de cortes: escuchar, renombrar, trocear, exportar y borrar. */
export const ListaCortes = () => {
  const proyecto = useStore($proyecto);
  const seleccionado = useStore($corteSeleccionado);
  const sonando = useStore($corteSonando);
  const bucle = useStore($bucle);
  const marcados = useStore($cortesMarcados);
  const casillaTodos = useRef<HTMLInputElement>(null);
  const rejilla = rejillaDe(proyecto);
  const total = proyecto?.cortes.length ?? 0;
  const cuantosMarcados = marcados.size;
  // A medias: ni todos ni ninguno
  useEffect(() => {
    if (casillaTodos.current !== null) {
      casillaTodos.current.indeterminate = cuantosMarcados > 0 && cuantosMarcados < total;
    }
  }, [cuantosMarcados, total]);
  if (proyecto === null || rejilla === null) return null;
  const { cortes } = proyecto;

  return (
    <section aria-labelledby="titulo-cortes" className={clasePanel}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <input
            ref={casillaTodos}
            type="checkbox"
            checked={total > 0 && cuantosMarcados === total}
            disabled={total === 0}
            onChange={alternarMarcarTodos}
            aria-label="Marcar todos los cortes"
            title="Marcar todos (⌘A)"
            className="ml-2 size-4 cursor-pointer accent-acento disabled:cursor-not-allowed"
          />
          <h2 id="titulo-cortes" className="text-lg font-semibold">
            Cortes <span className="text-sm font-normal text-texto-suave">({cortes.length})</span>
          </h2>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-texto-suave">
            {bucle ? 'Escuchar: en bucle' : 'Escuchar: una vez'}
          </span>
          <button
            type="button"
            className={claseBoton}
            disabled={cortes.length === 0}
            onClick={() => exportarCortes(false)}
          >
            Exportar todos (ZIP)
          </button>
          <button
            type="button"
            className={claseBoton}
            disabled={cortes.length === 0}
            onClick={borrarTodos}
            title="Se puede deshacer con ⌘Z"
          >
            Eliminar todos
          </button>
        </div>
      </div>
      {cuantosMarcados > 0 && (
        <div
          role="region"
          aria-label="Cortes marcados"
          className="flex flex-wrap items-center gap-2 rounded-md border border-acento/40 bg-acento/10 px-3 py-2"
        >
          <span className="text-sm">
            {cuantosMarcados} {cuantosMarcados === 1 ? 'marcado' : 'marcados'}
          </span>
          <button type="button" className={claseBotonPequeno} onClick={() => exportarCortes(true)}>
            Exportar marcados (ZIP)
          </button>
          <button
            type="button"
            className={claseBotonPequeno}
            onClick={mandarMarcadosAPads}
            title="En orden, a los pads vacíos (de A1 a D16)"
          >
            Marcados → Pads
          </button>
          <button
            type="button"
            className={claseBotonPequeno}
            onClick={borrarMarcados}
            title="Mayús + Supr · Se puede deshacer con ⌘Z"
          >
            Borrar marcados
          </button>
          <button type="button" className={claseBotonPequeno} onClick={quitarMarcas}>
            Quitar selección
          </button>
          <span className="text-xs text-texto-suave">
            X: marcar el elegido · Mayús + clic: rango · ⌘A: todos
          </span>
        </div>
      )}
      {cortes.length === 0 ? (
        <p className="text-sm text-texto-suave">
          Todavía no hay cortes. Usa "Cortar todo", "Sorpresa" o arrastra sobre la onda.
        </p>
      ) : (
        <ul className="relative max-h-96 space-y-0.5 overflow-y-auto pr-1">
          {cortes.map((corte, indice) => (
            <Fila
              key={corte.id}
              corte={corte}
              numero={indice + 1}
              rejilla={rejilla}
              elegido={corte.id === seleccionado}
              sonando={corte.id === sonando}
              marcado={marcados.has(corte.id)}
            />
          ))}
        </ul>
      )}
    </section>
  );
};
