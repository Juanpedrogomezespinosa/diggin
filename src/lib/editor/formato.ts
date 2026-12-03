// Proyecto del editor de audio (/editor). No destructivo: se guarda el audio original y
// la lista de operaciones; lo que se ve y se oye es el original con ellas aplicadas.

export const FORMATO_EDICION = 'diggin-edicion';
export const VERSION_EDICION = 1;

/** Un tramo del audio tal como está en ese paso de la edición, en segundos. */
export type Tramo = { inicio: number; fin: number };

export const CURVAS = ['lineal', 'exponencial', 's'] as const;
export type Curva = (typeof CURVAS)[number];

export const ETIQUETAS_CURVA: Record<Curva, string> = {
  lineal: 'Lineal',
  exponencial: 'Exponencial',
  s: 'En S',
};

/** Para el historial: "curva en S". */
const CURVA_EN_TEXTO: Record<Curva, string> = {
  lineal: 'lineal',
  exponencial: 'exponencial',
  s: 'en S',
};

export const DIRECCIONES_FUNDIDO = ['entrada', 'salida'] as const;
export type DireccionFundido = (typeof DIRECCIONES_FUNDIDO)[number];

export const FILTROS = ['pasoBajo', 'pasoAlto'] as const;
export type Filtro = (typeof FILTROS)[number];

export const ETIQUETAS_FILTRO: Record<Filtro, string> = {
  pasoBajo: 'Paso bajo',
  pasoAlto: 'Paso alto',
};

export const TIPOS_OPERACION = [
  'borrar',
  'recortar',
  'silenciar',
  'insertarSilencio',
  'pegar',
  'ganancia',
  'normalizar',
  'fundido',
  'quitarDc',
  'invertir',
  'tempoTono',
  'filtro',
  'grabar',
] as const;
export type TipoOperacion = (typeof TIPOS_OPERACION)[number];

export type Operacion =
  | { tipo: 'borrar'; tramo: Tramo }
  /** Quedarse solo con el tramo. */
  | { tipo: 'recortar'; tramo: Tramo }
  | { tipo: 'silenciar'; tramo: Tramo }
  | { tipo: 'insertarSilencio'; en: number; duracion: number }
  /**
   * Pega el tramo `fuente.tramo` del audio tal como estaba tras `fuente.paso` operaciones.
   * Si hay `reemplazar`, ese tramo se sustituye por lo pegado.
   */
  | { tipo: 'pegar'; en: number; reemplazar: Tramo | null; fuente: { paso: number; tramo: Tramo } }
  | { tipo: 'ganancia'; tramo: Tramo; db: number }
  /** Lleva el pico del tramo a `picoDb` (0 = el máximo sin saturar). */
  | { tipo: 'normalizar'; tramo: Tramo; picoDb: number }
  | { tipo: 'fundido'; tramo: Tramo; direccion: DireccionFundido; curva: Curva }
  | { tipo: 'quitarDc'; tramo: Tramo }
  /** Reverse: el tramo suena al revés. */
  | { tipo: 'invertir'; tramo: Tramo }
  /** `velocidad` 1,25 = un 25 % más rápido. El tono se mueve aparte, en semitonos. */
  | { tipo: 'tempoTono'; tramo: Tramo; velocidad: number; semitonos: number }
  | { tipo: 'filtro'; tramo: Tramo; filtro: Filtro; frecuencia: number }
  /** Inserta una grabación (guardada aparte) en `en`, o en lugar de `reemplazar`. */
  | { tipo: 'grabar'; en: number; reemplazar: Tramo | null; idAudio: string };

export type ProyectoEdicion = {
  formato: typeof FORMATO_EDICION;
  version: number;
  nombre: string;
  creadoEn: string;
  modificadoEn: string;
  /** Audio original, guardado en IndexedDB con este id. */
  idAudio: string;
  nombreOriginal: string;
  operaciones: Operacion[];
  /**
   * Cuántas operaciones están aplicadas. Las que quedan detrás se pueden rehacer; al hacer
   * una nueva, se descartan.
   */
  posicion: number;
};

export const crearEdicion = (
  nombre: string,
  idAudio: string,
  nombreOriginal: string,
): ProyectoEdicion => {
  const ahora = new Date().toISOString();
  return {
    formato: FORMATO_EDICION,
    version: VERSION_EDICION,
    nombre,
    creadoEn: ahora,
    modificadoEn: ahora,
    idAudio,
    nombreOriginal,
    operaciones: [],
    posicion: 0,
  };
};

/** Ids de todos los audios que usa una edición: el original y las grabaciones insertadas. */
export const audiosDeEdicion = (edicion: ProyectoEdicion): string[] => [
  edicion.idAudio,
  ...edicion.operaciones.flatMap((operacion) =>
    operacion.tipo === 'grabar' ? [operacion.idAudio] : [],
  ),
];

const segundos = (valor: number): string => `${valor.toFixed(3).replace('.', ',')} s`;
const tramoTexto = ({ inicio, fin }: Tramo): string => `${segundos(inicio)} – ${segundos(fin)}`;
const conSigno = (valor: number, decimales = 1): string =>
  `${valor > 0 ? '+' : ''}${valor.toFixed(decimales).replace('.', ',')}`;

/** Texto del historial para una operación. */
export const describirOperacion = (operacion: Operacion): string => {
  switch (operacion.tipo) {
    case 'borrar':
      return `Borrar ${tramoTexto(operacion.tramo)}`;
    case 'recortar':
      return `Recortar a ${tramoTexto(operacion.tramo)}`;
    case 'silenciar':
      return `Silenciar ${tramoTexto(operacion.tramo)}`;
    case 'insertarSilencio':
      return `Insertar ${segundos(operacion.duracion)} de silencio en ${segundos(operacion.en)}`;
    case 'pegar':
      return operacion.reemplazar === null
        ? `Pegar en ${segundos(operacion.en)}`
        : `Pegar sobre ${tramoTexto(operacion.reemplazar)}`;
    case 'ganancia':
      return `Ganancia ${conSigno(operacion.db)} dB`;
    case 'normalizar':
      return `Normalizar a ${conSigno(operacion.picoDb)} dB`;
    case 'fundido':
      return `Fundido de ${operacion.direccion} (curva ${CURVA_EN_TEXTO[operacion.curva]})`;
    case 'quitarDc':
      return 'Quitar DC';
    case 'invertir':
      return `Invertir ${tramoTexto(operacion.tramo)}`;
    case 'tempoTono': {
      const partes: string[] = [];
      if (operacion.velocidad !== 1)
        partes.push(`velocidad ×${operacion.velocidad.toFixed(3).replace('.', ',')}`);
      if (operacion.semitonos !== 0) partes.push(`tono ${conSigno(operacion.semitonos, 2)} st`);
      return `Tempo y tono: ${partes.join(', ') || 'sin cambios'}`;
    }
    case 'filtro':
      return `${ETIQUETAS_FILTRO[operacion.filtro]} a ${Math.round(operacion.frecuencia)} Hz`;
    case 'grabar':
      return operacion.reemplazar === null
        ? `Grabación en ${segundos(operacion.en)}`
        : `Grabación sobre ${tramoTexto(operacion.reemplazar)}`;
  }
};
