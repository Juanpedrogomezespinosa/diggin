import { useStore } from '@nanostores/react';
import { useId, useRef, type KeyboardEvent } from 'react';
import { Atajos } from '@/componentes/Atajos';
import { AvisoDeshacer } from '@/componentes/AvisoDeshacer';
import { EditorSecciones } from '@/componentes/EditorSecciones';
import { Mensaje } from '@/componentes/Mensaje';
import { PanelFiltros } from '@/componentes/PanelFiltros';
import { clasePanel } from '@/componentes/ui/clases';
import { useFiltros } from '@/hooks/useGenerador';
import { $pestana, PESTANAS, type Pestana } from '@/stores/interfaz';

/** Columna izquierda: pestañas "Sonido" y "Estructura". También monta los atajos y los avisos. */
export const PanelIzquierdo = () => {
  const activa = useStore($pestana);
  const filtros = useFiltros();
  const idBase = useId();
  const botones = useRef<Record<Pestana, HTMLButtonElement | null>>({
    sonido: null,
    estructura: null,
  });

  const etiquetas: Record<Pestana, string> = {
    sonido: 'Sonido',
    estructura: `Estructura (${filtros.secciones.length})`,
  };

  // Navegación con flechas entre pestañas (patrón ARIA de tabs)
  const alPulsarTecla = (evento: KeyboardEvent<HTMLDivElement>): void => {
    if (evento.key !== 'ArrowLeft' && evento.key !== 'ArrowRight') return;
    evento.preventDefault();
    const siguiente: Pestana = activa === 'sonido' ? 'estructura' : 'sonido';
    $pestana.set(siguiente);
    botones.current[siguiente]?.focus();
  };

  return (
    <section aria-label="Configuración" className={clasePanel}>
      <div
        role="tablist"
        aria-label="Configuración"
        onKeyDown={alPulsarTecla}
        className="flex gap-1 rounded-lg bg-fondo/60 p-1"
      >
        {PESTANAS.map((pestana, indice) => (
          <button
            key={pestana}
            ref={(elemento) => {
              botones.current[pestana] = elemento;
            }}
            type="button"
            role="tab"
            id={`${idBase}-pestana-${pestana}`}
            aria-selected={activa === pestana}
            aria-controls={`${idBase}-panel-${pestana}`}
            tabIndex={activa === pestana ? 0 : -1}
            onClick={() => $pestana.set(pestana)}
            title={`Atajo: ${indice + 1}`}
            className={`flex-1 rounded-md px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento ${
              activa === pestana
                ? 'bg-superficie text-texto'
                : 'text-texto-suave hover:bg-panel hover:text-texto'
            }`}
          >
            {etiquetas[pestana]}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id={`${idBase}-panel-${activa}`}
        aria-labelledby={`${idBase}-pestana-${activa}`}
      >
        {activa === 'sonido' ? <PanelFiltros /> : <EditorSecciones />}
      </div>

      <Atajos />
      <Mensaje />
      <AvisoDeshacer />
    </section>
  );
};
