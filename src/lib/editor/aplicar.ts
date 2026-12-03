import type { Operacion } from '@/lib/editor/formato';
import {
  adaptarCanales,
  borrar,
  extraer,
  filtrar,
  fundido,
  ganancia,
  insertar,
  insertarSilencio,
  invertir,
  normalizar,
  quitarDc,
  recortar,
  silenciar,
  type Sonido,
} from '@/lib/editor/operaciones';

// Reconstruye el audio de una edición: el original con las operaciones aplicadas en orden.
// Guarda en caché algunos pasos para que deshacer, rehacer o saltar en el historial no
// tenga que repetir todo desde el principio.

export type Dependencias = {
  /** Un audio guardado (el original o una grabación), ya decodificado. */
  audio: (idAudio: string) => Promise<Sonido>;
  /** Cambia la velocidad y el tono de un trozo (Signalsmith Stretch en el navegador). */
  estirar: (pieza: Sonido, velocidad: number, semitonos: number) => Promise<Sonido>;
};

/** Pasos guardados como mucho, además del original. Cada uno es un audio entero en memoria. */
const LIMITE_CACHE = 8;
/** Cada cuántos pasos se guarda uno intermedio al reconstruir un tramo largo del historial. */
const CADA_CUANTOS = 5;
/** El editor trabaja con mono o estéreo. */
const MAXIMO_CANALES = 2;

export type MotorEdicion = {
  /** Empieza con otro audio original y otra lista: se vacía la caché. */
  reiniciar: (idOriginal: string, operaciones: readonly Operacion[]) => void;
  /**
   * Cambia la lista de operaciones. Los pasos en caché que sigan valiendo se conservan:
   * los que hay hasta la primera operación distinta.
   */
  cambiarOperaciones: (operaciones: readonly Operacion[]) => void;
  /** El audio tras las primeras `paso` operaciones. */
  estadoEn: (paso: number) => Promise<Sonido>;
};

export const crearMotorEdicion = (dependencias: Dependencias): MotorEdicion => {
  let idOriginal = '';
  let operaciones: readonly Operacion[] = [];
  const cache = new Map<number, Promise<Sonido>>();

  const guardar = (paso: number, estado: Promise<Sonido>): void => {
    cache.delete(paso);
    cache.set(paso, estado);
    // Si falla, que se pueda reintentar
    estado.catch(() => {
      if (cache.get(paso) === estado) cache.delete(paso);
    });
    // Se descarta el más antiguo, nunca el original
    while (cache.size > LIMITE_CACHE + 1) {
      const antiguo = [...cache.keys()].find((clave) => clave !== 0);
      if (antiguo === undefined) break;
      cache.delete(antiguo);
    }
  };

  const aplicar = async (sonido: Sonido, operacion: Operacion): Promise<Sonido> => {
    switch (operacion.tipo) {
      case 'borrar':
        return borrar(sonido, operacion.tramo);
      case 'recortar':
        return recortar(sonido, operacion.tramo);
      case 'silenciar':
        return silenciar(sonido, operacion.tramo);
      case 'insertarSilencio':
        return insertarSilencio(sonido, operacion.en, operacion.duracion);
      case 'pegar': {
        const fuente = await estadoEn(operacion.fuente.paso);
        return insertar(
          sonido,
          operacion.en,
          operacion.reemplazar,
          extraer(fuente, operacion.fuente.tramo),
        );
      }
      case 'ganancia':
        return ganancia(sonido, operacion.tramo, operacion.db);
      case 'normalizar':
        return normalizar(sonido, operacion.tramo, operacion.picoDb);
      case 'fundido':
        return fundido(sonido, operacion.tramo, operacion.direccion, operacion.curva);
      case 'quitarDc':
        return quitarDc(sonido, operacion.tramo);
      case 'invertir':
        return invertir(sonido, operacion.tramo);
      case 'tempoTono': {
        const pieza = extraer(sonido, operacion.tramo);
        const estirada = await dependencias.estirar(
          pieza,
          operacion.velocidad,
          operacion.semitonos,
        );
        return insertar(sonido, operacion.tramo.inicio, operacion.tramo, estirada);
      }
      case 'filtro':
        return filtrar(sonido, operacion.tramo, operacion.filtro, operacion.frecuencia);
      case 'grabar': {
        const grabacion = await dependencias.audio(operacion.idAudio);
        return insertar(sonido, operacion.en, operacion.reemplazar, grabacion);
      }
    }
  };

  const estadoEn = (paso: number): Promise<Sonido> => {
    const objetivo = Math.min(operaciones.length, Math.max(0, paso));
    const enCache = cache.get(objetivo);
    if (enCache !== undefined) {
      guardar(objetivo, enCache); // pasa a ser el más reciente
      return enCache;
    }
    if (objetivo === 0) {
      const original = dependencias
        .audio(idOriginal)
        .then((sonido) =>
          adaptarCanales(sonido, Math.min(MAXIMO_CANALES, Math.max(1, sonido.canales.length))),
        );
      guardar(0, original);
      return original;
    }
    // Se parte del paso guardado más cercano por detrás
    let desde = 0;
    for (const clave of cache.keys()) if (clave < objetivo && clave > desde) desde = clave;
    const lista = operaciones;
    const calculo = (async () => {
      let sonido = await estadoEn(desde);
      for (let indice = desde; indice < objetivo; indice += 1) {
        const operacion = lista[indice];
        if (operacion === undefined) break;
        sonido = await aplicar(sonido, operacion);
        const paso = indice + 1;
        if (paso < objetivo && paso % CADA_CUANTOS === 0 && !cache.has(paso)) {
          guardar(paso, Promise.resolve(sonido));
        }
      }
      return sonido;
    })();
    guardar(objetivo, calculo);
    return calculo;
  };

  return {
    reiniciar: (id, lista) => {
      idOriginal = id;
      operaciones = lista;
      cache.clear();
    },
    cambiarOperaciones: (lista) => {
      let comunes = 0;
      while (
        comunes < Math.min(lista.length, operaciones.length) &&
        JSON.stringify(lista[comunes]) === JSON.stringify(operaciones[comunes])
      ) {
        comunes += 1;
      }
      for (const clave of [...cache.keys()]) if (clave > comunes) cache.delete(clave);
      operaciones = lista;
    },
    estadoEn,
  };
};
