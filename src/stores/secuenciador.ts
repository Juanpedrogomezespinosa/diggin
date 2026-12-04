import { atom } from 'nanostores';
import { obtenerContexto } from '@/lib/audio/motor';
import { BANCOS, RECORTE_COMPLETO, nombrePad } from '@/lib/pads/formato';
import {
  BPM_SECUENCIADOR,
  PASOS_MAXIMOS,
  PASOS_POR_PULSO,
  SWING_SECUENCIADOR,
  VELOCIDAD_POR_DEFECTO,
  crearFilas,
  crearIdPatron,
  crearPatron,
  cuantizarPosicion,
  patronActivo,
  siguienteNombrePatron,
  type ConfiguracionSecuenciador,
  type Cuantizacion,
  type LargoPatron,
  type Patron,
} from '@/lib/secuenciador/formato';
import { PREFIJO_KIT, SONIDOS_KIT, duracionKit } from '@/lib/secuenciador/kit';
import { crearReloj } from '@/lib/secuenciador/reloj';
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
  escucharTransporte,
  interceptarPads,
  registrarBotones,
  registrarProgramador,
  transportePlay,
  transporteStop,
  type Lugar,
} from '@/stores/pads';
import { $proyecto, cambiarPads, cambiarSecuenciador } from '@/stores/sampler';

// Estado de /secuenciador. Los patrones se guardan en el proyecto (`proyecto.secuenciador`);
// aquí está el transporte, la grabación y el modo pasos. Suena por el motor de los pads,
// así que lleva sus efectos, envolventes y grupos de corte.

export const $sonando = atom(false);
export const $grabando = atom(false);
export const $metronomo = atom(false);
/** Modo pasos (como el Step Mode de Maschine): los pads ponen y quitan pasos del pad elegido. */
export const $modoPasos = atom(false);
/** Página de 16 pasos que editan los pads en modo pasos (en patrones de 32 o 64). */
export const $paginaPasos = atom(0);
/** Un compás de metrónomo antes de empezar a grabar con el transporte parado. */
export const $precuenta = atom(true);

const reloj = crearReloj(90, 0.5);

const configuracion = (): ConfiguracionSecuenciador | null => $proyecto.get()?.secuenciador ?? null;

/** Paso que está sonando ahora (contando desde el Play), o null si está parado. */
export const pasoSonando = (): number | null =>
  reloj.estaActivo() ? Math.max(0, Math.floor(reloj.posicion(ahoraAudio()))) : null;

// --- Patrones ---

const cambiarPatron = (id: string, cambio: (patron: Patron) => Patron): void =>
  cambiarSecuenciador((actual) => ({
    ...actual,
    patrones: actual.patrones.map((patron) => (patron.id === id ? cambio(patron) : patron)),
  }));

/** Patrón activo del grupo; si no tiene, crea uno. */
export const asegurarPatron = (banco: number): Patron | null => {
  const actual = configuracion();
  if (actual === null) return null;
  const existente = patronActivo(actual, banco);
  if (existente !== undefined) return existente;
  const nuevo = crearPatron(banco, siguienteNombrePatron(actual, banco));
  cambiarSecuenciador((config) => ({
    ...config,
    patrones: [...config.patrones, nuevo],
    activos: config.activos.map((id, b) => (b === banco ? nuevo.id : id)),
  }));
  return nuevo;
};

export const nuevoPatron = (banco: number): void => {
  const actual = configuracion();
  if (actual === null) return;
  const nuevo = crearPatron(banco, siguienteNombrePatron(actual, banco));
  cambiarSecuenciador((config) => ({
    ...config,
    patrones: [...config.patrones, nuevo],
    activos: config.activos.map((id, b) => (b === banco ? nuevo.id : id)),
  }));
};

export const clonarPatron = (banco: number): void => {
  const actual = configuracion();
  const origen = actual === null ? undefined : patronActivo(actual, banco);
  if (actual === null || origen === undefined) return;
  const copia: Patron = {
    ...origen,
    id: crearIdPatron(),
    nombre: siguienteNombrePatron(actual, banco),
    pasos: origen.pasos.map((fila) => [...fila]),
    desplazamientos: origen.desplazamientos.map((fila) => [...fila]),
  };
  cambiarSecuenciador((config) => ({
    ...config,
    patrones: [...config.patrones, copia],
    activos: config.activos.map((id, b) => (b === banco ? copia.id : id)),
  }));
  mostrarMensaje(`${origen.nombre} clonado en ${copia.nombre}`);
};

export const vaciarPatron = (banco: number): void => {
  const actual = configuracion();
  const patron = actual === null ? undefined : patronActivo(actual, banco);
  if (patron !== undefined)
    cambiarPatron(patron.id, (p) => ({ ...p, pasos: crearFilas(), desplazamientos: crearFilas() }));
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

const cambiarCelda = (filas: number[][], fila: number, paso: number, valor: number): number[][] =>
  filas.map((pasos, f) =>
    f !== fila ? pasos : pasos.map((actual, i) => (i === paso ? valor : actual)),
  );

/**
 * Pone una nota en un paso con su velocidad (0 = quitar) y su desplazamiento dentro del
 * paso. Al poner o quitar a mano, el desplazamiento vuelve a 0.
 */
export const ponerPaso = (
  banco: number,
  fila: number,
  paso: number,
  velocidad: number,
  desplazamiento = 0,
): void => {
  const patron = asegurarPatron(banco);
  if (patron === null || paso < 0 || paso >= PASOS_MAXIMOS) return;
  const valor = Math.round(Math.min(127, Math.max(0, velocidad)));
  cambiarPatron(patron.id, (p) => ({
    ...p,
    pasos: cambiarCelda(p.pasos, fila, paso, valor),
    desplazamientos: cambiarCelda(p.desplazamientos, fila, paso, valor > 0 ? desplazamiento : 0),
  }));
};

/** Cambia solo la velocidad de una nota que ya está, sin moverla. */
export const cambiarVelocidad = (
  banco: number,
  fila: number,
  paso: number,
  velocidad: number,
): void => {
  const patron = asegurarPatron(banco);
  if (patron === null || (patron.pasos[fila]?.[paso] ?? 0) <= 0) return;
  const valor = Math.round(Math.min(127, Math.max(1, velocidad)));
  cambiarPatron(patron.id, (p) => ({ ...p, pasos: cambiarCelda(p.pasos, fila, paso, valor) }));
};

// --- Cuantización ---

export const cambiarCuantizacion = (cambio: Partial<Cuantizacion>): void =>
  cambiarSecuenciador((config) => ({
    ...config,
    cuantizacion: { ...config.cuantizacion, ...cambio },
  }));

/** Aplica la cuantización a las notas del patrón activo del grupo (se puede deshacer). */
export const cuantizarPatron = (banco: number): void => {
  const config = configuracion();
  const patron = config === null ? undefined : patronActivo(config, banco);
  if (config === null || patron === undefined) return;
  const pasos = crearFilas();
  const desplazamientos = crearFilas();
  patron.pasos.forEach((fila, f) =>
    fila.forEach((velocidad, paso) => {
      if (velocidad <= 0 || paso >= patron.largo) return;
      const posicion = paso + (patron.desplazamientos[f]?.[paso] ?? 0);
      const destino = cuantizarPosicion(posicion, config.cuantizacion);
      const nuevo = ((destino.paso % patron.largo) + patron.largo) % patron.largo;
      const filaPasos = pasos[f];
      const filaDesplazamientos = desplazamientos[f];
      if (filaPasos === undefined || filaDesplazamientos === undefined) return;
      // Si dos notas caen en el mismo paso, se queda la más fuerte
      if ((filaPasos[nuevo] ?? 0) >= velocidad) return;
      filaPasos[nuevo] = velocidad;
      filaDesplazamientos[nuevo] = destino.desplazamiento;
    }),
  );
  cambiarPatron(patron.id, (p) => ({ ...p, pasos, desplazamientos }));
  mostrarMensaje(`${patron.nombre} cuantizado`);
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
  }
  $sonando.set(sonando);
};

/** Golpes grabados que el reloj aún no ha programado: no se vuelven a tocar en esta vuelta. */
const recienGrabados = new Set<string>();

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

const programar = (ahora: number, anticipacion: number): void => {
  const proyecto = $proyecto.get();
  if (proyecto === null) return;
  const config = proyecto.secuenciador;
  // Más anticipación para las notas que caen antes de su paso (desplazamiento negativo)
  reloj.programar(ahora, anticipacion + reloj.duracionPaso() / 2, (paso, momento, duracion) => {
    if ($metronomo.get() && paso % PASOS_POR_PULSO === 0)
      clic(momento, paso % (PASOS_POR_PULSO * proyecto.tempo.pulsosPorCompas) === 0);
    BANCOS.forEach((_, banco) => {
      const patron = patronActivo(config, banco);
      if (patron === undefined) return;
      const posicion = paso % patron.largo;
      patron.pasos.forEach((fila, indice) => {
        const velocidad = fila[posicion] ?? 0;
        if (velocidad <= 0 || config.silenciados[banco]?.[indice] === true) return;
        const clave = `${banco}-${indice}-${paso}`;
        if (recienGrabados.delete(clave)) return;
        const desplazamiento = patron.desplazamientos[indice]?.[posicion] ?? 0;
        dispararProgramado(
          { banco, indice },
          velocidad,
          momento + desplazamiento * duracion,
          duracion,
        );
      });
    });
  });
};

// --- Grabación en directo ---

/** Graba el golpe en el patrón de su grupo, con la cuantización elegida. */
const alGolpe = (fuente: string, lugar: Lugar, velocidad: number, momento: number): void => {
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
  const { paso: pasoGlobal, desplazamiento } = cuantizarPosicion(
    Math.max(0, posicion),
    config.cuantizacion,
  );
  ponerPaso(lugar.banco, lugar.indice, pasoGlobal % patron.largo, velocidad, desplazamiento);
  // Si cae en un paso que aún no ha sonado, ya ha sonado ahora: que no se repita
  if (pasoGlobal >= reloj.siguiente())
    recienGrabados.add(`${lugar.banco}-${lugar.indice}-${pasoGlobal}`);
};

// --- Modo pasos ---

const enModoPasos = (fuente: string, lugar: Lugar): boolean => {
  if (!$modoPasos.get() || fuente.startsWith('secuenciador') || fuente === 'editor') return false;
  const elegido = $padElegido.get();
  const patron = asegurarPatron(elegido.banco);
  if (patron === null) return true;
  const paso = $paginaPasos.get() * 16 + lugar.indice;
  if (paso >= patron.largo) return true;
  const actual = patron.pasos[elegido.indice]?.[paso] ?? 0;
  ponerPaso(elegido.banco, elegido.indice, paso, actual > 0 ? 0 : VELOCIDAD_POR_DEFECTO);
  return true;
};

export const alternarModoPasos = (): void => {
  $modoPasos.set(!$modoPasos.get());
  if ($modoPasos.get()) {
    const { banco, indice } = $padElegido.get();
    mostrarMensaje(`Modo pasos: los pads ponen y quitan pasos de ${nombrePad(banco, indice)}`);
  }
};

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
  interceptarPads(enModoPasos);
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
    },
  });
};
