import { FILTROS_POR_DEFECTO } from '@/datos/filtrosPorDefecto';
import { useStorePersistido } from '@/hooks/useStorePersistido';
import { $filtros, $resultado, RESULTADO_INICIAL } from '@/stores/generador';
import type { Filtros, ResultadoPrompt } from '@/tipos/filtros';

// Los filtros se recuperan de la última sesión al montar, así que se leen con
// useStorePersistido: hasta entonces devuelven lo mismo que renderizó el servidor.

export const useFiltros = (): Filtros => useStorePersistido($filtros, FILTROS_POR_DEFECTO);

export const useResultado = (): ResultadoPrompt =>
  useStorePersistido($resultado, RESULTADO_INICIAL);
