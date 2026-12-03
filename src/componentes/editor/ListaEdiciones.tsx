import { useStore } from '@nanostores/react';
import { useState } from 'react';
import { NombreEditable } from '@/componentes/sampler/NombreEditable';
import { claseBoton, claseBotonPeligro, clasePanel } from '@/componentes/ui/clases';
import { formatearTiempo } from '@/lib/duracion';
import type { ResumenEdicion } from '@/lib/editor/almacen';
import { haceCuanto } from '@/lib/fecha';
import {
  $ediciones,
  $estado,
  $grabacion,
  $idEdicion,
  LARGO_NOMBRE_EDICION,
  abrirEdicion,
  borrarEdicion,
  renombrarEdicion,
} from '@/stores/editor';

const claseBotonPequeno = `${claseBoton} !px-2 !py-1 !text-xs`;

type PropsFila = { resumen: ResumenEdicion; abierta: boolean; ocupado: boolean };

const Fila = ({ resumen, abierta, ocupado }: PropsFila) => {
  const [confirmando, setConfirmando] = useState(false);

  return (
    <li
      className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border px-3 py-2 ${
        abierta ? 'border-acento bg-acento/10' : 'border-borde'
      }`}
    >
      <div className="min-w-48 flex-1">
        <div className="flex items-center gap-2 text-sm font-medium">
          <NombreEditable
            nombre={resumen.nombre}
            etiqueta={`Nombre de la edición ${resumen.nombre}`}
            largoMaximo={LARGO_NOMBRE_EDICION}
            alGuardar={(nombre) => void renombrarEdicion(resumen.id, nombre)}
          />
          {abierta && (
            <span className="shrink-0 text-xs font-normal text-acento-claro">Abierta</span>
          )}
        </div>
        <p className="truncate text-xs text-texto-suave">
          {resumen.nombreOriginal} · {formatearTiempo(resumen.duracionSegundos)} ·{' '}
          {resumen.operaciones} {resumen.operaciones === 1 ? 'cambio' : 'cambios'} ·{' '}
          {haceCuanto(resumen.modificadoEn)}
        </p>
      </div>
      {confirmando ? (
        <div className="flex items-center gap-2">
          <span className="text-xs text-aviso">¿Eliminar para siempre?</span>
          <button
            type="button"
            className={`${claseBotonPeligro} !px-2 !py-1 !text-xs`}
            onClick={() => void borrarEdicion(resumen.id)}
          >
            Sí, eliminar
          </button>
          <button type="button" className={claseBotonPequeno} onClick={() => setConfirmando(false)}>
            Cancelar
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          {!abierta && (
            <button
              type="button"
              className={claseBotonPequeno}
              disabled={ocupado}
              onClick={() => void abrirEdicion(resumen.id)}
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

/** Ediciones guardadas en este navegador. */
export const ListaEdiciones = () => {
  const ediciones = useStore($ediciones);
  const idAbierta = useStore($idEdicion);
  const estado = useStore($estado);
  const grabacion = useStore($grabacion);
  if (ediciones.length === 0) return null;

  return (
    <details
      key={idAbierta === null ? 'sin' : 'con'}
      open={idAbierta === null}
      className={clasePanel}
    >
      <summary className="cursor-pointer text-lg font-semibold">
        Mis ediciones{' '}
        <span className="text-sm font-normal text-texto-suave">({ediciones.length})</span>
      </summary>
      <p className="text-xs text-texto-suave">
        Se guardan solas en este navegador, con todo su historial: puedes deshacer aunque hayan
        pasado días.
      </p>
      <ul className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
        {ediciones.map((resumen) => (
          <Fila
            key={resumen.id}
            resumen={resumen}
            abierta={resumen.id === idAbierta}
            ocupado={estado.tipo === 'cargando' || grabacion.tipo !== 'inactivo'}
          />
        ))}
      </ul>
    </details>
  );
};
