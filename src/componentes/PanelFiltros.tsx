import { useId, useState } from 'react';
import { BotonCandado } from '@/componentes/BotonCandado';
import { claseBoton, claseInput } from '@/componentes/ui/clases';
import {
  Deslizador,
  GrupoCasillas,
  GrupoRadios,
  GrupoRadiosAgrupado,
  Seccion,
} from '@/componentes/ui/controles';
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
  type IdInstrumento,
} from '@/datos/instrumentos';
import { IDS_REFERENCIAS, REFERENCIAS_ARTISTAS } from '@/datos/referenciasArtistas';
import { DATOS_TONICAS } from '@/datos/tonicas';
import { useFiltros } from '@/hooks/useGenerador';
import { FAMILIAS_MELODICAS, generarSemilla } from '@/lib/aleatorio';
import { BPM_MAXIMO, BPM_MINIMO } from '@/lib/construirPrompt';
import { idBloque } from '@/lib/resumen';
import {
  actualizarFiltros,
  alternar,
  alternarCapa,
  aplicarSorpresa,
  cambiarEstilo,
  cambiarPrincipal,
  restablecerFiltros,
} from '@/stores/generador';
import {
  ANIMOS,
  ESTILOS,
  EXCLUSIONES,
  FEELS,
  MODOS,
  TEXTURAS,
  TONICAS,
  type Filtros,
} from '@/tipos/filtros';

/** Familias que una exclusión deja sin sentido como capa. */
const familiaExcluida = (familia: Familia, filtros: Filtros): boolean =>
  (familia === 'percusion' &&
    (filtros.exclusiones.includes('sinPercusion') || filtros.exclusiones.includes('sinBateria'))) ||
  (familia === 'voces' && filtros.exclusiones.includes('sinVoces')) ||
  (familia === 'bajo' && filtros.exclusiones.includes('sinBajo'));

const unirEs = (elementos: readonly string[]): string =>
  elementos.length <= 1
    ? (elementos[0] ?? '')
    : `${elementos.slice(0, -1).join(', ')} y ${elementos[elementos.length - 1] ?? ''}`;

/** Texto sin tildes y en minúsculas, para buscar instrumentos. */
const normalizar = (texto: string): string =>
  texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Contenido de la pestaña "Sonido". */
export const PanelFiltros = () => {
  const filtros = useFiltros();
  const estilo = DATOS_ESTILOS[filtros.estilo];
  const [busqueda, setBusqueda] = useState('');
  const idBusqueda = useId();

  const coincide = (id: IdInstrumento): boolean =>
    busqueda.trim().length === 0 ||
    normalizar(INSTRUMENTOS[id].etiqueta).includes(normalizar(busqueda)) ||
    normalizar(INSTRUMENTOS[id].termino).includes(normalizar(busqueda));
  const opcionesDe = (familia: Familia, sinPrincipal: boolean) =>
    instrumentosDeFamilia(familia)
      .filter((id) => coincide(id) && !(sinPrincipal && id === filtros.principal))
      .map((valor) => ({ valor, etiqueta: INSTRUMENTOS[valor].etiqueta }));

  const gruposPrincipal = FAMILIAS_MELODICAS.map((familia) => ({
    titulo: ETIQUETAS_FAMILIA[familia],
    opciones: opcionesDe(familia, false),
  })).filter((grupo) => grupo.opciones.length > 0);
  const familiasCapas = FAMILIAS.filter(
    (familia) => !familiaExcluida(familia, filtros) && opcionesDe(familia, true).length > 0,
  );
  const familiasOcultas = FAMILIAS.filter((familia) => familiaExcluida(familia, filtros));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={claseBoton}
          onClick={() => aplicarSorpresa(generarSemilla())}
          title="Atajo: S"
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
            <span className="ml-1 font-mono text-xs text-texto-suave">#{filtros.semilla}</span>
          )}
        </button>
        <button type="button" className={`${claseBoton} ml-auto`} onClick={restablecerFiltros}>
          Restablecer
        </button>
      </div>
      <p className="-mt-3 text-xs text-texto-suave">
        Los candados deciden qué cambia la sorpresa: 🔒 fijo, 🔓 puede cambiar.
      </p>

      <Seccion
        titulo="Estilo"
        id={idBloque('estilo')}
        accion={<BotonCandado bloque="estilo" nombre="el estilo" />}
      >
        <GrupoRadios
          leyenda="Estilo base"
          opciones={ESTILOS.map((valor) => ({ valor, etiqueta: DATOS_ESTILOS[valor].etiqueta }))}
          valor={filtros.estilo}
          alCambiar={cambiarEstilo}
        />
      </Seccion>

      <Seccion
        titulo="Tempo"
        id={idBloque('tempo')}
        accion={<BotonCandado bloque="tempo" nombre="el tempo" />}
      >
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

      <Seccion
        titulo="Tonalidad"
        id={idBloque('tonalidad')}
        accion={<BotonCandado bloque="tonalidad" nombre="la tonalidad" />}
      >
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

      <Seccion
        titulo="Carácter"
        id={idBloque('caracter')}
        accion={<BotonCandado bloque="caracter" nombre="el ánimo y la textura" />}
      >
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

      <Seccion
        titulo="Instrumentos"
        id={idBloque('instrumentos')}
        accion={<BotonCandado bloque="instrumentos" nombre="los instrumentos" />}
      >
        <div>
          <label htmlFor={idBusqueda} className="sr-only">
            Buscar instrumento
          </label>
          <input
            id={idBusqueda}
            type="search"
            placeholder="Buscar instrumento…"
            value={busqueda}
            onChange={(evento) => setBusqueda(evento.target.value)}
            className={claseInput}
          />
        </div>
        {gruposPrincipal.length > 0 ? (
          <GrupoRadiosAgrupado
            leyenda="Instrumento principal (suena solo en los tramos limpios)"
            grupos={gruposPrincipal}
            valor={filtros.principal}
            alCambiar={cambiarPrincipal}
          />
        ) : (
          <p className="text-sm text-texto-suave">
            Ningún instrumento principal coincide con "{busqueda}".
          </p>
        )}
        <div className="space-y-3">
          <p className="text-sm font-medium text-texto">Capas (entran después del principal)</p>
          {familiasCapas.map((familia) => (
            <GrupoCasillas
              key={familia}
              leyenda={ETIQUETAS_FAMILIA[familia]}
              opciones={opcionesDe(familia, true)}
              seleccion={filtros.capas}
              alAlternar={alternarCapa}
            />
          ))}
          {familiasCapas.length === 0 && (
            <p className="text-sm text-texto-suave">Ninguna capa coincide con "{busqueda}".</p>
          )}
          {familiasOcultas.length > 0 && (
            <p className="text-xs text-texto-suave">
              Ocultas por las exclusiones:{' '}
              {unirEs(familiasOcultas.map((familia) => ETIQUETAS_FAMILIA[familia]))}.
            </p>
          )}
        </div>
      </Seccion>

      <Seccion titulo="Exclusiones" id={idBloque('exclusiones')}>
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
          ayuda="Se añaden en una sola frase al final del prompt. La sorpresa nunca las cambia."
        />
      </Seccion>
    </div>
  );
};
