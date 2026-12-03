import { useStore } from '@nanostores/react';
import { useState } from 'react';
import { NombreEditable } from '@/componentes/sampler/NombreEditable';
import { claseBoton, claseBotonPeligro, clasePanel } from '@/componentes/ui/clases';
import { formatearTiempo } from '@/lib/duracion';
import type { ResumenProyecto } from '@/lib/proyecto/almacen';
import {
  $estadoCarga,
  $idProyecto,
  $proyectos,
  LARGO_NOMBRE_PROYECTO,
  abrirProyecto,
  borrarProyecto,
  renombrarProyecto,
} from '@/stores/sampler';

const claseBotonPequeno = `${claseBoton} !px-2 !py-1 !text-xs`;

const relativo = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });

/** "hace 5 minutos", "ayer"… a partir de una fecha ISO. */
const haceCuanto = (fechaIso: string): string => {
  const segundos = (new Date(fechaIso).getTime() - Date.now()) / 1000;
  if (!Number.isFinite(segundos)) return '';
  const pasos: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 31_536_000],
    ['month', 2_592_000],
    ['day', 86_400],
    ['hour', 3_600],
    ['minute', 60],
  ];
  for (const [unidad, tamano] of pasos) {
    if (Math.abs(segundos) >= tamano) return relativo.format(Math.round(segundos / tamano), unidad);
  }
  return 'ahora mismo';
};

type PropsFila = { resumen: ResumenProyecto; abierto: boolean; ocupado: boolean };

const Fila = ({ resumen, abierto, ocupado }: PropsFila) => {
  const [confirmando, setConfirmando] = useState(false);

  return (
    <li
      className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border px-3 py-2 ${
        abierto ? 'border-acento bg-acento/10' : 'border-borde'
      }`}
    >
      <div className="min-w-48 flex-1">
        <div className="flex items-center gap-2 text-sm font-medium">
          <NombreEditable
            nombre={resumen.nombre}
            etiqueta={`Nombre del proyecto ${resumen.nombre}`}
            largoMaximo={LARGO_NOMBRE_PROYECTO}
            alGuardar={(nombre) => void renombrarProyecto(resumen.id, nombre)}
          />
          {abierto && (
            <span className="shrink-0 text-xs font-normal text-acento-claro">Abierto</span>
          )}
        </div>
        <p className="truncate text-xs text-texto-suave">
          {resumen.nombreAudio ?? 'Sin audio'} · {formatearTiempo(resumen.duracionSegundos)} ·{' '}
          {resumen.bpm} BPM · {resumen.cortes} {resumen.cortes === 1 ? 'corte' : 'cortes'} ·{' '}
          {haceCuanto(resumen.modificadoEn)}
        </p>
      </div>
      {confirmando ? (
        <div className="flex items-center gap-2">
          <span className="text-xs text-aviso">¿Eliminar para siempre?</span>
          <button
            type="button"
            className={`${claseBotonPeligro} !px-2 !py-1 !text-xs`}
            onClick={() => void borrarProyecto(resumen.id)}
          >
            Sí, eliminar
          </button>
          <button type="button" className={claseBotonPequeno} onClick={() => setConfirmando(false)}>
            Cancelar
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          {!abierto && (
            <button
              type="button"
              className={claseBotonPequeno}
              disabled={ocupado}
              onClick={() => void abrirProyecto(resumen.id)}
            >
              Abrir
            </button>
          )}
          <button
            type="button"
            className={claseBotonPequeno}
            aria-label={`Eliminar ${resumen.nombre}`}
            onClick={() => setConfirmando(true)}
          >
            Eliminar
          </button>
        </div>
      )}
    </li>
  );
};

/** Proyectos guardados en este navegador: abrir y eliminar. */
export const ListaProyectos = () => {
  const proyectos = useStore($proyectos);
  const idAbierto = useStore($idProyecto);
  const estado = useStore($estadoCarga);
  if (proyectos.length === 0) return null;

  return (
    // Desplegada si no hay ningún proyecto abierto; si lo hay, plegada para no estorbar
    <details
      key={idAbierto === null ? 'sin' : 'con'}
      open={idAbierto === null}
      className={clasePanel}
    >
      <summary className="cursor-pointer text-lg font-semibold">
        Mis proyectos{' '}
        <span className="text-sm font-normal text-texto-suave">({proyectos.length})</span>
      </summary>
      <p className="text-xs text-texto-suave">
        Se guardan solos en este navegador mientras trabajas. Solo desaparecen si los eliminas tú (o
        si borras los datos del sitio en el navegador).
      </p>
      <ul className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
        {proyectos.map((resumen) => (
          <Fila
            key={resumen.id}
            resumen={resumen}
            abierto={resumen.id === idAbierto}
            ocupado={estado.tipo === 'cargando'}
          />
        ))}
      </ul>
    </details>
  );
};
