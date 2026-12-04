import { BANCOS, PADS_POR_BANCO } from '@/lib/pads/formato';
import {
  BPM_SECUENCIADOR,
  CUANTIZACION_POR_DEFECTO,
  DESPLAZAMIENTO_MAXIMO,
  LARGOS_PATRON,
  REJILLAS_CUANTIZACION,
  PASOS_MAXIMOS,
  SWING_SECUENCIADOR,
  crearConfiguracionSecuenciador,
  crearIdPatron,
  type ConfiguracionSecuenciador,
  type Cuantizacion,
  type Patron,
} from '@/lib/secuenciador/formato';

// Valida el secuenciador de un proyecto. Los proyectos de antes se abren con él vacío.

type Objeto = Record<string, unknown>;

const esObjeto = (valor: unknown): valor is Objeto =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor);

const limitar = (valor: unknown, minimo: number, maximo: number, porDefecto: number): number =>
  typeof valor === 'number' && Number.isFinite(valor)
    ? Math.min(maximo, Math.max(minimo, valor))
    : porDefecto;

const validarCuantizacion = (valor: unknown): Cuantizacion => {
  if (!esObjeto(valor)) return CUANTIZACION_POR_DEFECTO;
  return {
    rejilla:
      REJILLAS_CUANTIZACION.find((rejilla) => rejilla.id === valor['rejilla'])?.id ??
      CUANTIZACION_POR_DEFECTO.rejilla,
    fuerza: limitar(valor['fuerza'], 0, 1, 1),
  };
};

const validarPatron = (valor: unknown): Patron | null => {
  if (!esObjeto(valor)) return null;
  const banco = valor['banco'];
  if (typeof banco !== 'number' || !Number.isInteger(banco) || banco < 0 || banco >= BANCOS.length)
    return null;
  const filas = Array.isArray(valor['pasos']) ? (valor['pasos'] as unknown[]) : [];
  const filasDesplazamiento = Array.isArray(valor['desplazamientos'])
    ? (valor['desplazamientos'] as unknown[])
    : [];
  return {
    id: typeof valor['id'] === 'string' && valor['id'] !== '' ? valor['id'] : crearIdPatron(),
    nombre: typeof valor['nombre'] === 'string' ? valor['nombre'] : 'Patrón',
    banco,
    largo: LARGOS_PATRON.find((largo) => largo === valor['largo']) ?? 16,
    pasos: Array.from({ length: PADS_POR_BANCO }, (_, fila) => {
      const crudos = Array.isArray(filas[fila]) ? (filas[fila] as unknown[]) : [];
      return Array.from({ length: PASOS_MAXIMOS }, (_, paso) =>
        Math.round(limitar(crudos[paso], 0, 127, 0)),
      );
    }),
    desplazamientos: Array.from({ length: PADS_POR_BANCO }, (_, fila) => {
      const crudos = Array.isArray(filasDesplazamiento[fila])
        ? (filasDesplazamiento[fila] as unknown[])
        : [];
      return Array.from({ length: PASOS_MAXIMOS }, (_, paso) =>
        limitar(crudos[paso], -DESPLAZAMIENTO_MAXIMO, DESPLAZAMIENTO_MAXIMO, 0),
      );
    }),
  };
};

export const validarSecuenciador = (valor: unknown): ConfiguracionSecuenciador => {
  const base = crearConfiguracionSecuenciador();
  if (!esObjeto(valor)) return base;
  const patrones = (Array.isArray(valor['patrones']) ? (valor['patrones'] as unknown[]) : [])
    .map(validarPatron)
    .filter((patron): patron is Patron => patron !== null);
  const ids = new Set(patrones.map((patron) => patron.id));
  const activos = Array.isArray(valor['activos']) ? (valor['activos'] as unknown[]) : [];
  const silenciados = Array.isArray(valor['silenciados'])
    ? (valor['silenciados'] as unknown[])
    : [];
  return {
    bpm:
      valor['bpm'] === null || valor['bpm'] === undefined
        ? null
        : limitar(valor['bpm'], BPM_SECUENCIADOR.minimo, BPM_SECUENCIADOR.maximo, 90),
    swing: limitar(valor['swing'], SWING_SECUENCIADOR.minimo, SWING_SECUENCIADOR.maximo, 0.5),
    patrones,
    activos: BANCOS.map((_, banco) => {
      const id = activos[banco];
      return typeof id === 'string' && ids.has(id) ? id : null;
    }),
    silenciados: BANCOS.map((_, banco) => {
      const fila = Array.isArray(silenciados[banco]) ? (silenciados[banco] as unknown[]) : [];
      return Array.from({ length: PADS_POR_BANCO }, (_, pad) => fila[pad] === true);
    }),
    cuantizacion: validarCuantizacion(valor['cuantizacion']),
  };
};
