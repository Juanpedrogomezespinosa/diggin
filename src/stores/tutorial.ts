import { atom } from 'nanostores';
import { escribirJson, leerJson } from '@/lib/almacenamiento';

// Tutorial breve del estudio: sale la primera vez que se abre un proyecto. Con «No volver
// a mostrar» no vuelve a salir solo; el botón «?» de la barra lo abre cuando se quiera.

const CLAVE_TUTORIAL = 'diggin:tutorial-visto';

/** Paso que se enseña, o null si el tutorial está cerrado. */
export const $pasoTutorial = atom<number | null>(null);

export const tutorialVisto = (): boolean => leerJson(CLAVE_TUTORIAL) === true;

export const abrirTutorial = (): void => $pasoTutorial.set(0);

let mostradoAlEntrar = false;

/** Lo abre al entrar (una vez por visita), si no se ha pedido que no vuelva a salir. */
export const abrirTutorialSiToca = (): void => {
  if (mostradoAlEntrar || tutorialVisto()) return;
  mostradoAlEntrar = true;
  abrirTutorial();
};

export const cerrarTutorial = (noVolverAMostrar: boolean): void => {
  if (noVolverAMostrar) escribirJson(CLAVE_TUTORIAL, true);
  $pasoTutorial.set(null);
};
