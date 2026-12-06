import type { IdInstrumento } from '@/datos/instrumentos';
import type { Duracion, Plantilla, Seccion, TipoSeccion } from '@/tipos/filtros';

export type DatosPlantilla = {
  readonly etiqueta: string;
  readonly descripcion: string;
};

export const DATOS_PLANTILLAS: Record<Plantilla, DatosPlantilla> = {
  soloRepeticionCapa: {
    etiqueta: 'Solo → repetición → capa',
    descripcion:
      'El principal solo, se repite y al final entran las capas. Es la que funcionó en Gemini.',
  },
  soloPuro: {
    etiqueta: 'Solo puro',
    descripcion: 'Solo el instrumento principal durante toda la pista.',
  },
  capasProgresivas: {
    etiqueta: 'Capas progresivas',
    descripcion: 'El principal solo y después entra una capa nueva en cada sección.',
  },
  idaYVuelta: {
    etiqueta: 'Ida y vuelta',
    descripcion:
      'Solo, entran las capas y vuelve a quedarse solo: los dos extremos quedan limpios.',
  },
};

/** Compases por sección al generar una plantilla. */
export const COMPASES_POR_DEFECTO = 4;

export const ETIQUETAS_DURACION: Record<Duracion, string> = {
  corta: 'Corta (~30 s)',
  larga: 'Larga (~3 min)',
};

/** Duración objetivo de una estructura larga, en segundos. */
export const SEGUNDOS_LARGA = 180;

/** Límites de compases de una sección en la estructura larga (múltiplos de 4). */
const COMPASES_MINIMOS_LARGA = 4;
const COMPASES_MAXIMOS_LARGA = 16;

type Paso = [TipoSeccion, IdInstrumento[], number];

/** Estructura corta: tres o cuatro secciones de 4 compases (unos 30 s). */
const pasosCortos = (
  plantilla: Plantilla,
  principal: IdInstrumento,
  capas: readonly IdInstrumento[],
): Paso[] => {
  const pasos: Paso[] = [];
  const n = COMPASES_POR_DEFECTO;
  switch (plantilla) {
    case 'soloRepeticionCapa':
      pasos.push(['solo', [principal], n], ['repeticion', [principal], n]);
      if (capas.length > 0) pasos.push(['capa', [principal, ...capas], n]);
      break;
    case 'soloPuro':
      pasos.push(
        ['solo', [principal], n],
        ['repeticion', [principal], n],
        ['repeticion', [principal], n],
      );
      break;
    case 'capasProgresivas': {
      pasos.push(['solo', [principal], n]);
      const acumuladas: IdInstrumento[] = [principal];
      for (const capa of capas) {
        acumuladas.push(capa);
        pasos.push(['capa', [...acumuladas], n]);
      }
      break;
    }
    case 'idaYVuelta':
      pasos.push(['solo', [principal], n]);
      if (capas.length > 0) pasos.push(['capa', [principal, ...capas], n]);
      pasos.push(['solo', [principal], n]);
      break;
  }
  return pasos;
};

/**
 * Estructura larga (unos 3 minutos): cada plantilla sigue su propio arco, con
 * tramos limpios del principal al principio y al final, variaciones de la melodía
 * y un breakdown en el que una capa se queda sola (otro tramo limpio que samplear).
 * Los compases son pesos: después se escalan al BPM para llegar a SEGUNDOS_LARGA.
 */
const pasosLargos = (
  plantilla: Plantilla,
  principal: IdInstrumento,
  capas: readonly IdInstrumento[],
): Paso[] => {
  const P = [principal];
  const todos = [principal, ...capas];
  const primeraCapa = capas[0];
  const conCapas = primeraCapa !== undefined;
  // Sin capas, el breakdown deja al principal solo y escaso
  const breakdown: Paso = ['breakdown', conCapas ? [primeraCapa] : P, 8];

  switch (plantilla) {
    case 'soloRepeticionCapa':
      return conCapas
        ? [
            ['solo', P, 8],
            ['repeticion', P, 8],
            ['variacion', P, 8],
            ['capa', todos, 8],
            ['repeticion', todos, 8],
            breakdown,
            ['capa', todos, 8],
            ['variacion', todos, 8],
            ['solo', P, 8],
          ]
        : [
            ['solo', P, 8],
            ['repeticion', P, 8],
            ['variacion', P, 8],
            ['repeticion', P, 8],
            breakdown,
            ['variacion', P, 8],
            ['solo', P, 8],
          ];
    case 'soloPuro':
      return [
        ['solo', P, 8],
        ['repeticion', P, 8],
        ['variacion', P, 8],
        ['repeticion', P, 8],
        ['breakdown', P, 4],
        ['variacion', P, 8],
        ['repeticion', P, 8],
        ['solo', P, 8],
      ];
    case 'capasProgresivas': {
      const pasos: Paso[] = [
        ['solo', P, 8],
        ['repeticion', P, 4],
      ];
      const acumuladas: IdInstrumento[] = [principal];
      capas.forEach((capa, indice) => {
        acumuladas.push(capa);
        pasos.push(['capa', [...acumuladas], 8]);
        if (indice === 0) pasos.push(['variacion', [...acumuladas], 8]);
      });
      if (conCapas) {
        pasos.push(breakdown, ['capa', todos, 8], ['variacion', todos, 8]);
      } else {
        pasos.push(['variacion', P, 8], breakdown);
      }
      pasos.push(['solo', P, 8]);
      return pasos;
    }
    case 'idaYVuelta':
      return conCapas
        ? [
            ['solo', P, 8],
            ['variacion', P, 8],
            ['capa', todos, 8],
            ['repeticion', todos, 8],
            ['solo', P, 8],
            breakdown,
            ['capa', todos, 8],
            ['variacion', todos, 8],
            ['solo', P, 8],
          ]
        : [
            ['solo', P, 8],
            ['variacion', P, 8],
            ['repeticion', P, 8],
            breakdown,
            ['solo', P, 8],
            ['variacion', P, 8],
            ['solo', P, 8],
          ];
  }
};

const aMultiploDe4 = (compases: number): number =>
  Math.min(COMPASES_MAXIMOS_LARGA, Math.max(COMPASES_MINIMOS_LARGA, Math.round(compases / 4) * 4));

/**
 * Escala los compases de los pasos para que la estructura dure unos SEGUNDOS_LARGA
 * al BPM dado, en múltiplos de 4 compases. El sobrante se reparte por las
 * repeticiones y variaciones (si no hay, por todas las secciones).
 */
const escalarAlBpm = (pasos: Paso[], bpm: number): Paso[] => {
  const objetivo = Math.round((SEGUNDOS_LARGA * bpm) / 240);
  const pesos = pasos.reduce((suma, [, , compases]) => suma + compases, 0);
  const escalados: Paso[] = pasos.map(([tipo, instrumentos, compases]) => [
    tipo,
    instrumentos,
    aMultiploDe4((compases * objetivo) / pesos),
  ]);
  // Primero se tocan las repeticiones y las variaciones; si ninguna puede, el resto.
  // Dentro de cada grupo se reparte por turnos: la que se toca pasa al final.
  const esAjustable = ([tipo]: Paso): boolean => tipo === 'repeticion' || tipo === 'variacion';
  const grupos = [escalados.filter(esAjustable), escalados.filter((paso) => !esAjustable(paso))];
  let total = escalados.reduce((suma, [, , compases]) => suma + compases, 0);
  // Cada cambio mueve 4 compases; se para cuando quedan 2 o menos de diferencia
  while (Math.abs(objetivo - total) > 2) {
    const signo = objetivo > total ? 4 : -4;
    const cabe = (paso: Paso): boolean =>
      paso[2] + signo >= COMPASES_MINIMOS_LARGA && paso[2] + signo <= COMPASES_MAXIMOS_LARGA;
    const grupo = grupos.find((candidatos) => candidatos.some(cabe));
    const paso = grupo?.find(cabe);
    if (grupo === undefined || paso === undefined) break;
    paso[2] += signo;
    total += signo;
    grupo.push(...grupo.splice(grupo.indexOf(paso), 1));
  }
  return escalados;
};

/**
 * Genera las secciones de una plantilla a partir del instrumento principal y las capas.
 * La duración larga necesita el BPM para que la estructura dure unos 3 minutos.
 * Función pura: los ids son deterministas (seccion-1, seccion-2...).
 */
export const generarSecciones = (
  plantilla: Plantilla,
  principal: IdInstrumento,
  capas: readonly IdInstrumento[],
  duracion: Duracion,
  bpm: number,
): Seccion[] => {
  const capasSinPrincipal = capas.filter((capa) => capa !== principal);
  const pasos =
    duracion === 'larga'
      ? escalarAlBpm(pasosLargos(plantilla, principal, capasSinPrincipal), bpm)
      : pasosCortos(plantilla, principal, capasSinPrincipal);

  return pasos.map(([tipo, instrumentos, compases], indice) => ({
    id: `seccion-${indice + 1}`,
    tipo,
    compases,
    instrumentos,
  }));
};
