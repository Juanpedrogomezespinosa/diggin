import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { NOMBRE_JSON, type Proyecto } from '@/lib/proyecto/formato';
import { validarProyecto } from '@/lib/proyecto/validar';

/** Bytes de cada audio del proyecto, indexados por el id del audio. */
export type ArchivosAudio = ReadonlyMap<string, Uint8Array>;

export type ResultadoDesempaquetado =
  | { valido: true; proyecto: Proyecto; archivos: Map<string, Uint8Array>; avisos: string[] }
  | { valido: false; error: string };

/**
 * Empaqueta el proyecto y sus audios en un ZIP (.diggin).
 * Los audios ya vienen comprimidos (MP3, M4A…), así que se guardan sin volver a comprimir.
 */
export const empaquetarProyecto = (proyecto: Proyecto, archivos: ArchivosAudio): Uint8Array => {
  const contenido: Zippable = {
    [NOMBRE_JSON]: strToU8(JSON.stringify(proyecto, null, 2)),
  };
  for (const audio of proyecto.audios) {
    const bytes = archivos.get(audio.id);
    if (bytes !== undefined) contenido[audio.archivo] = [bytes, { level: 0 }];
  }
  return zipSync(contenido, { level: 6 });
};

/**
 * Abre un .diggin: lee y valida proyecto.json y recupera los audios.
 * Si falta el archivo de un audio, se quita del proyecto junto con sus cortes y se avisa.
 */
export const desempaquetarProyecto = (datos: Uint8Array): ResultadoDesempaquetado => {
  let entradas: Record<string, Uint8Array>;
  try {
    entradas = unzipSync(datos);
  } catch {
    return { valido: false, error: "El archivo está dañado o no es un proyecto de Diggin'." };
  }

  const json = entradas[NOMBRE_JSON];
  if (json === undefined) {
    return { valido: false, error: `Al proyecto le falta ${NOMBRE_JSON}.` };
  }

  let contenido: unknown;
  try {
    contenido = JSON.parse(strFromU8(json));
  } catch {
    return { valido: false, error: `${NOMBRE_JSON} está dañado y no se puede leer.` };
  }

  const validacion = validarProyecto(contenido);
  if (!validacion.valido) return validacion;

  const { proyecto, avisos } = validacion;
  const archivos = new Map<string, Uint8Array>();
  const audiosPresentes = proyecto.audios.filter((audio) => {
    const bytes = entradas[audio.archivo];
    if (bytes === undefined || bytes.length === 0) {
      avisos.push(`Falta el audio "${audio.nombreOriginal}"; se han quitado sus cortes.`);
      return false;
    }
    archivos.set(audio.id, bytes);
    return true;
  });
  const idsPresentes = new Set(audiosPresentes.map((audio) => audio.id));

  return {
    valido: true,
    archivos,
    avisos,
    proyecto: {
      ...proyecto,
      audios: audiosPresentes,
      cortes: proyecto.cortes.filter((corte) => idsPresentes.has(corte.audio)),
    },
  };
};
