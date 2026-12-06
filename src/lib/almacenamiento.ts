import { FILTROS_POR_DEFECTO } from '@/datos/filtrosPorDefecto';
import { IDS_INSTRUMENTOS } from '@/datos/instrumentos';
import { generarSecciones } from '@/datos/plantillas';
import { IDS_REFERENCIAS } from '@/datos/referenciasArtistas';
import {
  ANIMOS,
  BLOQUES_SORPRESA,
  DURACIONES,
  ESTILOS,
  EXCLUSIONES,
  FEELS,
  MODOS,
  PLANTILLAS,
  TEXTURAS,
  TIPOS_SECCION,
  TONICAS,
  type BloqueSorpresa,
  type EntradaHistorial,
  type Filtros,
  type Preset,
  type Seccion,
} from '@/tipos/filtros';

// v2: formato para Gemini. Los datos de la versión para Flow no son compatibles.
export const CLAVE_PRESETS = 'diggin:v2:presets';
export const CLAVE_HISTORIAL = 'diggin:v2:historial';
export const CLAVE_SESION = 'diggin:v2:sesion';
export const LIMITE_HISTORIAL = 20;
export const LIMITE_NOTA = 200;

// --- Acceso a localStorage (tolerante a errores: modo privado, cuota llena, JSON roto) ---

export const leerJson = (clave: string): unknown => {
  if (typeof localStorage === 'undefined') return null;
  try {
    const texto = localStorage.getItem(clave);
    return texto === null ? null : (JSON.parse(texto) as unknown);
  } catch {
    return null;
  }
};

export const escribirJson = (clave: string, valor: unknown): void => {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(clave, JSON.stringify(valor));
  } catch {
    // Si no se puede guardar, la app sigue funcionando sin persistencia.
  }
};

// --- Validación de datos leídos (todo lo que viene de localStorage es unknown) ---

const esObjeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor);

const esOpcion = <T extends string>(opciones: readonly T[], valor: unknown): valor is T =>
  typeof valor === 'string' && (opciones as readonly string[]).includes(valor);

const opcion = <T extends string>(opciones: readonly T[], valor: unknown, porDefecto: T): T =>
  esOpcion(opciones, valor) ? valor : porDefecto;

const listaDeOpciones = <T extends string>(
  opciones: readonly T[],
  valor: unknown,
  porDefecto: T[],
): T[] => {
  if (!Array.isArray(valor)) return porDefecto;
  const lista: unknown[] = valor;
  return lista.filter((elemento): elemento is T => esOpcion(opciones, elemento));
};

const numero = (valor: unknown, porDefecto: number): number =>
  typeof valor === 'number' && Number.isFinite(valor) ? valor : porDefecto;

const booleano = (valor: unknown, porDefecto: boolean): boolean =>
  typeof valor === 'boolean' ? valor : porDefecto;

const normalizarSeccion = (valor: unknown): Seccion | null => {
  if (!esObjeto(valor)) return null;
  const { id, tipo, compases, instrumentos } = valor;
  if (typeof id !== 'string' || !esOpcion(TIPOS_SECCION, tipo)) return null;
  return {
    id,
    tipo,
    compases: numero(compases, 4),
    instrumentos: listaDeOpciones(IDS_INSTRUMENTOS, instrumentos, []),
  };
};

/** Convierte un valor desconocido en Filtros válidos; lo que falte se completa con los valores por defecto. */
export const normalizarFiltros = (valor: unknown): Filtros => {
  const d = FILTROS_POR_DEFECTO;
  const o = esObjeto(valor) ? valor : {};
  const semilla = o['semilla'];
  const principal = opcion(IDS_INSTRUMENTOS, o['principal'], d.principal);
  const capas = listaDeOpciones(IDS_INSTRUMENTOS, o['capas'], d.capas);
  const plantilla = opcion(PLANTILLAS, o['plantilla'], d.plantilla);
  // Los filtros guardados antes de existir la duración eran todos cortos
  const duracion = opcion(DURACIONES, o['duracion'], 'corta');
  const bpm = numero(o['bpm'], d.bpm);
  const seccionesLeidas = Array.isArray(o['secciones'])
    ? (o['secciones'] as unknown[])
        .map(normalizarSeccion)
        .filter((seccion): seccion is Seccion => seccion !== null)
    : [];

  return {
    estilo: opcion(ESTILOS, o['estilo'], d.estilo),
    bpm,
    feel: opcion(FEELS, o['feel'], d.feel),
    swing: numero(o['swing'], d.swing),
    tonica: opcion(TONICAS, o['tonica'], d.tonica),
    modo: opcion(MODOS, o['modo'], d.modo),
    animos: listaDeOpciones(ANIMOS, o['animos'], d.animos),
    texturas: listaDeOpciones(TEXTURAS, o['texturas'], d.texturas),
    exclusiones: listaDeOpciones(EXCLUSIONES, o['exclusiones'], d.exclusiones),
    referencias: listaDeOpciones(IDS_REFERENCIAS, o['referencias'], d.referencias),
    principal,
    capas,
    plantilla,
    duracion,
    secciones:
      seccionesLeidas.length > 0
        ? seccionesLeidas
        : generarSecciones(plantilla, principal, capas, duracion, bpm),
    semilla: typeof semilla === 'number' && Number.isFinite(semilla) ? semilla : null,
  };
};

const leerLista = <T>(clave: string, normalizar: (valor: unknown) => T | null): T[] => {
  const datos = leerJson(clave);
  if (!Array.isArray(datos)) return [];
  const lista: unknown[] = datos;
  return lista.map(normalizar).filter((elemento): elemento is T => elemento !== null);
};

export const leerPresets = (): Preset[] =>
  leerLista(CLAVE_PRESETS, (valor): Preset | null => {
    if (!esObjeto(valor)) return null;
    const { id, nombre, creadoEn } = valor;
    if (typeof id !== 'string' || typeof nombre !== 'string') return null;
    return {
      id,
      nombre,
      filtros: normalizarFiltros(valor['filtros']),
      creadoEn: numero(creadoEn, 0),
    };
  });

export const leerHistorial = (): EntradaHistorial[] =>
  leerLista(CLAVE_HISTORIAL, (valor): EntradaHistorial | null => {
    if (!esObjeto(valor)) return null;
    const { id, fecha, prompt, duracionSegundos } = valor;
    if (typeof id !== 'string' || typeof prompt !== 'string') return null;
    return {
      id,
      fecha: numero(fecha, 0),
      filtros: normalizarFiltros(valor['filtros']),
      prompt,
      duracionSegundos: numero(duracionSegundos, 0),
      funciono: booleano(valor['funciono'], false),
      nota: typeof valor['nota'] === 'string' ? valor['nota'].slice(0, LIMITE_NOTA) : '',
    };
  }).slice(0, LIMITE_HISTORIAL);

/** Lee los filtros de la última sesión. null si no hay ninguna guardada. */
export const leerSesion = (): Filtros | null => {
  const datos = leerJson(CLAVE_SESION);
  return datos === null ? null : normalizarFiltros(datos);
};

export const CLAVE_BLOQUEOS = 'diggin:v2:bloqueos';

/** Lee los candados de la sorpresa. null si no hay ninguno guardado. */
export const leerBloqueos = (): BloqueSorpresa[] | null => {
  const datos = leerJson(CLAVE_BLOQUEOS);
  return Array.isArray(datos) ? listaDeOpciones(BLOQUES_SORPRESA, datos, []) : null;
};
