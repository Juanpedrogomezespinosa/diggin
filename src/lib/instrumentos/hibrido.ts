import { crearCadenaEfectos } from '@/lib/instrumentos/efectosInstrumento';
import type {
  CategoriaInstrumento,
  DefinicionInstrumento,
  DefParametro,
  EscalaParametro,
  InstanciaInstrumento,
  Parametros,
  PresetInstrumento,
} from '@/lib/instrumentos/tipos';
import { completarParametros, parametrosDePreset } from '@/lib/instrumentos/tipos';
import { dbAGanancia } from '@/lib/instrumentos/voces';

// Instrumentos híbridos, como los de Kontakt: dos capas (otros instrumentos del catálogo,
// de samples o de síntesis) que suenan a la vez, con macros encima (mezcla de capas, tono,
// desgaste lo-fi, espacio, ataque y liberación). Cada capa toca con su preset; las macros
// cambian el conjunto.

export type CapaHibrido = {
  definicion: DefinicionInstrumento;
  preset: string;
  /** Cambios sobre el preset (para afinar el sonido de la capa). */
  ajustes?: Parametros;
  /** Octavas que se desplaza (una capa de pad una octava abajo, por ejemplo). */
  octava?: number;
  /** Nivel de la capa, en dB. */
  nivel?: number;
};

type OpcionesHibrido = {
  id: string;
  nombre: string;
  categoria: CategoriaInstrumento;
  descripcion: string;
  capaA: CapaHibrido;
  capaB?: CapaHibrido;
  /** Valores de las macros. */
  macros: Parametros;
  presets?: readonly PresetInstrumento[];
};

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

const MACROS: readonly DefParametro[] = [
  par('mezcla', 'Capa A ↔ B', 'Macros', 0, 1, 0.5, 'lineal', { unidad: '%' }),
  par('tono', 'Tono', 'Macros', 200, 20000, 20000, 'log', { unidad: 'Hz' }),
  par('desgaste', 'Desgaste', 'Macros', 0, 1, 0, 'lineal', { unidad: '%' }),
  par('espacio', 'Espacio', 'Macros', 0, 1, 0.25, 'lineal', { unidad: '%' }),
  par('tamano', 'Sala', 'Macros', 0.5, 8, 2.5, 'log', { unidad: 's' }),
  par('ataque', 'Ataque', 'Envolvente', 0, 1, 0, 'lineal', { unidad: '%' }),
  par('liberacion', 'Liberación', 'Envolvente', 0, 1, 0.3, 'lineal', { unidad: '%' }),
  par('ganancia', 'Ganancia', 'Salida', -24, 12, 0, 'lineal', {
    unidad: 'dB',
    decimales: 1,
    bipolar: true,
  }),
];

/** Parámetros de una capa: los de su preset, sus ajustes y las macros de envolvente. */
const parametrosCapa = (
  capa: CapaHibrido,
  macros: Record<string, number>,
): Record<string, number> => {
  const base = { ...parametrosDePreset(capa.definicion, capa.preset), ...(capa.ajustes ?? {}) };
  const ids = new Set(capa.definicion.parametros.map((def) => def.id));
  // Ataque de 0 a 2 s y liberación de 0,05 a 5 s, en curva (para que el principio sea fino)
  if (ids.has('ataque') && (macros['ataque'] ?? 0) > 0)
    base['ataque'] = Math.max(base['ataque'] ?? 0.001, 2 * (macros['ataque'] ?? 0) ** 2);
  if (ids.has('liberacion')) base['liberacion'] = 0.05 + 5 * (macros['liberacion'] ?? 0.3) ** 2;
  return completarParametros(capa.definicion, base);
};

export const crearHibrido = (opciones: OpcionesHibrido): DefinicionInstrumento => {
  const capas = [opciones.capaA, ...(opciones.capaB === undefined ? [] : [opciones.capaB])];
  const conBanco = capas.find((capa) => capa.definicion.banco !== undefined)?.definicion.banco;
  const parametros = MACROS.filter((def) => def.id !== 'mezcla' || capas.length > 1).map((def) => {
    const propio = opciones.macros[def.id];
    return propio === undefined ? def : { ...def, porDefecto: propio };
  });
  return {
    id: opciones.id,
    nombre: opciones.nombre,
    categoria: opciones.categoria,
    descripcion: opciones.descripcion,
    origen: `Híbrido: ${capas.map((capa) => capa.definicion.nombre).join(' + ')}`,
    ...(conBanco === undefined
      ? {}
      : {
          banco: {
            id: conBanco.id,
            megas: capas.reduce((suma, capa) => suma + (capa.definicion.banco?.megas ?? 0), 0),
          },
        }),
    parametros,
    presets: [{ id: 'normal', nombre: 'Original', parametros: {} }, ...(opciones.presets ?? [])],
    rango: {
      desde: Math.max(...capas.map((capa) => capa.definicion.rango.desde)),
      hasta: Math.min(...capas.map((capa) => capa.definicion.rango.hasta)),
    },
    crear: (contexto, salida, entorno) => {
      let macros: Record<string, number> = {};
      const efectos = crearCadenaEfectos(contexto, salida);
      const total = contexto.createGain();
      total.connect(efectos.entrada);
      const montadas = capas.map((capa) => {
        const nivel = contexto.createGain();
        nivel.connect(total);
        return {
          capa,
          nivel,
          instancia: capa.definicion.crear(contexto, nivel, entorno),
          desplazamiento: (capa.octava ?? 0) * 12,
        };
      });
      const vivas = new Set<number>();
      const cadaCapa = (
        accion: (instancia: InstanciaInstrumento, desplazamiento: number) => void,
      ) => {
        for (const { instancia, desplazamiento } of montadas) accion(instancia, desplazamiento);
      };
      return {
        preparar: async () => {
          await Promise.all(montadas.map(({ instancia }) => instancia.preparar()));
        },
        notaOn: (nota, velocidad, cuando) => {
          vivas.add(nota);
          efectos.actividad(cuando, null);
          cadaCapa((instancia, d) => instancia.notaOn(nota + d, velocidad, cuando));
        },
        notaOff: (nota, cuando) => {
          vivas.delete(nota);
          if (vivas.size === 0) efectos.actividad(cuando, cuando + 1.5);
          cadaCapa((instancia, d) => instancia.notaOff(nota + d, cuando));
        },
        tocar: (nota, velocidad, cuando, duracion, variacion) => {
          if (vivas.size === 0) efectos.actividad(cuando, cuando + duracion + 1.5);
          cadaCapa((instancia, d) =>
            instancia.tocar(nota + d, velocidad, cuando, duracion, variacion),
          );
        },
        sostener: (pisado, cuando) => cadaCapa((instancia) => instancia.sostener(pisado, cuando)),
        pararTodo: () => {
          vivas.clear();
          efectos.actividad(contexto.currentTime, contexto.currentTime);
          cadaCapa((instancia) => instancia.pararTodo());
        },
        notasSonando: () => montadas[0]?.instancia.notasSonando() ?? new Set(),
        configurar: (nuevos) => {
          macros = { ...nuevos };
          const mezcla = macros['mezcla'] ?? 0.5;
          const t = contexto.currentTime;
          montadas.forEach(({ capa, nivel, instancia }, indice) => {
            // Mezcla de igual potencia entre las dos capas
            const peso =
              montadas.length === 1
                ? 1
                : indice === 0
                  ? Math.cos((mezcla * Math.PI) / 2)
                  : Math.sin((mezcla * Math.PI) / 2);
            nivel.gain.setTargetAtTime(peso * dbAGanancia(capa.nivel ?? 0) * 1.41, t, 0.02);
            instancia.configurar(parametrosCapa(capa, macros));
          });
          total.gain.setTargetAtTime(dbAGanancia(macros['ganancia'] ?? 0), t, 0.02);
          efectos.ajustar({
            tono: macros['tono'] ?? 20000,
            desgaste: macros['desgaste'] ?? 0,
            espacio: macros['espacio'] ?? 0.25,
            tamano: macros['tamano'] ?? 2.5,
          });
        },
        destruir: () => {
          cadaCapa((instancia) => instancia.destruir());
          window.setTimeout(efectos.destruir, 2000);
        },
      };
    },
  };
};
