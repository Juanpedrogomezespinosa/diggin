import { useStore } from '@nanostores/react';
import { useEffect, useState } from 'react';
import { claseBoton, clasePanel } from '@/componentes/ui/clases';
import { Deslizador } from '@/componentes/ui/controles';
import {
  BPM_SECUENCIADOR,
  REJILLAS_CUANTIZACION,
  SWING_SECUENCIADOR,
} from '@/lib/secuenciador/formato';
import { $midi, $monitor, $padElegido, bpmDe, conectarMidi } from '@/stores/pads';
import { $proyecto } from '@/stores/sampler';
import {
  $grabando,
  $metronomo,
  $modoPasos,
  $modoTeclado,
  $octavaTeclado,
  $precuenta,
  OCTAVAS_TECLADO,
  $sonando,
  alternarModoPasos,
  alternarModoTeclado,
  cambiarOctavaTeclado,
  alternarPlay,
  arrancarSecuenciador,
  cambiarBpm,
  cambiarCuantizacion,
  cambiarSwing,
  cuantizarPatron,
  pulsarGrabar,
} from '@/stores/secuenciador';

const claseActivo = '!border-acento !bg-acento/25';

const esCampoDeTexto = (objetivo: EventTarget | null): boolean =>
  objetivo instanceof HTMLElement &&
  (objetivo.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(objetivo.tagName));

/** Play, grabar, metrónomo, tempo, swing y modo pasos. */
export const TransporteSecuenciador = () => {
  const proyecto = useStore($proyecto);
  const sonando = useStore($sonando);
  const grabando = useStore($grabando);
  const metronomo = useStore($metronomo);
  const modoPasos = useStore($modoPasos);
  const precuenta = useStore($precuenta);
  const modoTeclado = useStore($modoTeclado);
  const octava = useStore($octavaTeclado);
  const elegido = useStore($padElegido);
  const midi = useStore($midi);
  const monitor = useStore($monitor);
  const ultimaSenal = monitor[0];
  const bpm = proyecto === null ? 90 : bpmDe(proyecto);
  const [textoBpm, setTextoBpm] = useState(String(bpm));
  useEffect(() => setTextoBpm(String(bpm)), [bpm]);

  useEffect(() => {
    arrancarSecuenciador();
    // Espacio: play / stop, como en FL Studio
    const alPulsar = (evento: KeyboardEvent): void => {
      if (evento.code !== 'Space' || esCampoDeTexto(evento.target) || evento.repeat) return;
      evento.preventDefault();
      alternarPlay();
    };
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  }, []);

  if (proyecto === null) return null;
  const propio = proyecto.secuenciador.bpm !== null;
  const { cuantizacion } = proyecto.secuenciador;

  const aplicarBpm = (): void => {
    const valor = Number.parseFloat(textoBpm.replace(',', '.'));
    if (Number.isFinite(valor)) cambiarBpm(valor);
    else setTextoBpm(String(bpm));
  };

  return (
    <section
      aria-label="Transporte"
      className={`${clasePanel} flex flex-wrap items-center gap-3 !space-y-0`}
    >
      <button
        type="button"
        onClick={alternarPlay}
        aria-pressed={sonando}
        title="Espacio"
        className={`${claseBoton} min-w-24 ${sonando ? claseActivo : ''}`}
      >
        {sonando ? '■ Stop' : '▶ Play'}
      </button>
      <button
        type="button"
        onClick={pulsarGrabar}
        aria-pressed={grabando}
        title="Parado: arranca grabando (con precuenta si está activa). Sonando: entra o sale de grabación. Lo que toques se graba en el patrón de su grupo"
        className={`${claseBoton} ${grabando ? '!border-red-500 !bg-red-950 text-red-200' : ''}`}
      >
        ● Grabar
      </button>
      <button
        type="button"
        onClick={() => $precuenta.set(!precuenta)}
        aria-pressed={precuenta}
        title="Un compás de metrónomo antes de grabar con el transporte parado"
        className={`${claseBoton} ${precuenta ? claseActivo : ''}`}
      >
        Precuenta
      </button>
      <button
        type="button"
        onClick={() => $metronomo.set(!metronomo)}
        aria-pressed={metronomo}
        className={`${claseBoton} ${metronomo ? claseActivo : ''}`}
      >
        Metrónomo
      </button>
      <button
        type="button"
        onClick={alternarModoPasos}
        aria-pressed={modoPasos}
        title="Como el Step Mode de Maschine: los 16 pads (o la MPD) ponen y quitan pasos del pad elegido"
        className={`${claseBoton} ${modoPasos ? claseActivo : ''}`}
      >
        Modo pasos
      </button>
      <button
        type="button"
        onClick={alternarModoTeclado}
        aria-pressed={modoTeclado}
        title="Como el Keyboard Mode de Maschine: los 16 pads tocan el pad elegido en 16 semitonos (pad 1 = tono original)"
        className={`${claseBoton} ${modoTeclado ? claseActivo : ''}`}
      >
        Modo teclado
      </button>
      {modoTeclado && (
        <div
          className="flex items-center gap-1 text-sm"
          role="group"
          aria-label="Octava del teclado"
        >
          <button
            type="button"
            className={`${claseBoton} !px-2 !py-1`}
            disabled={octava <= OCTAVAS_TECLADO.minimo}
            onClick={() => cambiarOctavaTeclado(-1)}
            aria-label="Bajar una octava"
          >
            −
          </button>
          <span className="w-16 text-center font-mono text-xs">
            Oct {octava > 0 ? `+${octava}` : octava}
          </span>
          <button
            type="button"
            className={`${claseBoton} !px-2 !py-1`}
            disabled={octava >= OCTAVAS_TECLADO.maximo}
            onClick={() => cambiarOctavaTeclado(1)}
            aria-label="Subir una octava"
          >
            +
          </button>
        </div>
      )}

      <label className="flex items-center gap-2 text-sm">
        <span className="text-texto-suave">BPM</span>
        <input
          type="text"
          inputMode="decimal"
          value={textoBpm}
          onChange={(evento) => setTextoBpm(evento.target.value)}
          onBlur={aplicarBpm}
          onKeyDown={(evento) => {
            if (evento.key === 'Enter') evento.currentTarget.blur();
          }}
          aria-label={`Tempo, de ${BPM_SECUENCIADOR.minimo} a ${BPM_SECUENCIADOR.maximo} BPM`}
          className="w-20 rounded-md border border-borde-fuerte bg-fondo px-2 py-1 font-mono text-sm"
        />
      </label>
      {propio && (
        <button
          type="button"
          className={`${claseBoton} !px-2 !py-1 !text-xs`}
          onClick={() => cambiarBpm(null)}
          title="Vuelve al tempo del sampler"
        >
          Tempo del proyecto
        </button>
      )}
      <div className="w-56">
        <Deslizador
          etiqueta="Swing"
          valor={proyecto.secuenciador.swing}
          minimo={SWING_SECUENCIADOR.minimo}
          maximo={SWING_SECUENCIADOR.maximo}
          paso={0.01}
          formatear={(v) => `${Math.round(v * 100)} %`}
          alCambiar={cambiarSwing}
        />
      </div>

      <div className="flex w-full flex-wrap items-center gap-3 border-t border-borde pt-3">
        <label className="flex items-center gap-2 text-sm">
          <span className="text-texto-suave">Cuantizar a</span>
          <select
            className="rounded-md border border-borde-fuerte bg-fondo px-2 py-1 text-sm"
            value={cuantizacion.rejilla}
            onChange={(evento) =>
              cambiarCuantizacion({
                rejilla:
                  REJILLAS_CUANTIZACION.find((r) => r.id === evento.target.value)?.id ?? '1/16',
              })
            }
          >
            {REJILLAS_CUANTIZACION.map((rejilla) => (
              <option key={rejilla.id} value={rejilla.id}>
                {rejilla.texto}
              </option>
            ))}
          </select>
        </label>
        <div className="w-56">
          <Deslizador
            etiqueta="Fuerza"
            valor={cuantizacion.fuerza}
            minimo={0}
            maximo={1}
            paso={0.05}
            formatear={(v) => `${Math.round(v * 100)} %`}
            alCambiar={(fuerza) => cambiarCuantizacion({ fuerza })}
            ayuda="100 %: justo en la rejilla. Menos: se acerca y conserva parte de tu groove."
          />
        </div>
        <button
          type="button"
          className={`${claseBoton} !px-2 !py-1 !text-xs`}
          onClick={() => cuantizarPatron(elegido.banco)}
          title="Aplica la cuantización a las notas que ya están en el patrón del grupo del pad elegido. ⌘Z lo deshace"
        >
          Cuantizar el patrón
        </button>
        <div className="ml-auto flex flex-wrap items-center gap-2 text-xs text-texto-suave">
          <span>
            MPD: Play arranca · Stop para · Rec graba (parado, con precuenta; sonando, entra y sale)
          </span>
          {midi.tipo === 'listo' && !midi.sysex && (
            <button
              type="button"
              className={`${claseBoton} !border-acento !px-2 !py-1 !text-xs`}
              onClick={() => void conectarMidi(true)}
              title="El Rec de la MPD solo llega por MMC, que son mensajes SysEx: Chrome pide un permiso aparte para ellos"
            >
              Activar el Rec de la MPD
            </button>
          )}
          {ultimaSenal !== undefined && (
            <span className="font-mono" title="Lo último que ha llegado de la MPD">
              Última señal: {ultimaSenal.texto}
            </span>
          )}
        </div>
      </div>
    </section>
  );
};
