import { PASOS_POR_PULSO } from '@/lib/secuenciador/formato';

// Reloj del secuenciador: cuenta pasos (semicorcheas) sobre el reloj del AudioContext y
// programa con anticipación, así que no depende de que el hilo principal vaya fino. No
// sabe nada del navegador: recibe el "ahora" y avisa de los pasos que tocan.

export type Reloj = {
  estaActivo: () => boolean;
  /** Empieza en el paso 0 en el momento `t`. */
  arrancar: (t: number) => void;
  parar: () => void;
  /** Cambia tempo o swing sin saltos: el paso que viene cae donde debe. */
  ajustar: (bpm: number, swing: number) => void;
  /** Llama a `emitir` con cada paso que cae antes de `ahora + anticipacion`. */
  programar: (
    ahora: number,
    anticipacion: number,
    emitir: (paso: number, momento: number, duracionPaso: number) => void,
  ) => void;
  /** Posición en pasos (con decimales, sin swing) en el momento `t`. */
  posicion: (t: number) => number;
  /** Siguiente paso que se va a programar. */
  siguiente: () => number;
  duracionPaso: () => number;
};

export const segundosPorPaso = (bpm: number): number => 60 / bpm / PASOS_POR_PULSO;

export const crearReloj = (bpm: number, swing: number): Reloj => {
  let duracion = segundosPorPaso(bpm);
  let swingActual = swing;
  let origen = 0;
  let proximo = 0;
  let activo = false;

  /** Los pasos impares se retrasan con el swing, como en una MPC. */
  const momento = (paso: number): number =>
    origen + paso * duracion + (paso % 2 === 1 ? (swingActual - 0.5) * 2 * duracion : 0);

  return {
    estaActivo: () => activo,
    arrancar: (t) => {
      origen = t;
      proximo = 0;
      activo = true;
    },
    parar: () => {
      activo = false;
    },
    ajustar: (nuevoBpm, nuevoSwing) => {
      const nueva = segundosPorPaso(nuevoBpm);
      if (activo && nueva !== duracion) {
        // El próximo paso se queda en su sitio y los siguientes se reparten con el nuevo tempo
        const ancla = origen + proximo * duracion;
        origen = ancla - proximo * nueva;
      }
      duracion = nueva;
      swingActual = nuevoSwing;
    },
    programar: (ahora, anticipacion, emitir) => {
      if (!activo) return;
      // Si el hilo se ha atascado, no se dispara todo lo atrasado de golpe
      if (momento(proximo) < ahora - 0.05) proximo = Math.ceil((ahora - origen) / duracion);
      while (momento(proximo) < ahora + anticipacion) {
        emitir(proximo, momento(proximo), duracion);
        proximo += 1;
      }
    },
    posicion: (t) => (t - origen) / duracion,
    siguiente: () => proximo,
    duracionPaso: () => duracion,
  };
};
