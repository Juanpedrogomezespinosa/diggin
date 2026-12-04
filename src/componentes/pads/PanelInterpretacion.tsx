import { useStore } from '@nanostores/react';
import { claseBoton, clasePanel } from '@/componentes/ui/clases';
import {
  DIVISIONES_REPEAT,
  ETIQUETAS_16_NIVELES,
  PARAMETROS_16_NIVELES,
  nombrePad,
} from '@/lib/pads/formato';
import {
  $interpretacion,
  $padElegido,
  $relojActivo,
  $idSalidaReloj,
  SWING,
  alternar16Niveles,
  alternarFullLevel,
  alternarRepeat,
  bpmDe,
  cambiarInterpretacion,
  transportePlay,
  transporteStop,
} from '@/stores/pads';
import { $proyecto } from '@/stores/sampler';

const claseActivo = '!border-acento !bg-acento/25';

/** Full Level, 16 Levels, Note Repeat y transporte. */
export const PanelInterpretacion = () => {
  const interpretacion = useStore($interpretacion);
  const elegido = useStore($padElegido);
  const relojActivo = useStore($relojActivo);
  const salidaReloj = useStore($idSalidaReloj);
  const proyecto = useStore($proyecto);
  if (proyecto === null) return null;
  const { fullLevel, dieciseisNiveles, repeat } = interpretacion;

  return (
    <section aria-labelledby="titulo-interpretacion" className={`${clasePanel} !space-y-3`}>
      <h2 id="titulo-interpretacion" className="text-lg font-semibold">
        Interpretación
      </h2>
      <div className="grid gap-3 md:grid-cols-3">
        <div className="space-y-2 rounded-lg border border-borde p-3">
          <button
            type="button"
            aria-pressed={fullLevel}
            onClick={alternarFullLevel}
            className={`${claseBoton} w-full ${fullLevel ? claseActivo : ''}`}
          >
            Full Level {fullLevel ? 'activado' : 'desactivado'}
          </button>
          <p className="text-xs text-texto-suave">
            Todos los golpes a la máxima velocidad, peguen como peguen.
          </p>
        </div>

        <div className="space-y-2 rounded-lg border border-borde p-3">
          <button
            type="button"
            aria-pressed={dieciseisNiveles.activo}
            onClick={alternar16Niveles}
            className={`${claseBoton} w-full ${dieciseisNiveles.activo ? claseActivo : ''}`}
          >
            16 Levels{' '}
            {dieciseisNiveles.activo
              ? `· ${nombrePad(dieciseisNiveles.origen.banco, dieciseisNiveles.origen.indice)}`
              : ''}
          </button>
          <label className="flex items-center gap-2 text-sm">
            <span className="text-texto-suave">Varía</span>
            <select
              className="flex-1 rounded-md border border-borde-fuerte bg-fondo px-2 py-1 text-sm"
              value={dieciseisNiveles.parametro}
              onChange={(evento) => {
                const parametro = PARAMETROS_16_NIVELES.find((p) => p === evento.target.value);
                if (parametro !== undefined) {
                  cambiarInterpretacion((actual) => ({
                    ...actual,
                    dieciseisNiveles: { ...actual.dieciseisNiveles, parametro },
                  }));
                }
              }}
            >
              {PARAMETROS_16_NIVELES.map((parametro) => (
                <option key={parametro} value={parametro}>
                  {ETIQUETAS_16_NIVELES[parametro]}
                </option>
              ))}
            </select>
          </label>
          <p className="text-xs text-texto-suave">
            Los 16 pads tocan el pad {nombrePad(elegido.banco, elegido.indice)} (el elegido al
            activarlo) con 16 valores, del pad 1 al 16. En tono, el pad 9 es el original.
          </p>
        </div>

        <div className="space-y-2 rounded-lg border border-borde p-3">
          <button
            type="button"
            aria-pressed={repeat.activo}
            onClick={alternarRepeat}
            className={`${claseBoton} w-full ${repeat.activo ? claseActivo : ''}`}
          >
            Note Repeat {repeat.activo ? 'activado' : 'desactivado'}
          </button>
          <div className="flex flex-wrap gap-1" role="group" aria-label="División">
            {DIVISIONES_REPEAT.map((division, indice) => (
              <button
                key={division.texto}
                type="button"
                aria-pressed={repeat.division === indice}
                onClick={() =>
                  cambiarInterpretacion((actual) => ({
                    ...actual,
                    repeat: { ...actual.repeat, division: indice },
                  }))
                }
                className={`${claseBoton} !px-1.5 !py-0.5 font-mono !text-xs ${repeat.division === indice ? claseActivo : ''}`}
              >
                {division.texto}
              </button>
            ))}
          </div>
          <label className="block text-sm">
            <span className="flex justify-between text-texto-suave">
              Swing{' '}
              <span className="font-mono text-acento-claro">
                {Math.round(repeat.swing * 100)} %
              </span>
            </span>
            <input
              type="range"
              className="w-full accent-acento"
              min={SWING.minimo}
              max={SWING.maximo}
              step={0.01}
              value={repeat.swing}
              onChange={(evento) =>
                cambiarInterpretacion((actual) => ({
                  ...actual,
                  repeat: { ...actual.repeat, swing: Number(evento.target.value) },
                }))
              }
            />
          </label>
          <p className="text-xs text-texto-suave">
            Mantén un pad pulsado y se repite a {bpmDe(proyecto).toLocaleString('es')} BPM.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={`${claseBoton} ${relojActivo ? claseActivo : ''}`}
          onClick={() => transportePlay()}
        >
          ▶ Play
        </button>
        <button type="button" className={claseBoton} onClick={transporteStop}>
          ■ Stop
        </button>
        <span className="text-xs text-texto-suave">
          {salidaReloj === null
            ? 'Sin salida MIDI para el reloj: el Note Repeat de la MPD irá a su propio tempo.'
            : relojActivo
              ? `Enviando reloj MIDI a ${bpmDe(proyecto).toLocaleString('es')} BPM: el Note Repeat de la MPD va a este tempo.`
              : 'Play envía reloj MIDI a la MPD para que su Note Repeat vaya al tempo del proyecto.'}
        </span>
      </div>
    </section>
  );
};
