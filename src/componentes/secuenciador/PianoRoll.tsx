import { useStore } from '@nanostores/react';
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent as EventoRaton,
  type PointerEvent as EventoPuntero,
} from 'react';
import { GeneradorNotas } from '@/componentes/secuenciador/GeneradorNotas';
import { claseBoton, clasePanel } from '@/componentes/ui/clases';
import {
  OPCIONES_ACORDE,
  ajustarAEscala,
  enEscala,
  notasAcorde,
  textoTonalidad,
} from '@/lib/musica/teoria';
import { NOTA_BASE_INSTRUMENTO } from '@/lib/instrumentos/formato';
import { nombrePad } from '@/lib/pads/formato';
import { esTeclaNegra, nombreNota } from '@/lib/pads/midi';
import {
  DURACION_MINIMA,
  PASOS_POR_PULSO,
  REJILLAS_CUANTIZACION,
  PARAMETROS_NOTA,
  VELOCIDAD_POR_DEFECTO,
  crearNota,
  datosDeFila,
  esDeFila,
  fraccionParametro,
  limitesTono,
  parametroDeFraccion,
  patronActivo,
  textoParametro,
  type IdParametroNota,
  type Fila,
  type IdRejilla,
  type Nota,
} from '@/lib/secuenciador/formato';
import { $padElegido, muestraVigente, pulsarPad, soltarPad } from '@/stores/pads';
import { SelectorOctava } from '@/componentes/instrumentos/SelectorOctava';
import { TECLAS_OCTAVA, TECLAS_PIANO } from '@/lib/instrumentos/tecladoPc';
import {
  $instrumentoElegido,
  $notasEnDirecto,
  elegirInstrumento,
  soltarEnDirecto,
  tecladoPianoActivo,
  tocarEnDirecto,
} from '@/stores/instrumentos';
import { $proyecto } from '@/stores/sampler';
import {
  $sonando,
  anadirNotas,
  borrarNotas,
  cambiarNota,
  cambiarVariasNotas,
  cuantizarPatron,
  posicionEnPatron,
} from '@/stores/secuenciador';
import { $altoBarra, tecladoDe } from '@/stores/ventanas';

const clasePequeno = `${claseBoton} !px-2 !py-1 !text-xs`;
const claseSelect = 'rounded-md border border-borde-fuerte bg-fondo px-2 py-1 text-xs';
const ANCHO_TECLAS = 64;
/** Las filas del piano roll, de la nota más aguda a la más grave. */
const tonosDe = (limites: { minimo: number; maximo: number }): number[] =>
  Array.from({ length: limites.maximo - limites.minimo + 1 }, (_, i) => limites.maximo - i);
/** Zoom horizontal: 1 = el patrón entero cabe en el ancho; más, se acerca. */
const ZOOM_H = { minimo: 1, maximo: 8 } as const;
/** Alto de cada fila (zoom vertical), en píxeles. */
const ALTO_FILA = { minimo: 12, maximo: 36, porDefecto: 18 } as const;
const ALTO_REGLA = 18;
/** Ancho mínimo de un paso, en píxeles, aunque el patrón no quepa. */
const PASO_MINIMO_PX = 10;
/** Zona del borde derecho de una nota que sirve para alargarla, en píxeles. */
const BORDE_PX = 6;
const FUENTE_AUDICION = 'secuenciador-piano-roll';
/** Alto del carril de parámetros, en píxeles: se cambia arrastrando su barra de arriba. */
const ALTO_CARRIL = { minimo: 60, maximo: 420, porDefecto: 140 } as const;
const CLAVE_ALTO_CARRIL = 'diggin.altoCarrilPianoRoll';
/** Margen dentro del carril para que la cabeza y el número del máximo no se corten. */
const MARGEN_CARRIL = { arriba: 24, abajo: 8 } as const;

const altoCarrilGuardado = (): number => {
  const valor = Number(globalThis.localStorage?.getItem(CLAVE_ALTO_CARRIL));
  return Number.isFinite(valor) && valor >= ALTO_CARRIL.minimo && valor <= ALTO_CARRIL.maximo
    ? valor
    : ALTO_CARRIL.porDefecto;
};

/** Valor corto encima de cada barra del carril. */
const valorCorto = (parametro: IdParametroNota, valor: number): string => {
  switch (parametro) {
    case 'probabilidad':
      return `${Math.round(valor)}%`;
    case 'ratchet':
      return `×${Math.round(valor)}`;
    case 'paneo':
      return Math.abs(valor) < 0.01
        ? 'C'
        : `${valor < 0 ? 'I' : 'D'}${Math.round(Math.abs(valor) * 100)}`;
    case 'brillo':
      return `${Math.round(valor * 100)}%`;
    default:
      return String(Math.round(valor));
  }
};

const HERRAMIENTAS = OPCIONES_ACORDE;

type Arrastre =
  | {
      tipo: 'mover';
      x: number;
      y: number;
      principal: Nota;
      originales: ReadonlyMap<string, Nota>;
    }
  | { tipo: 'alargar'; x: number; originales: ReadonlyMap<string, Nota>; principal: Nota }
  | null;

/** Vista previa mientras se arrastra: el cambio de cada nota, sin guardarlo todavía. */
type Vista = ReadonlyMap<string, { inicio: number; tono: number; duracion: number }>;

const usePosicionSonando = (banco: number): number | null => {
  const sonando = useStore($sonando);
  const [posicion, setPosicion] = useState<number | null>(null);
  useEffect(() => {
    if (!sonando) {
      setPosicion(null);
      return;
    }
    let fotograma = 0;
    const refrescar = (): void => {
      setPosicion(posicionEnPatron(banco));
      fotograma = requestAnimationFrame(refrescar);
    };
    fotograma = requestAnimationFrame(refrescar);
    return () => cancelAnimationFrame(fotograma);
  }, [sonando, banco]);
  return posicion;
};

const esCampoDeTexto = (objetivo: EventTarget | null): boolean =>
  objetivo instanceof HTMLElement &&
  (objetivo.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(objetivo.tagName));

/** Notas copiadas (⌘C), relativas a la primera, para pegarlas en cualquier pad. */
let portapapeles: { notas: Omit<Nota, 'id' | 'fila' | 'canal'>[]; largo: number } | null = null;

/**
 * Piano roll del pad elegido, como el de FL Studio: las notas en vertical (a partir de la
 * nota raíz del pad) y el tiempo en horizontal. Pinta acordes, resalta la escala del
 * proyecto y el imán se puede quitar (o saltárselo con Alt) para salir de la rejilla.
 */
export const PianoRoll = () => {
  const proyecto = useStore($proyecto);
  const elegido = useStore($padElegido);
  const instrumento = useStore($instrumentoElegido);
  const enDirecto = useStore($notasEnDirecto);
  const altoBarra = useStore($altoBarra);
  // Lo que se edita: el instrumento elegido o, si no hay, el pad elegido
  const canal = proyecto?.secuenciador.canales.find((otro) => otro.id === instrumento);
  const banco = canal?.banco ?? elegido.banco;
  const fila: Fila = canal?.id ?? elegido.indice;
  const limites = limitesTono(fila);
  const filasTono = tonosDe(limites);
  const limitarTono = (tono: number): number =>
    Math.min(limites.maximo, Math.max(limites.minimo, tono));
  const posicion = usePosicionSonando(banco);
  const [iman, setIman] = useState<IdRejilla>('1/16');
  const [zoomH, setZoomH] = useState<number>(ZOOM_H.minimo);
  const [altoFila, setAltoFila] = useState<number>(ALTO_FILA.porDefecto);
  const [completa, setCompleta] = useState(false);
  const [generando, setGenerando] = useState(false);
  const [anchoVisible, setAnchoVisible] = useState(800);
  const [altoVisible, setAltoVisible] = useState(400);
  const [idHerramienta, setIdHerramienta] = useState('nota');
  const [inversion, setInversion] = useState(0);
  const [verEscala, setVerEscala] = useState(true);
  const [soloEscala, setSoloEscala] = useState(false);
  const [seleccion, setSeleccion] = useState<ReadonlySet<string>>(new Set());
  const [duracionNueva, setDuracionNueva] = useState(1);
  const [vista, setVista] = useState<Vista>(new Map());
  const [parametro, setParametro] = useState<IdParametroNota>('velocidad');
  const [altoCarril, setAltoCarril] = useState<number>(altoCarrilGuardado);
  const arrastreCarril = useRef<{ y: number; alto: number } | null>(null);
  const cambiarAltoCarril = (alto: number): void => {
    const limitado = Math.round(Math.min(ALTO_CARRIL.maximo, Math.max(ALTO_CARRIL.minimo, alto)));
    setAltoCarril(limitado);
    globalThis.localStorage?.setItem(CLAVE_ALTO_CARRIL, String(limitado));
  };
  const arrastre = useRef<Arrastre>(null);
  const desplazable = useRef<HTMLDivElement>(null);
  const carrilVelocidad = useRef<HTMLDivElement>(null);

  // El panel aparece cuando carga el proyecto: hasta entonces no hay nada que medir
  const listo = proyecto !== null;
  // A pantalla completa, las filas crecen al menos hasta llenar el alto
  const altoFilaVista = completa
    ? Math.max(altoFila, Math.floor((altoVisible - ALTO_REGLA) / filasTono.length))
    : altoFila;

  // Ancho y alto disponibles: la rejilla ocupa todo el panel (o toda la pantalla)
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
      caja.scrollTop = ALTO_REGLA + limites.maximo * altoFilaVista - caja.clientHeight / 2;
    // También al aparecer la ventana (escondida no se puede desplazar) y al cambiar de pad a
    // instrumento (tienen distinto número de filas)
  }, [completa, listo, typeof fila === 'string', altoVisible === 0]);

  // Pantalla completa: P la abre y Esc la cierra (y no se desplaza la página de detrás)
  useEffect(() => {
    const alPulsar = (evento: globalThis.KeyboardEvent): void => {
      // En el estudio, las teclas son de la ventana con teclado propio que esté delante
      if (!tecladoDe(null)) return;
      if (esCampoDeTexto(evento.target)) return;
      const mando = evento.metaKey || evento.ctrlKey;
      // ⌘ (Ctrl en Windows) + RePág aleja y + AvPág acerca
      if (mando && (evento.key === 'PageUp' || evento.key === 'PageDown')) {
        evento.preventDefault();
        const factor = evento.key === 'PageDown' ? 1.25 : 1 / 1.25;
        setZoomH((actual) => Math.min(ZOOM_H.maximo, Math.max(ZOOM_H.minimo, actual * factor)));
      } else if (evento.key === 'Escape' && completa) {
        evento.preventDefault();
        setCompleta(false);
      } else if (
        evento.code === 'KeyP' &&
        !evento.metaKey &&
        !evento.ctrlKey &&
        !evento.altKey &&
        // Con un instrumento, la P es una tecla del piano
        !tecladoPianoActivo()
      ) {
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

  // ⌘ + rueda: zoom horizontal; Alt + rueda: zoom vertical (como en FL)
  useEffect(() => {
    const caja = desplazable.current;
    if (caja === null) return;
    const alRodar = (evento: WheelEvent): void => {
      if (evento.metaKey || evento.ctrlKey) {
        evento.preventDefault();
        setZoomH((actual) =>
          Math.min(
            ZOOM_H.maximo,
            Math.max(ZOOM_H.minimo, actual * (evento.deltaY < 0 ? 1.15 : 1 / 1.15)),
          ),
        );
      } else if (evento.altKey) {
        evento.preventDefault();
        setAltoFila((actual) =>
          Math.min(
            ALTO_FILA.maximo,
            Math.max(ALTO_FILA.minimo, actual + (evento.deltaY < 0 ? 2 : -2)),
          ),
        );
      }
    };
    caja.addEventListener('wheel', alRodar, { passive: false });
    return () => caja.removeEventListener('wheel', alRodar);
  }, [listo]);

  // Al cambiar de pad, se olvida la selección
  useEffect(() => setSeleccion(new Set()), [banco, fila]);

  if (proyecto === null) return null;
  const { tonalidad } = proyecto;
  const patron = patronActivo(proyecto.secuenciador, banco);
  const largo = patron?.largo ?? 16;
  const notas = patron?.notas.filter((nota) => esDeFila(nota, fila)) ?? [];
  const pad = canal === undefined ? proyecto.pads.bancos[banco]?.[elegido.indice] : undefined;
  const muestra = pad === undefined ? null : muestraVigente(proyecto, pad);
  const pasoIman = REJILLAS_CUANTIZACION.find((r) => r.id === iman)?.pasos ?? 0;
  const notaRaiz = canal === undefined ? (pad?.notaRaiz ?? 60) : NOTA_BASE_INSTRUMENTO;
  const pasosPorCompas = PASOS_POR_PULSO * proyecto.tempo.pulsosPorCompas;
  // Píxeles por paso: con zoom 1, el patrón entero llena el ancho
  const zoom = Math.max(PASO_MINIMO_PX, (anchoVisible - ANCHO_TECLAS - 1) / largo) * zoomH;
  const ancho = largo * zoom;
  const alto = filasTono.length * altoFilaVista;
  const herramienta =
    HERRAMIENTAS.find((h) => h.id === idHerramienta)?.herramienta ?? ({ tipo: 'nota' } as const);
  const nombreFila = (tono: number): string => nombreNota(notaRaiz + tono);
  const dentroEscala = (tono: number): boolean => enEscala(notaRaiz + tono, tonalidad);
  /** Con «Solo la escala», el tono se lleva a la nota de la escala más cercana. */
  const aEscala = (tono: number): number =>
    soloEscala ? limitarTono(ajustarAEscala(notaRaiz + tono, tonalidad) - notaRaiz) : tono;

  /** Ajusta al imán (si lo hay y no se pulsa Alt). */
  const ajustar = (pasos: number, libre: boolean): number =>
    libre || pasoIman === 0 ? pasos : Math.round(pasos / pasoIman) * pasoIman;
  const ajustarAbajo = (pasos: number, libre: boolean): number =>
    libre || pasoIman === 0 ? pasos : Math.floor(pasos / pasoIman) * pasoIman;

  /** Toca una tecla (del pad o del instrumento) hasta que se suelte. */
  const pulsar = (fuente: string, tono: number): void => {
    if (canal === undefined) pulsarPad(fuente, elegido, 100, tono);
    else tocarEnDirecto(fuente, canal.id, notaRaiz + tono, 100);
  };
  const soltar = (fuente: string): void => {
    if (canal === undefined) soltarPad(fuente);
    else soltarEnDirecto(fuente);
  };
  const escuchar = (tonos: readonly number[]): void => {
    tonos.forEach((tono, i) => pulsar(`${FUENTE_AUDICION}-${i}`, tono));
    window.setTimeout(() => tonos.forEach((_, i) => soltar(`${FUENTE_AUDICION}-${i}`)), 220);
  };

  const puntoEn = (evento: EventoPuntero<HTMLDivElement>): { pasos: number; tono: number } => {
    const caja = evento.currentTarget.getBoundingClientRect();
    const x = evento.clientX - caja.left;
    const y = evento.clientY - caja.top;
    const indiceTono = Math.min(filasTono.length - 1, Math.max(0, Math.floor(y / altoFilaVista)));
    return { pasos: Math.max(0, x / zoom), tono: filasTono[indiceTono] ?? 0 };
  };

  const todas = (): ReadonlySet<string> => new Set(notas.map((nota) => nota.id));
  const elegidasOTodas = (): ReadonlySet<string> => (seleccion.size > 0 ? seleccion : todas());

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
      // Hueco: nota (o acorde) nuevo con la última duración usada
      const punto = puntoEn(evento);
      const inicio = ajustarAbajo(punto.pasos, evento.altKey);
      if (inicio >= largo) return;
      const raiz = herramienta.tipo === 'nota' ? aEscala(punto.tono) : punto.tono;
      const tonos = notasAcorde(notaRaiz + raiz, herramienta, tonalidad, inversion)
        .map((n) => n - notaRaiz)
        .filter((t) => t >= limites.minimo && t <= limites.maximo);
      const datos = tonos.map((tono) => ({
        ...datosDeFila(fila),
        inicio,
        duracion: duracionNueva,
        tono,
        velocidad: VELOCIDAD_POR_DEFECTO,
      }));
      const ids = anadirNotas(banco, datos);
      setSeleccion(new Set(ids));
      escuchar(tonos);
      const creadas = datos.map((dato, i) => ({ ...crearNota(dato), id: ids[i] ?? '' }));
      const principal = creadas[0];
      if (principal === undefined) return;
      arrastre.current = {
        tipo: 'mover',
        x: evento.clientX,
        y: evento.clientY,
        principal,
        originales: new Map(creadas.map((n) => [n.id, n])),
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
    const originales = new Map(notas.filter((n) => elegidas.has(n.id)).map((n) => [n.id, n]));

    const caja = objetivo?.getBoundingClientRect();
    if (caja !== undefined && caja.right - evento.clientX <= BORDE_PX) {
      arrastre.current = { tipo: 'alargar', x: evento.clientX, principal: nota, originales };
      return;
    }
    escuchar([nota.tono]);
    arrastre.current = {
      tipo: 'mover',
      x: evento.clientX,
      y: evento.clientY,
      principal: nota,
      originales,
    };
  };

  const alMover = (evento: EventoPuntero<HTMLDivElement>): void => {
    const actual = arrastre.current;
    if (actual === null) return;
    const libre = evento.altKey;
    if (actual.tipo === 'alargar') {
      // Se alargan todas las elegidas lo mismo que la que se arrastra
      const { principal } = actual;
      const fin = ajustar(
        principal.inicio + principal.duracion + (evento.clientX - actual.x) / zoom,
        libre,
      );
      const minimo = libre || pasoIman === 0 ? DURACION_MINIMA : pasoIman;
      const delta = Math.max(minimo, fin - principal.inicio) - principal.duracion;
      const nueva = new Map<string, { inicio: number; tono: number; duracion: number }>();
      for (const [id, original] of actual.originales)
        nueva.set(id, { ...original, duracion: Math.max(minimo, original.duracion + delta) });
      setVista(nueva);
      return;
    }
    const { principal } = actual;
    const destino = ajustar(principal.inicio + (evento.clientX - actual.x) / zoom, libre);
    const delta = destino - principal.inicio;
    const deltaTono = -Math.round((evento.clientY - actual.y) / altoFilaVista);
    const nueva = new Map<string, { inicio: number; tono: number; duracion: number }>();
    for (const [id, original] of actual.originales) {
      nueva.set(id, {
        inicio: Math.min(largo - DURACION_MINIMA, Math.max(-0.5, original.inicio + delta)),
        tono: limitarTono(aEscala(original.tono + deltaTono)),
        duracion: original.duracion,
      });
    }
    // Al cambiar de nota se oye la nueva
    const tonoAntes = vista.get(principal.id)?.tono ?? principal.tono;
    const tonoAhora = nueva.get(principal.id)?.tono ?? principal.tono;
    if (tonoAhora !== tonoAntes) escuchar([tonoAhora]);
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
      const duracion = vista.get(actual.principal.id)?.duracion;
      if (duracion !== undefined) setDuracionNueva(duracion);
    }
    setVista(new Map());
  };

  /** Mueve las notas elegidas: en el tiempo (pasos) o de nota (semitonos). */
  const desplazar = (pasos: number, semitonos: number): void => {
    const cambios = new Map<string, Partial<Omit<Nota, 'id'>>>();
    for (const nota of notas)
      if (seleccion.has(nota.id))
        cambios.set(nota.id, {
          inicio: Math.min(largo - DURACION_MINIMA, Math.max(0, nota.inicio + pasos)),
          tono: limitarTono(nota.tono + semitonos),
        });
    cambiarVariasNotas(banco, cambios);
  };

  /** Copia las notas elegidas; `pegar` las pone justo detrás de lo copiado (o donde suene). */
  const copiar = (): void => {
    const elegidas = notas.filter((nota) => seleccion.has(nota.id));
    if (elegidas.length === 0) return;
    const desde = Math.min(...elegidas.map((n) => n.inicio));
    const hasta = Math.max(...elegidas.map((n) => n.inicio + n.duracion));
    const paso = pasoIman > 0 ? pasoIman : 1;
    portapapeles = {
      notas: elegidas.map(({ id: _id, fila: _fila, canal: _canal, inicio, ...resto }) => ({
        ...resto,
        inicio: inicio - desde,
      })),
      largo: Math.max(paso, Math.ceil((hasta - desde) / paso - 0.001) * paso),
    };
  };

  const pegarEn = (inicio: number): void => {
    if (portapapeles === null) return;
    const datos = portapapeles.notas
      .map((nota) => ({ ...nota, ...datosDeFila(fila), inicio: nota.inicio + inicio }))
      .filter((nota) => nota.inicio < largo);
    setSeleccion(new Set(anadirNotas(banco, datos)));
  };

  const finDeSeleccion = (): number => {
    const elegidas = notas.filter((nota) => seleccion.has(nota.id));
    if (elegidas.length === 0) return 0;
    const desde = Math.min(...elegidas.map((n) => n.inicio));
    return desde + (portapapeles?.largo ?? 0);
  };

  const alTeclado = (evento: KeyboardEvent<HTMLDivElement>): void => {
    const mando = evento.metaKey || evento.ctrlKey;
    // Con un instrumento, las teclas de piano y de octava tocan (las recoge el teclado global)
    if (
      !mando &&
      !evento.altKey &&
      tecladoPianoActivo() &&
      (TECLAS_PIANO[evento.code] !== undefined || TECLAS_OCTAVA[evento.code] !== undefined)
    )
      return;
    const pasoTeclado = pasoIman > 0 ? pasoIman : 1;
    if ((evento.key === 'Delete' || evento.key === 'Backspace') && seleccion.size > 0) {
      borrarNotas(banco, seleccion);
      setSeleccion(new Set());
    } else if (mando && evento.code === 'KeyA') {
      setSeleccion(todas());
    } else if (mando && evento.code === 'KeyC') {
      copiar();
    } else if (mando && evento.code === 'KeyV') {
      pegarEn(
        seleccion.size > 0 ? finDeSeleccion() : Math.max(0, Math.floor(posicion ?? 0) % largo),
      );
    } else if (mando && (evento.code === 'KeyD' || evento.code === 'KeyB')) {
      // Duplicar: copia lo elegido y lo pone detrás, como ⌘B en FL
      copiar();
      pegarEn(finDeSeleccion());
    } else if (evento.code === 'KeyQ' && !mando) {
      cuantizarPatron(banco, elegidasOTodas());
    } else if (evento.key === 'ArrowUp' || evento.key === 'ArrowDown') {
      if (seleccion.size === 0) return;
      const sentido = evento.key === 'ArrowUp' ? 1 : -1;
      desplazar(0, sentido * (evento.shiftKey ? 12 : 1));
    } else if (evento.key === 'ArrowLeft' || evento.key === 'ArrowRight') {
      if (seleccion.size === 0) return;
      desplazar((evento.key === 'ArrowRight' ? 1 : -1) * pasoTeclado, 0);
    } else if (evento.key === 'Escape' && seleccion.size > 0 && !completa) {
      setSeleccion(new Set());
    } else {
      // Espacio (play) y el resto siguen su camino
      if (evento.code === 'Space') return;
      evento.stopPropagation();
      return;
    }
    evento.preventDefault();
    evento.stopPropagation();
  };

  /**
   * Carril de abajo: arrastrar en vertical sobre una nota cambia el parámetro elegido
   * (velocidad, probabilidad, ratchet, paneo o filtro). Doble clic: su valor por defecto.
   */
  const alParametro = (evento: EventoRaton<HTMLDivElement>, porDefecto = false): void => {
    if (!porDefecto && (evento.buttons & 1) === 0) return;
    const caja = evento.currentTarget.getBoundingClientRect();
    const x = (evento.clientX - caja.left) / zoom;
    const valor = porDefecto
      ? (PARAMETROS_NOTA.find((p) => p.id === parametro)?.porDefecto ?? 0)
      : parametroDeFraccion(
          parametro,
          1 -
            (evento.clientY - caja.top - MARGEN_CARRIL.arriba) /
              (caja.height - MARGEN_CARRIL.arriba - MARGEN_CARRIL.abajo),
        );
    const cercanas = notas.filter(
      (nota) => Math.abs(nota.inicio - x) * zoom <= Math.max(8, anchoBarra),
    );
    const objetivo = seleccion.size > 0 ? cercanas.filter((n) => seleccion.has(n.id)) : cercanas;
    for (const nota of objetivo.length > 0 ? objetivo : cercanas)
      if (nota[parametro] !== valor) cambiarNota(banco, nota.id, { [parametro]: valor });
  };

  const fondoRejilla = {
    width: ancho,
    height: alto,
    backgroundImage: [
      // Compases, pulsos y pasos
      `repeating-linear-gradient(to right, var(--color-borde-fuerte) 0 1px, transparent 1px ${zoom * pasosPorCompas}px)`,
      `repeating-linear-gradient(to right, var(--color-borde) 0 1px, transparent 1px ${zoom * PASOS_POR_PULSO}px)`,
      `repeating-linear-gradient(to right, color-mix(in oklab, var(--color-borde) 45%, transparent) 0 1px, transparent 1px ${zoom}px)`,
    ].join(', '),
  };
  const xSonando = posicion === null ? null : (posicion % largo) * zoom;
  const posicionDe = (nota: Nota) => vista.get(nota.id) ?? nota;
  const numeroCompases = Math.ceil(largo / pasosPorCompas);
  const datosParametro = PARAMETROS_NOTA.find((p) => p.id === parametro) ?? PARAMETROS_NOTA[0];
  /** Ancho de cada barra del carril: más ancha cuanto más zoom, para poder cogerla. */
  const anchoBarra = Math.min(16, Math.max(10, zoom * 0.5));
  const textoEscalaCarril = (valor: number): string => valorCorto(parametro, valor);
  const textoLetra = Math.min(11, altoFilaVista - 4);

  return (
    <section
      aria-labelledby="titulo-piano-roll"
      className={
        completa
          ? 'fixed inset-x-0 bottom-0 z-50 flex flex-col gap-2 bg-fondo p-4'
          : `${clasePanel} flex flex-col gap-2 !space-y-0`
      }
      // A pantalla completa, por debajo de la barra del estudio (sin taparla ni chocar con ella)
      style={completa ? { top: altoBarra } : undefined}
      data-completa={completa ? '' : undefined}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="titulo-piano-roll" className="text-lg font-semibold">
          Piano roll
        </h2>
        <span className="text-sm text-texto-suave">
          {canal === undefined
            ? `${nombrePad(banco, elegido.indice)} · ${muestra?.nombre ?? 'pad vacío'} · raíz ${nombreNota(notaRaiz)}`
            : `♪ ${canal.nombre}`}{' '}
          · patrón {patron?.nombre ?? 'nuevo'}
        </span>
        {canal !== undefined && (
          <button
            type="button"
            className={clasePequeno}
            onClick={() => elegirInstrumento(null)}
            title="Vuelve a editar las notas del pad elegido"
          >
            Ver el pad {nombrePad(elegido.banco, elegido.indice)}
          </button>
        )}
        {canal !== undefined && <SelectorOctava />}
        <button
          type="button"
          className={`${clasePequeno} ml-auto ${generando ? '!border-acento !bg-acento/25' : ''}`}
          onClick={() => setGenerando(!generando)}
          aria-expanded={generando}
          title="Progresiones, melodías, arpegios, acordes y rolls de charles en la escala del proyecto"
        >
          ✦ Generadores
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

      {generando && (
        <GeneradorNotas
          banco={banco}
          fila={fila}
          notaRaiz={notaRaiz}
          tonalidad={tonalidad}
          largo={largo}
          pasosPorCompas={pasosPorCompas}
          notas={notas}
          seleccion={seleccion}
          alGenerar={(ids) => setSeleccion(new Set(ids))}
        />
      )}

      {/* Herramientas, como la barra de arriba del piano roll de FL */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
        <label className="flex items-center gap-1">
          <span className="text-texto-suave">Pintar</span>
          <select
            className={claseSelect}
            value={idHerramienta}
            onChange={(evento) => setIdHerramienta(evento.target.value)}
            title="Con un acorde, cada clic pone todas sus notas (como los Stamps de FL). «De la escala» sale de la tonalidad del proyecto"
          >
            {HERRAMIENTAS.map((h) => (
              <option key={h.id} value={h.id}>
                {h.texto}
              </option>
            ))}
          </select>
        </label>
        {herramienta.tipo !== 'nota' && (
          <label className="flex items-center gap-1">
            <span className="text-texto-suave">Inversión</span>
            <select
              className={claseSelect}
              value={inversion}
              onChange={(evento) => setInversion(Number(evento.target.value))}
            >
              <option value={0}>Fundamental</option>
              <option value={1}>1.ª</option>
              <option value={2}>2.ª</option>
              <option value={3}>3.ª</option>
            </select>
          </label>
        )}
        <span className="flex items-center gap-2">
          <span className="text-texto-suave" title="Se cambia en la barra «Proyecto»">
            Escala: {textoTonalidad(tonalidad)}
          </span>
          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={verEscala}
              onChange={(evento) => setVerEscala(evento.target.checked)}
            />
            Resaltar
          </label>
          <label
            className="flex items-center gap-1"
            title="Las notas nuevas y las que muevas caen solo en notas de la escala"
          >
            <input
              type="checkbox"
              checked={soloEscala}
              onChange={(evento) => setSoloEscala(evento.target.checked)}
            />
            Solo la escala
          </label>
        </span>
        <label className="flex items-center gap-1">
          <span className="text-texto-suave">Imán</span>
          <select
            className={claseSelect}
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
        <label className="flex items-center gap-1" title="⌘ + rueda del ratón">
          <span className="text-texto-suave">Zoom</span>
          <input
            type="range"
            min={ZOOM_H.minimo}
            max={ZOOM_H.maximo}
            step={0.05}
            value={zoomH}
            onChange={(evento) => setZoomH(Number(evento.target.value))}
            onDoubleClick={() => setZoomH(ZOOM_H.minimo)}
            className="w-28 accent-[var(--color-acento)]"
            aria-label="Zoom horizontal"
          />
        </label>
        <label className="flex items-center gap-1" title="Alt + rueda del ratón">
          <span className="text-texto-suave">Alto</span>
          <input
            type="range"
            min={ALTO_FILA.minimo}
            max={ALTO_FILA.maximo}
            step={1}
            value={altoFila}
            onChange={(evento) => setAltoFila(Number(evento.target.value))}
            onDoubleClick={() => setAltoFila(ALTO_FILA.porDefecto)}
            className="w-20 accent-[var(--color-acento)]"
            aria-label="Zoom vertical"
          />
        </label>
        <span className="ml-auto flex gap-1">
          <button
            type="button"
            className={clasePequeno}
            disabled={notas.length === 0}
            onClick={() => cuantizarPatron(banco, elegidasOTodas())}
            title="Q · Con la cuantización del transporte"
          >
            Cuantizar {seleccion.size > 0 ? 'selección' : 'todo'}
          </button>
          <button
            type="button"
            className={clasePequeno}
            disabled={seleccion.size === 0}
            onClick={() => {
              copiar();
              pegarEn(finDeSeleccion());
            }}
            title="⌘D · Copia lo elegido y lo pone justo detrás"
          >
            Duplicar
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
        </span>
      </div>

      <div
        className={`flex min-h-0 flex-col overflow-hidden rounded-md border border-borde bg-fondo ${completa ? 'flex-1' : ''}`}
        onContextMenu={(evento) => evento.preventDefault()}
      >
        <div
          ref={desplazable}
          className={`overflow-auto ${completa ? 'min-h-0 flex-1' : 'h-[28rem]'}`}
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
                  style={{ left: compas * pasosPorCompas * zoom }}
                >
                  {compas + 1}
                </span>
              ))}
            </div>
          </div>

          <div className="flex" style={{ width: ANCHO_TECLAS + ancho }}>
            {/* Teclado de piano: cada fila es una tecla; clic para escucharla */}
            <div
              className="sticky left-0 z-10 shrink-0 border-r border-borde-fuerte bg-neutral-200"
              style={{ width: ANCHO_TECLAS }}
            >
              {filasTono.map((tono) => {
                const nota = notaRaiz + tono;
                const negra = esTeclaNegra(nota);
                const raiz = tono === 0;
                const suena = canal !== undefined && enDirecto.get(canal.id)?.has(nota) === true;
                // Línea más marcada entre Si y Do y entre Mi y Fa (donde no hay tecla negra)
                const corte = ((nota % 12) + 12) % 12 === 0 || ((nota % 12) + 12) % 12 === 5;
                return (
                  <div
                    key={tono}
                    role="button"
                    tabIndex={-1}
                    aria-label={`Escuchar ${nombreFila(tono)}`}
                    title={`${nombreFila(tono)}${raiz ? ' (raíz: el sample tal cual)' : ''}`}
                    onPointerDown={() => pulsar(FUENTE_AUDICION, tono)}
                    onPointerUp={() => soltar(FUENTE_AUDICION)}
                    onPointerLeave={() => soltar(FUENTE_AUDICION)}
                    className={`relative flex cursor-pointer items-center overflow-hidden select-none ${
                      corte ? 'border-b border-neutral-400' : ''
                    }`}
                    style={{ height: altoFilaVista }}
                  >
                    {negra ? (
                      <span
                        className={`flex h-full w-[68%] items-center justify-end rounded-r-sm pr-1 font-mono leading-none text-white ${
                          suena ? 'bg-sky-500' : raiz ? 'bg-acento' : 'bg-neutral-800'
                        }`}
                        style={{ fontSize: textoLetra }}
                      >
                        {nombreFila(tono)}
                      </span>
                    ) : (
                      <span
                        className={`flex h-full w-full items-center justify-end pr-1 font-mono leading-none ${
                          suena
                            ? 'bg-sky-400 text-white'
                            : raiz
                              ? 'bg-acento text-white'
                              : 'text-neutral-700'
                        } ${((nota % 12) + 12) % 12 === 0 ? 'font-bold' : ''}`}
                        style={{ fontSize: textoLetra }}
                      >
                        {nombreFila(tono)}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            <div
              role="application"
              aria-label={`Notas de ${canal?.nombre ?? nombrePad(banco, elegido.indice)}: clic para crear, arrastra para mover, borde derecho para alargar, clic derecho para borrar`}
              tabIndex={0}
              className="relative shrink-0 cursor-crosshair touch-none outline-none"
              style={fondoRejilla}
              onPointerDown={alPulsar}
              onPointerMove={alMover}
              onPointerUp={alSoltar}
              onPointerCancel={alSoltar}
              onKeyDown={alTeclado}
            >
              {/* Filas: teclas negras más oscuras, la escala resaltada y la raíz marcada */}
              {filasTono.map((tono, i) => {
                const nota = notaRaiz + tono;
                const clase =
                  tono === 0
                    ? 'bg-acento/15'
                    : verEscala && dentroEscala(tono)
                      ? 'bg-acento/[0.06]'
                      : esTeclaNegra(nota)
                        ? 'bg-black/35'
                        : '';
                const borde = ((nota % 12) + 12) % 12 === 0 ? 'border-b border-borde-fuerte' : '';
                return clase === '' && borde === '' ? null : (
                  <div
                    key={tono}
                    className={`pointer-events-none absolute inset-x-0 ${clase} ${borde}`}
                    style={{ top: i * altoFilaVista, height: altoFilaVista }}
                  />
                );
              })}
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
                    } ${nota.probabilidad < 100 ? '!border-dashed !border-texto/80' : ''}`}
                    style={{
                      left: inicio * zoom,
                      top: (limites.maximo - tono) * altoFilaVista + 1,
                      width: anchoNota,
                      height: altoFilaVista - 2,
                      opacity: 0.45 + (nota.velocidad / 127) * 0.55,
                    }}
                    title={`${nombreFila(tono)} · paso ${(inicio + 1).toFixed(2).replace('.', ',')} · dura ${duracion.toFixed(2).replace('.', ',')} pasos · velocidad ${nota.velocidad}${nota.probabilidad < 100 ? ` · ${nota.probabilidad} %` : ''}${nota.ratchet > 1 ? ` · ratchet ×${nota.ratchet}` : ''}${Math.abs(nota.paneo) >= 0.01 ? ` · ${textoParametro('paneo', nota.paneo)}` : ''}${nota.brillo < 0.999 ? ` · ${textoParametro('brillo', nota.brillo)}` : ''}${fueraDeRejilla ? ' · fuera de la rejilla' : ''}`}
                  >
                    {/* Ratchet: la nota partida en sus golpes */}
                    {Array.from({ length: nota.ratchet - 1 }, (_, k) => (
                      <span
                        key={k}
                        className="pointer-events-none absolute inset-y-0 w-px bg-fondo/70"
                        style={{ left: `${((k + 1) / nota.ratchet) * 100}%` }}
                      />
                    ))}
                    {anchoNota > 26 && altoFilaVista >= 12 && (
                      <span
                        className="pointer-events-none flex h-full items-center truncate pl-0.5 font-mono leading-none text-fondo"
                        style={{ fontSize: Math.min(10, altoFilaVista - 5) }}
                      >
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

        {/* Parámetros de las notas, como el editor de abajo de FL: fuera del desplazamiento vertical */}
        <div className="flex shrink-0 flex-col border-t border-borde-fuerte bg-panel">
          {/* Barra de arriba: se arrastra para dar más o menos alto al carril */}
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="Alto del carril de parámetros: arrastra arriba o abajo"
            aria-valuenow={altoCarril}
            aria-valuemin={ALTO_CARRIL.minimo}
            aria-valuemax={ALTO_CARRIL.maximo}
            tabIndex={0}
            className="flex cursor-row-resize touch-none items-center gap-1 border-b border-borde bg-superficie px-2 py-1 select-none"
            onPointerDown={(evento) => {
              if ((evento.target as HTMLElement).closest('button') !== null) return;
              evento.currentTarget.setPointerCapture(evento.pointerId);
              arrastreCarril.current = { y: evento.clientY, alto: altoCarril };
            }}
            onPointerMove={(evento) => {
              const inicio = arrastreCarril.current;
              if (inicio === null) return;
              cambiarAltoCarril(inicio.alto + (inicio.y - evento.clientY));
            }}
            onPointerUp={() => {
              arrastreCarril.current = null;
            }}
            onKeyDown={(evento) => {
              if (evento.key === 'ArrowUp') cambiarAltoCarril(altoCarril + 20);
              else if (evento.key === 'ArrowDown') cambiarAltoCarril(altoCarril - 20);
              else return;
              evento.preventDefault();
            }}
          >
            <span className="mr-1 text-texto-suave" aria-hidden="true">
              ⠿
            </span>
            {PARAMETROS_NOTA.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setParametro(p.id)}
                aria-pressed={parametro === p.id}
                className={`${clasePequeno} ${parametro === p.id ? '!border-acento !bg-acento/25' : ''}`}
              >
                {p.nombre}
              </button>
            ))}
            <span className="ml-3 text-xs text-texto-suave">
              Arrastra en vertical sobre las barras · doble clic: valor por defecto
              {seleccion.size > 0 ? ' · solo cambia lo elegido' : ''}
            </span>
            <span className="ml-auto text-xs text-texto-suave">↕ arrastra esta barra</span>
          </div>
          <div className="flex">
            {/* Escala del parámetro: arriba el máximo, abajo el mínimo */}
            <div
              className="flex shrink-0 flex-col justify-between border-r border-borde-fuerte pr-1 text-right font-mono text-[10px] leading-none text-texto-suave"
              style={{
                width: ANCHO_TECLAS,
                height: altoCarril,
                paddingTop: MARGEN_CARRIL.arriba - 5,
                paddingBottom: MARGEN_CARRIL.abajo - 5,
              }}
            >
              <span>{textoEscalaCarril(datosParametro.maximo)}</span>
              {datosParametro.bipolar && <span>{textoEscalaCarril(0)}</span>}
              <span>{textoEscalaCarril(datosParametro.minimo)}</span>
            </div>
            <div ref={carrilVelocidad} className="min-w-0 flex-1 overflow-hidden">
              <div
                className="relative cursor-ns-resize touch-none"
                style={{ width: ancho, height: altoCarril }}
                onPointerDown={(evento) => {
                  evento.currentTarget.setPointerCapture(evento.pointerId);
                  alParametro(evento);
                }}
                onPointerMove={(evento) => alParametro(evento)}
                onDoubleClick={(evento) => alParametro(evento, true)}
              >
                <div
                  className="pointer-events-none absolute inset-x-0"
                  style={{ top: MARGEN_CARRIL.arriba, bottom: MARGEN_CARRIL.abajo }}
                >
                  {/* Líneas guía al 25, 50 y 75 % */}
                  {[0.25, 0.5, 0.75].map((guia) => (
                    <span
                      key={guia}
                      className={`pointer-events-none absolute inset-x-0 h-px ${
                        datosParametro.bipolar && guia === 0.5 ? 'bg-borde-fuerte' : 'bg-borde/60'
                      }`}
                      style={{ bottom: `${guia * 100}%` }}
                    />
                  ))}
                  {notas.map((nota) => {
                    const f = fraccionParametro(parametro, nota[parametro]);
                    const elegida = seleccion.has(nota.id);
                    const color = elegida ? 'bg-acento-claro' : 'bg-acento';
                    const izquierda = posicionDe(nota).inicio * zoom;
                    return (
                      <span
                        key={nota.id}
                        title={textoParametro(parametro, nota[parametro])}
                        className="pointer-events-none absolute"
                        style={{
                          left: izquierda,
                          width: anchoBarra,
                          ...(datosParametro.bipolar
                            ? {
                                bottom: `${Math.min(f, 0.5) * 100}%`,
                                height: `${Math.abs(f - 0.5) * 100}%`,
                              }
                            : { bottom: 0, height: `${f * 100}%` }),
                        }}
                      >
                        {/* Palo y cabeza, como las «piruletas» de FL */}
                        <span
                          className={`absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 ${color}`}
                        />
                        <span
                          className={`absolute left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full border border-fondo ${color}`}
                          style={datosParametro.bipolar && f < 0.5 ? { bottom: -5 } : { top: -5 }}
                        />
                        {altoCarril >= 90 && (
                          <span
                            className="absolute left-1/2 -translate-x-1/2 font-mono text-[10px] whitespace-nowrap text-texto"
                            style={
                              datosParametro.bipolar && f < 0.5 ? { bottom: -18 } : { top: -18 }
                            }
                          >
                            {valorCorto(parametro, nota[parametro])}
                          </span>
                        )}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {!completa && (
        <p className="text-xs text-texto-suave">
          Clic: nota o acorde nuevo (con la última duración) · Arrastrar: mover · Borde derecho:
          alargar · Clic derecho: borrar · Mayús + clic: añadir a la selección · Alt: sin imán ·
          Flechas: mover lo elegido (Mayús + ↑↓: una octava) · ⌘C / ⌘V: copiar y pegar · ⌘D:
          duplicar · ⌘A: todas · Supr: borrar · Q: cuantizar · ⌘ + rueda o ⌘ + RePág / AvPág: zoom ·
          Alt + rueda: alto · Esc: salir de pantalla completa · P: pantalla completa · La nota raíz
          (la del sample tal cual) se cambia en el editor del pad
        </p>
      )}
    </section>
  );
};
