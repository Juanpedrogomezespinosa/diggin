import { atom } from 'nanostores';
import { obtenerContexto } from '@/lib/audio/motor';
import { detectarNota } from '@/lib/instrumentos/afinar';
import { cargarBanco } from '@/lib/instrumentos/bancos';
import { definicionDe } from '@/lib/instrumentos/catalogo';
import {
  CANALES_POR_GRUPO,
  LARGO_NOMBRE_CANAL,
  VOLUMEN_CANAL,
  type CanalInstrumento,
  type FuenteSampler,
} from '@/lib/instrumentos/formato';
import {
  completarParametros,
  parametrosDePreset,
  type BancoCargado,
  type DefinicionInstrumento,
  type EntornoInstrumento,
  type InstanciaInstrumento,
  type VariacionNota,
} from '@/lib/instrumentos/tipos';
import { dbAGanancia } from '@/lib/instrumentos/voces';
import { pistaPorNombre } from '@/lib/mezcla/formato';
import { TONALIDAD_POR_DEFECTO, herramientaDe, notasAcorde } from '@/lib/musica/teoria';
import { nombreNota } from '@/lib/pads/midi';
import { canalesDeGrupo, crearId } from '@/lib/secuenciador/formato';
import { esAudioKit, sonidoKit } from '@/lib/secuenciador/kit';
import type { Proyecto } from '@/lib/proyecto/formato';
import { mostrarMensaje } from '@/stores/interfaz';
import { $motorListo, entradaMezcla, muestraVigente, type Lugar } from '@/stores/pads';
import { $proyecto, cambiarSecuenciador, sonidoDeTramo } from '@/stores/sampler';
import { abrirVentana, tecladoDe, ventanaDelante } from '@/stores/ventanas';
import {
  NOTA_TECLA_Z,
  OCTAVAS_TECLADO_PC,
  TECLAS_OCTAVA,
  TECLAS_PIANO,
} from '@/lib/instrumentos/tecladoPc';

// Instrumentos del estudio: una instancia del plugin por canal del Channel Rack, conectada
// a su pista de la mesa (volumen y paneo del canal por medio). Se tocan en directo (MPD en
// modo teclado, teclado del ordenador, teclado en pantalla) y desde el secuenciador.

/** Canal de instrumento elegido: el que tocan el teclado y la MPD y el que enseña el piano roll. */
export const $instrumentoElegido = atom<string | null>(null);

export type EstadoCanal =
  { tipo: 'cargando' } | { tipo: 'listo' } | { tipo: 'error'; texto: string };

/** Cómo va la preparación de cada canal (descarga de samples, sonido del Sampler). */
export const $estadoCanales = atom<Readonly<Record<string, EstadoCanal>>>({});
/** Progreso de descarga de cada banco de samples (0 a 1). */
export const $progresoBancos = atom<Readonly<Record<string, number>>>({});
/** Octava del teclado del ordenador (0 = la fila de abajo empieza en el Do central). */
export const $octavaTecladoPc = atom(0);

const CLAVE_ACORDE = 'diggin-acorde-directo';
const acordeGuardado = (): string => {
  try {
    return localStorage.getItem(CLAVE_ACORDE) ?? 'nota';
  } catch {
    return 'nota';
  }
};
/**
 * Modo acorde al tocar en directo (teclado del ordenador, teclado en pantalla y MPD): con
 * una tecla suena el acorde entero. «nota» lo apaga. Se guarda en el navegador.
 */
export const $acordeDirecto = atom<string>(
  typeof window === 'undefined' ? 'nota' : acordeGuardado(),
);
export const elegirAcordeDirecto = (id: string): void => {
  $acordeDirecto.set(id);
  try {
    localStorage.setItem(CLAVE_ACORDE, id);
  } catch {
    // Sin almacenamiento, el modo dura lo que la sesión
  }
};
/** Fuentes que tocan una persona (no el piano roll ni el secuenciador): les llega el acorde. */
const FUENTES_CON_ACORDE = ['pc:', 'pantalla', 'teclado-musical:'];

type Montado = {
  definicion: DefinicionInstrumento;
  instancia: InstanciaInstrumento;
  volumen: GainNode;
  panorama: StereoPannerNode;
  destino: AudioNode | null;
  claveParametros: string;
  claveFuente: string;
};

const montados = new Map<string, Montado>();
const bancos = new Map<string, Promise<BancoCargado>>();

const ponerEstado = (id: string, estado: EstadoCanal | null): void => {
  const { [id]: _anterior, ...resto } = $estadoCanales.get();
  $estadoCanales.set(estado === null ? resto : { ...resto, [id]: estado });
};

const entorno: EntornoInstrumento = {
  sonidoDeFuente: async (fuente) => {
    if (esAudioKit(fuente.audio)) return (await sonidoKit(fuente.audio)?.catch(() => null)) ?? null;
    return sonidoDeTramo(fuente.audio, fuente.inicio, fuente.fin);
  },
  cargarBanco: (id) => {
    const enCurso = bancos.get(id);
    if (enCurso !== undefined) return enCurso;
    const carga = cargarBanco(obtenerContexto(), id, (fraccion) =>
      $progresoBancos.set({ ...$progresoBancos.get(), [id]: fraccion }),
    ).catch((error: unknown) => {
      bancos.delete(id);
      throw error;
    });
    bancos.set(id, carga);
    return carga;
  },
};

const desmontar = (id: string): void => {
  const montado = montados.get(id);
  if (montado === undefined) return;
  montado.instancia.destruir();
  montado.panorama.disconnect();
  montado.volumen.disconnect();
  montados.delete(id);
  ponerEstado(id, null);
};

const preparar = (id: string, montado: Montado): void => {
  ponerEstado(id, { tipo: 'cargando' });
  montado.instancia.preparar().then(
    () => {
      if (montados.get(id) === montado) ponerEstado(id, { tipo: 'listo' });
    },
    (error: unknown) => {
      if (montados.get(id) !== montado) return;
      ponerEstado(id, {
        tipo: 'error',
        texto:
          error instanceof Error
            ? error.message
            : 'No se ha podido preparar el instrumento. Revisa la conexión.',
      });
    },
  );
};

/** Crea, ajusta o quita las instancias para que coincidan con los canales del proyecto. */
const sincronizar = (proyecto: Proyecto | null): void => {
  if (!$motorListo.get()) return;
  const canales = proyecto?.secuenciador.canales ?? [];
  const vivos = new Set(canales.map((canal) => canal.id));
  for (const id of [...montados.keys()]) if (!vivos.has(id)) desmontar(id);
  const contexto = obtenerContexto();
  for (const canal of canales) {
    const definicion = definicionDe(canal.instrumento);
    if (definicion === undefined) {
      desmontar(canal.id);
      ponerEstado(canal.id, {
        tipo: 'error',
        texto: `Instrumento desconocido: ${canal.instrumento}`,
      });
      continue;
    }
    let montado = montados.get(canal.id);
    const nuevo = montado === undefined || montado.definicion.id !== definicion.id;
    if (nuevo) {
      desmontar(canal.id);
      const volumen = contexto.createGain();
      const panorama = contexto.createStereoPanner();
      volumen.connect(panorama);
      montado = {
        definicion,
        instancia: definicion.crear(contexto, volumen, entorno),
        volumen,
        panorama,
        destino: null,
        claveParametros: '',
        claveFuente: '',
      };
      montados.set(canal.id, montado);
    }
    if (montado === undefined) continue;
    // Salida: su pista de la mesa (cambia si se crea o se borra la pista)
    const destino = entradaMezcla(canal.pista);
    if (destino !== null && destino !== montado.destino) {
      montado.panorama.disconnect();
      montado.panorama.connect(destino);
      montado.destino = destino;
    }
    montado.volumen.gain.setTargetAtTime(dbAGanancia(canal.volumen), contexto.currentTime, 0.01);
    montado.panorama.pan.setTargetAtTime(canal.pan, contexto.currentTime, 0.01);
    const parametros = completarParametros(definicion, canal.parametros);
    const claveParametros = JSON.stringify(parametros);
    if (claveParametros !== montado.claveParametros) {
      montado.instancia.configurar(parametros);
      montado.claveParametros = claveParametros;
    }
    const claveFuente = JSON.stringify(canal.fuente);
    if (claveFuente !== montado.claveFuente) {
      montado.claveFuente = claveFuente;
      montado.instancia.cambiarFuente?.(canal.fuente);
      preparar(canal.id, montado);
    } else if (nuevo) {
      preparar(canal.id, montado);
    }
  }
};

let arrancado = false;
/** Engancha los instrumentos al proyecto cuando el motor de audio está listo. */
export const arrancarInstrumentos = (): void => {
  if (arrancado) return;
  arrancado = true;
  $motorListo.subscribe((listo) => {
    if (listo) sincronizar($proyecto.get());
  });
  $proyecto.subscribe(sincronizar);
  arrancarTecladoPc();
};

// --- Teclado del ordenador como piano ---

/** Sube o baja la octava del teclado del ordenador (botones y teclas). */
export const cambiarOctavaTecladoPc = (cambio: number): void =>
  $octavaTecladoPc.set(
    Math.min(
      OCTAVAS_TECLADO_PC.maximo,
      Math.max(OCTAVAS_TECLADO_PC.minimo, $octavaTecladoPc.get() + cambio),
    ),
  );

/**
 * El teclado del ordenador toca el instrumento elegido cuando está delante su ventana o el
 * piano roll con ese instrumento (como en FL). Si no, las letras son de los pads.
 */
export const tecladoPianoActivo = (): boolean => {
  const id = $instrumentoElegido.get();
  if (id === null || canalDe(id) === undefined) return false;
  return tecladoDe('instrumento') || ventanaDelante() === 'pianoRoll';
};

const esCampoDeTexto = (objetivo: EventTarget | null): boolean =>
  objetivo instanceof HTMLElement &&
  (objetivo.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(objetivo.tagName));

/** Teclas del ordenador que están sonando (código de la tecla → canal). */
const teclasPc = new Map<string, string>();

const soltarTeclasPc = (): void => {
  for (const codigo of teclasPc.keys()) soltarEnDirecto(`pc:${codigo}`);
  teclasPc.clear();
};

const arrancarTecladoPc = (): void => {
  window.addEventListener('keydown', (evento) => {
    if (evento.metaKey || evento.ctrlKey || evento.altKey || esCampoDeTexto(evento.target)) return;
    if (!tecladoPianoActivo()) return;
    const octava = TECLAS_OCTAVA[evento.code];
    if (octava !== undefined) {
      evento.preventDefault();
      if (!evento.repeat) cambiarOctavaTecladoPc(octava);
      return;
    }
    const semitonos = TECLAS_PIANO[evento.code];
    const id = $instrumentoElegido.get();
    if (semitonos === undefined || id === null) return;
    evento.preventDefault();
    if (evento.repeat || teclasPc.has(evento.code)) return;
    const nota = NOTA_TECLA_Z + $octavaTecladoPc.get() * 12 + semitonos;
    tocarEnDirecto(`pc:${evento.code}`, id, nota, evento.shiftKey ? 127 : 100);
    teclasPc.set(evento.code, id);
  });
  window.addEventListener('keyup', (evento) => {
    if (!teclasPc.has(evento.code)) return;
    soltarEnDirecto(`pc:${evento.code}`);
    teclasPc.delete(evento.code);
  });
  window.addEventListener('blur', soltarTeclasPc);
  // Al cambiar de instrumento, que no se quede ninguna nota colgada
  $instrumentoElegido.subscribe(soltarTeclasPc);
};

/** Vuelve a intentar preparar un canal que falló (por ejemplo, sin conexión). */
export const reintentarCanal = (id: string): void => {
  const montado = montados.get(id);
  if (montado !== undefined) preparar(id, montado);
};

// --- Tocar ---

type OyenteNota = (
  fuente: string,
  canal: CanalInstrumento,
  nota: number,
  velocidad: number,
  momento: number,
) => void;
type OyenteSuelta = (fuente: string, momento: number) => void;
const oyentesNotas = new Set<OyenteNota>();
const oyentesSueltas = new Set<OyenteSuelta>();
/** Avisa de cada nota tocada en directo (para grabarla en el patrón). */
export const escucharNotasInstrumento = (oyente: OyenteNota): void => {
  oyentesNotas.add(oyente);
};
export const escucharSueltasInstrumento = (oyente: OyenteSuelta): void => {
  oyentesSueltas.add(oyente);
};

const canalDe = (id: string): CanalInstrumento | undefined =>
  $proyecto.get()?.secuenciador.canales.find((canal) => canal.id === id);

/** Notas pulsadas en directo, por fuente ("pc:KeyA", "mpd:36", "pantalla:60"). */
const pulsadas = new Map<string, { canal: string; notas: readonly number[] }>();

/** Notas que suenan en directo en cada canal (para encender las teclas, acordes incluidos). */
export const $notasEnDirecto = atom<ReadonlyMap<string, ReadonlySet<number>>>(new Map());
const publicarPulsadas = (): void => {
  const porCanal = new Map<string, Set<number>>();
  for (const { canal, notas } of pulsadas.values()) {
    const conjunto = porCanal.get(canal) ?? new Set<number>();
    for (const n of notas) conjunto.add(n);
    porCanal.set(canal, conjunto);
  }
  $notasEnDirecto.set(porCanal);
};

/** Fuente de cada nota de un acorde: la primera, la de la tecla; las demás, con «#n». */
const subfuente = (fuente: string, indice: number): string =>
  indice === 0 ? fuente : `${fuente}#${indice}`;

export const tocarEnDirecto = (
  fuente: string,
  idCanal: string,
  nota: number,
  velocidad: number,
): void => {
  const canal = canalDe(idCanal);
  const montado = montados.get(idCanal);
  if (canal === undefined || montado === undefined || nota < 0 || nota > 127) return;
  const contexto = obtenerContexto();
  if (pulsadas.has(fuente)) soltarEnDirecto(fuente);
  const ahora = contexto.currentTime;
  const conAcorde = FUENTES_CON_ACORDE.some((prefijo) => fuente.startsWith(prefijo));
  const notas = conAcorde
    ? notasAcorde(
        nota,
        herramientaDe($acordeDirecto.get()),
        $proyecto.get()?.tonalidad ?? TONALIDAD_POR_DEFECTO,
      ).filter((n) => n >= 0 && n <= 127)
    : [nota];
  pulsadas.set(fuente, { canal: idCanal, notas });
  publicarPulsadas();
  notas.forEach((n, indice) => {
    montado.instancia.notaOn(n, velocidad, ahora);
    for (const oyente of oyentesNotas)
      oyente(subfuente(fuente, indice), canal, n, velocidad, ahora);
  });
};

export const soltarEnDirecto = (fuente: string): void => {
  const pulsada = pulsadas.get(fuente);
  if (pulsada === undefined) return;
  pulsadas.delete(fuente);
  publicarPulsadas();
  const ahora = obtenerContexto().currentTime;
  pulsada.notas.forEach((n, indice) => {
    montados.get(pulsada.canal)?.instancia.notaOff(n, ahora);
    for (const oyente of oyentesSueltas) oyente(subfuente(fuente, indice), ahora);
  });
};

/** Nota del secuenciador, programada en el reloj del audio. */
export const tocarProgramado = (
  idCanal: string,
  nota: number,
  velocidad: number,
  cuando: number,
  duracion: number,
  variacion?: VariacionNota,
): void => {
  montados.get(idCanal)?.instancia.tocar(nota, velocidad, cuando, duracion, variacion);
};

export const pedalSostenido = (idCanal: string, pisado: boolean): void =>
  montados.get(idCanal)?.instancia.sostener(pisado, obtenerContexto().currentTime);

export const pararInstrumentos = (): void => {
  pulsadas.clear();
  publicarPulsadas();
  for (const montado of montados.values()) montado.instancia.pararTodo();
};

export const notasSonandoDe = (idCanal: string): ReadonlySet<number> =>
  montados.get(idCanal)?.instancia.notasSonando() ?? new Set();

// --- Canales ---

const cambiarCanales = (cambio: (canales: CanalInstrumento[]) => CanalInstrumento[]): void =>
  cambiarSecuenciador((secuenciador) => ({
    ...secuenciador,
    canales: cambio(secuenciador.canales),
  }));

export const cambiarCanal = (id: string, cambio: Partial<Omit<CanalInstrumento, 'id'>>): void =>
  cambiarCanales((canales) =>
    canales.map((canal) => (canal.id === id ? { ...canal, ...cambio } : canal)),
  );

/** Pista de la mesa que le toca a un instrumento en la plantilla (si existe en el proyecto). */
const pistaParaInstrumento = (
  proyecto: Proyecto,
  definicion: DefinicionInstrumento,
): string | null => {
  const porCategoria: Partial<Record<DefinicionInstrumento['categoria'], string>> = {
    bajos: 'bass',
    sintes: 'sintes',
    atmosferas: 'sintes',
    teclas: 'teclas',
    orquesta: 'cuerdas',
    modernos: 'teclas',
  };
  const candidata = pistaPorNombre(definicion.nombre, false) ?? porCategoria[definicion.categoria];
  return proyecto.pads.mezclador.pistas.some((pista) => pista.id === candidata)
    ? (candidata ?? null)
    : null;
};

/** Nombre libre en el proyecto: «Piano», «Piano 2»… */
const nombreLibre = (proyecto: Proyecto, base: string): string => {
  const usados = new Set(proyecto.secuenciador.canales.map((canal) => canal.nombre));
  if (!usados.has(base)) return base;
  let numero = 2;
  while (usados.has(`${base} ${numero}`)) numero += 1;
  return `${base} ${numero}`.slice(0, LARGO_NOMBRE_CANAL);
};

/** Añade un canal de instrumento al grupo, lo elige y abre su ventana. null si no cabe. */
export const anadirCanal = (
  banco: number,
  idInstrumento: string,
  idPreset: string | null = null,
  extra: Partial<Pick<CanalInstrumento, 'nombre' | 'fuente' | 'pista'>> = {},
): string | null => {
  const proyecto = $proyecto.get();
  const definicion = definicionDe(idInstrumento);
  if (proyecto === null || definicion === undefined) return null;
  if (
    proyecto.secuenciador.canales.filter((canal) => canal.banco === banco).length >=
    CANALES_POR_GRUPO
  ) {
    mostrarMensaje(`Caben ${CANALES_POR_GRUPO} instrumentos por grupo`);
    return null;
  }
  const preset = idPreset ?? definicion.presets[0]?.id ?? null;
  const canal: CanalInstrumento = {
    id: crearId(),
    nombre: nombreLibre(proyecto, extra.nombre ?? definicion.nombre),
    banco,
    instrumento: definicion.id,
    preset,
    parametros: parametrosDePreset(definicion, preset),
    fuente: extra.fuente ?? null,
    pista: extra.pista !== undefined ? extra.pista : pistaParaInstrumento(proyecto, definicion),
    volumen: 0,
    pan: 0,
    silenciado: false,
  };
  cambiarCanales((canales) => [...canales, canal]);
  elegirInstrumento(canal.id);
  abrirVentana('instrumento');
  return canal.id;
};

/** Quita el canal y sus notas de todos los patrones. */
export const borrarCanal = (id: string): void => {
  cambiarSecuenciador((secuenciador) => ({
    ...secuenciador,
    canales: secuenciador.canales.filter((canal) => canal.id !== id),
    patrones: secuenciador.patrones.map((patron) =>
      patron.notas.some((nota) => nota.canal === id)
        ? { ...patron, notas: patron.notas.filter((nota) => nota.canal !== id) }
        : patron,
    ),
  }));
  if ($instrumentoElegido.get() === id) $instrumentoElegido.set(null);
};

/** Copia el canal (sin sus notas) justo debajo. */
export const duplicarCanal = (id: string): void => {
  const proyecto = $proyecto.get();
  const original = canalDe(id);
  if (proyecto === null || original === undefined) return;
  const copia = { ...original, id: crearId(), nombre: nombreLibre(proyecto, original.nombre) };
  cambiarCanales((canales) => {
    const indice = canales.findIndex((canal) => canal.id === id);
    return [...canales.slice(0, indice + 1), copia, ...canales.slice(indice + 1)];
  });
};

export const moverCanal = (id: string, direccion: -1 | 1): void =>
  cambiarCanales((canales) => {
    const indice = canales.findIndex((canal) => canal.id === id);
    const canal = canales[indice];
    if (canal === undefined) return canales;
    // Se cambia con el vecino del mismo grupo
    let otro = indice + direccion;
    while (otro >= 0 && otro < canales.length && canales[otro]?.banco !== canal.banco)
      otro += direccion;
    const vecino = canales[otro];
    if (vecino === undefined) return canales;
    const lista = [...canales];
    lista[indice] = vecino;
    lista[otro] = canal;
    return lista;
  });

export const renombrarCanal = (id: string, nombre: string): void => {
  const limpio = nombre.trim().slice(0, LARGO_NOMBRE_CANAL);
  if (limpio !== '') cambiarCanal(id, { nombre: limpio });
};

export const cambiarParametroCanal = (id: string, parametro: string, valor: number): void => {
  const canal = canalDe(id);
  if (canal === undefined || !Number.isFinite(valor)) return;
  cambiarCanal(id, { parametros: { ...canal.parametros, [parametro]: valor } });
};

export const aplicarPreset = (id: string, idPreset: string): void => {
  const canal = canalDe(id);
  const definicion = canal === undefined ? undefined : definicionDe(canal.instrumento);
  if (canal === undefined || definicion === undefined) return;
  // El Sampler conserva la nota raíz y la afinación de su sonido
  const conservar =
    definicion.id === 'sampler'
      ? { raiz: canal.parametros['raiz'] ?? 60, afinacion: canal.parametros['afinacion'] ?? 0 }
      : {};
  cambiarCanal(id, {
    preset: idPreset,
    parametros: { ...parametrosDePreset(definicion, idPreset), ...conservar },
  });
};

export const cambiarVolumenCanal = (id: string, db: number): void =>
  cambiarCanal(id, { volumen: Math.min(VOLUMEN_CANAL.maximo, Math.max(VOLUMEN_CANAL.minimo, db)) });

export const alternarSilencioCanal = (id: string): void => {
  const canal = canalDe(id);
  if (canal !== undefined) cambiarCanal(id, { silenciado: !canal.silenciado });
};

export const elegirInstrumento = (id: string | null): void => $instrumentoElegido.set(id);

/** Elige el canal y abre su ventana (el plugin). */
export const abrirInstrumento = (id: string): void => {
  elegirInstrumento(id);
  abrirVentana('instrumento');
};

// --- Sampler ---

/**
 * Pone un sonido en un Sampler y detecta su nota: la raíz y la afinación quedan ajustadas
 * para que suene afinado con la tonalidad del proyecto.
 */
export const ponerFuenteSampler = async (id: string, fuente: FuenteSampler): Promise<void> => {
  const canal = canalDe(id);
  if (canal === undefined) return;
  cambiarCanal(id, { fuente });
  const buffer = await entorno.sonidoDeFuente(fuente);
  if (buffer === null) {
    mostrarMensaje('No se ha podido leer ese sonido');
    return;
  }
  const detectada = detectarNota(buffer);
  const actual = canalDe(id);
  if (actual === undefined) return;
  if (detectada === null || detectada.confianza < 0.4) {
    mostrarMensaje(
      `${fuente.nombre}: no tiene una nota clara; la raíz se queda en ${nombreNota(actual.parametros['raiz'] ?? 60)}`,
    );
    return;
  }
  const raiz = Math.round(detectada.nota);
  // Afinación: lo que le sobra o le falta para estar en su sitio
  const afinacion = Math.round((raiz - detectada.nota) * 100);
  cambiarCanal(id, { parametros: { ...actual.parametros, raiz, afinacion } });
  mostrarMensaje(
    `${fuente.nombre}: nota ${nombreNota(raiz)}${afinacion === 0 ? '' : ` (${afinacion > 0 ? '+' : ''}${afinacion} ct para afinarlo)`}`,
  );
};

/** Convierte el sonido de un pad en un Sampler (canal nuevo del mismo grupo), cromático. */
export const padASampler = (lugar: Lugar): void => {
  const proyecto = $proyecto.get();
  const pad = proyecto?.pads.bancos[lugar.banco]?.[lugar.indice];
  if (proyecto === null || pad === undefined) return;
  const muestra = muestraVigente(proyecto, pad);
  if (muestra === null) {
    mostrarMensaje('Ese pad está vacío');
    return;
  }
  const fuente: FuenteSampler = {
    audio: muestra.audio,
    inicio: muestra.inicio,
    fin: muestra.fin,
    nombre: muestra.nombre,
  };
  const id = anadirCanal(lugar.banco, 'sampler', null, {
    nombre: muestra.nombre,
    fuente,
    pista: pad.pista,
  });
  if (id !== null) void ponerFuenteSampler(id, fuente);
};

/** Canales de instrumento de un grupo, en su orden. */
export const canalesDelGrupo = canalesDeGrupo;
