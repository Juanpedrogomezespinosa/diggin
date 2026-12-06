import { useStore } from '@nanostores/react';
import { useEffect, useRef } from 'react';
import { BarraProyecto } from '@/componentes/secuenciador/BarraProyecto';
import { usePosicion } from '@/componentes/secuenciador/usePosicion';
import { claseBoton } from '@/componentes/ui/clases';
import { abrirTutorial } from '@/stores/tutorial';
import { PASOS_POR_PULSO } from '@/lib/secuenciador/formato';
import { $cargandoPads, $resampleo, arrancarPaginaPads, bpmDe } from '@/stores/pads';
import {
  $estadoCarga,
  $idProyecto,
  $proyecto,
  $proyectos,
  abrirProyecto,
  arrancarEstudio,
} from '@/stores/sampler';
import {
  $exportando,
  $grabando,
  $inicioCancion,
  $metronomo,
  $sonando,
  alternarPlay,
  cambiarModo,
  cancelarExportar,
  exportarAudio,
  pulsarGrabar,
} from '@/stores/secuenciador';
import {
  $altoBarra,
  $ventanas,
  $ventanasOcultas,
  IDS_VENTANA,
  VENTANAS,
  abrirVentana,
  alternarOcultas,
  alternarVentana,
  atajoVentana,
} from '@/stores/ventanas';

const clasePequeno = `${claseBoton} !px-2 !py-1 !text-xs`;
const claseActivo = '!border-acento !bg-acento/25';

/** Texto corto de cada ventana en la barra. */
const TEXTO_BOTON: Record<(typeof IDS_VENTANA)[number], string> = {
  canales: 'Channel Rack',
  pianoRoll: 'Piano roll',
  pads: 'Pads',
  editorPad: 'Editor del pad',
  efectos: 'Mezclador',
  transporte: 'Grabación y MPD',
  resampleo: 'Resamplear',
  sampler: 'Sampler',
  editor: 'Editor',
  prompts: 'Prompts',
  midi: 'MIDI',
  instrumento: 'Instrumento',
};

const duracionTexto = (segundos: number): string => {
  const minutos = Math.floor(segundos / 60);
  return `${minutos}:${String(Math.floor(segundos - minutos * 60)).padStart(2, '0')}`;
};

const esCampoDeTexto = (objetivo: EventTarget | null): boolean =>
  objetivo instanceof HTMLElement &&
  (objetivo.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(objetivo.tagName));

/**
 * Barra de arriba del escritorio, como la de FL Studio: proyecto, transporte con el
 * selector Patrón / Canción, tempo, tonalidad y compás, y los botones de las ventanas
 * (F5 despeja la playlist; F6, F7, F8, F9 y F10 abren y cierran su ventana).
 */
export const BarraEscritorio = () => {
  const proyecto = useStore($proyecto);
  const idProyecto = useStore($idProyecto);
  const proyectos = useStore($proyectos);
  const estado = useStore($estadoCarga);
  const cargando = useStore($cargandoPads);
  const sonando = useStore($sonando);
  const grabando = useStore($grabando);
  const metronomo = useStore($metronomo);
  const inicio = useStore($inicioCancion);
  const exportando = useStore($exportando);
  const resampleo = useStore($resampleo);
  const ventanas = useStore($ventanas);
  const ocultas = useStore($ventanasOcultas);
  const barra = useRef<HTMLElement>(null);
  const enCancion = proyecto?.secuenciador.modo === 'cancion';
  const posicion = usePosicion(true, enCancion);

  useEffect(() => {
    void (async () => {
      await arrancarPaginaPads();
      // Sin proyecto no hay estudio: a la bienvenida, a crear o importar uno
      if (!(await arrancarEstudio())) {
        window.location.replace('/');
        return;
      }
      // Las direcciones viejas (/sampler, /editor…) llegan con la ventana que abrir
      const pedida = new URLSearchParams(window.location.search).get('ventana');
      const id = IDS_VENTANA.find((candidata) => candidata === pedida);
      if (id !== undefined) abrirVentana(id);
      if (window.location.search !== '') window.history.replaceState(null, '', '/estudio');
    })();
    // Teclas de función, como en FL (en el Mac casi no se usan para otra cosa)
    const alPulsar = (evento: KeyboardEvent): void => {
      if (esCampoDeTexto(evento.target) || evento.metaKey || evento.ctrlKey || evento.altKey)
        return;
      if (atajoVentana(evento.key)) evento.preventDefault();
    };
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  }, []);

  // Las ventanas maximizadas empiezan debajo de la barra (que cambia de alto al estrecharse)
  useEffect(() => {
    const elemento = barra.current;
    if (elemento === null) return;
    const observador = new ResizeObserver(() => $altoBarra.set(elemento.offsetHeight));
    observador.observe(elemento);
    return () => observador.disconnect();
  }, []);

  const pasosCompas = PASOS_POR_PULSO * (proyecto?.tempo.pulsosPorCompas ?? 4);
  const segundosPaso = proyecto === null ? 0 : 60 / bpmDe(proyecto) / PASOS_POR_PULSO;
  const paso = posicion ?? (enCancion ? inicio : 0);
  const contador = `${Math.floor(paso / pasosCompas) + 1}.${
    Math.floor((paso % pasosCompas) / PASOS_POR_PULSO) + 1
  } · ${duracionTexto(paso * segundosPaso)}`;
  const grabandoAudio = resampleo.tipo === 'grabando' || resampleo.tipo === 'armado';

  return (
    <header
      ref={barra}
      className="relative z-10 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-borde-fuerte bg-panel px-3 py-2"
    >
      <span className="text-lg font-bold tracking-tight">
        Diggin<span className="text-acento">'</span>
      </span>
      <a href="/" className={clasePequeno} title="Bienvenida: proyecto nuevo, importar o recientes">
        ⌂ Inicio
      </a>
      <select
        className="max-w-56 rounded-md border border-borde-fuerte bg-fondo px-2 py-1 text-xs"
        value={idProyecto ?? ''}
        disabled={estado.tipo === 'cargando'}
        aria-label="Proyecto"
        onChange={(evento) => {
          if (evento.target.value !== '') void abrirProyecto(evento.target.value);
          evento.target.blur();
        }}
      >
        <option value="" disabled>
          {proyectos.length === 0 ? 'No hay proyectos' : 'Elige un proyecto…'}
        </option>
        {proyectos.map((resumen) => (
          <option key={resumen.id} value={resumen.id}>
            {resumen.nombre}
          </option>
        ))}
      </select>
      {(cargando || estado.tipo === 'cargando') && (
        <span className="text-xs text-texto-suave" role="status">
          Preparando los sonidos…
        </span>
      )}

      {proyecto !== null && (
        <>
          {/* Transporte: un solo Play, con el selector Patrón / Canción como en FL */}
          <div className="flex items-center gap-1.5">
            <div role="radiogroup" aria-label="Qué suena con el Play" className="flex">
              {(
                [
                  ['patron', 'PAT', 'Patrón: suenan los patrones activos de cada grupo, en bucle'],
                  ['cancion', 'SONG', 'Canción: suena la playlist desde el marcador ▼'],
                ] as const
              ).map(([modo, texto, ayuda], indice) => (
                <button
                  key={modo}
                  type="button"
                  role="radio"
                  aria-checked={proyecto.secuenciador.modo === modo}
                  title={ayuda}
                  onClick={() => cambiarModo(modo)}
                  className={`${clasePequeno} font-mono ${indice === 0 ? '!rounded-r-none' : '-ml-px !rounded-l-none'} ${proyecto.secuenciador.modo === modo ? claseActivo : ''}`}
                >
                  {texto}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={alternarPlay}
              aria-pressed={sonando}
              title="Espacio"
              className={`${clasePequeno} min-w-16 ${sonando ? claseActivo : ''}`}
            >
              {sonando ? '■ Stop' : '▶ Play'}
            </button>
            <button
              type="button"
              onClick={pulsarGrabar}
              aria-pressed={grabando}
              aria-label="Grabar"
              title="Graba lo que toques en el patrón que suena en cada grupo"
              className={`${clasePequeno} ${grabando ? '!border-red-500 !bg-red-950 text-red-200' : ''}`}
            >
              ●
            </button>
            <button
              type="button"
              onClick={() => $metronomo.set(!metronomo)}
              aria-pressed={metronomo}
              title="Metrónomo"
              className={`${clasePequeno} ${metronomo ? claseActivo : ''}`}
            >
              ♩ Clic
            </button>
            <span
              className="min-w-24 rounded-md border border-borde-fuerte bg-fondo px-2 py-0.5 text-center font-mono text-sm"
              title="Compás · pulso · tiempo"
            >
              {contador}
            </span>
          </div>
          <BarraProyecto incrustada conNombre={false} />
          {exportando ? (
            <button
              type="button"
              className={`${clasePequeno} ${claseActivo}`}
              onClick={cancelarExportar}
            >
              ■ Cancelar exportación
            </button>
          ) : (
            <button
              type="button"
              className={clasePequeno}
              disabled={grabandoAudio}
              onClick={() => void exportarAudio()}
              title="Graba lo que suena (la canción o una vuelta de los patrones) con los efectos. El audio sale en «Resamplear»"
            >
              ⤓ Exportar
            </button>
          )}
        </>
      )}

      {/* Ventanas */}
      <nav aria-label="Ventanas" className="ml-auto flex flex-wrap gap-1">
        <button
          type="button"
          onClick={alternarOcultas}
          aria-pressed={ocultas}
          title="F5 · Esconde todas las ventanas para ver la playlist despejada (y las vuelve a enseñar)"
          className={`${clasePequeno} ${ocultas ? claseActivo : ''}`}
        >
          Playlist <span className="font-mono text-[10px] text-texto-suave">F5</span>
        </button>
        <button
          type="button"
          onClick={abrirTutorial}
          title="Vuelve a ver el tutorial"
          aria-label="Tutorial"
          className={clasePequeno}
        >
          ?
        </button>
        {IDS_VENTANA.map((id) => {
          const abierta = ventanas[id].abierta && !ocultas;
          const tecla = VENTANAS[id].tecla;
          return (
            <button
              key={id}
              type="button"
              onClick={() => alternarVentana(id)}
              aria-pressed={abierta}
              title={tecla === null ? undefined : tecla}
              className={`${clasePequeno} ${abierta ? claseActivo : ''}`}
            >
              {TEXTO_BOTON[id]}
              {tecla !== null && (
                <span className="ml-1 font-mono text-[10px] text-texto-suave">{tecla}</span>
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
