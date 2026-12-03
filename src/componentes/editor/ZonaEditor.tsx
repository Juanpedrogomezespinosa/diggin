import { useStore } from '@nanostores/react';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { NombreEditable } from '@/componentes/sampler/NombreEditable';
import { claseBoton, clasePanel } from '@/componentes/ui/clases';
import { formatearTiempo } from '@/lib/duracion';
import {
  $edicion,
  $entradas,
  $estado,
  $grabacion,
  $idEdicion,
  $idEntrada,
  $seleccion,
  $sonido,
  LARGO_NOMBRE_EDICION,
  arrancarEditor,
  cancelarGrabacion,
  cargarArchivo,
  cerrarEdicion,
  elegirEntrada,
  empezarAGrabar,
  enviarAlSampler,
  exportarWav,
  pararGrabacion,
  refrescarEntradas,
  renombrarEdicion,
} from '@/stores/editor';
import { duracionDe } from '@/lib/editor/operaciones';

const ACEPTA = 'audio/*,.mp3,.wav,.m4a,.aac,.ogg,.opus,.flac,.aif,.aiff';

/** Medidor de nivel de la grabación: verde, ámbar cerca del máximo y rojo si satura. */
const Medidor = ({ pico }: { pico: number }) => {
  const db = pico > 0 ? 20 * Math.log10(pico) : -Infinity;
  // De -48 dB a 0 dB
  const ancho = Math.max(0, Math.min(1, (db + 48) / 48));
  const color = pico >= 0.99 ? 'bg-red-500' : db > -6 ? 'bg-amber-400' : 'bg-salvia';
  return (
    <div
      className="h-2 w-40 overflow-hidden rounded bg-fondo"
      role="meter"
      aria-label="Nivel de entrada"
      aria-valuemin={-48}
      aria-valuemax={0}
      aria-valuenow={Number.isFinite(db) ? Math.round(db) : -48}
    >
      <div
        className={`h-full ${color} transition-[width] duration-75`}
        style={{ width: `${ancho * 100}%` }}
      />
    </div>
  );
};

/** Grabar desde el micrófono o una entrada: en una edición nueva o en la abierta. */
const PanelGrabar = () => {
  const grabacion = useStore($grabacion);
  const entradas = useStore($entradas);
  const idEntrada = useStore($idEntrada);
  const edicion = useStore($edicion);
  const seleccion = useStore($seleccion);

  useEffect(() => {
    void refrescarEntradas();
    const alCambiar = (): void => void refrescarEntradas();
    navigator.mediaDevices?.addEventListener('devicechange', alCambiar);
    return () => navigator.mediaDevices?.removeEventListener('devicechange', alCambiar);
  }, []);

  const destino =
    edicion === null
      ? 'en una edición nueva'
      : seleccion !== null
        ? 'en lugar de la selección'
        : 'en el cursor';

  return (
    <div className="flex flex-wrap items-center gap-3">
      <label className="flex items-center gap-2 text-sm">
        <span className="text-texto-suave">Entrada</span>
        <select
          className="rounded-md border border-borde-fuerte bg-fondo px-2 py-1 text-sm"
          value={idEntrada ?? ''}
          disabled={grabacion.tipo !== 'inactivo'}
          onChange={(evento) =>
            elegirEntrada(evento.target.value === '' ? null : evento.target.value)
          }
        >
          <option value="">Predeterminada del sistema</option>
          {entradas
            .filter((entrada) => entrada.id !== '' && entrada.id !== 'default')
            .map((entrada) => (
              <option key={entrada.id} value={entrada.id}>
                {entrada.nombre}
              </option>
            ))}
        </select>
      </label>
      {grabacion.tipo === 'grabando' ? (
        <>
          <button
            type="button"
            className={`${claseBoton} !border-red-700 !bg-red-950`}
            onClick={() => void pararGrabacion()}
          >
            ■ Parar y quedármelo
          </button>
          <button type="button" className={claseBoton} onClick={cancelarGrabacion}>
            Descartar
          </button>
          <span className="flex items-center gap-2 font-mono text-sm" role="status">
            <span
              className="inline-block size-2 animate-pulse rounded-full bg-red-500"
              aria-hidden="true"
            />
            {formatearTiempo(grabacion.segundos)}
          </span>
          <Medidor pico={grabacion.pico} />
        </>
      ) : (
        <button
          type="button"
          className={claseBoton}
          disabled={grabacion.tipo === 'preparando'}
          onClick={() => void empezarAGrabar()}
          title={`La grabación entra ${destino}`}
        >
          {grabacion.tipo === 'preparando' ? 'Preparando…' : '● Grabar'}
        </button>
      )}
      <span className="text-xs text-texto-suave">Entra {destino}. Sin compresión ni filtros.</span>
    </div>
  );
};

/** Cargar un audio o grabar. Con una edición abierta, una barra con su nombre y acciones. */
export const ZonaEditor = () => {
  const edicion = useStore($edicion);
  const idEdicion = useStore($idEdicion);
  const sonido = useStore($sonido);
  const seleccion = useStore($seleccion);
  const estado = useStore($estado);
  const [encima, setEncima] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void arrancarEditor();
  }, []);

  const recibir = (archivos: FileList | null): void => {
    const archivo = archivos?.[0];
    if (archivo !== undefined) void cargarArchivo(archivo);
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
        evento.target.value = '';
        evento.target.blur();
      }}
    />
  );

  const textoEstado =
    estado.tipo === 'cargando' ? (
      <span className="text-xs text-texto-suave" role="status">
        {estado.texto}
      </span>
    ) : null;
  const error =
    estado.tipo === 'error' ? (
      <p role="alert" className="w-full text-sm text-aviso">
        {estado.texto}
      </p>
    ) : null;

  if (edicion !== null && idEdicion !== null) {
    return (
      <section
        aria-label="Audio abierto"
        className={`${clasePanel} !space-y-3`}
        onDragOver={(evento) => evento.preventDefault()}
        onDrop={alSoltar}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <NombreEditable
              nombre={edicion.nombre}
              etiqueta="Nombre de la edición"
              largoMaximo={LARGO_NOMBRE_EDICION}
              alGuardar={(nombre) => void renombrarEdicion(idEdicion, nombre)}
              claseTexto="text-sm font-medium"
              lapizVisible
            />
            <p className="truncate text-xs text-texto-suave">
              {edicion.nombreOriginal} · {formatearTiempo(sonido === null ? 0 : duracionDe(sonido))}{' '}
              · {sonido?.canales.length === 1 ? 'mono' : 'estéreo'} ·{' '}
              {((sonido?.frecuencia ?? 0) / 1000).toLocaleString('es')} kHz
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {textoEstado}
            <span className="text-xs text-texto-suave" title="Se guarda solo en este navegador">
              Guardado automático
            </span>
            <button type="button" className={claseBoton} onClick={() => exportarWav(false)}>
              Exportar WAV
            </button>
            <button
              type="button"
              className={claseBoton}
              disabled={seleccion === null}
              onClick={() => exportarWav(true)}
            >
              Exportar selección
            </button>
            <button
              type="button"
              className={claseBoton}
              onClick={() => void enviarAlSampler()}
              title={
                seleccion === null
                  ? 'Abre el sampler con un proyecto nuevo hecho con este audio'
                  : 'Abre el sampler con un proyecto nuevo hecho con la selección'
              }
            >
              Enviar al sampler →
            </button>
            <button
              type="button"
              className={claseBoton}
              onClick={() => entrada.current?.click()}
              title="Esta edición queda guardada en Mis ediciones"
            >
              Abrir otro audio
            </button>
            <button type="button" className={claseBoton} onClick={cerrarEdicion}>
              Cerrar
            </button>
          </div>
        </div>
        <PanelGrabar />
        {error}
        {selector}
      </section>
    );
  }

  return (
    <section aria-label="Cargar o grabar audio" className={clasePanel}>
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
        <p className="text-base font-medium">Arrastra aquí un audio para editarlo</p>
        <p className="text-xs text-texto-suave">MP3, WAV, M4A, OGG o FLAC</p>
        <button type="button" className={claseBoton} onClick={() => entrada.current?.click()}>
          Elegir archivo
        </button>
        {textoEstado}
        {error}
      </div>
      <div className="space-y-2">
        <h2 className="text-sm font-semibold">O graba</h2>
        <PanelGrabar />
      </div>
      {selector}
    </section>
  );
};
