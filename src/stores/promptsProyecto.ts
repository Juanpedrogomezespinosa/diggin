import { ESCALAS, type Tonalidad } from '@/lib/musica/teoria';
import { BPM_MAXIMO, BPM_MINIMO } from '@/lib/construirPrompt';
import { actualizarFiltros } from '@/stores/generador';
import { mostrarMensaje } from '@/stores/interfaz';
import { $historial, $ultimoCopiado, cargarPersistencia } from '@/stores/persistencia';
import { $idProyecto, $proyecto } from '@/stores/sampler';
import { abrirVentana } from '@/stores/ventanas';
import { TONICAS, type EntradaHistorial, type Filtros } from '@/tipos/filtros';

// El creador de prompts como plugin del proyecto: al abrir un proyecto coge su tempo y
// su tonalidad (luego se pueden cambiar en el plugin), y el prompt que se copia queda
// guardado en el proyecto, para saber con qué se hizo el sample. El historial y los
// presets siguen siendo comunes a todos los proyectos.

/** El prompt solo distingue mayor y menor: las escalas con tercera menor cuentan como menor. */
const modoDe = (tonalidad: Tonalidad): Filtros['modo'] => {
  const escala = ESCALAS.find((candidata) => candidata.id === tonalidad.escala);
  return escala !== undefined && (escala.intervalos as readonly number[]).includes(3)
    ? 'menor'
    : 'mayor';
};

const filtrosDelProyecto = (bpm: number, tonalidad: Tonalidad): Partial<Filtros> => ({
  bpm: Math.round(Math.min(BPM_MAXIMO, Math.max(BPM_MINIMO, bpm))),
  tonica: TONICAS[tonalidad.tonica] ?? 'C',
  modo: modoDe(tonalidad),
});

/** Guarda en el proyecto abierto el prompt de esa entrada del historial. */
const guardarEnProyecto = (entrada: EntradaHistorial): void => {
  const proyecto = $proyecto.get();
  if (proyecto === null) return;
  $proyecto.set({
    ...proyecto,
    diggin: { idHistorial: entrada.id, prompt: entrada.prompt, filtros: entrada.filtros },
    modificadoEn: new Date().toISOString(),
  });
};

/** «Usar en este proyecto» del historial: el prompt pasa al proyecto y se abre el sampler. */
export const usarEntradaEnProyecto = (id: string): void => {
  const entrada = $historial.get().find((candidata) => candidata.id === id);
  if (entrada === undefined || $proyecto.get() === null) return;
  guardarEnProyecto(entrada);
  abrirVentana('sampler');
  mostrarMensaje('Prompt guardado en el proyecto: carga en el sampler el audio que hizo Gemini');
};

/** Conecta el plugin con el proyecto abierto. Devuelve la función que lo desconecta. */
export const conectarPromptsAlProyecto = (): (() => void) => {
  cargarPersistencia();
  let ultimoId: string | null = null;
  const quitarProyecto = $proyecto.subscribe((proyecto) => {
    const id = $idProyecto.get();
    if (proyecto === null || id === null || id === ultimoId) return;
    ultimoId = id;
    actualizarFiltros(
      filtrosDelProyecto(proyecto.secuenciador.bpm ?? proyecto.tempo.bpm, proyecto.tonalidad),
    );
  });
  // Cada prompt copiado (o abierto en Gemini) queda como el prompt del proyecto
  const quitarCopiado = $ultimoCopiado.listen((idEntrada) => {
    const entrada = $historial.get().find((candidata) => candidata.id === idEntrada);
    if (entrada !== undefined) guardarEnProyecto(entrada);
  });
  return () => {
    quitarProyecto();
    quitarCopiado();
  };
};
