import { useStore } from '@nanostores/react';
import { useEffect, useState, type DragEvent, type PointerEvent as EventoPuntero } from 'react';
import { claseBoton, clasePanel } from '@/componentes/ui/clases';
import { ARRASTRE_PAD, BANCOS, esRecorteCompleto, nombrePad } from '@/lib/pads/formato';
import { clavePad } from '@/lib/pads/motorPads';
import { esAudioKit } from '@/lib/secuenciador/kit';
import {
  $bancoVisible,
  $eligiendoGrupo,
  $historialPads,
  $interpretacion,
  $padElegido,
  $padsListos,
  $padsSonando,
  grupoDelBanco,
  intercambiarPads,
  muestraVigente,
  padsEnGrupo,
  pararTodo,
  deshacerPads,
  ponerGrupoBanco,
  pulsarPad,
  rehacerPads,
  soltarPad,
  type Lugar,
} from '@/stores/pads';
import { $proyecto, asignarCorteAPad } from '@/stores/sampler';
import { tecladoPianoActivo } from '@/stores/instrumentos';
import { tecladoDe } from '@/stores/ventanas';

/** Tipos de lo que se arrastra sobre un pad. */
export const ARRASTRE_CORTE = 'application/x-diggin-corte';

/**
 * Teclado del ordenador como una rejilla de 4 × 4, igual que los pads: la fila de los
 * números son los pads 13–16 (arriba) y la de Z X C V, los pads 1–4 (abajo).
 */
const TECLAS: Record<string, number> = {
  KeyZ: 0,
  KeyX: 1,
  KeyC: 2,
  KeyV: 3,
  KeyA: 4,
  KeyS: 5,
  KeyD: 6,
  KeyF: 7,
  KeyQ: 8,
  KeyW: 9,
  KeyE: 10,
  KeyR: 11,
  Digit1: 12,
  Digit2: 13,
  Digit3: 14,
  Digit4: 15,
};
const LETRA_TECLA = Object.fromEntries(
  Object.entries(TECLAS).map(([codigo, indice]) => [
    indice,
    codigo.replace('Key', '').replace('Digit', ''),
  ]),
);

/** Filas de arriba abajo, como en la MPD: 13–16, 9–12, 5–8, 1–4. */
const FILAS = [12, 8, 4, 0];
const claseActivo = '!border-acento !bg-acento/25';

const esCampoDeTexto = (objetivo: EventTarget | null): boolean =>
  objetivo instanceof HTMLElement &&
  (objetivo.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(objetivo.tagName));

/** Velocidad según dónde se pulse el pad: arriba suena más fuerte. */
const velocidadDe = (evento: EventoPuntero<HTMLButtonElement>): number => {
  const caja = evento.currentTarget.getBoundingClientRect();
  const altura = 1 - (evento.clientY - caja.top) / caja.height;
  return Math.round(40 + Math.min(1, Math.max(0, altura)) * 87);
};

export const RejillaPads = () => {
  const proyecto = useStore($proyecto);
  const banco = useStore($bancoVisible);
  const elegido = useStore($padElegido);
  const sonando = useStore($padsSonando);
  const listos = useStore($padsListos);
  const interpretacion = useStore($interpretacion);
  const eligiendo = useStore($eligiendoGrupo);
  const historial = useStore($historialPads);
  const [encima, setEncima] = useState<number | null>(null);

  // Teclado del ordenador
  useEffect(() => {
    const alPulsar = (evento: KeyboardEvent): void => {
      // En el estudio, las teclas son de la ventana con teclado propio que esté delante
      if (!tecladoDe(null)) return;
      if (esCampoDeTexto(evento.target)) return;
      // ⌘Z / Ctrl+Z deshace; con Mayús (o ⌘Y / Ctrl+Y), rehace
      if ((evento.metaKey || evento.ctrlKey) && !evento.altKey) {
        if (evento.code === 'KeyZ') {
          evento.preventDefault();
          if (evento.shiftKey) rehacerPads();
          else deshacerPads();
        } else if (evento.code === 'KeyY') {
          evento.preventDefault();
          rehacerPads();
        }
        return;
      }
      if (evento.metaKey || evento.ctrlKey || evento.altKey) return;
      // Con el piano roll de un instrumento delante, las letras tocan el instrumento
      if (tecladoPianoActivo()) return;
      const indice = TECLAS[evento.code];
      if (indice !== undefined) {
        evento.preventDefault();
        if (!evento.repeat)
          pulsarPad(`teclado:${evento.code}`, { banco: $bancoVisible.get(), indice }, 100);
        return;
      }
      if (evento.code === 'BracketLeft' || evento.code === 'BracketRight') {
        evento.preventDefault();
        const paso = evento.code === 'BracketLeft' ? -1 : 1;
        $bancoVisible.set(($bancoVisible.get() + paso + BANCOS.length) % BANCOS.length);
        return;
      }
      if (evento.code === 'Escape') {
        $eligiendoGrupo.set(false);
        pararTodo();
      }
    };
    const alSoltar = (evento: KeyboardEvent): void => {
      if (TECLAS[evento.code] !== undefined) soltarPad(`teclado:${evento.code}`);
    };
    // Si la ventana pierde el foco con una tecla pulsada, que no se quede sonando
    const alPerderFoco = (): void => {
      for (const codigo of Object.keys(TECLAS)) soltarPad(`teclado:${codigo}`);
    };
    window.addEventListener('keydown', alPulsar);
    window.addEventListener('keyup', alSoltar);
    window.addEventListener('blur', alPerderFoco);
    return () => {
      window.removeEventListener('keydown', alPulsar);
      window.removeEventListener('keyup', alSoltar);
      window.removeEventListener('blur', alPerderFoco);
    };
  }, []);

  if (proyecto === null) return null;
  const pads = proyecto.pads.bancos[banco] ?? [];
  const { dieciseisNiveles } = interpretacion;
  const letraBanco = BANCOS[banco] ?? '';
  const enGrupo = padsEnGrupo(proyecto, banco);

  const soltarEncima = (evento: DragEvent<HTMLButtonElement>, destino: Lugar): void => {
    evento.preventDefault();
    setEncima(null);
    const corte = evento.dataTransfer.getData(ARRASTRE_CORTE);
    const pad = evento.dataTransfer.getData(ARRASTRE_PAD);
    if (corte !== '') {
      asignarCorteAPad(corte, destino);
      $padElegido.set(destino);
    } else if (pad !== '') {
      const [b, i] = pad.split('-').map(Number);
      if (b !== undefined && i !== undefined && (b !== destino.banco || i !== destino.indice)) {
        intercambiarPads({ banco: b, indice: i }, destino);
      }
    }
  };

  return (
    <section aria-labelledby="titulo-pads" className={`${clasePanel} !space-y-3`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="titulo-pads" className="text-lg font-semibold">
          Pads
        </h2>
        <div role="tablist" aria-label="Bancos" className="flex">
          {BANCOS.map((letra, indice) => (
            <button
              key={letra}
              type="button"
              role="tab"
              aria-selected={banco === indice}
              onClick={() => $bancoVisible.set(indice)}
              className={`${claseBoton} !px-3 ${indice === 0 ? '!rounded-r-none' : indice === BANCOS.length - 1 ? '-ml-px !rounded-l-none' : '-ml-px !rounded-none'} ${
                banco === indice ? '!border-acento !bg-acento/20' : ''
              }`}
            >
              Banco {letra}
            </button>
          ))}
        </div>
        {dieciseisNiveles.activo && (
          <span className="rounded bg-acento/20 px-2 py-0.5 text-xs text-acento-claro">
            16 Levels: {nombrePad(dieciseisNiveles.origen.banco, dieciseisNiveles.origen.indice)} ·{' '}
            {dieciseisNiveles.parametro}
          </span>
        )}
        <div
          role="group"
          aria-label={`Grupo de corte del banco ${letraBanco}`}
          className="ml-auto flex flex-wrap items-center gap-1"
          title="Los pads del grupo se cortan entre sí: al tocar uno, se calla el anterior"
        >
          <button
            type="button"
            aria-pressed={enGrupo === pads.length}
            onClick={() => ponerGrupoBanco(banco, enGrupo !== pads.length)}
            className={`${claseBoton} !px-2 !py-1 !text-xs ${enGrupo === pads.length ? claseActivo : enGrupo > 0 ? '!border-acento/60' : ''}`}
          >
            Un pad a la vez:{' '}
            {enGrupo === pads.length ? 'todo el banco' : enGrupo === 0 ? 'no' : `${enGrupo} pads`}
          </button>
          <button
            type="button"
            aria-pressed={eligiendo}
            onClick={() => $eligiendoGrupo.set(!eligiendo)}
            className={`${claseBoton} !px-2 !py-1 !text-xs ${eligiendo ? claseActivo : ''}`}
          >
            {eligiendo ? 'Listo' : 'Elegir pads'}
          </button>

          <button
            type="button"
            className={`${claseBoton} !px-2 !py-1 !text-xs`}
            disabled={historial.deshacer === 0}
            onClick={deshacerPads}
            title="⌘Z · Deshace cambios en los pads: asignar, repartir, vaciar, ajustes, efectos…"
          >
            ↶ Deshacer
          </button>
          <button
            type="button"
            className={`${claseBoton} !px-2 !py-1 !text-xs`}
            disabled={historial.rehacer === 0}
            onClick={rehacerPads}
            title="⌘⇧Z"
          >
            ↷ Rehacer
          </button>
          <button
            type="button"
            className={`${claseBoton} !px-2 !py-1 !text-xs`}
            onClick={pararTodo}
            title="Esc"
          >
            Parar todo
          </button>
        </div>
      </div>

      {eligiendo && (
        <p className="rounded-md bg-acento/15 px-3 py-2 text-sm" role="status">
          Toca los pads (con el ratón, el teclado o la MPD) para meterlos en el grupo del banco{' '}
          {letraBanco} o sacarlos de él. Los marcados se cortan entre sí. Pulsa «Listo» o Esc al
          terminar.
        </p>
      )}

      <div className="mx-auto grid max-w-2xl grid-cols-4 gap-2 sm:gap-3">
        {FILAS.flatMap((inicio) =>
          [0, 1, 2, 3].map((columna) => {
            const indice = inicio + columna;
            const pad = pads[indice];
            if (pad === undefined) return null;
            const clave = clavePad(banco, indice);
            const muestra = muestraVigente(proyecto, pad);
            const esElegido = elegido.banco === banco && elegido.indice === indice;
            const suena = sonando.has(clave);
            const fuente = `raton:${clave}`;
            const enSuGrupo = pad.grupo === grupoDelBanco(banco);
            return (
              <button
                key={clave}
                type="button"
                draggable={muestra !== null}
                onDragStart={(evento) => evento.dataTransfer.setData(ARRASTRE_PAD, clave)}
                onDragOver={(evento) => {
                  evento.preventDefault();
                  setEncima(indice);
                }}
                onDragLeave={() => setEncima(null)}
                onDrop={(evento) => soltarEncima(evento, { banco, indice })}
                onPointerDown={(evento) => {
                  if (evento.button !== 0) return;
                  if (evento.shiftKey) {
                    $padElegido.set({ banco, indice });
                    return;
                  }
                  evento.currentTarget.setPointerCapture(evento.pointerId);
                  pulsarPad(fuente, { banco, indice }, velocidadDe(evento));
                }}
                onPointerUp={() => soltarPad(fuente)}
                onPointerCancel={() => soltarPad(fuente)}
                onKeyDown={(evento) => {
                  if (evento.key === 'Enter' && !evento.repeat)
                    pulsarPad(fuente, { banco, indice }, 100);
                }}
                onKeyUp={(evento) => {
                  if (evento.key === 'Enter') soltarPad(fuente);
                }}
                aria-label={`Pad ${nombrePad(banco, indice)}${muestra === null ? ', vacío' : `: ${muestra.nombre}`}`}
                className={`relative flex aspect-square flex-col justify-between rounded-lg border-2 p-2 text-left transition-[background-color,border-color] duration-75 select-none touch-none ${
                  eligiendo
                    ? enSuGrupo
                      ? 'border-acento bg-acento/25'
                      : 'border-dashed border-borde-fuerte bg-fondo/50 opacity-70'
                    : suena
                      ? 'border-acento bg-acento/45'
                      : muestra === null
                        ? 'border-borde bg-fondo/50'
                        : 'border-borde-fuerte bg-superficie hover:bg-superficie-alta'
                } ${esElegido ? 'outline-2 outline-offset-2 outline-acento-claro' : ''} ${encima === indice ? '!border-acento' : ''}`}
              >
                <span className="flex items-start justify-between text-xs text-texto-suave">
                  <span className="font-mono">{nombrePad(banco, indice)}</span>
                  <span className="font-mono opacity-60">{LETRA_TECLA[indice]}</span>
                </span>
                <span className="line-clamp-2 text-xs font-medium break-words">
                  {muestra === null ? '' : muestra.nombre}
                </span>
                <span className="flex flex-wrap gap-1 text-[10px] text-texto-suave">
                  {muestra !== null && !listos.has(clave) && <span>cargando…</span>}
                  {muestra !== null && esAudioKit(muestra.audio) && <span>KIT</span>}
                  {muestra !== null && !muestra.vinculada && !esAudioKit(muestra.audio) && (
                    <span title="El corte ya no existe: suena el tramo guardado">desvinculado</span>
                  )}
                  {pad.reverse && <span>REV</span>}
                  {muestra !== null && !esRecorteCompleto(pad.recorte) && (
                    <span title="Recortado dentro del pad">✂</span>
                  )}
                  {pad.modo === 'bucle' && <span>LOOP</span>}
                  {pad.modo === 'mantener' && <span>GATE</span>}
                  {pad.grupo > 0 && (
                    <span
                      className={enSuGrupo ? 'rounded bg-acento/30 px-1 text-acento-claro' : ''}
                      title={
                        enSuGrupo
                          ? 'En el grupo del banco: se corta con los demás'
                          : `Grupo de corte ${pad.grupo}`
                      }
                    >
                      {enSuGrupo ? 'MONO' : `G${pad.grupo}`}
                    </span>
                  )}
                  {pad.pista !== null && (
                    <span
                      title={`Sale por la pista «${
                        proyecto.pads.mezclador.pistas.find((pista) => pista.id === pad.pista)
                          ?.nombre ?? ''
                      }» de la mesa`}
                    >
                      M
                      {proyecto.pads.mezclador.pistas.findIndex((pista) => pista.id === pad.pista) +
                        1}
                    </span>
                  )}
                </span>
              </button>
            );
          }),
        )}
      </div>
      <p className="text-center text-xs text-texto-suave">
        Clic o teclas 1-4 / Q-R / A-F / Z-V: tocar (más arriba en el pad, más fuerte) · Mayús +
        clic: elegir sin tocar · [ ]: banco anterior o siguiente · Arrastra un corte a un pad para
        asignarlo, o un pad a otro para intercambiarlos · ⌘Z / ⌘⇧Z: deshacer y rehacer · Esc: parar
        todo
      </p>
    </section>
  );
};
