import { useStore } from '@nanostores/react';
import { claseBoton, clasePanel } from '@/componentes/ui/clases';
import { BANCOS, PADS_POR_BANCO, nombrePad } from '@/lib/pads/formato';
import { ARRASTRE_CORTE } from '@/componentes/pads/RejillaPads';
import { $bancoVisible, $padElegido, repartirCortes, vaciarBanco } from '@/stores/pads';
import { $proyecto, asignarCorteAPad } from '@/stores/sampler';

/** Cortes del sampler para arrastrarlos a los pads (o asignarlos al pad elegido). */
export const CortesPads = () => {
  const proyecto = useStore($proyecto);
  const elegido = useStore($padElegido);
  const banco = useStore($bancoVisible);
  if (proyecto === null) return null;
  const letra = BANCOS[banco] ?? '';
  const total = proyecto.cortes.length;
  const caben = Math.min(total, (BANCOS.length - banco) * PADS_POR_BANCO);
  const ultimo =
    caben === 0
      ? ''
      : nombrePad(banco + Math.floor((caben - 1) / PADS_POR_BANCO), (caben - 1) % PADS_POR_BANCO);
  const bancoConSonido = proyecto.pads.bancos[banco]?.some((pad) => pad.muestra !== null) ?? false;

  // Dónde está ya cada corte
  const enPads = new Map<string, string[]>();
  proyecto.pads.bancos.forEach((lista, banco) =>
    lista.forEach((pad, indice) => {
      const id = pad.muestra?.corte;
      if (id !== undefined) enPads.set(id, [...(enPads.get(id) ?? []), nombrePad(banco, indice)]);
    }),
  );

  return (
    <section aria-labelledby="titulo-cortes-pads" className={`${clasePanel} !space-y-2`}>
      <h2 id="titulo-cortes-pads" className="text-lg font-semibold">
        Cortes{' '}
        <span className="text-sm font-normal text-texto-suave">({proyecto.cortes.length})</span>
      </h2>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={`${claseBoton} !px-2 !py-1 !text-xs`}
          disabled={total === 0}
          onClick={() => repartirCortes(banco)}
          title="El primer corte al pad 1, el segundo al 2… Sustituye lo que hubiera en esos pads"
        >
          {total === 0
            ? 'Repartir en los pads'
            : `Repartir los ${total} en ${nombrePad(banco, 0)}${caben > 1 ? `–${ultimo}` : ''}`}
        </button>
        <button
          type="button"
          className={`${claseBoton} !px-2 !py-1 !text-xs`}
          disabled={!bancoConSonido}
          onClick={() => vaciarBanco(banco)}
        >
          Vaciar el banco {letra}
        </button>
      </div>
      {proyecto.cortes.length === 0 ? (
        <p className="text-sm text-texto-suave">
          Este proyecto no tiene cortes. Hazlos en el{' '}
          <a className="underline" href="/sampler">
            sampler
          </a>
          .
        </p>
      ) : (
        <>
          <p className="text-xs text-texto-suave">
            Arrástralos a un pad, o haz doble clic para ponerlos en el pad elegido (
            {nombrePad(elegido.banco, elegido.indice)}).
          </p>
          <ul className="max-h-96 space-y-1 overflow-y-auto pr-1">
            {proyecto.cortes.map((corte) => (
              <li
                key={corte.id}
                draggable
                onDragStart={(evento) => {
                  evento.dataTransfer.setData(ARRASTRE_CORTE, corte.id);
                  evento.dataTransfer.effectAllowed = 'copy';
                }}
                onDoubleClick={() => asignarCorteAPad(corte.id, elegido)}
                className="flex cursor-grab items-center gap-2 rounded-md border border-borde px-2 py-1.5 text-sm active:cursor-grabbing"
                title="Arrastra a un pad · Doble clic: al pad elegido"
              >
                <span aria-hidden="true" className="text-texto-suave">
                  ⠿
                </span>
                <span className="truncate">{corte.nombre}</span>
                <span className="ml-auto shrink-0 font-mono text-xs text-texto-suave">
                  {(corte.fin - corte.inicio).toFixed(2).replace('.', ',')} s
                </span>
                {enPads.has(corte.id) && (
                  <span className="shrink-0 rounded bg-acento/20 px-1.5 text-[10px] text-acento-claro">
                    {enPads.get(corte.id)?.join(' ')}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
};
