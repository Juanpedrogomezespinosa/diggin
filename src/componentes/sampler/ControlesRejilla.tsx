import { useStore } from '@nanostores/react';
import { useEffect, useId, useState } from 'react';
import { claseBoton, claseInput, clasePanel } from '@/componentes/ui/clases';
import {
  CANTIDADES_SORPRESA,
  DIVISIONES,
  ETIQUETAS_DIVISION,
  detectarInicio,
  type CantidadSorpresa,
  type Division,
} from '@/lib/audio/cortesAutomaticos';
import { muestrasDe, obtenerDecodificado } from '@/lib/audio/motor';
import { ETIQUETAS_RESOLUCION, RESOLUCIONES_IMAN } from '@/lib/audio/rejilla';
import {
  $iman,
  $modoCortes,
  $pilaDeshacer,
  $proyecto,
  $ultimaSemilla,
  alternarIman,
  analizarRitmo,
  audioPrincipal,
  cambiarBpm,
  cambiarDesfase,
  cambiarModoRejilla,
  escalarTempo,
  cambiarResolucionIman,
  deshacer,
  generarCortes,
  sorprender,
} from '@/stores/sampler';

type PropsCampo = {
  etiqueta: string;
  valor: number;
  decimales: number;
  paso: number;
  sufijo: string;
  alCambiar: (valor: number) => void;
};

/**
 * Campo numérico que acepta decimales con coma o punto. El valor se aplica al salir
 * del campo o al pulsar Enter, para no recalcular los cortes con cada tecla.
 */
const CampoNumero = ({ etiqueta, valor, decimales, paso, sufijo, alCambiar }: PropsCampo) => {
  const id = useId();
  const [texto, setTexto] = useState(valor.toFixed(decimales));
  useEffect(() => setTexto(valor.toFixed(decimales)), [valor, decimales]);

  const aplicar = (): void => {
    const numero = Number.parseFloat(texto.replace(',', '.'));
    if (Number.isFinite(numero)) alCambiar(numero);
    else setTexto(valor.toFixed(decimales));
  };

  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="text-sm text-texto-suave">
        {etiqueta}
      </label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={texto}
        onChange={(evento) => setTexto(evento.target.value)}
        onBlur={aplicar}
        onKeyDown={(evento) => {
          if (evento.key === 'Enter') aplicar();
          if (evento.key === 'ArrowUp' || evento.key === 'ArrowDown') {
            evento.preventDefault();
            alCambiar(valor + (evento.key === 'ArrowUp' ? paso : -paso));
          }
        }}
        className={`${claseInput} !w-24 text-right font-mono`}
      />
      <span className="text-sm text-texto-suave">{sufijo}</span>
    </div>
  );
};

/** Busca en una lista de opciones el valor elegido en un <select>. */
const opcionElegida = <T extends string | number>(
  opciones: readonly T[],
  valor: string,
  porDefecto: T,
): T => opciones.find((opcion) => String(opcion) === valor) ?? porDefecto;

const claseSelect = `${claseInput} !w-auto`;

/** Tempo, desfase de inicio, cortes automáticos, sorpresa, imán y deshacer. */
export const ControlesRejilla = () => {
  const proyecto = useStore($proyecto);
  const modo = useStore($modoCortes);
  const iman = useStore($iman);
  const pila = useStore($pilaDeshacer);
  const ultimaSemilla = useStore($ultimaSemilla);
  const [division, setDivision] = useState<Division>('compas');
  const [cantidad, setCantidad] = useState<CantidadSorpresa>(16);
  const [semilla, setSemilla] = useState('');
  const audio = audioPrincipal(proyecto);
  if (proyecto === null || audio === undefined) return null;

  const { bpm } = proyecto.tempo;
  const bpmPrompt = proyecto.diggin?.filtros.bpm ?? null;
  const sigueMusica = audio.rejilla === 'musica' && audio.pulsos !== null;

  const detectar = (): void => {
    const buffer = obtenerDecodificado(audio.id);
    if (buffer !== undefined) cambiarDesfase(detectarInicio(muestrasDe(buffer)));
  };

  const tirarSorpresa = (): void => {
    const numero = Number.parseInt(semilla, 10);
    sorprender(cantidad, Number.isFinite(numero) ? numero : undefined);
  };

  return (
    <section aria-label="Rejilla y cortes" className={`${clasePanel} !space-y-3`}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-texto-suave">Rejilla</span>
          <div role="group" aria-label="Tipo de rejilla" className="flex">
            {(
              [
                [
                  'musica',
                  'Sigue la música',
                  'Las líneas caen en los pulsos reales, aunque el tempo varíe',
                ],
                ['fija', 'Fija', 'Un tempo constante: para audios hechos con metrónomo'],
              ] as const
            ).map(([valor, texto, ayuda], indice) => (
              <button
                key={valor}
                type="button"
                aria-pressed={audio.rejilla === valor}
                title={ayuda}
                onClick={() => void cambiarModoRejilla(valor)}
                className={`${claseBoton} ${indice === 0 ? '!rounded-r-none' : '!rounded-l-none -ml-px'} ${
                  audio.rejilla === valor ? '!border-acento !bg-acento/20' : ''
                }`}
              >
                {texto}
              </button>
            ))}
          </div>
          {sigueMusica && (
            <button
              type="button"
              className={claseBoton}
              onClick={() => void analizarRitmo()}
              title="Vuelve a buscar los pulsos y pone el compás 1 en el primer golpe"
            >
              Volver a detectar
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {sigueMusica ? (
            <span className="text-sm text-texto-suave" title="Media de los pulsos detectados">
              Tempo medio <span className="font-mono text-texto">≈ {bpm.toFixed(1)}</span> BPM
            </span>
          ) : (
            <CampoNumero
              etiqueta="Tempo"
              valor={bpm}
              decimales={2}
              paso={0.1}
              sufijo="BPM"
              alCambiar={cambiarBpm}
            />
          )}
          <button
            type="button"
            className={claseBoton}
            onClick={() => escalarTempo(0.5)}
            title="La rejilla va al doble de lo que suena: la mitad de líneas"
          >
            ÷2
          </button>
          <button
            type="button"
            className={claseBoton}
            onClick={() => escalarTempo(2)}
            title="La rejilla va a la mitad de lo que suena: el doble de líneas"
          >
            ×2
          </button>
          {!sigueMusica && bpmPrompt !== null && bpmPrompt !== bpm && (
            <button type="button" className={claseBoton} onClick={() => cambiarBpm(bpmPrompt)}>
              Volver a {bpmPrompt}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <CampoNumero
            etiqueta="Inicio del compás 1"
            valor={audio.desfaseInicio * 1000}
            decimales={0}
            paso={sigueMusica ? 60000 / bpm : 5}
            sufijo="ms"
            alCambiar={(milisegundos) => cambiarDesfase(milisegundos / 1000)}
          />
          {!sigueMusica && (
            <button
              type="button"
              className={claseBoton}
              onClick={detectar}
              title="Busca el primer sonido del audio"
            >
              Detectar
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-borde pt-3">
        <span className="text-sm text-texto-suave">Cortar todo:</span>
        <label className="sr-only" htmlFor="division-cortes">
          División
        </label>
        <select
          id="division-cortes"
          value={division}
          onChange={(evento) =>
            setDivision(opcionElegida(DIVISIONES, evento.target.value, 'compas'))
          }
          className={claseSelect}
        >
          {DIVISIONES.map((opcion) => (
            <option key={opcion} value={opcion}>
              {ETIQUETAS_DIVISION[opcion]}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={claseBoton}
          onClick={() => generarCortes({ tipo: 'rejilla', division })}
        >
          Cortar
        </button>
        <button
          type="button"
          className={claseBoton}
          disabled={proyecto.diggin === null}
          title={proyecto.diggin === null ? 'Solo con audios abiertos desde el historial' : ''}
          onClick={() => generarCortes({ tipo: 'secciones' })}
        >
          Por secciones del prompt
        </button>
        {proyecto.cortes.length > 0 && (
          <span className="text-xs text-texto-suave">
            {modo === null
              ? 'Cortes editados: no se recalculan al cambiar el tempo.'
              : 'Se recalculan solos al cambiar el tempo o el inicio.'}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-borde pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-texto-suave">Sorpresa:</span>
          <label className="sr-only" htmlFor="cantidad-sorpresa">
            Cuántos cortes
          </label>
          <select
            id="cantidad-sorpresa"
            value={cantidad}
            onChange={(evento) =>
              setCantidad(opcionElegida(CANTIDADES_SORPRESA, evento.target.value, 16))
            }
            className={claseSelect}
          >
            {CANTIDADES_SORPRESA.map((opcion) => (
              <option key={opcion} value={opcion}>
                {opcion} cortes ({opcion / 16} {opcion === 16 ? 'banco' : 'bancos'})
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor="semilla-sorpresa">
            Semilla
          </label>
          <input
            id="semilla-sorpresa"
            type="text"
            inputMode="numeric"
            placeholder="Semilla"
            title="Vacío: una tirada nueva. Con un número: repite esa tirada"
            value={semilla}
            onChange={(evento) => setSemilla(evento.target.value.replace(/\D/g, ''))}
            className={`${claseInput} !w-36 font-mono`}
          />
          <button type="button" className={claseBoton} onClick={tirarSorpresa}>
            Sorpresa
          </button>
          {ultimaSemilla !== null && (
            <button
              type="button"
              className="font-mono text-xs text-texto-suave underline-offset-2 hover:underline"
              title="Usar esta semilla para repetir la tirada"
              onClick={() => setSemilla(String(ultimaSemilla))}
            >
              Última semilla: {ultimaSemilla}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm text-texto">
            <input
              type="checkbox"
              checked={iman.activo}
              onChange={alternarIman}
              className="size-4 accent-acento"
            />
            Imán <kbd className="font-mono text-xs text-texto-suave">M</kbd>
          </label>
          <label className="sr-only" htmlFor="resolucion-iman">
            Resolución del imán
          </label>
          <select
            id="resolucion-iman"
            value={iman.resolucion}
            disabled={!iman.activo}
            onChange={(evento) =>
              cambiarResolucionIman(opcionElegida(RESOLUCIONES_IMAN, evento.target.value, 'pulso'))
            }
            className={claseSelect}
          >
            {RESOLUCIONES_IMAN.map((opcion) => (
              <option key={opcion} value={opcion}>
                {ETIQUETAS_RESOLUCION[opcion]}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={claseBoton}
            disabled={pila.length === 0}
            onClick={deshacer}
            title="⌘/Ctrl + Z"
          >
            Deshacer
          </button>
        </div>
      </div>
    </section>
  );
};
