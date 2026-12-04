import { abrirVentana } from '@/stores/ventanas';

// Pasar un audio de una ventana a otra (editor → sampler, sampler → editor, resampleo →
// cualquiera) sin salir del estudio. Cada ventana registra lo que hace al recibirlo; así
// los stores no se importan entre sí.

export type DestinoTraspaso = 'sampler' | 'editor';
type Receptor = (archivo: Blob, nombre: string) => Promise<void>;

const receptores = new Map<DestinoTraspaso, Receptor>();

export const registrarReceptor = (destino: DestinoTraspaso, receptor: Receptor): void => {
  receptores.set(destino, receptor);
};

/** Manda el audio y trae su ventana al frente. false si esa ventana no está en esta página. */
export const traspasar = async (
  destino: DestinoTraspaso,
  archivo: Blob,
  nombre: string,
): Promise<boolean> => {
  const receptor = receptores.get(destino);
  if (receptor === undefined) return false;
  abrirVentana(destino);
  await receptor(archivo, nombre);
  return true;
};
