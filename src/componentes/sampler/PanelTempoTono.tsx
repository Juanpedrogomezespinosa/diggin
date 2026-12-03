import { useStore } from '@nanostores/react';
import { CampoNumero } from '@/componentes/sampler/CampoNumero';
import { claseBoton, clasePanel } from '@/componentes/ui/clases';
import { MODOS_TONO, type ModoTono } from '@/lib/proyecto/formato';
import {
  $proyecto,
  audioPrincipal,
  cambiarTransformacion,
  hayTransformacion,
  restablecerTransformacion,
} from '@/stores/sampler';

const ETIQUETAS_MODO: Record<ModoTono, { texto: string; ayuda: string }> = {
  conservar: {
    texto: 'Conservar tono',
    ayuda: 'El tempo cambia y el tono se queda donde está',
  },
  vinilo: {
    texto: 'Como un vinilo',
    ayuda: 'Acelerar sube el tono y frenar lo baja, como en un plato o una SP-404',
  },
};

/** "+2", "−0,8"… con signo y coma decimal. */
const conSigno = (valor: number): string =>
  `${valor > 0 ? '+' : valor < 0 ? '−' : '±'}${Math.abs(valor).toLocaleString('es', {
    maximumFractionDigits: 2,
  })}`;

/** Tempo de destino y tono con que suena y se exporta todo el proyecto. */
export const PanelTempoTono = () => {
  const proyecto = useStore($proyecto);
  const audio = audioPrincipal(proyecto);
  if (proyecto === null || audio === undefined) return null;

  const { bpmDestino, semitonos, modo } = proyecto.transformacion;
  const bpmOriginal = proyecto.tempo.bpm;
  const sigueMusica = audio.rejilla === 'musica' && audio.pulsos !== null;
  // En modo vinilo el tono también sigue a la velocidad media
  const semitonosVelocidad =
    modo === 'vinilo' && bpmDestino !== null ? 12 * Math.log2(bpmDestino / bpmOriginal) : 0;
  const tonoTotal = semitonos + semitonosVelocidad;
  const activo = hayTransformacion(proyecto);

  const resumen = !activo
    ? 'Sin cambios: suena y se exporta el audio original.'
    : [
        bpmDestino === null
          ? 'Tempo original'
          : `A ${bpmDestino.toLocaleString('es')} BPM${sigueMusica ? ' clavados, cuadrado pulso a pulso' : ''}`,
        Math.abs(tonoTotal) < 0.005
          ? 'mismo tono'
          : `tono ${conSigno(Math.round(tonoTotal * 100) / 100)} semitonos`,
      ].join(' · ') + '. Así suena y así se exporta.';

  return (
    <section aria-labelledby="titulo-tempo-tono" className={`${clasePanel} !space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="titulo-tempo-tono" className="text-lg font-semibold">
          Tempo y tono
        </h2>
        <button
          type="button"
          className={`${claseBoton} !px-2 !py-1 !text-xs`}
          disabled={!activo}
          onClick={restablecerTransformacion}
        >
          Restablecer
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <CampoNumero
            etiqueta="Tempo de destino"
            valor={bpmDestino ?? bpmOriginal}
            decimales={2}
            paso={1}
            sufijo="BPM"
            alCambiar={(bpm) =>
              cambiarTransformacion({
                // Escribir el tempo original equivale a no cambiarlo
                bpmDestino: Math.abs(bpm - bpmOriginal) < 0.005 && !sigueMusica ? null : bpm,
              })
            }
          />
          <button
            type="button"
            className={`${claseBoton} !px-2 !py-1 !text-xs`}
            disabled={bpmDestino === null}
            onClick={() => cambiarTransformacion({ bpmDestino: null })}
            title="Vuelve al tempo original del audio"
          >
            = original
          </button>
          <span className="text-xs text-texto-suave">
            Original: {sigueMusica ? '≈ ' : ''}
            {bpmOriginal.toLocaleString('es')} BPM
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={`${claseBoton} !px-2 !py-1`}
            aria-label="Bajar un semitono"
            onClick={() => cambiarTransformacion({ semitonos: semitonos - 1 })}
          >
            −
          </button>
          <CampoNumero
            etiqueta="Tono"
            valor={semitonos}
            decimales={2}
            paso={1}
            sufijo="semitonos"
            alCambiar={(valor) => cambiarTransformacion({ semitonos: valor })}
          />
          <button
            type="button"
            className={`${claseBoton} !px-2 !py-1`}
            aria-label="Subir un semitono"
            onClick={() => cambiarTransformacion({ semitonos: semitonos + 1 })}
          >
            +
          </button>
        </div>

        <div role="group" aria-label="Modo del tono" className="flex">
          {MODOS_TONO.map((valor, indice) => (
            <button
              key={valor}
              type="button"
              aria-pressed={modo === valor}
              title={ETIQUETAS_MODO[valor].ayuda}
              onClick={() => cambiarTransformacion({ modo: valor })}
              className={`${claseBoton} ${indice === 0 ? '!rounded-r-none' : '-ml-px !rounded-l-none'} ${
                modo === valor ? '!border-acento !bg-acento/20' : ''
              }`}
            >
              {ETIQUETAS_MODO[valor].texto}
            </button>
          ))}
        </div>
      </div>

      <p className="text-xs text-texto-suave">
        {resumen}
        {modo === 'vinilo' && Math.abs(semitonosVelocidad) >= 0.005 && (
          <> La velocidad mueve el tono {conSigno(Math.round(semitonosVelocidad * 100) / 100)}.</>
        )}{' '}
        La onda, la rejilla y los cortes siguen en el tiempo del original.
      </p>
    </section>
  );
};
