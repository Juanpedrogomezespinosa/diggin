import { atom } from 'nanostores';
import { obtenerContexto } from '@/lib/audio/motor';
import { BANCOS, nombrePad } from '@/lib/pads/formato';
import {
  BPM_SECUENCIADOR,
  DURACION_MINIMA,
  NOTAS_MAXIMAS,
  PASOS_MAXIMOS,
  PASOS_POR_PULSO,
  SWING_SECUENCIADOR,
  VELOCIDAD_POR_DEFECTO,
  datosDeFila,
  esDeFila,
  filaDeNota,
  limitesTono,
  type Fila,
  crearId,
  crearNota,
  crearPatron,
  cuantizarPosicion,
  notasEnCasilla,
  notasPorPaso,
  patronActivo,
  patronesEnPaso,
  largoCancion,
  CLIPS_MAXIMOS,
  PASOS_PLAYLIST,
  PISTAS_PLAYLIST,
  siguienteNombrePatron,
  LARGOS_PATRON,
  type Clip,
  type ModoSecuenciador,
  limitarParametro,
  type ConfiguracionSecuenciador,
  type Cuantizacion,
  type DatosNota,
  type IdParametroNota,
  type LargoPatron,
  type Nota,
  type Patron,
} from '@/lib/secuenciador/formato';
import { generarSemilla } from '@/lib/aleatorio';
import {
  NOTA_BASE_INSTRUMENTO,
  claveCanal,
  notaMidi,
  type CanalInstrumento,
} from '@/lib/instrumentos/formato';
import {
  bateriaAleatoria,
  desplazarNotas,
  duplicarNotas,
  humanizarNotas,
  rellenarCada,
  rolDePad,
  type OpcionesHumanizar,
} from '@/lib/secuenciador/herramientas';
import { padsConKit } from '@/lib/secuenciador/kit';
import { crearReloj } from '@/lib/secuenciador/reloj';
import { clavePad } from '@/lib/pads/motorPads';
import type { Proyecto } from '@/lib/proyecto/formato';
import { mostrarMensaje } from '@/stores/interfaz';
import {
  $bancoVisible,
  $padElegido,
  $resampleo,
  $resampleoAlTocar,
  $transporteEnMarcha,
  grabarResampleo,
  pararResampleo,
  agruparHistorial,
  ahoraAudio,
  bpmDe,
  dispararProgramado,
  escucharGolpes,
  escucharSueltas,
  escucharTransporte,
  interceptarPads,
  pulsarPad,
  registrarBotones,
  registrarProgramador,
  soltarPad,
  transportePlay,
  transporteStop,
  vaciarPad,
  type Lugar,
} from '@/stores/pads';
import { $proyecto, cambiarPads, cambiarSecuenciador } from '@/stores/sampler';
import {
  $instrumentoElegido,
  alternarSilencioCanal,
  arrancarInstrumentos,
  escucharNotasInstrumento,
  escucharSueltasInstrumento,
  pararInstrumentos,
  soltarEnDirecto,
  tocarEnDirecto,
  tocarProgramado,
} from '@/stores/instrumentos';

// Estado de /secuenciador. Los patrones (listas de notas) se guardan en el proyecto
// (`proyecto.secuenciador`); aquí están el transporte, la grabación, el modo pasos y el
// modo teclado. Suena por el motor de los pads, con sus efectos, envolventes y grupos.

export const $sonando = atom(false);
export const $grabando = atom(false);
export const $metronomo = atom(false);
/** Modo pasos (como el Step Mode de Maschine): los pads ponen y quitan pasos del pad elegido. */
export const $modoPasos = atom(false);
/** Página de 16 pasos que editan los pads en modo pasos (en patrones de 32 o 64). */
export const $paginaPasos = atom(0);
/**
 * Modo teclado (como el Keyboard Mode de Maschine): los 16 pads tocan el pad elegido en
 * 16 semitonos, del pad 1 (tono original + octava) al 16.
 */
export const $modoTeclado = atom(false);
export const $octavaTeclado = atom(0);
export const OCTAVAS_TECLADO = { minimo: -2, maximo: 1 } as const;
/** Un compás de metrónomo antes de empezar a grabar con el transporte parado. */
export const $precuenta = atom(true);

const reloj = crearReloj(90, 0.5);

const configuracion = (): ConfiguracionSecuenciador | null => $proyecto.get()?.secuenciador ?? null;

/** Posición que suena ahora en pasos (con decimales, desde el Play), o null si está parado. */
export const posicionSonando = (): number | null =>
  reloj.estaActivo() ? Math.max(0, reloj.posicion(ahoraAudio())) : null;

/**
 * Posición dentro del patrón activo del grupo (con decimales), o null si está parado o si
 * ese patrón no suena ahora (en modo canción suenan los de los clips de la playlist).
 */
export const posicionEnPatron = (banco: number): number | null => {
  const posicion = posicionSonando();
  const config = configuracion();
  if (posicion === null || config === null) return null;
  const total = posicion + inicioReproduccion;
  const sonando = patronesEnPaso(config, banco, Math.floor(total), $solosPistas.get()).find(
    (s) => s.patron.id === config.activos[banco],
  );
  if (sonando === undefined) return null;
  return sonando.paso + (total - Math.floor(total));
};

/** Paso que está sonando ahora (contando desde el Play), o null si está parado. */
export const pasoSonando = (): number | null => {
  const posicion = posicionSonando();
  return posicion === null ? null : Math.floor(posicion);
};

// --- Patrones ---

const cambiarPatron = (id: string, cambio: (patron: Patron) => Patron): void =>
  cambiarSecuenciador((actual) => ({
    ...actual,
    patrones: actual.patrones.map((patron) => (patron.id === id ? cambio(patron) : patron)),
  }));

const activarNuevo = (banco: number, nuevo: Patron): void =>
  cambiarSecuenciador((config) => ({
    ...config,
    patrones: [...config.patrones, nuevo],
    activos: config.activos.map((id, b) => (b === banco ? nuevo.id : id)),
  }));

/** Patrón activo del grupo; si no tiene, crea uno. */
export const asegurarPatron = (banco: number): Patron | null => {
  const actual = configuracion();
  if (actual === null) return null;
  const existente = patronActivo(actual, banco);
  if (existente !== undefined) return existente;
  const nuevo = crearPatron(banco, siguienteNombrePatron(actual, banco));
  activarNuevo(banco, nuevo);
  return nuevo;
};

export const nuevoPatron = (banco: number): void => {
  const actual = configuracion();
  if (actual !== null)
    activarNuevo(banco, crearPatron(banco, siguienteNombrePatron(actual, banco)));
};

export const clonarPatron = (banco: number): void => {
  const actual = configuracion();
  const origen = actual === null ? undefined : patronActivo(actual, banco);
  if (actual === null || origen === undefined) return;
  const copia: Patron = {
    ...origen,
    id: crearId(),
    nombre: siguienteNombrePatron(actual, banco),
    notas: origen.notas.map((nota) => ({ ...nota, id: crearId() })),
  };
  activarNuevo(banco, copia);
  mostrarMensaje(`${origen.nombre} clonado en ${copia.nombre}`);
};

export const vaciarPatron = (banco: number): void => {
  const actual = configuracion();
  const patron = actual === null ? undefined : patronActivo(actual, banco);
  if (patron !== undefined) cambiarPatron(patron.id, (p) => ({ ...p, notas: [] }));
};

export const borrarPatron = (banco: number): void => {
  const actual = configuracion();
  const patron = actual === null ? undefined : patronActivo(actual, banco);
  if (actual === null || patron === undefined) return;
  const quedan = actual.patrones.filter((p) => p.id !== patron.id);
  const otro = quedan.find((p) => p.banco === banco);
  cambiarSecuenciador((config) => ({
    ...config,
    patrones: quedan,
    activos: config.activos.map((id, b) => (b === banco ? (otro?.id ?? null) : id)),
  }));
  mostrarMensaje(`Patrón ${patron.nombre} borrado`);
};

export const elegirPatron = (banco: number, id: string | null): void =>
  cambiarSecuenciador((config) => ({
    ...config,
    activos: config.activos.map((actual, b) => (b === banco ? id : actual)),
  }));

export const cambiarLargo = (banco: number, largo: LargoPatron): void => {
  const patron = asegurarPatron(banco);
  if (patron !== null) cambiarPatron(patron.id, (p) => ({ ...p, largo }));
  if ($paginaPasos.get() * 16 >= largo) $paginaPasos.set(0);
};

// --- Notas ---

const limitarNota = (nota: Nota): Nota => {
  const tono = limitesTono(filaDeNota(nota));
  return {
    ...nota,
    inicio: Math.min(PASOS_MAXIMOS - DURACION_MINIMA, Math.max(-0.5, nota.inicio)),
    duracion: Math.min(PASOS_MAXIMOS, Math.max(DURACION_MINIMA, nota.duracion)),
    tono: Math.round(Math.min(tono.maximo, Math.max(tono.minimo, nota.tono))),
    velocidad: limitarParametro('velocidad', nota.velocidad),
    probabilidad: limitarParametro('probabilidad', nota.probabilidad),
    ratchet: limitarParametro('ratchet', nota.ratchet),
    paneo: limitarParametro('paneo', nota.paneo),
    brillo: limitarParametro('brillo', nota.brillo),
  };
};

const cambiarNotas = (banco: number, cambio: (notas: Nota[]) => Nota[]): void => {
  const patron = asegurarPatron(banco);
  if (patron === null) return;
  cambiarPatron(patron.id, (p) => ({ ...p, notas: cambio(p.notas).slice(0, NOTAS_MAXIMAS) }));
};

/** Añade una nota al patrón activo del grupo y devuelve su id. */
export const anadirNota = (banco: number, datos: DatosNota): string => {
  const nota = limitarNota(crearNota(datos));
  cambiarNotas(banco, (notas) => [...notas, nota]);
  return nota.id;
};

/** Añade varias notas de una vez (un acorde, lo pegado): un solo paso de deshacer. */
export const anadirNotas = (banco: number, datos: readonly DatosNota[]): string[] => {
  const nuevas = datos.map((dato) => limitarNota(crearNota(dato)));
  cambiarNotas(banco, (notas) => [...notas, ...nuevas]);
  return nuevas.map((nota) => nota.id);
};

/**
 * Quita unas notas y pone otras en un solo cambio (lo que hacen los generadores del piano
 * roll): un solo paso de deshacer. Devuelve los ids de las nuevas.
 */
export const sustituirNotas = (
  banco: number,
  quitar: ReadonlySet<string>,
  datos: readonly DatosNota[],
): string[] => {
  const nuevas = datos.map((dato) => limitarNota(crearNota(dato)));
  cambiarNotas(banco, (notas) => [...notas.filter((nota) => !quitar.has(nota.id)), ...nuevas]);
  return nuevas.map((nota) => nota.id);
};

export const cambiarNota = (banco: number, id: string, cambio: Partial<Omit<Nota, 'id'>>): void =>
  cambiarNotas(banco, (notas) =>
    notas.map((nota) => (nota.id === id ? limitarNota({ ...nota, ...cambio }) : nota)),
  );

/** Cambia varias notas de una vez (mover o alargar una selección): un solo paso de deshacer. */
export const cambiarVariasNotas = (
  banco: number,
  cambios: ReadonlyMap<string, Partial<Omit<Nota, 'id'>>>,
): void =>
  cambiarNotas(banco, (notas) =>
    notas.map((nota) => {
      const cambio = cambios.get(nota.id);
      return cambio === undefined ? nota : limitarNota({ ...nota, ...cambio });
    }),
  );

export const borrarNotas = (banco: number, ids: ReadonlySet<string>): void =>
  cambiarNotas(banco, (notas) => notas.filter((nota) => !ids.has(nota.id)));

// --- Casillas del Channel Rack ---

/** Pone (nota de un paso, tono original) o quita las notas de una casilla. */
export const ponerCasilla = (banco: number, fila: Fila, paso: number, poner: boolean): void => {
  const patron = asegurarPatron(banco);
  if (patron === null || paso < 0 || paso >= PASOS_MAXIMOS) return;
  const enCasilla = notasEnCasilla(patron, fila, paso);
  if (poner && enCasilla.length > 0) return;
  if (!poner && enCasilla.length === 0) return;
  if (poner)
    anadirNota(banco, {
      ...datosDeFila(fila),
      inicio: paso,
      duracion: 1,
      tono: 0,
      velocidad: VELOCIDAD_POR_DEFECTO,
    });
  else borrarNotas(banco, new Set(enCasilla.map((nota) => nota.id)));
};

/** Cambia la velocidad de las notas de una casilla, sin moverlas. */
/** Cambia un parámetro (velocidad, probabilidad, ratchet…) de las notas de una casilla. */
export const cambiarParametroCasilla = (
  banco: number,
  fila: Fila,
  paso: number,
  parametro: IdParametroNota,
  valor: number,
): void => {
  const patron = asegurarPatron(banco);
  if (patron === null) return;
  const ids = new Set(notasEnCasilla(patron, fila, paso).map((nota) => nota.id));
  if (ids.size === 0) return;
  const limitado = limitarParametro(parametro, valor);
  cambiarNotas(banco, (notas) =>
    notas.map((nota) => (ids.has(nota.id) ? { ...nota, [parametro]: limitado } : nota)),
  );
};

// --- Solo (como en FL: solo suenan los pads con solo; no se guarda en el proyecto) ---

export const $solos = atom<ReadonlySet<string>>(new Set());

/** Clave de una fila en los solos: la del pad o la del canal de instrumento. */
export const claveSolo = (banco: number, fila: Fila): string =>
  typeof fila === 'string' ? claveCanal(fila) : clavePad(banco, fila);

/** Solo de una fila; con `exclusivo`, quita los demás solos (clic normal en FL). */
export const alternarSolo = (banco: number, fila: Fila, exclusivo = false): void => {
  const clave = claveSolo(banco, fila);
  const actual = $solos.get();
  if (actual.has(clave)) {
    const nuevos = new Set(actual);
    nuevos.delete(clave);
    $solos.set(exclusivo ? new Set() : nuevos);
  } else {
    $solos.set(exclusivo ? new Set([clave]) : new Set([...actual, clave]));
  }
};

export const alternarSilencio = (banco: number, fila: Fila): void => {
  if (typeof fila === 'string') {
    alternarSilencioCanal(fila);
    return;
  }
  cambiarSecuenciador((config) => ({
    ...config,
    silenciados: config.silenciados.map((lista, b) =>
      b !== banco ? lista : lista.map((silenciado, f) => (f === fila ? !silenciado : silenciado)),
    ),
  }));
};

// --- Tempo ---

export const cambiarBpm = (bpm: number | null): void =>
  cambiarSecuenciador((config) => ({
    ...config,
    bpm:
      bpm === null
        ? null
        : Math.round(
            Math.min(BPM_SECUENCIADOR.maximo, Math.max(BPM_SECUENCIADOR.minimo, bpm)) * 10,
          ) / 10,
  }));

export const cambiarSwing = (swing: number): void =>
  cambiarSecuenciador((config) => ({
    ...config,
    swing: Math.min(SWING_SECUENCIADOR.maximo, Math.max(SWING_SECUENCIADOR.minimo, swing)),
  }));

const alCambiarProyecto = (proyecto: Proyecto | null): void => {
  if (proyecto === null) return;
  reloj.ajustar(bpmDe(proyecto), proyecto.secuenciador.swing);
};

// --- Cuantización ---

export const cambiarCuantizacion = (cambio: Partial<Cuantizacion>): void =>
  cambiarSecuenciador((config) => ({
    ...config,
    cuantizacion: { ...config.cuantizacion, ...cambio },
  }));

/**
 * Aplica la cuantización a las notas del patrón activo del grupo (o solo a las de `ids`).
 * Si dos notas del mismo pad y tono caen en el mismo sitio, se queda la más fuerte.
 */
export const cuantizarPatron = (banco: number, ids?: ReadonlySet<string>): void => {
  const config = configuracion();
  const patron = config === null ? undefined : patronActivo(config, banco);
  if (config === null || patron === undefined) return;
  const ocupadas = new Map<string, Nota>();
  const resultado: Nota[] = [];
  for (const nota of patron.notas) {
    if (ids !== undefined && !ids.has(nota.id)) {
      resultado.push(nota);
      continue;
    }
    const { paso, desplazamiento } = cuantizarPosicion(nota.inicio, config.cuantizacion);
    const movida = { ...nota, inicio: paso + desplazamiento };
    const clave = `${movida.canal ?? movida.fila}|${movida.tono}|${movida.inicio.toFixed(3)}`;
    const anterior = ocupadas.get(clave);
    if (anterior !== undefined && anterior.velocidad >= movida.velocidad) continue;
    ocupadas.set(clave, movida);
  }
  resultado.push(...ocupadas.values());
  cambiarPatron(patron.id, (p) => ({ ...p, notas: resultado }));
  mostrarMensaje(`${patron.nombre} cuantizado`);
};

// --- Transporte ---

let precuentaPendiente = false;

const segundosCompas = (): number => {
  const proyecto = $proyecto.get();
  return proyecto === null ? 2 : (60 / bpmDe(proyecto)) * proyecto.tempo.pulsosPorCompas;
};

/** Arranca desde el principio; con precuenta, un compás de metrónomo antes. */
const iniciar = (conPrecuenta: boolean): void => {
  precuentaPendiente = conPrecuenta;
  inicioReproduccion = modoActual() === 'cancion' ? $inicioCancion.get() : 0;
  if (conPrecuenta) transportePlay(segundosCompas());
  else transportePlay();
};

/** Play/Stop de la pantalla y de Espacio. También manda el reloj MIDI a la MPD. */
export const alternarPlay = (): void => {
  if ($transporteEnMarcha.get()) transporteStop();
  else iniciar(false);
};

/**
 * Play de la playlist: siempre toca la canción (pasa a modo canción si hacía falta) desde
 * el marcador de la regla. Si ya suena, para.
 */
export const alternarPlayCancion = (): void => {
  if ($transporteEnMarcha.get()) {
    transporteStop();
    return;
  }
  cambiarModo('cancion');
  iniciar(false);
};

/** Play de la MPD: arranca si está parado; si ya suena, no hace nada (como en una MPC). */
const pulsarPlay = (): void => {
  if (!$transporteEnMarcha.get()) iniciar(false);
};

/**
 * Rec, como en una MPC: parado, arma la grabación y arranca (con precuenta si está
 * activa); sonando, entra o sale de grabación sin parar.
 */
export const pulsarGrabar = (): void => {
  if (!$transporteEnMarcha.get()) {
    $grabando.set(true);
    iniciar($precuenta.get());
    return;
  }
  $grabando.set(!$grabando.get());
};

const clic = (momento: number, fuerte: boolean): void => {
  const contexto = obtenerContexto();
  const oscilador = contexto.createOscillator();
  const ganancia = contexto.createGain();
  oscilador.frequency.value = fuerte ? 1600 : 1000;
  ganancia.gain.setValueAtTime(0.25, momento);
  ganancia.gain.exponentialRampToValueAtTime(0.0001, momento + 0.05);
  // Directo a los altavoces: el metrónomo no se resamplea
  oscilador.connect(ganancia).connect(contexto.destination);
  oscilador.start(momento);
  oscilador.stop(momento + 0.06);
};

const alTransporte = (sonando: boolean, momento: number): void => {
  const proyecto = $proyecto.get();
  if (sonando) {
    if (proyecto !== null) reloj.ajustar(bpmDe(proyecto), proyecto.secuenciador.swing);
    reloj.arrancar(momento);
    if (precuentaPendiente && proyecto !== null) {
      const pulsos = proyecto.tempo.pulsosPorCompas;
      const pulso = segundosCompas() / pulsos;
      for (let i = 0; i < pulsos; i += 1) clic(momento - segundosCompas() + i * pulso, i === 0);
    }
    precuentaPendiente = false;
  } else {
    reloj.parar();
    pararInstrumentos();
    // Stop durante una exportación: se queda con lo grabado hasta aquí (y la cola)
    if (exportandoMusica) terminarExportar();
    // Stop sale de grabación, como en una MPC
    $grabando.set(false);
    grabandoAhora.clear();
  }
  $sonando.set(sonando);
};

/** Notas grabadas que el reloj aún no ha programado: no se vuelven a tocar en esta vuelta. */
const recienGrabadas = new Set<string>();

const programar = (ahora: number, anticipacion: number): void => {
  const proyecto = $proyecto.get();
  if (proyecto === null) return;
  const config = proyecto.secuenciador;
  const canales = new Map(config.canales.map((canal) => [canal.id, canal]));
  // Más anticipación para las notas que caen antes de su paso (fuera de la rejilla)
  reloj.programar(ahora, anticipacion + reloj.duracionPaso() / 2, (paso, momento, duracion) => {
    if ($metronomo.get() && paso % PASOS_POR_PULSO === 0)
      clic(momento, paso % (PASOS_POR_PULSO * proyecto.tempo.pulsosPorCompas) === 0);
    BANCOS.forEach((_, banco) => {
      const solos = $solos.get();
      // En modo canción pueden sonar varios clips del mismo grupo a la vez
      const notas = patronesEnPaso(
        config,
        banco,
        paso + inicioReproduccion,
        $solosPistas.get(),
      ).flatMap((sonando) => notasPorPaso(sonando.patron).get(sonando.paso) ?? []);
      for (const nota of notas) {
        const canal = nota.canal === null ? undefined : canales.get(nota.canal);
        if (nota.canal !== null && (canal === undefined || canal.silenciado)) continue;
        if (nota.canal === null && config.silenciados[banco]?.[nota.fila] === true) continue;
        if (
          solos.size > 0 &&
          !solos.has(nota.canal === null ? clavePad(banco, nota.fila) : claveCanal(nota.canal))
        )
          continue;
        if (recienGrabadas.delete(nota.id)) continue;
        // Probabilidad: en cada vuelta se decide si suena
        if (nota.probabilidad < 100 && Math.random() * 100 >= nota.probabilidad) continue;
        const desplazamiento = nota.inicio - Math.round(nota.inicio);
        const inicio = momento + desplazamiento * duracion;
        // Ratchet: la nota se reparte en golpes iguales (redobles, rolls de charles)
        const golpes = Math.max(1, nota.ratchet);
        const largoGolpe = (nota.duracion * duracion) / golpes;
        if (nota.canal !== null) {
          for (let golpe = 0; golpe < golpes; golpe += 1)
            tocarProgramado(
              nota.canal,
              notaMidi(nota.tono),
              nota.velocidad,
              inicio + golpe * largoGolpe,
              golpes > 1 ? largoGolpe * 0.9 : largoGolpe,
              { pan: nota.paneo, brillo: nota.brillo },
            );
          continue;
        }
        for (let golpe = 0; golpe < golpes; golpe += 1) {
          dispararProgramado(
            { banco, indice: nota.fila },
            nota.velocidad,
            inicio + golpe * largoGolpe,
            golpes > 1 ? largoGolpe * 0.9 : largoGolpe,
            { semitonos: nota.tono, pan: nota.paneo, brillo: nota.brillo },
          );
        }
      }
    });
  });
};

// --- Grabación en directo ---

/** Notas que se están grabando ahora (pad pulsado), por fuente: se alargan al soltar. */
const grabandoAhora = new Map<
  string,
  { banco: number; id: string; inicio: number; patron: string }
>();

/** Graba el golpe en el patrón de su grupo, con la cuantización elegida. */
const alGolpe = (
  fuente: string,
  lugar: Lugar,
  velocidad: number,
  momento: number,
  semitonos: number,
): void => {
  const config = configuracion();
  if (
    config === null ||
    !$grabando.get() ||
    !reloj.estaActivo() ||
    fuente.startsWith('secuenciador') ||
    fuente.startsWith('audicion')
  )
    return;
  const posicion = reloj.posicion(momento);
  // Lo que se toca durante la precuenta no se graba (salvo lo que cae justo al empezar)
  if (posicion < -0.5) return;
  const { paso, desplazamiento } = cuantizarPosicion(Math.max(0, posicion), config.cuantizacion);
  // En modo canción se graba en el patrón que suena en ese momento en el grupo
  const enCancion =
    config.modo === 'cancion'
      ? (patronesEnPaso(config, lugar.banco, paso + inicioReproduccion, $solosPistas.get())[0] ??
        null)
      : null;
  const patron = enCancion?.patron ?? asegurarPatron(lugar.banco);
  if (patron === null) return;
  const inicio = (enCancion?.paso ?? paso % patron.largo) + desplazamiento;
  const nota = limitarNota(
    crearNota({ fila: lugar.indice, inicio, duracion: 1, tono: semitonos, velocidad }),
  );
  cambiarPatron(patron.id, (p) => ({ ...p, notas: [...p.notas, nota].slice(0, NOTAS_MAXIMAS) }));
  const id = nota.id;
  grabandoAhora.set(fuente, { banco: lugar.banco, id, inicio: posicion, patron: patron.id });
  // Si cae en un paso que aún no ha sonado, ya ha sonado ahora: que no se repita en esta vuelta
  if (paso >= reloj.siguiente()) recienGrabadas.add(id);
};

/** Al soltar el pad, la nota grabada dura lo que se mantuvo pulsado. */
const alSoltar = (fuente: string, momento: number): void => {
  const grabada = grabandoAhora.get(fuente);
  if (grabada === undefined) return;
  grabandoAhora.delete(fuente);
  const duracion = reloj.posicion(momento) - grabada.inicio;
  if (duracion > DURACION_MINIMA)
    cambiarPatron(grabada.patron, (p) => ({
      ...p,
      notas: p.notas.map((nota) =>
        nota.id === grabada.id ? limitarNota({ ...nota, duracion }) : nota,
      ),
    }));
};

/** Graba en el patrón de su grupo la nota que se toca en directo en un instrumento. */
const alNotaInstrumento = (
  fuente: string,
  canal: CanalInstrumento,
  notaTocada: number,
  velocidad: number,
  momento: number,
): void => {
  const config = configuracion();
  if (
    config === null ||
    !$grabando.get() ||
    !reloj.estaActivo() ||
    fuente.startsWith('secuenciador') ||
    fuente.startsWith('audicion')
  )
    return;
  const posicion = reloj.posicion(momento);
  if (posicion < -0.5) return;
  const { paso, desplazamiento } = cuantizarPosicion(Math.max(0, posicion), config.cuantizacion);
  const enCancion =
    config.modo === 'cancion'
      ? (patronesEnPaso(config, canal.banco, paso + inicioReproduccion, $solosPistas.get())[0] ??
        null)
      : null;
  const patron = enCancion?.patron ?? asegurarPatron(canal.banco);
  if (patron === null) return;
  const inicio = (enCancion?.paso ?? paso % patron.largo) + desplazamiento;
  const nota = limitarNota(
    crearNota({
      ...datosDeFila(canal.id),
      inicio,
      duracion: 1,
      tono: notaTocada - NOTA_BASE_INSTRUMENTO,
      velocidad,
    }),
  );
  cambiarPatron(patron.id, (p) => ({ ...p, notas: [...p.notas, nota].slice(0, NOTAS_MAXIMAS) }));
  grabandoAhora.set(fuente, {
    banco: canal.banco,
    id: nota.id,
    inicio: posicion,
    patron: patron.id,
  });
  if (paso >= reloj.siguiente()) recienGrabadas.add(nota.id);
};

// --- Modo pasos y modo teclado ---

const interceptar = (fuente: string, lugar: Lugar, velocidad: number): boolean => {
  if (
    fuente.startsWith('secuenciador') ||
    fuente.startsWith('teclado-musical') ||
    fuente === 'editor'
  )
    return false;
  const elegido = $padElegido.get();
  if ($modoTeclado.get()) {
    // Con un instrumento elegido, los 16 pads son sus teclas (desde el Do central)
    const instrumento = $instrumentoElegido.get();
    if (
      instrumento !== null &&
      configuracion()?.canales.some((canal) => canal.id === instrumento)
    ) {
      const nota = NOTA_BASE_INSTRUMENTO + lugar.indice + $octavaTeclado.get() * 12;
      const interna = `teclado-musical:${fuente}`;
      tocarEnDirecto(interna, instrumento, nota, velocidad);
      tecladoPulsado.set(fuente, `${PREFIJO_INSTRUMENTO}${interna}`);
      return true;
    }
    // El pad pulsado es la tecla: el elegido suena en ese semitono
    const semitonos = lugar.indice + $octavaTeclado.get() * 12;
    pulsarPad(`teclado-musical:${fuente}`, elegido, velocidad, semitonos);
    tecladoPulsado.set(fuente, `teclado-musical:${fuente}`);
    return true;
  }
  if (!$modoPasos.get()) return false;
  const patron = asegurarPatron(elegido.banco);
  if (patron === null) return true;
  const paso = $paginaPasos.get() * 16 + lugar.indice;
  if (paso >= patron.largo) return true;
  const ocupada = notasEnCasilla(patron, elegido.indice, paso).length > 0;
  ponerCasilla(elegido.banco, elegido.indice, paso, !ocupada);
  return true;
};

/** En modo teclado, qué fuente interna suena por cada fuente real (para soltarla). */
const tecladoPulsado = new Map<string, string>();
/** Marca las fuentes internas que tocan un instrumento (y no un pad). */
const PREFIJO_INSTRUMENTO = 'instrumento:';

export const alternarModoPasos = (): void => {
  $modoPasos.set(!$modoPasos.get());
  if ($modoPasos.get()) {
    $modoTeclado.set(false);
    const { banco, indice } = $padElegido.get();
    mostrarMensaje(`Modo pasos: los pads ponen y quitan pasos de ${nombrePad(banco, indice)}`);
  }
};

export const alternarModoTeclado = (): void => {
  $modoTeclado.set(!$modoTeclado.get());
  if ($modoTeclado.get()) {
    $modoPasos.set(false);
    const { banco, indice } = $padElegido.get();
    mostrarMensaje(`Modo teclado: los 16 pads tocan ${nombrePad(banco, indice)} en semitonos`);
  }
};

export const cambiarOctavaTeclado = (cambio: number): void =>
  $octavaTeclado.set(
    Math.min(
      OCTAVAS_TECLADO.maximo,
      Math.max(OCTAVAS_TECLADO.minimo, $octavaTeclado.get() + cambio),
    ),
  );

// --- Kit ---

/** Pone el kit sintetizado en los 16 pads del grupo (se puede deshacer). */
export const cargarKit = (banco: number): void => {
  cambiarPads((pads) => ({
    ...pads,
    bancos: pads.bancos.map((lista, b) => (b !== banco ? lista : padsConKit(lista))),
  }));
  mostrarMensaje(`Kit 808/909 en el banco ${BANCOS[banco] ?? ''}`);
};

// --- Herramientas de patrón (Channel Rack) ---

/** Mueve las notas de una fila (o de todo el patrón) un paso, dando la vuelta, como en FL. */
export const desplazarPatron = (banco: number, pasos: number, fila: Fila | null): void => {
  const patron = asegurarPatron(banco);
  if (patron !== null)
    cambiarNotas(banco, (notas) => desplazarNotas(notas, patron.largo, pasos, fila));
};

/** Dobla el largo del patrón copiando lo que hay detrás (16 → 32 → 64). */
export const duplicarPatron = (banco: number): void => {
  const patron = asegurarPatron(banco);
  if (patron === null) return;
  const largo = LARGOS_PATRON.find((l) => l === patron.largo * 2);
  if (largo === undefined) {
    mostrarMensaje(`${patron.nombre} ya tiene el largo máximo (${PASOS_MAXIMOS} pasos)`);
    return;
  }
  cambiarPatron(patron.id, (p) => ({
    ...p,
    largo,
    notas: duplicarNotas(p.notas, p.largo).slice(0, NOTAS_MAXIMAS),
  }));
  mostrarMensaje(`${patron.nombre} duplicado: ${largo} pasos`);
};

/** Fila copiada (notas de un pad), para pegarla en otro pad o en otro patrón. */
let filaCopiada: Nota[] | null = null;
export const $hayFilaCopiada = atom(false);

/** Nombre de una fila: «A3» o el del canal de instrumento. */
export const nombreFila = (banco: number, fila: Fila): string =>
  typeof fila === 'string'
    ? (configuracion()?.canales.find((canal) => canal.id === fila)?.nombre ?? 'Instrumento')
    : nombrePad(banco, fila);

export const copiarFila = (banco: number, fila: Fila): void => {
  const config = configuracion();
  const patron = config === null ? undefined : patronActivo(config, banco);
  filaCopiada = (patron?.notas ?? []).filter((nota) => esDeFila(nota, fila));
  $hayFilaCopiada.set(true);
  mostrarMensaje(`Copiados los pasos de ${nombreFila(banco, fila)} (${filaCopiada.length} notas)`);
};

/** Pega la fila copiada en esta (lo que había en la fila se sustituye). */
export const pegarFila = (banco: number, fila: Fila): void => {
  const copiadas = filaCopiada;
  if (copiadas === null) return;
  cambiarNotas(banco, (notas) => [
    ...notas.filter((nota) => !esDeFila(nota, fila)),
    ...copiadas.map((nota) => limitarNota({ ...nota, id: crearId(), ...datosDeFila(fila) })),
  ]);
};

export const vaciarFila = (banco: number, fila: Fila): void =>
  cambiarNotas(banco, (notas) => notas.filter((nota) => !esDeFila(nota, fila)));

/** Copia las notas de la fila y la deja vacía, para pegarlas en otra (como cortar). */
export const cortarFila = (banco: number, fila: Fila): void => {
  copiarFila(banco, fila);
  vaciarFila(banco, fila);
  mostrarMensaje(`Cortadas las notas de ${nombreFila(banco, fila)}: pégalas en otra fila`);
};

/** Quita el sonido del pad y sus notas de todos los patrones del grupo. */
export const eliminarPadYNotas = (banco: number, indice: number): void => {
  const nombre = nombrePad(banco, indice);
  vaciarPad({ banco, indice });
  cambiarSecuenciador((config) => ({
    ...config,
    patrones: config.patrones.map((patron) =>
      patron.banco === banco && patron.notas.some((nota) => esDeFila(nota, indice))
        ? { ...patron, notas: patron.notas.filter((nota) => !esDeFila(nota, indice)) }
        : patron,
    ),
  }));
  mostrarMensaje(`${nombre} vacío y sin notas`);
};

/** Un golpe cada `cada` pasos en la fila (sustituye lo que había), como «Fill each» de FL. */
export const rellenarFila = (banco: number, fila: Fila, cada: number): void => {
  const patron = asegurarPatron(banco);
  if (patron === null) return;
  const nuevas = rellenarCada(fila, patron.largo, cada).map((dato) => limitarNota(crearNota(dato)));
  cambiarNotas(banco, (notas) => [...notas.filter((nota) => !esDeFila(nota, fila)), ...nuevas]);
};

/** Pequeñas variaciones de tiempo y de velocidad en una fila o en todo el patrón. */
export const humanizarPatron = (
  banco: number,
  fila: Fila | null,
  opciones: OpcionesHumanizar,
): void => {
  if (asegurarPatron(banco) === null) return;
  cambiarNotas(banco, (notas) =>
    humanizarNotas(notas, (nota) => fila === null || esDeFila(nota, fila), opciones).map(
      limitarNota,
    ),
  );
  mostrarMensaje(fila === null ? 'Patrón humanizado' : `${nombreFila(banco, fila)} humanizado`);
};

/**
 * Batería aleatoria con sentido: cada pad hace su papel según su nombre (bombo, caja,
 * charles…). En una fila o en todos los pads con sonido del grupo. Sustituye lo que había.
 */
export const bateriaAleatoriaPatron = (
  banco: number,
  fila: number | null,
  densidad: number,
  semilla: number = generarSemilla(),
): void => {
  const proyecto = $proyecto.get();
  const patron = asegurarPatron(banco);
  if (proyecto === null || patron === null) return;
  const pads = proyecto.pads.bancos[banco] ?? [];
  const filas =
    fila === null ? pads.flatMap((pad, indice) => (pad.muestra === null ? [] : [indice])) : [fila];
  if (filas.length === 0) {
    mostrarMensaje('No hay pads con sonido en este grupo');
    return;
  }
  const nuevas = filas.flatMap((f) =>
    bateriaAleatoria(
      f,
      rolDePad(pads[f]?.muestra?.nombre ?? ''),
      patron.largo,
      densidad,
      semilla + f * 7919,
    ).map((dato) => limitarNota(crearNota(dato))),
  );
  const cambiadas = new Set(filas);
  cambiarNotas(banco, (notas) => [
    ...notas.filter((nota) => nota.canal !== null || !cambiadas.has(nota.fila)),
    ...nuevas,
  ]);
};

/** Patrón anterior o siguiente del grupo (MPD). */
export const patronVecino = (banco: number, direccion: 1 | -1): void => {
  const config = configuracion();
  if (config === null) return;
  const lista = config.patrones.filter((patron) => patron.banco === banco);
  if (lista.length === 0) return;
  const actual = lista.findIndex((patron) => patron.id === config.activos[banco]);
  const siguiente = lista[(actual + direccion + lista.length) % lista.length];
  if (siguiente === undefined) return;
  elegirPatron(banco, siguiente.id);
  mostrarMensaje(`Grupo ${BANCOS[banco] ?? ''}: patrón ${siguiente.nombre}`);
};

// --- Playlist (como la de FL Studio) ---

/** Paso de la canción desde el que arranca el Play en modo canción (marcador de la regla). */
export const $inicioCancion = atom(0);
/** Paso de la canción que sumar al del reloj (el inicio elegido al dar al Play). */
let inicioReproduccion = 0;

const modoActual = (): ModoSecuenciador => configuracion()?.modo ?? 'patron';

/** Posición en la canción (en pasos, con decimales), o null si está parado. */
export const posicionCancion = (): number | null => {
  const posicion = posicionSonando();
  return posicion === null ? null : posicion + inicioReproduccion;
};

export const cambiarModo = (modo: ModoSecuenciador): void => {
  const config = configuracion();
  if (config === null || config.modo === modo) return;
  if (modo === 'cancion' && config.clips.length === 0)
    mostrarMensaje('La playlist está vacía: pinta patrones en ella para que suene algo');
  cambiarSecuenciador((actual) => ({ ...actual, modo }));
};

export const alternarModo = (): void => {
  cambiarModo(modoActual() === 'cancion' ? 'patron' : 'cancion');
  mostrarMensaje(modoActual() === 'cancion' ? 'Modo canción' : 'Modo patrón');
};

const limitarClip = (clip: Clip): Clip => {
  const largo = Math.round(Math.min(PASOS_PLAYLIST, Math.max(1, clip.largo)));
  return {
    ...clip,
    pista: Math.round(Math.min(PISTAS_PLAYLIST - 1, Math.max(0, clip.pista))),
    inicio: Math.round(Math.min(PASOS_PLAYLIST - largo, Math.max(0, clip.inicio))),
    largo,
  };
};

/** Pone un clip del patrón (con el largo del patrón) y devuelve su id. */
export const anadirClip = (patron: string, pista: number, inicio: number): string | null => {
  const config = configuracion();
  const datos = config?.patrones.find((p) => p.id === patron);
  if (config === null || datos === undefined) return null;
  if (config.clips.length >= CLIPS_MAXIMOS) {
    mostrarMensaje(`Como mucho ${CLIPS_MAXIMOS} clips en la playlist`);
    return null;
  }
  const clip = limitarClip({
    id: crearId(),
    patron,
    pista,
    inicio,
    largo: datos.largo,
    desfase: 0,
    silenciado: false,
  });
  cambiarSecuenciador((actual) => ({ ...actual, clips: [...actual.clips, clip] }));
  return clip.id;
};

/** Copia un clip en otro sitio (⇧ + arrastrar) y devuelve el id de la copia. */
export const copiarClip = (id: string, pista: number, inicio: number): string | null => {
  const config = configuracion();
  const origen = config?.clips.find((c) => c.id === id);
  if (config === null || origen === undefined || config.clips.length >= CLIPS_MAXIMOS) return null;
  const copia = limitarClip({ ...origen, id: crearId(), pista, inicio });
  cambiarSecuenciador((actual) => ({ ...actual, clips: [...actual.clips, copia] }));
  return copia.id;
};

export const cambiarClip = (id: string, cambio: Partial<Omit<Clip, 'id' | 'patron'>>): void =>
  cambiarSecuenciador((config) => ({
    ...config,
    clips: config.clips.map((clip) =>
      clip.id === id ? limitarClip({ ...clip, ...cambio }) : clip,
    ),
  }));

export const borrarClips = (ids: ReadonlySet<string>): void => {
  if (ids.size === 0) return;
  cambiarSecuenciador((config) => ({
    ...config,
    clips: config.clips.filter((clip) => !ids.has(clip.id)),
  }));
};

/** Cambia varios clips de una vez (mover una selección): un solo paso de deshacer. */
export const cambiarClips = (
  cambios: ReadonlyMap<string, Partial<Omit<Clip, 'id' | 'patron'>>>,
): void =>
  cambiarSecuenciador((config) => ({
    ...config,
    clips: config.clips.map((clip) => {
      const cambio = cambios.get(clip.id);
      return cambio === undefined ? clip : limitarClip({ ...clip, ...cambio });
    }),
  }));

/** Corta el clip en `paso`: la segunda mitad sigue el patrón donde se quedó. Devuelve su id. */
export const cortarClip = (id: string, paso: number): string | null => {
  const clip = configuracion()?.clips.find((c) => c.id === id);
  if (clip === undefined || paso <= clip.inicio || paso >= clip.inicio + clip.largo) return null;
  const patron = configuracion()?.patrones.find((p) => p.id === clip.patron);
  const corte = paso - clip.inicio;
  const segunda = limitarClip({
    ...clip,
    id: crearId(),
    inicio: paso,
    largo: clip.largo - corte,
    desfase: (clip.desfase + corte) % (patron?.largo ?? 16),
  });
  cambiarSecuenciador((config) => ({
    ...config,
    clips: [...config.clips.map((c) => (c.id === id ? { ...c, largo: corte } : c)), segunda].slice(
      0,
      CLIPS_MAXIMOS,
    ),
  }));
  return segunda.id;
};

/** Silencia o activa los clips (si alguno suena, se silencian todos). */
export const alternarSilencioClips = (ids: ReadonlySet<string>): void => {
  const config = configuracion();
  if (config === null || ids.size === 0) return;
  const silenciar = config.clips.some((clip) => ids.has(clip.id) && !clip.silenciado);
  cambiarSecuenciador((actual) => ({
    ...actual,
    clips: actual.clips.map((clip) =>
      ids.has(clip.id) ? { ...clip, silenciado: silenciar } : clip,
    ),
  }));
};

/** Clips copiados (⌘C), relativos al primero, para pegarlos en otro sitio. */
let clipsCopiados: Omit<Clip, 'id'>[] = [];
export const $hayClipsCopiados = atom(false);

export const copiarClips = (ids: ReadonlySet<string>): void => {
  const elegidos = (configuracion()?.clips ?? []).filter((clip) => ids.has(clip.id));
  if (elegidos.length === 0) return;
  const desde = Math.min(...elegidos.map((clip) => clip.inicio));
  clipsCopiados = elegidos.map(({ id: _id, ...clip }) => ({
    ...clip,
    inicio: clip.inicio - desde,
  }));
  $hayClipsCopiados.set(true);
  mostrarMensaje(`${elegidos.length} ${elegidos.length === 1 ? 'clip copiado' : 'clips copiados'}`);
};

const ponerClips = (datos: readonly Omit<Clip, 'id'>[], desplazamiento: number): string[] => {
  const config = configuracion();
  if (config === null) return [];
  const ids = new Set(config.patrones.map((p) => p.id));
  const nuevos = datos
    .filter((dato) => ids.has(dato.patron))
    .map((dato) => limitarClip({ ...dato, id: crearId(), inicio: dato.inicio + desplazamiento }))
    .slice(0, Math.max(0, CLIPS_MAXIMOS - config.clips.length));
  if (nuevos.length === 0) return [];
  cambiarSecuenciador((actual) => ({ ...actual, clips: [...actual.clips, ...nuevos] }));
  return nuevos.map((clip) => clip.id);
};

/** Pega lo copiado a partir de `paso` (el marcador de la regla). Devuelve los ids. */
export const pegarClips = (paso: number): string[] => ponerClips(clipsCopiados, paso);

/** Copia los clips justo detrás de sí mismos (⌘D). Devuelve los ids de las copias. */
export const duplicarClips = (ids: ReadonlySet<string>): string[] => {
  const elegidos = (configuracion()?.clips ?? []).filter((clip) => ids.has(clip.id));
  if (elegidos.length === 0) return [];
  const desde = Math.min(...elegidos.map((clip) => clip.inicio));
  const hasta = Math.max(...elegidos.map((clip) => clip.inicio + clip.largo));
  return ponerClips(elegidos, hasta - desde);
};

/**
 * Hacer único (como en FL): el clip pasa a usar una copia de su patrón, para cambiarlo
 * sin tocar los demás clips de ese patrón.
 */
export const hacerUnico = (id: string): void => {
  const config = configuracion();
  const clip = config?.clips.find((c) => c.id === id);
  const origen = config?.patrones.find((p) => p.id === clip?.patron);
  if (config === null || clip === undefined || origen === undefined) return;
  const copia: Patron = {
    ...origen,
    id: crearId(),
    nombre: siguienteNombrePatron(config, origen.banco),
    notas: origen.notas.map((nota) => ({ ...nota, id: crearId() })),
  };
  cambiarSecuenciador((actual) => ({
    ...actual,
    patrones: [...actual.patrones, copia],
    clips: actual.clips.map((c) => (c.id === id ? { ...c, patron: copia.id } : c)),
    activos: actual.activos.map((activo, banco) => (banco === origen.banco ? copia.id : activo)),
  }));
  $bancoVisible.set(origen.banco);
  mostrarMensaje(`El clip ahora usa ${copia.nombre}, una copia de ${origen.nombre}`);
};

// --- Pistas de la playlist ---

/** Pistas con solo (como el solo de los pads, no se guarda en el proyecto). */
export const $solosPistas = atom<ReadonlySet<number>>(new Set());

export const alternarSoloPista = (pista: number, exclusivo = true): void => {
  const actual = $solosPistas.get();
  if (actual.has(pista)) {
    const nuevos = new Set(actual);
    nuevos.delete(pista);
    $solosPistas.set(exclusivo ? new Set() : nuevos);
  } else $solosPistas.set(exclusivo ? new Set([pista]) : new Set([...actual, pista]));
};

export const alternarSilencioPista = (pista: number): void =>
  cambiarSecuenciador((config) => ({
    ...config,
    pistas: config.pistas.map((p, i) => (i === pista ? { ...p, silenciada: !p.silenciada } : p)),
  }));

export const renombrarPista = (pista: number, nombre: string): void => {
  const limpio = nombre.trim().slice(0, 30);
  if (limpio === '') return;
  cambiarSecuenciador((config) => ({
    ...config,
    pistas: config.pistas.map((p, i) => (i === pista ? { ...p, nombre: limpio } : p)),
  }));
};

export const vaciarPlaylist = (): void => {
  cambiarSecuenciador((config) => ({ ...config, clips: [] }));
  $inicioCancion.set(0);
};

/** El Play en modo canción arrancará en este paso. */
export const empezarCancionEn = (paso: number): void =>
  $inicioCancion.set(Math.max(0, Math.round(paso)));

/** Elige un patrón desde la playlist: pasa a ser el activo de su grupo y se ve en el rack. */
export const abrirPatron = (id: string): void => {
  const patron = configuracion()?.patrones.find((p) => p.id === id);
  if (patron === undefined) return;
  elegirPatron(patron.banco, id);
  $bancoVisible.set(patron.banco);
};

// --- Exportar ---

export const $exportando = atom(false);
let temporizadorExportar: ReturnType<typeof setTimeout> | null = null;
/** Mientras suena la música que se exporta (antes de la cola). */
let exportandoMusica = false;
/** Segundos que se sigue grabando al terminar, para las colas de la reverb y el delay. */
const COLA_EXPORTAR = 2.5;

/**
 * Exporta lo que suena (la canción en modo canción, o una vuelta de los patrones activos
 * en modo patrón) grabando la salida del máster en tiempo real, con los efectos. El audio
 * queda en el panel «Resamplear»: descargar WAV, mandarlo al sampler o al editor.
 */
export const exportarAudio = async (): Promise<void> => {
  const proyecto = $proyecto.get();
  if (proyecto === null || $exportando.get()) return;
  const config = proyecto.secuenciador;
  const enCancion = config.modo === 'cancion';
  const pasos = enCancion
    ? largoCancion(config) - $inicioCancion.get()
    : Math.max(
        0,
        ...BANCOS.map((_, banco) => {
          const patron = patronActivo(config, banco);
          return patron === undefined || patron.notas.length === 0 ? 0 : patron.largo;
        }),
      );
  if (pasos <= 0) {
    mostrarMensaje(enCancion ? 'La playlist está vacía' : 'Los patrones activos están vacíos');
    return;
  }
  const estado = $resampleo.get().tipo;
  if (estado === 'grabando' || estado === 'armado') {
    mostrarMensaje('Ya se está grabando un resampleo');
    return;
  }
  if ($transporteEnMarcha.get()) transporteStop();
  $grabando.set(false);
  const alTocar = $resampleoAlTocar.get();
  $resampleoAlTocar.set(false);
  await grabarResampleo();
  $resampleoAlTocar.set(alTocar);
  if ($resampleo.get().tipo !== 'grabando') return;
  $exportando.set(true);
  iniciar(false);
  const segundos = (pasos * 60) / bpmDe(proyecto) / PASOS_POR_PULSO;
  mostrarMensaje(`Exportando ${Math.ceil(segundos)} s en tiempo real…`);
  exportandoMusica = true;
  temporizadorExportar = setTimeout(() => transporteStop(), (segundos + 0.15) * 1000);
};

/** Fin de la música: se sigue grabando la cola de los efectos y se para. */
const terminarExportar = (): void => {
  exportandoMusica = false;
  if (temporizadorExportar !== null) clearTimeout(temporizadorExportar);
  temporizadorExportar = setTimeout(() => {
    temporizadorExportar = null;
    pararResampleo();
    $exportando.set(false);
    mostrarMensaje('Exportado: lo tienes en el panel «Resamplear»');
  }, COLA_EXPORTAR * 1000);
};

export const cancelarExportar = (): void => {
  if (temporizadorExportar !== null) clearTimeout(temporizadorExportar);
  temporizadorExportar = null;
  exportandoMusica = false;
  if (!$exportando.get()) return;
  $exportando.set(false);
  if ($transporteEnMarcha.get()) transporteStop();
  pararResampleo();
};

// --- Arranque ---

let arrancado = false;

export const arrancarSecuenciador = (): void => {
  if (arrancado) return;
  arrancado = true;
  registrarProgramador(programar);
  escucharTransporte(alTransporte);
  escucharGolpes(alGolpe);
  escucharSueltas((fuente, momento) => {
    // En modo teclado, al soltar la tecla se suelta la nota que estaba sonando
    const interna = tecladoPulsado.get(fuente);
    if (interna !== undefined) {
      tecladoPulsado.delete(fuente);
      if (interna.startsWith(PREFIJO_INSTRUMENTO))
        soltarEnDirecto(interna.slice(PREFIJO_INSTRUMENTO.length));
      else soltarPad(interna);
    }
    alSoltar(fuente, momento);
  });
  interceptarPads(interceptar);
  arrancarInstrumentos();
  escucharNotasInstrumento(alNotaInstrumento);
  escucharSueltasInstrumento(alSoltar);
  $proyecto.subscribe(alCambiarProyecto);
  // Cada pasada de grabación se deshace de una vez
  $grabando.subscribe((grabando) => agruparHistorial(grabando));
  // Los botones de la MPD: Play, Stop y Rec manejan el secuenciador
  registrarBotones({
    play: pulsarPlay,
    grabar: pulsarGrabar,
    acciones: {
      cuantizar: () => cuantizarPatron($padElegido.get().banco),
      metronomo: () => {
        $metronomo.set(!$metronomo.get());
        mostrarMensaje(`Metrónomo: ${$metronomo.get() ? 'sí' : 'no'}`);
      },
      precuenta: () => {
        $precuenta.set(!$precuenta.get());
        mostrarMensaje(`Precuenta: ${$precuenta.get() ? 'sí' : 'no'}`);
      },
      modoPasos: alternarModoPasos,
      modoTeclado: alternarModoTeclado,
      patronAnterior: () => patronVecino($padElegido.get().banco, -1),
      patronSiguiente: () => patronVecino($padElegido.get().banco, 1),
      nuevoPatron: () => {
        nuevoPatron($padElegido.get().banco);
        mostrarMensaje('Patrón nuevo');
      },
      clonarPatron: () => clonarPatron($padElegido.get().banco),
      duplicarPatron: () => duplicarPatron($padElegido.get().banco),
      modoCancion: alternarModo,
      exportar: () => void exportarAudio(),
    },
  });
};
