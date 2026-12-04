import { useStore } from '@nanostores/react';
import { useEffect, useState } from 'react';
import { $sonando, posicionCancion, posicionSonando } from '@/stores/secuenciador';

/**
 * Posición que suena, refrescada en cada fotograma mientras hay Play (null si está parado
 * o si `activa` es false). En la canción cuenta desde su principio; si no, desde el Play.
 */
export const usePosicion = (activa: boolean, enCancion: boolean): number | null => {
  const sonando = useStore($sonando);
  const [posicion, setPosicion] = useState<number | null>(null);
  useEffect(() => {
    if (!sonando || !activa) {
      setPosicion(null);
      return;
    }
    let fotograma = 0;
    const avanzar = (): void => {
      setPosicion(enCancion ? posicionCancion() : posicionSonando());
      fotograma = requestAnimationFrame(avanzar);
    };
    fotograma = requestAnimationFrame(avanzar);
    return () => cancelAnimationFrame(fotograma);
  }, [sonando, activa, enCancion]);
  return posicion;
};
