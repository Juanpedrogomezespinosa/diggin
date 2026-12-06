import { useEffect, useRef, useState } from 'react';
import { esTeclaNegra, nombreNota } from '@/lib/pads/midi';
import { soltarEnDirecto, tocarEnDirecto } from '@/stores/instrumentos';

type Props = {
  canal: string;
  /** Primera nota (un Do). */
  desde: number;
  octavas: number;
  /** Notas que se están tocando con otras fuentes (teclado del ordenador), para iluminarlas. */
  encendidas: ReadonlySet<number>;
};

const ANCHO_BLANCA = 22;

/**
 * Teclado de piano en pantalla: se toca con el ratón o el dedo (arrastrando se pasa de una
 * tecla a otra, como un glissando). Cuanto más abajo se pulsa la tecla, más fuerte suena.
 */
export const TecladoPiano = ({ canal, desde, octavas, encendidas }: Props) => {
  const [pulsada, setPulsada] = useState<number | null>(null);
  const arrastrando = useRef(false);
  const fuente = 'pantalla';

  useEffect(() => {
    const terminar = (): void => {
      arrastrando.current = false;
      soltarEnDirecto(fuente);
      setPulsada(null);
    };
    window.addEventListener('pointerup', terminar);
    window.addEventListener('blur', terminar);
    return () => {
      window.removeEventListener('pointerup', terminar);
      window.removeEventListener('blur', terminar);
      soltarEnDirecto(fuente);
    };
  }, []);

  const notas = Array.from({ length: octavas * 12 + 1 }, (_, i) => desde + i);
  const blancas = notas.filter((nota) => !esTeclaNegra(nota));
  const posicionBlanca = new Map(blancas.map((nota, i) => [nota, i]));

  const tocar = (nota: number, evento: React.PointerEvent<HTMLButtonElement>): void => {
    const caja = evento.currentTarget.getBoundingClientRect();
    const altura = (evento.clientY - caja.top) / caja.height;
    const velocidad = Math.round(40 + Math.min(1, Math.max(0, altura)) * 87);
    tocarEnDirecto(fuente, canal, nota, velocidad);
    setPulsada(nota);
  };

  const tecla = (nota: number) => {
    const negra = esTeclaNegra(nota);
    const encendida = pulsada === nota || encendidas.has(nota);
    const izquierda = negra
      ? ((posicionBlanca.get(nota - 1) ?? 0) + 1) * ANCHO_BLANCA - ANCHO_BLANCA * 0.32
      : (posicionBlanca.get(nota) ?? 0) * ANCHO_BLANCA;
    return (
      <button
        key={nota}
        type="button"
        aria-label={nombreNota(nota)}
        onPointerDown={(evento) => {
          if (evento.button !== 0) return;
          evento.currentTarget.releasePointerCapture(evento.pointerId);
          arrastrando.current = true;
          tocar(nota, evento);
        }}
        onPointerEnter={(evento) => {
          if (arrastrando.current) tocar(nota, evento);
        }}
        className={`absolute top-0 rounded-b-sm border ${
          negra
            ? `z-10 h-[62%] border-black ${encendida ? 'bg-acento' : 'bg-neutral-900'}`
            : `h-full border-neutral-400 ${encendida ? 'bg-acento-claro' : 'bg-neutral-100'}`
        }`}
        style={{ left: izquierda, width: negra ? ANCHO_BLANCA * 0.64 : ANCHO_BLANCA }}
      >
        {!negra && nota % 12 === 0 && (
          <span className="pointer-events-none absolute inset-x-0 bottom-0.5 text-center font-mono text-[9px] text-neutral-600">
            {nombreNota(nota)}
          </span>
        )}
      </button>
    );
  };

  return (
    <div
      className="relative h-24 shrink-0 touch-none select-none"
      style={{ width: blancas.length * ANCHO_BLANCA }}
      role="group"
      aria-label="Teclado de piano"
    >
      {notas.map(tecla)}
    </div>
  );
};
