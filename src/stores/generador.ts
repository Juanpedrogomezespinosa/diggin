import { atom, computed } from 'nanostores';
import { DATOS_ESTILOS } from '@/datos/estilos';
import { FILTROS_POR_DEFECTO } from '@/datos/filtrosPorDefecto';
import type { IdInstrumento } from '@/datos/instrumentos';
import { COMPASES_POR_DEFECTO, generarSecciones } from '@/datos/plantillas';
import { filtrosDePunto, type IdPuntoPartida } from '@/datos/puntosPartida';
import { BLOQUEOS_POR_DEFECTO, generarSemilla, generarSorpresa } from '@/lib/aleatorio';
import { construirPrompt } from '@/lib/construirPrompt';
import { aplicarVariacion, type Variacion } from '@/lib/variaciones';
import type {
  BloqueSorpresa,
  Duracion,
  Estilo,
  Filtros,
  Plantilla,
  Seccion,
} from '@/tipos/filtros';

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

/** Bloques que la sorpresa no toca (candados). Se guardan en localStorage. */
export const $bloqueos = atom<BloqueSorpresa[]>(BLOQUEOS_POR_DEFECTO);

export const alternarBloqueo = (bloque: BloqueSorpresa): void => {
  $bloqueos.set(alternar($bloqueos.get(), bloque));
};

export const aplicarSorpresa = (semilla: number): void => {
  $filtros.set(generarSorpresa($filtros.get(), semilla, $bloqueos.get()));
};

/** Carga un punto de partida predefinido. */
export const aplicarPuntoPartida = (id: IdPuntoPartida): void => {
  $filtros.set(filtrosDePunto(id));
};

/** Vuelve a los filtros por defecto. */
export const restablecerFiltros = (): void => {
  $filtros.set(FILTROS_POR_DEFECTO);
};

// --- Cambios que regeneran las secciones desde la plantilla ---

type EstadoEstructura = Pick<
  Filtros,
  'plantilla' | 'principal' | 'capas' | 'duracion' | 'secciones'
>;

/**
 * Estado anterior a la última regeneración, solo si se perdieron retoques
 * manuales. La UI lo usa para ofrecer "Deshacer". null = nada que deshacer.
 */
export const $deshacer = atom<EstadoEstructura | null>(null);

const sinIds = (secciones: readonly Seccion[]): string =>
  JSON.stringify(secciones.map(({ id, ...resto }) => resto));

type CambiosEstructura = Pick<Filtros, 'plantilla' | 'principal' | 'capas' | 'duracion'>;

const regenerar = (cambios: CambiosEstructura): void => {
  const actual = $filtros.get();
  const generadas = generarSecciones(
    actual.plantilla,
    actual.principal,
    actual.capas,
    actual.duracion,
    actual.bpm,
  );
  const habiaRetoques = sinIds(actual.secciones) !== sinIds(generadas);
  $deshacer.set(
    habiaRetoques
      ? {
          plantilla: actual.plantilla,
          principal: actual.principal,
          capas: actual.capas,
          duracion: actual.duracion,
          secciones: actual.secciones,
        }
      : null,
  );
  actualizarFiltros({
    ...cambios,
    secciones: generarSecciones(
      cambios.plantilla,
      cambios.principal,
      cambios.capas,
      cambios.duracion,
      actual.bpm,
    ),
  });
};

export const cambiarPlantilla = (plantilla: Plantilla): void => {
  const { principal, capas, duracion } = $filtros.get();
  regenerar({ plantilla, principal, capas, duracion });
};

/** Corta (~30 s) o larga (~3 min): rehace las secciones de la plantilla con esa duración. */
export const cambiarDuracion = (duracion: Duracion): void => {
  const { plantilla, principal, capas } = $filtros.get();
  regenerar({ plantilla, principal, capas, duracion });
};

export const cambiarPrincipal = (principal: IdInstrumento): void => {
  const { plantilla, capas, duracion } = $filtros.get();
  regenerar({
    plantilla,
    principal,
    capas: capas.filter((capa) => capa !== principal),
    duracion,
  });
};

export const alternarCapa = (capa: IdInstrumento): void => {
  const { plantilla, principal, capas, duracion } = $filtros.get();
  regenerar({ plantilla, principal, capas: alternar(capas, capa), duracion });
};

export const regenerarSecciones = (): void => {
  const { plantilla, principal, capas, duracion } = $filtros.get();
  regenerar({ plantilla, principal, capas, duracion });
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

// --- Deshacer la última regeneración ---

export const deshacerRegeneracion = (): void => {
  const anterior = $deshacer.get();
  if (anterior === null) return;
  actualizarFiltros(anterior);
  $deshacer.set(null);
};

export const descartarDeshacer = (): void => {
  $deshacer.set(null);
};

/** Resultado de los filtros por defecto: lo que renderiza el servidor. */
export const RESULTADO_INICIAL = construirPrompt(FILTROS_POR_DEFECTO);

// --- Variaciones rápidas ---

/**
 * Aplica una variación rápida. Las que cambian el instrumento principal o la
 * plantilla regeneran las secciones (y ofrecen deshacer si había retoques).
 */
export const variar = (variacion: Variacion): void => {
  const nuevo = aplicarVariacion($filtros.get(), variacion, generarSemilla());
  if (variacion === 'instrumento' || variacion === 'plantilla') {
    regenerar({
      plantilla: nuevo.plantilla,
      principal: nuevo.principal,
      capas: nuevo.capas,
      duracion: nuevo.duracion,
    });
    return;
  }
  $filtros.set(nuevo);
};
