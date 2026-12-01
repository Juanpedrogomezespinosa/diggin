import { useStore } from '@nanostores/react';
import type { ReadableAtom } from 'nanostores';
import { useEffect, useState } from 'react';
import { cargarPersistencia } from '@/stores/persistencia';

/**
 * Lee un store persistido en localStorage sin romper la hidratación.
 * Hasta que la isla está montada devuelve el valor inicial, el mismo que
 * renderizó el servidor, aunque otra isla ya haya cargado los datos.
 */
export const useStorePersistido = <T>(store: ReadableAtom<T>, valorInicial: T): T => {
  const valor = useStore(store);
  const [montado, setMontado] = useState(false);

  useEffect(() => {
    cargarPersistencia();
    setMontado(true);
  }, []);

  return montado ? valor : valorInicial;
};
