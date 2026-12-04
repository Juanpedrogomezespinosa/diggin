// Clases de Tailwind compartidas entre componentes.

export const clasePanel = 'space-y-4 rounded-xl border border-borde bg-panel p-5';

export const claseInput =
  'w-full rounded-md border border-borde-fuerte bg-fondo px-3 py-1.5 text-sm text-texto placeholder:text-texto-suave focus-visible:border-acento focus-visible:outline-none';

export const claseBoton =
  'rounded-md border border-borde-fuerte bg-superficie px-3 py-1.5 text-sm font-medium text-texto transition-colors hover:bg-superficie-alta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento disabled:cursor-not-allowed disabled:opacity-40';

export const claseBotonPeligro =
  'rounded-md border border-red-800 bg-red-950 px-3 py-1.5 text-sm font-medium text-red-200 transition-colors hover:bg-red-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400';

export const claseBotonPrimario =
  'rounded-md border border-acento bg-acento px-3 py-1.5 text-sm font-semibold text-fondo transition-colors hover:bg-acento-claro focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento disabled:cursor-not-allowed disabled:opacity-40';
