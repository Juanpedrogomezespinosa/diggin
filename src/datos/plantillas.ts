import type { IdInstrumento } from '@/datos/instrumentos';
import type { Plantilla, Seccion, TipoSeccion } from '@/tipos/filtros';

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

/**
 * Genera las secciones de una plantilla a partir del instrumento principal y las capas.
 * Función pura: los ids son deterministas (seccion-1, seccion-2...).
 */
export const generarSecciones = (
  plantilla: Plantilla,
  principal: IdInstrumento,
  capas: readonly IdInstrumento[],
): Seccion[] => {
  const capasSinPrincipal = capas.filter((capa) => capa !== principal);
  const pasos: [TipoSeccion, IdInstrumento[]][] = [];

  switch (plantilla) {
    case 'soloRepeticionCapa':
      pasos.push(['solo', [principal]], ['repeticion', [principal]]);
      if (capasSinPrincipal.length > 0) pasos.push(['capa', [principal, ...capasSinPrincipal]]);
      break;
    case 'soloPuro':
      pasos.push(['solo', [principal]], ['repeticion', [principal]], ['repeticion', [principal]]);
      break;
    case 'capasProgresivas': {
      pasos.push(['solo', [principal]]);
      const acumuladas: IdInstrumento[] = [principal];
      for (const capa of capasSinPrincipal) {
        acumuladas.push(capa);
        pasos.push(['capa', [...acumuladas]]);
      }
      break;
    }
    case 'idaYVuelta':
      pasos.push(['solo', [principal]]);
      if (capasSinPrincipal.length > 0) pasos.push(['capa', [principal, ...capasSinPrincipal]]);
      pasos.push(['solo', [principal]]);
      break;
  }

  return pasos.map(([tipo, instrumentos], indice) => ({
    id: `seccion-${indice + 1}`,
    tipo,
    compases: COMPASES_POR_DEFECTO,
    instrumentos,
  }));
};
