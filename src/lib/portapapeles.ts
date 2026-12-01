/** Copia texto al portapapeles. Devuelve false si el navegador lo impide. */
export const copiarTexto = async (texto: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    return false;
  }
};
