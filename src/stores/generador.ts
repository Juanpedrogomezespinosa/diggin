import { atom, computed } from 'nanostores';
import { DATOS_ESTILOS } from '@/datos/estilos';
import { FILTROS_POR_DEFECTO } from '@/datos/filtrosPorDefecto';
import type { IdInstrumento } from '@/datos/instrumentos';
import { COMPASES_POR_DEFECTO, generarSecciones } from '@/datos/plantillas';
import { generarSorpresa } from '@/lib/aleatorio';
import { construirPrompt } from '@/lib/construirPrompt';
import type { Estilo, Filtros, Plantilla, Seccion } from '@/tipos/filtros';

/** Filtros actuales. Compartidos entre todas las islas. */
export const $filtros = atom<Filtros>(FILTROS_POR_DEFECTO);

/** Resultado derivado: se recalcula cada vez que cambian los filtros. */
export const $resultado = computed($filtros, construirPrompt);

export const actualizarFiltros = (cambios: Partial<Filtros>): void => {
  $filtros.set({ ...$filtros.get(), ...cambios });
};

/** Añade o quita un valor de una lista. */
export const alternar = <T>(lista: readonly T[], valor: T): T[] =>
  lista.includes(valor) ? lista.filter((elemento) => elemento !== valor) : [...lista, valor];

/** Al cambiar de estilo, el BPM pasa al valor por defecto del estilo. */
export const cambiarEstilo = (estilo: Estilo): void => {
  actualizarFiltros({ estilo, bpm: DATOS_ESTILOS[estilo].bpmPorDefecto });
};

export const aplicarSorpresa = (semilla: number): void => {
  $filtros.set(generarSorpresa($filtros.get(), semilla));
};

// --- Cambios que regeneran las secciones desde la plantilla ---

const regenerar = (cambios: Pick<Filtros, 'plantilla' | 'principal' | 'capas'>): void => {
  actualizarFiltros({
    ...cambios,
    secciones: generarSecciones(cambios.plantilla, cambios.principal, cambios.capas),
  });
};

export const cambiarPlantilla = (plantilla: Plantilla): void => {
  const { principal, capas } = $filtros.get();
  regenerar({ plantilla, principal, capas });
};

export const cambiarPrincipal = (principal: IdInstrumento): void => {
  const { plantilla, capas } = $filtros.get();
  regenerar({ plantilla, principal, capas: capas.filter((capa) => capa !== principal) });
};

export const alternarCapa = (capa: IdInstrumento): void => {
  const { plantilla, principal, capas } = $filtros.get();
  regenerar({ plantilla, principal, capas: alternar(capas, capa) });
};

export const regenerarSecciones = (): void => {
  const { plantilla, principal, capas } = $filtros.get();
  regenerar({ plantilla, principal, capas });
};

// --- Edición manual de secciones ---

const cambiarSecciones = (transformar: (secciones: Seccion[]) => Seccion[]): void => {
  actualizarFiltros({ secciones: transformar($filtros.get().secciones) });
};

export const actualizarSeccion = (id: string, cambios: Partial<Omit<Seccion, 'id'>>): void => {
  cambiarSecciones((secciones) =>
    secciones.map((seccion) => (seccion.id === id ? { ...seccion, ...cambios } : seccion)),
  );
};

export const alternarInstrumentoSeccion = (id: string, instrumento: IdInstrumento): void => {
  cambiarSecciones((secciones) =>
    secciones.map((seccion) =>
      seccion.id === id
        ? { ...seccion, instrumentos: alternar(seccion.instrumentos, instrumento) }
        : seccion,
    ),
  );
};

/** Añade una sección al final que repite la última (o el principal solo, si no hay ninguna). */
export const anadirSeccion = (): void => {
  const { secciones, principal } = $filtros.get();
  const ultima = secciones[secciones.length - 1];
  const nueva: Seccion = {
    id: crypto.randomUUID(),
    tipo: ultima ? 'repeticion' : 'solo',
    compases: ultima?.compases ?? COMPASES_POR_DEFECTO,
    instrumentos: ultima ? [...ultima.instrumentos] : [principal],
  };
  cambiarSecciones((lista) => [...lista, nueva]);
};

export const quitarSeccion = (id: string): void => {
  cambiarSecciones((secciones) => secciones.filter((seccion) => seccion.id !== id));
};

export const moverSeccion = (id: string, desplazamiento: -1 | 1): void => {
  cambiarSecciones((secciones) => {
    const indice = secciones.findIndex((seccion) => seccion.id === id);
    const destino = indice + desplazamiento;
    const actual = secciones[indice];
    const otra = secciones[destino];
    if (actual === undefined || otra === undefined) return secciones;
    const copia = [...secciones];
    copia[indice] = otra;
    copia[destino] = actual;
    return copia;
  });
};
