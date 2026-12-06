import { DATOS_ESTILOS } from '@/datos/estilos';
import { generarSecciones } from '@/datos/plantillas';
import { crearAleatorio, elegir, enteroEntre, instrumentosMelodicos } from '@/lib/aleatorio';
import { BPM_MAXIMO, BPM_MINIMO } from '@/lib/construirPrompt';
import { PLANTILLAS, TONICAS, type Filtros } from '@/tipos/filtros';

export const VARIACIONES = ['tonalidad', 'instrumento', 'bpmMenos', 'bpmMas', 'plantilla'] as const;
export type Variacion = (typeof VARIACIONES)[number];

export const ETIQUETAS_VARIACION: Record<Variacion, string> = {
  tonalidad: 'Otra tonalidad',
  instrumento: 'Otro instrumento',
  bpmMenos: '−5 BPM',
  bpmMas: '+5 BPM',
  plantilla: 'Otra plantilla',
};

/** Paso de BPM de las variaciones rápidas. */
export const PASO_BPM = 5;

/**
 * Aplica una variación rápida a los filtros. Función pura: el azar sale de la semilla.
 * Las variaciones de instrumento y plantilla no regeneran las secciones:
 * eso lo hace el store, que además ofrece deshacer.
 */
export const aplicarVariacion = (
  filtros: Filtros,
  variacion: Variacion,
  semilla: number,
): Filtros => {
  const azar = crearAleatorio(semilla);
  switch (variacion) {
    case 'tonalidad': {
      const tonica = elegir(
        azar,
        TONICAS.filter((valor) => valor !== filtros.tonica),
      );
      return { ...filtros, tonica, modo: filtros.modo === 'libre' ? 'menor' : filtros.modo };
    }
    case 'instrumento': {
      const principal = elegir(
        azar,
        instrumentosMelodicos().filter((id) => id !== filtros.principal),
      );
      return { ...filtros, principal, capas: filtros.capas.filter((capa) => capa !== principal) };
    }
    case 'bpmMenos':
      return { ...filtros, bpm: Math.max(BPM_MINIMO, filtros.bpm - PASO_BPM) };
    case 'bpmMas':
      return { ...filtros, bpm: Math.min(BPM_MAXIMO, filtros.bpm + PASO_BPM) };
    case 'plantilla': {
      const indice = PLANTILLAS.indexOf(filtros.plantilla);
      const plantilla = PLANTILLAS[(indice + 1) % PLANTILLAS.length] ?? filtros.plantilla;
      return { ...filtros, plantilla };
    }
  }
};

/**
 * Variaciones de una configuración completa (galería de presets). Mantienen lo
 * que define el preset (estilo, carácter, instrumentos, modo y exclusiones) y
 * cambian la tónica, el tempo (dentro del rango del estilo) y la plantilla. La
 * duración se mantiene: las de un preset de la biblioteca también duran unos 3 minutos.
 */
export const variacionesDeFiltros = (
  filtros: Filtros,
  semilla: number,
  cantidad: number,
): Filtros[] => {
  const azar = crearAleatorio(semilla);
  const rango = DATOS_ESTILOS[filtros.estilo];
  return Array.from({ length: cantidad }, () => {
    const tonica = elegir(azar, TONICAS);
    const bpm = enteroEntre(azar, rango.bpmMinimo, rango.bpmMaximo);
    const plantilla = elegir(azar, PLANTILLAS);
    return {
      ...filtros,
      tonica,
      bpm,
      plantilla,
      secciones: generarSecciones(
        plantilla,
        filtros.principal,
        filtros.capas,
        filtros.duracion,
        bpm,
      ),
      semilla: null,
    };
  });
};
