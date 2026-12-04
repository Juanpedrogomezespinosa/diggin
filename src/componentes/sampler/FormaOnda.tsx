import { useStore } from '@nanostores/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import WaveSurfer from 'wavesurfer.js';
import RegionsPlugin from 'wavesurfer.js/plugins/regions';
import { claseBoton, clasePanel } from '@/componentes/ui/clases';
import { detener, obtenerDecodificado, posicionReproduccion } from '@/lib/audio/motor';
import { compasEn, duracionCompasMedia, lineasRejilla, pulsoMasCercano } from '@/lib/audio/rejilla';
import type { Corte } from '@/lib/proyecto/formato';
import {
  $archivos,
  $bucle,
  $corteSeleccionado,
  $corteSonando,
  $cortesMarcados,
  $proyecto,
  alternarBucle,
  alternarIman,
  alternarMarca,
  alternarMarcarTodos,
  anadirCorte,
  cambiarDesfase,
  audioPrincipal,
  borrarCorte,
  borrarMarcados,
  deshacer,
  detenerCorte,
  escucharCorte,
  moverCorte,
  moverPulso,
  quitarMarcas,
  AUDIO_ENTERO,
  hayTransformacion,
  reproducirAudioProcesado,
  recortarAlCorteElegido,
  recortarAudio,
  exportarRecorte,
  editarEnEditor,
  rejillaDe,
  zonaDe,
  seleccionarCorte,
} from '@/stores/sampler';
import { tecladoDe } from '@/stores/ventanas';

type Regiones = ReturnType<typeof RegionsPlugin.create>;

// Wavesurfer dibuja dentro de un shadow DOM: ahí no llegan las clases de Tailwind,
// así que la rejilla y las regiones usan estos colores de la paleta en línea.
const COLORES = {
  onda: '#968e84',
  progreso: '#eba26f',
  cursor: '#efece6',
  texto: '#efece6',
  lineaCompas: 'rgba(239, 236, 230, 0.32)',
  lineaPulso: 'rgba(239, 236, 230, 0.09)',
  // Dos tonos alternos para distinguir cortes contiguos
  limpio: ['rgba(107, 142, 107, 0.30)', 'rgba(107, 142, 107, 0.18)'],
  limpioSeleccionado: 'rgba(107, 142, 107, 0.55)',
  normal: ['rgba(217, 119, 54, 0.16)', 'rgba(217, 119, 54, 0.07)'],
  normalSeleccionado: 'rgba(217, 119, 54, 0.38)',
  bordeCorte: 'rgba(239, 236, 230, 0.55)',
  nuevo: 'rgba(227, 184, 102, 0.35)',
  bordeSeleccion: '#d97736',
  marcaInicio: '#d97736',
  // Fuera del recorte: casi negro, para que se vea que esa parte no cuenta
  fueraRecorte: 'rgba(14, 12, 11, 0.72)',
  tiradorRecorte: '#efece6',
  // Cortes marcados para exportar o borrar juntos: una franja arriba y un tono más claro
  marcado: 'rgba(227, 184, 102, 0.28)',
  franjaMarcado: '#e3b866',
};

/** Atributo que identifica la marca del compás 1 dentro del shadow DOM de wavesurfer. */
const ATRIBUTO_MARCA = 'data-marca-inicio';
/** Atributo de los tiradores del recorte; su valor dice qué borde es. */
const ATRIBUTO_TIRADOR = 'data-tirador-recorte';
type BordeRecorte = 'inicio' | 'fin';

const formatearDesplazamiento = (segundos: number): string => {
  const ms = Math.round(segundos * 1000);
  return `${ms > 0 ? '+' : ''}${ms} ms`;
};

const ALTURA_ONDA = 160;
/** Píxeles que hay que arrastrar para que empiece a dibujarse un corte (menos es un clic). */
const UMBRAL_ARRASTRE = 5;
/** Distancia en píxeles a la que Alt + arrastrar agarra una línea de pulso. */
const DISTANCIA_AGARRE_PULSO = 12;
/** Zoom máximo en píxeles por segundo: a 90 BPM, una semicorchea mide unos 170 px. */
const ZOOM_MAXIMO = 1000;
/** Cuánto amplía o reduce cada pulsación de RePág / AvPág. */
const PASO_ZOOM_TECLA = 1.5;
/** Sensibilidad de la rueda: un golpe de rueda (unos 100 px) amplía o reduce un 20 %. */
const SENSIBILIDAD_RUEDA = 0.002;

/** m:ss.mmm, para ver el tiempo con precisión de milisegundos. */
const formatearPreciso = (segundos: number): string => {
  const minutos = Math.floor(segundos / 60);
  const resto = segundos - minutos * 60;
  return `${minutos}:${resto.toFixed(3).padStart(6, '0')}`;
};

const etiquetaRegion = (corte: Corte): HTMLElement => {
  const elemento = document.createElement('span');
  elemento.textContent = corte.nombre;
  Object.assign(elemento.style, {
    display: 'block',
    padding: '2px 5px',
    fontSize: '11px',
    lineHeight: '1.3',
    color: COLORES.texto,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    fontFamily: 'system-ui, sans-serif',
  });
  return elemento;
};

/** Tipos de <input> en los que no se escribe: los atajos funcionan aunque tengan el foco. */
const INPUTS_SIN_ESCRITURA = new Set(['file', 'checkbox', 'radio', 'button', 'submit', 'reset']);

/** true si el teclado está escribiendo en un campo (y los atajos no deben actuar). */
const esCampoDeEscritura = (destino: EventTarget | null): boolean =>
  (destino instanceof HTMLInputElement && !INPUTS_SIN_ESCRITURA.has(destino.type)) ||
  destino instanceof HTMLTextAreaElement ||
  destino instanceof HTMLSelectElement ||
  (destino instanceof HTMLElement && destino.isContentEditable);

/** Ancho mínimo en pantalla para rotular un corte; con menos, los nombres se amontonan. */
const ANCHO_MINIMO_ETIQUETA = 40;

/** Forma de onda con la rejilla de compases y los cortes como regiones. */
export const FormaOnda = () => {
  const proyecto = useStore($proyecto);
  const archivos = useStore($archivos);
  const seleccionado = useStore($corteSeleccionado);
  const bucle = useStore($bucle);
  const corteSonando = useStore($corteSonando);
  const marcados = useStore($cortesMarcados);
  const contenedor = useRef<HTMLDivElement>(null);
  const onda = useRef<WaveSurfer | null>(null);
  const regiones = useRef<Regiones | null>(null);
  const capaRejilla = useRef<HTMLDivElement | null>(null);
  const marcaInicio = useRef<HTMLDivElement | null>(null);
  /** Recoloca las sombras y los tiradores del recorte; lo usa el arrastre para ir en vivo. */
  const pintarRecorte = useRef<((inicio: number, fin: number) => void) | null>(null);
  const [listo, setListo] = useState(false);
  // Copia de "listo" para los manejadores creados una sola vez
  const listoRef = useRef(false);
  useEffect(() => {
    listoRef.current = listo;
  }, [listo]);
  const [sonando, setSonando] = useState(false);
  const [tiempo, setTiempo] = useState(0);
  const [zoom, setZoom] = useState(0);
  // Copia del zoom para la rueda: varios golpes seguidos se acumulan antes de volver a pintar
  const zoomRef = useRef(0);
  // Punto que debe quedarse quieto en pantalla al ampliar: un segundo del audio y su x visible
  const anclaZoom = useRef<{ tiempo: number; x: number } | null>(null);

  /**
   * Amplía (factor > 1) o reduce (factor < 1) manteniendo `tiempo` en la posición `x` de la vista.
   * Solo usa refs y el setter, así que sirve también en los manejadores creados una vez.
   */
  const ampliar = (factor: number, tiempo: number, x: number): void => {
    const instancia = onda.current;
    const caja = contenedor.current;
    if (instancia === null || caja === null || !listoRef.current) return;
    const duracionTotal = instancia.getDuration();
    if (duracionTotal <= 0) return;
    // Con zoom 0, wavesurfer encaja todo el audio en el ancho visible
    const ajuste = caja.clientWidth / duracionTotal;
    const nuevo = Math.min(ZOOM_MAXIMO, Math.max(zoomRef.current, ajuste) * factor);
    const valor = nuevo <= ajuste * 1.01 ? 0 : Math.round(nuevo);
    if (valor === zoomRef.current) return;
    anclaZoom.current = { tiempo, x };
    zoomRef.current = valor;
    setZoom(valor);
  };

  /** Parte del audio que suena al reproducirlo entero: el recorte, o todo. */
  const zonaActual = (): { inicio: number; fin: number } => {
    const actual = audioPrincipal($proyecto.get());
    return actual === undefined ? { inicio: 0, fin: 0 } : zonaDe(actual);
  };

  /** Para lo que suene y reproduce el audio (o el recorte) desde su comienzo. */
  const reproducirDesdeInicio = (): void => {
    const instancia = onda.current;
    if (instancia === null || !listoRef.current) return;
    detenerCorte();
    detener();
    const { inicio, fin } = zonaActual();
    instancia.setTime(inicio);
    if (inicio === 0) instancia.setScroll(0);
    // Con otro tempo u otro tono suena el audio procesado, no el de la onda
    if (hayTransformacion($proyecto.get())) reproducirAudioProcesado(inicio);
    else void instancia.play(inicio, fin);
  };

  /** Reproducir / pausa del audio entero, sin salir del recorte. */
  const alternarReproduccion = (): void => {
    const instancia = onda.current;
    if (instancia === null || !listoRef.current) return;
    if ($corteSonando.get() === AUDIO_ENTERO) {
      detenerCorte();
      return;
    }
    detener();
    if (instancia.isPlaying()) {
      instancia.pause();
      return;
    }
    const { inicio, fin } = zonaActual();
    const ahora = instancia.getCurrentTime();
    if (hayTransformacion($proyecto.get())) {
      reproducirAudioProcesado(ahora);
      return;
    }
    // Desde donde está el cursor si cae dentro; si no, desde el comienzo del recorte
    void instancia.play(ahora >= inicio && ahora < fin - 0.05 ? ahora : inicio, fin);
  };

  const audio = audioPrincipal(proyecto);
  const archivo = audio === undefined ? undefined : archivos.get(audio.id);

  // Se crea una sola vez; el audio se carga aparte
  useEffect(() => {
    if (contenedor.current === null) return;
    const plugin = RegionsPlugin.create();
    const instancia = WaveSurfer.create({
      container: contenedor.current,
      height: ALTURA_ONDA,
      waveColor: COLORES.onda,
      progressColor: COLORES.progreso,
      cursorColor: COLORES.cursor,
      cursorWidth: 1,
      normalize: true,
      // Arrastrar sobre la onda dibuja un corte nuevo, así que no sirve para buscar
      dragToSeek: false,
      autoScroll: true,
      plugins: [plugin],
    });
    instancia.on('play', () => {
      // La onda y el motor de cortes no suenan a la vez
      detenerCorte();
      setSonando(true);
    });
    instancia.on('pause', () => setSonando(false));
    instancia.on('finish', () => setSonando(false));
    instancia.on('timeupdate', setTiempo);
    const existe = (id: string): boolean =>
      $proyecto.get()?.cortes.some((corte) => corte.id === id) === true;
    plugin.on('region-clicked', (region, evento) => {
      evento.stopPropagation();
      if (Date.now() < ignorarClicHasta) return;
      // ⌘/Ctrl + clic: marcar o desmarcar, sin elegirlo ni moverse
      if (evento.metaKey || evento.ctrlKey) {
        alternarMarca(region.id);
        return;
      }
      seleccionarCorte(region.id);
      if ($bucle.get()) escucharCorte(region.id, true);
      else instancia.setTime(region.start);
    });
    plugin.on('region-double-clicked', (region, evento) => {
      evento.stopPropagation();
      escucharCorte(region.id);
    });
    plugin.on('region-updated', (region) => {
      if (existe(region.id)) moverCorte(region.id, region.start, region.end);
    });

    // Arrastrar para crear un corte. No se usa la selección por arrastre de wavesurfer
    // porque cada región bloquea el arrastre aunque no se pueda mover, y con cortes
    // contiguos no quedaría ningún hueco libre donde arrastrar.
    const anfitrion = contenedor.current;
    let arrastre: { x0: number; t0: number; previa: HTMLDivElement | null } | null = null;
    // Arrastre de la marca del compás 1: mueve la rejilla y, al soltar, todos los cortes
    let arrastreMarca: { x0: number; t0: number; desfase0: number; movido: boolean } | null = null;
    let ignorarClicHasta = 0;

    const tiempoEn = (clientX: number): number => {
      const caja = instancia.getWrapper().getBoundingClientRect();
      const proporcion = Math.min(1, Math.max(0, (clientX - caja.left) / caja.width));
      return proporcion * instancia.getDuration();
    };
    /** true si el puntero está sobre el corte elegido, que se mueve y redimensiona él solo. */
    const sobreCorteElegido = (evento: PointerEvent): boolean => {
      const elegido = $corteSeleccionado.get();
      return (
        elegido !== null &&
        evento
          .composedPath()
          .some(
            (nodo) =>
              nodo instanceof HTMLElement &&
              (nodo.getAttribute('part') ?? '').split(' ').includes(elegido),
          )
      );
    };
    /** Borde del recorte cuyo tirador está bajo el puntero, o null. */
    const tiradorBajo = (evento: PointerEvent): BordeRecorte | null => {
      for (const nodo of evento.composedPath()) {
        if (!(nodo instanceof HTMLElement)) continue;
        const borde = nodo.getAttribute(ATRIBUTO_TIRADOR);
        if (borde === 'inicio' || borde === 'fin') return borde;
      }
      return null;
    };
    let arrastreRecorte: { borde: BordeRecorte; inicio: number; fin: number } | null = null;
    const sobreMarca = (evento: PointerEvent): boolean =>
      evento
        .composedPath()
        .some((nodo) => nodo instanceof HTMLElement && nodo.hasAttribute(ATRIBUTO_MARCA));
    const desfaseActual = (): number => audioPrincipal($proyecto.get())?.desfaseInicio ?? 0;
    /** Pulsos detectados, si la rejilla sigue la música. */
    const pulsosMusica = (): readonly number[] | null => {
      const audio = audioPrincipal($proyecto.get());
      return audio?.rejilla === 'musica' ? audio.pulsos : null;
    };
    const pixelesPorSegundo = (): number =>
      instancia.getWrapper().clientWidth / Math.max(instancia.getDuration(), 0.001);
    // Alt + arrastrar cerca de una línea de pulso: corregir ese pulso
    let arrastrePulso: { indice: number; linea: HTMLDivElement } | null = null;

    const alPulsarPuntero = (evento: PointerEvent): void => {
      if (evento.button !== 0 || !listoRef.current) return;
      const pulsos = pulsosMusica();
      if (evento.altKey && pulsos !== null && pulsos.length > 0) {
        const tiempo = tiempoEn(evento.clientX);
        const indice = pulsoMasCercano(pulsos, tiempo);
        const distancia = Math.abs((pulsos[indice] ?? 0) - tiempo) * pixelesPorSegundo();
        if (distancia <= DISTANCIA_AGARRE_PULSO) {
          evento.stopPropagation();
          evento.preventDefault();
          const linea = document.createElement('div');
          Object.assign(linea.style, {
            position: 'absolute',
            top: '0',
            bottom: '0',
            width: '2px',
            marginLeft: '-1px',
            left: `${((pulsos[indice] ?? 0) / instancia.getDuration()) * 100}%`,
            background: COLORES.marcaInicio,
            pointerEvents: 'none',
            zIndex: '8',
          });
          instancia.getWrapper().append(linea);
          arrastrePulso = { indice, linea };
          return;
        }
      }
      const borde = tiradorBajo(evento);
      if (borde !== null) {
        evento.stopPropagation();
        evento.preventDefault();
        const actual = audioPrincipal($proyecto.get());
        if (actual === undefined) return;
        arrastreRecorte = { borde, ...zonaDe(actual) };
        return;
      }
      if (sobreMarca(evento)) {
        // Que no llegue a wavesurfer: ni busca, ni mueve cortes
        evento.stopPropagation();
        evento.preventDefault();
        arrastreMarca = {
          x0: evento.clientX,
          t0: tiempoEn(evento.clientX),
          desfase0: desfaseActual(),
          movido: false,
        };
        return;
      }
      if (sobreCorteElegido(evento)) return;
      arrastre = { x0: evento.clientX, t0: tiempoEn(evento.clientX), previa: null };
    };
    const alMoverPuntero = (evento: PointerEvent): void => {
      if (arrastreRecorte !== null) {
        evento.preventDefault();
        const tiempo = tiempoEn(evento.clientX);
        // Los bordes no se cruzan: dejan al menos 50 ms entre ellos
        if (arrastreRecorte.borde === 'inicio') {
          arrastreRecorte.inicio = Math.max(0, Math.min(tiempo, arrastreRecorte.fin - 0.05));
        } else {
          arrastreRecorte.fin = Math.min(
            instancia.getDuration(),
            Math.max(tiempo, arrastreRecorte.inicio + 0.05),
          );
        }
        pintarRecorte.current?.(arrastreRecorte.inicio, arrastreRecorte.fin);
        return;
      }
      if (arrastrePulso !== null) {
        evento.preventDefault();
        arrastrePulso.linea.style.left = `${(tiempoEn(evento.clientX) / instancia.getDuration()) * 100}%`;
        return;
      }
      if (arrastreMarca !== null) {
        if (!arrastreMarca.movido && Math.abs(evento.clientX - arrastreMarca.x0) < 2) return;
        arrastreMarca.movido = true;
        evento.preventDefault();
        const duracionTotal = instancia.getDuration();
        const libre = Math.min(
          duracionTotal,
          Math.max(0, arrastreMarca.desfase0 + tiempoEn(evento.clientX) - arrastreMarca.t0),
        );
        // Con la rejilla que sigue la música, la marca salta de pulso en pulso
        const pulsos = pulsosMusica();
        const nuevo =
          pulsos !== null && pulsos.length > 0
            ? (pulsos[pulsoMasCercano(pulsos, libre)] ?? libre)
            : libre;
        const marca = marcaInicio.current;
        if (marca !== null) {
          marca.style.left = `${(nuevo / duracionTotal) * 100}%`;
          const pestana = marca.lastElementChild;
          if (pestana instanceof HTMLElement) {
            pestana.textContent = `1 · ${formatearDesplazamiento(nuevo - arrastreMarca.desfase0)}`;
          }
        }
        // La rejilla fija se mueve con la marca para ver si cuadra antes de soltar
        const px = pixelesPorSegundo();
        if (capaRejilla.current !== null && pulsos === null) {
          capaRejilla.current.style.transform = `translateX(${(nuevo - arrastreMarca.desfase0) * px}px)`;
        }
        return;
      }
      if (arrastre === null) return;
      if (arrastre.previa === null) {
        if (Math.abs(evento.clientX - arrastre.x0) < UMBRAL_ARRASTRE) return;
        arrastre.previa = document.createElement('div');
        Object.assign(arrastre.previa.style, {
          position: 'absolute',
          top: '0',
          bottom: '0',
          background: COLORES.nuevo,
          border: `1px dashed ${COLORES.bordeSeleccion}`,
          pointerEvents: 'none',
          zIndex: '6',
        });
        instancia.getWrapper().append(arrastre.previa);
      }
      evento.preventDefault();
      const duracionTotal = instancia.getDuration();
      const t1 = tiempoEn(evento.clientX);
      arrastre.previa.style.left = `${(Math.min(arrastre.t0, t1) / duracionTotal) * 100}%`;
      arrastre.previa.style.width = `${(Math.abs(t1 - arrastre.t0) / duracionTotal) * 100}%`;
    };
    const alSoltarPuntero = (evento: PointerEvent): void => {
      if (arrastreRecorte !== null) {
        const { inicio, fin } = arrastreRecorte;
        arrastreRecorte = null;
        ignorarClicHasta = Date.now() + 300;
        recortarAudio({ inicio, fin }, true);
        // Si no ha cambiado nada (o no se acepta), los tiradores vuelven a su sitio
        const actual = audioPrincipal($proyecto.get());
        if (actual !== undefined)
          pintarRecorte.current?.(zonaDe(actual).inicio, zonaDe(actual).fin);
        return;
      }
      if (arrastrePulso !== null) {
        const { indice, linea } = arrastrePulso;
        arrastrePulso = null;
        linea.remove();
        ignorarClicHasta = Date.now() + 300;
        moverPulso(indice, tiempoEn(evento.clientX));
        return;
      }
      if (arrastreMarca !== null) {
        const { desfase0, t0, movido } = arrastreMarca;
        arrastreMarca = null;
        ignorarClicHasta = Date.now() + 300;
        if (capaRejilla.current !== null) capaRejilla.current.style.transform = '';
        if (movido) cambiarDesfase(desfase0 + tiempoEn(evento.clientX) - t0);
        return;
      }
      if (arrastre === null) return;
      const { t0, previa } = arrastre;
      arrastre = null;
      if (previa === null) return;
      previa.remove();
      // El clic que llega al soltar no debe elegir otro corte ni mover el cursor
      ignorarClicHasta = Date.now() + 300;
      anadirCorte(t0, tiempoEn(evento.clientX));
    };
    const alHacerClic = (evento: MouseEvent): void => {
      if (Date.now() < ignorarClicHasta) {
        evento.stopPropagation();
        evento.preventDefault();
      }
    };
    // Rueda vertical: zoom alrededor del ratón. El desplazamiento horizontal sigue moviendo la vista
    const alGirarRueda = (evento: WheelEvent): void => {
      if (Math.abs(evento.deltaY) <= Math.abs(evento.deltaX)) return;
      evento.preventDefault();
      // deltaMode 1: la rueda cuenta en líneas, no en píxeles
      const delta = evento.deltaMode === 1 ? evento.deltaY * 16 : evento.deltaY;
      const x = evento.clientX - anfitrion.getBoundingClientRect().left;
      ampliar(Math.exp(-delta * SENSIBILIDAD_RUEDA), tiempoEn(evento.clientX), x);
    };
    anfitrion.addEventListener('wheel', alGirarRueda, { passive: false });
    // En fase de captura: llega antes que los manejadores de dentro del shadow DOM
    anfitrion.addEventListener('pointerdown', alPulsarPuntero, true);
    anfitrion.addEventListener('click', alHacerClic, true);
    window.addEventListener('pointermove', alMoverPuntero);
    window.addEventListener('pointerup', alSoltarPuntero);

    onda.current = instancia;
    regiones.current = plugin;
    return () => {
      anfitrion.removeEventListener('wheel', alGirarRueda);
      anfitrion.removeEventListener('pointerdown', alPulsarPuntero, true);
      anfitrion.removeEventListener('click', alHacerClic, true);
      window.removeEventListener('pointermove', alMoverPuntero);
      window.removeEventListener('pointerup', alSoltarPuntero);
      instancia.destroy();
      onda.current = null;
      regiones.current = null;
      capaRejilla.current = null;
    };
  }, []);

  // Carga el audio con los picos ya decodificados por el motor, para no decodificarlo dos veces
  useEffect(() => {
    const instancia = onda.current;
    if (instancia === null || audio === undefined || archivo === undefined) return;
    const buffer = obtenerDecodificado(audio.id);
    if (buffer === undefined) return;
    setListo(false);
    capaRejilla.current?.remove();
    capaRejilla.current = null;
    let cancelado = false;
    instancia
      .loadBlob(archivo, [buffer.getChannelData(0)], buffer.duration)
      .then(() => {
        if (!cancelado) setListo(true);
      })
      .catch(() => {
        // Si se cambia de audio a mitad de carga, wavesurfer cancela la anterior
      });
    return () => {
      cancelado = true;
    };
  }, [audio?.id, archivo]);

  useEffect(() => {
    const instancia = onda.current;
    if (!listo || instancia === null) return;
    zoomRef.current = zoom;
    instancia.zoom(zoom);
    const ancla = anclaZoom.current;
    anclaZoom.current = null;
    if (ancla === null) return;
    const colocar = (): void => {
      const px = instancia.getWrapper().clientWidth / Math.max(instancia.getDuration(), 0.001);
      instancia.setScroll(Math.max(0, ancla.tiempo * px - ancla.x));
    };
    colocar();
    // wavesurfer vuelve a pintar en el siguiente fotograma y puede mover el scroll: se repite
    const marco = requestAnimationFrame(colocar);
    return () => cancelAnimationFrame(marco);
  }, [zoom, listo]);

  // Rejilla: una línea por pulso y una más marcada por compás, con su número
  const tempo = proyecto?.tempo;
  const desfase = audio?.desfaseInicio ?? 0;
  const duracion = audio?.duracionSegundos ?? 0;
  // Solo cambia si cambian el tempo o el audio (pulsos, inicio), no al editar cortes
  const rejilla = useMemo(() => rejillaDe(proyecto), [tempo, audio]);
  useEffect(() => {
    const instancia = onda.current;
    if (!listo || instancia === null || rejilla === null || duracion <= 0) return;
    capaRejilla.current?.remove();
    const capa = document.createElement('div');
    Object.assign(capa.style, {
      position: 'absolute',
      inset: '0',
      pointerEvents: 'none',
      zIndex: '4',
    });

    const ancho = instancia.getWrapper().clientWidth;
    const pixelesCompas = (duracionCompasMedia(rejilla, duracion) / duracion) * ancho;
    // Con poco zoom no caben todos los números: se rotula uno de cada 2, 4, 8…
    let cadaCuantos = 1;
    while (pixelesCompas * cadaCuantos < 28) cadaCuantos *= 2;
    const dibujarPulsos = pixelesCompas / rejilla.pulsosPorCompas >= 6;

    for (const linea of lineasRejilla(duracion, rejilla)) {
      if (!linea.esCompas && !dibujarPulsos) continue;
      const marca = document.createElement('div');
      Object.assign(marca.style, {
        position: 'absolute',
        top: '0',
        bottom: '0',
        left: `${(linea.tiempo / duracion) * 100}%`,
        width: '1px',
        background: linea.esCompas ? COLORES.lineaCompas : COLORES.lineaPulso,
      });
      capa.append(marca);
      if (linea.esCompas && linea.compas >= 1 && (linea.compas - 1) % cadaCuantos === 0) {
        const numero = document.createElement('span');
        numero.textContent = String(linea.compas);
        Object.assign(numero.style, {
          position: 'absolute',
          bottom: '2px',
          left: `calc(${(linea.tiempo / duracion) * 100}% + 3px)`,
          fontSize: '10px',
          color: COLORES.texto,
          opacity: '0.6',
          fontFamily: 'ui-monospace, monospace',
        });
        capa.append(numero);
      }
    }
    instancia.getWrapper().append(capa);
    capaRejilla.current = capa;
  }, [listo, rejilla, duracion, zoom]);

  // Marca del compás 1: se arrastra para mover la rejilla y todos los cortes a la vez
  useEffect(() => {
    const instancia = onda.current;
    if (!listo || instancia === null || duracion <= 0) return;
    const marca = document.createElement('div');
    marca.setAttribute(ATRIBUTO_MARCA, '');
    marca.title =
      'Inicio del compás 1. Arrástralo hasta el primer golpe: la rejilla y todos los cortes se mueven con él';
    Object.assign(marca.style, {
      position: 'absolute',
      top: '0',
      bottom: '0',
      left: `${(desfase / duracion) * 100}%`,
      width: '11px',
      marginLeft: '-5px',
      cursor: 'ew-resize',
      zIndex: '7',
    });
    const linea = document.createElement('div');
    Object.assign(linea.style, {
      position: 'absolute',
      top: '0',
      bottom: '0',
      left: '5px',
      width: '2px',
      background: COLORES.marcaInicio,
      pointerEvents: 'none',
    });
    const pestana = document.createElement('div');
    pestana.textContent = '1';
    Object.assign(pestana.style, {
      position: 'absolute',
      top: '0',
      left: '5px',
      padding: '1px 5px',
      borderRadius: '0 3px 3px 0',
      background: COLORES.marcaInicio,
      color: '#fff',
      fontSize: '10px',
      fontFamily: 'ui-monospace, monospace',
      whiteSpace: 'nowrap',
      pointerEvents: 'none',
    });
    marca.append(linea, pestana);
    instancia.getWrapper().append(marca);
    marcaInicio.current = marca;
    return () => {
      marca.remove();
      marcaInicio.current = null;
    };
  }, [listo, desfase, duracion, zoom]);

  // Recorte: lo de fuera se oscurece y dos tiradores abajo mueven sus bordes
  const recorteInicio = audio?.recorte?.inicio ?? 0;
  const recorteFin = audio?.recorte?.fin ?? duracion;
  useEffect(() => {
    const instancia = onda.current;
    if (!listo || instancia === null || duracion <= 0) return;
    const porcentaje = (tiempo: number): string => `${(tiempo / duracion) * 100}%`;
    const sombra = (): HTMLDivElement => {
      const elemento = document.createElement('div');
      Object.assign(elemento.style, {
        position: 'absolute',
        top: '0',
        bottom: '0',
        background: COLORES.fueraRecorte,
        pointerEvents: 'none',
        zIndex: '5',
      });
      return elemento;
    };
    const tirador = (borde: BordeRecorte): HTMLDivElement => {
      // Solo la pestaña de abajo se agarra: así no estorba a la marca del compás 1
      const elemento = document.createElement('div');
      elemento.setAttribute(ATRIBUTO_TIRADOR, borde);
      elemento.title =
        borde === 'inicio'
          ? 'Inicio del recorte: arrástralo para quedarte solo con una parte del audio'
          : 'Fin del recorte: arrástralo para quedarte solo con una parte del audio';
      Object.assign(elemento.style, {
        position: 'absolute',
        bottom: '0',
        height: '18px',
        width: '16px',
        marginLeft: borde === 'inicio' ? '0' : '-16px',
        cursor: 'ew-resize',
        zIndex: '7',
      });
      const linea = document.createElement('div');
      Object.assign(linea.style, {
        position: 'absolute',
        bottom: '0',
        height: '9999px',
        width: '2px',
        [borde === 'inicio' ? 'left' : 'right']: '0',
        background: COLORES.tiradorRecorte,
        opacity: '0.7',
        pointerEvents: 'none',
      });
      const pestana = document.createElement('div');
      pestana.textContent = borde === 'inicio' ? '[' : ']';
      Object.assign(pestana.style, {
        position: 'absolute',
        inset: '0',
        borderRadius: borde === 'inicio' ? '0 3px 0 0' : '3px 0 0 0',
        background: COLORES.tiradorRecorte,
        color: '#1a1714',
        fontSize: '11px',
        fontWeight: '700',
        lineHeight: '18px',
        textAlign: 'center',
        fontFamily: 'ui-monospace, monospace',
        pointerEvents: 'none',
      });
      elemento.append(linea, pestana);
      return elemento;
    };
    const antes = sombra();
    const despues = sombra();
    const tiradorInicio = tirador('inicio');
    const tiradorFin = tirador('fin');
    const pintar = (inicio: number, fin: number): void => {
      antes.style.left = '0';
      antes.style.width = porcentaje(inicio);
      despues.style.left = porcentaje(fin);
      despues.style.right = '0';
      tiradorInicio.style.left = porcentaje(inicio);
      tiradorFin.style.left = porcentaje(fin);
    };
    pintar(recorteInicio, recorteFin);
    instancia.getWrapper().append(antes, despues, tiradorInicio, tiradorFin);
    pintarRecorte.current = pintar;
    return () => {
      for (const elemento of [antes, despues, tiradorInicio, tiradorFin]) elemento.remove();
      pintarRecorte.current = null;
    };
  }, [listo, recorteInicio, recorteFin, duracion, zoom]);

  // Si el audio entero está sonando y se sale del recorte (porque ha cambiado), se para
  useEffect(() => {
    const instancia = onda.current;
    if (instancia === null || !instancia.isPlaying()) return;
    const ahora = instancia.getCurrentTime();
    if (ahora < recorteInicio || ahora >= recorteFin) instancia.pause();
  }, [recorteInicio, recorteFin]);

  // Cortes como regiones. Se redibujan enteros: son pocos y así no se desincronizan
  const cortes = proyecto?.cortes;
  useEffect(() => {
    const plugin = regiones.current;
    const instancia = onda.current;
    if (!listo || plugin === null || instancia === null || cortes === undefined) return;
    plugin.clearRegions();
    const pixelesPorSegundo = instancia.getWrapper().clientWidth / Math.max(duracion, 0.001);
    cortes.forEach((corte, indice) => {
      const elegido = corte.id === seleccionado;
      const marcado = marcados.has(corte.id);
      const tono = indice % 2;
      const region = plugin.addRegion({
        id: corte.id,
        start: corte.inicio,
        end: corte.fin,
        // Solo el corte elegido se mueve; arrastrar sobre los demás dibuja uno nuevo
        drag: elegido,
        resize: elegido,
        ...((corte.fin - corte.inicio) * pixelesPorSegundo >= ANCHO_MINIMO_ETIQUETA
          ? { content: etiquetaRegion(corte) }
          : {}),
        // Las etiquetas no se apilan en varias filas: con muchos cortes taparían la onda
        avoidOverlapping: false,
        color: corte.limpio
          ? elegido
            ? COLORES.limpioSeleccionado
            : (COLORES.limpio[tono] ?? '')
          : elegido
            ? COLORES.normalSeleccionado
            : marcado
              ? COLORES.marcado
              : (COLORES.normal[tono] ?? ''),
      });
      if (region.element !== null) {
        region.element.style.borderLeft = `1px solid ${COLORES.bordeCorte}`;
        const sombras = [
          ...(marcado ? [`inset 0 4px 0 0 ${COLORES.franjaMarcado}`] : []),
          ...(elegido ? [`inset 0 0 0 1px ${COLORES.bordeSeleccion}`] : []),
        ];
        if (sombras.length > 0) region.element.style.boxShadow = sombras.join(', ');
        if (elegido) {
          // Si se solapa con otros cortes, el elegido queda encima para poder moverlo
          region.element.style.zIndex = '3';
        }
      }
    });
  }, [listo, cortes, seleccionado, marcados, zoom, duracion]);

  // Mientras suena un corte, el cursor de la onda lo sigue y la vista viaja hasta él
  useEffect(() => {
    const instancia = onda.current;
    const caja = contenedor.current;
    if (corteSonando === null || instancia === null || caja === null) return;
    instancia.pause();
    const pixelesPorSegundo = (): number =>
      instancia.getWrapper().clientWidth / Math.max(instancia.getDuration(), 0.001);

    const corte = $proyecto.get()?.cortes.find((candidato) => candidato.id === corteSonando);
    if (corte !== undefined) {
      const px = pixelesPorSegundo();
      const visible = caja.clientWidth;
      const izquierda = corte.inicio * px;
      const derecha = corte.fin * px;
      const desplazado = instancia.getScroll();
      if (izquierda < desplazado || derecha > desplazado + visible) {
        // Si cabe, queda centrado; si no, se ve desde su principio
        instancia.setScroll(
          derecha - izquierda < visible
            ? (izquierda + derecha) / 2 - visible / 2
            : izquierda - visible * 0.05,
        );
      }
    }

    let marco = 0;
    const seguir = (): void => {
      const posicion = posicionReproduccion();
      if (posicion !== null) {
        instancia.setTime(posicion);
        const x = posicion * pixelesPorSegundo();
        const desplazado = instancia.getScroll();
        if (x < desplazado || x > desplazado + caja.clientWidth) {
          instancia.setScroll(x - caja.clientWidth * 0.1);
        }
      }
      marco = requestAnimationFrame(seguir);
    };
    marco = requestAnimationFrame(seguir);
    return () => cancelAnimationFrame(marco);
  }, [corteSonando]);

  // Atajos de teclado del sampler (no se activan mientras se escribe en un campo)
  useEffect(() => {
    const alPulsar = (evento: KeyboardEvent): void => {
      // En el estudio, las teclas son de la ventana con teclado propio que esté delante
      if (!tecladoDe('sampler')) return;
      const destino = evento.target;
      if (esCampoDeEscritura(destino)) return;
      const elegido = $corteSeleccionado.get();
      const cortes = $proyecto.get()?.cortes ?? [];

      if ((evento.metaKey || evento.ctrlKey) && evento.key.toLowerCase() === 'z') {
        evento.preventDefault();
        deshacer();
        return;
      }
      // ⌘A: marcar todos los cortes (o ninguno, si ya lo están)
      if ((evento.metaKey || evento.ctrlKey) && evento.key.toLowerCase() === 'a') {
        if (cortes.length === 0) return;
        evento.preventDefault();
        alternarMarcarTodos();
        return;
      }
      // Mayús + Supr: borrar los marcados
      if (
        evento.shiftKey &&
        (evento.key === 'Delete' || evento.key === 'Backspace') &&
        $cortesMarcados.get().size > 0
      ) {
        evento.preventDefault();
        borrarMarcados();
        return;
      }
      // RePág / AvPág: zoom alrededor del corte elegido (o del cursor). Se puede mantener pulsada
      if (
        (evento.key === 'PageUp' || evento.key === 'PageDown') &&
        !evento.metaKey &&
        !evento.ctrlKey
      ) {
        evento.preventDefault();
        const instancia = onda.current;
        const caja = contenedor.current;
        if (instancia === null || caja === null) return;
        const corte = cortes.find((candidato) => candidato.id === elegido);
        const tiempo =
          corte === undefined ? instancia.getCurrentTime() : (corte.inicio + corte.fin) / 2;
        ampliar(
          evento.key === 'PageUp' ? PASO_ZOOM_TECLA : 1 / PASO_ZOOM_TECLA,
          tiempo,
          caja.clientWidth / 2,
        );
        return;
      }
      if (evento.metaKey || evento.ctrlKey || evento.altKey || evento.repeat) return;

      switch (evento.key) {
        case ' ': {
          evento.preventDefault();
          if ($corteSonando.get() !== null) {
            detenerCorte();
            return;
          }
          alternarReproduccion();
          return;
        }
        case 'Home':
          evento.preventDefault();
          reproducirDesdeInicio();
          return;
        case 'Escape':
          detenerCorte();
          onda.current?.pause();
          quitarMarcas();
          return;
        case 'x':
        case 'X':
          if (elegido !== null) alternarMarca(elegido);
          return;
        case 'l':
        case 'L':
          alternarBucle();
          return;
        case 'm':
        case 'M':
          alternarIman();
          return;
        case 'Enter':
          // En un botón, Enter es para el botón
          if (elegido !== null && !(destino instanceof HTMLButtonElement)) {
            escucharCorte(elegido);
          }
          return;
        case 'Delete':
        case 'Backspace':
          if (elegido !== null) {
            evento.preventDefault();
            borrarCorte(elegido);
          }
          return;
        case 'ArrowLeft':
        case 'ArrowRight': {
          // Pasa al corte anterior o siguiente; con el bucle activo, suena al momento
          if (cortes.length === 0) return;
          evento.preventDefault();
          const indice = cortes.findIndex((corte) => corte.id === elegido);
          const siguiente =
            evento.key === 'ArrowRight'
              ? Math.min(cortes.length - 1, indice + 1)
              : Math.max(0, indice === -1 ? 0 : indice - 1);
          const corte = cortes[siguiente];
          if (corte === undefined) return;
          seleccionarCorte(corte.id);
          if ($bucle.get()) escucharCorte(corte.id, true);
          else onda.current?.setTime(corte.inicio);
          return;
        }
      }
    };
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  }, []);

  // El margen evita que el inicio exacto de un compás cuente como el anterior por redondeo
  const compasActual = rejilla === null ? null : compasEn(tiempo, rejilla);

  return (
    <section
      aria-label="Forma de onda"
      className={`${clasePanel} ${audio === undefined ? 'hidden' : ''}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            className={claseBoton}
            disabled={!listo}
            onClick={alternarReproduccion}
          >
            {sonando || corteSonando === AUDIO_ENTERO ? 'Pausa' : 'Reproducir'}
          </button>
          <button
            type="button"
            className={claseBoton}
            disabled={!listo}
            onClick={reproducirDesdeInicio}
            title="Reproduce el audio completo desde el principio (tecla Inicio)"
          >
            ⏮ Desde el inicio
          </button>
          <button
            type="button"
            aria-pressed={bucle}
            className={`${claseBoton} ${bucle ? '!border-acento !bg-acento/20 !text-acento-claro' : ''}`}
            onClick={alternarBucle}
            title="Con el bucle activo, cada corte que elijas suena en bucle (tecla L)"
          >
            Bucle {bucle ? 'activado' : 'desactivado'}
          </button>
          {corteSonando !== null && (
            <button type="button" className={claseBoton} onClick={detenerCorte}>
              {corteSonando === AUDIO_ENTERO ? 'Parar' : 'Parar corte'}
            </button>
          )}
          <span className="font-mono text-sm" aria-live="off">
            {formatearPreciso(tiempo)}
            {compasActual !== null && compasActual >= 1 && (
              <span className="text-texto-suave"> · compás {compasActual}</span>
            )}
          </span>
        </div>
        <label className="flex items-center gap-2 text-sm text-texto-suave">
          Zoom
          <input
            type="range"
            min={0}
            max={ZOOM_MAXIMO}
            step={1}
            value={zoom}
            onChange={(evento) => setZoom(Number(evento.target.value))}
            title="También con la rueda del ratón o RePág / AvPág"
            className="w-40 accent-acento"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-texto-suave">Recorte:</span>
        <span className="font-mono text-xs">
          {audio?.recorte === null || audio?.recorte === undefined
            ? 'audio entero'
            : `${formatearPreciso(audio.recorte.inicio)} – ${formatearPreciso(audio.recorte.fin)}`}
        </span>
        <button
          type="button"
          className={`${claseBoton} !px-2 !py-1 !text-xs`}
          disabled={!listo || seleccionado === null}
          onClick={recortarAlCorteElegido}
          title="Te quedas solo con el trozo del corte elegido. El audio original no se pierde"
        >
          Recortar al corte elegido
        </button>
        {audio?.recorte != null && (
          <>
            <button
              type="button"
              className={`${claseBoton} !px-2 !py-1 !text-xs`}
              onClick={() => recortarAudio(null)}
              title="Vuelve al audio entero"
            >
              Quitar recorte
            </button>
            <button
              type="button"
              className={`${claseBoton} !px-2 !py-1 !text-xs`}
              onClick={exportarRecorte}
            >
              Exportar recorte (WAV)
            </button>
          </>
        )}
        <span className="text-xs text-texto-suave">
          o arrastra los tiradores [ ] de abajo de la onda
        </span>
        <button
          type="button"
          className={`${claseBoton} ml-auto !px-2 !py-1 !text-xs`}
          disabled={!listo}
          onClick={() => void editarEnEditor(null)}
          title="Abre el editor con este audio (o la parte recortada), tal como suena"
        >
          Editar en el editor →
        </button>
      </div>

      <div ref={contenedor} className="rounded-md bg-fondo" />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-texto-suave">
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 rounded-sm bg-salvia" />
          Tramo limpio (un solo instrumento)
        </span>
        <span>
          Clic: elegir corte · ⌘/Ctrl + clic o X: marcar · Doble clic o Enter: escucharlo ·
          Arrastrar: nuevo corte · Marca naranja 1: mover el compás 1 · Alt + arrastrar una línea:
          corregir un pulso · Rueda o RePág/AvPág: zoom · ← →: anterior o siguiente · L: bucle ·
          Supr: borrar · ⌘/Ctrl+Z: deshacer · Espacio: todo el audio · Inicio: desde el principio
        </span>
      </div>
    </section>
  );
};
