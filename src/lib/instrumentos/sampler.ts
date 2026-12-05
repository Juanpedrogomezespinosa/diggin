import type { FuenteSampler } from '@/lib/instrumentos/formato';
import type { DefinicionInstrumento, DefParametro, ZonaCargada } from '@/lib/instrumentos/tipos';
import { crearGestorVoces, MODOS_VOCES } from '@/lib/instrumentos/voces';
import { crearVozZona } from '@/lib/instrumentos/zonas';

// Sampler: toca un sonido del proyecto (un corte, un pad, un sonido del kit) en todo el
// teclado, como el Sampler de FL o un instrumento de un solo sample en Kontakt. Al ponerle
// un sonido se detecta su nota, así que suena afinado con la tonalidad del proyecto.

const PARAMETROS: readonly DefParametro[] = [
  {
    id: 'raiz',
    nombre: 'Nota raíz',
    grupo: 'Afinación',
    minimo: 0,
    maximo: 127,
    porDefecto: 60,
    escala: 'lineal',
    unidad: 'nota',
  },
  {
    id: 'afinacion',
    nombre: 'Afinar',
    grupo: 'Afinación',
    minimo: -100,
    maximo: 100,
    porDefecto: 0,
    escala: 'lineal',
    unidad: 'ct',
    bipolar: true,
  },
  {
    id: 'inicio',
    nombre: 'Inicio',
    grupo: 'Sonido',
    minimo: 0,
    maximo: 0.95,
    porDefecto: 0,
    escala: 'lineal',
    unidad: '%',
  },
  {
    id: 'bucle',
    nombre: 'Bucle',
    grupo: 'Sonido',
    minimo: 0,
    maximo: 1,
    porDefecto: 0,
    escala: 'interruptor',
  },
  {
    id: 'inicioBucle',
    nombre: 'Inicio bucle',
    grupo: 'Sonido',
    minimo: 0,
    maximo: 0.99,
    porDefecto: 0.3,
    escala: 'lineal',
    unidad: '%',
  },
  {
    id: 'finBucle',
    nombre: 'Fin bucle',
    grupo: 'Sonido',
    minimo: 0.01,
    maximo: 1,
    porDefecto: 0.9,
    escala: 'lineal',
    unidad: '%',
  },
  {
    id: 'ataque',
    nombre: 'Ataque',
    grupo: 'Envolvente',
    minimo: 0.001,
    maximo: 8,
    porDefecto: 0.002,
    escala: 'log',
    unidad: 's',
  },
  {
    id: 'decaimiento',
    nombre: 'Caída',
    grupo: 'Envolvente',
    minimo: 0.01,
    maximo: 10,
    porDefecto: 1,
    escala: 'log',
    unidad: 's',
  },
  {
    id: 'sostenido',
    nombre: 'Sostenido',
    grupo: 'Envolvente',
    minimo: 0,
    maximo: 1,
    porDefecto: 1,
    escala: 'lineal',
    unidad: '%',
  },
  {
    id: 'liberacion',
    nombre: 'Liberación',
    grupo: 'Envolvente',
    minimo: 0.01,
    maximo: 10,
    porDefecto: 0.15,
    escala: 'log',
    unidad: 's',
  },
  {
    id: 'corte',
    nombre: 'Filtro',
    grupo: 'Filtro',
    minimo: 60,
    maximo: 20000,
    porDefecto: 20000,
    escala: 'log',
    unidad: 'Hz',
  },
  {
    id: 'resonancia',
    nombre: 'Resonancia',
    grupo: 'Filtro',
    minimo: 0.5,
    maximo: 15,
    porDefecto: 0.7,
    escala: 'log',
    decimales: 1,
  },
  {
    id: 'velocidadFiltro',
    nombre: 'Vel. → filtro',
    grupo: 'Filtro',
    minimo: 0,
    maximo: 1,
    porDefecto: 0,
    escala: 'lineal',
    unidad: '%',
  },
  {
    id: 'velocidadVolumen',
    nombre: 'Vel. → volumen',
    grupo: 'Voces',
    minimo: 0,
    maximo: 1,
    porDefecto: 0.6,
    escala: 'lineal',
    unidad: '%',
  },
  {
    id: 'modo',
    nombre: 'Modo',
    grupo: 'Voces',
    minimo: 0,
    maximo: 2,
    porDefecto: 0,
    escala: 'opciones',
    opciones: ['Poli', 'Mono', 'Legato'],
  },
  {
    id: 'polifonia',
    nombre: 'Voces',
    grupo: 'Voces',
    minimo: 1,
    maximo: 32,
    porDefecto: 16,
    escala: 'lineal',
  },
  {
    id: 'glide',
    nombre: 'Glide',
    grupo: 'Voces',
    minimo: 0,
    maximo: 1,
    porDefecto: 0.06,
    escala: 'lineal',
    unidad: 's',
  },
  {
    id: 'ganancia',
    nombre: 'Ganancia',
    grupo: 'Voces',
    minimo: -24,
    maximo: 12,
    porDefecto: 0,
    escala: 'lineal',
    unidad: 'dB',
    decimales: 1,
    bipolar: true,
  },
];

export const SAMPLER: DefinicionInstrumento = {
  id: 'sampler',
  nombre: 'Sampler',
  categoria: 'sampler',
  descripcion:
    'Toca un corte, un pad o un sonido en todo el teclado. Detecta su nota para que suene afinado.',
  origen: 'Tu propio sonido',
  parametros: PARAMETROS,
  rango: { desde: 24, hasta: 108 },
  presets: [
    { id: 'normal', nombre: 'Tal cual', parametros: {} },
    {
      id: 'pad',
      nombre: 'Pad largo (con bucle)',
      parametros: { bucle: 1, ataque: 0.6, liberacion: 2.5, corte: 6000 },
    },
    {
      id: 'pluck',
      nombre: 'Pluck corto',
      parametros: { decaimiento: 0.35, sostenido: 0, liberacion: 0.12, velocidadFiltro: 0.6 },
    },
    {
      id: 'bajo',
      nombre: 'Bajo mono con glide',
      parametros: { modo: 2, glide: 0.08, corte: 2500, liberacion: 0.08 },
    },
    {
      id: 'chop',
      nombre: 'Chop (sin cola)',
      parametros: { liberacion: 0.02, velocidadVolumen: 0.3 },
    },
  ],
  crear: (contexto, salida, entorno) => {
    let parametros: Record<string, number> = {};
    let zona: ZonaCargada | null = null;
    let fuenteActual: FuenteSampler | null = null;
    let turnoCarga = 0;
    let cargaActual: Promise<void> | null = null;
    const p = (id: string, porDefecto: number): number => parametros[id] ?? porDefecto;

    /** El buffer del sonido con su bucle, según los parámetros. */
    const prepararZona = (buffer: AudioBuffer): ZonaCargada => {
      const inicioBucle = p('inicioBucle', 0.3) * buffer.duration;
      const finBucle = Math.max(inicioBucle + 0.01, p('finBucle', 0.9) * buffer.duration);
      return {
        buffer,
        raiz: p('raiz', 60),
        desde: 0,
        hasta: 127,
        velDesde: 0,
        velHasta: 127,
        bucle: p('bucle', 0) >= 0.5 ? { inicio: inicioBucle, fin: finBucle } : null,
        ganancia: 0,
      };
    };

    const cargar = async (fuente: FuenteSampler | null): Promise<void> => {
      const turno = (turnoCarga += 1);
      fuenteActual = fuente;
      if (fuente === null) {
        zona = null;
        return;
      }
      const buffer = await entorno.sonidoDeFuente(fuente);
      if (turno !== turnoCarga) return;
      zona = buffer === null ? null : prepararZona(buffer);
    };

    const gestor = crearGestorVoces(
      contexto,
      () => ({
        polifonia: p('polifonia', 16),
        modo: MODOS_VOCES[Math.round(p('modo', 0))] ?? 'poli',
        glide: p('glide', 0.06),
      }),
      (nota, velocidad, cuando, opciones) =>
        zona === null
          ? null
          : crearVozZona(
              contexto,
              salida,
              zona,
              nota,
              velocidad,
              cuando,
              {
                adsr: {
                  ataque: p('ataque', 0.002),
                  decaimiento: p('decaimiento', 1),
                  sostenido: p('sostenido', 1),
                  liberacion: p('liberacion', 0.15),
                },
                afinacion: p('afinacion', 0),
                corte: p('corte', 20000),
                resonancia: p('resonancia', 0.7),
                velocidadFiltro: p('velocidadFiltro', 0),
                velocidadVolumen: p('velocidadVolumen', 0.6),
                ganancia: p('ganancia', 0),
                inicio: p('inicio', 0),
              },
              opciones,
            ),
    );

    return {
      preparar: () => (cargaActual ??= cargar(fuenteActual)),
      notaOn: gestor.notaOn,
      notaOff: gestor.notaOff,
      tocar: gestor.tocar,
      sostener: gestor.sostener,
      pararTodo: gestor.pararTodo,
      notasSonando: gestor.notasSonando,
      configurar: (nuevos) => {
        parametros = { ...nuevos };
        if (zona !== null) zona = prepararZona(zona.buffer);
      },
      cambiarFuente: (fuente) => {
        cargaActual = cargar(fuente);
      },
      destruir: () => {
        gestor.pararTodo();
        turnoCarga += 1;
      },
    };
  },
};
