import { useStore } from '@nanostores/react';
import { claseBoton, clasePanel } from '@/componentes/ui/clases';
import { BANCOS, RANURAS_EFECTO } from '@/lib/pads/formato';
import {
  ACCIONES,
  ALTERNABLES,
  CICLABLES,
  DESTINOS_FADERS_BUSES,
  PASOS_ASISTENTE,
  PROPIEDADES_PAD,
  asignacionDe,
  claveDestino,
  describirControl,
  describirDestino,
  nombreNota,
  type Destino,
} from '@/lib/pads/midi';
import {
  $aprendiendo,
  $asistente,
  $detectandoPads,
  $idSalidaReloj,
  $mapa,
  $midi,
  $monitor,
  aprender,
  cancelarAsistente,
  conectarMidi,
  detectarPads,
  elegirSalidaReloj,
  empezarAsistente,
  olvidarAsignacion,
  restablecerMapa,
  siguientePasoAsistente,
} from '@/stores/pads';

const clasePequeno = `${claseBoton} !px-2 !py-1 !text-xs`;

/** Todo lo que se puede asignar a un control, por grupos. */
const GRUPOS_DESTINOS: { titulo: string; destinos: Destino[] }[] = [
  ...RANURAS_EFECTO.map((ranura) => ({
    titulo:
      ranura === 'master'
        ? 'Máster (1.er efecto)'
        : ranura === 'bus1'
          ? 'Delay (1.er efecto)'
          : 'Reverb (1.er efecto)',
    destinos: [
      { tipo: 'efecto', ranura, parametro: 0 },
      { tipo: 'efecto', ranura, parametro: 1 },
      { tipo: 'efecto', ranura, parametro: 2 },
      { tipo: 'volumenRanura', ranura },
      { tipo: 'activarEfecto', ranura },
    ] satisfies Destino[],
  })),
  { titulo: 'Buses de la mesa', destinos: DESTINOS_FADERS_BUSES },
  {
    titulo: 'Pad elegido',
    destinos: PROPIEDADES_PAD.map((propiedad) => ({ tipo: 'padElegido', propiedad })),
  },
  {
    titulo: 'Modos y botones',
    destinos: [
      ...ALTERNABLES.map((que): Destino => ({ tipo: 'alternar', que })),
      ...CICLABLES.map((que): Destino => ({ tipo: 'ciclar', que })),
      { tipo: 'repeat', propiedad: 'division' },
      { tipo: 'repeat', propiedad: 'swing' },
      { tipo: 'panico' },
    ],
  },
  {
    titulo: 'Transporte y secuenciador',
    destinos: [
      { tipo: 'transporte', accion: 'play' },
      { tipo: 'transporte', accion: 'stop' },
      { tipo: 'transporte', accion: 'grabar' },
      ...ACCIONES.map((que): Destino => ({ tipo: 'accion', que })),
    ],
  },
];

/** Conexión MIDI, mapeo de la MPD226, MIDI learn y monitor. */
export const PanelMidi = () => {
  const midi = useStore($midi);
  const mapa = useStore($mapa);
  const aprendiendo = useStore($aprendiendo);
  const asistente = useStore($asistente);
  const detectando = useStore($detectandoPads);
  const monitor = useStore($monitor);
  const salidaReloj = useStore($idSalidaReloj);
  const paso = asistente === null ? undefined : PASOS_ASISTENTE[asistente.paso];
  const ultimaNota = mapa.notaBase + BANCOS.length * 16 - 1;

  return (
    <section aria-labelledby="titulo-midi" className={`${clasePanel} !space-y-4`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="titulo-midi" className="text-lg font-semibold">
          MIDI · Akai MPD226
        </h2>
        {midi.tipo === 'listo' ? (
          <span className="text-xs text-texto-suave">
            {midi.entradas.length === 0
              ? 'No hay ningún controlador conectado.'
              : `Conectado: ${midi.entradas.join(', ')}`}
          </span>
        ) : midi.tipo === 'sinSoporte' ? (
          <span className="text-xs text-aviso">
            Este navegador no tiene MIDI. Usa Chrome, Edge u Opera.
          </span>
        ) : midi.tipo === 'denegado' ? (
          <span className="text-xs text-aviso">
            Sin permiso para el MIDI: actívalo en la barra de direcciones.
          </span>
        ) : (
          <button type="button" className={clasePequeno} onClick={() => void conectarMidi(false)}>
            {midi.tipo === 'pidiendo' ? 'Conectando…' : 'Conectar MIDI'}
          </button>
        )}
        {midi.tipo === 'listo' && !midi.sysex && (
          <button
            type="button"
            className={clasePequeno}
            onClick={() => void conectarMidi(true)}
            title="Chrome pide un permiso aparte para los mensajes SysEx"
          >
            Permitir el transporte MMC
          </button>
        )}
      </div>

      {midi.tipo === 'listo' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            <div className="space-y-1 rounded-lg border border-borde p-3 text-sm">
              <p>
                <span className="font-medium">Pads:</span> notas {mapa.notaBase} (
                {nombreNota(mapa.notaBase)}) a {ultimaNota} ({nombreNota(ultimaNota)}): A1–A16,
                B1–B16, C1–C16 y D1–D16, como el preset de fábrica de la MPD226. Cambiar de banco en
                la MPD cambia el banco que se ve.
              </p>
              <button
                type="button"
                className={`${clasePequeno} ${detectando ? '!border-acento !bg-acento/25' : ''}`}
                onClick={detectarPads}
              >
                {detectando ? 'Toca el pad 1 del banco A…' : 'Detectar pads'}
              </button>
            </div>

            <label className="flex items-center gap-2 text-sm">
              <span className="shrink-0 text-texto-suave">Reloj MIDI a</span>
              <select
                className="flex-1 rounded-md border border-borde-fuerte bg-fondo px-2 py-1 text-sm"
                value={salidaReloj ?? ''}
                onChange={(evento) =>
                  elegirSalidaReloj(evento.target.value === '' ? null : evento.target.value)
                }
              >
                <option value="">Ninguna salida</option>
                {midi.salidas.map((salida) => (
                  <option key={salida.id} value={salida.id}>
                    {salida.nombre}
                  </option>
                ))}
              </select>
            </label>

            <div className="space-y-2 rounded-lg border border-borde p-3">
              <h3 className="text-sm font-semibold">Asistente de la MPD226</h3>
              {paso === undefined || asistente === null ? (
                <>
                  <p className="text-xs text-texto-suave">
                    Mapea los Q-Links, faders y botones de los 3 bancos de control en 10 pasos: en
                    cada uno mueves 4 controles de izquierda a derecha. Banco A: buses de efectos.
                    Banco B: máster, ADSR y modos. Banco C: pad elegido y Note Repeat.
                  </p>
                  <button type="button" className={clasePequeno} onClick={empezarAsistente}>
                    Empezar el asistente
                  </button>
                </>
              ) : (
                <div className="space-y-2" role="status">
                  <p className="text-sm">
                    <span className="font-mono text-xs text-texto-suave">
                      Paso {asistente.paso + 1} de {PASOS_ASISTENTE.length}
                    </span>{' '}
                    <span className="font-medium">{paso.texto}</span>
                  </p>
                  <p className="text-sm text-acento-claro">{paso.ayuda}</p>
                  <ol className="grid grid-cols-2 gap-1 text-xs">
                    {paso.destinos.map((destino, indice) => {
                      const capturado = asistente.capturados[indice];
                      return (
                        <li
                          key={claveDestino(destino)}
                          className={capturado === undefined ? 'text-texto-suave' : 'text-texto'}
                        >
                          {indice + 1}. {describirDestino(destino)}
                          {capturado !== undefined && ` ✓ ${describirControl(capturado)}`}
                        </li>
                      );
                    })}
                  </ol>
                  <div className="flex gap-2">
                    <button type="button" className={clasePequeno} onClick={siguientePasoAsistente}>
                      Saltar paso
                    </button>
                    <button type="button" className={clasePequeno} onClick={cancelarAsistente}>
                      Terminar
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Monitor</h3>
                <span className="text-xs text-texto-suave">Lo último que llega, arriba</span>
              </div>
              <ol
                className="h-40 overflow-y-auto rounded-md bg-fondo p-2 font-mono text-xs"
                aria-live="off"
              >
                {monitor.length === 0 && <li className="text-texto-suave">Toca algo en la MPD…</li>}
                {monitor.map((entrada) => (
                  <li key={entrada.id} className="truncate">
                    {entrada.texto}{' '}
                    <span className="text-texto-suave">· {entrada.dispositivo}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Asignaciones (MIDI learn)</h3>
              <button type="button" className={clasePequeno} onClick={restablecerMapa}>
                Borrar todas
              </button>
            </div>
            {aprendiendo !== null && (
              <p className="rounded bg-acento/20 px-2 py-1 text-sm" role="status">
                Mueve o pulsa el control para «{describirDestino(aprendiendo)}»…{' '}
                <button type="button" className="underline" onClick={() => aprender(null)}>
                  Cancelar
                </button>
              </p>
            )}
            <div className="max-h-[32rem] space-y-3 overflow-y-auto pr-1">
              {GRUPOS_DESTINOS.map((grupo) => (
                <div key={grupo.titulo}>
                  <h4 className="mb-1 text-xs font-semibold tracking-wide text-texto-suave uppercase">
                    {grupo.titulo}
                  </h4>
                  <ul className="space-y-0.5">
                    {grupo.destinos.map((destino) => {
                      const asignacion = asignacionDe(mapa, destino);
                      const esperando =
                        aprendiendo !== null && claveDestino(aprendiendo) === claveDestino(destino);
                      return (
                        <li key={claveDestino(destino)} className="flex items-center gap-2 text-sm">
                          <span className="min-w-0 flex-1 truncate">
                            {describirDestino(destino)}
                          </span>
                          <span className="shrink-0 font-mono text-xs text-texto-suave">
                            {asignacion === undefined ? '—' : describirControl(asignacion.control)}
                          </span>
                          <button
                            type="button"
                            className={`${clasePequeno} ${esperando ? '!border-acento !bg-acento/25' : ''}`}
                            onClick={() => aprender(esperando ? null : destino)}
                          >
                            {esperando ? 'Esperando…' : 'Aprender'}
                          </button>
                          <button
                            type="button"
                            className={clasePequeno}
                            disabled={asignacion === undefined}
                            aria-label={`Quitar la asignación de ${describirDestino(destino)}`}
                            onClick={() => olvidarAsignacion(destino)}
                          >
                            ✕
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
