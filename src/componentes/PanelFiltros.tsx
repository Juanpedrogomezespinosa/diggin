import { useStore } from '@nanostores/react';
import { claseBoton, clasePanel } from '@/componentes/ui/clases';
import { Deslizador, GrupoCasillas, GrupoRadios, Seccion } from '@/componentes/ui/controles';
import {
  DESCRIPTORES_ANIMO,
  DESCRIPTORES_FEEL,
  DESCRIPTORES_MODO,
  DESCRIPTORES_TEXTURA,
} from '@/datos/descriptores';
import { DATOS_ESTILOS } from '@/datos/estilos';
import { DATOS_EXCLUSIONES } from '@/datos/exclusiones';
import {
  ETIQUETAS_FAMILIA,
  FAMILIAS,
  INSTRUMENTOS,
  instrumentosDeFamilia,
  type Familia,
} from '@/datos/instrumentos';
import { IDS_REFERENCIAS, REFERENCIAS_ARTISTAS } from '@/datos/referenciasArtistas';
import { DATOS_TONICAS } from '@/datos/tonicas';
import { generarSemilla, instrumentosMelodicos } from '@/lib/aleatorio';
import { BPM_MAXIMO, BPM_MINIMO } from '@/lib/construirPrompt';
import {
  $filtros,
  actualizarFiltros,
  alternar,
  alternarCapa,
  aplicarSorpresa,
  cambiarEstilo,
  cambiarPrincipal,
} from '@/stores/generador';
import { ANIMOS, ESTILOS, EXCLUSIONES, FEELS, MODOS, TEXTURAS, TONICAS } from '@/tipos/filtros';

export const PanelFiltros = () => {
  const filtros = useStore($filtros);
  const estilo = DATOS_ESTILOS[filtros.estilo];
  const excluyePercusion =
    filtros.exclusiones.includes('sinPercusion') || filtros.exclusiones.includes('sinBateria');

  const motivoFamilia = (familia: Familia): string | null => {
    if (familia === 'percusion' && excluyePercusion) {
      return 'Desactivado: has excluido la percusión o la batería.';
    }
    if (familia === 'voces' && filtros.exclusiones.includes('sinVoces')) {
      return 'Desactivado: has excluido las voces.';
    }
    if (familia === 'bajo' && filtros.exclusiones.includes('sinBajo')) {
      return 'Desactivado: has excluido el bajo.';
    }
    return null;
  };

  return (
    <section aria-labelledby="titulo-filtros" className={clasePanel}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="titulo-filtros" className="text-lg font-semibold">
          Filtros
        </h2>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={claseBoton}
            onClick={() => aplicarSorpresa(generarSemilla())}
          >
            Sorpresa
          </button>
          <button
            type="button"
            className={claseBoton}
            disabled={filtros.semilla === null}
            title="Repite la última sorpresa con la misma semilla"
            onClick={() => {
              if (filtros.semilla !== null) aplicarSorpresa(filtros.semilla);
            }}
          >
            Repetir sorpresa
            {filtros.semilla !== null && (
              <span className="ml-1 font-mono text-xs text-zinc-400">#{filtros.semilla}</span>
            )}
          </button>
        </div>
      </div>

      <Seccion titulo="Estilo y tempo">
        <GrupoRadios
          leyenda="Estilo base"
          opciones={ESTILOS.map((valor) => ({ valor, etiqueta: DATOS_ESTILOS[valor].etiqueta }))}
          valor={filtros.estilo}
          alCambiar={cambiarEstilo}
        />
        <Deslizador
          etiqueta="BPM"
          valor={filtros.bpm}
          minimo={BPM_MINIMO}
          maximo={BPM_MAXIMO}
          alCambiar={(bpm) => actualizarFiltros({ bpm })}
          ayuda={`Rango orientativo de ${estilo.etiqueta}: ${estilo.bpmMinimo}–${estilo.bpmMaximo} BPM`}
        />
        <GrupoRadios
          leyenda="Feel"
          opciones={FEELS.map((valor) => ({ valor, etiqueta: DESCRIPTORES_FEEL[valor].etiqueta }))}
          valor={filtros.feel}
          alCambiar={(feel) => actualizarFiltros({ feel })}
        />
        <Deslizador
          etiqueta="Swing"
          valor={filtros.swing}
          minimo={0}
          maximo={100}
          alCambiar={(swing) => actualizarFiltros({ swing })}
          formatear={(valor) => `${valor} %`}
        />
      </Seccion>

      <Seccion titulo="Tonalidad">
        <GrupoRadios
          leyenda="Modo"
          opciones={MODOS.map((valor) => ({ valor, etiqueta: DESCRIPTORES_MODO[valor].etiqueta }))}
          valor={filtros.modo}
          alCambiar={(modo) => actualizarFiltros({ modo })}
        />
        {filtros.modo !== 'libre' && (
          <GrupoRadios
            leyenda="Tónica"
            opciones={TONICAS.map((valor) => ({ valor, etiqueta: DATOS_TONICAS[valor].etiqueta }))}
            valor={filtros.tonica}
            alCambiar={(tonica) => actualizarFiltros({ tonica })}
          />
        )}
      </Seccion>

      <Seccion titulo="Carácter">
        <GrupoCasillas
          leyenda="Estado de ánimo"
          opciones={ANIMOS.map((valor) => ({
            valor,
            etiqueta: DESCRIPTORES_ANIMO[valor].etiqueta,
          }))}
          seleccion={filtros.animos}
          alAlternar={(animo) => actualizarFiltros({ animos: alternar(filtros.animos, animo) })}
        />
        <GrupoCasillas
          leyenda="Textura"
          opciones={TEXTURAS.map((valor) => ({
            valor,
            etiqueta: DESCRIPTORES_TEXTURA[valor].etiqueta,
          }))}
          seleccion={filtros.texturas}
          alAlternar={(textura) =>
            actualizarFiltros({ texturas: alternar(filtros.texturas, textura) })
          }
        />
        <GrupoCasillas
          leyenda="Referencias de artistas"
          opciones={IDS_REFERENCIAS.map((valor) => ({
            valor,
            etiqueta: REFERENCIAS_ARTISTAS[valor].nombre,
          }))}
          seleccion={filtros.referencias}
          alAlternar={(referencia) =>
            actualizarFiltros({ referencias: alternar(filtros.referencias, referencia) })
          }
          ayuda="Se traducen a descriptores sonoros. Los nombres nunca aparecen en el prompt."
        />
      </Seccion>

      <Seccion titulo="Instrumentos">
        <GrupoRadios
          leyenda="Instrumento principal (suena solo en las secciones limpias)"
          opciones={instrumentosMelodicos().map((valor) => ({
            valor,
            etiqueta: INSTRUMENTOS[valor].etiqueta,
          }))}
          valor={filtros.principal}
          alCambiar={cambiarPrincipal}
        />
        <p className="text-sm font-medium text-zinc-300">Capas (entran después del principal)</p>
        {FAMILIAS.map((familia) => {
          const opciones = instrumentosDeFamilia(familia)
            .filter((id) => id !== filtros.principal)
            .map((valor) => ({ valor, etiqueta: INSTRUMENTOS[valor].etiqueta }));
          return (
            <GrupoCasillas
              key={familia}
              leyenda={ETIQUETAS_FAMILIA[familia]}
              opciones={opciones}
              seleccion={filtros.capas}
              alAlternar={alternarCapa}
              motivoDesactivado={motivoFamilia(familia)}
            />
          );
        })}
      </Seccion>

      <Seccion titulo="Exclusiones">
        <GrupoCasillas
          leyenda="Qué no debe sonar"
          opciones={EXCLUSIONES.map((valor) => ({
            valor,
            etiqueta: DATOS_EXCLUSIONES[valor].etiqueta,
          }))}
          seleccion={filtros.exclusiones}
          alAlternar={(exclusion) =>
            actualizarFiltros({ exclusiones: alternar(filtros.exclusiones, exclusion) })
          }
          ayuda="Se añaden en una sola frase al final del prompt."
        />
      </Seccion>
    </section>
  );
};
