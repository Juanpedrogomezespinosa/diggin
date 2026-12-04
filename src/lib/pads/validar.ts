import {
  BANCOS,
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
  crearPad,
  type Adsr,
  type ConfiguracionPads,
  type Efecto,
  type MuestraPad,
  type Pad,
  type RecortePad,
} from '@/lib/pads/formato';
import { completarParametros, crearEfecto } from '@/lib/mezcla/catalogo';
import {
  COLORES_PISTA,
  ENVIOS_MAXIMOS,
  HUECOS_EFECTO,
  ID_BUS_1,
  ID_BUS_2,
  LIMITES_MEZCLA,
  PISTAS_MEZCLA_MAXIMAS,
  cadenaSalida,
  crearMezclador,
  type Hueco,
  type Mezclador,
  type PistaMezcla,
} from '@/lib/mezcla/formato';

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
    // Antes de la mesa de mezclas los pads iban al máster o a un bus: el bus es su pista
    pista:
      typeof valor['pista'] === 'string'
        ? valor['pista']
        : valor['bus'] === 'bus1'
          ? ID_BUS_1
          : valor['bus'] === 'bus2'
            ? ID_BUS_2
            : base.pista,
    notaRaiz: Math.round(numero(valor['notaRaiz'], base.notaRaiz, LIMITES_PAD.notaRaiz)),
  };
};

const validarEfecto = (valor: unknown, porDefecto: Efecto): Efecto => {
  if (!esObjeto(valor)) return porDefecto;
  const tipo = opcion(TIPOS_EFECTO, valor['tipo'], porDefecto.tipo);
  const crudos = Array.isArray(valor['parametros']) ? (valor['parametros'] as unknown[]) : [];
  return {
    tipo,
    activo: valor['activo'] === true,
    parametros: completarParametros(
      tipo,
      crudos.map((crudo) => (typeof crudo === 'number' ? crudo : Number.NaN)),
    ),
  };
};

const validarHuecos = (valor: unknown): Hueco[] => {
  const lista = Array.isArray(valor) ? (valor as unknown[]) : [];
  return Array.from({ length: HUECOS_EFECTO }, (_, indice) => {
    const crudo = lista[indice];
    return esObjeto(crudo) ? validarEfecto(crudo, crearEfecto('ninguno')) : null;
  });
};

/**
 * La mesa de mezclas. Los proyectos de antes tenían 2 buses y el máster con un efecto
 * cada uno (`efectos` y `volumenes`): pasan a ser las pistas «Bus 1» y «Bus 2» y el primer
 * hueco del máster, con sus volúmenes, para que suenen igual.
 */
const validarMezclador = (crudo: Objeto): Mezclador => {
  const base = crearMezclador();
  if (!esObjeto(crudo['mezclador'])) {
    const efectos = esObjeto(crudo['efectos']) ? crudo['efectos'] : {};
    const volumenes = esObjeto(crudo['volumenes']) ? crudo['volumenes'] : {};
    const antiguo = (ranura: string, porDefecto: Efecto): Efecto =>
      validarEfecto(efectos[ranura], porDefecto);
    const volumen = (ranura: string): number =>
      numero(volumenes[ranura], 0, LIMITES_MEZCLA.volumen);
    const masterAntiguo = antiguo('master', crearEfecto('ninguno'));
    return {
      pistas: base.pistas.map((pista) =>
        pista.id === ID_BUS_1 || pista.id === ID_BUS_2
          ? {
              ...pista,
              volumen: volumen(pista.id),
              efectos: [
                antiguo(pista.id, pista.efectos[0] ?? crearEfecto('ninguno')),
                ...pista.efectos.slice(1),
              ],
            }
          : pista,
      ),
      master: {
        volumen: volumen('master'),
        efectos: [
          masterAntiguo.tipo === 'ninguno' ? null : masterAntiguo,
          ...base.master.efectos.slice(1),
        ],
      },
    };
  }
  const mezclador = crudo['mezclador'];
  const vistos = new Set<string>();
  const pistas = (Array.isArray(mezclador['pistas']) ? (mezclador['pistas'] as unknown[]) : [])
    .filter(esObjeto)
    .map((pista, indice): PistaMezcla => {
      let id =
        typeof pista['id'] === 'string' && pista['id'] !== '' ? pista['id'] : `pista-${indice}`;
      while (vistos.has(id)) id = `${id}-${indice}`;
      vistos.add(id);
      return {
        id,
        nombre:
          typeof pista['nombre'] === 'string' && pista['nombre'].trim() !== ''
            ? pista['nombre'].slice(0, 30)
            : `Pista ${indice + 1}`,
        color: Math.round(
          numero(pista['color'], 0, { minimo: 0, maximo: COLORES_PISTA.length - 1 }),
        ),
        volumen: numero(pista['volumen'], 0, LIMITES_MEZCLA.volumen),
        pan: numero(pista['pan'], 0, LIMITES_MEZCLA.pan),
        silenciada: pista['silenciada'] === true,
        salida: typeof pista['salida'] === 'string' ? pista['salida'] : null,
        envios: (Array.isArray(pista['envios']) ? (pista['envios'] as unknown[]) : [])
          .filter(esObjeto)
          .flatMap((envio) =>
            typeof envio['destino'] === 'string'
              ? [
                  {
                    destino: envio['destino'],
                    nivel: numero(envio['nivel'], 0.3, LIMITES_MEZCLA.envio),
                  },
                ]
              : [],
          )
          .slice(0, ENVIOS_MAXIMOS),
        efectos: validarHuecos(pista['efectos']),
      };
    })
    .slice(0, PISTAS_MEZCLA_MAXIMAS);
  // Salidas y envíos a pistas que no existen (o que harían un círculo) van al máster
  const resultado: Mezclador = {
    pistas,
    master: {
      volumen: esObjeto(mezclador['master'])
        ? numero(mezclador['master']['volumen'], 0, LIMITES_MEZCLA.volumen)
        : 0,
      efectos: validarHuecos(esObjeto(mezclador['master']) ? mezclador['master']['efectos'] : []),
    },
  };
  for (const pista of pistas) {
    if (pista.salida !== null && !vistos.has(pista.salida)) pista.salida = null;
    pista.envios = pista.envios.filter(
      (envio) => vistos.has(envio.destino) && envio.destino !== pista.id,
    );
  }
  for (const pista of pistas)
    if (cadenaSalida(resultado, pista.id).includes(pista.id)) pista.salida = null;
  // Una mesa con solo los dos buses de antes (de la primera versión de la mesa) pasa a ser
  // la plantilla completa, con el Delay y la Reverb tal como estaban
  if (
    pistas.length === 2 &&
    pistas.every((pista) => pista.id === ID_BUS_1 || pista.id === ID_BUS_2)
  )
    return {
      ...resultado,
      pistas: base.pistas.map((pista) => {
        const guardada = pistas.find((candidata) => candidata.id === pista.id);
        return guardada === undefined
          ? pista
          : { ...guardada, nombre: pista.nombre, color: pista.color, salida: pista.salida };
      }),
    };
  return resultado;
};

export const validarPads = (valor: unknown): ConfiguracionPads => {
  const base = crearConfiguracionPads();
  if (!esObjeto(valor)) return base;
  const bancos = Array.isArray(valor['bancos']) ? (valor['bancos'] as unknown[]) : [];
  const adsrBancos = Array.isArray(valor['adsrBancos']) ? (valor['adsrBancos'] as unknown[]) : [];
  const mezclador = validarMezclador(valor);
  const idsPistas = new Set(mezclador.pistas.map((pista) => pista.id));
  return {
    bancos: BANCOS.map((_, indice) => {
      const pads = bancos[indice];
      return Array.from({ length: PADS_POR_BANCO }, (_, pad) => {
        const validado = validarPad(Array.isArray(pads) ? (pads as unknown[])[pad] : undefined);
        // Un pad que iba a una pista que ya no existe sale por el máster
        return validado.pista !== null && !idsPistas.has(validado.pista)
          ? { ...validado, pista: null }
          : validado;
      });
    }),
    adsrBancos: BANCOS.map((_, indice) => validarAdsr(adsrBancos[indice])),
    adsrGlobal: validarAdsr(valor['adsrGlobal']) ?? base.adsrGlobal,
    mezclador,
  };
};
