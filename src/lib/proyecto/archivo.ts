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
