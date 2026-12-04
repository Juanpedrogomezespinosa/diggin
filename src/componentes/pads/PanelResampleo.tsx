import { useStore } from '@nanostores/react';
import { claseBoton, clasePanel } from '@/componentes/ui/clases';
import {
  $escuchandoResampleo,
  $resampleo,
  $resampleoAlTocar,
  alternarResampleo,
  descargarResampleo,
  descartarResampleo,
  escucharResampleo,
  mandarResampleo,
} from '@/stores/pads';
import { $proyecto } from '@/stores/sampler';

const clasePequeno = `${claseBoton} !px-2 !py-1 !text-xs`;

const reloj = (segundos: number): string => {
  const minutos = Math.floor(segundos / 60);
  const resto = segundos - minutos * 60;
  return `${minutos}:${resto.toFixed(1).padStart(4, '0').replace('.', ',')}`;
};

/** Medidor del pico: de -48 dB a 0 dB. */
const anchoPico = (pico: number): number =>
  pico <= 0 ? 0 : Math.min(100, Math.max(0, ((20 * Math.log10(pico) + 48) / 48) * 100));

/** Resamplear: grabar lo que suena por los pads y los efectos como un audio nuevo. */
export const PanelResampleo = () => {
  const proyecto = useStore($proyecto);
  const estado = useStore($resampleo);
  const alTocar = useStore($resampleoAlTocar);
  const escuchando = useStore($escuchandoResampleo);
  if (proyecto === null) return null;
  const activo = estado.tipo === 'grabando' || estado.tipo === 'armado';

  return (
    <section aria-labelledby="titulo-resampleo" className={`${clasePanel} !space-y-3`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="titulo-resampleo" className="text-lg font-semibold">
          Resamplear
        </h2>
        <span className="text-xs text-texto-suave">
          Graba lo que suena por los pads, con los efectos de los buses y del máster.
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={alternarResampleo}
          disabled={estado.tipo === 'preparando'}
          aria-pressed={activo}
          className={`${claseBoton} ${activo ? '!border-red-500 !bg-red-950 text-red-200' : ''}`}
        >
          {estado.tipo === 'grabando'
            ? '■ Parar'
            : estado.tipo === 'armado'
              ? '■ Cancelar'
              : '● Grabar'}
        </button>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="accent-acento"
            checked={alTocar}
            disabled={activo}
            onChange={(evento) => $resampleoAlTocar.set(evento.target.checked)}
          />
          Empezar al tocar el primer pad
        </label>

        {estado.tipo === 'armado' && (
          <span className="text-sm text-acento-claro" role="status">
            Preparado: empieza a grabar con el primer golpe.
          </span>
        )}
        {estado.tipo === 'grabando' && (
          <div className="flex items-center gap-3" role="status">
            <span className="font-mono text-sm text-red-300">● {reloj(estado.segundos)}</span>
            <div className="h-2 w-40 overflow-hidden rounded bg-fondo" aria-hidden="true">
              <div
                className={`h-full ${estado.pico >= 0.99 ? 'bg-red-500' : 'bg-acento'}`}
                style={{ width: `${anchoPico(estado.pico)}%` }}
              />
            </div>
            {estado.pico >= 0.99 && <span className="text-xs text-red-300">¡Satura!</span>}
          </div>
        )}
      </div>

      {estado.tipo === 'listo' && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-borde p-3">
          <span className="min-w-0 flex-1 truncate text-sm">
            <span className="font-medium">{estado.nombre}</span>{' '}
            <span className="font-mono text-xs text-texto-suave">{reloj(estado.segundos)}</span>
          </span>
          <button type="button" className={clasePequeno} onClick={escucharResampleo}>
            {escuchando ? '■ Parar' : '▶ Escuchar'}
          </button>
          <button type="button" className={clasePequeno} onClick={descargarResampleo}>
            Descargar WAV
          </button>
          <button
            type="button"
            className={clasePequeno}
            onClick={() => void mandarResampleo('sampler')}
            title="Abre el sampler con un proyecto nuevo hecho con este audio"
          >
            Al sampler →
          </button>
          <button
            type="button"
            className={clasePequeno}
            onClick={() => void mandarResampleo('editor')}
          >
            Al editor →
          </button>
          <button type="button" className={clasePequeno} onClick={descartarResampleo}>
            Descartar
          </button>
        </div>
      )}

      <p className="text-xs text-texto-suave">
        Se quita el silencio del final (y del principio si empieza al tocar). También se puede
        grabar con el botón Rec de la MPD en modo MMC, o asignarlo a un botón con MIDI learn.
      </p>
    </section>
  );
};
