import { useStore } from '@nanostores/react';
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as EventoPuntero,
} from 'react';
import { claseBoton, clasePanel } from '@/componentes/ui/clases';
import { nombrePad } from '@/lib/pads/formato';
import { esTeclaNegra, nombreNota } from '@/lib/pads/midi';
import {
  DURACION_MINIMA,
  PASOS_POR_PULSO,
  REJILLAS_CUANTIZACION,
  TONO_NOTA,
  VELOCIDAD_POR_DEFECTO,
  patronActivo,
  type IdRejilla,
  type Nota,
} from '@/lib/secuenciador/formato';
import { $padElegido, muestraVigente, pulsarPad, soltarPad } from '@/stores/pads';
import { $proyecto } from '@/stores/sampler';
import {
  $sonando,
  anadirNota,
  borrarNotas,
  cambiarNota,
  cambiarVariasNotas,
  cuantizarPatron,
  posicionSonando,
} from '@/stores/secuenciador';

const clasePequeno = `${claseBoton} !px-2 !py-1 !text-xs`;
const ALTO_FILA_MINIMO = 14;
const ANCHO_TECLAS = 52;
const TONOS = Array.from(
  { length: TONO_NOTA.maximo - TONO_NOTA.minimo + 1 },
  (_, i) => TONO_NOTA.maximo - i,
);
/** Zoom: 1 = el patrón entero cabe en el ancho; más, se acerca y aparece el desplazamiento. */
const ZOOMS = [1, 1.5, 2, 3, 4, 6] as const;
const ALTO_REGLA = 18;
const PASOS_POR_COMPAS = PASOS_POR_PULSO * 4;
/** Ancho mínimo de un paso, en píxeles, aunque el patrón no quepa. */
const PASO_MINIMO_PX = 10;
/** Zona del borde derecho de una nota que sirve para alargarla, en píxeles. */
const BORDE_PX = 6;
const FUENTE_AUDICION = 'secuenciador-piano-roll';

type Arrastre =
  | {
      tipo: 'mover';
      x: number;
      y: number;
      principal: Nota;
      originales: ReadonlyMap<string, Nota>;
    }
  | { tipo: 'alargar'; x: number; nota: Nota }
  | null;

/** Vista previa mientras se arrastra: el cambio de cada nota, sin guardarlo todavía. */
type Vista = ReadonlyMap<string, { inicio: number; tono: number; duracion: number }>;

const usePosicionSonando = (): number | null => {
  const sonando = useStore($sonando);
  const [posicion, setPosicion] = useState<number | null>(null);
  useEffect(() => {
    if (!sonando) {
      setPosicion(null);
      return;
    }
    let fotograma = 0;
    const refrescar = (): void => {
      setPosicion(posicionSonando());
      fotograma = requestAnimationFrame(refrescar);
    };
    fotograma = requestAnimationFrame(refrescar);
    return () => cancelAnimationFrame(fotograma);
  }, [sonando]);
  return posicion;
};

const textoTono = (tono: number): string => (tono > 0 ? `+${tono}` : String(tono));

/**
 * Piano roll del pad elegido, como el de FL Studio: el tono en vertical (semitonos sobre
 * el tono del pad) y el tiempo en horizontal. El imán se puede quitar (o saltárselo con
 * Alt) para dejar las notas fuera de la rejilla.
 */
export const PianoRoll = () => {
  const proyecto = useStore($proyecto);
  const elegido = useStore($padElegido);
  const posicion = usePosicionSonando();
  const [iman, setIman] = useState<IdRejilla>('1/16');
  const [nivelZoom, setNivelZoom] = useState(0);
  const [completa, setCompleta] = useState(false);
  const [anchoVisible, setAnchoVisible] = useState(800);
  const [altoVisible, setAltoVisible] = useState(400);
  const [seleccion, setSeleccion] = useState<ReadonlySet<string>>(new Set());
  const [duracionNueva, setDuracionNueva] = useState(1);
  const [vista, setVista] = useState<Vista>(new Map());
  const arrastre = useRef<Arrastre>(null);
  const desplazable = useRef<HTMLDivElement>(null);
  const carrilVelocidad = useRef<HTMLDivElement>(null);
  const contenedor = useRef<HTMLElement>(null);

  // El panel aparece cuando carga el proyecto: hasta entonces no hay nada que medir
  const listo = proyecto !== null;
  // A pantalla completa, las filas crecen hasta llenar el alto
  const ALTO_FILA = completa
    ? Math.max(ALTO_FILA_MINIMO, Math.floor((altoVisible - ALTO_REGLA) / TONOS.length))
    : ALTO_FILA_MINIMO;

  // Ancho disponible: la rejilla ocupa todo el panel (o toda la pantalla)
  useEffect(() => {
    const caja = desplazable.current;
    if (caja === null) return;
    const observador = new ResizeObserver(() => {
      setAnchoVisible(caja.clientWidth);
      setAltoVisible(caja.clientHeight);
    });
    observador.observe(caja);
    return () => observador.disconnect();
  }, [listo]);

  // Al abrir y al cambiar a pantalla completa, centra la nota raíz del pad
  useEffect(() => {
    const caja = desplazable.current;
    if (caja !== null)
      caja.scrollTop = ALTO_REGLA + TONO_NOTA.maximo * ALTO_FILA - caja.clientHeight / 2;
  }, [completa, listo]);

  // Pantalla completa: P la abre y Esc la cierra (y no se desplaza la página de detrás)
  useEffect(() => {
    const alPulsar = (evento: globalThis.KeyboardEvent): void => {
      const objetivo = evento.target;
      if (
        objetivo instanceof HTMLElement &&
        (objetivo.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(objetivo.tagName))
      )
        return;
      if (evento.key === 'Escape' && completa) {
        evento.preventDefault();
        setCompleta(false);
      } else if (evento.code === 'KeyP' && !evento.metaKey && !evento.ctrlKey && !evento.altKey) {
        evento.preventDefault();
        setCompleta((actual) => !actual);
      }
    };
    window.addEventListener('keydown', alPulsar);
    document.body.style.overflow = completa ? 'hidden' : '';
    return () => {
      window.removeEventListener('keydown', alPulsar);
      document.body.style.overflow = '';
    };
  }, [completa]);

  // Al cambiar de pad, se olvida la selección
  useEffect(() => setSeleccion(new Set()), [elegido.banco, elegido.indice]);

  if (proyecto === null) return null;
  const { banco, indice: fila } = elegido;
  const patron = patronActivo(proyecto.secuenciador, banco);
  const largo = patron?.largo ?? 16;
  const notas = patron?.notas.filter((nota) => nota.fila === fila) ?? [];
  const pad = proyecto.pads.bancos[banco]?.[fila];
  const muestra = pad === undefined ? null : muestraVigente(proyecto, pad);
  const pasoIman = REJILLAS_CUANTIZACION.find((r) => r.id === iman)?.pasos ?? 0;
  const notaRaiz = pad?.notaRaiz ?? 60;
  // Píxeles por paso: con zoom 1, el patrón entero llena el ancho
  const zoom =
    Math.max(PASO_MINIMO_PX, (anchoVisible - ANCHO_TECLAS - 1) / largo) * (ZOOMS[nivelZoom] ?? 1);
  const ancho = largo * zoom;
  const alto = TONOS.length * ALTO_FILA;

  /** Ajusta al imán (si lo hay y no se pulsa Alt). */
  const ajustar = (pasos: number, libre: boolean): number =>
    libre || pasoIman === 0 ? pasos : Math.round(pasos / pasoIman) * pasoIman;
  const ajustarAbajo = (pasos: number, libre: boolean): number =>
    libre || pasoIman === 0 ? pasos : Math.floor(pasos / pasoIman) * pasoIman;

  const escuchar = (tono: number): void => {
    pulsarPad(FUENTE_AUDICION, elegido, 100, tono);
    window.setTimeout(() => soltarPad(FUENTE_AUDICION), 180);
  };

  const puntoEn = (evento: EventoPuntero<HTMLDivElement>): { pasos: number; tono: number } => {
    const caja = evento.currentTarget.getBoundingClientRect();
    const x = evento.clientX - caja.left;
    const y = evento.clientY - caja.top;
    const indiceTono = Math.min(TONOS.length - 1, Math.max(0, Math.floor(y / ALTO_FILA)));
    return { pasos: Math.max(0, x / zoom), tono: TONOS[indiceTono] ?? 0 };
  };

  const alPulsar = (evento: EventoPuntero<HTMLDivElement>): void => {
    evento.currentTarget.focus();
    const objetivo = (evento.target as HTMLElement).closest<HTMLElement>('[data-nota]');
    const nota = notas.find((n) => n.id === objetivo?.dataset['nota']);
    // Clic derecho: borrar la nota
    if (evento.button === 2) {
      if (nota !== undefined) borrarNotas(banco, new Set([nota.id]));
      return;
    }
    if (evento.button !== 0) return;
    evento.currentTarget.setPointerCapture(evento.pointerId);

    if (nota === undefined) {
      // Hueco: nota nueva con la última duración usada
      const { pasos, tono } = puntoEn(evento);
      const inicio = ajustarAbajo(pasos, evento.altKey);
      if (inicio >= largo) return;
      const id = anadirNota(banco, {
        fila,
        inicio,
        duracion: duracionNueva,
        tono,
        velocidad: VELOCIDAD_POR_DEFECTO,
      });
      setSeleccion(new Set([id]));
      escuchar(tono);
      const creada: Nota = {
        id,
        fila,
        inicio,
        duracion: duracionNueva,
        tono,
        velocidad: VELOCIDAD_POR_DEFECTO,
      };
      arrastre.current = {
        tipo: 'mover',
        x: evento.clientX,
        y: evento.clientY,
        principal: creada,
        originales: new Map([[id, creada]]),
      };
      return;
    }

    // Selección: Mayús añade o quita; sin Mayús, si no estaba elegida, solo esta
    let elegidas = seleccion;
    if (evento.shiftKey) {
      const nuevas = new Set(seleccion);
      if (nuevas.has(nota.id)) nuevas.delete(nota.id);
      else nuevas.add(nota.id);
      elegidas = nuevas;
    } else if (!seleccion.has(nota.id)) {
      elegidas = new Set([nota.id]);
    }
    setSeleccion(elegidas);

    const caja = objetivo?.getBoundingClientRect();
    if (caja !== undefined && caja.right - evento.clientX <= BORDE_PX) {
      arrastre.current = { tipo: 'alargar', x: evento.clientX, nota };
      return;
    }
    escuchar(nota.tono);
    arrastre.current = {
      tipo: 'mover',
      x: evento.clientX,
      y: evento.clientY,
      principal: nota,
      originales: new Map(notas.filter((n) => elegidas.has(n.id)).map((n) => [n.id, n])),
    };
  };

  const alMover = (evento: EventoPuntero<HTMLDivElement>): void => {
    const actual = arrastre.current;
    if (actual === null) return;
    const libre = evento.altKey;
    if (actual.tipo === 'alargar') {
      const fin = ajustar(
        actual.nota.inicio + actual.nota.duracion + (evento.clientX - actual.x) / zoom,
        libre,
      );
      const minimo = libre || pasoIman === 0 ? DURACION_MINIMA : pasoIman;
      const duracion = Math.max(minimo, fin - actual.nota.inicio);
      setVista(new Map([[actual.nota.id, { ...actual.nota, duracion }]]));
      return;
    }
    const { principal } = actual;
    const destino = ajustar(principal.inicio + (evento.clientX - actual.x) / zoom, libre);
    const delta = destino - principal.inicio;
    const deltaTono = -Math.round((evento.clientY - actual.y) / ALTO_FILA);
    const nueva = new Map<string, { inicio: number; tono: number; duracion: number }>();
    for (const [id, original] of actual.originales) {
      nueva.set(id, {
        inicio: Math.min(largo - DURACION_MINIMA, Math.max(-0.5, original.inicio + delta)),
        tono: Math.min(TONO_NOTA.maximo, Math.max(TONO_NOTA.minimo, original.tono + deltaTono)),
        duracion: original.duracion,
      });
    }
    // Al cambiar de tono se oye la nota nueva
    const tonoAntes = vista.get(principal.id)?.tono ?? principal.tono;
    const tonoAhora = nueva.get(principal.id)?.tono ?? principal.tono;
    if (tonoAhora !== tonoAntes) escuchar(tonoAhora);
    setVista(nueva);
  };

  const alSoltar = (): void => {
    const actual = arrastre.current;
    arrastre.current = null;
    if (actual === null || vista.size === 0) {
      setVista(new Map());
      return;
    }
    cambiarVariasNotas(banco, vista);
    if (actual.tipo === 'alargar') {
      const duracion = vista.get(actual.nota.id)?.duracion;
      if (duracion !== undefined) setDuracionNueva(duracion);
    }
    setVista(new Map());
  };

  const alTeclado = (evento: KeyboardEvent<HTMLDivElement>): void => {
    if ((evento.key === 'Delete' || evento.key === 'Backspace') && seleccion.size > 0) {
      evento.preventDefault();
      borrarNotas(banco, seleccion);
      setSeleccion(new Set());
    } else if ((evento.metaKey || evento.ctrlKey) && evento.code === 'KeyA') {
      evento.preventDefault();
      setSeleccion(new Set(notas.map((nota) => nota.id)));
    } else if (evento.code === 'KeyQ' && !evento.metaKey && !evento.ctrlKey) {
      evento.preventDefault();
      cuantizarPatron(banco, seleccion.size > 0 ? seleccion : new Set(notas.map((n) => n.id)));
    }
    // Las teclas no llegan a la rejilla de pads mientras se edita aquí (Espacio sí: play)
    if (evento.code !== 'Space') evento.stopPropagation();
  };

  /** Barra de velocidad: arrastrar en vertical sobre una nota cambia su velocidad. */
  const alVelocidad = (evento: EventoPuntero<HTMLDivElement>): void => {
    if ((evento.buttons & 1) === 0) return;
    const caja = evento.currentTarget.getBoundingClientRect();
    const x = (evento.clientX - caja.left) / zoom;
    const velocidad = Math.round(
      Math.min(1, Math.max(0, 1 - (evento.clientY - caja.top) / caja.height)) * 127,
    );
    const cercanas = notas.filter((nota) => Math.abs(nota.inicio - x) * zoom <= 6);
    const objetivo = seleccion.size > 0 ? cercanas.filter((n) => seleccion.has(n.id)) : cercanas;
    for (const nota of objetivo.length > 0 ? objetivo : cercanas)
      cambiarNota(banco, nota.id, { velocidad: Math.max(1, velocidad) });
  };

  const fondoRejilla = {
    width: ancho,
    height: alto,
    backgroundImage: [
      // Compases y pulsos
      `repeating-linear-gradient(to right, var(--color-borde-fuerte) 0 1px, transparent 1px ${zoom * PASOS_POR_PULSO * 4}px)`,
      `repeating-linear-gradient(to right, var(--color-borde) 0 1px, transparent 1px ${zoom * PASOS_POR_PULSO}px)`,
      `repeating-linear-gradient(to right, color-mix(in oklab, var(--color-borde) 45%, transparent) 0 1px, transparent 1px ${zoom}px)`,
    ].join(', '),
  };
  const xSonando = posicion === null ? null : (posicion % largo) * zoom;
  const posicionDe = (nota: Nota) => vista.get(nota.id) ?? nota;

  const nombreFila = (tono: number): string => nombreNota(notaRaiz + tono);
  const numeroCompases = Math.ceil(largo / PASOS_POR_COMPAS);

  return (
    <section
      ref={contenedor}
      aria-labelledby="titulo-piano-roll"
      className={
        completa
          ? 'fixed inset-0 z-50 flex flex-col gap-3 bg-fondo p-4'
          : `${clasePanel} flex flex-col gap-3 !space-y-0`
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="titulo-piano-roll" className="text-lg font-semibold">
          Piano roll
        </h2>
        <span className="text-sm text-texto-suave">
          {nombrePad(banco, fila)} · {muestra?.nombre ?? 'pad vacío'} · raíz {nombreNota(notaRaiz)}{' '}
          · patrón {patron?.nombre ?? 'nuevo'}
        </span>
        <label className="ml-auto flex items-center gap-1 text-sm">
          <span className="text-texto-suave">Imán</span>
          <select
            className="rounded-md border border-borde-fuerte bg-fondo px-2 py-1 text-sm"
            value={iman}
            onChange={(evento) =>
              setIman(REJILLAS_CUANTIZACION.find((r) => r.id === evento.target.value)?.id ?? '1/16')
            }
            title="Sin imán, las notas se quedan donde las sueltes. Con imán, Alt lo salta"
          >
            {REJILLAS_CUANTIZACION.map((rejilla) => (
              <option key={rejilla.id} value={rejilla.id}>
                {rejilla.id === 'libre' ? 'Sin imán' : rejilla.texto}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-center gap-1" role="group" aria-label="Zoom">
          <button
            type="button"
            className={clasePequeno}
            aria-label="Alejar"
            disabled={nivelZoom === 0}
            onClick={() => setNivelZoom(Math.max(0, nivelZoom - 1))}
          >
            −
          </button>
          <span className="w-10 text-center font-mono text-xs text-texto-suave">
            {nivelZoom === 0 ? 'Ajust.' : `×${ZOOMS[nivelZoom]}`}
          </span>
          <button
            type="button"
            className={clasePequeno}
            aria-label="Acercar"
            disabled={nivelZoom === ZOOMS.length - 1}
            onClick={() => setNivelZoom(Math.min(ZOOMS.length - 1, nivelZoom + 1))}
          >
            +
          </button>
        </div>
        <button
          type="button"
          className={clasePequeno}
          disabled={notas.length === 0}
          onClick={() =>
            cuantizarPatron(banco, seleccion.size > 0 ? seleccion : new Set(notas.map((n) => n.id)))
          }
          title="Q · Con la cuantización del transporte"
        >
          Cuantizar {seleccion.size > 0 ? 'selección' : 'todo'}
        </button>
        <button
          type="button"
          className={clasePequeno}
          disabled={seleccion.size === 0}
          onClick={() => {
            borrarNotas(banco, seleccion);
            setSeleccion(new Set());
          }}
        >
          Borrar
        </button>
        <button
          type="button"
          className={`${clasePequeno} ${completa ? '!border-acento' : ''}`}
          onClick={() => setCompleta(!completa)}
          aria-pressed={completa}
          title={completa ? 'Esc · Volver a la página' : 'P · Pantalla completa'}
        >
          {completa ? '✕ Cerrar' : '⛶ Pantalla completa'}
        </button>
      </div>

      <div
        className={`flex min-h-0 flex-col overflow-hidden rounded-md border border-borde bg-fondo ${completa ? 'flex-1' : ''}`}
        onContextMenu={(evento) => evento.preventDefault()}
      >
        <div
          ref={desplazable}
          className={`overflow-auto ${completa ? 'min-h-0 flex-1' : 'h-[26rem]'}`}
          onScroll={(evento) => {
            if (carrilVelocidad.current !== null)
              carrilVelocidad.current.scrollLeft = evento.currentTarget.scrollLeft;
          }}
        >
          {/* Regla de compases, fija arriba */}
          <div className="sticky top-0 z-20 flex" style={{ width: ANCHO_TECLAS + ancho }}>
            <div
              className="sticky left-0 z-10 shrink-0 border-r border-b border-borde-fuerte bg-panel"
              style={{ width: ANCHO_TECLAS, height: ALTO_REGLA }}
            />
            <div
              className="relative shrink-0 border-b border-borde-fuerte bg-panel"
              style={{ width: ancho, height: ALTO_REGLA }}
            >
              {Array.from({ length: numeroCompases }, (_, compas) => (
                <span
                  key={compas}
                  className="absolute top-0 border-l border-borde-fuerte pl-1 font-mono text-[10px] leading-[18px] text-texto-suave"
                  style={{ left: compas * PASOS_POR_COMPAS * zoom }}
                >
                  {compas + 1}
                </span>
              ))}
            </div>
          </div>

          <div className="flex" style={{ width: ANCHO_TECLAS + ancho }}>
            {/* Teclado: el nombre de cada nota; clic para escucharla */}
            <div
              className="sticky left-0 z-10 shrink-0 border-r border-borde-fuerte"
              style={{ width: ANCHO_TECLAS }}
            >
              {TONOS.map((tono) => {
                const negra = esTeclaNegra(notaRaiz + tono);
                const esDo = (notaRaiz + tono) % 12 === 0;
                return (
                  <button
                    key={tono}
                    type="button"
                    onPointerDown={() => pulsarPad(FUENTE_AUDICION, elegido, 100, tono)}
                    onPointerUp={() => soltarPad(FUENTE_AUDICION)}
                    onPointerLeave={() => soltarPad(FUENTE_AUDICION)}
                    className={`block w-full border-b pr-1 text-right font-mono text-[10px] leading-none ${
                      tono === 0
                        ? 'border-borde bg-acento text-fondo'
                        : negra
                          ? 'border-black bg-neutral-900 text-neutral-500'
                          : `border-neutral-300 bg-neutral-100 text-neutral-700 ${esDo ? 'font-bold' : ''}`
                    }`}
                    style={{ height: ALTO_FILA }}
                    aria-label={`Escuchar ${nombreFila(tono)}`}
                    title={`${nombreFila(tono)} (${textoTono(tono)} st)`}
                  >
                    {negra && tono !== 0 ? '' : nombreFila(tono)}
                  </button>
                );
              })}
            </div>

            <div
              role="application"
              aria-label={`Notas de ${nombrePad(banco, fila)}: clic para crear, arrastra para mover, borde derecho para alargar, clic derecho para borrar`}
              tabIndex={0}
              className="relative shrink-0 cursor-crosshair touch-none outline-none"
              style={fondoRejilla}
              onPointerDown={alPulsar}
              onPointerMove={alMover}
              onPointerUp={alSoltar}
              onPointerCancel={alSoltar}
              onKeyDown={alTeclado}
            >
              {/* Filas de las teclas negras más oscuras y la raíz resaltada, como en FL */}
              {TONOS.map((tono, i) =>
                tono === 0 || esTeclaNegra(notaRaiz + tono) || (notaRaiz + tono) % 12 === 0 ? (
                  <div
                    key={tono}
                    className={`pointer-events-none absolute inset-x-0 ${
                      tono === 0
                        ? 'bg-acento/15'
                        : esTeclaNegra(notaRaiz + tono)
                          ? 'bg-black/30'
                          : 'border-b border-borde-fuerte'
                    }`}
                    style={{ top: i * ALTO_FILA, height: ALTO_FILA }}
                  />
                ) : null,
              )}
              {notas.map((nota) => {
                const { inicio, tono, duracion } = posicionDe(nota);
                const elegida = seleccion.has(nota.id);
                const fueraDeRejilla = Math.abs(inicio - Math.round(inicio * 4) / 4) > 0.01;
                const anchoNota = Math.max(4, duracion * zoom - 1);
                return (
                  <div
                    key={nota.id}
                    data-nota={nota.id}
                    className={`absolute cursor-grab overflow-hidden rounded-sm border ${
                      elegida ? 'border-texto bg-acento-claro' : 'border-acento bg-acento'
                    }`}
                    style={{
                      left: inicio * zoom,
                      top: (TONO_NOTA.maximo - tono) * ALTO_FILA + 1,
                      width: anchoNota,
                      height: ALTO_FILA - 2,
                      opacity: 0.45 + (nota.velocidad / 127) * 0.55,
                    }}
                    title={`${nombreFila(tono)} · paso ${(inicio + 1).toFixed(2).replace('.', ',')} · dura ${duracion.toFixed(2).replace('.', ',')} pasos · velocidad ${nota.velocidad}${fueraDeRejilla ? ' · fuera de la rejilla' : ''}`}
                  >
                    {anchoNota > 28 && (
                      <span className="pointer-events-none block truncate pl-0.5 font-mono text-[9px] leading-[10px] text-fondo">
                        {nombreFila(tono)}
                      </span>
                    )}
                    <span
                      className="absolute inset-y-0 right-0 cursor-ew-resize"
                      style={{ width: BORDE_PX }}
                    />
                  </div>
                );
              })}
              {xSonando !== null && (
                <div
                  className="pointer-events-none absolute inset-y-0 w-px bg-acento-claro"
                  style={{ left: xSonando }}
                />
              )}
            </div>
          </div>
        </div>

        {/* Velocidad de las notas, como el editor de abajo de FL: fuera del desplazamiento vertical */}
        <div className="flex shrink-0 border-t border-borde-fuerte bg-panel">
          <span
            className="shrink-0 border-r border-borde-fuerte pt-1 pr-1 text-right text-[10px] text-texto-suave"
            style={{ width: ANCHO_TECLAS }}
          >
            Vel.
          </span>
          <div ref={carrilVelocidad} className="min-w-0 flex-1 overflow-hidden">
            <div
              className="relative h-14 cursor-ns-resize touch-none"
              style={{ width: ancho }}
              onPointerDown={(evento) => {
                evento.currentTarget.setPointerCapture(evento.pointerId);
                alVelocidad(evento);
              }}
              onPointerMove={alVelocidad}
            >
              {notas.map((nota) => (
                <span
                  key={nota.id}
                  className={`absolute bottom-0 w-1 rounded-t-sm ${seleccion.has(nota.id) ? 'bg-acento-claro' : 'bg-acento'}`}
                  style={{
                    left: posicionDe(nota).inicio * zoom,
                    height: `${(nota.velocidad / 127) * 100}%`,
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      {!completa && (
        <p className="text-xs text-texto-suave">
          Clic: nota nueva (con la última duración) · Arrastrar: mover (en vertical cambia la nota)
          · Borde derecho: alargar · Clic derecho: borrar · Mayús + clic: añadir a la selección ·
          Alt: sin imán (fuera de la rejilla) · Supr: borrar la selección · ⌘A: todas · Q: cuantizar
          · P: pantalla completa · Barra de abajo: velocidad · La nota raíz (la del sample tal cual)
          se cambia en el editor del pad
        </p>
      )}
    </section>
  );
};
