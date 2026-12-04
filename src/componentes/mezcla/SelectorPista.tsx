import { useStore } from '@nanostores/react';
import { $proyecto } from '@/stores/sampler';
import { anadirPistaMezcla, asignarPad } from '@/stores/mezcla';
import { abrirVentana } from '@/stores/ventanas';

const NUEVA = '__nueva__';

/**
 * Por qué pista de la mesa sale un pad (el «Insert» de FL): el máster, una pista que ya
 * existe o una nueva con el nombre del pad.
 */
export const SelectorPista = ({
  banco,
  indice,
  nombreNueva,
  className,
}: {
  banco: number;
  indice: number;
  /** Nombre de la pista si se crea una nueva. */
  nombreNueva: string;
  className: string;
}) => {
  const proyecto = useStore($proyecto);
  const pad = proyecto?.pads.bancos[banco]?.[indice];
  if (proyecto === null || pad === undefined) return null;
  const pistas = proyecto.pads.mezclador.pistas;
  return (
    <select
      className={className}
      value={pad.pista ?? ''}
      aria-label="Pista de la mesa de mezclas"
      title="Por dónde sale: el máster o una pista de la mesa de mezclas (F9), con sus efectos"
      onChange={(evento) => {
        const valor = evento.target.value;
        if (valor === NUEVA) {
          const id = anadirPistaMezcla(nombreNueva);
          if (id !== null) {
            asignarPad(banco, indice, id);
            abrirVentana('efectos');
          }
        } else asignarPad(banco, indice, valor === '' ? null : valor);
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
