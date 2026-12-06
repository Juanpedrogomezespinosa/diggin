import { useStore } from '@nanostores/react';
import { claseBoton } from '@/componentes/ui/clases';
import { NOTA_TECLA_Z, OCTAVAS_TECLADO_PC } from '@/lib/instrumentos/tecladoPc';
import { nombreNota } from '@/lib/pads/midi';
import { $octavaTecladoPc, cambiarOctavaTecladoPc } from '@/stores/instrumentos';

const clasePequeno = `${claseBoton} !px-2 !py-1 !text-xs`;

/** Octava del teclado del ordenador: botones − y +, y la nota que toca la Z. */
export const SelectorOctava = () => {
  const octava = useStore($octavaTecladoPc);
  return (
    <span className="flex items-center gap-1 text-xs">
      <span className="text-texto-suave">Octava</span>
      <button
        type="button"
        className={clasePequeno}
        onClick={() => cambiarOctavaTecladoPc(-1)}
        disabled={octava <= OCTAVAS_TECLADO_PC.minimo}
        aria-label="Bajar una octava"
        title="Bajar una octava (también la tecla de la derecha del 0 o el − del teclado numérico)"
      >
        −
      </button>
      <span
        className="min-w-16 text-center font-mono"
        title="Nota de la Z; la fila de arriba (Q) empieza una octava más arriba"
      >
        {octava > 0 ? '+' : ''}
        {octava} · Z = {nombreNota(NOTA_TECLA_Z + octava * 12)}
      </span>
      <button
        type="button"
        className={clasePequeno}
        onClick={() => cambiarOctavaTecladoPc(1)}
        disabled={octava >= OCTAVAS_TECLADO_PC.maximo}
        aria-label="Subir una octava"
        title="Subir una octava (también la tecla ¡ o el + del teclado numérico)"
      >
        +
      </button>
    </span>
  );
};
