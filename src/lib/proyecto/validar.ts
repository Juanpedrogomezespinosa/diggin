import { normalizarFiltros } from '@/lib/almacenamiento';
import { validarPads } from '@/lib/pads/validar';
import { validarSecuenciador } from '@/lib/secuenciador/validar';
import { IDS_ESCALA, type Tonalidad } from '@/lib/musica/teoria';
import {
  BPM_POR_DEFECTO,
  BPM_SAMPLER_MAXIMO,
  BPM_SAMPLER_MINIMO,
  CARPETA_AUDIO,
  FORMATO_PROYECTO,
  MODOS_REJILLA,
  MODOS_TONO,
  SEMITONOS_MAXIMOS,
  TRANSFORMACION_NEUTRA,
  ORIGENES_AUDIO,
  ORIGENES_CORTE,
  PULSOS_POR_DEFECTO,
  VERSION_PROYECTO,
  tonalidadDeFiltros,
  type AudioProyecto,
  type Corte,
  type DatosDiggin,
  type Proyecto,
  type Recorte,
  type Transformacion,
  type Tempo,
  INSTRUMENTOS_PROYECTO,
  LARGO_NOTAS_PROYECTO,
  type InstrumentoProyecto,
} from '@/lib/proyecto/formato';

/** Sin tonalidad guardada (proyectos de antes), se toma la del prompt. */
const validarTonalidad = (valor: unknown, diggin: DatosDiggin | null): Tonalidad => {
  const base = tonalidadDeFiltros(diggin);
  if (typeof valor !== 'object' || valor === null) return base;
  const crudo = valor as Record<string, unknown>;
  const tonica = crudo['tonica'];
  return {
    tonica:
      typeof tonica === 'number' && Number.isInteger(tonica) && tonica >= 0 && tonica < 12
        ? tonica
        : base.tonica,
    escala: IDS_ESCALA.find((id) => id === crudo['escala']) ?? base.escala,
  };
};

export type ResultadoValidacion =
  { valido: true; proyecto: Proyecto; avisos: string[] } | { valido: false; error: string };

const esObjeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor);

const esNumero = (valor: unknown): valor is number =>
  typeof valor === 'number' && Number.isFinite(valor);

const texto = (valor: unknown, porDefecto: string): string =>
  typeof valor === 'string' ? valor : porDefecto;

const fecha = (valor: unknown, porDefecto: string): string =>
  typeof valor === 'string' && !Number.isNaN(Date.parse(valor)) ? valor : porDefecto;

const opcion = <T extends string>(opciones: readonly T[], valor: unknown, porDefecto: T): T =>
  typeof valor === 'string' && (opciones as readonly string[]).includes(valor)
    ? (valor as T)
    : porDefecto;

const lista = (valor: unknown): unknown[] => (Array.isArray(valor) ? (valor as unknown[]) : []);

const validarDiggin = (valor: unknown): DatosDiggin | null => {
  if (!esObjeto(valor) || typeof valor['prompt'] !== 'string') return null;
  const idHistorial = valor['idHistorial'];
  return {
    idHistorial: typeof idHistorial === 'string' ? idHistorial : null,
    prompt: valor['prompt'],
    filtros: normalizarFiltros(valor['filtros']),
  };
};

/** Tempo de destino y tono. Lo que falte o esté dañado queda sin cambios. */
const validarTransformacion = (valor: unknown): Transformacion => {
  if (!esObjeto(valor)) return TRANSFORMACION_NEUTRA;
  const { bpmDestino, semitonos } = valor;
  return {
    bpmDestino:
      esNumero(bpmDestino) && bpmDestino >= BPM_SAMPLER_MINIMO && bpmDestino <= BPM_SAMPLER_MAXIMO
        ? bpmDestino
        : null,
    semitonos: esNumero(semitonos) && Math.abs(semitonos) <= SEMITONOS_MAXIMOS ? semitonos : 0,
    modo: opcion(MODOS_TONO, valor['modo'], 'conservar'),
  };
};

const validarTempo = (valor: unknown): Tempo => {
  const o = esObjeto(valor) ? valor : {};
  const bpm = o['bpm'];
  const pulsos = o['pulsosPorCompas'];
  return {
    bpm:
      esNumero(bpm) && bpm >= BPM_SAMPLER_MINIMO && bpm <= BPM_SAMPLER_MAXIMO
        ? bpm
        : BPM_POR_DEFECTO,
    pulsosPorCompas:
      esNumero(pulsos) && Number.isInteger(pulsos) && pulsos >= 1 && pulsos <= 16
        ? pulsos
        : PULSOS_POR_DEFECTO,
  };
};

/** Pulsos: números en orden creciente. Si la lista está dañada, se descarta entera. */
const validarPulsos = (valor: unknown): number[] | null => {
  if (!Array.isArray(valor) || valor.length < 2) return null;
  const pulsos: number[] = [];
  for (const elemento of valor as unknown[]) {
    if (!esNumero(elemento) || elemento < 0) return null;
    const anterior = pulsos.at(-1);
    if (anterior !== undefined && elemento <= anterior) return null;
    pulsos.push(elemento);
  }
  return pulsos;
};

/** Recorte: dentro del audio y de al menos un instante. Si no cuadra, el audio entero. */
const validarRecorte = (valor: unknown, duracion: number): Recorte | null => {
  if (!esObjeto(valor)) return null;
  const { inicio, fin } = valor;
  if (!esNumero(inicio) || !esNumero(fin) || inicio < 0 || fin <= inicio) return null;
  if (duracion > 0 && inicio >= duracion) return null;
  return { inicio, fin: duracion > 0 ? Math.min(fin, duracion) : fin };
};

const validarAudio = (valor: unknown): AudioProyecto | null => {
  if (!esObjeto(valor)) return null;
  const { id, archivo, duracionSegundos, desfaseInicio } = valor;
  if (typeof id !== 'string' || id.length === 0) return null;
  if (typeof archivo !== 'string' || !archivo.startsWith(CARPETA_AUDIO)) return null;
  // Evita rutas que intenten salir de la carpeta de audio
  if (archivo.includes('..')) return null;
  return {
    id,
    archivo,
    tipo: texto(valor['tipo'], ''),
    nombreOriginal: texto(valor['nombreOriginal'], archivo.slice(CARPETA_AUDIO.length)),
    origen: opcion(ORIGENES_AUDIO, valor['origen'], 'importado'),
    duracionSegundos: esNumero(duracionSegundos) && duracionSegundos > 0 ? duracionSegundos : 0,
    desfaseInicio: esNumero(desfaseInicio) && desfaseInicio >= 0 ? desfaseInicio : 0,
    pulsos: validarPulsos(valor['pulsos']),
    // Los proyectos anteriores a la rejilla que sigue la música no tienen pulsos: fija
    rejilla: opcion(MODOS_REJILLA, valor['rejilla'], 'fija'),
    recorte: validarRecorte(valor['recorte'], esNumero(duracionSegundos) ? duracionSegundos : 0),
  };
};

const validarCorte = (valor: unknown, idsAudio: ReadonlySet<string>): Corte | null => {
  if (!esObjeto(valor)) return null;
  const { id, audio, inicio, fin } = valor;
  if (typeof id !== 'string' || typeof audio !== 'string' || !idsAudio.has(audio)) return null;
  if (!esNumero(inicio) || !esNumero(fin) || inicio < 0 || fin <= inicio) return null;
  return {
    id,
    audio,
    nombre: texto(valor['nombre'], 'Corte'),
    inicio,
    fin,
    origen: opcion(ORIGENES_CORTE, valor['origen'], 'manual'),
    limpio: valor['limpio'] === true,
  };
};

/**
 * Convierte el contenido de un proyecto.json en un Proyecto válido.
 * Lo que esté dañado se descarta o se sustituye por un valor por defecto, y se avisa.
 * Solo falla si el archivo no es un proyecto de Diggin'.
 */
export const validarProyecto = (valor: unknown): ResultadoValidacion => {
  if (!esObjeto(valor) || valor['formato'] !== FORMATO_PROYECTO) {
    return { valido: false, error: "El archivo no es un proyecto de Diggin'." };
  }

  const avisos: string[] = [];
  const version = valor['version'];
  if (esNumero(version) && version > VERSION_PROYECTO) {
    avisos.push(
      "El proyecto se creó con una versión más nueva de Diggin'. Puede que falten datos.",
    );
  }

  const ahora = new Date().toISOString();
  const audiosLeidos = lista(valor['audios']);
  const audios = audiosLeidos
    .map(validarAudio)
    .filter((audio): audio is AudioProyecto => audio !== null);
  // Un id repetido haría ambiguos los cortes: se queda el primero
  const audiosUnicos = audios.filter(
    (audio, indice) => audios.findIndex((otro) => otro.id === audio.id) === indice,
  );
  if (audiosUnicos.length < audiosLeidos.length) {
    avisos.push(
      `Se han descartado ${audiosLeidos.length - audiosUnicos.length} audios con datos dañados.`,
    );
  }

  const idsAudio = new Set(audiosUnicos.map((audio) => audio.id));
  const cortesLeidos = lista(valor['cortes']);
  const cortes = cortesLeidos
    .map((corte) => validarCorte(corte, idsAudio))
    .filter((corte): corte is Corte => corte !== null);
  if (cortes.length < cortesLeidos.length) {
    avisos.push(
      `Se han descartado ${cortesLeidos.length - cortes.length} cortes con datos dañados.`,
    );
  }

  const creadoEn = fecha(valor['creadoEn'], ahora);
  const diggin = validarDiggin(valor['diggin']);
  return {
    valido: true,
    avisos,
    proyecto: {
      formato: FORMATO_PROYECTO,
      version: VERSION_PROYECTO,
      nombre: texto(valor['nombre'], 'Proyecto sin nombre').trim() || 'Proyecto sin nombre',
      notas: texto(valor['notas'], '').slice(0, LARGO_NOTAS_PROYECTO),
      instrumentos: lista(valor['instrumentos']).filter(
        (instrumento, indice, todos): instrumento is InstrumentoProyecto =>
          (INSTRUMENTOS_PROYECTO as readonly unknown[]).includes(instrumento) &&
          todos.indexOf(instrumento) === indice,
      ),
      creadoEn,
      modificadoEn: fecha(valor['modificadoEn'], creadoEn),
      diggin,
      tempo: validarTempo(valor['tempo']),
      tonalidad: validarTonalidad(valor['tonalidad'], diggin),
      transformacion: validarTransformacion(valor['transformacion']),
      audios: audiosUnicos,
      cortes,
      pads: validarPads(valor['pads']),
      secuenciador: validarSecuenciador(valor['secuenciador']),
      patrones: lista(valor['patrones']),
      mezclador: valor['mezclador'] ?? null,
      pistas: lista(valor['pistas']),
    },
  };
};
