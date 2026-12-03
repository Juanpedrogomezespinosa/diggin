/** Descarga un archivo con el nombre indicado (WAV de un corte, ZIP de cortes…). */
export const descargarArchivo = (datos: Blob, nombre: string): void => {
  const url = URL.createObjectURL(datos);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  enlace.style.display = 'none';
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  // Se libera después para que el navegador tenga tiempo de empezar la descarga
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
};

/** Selector de archivos de Chrome y Edge (File System Access). Safari y Firefox no lo tienen. */
type OpcionesGuardar = {
  suggestedName: string;
  types: { description: string; accept: Record<string, string[]> }[];
};
type VentanaConSelector = Window & {
  showSaveFilePicker: (opciones: OpcionesGuardar) => Promise<FileSystemFileHandle>;
};

const tieneSelector = (ventana: Window): ventana is VentanaConSelector =>
  'showSaveFilePicker' in ventana;

/** true si el navegador deja elegir dónde guardar y volver a escribir en el mismo archivo. */
export const puedeElegirArchivo = (): boolean =>
  typeof window !== 'undefined' && tieneSelector(window);

/** El usuario ha cerrado el selector sin elegir archivo. */
export const esCancelacion = (error: unknown): boolean =>
  error instanceof DOMException && error.name === 'AbortError';

/** Pregunta dónde guardar. Lanza AbortError si el usuario cancela. */
export const elegirArchivoGuardar = (
  nombreSugerido: string,
  descripcion: string,
  tipoMime: string,
  extension: string,
): Promise<FileSystemFileHandle> => {
  if (!tieneSelector(window)) throw new Error('Este navegador no deja elegir dónde guardar');
  return window.showSaveFilePicker({
    suggestedName: nombreSugerido,
    types: [{ description: descripcion, accept: { [tipoMime]: [extension] } }],
  });
};

/** Escribe los datos en un archivo elegido antes, sustituyendo su contenido. */
export const escribirEnArchivo = async (
  manejador: FileSystemFileHandle,
  datos: Blob,
): Promise<void> => {
  const escritura = await manejador.createWritable();
  await escritura.write(datos);
  await escritura.close();
};
