import type { BancoCargado, ZonaCargada } from '@/lib/instrumentos/tipos';

// Bancos de samples de los instrumentos (pianos, cuerdas…): se descargan la primera vez
// que se usan y se guardan en la caché del navegador, así que luego funcionan sin internet.
// Cada banco es una carpeta con un manifiesto.json y sus audios en Opus. Los prepara el
// script scripts/instrumentos/preparar.mjs a partir de librerías CC0 o de dominio público.

/** Dónde están los bancos: en desarrollo, public/instrumentos; al publicar, un CDN propio. */
export const URL_BANCOS: string =
  (import.meta.env['PUBLIC_URL_INSTRUMENTOS'] as string | undefined) ?? '/instrumentos';

/** Se cambia al cambiar el formato de los bancos, para no usar audios viejos de la caché. */
const CACHE = 'diggin-instrumentos-v1';

export type ZonaManifiesto = {
  archivo: string;
  raiz: number;
  desde: number;
  hasta: number;
  velDesde: number;
  velHasta: number;
  /** En segundos. */
  bucle?: [number, number];
  /** En dB. */
  ganancia?: number;
};

export type Manifiesto = {
  id: string;
  nombre: string;
  version: number;
  licencia: string;
  origen: string;
  /** Bytes de todos los audios, para el progreso. */
  bytes: number;
  zonas: ZonaManifiesto[];
};

const esManifiesto = (valor: unknown): valor is Manifiesto => {
  if (typeof valor !== 'object' || valor === null) return false;
  const m = valor as Record<string, unknown>;
  return typeof m['id'] === 'string' && Array.isArray(m['zonas']);
};

const abrirCache = async (): Promise<Cache | null> => {
  try {
    return typeof caches === 'undefined' ? null : await caches.open(CACHE);
  } catch {
    return null;
  }
};

/** Pide un archivo a la caché o, si no está, a la red (y lo guarda). */
const traer = async (cache: Cache | null, url: string): Promise<Response> => {
  const guardada = await cache?.match(url);
  if (guardada !== undefined) return guardada;
  const respuesta = await fetch(url);
  if (!respuesta.ok) throw new Error(`No se ha podido descargar ${url} (${respuesta.status})`);
  if (cache !== null) await cache.put(url, respuesta.clone()).catch(() => undefined);
  return respuesta;
};

/** Si el banco ya está entero en la caché (para saber si hará falta descargar). */
export const bancoEnCache = async (id: string): Promise<boolean> => {
  const cache = await abrirCache();
  if (cache === null) return false;
  const respuesta = await cache.match(`${URL_BANCOS}/${id}/manifiesto.json`);
  if (respuesta === undefined) return false;
  const manifiesto: unknown = await respuesta.json().catch(() => null);
  if (!esManifiesto(manifiesto)) return false;
  for (const zona of manifiesto.zonas)
    if ((await cache.match(`${URL_BANCOS}/${id}/${zona.archivo}`)) === undefined) return false;
  return true;
};

/**
 * Descarga (o lee de la caché) y decodifica un banco. `alProgreso` recibe de 0 a 1.
 * Los audios se piden de pocos en pocos para no saturar la conexión.
 */
export const cargarBanco = async (
  contexto: BaseAudioContext,
  id: string,
  alProgreso: (fraccion: number) => void,
): Promise<BancoCargado> => {
  const cache = await abrirCache();
  const base = `${URL_BANCOS}/${id}`;
  const crudo: unknown = await (await traer(cache, `${base}/manifiesto.json`)).json();
  if (!esManifiesto(crudo)) throw new Error('El banco de samples está dañado.');
  const total = Math.max(1, crudo.bytes);
  let recibidos = 0;
  const zonas: ZonaCargada[] = new Array<ZonaCargada>(crudo.zonas.length);
  let siguiente = 0;
  const trabajar = async (): Promise<void> => {
    while (siguiente < crudo.zonas.length) {
      const indice = siguiente;
      siguiente += 1;
      const zona = crudo.zonas[indice];
      if (zona === undefined) continue;
      const datos = await (await traer(cache, `${base}/${zona.archivo}`)).arrayBuffer();
      recibidos += datos.byteLength;
      alProgreso(Math.min(0.99, recibidos / total));
      const buffer = await contexto.decodeAudioData(datos);
      zonas[indice] = {
        buffer,
        raiz: zona.raiz,
        desde: zona.desde,
        hasta: zona.hasta,
        velDesde: zona.velDesde,
        velHasta: zona.velHasta,
        bucle: zona.bucle === undefined ? null : { inicio: zona.bucle[0], fin: zona.bucle[1] },
        ganancia: zona.ganancia ?? 0,
      };
    }
  };
  await Promise.all(Array.from({ length: 6 }, trabajar));
  alProgreso(1);
  return { id, zonas: zonas.filter((zona) => zona !== undefined) };
};

/** Borra de la caché un banco (para liberar espacio). */
export const borrarBancoDeCache = async (id: string): Promise<void> => {
  const cache = await abrirCache();
  if (cache === null) return;
  for (const peticion of await cache.keys())
    if (peticion.url.includes(`/${id}/`)) await cache.delete(peticion);
};
