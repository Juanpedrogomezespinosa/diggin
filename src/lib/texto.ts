/**
 * Texto sin tildes, en minúsculas y sin espacios en los extremos, para comparar en búsquedas.
 * NFD separa cada letra de su tilde, y \p{M} elimina las marcas diacríticas resultantes.
 */
export const normalizar = (texto: string): string =>
  texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
