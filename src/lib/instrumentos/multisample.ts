import type {
  CategoriaInstrumento,
  DefinicionInstrumento,
  DefParametro,
  Parametros,
  PresetInstrumento,
  ZonaCargada,
} from '@/lib/instrumentos/tipos';
import { crearGestorVoces, MODOS_VOCES } from '@/lib/instrumentos/voces';
import { crearVozZona, elegirZona } from '@/lib/instrumentos/zonas';

// Instrumento de samples (multisample): un banco con varias notas y capas de velocidad
// grabadas de un instrumento real. Cada nota toca la zona más cercana, transportada lo
// justo. Todos comparten los mismos controles; cada uno trae sus valores por defecto.

type OpcionesMultisample = {
  id: string;
  nombre: string;
  categoria: CategoriaInstrumento;
  descripcion: string;
  origen: string;
  banco: { id: string; megas: number };
  rango: { desde: number; hasta: number };
  /** Valores por defecto propios (un piano no se suelta igual que unas cuerdas). */
  porDefecto?: Parametros;
  presets?: readonly PresetInstrumento[];
  /** El sample se acaba solo aunque la nota siga pulsada (pianos, pizzicato). */
  sinBucle?: boolean;
};

const BASE: readonly DefParametro[] = [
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
    id: 'transporte',
    nombre: 'Transponer',
    grupo: 'Afinación',
    minimo: -24,
    maximo: 24,
    porDefecto: 0,
    escala: 'lineal',
    unidad: 'st',
    bipolar: true,
  },
  {
    id: 'ataque',
    nombre: 'Ataque',
    grupo: 'Envolvente',
    minimo: 0.001,
    maximo: 4,
    porDefecto: 0.001,
    escala: 'log',
    unidad: 's',
  },
  {
    id: 'decaimiento',
    nombre: 'Caída',
    grupo: 'Envolvente',
    minimo: 0.05,
    maximo: 20,
    porDefecto: 20,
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
    minimo: 0.02,
    maximo: 8,
    porDefecto: 0.4,
    escala: 'log',
    unidad: 's',
  },
  {
    id: 'corte',
    nombre: 'Brillo',
    grupo: 'Tono',
    minimo: 200,
    maximo: 20000,
    porDefecto: 20000,
    escala: 'log',
    unidad: 'Hz',
  },
  {
    id: 'resonancia',
    nombre: 'Resonancia',
    grupo: 'Tono',
    minimo: 0.5,
    maximo: 10,
    porDefecto: 0.7,
    escala: 'log',
    decimales: 1,
  },
  {
    id: 'velocidadFiltro',
    nombre: 'Vel. → brillo',
    grupo: 'Tono',
    minimo: 0,
    maximo: 1,
    porDefecto: 0.35,
    escala: 'lineal',
    unidad: '%',
  },
  {
    id: 'velocidadVolumen',
    nombre: 'Vel. → volumen',
    grupo: 'Dinámica',
    minimo: 0,
    maximo: 1,
    porDefecto: 0.7,
    escala: 'lineal',
    unidad: '%',
  },
  {
    id: 'modo',
    nombre: 'Modo',
    grupo: 'Dinámica',
    minimo: 0,
    maximo: 2,
    porDefecto: 0,
    escala: 'opciones',
    opciones: ['Poli', 'Mono', 'Legato'],
  },
  {
    id: 'polifonia',
    nombre: 'Voces',
    grupo: 'Dinámica',
    minimo: 1,
    maximo: 64,
    porDefecto: 48,
    escala: 'lineal',
  },
  {
    id: 'glide',
    nombre: 'Glide',
    grupo: 'Dinámica',
    minimo: 0,
    maximo: 1,
    porDefecto: 0.05,
    escala: 'lineal',
    unidad: 's',
  },
  {
    id: 'ganancia',
    nombre: 'Ganancia',
    grupo: 'Dinámica',
    minimo: -24,
    maximo: 12,
    porDefecto: 0,
    escala: 'lineal',
    unidad: 'dB',
    decimales: 1,
    bipolar: true,
  },
];

export const crearMultisample = (opciones: OpcionesMultisample): DefinicionInstrumento => {
  const parametrosDef = BASE.map((def) => {
    const propio = opciones.porDefecto?.[def.id];
    return propio === undefined ? def : { ...def, porDefecto: propio };
  });
  return {
    id: opciones.id,
    nombre: opciones.nombre,
    categoria: opciones.categoria,
    descripcion: opciones.descripcion,
    origen: opciones.origen,
    banco: opciones.banco,
    rango: opciones.rango,
    parametros: parametrosDef,
    presets: [{ id: 'normal', nombre: 'Natural', parametros: {} }, ...(opciones.presets ?? [])],
    crear: (contexto, salida, entorno) => {
      let parametros: Record<string, number> = {};
      let zonas: readonly ZonaCargada[] = [];
      let turno = 0;
      let carga: Promise<void> | null = null;
      const p = (id: string, porDefecto: number): number => parametros[id] ?? porDefecto;

      const gestor = crearGestorVoces(
        contexto,
        () => ({
          polifonia: p('polifonia', 48),
          modo: MODOS_VOCES[Math.round(p('modo', 0))] ?? 'poli',
          glide: p('glide', 0.05),
        }),
        (nota, velocidad, cuando, opcionesVoz) => {
          const transpuesta = nota + Math.round(p('transporte', 0));
          const zona = elegirZona(zonas, transpuesta, velocidad, (turno += 1));
          if (zona === undefined) return null;
          return crearVozZona(
            contexto,
            salida,
            zona,
            transpuesta,
            velocidad,
            cuando,
            {
              adsr: {
                ataque: p('ataque', 0.001),
                decaimiento: p('decaimiento', 20),
                sostenido: p('sostenido', 1),
                liberacion: p('liberacion', 0.4),
              },
              afinacion: p('afinacion', 0),
              corte: p('corte', 20000),
              resonancia: p('resonancia', 0.7),
              velocidadFiltro: p('velocidadFiltro', 0.35),
              velocidadVolumen: p('velocidadVolumen', 0.7),
              ganancia: p('ganancia', 0),
              sinBucle: opciones.sinBucle === true,
            },
            {
              ...opcionesVoz,
              ...(opcionesVoz.desde === undefined
                ? {}
                : { desde: opcionesVoz.desde + Math.round(p('transporte', 0)) }),
            },
          );
        },
      );

      return {
        preparar: () =>
          (carga ??= entorno.cargarBanco(opciones.banco.id).then(
            (banco) => {
              zonas = banco.zonas;
            },
            (error: unknown) => {
              // Si falla (sin conexión), se podrá volver a intentar
              carga = null;
              throw error;
            },
          )),
        notaOn: gestor.notaOn,
        notaOff: gestor.notaOff,
        tocar: gestor.tocar,
        sostener: gestor.sostener,
        pararTodo: gestor.pararTodo,
        notasSonando: gestor.notasSonando,
        configurar: (nuevos) => {
          parametros = { ...nuevos };
        },
        destruir: () => gestor.pararTodo(),
      };
    },
  };
};
