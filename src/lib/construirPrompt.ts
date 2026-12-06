import {
  DESCRIPTORES_ANIMO,
  DESCRIPTORES_FEEL,
  DESCRIPTORES_MODO,
  DESCRIPTORES_TEXTURA,
} from '@/datos/descriptores';
import { DATOS_ESTILOS } from '@/datos/estilos';
import { DATOS_EXCLUSIONES } from '@/datos/exclusiones';
import { SEGUNDOS_LARGA } from '@/datos/plantillas';
import { INSTRUMENTOS, type IdInstrumento } from '@/datos/instrumentos';
import { REFERENCIAS_ARTISTAS } from '@/datos/referenciasArtistas';
import { DATOS_TONICAS } from '@/datos/tonicas';
import { DURACION_CORTA, MARGEN_CORTA, duracionCompases, formatearTiempo } from '@/lib/duracion';
import type { Exclusion, Filtros, ResultadoPrompt, Seccion, Tramo } from '@/tipos/filtros';

/**
 * Vocabulario que empuja hacia una canción completa. Se permite "instrumental"
 * porque forma parte del prompt que funcionó en Gemini.
 */
export const PALABRAS_PROHIBIDAS = /\b(beats?|songs?|tracks?|rap|verses?|hooks?)\b/i;

/** Términos de percusión que no pueden aparecer en la descripción si se excluye. */
export const TERMINOS_PERCUSION =
  /\b(drums?|drum kit|percussion|percussive|hi-?hats?|kicks?|snares?|claps?|rhythm section|shakers?|congas?)\b/i;

export const BPM_MINIMO = 40;
export const BPM_MAXIMO = 200;
export const COMPASES_MAXIMOS = 16;

const limitar = (valor: number, minimo: number, maximo: number): number =>
  Math.min(maximo, Math.max(minimo, Math.round(Number.isFinite(valor) ? valor : minimo)));

/** Une una lista en inglés: ["a", "b", "c"] → "a, b and c". */
const unirLista = (elementos: readonly string[]): string => {
  if (elementos.length <= 1) return elementos[0] ?? '';
  const ultimo = elementos[elementos.length - 1] ?? '';
  return `${elementos.slice(0, -1).join(', ')} and ${ultimo}`;
};

/** Une una lista en español para los avisos: ["a", "b", "c"] → "a, b y c". */
const unirListaEs = (elementos: readonly string[]): string => {
  if (elementos.length <= 1) return elementos[0] ?? '';
  const ultimo = elementos[elementos.length - 1] ?? '';
  return `${elementos.slice(0, -1).join(', ')} y ${ultimo}`;
};

const mayusculaInicial = (texto: string): string => texto.charAt(0).toUpperCase() + texto.slice(1);

const terminos = (ids: readonly IdInstrumento[]): string =>
  unirLista(ids.map((id) => INSTRUMENTOS[id].termino));

/** Texto de una sección, según su tipo y la sección anterior. */
const textoSeccion = (
  seccion: Seccion,
  instrumentos: readonly IdInstrumento[],
  anteriores: readonly IdInstrumento[],
  esPrimera: boolean,
  excluyePercusion: boolean,
): string => {
  const quienes = terminos(instrumentos);
  const compases = `${seccion.compases}-bar`;
  switch (seccion.tipo) {
    case 'solo': {
      const solo =
        instrumentos.length === 1 ? `Solo ${quienes} alone` : `${mayusculaInicial(quienes)} only`;
      return esPrimera
        ? `${solo}, ${compases} chord progression, nothing else playing`
        : `Everything else drops out: ${solo.charAt(0).toLowerCase()}${solo.slice(1)} for ${seccion.compases} bars, nothing else playing`;
    }
    case 'repeticion': {
      const final = instrumentos.length === 1 ? `${quienes} alone` : `${quienes} only`;
      return `The same ${seccion.compases} bars repeated, ${final}`;
    }
    case 'capa': {
      const nuevos = instrumentos.filter((id) => !anteriores.includes(id));
      const previos = instrumentos.filter((id) => anteriores.includes(id));
      const coletilla = excluyePercusion ? ', still no drums or percussion' : '';
      if (nuevos.length === 0 || previos.length === 0) {
        return `${mayusculaInicial(quienes)} play together for ${seccion.compases} bars${coletilla}`;
      }
      const verbo = nuevos.length === 1 ? 'joins' : 'join';
      return `${mayusculaInicial(terminos(nuevos))} ${verbo} the ${terminos(previos)}${coletilla}`;
    }
    case 'variacion': {
      const quien =
        instrumentos.length === 1
          ? `the ${quienes} alone plays a new variation of the melody over the same chords, nothing else playing`
          : `the ${quienes} play a new variation of the melody over the same chords${excluyePercusion ? ', still no drums or percussion' : ''}`;
      return `Variation for ${seccion.compases} bars: ${quien}`;
    }
    case 'breakdown': {
      const verbo = instrumentos.length === 1 ? 'remains' : 'remain';
      return `Breakdown for ${seccion.compases} bars: everything else drops out, only the ${quienes} ${verbo}, sparse and quiet, nothing else playing`;
    }
  }
};

/**
 * Construye el prompt para la música de Gemini a partir de los filtros.
 * Función pura: no lee ni escribe estado externo.
 *
 * Formato (el único que ha funcionado en las pruebas):
 * cabecera → "Follow this structure exactly:" → secciones con marcas de tiempo → exclusiones.
 */
export const construirPrompt = (filtros: Filtros): ResultadoPrompt => {
  const avisos: string[] = [];
  const estilo = DATOS_ESTILOS[filtros.estilo];
  const excluye = (exclusion: Exclusion): boolean => filtros.exclusiones.includes(exclusion);
  const excluyePercusion = excluye('sinPercusion') || excluye('sinBateria');

  const bpm = limitar(filtros.bpm, BPM_MINIMO, BPM_MAXIMO);
  const swing = limitar(filtros.swing, 0, 100);

  if (estilo.percusivo && excluyePercusion) {
    avisos.push(
      `El estilo ${estilo.etiqueta} suele apoyarse en la percusión y la has excluido. Se genera igualmente.`,
    );
  }
  if (bpm < estilo.bpmMinimo || bpm > estilo.bpmMaximo) {
    avisos.push(
      `${bpm} BPM está fuera del rango habitual de ${estilo.etiqueta} (${estilo.bpmMinimo}–${estilo.bpmMaximo} BPM).`,
    );
  }

  // Cabecera: tempo y tonalidad, después ánimo, sonido de origen, referencias y textura
  const tonalidad =
    filtros.modo === 'libre'
      ? ''
      : ` in ${DATOS_TONICAS[filtros.tonica].termino} ${DESCRIPTORES_MODO[filtros.modo].termino}`;
  const ritmo = [
    DESCRIPTORES_FEEL[filtros.feel].termino,
    swing > 0 ? `${swing}% swing` : '',
  ].filter((parte) => parte.length > 0);
  const tempo = `${bpm} BPM${tonalidad}${ritmo.length > 0 ? ` with ${unirLista(ritmo)}` : ''}`;

  const terminosAnimo = filtros.animos.map((animo) => DESCRIPTORES_ANIMO[animo].termino);
  const terminosTextura = filtros.texturas.map((textura) => DESCRIPTORES_TEXTURA[textura].termino);
  const descriptores = [
    unirLista(terminosAnimo),
    ...estilo.descriptores,
    ...filtros.referencias.flatMap((id) => REFERENCIAS_ARTISTAS[id].descriptores),
    terminosTextura.length > 0 ? `with ${unirLista(terminosTextura)}` : '',
  ];

  const descriptoresLimpios = [...new Set(descriptores)].filter((fragmento) => {
    if (fragmento.length === 0) return false;
    if (PALABRAS_PROHIBIDAS.test(fragmento)) {
      avisos.push(
        `Se ha eliminado "${fragmento}" porque contiene vocabulario de canción completa.`,
      );
      return false;
    }
    if (excluyePercusion && TERMINOS_PERCUSION.test(fragmento)) {
      avisos.push(`Se ha eliminado "${fragmento}" porque menciona percusión y la has excluido.`);
      return false;
    }
    return true;
  });

  const cabecera = [`Instrumental piece at ${tempo}`, ...descriptoresLimpios].join(', ');

  // Secciones: se omiten los instrumentos que contradicen las exclusiones
  const omitidos = new Set<string>();
  const contradice = (id: IdInstrumento): boolean => {
    const familia = INSTRUMENTOS[id].familia;
    return (
      (familia === 'percusion' && excluyePercusion) ||
      (familia === 'voces' && excluye('sinVoces')) ||
      (familia === 'bajo' && excluye('sinBajo'))
    );
  };

  const lineas: string[] = [];
  const tramos: Tramo[] = [];
  let anteriores: IdInstrumento[] = [];
  let compasesAcumulados = 0;
  let inicio = 0;

  filtros.secciones.forEach((seccion, indice) => {
    const instrumentos = [...new Set(seccion.instrumentos)].filter((id) => {
      if (!contradice(id)) return true;
      omitidos.add(INSTRUMENTOS[id].etiqueta);
      return false;
    });
    if (instrumentos.length === 0) {
      avisos.push(`La sección ${indice + 1} no tiene instrumentos válidos y se ha omitido.`);
      return;
    }
    const compases = limitar(seccion.compases, 1, COMPASES_MAXIMOS);
    compasesAcumulados += compases;
    // Se redondea sobre el total acumulado para que las marcas no se desvíen
    const fin = Math.round(duracionCompases(compasesAcumulados, bpm));
    const texto = textoSeccion(
      { ...seccion, compases },
      instrumentos,
      anteriores,
      lineas.length === 0,
      excluyePercusion,
    );
    lineas.push(`[${formatearTiempo(inicio)}–${formatearTiempo(fin)}] ${texto}`);
    tramos.push({
      inicio,
      fin,
      tipo: seccion.tipo,
      instrumentos: instrumentos.map((id) => INSTRUMENTOS[id].etiqueta),
    });
    anteriores = instrumentos;
    inicio = fin;
  });

  if (omitidos.size > 0) {
    const lista = unirListaEs([...omitidos]);
    avisos.push(
      omitidos.size === 1
        ? `Se ha omitido ${lista} porque contradice las exclusiones.`
        : `Se han omitido ${lista} porque contradicen las exclusiones.`,
    );
  }
  if (lineas.length === 0) {
    avisos.push('No hay ninguna sección: añade al menos una para que Gemini siga una estructura.');
  }

  // Exclusiones en una sola frase final (sin duplicados: "no drums" está en percusión y en batería)
  const negaciones = [
    ...new Set(filtros.exclusiones.flatMap((exclusion) => DATOS_EXCLUSIONES[exclusion].terminos)),
  ];
  const cierre = negaciones.length > 0 ? `There are ${unirLista(negaciones)} at any point.` : '';

  const duracionSegundos = inicio;
  const duracion = duracionSegundos <= DURACION_CORTA + MARGEN_CORTA ? 'Corta' : 'Estándar';
  if (filtros.duracion === 'larga') {
    // Con el BPM cambiado, la estructura larga se aleja de los 3 minutos
    const desvio = Math.abs(duracionSegundos - SEGUNDOS_LARGA) / SEGUNDOS_LARGA;
    if (lineas.length > 0 && desvio > 0.2) {
      avisos.push(
        `La estructura dura ${formatearTiempo(duracionSegundos)}, lejos de los 3 minutos de la duración larga. Pulsa "Restablecer plantilla" para ajustarla al tempo actual.`,
      );
    }
  } else if (duracion === 'Corta' && duracionSegundos > DURACION_CORTA) {
    avisos.push(
      `La estructura dura ${formatearTiempo(duracionSegundos)}; una pista "Corta" dura unos ${DURACION_CORTA} s y puede cortar el final de la última sección.`,
    );
  } else if (duracion === 'Estándar') {
    avisos.push(
      `La estructura dura ${formatearTiempo(duracionSegundos)}, bastante más que una pista "Corta" (unos ${DURACION_CORTA} s). Usa "Estándar", reduce compases o elige la duración larga en Estructura.`,
    );
  }

  const prompt = [
    `${cabecera}.${lineas.length > 0 ? ' Follow this structure exactly:' : ''}`,
    ...lineas,
    cierre,
  ]
    .filter((linea) => linea.length > 0)
    .join('\n');

  return {
    prompt,
    ajustes: { duracion, voces: 'Instrumental', genero: 'Personalizado' },
    duracionSegundos,
    tramos,
    avisos,
  };
};
