import { useStore } from '@nanostores/react';
import { $proyecto } from '@/stores/sampler';
import { cambiarCanal } from '@/stores/instrumentos';
import { anadirPistaMezcla, asignarPad } from '@/stores/mezcla';
import { abrirVentana } from '@/stores/ventanas';

const NUEVA = '__nueva__';

/**
 * Por qué pista de la mesa sale un pad o un instrumento (el «Insert» de FL): el máster, una
 * pista que ya existe o una nueva con su nombre.
 */
export const SelectorPista = ({
  banco,
  indice,
  canal,
  nombreNueva,
  className,
}: {
  banco: number;
  indice: number;
  /** Si es de un canal de instrumento (y no de un pad), su id. */
  canal?: string;
  /** Nombre de la pista si se crea una nueva. */
  nombreNueva: string;
  className: string;
}) => {
  const proyecto = useStore($proyecto);
  if (proyecto === null) return null;
  const pad = proyecto.pads.bancos[banco]?.[indice];
  const deCanal =
    canal === undefined
      ? undefined
      : proyecto.secuenciador.canales.find((otro) => otro.id === canal);
  const actual = canal === undefined ? pad?.pista : deCanal?.pista;
  const pistas = proyecto.pads.mezclador.pistas;
  if (actual === undefined) return null;
  const asignar = (pista: string | null): void => {
    if (canal === undefined) asignarPad(banco, indice, pista);
    else cambiarCanal(canal, { pista });
  };
  return (
    <select
      className={className}
      value={actual !== null && pistas.some((pista) => pista.id === actual) ? actual : ''}
      aria-label="Pista de la mesa de mezclas"
      title="Por dónde sale: el máster o una pista de la mesa de mezclas (F9), con sus efectos"
      onChange={(evento) => {
        const valor = evento.target.value;
        if (valor === NUEVA) {
          const id = anadirPistaMezcla(nombreNueva);
          if (id !== null) {
            asignar(id);
            abrirVentana('efectos');
          }
        } else asignar(valor === '' ? null : valor);
        evento.target.blur();
      }}
    >
      <option value="">Máster</option>
      {pistas.map((pista, numero) => (
        <option key={pista.id} value={pista.id}>
          {numero + 1} · {pista.nombre}
        </option>
      ))}
      <option value={NUEVA}>+ Pista nueva</option>
    </select>
  );
};
