import { atom } from 'nanostores';
import { obtenerContexto } from '@/lib/audio/motor';
import { BANCOS, RECORTE_COMPLETO, nombrePad } from '@/lib/pads/formato';
import {
  BPM_SECUENCIADOR,
  DURACION_MINIMA,
  NOTAS_MAXIMAS,
  PASOS_MAXIMOS,
  PASOS_POR_PULSO,
  SWING_SECUENCIADOR,
  TONO_NOTA,
  VELOCIDAD_POR_DEFECTO,
  crearId,
  crearNota,
  crearPatron,
  cuantizarPosicion,
  notasEnCasilla,
  notasPorPaso,
  patronActivo,
  siguienteNombrePatron,
  limitarParametro,
  type ConfiguracionSecuenciador,
  type Cuantizacion,
  type DatosNota,
  type IdParametroNota,
  type LargoPatron,
  type Nota,
  type Patron,
} from '@/lib/secuenciador/formato';
import { PREFIJO_KIT, SONIDOS_KIT, duracionKit } from '@/lib/secuenciador/kit';
import { crearReloj } from '@/lib/secuenciador/reloj';
import { clavePad } from '@/lib/pads/motorPads';
import type { Proyecto } from '@/lib/proyecto/formato';
import { mostrarMensaje } from '@/stores/interfaz';
import {
  $padElegido,
  $transporteEnMarcha,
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
  type Lugar,
} from '@/stores/pads';
import { $proyecto, cambiarPads, cambiarSecuenciador } from '@/stores/sampler';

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

const limitarNota = (nota: Nota): Nota => ({
  ...nota,
  inicio: Math.min(PASOS_MAXIMOS - DURACION_MINIMA, Math.max(-0.5, nota.inicio)),
  duracion: Math.min(PASOS_MAXIMOS, Math.max(DURACION_MINIMA, nota.duracion)),
  tono: Math.round(Math.min(TONO_NOTA.maximo, Math.max(TONO_NOTA.minimo, nota.tono))),
  velocidad: limitarParametro('velocidad', nota.velocidad),
  probabilidad: limitarParametro('probabilidad', nota.probabilidad),
  ratchet: limitarParametro('ratchet', nota.ratchet),
  paneo: limitarParametro('paneo', nota.paneo),
  brillo: limitarParametro('brillo', nota.brillo),
});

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
export const ponerCasilla = (banco: number, fila: number, paso: number, poner: boolean): void => {
  const patron = asegurarPatron(banco);
  if (patron === null || paso < 0 || paso >= PASOS_MAXIMOS) return;
  const enCasilla = notasEnCasilla(patron, fila, paso);
  if (poner && enCasilla.length > 0) return;
  if (!poner && enCasilla.length === 0) return;
  if (poner)
    anadirNota(banco, {
      fila,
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
  fila: number,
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

/** Solo de un pad; con `exclusivo`, quita los demás solos (clic normal en FL). */
export const alternarSolo = (banco: number, fila: number, exclusivo = false): void => {
  const clave = clavePad(banco, fila);
  const actual = $solos.get();
  if (actual.has(clave)) {
    const nuevos = new Set(actual);
    nuevos.delete(clave);
    $solos.set(exclusivo ? new Set() : nuevos);
  } else {
    $solos.set(exclusivo ? new Set([clave]) : new Set([...actual, clave]));
  }
};

export const alternarSilencio = (banco: number, fila: number): void =>
  cambiarSecuenciador((config) => ({
    ...config,
    silenciados: config.silenciados.map((lista, b) =>
      b !== banco ? lista : lista.map((silenciado, f) => (f === fila ? !silenciado : silenciado)),
    ),
  }));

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
    const clave = `${movida.fila}|${movida.tono}|${movida.inicio.toFixed(3)}`;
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
  if (conPrecuenta) transportePlay(segundosCompas());
  else transportePlay();
};

/** Play/Stop de la pantalla y de Espacio. También manda el reloj MIDI a la MPD. */
export const alternarPlay = (): void => {
  if ($transporteEnMarcha.get()) transporteStop();
  else iniciar(false);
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
  // Más anticipación para las notas que caen antes de su paso (fuera de la rejilla)
  reloj.programar(ahora, anticipacion + reloj.duracionPaso() / 2, (paso, momento, duracion) => {
    if ($metronomo.get() && paso % PASOS_POR_PULSO === 0)
      clic(momento, paso % (PASOS_POR_PULSO * proyecto.tempo.pulsosPorCompas) === 0);
    BANCOS.forEach((_, banco) => {
      const patron = patronActivo(config, banco);
      if (patron === undefined) return;
      const notas = notasPorPaso(patron).get(paso % patron.largo);
      if (notas === undefined) return;
      const solos = $solos.get();
      for (const nota of notas) {
        if (config.silenciados[banco]?.[nota.fila] === true) continue;
        if (solos.size > 0 && !solos.has(clavePad(banco, nota.fila))) continue;
        if (recienGrabadas.delete(nota.id)) continue;
        // Probabilidad: en cada vuelta se decide si suena
        if (nota.probabilidad < 100 && Math.random() * 100 >= nota.probabilidad) continue;
        const desplazamiento = nota.inicio - Math.round(nota.inicio);
        const inicio = momento + desplazamiento * duracion;
        // Ratchet: la nota se reparte en golpes iguales (redobles, rolls de charles)
        const golpes = Math.max(1, nota.ratchet);
        const largoGolpe = (nota.duracion * duracion) / golpes;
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
const grabandoAhora = new Map<string, { banco: number; id: string; inicio: number }>();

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
    fuente.startsWith('secuenciador')
  )
    return;
  const posicion = reloj.posicion(momento);
  // Lo que se toca durante la precuenta no se graba (salvo lo que cae justo al empezar)
  if (posicion < -0.5) return;
  const patron = asegurarPatron(lugar.banco);
  if (patron === null) return;
  const { paso, desplazamiento } = cuantizarPosicion(Math.max(0, posicion), config.cuantizacion);
  const inicio = (paso % patron.largo) + desplazamiento;
  const id = anadirNota(lugar.banco, {
    fila: lugar.indice,
    inicio,
    duracion: 1,
    tono: semitonos,
    velocidad,
  });
  grabandoAhora.set(fuente, { banco: lugar.banco, id, inicio: posicion });
  // Si cae en un paso que aún no ha sonado, ya ha sonado ahora: que no se repita en esta vuelta
  if (paso >= reloj.siguiente()) recienGrabadas.add(id);
};

/** Al soltar el pad, la nota grabada dura lo que se mantuvo pulsado. */
const alSoltar = (fuente: string, momento: number): void => {
  const grabada = grabandoAhora.get(fuente);
  if (grabada === undefined) return;
  grabandoAhora.delete(fuente);
  const duracion = reloj.posicion(momento) - grabada.inicio;
  if (duracion > DURACION_MINIMA) cambiarNota(grabada.banco, grabada.id, { duracion });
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
    bancos: pads.bancos.map((lista, b) =>
      b !== banco
        ? lista
        : lista.map((pad, indice) => {
            const sonido = SONIDOS_KIT[indice];
            if (sonido === undefined) return pad;
            return {
              ...pad,
              recorte: RECORTE_COMPLETO,
              // Los charles se cortan entre sí, como en una caja de ritmos
              grupo: sonido.id === 'charlesCerrado' || sonido.id === 'charlesAbierto' ? 8 : 0,
              muestra: {
                corte: '',
                audio: `${PREFIJO_KIT}${sonido.id}`,
                inicio: 0,
                fin: duracionKit(sonido.id),
                nombre: sonido.nombre,
              },
            };
          }),
    ),
  }));
  mostrarMensaje(`Kit 808/909 en el banco ${BANCOS[banco] ?? ''}`);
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
      soltarPad(interna);
    }
    alSoltar(fuente, momento);
  });
  interceptarPads(interceptar);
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
    },
  });
};
