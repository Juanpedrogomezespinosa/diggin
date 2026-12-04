import { atom } from 'nanostores';

// Ventanas flotantes del escritorio (como las de FL Studio): la playlist hace de fondo y
// el resto de paneles se abren y cierran encima. Posición, tamaño y si están abiertas se
// guardan en el navegador.

export const IDS_VENTANA = [
  'canales',
  'pianoRoll',
  'pads',
  'editorPad',
  'efectos',
  'transporte',
  'resampleo',
] as const;
export type IdVentana = (typeof IDS_VENTANA)[number];

export type EstadoVentana = {
  abierta: boolean;
  x: number;
  y: number;
  ancho: number;
  alto: number;
  maximizada: boolean;
};

type DatosVentana = {
  titulo: string;
  /** Tecla de función que la abre y la cierra, como en FL. */
  tecla: string | null;
  porDefecto: EstadoVentana;
};

const ventana = (
  x: number,
  y: number,
  ancho: number,
  alto: number,
  abierta = false,
): EstadoVentana => ({ abierta, x, y, ancho, alto, maximizada: false });

export const VENTANAS: Record<IdVentana, DatosVentana> = {
  canales: { titulo: 'Channel Rack', tecla: 'F6', porDefecto: ventana(24, 120, 1000, 560, true) },
  pianoRoll: { titulo: 'Piano roll', tecla: 'F7', porDefecto: ventana(60, 140, 1150, 620) },
  pads: { titulo: 'Pads', tecla: null, porDefecto: ventana(1040, 120, 440, 560, true) },
  editorPad: { titulo: 'Editor del pad', tecla: null, porDefecto: ventana(100, 160, 1100, 560) },
  efectos: { titulo: 'Mezclador', tecla: 'F9', porDefecto: ventana(100, 150, 1300, 600) },
  transporte: {
    titulo: 'Grabación, cuantización y MPD',
    tecla: null,
    porDefecto: ventana(40, 110, 1100, 220),
  },
  resampleo: {
    titulo: 'Resamplear y exportar',
    tecla: null,
    porDefecto: ventana(220, 200, 720, 340),
  },
};

/** Tamaño mínimo de una ventana, en píxeles. */
export const MINIMO_VENTANA = { ancho: 320, alto: 160 } as const;

const CLAVE = 'diggin:ventanas';

const leer = (): Record<IdVentana, EstadoVentana> => {
  const porDefecto = Object.fromEntries(
    IDS_VENTANA.map((id) => [id, VENTANAS[id].porDefecto]),
  ) as Record<IdVentana, EstadoVentana>;
  if (typeof localStorage === 'undefined') return porDefecto;
  try {
    const crudo: unknown = JSON.parse(localStorage.getItem(CLAVE) ?? 'null');
    if (typeof crudo !== 'object' || crudo === null) return porDefecto;
    const guardado = crudo as Record<string, unknown>;
    for (const id of IDS_VENTANA) {
      const valor = guardado[id];
      if (typeof valor !== 'object' || valor === null) continue;
      const v = valor as Record<string, unknown>;
      const numero = (clave: string, defecto: number): number =>
        typeof v[clave] === 'number' && Number.isFinite(v[clave]) ? (v[clave] as number) : defecto;
      const base = porDefecto[id];
      porDefecto[id] = {
        abierta: typeof v['abierta'] === 'boolean' ? v['abierta'] : base.abierta,
        x: numero('x', base.x),
        y: numero('y', base.y),
        ancho: Math.max(MINIMO_VENTANA.ancho, numero('ancho', base.ancho)),
        alto: Math.max(MINIMO_VENTANA.alto, numero('alto', base.alto)),
        maximizada: v['maximizada'] === true,
      };
    }
  } catch {
    // Lo guardado no vale: se empieza con las posiciones de siempre
  }
  return porDefecto;
};

export const $ventanas = atom<Record<IdVentana, EstadoVentana>>(leer());
/** Orden de apilado: la última está delante. */
export const $ordenVentanas = atom<readonly IdVentana[]>([...IDS_VENTANA]);
/** F5: oculta todas las ventanas para ver la playlist despejada (y las vuelve a enseñar). */
export const $ventanasOcultas = atom(false);
/** Alto de la barra de arriba del escritorio: las ventanas maximizadas empiezan debajo. */
export const $altoBarra = atom(0);

let guardado: ReturnType<typeof setTimeout> | null = null;
$ventanas.listen((ventanas) => {
  if (guardado !== null) clearTimeout(guardado);
  guardado = setTimeout(() => {
    try {
      localStorage.setItem(CLAVE, JSON.stringify(ventanas));
    } catch {
      // Sin espacio o sin permiso: las posiciones no se recuerdan
    }
  }, 300);
});

export const cambiarVentana = (id: IdVentana, cambio: Partial<EstadoVentana>): void =>
  $ventanas.set({ ...$ventanas.get(), [id]: { ...$ventanas.get()[id], ...cambio } });

export const alFrente = (id: IdVentana): void => {
  const orden = $ordenVentanas.get();
  if (orden.at(-1) === id) return;
  $ordenVentanas.set([...orden.filter((otra) => otra !== id), id]);
};

export const abrirVentana = (id: IdVentana): void => {
  cambiarVentana(id, { abierta: true });
  $ventanasOcultas.set(false);
  alFrente(id);
};

export const cerrarVentana = (id: IdVentana): void => cambiarVentana(id, { abierta: false });

/** Abre la ventana; si ya está abierta y delante, la cierra (como las teclas F de FL). */
export const alternarVentana = (id: IdVentana): void => {
  const estado = $ventanas.get()[id];
  const delante = $ordenVentanas.get().at(-1) === id;
  if (estado.abierta && delante && !$ventanasOcultas.get()) cerrarVentana(id);
  else abrirVentana(id);
};

export const alternarMaximizada = (id: IdVentana): void =>
  cambiarVentana(id, { maximizada: !$ventanas.get()[id].maximizada });

export const alternarOcultas = (): void => $ventanasOcultas.set(!$ventanasOcultas.get());

/** Teclas de función: F5 despeja la playlist; F6, F7 y F9 abren y cierran su ventana. */
export const atajoVentana = (tecla: string): boolean => {
  if (tecla === 'F5') {
    alternarOcultas();
    return true;
  }
  const id = IDS_VENTANA.find((candidata) => VENTANAS[candidata].tecla === tecla);
  if (id === undefined) return false;
  alternarVentana(id);
  return true;
};
