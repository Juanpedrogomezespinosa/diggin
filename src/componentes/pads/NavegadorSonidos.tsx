import { useStore } from '@nanostores/react';
import { useRef, useState, type DragEvent } from 'react';
import { claseBoton } from '@/componentes/ui/clases';
import { nombrePad } from '@/lib/pads/formato';
import { SONIDOS_KIT } from '@/lib/secuenciador/kit';
import { escucharKit, ponerSonidoEnPad, type Lugar } from '@/stores/pads';
import { $proyecto, esArchivoAudio, escucharCorte } from '@/stores/sampler';

const PESTANAS = ['kit', 'cortes', 'archivo'] as const;
type Pestana = (typeof PESTANAS)[number];
const ETIQUETAS: Record<Pestana, string> = {
  kit: 'Kit 808/909',
  cortes: 'Cortes del sampler',
  archivo: 'Desde tu ordenador',
};

const clasePequeno = `${claseBoton} !px-2 !py-1 !text-xs`;

type Props = { lugar: Lugar; alCerrar: () => void };

/**
 * Navegador para cambiar el sonido de un pad sin tocar sus ajustes: un sonido del kit, un
 * corte del sampler o un archivo de audio (un bombo, una caja…) que se guarda con el proyecto.
 */
export const NavegadorSonidos = ({ lugar, alCerrar }: Props) => {
  const proyecto = useStore($proyecto);
  const [pestana, setPestana] = useState<Pestana>('kit');
  const [encima, setEncima] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);
  if (proyecto === null) return null;
  const nombre = nombrePad(lugar.banco, lugar.indice);

  const ponerArchivo = (archivo: File | undefined): void => {
    if (archivo === undefined) return;
    void ponerSonidoEnPad(lugar, { tipo: 'archivo', archivo });
  };

  const alSoltar = (evento: DragEvent<HTMLDivElement>): void => {
    evento.preventDefault();
    setEncima(false);
    ponerArchivo([...evento.dataTransfer.files].find(esArchivoAudio));
  };

  return (
    <div className="space-y-3 rounded-md border border-acento/60 bg-fondo p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">Cambiar el sonido de {nombre}</h3>
        <div role="tablist" aria-label="Origen del sonido" className="flex gap-1">
          {PESTANAS.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={pestana === id}
              className={`${clasePequeno} ${pestana === id ? '!border-acento !bg-acento/25' : ''}`}
              onClick={() => setPestana(id)}
            >
              {ETIQUETAS[id]}
            </button>
          ))}
        </div>
        <button type="button" className={`${clasePequeno} ml-auto`} onClick={alCerrar}>
          Cerrar
        </button>
      </div>
      <p className="text-xs text-texto-suave">
        ▶ escucha sin cambiar nada · el nombre lo pone en el pad. Los ajustes del pad (volumen,
        tono, envolvente, bus…) se quedan; ⌘Z lo deshace.
      </p>

      {pestana === 'kit' && (
        <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-4">
          {SONIDOS_KIT.map((sonido) => (
            <li key={sonido.id} className="flex gap-1">
              <button
                type="button"
                className={clasePequeno}
                aria-label={`Escuchar ${sonido.nombre}`}
                onClick={() => void escucharKit(sonido.id)}
              >
                ▶
              </button>
              <button
                type="button"
                className={`${clasePequeno} flex-1 text-left`}
                onClick={() =>
                  void ponerSonidoEnPad(lugar, {
                    tipo: 'kit',
                    id: sonido.id,
                    nombre: sonido.nombre,
                  })
                }
              >
                {sonido.nombre}
              </button>
            </li>
          ))}
        </ul>
      )}

      {pestana === 'cortes' &&
        (proyecto.cortes.length === 0 ? (
          <p className="text-sm text-texto-suave">Este proyecto no tiene cortes en el sampler.</p>
        ) : (
          <ul className="grid max-h-60 gap-1 overflow-auto sm:grid-cols-2 lg:grid-cols-3">
            {proyecto.cortes.map((corte) => (
              <li key={corte.id} className="flex gap-1">
                <button
                  type="button"
                  className={clasePequeno}
                  aria-label={`Escuchar ${corte.nombre}`}
                  onClick={() => escucharCorte(corte.id, false)}
                >
                  ▶
                </button>
                <button
                  type="button"
                  className={`${clasePequeno} flex-1 truncate text-left`}
                  onClick={() => void ponerSonidoEnPad(lugar, { tipo: 'corte', id: corte.id })}
                >
                  {corte.nombre} · {(corte.fin - corte.inicio).toFixed(2).replace('.', ',')} s
                </button>
              </li>
            ))}
          </ul>
        ))}

      {pestana === 'archivo' && (
        <div
          className={`flex flex-col items-center gap-2 rounded-md border-2 border-dashed p-6 text-center text-sm ${
            encima ? 'border-acento bg-acento/10' : 'border-borde-fuerte'
          }`}
          onDragOver={(evento) => {
            evento.preventDefault();
            setEncima(true);
          }}
          onDragLeave={() => setEncima(false)}
          onDrop={alSoltar}
        >
          <span>Arrastra aquí un sonido (WAV, MP3, AIFF…) o</span>
          <button type="button" className={clasePequeno} onClick={() => entrada.current?.click()}>
            Elegir archivo
          </button>
          <input
            ref={entrada}
            type="file"
            accept="audio/*,.wav,.mp3,.aif,.aiff,.flac,.ogg,.m4a"
            className="hidden"
            onChange={(evento) => {
              ponerArchivo(evento.target.files?.[0]);
              evento.target.value = '';
            }}
          />
          <span className="text-xs text-texto-suave">
            Se guarda dentro del proyecto (y del .diggin) y suena tal cual: no pasa por el tempo ni
            el tono del sampler.
          </span>
        </div>
      )}
    </div>
  );
};
