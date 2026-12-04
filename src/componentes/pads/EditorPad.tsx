import { useStore } from '@nanostores/react';
import { useState } from 'react';
import { NavegadorSonidos } from '@/componentes/pads/NavegadorSonidos';
import { RecortePad } from '@/componentes/pads/RecortePad';
import { esAudioKit } from '@/lib/secuenciador/kit';
import { nombreNota } from '@/lib/pads/midi';
import { Deslizador } from '@/componentes/ui/controles';
import { claseBoton, clasePanel } from '@/componentes/ui/clases';
import {
  BANCOS,
  BUSES,
  ETIQUETAS_BUS,
  ETIQUETAS_FILTRO_PAD,
  ETIQUETAS_MODO_DISPARO,
  FILTROS_PAD,
  GRUPOS_CORTE,
  LIMITES_PAD,
  MODOS_DISPARO,
  adsrEfectiva,
  nombrePad,
  type Adsr,
} from '@/lib/pads/formato';
import {
  $ajustesCopiados,
  $fijarElegido,
  $padElegido,
  ajustesAlBanco,
  cambiarAdsrBanco,
  cambiarAdsrGlobal,
  cambiarPad,
  copiarAjustes,
  muestraVigente,
  pegarAjustes,
  ponerSonidoEnPad,
  pulsarPad,
  soltarPad,
  vaciarPad,
} from '@/stores/pads';
import { $proyecto, asignarCorteAPad, cambiarSecuenciador, esArchivoAudio } from '@/stores/sampler';

const claseSelect = 'w-full rounded-md border border-borde-fuerte bg-fondo px-2 py-1 text-sm';
const segundos = (valor: number): string =>
  valor < 1 ? `${Math.round(valor * 1000)} ms` : `${valor.toFixed(2).replace('.', ',')} s`;
const db = (valor: number): string =>
  valor <= LIMITES_PAD.volumen.minimo
    ? '−∞'
    : `${valor > 0 ? '+' : ''}${valor.toFixed(1).replace('.', ',')} dB`;

/** Tiempos de la envolvente: el deslizador va de 0 a 1 y el tiempo crece al cuadrado. */
const MAXIMOS_TIEMPO = { ataque: 2, decaimiento: 4, liberacion: 4 } as const;

type PropsEnvolvente = { adsr: Adsr; alCambiar: (adsr: Adsr) => void };

const Envolvente = ({ adsr, alCambiar }: PropsEnvolvente) => {
  const tiempo = (clave: keyof typeof MAXIMOS_TIEMPO, etiqueta: string) => (
    <Deslizador
      etiqueta={etiqueta}
      valor={Math.sqrt(adsr[clave] / MAXIMOS_TIEMPO[clave])}
      minimo={0}
      maximo={1}
      paso={0.001}
      formatear={(v) => segundos(v ** 2 * MAXIMOS_TIEMPO[clave])}
      alCambiar={(v) =>
        alCambiar({ ...adsr, [clave]: Math.round(v ** 2 * MAXIMOS_TIEMPO[clave] * 1000) / 1000 })
      }
    />
  );
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {tiempo('ataque', 'Ataque')}
      {tiempo('decaimiento', 'Decaimiento')}
      <Deslizador
        etiqueta="Sostenido"
        valor={adsr.sostenido}
        minimo={0}
        maximo={1}
        paso={0.01}
        formatear={(v) => `${Math.round(v * 100)} %`}
        alCambiar={(v) => alCambiar({ ...adsr, sostenido: v })}
      />
      {tiempo('liberacion', 'Liberación')}
    </div>
  );
};

const NIVELES = ['pad', 'banco', 'global'] as const;
type Nivel = (typeof NIVELES)[number];

/** Ajustes del pad elegido: su corte, su sonido y su envolvente. */
export const EditorPad = () => {
  const proyecto = useStore($proyecto);
  const lugar = useStore($padElegido);
  const copiados = useStore($ajustesCopiados);
  const fijado = useStore($fijarElegido);
  const [nivel, setNivel] = useState<Nivel>('pad');
  const [navegando, setNavegando] = useState(false);
  const [soltando, setSoltando] = useState(false);
  if (proyecto === null) return null;
  const pad = proyecto.pads.bancos[lugar.banco]?.[lugar.indice];
  if (pad === undefined) return null;
  const muestra = muestraVigente(proyecto, pad);
  const esKit = muestra !== null && esAudioKit(muestra.audio);
  // Sonido suelto: un archivo puesto en el pad, sin corte en el sampler
  const esSuelto = muestra !== null && !esKit && muestra.corte === '';
  const silenciado = proyecto.secuenciador.silenciados[lugar.banco]?.[lugar.indice] === true;
  const alternarSilencio = (): void =>
    cambiarSecuenciador((config) => ({
      ...config,
      silenciados: config.silenciados.map((lista, b) =>
        b !== lugar.banco ? lista : lista.map((valor, i) => (i === lugar.indice ? !valor : valor)),
      ),
    }));
  const nombre = nombrePad(lugar.banco, lugar.indice);
  const adsrBanco = proyecto.pads.adsrBancos[lugar.banco] ?? null;
  const letraBanco = BANCOS[lugar.banco] ?? '?';
  const cambiar = (cambio: Partial<typeof pad>): void =>
    cambiarPad(lugar, (actual) => ({ ...actual, ...cambio }));

  const etiquetaNivel: Record<Nivel, string> = {
    pad: `Pad ${nombre}`,
    banco: `Banco ${letraBanco}`,
    global: 'Global',
  };
  const heredada = adsrEfectiva(proyecto.pads, lugar.banco, pad);

  return (
    <section
      aria-labelledby="titulo-editor-pad"
      className={`${clasePanel} !space-y-4 ${soltando ? 'outline-2 outline-acento' : ''}`}
      onDragOver={(evento) => {
        if (!evento.dataTransfer.types.includes('Files')) return;
        evento.preventDefault();
        setSoltando(true);
      }}
      onDragLeave={(evento) => {
        if (!evento.currentTarget.contains(evento.relatedTarget as Node | null)) setSoltando(false);
      }}
      onDrop={(evento) => {
        const archivo = [...evento.dataTransfer.files].find(esArchivoAudio);
        setSoltando(false);
        if (archivo === undefined) return;
        evento.preventDefault();
        void ponerSonidoEnPad(lugar, { tipo: 'archivo', archivo });
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="titulo-editor-pad" className="text-lg font-semibold">
          Pad {nombre}
        </h2>
        <button
          type="button"
          className={`${claseBoton} !px-2 !py-1 !text-xs`}
          disabled={muestra === null}
          onPointerDown={() => pulsarPad('editor', lugar, 100)}
          onPointerUp={() => soltarPad('editor')}
          onPointerLeave={() => soltarPad('editor')}
        >
          ▶ Escuchar
        </button>
        <button
          type="button"
          className={`${claseBoton} !px-2 !py-1 !text-xs`}
          disabled={pad.muestra === null}
          onClick={() => vaciarPad(lugar)}
        >
          Vaciar
        </button>
        <button
          type="button"
          className={`${claseBoton} !px-2 !py-1 !text-xs ${navegando ? '!border-acento !bg-acento/25' : ''}`}
          aria-expanded={navegando}
          onClick={() => setNavegando(!navegando)}
          title="Pon otro sonido (del kit, de tus cortes o de un archivo) sin perder los ajustes. También puedes soltar un archivo de audio encima de este panel"
        >
          ⇄ Cambiar sonido
        </button>
        <button
          type="button"
          className={`${claseBoton} !px-2 !py-1 !text-xs ${silenciado ? '!border-red-500 !bg-red-950 text-red-200' : ''}`}
          aria-pressed={silenciado}
          onClick={alternarSilencio}
          title="Silencia el pad en los patrones del secuenciador (es el punto de su fila en el Channel Rack). Al tocarlo a mano sigue sonando"
        >
          {silenciado ? 'Silenciado' : 'Mute'}
        </button>
        <button
          type="button"
          className={`${claseBoton} !px-2 !py-1 !text-xs ${fijado ? '!border-acento !bg-acento/25' : ''}`}
          aria-pressed={fijado}
          onClick={() => $fijarElegido.set(!fijado)}
          title="Sin fijar, el editor sigue al último pad que tocas. Fijado, se queda en este aunque toques otros"
        >
          {fijado ? '🔒 Fijado' : 'Sigue lo que tocas'}
        </button>
        <div
          role="group"
          aria-label="Ajustes del pad"
          className="ml-auto flex flex-wrap items-center gap-1"
          title="Los ajustes son el sonido del pad: volumen, tono, filtro, envolvente, modo, bus… sin la muestra, su recorte ni el grupo"
        >
          <button
            type="button"
            className={`${claseBoton} !px-2 !py-1 !text-xs`}
            onClick={() => copiarAjustes(lugar)}
          >
            Copiar ajustes
          </button>
          <button
            type="button"
            className={`${claseBoton} !px-2 !py-1 !text-xs`}
            disabled={copiados === null}
            onClick={() => pegarAjustes(lugar)}
          >
            {copiados === null
              ? 'Pegar ajustes'
              : `Pegar los de ${nombrePad(copiados.desde.banco, copiados.desde.indice)}`}
          </button>
          <button
            type="button"
            className={`${claseBoton} !px-2 !py-1 !text-xs`}
            onClick={() => ajustesAlBanco(lugar)}
          >
            Ajustes a todo el banco {letraBanco}
          </button>
        </div>
      </div>

      {navegando && <NavegadorSonidos lugar={lugar} alCerrar={() => setNavegando(false)} />}

      <label className="block space-y-1 text-sm">
        <span className="text-texto-suave">Corte</span>
        <select
          className={claseSelect}
          value={muestra?.vinculada === true ? muestra.corte : ''}
          onChange={(evento) => {
            if (evento.target.value === '') vaciarPad(lugar);
            else asignarCorteAPad(evento.target.value, lugar);
          }}
        >
          <option value="">
            {esKit
              ? `Kit: ${muestra.nombre}`
              : esSuelto
                ? `Sonido: ${muestra.nombre}`
                : muestra !== null && !muestra.vinculada
                  ? `${muestra.nombre} (desvinculado)`
                  : 'Vacío'}
          </option>
          {proyecto.cortes.map((corte) => (
            <option key={corte.id} value={corte.id}>
              {corte.nombre} · {(corte.fin - corte.inicio).toFixed(3).replace('.', ',')} s
            </option>
          ))}
        </select>
        {muestra !== null && !muestra.vinculada && !esKit && !esSuelto && (
          <span className="block text-xs text-aviso">
            Ese corte ya no está en el sampler: el pad suena con el tramo que se guardó al
            asignarlo.
          </span>
        )}
      </label>

      {muestra !== null && <RecortePad lugar={lugar} recorte={pad.recorte} reverse={pad.reverse} />}

      <div className="grid gap-x-6 gap-y-3 md:grid-cols-2">
        <Deslizador
          etiqueta="Volumen"
          valor={pad.volumen}
          minimo={LIMITES_PAD.volumen.minimo}
          maximo={LIMITES_PAD.volumen.maximo}
          paso={0.5}
          formatear={db}
          alCambiar={(volumen) => cambiar({ volumen })}
        />
        <Deslizador
          etiqueta="Panorama"
          valor={pad.pan}
          minimo={-1}
          maximo={1}
          paso={0.01}
          formatear={(v) =>
            Math.abs(v) < 0.01
              ? 'centro'
              : `${Math.round(Math.abs(v) * 100)} % ${v < 0 ? 'izq.' : 'der.'}`
          }
          alCambiar={(pan) => cambiar({ pan })}
        />
        <Deslizador
          etiqueta="Tono"
          valor={pad.semitonos}
          minimo={LIMITES_PAD.semitonos.minimo}
          maximo={LIMITES_PAD.semitonos.maximo}
          formatear={(v) => `${v > 0 ? '+' : ''}${v} st`}
          alCambiar={(semitonos) => cambiar({ semitonos })}
          ayuda="Como en la SP-404: más agudo, más rápido."
        />
        <Deslizador
          etiqueta="Afinación fina"
          valor={pad.afinacion}
          minimo={LIMITES_PAD.afinacion.minimo}
          maximo={LIMITES_PAD.afinacion.maximo}
          formatear={(v) => `${v > 0 ? '+' : ''}${v} cents`}
          alCambiar={(afinacion) => cambiar({ afinacion })}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="space-y-1 text-sm">
          <span className="text-texto-suave">Nota raíz</span>
          <select
            className={claseSelect}
            value={pad.notaRaiz}
            onChange={(evento) => cambiar({ notaRaiz: Number(evento.target.value) })}
            title="La nota en la que suena el sample tal cual. El piano roll y el modo teclado nombran las notas a partir de ella"
          >
            {Array.from(
              { length: LIMITES_PAD.notaRaiz.maximo - LIMITES_PAD.notaRaiz.minimo + 1 },
              (_, i) => LIMITES_PAD.notaRaiz.maximo - i,
            ).map((nota) => (
              <option key={nota} value={nota}>
                {nombreNota(nota)}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="text-texto-suave">Modo</span>
          <select
            className={claseSelect}
            value={pad.modo}
            onChange={(evento) =>
              cambiar({ modo: MODOS_DISPARO.find((m) => m === evento.target.value) ?? 'unaVez' })
            }
          >
            {MODOS_DISPARO.map((valor) => (
              <option key={valor} value={valor}>
                {ETIQUETAS_MODO_DISPARO[valor]}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="text-texto-suave">Grupo de corte</span>
          <select
            className={claseSelect}
            value={pad.grupo}
            onChange={(evento) => cambiar({ grupo: Number(evento.target.value) })}
            title="Los pads del mismo grupo se cortan entre sí, como un charles abierto y uno cerrado"
          >
            <option value={0}>Ninguno</option>
            {Array.from({ length: GRUPOS_CORTE }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                Grupo {i + 1}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="text-texto-suave">Sale por</span>
          <select
            className={claseSelect}
            value={pad.bus}
            onChange={(evento) =>
              cambiar({ bus: BUSES.find((b) => b === evento.target.value) ?? 'ninguno' })
            }
          >
            {BUSES.map((valor) => (
              <option key={valor} value={valor}>
                {ETIQUETAS_BUS[valor]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-end gap-2 pb-1 text-sm">
          <input
            type="checkbox"
            className="accent-acento"
            checked={pad.reverse}
            onChange={(evento) => cambiar({ reverse: evento.target.checked })}
          />
          Reverse
        </label>
      </div>

      <div className="grid gap-x-6 gap-y-3 md:grid-cols-3">
        <label className="space-y-1 text-sm">
          <span className="text-texto-suave">Filtro</span>
          <select
            className={claseSelect}
            value={pad.filtro}
            onChange={(evento) =>
              cambiar({ filtro: FILTROS_PAD.find((f) => f === evento.target.value) ?? 'ninguno' })
            }
          >
            {FILTROS_PAD.map((valor) => (
              <option key={valor} value={valor}>
                {ETIQUETAS_FILTRO_PAD[valor]}
              </option>
            ))}
          </select>
        </label>
        <Deslizador
          etiqueta="Frecuencia"
          valor={Math.log(pad.frecuencia / 20) / Math.log(1000)}
          minimo={0}
          maximo={1}
          paso={0.001}
          formatear={() =>
            pad.frecuencia >= 1000
              ? `${(pad.frecuencia / 1000).toFixed(1).replace('.', ',')} kHz`
              : `${pad.frecuencia} Hz`
          }
          alCambiar={(v) => cambiar({ frecuencia: Math.round(20 * 1000 ** v) })}
        />
        <Deslizador
          etiqueta="Resonancia"
          valor={pad.resonancia}
          minimo={LIMITES_PAD.resonancia.minimo}
          maximo={12}
          paso={0.1}
          formatear={(v) => v.toFixed(1).replace('.', ',')}
          alCambiar={(resonancia) => cambiar({ resonancia })}
        />
      </div>

      <div className="space-y-3 rounded-lg border border-borde p-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold">Envolvente (ADSR)</h3>
          <div role="tablist" className="flex">
            {NIVELES.map((valor, indice) => (
              <button
                key={valor}
                type="button"
                role="tab"
                aria-selected={nivel === valor}
                onClick={() => setNivel(valor)}
                className={`${claseBoton} !px-2 !py-1 !text-xs ${indice === 0 ? '!rounded-r-none' : indice === 2 ? '-ml-px !rounded-l-none' : '-ml-px !rounded-none'} ${
                  nivel === valor ? '!border-acento !bg-acento/20' : ''
                }`}
              >
                {etiquetaNivel[valor]}
              </button>
            ))}
          </div>
        </div>
        {nivel === 'pad' && (
          <>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-acento"
                checked={pad.adsr !== null}
                onChange={(evento) => cambiar({ adsr: evento.target.checked ? heredada : null })}
              />
              Envolvente propia (si no, usa la del banco {letraBanco}
              {adsrBanco === null ? ', que usa la global' : ''})
            </label>
            {pad.adsr !== null ? (
              <Envolvente adsr={pad.adsr} alCambiar={(adsr) => cambiar({ adsr })} />
            ) : (
              <p className="text-xs text-texto-suave">
                Ahora: ataque {segundos(heredada.ataque)} · decaimiento{' '}
                {segundos(heredada.decaimiento)} · sostenido {Math.round(heredada.sostenido * 100)}{' '}
                % · liberación {segundos(heredada.liberacion)}
              </p>
            )}
          </>
        )}
        {nivel === 'banco' && (
          <>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-acento"
                checked={adsrBanco !== null}
                onChange={(evento) =>
                  cambiarAdsrBanco(
                    lugar.banco,
                    evento.target.checked ? proyecto.pads.adsrGlobal : null,
                  )
                }
              />
              Envolvente propia del banco {letraBanco} (si no, usa la global)
            </label>
            {adsrBanco !== null && (
              <Envolvente
                adsr={adsrBanco}
                alCambiar={(adsr) => cambiarAdsrBanco(lugar.banco, adsr)}
              />
            )}
          </>
        )}
        {nivel === 'global' && (
          <>
            <p className="text-xs text-texto-suave">
              La usan todos los pads y bancos que no tienen la suya.
            </p>
            <Envolvente adsr={proyecto.pads.adsrGlobal} alCambiar={cambiarAdsrGlobal} />
          </>
        )}
        <p className="text-xs text-texto-suave">
          En "Una vez" la liberación se aplica al final del sonido; en "Mientras pulsas" y "Bucle",
          al soltar o parar.
        </p>
      </div>
    </section>
  );
};
