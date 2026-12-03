import { useStore } from '@nanostores/react';
import { Deslizador } from '@/componentes/ui/controles';
import { claseBoton, clasePanel } from '@/componentes/ui/clases';
import {
  EFECTOS,
  ETIQUETAS_RANURA,
  LIMITES_PAD,
  RANURAS_EFECTO,
  TIPOS_EFECTO,
  type RanuraEfecto,
} from '@/lib/pads/formato';
import { cambiarEfecto, cambiarTipoEfecto, cambiarVolumenRanura } from '@/stores/pads';
import { $proyecto } from '@/stores/sampler';

const AYUDA: Record<RanuraEfecto, string> = {
  bus1: 'Para los pads que salen por el Bus 1.',
  bus2: 'Para los pads que salen por el Bus 2.',
  master: 'Para todo lo que suena, buses incluidos.',
};

/** Los dos buses de efectos y el máster, al estilo de la SP-404 MKII. */
export const PanelEfectos = () => {
  const proyecto = useStore($proyecto);
  if (proyecto === null) return null;

  return (
    <section aria-labelledby="titulo-efectos" className={`${clasePanel} !space-y-3`}>
      <h2 id="titulo-efectos" className="text-lg font-semibold">
        Efectos
      </h2>
      <div className="grid gap-3 lg:grid-cols-3">
        {RANURAS_EFECTO.map((ranura) => {
          const efecto = proyecto.pads.efectos[ranura];
          const definicion = EFECTOS[efecto.tipo];
          return (
            <fieldset key={ranura} className="space-y-3 rounded-lg border border-borde p-3">
              <legend className="px-1 text-sm font-semibold">{ETIQUETAS_RANURA[ranura]}</legend>
              <p className="text-xs text-texto-suave">{AYUDA[ranura]}</p>
              <div className="flex items-center gap-2">
                <select
                  aria-label={`Efecto del ${ETIQUETAS_RANURA[ranura]}`}
                  className="flex-1 rounded-md border border-borde-fuerte bg-fondo px-2 py-1 text-sm"
                  value={efecto.tipo}
                  onChange={(evento) => {
                    const tipo = TIPOS_EFECTO.find((t) => t === evento.target.value);
                    if (tipo !== undefined) cambiarTipoEfecto(ranura, tipo);
                  }}
                >
                  {TIPOS_EFECTO.map((tipo) => (
                    <option key={tipo} value={tipo}>
                      {EFECTOS[tipo].nombre}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  aria-pressed={efecto.activo}
                  disabled={efecto.tipo === 'ninguno'}
                  onClick={() =>
                    cambiarEfecto(ranura, (actual) => ({ ...actual, activo: !actual.activo }))
                  }
                  className={`${claseBoton} !px-2 !py-1 !text-xs ${efecto.activo && efecto.tipo !== 'ninguno' ? '!border-acento !bg-acento/25' : ''}`}
                >
                  {efecto.activo ? 'Activo' : 'Apagado'}
                </button>
              </div>
              {definicion.parametros.map((parametro, indice) => (
                <Deslizador
                  key={parametro.nombre}
                  etiqueta={parametro.nombre}
                  valor={efecto.parametros[indice] ?? 0}
                  minimo={0}
                  maximo={1}
                  paso={0.005}
                  formatear={parametro.texto}
                  alCambiar={(valor) =>
                    cambiarEfecto(ranura, (actual) => {
                      const parametros: [number, number, number] = [...actual.parametros];
                      parametros[indice] = valor;
                      return { ...actual, parametros };
                    })
                  }
                />
              ))}
              <Deslizador
                etiqueta="Volumen"
                valor={proyecto.pads.volumenes[ranura]}
                minimo={LIMITES_PAD.volumen.minimo}
                maximo={6}
                paso={0.5}
                formatear={(v) =>
                  v <= LIMITES_PAD.volumen.minimo
                    ? '−∞'
                    : `${v > 0 ? '+' : ''}${v.toFixed(1).replace('.', ',')} dB`
                }
                alCambiar={(db) => cambiarVolumenRanura(ranura, db)}
              />
            </fieldset>
          );
        })}
      </div>
    </section>
  );
};
