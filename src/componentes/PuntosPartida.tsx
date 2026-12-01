import { IDS_PUNTOS_PARTIDA, PUNTOS_PARTIDA } from '@/datos/puntosPartida';
import { aplicarPuntoPartida } from '@/stores/generador';
import { mostrarMensaje } from '@/stores/interfaz';

/** Tarjetas con configuraciones listas para empezar con un clic. */
export const PuntosPartida = () => (
  <section aria-labelledby="titulo-puntos-partida">
    <h2 id="titulo-puntos-partida" className="mb-2 text-sm font-semibold text-texto">
      Empieza desde…
    </h2>
    <ul className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 lg:mx-0 lg:grid lg:grid-cols-5 lg:px-0">
      {IDS_PUNTOS_PARTIDA.map((id) => (
        <li key={id} className="w-52 shrink-0 lg:w-auto">
          <button
            type="button"
            onClick={() => {
              aplicarPuntoPartida(id);
              mostrarMensaje(`Cargado: ${PUNTOS_PARTIDA[id].nombre}`);
            }}
            className="h-full w-full rounded-xl border border-borde bg-panel p-3 text-left transition-colors hover:border-acento/60 hover:bg-panel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento"
          >
            <span className="block text-sm font-semibold text-texto">
              {PUNTOS_PARTIDA[id].nombre}
            </span>
            <span className="mt-0.5 block text-xs text-texto-suave">
              {PUNTOS_PARTIDA[id].descripcion}
            </span>
          </button>
        </li>
      ))}
    </ul>
  </section>
);
