import { useStore } from '@nanostores/react';
import { useEffect, useState, type ReactNode } from 'react';
import { claseBoton, claseBotonPrimario } from '@/componentes/ui/clases';
import { $proyecto } from '@/stores/sampler';
import {
  $pasoTutorial,
  abrirTutorialSiToca,
  cerrarTutorial,
  tutorialVisto,
} from '@/stores/tutorial';
import { abrirVentana, type IdVentana } from '@/stores/ventanas';

type Paso = {
  titulo: string;
  texto: ReactNode;
  /** Ventana que se puede abrir desde el paso, para verla mientras se lee. */
  ventana?: { id: IdVentana; texto: string };
};

const Tecla = ({ children }: { children: ReactNode }) => (
  <kbd className="rounded border border-borde-fuerte bg-fondo px-1 font-mono text-[11px]">
    {children}
  </kbd>
);

const PASOS: readonly Paso[] = [
  {
    titulo: 'Bienvenido al estudio',
    texto: (
      <>
        El fondo es la <strong>playlist</strong>: ahí colocas los patrones y los audios para montar
        la canción. Todo lo demás son ventanas que se abren encima, se mueven, cambian de tamaño y
        recuerdan dónde las dejaste.
      </>
    ),
  },
  {
    titulo: 'La barra de arriba',
    texto: (
      <>
        <strong>PAT</strong> toca el patrón y <strong>SONG</strong> la canción entera.{' '}
        <Tecla>Espacio</Tecla> es play y stop. Al lado tienes el tempo, la tonalidad, el compás y el
        botón para exportar el audio.
      </>
    ),
  },
  {
    titulo: 'Las ventanas',
    texto: (
      <>
        Ábrelas con los botones de la derecha o con las teclas de función: <Tecla>F6</Tecla> Channel
        Rack, <Tecla>F7</Tecla> piano roll, <Tecla>F8</Tecla> sampler, <Tecla>F9</Tecla> mezclador y{' '}
        <Tecla>F10</Tecla> editor. <Tecla>F5</Tecla> las esconde todas para ver la playlist
        despejada.
      </>
    ),
    ventana: { id: 'canales', texto: 'Abrir el Channel Rack' },
  },
  {
    titulo: 'El creador de prompts',
    texto: (
      <>
        Es un plugin más del proyecto. Coge el tempo y la tonalidad del proyecto, y el prompt que
        copias queda guardado en él. Pégalo en Gemini → Música y trae el audio al sampler.
      </>
    ),
    ventana: { id: 'prompts', texto: 'Abrir el creador de prompts' },
  },
  {
    titulo: 'Del sampler a los pads',
    texto: (
      <>
        En el <strong>sampler</strong> el audio se corta al compás. Arrastra los cortes a los pads,
        tócalos con la MPD226 o con el teclado del ordenador, y graba los patrones en el Channel
        Rack.
      </>
    ),
    ventana: { id: 'sampler', texto: 'Abrir el sampler' },
  },
  {
    titulo: 'Mezcla y guardado',
    texto: (
      <>
        En el <strong>mezclador</strong> (<Tecla>F9</Tecla>) cada pad va a su pista, con buses y
        efectos. El proyecto se guarda solo en este navegador. Con <Tecla>⌘S</Tecla> lo guardas como
        archivo .diggin para llevártelo. El botón <strong>?</strong> de la barra vuelve a abrir este
        tutorial.
      </>
    ),
  },
];

/** Tutorial breve: sale la primera vez que se entra al estudio con un proyecto. */
export const Tutorial = () => {
  const paso = useStore($pasoTutorial);
  const proyecto = useStore($proyecto);
  const [noVolver, setNoVolver] = useState(false);

  // Sale en cuanto hay un proyecto abierto (no encima de la carga)
  useEffect(() => {
    if (proyecto !== null) abrirTutorialSiToca();
  }, [proyecto !== null]);

  // Al abrirse, la casilla refleja si ya se había pedido que no saliera
  useEffect(() => {
    if (paso === 0) setNoVolver(tutorialVisto());
  }, [paso]);

  useEffect(() => {
    if (paso === null) return;
    const alPulsar = (evento: KeyboardEvent): void => {
      if (evento.key === 'Escape') cerrarTutorial(noVolver);
    };
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  }, [paso, noVolver]);

  const actual = paso === null ? undefined : PASOS[paso];
  if (paso === null || actual === undefined) return null;
  const ultimo = paso === PASOS.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="titulo-tutorial"
      className="fixed right-4 bottom-4 z-[60] w-[26rem] max-w-[calc(100vw-2rem)] rounded-xl border border-acento/60 bg-panel p-4 shadow-2xl shadow-black/60"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 id="titulo-tutorial" className="text-base font-semibold">
          {actual.titulo}
        </h2>
        <span className="shrink-0 font-mono text-xs text-texto-suave">
          {paso + 1} / {PASOS.length}
        </span>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-texto">{actual.texto}</p>
      {actual.ventana !== undefined && (
        <button
          type="button"
          className={`${claseBoton} mt-3 !px-2 !py-1 !text-xs`}
          onClick={() => actual.ventana !== undefined && abrirVentana(actual.ventana.id)}
        >
          {actual.ventana.texto}
        </button>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-xs text-texto-suave">
          <input
            type="checkbox"
            checked={noVolver}
            onChange={(evento) => setNoVolver(evento.target.checked)}
            className="size-4 accent-acento"
          />
          No volver a mostrar
        </label>
        <div className="flex gap-2">
          <button
            type="button"
            className={`${claseBoton} !px-2 !py-1 !text-xs`}
            onClick={() => cerrarTutorial(noVolver)}
          >
            Cerrar
          </button>
          {paso > 0 && (
            <button
              type="button"
              className={`${claseBoton} !px-2 !py-1 !text-xs`}
              onClick={() => $pasoTutorial.set(paso - 1)}
            >
              ← Anterior
            </button>
          )}
          <button
            type="button"
            className={`${claseBotonPrimario} !px-2 !py-1 !text-xs`}
            onClick={() => (ultimo ? cerrarTutorial(noVolver) : $pasoTutorial.set(paso + 1))}
          >
            {ultimo ? 'Empezar' : 'Siguiente →'}
          </button>
        </div>
      </div>
    </div>
  );
};
