import { useRef, type KeyboardEvent, type PointerEvent as EventoPuntero } from 'react';

type Props = {
  etiqueta: string;
  valor: number;
  minimo: number;
  maximo: number;
  /** Valor al hacer doble clic. */
  porDefecto: number;
  alCambiar: (valor: number) => void;
  formatear: (valor: number) => string;
  /** Si el arco sale del centro (panorama) en vez de desde el mínimo (volumen). */
  bipolar?: boolean;
  /** Diámetro en píxeles. */
  tamano?: number;
};

/** Recorrido vertical, en píxeles, para ir del mínimo al máximo. */
const RECORRIDO_PX = 160;
const ANGULO = 135;

const punto = (radio: number, grados: number): [number, number] => {
  const radianes = ((grados - 90) * Math.PI) / 180;
  return [radio * Math.cos(radianes), radio * Math.sin(radianes)];
};

const arco = (radio: number, desde: number, hasta: number): string => {
  const [x1, y1] = punto(radio, desde);
  const [x2, y2] = punto(radio, hasta);
  const grande = Math.abs(hasta - desde) > 180 ? 1 : 0;
  const sentido = hasta > desde ? 1 : 0;
  return `M ${x1} ${y1} A ${radio} ${radio} 0 ${grande} ${sentido} ${x2} ${y2}`;
};

/**
 * Ruleta (knob): se arrastra en vertical (con Mayús, fino), doble clic vuelve al valor por
 * defecto y con el teclado se mueve con las flechas.
 */
export const Ruleta = ({
  etiqueta,
  valor,
  minimo,
  maximo,
  porDefecto,
  alCambiar,
  formatear,
  bipolar = false,
  tamano = 26,
}: Props) => {
  const arrastre = useRef<{ y: number; valor: number } | null>(null);
  const rango = maximo - minimo;
  const fraccion = Math.min(1, Math.max(0, (valor - minimo) / rango));
  const angulo = -ANGULO + fraccion * ANGULO * 2;
  const inicioArco = bipolar ? 0 : -ANGULO;
  const radio = 10;
  const limitar = (v: number): number => Math.min(maximo, Math.max(minimo, v));

  const alMover = (evento: EventoPuntero<SVGSVGElement>): void => {
    const inicio = arrastre.current;
    if (inicio === null) return;
    const escala = evento.shiftKey ? 0.2 : 1;
    alCambiar(
      limitar(inicio.valor + ((inicio.y - evento.clientY) / RECORRIDO_PX) * rango * escala),
    );
  };

  const alTeclado = (evento: KeyboardEvent<SVGSVGElement>): void => {
    const paso = (evento.shiftKey ? 0.01 : 0.05) * rango;
    if (evento.key === 'ArrowUp' || evento.key === 'ArrowRight') alCambiar(limitar(valor + paso));
    else if (evento.key === 'ArrowDown' || evento.key === 'ArrowLeft')
      alCambiar(limitar(valor - paso));
    else if (evento.key === 'Home' || evento.key === 'Delete') alCambiar(porDefecto);
    else return;
    evento.preventDefault();
  };

  return (
    <svg
      role="slider"
      tabIndex={0}
      aria-label={etiqueta}
      aria-valuemin={minimo}
      aria-valuemax={maximo}
      aria-valuenow={Math.round(valor * 100) / 100}
      aria-valuetext={formatear(valor)}
      width={tamano}
      height={tamano}
      viewBox="-13 -13 26 26"
      className="shrink-0 cursor-ns-resize touch-none rounded-full focus-visible:outline-2 focus-visible:outline-acento"
      onPointerDown={(evento) => {
        if (evento.button !== 0) return;
        evento.currentTarget.setPointerCapture(evento.pointerId);
        arrastre.current = { y: evento.clientY, valor };
      }}
      onPointerMove={alMover}
      onPointerUp={() => {
        arrastre.current = null;
      }}
      onPointerCancel={() => {
        arrastre.current = null;
      }}
      onDoubleClick={() => alCambiar(porDefecto)}
      onKeyDown={alTeclado}
    >
      <title>{`${etiqueta}: ${formatear(valor)} (doble clic: ${formatear(porDefecto)})`}</title>
      <circle r={radio + 1.5} className="fill-fondo" />
      <path
        d={arco(radio, -ANGULO, ANGULO)}
        className="fill-none stroke-borde-fuerte"
        strokeWidth={2.5}
        strokeLinecap="round"
      />
      {Math.abs(angulo - inicioArco) > 0.5 && (
        <path
          d={arco(radio, Math.min(inicioArco, angulo), Math.max(inicioArco, angulo))}
          className="fill-none stroke-acento"
          strokeWidth={2.5}
          strokeLinecap="round"
        />
      )}
      <line
        x1={0}
        y1={0}
        x2={punto(radio - 2, angulo)[0]}
        y2={punto(radio - 2, angulo)[1]}
        className="stroke-texto"
        strokeWidth={2}
        strokeLinecap="round"
      />
    </svg>
  );
};
