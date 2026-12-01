import { useRef, useState } from 'react';
import { ListaVariantes } from '@/componentes/ListaVariantes';
import { claseBoton } from '@/componentes/ui/clases';
import { GrupoRadios } from '@/componentes/ui/controles';
import {
  CATEGORIAS_GALERIA,
  ETIQUETAS_CATEGORIA,
  IDS_PUNTOS_PARTIDA,
  PUNTOS_PARTIDA,
  filtrosDePunto,
  type CategoriaGaleria,
  type IdPuntoPartida,
} from '@/datos/puntosPartida';
import { generarSemilla } from '@/lib/aleatorio';
import { variacionesDeFiltros } from '@/lib/variaciones';
import { aplicarPuntoPartida } from '@/stores/generador';
import { mostrarMensaje } from '@/stores/interfaz';
import type { Filtros } from '@/tipos/filtros';

/** Número de variaciones que se generan de un preset. */
const VARIACIONES_POR_PRESET = 4;

type Filtro = CategoriaGaleria | 'todas';

/** Galería de presets listos: cargar uno o generar variaciones a partir de él. */
export const GaleriaPresets = () => {
  const [categoria, setCategoria] = useState<Filtro>('todas');
  const [seleccionado, setSeleccionado] = useState<IdPuntoPartida | null>(null);
  const [variantes, setVariantes] = useState<Filtros[]>([]);
  const bloqueVariantes = useRef<HTMLDivElement>(null);

  const visibles = IDS_PUNTOS_PARTIDA.filter(
    (id) => categoria === 'todas' || PUNTOS_PARTIDA[id].categoria === categoria,
  );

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
      <GrupoRadios
        leyenda="Categoría"
        opciones={[
          { valor: 'todas' as const, etiqueta: 'Todas' },
          ...CATEGORIAS_GALERIA.map((valor) => ({ valor, etiqueta: ETIQUETAS_CATEGORIA[valor] })),
        ]}
        valor={categoria}
        alCambiar={setCategoria}
      />

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {visibles.map((id) => {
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
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={claseBoton} onClick={() => cargar(id)}>
                  Cargar
                </button>
                <button type="button" className={claseBoton} onClick={() => generarVariaciones(id)}>
                  {seleccionado === id ? 'Otras variaciones' : 'Variaciones'}
                </button>
              </div>
            </li>
          );
        })}
      </ul>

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
