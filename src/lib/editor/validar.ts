import {
  CURVAS,
  DIRECCIONES_FUNDIDO,
  FILTROS,
  FORMATO_EDICION,
  VERSION_EDICION,
  type Operacion,
  type ProyectoEdicion,
  type Tramo,
} from '@/lib/editor/formato';

// Valida una edición leída de IndexedDB. Si una operación está dañada, la lista se corta
// ahí: las siguientes dependen de ella y aplicarlas sobre otro audio daría algo distinto.

type Objeto = Record<string, unknown>;

const esObjeto = (valor: unknown): valor is Objeto =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor);

const numero = (valor: unknown): number | null =>
  typeof valor === 'number' && Number.isFinite(valor) ? valor : null;

const texto = (valor: unknown): string | null => (typeof valor === 'string' ? valor : null);

const deLista = <T extends string>(lista: readonly T[], valor: unknown): T | null =>
  lista.find((candidato) => candidato === valor) ?? null;

const tramo = (valor: unknown): Tramo | null => {
  if (!esObjeto(valor)) return null;
  const inicio = numero(valor['inicio']);
  const fin = numero(valor['fin']);
  return inicio !== null && fin !== null && inicio >= 0 && fin > inicio ? { inicio, fin } : null;
};

const tramoONulo = (valor: unknown): Tramo | null | undefined =>
  valor === null ? null : (tramo(valor) ?? undefined);

const operacion = (valor: unknown): Operacion | null => {
  if (!esObjeto(valor)) return null;
  const t = tramo(valor['tramo']);
  const en = numero(valor['en']);
  switch (valor['tipo']) {
    case 'borrar':
    case 'recortar':
    case 'silenciar':
    case 'quitarDc':
    case 'invertir':
      return t === null ? null : { tipo: valor['tipo'], tramo: t };
    case 'insertarSilencio': {
      const duracion = numero(valor['duracion']);
      return en === null || en < 0 || duracion === null || duracion <= 0
        ? null
        : { tipo: 'insertarSilencio', en, duracion };
    }
    case 'pegar': {
      const reemplazar = tramoONulo(valor['reemplazar']);
      const fuente = valor['fuente'];
      if (en === null || reemplazar === undefined || !esObjeto(fuente)) return null;
      const paso = numero(fuente['paso']);
      const tramoFuente = tramo(fuente['tramo']);
      if (paso === null || !Number.isInteger(paso) || paso < 0 || tramoFuente === null) {
        return null;
      }
      return { tipo: 'pegar', en, reemplazar, fuente: { paso, tramo: tramoFuente } };
    }
    case 'ganancia': {
      const db = numero(valor['db']);
      return t === null || db === null ? null : { tipo: 'ganancia', tramo: t, db };
    }
    case 'normalizar': {
      const picoDb = numero(valor['picoDb']);
      return t === null || picoDb === null ? null : { tipo: 'normalizar', tramo: t, picoDb };
    }
    case 'fundido': {
      const direccion = deLista(DIRECCIONES_FUNDIDO, valor['direccion']);
      const curva = deLista(CURVAS, valor['curva']);
      return t === null || direccion === null || curva === null
        ? null
        : { tipo: 'fundido', tramo: t, direccion, curva };
    }
    case 'tempoTono': {
      const velocidad = numero(valor['velocidad']);
      const semitonos = numero(valor['semitonos']);
      return t === null || velocidad === null || velocidad <= 0 || semitonos === null
        ? null
        : { tipo: 'tempoTono', tramo: t, velocidad, semitonos };
    }
    case 'filtro': {
      const filtro = deLista(FILTROS, valor['filtro']);
      const frecuencia = numero(valor['frecuencia']);
      return t === null || filtro === null || frecuencia === null || frecuencia <= 0
        ? null
        : { tipo: 'filtro', tramo: t, filtro, frecuencia };
    }
    case 'grabar': {
      const reemplazar = tramoONulo(valor['reemplazar']);
      const idAudio = texto(valor['idAudio']);
      return en === null || reemplazar === undefined || idAudio === null
        ? null
        : { tipo: 'grabar', en, reemplazar, idAudio };
    }
    default:
      return null;
  }
};

export type EdicionValidada = { edicion: ProyectoEdicion; avisos: string[] };

/** null si no es una edición o le falta lo imprescindible (el audio original). */
export const validarEdicion = (valor: unknown): EdicionValidada | null => {
  if (!esObjeto(valor) || valor['formato'] !== FORMATO_EDICION) return null;
  const idAudio = texto(valor['idAudio']);
  if (idAudio === null) return null;
  const avisos: string[] = [];
  const version = numero(valor['version']) ?? VERSION_EDICION;
  if (version > VERSION_EDICION) {
    avisos.push('Esta edición es de una versión más nueva del editor: puede que falte algo.');
  }

  const crudas = Array.isArray(valor['operaciones']) ? valor['operaciones'] : [];
  const operaciones: Operacion[] = [];
  for (const cruda of crudas) {
    const validada = operacion(cruda);
    if (validada === null) {
      avisos.push(
        `Había ${crudas.length - operaciones.length} operaciones dañadas al final del historial: se han quitado.`,
      );
      break;
    }
    // Un pegado solo puede tomar audio de un paso anterior al suyo
    if (validada.tipo === 'pegar' && validada.fuente.paso > operaciones.length) break;
    operaciones.push(validada);
  }
  const posicion = Math.min(
    operaciones.length,
    Math.max(0, Math.round(numero(valor['posicion']) ?? operaciones.length)),
  );
  const ahora = new Date().toISOString();

  return {
    edicion: {
      formato: FORMATO_EDICION,
      version: VERSION_EDICION,
      nombre: texto(valor['nombre'])?.trim() || 'Edición sin nombre',
      creadoEn: texto(valor['creadoEn']) ?? ahora,
      modificadoEn: texto(valor['modificadoEn']) ?? ahora,
      idAudio,
      nombreOriginal: texto(valor['nombreOriginal']) ?? '',
      operaciones,
      posicion,
    },
    avisos,
  };
};
