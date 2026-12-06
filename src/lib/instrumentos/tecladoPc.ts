// El teclado del ordenador como teclado de piano, como en FL Studio: la fila de abajo
// (Z S X D C V…) es una octava y la de arriba (Q 2 W 3 E R…) la siguiente. Las teclas
// negras son las de la fila de encima de cada una.

/** Semitonos desde la nota de la Z, por código de tecla (independiente de la distribución). */
export const TECLAS_PIANO: Readonly<Record<string, number>> = {
  KeyZ: 0,
  KeyS: 1,
  KeyX: 2,
  KeyD: 3,
  KeyC: 4,
  KeyV: 5,
  KeyG: 6,
  KeyB: 7,
  KeyH: 8,
  KeyN: 9,
  KeyJ: 10,
  KeyM: 11,
  Comma: 12,
  KeyL: 13,
  Period: 14,
  Semicolon: 15,
  Slash: 16,
  KeyQ: 12,
  Digit2: 13,
  KeyW: 14,
  Digit3: 15,
  KeyE: 16,
  KeyR: 17,
  Digit5: 18,
  KeyT: 19,
  Digit6: 20,
  KeyY: 21,
  Digit7: 22,
  KeyU: 23,
  KeyI: 24,
  Digit9: 25,
  KeyO: 26,
  Digit0: 27,
  KeyP: 28,
  BracketLeft: 29,
  BracketRight: 31,
};

/** Nota de la Z con la octava 0 (Do 3: la fila de arriba empieza en el Do central). */
export const NOTA_TECLA_Z = 48;
export const OCTAVAS_TECLADO_PC = { minimo: -3, maximo: 4 } as const;

/**
 * Teclas que bajan y suben la octava: las dos de la derecha del 0 (en un teclado español,
 * ' y ¡) y el - y el + del teclado numérico.
 */
export const TECLAS_OCTAVA: Readonly<Record<string, -1 | 1>> = {
  Minus: -1,
  Equal: 1,
  NumpadSubtract: -1,
  NumpadAdd: 1,
};
