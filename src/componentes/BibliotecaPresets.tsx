import { useId, useRef, useState } from 'react';
import { ListaVariantes } from '@/componentes/ListaVariantes';
import { Desplegable } from '@/componentes/ui/Desplegable';
import { claseBoton, claseInput } from '@/componentes/ui/clases';
import { DESCRIPTORES_ANIMO } from '@/datos/descriptores';
import { ETIQUETAS_FAMILIA, type Familia } from '@/datos/instrumentos';
import {
  CATEGORIAS_GALERIA,
  ETIQUETAS_CATEGORIA,
  IDS_PUNTOS_PARTIDA,
  PUNTOS_PARTIDA,
  filtrosDePunto,
  type CategoriaGaleria,
  type IdPuntoPartida,
} from '@/datos/puntosPartida';
import { FAMILIAS_MELODICAS, generarSemilla } from '@/lib/aleatorio';
import {
  CRITERIOS_VACIOS,
  ETIQUETAS_TEMPO,
  RANGOS_TEMPO,
  filtrarBiblioteca,
  hayCriterios,
  type CriteriosBiblioteca,
  type RangoTempo,
} from '@/lib/biblioteca';
import { variacionesDeFiltros } from '@/lib/variaciones';
import { aplicarPuntoPartida } from '@/stores/generador';
import { mostrarMensaje } from '@/stores/interfaz';
import { ANIMOS, type Animo, type Filtros } from '@/tipos/filtros';

/** Presets que se muestran al principio y cada vez que se pulsa "Mostrar más". */
const POR_PAGINA = 12;
/** Número de variaciones que se generan de un preset. */
const VARIACIONES_POR_PRESET = 4;

/** Biblioteca de presets con buscador, filtros y variaciones. */
export const BibliotecaPresets = () => {
  const [criterios, setCriterios] = useState<CriteriosBiblioteca>(CRITERIOS_VACIOS);
  const [visibles, setVisibles] = useState(POR_PAGINA);
  const [seleccionado, setSeleccionado] = useState<IdPuntoPartida | null>(null);
  const [variantes, setVariantes] = useState<Filtros[]>([]);
  const bloqueVariantes = useRef<HTMLDivElement>(null);
  const idBusqueda = useId();

  const resultados = filtrarBiblioteca(criterios);

  const cambiar = (cambios: Partial<CriteriosBiblioteca>): void => {
    setCriterios({ ...criterios, ...cambios });
    setVisibles(POR_PAGINA);
  };

  /** Cuántos presets quedarían al aplicar este cambio, con el resto de filtros como están. */
  const cuentaCon = (cambios: Partial<CriteriosBiblioteca>): number =>
    filtrarBiblioteca({ ...criterios, ...cambios }).length;

  const cargar = (id: IdPuntoPartida): void => {
    aplicarPuntoPartida(id);
    mostrarMensaje(`Cargado: ${PUNTOS_PARTIDA[id].nombre}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const generarVariaciones = (id: IdPuntoPartida): void => {
    setSeleccionado(id);
    setVariantes(
      variacionesDeFiltros(filtrosDePunto(id), generarSemilla(), VARIACIONES_POR_PRESET),
    );
    // Se espera al render para llevar la vista a las variaciones
    window.setTimeout(
      () => bloqueVariantes.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
      0,
    );
  };

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-lg border border-borde bg-fondo/60 p-3">
        <div>
          <label htmlFor={idBusqueda} className="sr-only">
            Buscar en la biblioteca
          </label>
          <input
            id={idBusqueda}
            type="search"
            placeholder="Busca por artista, disco, instrumento o estilo: Falsalarma, Griselda, cello…"
            value={criterios.texto}
            onChange={(evento) => cambiar({ texto: evento.target.value })}
            className={claseInput}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Desplegable<CategoriaGaleria | 'todos'>
            etiqueta="Escena"
            valor={criterios.escena}
            valorNeutro="todos"
            alCambiar={(escena) => cambiar({ escena })}
            opciones={[
              { valor: 'todos', etiqueta: 'Todas', cuenta: cuentaCon({ escena: 'todos' }) },
              ...CATEGORIAS_GALERIA.map((escena) => ({
                valor: escena,
                etiqueta: ETIQUETAS_CATEGORIA[escena],
                cuenta: cuentaCon({ escena }),
              })),
            ]}
          />
          <Desplegable<RangoTempo | 'todos'>
            etiqueta="Tempo"
            valor={criterios.tempo}
            valorNeutro="todos"
            alCambiar={(tempo) => cambiar({ tempo })}
            opciones={[
              { valor: 'todos', etiqueta: 'Todos', cuenta: cuentaCon({ tempo: 'todos' }) },
              ...RANGOS_TEMPO.map((tempo) => ({
                valor: tempo,
                etiqueta: ETIQUETAS_TEMPO[tempo],
                cuenta: cuentaCon({ tempo }),
              })),
            ]}
          />
          <Desplegable<Animo | 'todos'>
            etiqueta="Ánimo"
            valor={criterios.animo}
            valorNeutro="todos"
            alCambiar={(animo) => cambiar({ animo })}
            opciones={[
              { valor: 'todos', etiqueta: 'Todos', cuenta: cuentaCon({ animo: 'todos' }) },
              ...ANIMOS.map((animo) => ({
                valor: animo,
                etiqueta: DESCRIPTORES_ANIMO[animo].etiqueta,
                cuenta: cuentaCon({ animo }),
              })),
            ]}
          />
          <Desplegable<Familia | 'todos'>
            etiqueta="Instrumento principal"
            valor={criterios.familia}
            valorNeutro="todos"
            alCambiar={(familia) => cambiar({ familia })}
            opciones={[
              { valor: 'todos', etiqueta: 'Todos', cuenta: cuentaCon({ familia: 'todos' }) },
              ...FAMILIAS_MELODICAS.map((familia) => ({
                valor: familia,
                etiqueta: ETIQUETAS_FAMILIA[familia],
                cuenta: cuentaCon({ familia }),
              })),
            ]}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <p aria-live="polite" className="text-texto-suave">
            {resultados.length === IDS_PUNTOS_PARTIDA.length
              ? `${resultados.length} presets`
              : `${resultados.length} de ${IDS_PUNTOS_PARTIDA.length} presets`}
          </p>
          {hayCriterios(criterios) && (
            <button
              type="button"
              className={claseBoton}
              onClick={() => {
                setCriterios(CRITERIOS_VACIOS);
                setVisibles(POR_PAGINA);
              }}
            >
              Limpiar filtros
            </button>
          )}
        </div>
      </div>

      {resultados.length === 0 ? (
        <p className="text-sm text-texto-suave">
          Ningún preset coincide. Prueba con otra palabra o limpia los filtros.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {resultados.slice(0, visibles).map((id) => {
            const preset = PUNTOS_PARTIDA[id];
            return (
              <li
                key={id}
                className={`flex flex-col justify-between gap-3 rounded-lg border bg-fondo/60 p-3 ${
                  seleccionado === id ? 'border-acento' : 'border-borde'
                }`}
              >
                <div>
                  <p className="text-xs font-medium tracking-wide text-acento-claro uppercase">
                    {ETIQUETAS_CATEGORIA[preset.categoria]}
                  </p>
                  <p className="mt-0.5 font-semibold text-texto">{preset.nombre}</p>
                  <p className="mt-0.5 text-xs text-texto-suave">{preset.descripcion}</p>
                  {preset.inspiraciones.length > 0 && (
                    <p className="mt-1.5 line-clamp-2 text-xs text-texto-suave">
                      <span className="text-texto">Inspirado en:</span>{' '}
                      {preset.inspiraciones.join(', ')}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={claseBoton} onClick={() => cargar(id)}>
                    Cargar
                  </button>
                  <button
                    type="button"
                    className={claseBoton}
                    onClick={() => generarVariaciones(id)}
                  >
                    {seleccionado === id ? 'Otras variaciones' : 'Variaciones'}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {visibles < resultados.length && (
        <div className="flex justify-center">
          <button
            type="button"
            className={claseBoton}
            onClick={() => setVisibles(visibles + POR_PAGINA)}
          >
            Mostrar más ({resultados.length - visibles} restantes)
          </button>
        </div>
      )}

      {seleccionado !== null && variantes.length > 0 && (
        <div ref={bloqueVariantes} className="scroll-mt-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold">
                Variaciones de "{PUNTOS_PARTIDA[seleccionado].nombre}"
              </h3>
              <p className="text-xs text-texto-suave">
                Mismo estilo, carácter e instrumentos; cambian la tónica, el tempo y la estructura.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                className={claseBoton}
                onClick={() => generarVariaciones(seleccionado)}
              >
                Otras {VARIACIONES_POR_PRESET}
              </button>
              <button
                type="button"
                className={claseBoton}
                onClick={() => {
                  setSeleccionado(null);
                  setVariantes([]);
                }}
              >
                Cerrar
              </button>
            </div>
          </div>
          <ListaVariantes variantes={variantes} />
        </div>
      )}
    </div>
  );
};
