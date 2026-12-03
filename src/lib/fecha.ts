// Fechas en texto para las listas de proyectos y ediciones.

const relativo = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });

/** "hace 5 minutos", "ayer"… a partir de una fecha ISO. */
export const haceCuanto = (fechaIso: string): string => {
  const segundos = (new Date(fechaIso).getTime() - Date.now()) / 1000;
  if (!Number.isFinite(segundos)) return '';
  const pasos: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 31_536_000],
    ['month', 2_592_000],
    ['day', 86_400],
    ['hour', 3_600],
    ['minute', 60],
  ];
  for (const [unidad, tamano] of pasos) {
    if (Math.abs(segundos) >= tamano) return relativo.format(Math.round(segundos / tamano), unidad);
  }
  return 'ahora mismo';
};
