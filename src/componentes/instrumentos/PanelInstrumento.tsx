import { useStore } from '@nanostores/react';
import { useEffect } from 'react';
import { TecladoPiano } from '@/componentes/instrumentos/TecladoPiano';
import { SelectorPista } from '@/componentes/mezcla/SelectorPista';
import { Ruleta } from '@/componentes/ui/Ruleta';
import { claseBoton, claseInput } from '@/componentes/ui/clases';
import { definicionDe } from '@/lib/instrumentos/catalogo';
import type { FuenteSampler } from '@/lib/instrumentos/formato';
import {
  NOTA_TECLA_Z,
  OCTAVAS_TECLADO_PC,
  TECLAS_PIANO,
  TECLA_OCTAVA_ABAJO,
  TECLA_OCTAVA_ARRIBA,
} from '@/lib/instrumentos/tecladoPc';
import {
  NOMBRES_CATEGORIA,
  completarParametros,
  fraccionDeValor,
  textoValor,
  valorDeFraccion,
  type DefParametro,
} from '@/lib/instrumentos/tipos';
import { BANCOS, nombrePad } from '@/lib/pads/formato';
import { OPCIONES_ACORDE, textoTonalidad } from '@/lib/musica/teoria';
import {
  $acordeDirecto,
  $estadoCanales,
  $notasEnDirecto,
  $instrumentoElegido,
  $octavaTecladoPc,
  $progresoBancos,
  abrirInstrumento,
  aplicarPreset,
  borrarCanal,
  cambiarParametroCanal,
  duplicarCanal,
  elegirAcordeDirecto,
  ponerFuenteSampler,
  reintentarCanal,
  renombrarCanal,
  soltarEnDirecto,
  tocarEnDirecto,
} from '@/stores/instrumentos';
import { muestraVigente } from '@/stores/pads';
import { $proyecto } from '@/stores/sampler';
import { abrirVentana, tecladoDe } from '@/stores/ventanas';

const clasePequeno = `${claseBoton} !px-2 !py-1 !text-xs`;
const SIN_NOTAS: ReadonlySet<number> = new Set();

const esCampoDeTexto = (objetivo: EventTarget | null): boolean =>
  objetivo instanceof HTMLElement &&
  (objetivo.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(objetivo.tagName));

/** Un control del plugin: ruleta, botones de opciones o interruptor. */
const Control = ({
  def,
  valor,
  alCambiar,
}: {
  def: DefParametro;
  valor: number;
  alCambiar: (valor: number) => void;
}) => {
  if (def.escala === 'opciones')
    return (
      <div className="flex flex-col items-center gap-1">
        <div role="radiogroup" aria-label={def.nombre} className="flex">
          {(def.opciones ?? []).map((opcion, indice) => (
            <button
              key={opcion}
              type="button"
              role="radio"
              aria-checked={Math.round(valor) === indice}
              onClick={() => alCambiar(indice)}
              className={`border border-borde-fuerte px-1.5 py-0.5 text-[10px] first:rounded-l-sm last:rounded-r-sm ${
                Math.round(valor) === indice ? 'bg-acento/30 text-texto' : 'text-texto-suave'
              }`}
            >
              {opcion}
            </button>
          ))}
        </div>
        <span className="text-[10px] text-texto-suave">{def.nombre}</span>
      </div>
    );
  if (def.escala === 'interruptor')
    return (
      <label className="flex flex-col items-center gap-1 text-[10px] text-texto-suave">
        <input
          type="checkbox"
          checked={valor >= 0.5}
          onChange={(evento) => alCambiar(evento.target.checked ? 1 : 0)}
          className="h-4 w-4 accent-[var(--color-acento)]"
        />
        {def.nombre}
      </label>
    );
  return (
    <div className="flex w-16 flex-col items-center gap-0.5">
      <Ruleta
        etiqueta={def.nombre}
        valor={fraccionDeValor(def, valor)}
        minimo={0}
        maximo={1}
        porDefecto={fraccionDeValor(def, def.porDefecto)}
        bipolar={def.bipolar === true}
        tamano={34}
        formatear={(f) => textoValor(def, valorDeFraccion(def, f))}
        alCambiar={(f) => alCambiar(valorDeFraccion(def, f))}
      />
      <span className="max-w-full truncate text-[10px] text-texto-suave">{def.nombre}</span>
      <span className="font-mono text-[10px]">{textoValor(def, valor)}</span>
    </div>
  );
};

/** De dónde puede sacar el Sampler su sonido: los pads con sonido y los cortes del proyecto. */
const useFuentesSampler = (): { clave: string; etiqueta: string; fuente: FuenteSampler }[] => {
  const proyecto = useStore($proyecto);
  if (proyecto === null) return [];
  const dePads = proyecto.pads.bancos.flatMap((pads, banco) =>
    pads.flatMap((pad, indice) => {
      const muestra = muestraVigente(proyecto, pad);
      return muestra === null
        ? []
        : [
            {
              clave: `pad:${banco}-${indice}`,
              etiqueta: `Pad ${nombrePad(banco, indice)} · ${muestra.nombre}`,
              fuente: {
                audio: muestra.audio,
                inicio: muestra.inicio,
                fin: muestra.fin,
                nombre: muestra.nombre,
              },
            },
          ];
    }),
  );
  const deCortes = proyecto.cortes.map((corte) => ({
    clave: `corte:${corte.id}`,
    etiqueta: `Corte · ${corte.nombre}`,
    fuente: { audio: corte.audio, inicio: corte.inicio, fin: corte.fin, nombre: corte.nombre },
  }));
  return [...dePads, ...deCortes];
};

/**
 * Ventana de un instrumento (su «plugin»): nombre, preset, controles por grupos, salida a
 * la mesa y un teclado para probarlo. Con la ventana delante, el teclado del ordenador
 * toca el instrumento como un piano (Z S X D C… y Q 2 W 3 E…; - y = cambian de octava).
 */
export const PanelInstrumento = () => {
  const proyecto = useStore($proyecto);
  const id = useStore($instrumentoElegido);
  const estados = useStore($estadoCanales);
  const progresos = useStore($progresoBancos);
  const octava = useStore($octavaTecladoPc);
  const acorde = useStore($acordeDirecto);
  const fuentes = useFuentesSampler();
  const enDirecto = useStore($notasEnDirecto);
  const canal = proyecto?.secuenciador.canales.find((otro) => otro.id === id);

  // Teclado del ordenador como piano, con la ventana del instrumento delante
  useEffect(() => {
    if (canal === undefined) return;
    const idCanal = canal.id;
    const notasPc = new Map<string, number>();
    const alPulsar = (evento: KeyboardEvent): void => {
      if (!tecladoDe('instrumento') || esCampoDeTexto(evento.target)) return;
      if (evento.metaKey || evento.ctrlKey || evento.altKey) return;
      if (evento.code === TECLA_OCTAVA_ABAJO || evento.code === TECLA_OCTAVA_ARRIBA) {
        evento.preventDefault();
        const cambio = evento.code === TECLA_OCTAVA_ABAJO ? -1 : 1;
        $octavaTecladoPc.set(
          Math.min(
            OCTAVAS_TECLADO_PC.maximo,
            Math.max(OCTAVAS_TECLADO_PC.minimo, $octavaTecladoPc.get() + cambio),
          ),
        );
        return;
      }
      const semitonos = TECLAS_PIANO[evento.code];
      if (semitonos === undefined) return;
      evento.preventDefault();
      if (evento.repeat || notasPc.has(evento.code)) return;
      const nota = NOTA_TECLA_Z + $octavaTecladoPc.get() * 12 + semitonos;
      tocarEnDirecto(`pc:${evento.code}`, idCanal, nota, evento.shiftKey ? 127 : 100);
      notasPc.set(evento.code, nota);
    };
    const alSoltar = (evento: KeyboardEvent): void => {
      if (!notasPc.has(evento.code)) return;
      soltarEnDirecto(`pc:${evento.code}`);
      notasPc.delete(evento.code);
    };
    const soltarTodas = (): void => {
      for (const codigo of notasPc.keys()) soltarEnDirecto(`pc:${codigo}`);
      notasPc.clear();
    };
    window.addEventListener('keydown', alPulsar);
    window.addEventListener('keyup', alSoltar);
    window.addEventListener('blur', soltarTodas);
    return () => {
      soltarTodas();
      window.removeEventListener('keydown', alPulsar);
      window.removeEventListener('keyup', alSoltar);
      window.removeEventListener('blur', soltarTodas);
    };
  }, [canal?.id]);

  if (proyecto === null) return null;
  const canales = proyecto.secuenciador.canales;

  if (canal === undefined)
    return (
      <div className="space-y-3 p-4 text-sm">
        <p className="text-texto-suave">
          Elige un instrumento o añade uno desde el Channel Rack (F6) con «+ Instrumento…».
        </p>
        <ul className="space-y-1">
          {canales.map((otro) => (
            <li key={otro.id}>
              <button
                type="button"
                className={clasePequeno}
                onClick={() => abrirInstrumento(otro.id)}
              >
                {BANCOS[otro.banco]} · {otro.nombre}
              </button>
            </li>
          ))}
        </ul>
      </div>
    );

  const definicion = definicionDe(canal.instrumento);
  if (definicion === undefined)
    return <p className="p-4 text-sm text-aviso">Instrumento desconocido: {canal.instrumento}</p>;
  const parametros = completarParametros(definicion, canal.parametros);
  const grupos = [...new Set(definicion.parametros.map((def) => def.grupo))];
  const estado = estados[canal.id];
  const progreso = definicion.banco === undefined ? undefined : progresos[definicion.banco.id];
  const fuenteActual = fuentes.find(
    (opcion) =>
      canal.fuente !== null &&
      opcion.fuente.audio === canal.fuente.audio &&
      Math.abs(opcion.fuente.inicio - canal.fuente.inicio) < 0.001 &&
      Math.abs(opcion.fuente.fin - canal.fuente.fin) < 0.001,
  );
  const desdeTeclado = Math.max(
    definicion.rango.desde - (definicion.rango.desde % 12),
    NOTA_TECLA_Z + octava * 12 - 12,
  );

  return (
    <div className="flex h-full flex-col gap-3 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          key={canal.id}
          className={`${claseInput} !w-48 !py-1`}
          defaultValue={canal.nombre}
          aria-label="Nombre del canal"
          onBlur={(evento) => renombrarCanal(canal.id, evento.target.value)}
          onKeyDown={(evento) => {
            if (evento.key === 'Enter') evento.currentTarget.blur();
          }}
        />
        <span className="text-xs text-texto-suave">
          {definicion.nombre} · {NOMBRES_CATEGORIA[definicion.categoria]} · Grupo{' '}
          {BANCOS[canal.banco]}
        </span>
        <label className="ml-auto flex items-center gap-1 text-xs">
          <span className="text-texto-suave">Preset</span>
          <select
            className="rounded-md border border-borde-fuerte bg-fondo px-2 py-1 text-xs"
            value={canal.preset ?? ''}
            onChange={(evento) => aplicarPreset(canal.id, evento.target.value)}
          >
            {canal.preset === null && <option value="">— Propio —</option>}
            {definicion.presets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1 text-xs">
          <span className="text-texto-suave">Salida</span>
          <SelectorPista
            banco={canal.banco}
            indice={0}
            canal={canal.id}
            nombreNueva={canal.nombre}
            className="rounded-md border border-borde-fuerte bg-fondo px-1 py-1 text-xs"
          />
        </label>
        <button
          type="button"
          className={clasePequeno}
          onClick={() => abrirVentana('pianoRoll')}
          title="Abrir sus notas en el piano roll (F7)"
        >
          Piano roll
        </button>
        <button type="button" className={clasePequeno} onClick={() => duplicarCanal(canal.id)}>
          Duplicar
        </button>
        <button
          type="button"
          className={clasePequeno}
          onClick={() => {
            if (window.confirm(`¿Quitar ${canal.nombre} y sus notas? (⌘Z lo deshace)`))
              borrarCanal(canal.id);
          }}
        >
          Quitar
        </button>
      </div>

      {estado?.tipo === 'cargando' && (
        <div className="flex items-center gap-2 text-xs text-texto-suave">
          <span>
            {definicion.banco === undefined
              ? 'Preparando el sonido…'
              : `Descargando los samples (${definicion.banco.megas} MB, solo la primera vez)…`}
          </span>
          {progreso !== undefined && (
            <span className="h-1.5 w-40 overflow-hidden rounded-full bg-fondo">
              <span
                className="block h-full bg-acento"
                style={{ width: `${Math.round(progreso * 100)}%` }}
              />
            </span>
          )}
        </div>
      )}
      {estado?.tipo === 'error' && (
        <div className="flex items-center gap-2 text-xs text-aviso">
          <span>{estado.texto}</span>
          <button type="button" className={clasePequeno} onClick={() => reintentarCanal(canal.id)}>
            Reintentar
          </button>
        </div>
      )}

      {definicion.id === 'sampler' && (
        <label className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-texto-suave">Sonido</span>
          <select
            className="max-w-full rounded-md border border-borde-fuerte bg-fondo px-2 py-1 text-xs"
            value={fuenteActual?.clave ?? ''}
            onChange={(evento) => {
              const elegida = fuentes.find((opcion) => opcion.clave === evento.target.value);
              if (elegida !== undefined) void ponerFuenteSampler(canal.id, elegida.fuente);
            }}
          >
            <option value="" disabled>
              {canal.fuente === null ? '— Elige un pad o un corte —' : canal.fuente.nombre}
            </option>
            {fuentes.map((opcion) => (
              <option key={opcion.clave} value={opcion.clave}>
                {opcion.etiqueta}
              </option>
            ))}
          </select>
          {canal.fuente === null && (
            <span className="text-texto-suave">
              Sin sonido no suena: elige uno y se afina solo.
            </span>
          )}
        </label>
      )}

      <div className="flex flex-wrap gap-3 overflow-y-auto">
        {grupos.map((grupo) => (
          <fieldset
            key={grupo}
            className="rounded-md border border-borde bg-superficie/50 px-2 pt-1 pb-2"
          >
            <legend className="px-1 text-[11px] text-texto-suave uppercase">{grupo}</legend>
            <div className="flex flex-wrap items-start gap-1">
              {definicion.parametros
                .filter((def) => def.grupo === grupo)
                .map((def) => (
                  <Control
                    key={def.id}
                    def={def}
                    valor={parametros[def.id] ?? def.porDefecto}
                    alCambiar={(valor) => cambiarParametroCanal(canal.id, def.id, valor)}
                  />
                ))}
            </div>
          </fieldset>
        ))}
      </div>

      <div className="mt-auto space-y-1">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1">
            <span className="text-texto-suave">Acorde</span>
            <select
              className="rounded-md border border-borde-fuerte bg-fondo px-2 py-1 text-xs"
              value={acorde}
              onChange={(evento) => elegirAcordeDirecto(evento.target.value)}
              title="Con un acorde, cada tecla (del ordenador, de la pantalla o de la MPD) toca el acorde entero, y al grabar se graban todas sus notas"
            >
              {OPCIONES_ACORDE.map((opcion) => (
                <option key={opcion.id} value={opcion.id}>
                  {opcion.id === 'nota' ? 'Sin acorde (una nota)' : opcion.texto}
                </option>
              ))}
            </select>
          </label>
          {(acorde === 'triada' || acorde === 'cuatriada') && proyecto !== null && (
            <span className="text-texto-suave">
              Escala del proyecto: {textoTonalidad(proyecto.tonalidad)}
            </span>
          )}
        </div>
        <div className="overflow-x-auto pb-1">
          <TecladoPiano
            canal={canal.id}
            desde={desdeTeclado}
            octavas={4}
            encendidas={enDirecto.get(canal.id) ?? SIN_NOTAS}
          />
        </div>
        <p className="text-[11px] text-texto-suave">
          Teclado del ordenador (con esta ventana delante): Z S X D C V… y Q 2 W 3 E R… · - y =
          cambian de octava (ahora {octava > 0 ? '+' : ''}
          {octava}) · Mayús: fuerte · MPD en modo teclado: los 16 pads tocan este instrumento ·{' '}
          {definicion.origen}
        </p>
      </div>
    </div>
  );
};
