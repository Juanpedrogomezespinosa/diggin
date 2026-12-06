import { useStore } from '@nanostores/react';
import { useState } from 'react';
import { claseBoton } from '@/componentes/ui/clases';
import { generarSemilla } from '@/lib/aleatorio';
import { PASOS_MAXIMOS, type Fila } from '@/lib/secuenciador/formato';
import {
  $hayFilaCopiada,
  bateriaAleatoriaPatron,
  copiarFila,
  desplazarPatron,
  duplicarPatron,
  humanizarPatron,
  nombreFila,
  pegarFila,
  rellenarFila,
  vaciarFila,
} from '@/stores/secuenciador';

const clasePequeno = `${claseBoton} !px-2 !py-1 !text-xs`;

/** Cuánto mueve y cambia «Humanizar»: tiempo en pasos y velocidad en puntos. */
const HUMANIZAR = { tiempo: 0.12, velocidad: 14 } as const;

type Props = {
  banco: number;
  /** Fila elegida en este grupo (pad o instrumento), o null. */
  fila: Fila | null;
  largo: number;
};

/**
 * Herramientas de patrón: para todo el patrón (desplazar, duplicar, batería aleatoria,
 * humanizar) y para la fila del pad elegido (copiar, pegar, rellenar cada N…).
 * Todo se deshace con ⌘Z.
 */
export const HerramientasPatron = ({ banco, fila, largo }: Props) => {
  const hayCopiada = useStore($hayFilaCopiada);
  const [densidad, setDensidad] = useState(0.5);

  return (
    <div className="space-y-1.5 rounded-md border border-borde bg-superficie/60 px-2 py-1.5 text-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="w-14 text-texto-suave">Patrón</span>
        <button
          type="button"
          className={clasePequeno}
          onClick={() => desplazarPatron(banco, -1, null)}
          title="Mueve todo el patrón un paso a la izquierda (lo que sale entra por el final)"
        >
          ◀ Paso
        </button>
        <button
          type="button"
          className={clasePequeno}
          onClick={() => desplazarPatron(banco, 1, null)}
          title="Mueve todo el patrón un paso a la derecha"
        >
          Paso ▶
        </button>
        <button
          type="button"
          className={clasePequeno}
          disabled={largo >= PASOS_MAXIMOS}
          onClick={() => duplicarPatron(banco)}
          title="Dobla el largo copiando lo que hay detrás, para variar la segunda mitad"
        >
          Duplicar ×2
        </button>
        <button
          type="button"
          className={clasePequeno}
          onClick={() => humanizarPatron(banco, null, { ...HUMANIZAR, semilla: generarSemilla() })}
          title="Pequeñas variaciones de tiempo y de velocidad en todo el patrón"
        >
          Humanizar
        </button>
        <span className="mx-1 h-4 w-px bg-borde" />
        <button
          type="button"
          className={clasePequeno}
          onClick={() => bateriaAleatoriaPatron(banco, null, densidad)}
          title="Un ritmo al azar con sentido: cada pad hace su papel según su nombre (bombo, caja, charles…). Sustituye lo que hay"
        >
          🎲 Batería aleatoria
        </button>
        <label className="flex items-center gap-1">
          <span className="text-texto-suave">Relleno</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={densidad}
            onChange={(evento) => setDensidad(Number(evento.target.value))}
            className="w-20 accent-[var(--color-acento)]"
            aria-label="Cuánto relleno lleva la batería aleatoria"
          />
          <span className="w-8 font-mono">{Math.round(densidad * 100)} %</span>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="w-14 truncate text-texto-suave">
          {fila === null ? 'Fila' : nombreFila(banco, fila)}
        </span>
        {fila === null ? (
          <span className="text-texto-suave">
            Elige un pad o un instrumento (clic en su nombre) para sus herramientas
          </span>
        ) : (
          <>
            <button type="button" className={clasePequeno} onClick={() => copiarFila(banco, fila)}>
              Copiar
            </button>
            <button
              type="button"
              className={clasePequeno}
              disabled={!hayCopiada}
              onClick={() => pegarFila(banco, fila)}
              title="Pega los pasos copiados en esta fila (sirve entre pads y entre patrones)"
            >
              Pegar
            </button>
            <button type="button" className={clasePequeno} onClick={() => vaciarFila(banco, fila)}>
              Vaciar
            </button>
            <span className="text-texto-suave">Rellenar cada</span>
            {[1, 2, 4, 8].map((cada) => (
              <button
                key={cada}
                type="button"
                className={clasePequeno}
                onClick={() => rellenarFila(banco, fila, cada)}
                title={`Un golpe cada ${cada} ${cada === 1 ? 'paso' : 'pasos'} (sustituye la fila)`}
              >
                {cada}
              </button>
            ))}
            <button
              type="button"
              className={clasePequeno}
              onClick={() => desplazarPatron(banco, -1, fila)}
              aria-label="Mover la fila un paso a la izquierda"
            >
              ◀
            </button>
            <button
              type="button"
              className={clasePequeno}
              onClick={() => desplazarPatron(banco, 1, fila)}
              aria-label="Mover la fila un paso a la derecha"
            >
              ▶
            </button>
            <button
              type="button"
              className={clasePequeno}
              onClick={() =>
                humanizarPatron(banco, fila, { ...HUMANIZAR, semilla: generarSemilla() })
              }
            >
              Humanizar
            </button>
            {typeof fila === 'number' && (
              <button
                type="button"
                className={clasePequeno}
                onClick={() => bateriaAleatoriaPatron(banco, fila, densidad)}
                title="Un ritmo al azar para este pad, según su papel"
              >
                🎲
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
};
