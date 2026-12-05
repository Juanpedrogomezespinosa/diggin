import type { VariacionNota } from '@/lib/instrumentos/tipos';

// Gestor de voces común a todos los instrumentos: polifonía con robo de la voz más vieja,
// modo mono y legato con glide, pedal de sustain y notas con duración (secuenciador). Cada
// instrumento solo sabe crear una voz; el gestor decide cuándo nace, se suelta o se corta.

/** Fundido al cortar una voz (robo de voz, nota repetida), en segundos. */
export const CORTE_VOZ = 0.012;

export type Voz = {
  nota: number;
  /** Empieza la liberación en `cuando`. */
  soltar: (cuando: number) => void;
  /** Se apaga deprisa en `cuando` (sin liberación). */
  cortar: (cuando: number) => void;
  /** Solo en mono/legato: pasa a otra nota sin volver a atacar. */
  deslizar?: (nota: number, cuando: number, tiempo: number) => void;
  /** Avisa cuando ya no suena nada (para soltar sus nodos). */
  alTerminar: (aviso: () => void) => void;
};

export type OpcionesVoz = {
  /** Nota desde la que se desliza al empezar (glide entre notas del secuenciador). */
  desde?: number;
  /** Segundos que tarda el glide. */
  glide?: number;
  variacion?: VariacionNota;
};

export type ModoVoces = 'poli' | 'mono' | 'legato';
export const MODOS_VOCES: readonly ModoVoces[] = ['poli', 'mono', 'legato'];

export type AjustesVoces = {
  polifonia: number;
  modo: ModoVoces;
  /** Segundos de glide (en mono y legato). */
  glide: number;
};

export type GestorVoces = {
  notaOn: (nota: number, velocidad: number, cuando: number) => void;
  notaOff: (nota: number, cuando: number) => void;
  tocar: (
    nota: number,
    velocidad: number,
    cuando: number,
    duracion: number,
    variacion?: VariacionNota,
  ) => void;
  sostener: (pisado: boolean, cuando: number) => void;
  pararTodo: () => void;
  notasSonando: () => ReadonlySet<number>;
};

type Activa = {
  voz: Voz;
  nota: number;
  /** Pulsada en directo (se suelta con notaOff) o programada (ya sabe cuándo acaba). */
  directa: boolean;
  /** Ya soltada o cortada. */
  soltada: boolean;
  /** Fin programado, para las del secuenciador. */
  fin: number;
};

export const crearGestorVoces = (
  contexto: BaseAudioContext,
  ajustes: () => AjustesVoces,
  crearVoz: (nota: number, velocidad: number, cuando: number, opciones: OpcionesVoz) => Voz | null,
): GestorVoces => {
  let activas: Activa[] = [];
  /** Notas pulsadas en directo (para el mono: al soltar, vuelve a la anterior). */
  let pulsadas: number[] = [];
  let pedal = false;
  /** Notas soltadas con el pedal pisado: se sueltan al levantarlo. */
  const retenidas = new Set<number>();

  const ahora = (): number => contexto.currentTime;

  const registrar = (voz: Voz, nota: number, directa: boolean, fin: number): Activa => {
    const activa: Activa = { voz, nota, directa, soltada: false, fin };
    activas.push(activa);
    voz.alTerminar(() => {
      activas = activas.filter((otra) => otra !== activa);
    });
    return activa;
  };

  const cortar = (activa: Activa, cuando: number): void => {
    if (activa.soltada) return;
    activa.soltada = true;
    activa.voz.cortar(cuando);
  };

  const soltar = (activa: Activa, cuando: number): void => {
    if (activa.soltada) return;
    activa.soltada = true;
    activa.voz.soltar(cuando);
  };

  /** Hace sitio si se pasa de la polifonía: se corta la voz más vieja. */
  const hacerSitio = (cuando: number): void => {
    const limite = Math.max(1, Math.round(ajustes().polifonia));
    const vivas = activas.filter((activa) => !activa.soltada || activa.fin > cuando);
    while (vivas.length >= limite) {
      const vieja = vivas.shift();
      if (vieja === undefined) break;
      cortar(vieja, cuando);
    }
  };

  const nueva = (
    nota: number,
    velocidad: number,
    cuando: number,
    directa: boolean,
    fin: number,
    opciones: OpcionesVoz = {},
  ): Activa | null => {
    const voz = crearVoz(nota, velocidad, Math.max(ahora(), cuando), opciones);
    return voz === null ? null : registrar(voz, nota, directa, fin);
  };

  const vozMono = (): Activa | undefined =>
    [...activas].reverse().find((activa) => activa.directa && !activa.soltada);

  return {
    notaOn: (nota, velocidad, cuando) => {
      const { modo, glide } = ajustes();
      pulsadas = [...pulsadas.filter((otra) => otra !== nota), nota];
      retenidas.delete(nota);
      if (modo !== 'poli') {
        const actual = vozMono();
        // Legato: si ya suena una nota, se desliza sin volver a atacar
        if (actual !== undefined && actual.voz.deslizar !== undefined && modo === 'legato') {
          actual.voz.deslizar(nota, cuando, glide);
          actual.nota = nota;
          return;
        }
        const desde = actual?.nota;
        for (const activa of activas) if (activa.directa) cortar(activa, cuando);
        nueva(nota, velocidad, cuando, true, Infinity, {
          ...(desde !== undefined && glide > 0 ? { desde, glide } : {}),
        });
        return;
      }
      // La misma tecla otra vez: la anterior se apaga (como un piano al volver a golpear)
      for (const activa of activas)
        if (activa.directa && activa.nota === nota && !activa.soltada) cortar(activa, cuando);
      hacerSitio(cuando);
      nueva(nota, velocidad, cuando, true, Infinity);
    },

    notaOff: (nota, cuando) => {
      const { modo, glide } = ajustes();
      pulsadas = pulsadas.filter((otra) => otra !== nota);
      if (modo !== 'poli') {
        const actual = vozMono();
        if (actual === undefined || actual.nota !== nota) return;
        // Vuelve a la última nota que sigue pulsada
        const anterior = pulsadas.at(-1);
        if (anterior !== undefined && actual.voz.deslizar !== undefined) {
          actual.voz.deslizar(anterior, cuando, glide);
          actual.nota = anterior;
          return;
        }
        if (pedal) {
          retenidas.add(nota);
          return;
        }
        soltar(actual, cuando);
        return;
      }
      if (pedal) {
        retenidas.add(nota);
        return;
      }
      for (const activa of activas)
        if (activa.directa && activa.nota === nota) soltar(activa, cuando);
    },

    tocar: (nota, velocidad, cuando, duracion, variacion) => {
      const { modo, glide } = ajustes();
      const fin = cuando + Math.max(0.02, duracion);
      if (modo !== 'poli') {
        // Mono en el secuenciador: cada nota corta la anterior, deslizándose desde ella
        const anterior = [...activas]
          .reverse()
          .find((activa) => !activa.directa && activa.fin > cuando);
        if (anterior !== undefined) {
          anterior.soltada = true;
          anterior.voz.cortar(cuando);
        }
        const activa = nueva(nota, velocidad, cuando, false, fin, {
          ...(anterior !== undefined && glide > 0 ? { desde: anterior.nota, glide } : {}),
          ...(variacion === undefined ? {} : { variacion }),
        });
        if (activa !== null) activa.voz.soltar(fin);
        return;
      }
      hacerSitio(cuando);
      const activa = nueva(
        nota,
        velocidad,
        cuando,
        false,
        fin,
        variacion === undefined ? {} : { variacion },
      );
      if (activa !== null) activa.voz.soltar(fin);
    },

    sostener: (pisado, cuando) => {
      pedal = pisado;
      if (pisado) return;
      for (const nota of retenidas)
        for (const activa of activas)
          if (activa.directa && activa.nota === nota && !pulsadas.includes(nota))
            soltar(activa, cuando);
      retenidas.clear();
    },

    pararTodo: () => {
      const t = ahora();
      for (const activa of activas) cortar(activa, t);
      pulsadas = [];
      retenidas.clear();
      pedal = false;
    },

    notasSonando: () =>
      new Set(
        activas
          .filter((activa) => !activa.soltada || activa.fin > ahora())
          .map((activa) => activa.nota),
      ),
  };
};

// --- Envolventes ---

/** Congela un parámetro en su valor actual en `cuando` (para soltar o cortar sin saltos). */
export const congelar = (parametro: AudioParam, cuando: number): void => {
  if (typeof parametro.cancelAndHoldAtTime === 'function') {
    parametro.cancelAndHoldAtTime(cuando);
    return;
  }
  // Firefox: aproximado con el valor de ahora
  parametro.cancelScheduledValues(cuando);
  parametro.setValueAtTime(parametro.value, cuando);
};

export type Adsr = { ataque: number; decaimiento: number; sostenido: number; liberacion: number };

/**
 * Ataque lineal hasta `pico` y caída exponencial hasta el sostenido, como en un sinte
 * analógico (la caída exponencial suena natural).
 */
export const atacar = (
  parametro: AudioParam,
  cuando: number,
  { ataque, decaimiento, sostenido }: Adsr,
  pico = 1,
  base = 0,
): void => {
  parametro.cancelScheduledValues(cuando);
  parametro.setValueAtTime(base, cuando);
  parametro.linearRampToValueAtTime(pico, cuando + Math.max(0.001, ataque));
  parametro.setTargetAtTime(
    base + (pico - base) * sostenido,
    cuando + Math.max(0.001, ataque),
    Math.max(0.001, decaimiento) / 4,
  );
};

/** Liberación exponencial hasta `base`; devuelve cuándo ya no se oye. */
export const liberar = (
  parametro: AudioParam,
  cuando: number,
  liberacion: number,
  base = 0,
): number => {
  congelar(parametro, cuando);
  const tiempo = Math.max(0.005, liberacion);
  parametro.setTargetAtTime(base, cuando, tiempo / 5);
  return cuando + tiempo * 1.2;
};

/** Corte rápido a cero; devuelve cuándo termina. */
export const apagarRapido = (parametro: AudioParam, cuando: number): number => {
  congelar(parametro, cuando);
  parametro.linearRampToValueAtTime(0, cuando + CORTE_VOZ);
  return cuando + CORTE_VOZ;
};

/**
 * Ganancia de la velocidad: con sensibilidad 0 todas suenan igual; con 1, las flojas
 * suenan mucho más bajo (curva cuadrática, como un piano).
 */
export const gananciaVelocidad = (velocidad: number, sensibilidad: number): number => {
  const v = Math.min(127, Math.max(1, velocidad)) / 127;
  return 1 - sensibilidad + sensibilidad * v ** 2;
};

export const dbAGanancia = (db: number): number => 10 ** (db / 20);
