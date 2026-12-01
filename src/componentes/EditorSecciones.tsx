import { useStore } from '@nanostores/react';
import { claseBoton, clasePanel } from '@/componentes/ui/clases';
import { Deslizador, GrupoCasillas, GrupoRadios } from '@/componentes/ui/controles';
import { ETIQUETAS_TIPO_SECCION } from '@/datos/descriptores';
import { INSTRUMENTOS, type IdInstrumento } from '@/datos/instrumentos';
import { DATOS_PLANTILLAS } from '@/datos/plantillas';
import { COMPASES_MAXIMOS } from '@/lib/construirPrompt';
import { duracionCompases, formatearTiempo } from '@/lib/duracion';
import {
  $filtros,
  actualizarSeccion,
  alternarInstrumentoSeccion,
  anadirSeccion,
  cambiarPlantilla,
  moverSeccion,
  quitarSeccion,
  regenerarSecciones,
} from '@/stores/generador';
import { PLANTILLAS, TIPOS_SECCION } from '@/tipos/filtros';

const claseBotonIcono =
  'rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1 text-sm text-zinc-200 hover:bg-zinc-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:opacity-30';

export const EditorSecciones = () => {
  const filtros = useStore($filtros);
  const plantilla = DATOS_PLANTILLAS[filtros.plantilla];

  // Instrumentos disponibles en el editor: el principal, las capas y los que ya estén en alguna sección
  const disponibles: IdInstrumento[] = [
    ...new Set([
      filtros.principal,
      ...filtros.capas,
      ...filtros.secciones.flatMap((seccion) => seccion.instrumentos),
    ]),
  ];

  // Marcas de tiempo orientativas (las definitivas, ya filtradas, están en el prompt)
  let compasesAcumulados = 0;
  const marcas = filtros.secciones.map((seccion) => {
    const inicio = Math.round(duracionCompases(compasesAcumulados, filtros.bpm));
    compasesAcumulados += seccion.compases;
    const fin = Math.round(duracionCompases(compasesAcumulados, filtros.bpm));
    return `${formatearTiempo(inicio)}–${formatearTiempo(fin)}`;
  });

  return (
    <section aria-labelledby="titulo-estructura" className={clasePanel}>
      <h2 id="titulo-estructura" className="text-lg font-semibold">
        Estructura
      </h2>

      <GrupoRadios
        leyenda="Plantilla"
        opciones={PLANTILLAS.map((valor) => ({
          valor,
          etiqueta: DATOS_PLANTILLAS[valor].etiqueta,
        }))}
        valor={filtros.plantilla}
        alCambiar={cambiarPlantilla}
      />
      <p className="-mt-2 text-xs text-zinc-400">{plantilla.descripcion}</p>
      <p className="rounded-md border border-zinc-800 bg-zinc-950/60 p-2 text-xs text-zinc-400">
        Si cambias la plantilla, el instrumento principal o las capas, las secciones se regeneran y
        se pierden los cambios manuales.
      </p>

      <ol className="space-y-3">
        {filtros.secciones.map((seccion, indice) => (
          <li
            key={seccion.id}
            className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-950/60 p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">
                Sección {indice + 1}{' '}
                <span className="font-mono text-xs text-emerald-300">[{marcas[indice]}]</span>
              </p>
              <div className="flex gap-1">
                <button
                  type="button"
                  className={claseBotonIcono}
                  disabled={indice === 0}
                  onClick={() => moverSeccion(seccion.id, -1)}
                  aria-label={`Subir la sección ${indice + 1}`}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className={claseBotonIcono}
                  disabled={indice === filtros.secciones.length - 1}
                  onClick={() => moverSeccion(seccion.id, 1)}
                  aria-label={`Bajar la sección ${indice + 1}`}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className={claseBotonIcono}
                  onClick={() => quitarSeccion(seccion.id)}
                  aria-label={`Quitar la sección ${indice + 1}`}
                >
                  ✕
                </button>
              </div>
            </div>
            <GrupoRadios
              leyenda="Tipo"
              opciones={TIPOS_SECCION.map((valor) => ({
                valor,
                etiqueta: ETIQUETAS_TIPO_SECCION[valor],
              }))}
              valor={seccion.tipo}
              alCambiar={(tipo) => actualizarSeccion(seccion.id, { tipo })}
            />
            <Deslizador
              etiqueta="Compases"
              valor={seccion.compases}
              minimo={1}
              maximo={COMPASES_MAXIMOS}
              alCambiar={(compases) => actualizarSeccion(seccion.id, { compases })}
            />
            <GrupoCasillas
              leyenda="Suenan"
              opciones={disponibles.map((valor) => ({
                valor,
                etiqueta: INSTRUMENTOS[valor].etiqueta,
              }))}
              seleccion={seccion.instrumentos}
              alAlternar={(instrumento) => alternarInstrumentoSeccion(seccion.id, instrumento)}
            />
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={claseBoton} onClick={anadirSeccion}>
          Añadir sección
        </button>
        <button type="button" className={claseBoton} onClick={regenerarSecciones}>
          Restablecer plantilla
        </button>
      </div>
    </section>
  );
};
