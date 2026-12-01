import { normalizarFiltros } from '@/lib/almacenamiento';
import type { Filtros } from '@/tipos/filtros';

/** Parámetro del hash donde va la configuración: https://…/#c=… */
const PARAMETRO = 'c';

// Base64 apto para URL (sin "+", "/" ni "="), a partir de texto UTF-8.
const aBase64Url = (texto: string): string => {
  let binario = '';
  for (const byte of new TextEncoder().encode(texto)) binario += String.fromCharCode(byte);
  return btoa(binario).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const desdeBase64Url = (codigo: string): string => {
  const base64 = codigo.replace(/-/g, '+').replace(/_/g, '/');
  const relleno = '='.repeat((4 - (base64.length % 4)) % 4);
  const binario = atob(base64 + relleno);
  return new TextDecoder().decode(Uint8Array.from(binario, (caracter) => caracter.charCodeAt(0)));
};

/** Enlace que abre la herramienta con esta configuración. Solo contiene los filtros. */
export const crearEnlace = (filtros: Filtros, base: string): string =>
  `${base}#${PARAMETRO}=${aBase64Url(JSON.stringify(filtros))}`;

/** Lee la configuración de un hash de URL. null si no hay o no es válida. */
export const leerFiltrosDeHash = (hash: string): Filtros | null => {
  const codigo = new URLSearchParams(hash.replace(/^#/, '')).get(PARAMETRO);
  if (codigo === null || codigo.length === 0) return null;
  try {
    return normalizarFiltros(JSON.parse(desdeBase64Url(codigo)) as unknown);
  } catch {
    return null;
  }
};
