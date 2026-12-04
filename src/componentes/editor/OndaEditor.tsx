import { useStore } from '@nanostores/react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as EventoPuntero,
} from 'react';
import { claseBoton, clasePanel } from '@/componentes/ui/clases';
import { posicionReproduccion } from '@/lib/audio/motor';
import { duracionDe, type Sonido } from '@/lib/editor/operaciones';
import {
  $bucle,
  $cursor,
  $edicion,
  $idEdicion,
  $portapapeles,
  $seleccion,
  $sonando,
  $sonido,
  alternarBucle,
  alternarReproduccion,
  borrarSeleccion,
  copiar,
  cortar,
  deshacer,
  duracionActual,
  pararReproduccion,
  pegar,
  ponerCursor,
  recortarASeleccion,
  rehacer,
  reproducir,
  seleccionar,
  seleccionarTodo,
} from '@/stores/editor';
import { tecladoDe } from '@/stores/ventanas';

const ALTO = 240;
const ALTO_REGLA = 20;
/** Distancia en píxeles para agarrar un borde de la selección. */
const AGARRE_BORDE = 6;
/** Movimiento mínimo para que un clic se convierta en selección. */
const UMBRAL_ARRASTRE = 3;
/** Muestras por bloque del resumen de picos que se usa con poco zoom. */
const BLOQUE_PICOS = 256;
/** Lo más cerca que se puede acercar: muestras a lo ancho de la onda. */
const MUESTRAS_MINIMAS_VISTA = 64;

const COLORES = {
  fondo: 'rgba(14, 12, 11, 0.55)',
  onda: '#968e84',
  ondaSeleccion: '#eba26f',
  lineaCero: 'rgba(239, 236, 230, 0.12)',
  separador: 'rgba(239, 236, 230, 0.18)',
  regla: 'rgba(239, 236, 230, 0.55)',
  reglaLinea: 'rgba(239, 236, 230, 0.18)',
  seleccion: 'rgba(217, 119, 54, 0.22)',
  bordeSeleccion: '#d97736',
  cursor: '#efece6',
  reproduccion: '#e3b866',
};

type Picos = { minimos: Float32Array[]; maximos: Float32Array[] };
const picosEnCache = new WeakMap<Sonido, Picos>();

/** Mínimo y máximo de cada bloque de muestras: dibujar sin zoom no recorre todo el audio. */
const picosDe = (sonido: Sonido): Picos => {
  const enCache = picosEnCache.get(sonido);
  if (enCache !== undefined) return enCache;
  const minimos: Float32Array[] = [];
  const maximos: Float32Array[] = [];
  for (const canal of sonido.canales) {
    const bloques = Math.ceil(canal.length / BLOQUE_PICOS);
    const minimo = new Float32Array(bloques);
    const maximo = new Float32Array(bloques);
    for (let bloque = 0; bloque < bloques; bloque += 1) {
      let a = Infinity;
      let b = -Infinity;
      const fin = Math.min(canal.length, (bloque + 1) * BLOQUE_PICOS);
      for (let i = bloque * BLOQUE_PICOS; i < fin; i += 1) {
        const valor = canal[i] ?? 0;
        if (valor < a) a = valor;
        if (valor > b) b = valor;
      }
      minimo[bloque] = a;
      maximo[bloque] = b;
    }
    minimos.push(minimo);
    maximos.push(maximo);
  }
  const picos = { minimos, maximos };
  picosEnCache.set(sonido, picos);
  return picos;
};

/** "1:02.345" */
export const tiempoPreciso = (segundos: number): string => {
  const minutos = Math.floor(segundos / 60);
  const resto = segundos - minutos * 60;
  return `${minutos}:${resto.toFixed(3).padStart(6, '0')}`;
};

/** Paso de la regla: el más pequeño de la lista que deja al menos 70 px entre marcas. */
const pasoRegla = (segundosPorPixel: number): number => {
  const pasos = [
    0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300,
  ];
  return pasos.find((paso) => paso / segundosPorPixel >= 70) ?? 600;
};

type Vista = { inicio: number; duracion: number };
type Arrastre = { ancla: number; xInicial: number; movido: boolean; id: number };

const esCampoDeTexto = (objetivo: EventTarget | null): boolean =>
  objetivo instanceof HTMLElement &&
  (objetivo.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(objetivo.tagName));

/** La onda del editor: seleccionar, mover el cursor, zoom y atajos de teclado. */
export const OndaEditor = () => {
  const sonido = useStore($sonido);
  const idEdicion = useStore($idEdicion);
  const edicion = useStore($edicion);
  const seleccion = useStore($seleccion);
  const cursor = useStore($cursor);
  const sonando = useStore($sonando);
  const bucle = useStore($bucle);
  const portapapeles = useStore($portapapeles);

  const marco = useRef<HTMLDivElement>(null);
  const lienzoOnda = useRef<HTMLCanvasElement>(null);
  const lienzoCapa = useRef<HTMLCanvasElement>(null);
  const arrastre = useRef<Arrastre | null>(null);
  const [ancho, setAncho] = useState(800);
  const duracion = sonido === null ? 0 : duracionDe(sonido);
  const [vista, setVista] = useState<Vista>({ inicio: 0, duracion: 1 });
  const vistaRef = useRef(vista);
  vistaRef.current = vista;

  const duracionMinimaVista = sonido === null ? 0.01 : MUESTRAS_MINIMAS_VISTA / sonido.frecuencia;

  /** Coloca la vista dentro del audio y con un zoom posible. */
  const ajustarVista = useCallback(
    (inicio: number, duracionVista: number): Vista => {
      const d = Math.min(duracion, Math.max(duracionMinimaVista, duracionVista));
      return { inicio: Math.min(Math.max(0, duracion - d), Math.max(0, inicio)), duracion: d };
    },
    [duracion, duracionMinimaVista],
  );

  // Ancho del marco
  useEffect(() => {
    const elemento = marco.current;
    if (elemento === null) return;
    const observador = new ResizeObserver(([entrada]) => {
      if (entrada !== undefined) setAncho(Math.max(100, Math.floor(entrada.contentRect.width)));
    });
    observador.observe(elemento);
    return () => observador.disconnect();
  }, [sonido !== null]);

  // Al abrir otra edición, se ve entera
  const duracionAnterior = useRef(0);
  useEffect(() => {
    setVista({ inicio: 0, duracion: Math.max(0.01, duracionActual()) });
  }, [idEdicion]);
  // Si cambia la duración: si se veía entera, se sigue viendo entera; si no, se ajusta
  useEffect(() => {
    const antes = duracionAnterior.current;
    duracionAnterior.current = duracion;
    if (duracion <= 0) return;
    setVista((actual) =>
      Math.abs(actual.duracion - antes) < 1e-6 || antes === 0
        ? { inicio: 0, duracion }
        : ajustarVista(actual.inicio, actual.duracion),
    );
  }, [duracion, ajustarVista]);

  const tiempoEnX = useCallback(
    (x: number): number => {
      const v = vistaRef.current;
      return Math.min(duracion, Math.max(0, v.inicio + (x / ancho) * v.duracion));
    },
    [ancho, duracion],
  );
  const xEnTiempo = (segundos: number, v: Vista = vistaRef.current): number =>
    ((segundos - v.inicio) / v.duracion) * ancho;

  // --- Dibujo de la onda ---
  useEffect(() => {
    const lienzo = lienzoOnda.current;
    if (lienzo === null || sonido === null) return;
    const ppp = window.devicePixelRatio || 1;
    lienzo.width = Math.round(ancho * ppp);
    lienzo.height = Math.round(ALTO * ppp);
    const ctx = lienzo.getContext('2d');
    if (ctx === null) return;
    ctx.setTransform(ppp, 0, 0, ppp, 0, 0);
    ctx.clearRect(0, 0, ancho, ALTO);
    ctx.fillStyle = COLORES.fondo;
    ctx.fillRect(0, ALTO_REGLA, ancho, ALTO - ALTO_REGLA);

    const { inicio, duracion: dVista } = vista;
    const segundosPorPixel = dVista / ancho;

    // Regla de tiempo
    const paso = pasoRegla(segundosPorPixel);
    ctx.font = '10px ui-monospace, monospace';
    ctx.textBaseline = 'middle';
    for (let t = Math.ceil(inicio / paso) * paso; t <= inicio + dVista; t += paso) {
      const x = Math.round(((t - inicio) / dVista) * ancho) + 0.5;
      ctx.fillStyle = COLORES.reglaLinea;
      ctx.fillRect(x, ALTO_REGLA - 6, 1, 6);
      ctx.fillStyle = COLORES.regla;
      ctx.fillText(tiempoPreciso(t).replace(/0+$/, '').replace(/\.$/, ''), x + 3, ALTO_REGLA / 2);
    }

    // Un carril por canal
    const canales = sonido.canales.length;
    const altoCarril = (ALTO - ALTO_REGLA) / canales;
    const frecuencia = sonido.frecuencia;
    const muestrasPorPixel = segundosPorPixel * frecuencia;
    const picos = muestrasPorPixel >= BLOQUE_PICOS * 2 ? picosDe(sonido) : null;
    ctx.fillStyle = COLORES.onda;
    ctx.strokeStyle = COLORES.onda;
    sonido.canales.forEach((canal, indice) => {
      const centro = ALTO_REGLA + altoCarril * indice + altoCarril / 2;
      const escala = (altoCarril / 2) * 0.92;
      ctx.fillStyle = COLORES.lineaCero;
      ctx.fillRect(0, Math.round(centro), ancho, 1);
      if (indice > 0) {
        ctx.fillStyle = COLORES.separador;
        ctx.fillRect(0, Math.round(ALTO_REGLA + altoCarril * indice), ancho, 1);
      }
      ctx.fillStyle = COLORES.onda;
      if (muestrasPorPixel < 1.5) {
        // Muy cerca: una línea que une las muestras
        ctx.beginPath();
        const primera = Math.max(0, Math.floor(inicio * frecuencia) - 1);
        const ultima = Math.min(canal.length - 1, Math.ceil((inicio + dVista) * frecuencia) + 1);
        for (let i = primera; i <= ultima; i += 1) {
          const x = ((i / frecuencia - inicio) / dVista) * ancho;
          const y = centro - (canal[i] ?? 0) * escala;
          if (i === primera) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.lineWidth = 1;
        ctx.stroke();
        return;
      }
      const minimos = picos?.minimos[indice];
      const maximos = picos?.maximos[indice];
      for (let x = 0; x < ancho; x += 1) {
        const desde = Math.floor((inicio + x * segundosPorPixel) * frecuencia);
        const hasta = Math.max(
          desde + 1,
          Math.floor((inicio + (x + 1) * segundosPorPixel) * frecuencia),
        );
        let minimo = Infinity;
        let maximo = -Infinity;
        if (minimos !== undefined && maximos !== undefined) {
          const b0 = Math.floor(desde / BLOQUE_PICOS);
          const b1 = Math.min(minimos.length, Math.ceil(hasta / BLOQUE_PICOS));
          for (let b = b0; b < b1; b += 1) {
            minimo = Math.min(minimo, minimos[b] ?? 0);
            maximo = Math.max(maximo, maximos[b] ?? 0);
          }
        } else {
          for (let i = desde; i < Math.min(hasta, canal.length); i += 1) {
            const valor = canal[i] ?? 0;
            if (valor < minimo) minimo = valor;
            if (valor > maximo) maximo = valor;
          }
        }
        if (minimo === Infinity) continue;
        const y1 = centro - maximo * escala;
        const y2 = centro - minimo * escala;
        ctx.fillRect(x, y1, 1, Math.max(1, y2 - y1));
      }
    });
  }, [sonido, vista, ancho]);

  // --- Capa: selección, cursor y lo que suena ---
  const pintarCapa = useCallback(
    (reproduciendo: number | null): void => {
      const lienzo = lienzoCapa.current;
      if (lienzo === null) return;
      const ppp = window.devicePixelRatio || 1;
      if (lienzo.width !== Math.round(ancho * ppp)) lienzo.width = Math.round(ancho * ppp);
      if (lienzo.height !== Math.round(ALTO * ppp)) lienzo.height = Math.round(ALTO * ppp);
      const ctx = lienzo.getContext('2d');
      if (ctx === null) return;
      ctx.setTransform(ppp, 0, 0, ppp, 0, 0);
      ctx.clearRect(0, 0, ancho, ALTO);
      const v = vistaRef.current;
      const sel = $seleccion.get();
      if (sel !== null) {
        const x1 = xEnTiempo(sel.inicio, v);
        const x2 = xEnTiempo(sel.fin, v);
        ctx.fillStyle = COLORES.seleccion;
        ctx.fillRect(x1, ALTO_REGLA, x2 - x1, ALTO - ALTO_REGLA);
        ctx.fillStyle = COLORES.bordeSeleccion;
        ctx.fillRect(Math.round(x1), 0, 1, ALTO);
        ctx.fillRect(Math.round(x2), 0, 1, ALTO);
      } else {
        const x = Math.round(xEnTiempo($cursor.get(), v));
        ctx.fillStyle = COLORES.cursor;
        ctx.fillRect(x, 0, 1, ALTO);
      }
      if (reproduciendo !== null) {
        ctx.fillStyle = COLORES.reproduccion;
        ctx.fillRect(Math.round(xEnTiempo(reproduciendo, v)), 0, 2, ALTO);
      }
    },
    [ancho],
  );

  useEffect(() => {
    if (!sonando) pintarCapa(null);
  }, [pintarCapa, seleccion, cursor, vista, sonando, sonido]);

  // Mientras suena: la línea avanza y la vista la sigue
  useEffect(() => {
    if (!sonando) return;
    let marcoAnimacion = 0;
    const seguir = (): void => {
      const posicion = posicionReproduccion();
      if (posicion !== null) {
        const v = vistaRef.current;
        if (posicion > v.inicio + v.duracion || posicion < v.inicio) {
          setVista(ajustarVista(posicion - v.duracion * 0.05, v.duracion));
        }
      }
      pintarCapa(posicion);
      marcoAnimacion = requestAnimationFrame(seguir);
    };
    marcoAnimacion = requestAnimationFrame(seguir);
    return () => cancelAnimationFrame(marcoAnimacion);
  }, [sonando, pintarCapa, ajustarVista]);

  // --- Ratón ---
  const xDe = (evento: EventoPuntero<HTMLCanvasElement>): number =>
    evento.clientX - evento.currentTarget.getBoundingClientRect().left;

  const alPulsar = (evento: EventoPuntero<HTMLCanvasElement>): void => {
    if (evento.button !== 0 || sonido === null) return;
    const x = xDe(evento);
    const t = tiempoEnX(x);
    const sel = $seleccion.get();
    let ancla = t;
    let movido = false;
    if (sel !== null) {
      // Agarrar un borde de la selección (o Mayús + clic) la estira desde el otro borde
      const cercaInicio = Math.abs(xEnTiempo(sel.inicio) - x) <= AGARRE_BORDE;
      const cercaFin = Math.abs(xEnTiempo(sel.fin) - x) <= AGARRE_BORDE;
      if (cercaInicio || cercaFin || evento.shiftKey) {
        ancla = cercaInicio
          ? sel.fin
          : cercaFin
            ? sel.inicio
            : Math.abs(t - sel.inicio) < Math.abs(t - sel.fin)
              ? sel.fin
              : sel.inicio;
        movido = true;
      }
    } else if (evento.shiftKey) {
      ancla = $cursor.get();
      movido = true;
      seleccionar({ inicio: ancla, fin: t });
    }
    arrastre.current = { ancla, xInicial: x, movido, id: evento.pointerId };
    evento.currentTarget.setPointerCapture(evento.pointerId);
  };

  const alMover = (evento: EventoPuntero<HTMLCanvasElement>): void => {
    const lienzo = evento.currentTarget;
    const actual = arrastre.current;
    const x = xDe(evento);
    if (actual === null || actual.id !== evento.pointerId) {
      // Cursor de redimensionar sobre los bordes de la selección
      const sel = $seleccion.get();
      const sobreBorde =
        sel !== null &&
        (Math.abs(xEnTiempo(sel.inicio) - x) <= AGARRE_BORDE ||
          Math.abs(xEnTiempo(sel.fin) - x) <= AGARRE_BORDE);
      lienzo.style.cursor = sobreBorde ? 'ew-resize' : 'text';
      return;
    }
    if (!actual.movido && Math.abs(x - actual.xInicial) < UMBRAL_ARRASTRE) return;
    actual.movido = true;
    seleccionar({ inicio: actual.ancla, fin: tiempoEnX(x) });
  };

  const alSoltar = (evento: EventoPuntero<HTMLCanvasElement>): void => {
    const actual = arrastre.current;
    if (actual === null || actual.id !== evento.pointerId) return;
    arrastre.current = null;
    if (actual.movido) {
      const sel = $seleccion.get();
      if (sel !== null) ponerCursor(sel.inicio);
      if ($sonando.get()) reproducir();
      return;
    }
    // Un clic: el cursor va ahí y se quita la selección
    const t = tiempoEnX(xDe(evento));
    seleccionar(null);
    ponerCursor(t);
    if ($sonando.get()) reproducir(t);
  };

  // Rueda: zoom alrededor del ratón; en horizontal (o con Mayús), desplaza
  useEffect(() => {
    const lienzo = lienzoCapa.current;
    if (lienzo === null) return;
    const alGirar = (evento: WheelEvent): void => {
      evento.preventDefault();
      const v = vistaRef.current;
      const horizontal = evento.shiftKey ? evento.deltaY : evento.deltaX;
      if (Math.abs(horizontal) > Math.abs(evento.deltaY) || evento.shiftKey) {
        setVista(ajustarVista(v.inicio + (horizontal / ancho) * v.duracion, v.duracion));
        return;
      }
      const x = evento.clientX - lienzo.getBoundingClientRect().left;
      const t = v.inicio + (x / ancho) * v.duracion;
      const nueva = v.duracion * Math.exp(evento.deltaY * 0.002);
      const ajustada = ajustarVista(0, nueva);
      setVista(ajustarVista(t - (x / ancho) * ajustada.duracion, ajustada.duracion));
    };
    lienzo.addEventListener('wheel', alGirar, { passive: false });
    return () => lienzo.removeEventListener('wheel', alGirar);
  }, [ancho, ajustarVista, sonido !== null]);

  const acercar = (factor: number): void => {
    const v = vistaRef.current;
    const centro =
      $seleccion.get()?.inicio ??
      (sonando ? (posicionReproduccion() ?? $cursor.get()) : $cursor.get());
    const ajustada = ajustarVista(0, v.duracion * factor);
    const dentro = centro >= v.inicio && centro <= v.inicio + v.duracion;
    const ancla = dentro ? centro : v.inicio + v.duracion / 2;
    const proporcion = (ancla - v.inicio) / v.duracion;
    setVista(ajustarVista(ancla - proporcion * ajustada.duracion, ajustada.duracion));
  };
  const verTodo = (): void => setVista({ inicio: 0, duracion: Math.max(0.01, duracion) });
  const verSeleccion = (): void => {
    const sel = $seleccion.get();
    if (sel === null) return;
    const margen = (sel.fin - sel.inicio) * 0.05;
    setVista(ajustarVista(sel.inicio - margen, sel.fin - sel.inicio + 2 * margen));
  };

  // --- Teclado ---
  useEffect(() => {
    const alPulsarTecla = (evento: KeyboardEvent): void => {
      // En el estudio, las teclas son de la ventana con teclado propio que esté delante
      if (!tecladoDe('editor')) return;
      if ($sonido.get() === null || esCampoDeTexto(evento.target)) return;
      const comando = evento.metaKey || evento.ctrlKey;
      const tecla = evento.key.toLowerCase();
      const hacer = (accion: () => unknown): void => {
        evento.preventDefault();
        void accion();
      };
      if (comando && tecla === 'z') return hacer(evento.shiftKey ? rehacer : deshacer);
      if (comando && tecla === 'y') return hacer(rehacer);
      if (comando && tecla === 'a') return hacer(seleccionarTodo);
      if (comando && tecla === 'c') return hacer(copiar);
      if (comando && tecla === 'x') return hacer(cortar);
      if (comando && tecla === 'v') return hacer(pegar);
      if (comando) return;
      if (evento.key === ' ') return hacer(alternarReproduccion);
      if (evento.key === 'Delete' || evento.key === 'Backspace') {
        return hacer(evento.shiftKey ? recortarASeleccion : borrarSeleccion);
      }
      if (evento.key === 'Escape') {
        return hacer(() => {
          pararReproduccion();
          seleccionar(null);
        });
      }
      if (evento.key === 'Home') {
        return hacer(() => {
          seleccionar(null);
          ponerCursor(0);
          setVista((v) => ajustarVista(0, v.duracion));
          if ($sonando.get()) reproducir(0);
        });
      }
      if (evento.key === 'End') {
        return hacer(() => {
          seleccionar(null);
          ponerCursor(duracion);
          setVista((v) => ajustarVista(duracion - v.duracion, v.duracion));
        });
      }
      if (tecla === 'l') return hacer(alternarBucle);
      if (evento.key === '+' || evento.key === '=') return hacer(() => acercar(0.5));
      if (evento.key === '-') return hacer(() => acercar(2));
      if (tecla === '0') return hacer(verTodo);
    };
    window.addEventListener('keydown', alPulsarTecla);
    return () => window.removeEventListener('keydown', alPulsarTecla);
  });

  if (sonido === null || edicion === null) return null;

  const enZoom = vista.duracion < duracion - 1e-6;
  const posicion = edicion.posicion;

  return (
    <section aria-label="Onda" className={`${clasePanel} !space-y-3`}>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={claseBoton} onClick={alternarReproduccion}>
          {sonando ? 'Parar' : seleccion !== null ? 'Reproducir selección' : 'Reproducir'}
        </button>
        <button
          type="button"
          className={`${claseBoton} ${bucle ? '!border-acento !bg-acento/20' : ''}`}
          aria-pressed={bucle}
          onClick={alternarBucle}
          title="L · La selección suena en bucle"
        >
          Bucle {bucle ? 'activado' : 'desactivado'}
        </button>
        <span className="font-mono text-sm" aria-live="off">
          {seleccion === null
            ? `Cursor ${tiempoPreciso(cursor)}`
            : `${tiempoPreciso(seleccion.inicio)} – ${tiempoPreciso(seleccion.fin)} · ${tiempoPreciso(seleccion.fin - seleccion.inicio)}`}
        </span>
        <span className="text-xs text-texto-suave">de {tiempoPreciso(duracion)}</span>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            className={`${claseBoton} !px-2 !py-1 !text-xs`}
            onClick={() => void deshacer()}
            disabled={posicion === 0}
            title="⌘Z / Ctrl+Z"
          >
            ↶ Deshacer
          </button>
          <button
            type="button"
            className={`${claseBoton} !px-2 !py-1 !text-xs`}
            onClick={() => void rehacer()}
            disabled={posicion >= edicion.operaciones.length}
            title="⌘⇧Z / Ctrl+Y"
          >
            ↷ Rehacer
          </button>
          <span className="mx-1 h-5 w-px bg-borde" aria-hidden="true" />
          <button
            type="button"
            className={`${claseBoton} !px-2 !py-1 !text-xs`}
            onClick={() => acercar(0.5)}
            title="+"
          >
            Acercar
          </button>
          <button
            type="button"
            className={`${claseBoton} !px-2 !py-1 !text-xs`}
            onClick={() => acercar(2)}
            disabled={!enZoom}
            title="−"
          >
            Alejar
          </button>
          <button
            type="button"
            className={`${claseBoton} !px-2 !py-1 !text-xs`}
            onClick={verSeleccion}
            disabled={seleccion === null}
          >
            Zoom a la selección
          </button>
          <button
            type="button"
            className={`${claseBoton} !px-2 !py-1 !text-xs`}
            onClick={verTodo}
            disabled={!enZoom}
            title="0"
          >
            Ver todo
          </button>
        </div>
      </div>

      <div ref={marco} className="relative w-full select-none" style={{ height: ALTO }}>
        <canvas
          ref={lienzoOnda}
          className="absolute inset-0 h-full w-full rounded-md"
          aria-hidden="true"
        />
        <canvas
          ref={lienzoCapa}
          className="absolute inset-0 h-full w-full touch-none"
          style={{ cursor: 'text' }}
          role="img"
          aria-label="Onda del audio. Arrastra para seleccionar; clic para poner el cursor."
          onPointerDown={alPulsar}
          onPointerMove={alMover}
          onPointerUp={alSoltar}
          onPointerCancel={() => {
            arrastre.current = null;
          }}
          onDoubleClick={seleccionarTodo}
        />
      </div>

      {enZoom && (
        <input
          type="range"
          aria-label="Desplazar la vista"
          className="w-full accent-acento"
          min={0}
          max={Math.max(0, duracion - vista.duracion)}
          step={vista.duracion / 200}
          value={vista.inicio}
          onChange={(evento) => setVista(ajustarVista(Number(evento.target.value), vista.duracion))}
        />
      )}

      <p className="text-xs text-texto-suave">
        Arrastrar: seleccionar · Clic: cursor · Bordes o Mayús + clic: ajustar la selección · Doble
        clic o ⌘A: todo · Rueda: zoom (con Mayús, desplazar) · Espacio: reproducir · L: bucle · ⌘X
        ⌘C ⌘V: cortar, copiar, pegar{portapapeles !== null ? ' (hay algo copiado)' : ''} · Supr:
        borrar · Mayús + Supr: quedarse con la selección · ⌘Z / ⌘⇧Z: deshacer y rehacer · Inicio /
        Fin · + − 0: zoom
      </p>
    </section>
  );
};
