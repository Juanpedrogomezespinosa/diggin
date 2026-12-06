import { useId } from 'react';
import { claseBoton } from '@/componentes/ui/clases';
import { Contador, GrupoCasillas, GrupoRadios } from '@/componentes/ui/controles';
import { ETIQUETAS_TIPO_SECCION } from '@/datos/descriptores';
import { INSTRUMENTOS, type IdInstrumento } from '@/datos/instrumentos';
import { DATOS_PLANTILLAS, ETIQUETAS_DURACION } from '@/datos/plantillas';
import { useFiltros } from '@/hooks/useGenerador';
import { COMPASES_MAXIMOS } from '@/lib/construirPrompt';
import { duracionCompases, formatearTiempo } from '@/lib/duracion';
import {
  actualizarSeccion,
  alternarInstrumentoSeccion,
  anadirSeccion,
  cambiarDuracion,
  cambiarPlantilla,
  moverSeccion,
  quitarSeccion,
  regenerarSecciones,
} from '@/stores/generador';
import { DURACIONES, PLANTILLAS, TIPOS_SECCION, type Seccion } from '@/tipos/filtros';

const claseBotonIcono =
  'rounded-md border border-borde-fuerte bg-superficie px-2 py-1 text-sm text-texto hover:bg-superficie-alta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento disabled:cursor-not-allowed disabled:opacity-30';

const formatearCompases = (compases: number): string =>
  `${compases} ${compases === 1 ? 'compás' : 'compases'}`;

type PropsFilaSeccion = {
  seccion: Seccion;
  indice: number;
  total: number;
  marca: string;
  disponibles: readonly IdInstrumento[];
};

/** Una sección en formato compacto: cabecera en una fila e instrumentos debajo. */
const FilaSeccion = ({ seccion, indice, total, marca, disponibles }: PropsFilaSeccion) => {
  const idTipo = useId();
  const numero = indice + 1;
  return (
    <li className="space-y-2 rounded-lg border border-borde bg-fondo/60 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">{numero}</span>
        <span className="font-mono text-xs text-acento-claro">[{marca}]</span>
        <label htmlFor={idTipo} className="sr-only">
          Tipo de la sección {numero}
        </label>
        <select
          id={idTipo}
          value={seccion.tipo}
          onChange={(evento) => {
            const tipo = TIPOS_SECCION.find((valor) => valor === evento.target.value);
            if (tipo) actualizarSeccion(seccion.id, { tipo });
          }}
          className="rounded-md border border-borde-fuerte bg-panel px-2 py-1 text-sm text-texto focus-visible:border-acento focus-visible:outline-none"
        >
          {TIPOS_SECCION.map((tipo) => (
            <option key={tipo} value={tipo}>
              {ETIQUETAS_TIPO_SECCION[tipo]}
            </option>
          ))}
        </select>
        <Contador
          etiqueta={`Compases de la sección ${numero}`}
          valor={seccion.compases}
          minimo={1}
          maximo={COMPASES_MAXIMOS}
          alCambiar={(compases) => actualizarSeccion(seccion.id, { compases })}
          formatear={formatearCompases}
        />
        <div className="ml-auto flex gap-1">
          <button
            type="button"
            className={claseBotonIcono}
            disabled={indice === 0}
            onClick={() => moverSeccion(seccion.id, -1)}
            aria-label={`Subir la sección ${numero}`}
          >
            ↑
          </button>
          <button
            type="button"
            className={claseBotonIcono}
            disabled={indice === total - 1}
            onClick={() => moverSeccion(seccion.id, 1)}
            aria-label={`Bajar la sección ${numero}`}
          >
            ↓
          </button>
          <button
            type="button"
            className={claseBotonIcono}
            onClick={() => quitarSeccion(seccion.id)}
            aria-label={`Quitar la sección ${numero}`}
          >
            ✕
          </button>
        </div>
      </div>
      <GrupoCasillas
        leyenda={`Instrumentos de la sección ${numero}`}
        leyendaOculta
        opciones={disponibles.map((valor) => ({ valor, etiqueta: INSTRUMENTOS[valor].etiqueta }))}
        seleccion={seccion.instrumentos}
        alAlternar={(instrumento) => alternarInstrumentoSeccion(seccion.id, instrumento)}
      />
    </li>
  );
};

/** Contenido de la pestaña "Estructura". */
export const EditorSecciones = () => {
  const filtros = useFiltros();
  const plantilla = DATOS_PLANTILLAS[filtros.plantilla];

  // Instrumentos disponibles: el principal, las capas y los que ya estén en alguna sección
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
    <div className="space-y-4">
      <GrupoRadios
        leyenda="Duración"
        opciones={DURACIONES.map((valor) => ({ valor, etiqueta: ETIQUETAS_DURACION[valor] }))}
        valor={filtros.duracion}
        alCambiar={cambiarDuracion}
      />
      <p className="-mt-2 text-xs text-texto-suave">
        {filtros.duracion === 'larga'
          ? 'Unos 3 minutos al tempo actual, con variaciones y un breakdown. En Gemini, usa la duración "Estándar".'
          : 'Unos 30 segundos, para la duración "Corta" de Gemini.'}
      </p>
      <GrupoRadios
        leyenda="Plantilla"
        opciones={PLANTILLAS.map((valor) => ({
          valor,
          etiqueta: DATOS_PLANTILLAS[valor].etiqueta,
        }))}
        valor={filtros.plantilla}
        alCambiar={cambiarPlantilla}
      />
      <p className="-mt-2 text-xs text-texto-suave">{plantilla.descripcion}</p>

      {filtros.secciones.length === 0 ? (
        <p className="text-sm text-texto-suave">
          No hay secciones. Añade una o restablece la plantilla.
        </p>
      ) : (
        <ol className="space-y-2">
          {filtros.secciones.map((seccion, indice) => (
            <FilaSeccion
              key={seccion.id}
              seccion={seccion}
              indice={indice}
              total={filtros.secciones.length}
              marca={marcas[indice] ?? ''}
              disponibles={disponibles}
            />
          ))}
        </ol>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" className={claseBoton} onClick={anadirSeccion}>
          Añadir sección
        </button>
        <button type="button" className={claseBoton} onClick={regenerarSecciones}>
          Restablecer plantilla
        </button>
      </div>
    </div>
  );
};
