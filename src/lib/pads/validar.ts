import {
  BANCOS,
  BUSES,
  FILTROS_PAD,
  GRUPOS_CORTE,
  LIMITES_ADSR,
  LIMITES_PAD,
  MODOS_DISPARO,
  PADS_POR_BANCO,
  RECORTE_COMPLETO,
  RECORTE_MINIMO,
  TIPOS_EFECTO,
  crearConfiguracionPads,
  crearEfecto,
  crearPad,
  type Adsr,
  type ConfiguracionPads,
  type Efecto,
  type MuestraPad,
  type Pad,
  type RanuraEfecto,
  type RecortePad,
} from '@/lib/pads/formato';

// Valida los pads de un proyecto. Lo que esté dañado vuelve a su valor por defecto; los
// proyectos de antes de los pads (con `pads: []`) se abren con los pads vacíos.

type Objeto = Record<string, unknown>;

const esObjeto = (valor: unknown): valor is Objeto =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor);

const numero = (
  valor: unknown,
  porDefecto: number,
  limites?: { minimo: number; maximo: number },
): number => {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) return porDefecto;
  return limites === undefined ? valor : Math.min(limites.maximo, Math.max(limites.minimo, valor));
};

const opcion = <T extends string>(lista: readonly T[], valor: unknown, porDefecto: T): T =>
  lista.find((candidato) => candidato === valor) ?? porDefecto;

const validarAdsr = (valor: unknown): Adsr | null => {
  if (!esObjeto(valor)) return null;
  return {
    ataque: numero(valor['ataque'], 0, LIMITES_ADSR.ataque),
    decaimiento: numero(valor['decaimiento'], 0.2, LIMITES_ADSR.decaimiento),
    sostenido: numero(valor['sostenido'], 1, LIMITES_ADSR.sostenido),
    liberacion: numero(valor['liberacion'], 0.03, LIMITES_ADSR.liberacion),
  };
};

const validarMuestra = (valor: unknown): MuestraPad | null => {
  if (!esObjeto(valor)) return null;
  const { corte, audio, nombre } = valor;
  const inicio = numero(valor['inicio'], -1);
  const fin = numero(valor['fin'], -1);
  if (typeof corte !== 'string' || typeof audio !== 'string' || inicio < 0 || fin <= inicio)
    return null;
  return { corte, audio, inicio, fin, nombre: typeof nombre === 'string' ? nombre : 'Corte' };
};

/** Los proyectos de antes del recorte se abren con la muestra entera. */
const validarRecorte = (valor: unknown): RecortePad => {
  if (!esObjeto(valor)) return RECORTE_COMPLETO;
  const limites = { minimo: 0, maximo: 1 };
  const inicio = numero(valor['inicio'], 0, limites);
  const fin = numero(valor['fin'], 1, limites);
  return fin - inicio < RECORTE_MINIMO ? RECORTE_COMPLETO : { inicio, fin };
};

const validarPad = (valor: unknown): Pad => {
  const base = crearPad();
  if (!esObjeto(valor)) return base;
  return {
    muestra: validarMuestra(valor['muestra']),
    recorte: validarRecorte(valor['recorte']),
    volumen: numero(valor['volumen'], base.volumen, LIMITES_PAD.volumen),
    pan: numero(valor['pan'], base.pan, LIMITES_PAD.pan),
    semitonos: numero(valor['semitonos'], base.semitonos, LIMITES_PAD.semitonos),
    afinacion: numero(valor['afinacion'], base.afinacion, LIMITES_PAD.afinacion),
    reverse: valor['reverse'] === true,
    modo: opcion(MODOS_DISPARO, valor['modo'], base.modo),
    grupo: Math.round(numero(valor['grupo'], 0, { minimo: 0, maximo: GRUPOS_CORTE })),
    filtro: opcion(FILTROS_PAD, valor['filtro'], base.filtro),
    frecuencia: numero(valor['frecuencia'], base.frecuencia, LIMITES_PAD.frecuencia),
    resonancia: numero(valor['resonancia'], base.resonancia, LIMITES_PAD.resonancia),
    adsr: validarAdsr(valor['adsr']),
    bus: opcion(BUSES, valor['bus'], base.bus),
    notaRaiz: Math.round(numero(valor['notaRaiz'], base.notaRaiz, LIMITES_PAD.notaRaiz)),
  };
};

const validarEfecto = (valor: unknown, porDefecto: Efecto): Efecto => {
  if (!esObjeto(valor)) return porDefecto;
  const tipo = opcion(TIPOS_EFECTO, valor['tipo'], porDefecto.tipo);
  const base = crearEfecto(tipo);
  const crudos = Array.isArray(valor['parametros']) ? (valor['parametros'] as unknown[]) : [];
  const limites = { minimo: 0, maximo: 1 };
  return {
    tipo,
    activo: valor['activo'] === true,
    parametros: [
      numero(crudos[0], base.parametros[0], limites),
      numero(crudos[1], base.parametros[1], limites),
      numero(crudos[2], base.parametros[2], limites),
    ],
  };
};

export const validarPads = (valor: unknown): ConfiguracionPads => {
  const base = crearConfiguracionPads();
  if (!esObjeto(valor)) return base;
  const bancos = Array.isArray(valor['bancos']) ? (valor['bancos'] as unknown[]) : [];
  const adsrBancos = Array.isArray(valor['adsrBancos']) ? (valor['adsrBancos'] as unknown[]) : [];
  const efectos = esObjeto(valor['efectos']) ? valor['efectos'] : {};
  const volumenes = esObjeto(valor['volumenes']) ? valor['volumenes'] : {};
  const porRanura = <T>(crear: (ranura: RanuraEfecto) => T): Record<RanuraEfecto, T> => ({
    bus1: crear('bus1'),
    bus2: crear('bus2'),
    master: crear('master'),
  });
  return {
    bancos: BANCOS.map((_, indice) => {
      const pads = bancos[indice];
      return Array.from({ length: PADS_POR_BANCO }, (_, pad) =>
        validarPad(Array.isArray(pads) ? (pads as unknown[])[pad] : undefined),
      );
    }),
    adsrBancos: BANCOS.map((_, indice) => validarAdsr(adsrBancos[indice])),
    adsrGlobal: validarAdsr(valor['adsrGlobal']) ?? base.adsrGlobal,
    efectos: porRanura((ranura) => validarEfecto(efectos[ranura], base.efectos[ranura])),
    volumenes: porRanura((ranura) => numero(volumenes[ranura], 0, LIMITES_PAD.volumen)),
  };
};
