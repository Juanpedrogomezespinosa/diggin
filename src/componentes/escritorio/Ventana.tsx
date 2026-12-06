import { useStore } from '@nanostores/react';
import { useRef, type PointerEvent as EventoPuntero, type ReactNode } from 'react';
import {
  $altoBarra,
  $ordenVentanas,
  $ventanas,
  $ventanasOcultas,
  MINIMO_VENTANA,
  VENTANAS,
  alFrente,
  alternarMaximizada,
  cambiarVentana,
  cerrarVentana,
  type IdVentana,
} from '@/stores/ventanas';

/** Píxeles de la ventana que tienen que quedar a la vista al arrastrarla fuera. */
const MARGEN_VISIBLE = 80;

type Arrastre =
  | { tipo: 'mover'; dx: number; dy: number }
  | { tipo: 'redimensionar'; x: number; y: number; ancho: number; alto: number };

/**
 * Ventana flotante del escritorio: se arrastra por la barra de título, cambia de tamaño
 * desde la esquina, se maximiza con doble clic y pasa al frente al tocarla. Cerrada,
 * su contenido sigue montado (escondido), para que no pierda su estado.
 */
export const Ventana = ({
  id,
  titulo,
  children,
}: {
  id: IdVentana;
  /** Título propio (la ventana de un instrumento lleva el nombre del canal). */
  titulo?: string;
  children: ReactNode;
}) => {
  const ventanas = useStore($ventanas);
  const orden = useStore($ordenVentanas);
  const ocultas = useStore($ventanasOcultas);
  const altoBarra = useStore($altoBarra);
  const arrastre = useRef<Arrastre | null>(null);
  const estado = ventanas[id];
  const datos = VENTANAS[id];
  const visible = estado.abierta && !ocultas;
  const delante = orden.at(-1) === id;

  const limitar = (x: number, y: number) => ({
    x: Math.min(window.innerWidth - MARGEN_VISIBLE, Math.max(MARGEN_VISIBLE - estado.ancho, x)),
    y: Math.min(window.innerHeight - 32, Math.max(altoBarra, y)),
  });

  const alPulsarTitulo = (evento: EventoPuntero<HTMLDivElement>): void => {
    if (evento.button !== 0 || estado.maximizada) return;
    if ((evento.target as HTMLElement).closest('button') !== null) return;
    evento.currentTarget.setPointerCapture(evento.pointerId);
    arrastre.current = {
      tipo: 'mover',
      dx: evento.clientX - estado.x,
      dy: evento.clientY - estado.y,
    };
  };

  const alPulsarEsquina = (evento: EventoPuntero<HTMLDivElement>): void => {
    if (evento.button !== 0 || estado.maximizada) return;
    evento.stopPropagation();
    evento.currentTarget.setPointerCapture(evento.pointerId);
    arrastre.current = {
      tipo: 'redimensionar',
      x: evento.clientX,
      y: evento.clientY,
      ancho: estado.ancho,
      alto: estado.alto,
    };
  };

  const alMover = (evento: EventoPuntero<HTMLDivElement>): void => {
    const actual = arrastre.current;
    if (actual === null) return;
    if (actual.tipo === 'mover') {
      cambiarVentana(id, limitar(evento.clientX - actual.dx, evento.clientY - actual.dy));
    } else {
      cambiarVentana(id, {
        ancho: Math.max(MINIMO_VENTANA.ancho, actual.ancho + evento.clientX - actual.x),
        alto: Math.max(MINIMO_VENTANA.alto, actual.alto + evento.clientY - actual.y),
      });
    }
  };

  const alSoltar = (): void => {
    arrastre.current = null;
  };

  // Si la ventana del navegador se ha hecho más pequeña, la ventana vuelve a la vista
  const { x, y } =
    typeof window === 'undefined' ? { x: estado.x, y: estado.y } : limitar(estado.x, estado.y);

  return (
    <div
      role="dialog"
      aria-label={titulo ?? datos.titulo}
      aria-hidden={!visible}
      onPointerDownCapture={() => alFrente(id)}
      className={`fixed flex flex-col overflow-clip rounded-lg border bg-panel shadow-2xl shadow-black/60 ${
        delante ? 'border-acento/70' : 'border-borde-fuerte'
      }`}
      style={{
        display: visible ? 'flex' : 'none',
        zIndex: 20 + orden.indexOf(id),
        ...(estado.maximizada
          ? { left: 0, right: 0, top: altoBarra, bottom: 0 }
          : { left: x, top: y, width: estado.ancho, height: estado.alto }),
      }}
    >
      <div
        className={`flex h-8 shrink-0 cursor-grab items-center gap-2 border-b border-borde-fuerte px-2 text-sm select-none active:cursor-grabbing ${
          delante ? 'bg-superficie-alta' : 'bg-superficie'
        }`}
        onPointerDown={alPulsarTitulo}
        onPointerMove={alMover}
        onPointerUp={alSoltar}
        onPointerCancel={alSoltar}
        onDoubleClick={() => alternarMaximizada(id)}
        title="Arrastra para mover · doble clic: maximizar"
      >
        <span className="truncate font-semibold">{titulo ?? datos.titulo}</span>
        {datos.tecla !== null && (
          <span className="rounded border border-borde-fuerte px-1 font-mono text-[10px] text-texto-suave">
            {datos.tecla}
          </span>
        )}
        <span className="ml-auto flex gap-1">
          <button
            type="button"
            onClick={() => alternarMaximizada(id)}
            aria-label={estado.maximizada ? 'Restaurar' : 'Maximizar'}
            className="h-6 w-6 rounded text-texto-suave hover:bg-fondo hover:text-texto"
          >
            {estado.maximizada ? '❐' : '□'}
          </button>
          <button
            type="button"
            onClick={() => cerrarVentana(id)}
            aria-label={`Cerrar ${titulo ?? datos.titulo}`}
            className="h-6 w-6 rounded text-texto-suave hover:bg-red-900 hover:text-texto"
          >
            ✕
          </button>
        </span>
      </div>
      {/* Los paneles de dentro pierden su marco: ya lo pone la ventana (salvo a pantalla
          completa, que necesitan su fondo para tapar lo de detrás). El marco recorta con overflow-clip y no
          con overflow-hidden: un marco con hidden se puede desplazar por código, y al pulsar un
          filtro el navegador lo desplazaba para enseñar el input oculto (sr-only), dejando la
          ventana en negro. Con relative, esos inputs quedan dentro de la zona con scroll */}
      <div className="relative min-h-0 flex-1 overflow-auto [&>section]:!rounded-none [&>section]:!border-0 [&>section:not([data-completa])]:!bg-transparent">
        {children}
      </div>
      {!estado.maximizada && (
        <div
          className="absolute right-0 bottom-0 h-4 w-4 cursor-nwse-resize"
          style={{
            background:
              'linear-gradient(135deg, transparent 50%, rgba(255,255,255,0.35) 50%, rgba(255,255,255,0.35) 60%, transparent 60%, transparent 70%, rgba(255,255,255,0.35) 70%, rgba(255,255,255,0.35) 80%, transparent 80%)',
          }}
          onPointerDown={alPulsarEsquina}
          onPointerMove={alMover}
          onPointerUp={alSoltar}
          onPointerCancel={alSoltar}
          aria-hidden="true"
        />
      )}
    </div>
  );
};
