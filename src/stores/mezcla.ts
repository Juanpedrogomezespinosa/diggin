import { atom } from 'nanostores';
import { crearEfecto, type Efecto, type TipoEfecto } from '@/lib/mezcla/catalogo';
import {
  COLORES_PISTA,
  ENVIOS_MAXIMOS,
  HUECOS_EFECTO,
  ID_BUS_1,
  ID_BUS_2,
  LIMITES_MEZCLA,
  PISTAS_MEZCLA_MAXIMAS,
  crearMezclador,
  crearPistaMezcla,
  pistaPorNombre,
  destinosPosibles,
  type Hueco,
  type Mezclador,
  type PistaMezcla,
} from '@/lib/mezcla/formato';
import { BANCOS, PADS_POR_BANCO, nombrePad, type RanuraEfecto } from '@/lib/pads/formato';
import { mostrarMensaje } from '@/stores/interfaz';
import { $proyecto, cambiarPads } from '@/stores/sampler';

// Acciones de la mesa de mezclas. Todo va dentro de los pads del proyecto (se guarda y se
// deshace con ellos), salvo los solos, que son de la sesión, como en la playlist.

/** Una pista de la mesa o el máster. */
export type IdCanal = string | 'master';

export const $solosMezcla = atom<ReadonlySet<string>>(new Set());
export const $canalElegido = atom<IdCanal>('master');

const limitar = (valor: number, { minimo, maximo }: { minimo: number; maximo: number }) =>
  Math.min(maximo, Math.max(minimo, valor));

export const cambiarMezclador = (cambio: (mezclador: Mezclador) => Mezclador): void =>
  cambiarPads((pads) => ({ ...pads, mezclador: cambio(pads.mezclador) }));

const mezcladorActual = (): Mezclador | null => $proyecto.get()?.pads.mezclador ?? null;

export const cambiarPistaMezcla = (id: string, cambio: Partial<PistaMezcla>): void =>
  cambiarMezclador((mezclador) => ({
    ...mezclador,
    pistas: mezclador.pistas.map((pista) => (pista.id === id ? { ...pista, ...cambio } : pista)),
  }));

export const cambiarVolumen = (canal: IdCanal, db: number): void => {
  const volumen = limitar(db, LIMITES_MEZCLA.volumen);
  if (canal === 'master')
    cambiarMezclador((mezclador) => ({
      ...mezclador,
      master: { ...mezclador.master, volumen },
    }));
  else cambiarPistaMezcla(canal, { volumen });
};

export const cambiarPan = (id: string, pan: number): void =>
  cambiarPistaMezcla(id, { pan: limitar(pan, LIMITES_MEZCLA.pan) });

export const alternarSilencioMezcla = (id: string): void => {
  const pista = mezcladorActual()?.pistas.find((candidata) => candidata.id === id);
  if (pista !== undefined) cambiarPistaMezcla(id, { silenciada: !pista.silenciada });
};

/** Solo de una pista. `sumar` (⌘/Ctrl) lo añade a los que ya había. */
export const alternarSoloMezcla = (id: string, sumar: boolean): void => {
  const actuales = $solosMezcla.get();
  if (actuales.has(id)) {
    const siguientes = new Set(actuales);
    siguientes.delete(id);
    $solosMezcla.set(sumar ? siguientes : new Set());
  } else $solosMezcla.set(sumar ? new Set([...actuales, id]) : new Set([id]));
};

// --- Pistas ---

const nuevoId = (): string =>
  `pista-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/** Crea una pista al final y la devuelve (null si ya no caben más). */
export const anadirPistaMezcla = (nombre?: string, salida: string | null = null): string | null => {
  const mezclador = mezcladorActual();
  if (mezclador === null) return null;
  if (mezclador.pistas.length >= PISTAS_MEZCLA_MAXIMAS) {
    mostrarMensaje(`La mesa tiene como mucho ${PISTAS_MEZCLA_MAXIMAS} pistas.`);
    return null;
  }
  const id = nuevoId();
  const numero = mezclador.pistas.length + 1;
  cambiarMezclador((actual) => ({
    ...actual,
    pistas: [
      ...actual.pistas,
      {
        ...crearPistaMezcla(id, nombre ?? `Pista ${numero}`, numero % (COLORES_PISTA.length - 1)),
        salida,
      },
    ],
  }));
  $canalElegido.set(id);
  return id;
};

/**
 * Borra una pista: los pads que iban a ella van al máster, las pistas que salían por ella
 * también, y los envíos que recibía desaparecen.
 */
export const borrarPistaMezcla = (id: string): void => {
  cambiarPads((pads) => ({
    ...pads,
    bancos: pads.bancos.map((pads) =>
      pads.map((pad) => (pad.pista === id ? { ...pad, pista: null } : pad)),
    ),
    mezclador: {
      ...pads.mezclador,
      pistas: pads.mezclador.pistas
        .filter((pista) => pista.id !== id)
        .map((pista) => ({
          ...pista,
          salida: pista.salida === id ? null : pista.salida,
          envios: pista.envios.filter((envio) => envio.destino !== id),
        })),
    },
  }));
  if ($canalElegido.get() === id) $canalElegido.set('master');
  if ($solosMezcla.get().has(id)) alternarSoloMezcla(id, true);
};

export const moverPistaMezcla = (id: string, desplazamiento: number): void =>
  cambiarMezclador((mezclador) => {
    const desde = mezclador.pistas.findIndex((pista) => pista.id === id);
    const hasta = desde + desplazamiento;
    if (desde === -1 || hasta < 0 || hasta >= mezclador.pistas.length) return mezclador;
    const pistas = [...mezclador.pistas];
    const [pista] = pistas.splice(desde, 1);
    if (pista !== undefined) pistas.splice(hasta, 0, pista);
    return { ...mezclador, pistas };
  });

/** Por dónde sale una pista: el máster (null) u otra pista, si no hace un círculo. */
export const cambiarSalida = (id: string, salida: string | null): void => {
  const mezclador = mezcladorActual();
  if (mezclador === null) return;
  if (salida !== null && !destinosPosibles(mezclador, id).some((pista) => pista.id === salida))
    return;
  cambiarPistaMezcla(id, {
    salida,
    // Mandar y salir por la misma pista sonaría doble
    envios: (mezclador.pistas.find((pista) => pista.id === id)?.envios ?? []).filter(
      (envio) => envio.destino !== salida,
    ),
  });
};

// --- Envíos ---

export const ponerEnvio = (id: string, destino: string, nivel: number): void => {
  const mezclador = mezcladorActual();
  const pista = mezclador?.pistas.find((candidata) => candidata.id === id);
  if (mezclador === null || pista === undefined) return;
  const existe = pista.envios.some((envio) => envio.destino === destino);
  if (!existe) {
    if (pista.envios.length >= ENVIOS_MAXIMOS) {
      mostrarMensaje(`Una pista manda a ${ENVIOS_MAXIMOS} pistas como mucho.`);
      return;
    }
    if (!destinosPosibles(mezclador, id).some((candidata) => candidata.id === destino)) return;
  }
  const valor = limitar(nivel, LIMITES_MEZCLA.envio);
  cambiarPistaMezcla(id, {
    envios: existe
      ? pista.envios.map((envio) =>
          envio.destino === destino ? { ...envio, nivel: valor } : envio,
        )
      : [...pista.envios, { destino, nivel: valor }],
  });
};

export const quitarEnvio = (id: string, destino: string): void => {
  const pista = mezcladorActual()?.pistas.find((candidata) => candidata.id === id);
  if (pista !== undefined)
    cambiarPistaMezcla(id, { envios: pista.envios.filter((envio) => envio.destino !== destino) });
};

// --- Huecos de efecto ---

const huecosDe = (mezclador: Mezclador, canal: IdCanal): Hueco[] | null =>
  canal === 'master'
    ? mezclador.master.efectos
    : (mezclador.pistas.find((pista) => pista.id === canal)?.efectos ?? null);

const cambiarHuecos = (canal: IdCanal, cambio: (huecos: Hueco[]) => Hueco[]): void =>
  cambiarMezclador((mezclador) =>
    canal === 'master'
      ? { ...mezclador, master: { ...mezclador.master, efectos: cambio(mezclador.master.efectos) } }
      : {
          ...mezclador,
          pistas: mezclador.pistas.map((pista) =>
            pista.id === canal ? { ...pista, efectos: cambio(pista.efectos) } : pista,
          ),
        },
  );

/** Pone un efecto nuevo en un hueco (o lo vacía con null). */
export const ponerEfecto = (canal: IdCanal, hueco: number, tipo: TipoEfecto | null): void =>
  cambiarHuecos(canal, (huecos) =>
    huecos.map((actual, indice) =>
      indice === hueco ? (tipo === null || tipo === 'ninguno' ? null : crearEfecto(tipo)) : actual,
    ),
  );

export const cambiarEfectoHueco = (
  canal: IdCanal,
  hueco: number,
  cambio: (efecto: Efecto) => Efecto,
): void =>
  cambiarHuecos(canal, (huecos) =>
    huecos.map((actual, indice) => (indice === hueco && actual !== null ? cambio(actual) : actual)),
  );

export const cambiarParametro = (
  canal: IdCanal,
  hueco: number,
  parametro: number,
  valor: number,
): void =>
  cambiarEfectoHueco(canal, hueco, (efecto) => ({
    ...efecto,
    parametros: efecto.parametros.map((actual, indice) =>
      indice === parametro ? Math.min(1, Math.max(0, valor)) : actual,
    ),
  }));

/** Cambia un efecto de hueco (el orden de la cadena importa: EQ antes o después del compresor). */
export const moverHueco = (canal: IdCanal, desde: number, hasta: number): void => {
  if (hasta < 0 || hasta >= HUECOS_EFECTO) return;
  cambiarHuecos(canal, (huecos) => {
    const copia = [...huecos];
    const origen = copia[desde] ?? null;
    copia[desde] = copia[hasta] ?? null;
    copia[hasta] = origen;
    return copia;
  });
};

// --- Pads ---

/** Manda un pad a una pista (null = al máster). */
export const asignarPad = (banco: number, indice: number, pista: string | null): void =>
  cambiarPads((pads) => ({
    ...pads,
    bancos: pads.bancos.map((lista, b) =>
      b !== banco ? lista : lista.map((pad, i) => (i === indice ? { ...pad, pista } : pad)),
    ),
  }));

/**
 * Reparte un grupo de pads en la mesa: una pista por cada pad con sonido, todas saliendo
 * por un bus del grupo («Grupo A»), para tratarlas a la vez (compresor de batería, volumen
 * del grupo…). Si el grupo ya tenía su bus, se reutiliza.
 */
export const repartirGrupo = (banco: number): void => {
  const proyecto = $proyecto.get();
  if (proyecto === null) return;
  const pads = proyecto.pads.bancos[banco] ?? [];
  const conSonido = pads.flatMap((pad, indice) => (pad.muestra === null ? [] : [{ pad, indice }]));
  if (conSonido.length === 0) {
    mostrarMensaje(`El grupo ${BANCOS[banco] ?? ''} no tiene pads con sonido.`);
    return;
  }
  const mezclador = proyecto.pads.mezclador;
  const nombreBus = `Grupo ${BANCOS[banco] ?? banco + 1}`;
  const busExistente = mezclador.pistas.find((pista) => pista.nombre === nombreBus);
  const nuevas = conSonido.filter(({ pad }) => pad.pista === null).length + (busExistente ? 0 : 1);
  if (mezclador.pistas.length + nuevas > PISTAS_MEZCLA_MAXIMAS) {
    mostrarMensaje(`No caben ${nuevas} pistas más en la mesa (máximo ${PISTAS_MEZCLA_MAXIMAS}).`);
    return;
  }
  const idBus = busExistente?.id ?? nuevoId();
  const color = (banco * 2 + 1) % (COLORES_PISTA.length - 1);
  const creadas: PistaMezcla[] = [];
  const asignaciones = new Map<number, string>();
  for (const { pad, indice } of conSonido) {
    // Los pads que ya tenían pista se quedan en ella
    if (pad.pista !== null && mezclador.pistas.some((pista) => pista.id === pad.pista)) continue;
    const id = `${nuevoId()}-${indice}`;
    creadas.push({
      ...crearPistaMezcla(
        id,
        `${nombrePad(banco, indice)} ${pad.muestra?.nombre ?? ''}`.trim().slice(0, 30),
        color,
      ),
      salida: idBus,
    });
    asignaciones.set(indice, id);
  }
  cambiarPads((actuales) => ({
    ...actuales,
    bancos: actuales.bancos.map((lista, b) =>
      b !== banco
        ? lista
        : lista.map((pad, i) => {
            const pista = asignaciones.get(i);
            return pista === undefined ? pad : { ...pad, pista };
          }),
    ),
    mezclador: {
      ...actuales.mezclador,
      pistas: [
        ...actuales.mezclador.pistas,
        ...(busExistente ? [] : [crearPistaMezcla(idBus, nombreBus, color)]),
        ...creadas,
      ],
    },
  }));
  mostrarMensaje(`${creadas.length} pistas nuevas saliendo por «${nombreBus}».`);
};

/** Pads (como «A1») que van a una pista. */
export const padsDePista = (id: string): string[] => {
  const proyecto = $proyecto.get();
  if (proyecto === null) return [];
  return proyecto.pads.bancos.flatMap((pads, banco) =>
    pads.flatMap((pad, indice) =>
      pad.pista === id && indice < PADS_POR_BANCO ? [nombrePad(banco, indice)] : [],
    ),
  );
};

// --- Ruletas de la MPD: el primer hueco de «Bus 1», «Bus 2» y el máster ---

const canalDeRanura = (ranura: RanuraEfecto): IdCanal =>
  ranura === 'master' ? 'master' : ranura === 'bus1' ? ID_BUS_1 : ID_BUS_2;

export const cambiarEfectoRanura = (ranura: RanuraEfecto, cambio: (efecto: Efecto) => Efecto) =>
  cambiarEfectoHueco(canalDeRanura(ranura), 0, cambio);

export const cambiarVolumenRanura = (ranura: RanuraEfecto, db: number): void => {
  const canal = canalDeRanura(ranura);
  const mezclador = mezcladorActual();
  if (mezclador !== null && (canal === 'master' || huecosDe(mezclador, canal) !== null))
    cambiarVolumen(canal, db);
};

// --- Plantilla ---

/**
 * Pone la mesa de la plantilla (grupos de colores con sus buses) y manda cada pad con
 * sonido a su pista por el nombre: «Bombo» al bombo, «Charles abierto» al open hat, los
 * cortes del sample a «Sample»… Delay y Reverb conservan sus ajustes (son los de las
 * ruletas de la MPD). Se puede deshacer.
 */
export const aplicarPlantilla = (): void => {
  const proyecto = $proyecto.get();
  if (proyecto === null) return;
  const anterior = proyecto.pads.mezclador;
  const plantilla = crearMezclador();
  const pistas = plantilla.pistas.map((pista) => {
    const previa = anterior.pistas.find((candidata) => candidata.id === pista.id);
    // Delay y Reverb (las de la MPD) se quedan como estaban, ahora saliendo por el bus FX
    return previa !== undefined && (pista.id === ID_BUS_1 || pista.id === ID_BUS_2)
      ? { ...previa, nombre: pista.nombre, color: pista.color, salida: pista.salida }
      : pista;
  });
  const ids = new Set(pistas.map((pista) => pista.id));
  const cortes = new Set(proyecto.cortes.map((corte) => corte.id));
  let asignados = 0;
  cambiarPads((pads) => ({
    ...pads,
    bancos: pads.bancos.map((lista) =>
      lista.map((pad) => {
        if (pad.muestra === null)
          return pad.pista !== null && !ids.has(pad.pista) ? { ...pad, pista: null } : pad;
        const pista = pistaPorNombre(pad.muestra.nombre, cortes.has(pad.muestra.corte));
        if (pista !== null) asignados += 1;
        return {
          ...pad,
          pista: pista ?? (pad.pista !== null && ids.has(pad.pista) ? pad.pista : null),
        };
      }),
    ),
    mezclador: { pistas, master: anterior.master },
  }));
  $solosMezcla.set(new Set());
  $canalElegido.set('master');
  mostrarMensaje(
    `Plantilla puesta: ${pistas.length} pistas y ${asignados} pads repartidos por su nombre. ⌘Z para deshacer.`,
  );
};

// --- Enlazar pads con la mesa ---

/** Tira en modo «enlazar»: cada pad que suena (MPD, teclado o clic) se manda a ella. */
export const $enlazando = atom<IdCanal | null>(null);

/** Pads marcados en el Channel Rack (⇧ + clic en el nombre), para enlazarlos con ⌘L. */
export const $padsMarcados = atom<readonly { banco: number; indice: number }[]>([]);

export const alternarEnlazando = (canal: IdCanal): void =>
  $enlazando.set($enlazando.get() === canal ? null : canal);

export const alternarPadMarcado = (banco: number, indice: number): void => {
  const actuales = $padsMarcados.get();
  const esta = actuales.some((lugar) => lugar.banco === banco && lugar.indice === indice);
  $padsMarcados.set(
    esta
      ? actuales.filter((lugar) => lugar.banco !== banco || lugar.indice !== indice)
      : [...actuales, { banco, indice }],
  );
};

/** Manda un pad a una tira (el máster incluido). */
export const enlazarPad = (banco: number, indice: number, canal: IdCanal): void =>
  asignarPad(banco, indice, canal === 'master' ? null : canal);

/**
 * ⌘L, como en FL: los pads van a la tira elegida. Si son varios (marcados en el Channel
 * Rack), cada uno a una tira, de esa en adelante, por orden.
 */
export const enlazarAlCanalElegido = (pads: readonly { banco: number; indice: number }[]): void => {
  const mezclador = mezcladorActual();
  if (mezclador === null || pads.length === 0) return;
  const canal = $canalElegido.get();
  if (pads.length === 1 || canal === 'master') {
    for (const pad of pads) enlazarPad(pad.banco, pad.indice, canal);
    mostrarMensaje(
      `${pads.map((pad) => nombrePad(pad.banco, pad.indice)).join(', ')} → ${
        canal === 'master'
          ? 'Máster'
          : (mezclador.pistas.find((pista) => pista.id === canal)?.nombre ?? '')
      }`,
    );
    return;
  }
  const desde = mezclador.pistas.findIndex((pista) => pista.id === canal);
  const destinos = mezclador.pistas.slice(desde, desde + pads.length);
  cambiarPads((actuales) => ({
    ...actuales,
    bancos: actuales.bancos.map((lista, b) =>
      lista.map((pad, i) => {
        const posicion = pads.findIndex((lugar) => lugar.banco === b && lugar.indice === i);
        const destino = destinos[posicion];
        return posicion === -1 || destino === undefined ? pad : { ...pad, pista: destino.id };
      }),
    ),
  }));
  mostrarMensaje(
    `${Math.min(pads.length, destinos.length)} pads enlazados a tiras seguidas desde «${
      destinos[0]?.nombre ?? ''
    }».`,
  );
  $padsMarcados.set([]);
};
