import { useStore } from '@nanostores/react';
import { useEffect, useMemo, useRef, type PointerEvent as EventoPuntero } from 'react';
import { claseBoton } from '@/componentes/ui/clases';
import {
  RECORTE_COMPLETO,
  esRecorteCompleto,
  type RecortePad as Recorte,
} from '@/lib/pads/formato';
import { clavePad } from '@/lib/pads/motorPads';
import { $padsListos, cambiarRecorte, sonidoDePad, type Lugar } from '@/stores/pads';

const ANCHO = 800;
const ALTO = 96;
/** Distancia en píxeles de pantalla a la que se agarra un borde. */
const AGARRE_PX = 14;

/** Pico mínimo y máximo de cada columna, mezclando los canales. */
const calcularPicos = (buffer: AudioBuffer): Float32Array => {
  const picos = new Float32Array(ANCHO * 2);
  const canales = Array.from({ length: buffer.numberOfChannels }, (_, c) =>
    buffer.getChannelData(c),
  );
  const porColumna = buffer.length / ANCHO;
  for (let x = 0; x < ANCHO; x += 1) {
    const desde = Math.floor(x * porColumna);
    const hasta = Math.max(desde + 1, Math.floor((x + 1) * porColumna));
    let minimo = 0;
    let maximo = 0;
    // Con muestras de sobra, basta con mirar unas cuantas por columna
    const salto = Math.max(1, Math.floor((hasta - desde) / 64));
    for (let i = desde; i < hasta; i += salto) {
      for (const canal of canales) {
        const valor = canal[i] ?? 0;
        if (valor < minimo) minimo = valor;
        if (valor > maximo) maximo = valor;
      }
    }
    picos[x * 2] = minimo;
    picos[x * 2 + 1] = maximo;
  }
  return picos;
};

const tiempo = (segundos: number): string =>
  segundos < 1 ? `${Math.round(segundos * 1000)} ms` : `${segundos.toFixed(3).replace('.', ',')} s`;

type Props = { lugar: Lugar; recorte: Recorte; reverse: boolean };

/** Onda de la muestra del pad con el inicio y el fin que suenan, para arrastrarlos. */
export const RecortePad = ({ lugar, recorte, reverse }: Props) => {
  const listos = useStore($padsListos);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const arrastrando = useRef<'inicio' | 'fin' | null>(null);
  const clave = clavePad(lugar.banco, lugar.indice);
  // Se vuelve a pedir cuando el pad termina de cargar su sonido
  const buffer = useMemo(
    () => (listos.has(clave) ? sonidoDePad(lugar) : undefined),
    [listos, clave],
  );
  const picos = useMemo(() => (buffer === undefined ? null : calcularPicos(buffer)), [buffer]);

  useEffect(() => {
    const contexto = lienzo.current?.getContext('2d');
    if (contexto === undefined || contexto === null) return;
    const estilo = getComputedStyle(document.documentElement);
    const color = (variable: string, porDefecto: string): string =>
      estilo.getPropertyValue(variable).trim() || porDefecto;
    contexto.clearRect(0, 0, ANCHO, ALTO);
    if (picos === null) return;
    const acento = color('--color-acento', '#f59e0b');
    const suave = color('--color-texto-suave', '#888');
    const xInicio = recorte.inicio * ANCHO;
    const xFin = recorte.fin * ANCHO;
    const medio = ALTO / 2;
    for (let x = 0; x < ANCHO; x += 1) {
      const dentro = x >= xInicio && x <= xFin;
      contexto.fillStyle = dentro ? acento : suave;
      contexto.globalAlpha = dentro ? 0.9 : 0.35;
      const minimo = picos[x * 2] ?? 0;
      const maximo = picos[x * 2 + 1] ?? 0;
      const arriba = medio - maximo * medio;
      const abajo = medio - minimo * medio;
      contexto.fillRect(x, arriba, 1, Math.max(1, abajo - arriba));
    }
    contexto.globalAlpha = 1;
    contexto.fillStyle = color('--color-texto', '#fff');
    contexto.fillRect(Math.max(0, xInicio - 1), 0, 2, ALTO);
    contexto.fillRect(Math.min(ANCHO - 2, xFin - 1), 0, 2, ALTO);
  }, [picos, recorte.inicio, recorte.fin]);

  const fraccionDe = (evento: EventoPuntero<HTMLCanvasElement>): number => {
    const caja = evento.currentTarget.getBoundingClientRect();
    return Math.min(1, Math.max(0, (evento.clientX - caja.left) / caja.width));
  };

  const alPulsar = (evento: EventoPuntero<HTMLCanvasElement>): void => {
    if (evento.button !== 0) return;
    const caja = evento.currentTarget.getBoundingClientRect();
    const x = evento.clientX - caja.left;
    const aInicio = Math.abs(x - recorte.inicio * caja.width);
    const aFin = Math.abs(x - recorte.fin * caja.width);
    // Cerca de un borde, se agarra ese; si no, el más cercano salta al clic
    const borde = aInicio <= aFin ? 'inicio' : 'fin';
    arrastrando.current = borde;
    evento.currentTarget.setPointerCapture(evento.pointerId);
    if (Math.min(aInicio, aFin) > AGARRE_PX) mover(evento);
  };

  const mover = (evento: EventoPuntero<HTMLCanvasElement>): void => {
    const borde = arrastrando.current;
    if (borde === null) return;
    const fraccion = fraccionDe(evento);
    cambiarRecorte(
      lugar,
      borde === 'inicio' ? { ...recorte, inicio: fraccion } : { ...recorte, fin: fraccion },
    );
  };

  const duracion = buffer?.duration ?? 0;
  return (
    <div className="space-y-2 rounded-lg border border-borde p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">Recorte</h3>
        <span className="text-xs text-texto-suave">
          {duracion > 0
            ? `${tiempo(recorte.inicio * duracion)} → ${tiempo(recorte.fin * duracion)} · suena ${tiempo((recorte.fin - recorte.inicio) * duracion)} de ${tiempo(duracion)}`
            : 'Sin sonido cargado'}
          {reverse && ' · con Reverse suena del fin al inicio'}
        </span>
        <button
          type="button"
          className={`${claseBoton} ml-auto !px-2 !py-1 !text-xs`}
          disabled={esRecorteCompleto(recorte)}
          onClick={() => cambiarRecorte(lugar, RECORTE_COMPLETO)}
        >
          Muestra entera
        </button>
      </div>
      <canvas
        ref={lienzo}
        width={ANCHO}
        height={ALTO}
        role="img"
        aria-label="Onda de la muestra del pad: arrastra los bordes para recortarla"
        className="h-20 w-full cursor-ew-resize touch-none rounded-md bg-fondo"
        onPointerDown={alPulsar}
        onPointerMove={mover}
        onPointerUp={() => {
          arrastrando.current = null;
        }}
        onPointerCancel={() => {
          arrastrando.current = null;
        }}
      />
      <p className="text-xs text-texto-suave">
        Arrastra el borde izquierdo o el derecho para elegir qué parte suena. No cambia el corte del
        sampler.
      </p>
    </div>
  );
};
