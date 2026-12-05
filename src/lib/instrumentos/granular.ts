import { crearCadenaEfectos } from '@/lib/instrumentos/efectosInstrumento';
import type {
  DefinicionInstrumento,
  DefParametro,
  EscalaParametro,
  ZonaCargada,
} from '@/lib/instrumentos/tipos';
import {
  apagarRapido,
  atacar,
  crearGestorVoces,
  dbAGanancia,
  liberar,
  type OpcionesVoz,
  type Voz,
} from '@/lib/instrumentos/voces';
import { elegirZona } from '@/lib/instrumentos/zonas';

// Texturas granulares: cada nota es una nube de granos (trocitos de unos milisegundos) de
// un sonido de la biblioteca o del proyecto, repartidos por el estéreo y algo desafinados.
// Convierte un piano o unas cuerdas en un pad que respira, como los instrumentos de
// texturas de Kontakt.

/** Bancos de la biblioteca que se pueden granular (o el sonido propio del Sampler). */
const FUENTES = [
  { banco: 'cuerdas', nombre: 'Cuerdas' },
  { banco: 'piano-cola', nombre: 'Piano' },
  { banco: 'vibrafono', nombre: 'Vibráfono' },
  { banco: 'flauta', nombre: 'Flauta' },
  { banco: 'metales', nombre: 'Metales' },
  { banco: 'saxo-tenor', nombre: 'Saxo' },
  { banco: 'organo-tubos', nombre: 'Órgano' },
] as const;

const par = (
  id: string,
  nombre: string,
  grupo: string,
  minimo: number,
  maximo: number,
  porDefecto: number,
  escala: EscalaParametro = 'lineal',
  extra: Partial<DefParametro> = {},
): DefParametro => ({ id, nombre, grupo, minimo, maximo, porDefecto, escala, ...extra });

const PARAMETROS: readonly DefParametro[] = [
  par('fuente', 'Fuente', 'Granos', 0, FUENTES.length - 1, 0, 'opciones', {
    opciones: FUENTES.map((fuente) => fuente.nombre),
  }),
  par('posicion', 'Posición', 'Granos', 0, 1, 0.35, 'lineal', { unidad: '%' }),
  par('dispersion', 'Dispersión', 'Granos', 0, 1, 0.25, 'lineal', { unidad: '%' }),
  par('tamanoGrano', 'Tamaño', 'Granos', 0.02, 0.5, 0.12, 'log', { unidad: 's' }),
  par('densidad', 'Densidad', 'Granos', 2, 60, 18, 'log', { unidad: 'Hz' }),
  par('desafino', 'Desafinar', 'Granos', 0, 50, 8, 'lineal', { unidad: 'ct' }),
  par('octavaArriba', 'Octava +1', 'Granos', 0, 1, 0, 'lineal', { unidad: '%' }),
  par('anchura', 'Anchura', 'Granos', 0, 1, 0.8, 'lineal', { unidad: '%' }),
  par('ataque', 'Ataque', 'Envolvente', 0.01, 6, 0.8, 'log', { unidad: 's' }),
  par('liberacion', 'Liberación', 'Envolvente', 0.05, 10, 2.5, 'log', { unidad: 's' }),
  par('tono', 'Tono', 'Macros', 200, 20000, 8000, 'log', { unidad: 'Hz' }),
  par('desgaste', 'Desgaste', 'Macros', 0, 1, 0, 'lineal', { unidad: '%' }),
  par('espacio', 'Espacio', 'Macros', 0, 1, 0.5, 'lineal', { unidad: '%' }),
  par('tamano', 'Sala', 'Macros', 0.5, 8, 4, 'log', { unidad: 's' }),
  par('polifonia', 'Voces', 'Salida', 1, 12, 6),
  par('ganancia', 'Ganancia', 'Salida', -24, 12, 0, 'lineal', {
    unidad: 'dB',
    decimales: 1,
    bipolar: true,
  }),
];

type P = (id: string) => number;

/** Cuánto se programa por delante (los granos de una nota en directo se van añadiendo). */
const ANTICIPACION = 0.12;

const vozGranular = (
  contexto: BaseAudioContext,
  destino: AudioNode,
  p: P,
  zonas: readonly ZonaCargada[],
  nota: number,
  velocidad: number,
  cuando: number,
  _opciones: OpcionesVoz,
): Voz | null => {
  const zona = elegirZona(zonas, nota, velocidad, 0);
  if (zona === undefined) return null;
  const envolvente = contexto.createGain();
  const liberacion = p('liberacion');
  atacar(
    envolvente.gain,
    cuando,
    { ataque: p('ataque'), decaimiento: 1, sostenido: 1, liberacion },
    (0.3 + (velocidad / 127) * 0.7) * dbAGanancia(p('ganancia')),
  );
  envolvente.connect(destino);
  const duracion = zona.buffer.duration;
  let siguiente = cuando;
  let finGranos = Infinity;
  let terminada = false;
  const avisos: (() => void)[] = [];
  const granos = new Set<AudioBufferSourceNode>();

  /** Crea los granos que empiezan antes de `hasta`. */
  const programarHasta = (hasta: number): void => {
    const limite = Math.min(hasta, finGranos);
    const tamano = p('tamanoGrano');
    while (siguiente < limite) {
      const grano = contexto.createBufferSource();
      grano.buffer = zona.buffer;
      const octava = Math.random() < p('octavaArriba') ? 12 : 0;
      const centimos = (Math.random() * 2 - 1) * p('desafino');
      grano.playbackRate.value = 2 ** ((nota + octava - zona.raiz + centimos / 100) / 12);
      const ganancia = contexto.createGain();
      // Ventana suave (sube y baja) para que los granos no hagan clic
      ganancia.gain.setValueAtTime(0, siguiente);
      ganancia.gain.linearRampToValueAtTime(1, siguiente + tamano * 0.5);
      ganancia.gain.linearRampToValueAtTime(0, siguiente + tamano);
      const panorama = contexto.createStereoPanner();
      panorama.pan.value = (Math.random() * 2 - 1) * p('anchura');
      grano.connect(ganancia).connect(panorama).connect(envolvente);
      const centro = p('posicion') * duracion;
      const desplazamiento = Math.min(
        Math.max(0, duracion - tamano * 2),
        Math.max(0, centro + (Math.random() * 2 - 1) * p('dispersion') * duracion * 0.5),
      );
      grano.start(siguiente, desplazamiento, tamano * 2);
      grano.stop(siguiente + tamano + 0.01);
      granos.add(grano);
      grano.onended = () => {
        granos.delete(grano);
        grano.disconnect();
        ganancia.disconnect();
        panorama.disconnect();
        if (granos.size === 0 && siguiente >= finGranos && !terminada) {
          terminada = true;
          envolvente.disconnect();
          for (const aviso of avisos) aviso();
        }
      };
      // Separación entre granos con algo de azar, para que no suene a zumbido regular
      siguiente += (1 / p('densidad')) * (0.6 + Math.random() * 0.8);
    }
  };

  programarHasta(cuando + ANTICIPACION);
  // En directo los granos se van programando poco a poco
  const reloj = setInterval(() => {
    if (siguiente >= finGranos) clearInterval(reloj);
    else programarHasta(contexto.currentTime + ANTICIPACION);
  }, 40);

  const terminarEn = (fin: number): void => {
    finGranos = Math.max(siguiente, fin);
    // Una nota del secuenciador sabe ya cuándo termina: se programa entera de una vez
    programarHasta(finGranos);
    clearInterval(reloj);
    if (granos.size === 0 && !terminada) {
      terminada = true;
      for (const aviso of avisos) aviso();
    }
  };

  return {
    nota,
    soltar: (t) => terminarEn(liberar(envolvente.gain, t, liberacion)),
    cortar: (t) => terminarEn(apagarRapido(envolvente.gain, t)),
    alTerminar: (aviso) => {
      if (terminada) aviso();
      else avisos.push(aviso);
    },
  };
};

export const TEXTURAS = ((): DefinicionInstrumento => ({
  id: 'texturas',
  nombre: 'Texturas granulares',
  categoria: 'modernos',
  descripcion:
    'Nubes de granos de cuerdas, piano, vibráfono, flauta, metales, saxo u órgano: pads que respiran.',
  origen: 'Motor granular propio sobre la biblioteca CC0',
  parametros: PARAMETROS,
  rango: { desde: 24, hasta: 100 },
  presets: [
    { id: 'nube', nombre: 'Nube de cuerdas', parametros: {} },
    {
      id: 'cristal',
      nombre: 'Cristal (vibráfono)',
      parametros: {
        fuente: 2,
        tamanoGrano: 0.06,
        densidad: 30,
        octavaArriba: 0.35,
        tono: 12000,
        ganancia: 12,
      },
    },
    {
      id: 'aliento',
      nombre: 'Aliento (flauta)',
      parametros: {
        fuente: 3,
        posicion: 0.5,
        dispersion: 0.5,
        tamanoGrano: 0.25,
        densidad: 10,
        ganancia: 9,
      },
    },
    {
      id: 'piano-roto',
      nombre: 'Piano roto (lo-fi)',
      parametros: {
        fuente: 1,
        posicion: 0.1,
        tamanoGrano: 0.2,
        desgaste: 0.6,
        tono: 3500,
        ganancia: -4,
      },
    },
    {
      id: 'catedral',
      nombre: 'Catedral (órgano)',
      parametros: { fuente: 6, densidad: 12, tamanoGrano: 0.3, espacio: 0.75, tamano: 7 },
    },
    {
      id: 'humo',
      nombre: 'Humo (saxo)',
      parametros: {
        fuente: 5,
        posicion: 0.4,
        dispersion: 0.6,
        desafino: 20,
        tono: 4000,
        desgaste: 0.3,
        ganancia: -4,
      },
    },
  ],
  crear: (contexto, salida, entorno) => {
    let parametros: Record<string, number> = {};
    const p: P = (id) => parametros[id] ?? PARAMETROS.find((def) => def.id === id)?.porDefecto ?? 0;
    const efectos = crearCadenaEfectos(contexto, salida);
    const cargadas = new Map<string, readonly ZonaCargada[]>();
    let actual: string = FUENTES[0].banco;
    const cargar = async (banco: string): Promise<void> => {
      if (cargadas.has(banco)) return;
      const cargado = await entorno.cargarBanco(banco);
      cargadas.set(banco, cargado.zonas);
    };
    const gestor = crearGestorVoces(
      contexto,
      () => ({ polifonia: p('polifonia'), modo: 'poli', glide: 0 }),
      (nota, velocidad, cuando, opciones) =>
        vozGranular(
          contexto,
          efectos.entrada,
          p,
          cargadas.get(actual) ?? [],
          nota,
          velocidad,
          cuando,
          opciones,
        ),
    );
    let vivas = 0;
    return {
      preparar: () => cargar(actual),
      notaOn: (nota, velocidad, cuando) => {
        vivas += 1;
        efectos.actividad(cuando, null);
        gestor.notaOn(nota, velocidad, cuando);
      },
      notaOff: (nota, cuando) => {
        vivas = Math.max(0, vivas - 1);
        if (vivas === 0) efectos.actividad(cuando, cuando + p('liberacion') + 1);
        gestor.notaOff(nota, cuando);
      },
      tocar: (nota, velocidad, cuando, duracion, variacion) => {
        if (vivas === 0) efectos.actividad(cuando, cuando + duracion + p('liberacion') + 1);
        gestor.tocar(nota, velocidad, cuando, duracion, variacion);
      },
      sostener: gestor.sostener,
      pararTodo: () => {
        vivas = 0;
        gestor.pararTodo();
      },
      notasSonando: gestor.notasSonando,
      configurar: (nuevos) => {
        parametros = { ...nuevos };
        actual = FUENTES[Math.round(p('fuente'))]?.banco ?? FUENTES[0].banco;
        // Al cambiar de fuente, se descarga (si hace falta) en segundo plano
        void cargar(actual).catch(() => undefined);
        efectos.ajustar({
          tono: p('tono'),
          desgaste: p('desgaste'),
          espacio: p('espacio'),
          tamano: p('tamano'),
        });
      },
      destruir: () => {
        gestor.pararTodo();
        window.setTimeout(efectos.destruir, 2000);
      },
    };
  },
}))();
