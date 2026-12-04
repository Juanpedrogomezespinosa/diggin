import { useStore } from '@nanostores/react';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { FormularioProyecto } from '@/componentes/inicio/FormularioProyecto';
import {
  claseBoton,
  claseBotonPeligro,
  claseBotonPrimario,
  clasePanel,
} from '@/componentes/ui/clases';
import { formatearTiempo } from '@/lib/duracion';
import { haceCuanto } from '@/lib/fecha';
import type { ResumenProyecto } from '@/lib/proyecto/almacen';
import {
  $estadoCarga,
  $idProyecto,
  $proyectos,
  abrirArchivo,
  borrarProyecto,
  exportarProyectoGuardado,
  guardarAhora,
  refrescarProyectos,
} from '@/stores/sampler';

const ACEPTA = '.diggin,audio/*,.mp3,.wav,.m4a,.aac,.ogg,.opus,.flac,.aif,.aiff';
const clasePequeno = `${claseBoton} !px-2 !py-1 !text-xs`;

const FilaReciente = ({ resumen }: { resumen: ResumenProyecto }) => {
  const [confirmando, setConfirmando] = useState(false);
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-borde px-3 py-2 hover:border-borde-fuerte">
      <a
        href={`/estudio?proyecto=${encodeURIComponent(resumen.id)}`}
        className="min-w-48 flex-1 rounded focus-visible:outline-2 focus-visible:outline-acento"
      >
        <span className="block truncate text-sm font-medium">{resumen.nombre}</span>
        <span className="block truncate text-xs text-texto-suave">
          {resumen.bpm} BPM ·{' '}
          {resumen.nombreAudio === null
            ? 'sin audio en el sampler'
            : `${resumen.nombreAudio} (${formatearTiempo(resumen.duracionSegundos)})`}{' '}
          · {haceCuanto(resumen.modificadoEn)}
        </span>
      </a>
      {confirmando ? (
        <div className="flex items-center gap-2">
          <span className="text-xs text-aviso">¿Eliminar para siempre?</span>
          <button
            type="button"
            className={`${claseBotonPeligro} !px-2 !py-1 !text-xs`}
            onClick={() => void borrarProyecto(resumen.id)}
          >
            Sí, eliminar
          </button>
          <button type="button" className={clasePequeno} onClick={() => setConfirmando(false)}>
            Cancelar
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <a href={`/estudio?proyecto=${encodeURIComponent(resumen.id)}`} className={clasePequeno}>
            Abrir
          </a>
          <button
            type="button"
            className={clasePequeno}
            onClick={() => void exportarProyectoGuardado(resumen.id)}
            title="Descarga el proyecto como archivo .diggin, con sus audios"
          >
            Exportar .diggin
          </button>
          <button type="button" className={clasePequeno} onClick={() => setConfirmando(true)}>
            Eliminar
          </button>
        </div>
      )}
    </li>
  );
};

/** Portada: empezar un proyecto nuevo, importar uno o abrir uno reciente. */
export const Bienvenida = () => {
  const proyectos = useStore($proyectos);
  const estado = useStore($estadoCarga);
  const [creando, setCreando] = useState(false);
  const [encima, setEncima] = useState(false);
  const [importando, setImportando] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void refrescarProyectos();
  }, []);

  const importar = async (archivos: FileList | null): Promise<void> => {
    const archivo = archivos?.[0];
    if (archivo === undefined || importando) return;
    setImportando(true);
    // Un .diggin entra como proyecto nuevo; un audio, como proyecto nuevo con ese audio
    await abrirArchivo(archivo);
    if ($idProyecto.get() !== null && $estadoCarga.get().tipo !== 'error') {
      await guardarAhora();
      window.location.href = '/estudio';
      return;
    }
    setImportando(false);
  };

  const alSoltar = (evento: DragEvent<HTMLElement>): void => {
    evento.preventDefault();
    setEncima(false);
    void importar(evento.dataTransfer.files);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-12">
      <header className="space-y-2 text-center">
        <h1 className="text-5xl font-bold tracking-tight">
          Diggin<span className="text-acento">'</span>
        </h1>
        <p className="text-texto-suave">
          Diseña el sample con un prompt, córtalo, tócalo en los pads y monta el beat.
        </p>
      </header>

      {creando ? (
        <section aria-labelledby="titulo-nuevo" className={clasePanel}>
          <h2 id="titulo-nuevo" className="text-lg font-semibold">
            Nuevo proyecto
          </h2>
          <FormularioProyecto alCancelar={() => setCreando(false)} />
        </section>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setCreando(true)}
            className="group flex flex-col items-start gap-2 rounded-xl border border-borde bg-panel p-6 text-left transition-colors hover:border-acento focus-visible:outline-2 focus-visible:outline-acento"
          >
            <span className="text-3xl text-acento" aria-hidden="true">
              ＋
            </span>
            <span className="text-lg font-semibold">Nuevo proyecto</span>
            <span className="text-sm text-texto-suave">
              Ponle nombre, tempo y tonalidad, y elige con qué empezar.
            </span>
          </button>
          <section
            aria-label="Importar un proyecto"
            onDragOver={(evento) => {
              evento.preventDefault();
              setEncima(true);
            }}
            onDragLeave={() => setEncima(false)}
            onDrop={alSoltar}
            className={`flex flex-col items-start gap-2 rounded-xl border-2 border-dashed p-6 transition-colors ${
              encima ? 'border-acento bg-acento/10' : 'border-borde-fuerte bg-panel'
            }`}
          >
            <span className="text-3xl text-acento" aria-hidden="true">
              ⤒
            </span>
            <span className="text-lg font-semibold">Importar</span>
            <span className="text-sm text-texto-suave">
              Arrastra aquí un proyecto .diggin, o un audio para empezar un proyecto con él.
            </span>
            <button
              type="button"
              className={`${claseBotonPrimario} mt-1`}
              disabled={importando}
              onClick={() => entrada.current?.click()}
            >
              {importando ? 'Abriendo…' : 'Elegir archivo'}
            </button>
            {estado.tipo === 'cargando' && (
              <p className="text-xs text-texto-suave" role="status">
                {estado.texto}
              </p>
            )}
            {estado.tipo === 'error' && (
              <p role="alert" className="text-xs text-aviso">
                {estado.texto}
              </p>
            )}
            <input
              ref={entrada}
              type="file"
              accept={ACEPTA}
              className="sr-only"
              tabIndex={-1}
              onChange={(evento) => {
                void importar(evento.target.files);
                evento.target.value = '';
              }}
            />
          </section>
        </div>
      )}

      <section aria-labelledby="titulo-recientes" className={clasePanel}>
        <h2 id="titulo-recientes" className="text-lg font-semibold">
          Proyectos recientes
        </h2>
        {proyectos.length === 0 ? (
          <p className="text-sm text-texto-suave">
            Todavía no hay proyectos guardados en este navegador.
          </p>
        ) : (
          <ul className="space-y-2">
            {proyectos.map((resumen) => (
              <FilaReciente key={resumen.id} resumen={resumen} />
            ))}
          </ul>
        )}
        <p className="text-xs text-texto-suave">
          Los proyectos se guardan solos en este navegador. Para llevártelos a otro sitio,
          expórtalos como .diggin.
        </p>
      </section>
    </div>
  );
};
