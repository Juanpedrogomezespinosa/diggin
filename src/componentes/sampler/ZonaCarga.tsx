import { useStore } from '@nanostores/react';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { claseBoton, clasePanel } from '@/componentes/ui/clases';
import { NombreEditable } from '@/componentes/sampler/NombreEditable';
import { formatearTiempo } from '@/lib/duracion';
import {
  $archivoDiggin,
  $estadoCarga,
  $idProyecto,
  $proyecto,
  LARGO_NOMBRE_PROYECTO,
  abrirArchivo,
  arrancarSampler,
  audioPrincipal,
  guardarDiggin,
  renombrarProyecto,
} from '@/stores/sampler';

const ACEPTA = 'audio/*,.mp3,.wav,.m4a,.aac,.ogg,.opus,.flac,.aif,.aiff,.diggin';

/** Zona para arrastrar o elegir el audio. Si ya hay uno, se reduce a una barra con sus datos. */
export const ZonaCarga = () => {
  const proyecto = useStore($proyecto);
  const estado = useStore($estadoCarga);
  const archivoDiggin = useStore($archivoDiggin);
  const idProyecto = useStore($idProyecto);
  const [encima, setEncima] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);
  const audio = audioPrincipal(proyecto);

  // Vuelve al último proyecto, o abre el que llega del historial como ?historial=<id>
  useEffect(() => {
    void arrancarSampler();
  }, []);

  // ⌘S / Ctrl+S guarda el .diggin (también con el foco en un campo); con Mayús, en otro archivo
  useEffect(() => {
    const alPulsar = (evento: KeyboardEvent): void => {
      if (!(evento.metaKey || evento.ctrlKey) || evento.key.toLowerCase() !== 's') return;
      // Evita el "Guardar página como" del navegador
      evento.preventDefault();
      if (evento.repeat) return;
      void guardarDiggin(evento.shiftKey);
    };
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  }, []);

  const recibir = (archivos: FileList | null): void => {
    const archivo = archivos?.[0];
    if (archivo !== undefined) void abrirArchivo(archivo);
  };

  const alSoltar = (evento: DragEvent<HTMLElement>): void => {
    evento.preventDefault();
    setEncima(false);
    recibir(evento.dataTransfer.files);
  };

  const selector = (
    <input
      ref={entrada}
      type="file"
      accept={ACEPTA}
      className="sr-only"
      tabIndex={-1}
      onChange={(evento) => {
        recibir(evento.target.files);
        // Permite volver a elegir el mismo archivo
        evento.target.value = '';
        // Suelta el foco para que los atajos de teclado funcionen al momento
        evento.target.blur();
      }}
    />
  );

  const origen = proyecto?.diggin ?? null;

  if (audio !== undefined) {
    return (
      <section
        aria-label="Audio cargado"
        className={`${clasePanel} flex flex-wrap items-center justify-between gap-3 !space-y-0`}
        onDragOver={(evento) => evento.preventDefault()}
        onDrop={alSoltar}
      >
        <div className="min-w-0">
          {proyecto !== null && idProyecto !== null ? (
            <NombreEditable
              nombre={proyecto.nombre}
              etiqueta="Nombre del proyecto"
              largoMaximo={LARGO_NOMBRE_PROYECTO}
              alGuardar={(nombre) => void renombrarProyecto(idProyecto, nombre)}
              claseTexto="text-sm font-medium"
              lapizVisible
            />
          ) : (
            <p className="truncate text-sm font-medium">{proyecto?.nombre}</p>
          )}
          <p className="truncate text-xs text-texto-suave">
            {audio.nombreOriginal} · {formatearTiempo(audio.duracionSegundos)} ·{' '}
            {origen === null ? 'Audio sin prompt' : 'Con el prompt del proyecto'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {estado.tipo === 'cargando' && (
            <span className="text-xs text-texto-suave">{estado.texto}</span>
          )}
          <span
            className="text-xs text-texto-suave"
            title="Se guarda solo en este navegador. Para llevártelo a otro sitio, guárdalo como .diggin"
          >
            {archivoDiggin === null
              ? 'Guardado automático'
              : `Guardado automático · ${archivoDiggin}`}
          </span>
          <button
            type="button"
            className={claseBoton}
            onClick={() => void guardarDiggin()}
            title="⌘S / Ctrl+S · Con Mayús: guardar en otro archivo"
          >
            Guardar .diggin
          </button>
          <button
            type="button"
            className={claseBoton}
            onClick={() => entrada.current?.click()}
            title="Otro audio para el sampler de este proyecto. Sus cortes se van; los pads que ya lo usan lo conservan"
          >
            Cambiar audio
          </button>
        </div>
        {estado.tipo === 'error' && (
          <p role="alert" className="w-full text-sm text-aviso">
            {estado.texto}
          </p>
        )}
        {selector}
      </section>
    );
  }

  return (
    <section aria-label="Cargar audio" className={clasePanel}>
      {origen !== null && (
        <div className="rounded-lg border border-borde bg-fondo/60 p-3 text-sm">
          <p className="font-medium">Prompt del proyecto</p>
          <details className="mt-1">
            <summary className="cursor-pointer text-xs text-texto-suave">Ver prompt</summary>
            <p className="mt-1 font-mono text-xs break-words whitespace-pre-wrap">
              {origen.prompt}
            </p>
          </details>
        </div>
      )}
      <div
        onDragOver={(evento) => {
          evento.preventDefault();
          setEncima(true);
        }}
        onDragLeave={() => setEncima(false)}
        onDrop={alSoltar}
        className={`flex flex-col items-center gap-3 rounded-lg border-2 border-dashed px-4 py-12 text-center transition-colors ${
          encima ? 'border-acento bg-acento/10' : 'border-borde-fuerte'
        }`}
      >
        <p className="text-base font-medium">
          {origen === null
            ? 'Arrastra aquí un audio'
            : 'Arrastra aquí el audio que generó Gemini con este prompt'}
        </p>
        <p className="text-xs text-texto-suave">
          MP3, WAV, M4A, OGG o FLAC (un .diggin abre ese proyecto)
        </p>
        <button type="button" className={claseBoton} onClick={() => entrada.current?.click()}>
          Elegir archivo
        </button>
        {estado.tipo === 'cargando' && (
          <p className="text-sm text-texto-suave" role="status">
            {estado.texto}
          </p>
        )}
        {estado.tipo === 'error' && (
          <p role="alert" className="text-sm text-aviso">
            {estado.texto}
          </p>
        )}
      </div>
      {origen === null && (
        <p className="text-xs text-texto-suave">
          Si el audio viene de un prompt de Diggin', cópialo antes en el creador de prompts (o usa
          «Usar en este proyecto» en su historial): así se corta solo por secciones.
        </p>
      )}
      {selector}
    </section>
  );
};
