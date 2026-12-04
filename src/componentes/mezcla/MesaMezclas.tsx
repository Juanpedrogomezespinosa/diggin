import { useStore } from '@nanostores/react';
import { useEffect, useRef, useState } from 'react';
import { Ruleta } from '@/componentes/ui/Ruleta';
import { claseBoton } from '@/componentes/ui/clases';
import { EFECTOS, crearEfecto, type TipoEfecto } from '@/lib/mezcla/catalogo';
import {
  COLORES_PISTA,
  NEGRO,
  colorPista,
  HUECOS_EFECTO,
  ID_BUS_1,
  ID_BUS_2,
  LIMITES_MEZCLA,
  destinosPosibles,
  type Hueco,
  type Mezclador,
} from '@/lib/mezcla/formato';
import { ARRASTRE_PAD, BANCOS, nombrePad, padArrastrado } from '@/lib/pads/formato';
import {
  $canalElegido,
  $enlazando,
  $padsMarcados,
  $solosMezcla,
  alternarEnlazando,
  enlazarAlCanalElegido,
  enlazarPad,
  alternarSilencioMezcla,
  alternarSoloMezcla,
  anadirPistaMezcla,
  aplicarPlantilla,
  borrarPistaMezcla,
  cambiarEfectoHueco,
  cambiarMezclador,
  cambiarPan,
  cambiarParametro,
  cambiarPistaMezcla,
  cambiarSalida,
  cambiarVolumen,
  moverHueco,
  moverPistaMezcla,
  ponerEfecto,
  ponerEnvio,
  quitarEnvio,
  repartirGrupo,
  type IdCanal,
} from '@/stores/mezcla';
import { $padElegido, bpmDe, escucharGolpes, faderesABuses, nivelMezcla } from '@/stores/pads';
import { EditorEfecto } from '@/componentes/mezcla/EditorEfecto';
import { $proyecto } from '@/stores/sampler';
import { tecladoDe } from '@/stores/ventanas';

// Mesa de mezclas como la de FL: una tira por pista (fader, medidor, panorama, mute y
// solo) y, a la derecha, lo de la pista elegida: sus 8 huecos de efecto, su salida y sus
// envíos.

const clasePequeno = `${claseBoton} !px-2 !py-1 !text-xs`;
const claseActivo = '!border-acento !bg-acento/25';
const claseSelect = 'rounded-md border border-borde-fuerte bg-fondo px-1.5 py-1 text-xs';

const NEGRO_BUS = NEGRO;

/** Efectos de mezcla primero; los de directo (los de la SP-404) después. */
const GRUPOS_EFECTO: { titulo: string; tipos: TipoEfecto[] }[] = [
  {
    titulo: 'Mezcla',
    tipos: ['eq', 'compresor', 'limitador', 'saturacion', 'delay', 'reverb', 'chorus'],
  },
  { titulo: 'Directo', tipos: ['filtroDj', 'isolator', 'lofi', 'vinilo', 'stutter'] },
];

/** Fader: 0 a 1, con el 0 dB en 0,79 y +6 dB arriba del todo (como en las mesas). */
const faderADb = (posicion: number): number =>
  posicion <= 0.001 ? LIMITES_MEZCLA.volumen.minimo : 20 * Math.log10(2 * posicion ** 3);
const dbAFader = (db: number): number =>
  db <= LIMITES_MEZCLA.volumen.minimo ? 0 : Math.min(1, (10 ** (db / 20) / 2) ** (1 / 3));
const textoDb = (db: number): string =>
  db <= LIMITES_MEZCLA.volumen.minimo
    ? '−∞'
    : `${db > 0 ? '+' : ''}${db.toFixed(1).replace('.', ',')}`;
const textoPan = (pan: number): string =>
  Math.abs(pan) < 0.01 ? 'C' : `${Math.round(Math.abs(pan) * 100)} ${pan < 0 ? 'I' : 'D'}`;

/** Medidor de pico: se pinta solo (sin pasar por React) y cae despacio. */
const Medidor = ({ canal }: { canal: IdCanal }) => {
  const barra = useRef<HTMLDivElement>(null);
  const pico = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let cuadro = 0;
    let mostrado = 0;
    let maximo = 0;
    let maximoHasta = 0;
    const pintar = (ahora: number): void => {
      cuadro = requestAnimationFrame(pintar);
      const elemento = barra.current;
      // Escondido (ventana cerrada): no gasta
      if (elemento === null || elemento.offsetParent === null) return;
      const nivel = nivelMezcla(canal);
      mostrado = Math.max(nivel, mostrado * 0.9);
      if (nivel >= maximo || ahora > maximoHasta) {
        maximo = nivel;
        maximoHasta = ahora + 1200;
      }
      // Escala en dB: de -48 a +3
      const alto = (valor: number): number =>
        valor <= 0 ? 0 : Math.min(1, Math.max(0, (20 * Math.log10(valor) + 48) / 51));
      elemento.style.height = `${(1 - alto(mostrado)) * 100}%`;
      if (pico.current !== null) {
        pico.current.style.bottom = `${alto(maximo) * 100}%`;
        pico.current.style.background = maximo >= 1 ? '#ef4444' : '#e5e7eb';
      }
    };
    cuadro = requestAnimationFrame(pintar);
    return () => cancelAnimationFrame(cuadro);
  }, [canal]);
  return (
    <div
      className="relative h-full w-2 overflow-hidden rounded-sm"
      style={{
        background: 'linear-gradient(to top, #22c55e 0%, #22c55e 70%, #facc15 85%, #ef4444 98%)',
      }}
      aria-hidden="true"
    >
      {/* Tapa oscura que baja con el nivel: el degradado queda fijo a todo el alto */}
      <div ref={barra} className="absolute top-0 right-0 left-0 h-full bg-neutral-950" />
      <div ref={pico} className="absolute right-0 left-0 h-px" />
    </div>
  );
};

type PropsTira = {
  canal: IdCanal;
  numero: string;
  nombre: string;
  /** Índice de color, o null en el máster. */
  color: number | null;
  volumen: number;
  pan: number | null;
  silenciada: boolean;
  solo: boolean;
  elegida: boolean;
  salida: string;
  /** Pads que salen por esta tira. */
  pads: readonly Lugar[];
  enlazando: boolean;
};

type Lugar = { banco: number; indice: number };

/** Chips de los pads de una tira (como mucho `maximo`, y «+N»). */
const ChipsPads = ({ pads, maximo }: { pads: readonly Lugar[]; maximo: number }) => (
  <span className="flex w-full flex-wrap justify-center gap-0.5">
    {pads.slice(0, maximo).map((pad) => (
      <span
        key={`${pad.banco}-${pad.indice}`}
        className="rounded-sm bg-black/40 px-0.5 font-mono text-[9px] leading-tight"
      >
        {nombrePad(pad.banco, pad.indice)}
      </span>
    ))}
    {pads.length > maximo && (
      <span className="font-mono text-[9px] text-texto-suave">+{pads.length - maximo}</span>
    )}
  </span>
);

const Tira = ({
  canal,
  numero,
  nombre,
  color,
  volumen,
  pan,
  silenciada,
  solo,
  elegida,
  salida,
  pads,
  enlazando,
}: PropsTira) => {
  const [encima, setEncima] = useState(false);
  return (
    <div
      role="group"
      aria-label={`Pista ${nombre}`}
      onPointerDown={() => $canalElegido.set(canal)}
      // Soltar un pad (de la rejilla de Pads o del Channel Rack) lo enlaza a esta tira
      onDragOver={(evento) => {
        if (!evento.dataTransfer.types.includes(ARRASTRE_PAD)) return;
        evento.preventDefault();
        evento.dataTransfer.dropEffect = 'link';
        setEncima(true);
      }}
      onDragLeave={() => setEncima(false)}
      onDrop={(evento) => {
        setEncima(false);
        const pad = padArrastrado(evento.dataTransfer);
        if (pad === null) return;
        evento.preventDefault();
        enlazarPad(pad.banco, pad.indice, canal);
        $canalElegido.set(canal);
      }}
      className={`flex h-full min-h-[340px] w-[76px] shrink-0 flex-col items-center gap-1.5 rounded-md border px-1 pt-0 pb-1.5 ${
        encima || enlazando
          ? 'border-sky-400 ring-2 ring-sky-400'
          : elegida
            ? 'border-acento'
            : color === NEGRO_BUS
              ? 'border-white/25'
              : 'border-borde'
      } ${silenciada ? 'opacity-60' : ''}`}
      style={{
        // Cada tira lleva su color de fondo, suave; los buses (negros) destacan
        background:
          color === NEGRO_BUS
            ? '#000'
            : color === null
              ? 'var(--color-superficie-alta)'
              : `color-mix(in srgb, ${colorPista(color)} ${elegida ? 22 : 12}%, var(--color-superficie))`,
      }}
    >
      <div
        className="h-1.5 w-full rounded-b-sm"
        style={{
          background: color === null ? '#e5e7eb' : color === NEGRO_BUS ? '#fff' : colorPista(color),
        }}
      />
      <div className="flex w-full items-baseline justify-between px-0.5">
        <span className="font-mono text-[10px] text-texto-suave">{numero}</span>
        {canal !== 'master' && (
          <span className="flex gap-0.5">
            <button
              type="button"
              onClick={() => alternarSilencioMezcla(canal)}
              aria-pressed={silenciada}
              aria-label={`Silenciar ${nombre}`}
              title="Silenciar"
              className={`h-4 w-4 rounded-full border text-[8px] ${
                silenciada ? 'border-borde-fuerte bg-fondo' : 'border-green-700 bg-green-500'
              }`}
            />
            <button
              type="button"
              onClick={(evento) => alternarSoloMezcla(canal, evento.metaKey || evento.ctrlKey)}
              aria-pressed={solo}
              title="Solo (⌘/Ctrl: añadir a los otros solos)"
              className={`h-4 rounded px-1 text-[9px] font-bold ${
                solo ? 'bg-yellow-400 text-black' : 'bg-fondo text-texto-suave'
              }`}
            >
              S
            </button>
          </span>
        )}
      </div>
      <span className="w-full truncate px-0.5 text-center text-[11px] font-medium" title={nombre}>
        {nombre}
      </span>
      {pan === null ? (
        <div className="h-[46px]" />
      ) : (
        <Ruleta
          etiqueta="Pan"
          valor={pan}
          minimo={-1}
          maximo={1}
          porDefecto={0}
          bipolar
          tamano={26}
          formatear={textoPan}
          alCambiar={(valor) => cambiarPan(canal, valor)}
        />
      )}
      <div className="flex min-h-36 flex-1 items-stretch gap-1">
        <Medidor canal={canal} />
        <input
          type="range"
          min={0}
          max={1}
          step={0.002}
          value={dbAFader(volumen)}
          aria-label={`Volumen de ${nombre}`}
          aria-valuetext={`${textoDb(volumen)} dB`}
          title="Doble clic: 0 dB"
          onChange={(evento) => cambiarVolumen(canal, faderADb(Number(evento.target.value)))}
          onDoubleClick={() => cambiarVolumen(canal, 0)}
          className="h-full w-5 cursor-ns-resize accent-[var(--color-acento)]"
          style={{ writingMode: 'vertical-lr', direction: 'rtl' }}
        />
      </div>
      <span className="font-mono text-[10px]">{textoDb(volumen)} dB</span>
      <span
        className="w-full truncate text-center text-[9px] text-texto-suave"
        title={`Sale por: ${salida}`}
      >
        → {salida}
      </span>
      <button
        type="button"
        onClick={() => alternarEnlazando(canal)}
        aria-pressed={enlazando}
        title="Enlazar: cada pad que toques (en la MPD, el teclado o con el ratón) se manda a esta tira. Vuelve a pulsar (o Esc) para terminar"
        className={`w-full rounded-sm border text-[10px] ${
          enlazando
            ? 'animate-pulse border-sky-400 bg-sky-500/30 text-sky-100'
            : 'border-borde-fuerte bg-black/30 text-texto-suave hover:text-texto'
        }`}
      >
        {enlazando ? 'Enlazando…' : '⛓ Enlazar'}
      </button>
      <ChipsPads pads={pads} maximo={6} />
    </div>
  );
};

const nombreCanal = (mezclador: Mezclador, canal: string | null): string =>
  canal === null
    ? 'Máster'
    : (mezclador.pistas.find((pista) => pista.id === canal)?.nombre ?? 'Máster');

/** Un hueco de efecto en la lista de la derecha. */
const FilaHueco = ({
  canal,
  indice,
  hueco,
  abierto,
  alAbrir,
}: {
  canal: IdCanal;
  indice: number;
  hueco: Hueco;
  abierto: boolean;
  alAbrir: () => void;
}) => (
  <li
    className={`flex items-center gap-1 rounded-md border px-1.5 py-1 ${
      abierto ? 'border-acento/70 bg-superficie-alta' : 'border-borde'
    }`}
  >
    <button
      type="button"
      onClick={() =>
        hueco !== null && cambiarEfectoHueco(canal, indice, (e) => ({ ...e, activo: !e.activo }))
      }
      disabled={hueco === null}
      aria-pressed={hueco?.activo ?? false}
      aria-label={`Encender el hueco ${indice + 1}`}
      title="Encender / apagar (bypass)"
      className={`h-3 w-3 shrink-0 rounded-full border ${
        hueco?.activo ? 'border-green-700 bg-green-500' : 'border-borde-fuerte bg-fondo'
      }`}
    />
    <span className="w-3 font-mono text-[10px] text-texto-suave">{indice + 1}</span>
    <select
      className={`${claseSelect} min-w-0 flex-1`}
      value={hueco?.tipo ?? ''}
      aria-label={`Efecto del hueco ${indice + 1}`}
      onChange={(evento) => {
        const valor = evento.target.value;
        ponerEfecto(canal, indice, valor === '' ? null : (valor as TipoEfecto));
        if (valor !== '') alAbrir();
      }}
    >
      <option value="">— vacío —</option>
      {GRUPOS_EFECTO.map((grupo) => (
        <optgroup key={grupo.titulo} label={grupo.titulo}>
          {grupo.tipos.map((tipo) => (
            <option key={tipo} value={tipo}>
              {EFECTOS[tipo].nombre}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
    <button
      type="button"
      onClick={alAbrir}
      disabled={hueco === null}
      aria-pressed={abierto}
      className={`${clasePequeno} !px-1.5 ${abierto ? claseActivo : ''}`}
      title="Ver sus controles"
    >
      ⚙
    </button>
    <button
      type="button"
      onClick={() => moverHueco(canal, indice, indice - 1)}
      disabled={indice === 0}
      aria-label="Subir en la cadena"
      className="px-0.5 text-xs text-texto-suave hover:text-texto disabled:opacity-30"
    >
      ▲
    </button>
    <button
      type="button"
      onClick={() => moverHueco(canal, indice, indice + 1)}
      disabled={indice === HUECOS_EFECTO - 1}
      aria-label="Bajar en la cadena"
      className="px-0.5 text-xs text-texto-suave hover:text-texto disabled:opacity-30"
    >
      ▼
    </button>
  </li>
);

/** Cadenas de partida: rellenan los huecos libres, en orden. */
const cadenaBasica = (canal: IdCanal, huecos: readonly Hueco[]): void => {
  const tipos: TipoEfecto[] =
    canal === 'master' ? ['eq', 'compresor', 'limitador'] : ['eq', 'compresor'];
  const libres = huecos.flatMap((hueco, indice) => (hueco === null ? [indice] : []));
  cambiarMezclador((mezclador) => {
    const rellenar = (actuales: Hueco[]): Hueco[] => {
      const copia = [...actuales];
      tipos.forEach((tipo, n) => {
        const hueco = libres[n];
        if (hueco === undefined) return;
        const efecto = crearEfecto(tipo);
        // En el máster, un compresor suave de «pegamento»: 2:1 que apenas toca
        if (canal === 'master' && tipo === 'compresor')
          efecto.parametros = efecto.parametros.map((valor, i) =>
            i === 0 ? 0.3 : i === 1 ? 0.05 : i === 2 ? 0.05 : i === 3 ? 0.6 : valor,
          );
        copia[hueco] = efecto;
      });
      return copia;
    };
    return canal === 'master'
      ? {
          ...mezclador,
          master: { ...mezclador.master, efectos: rellenar(mezclador.master.efectos) },
        }
      : {
          ...mezclador,
          pistas: mezclador.pistas.map((pista) =>
            pista.id === canal ? { ...pista, efectos: rellenar(pista.efectos) } : pista,
          ),
        };
  });
};

/** Lo de la pista elegida: nombre, color, salida, envíos, pads y efectos. */
/** Pads de una tira, con «×» para mandarlos al máster y un desplegable para añadir más. */
const PadsDeTira = ({
  canal,
  pads,
  conSonido,
}: {
  canal: IdCanal;
  pads: readonly Lugar[];
  conSonido: readonly (Lugar & { nombre: string; canal: IdCanal })[];
}) => (
  <div className="space-y-1.5">
    <div className="flex items-center gap-2 text-xs">
      <span className="w-14 text-texto-suave">Pads</span>
      <select
        className={`${claseSelect} min-w-0 flex-1`}
        value=""
        aria-label="Añadir un pad a esta tira"
        onChange={(evento) => {
          const [banco, indice] = evento.target.value.split('-').map(Number);
          if (banco !== undefined && indice !== undefined && !Number.isNaN(banco))
            enlazarPad(banco, indice, canal);
        }}
      >
        <option value="">+ Añadir pad…</option>
        {conSonido
          .filter((pad) => pad.canal !== canal)
          .map((pad) => (
            <option key={`${pad.banco}-${pad.indice}`} value={`${pad.banco}-${pad.indice}`}>
              {nombrePad(pad.banco, pad.indice)} · {pad.nombre}
            </option>
          ))}
      </select>
    </div>
    {pads.length === 0 ? (
      <p className="pl-16 text-[11px] text-texto-suave">
        Ninguno. Arrastra aquí un pad (de Pads o del Channel Rack), pulsa «⛓ Enlazar» en la tira y
        toca pads, o elige el pad y pulsa ⌘L.
      </p>
    ) : (
      <ul className="flex flex-wrap gap-1 pl-16">
        {pads.map((pad) => (
          <li
            key={`${pad.banco}-${pad.indice}`}
            className="flex items-center gap-1 rounded border border-borde-fuerte bg-fondo px-1.5 py-0.5 text-[11px]"
          >
            <span className="font-mono">{nombrePad(pad.banco, pad.indice)}</span>
            <span className="max-w-24 truncate text-texto-suave">
              {conSonido.find((c) => c.banco === pad.banco && c.indice === pad.indice)?.nombre}
            </span>
            {canal !== 'master' && (
              <button
                type="button"
                onClick={() => enlazarPad(pad.banco, pad.indice, 'master')}
                aria-label={`Quitar ${nombrePad(pad.banco, pad.indice)} (vuelve al máster)`}
                title="Quitar (vuelve al máster)"
                className="text-texto-suave hover:text-red-300"
              >
                ×
              </button>
            )}
          </li>
        ))}
      </ul>
    )}
  </div>
);

const Detalle = ({
  mezclador,
  canal,
  pads,
  conSonido,
  bpm,
}: {
  mezclador: Mezclador;
  canal: IdCanal;
  pads: readonly Lugar[];
  conSonido: readonly (Lugar & { nombre: string; canal: IdCanal })[];
  bpm: number;
}) => {
  const [abierto, setAbierto] = useState(0);
  const pista =
    canal === 'master' ? null : mezclador.pistas.find((candidata) => candidata.id === canal);
  const huecos = canal === 'master' ? mezclador.master.efectos : (pista?.efectos ?? []);
  const hueco = huecos[abierto] ?? null;
  const destinos =
    pista === undefined || pista === null ? [] : destinosPosibles(mezclador, pista.id);
  const indicePista = pista ? mezclador.pistas.indexOf(pista) : -1;

  useEffect(() => setAbierto(0), [canal]);

  return (
    <div className="flex w-96 shrink-0 flex-col gap-3 overflow-y-auto border-l border-borde pl-3">
      {pista === null || pista === undefined ? (
        <div className="space-y-2">
          <p className="text-sm font-semibold">Máster</p>
          <PadsDeTira canal="master" pads={pads} conSonido={conSonido} />
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <input
              className={`${claseSelect} min-w-0 flex-1 !text-sm font-semibold`}
              value={pista.nombre}
              maxLength={30}
              aria-label="Nombre de la pista"
              onChange={(evento) => cambiarPistaMezcla(pista.id, { nombre: evento.target.value })}
            />
            <button
              type="button"
              className={`${clasePequeno} !px-1.5`}
              disabled={indicePista <= 0}
              onClick={() => moverPistaMezcla(pista.id, -1)}
              aria-label="Mover a la izquierda"
            >
              ◀
            </button>
            <button
              type="button"
              className={`${clasePequeno} !px-1.5`}
              disabled={indicePista === mezclador.pistas.length - 1}
              onClick={() => moverPistaMezcla(pista.id, 1)}
              aria-label="Mover a la derecha"
            >
              ▶
            </button>
            <button
              type="button"
              className={`${clasePequeno} !px-1.5 hover:!bg-red-900`}
              onClick={() => borrarPistaMezcla(pista.id)}
              title="Borrar la pista (sus pads pasan al máster). Se puede deshacer"
              aria-label="Borrar la pista"
            >
              ✕
            </button>
          </div>
          <div className="flex gap-1" role="radiogroup" aria-label="Color">
            {COLORES_PISTA.map((color, indice) => (
              <button
                key={color.nombre}
                type="button"
                role="radio"
                aria-checked={pista.color === indice}
                aria-label={color.nombre}
                title={color.nombre}
                onClick={() => cambiarPistaMezcla(pista.id, { color: indice })}
                className={`h-4 w-4 rounded-sm border border-white/30 ${pista.color === indice ? 'ring-2 ring-acento' : ''}`}
                style={{ background: color.hex }}
              />
            ))}
          </div>
          <label className="flex items-center gap-2 text-xs">
            <span className="w-14 text-texto-suave">Sale por</span>
            <select
              className={`${claseSelect} flex-1`}
              value={pista.salida ?? ''}
              onChange={(evento) =>
                cambiarSalida(pista.id, evento.target.value === '' ? null : evento.target.value)
              }
            >
              <option value="">Máster</option>
              {destinos.map((destino) => (
                <option key={destino.id} value={destino.id}>
                  {mezclador.pistas.indexOf(destino) + 1} · {destino.nombre}
                </option>
              ))}
            </select>
          </label>
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs">
              <span className="w-14 text-texto-suave">Envíos</span>
              <select
                className={`${claseSelect} flex-1`}
                value=""
                aria-label="Mandar a otra pista"
                onChange={(evento) => {
                  if (evento.target.value !== '') ponerEnvio(pista.id, evento.target.value, 0.3);
                }}
              >
                <option value="">+ Mandar a… (reverb, delay)</option>
                {destinos
                  .filter(
                    (destino) =>
                      destino.id !== pista.salida &&
                      !pista.envios.some((envio) => envio.destino === destino.id),
                  )
                  .map((destino) => (
                    <option key={destino.id} value={destino.id}>
                      {mezclador.pistas.indexOf(destino) + 1} · {destino.nombre}
                    </option>
                  ))}
              </select>
            </div>
            {pista.envios.length > 0 && (
              <ul className="flex flex-wrap gap-2 pl-16">
                {pista.envios.map((envio) => (
                  <li key={envio.destino} className="flex flex-col items-center">
                    <Ruleta
                      etiqueta={nombreCanal(mezclador, envio.destino)}
                      valor={envio.nivel}
                      minimo={0}
                      maximo={1}
                      porDefecto={0.3}
                      tamano={28}
                      formatear={(v) => `${Math.round(v * 100)} %`}
                      alCambiar={(valor) => ponerEnvio(pista.id, envio.destino, valor)}
                    />
                    <button
                      type="button"
                      className="text-[10px] text-texto-suave hover:text-red-300"
                      onClick={() => quitarEnvio(pista.id, envio.destino)}
                    >
                      quitar
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <PadsDeTira canal={pista.id} pads={pads} conSonido={conSonido} />
        </div>
      )}

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold">Efectos (en orden)</span>
          <button
            type="button"
            className={clasePequeno}
            disabled={huecos.every((h) => h !== null)}
            onClick={() => cadenaBasica(canal, huecos)}
            title={
              canal === 'master'
                ? 'EQ → compresor suave → limitador, en los huecos libres'
                : 'EQ → compresor, en los huecos libres'
            }
          >
            + Cadena básica
          </button>
        </div>
        <ol className="space-y-1">
          {huecos.map((actual, indice) => (
            <FilaHueco
              key={indice}
              canal={canal}
              indice={indice}
              hueco={actual}
              abierto={abierto === indice && actual !== null}
              alAbrir={() => setAbierto(indice)}
            />
          ))}
        </ol>
      </div>

      {hueco !== null && (
        <section
          aria-label={`Efecto ${abierto + 1}: ${EFECTOS[hueco.tipo].nombre}`}
          className="space-y-2 rounded-lg border border-borde p-2"
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                cambiarEfectoHueco(canal, abierto, (e) => ({ ...e, activo: !e.activo }))
              }
              aria-pressed={hueco.activo}
              className={`${clasePequeno} ${hueco.activo ? '!border-green-600 !bg-green-900/60' : ''}`}
              title="Encender / apagar (para comparar con y sin el efecto)"
            >
              {hueco.activo ? '● Encendido' : '○ Apagado'}
            </button>
            <span className="text-sm font-semibold">
              {abierto + 1} · {EFECTOS[hueco.tipo].nombre}
            </span>
          </div>
          <EditorEfecto
            efecto={hueco}
            bpm={bpm}
            alCambiar={(parametro, valor) => cambiarParametro(canal, abierto, parametro, valor)}
          />
        </section>
      )}
    </div>
  );
};

export const MesaMezclas = () => {
  const proyecto = useStore($proyecto);
  const elegido = useStore($canalElegido);
  const solos = useStore($solosMezcla);
  const enlazando = useStore($enlazando);
  const marcados = useStore($padsMarcados);
  const seccion = useRef<HTMLElement>(null);

  useEffect(() => {
    // Modo enlazar: cada pad que se toca va a la tira que está enlazando
    escucharGolpes((_fuente, lugar) => {
      const destino = $enlazando.get();
      if (destino !== null) enlazarPad(lugar.banco, lugar.indice, destino);
    });
    const alPulsar = (evento: KeyboardEvent): void => {
      // En el estudio, las teclas son de la ventana con teclado propio que esté delante
      if (!tecladoDe(null)) return;
      const objetivo = evento.target;
      if (
        objetivo instanceof HTMLElement &&
        (objetivo.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(objetivo.tagName))
      )
        return;
      if (evento.key === 'Escape' && $enlazando.get() !== null) {
        $enlazando.set(null);
        return;
      }
      // ⌘L / Ctrl+L, como en FL: los pads marcados (o el elegido) a la tira elegida
      // Solo con el mezclador a la vista (cerrado está montado, pero escondido)
      if (
        (evento.metaKey || evento.ctrlKey) &&
        evento.key.toLowerCase() === 'l' &&
        seccion.current?.offsetParent !== null
      ) {
        evento.preventDefault();
        const marcadosAhora = $padsMarcados.get();
        enlazarAlCanalElegido(marcadosAhora.length > 0 ? marcadosAhora : [$padElegido.get()]);
      }
    };
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  }, []);

  if (proyecto === null) return null;
  const mezclador = proyecto.pads.mezclador;
  const canal =
    elegido === 'master' || mezclador.pistas.some((pista) => pista.id === elegido)
      ? elegido
      : 'master';
  // Pads con sonido y por qué tira salen
  const conSonido = proyecto.pads.bancos.flatMap((lista, banco) =>
    lista.flatMap((pad, indice) =>
      pad.muestra === null
        ? []
        : [
            {
              banco,
              indice,
              nombre: pad.muestra.nombre,
              canal:
                pad.pista !== null && mezclador.pistas.some((pista) => pista.id === pad.pista)
                  ? pad.pista
                  : 'master',
            },
          ],
    ),
  );
  const padsDe = (id: IdCanal): Lugar[] => conSonido.filter((pad) => pad.canal === id);

  return (
    <section ref={seccion} aria-label="Mesa de mezclas" className="flex h-full flex-col gap-2 p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={clasePequeno} onClick={() => anadirPistaMezcla()}>
          + Pista
        </button>
        <button
          type="button"
          className={clasePequeno}
          onClick={() => {
            aplicarPlantilla();
            faderesABuses();
          }}
          title="Batería (rojo), bajo con distorsión y compresión en paralelo (amarillo), samples (verde), teclas, sintes, cuerdas, vientos y FX (blanco), cada grupo con su bus en negro. Reparte los pads por el nombre de su sonido y pone los buses en los faders 1-4 del banco A de la MPD. Se puede deshacer"
        >
          Plantilla
        </button>
        <span className="mx-1 h-4 w-px bg-borde" />
        <span className="text-xs text-texto-suave">Repartir grupo en pistas con su bus:</span>
        {BANCOS.map((banco, indice) => (
          <button
            key={banco}
            type="button"
            className={clasePequeno}
            onClick={() => repartirGrupo(indice)}
            title={`Una pista por cada pad con sonido del grupo ${banco}, todas saliendo por el bus «Grupo ${banco}»`}
          >
            {banco}
          </button>
        ))}
        {solos.size > 0 && (
          <button
            type="button"
            className={`${clasePequeno} ${claseActivo}`}
            onClick={() => $solosMezcla.set(new Set())}
          >
            Quitar solos
          </button>
        )}
        <span className="ml-auto text-[11px] text-texto-suave">
          Las ruletas de la MPD mueven el primer efecto de {nombreCanal(mezclador, ID_BUS_1)},{' '}
          {nombreCanal(mezclador, ID_BUS_2)} y el máster
        </span>
      </div>
      {(enlazando !== null || marcados.length > 0) && (
        <p
          role="status"
          className="rounded-md border border-sky-500/60 bg-sky-950/60 px-3 py-1.5 text-xs text-sky-100"
        >
          {enlazando !== null
            ? `Enlazando con «${enlazando === 'master' ? 'Máster' : nombreCanal(mezclador, enlazando)}»: toca los pads (MPD, teclado o clic) y cada uno se manda ahí. Esc o «Enlazando…» para terminar.`
            : `${marcados.length} pads marcados (${marcados.map((m) => nombrePad(m.banco, m.indice)).join(', ')}): elige una tira y pulsa ⌘L para enlazarlos a esa y las siguientes.`}
          {marcados.length > 0 && enlazando === null && (
            <button type="button" className="ml-2 underline" onClick={() => $padsMarcados.set([])}>
              desmarcar
            </button>
          )}
        </p>
      )}
      <div className="flex min-h-0 flex-1 gap-3">
        <div className="flex min-w-0 flex-1 items-stretch gap-1 overflow-x-auto pb-1">
          <Tira
            canal="master"
            numero="M"
            nombre="Máster"
            color={null}
            volumen={mezclador.master.volumen}
            pan={null}
            silenciada={false}
            solo={false}
            elegida={canal === 'master'}
            salida="altavoces"
            pads={padsDe('master')}
            enlazando={enlazando === 'master'}
          />
          <span className="mx-1 w-px shrink-0 self-stretch bg-borde-fuerte" />
          {mezclador.pistas.map((pista, indice) => (
            <Tira
              key={pista.id}
              canal={pista.id}
              numero={String(indice + 1)}
              nombre={pista.nombre}
              color={pista.color}
              volumen={pista.volumen}
              pan={pista.pan}
              silenciada={pista.silenciada}
              solo={solos.has(pista.id)}
              elegida={canal === pista.id}
              salida={nombreCanal(mezclador, pista.salida)}
              pads={padsDe(pista.id)}
              enlazando={enlazando === pista.id}
            />
          ))}
          <button
            type="button"
            onClick={() => anadirPistaMezcla()}
            className="h-24 w-[76px] shrink-0 self-start rounded-md border border-dashed border-borde text-2xl text-texto-suave hover:border-acento hover:text-texto"
            aria-label="Añadir una pista"
          >
            +
          </button>
        </div>
        <Detalle
          mezclador={mezclador}
          canal={canal}
          pads={padsDe(canal)}
          conSonido={conSonido}
          bpm={bpmDe(proyecto)}
        />
      </div>
    </section>
  );
};
