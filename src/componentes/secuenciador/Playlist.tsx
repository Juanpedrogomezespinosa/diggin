import { TONO_INSTRUMENTO } from '@/lib/instrumentos/formato';
import { elegirInstrumento } from '@/stores/instrumentos';
import { useStore } from '@nanostores/react';
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as EventoTeclado,
  type PointerEvent as EventoPuntero,
} from 'react';
import { BarraProyecto } from '@/componentes/secuenciador/BarraProyecto';
import { usePosicion } from '@/componentes/secuenciador/usePosicion';
import { claseBoton, clasePanel } from '@/componentes/ui/clases';
import { BANCOS } from '@/lib/pads/formato';
import {
  PASOS_POR_PULSO,
  PASOS_PLAYLIST,
  PISTAS_PLAYLIST,
  largoCancion,
  type Clip,
  type Patron,
} from '@/lib/secuenciador/formato';
import { $padElegido, $resampleo, agruparHistorial, bpmDe } from '@/stores/pads';
import { abrirVentana, tecladoDe } from '@/stores/ventanas';
import { mostrarMensaje } from '@/stores/interfaz';
import { $proyecto } from '@/stores/sampler';
import {
  $exportando,
  $hayClipsCopiados,
  $inicioCancion,
  $solosPistas,
  $grabando,
  $metronomo,
  $sonando,
  abrirPatron,
  alternarPlayCancion,
  pulsarGrabar,
  alternarSilencioClips,
  alternarSilencioPista,
  alternarSoloPista,
  anadirClip,
  borrarClips,
  cambiarClip,
  cambiarClips,
  cambiarModo,
  cancelarExportar,
  copiarClip,
  copiarClips,
  cortarClip,
  duplicarClips,
  empezarCancionEn,
  exportarAudio,
  hacerUnico,
  pegarClips,
  renombrarPista,
  vaciarPlaylist,
} from '@/stores/secuenciador';

const clasePequeno = `${claseBoton} !px-2 !py-1 !text-xs`;
const claseActivo = '!border-acento !bg-acento/25';
const claseSelect = 'rounded-md border border-borde-fuerte bg-fondo px-2 py-1 text-xs';

const ALTO_PISTA = { minimo: 26, maximo: 90, porDefecto: 42 } as const;
const ALTO_REGLA = 22;
const ANCHO_ETIQUETA = 136;
/** Píxeles por paso (semicorchea). */
const ZOOM = { minimo: 1, maximo: 16, porDefecto: 7 } as const;
/** Píxeles del borde derecho de un clip que sirven para alargarlo. */
const BORDE_PX = 7;
/** Compases de sobra a la derecha del último clip, para seguir pintando. */
const COMPASES_DE_SOBRA = 16;
const COMPASES_MINIMOS = 32;

/** Color de los clips de cada grupo (A, B, C, D). */
const COLORES_GRUPO = [
  { fondo: 'bg-orange-500/55', borde: 'border-orange-300', nota: '#fed7aa' },
  { fondo: 'bg-sky-500/55', borde: 'border-sky-300', nota: '#bae6fd' },
  { fondo: 'bg-emerald-500/55', borde: 'border-emerald-300', nota: '#a7f3d0' },
  { fondo: 'bg-violet-500/55', borde: 'border-violet-300', nota: '#ddd6fe' },
] as const;
const colorDe = (banco: number) => COLORES_GRUPO[banco % COLORES_GRUPO.length] ?? COLORES_GRUPO[0];

const IMANES = ['compas', 'pulso', 'paso'] as const;
type Iman = (typeof IMANES)[number];
const TEXTO_IMAN: Record<Iman, string> = { compas: 'Compás', pulso: 'Pulso', paso: 'Paso' };

/** Herramientas de la playlist, como la barra de FL. */
const HERRAMIENTAS = [
  {
    id: 'dibujar',
    icono: '✎',
    texto: 'Dibujar',
    ayuda: 'Clic: pinta el patrón elegido · arrastrar: mover · borde derecho: alargar',
  },
  {
    id: 'seleccionar',
    icono: '⬚',
    texto: 'Seleccionar',
    ayuda: 'Arrastra un rectángulo para elegir clips · ⇧ suma · arrastrar lo elegido: mover',
  },
  { id: 'cortar', icono: '✂', texto: 'Cortar', ayuda: 'Clic en un clip: lo corta ahí' },
  { id: 'borrar', icono: '⌫', texto: 'Borrar', ayuda: 'Clic o arrastrar: borra los clips' },
  {
    id: 'silenciar',
    icono: '🔇',
    texto: 'Silenciar',
    ayuda: 'Clic o arrastrar: silencia o activa los clips',
  },
] as const;
type Herramienta = (typeof HERRAMIENTAS)[number]['id'];

type Arrastre =
  | {
      tipo: 'mover';
      pasoInicial: number;
      pistaInicial: number;
      originales: Map<string, { inicio: number; pista: number }>;
    }
  | { tipo: 'alargar'; id: string; inicio: number }
  | { tipo: 'borrar' }
  | { tipo: 'silenciar'; hechos: Set<string> }
  | { tipo: 'rectangulo'; paso: number; pista: number; base: Set<string> };

type Rectangulo = { desde: number; hasta: number; pistaDesde: number; pistaHasta: number };

const duracionTexto = (segundos: number): string => {
  const minutos = Math.floor(segundos / 60);
  return `${minutos}:${String(Math.round(segundos - minutos * 60)).padStart(2, '0')}`;
};

const esCampoDeTexto = (objetivo: EventTarget | null): boolean =>
  objetivo instanceof HTMLElement &&
  (objetivo.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(objetivo.tagName));

/** Notas del patrón dibujadas en pequeño dentro del clip; se repiten si el clip es más largo. */
const VistaClip = ({ clip, patron }: { clip: Clip; patron: Patron }) => {
  const id = `notas-${clip.id}`;
  const color = colorDe(patron.banco).nota;
  return (
    <svg
      className="pointer-events-none absolute inset-x-0 bottom-0.5 h-[calc(100%-14px)] w-full"
      viewBox={`0 0 ${clip.largo} 16`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <pattern
          id={id}
          width={patron.largo}
          height={16}
          patternUnits="userSpaceOnUse"
          patternTransform={`translate(${-clip.desfase} 0)`}
        >
          {patron.notas.map((nota) => (
            <rect
              key={nota.id}
              x={nota.inicio}
              y={
                // Las de instrumento, por su altura (agudas arriba); las de pad, por su fila
                nota.canal === null
                  ? nota.fila
                  : 15 *
                    (1 -
                      (nota.tono - TONO_INSTRUMENTO.minimo) /
                        (TONO_INSTRUMENTO.maximo - TONO_INSTRUMENTO.minimo))
              }
              width={Math.max(0.6, Math.min(nota.duracion, patron.largo - nota.inicio))}
              height={0.85}
              fill={color}
              opacity={0.35 + (nota.velocidad / 127) * 0.65}
            />
          ))}
          <rect x={0} y={0} width={0.15} height={16} fill="black" opacity={0.35} />
        </pattern>
      </defs>
      <rect x={0} y={0} width={clip.largo} height={16} fill={`url(#${id})`} />
    </svg>
  );
};

/**
 * Playlist como la de FL Studio: a la izquierda los patrones; se elige uno y se pinta en
 * las pistas sobre la regla de compases. Barra de herramientas (dibujar, seleccionar,
 * cortar, borrar, silenciar), pistas con mute y solo, y pantalla completa (L).
 */
export const Playlist = ({ escritorio = false }: { escritorio?: boolean }) => {
  const proyecto = useStore($proyecto);
  const inicio = useStore($inicioCancion);
  const exportando = useStore($exportando);
  const resampleo = useStore($resampleo);
  const solos = useStore($solosPistas);
  const hayCopiados = useStore($hayClipsCopiados);
  const [pincel, setPincel] = useState<string | null>(null);
  const [herramienta, setHerramienta] = useState<Herramienta>('dibujar');
  const [seleccion, setSeleccion] = useState<ReadonlySet<string>>(new Set());
  const [rectangulo, setRectangulo] = useState<Rectangulo | null>(null);
  const [corte, setCorte] = useState<{ pista: number; paso: number } | null>(null);
  const [zoom, setZoom] = useState<number>(ZOOM.porDefecto);
  const [altoPista, setAltoPista] = useState<number>(ALTO_PISTA.porDefecto);
  const [iman, setIman] = useState<Iman>('compas');
  const [completa, setCompleta] = useState(false);
  // En el escritorio la playlist es el fondo: ocupa todo y no tiene pantalla completa propia
  const lleno = completa || escritorio;
  const [seguir, setSeguir] = useState(true);
  const [renombrando, setRenombrando] = useState<number | null>(null);
  const marco = useRef<HTMLDivElement>(null);
  const desplazable = useRef<HTMLDivElement>(null);
  const arrastre = useRef<Arrastre | null>(null);
  const enCancion = proyecto?.secuenciador.modo === 'cancion';
  const posicion = usePosicion(enCancion, true);
  const listo = proyecto !== null;
  const sonando = useStore($sonando);
  const grabandoNotas = useStore($grabando);
  const metronomo = useStore($metronomo);

  // ⌘/Ctrl + rueda: zoom horizontal (sin que se mueva la página)
  useEffect(() => {
    const caja = desplazable.current;
    if (caja === null) return;
    const alRodar = (evento: WheelEvent): void => {
      if (!evento.metaKey && !evento.ctrlKey) return;
      evento.preventDefault();
      setZoom((actual) =>
        Math.min(
          ZOOM.maximo,
          Math.max(ZOOM.minimo, actual * (evento.deltaY < 0 ? 1.15 : 1 / 1.15)),
        ),
      );
    };
    caja.addEventListener('wheel', alRodar, { passive: false });
    return () => caja.removeEventListener('wheel', alRodar);
  }, [listo, completa]);

  // Pantalla completa: L la abre y la cierra, Esc la cierra
  useEffect(() => {
    if (escritorio) return;
    const alPulsar = (evento: globalThis.KeyboardEvent): void => {
      // En el estudio, las teclas son de la ventana con teclado propio que esté delante
      if (!tecladoDe(null)) return;
      if (esCampoDeTexto(evento.target)) return;
      if (evento.key === 'Escape' && completa) {
        evento.preventDefault();
        setCompleta(false);
      } else if (evento.code === 'KeyL' && !evento.metaKey && !evento.ctrlKey && !evento.altKey) {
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
  }, [completa, escritorio]);

  const totalActual = proyecto === null ? 0 : largoCancion(proyecto.secuenciador);
  const enBucle = posicion === null || totalActual === 0 ? null : posicion % totalActual;

  // Seguir al cabezal: si se sale de lo que se ve, la vista salta con él
  useEffect(() => {
    const caja = desplazable.current;
    if (!seguir || caja === null || enBucle === null) return;
    const x = enBucle * zoom;
    const visible = caja.clientWidth - ANCHO_ETIQUETA;
    if (x < caja.scrollLeft || x > caja.scrollLeft + visible - 24)
      caja.scrollLeft = Math.max(0, x - 24);
  }, [enBucle, seguir, zoom]);

  if (proyecto === null) return null;
  const config = proyecto.secuenciador;
  const patrones = [...config.patrones].sort(
    (a, b) => a.banco - b.banco || a.nombre.localeCompare(b.nombre, 'es', { numeric: true }),
  );
  const patronDe = (id: string): Patron | undefined => config.patrones.find((p) => p.id === id);
  const pincelValido = pincel !== null && patronDe(pincel) !== undefined ? pincel : null;
  const total = totalActual;
  const pasosCompas = PASOS_POR_PULSO * proyecto.tempo.pulsosPorCompas;
  const segundosPaso = 60 / bpmDe(proyecto) / PASOS_POR_PULSO;
  const compases = Math.max(COMPASES_MINIMOS, Math.ceil(total / pasosCompas) + COMPASES_DE_SOBRA);
  const pasosVisibles = Math.min(PASOS_PLAYLIST, compases * pasosCompas);
  const ancho = pasosVisibles * zoom;
  const anchoCompas = pasosCompas * zoom;
  // Con poco zoom, el número de compás solo cada tantos compases
  const cadaEtiqueta = anchoCompas >= 28 ? 1 : anchoCompas >= 14 ? 2 : anchoCompas >= 7 ? 4 : 8;
  const grabando = resampleo.tipo === 'grabando' || resampleo.tipo === 'armado';
  // Posición del cabezal (o del marcador, parado): compás.pulso y minutos
  const pasoMostrado = enBucle ?? inicio;
  const textoPosicion = `${Math.floor(pasoMostrado / pasosCompas) + 1}.${
    Math.floor((pasoMostrado % pasosCompas) / PASOS_POR_PULSO) + 1
  } · ${duracionTexto(pasoMostrado * segundosPaso)}`;
  const elegidos = new Set([...seleccion].filter((id) => config.clips.some((c) => c.id === id)));
  const unElegido = elegidos.size === 1 ? [...elegidos][0] : undefined;

  const unidad = (sinIman: boolean): number =>
    sinIman ? 1 : iman === 'compas' ? pasosCompas : iman === 'pulso' ? PASOS_POR_PULSO : 1;

  const posicionDe = (evento: {
    currentTarget: HTMLDivElement;
    clientX: number;
    clientY: number;
  }) => {
    const caja = evento.currentTarget.getBoundingClientRect();
    return {
      paso: Math.max(0, (evento.clientX - caja.left) / zoom),
      pista: Math.min(
        PISTAS_PLAYLIST - 1,
        Math.max(0, Math.floor((evento.clientY - caja.top) / altoPista)),
      ),
      x: evento.clientX - caja.left,
    };
  };

  /** El clip de arriba en ese sitio (el último pintado), si hay. */
  const clipEn = (pista: number, paso: number): Clip | undefined =>
    [...config.clips]
      .reverse()
      .find((c) => c.pista === pista && paso >= c.inicio && paso < c.inicio + c.largo);

  const enBorde = (clip: Clip, x: number): boolean =>
    x >= (clip.inicio + clip.largo) * zoom - BORDE_PX;

  /**
   * Doble clic en un clip (escritorio): abre su patrón. Si tiene notas con otro tono es
   * melódico y va al piano roll (con el pad que más notas tiene); si no, al Channel Rack.
   */
  const abrirClipEnVentana = (id: string): void => {
    const patron = patronDe(id);
    if (patron === undefined) return;
    abrirPatron(id);
    if (!patron.notas.some((nota) => nota.tono !== 0 || nota.canal !== null)) {
      abrirVentana('canales');
      return;
    }
    const cuentas = new Map<number | string, number>();
    for (const nota of patron.notas) {
      const clave = nota.canal ?? nota.fila;
      cuentas.set(clave, (cuentas.get(clave) ?? 0) + 1);
    }
    const fila = [...cuentas].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
    if (typeof fila === 'string') elegirInstrumento(fila);
    else {
      elegirInstrumento(null);
      $padElegido.set({ banco: patron.banco, indice: fila });
    }
    abrirVentana('pianoRoll');
  };

  const elegirPincel = (id: string): void => {
    setPincel(id);
    abrirPatron(id);
  };

  /** Empieza a mover unos clips desde donde se ha pulsado. */
  const empezarAMover = (ids: readonly string[], paso: number, pista: number): void => {
    const originales = new Map<string, { inicio: number; pista: number }>();
    for (const clip of $proyecto.get()?.secuenciador.clips ?? [])
      if (ids.includes(clip.id))
        originales.set(clip.id, { inicio: clip.inicio, pista: clip.pista });
    arrastre.current = { tipo: 'mover', pasoInicial: paso, pistaInicial: pista, originales };
  };

  const alPulsar = (evento: EventoPuntero<HTMLDivElement>): void => {
    marco.current?.focus({ preventScroll: true });
    const { paso, pista, x } = posicionDe(evento);
    const clip = clipEn(pista, paso);
    evento.currentTarget.setPointerCapture(evento.pointerId);
    agruparHistorial(true);
    const u = unidad(evento.altKey);
    // Clic derecho: borra con cualquier herramienta (y arrastrando, sigue borrando)
    if (evento.button === 2 || (evento.button === 0 && herramienta === 'borrar')) {
      arrastre.current = { tipo: 'borrar' };
      if (clip !== undefined) borrarClips(new Set([clip.id]));
      return;
    }
    if (evento.button !== 0) return;

    if (herramienta === 'silenciar') {
      const hechos = new Set<string>();
      arrastre.current = { tipo: 'silenciar', hechos };
      if (clip !== undefined) {
        alternarSilencioClips(new Set([clip.id]));
        hechos.add(clip.id);
      }
      return;
    }
    if (herramienta === 'cortar') {
      if (clip !== undefined) cortarClip(clip.id, Math.round(paso / u) * u);
      return;
    }
    if (clip !== undefined) {
      if (pincel !== clip.patron) elegirPincel(clip.patron);
      if (enBorde(clip, x)) {
        arrastre.current = { tipo: 'alargar', id: clip.id, inicio: clip.inicio };
        return;
      }
      // Se mueve lo elegido si el clip está elegido; si no, solo el clip
      const estaElegido = elegidos.has(clip.id);
      let ids = estaElegido ? [...elegidos] : [clip.id];
      if (!estaElegido)
        setSeleccion(
          herramienta === 'seleccionar'
            ? new Set(evento.shiftKey ? [...elegidos, clip.id] : [clip.id])
            : new Set(),
        );
      // ⇧ + arrastrar (con Dibujar, o sobre lo elegido): copia y mueve las copias
      if (evento.shiftKey && (herramienta === 'dibujar' || estaElegido)) {
        const actuales = $proyecto.get()?.secuenciador.clips ?? [];
        ids = ids.flatMap((id) => {
          const original = actuales.find((c) => c.id === id);
          const copia =
            original === undefined ? null : copiarClip(id, original.pista, original.inicio);
          return copia === null ? [] : [copia];
        });
        if (estaElegido) setSeleccion(new Set(ids));
      }
      empezarAMover(ids, paso, pista);
      return;
    }
    if (herramienta === 'seleccionar') {
      const base = evento.shiftKey ? new Set(elegidos) : new Set<string>();
      setSeleccion(base);
      arrastre.current = { tipo: 'rectangulo', paso, pista, base };
      setRectangulo({ desde: paso, hasta: paso, pistaDesde: pista, pistaHasta: pista });
      return;
    }
    setSeleccion(new Set());
    if (pincelValido === null) {
      mostrarMensaje('Elige a la izquierda el patrón que quieres pintar');
      return;
    }
    const colocado = Math.floor(paso / u) * u;
    const id = anadirClip(pincelValido, pista, colocado);
    if (id !== null)
      arrastre.current = {
        tipo: 'mover',
        pasoInicial: paso,
        pistaInicial: pista,
        originales: new Map([[id, { inicio: colocado, pista }]]),
      };
  };

  const alMover = (evento: EventoPuntero<HTMLDivElement>): void => {
    const actual = arrastre.current;
    const { paso, pista, x } = posicionDe(evento);
    const u = unidad(evento.altKey);
    if (actual === null) {
      const clip = clipEn(pista, paso);
      // Con Cortar, una línea enseña dónde cae el corte
      if (herramienta === 'cortar')
        setCorte(clip === undefined ? null : { pista, paso: Math.round(paso / u) * u });
      evento.currentTarget.style.cursor =
        herramienta === 'cortar'
          ? 'col-resize'
          : herramienta === 'borrar' || herramienta === 'silenciar'
            ? 'pointer'
            : clip !== undefined && enBorde(clip, x)
              ? 'ew-resize'
              : clip !== undefined
                ? 'grab'
                : herramienta === 'seleccionar'
                  ? 'default'
                  : 'crosshair';
      return;
    }
    if (actual.tipo === 'borrar') {
      const clip = clipEn(pista, paso);
      if (clip !== undefined) borrarClips(new Set([clip.id]));
    } else if (actual.tipo === 'silenciar') {
      const clip = clipEn(pista, paso);
      if (clip !== undefined && !actual.hechos.has(clip.id)) {
        actual.hechos.add(clip.id);
        alternarSilencioClips(new Set([clip.id]));
      }
    } else if (actual.tipo === 'mover') {
      const datos = [...actual.originales.values()];
      if (datos.length === 0) return;
      const minimoInicio = Math.min(...datos.map((d) => d.inicio));
      const minimaPista = Math.min(...datos.map((d) => d.pista));
      const maximaPista = Math.max(...datos.map((d) => d.pista));
      const pasos = Math.max(-minimoInicio, Math.round((paso - actual.pasoInicial) / u) * u);
      const pistas = Math.min(
        PISTAS_PLAYLIST - 1 - maximaPista,
        Math.max(-minimaPista, pista - actual.pistaInicial),
      );
      cambiarClips(
        new Map(
          [...actual.originales].map(([id, original]) => [
            id,
            { inicio: original.inicio + pasos, pista: original.pista + pistas },
          ]),
        ),
      );
    } else if (actual.tipo === 'alargar') {
      const fin = Math.max(actual.inicio + u, Math.round(paso / u) * u);
      cambiarClip(actual.id, { largo: fin - actual.inicio });
    } else {
      setRectangulo({
        desde: Math.min(actual.paso, paso),
        hasta: Math.max(actual.paso, paso),
        pistaDesde: Math.min(actual.pista, pista),
        pistaHasta: Math.max(actual.pista, pista),
      });
    }
  };

  const alSoltar = (): void => {
    const actual = arrastre.current;
    if (actual?.tipo === 'rectangulo' && rectangulo !== null) {
      const dentro = config.clips.filter(
        (c) =>
          c.pista >= rectangulo.pistaDesde &&
          c.pista <= rectangulo.pistaHasta &&
          c.inicio < rectangulo.hasta &&
          c.inicio + c.largo > rectangulo.desde,
      );
      setSeleccion(new Set([...actual.base, ...dentro.map((c) => c.id)]));
    }
    setRectangulo(null);
    if (actual !== null) agruparHistorial(false);
    arrastre.current = null;
  };

  const borrarElegidos = (): void => {
    borrarClips(elegidos);
    setSeleccion(new Set());
  };

  const alTeclado = (evento: EventoTeclado<HTMLDivElement>): void => {
    if (esCampoDeTexto(evento.target)) return;
    const mando = evento.metaKey || evento.ctrlKey;
    const tecla = evento.key.toLowerCase();
    if ((evento.key === 'Delete' || evento.key === 'Backspace') && elegidos.size > 0) {
      evento.preventDefault();
      borrarElegidos();
    } else if (mando && tecla === 'a') {
      evento.preventDefault();
      setSeleccion(new Set(config.clips.map((c) => c.id)));
    } else if (mando && tecla === 'c' && elegidos.size > 0) {
      evento.preventDefault();
      copiarClips(elegidos);
    } else if (mando && tecla === 'x' && elegidos.size > 0) {
      evento.preventDefault();
      copiarClips(elegidos);
      borrarElegidos();
    } else if (mando && tecla === 'v') {
      evento.preventDefault();
      setSeleccion(new Set(pegarClips(inicio)));
    } else if (mando && tecla === 'd' && elegidos.size > 0) {
      evento.preventDefault();
      setSeleccion(new Set(duplicarClips(elegidos)));
    } else if (evento.key === 'Escape' && elegidos.size > 0 && !completa) {
      setSeleccion(new Set());
    }
  };

  const alPulsarRegla = (evento: EventoPuntero<HTMLDivElement>): void => {
    const caja = evento.currentTarget.getBoundingClientRect();
    const paso = (evento.clientX - caja.left) / zoom;
    const u = unidad(evento.altKey);
    empezarCancionEn(Math.floor(paso / u) * u);
  };

  const fondoRejilla = {
    backgroundImage: [
      'linear-gradient(to right, rgba(255,255,255,0.16) 1px, transparent 1px)',
      'linear-gradient(to right, rgba(255,255,255,0.05) 1px, transparent 1px)',
      'linear-gradient(to bottom, rgba(255,255,255,0.08) 1px, transparent 1px)',
    ].join(','),
    backgroundSize: `${anchoCompas}px 100%, ${PASOS_POR_PULSO * zoom}px 100%, 100% ${altoPista}px`,
  };

  return (
    <section
      aria-labelledby="titulo-playlist"
      className={
        escritorio
          ? 'flex h-full flex-col gap-2 rounded-xl border border-borde bg-panel p-3'
          : completa
            ? 'fixed inset-0 z-50 flex flex-col gap-3 bg-fondo p-4'
            : `${clasePanel} flex flex-col gap-3 !space-y-0`
      }
    >
      {!escritorio && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h2 id="titulo-playlist" className="text-lg font-semibold">
            Playlist
          </h2>
          <div role="radiogroup" aria-label="Qué suena con el Play" className="flex">
            {(
              [
                ['patron', 'Patrón', 'Suenan los patrones activos de cada grupo, en bucle'],
                ['cancion', 'Canción', 'Suena la playlist de principio a fin'],
              ] as const
            ).map(([modo, texto, ayuda], indice) => (
              <button
                key={modo}
                type="button"
                role="radio"
                aria-checked={config.modo === modo}
                title={ayuda}
                onClick={() => cambiarModo(modo)}
                className={`${claseBoton} !px-3 !py-1 !text-sm ${indice === 0 ? '!rounded-r-none' : '-ml-px !rounded-l-none'} ${config.modo === modo ? claseActivo : ''}`}
              >
                {texto}
              </button>
            ))}
          </div>
          {/* Transporte de la playlist: su Play siempre toca la canción */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={alternarPlayCancion}
              aria-pressed={sonando}
              title="Toca la canción desde el marcador ▼ (pasa a modo canción). Espacio: play / stop"
              className={`${claseBoton} min-w-24 !py-1 ${sonando ? claseActivo : ''}`}
            >
              {sonando ? '■ Stop' : '▶ Play'}
            </button>
            <button
              type="button"
              onClick={pulsarGrabar}
              aria-pressed={grabandoNotas}
              title="Graba lo que toques en el patrón que suena en cada grupo"
              className={`${claseBoton} !py-1 ${grabandoNotas ? '!border-red-500 !bg-red-950 text-red-200' : ''}`}
            >
              ●
            </button>
            <button
              type="button"
              onClick={() => $metronomo.set(!metronomo)}
              aria-pressed={metronomo}
              title="Metrónomo"
              className={`${claseBoton} !py-1 ${metronomo ? claseActivo : ''}`}
            >
              ♩ Clic
            </button>
            <span
              className="min-w-24 rounded-md border border-borde-fuerte bg-fondo px-2 py-1 text-center font-mono text-sm"
              title="Compás · pulso · tiempo"
            >
              {textoPosicion}
            </span>
          </div>
          <BarraProyecto incrustada />
          <span className="ml-auto flex gap-2">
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
                disabled={grabando}
                onClick={() => void exportarAudio()}
                title={
                  enCancion
                    ? 'Graba la playlist (desde el marcador) con los efectos. Tarda lo que dura'
                    : 'Graba una vuelta de los patrones activos con los efectos. Tarda lo que dura'
                }
              >
                ⤓ Exportar {enCancion ? 'canción' : 'patrones'} a audio
              </button>
            )}
            <button
              type="button"
              className={`${clasePequeno} ${completa ? '!border-acento' : ''}`}
              onClick={() => setCompleta(!completa)}
              aria-pressed={completa}
              title={completa ? 'Esc · Volver a la página' : 'L · Pantalla completa'}
            >
              {completa ? '✕ Cerrar' : '⛶ Pantalla completa'}
            </button>
          </span>
        </div>
      )}

      {/* Barra de herramientas, como la de la playlist de FL */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs">
        <div role="radiogroup" aria-label="Herramienta" className="flex">
          {HERRAMIENTAS.map((h, indice) => (
            <button
              key={h.id}
              type="button"
              role="radio"
              aria-checked={herramienta === h.id}
              title={h.ayuda}
              onClick={() => {
                setHerramienta(h.id);
                setCorte(null);
              }}
              className={`${clasePequeno} ${indice === 0 ? '!rounded-r-none' : indice === HERRAMIENTAS.length - 1 ? '-ml-px !rounded-l-none' : '-ml-px !rounded-none'} ${herramienta === h.id ? claseActivo : ''}`}
            >
              <span aria-hidden="true">{h.icono}</span> {h.texto}
            </button>
          ))}
        </div>
        <span className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            className={clasePequeno}
            disabled={elegidos.size === 0}
            onClick={() => copiarClips(elegidos)}
            title="⌘C"
          >
            Copiar
          </button>
          <button
            type="button"
            className={clasePequeno}
            disabled={!hayCopiados}
            onClick={() => setSeleccion(new Set(pegarClips(inicio)))}
            title="⌘V · Pega en el marcador de la regla"
          >
            Pegar
          </button>
          <button
            type="button"
            className={clasePequeno}
            disabled={elegidos.size === 0}
            onClick={() => setSeleccion(new Set(duplicarClips(elegidos)))}
            title="⌘D · Copia lo elegido justo detrás"
          >
            Duplicar
          </button>
          <button
            type="button"
            className={clasePequeno}
            disabled={elegidos.size === 0}
            onClick={() => alternarSilencioClips(elegidos)}
          >
            Silenciar
          </button>
          <button
            type="button"
            className={clasePequeno}
            disabled={elegidos.size === 0}
            onClick={borrarElegidos}
            title="Supr"
          >
            Borrar
          </button>
          <button
            type="button"
            className={clasePequeno}
            disabled={unElegido === undefined}
            onClick={() => {
              if (unElegido !== undefined) hacerUnico(unElegido);
            }}
            title="El clip pasa a usar una copia de su patrón, para cambiarlo sin tocar los demás"
          >
            Hacer único
          </button>
          {elegidos.size > 0 && (
            <span className="text-texto-suave">
              {elegidos.size} {elegidos.size === 1 ? 'elegido' : 'elegidos'}
            </span>
          )}
        </span>
        <label className="flex items-center gap-1">
          <span className="text-texto-suave">Imán</span>
          <select
            className={claseSelect}
            value={iman}
            onChange={(evento) =>
              setIman(IMANES.find((i) => i === evento.target.value) ?? 'compas')
            }
          >
            {IMANES.map((i) => (
              <option key={i} value={i}>
                {TEXTO_IMAN[i]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1">
          <span className="text-texto-suave">Zoom</span>
          <input
            type="range"
            min={ZOOM.minimo}
            max={ZOOM.maximo}
            step={0.25}
            value={zoom}
            onChange={(evento) => setZoom(Number(evento.target.value))}
            className="w-24 accent-[var(--color-acento)]"
          />
        </label>
        <label className="flex items-center gap-1">
          <span className="text-texto-suave">Alto</span>
          <input
            type="range"
            min={ALTO_PISTA.minimo}
            max={ALTO_PISTA.maximo}
            step={2}
            value={altoPista}
            onChange={(evento) => setAltoPista(Number(evento.target.value))}
            className="w-20 accent-[var(--color-acento)]"
          />
        </label>
        <label className="flex items-center gap-1">
          <input
            type="checkbox"
            checked={seguir}
            onChange={(evento) => setSeguir(evento.target.checked)}
          />
          Seguir el cabezal
        </label>
        <span className="text-texto-suave">
          {total > 0
            ? `${Math.round((total / pasosCompas) * 10) / 10} compases · ${duracionTexto(total * segundosPaso)}`
            : 'Vacía'}
          {inicio > 0 && ` · suena desde el compás ${Math.floor(inicio / pasosCompas) + 1}`}
        </span>
        {config.clips.length > 0 && (
          <button
            type="button"
            className={`${clasePequeno} ml-auto`}
            onClick={() => {
              if (window.confirm('¿Quitar todos los clips de la playlist? Los patrones se quedan.'))
                vaciarPlaylist();
            }}
          >
            Vaciar playlist
          </button>
        )}
      </div>

      <div className={`flex gap-2 ${lleno ? 'min-h-0 flex-1' : ''}`}>
        {/* Patrones, como el selector de la playlist de FL */}
        <div
          className={`flex w-36 shrink-0 flex-col gap-1 overflow-y-auto pr-1 ${lleno ? '' : 'max-h-[30rem]'}`}
        >
          {patrones.length === 0 && (
            <p className="text-xs text-texto-suave">
              Crea patrones en el Channel Rack y aparecerán aquí para pintarlos.
            </p>
          )}
          {patrones.map((patron) => {
            const color = colorDe(patron.banco);
            const elegido = pincelValido === patron.id;
            return (
              <button
                key={patron.id}
                type="button"
                onClick={() => elegirPincel(patron.id)}
                title={`Grupo ${BANCOS[patron.banco] ?? ''} · ${patron.largo} pasos. Clic: pintarlo en la playlist y abrirlo en el rack`}
                className={`flex items-center gap-2 rounded-md border px-2 py-1 text-left text-xs ${
                  elegido ? `${color.borde} bg-superficie-alta` : 'border-borde bg-superficie'
                }`}
              >
                <span className={`h-3 w-3 shrink-0 rounded-sm ${color.fondo}`} />
                <span className="truncate font-medium">{patron.nombre}</span>
                <span className="ml-auto font-mono text-[10px] text-texto-suave">
                  {Math.round((patron.largo / pasosCompas) * 10) / 10}c
                </span>
              </button>
            );
          })}
        </div>

        <div
          ref={marco}
          tabIndex={0}
          onKeyDown={alTeclado}
          aria-label="Pistas de la playlist. Supr borra lo elegido; ⌘A, ⌘C, ⌘X, ⌘V y ⌘D"
          className="min-w-0 flex-1 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-acento"
        >
          <div
            ref={desplazable}
            className={`relative overflow-auto rounded-md border border-borde-fuerte bg-fondo ${lleno ? 'h-full' : 'max-h-[30rem]'}`}
          >
            <div className="relative" style={{ width: ANCHO_ETIQUETA + ancho }}>
              {/* Regla de compases: clic para elegir desde dónde suena */}
              <div className="sticky top-0 z-20 flex" style={{ height: ALTO_REGLA }}>
                <div
                  className="sticky left-0 z-30 shrink-0 border-r border-b border-borde-fuerte bg-panel"
                  style={{ width: ANCHO_ETIQUETA }}
                />
                <div
                  className="relative cursor-pointer border-b border-borde-fuerte bg-panel"
                  style={{ width: ancho }}
                  onPointerDown={alPulsarRegla}
                  title="Clic: la canción suena desde aquí (y ahí se pega con ⌘V)"
                >
                  {Array.from({ length: compases }, (_, compas) =>
                    compas % cadaEtiqueta === 0 ? (
                      <span
                        key={compas}
                        className="absolute top-0.5 border-l border-borde-fuerte pl-1 font-mono text-[10px] text-texto-suave"
                        style={{ left: compas * anchoCompas }}
                      >
                        {compas + 1}
                      </span>
                    ) : null,
                  )}
                  <span
                    className="absolute bottom-0 h-0 w-0 -translate-x-1/2 border-x-[6px] border-t-[8px] border-x-transparent border-t-acento-claro"
                    style={{ left: inicio * zoom }}
                    aria-label="Inicio de la canción"
                  />
                </div>
              </div>

              <div className="flex">
                {/* Cabecera de cada pista: silencio, solo y nombre */}
                <div
                  className="sticky left-0 z-10 shrink-0 border-r border-borde-fuerte bg-panel"
                  style={{ width: ANCHO_ETIQUETA }}
                >
                  {config.pistas.map((pista, indice) => {
                    const conSolo = solos.has(indice);
                    return (
                      <div
                        key={indice}
                        className="flex items-center gap-1 border-b border-borde px-1.5 text-[11px]"
                        style={{ height: altoPista }}
                      >
                        <button
                          type="button"
                          onClick={() => alternarSilencioPista(indice)}
                          aria-pressed={!pista.silenciada}
                          aria-label={`${pista.silenciada ? 'Activar' : 'Silenciar'} ${pista.nombre}`}
                          className={`h-3.5 w-3.5 shrink-0 rounded-full border ${pista.silenciada ? 'border-borde-fuerte bg-fondo' : 'border-acento bg-acento'}`}
                        />
                        <button
                          type="button"
                          onClick={(evento) =>
                            alternarSoloPista(indice, !(evento.metaKey || evento.ctrlKey))
                          }
                          aria-pressed={conSolo}
                          aria-label={`Solo de ${pista.nombre}`}
                          title="Solo: en la canción solo suenan las pistas con solo. ⌘ + clic suma varias"
                          className={`h-4 w-4 shrink-0 rounded-sm border font-mono text-[9px] leading-none ${
                            conSolo
                              ? 'border-amber-400 bg-amber-400 text-fondo'
                              : 'border-borde-fuerte text-texto-suave hover:text-texto'
                          }`}
                        >
                          S
                        </button>
                        {renombrando === indice ? (
                          <input
                            autoFocus
                            defaultValue={pista.nombre}
                            maxLength={30}
                            aria-label="Nombre de la pista"
                            className="min-w-0 flex-1 rounded-sm border border-acento bg-fondo px-1 text-[11px]"
                            onBlur={(evento) => {
                              renombrarPista(indice, evento.target.value);
                              setRenombrando(null);
                            }}
                            onKeyDown={(evento) => {
                              evento.stopPropagation();
                              if (evento.key === 'Enter') evento.currentTarget.blur();
                              if (evento.key === 'Escape') setRenombrando(null);
                            }}
                          />
                        ) : (
                          <button
                            type="button"
                            className={`min-w-0 flex-1 truncate text-left ${pista.silenciada ? 'text-texto-suave line-through' : ''}`}
                            onDoubleClick={() => setRenombrando(indice)}
                            title="Doble clic: renombrar"
                          >
                            {pista.nombre}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div
                  className="relative touch-none select-none"
                  style={{ width: ancho, height: PISTAS_PLAYLIST * altoPista, ...fondoRejilla }}
                  onPointerDown={alPulsar}
                  onPointerMove={alMover}
                  onPointerUp={alSoltar}
                  onPointerCancel={alSoltar}
                  onPointerLeave={() => setCorte(null)}
                  onContextMenu={(evento) => evento.preventDefault()}
                  onDoubleClick={(evento) => {
                    const { paso, pista } = posicionDe(evento);
                    const clip = clipEn(pista, paso);
                    if (escritorio && clip !== undefined) abrirClipEnVentana(clip.patron);
                  }}
                >
                  {/* Pistas apagadas (silenciadas, o sin solo cuando hay solos) */}
                  {config.pistas.map((pista, indice) =>
                    pista.silenciada || (solos.size > 0 && !solos.has(indice)) ? (
                      <div
                        key={indice}
                        className="pointer-events-none absolute inset-x-0 z-[5] bg-black/45"
                        style={{ top: indice * altoPista, height: altoPista }}
                      />
                    ) : null,
                  )}
                  {config.clips.map((clip) => {
                    const patron = patronDe(clip.patron);
                    if (patron === undefined) return null;
                    const color = colorDe(patron.banco);
                    const elegido = elegidos.has(clip.id);
                    return (
                      <div
                        key={clip.id}
                        className={`pointer-events-none absolute overflow-hidden rounded-sm border ${color.fondo} ${
                          elegido
                            ? 'border-white ring-2 ring-white/70'
                            : pincelValido === clip.patron
                              ? color.borde
                              : 'border-black/40'
                        } ${clip.silenciado ? 'opacity-35 grayscale' : ''}`}
                        style={{
                          left: clip.inicio * zoom,
                          top: clip.pista * altoPista + 1,
                          width: Math.max(3, clip.largo * zoom),
                          height: altoPista - 2,
                        }}
                      >
                        <span className="absolute top-0 left-1 truncate text-[10px] leading-tight font-semibold text-white drop-shadow">
                          {clip.silenciado && '🔇 '}
                          {patron.nombre}
                        </span>
                        <VistaClip clip={clip} patron={patron} />
                        <span className="absolute inset-y-0 right-0 w-1 bg-white/25" />
                      </div>
                    );
                  })}
                  {rectangulo !== null && (
                    <div
                      className="pointer-events-none absolute z-20 border border-acento-claro bg-acento/15"
                      style={{
                        left: rectangulo.desde * zoom,
                        width: (rectangulo.hasta - rectangulo.desde) * zoom,
                        top: rectangulo.pistaDesde * altoPista,
                        height: (rectangulo.pistaHasta - rectangulo.pistaDesde + 1) * altoPista,
                      }}
                    />
                  )}
                  {corte !== null && (
                    <div
                      className="pointer-events-none absolute z-20 w-0.5 bg-white"
                      style={{
                        left: corte.paso * zoom,
                        top: corte.pista * altoPista,
                        height: altoPista,
                      }}
                    />
                  )}
                  {enBucle !== null && (
                    <div
                      className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-acento-claro"
                      style={{ left: enBucle * zoom }}
                    />
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {!completa && (
        <p className="text-xs text-texto-suave">
          Clic derecho (o arrastrar con él): borrar con cualquier herramienta · ⇧ + arrastrar:
          copiar · Alt: sin imán · ⌘ + rueda: zoom · clic en la regla: desde dónde suena y dónde
          pega ⌘V · Supr, ⌘A, ⌘C, ⌘X, ⌘D ·{' '}
          {escritorio ? 'doble clic en un clip: abrir su patrón' : 'L: pantalla completa'} · ⌘Z
          deshace
        </p>
      )}
    </section>
  );
};
