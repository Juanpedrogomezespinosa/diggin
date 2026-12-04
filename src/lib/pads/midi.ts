import { BUSES_PLANTILLA } from '@/lib/mezcla/formato';
import { BANCOS, ETIQUETAS_RANURA, nombrePad, type RanuraEfecto } from '@/lib/pads/formato';

// MIDI de los pads: leer mensajes, el mapa de controles (qué hace cada knob, fader o botón)
// y el asistente para mapear la Akai MPD226. Sin dependencias del navegador.

export type TipoMensaje =
  | 'notaOn'
  | 'notaOff'
  | 'cc'
  | 'presionPolifonica'
  | 'presionCanal'
  | 'programa'
  | 'inflexion'
  | 'reloj'
  | 'inicio'
  | 'continuar'
  | 'parada'
  | 'mmc'
  | 'otro';

export type MensajeMidi = {
  tipo: TipoMensaje;
  /** 0 a 15 (en pantalla se muestra de 1 a 16). -1 si no tiene canal. */
  canal: number;
  /** Nota, número de CC, programa o comando MMC. */
  numero: number;
  /** Velocidad o valor, de 0 a 127. */
  valor: number;
};

/** Comandos MMC (transporte de la MPD226 en modo MMC). */
export const MMC = {
  parar: 0x01,
  play: 0x02,
  playDiferido: 0x03,
  /** Record Strobe: lo que manda el Rec de la MPD226. */
  grabar: 0x06,
  /** Record Pause: otros controladores lo mandan al pulsar Rec. */
  pausaGrabacion: 0x08,
  pausa: 0x09,
} as const;

/** Comandos MMC que cuentan como pulsar Rec. */
export const esRecMmc = (numero: number): boolean =>
  numero === MMC.grabar || numero === MMC.pausaGrabacion;

export const interpretarMidi = (datos: ArrayLike<number>): MensajeMidi => {
  const estado = datos[0] ?? 0;
  const a = datos[1] ?? 0;
  const b = datos[2] ?? 0;
  const sinCanal = (tipo: TipoMensaje, numero = 0): MensajeMidi => ({
    tipo,
    canal: -1,
    numero,
    valor: 0,
  });
  if (estado === 0xf8) return sinCanal('reloj');
  if (estado === 0xfa) return sinCanal('inicio');
  if (estado === 0xfb) return sinCanal('continuar');
  if (estado === 0xfc) return sinCanal('parada');
  if (estado === 0xf0) {
    // F0 7F <dispositivo> 06 <comando> F7
    if (datos[1] === 0x7f && datos[3] === 0x06) return sinCanal('mmc', datos[4] ?? 0);
    return sinCanal('otro');
  }
  const canal = estado & 0x0f;
  switch (estado & 0xf0) {
    case 0x90:
      return { tipo: b === 0 ? 'notaOff' : 'notaOn', canal, numero: a, valor: b };
    case 0x80:
      return { tipo: 'notaOff', canal, numero: a, valor: b };
    case 0xa0:
      return { tipo: 'presionPolifonica', canal, numero: a, valor: b };
    case 0xb0:
      return { tipo: 'cc', canal, numero: a, valor: b };
    case 0xc0:
      return { tipo: 'programa', canal, numero: a, valor: 0 };
    case 0xd0:
      return { tipo: 'presionCanal', canal, numero: 0, valor: a };
    case 0xe0:
      return { tipo: 'inflexion', canal, numero: 0, valor: (b << 7) | a };
    default:
      return sinCanal('otro');
  }
};

const NOMBRES_NOTA = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
/** Si la nota es una tecla negra del piano. */
export const esTeclaNegra = (nota: number): boolean =>
  [1, 3, 6, 8, 10].includes(((nota % 12) + 12) % 12);
/** "C1" para la 36, como en Ableton y en el editor de Akai. */
export const nombreNota = (nota: number): string =>
  `${NOMBRES_NOTA[nota % 12] ?? '?'}${Math.floor(nota / 12) - 2}`;

export const describirMensaje = (mensaje: MensajeMidi): string => {
  const canal = mensaje.canal >= 0 ? ` · canal ${mensaje.canal + 1}` : '';
  switch (mensaje.tipo) {
    case 'notaOn':
      return `Nota ${mensaje.numero} (${nombreNota(mensaje.numero)}) · velocidad ${mensaje.valor}${canal}`;
    case 'notaOff':
      return `Nota ${mensaje.numero} (${nombreNota(mensaje.numero)}) suelta${canal}`;
    case 'cc':
      return `CC ${mensaje.numero} = ${mensaje.valor}${canal}`;
    case 'presionPolifonica':
      return `Presión nota ${mensaje.numero} = ${mensaje.valor}${canal}`;
    case 'presionCanal':
      return `Presión = ${mensaje.valor}${canal}`;
    case 'programa':
      return `Programa ${mensaje.numero + 1}${canal}`;
    case 'inflexion':
      return `Pitch bend ${mensaje.valor}${canal}`;
    case 'reloj':
      return 'Reloj';
    case 'inicio':
      return 'Start';
    case 'continuar':
      return 'Continue';
    case 'parada':
      return 'Stop';
    case 'mmc':
      return `MMC ${mensaje.numero === MMC.play ? 'Play' : mensaje.numero === MMC.parar ? 'Stop' : mensaje.numero === MMC.grabar ? 'Rec' : mensaje.numero}`;
    case 'otro':
      return 'Otro mensaje';
  }
};

// --- Destinos: lo que puede hacer un control ---

export const PROPIEDADES_PAD = [
  'volumen',
  'pan',
  'semitonos',
  'afinacion',
  'frecuencia',
  'resonancia',
  'ataque',
  'decaimiento',
  'sostenido',
  'liberacion',
] as const;
export type PropiedadPad = (typeof PROPIEDADES_PAD)[number];

export const ETIQUETAS_PROPIEDAD: Record<PropiedadPad, string> = {
  volumen: 'Volumen',
  pan: 'Panorama',
  semitonos: 'Tono',
  afinacion: 'Afinación fina',
  frecuencia: 'Frecuencia del filtro',
  resonancia: 'Resonancia',
  ataque: 'Ataque',
  decaimiento: 'Decaimiento',
  sostenido: 'Sostenido',
  liberacion: 'Liberación',
};

export const ALTERNABLES = [
  'fullLevel',
  'dieciseisNiveles',
  'repeat',
  'reverse',
  'unPadALaVez',
  'resamplear',
] as const;
export type Alternable = (typeof ALTERNABLES)[number];
export const ETIQUETAS_ALTERNABLE: Record<Alternable, string> = {
  fullLevel: 'Full Level',
  dieciseisNiveles: '16 Levels',
  repeat: 'Note Repeat',
  reverse: 'Reverse del pad elegido',
  unPadALaVez: 'Un pad a la vez (banco que se ve)',
  resamplear: 'Resamplear: grabar / parar',
};

export const CICLABLES = ['modo', 'filtro', 'bus', 'grupo'] as const;
export type Ciclable = (typeof CICLABLES)[number];
export const ETIQUETAS_CICLABLE: Record<Ciclable, string> = {
  modo: 'Modo de disparo del pad elegido',
  filtro: 'Tipo de filtro del pad elegido',
  bus: 'Pista de la mesa del pad elegido',
  grupo: 'Grupo de corte del pad elegido',
};

/** Acciones de un botón para producir sin tocar el ordenador. */
export const ACCIONES = [
  'deshacer',
  'rehacer',
  'cuantizar',
  'metronomo',
  'precuenta',
  'modoPasos',
  'modoTeclado',
  'patronAnterior',
  'patronSiguiente',
  'nuevoPatron',
  'clonarPatron',
  'duplicarPatron',
  'modoCancion',
  'exportar',
] as const;
export type Accion = (typeof ACCIONES)[number];
export const ETIQUETAS_ACCION: Record<Accion, string> = {
  deshacer: 'Deshacer',
  rehacer: 'Rehacer',
  cuantizar: 'Secuenciador: cuantizar el patrón',
  metronomo: 'Secuenciador: metrónomo',
  precuenta: 'Secuenciador: precuenta',
  modoPasos: 'Secuenciador: modo pasos',
  modoTeclado: 'Secuenciador: modo teclado',
  patronAnterior: 'Secuenciador: patrón anterior del grupo',
  patronSiguiente: 'Secuenciador: patrón siguiente del grupo',
  nuevoPatron: 'Secuenciador: patrón nuevo',
  clonarPatron: 'Secuenciador: clonar el patrón',
  duplicarPatron: 'Secuenciador: duplicar el largo del patrón',
  modoCancion: 'Secuenciador: modo patrón / canción',
  exportar: 'Secuenciador: exportar a audio',
};

export const ACCIONES_TRANSPORTE = ['play', 'stop', 'grabar'] as const;
export type AccionTransporte = (typeof ACCIONES_TRANSPORTE)[number];
export const ETIQUETAS_TRANSPORTE: Record<AccionTransporte, string> = {
  play: 'Play',
  stop: 'Stop',
  grabar: 'Rec',
};

export type Destino =
  | { tipo: 'pad'; banco: number; indice: number }
  | { tipo: 'efecto'; ranura: RanuraEfecto; parametro: number }
  | { tipo: 'volumenRanura'; ranura: RanuraEfecto }
  /** Volumen de una pista de la mesa (los buses de la plantilla van en los faders). */
  | { tipo: 'volumenPista'; pista: string; nombre: string }
  | { tipo: 'activarEfecto'; ranura: RanuraEfecto }
  | { tipo: 'padElegido'; propiedad: PropiedadPad }
  | { tipo: 'alternar'; que: Alternable }
  | { tipo: 'ciclar'; que: Ciclable }
  | { tipo: 'repeat'; propiedad: 'division' | 'swing' }
  | { tipo: 'transporte'; accion: AccionTransporte }
  | { tipo: 'accion'; que: Accion }
  | { tipo: 'panico' };

/** Clave estable de un destino, para compararlos y guardarlos. */
export const claveDestino = (destino: Destino): string => {
  switch (destino.tipo) {
    case 'pad':
      return `pad:${destino.banco}:${destino.indice}`;
    case 'efecto':
      return `efecto:${destino.ranura}:${destino.parametro}`;
    case 'volumenRanura':
    case 'activarEfecto':
      return `${destino.tipo}:${destino.ranura}`;
    case 'volumenPista':
      if (typeof destino.pista !== 'string' || typeof destino.nombre !== 'string')
        throw new Error('Destino dañado');
      return `volumenPista:${destino.pista}`;
    case 'padElegido':
      return `padElegido:${destino.propiedad}`;
    case 'alternar':
    case 'ciclar':
      return `${destino.tipo}:${destino.que}`;
    case 'repeat':
      return `repeat:${destino.propiedad}`;
    case 'transporte':
      return `transporte:${destino.accion}`;
    case 'accion':
      return `accion:${destino.que}`;
    case 'panico':
      return 'panico';
  }
};

export const describirDestino = (destino: Destino): string => {
  switch (destino.tipo) {
    case 'pad':
      return `Pad ${nombrePad(destino.banco, destino.indice)}`;
    case 'efecto':
      return `${ETIQUETAS_RANURA[destino.ranura]}: parámetro ${destino.parametro + 1}`;
    case 'volumenRanura':
      return `${ETIQUETAS_RANURA[destino.ranura]}: volumen`;
    case 'volumenPista':
      return `${destino.nombre}: volumen`;
    case 'activarEfecto':
      return `${ETIQUETAS_RANURA[destino.ranura]}: activar efecto`;
    case 'padElegido':
      return `Pad elegido: ${ETIQUETAS_PROPIEDAD[destino.propiedad].toLowerCase()}`;
    case 'alternar':
      return ETIQUETAS_ALTERNABLE[destino.que];
    case 'ciclar':
      return ETIQUETAS_CICLABLE[destino.que];
    case 'repeat':
      return destino.propiedad === 'division' ? 'Note Repeat: división' : 'Note Repeat: swing';
    case 'transporte':
      return ETIQUETAS_TRANSPORTE[destino.accion];
    case 'accion':
      return ETIQUETAS_ACCION[destino.que];
    case 'panico':
      return 'Parar todo';
  }
};

/** true si el destino es un valor que se mueve (knob o fader); false si es un botón. */
export const esContinuo = (destino: Destino): boolean =>
  destino.tipo === 'efecto' ||
  destino.tipo === 'volumenRanura' ||
  destino.tipo === 'volumenPista' ||
  destino.tipo === 'padElegido' ||
  destino.tipo === 'repeat';

// --- Mapa ---

export type Control = { tipo: 'cc' | 'nota'; canal: number; numero: number };

export const describirControl = (control: Control): string =>
  `${control.tipo === 'cc' ? `CC ${control.numero}` : `Nota ${control.numero} (${nombreNota(control.numero)})`} · canal ${control.canal + 1}`;

export type Asignacion = { control: Control; destino: Destino };

export type MapaMidi = {
  /** Nota del pad A1. Los 64 pads van seguidos: A1–A16, B1–B16, C1–C16, D1–D16. */
  notaBase: number;
  /** Canal de los pads. null = cualquiera. */
  canalPads: number | null;
  /** Lo que se ha asignado con el asistente o con MIDI learn. */
  asignaciones: Asignacion[];
};

/**
 * Preset de fábrica de la MPD226 para los pads: banco A desde la nota 36 (C1), y los demás
 * seguidos. Si la tuya empieza en otra nota, "Detectar pads" lo ajusta con un golpe.
 */
export const MAPA_POR_DEFECTO: MapaMidi = { notaBase: 36, canalPads: null, asignaciones: [] };

export const mismoControl = (a: Control, b: Control): boolean =>
  a.tipo === b.tipo && a.canal === b.canal && a.numero === b.numero;

/** Pad que toca una nota, o null si no es de los pads. */
export const padDeNota = (
  mapa: MapaMidi,
  canal: number,
  nota: number,
): { banco: number; indice: number } | null => {
  if (mapa.canalPads !== null && canal !== mapa.canalPads) return null;
  const posicion = nota - mapa.notaBase;
  if (posicion < 0 || posicion >= BANCOS.length * 16) return null;
  return { banco: Math.floor(posicion / 16), indice: posicion % 16 };
};

/** Pone una asignación; el control y el destino dejan de tener otras. */
export const asignar = (mapa: MapaMidi, control: Control, destino: Destino): MapaMidi => ({
  ...mapa,
  asignaciones: [
    ...mapa.asignaciones.filter(
      (asignacion) =>
        !mismoControl(asignacion.control, control) &&
        claveDestino(asignacion.destino) !== claveDestino(destino),
    ),
    { control, destino },
  ],
});

export const quitarAsignacion = (mapa: MapaMidi, destino: Destino): MapaMidi => ({
  ...mapa,
  asignaciones: mapa.asignaciones.filter(
    (asignacion) => claveDestino(asignacion.destino) !== claveDestino(destino),
  ),
});

export const asignacionDe = (mapa: MapaMidi, destino: Destino): Asignacion | undefined =>
  mapa.asignaciones.find(
    (asignacion) => claveDestino(asignacion.destino) === claveDestino(destino),
  );

// --- Asistente de la MPD226 ---

/**
 * Pasos del asistente: en cada uno se mueven 4 controles de izquierda a derecha y se
 * asignan en ese orden. Así queda la distribución, por banco de control de la MPD226:
 *
 * - A (efectos y buses): Q-Links → Delay (3 parámetros y volumen); faders → volumen de
 *   los buses de la mesa (Batería, Bajo, Samples y FX); botones → activar Delay, Reverb y
 *   Máster, y Full Level.
 * - B (máster y modos): Q-Links → Máster; faders → ADSR del pad elegido; botones →
 *   16 Levels, Note Repeat, Reverse y Parar todo.
 * - C (pad elegido): Q-Links → tono, afinación, filtro y resonancia; faders → volumen,
 *   panorama, división y swing del Note Repeat; botones → modo, filtro, bus y grupo.
 */
export type PasoAsistente = { texto: string; ayuda: string; destinos: Destino[] };

/** Faders del banco A: los buses de la plantilla de la mesa, de izquierda a derecha. */
export const DESTINOS_FADERS_BUSES: Destino[] = BUSES_PLANTILLA.map((bus) => ({
  tipo: 'volumenPista',
  pista: bus.id,
  nombre: bus.nombre,
}));

/** Lo que llevaban los faders del banco A antes de la mesa (el Bus 2 entero). */
export const DESTINOS_FADERS_ANTIGUOS: Destino[] = [
  { tipo: 'efecto', ranura: 'bus2', parametro: 0 },
  { tipo: 'efecto', ranura: 'bus2', parametro: 1 },
  { tipo: 'efecto', ranura: 'bus2', parametro: 2 },
  { tipo: 'volumenRanura', ranura: 'bus2' },
];

const efectoCompleto = (ranura: RanuraEfecto): Destino[] => [
  { tipo: 'efecto', ranura, parametro: 0 },
  { tipo: 'efecto', ranura, parametro: 1 },
  { tipo: 'efecto', ranura, parametro: 2 },
  { tipo: 'volumenRanura', ranura },
];

export const PASOS_ASISTENTE: readonly PasoAsistente[] = [
  {
    texto: 'Banco de control A · Q-Links',
    ayuda: 'Gira los Q-Links 1, 2, 3 y 4, en ese orden.',
    destinos: efectoCompleto('bus1'),
  },
  {
    texto: 'Banco de control A · Faders',
    ayuda: 'Mueve los faders 1, 2, 3 y 4, en ese orden: bus de batería, bajo, samples y FX.',
    destinos: DESTINOS_FADERS_BUSES,
  },
  {
    texto: 'Banco de control A · Botones',
    ayuda: 'Pulsa los botones 1, 2, 3 y 4, en ese orden.',
    destinos: [
      { tipo: 'activarEfecto', ranura: 'bus1' },
      { tipo: 'activarEfecto', ranura: 'bus2' },
      { tipo: 'activarEfecto', ranura: 'master' },
      { tipo: 'alternar', que: 'fullLevel' },
    ],
  },
  {
    texto: 'Banco de control B · Q-Links',
    ayuda: 'Cambia la MPD al banco de control B y gira los Q-Links 1 a 4.',
    destinos: efectoCompleto('master'),
  },
  {
    texto: 'Banco de control B · Faders',
    ayuda: 'Mueve los faders 1 a 4.',
    destinos: [
      { tipo: 'padElegido', propiedad: 'ataque' },
      { tipo: 'padElegido', propiedad: 'decaimiento' },
      { tipo: 'padElegido', propiedad: 'sostenido' },
      { tipo: 'padElegido', propiedad: 'liberacion' },
    ],
  },
  {
    texto: 'Banco de control B · Botones',
    ayuda: 'Pulsa los botones 1 a 4.',
    destinos: [
      { tipo: 'alternar', que: 'dieciseisNiveles' },
      { tipo: 'alternar', que: 'repeat' },
      { tipo: 'alternar', que: 'reverse' },
      { tipo: 'panico' },
    ],
  },
  {
    texto: 'Banco de control C · Q-Links',
    ayuda: 'Cambia al banco de control C y gira los Q-Links 1 a 4.',
    destinos: [
      { tipo: 'padElegido', propiedad: 'semitonos' },
      { tipo: 'padElegido', propiedad: 'afinacion' },
      { tipo: 'padElegido', propiedad: 'frecuencia' },
      { tipo: 'padElegido', propiedad: 'resonancia' },
    ],
  },
  {
    texto: 'Banco de control C · Faders',
    ayuda: 'Mueve los faders 1 a 4.',
    destinos: [
      { tipo: 'padElegido', propiedad: 'volumen' },
      { tipo: 'padElegido', propiedad: 'pan' },
      { tipo: 'repeat', propiedad: 'division' },
      { tipo: 'repeat', propiedad: 'swing' },
    ],
  },
  {
    texto: 'Banco de control C · Botones',
    ayuda: 'Pulsa los botones 1 a 4.',
    destinos: [
      { tipo: 'ciclar', que: 'modo' },
      { tipo: 'ciclar', que: 'filtro' },
      { tipo: 'ciclar', que: 'bus' },
      { tipo: 'ciclar', que: 'grupo' },
    ],
  },
  {
    texto: 'Transporte',
    ayuda:
      'Pulsa Play, Stop y Rec, en ese orden. Si la MPD está en modo MMC, ya funcionan sin asignarlos: salta el paso.',
    destinos: [
      { tipo: 'transporte', accion: 'play' },
      { tipo: 'transporte', accion: 'stop' },
      { tipo: 'transporte', accion: 'grabar' },
    ],
  },
];

/** Valida un mapa leído de localStorage. */
export const validarMapa = (valor: unknown): MapaMidi => {
  if (typeof valor !== 'object' || valor === null) return MAPA_POR_DEFECTO;
  const crudo = valor as { notaBase?: unknown; canalPads?: unknown; asignaciones?: unknown };
  const notaBase =
    typeof crudo.notaBase === 'number' &&
    Number.isInteger(crudo.notaBase) &&
    crudo.notaBase >= 0 &&
    crudo.notaBase <= 64
      ? crudo.notaBase
      : MAPA_POR_DEFECTO.notaBase;
  const canalPads =
    typeof crudo.canalPads === 'number' &&
    Number.isInteger(crudo.canalPads) &&
    crudo.canalPads >= 0 &&
    crudo.canalPads < 16
      ? crudo.canalPads
      : null;
  const asignaciones: Asignacion[] = [];
  if (Array.isArray(crudo.asignaciones)) {
    for (const asignacion of crudo.asignaciones as unknown[]) {
      if (typeof asignacion !== 'object' || asignacion === null) continue;
      const { control, destino } = asignacion as { control?: unknown; destino?: unknown };
      if (
        typeof control !== 'object' ||
        control === null ||
        typeof destino !== 'object' ||
        destino === null
      )
        continue;
      const c = control as Partial<Control>;
      if (
        (c.tipo !== 'cc' && c.tipo !== 'nota') ||
        typeof c.canal !== 'number' ||
        typeof c.numero !== 'number'
      )
        continue;
      // El destino se comprueba por su clave: si no se reconoce, se descarta
      try {
        if (claveDestino(destino as Destino).length > 0) {
          asignaciones.push({
            control: { tipo: c.tipo, canal: c.canal, numero: c.numero },
            destino: destino as Destino,
          });
        }
      } catch {
        // Destino de una versión que ya no existe
      }
    }
  }
  return { notaBase, canalPads, asignaciones };
};
