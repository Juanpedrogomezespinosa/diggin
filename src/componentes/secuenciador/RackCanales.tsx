import { useStore } from '@nanostores/react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as EventoRaton,
  type PointerEvent as EventoPuntero,
} from 'react';
import { HerramientasPatron } from '@/componentes/secuenciador/HerramientasPatron';
import { Ruleta } from '@/componentes/ui/Ruleta';
import { claseBoton, clasePanel } from '@/componentes/ui/clases';
import { SelectorPista } from '@/componentes/mezcla/SelectorPista';
import { MenuContextual, type OpcionMenu } from '@/componentes/ui/MenuContextual';
import { $padsMarcados, alternarPadMarcado } from '@/stores/mezcla';
import { ARRASTRE_PAD, BANCOS, LIMITES_PAD, RECORTE_MINIMO, nombrePad } from '@/lib/pads/formato';
import { clavePad } from '@/lib/pads/motorPads';
import { INSTRUMENTOS } from '@/lib/instrumentos/catalogo';
import { CATEGORIAS_INSTRUMENTO, NOMBRES_CATEGORIA } from '@/lib/instrumentos/tipos';
import {
  $estadoCanales,
  $instrumentoElegido,
  abrirInstrumento,
  anadirCanal,
  borrarCanal,
  cambiarCanal,
  duplicarCanal,
  canalesDelGrupo,
  elegirInstrumento,
  padASampler,
} from '@/stores/instrumentos';
import {
  LARGOS_PATRON,
  PARAMETROS_NOTA,
  PASOS_POR_PULSO,
  fraccionParametro,
  parametroDeFraccion,
  esDeFila,
  pasoDeNota,
  patronActivo,
  textoParametro,
  type Fila,
  type IdParametroNota,
  type Nota,
} from '@/lib/secuenciador/formato';
import {
  $bancoVisible,
  $padElegido,
  $padsSonando,
  cambiarPad,
  cambiarRecorte,
  muestraVigente,
  pulsarPad,
  soltarPad,
} from '@/stores/pads';
import { $proyecto } from '@/stores/sampler';
import {
  $modoPasos,
  $paginaPasos,
  $sonando,
  alternarSilencio,
  borrarPatron,
  cambiarLargo,
  cambiarParametroCasilla,
  alternarSolo,
  $solos,
  cargarKit,
  clonarPatron,
  elegirPatron,
  nuevoPatron,
  claveSolo,
  copiarFila,
  cortarFila,
  eliminarPadYNotas,
  nombreFila,
  pegarFila,
  $hayFilaCopiada,
  posicionEnPatron,
  ponerCasilla,
  vaciarPatron,
} from '@/stores/secuenciador';
import { abrirVentana } from '@/stores/ventanas';

const clasePequeno = `${claseBoton} !px-2 !py-1 !text-xs`;
const claseActivo = '!border-acento !bg-acento/20';
const FILAS = Array.from({ length: 16 }, (_, indice) => indice);

/** Ancho de la cabecera de cada fila (punto, solo, ruletas, bus y nombre). */
const ANCHO_CABECERA = '24rem';

/** Recorrido de la ruleta de volumen, en dB: por debajo ya casi no se oye (para eso está el silencio). */
const VOLUMEN_RULETA = { minimo: -36, maximo: LIMITES_PAD.volumen.maximo } as const;

const textoDb = (db: number): string => `${db > 0 ? '+' : ''}${db.toFixed(1).replace('.', ',')} dB`;
const textoPan = (pan: number): string =>
  Math.abs(pan) < 0.01
    ? 'centro'
    : `${Math.round(Math.abs(pan) * 100)} % ${pan < 0 ? 'izq.' : 'der.'}`;

/** Paso que suena ahora, refrescado en cada fotograma mientras hay Play. */
const usePasoSonando = (banco: number): number | null => {
  const sonando = useStore($sonando);
  const [paso, setPaso] = useState<number | null>(null);
  useEffect(() => {
    if (!sonando) {
      setPaso(null);
      return;
    }
    let fotograma = 0;
    const refrescar = (): void => {
      const posicion = posicionEnPatron(banco);
      setPaso(posicion === null ? null : Math.floor(posicion));
      fotograma = requestAnimationFrame(refrescar);
    };
    fotograma = requestAnimationFrame(refrescar);
    return () => cancelAnimationFrame(fotograma);
  }, [sonando, banco]);
  return paso;
};

/** Channel Rack: una fila de pasos por pad del grupo, como en FL Studio. */
export const RackCanales = () => {
  const proyecto = useStore($proyecto);
  const marcados = useStore($padsMarcados);
  const banco = useStore($bancoVisible);
  const elegido = useStore($padElegido);
  const sonandoPads = useStore($padsSonando);
  const modoPasos = useStore($modoPasos);
  const pagina = useStore($paginaPasos);
  const pasoActual = usePasoSonando(banco);
  const solos = useStore($solos);
  const instrumentoElegido = useStore($instrumentoElegido);
  const estados = useStore($estadoCanales);
  const [parametro, setParametro] = useState<IdParametroNota>('velocidad');
  const hayCopiada = useStore($hayFilaCopiada);
  const [menu, setMenu] = useState<{ x: number; y: number; fila: Fila } | null>(null);
  const cerrarMenu = useCallback(() => setMenu(null), []);
  /** Al pintar arrastrando: poner o quitar pasos. */
  const pintando = useRef<'poner' | 'quitar' | null>(null);

  useEffect(() => {
    const terminar = (): void => {
      pintando.current = null;
    };
    window.addEventListener('pointerup', terminar);
    return () => window.removeEventListener('pointerup', terminar);
  }, []);

  if (proyecto === null) return null;
  const config = proyecto.secuenciador;
  const patron = patronActivo(config, banco);
  const largo = patron?.largo ?? 16;
  const patronesGrupo = config.patrones.filter((p) => p.banco === banco);
  const letra = BANCOS[banco] ?? '?';
  const columna = pasoActual === null ? null : pasoActual % largo;
  const canales = canalesDelGrupo(config, banco);
  // Fila elegida: el instrumento elegido (si es de este grupo) o el pad elegido
  const filaElegida: Fila | null = canales.some((canal) => canal.id === instrumentoElegido)
    ? instrumentoElegido
    : elegido.banco === banco
      ? elegido.indice
      : null;

  /** Elige la fila (pad o instrumento) para que la enseñe el piano roll. */
  const elegirFila = (fila: Fila): void => {
    if (typeof fila === 'string') elegirInstrumento(fila);
    else {
      $padElegido.set({ banco, indice: fila });
      elegirInstrumento(null);
    }
  };

  /** Opciones del clic derecho en el nombre de una fila, como en el Channel Rack de FL. */
  const opcionesMenu = (fila: Fila): OpcionMenu[] => {
    const nombre = nombreFila(banco, fila);
    const comunes: OpcionMenu[] = [
      {
        texto: 'Abrir en el piano roll',
        atajo: 'F7',
        accion: () => {
          elegirFila(fila);
          abrirVentana('pianoRoll');
        },
      },
      ...(typeof fila === 'string'
        ? [{ texto: 'Abrir el plugin', accion: () => abrirInstrumento(fila) }]
        : []),
      'separador',
      { texto: 'Copiar las notas', accion: () => copiarFila(banco, fila) },
      { texto: 'Cortar las notas', accion: () => cortarFila(banco, fila) },
      {
        texto: 'Pegar las notas',
        desactivada: !hayCopiada,
        accion: () => pegarFila(banco, fila),
      },
      'separador',
    ];
    if (typeof fila === 'string')
      return [
        ...comunes,
        { texto: 'Duplicar el instrumento', accion: () => duplicarCanal(fila) },
        {
          texto: 'Eliminar el instrumento y sus notas',
          peligrosa: true,
          accion: () => {
            if (window.confirm(`¿Eliminar ${nombre} y sus notas? (⌘Z lo deshace)`))
              borrarCanal(fila);
          },
        },
      ];
    return [
      ...comunes,
      {
        texto: 'Eliminar el sonido del pad y sus notas',
        peligrosa: true,
        accion: () => {
          if (window.confirm(`¿Vaciar ${nombre} y borrar sus notas de todos los patrones?`))
            eliminarPadYNotas(banco, fila);
        },
      },
    ];
  };

  const abrirMenu = (evento: EventoRaton, fila: Fila): void => {
    evento.preventDefault();
    elegirFila(fila);
    setMenu({ x: evento.clientX, y: evento.clientY, fila });
  };

  const pintar = (fila: Fila, paso: number, modo: 'poner' | 'quitar'): void =>
    ponerCasilla(banco, fila, paso, modo === 'poner');

  /** Notas de cada casilla de la fila, para no buscarlas una a una. */
  const casillasDe = (fila: Fila): Map<number, Nota[]> => {
    const porPaso = new Map<number, Nota[]>();
    if (patron === undefined) return porPaso;
    for (const nota of patron.notas) {
      if (!esDeFila(nota, fila) || nota.inicio >= largo + 0.5) continue;
      const paso = pasoDeNota(nota, largo);
      porPaso.set(paso, [...(porPaso.get(paso) ?? []), nota]);
    }
    return porPaso;
  };

  const alPulsarPaso = (
    evento: EventoPuntero<HTMLButtonElement>,
    fila: Fila,
    paso: number,
    velocidad: number,
  ): void => {
    if (evento.button === 2) {
      pintando.current = 'quitar';
      pintar(fila, paso, 'quitar');
      return;
    }
    if (evento.button !== 0) return;
    const modo = velocidad > 0 ? 'quitar' : 'poner';
    pintando.current = modo;
    // Sin capturar el puntero, para que al arrastrar entren las demás casillas
    if (evento.currentTarget.hasPointerCapture(evento.pointerId))
      evento.currentTarget.releasePointerCapture(evento.pointerId);
    pintar(fila, paso, modo);
  };

  /** Carril del pad elegido: arrastrar en vertical cambia el parámetro elegido de su paso. */
  const alParametro = (evento: EventoPuntero<HTMLDivElement>, paso: number): void => {
    if (filaElegida === null || (evento.buttons & 1) === 0) return;
    const caja = evento.currentTarget.getBoundingClientRect();
    const altura = 1 - (evento.clientY - caja.top) / caja.height;
    cambiarParametroCasilla(
      banco,
      filaElegida,
      paso,
      parametro,
      parametroDeFraccion(parametro, altura),
    );
  };
  const datosParametro = PARAMETROS_NOTA.find((p) => p.id === parametro) ?? PARAMETROS_NOTA[0];

  const pasos = Array.from({ length: largo }, (_, paso) => paso);
  const casillasElegida = filaElegida === null ? null : casillasDe(filaElegida);
  const fondoPaso = (paso: number): string =>
    Math.floor(paso / PASOS_POR_PULSO) % 2 === 0 ? 'bg-superficie' : 'bg-superficie-alta';

  /** Casillas de pasos de una fila (pad o instrumento). */
  const casillasFila = (fila: Fila, apagada: boolean) => {
    const casillas = casillasDe(fila);
    return (
      <div className={`flex gap-0.5 ${apagada ? 'opacity-40' : ''}`}>
        {pasos.map((paso) => {
          const notas = casillas.get(paso) ?? [];
          const primera = notas[0];
          const velocidad = primera?.velocidad ?? 0;
          const activo = primera !== undefined;
          const desplazamiento = activo ? primera.inicio - Math.round(primera.inicio) : 0;
          // Notas largas o con otro tono: se marcan para saber que vienen del piano roll
          const especial = notas.some((nota) => nota.tono !== 0 || nota.duracion > 1.01);
          return (
            <button
              key={paso}
              type="button"
              aria-label={`${nombreFila(banco, fila)}, paso ${paso + 1}${activo ? `, velocidad ${velocidad}` : ''}`}
              title={
                activo
                  ? [
                      textoParametro('velocidad', primera.velocidad),
                      primera.probabilidad < 100
                        ? textoParametro('probabilidad', primera.probabilidad)
                        : '',
                      primera.ratchet > 1 ? textoParametro('ratchet', primera.ratchet) : '',
                    ]
                      .filter((t) => t !== '')
                      .join(' · ')
                  : undefined
              }
              aria-pressed={activo}
              onPointerDown={(evento) => alPulsarPaso(evento, fila, paso, velocidad)}
              onPointerEnter={() => {
                if (pintando.current !== null) pintar(fila, paso, pintando.current);
              }}
              className={`relative h-7 w-6 shrink-0 overflow-hidden rounded-sm border ${
                paso % PASOS_POR_PULSO === 0 && paso > 0 ? 'ml-1' : ''
              } ${columna === paso ? 'border-acento-claro' : 'border-borde'} ${fondoPaso(paso)}`}
            >
              {activo && (
                <span
                  className={`absolute inset-x-0 bottom-0 bg-acento ${primera.probabilidad < 100 ? 'opacity-50' : ''}`}
                  style={{ height: `${Math.max(25, (velocidad / 127) * 100)}%` }}
                />
              )}
              {activo &&
                Array.from({ length: primera.ratchet - 1 }, (_, k) => (
                  <span
                    key={k}
                    className="absolute inset-y-1 w-px bg-fondo"
                    style={{ left: `${((k + 1) / primera.ratchet) * 100}%` }}
                  />
                ))}
              {activo && primera.probabilidad < 100 && (
                <span className="absolute top-0 left-0.5 font-mono text-[8px] leading-tight text-texto">
                  {primera.probabilidad}
                </span>
              )}
              {especial && (
                <span
                  className="absolute top-0 right-0 h-1.5 w-1.5 rounded-bl-sm bg-texto"
                  title="Nota con otro tono o más larga: edítala en el piano roll"
                />
              )}
              {activo && Math.abs(desplazamiento) >= 0.02 && (
                <span
                  className="absolute inset-y-0 w-0.5 bg-texto"
                  style={{ left: `${(0.5 + desplazamiento) * 100}%` }}
                  title={`Fuera de la rejilla: ${Math.round(desplazamiento * 100)} % del paso`}
                />
              )}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <section aria-labelledby="titulo-rack" className={`${clasePanel} !space-y-3`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="titulo-rack" className="text-lg font-semibold">
          Channel Rack
        </h2>
        <div role="tablist" aria-label="Grupos" className="flex">
          {BANCOS.map((letraGrupo, indice) => (
            <button
              key={letraGrupo}
              type="button"
              role="tab"
              aria-selected={banco === indice}
              onClick={() => $bancoVisible.set(indice)}
              className={`${claseBoton} !px-3 !py-1 ${indice === 0 ? '!rounded-r-none' : indice === BANCOS.length - 1 ? '-ml-px !rounded-l-none' : '-ml-px !rounded-none'} ${banco === indice ? claseActivo : ''}`}
            >
              Grupo {letraGrupo}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-1 text-sm">
          <span className="text-texto-suave">Patrón</span>
          <select
            className="rounded-md border border-borde-fuerte bg-fondo px-2 py-1 text-sm"
            value={patron?.id ?? ''}
            onChange={(evento) =>
              elegirPatron(banco, evento.target.value === '' ? null : evento.target.value)
            }
          >
            <option value="">— Ninguno —</option>
            {patronesGrupo.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className={clasePequeno} onClick={() => nuevoPatron(banco)}>
          + Nuevo
        </button>
        <button
          type="button"
          className={clasePequeno}
          disabled={patron === undefined}
          onClick={() => clonarPatron(banco)}
        >
          Clonar
        </button>
        <button
          type="button"
          className={clasePequeno}
          disabled={patron === undefined}
          onClick={() => vaciarPatron(banco)}
        >
          Vaciar
        </button>
        <button
          type="button"
          className={clasePequeno}
          disabled={patron === undefined}
          onClick={() => {
            if (patron !== undefined && window.confirm(`¿Borrar el patrón ${patron.nombre}?`))
              borrarPatron(banco);
          }}
        >
          Borrar
        </button>
        <label className="flex items-center gap-1 text-sm">
          <span className="text-texto-suave">Pasos</span>
          <select
            className="rounded-md border border-borde-fuerte bg-fondo px-2 py-1 text-sm"
            value={largo}
            onChange={(evento) =>
              cambiarLargo(
                banco,
                LARGOS_PATRON.find((l) => l === Number(evento.target.value)) ?? 16,
              )
            }
          >
            {LARGOS_PATRON.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <select
          className="ml-auto rounded-md border border-acento bg-fondo px-2 py-1 text-sm"
          value=""
          aria-label="Añadir un instrumento al grupo"
          onChange={(evento) => {
            const id = evento.target.value;
            evento.target.value = '';
            if (id === '__pad__') padASampler({ banco, indice: elegido.indice });
            else if (id !== '') anadirCanal(banco, id);
          }}
        >
          <option value="">+ Instrumento…</option>
          {elegido.banco === banco && (
            <option value="__pad__">
              Sampler con el pad {nombrePad(banco, elegido.indice)} (cromático)
            </option>
          )}
          {CATEGORIAS_INSTRUMENTO.map((categoria) => {
            const deCategoria = INSTRUMENTOS.filter((def) => def.categoria === categoria);
            return deCategoria.length === 0 ? null : (
              <optgroup key={categoria} label={NOMBRES_CATEGORIA[categoria]}>
                {deCategoria.map((def) => (
                  <option key={def.id} value={def.id}>
                    {def.nombre}
                    {def.banco === undefined ? '' : ` (${def.banco.megas} MB)`}
                  </option>
                ))}
              </optgroup>
            );
          })}
        </select>
        <button
          type="button"
          className={clasePequeno}
          onClick={() => cargarKit(banco)}
          title="Pone 16 sonidos de batería sintetizados en los pads del grupo. ⌘Z lo deshace"
        >
          Kit 808/909 en el grupo {letra}
        </button>
      </div>

      <HerramientasPatron banco={banco} fila={filaElegida} largo={largo} />

      {modoPasos && (
        <div className="flex flex-wrap items-center gap-2 rounded-md bg-acento/15 px-3 py-2 text-sm">
          <span>
            Modo pasos: los pads ponen y quitan los pasos de{' '}
            <strong>{nombrePad(elegido.banco, elegido.indice)}</strong>.
          </span>
          {largo > 16 &&
            Array.from({ length: largo / 16 }, (_, indice) => (
              <button
                key={indice}
                type="button"
                className={`${clasePequeno} ${pagina === indice ? claseActivo : ''}`}
                onClick={() => $paginaPasos.set(indice)}
              >
                {indice * 16 + 1}–{indice * 16 + 16}
              </button>
            ))}
        </div>
      )}

      <div className="overflow-x-auto pb-1" onContextMenu={(evento) => evento.preventDefault()}>
        <div className="min-w-max space-y-1">
          {FILAS.map((fila) => {
            const pad = proyecto.pads.bancos[banco]?.[fila];
            if (pad === undefined) return null;
            const muestra = muestraVigente(proyecto, pad);
            const silenciado = config.silenciados[banco]?.[fila] === true;
            const esElegido = filaElegida === fila;
            const suena = sonandoPads.has(clavePad(banco, fila));
            const lugar = { banco, indice: fila };
            const conSolo = solos.has(clavePad(banco, fila));
            // Con algún solo puesto, los pads sin solo se ven apagados
            const apagadoPorSolo = solos.size > 0 && !conSolo;
            return (
              <div key={fila} className="flex items-center gap-1">
                <div className="flex shrink-0 items-center gap-1" style={{ width: ANCHO_CABECERA }}>
                  <button
                    type="button"
                    onClick={() => alternarSilencio(banco, fila)}
                    aria-pressed={!silenciado}
                    aria-label={`${silenciado ? 'Activar' : 'Silenciar'} ${nombrePad(banco, fila)}`}
                    className={`h-4 w-4 shrink-0 rounded-full border ${silenciado ? 'border-borde-fuerte bg-fondo' : 'border-acento bg-acento'}`}
                  />
                  <button
                    type="button"
                    onClick={(evento) =>
                      alternarSolo(banco, fila, !(evento.metaKey || evento.ctrlKey))
                    }
                    aria-pressed={conSolo}
                    aria-label={`Solo de ${nombrePad(banco, fila)}`}
                    title="Solo: en los patrones solo suenan los pads con solo. ⌘ + clic suma varios"
                    className={`h-5 w-5 shrink-0 rounded-sm border font-mono text-[10px] leading-none ${
                      conSolo
                        ? 'border-amber-400 bg-amber-400 text-fondo'
                        : 'border-borde-fuerte text-texto-suave hover:text-texto'
                    }`}
                  >
                    S
                  </button>
                  <Ruleta
                    etiqueta={`Panorama de ${nombrePad(banco, fila)}`}
                    valor={pad.pan}
                    minimo={LIMITES_PAD.pan.minimo}
                    maximo={LIMITES_PAD.pan.maximo}
                    porDefecto={0}
                    bipolar
                    formatear={textoPan}
                    alCambiar={(pan) =>
                      cambiarPad(lugar, (actual) => ({
                        ...actual,
                        pan: Math.round(pan * 100) / 100,
                      }))
                    }
                  />
                  <Ruleta
                    etiqueta={`Volumen de ${nombrePad(banco, fila)}`}
                    valor={Math.max(VOLUMEN_RULETA.minimo, pad.volumen)}
                    minimo={VOLUMEN_RULETA.minimo}
                    maximo={VOLUMEN_RULETA.maximo}
                    porDefecto={0}
                    formatear={textoDb}
                    alCambiar={(volumen) =>
                      cambiarPad(lugar, (actual) => ({
                        ...actual,
                        volumen: Math.round(volumen * 2) / 2,
                      }))
                    }
                  />
                  <Ruleta
                    etiqueta={`Tono de ${nombrePad(banco, fila)}`}
                    valor={pad.semitonos}
                    minimo={LIMITES_PAD.semitonos.minimo}
                    maximo={LIMITES_PAD.semitonos.maximo}
                    porDefecto={0}
                    bipolar
                    formatear={(v) => `${v > 0 ? '+' : ''}${Math.round(v)} st`}
                    alCambiar={(semitonos) =>
                      cambiarPad(lugar, (actual) => ({
                        ...actual,
                        semitonos: Math.round(semitonos),
                      }))
                    }
                  />
                  <Ruleta
                    etiqueta={`Largo de ${nombrePad(banco, fila)}`}
                    valor={pad.recorte.fin}
                    minimo={0.02}
                    maximo={1}
                    porDefecto={1}
                    formatear={(v) => `suena el ${Math.round(v * 100)} %`}
                    alCambiar={(fin) =>
                      cambiarRecorte(lugar, {
                        inicio: pad.recorte.inicio,
                        fin: Math.max(
                          pad.recorte.inicio + RECORTE_MINIMO,
                          Math.round(fin * 1000) / 1000,
                        ),
                      })
                    }
                  />
                  <SelectorPista
                    banco={banco}
                    indice={fila}
                    nombreNueva={`${nombrePad(banco, fila)} ${pad.muestra?.nombre ?? ''}`.trim()}
                    className="h-6 w-16 shrink-0 rounded-sm border border-borde-fuerte bg-fondo px-0.5 text-[10px]"
                  />
                  <button
                    type="button"
                    draggable
                    onDragStart={(evento) => {
                      soltarPad('secuenciador');
                      evento.dataTransfer.setData(ARRASTRE_PAD, `${banco}-${fila}`);
                      evento.dataTransfer.effectAllowed = 'link';
                    }}
                    onPointerDown={(evento) => {
                      if (evento.button !== 0) return;
                      // ⇧ + clic: marcar para enlazar varios a la mesa con ⌘L
                      if (evento.shiftKey) {
                        alternarPadMarcado(banco, fila);
                        return;
                      }
                      $padElegido.set(lugar);
                      elegirInstrumento(null);
                      pulsarPad('secuenciador', lugar, 100);
                    }}
                    onPointerUp={() => soltarPad('secuenciador')}
                    onPointerLeave={() => soltarPad('secuenciador')}
                    onContextMenu={(evento) => abrirMenu(evento, fila)}
                    title="Clic derecho: piano roll, copiar, cortar, pegar o eliminar · Clic: escuchar y elegir el pad · arrástralo a una tira del mezclador para enlazarlo · ⇧ + clic: marcar varios y ⌘L en el mezclador"
                    className={`flex h-7 min-w-0 flex-1 items-center gap-2 truncate rounded-md border px-2 text-left text-xs ${
                      esElegido && filaElegida === fila
                        ? 'border-acento bg-acento/20'
                        : 'border-borde-fuerte bg-superficie'
                    } ${suena ? '!bg-acento/45' : ''} ${muestra === null ? 'text-texto-suave' : ''} ${
                      marcados.some((m) => m.banco === banco && m.indice === fila)
                        ? 'ring-2 ring-sky-400'
                        : ''
                    }`}
                  >
                    <span className="font-mono text-texto-suave">{nombrePad(banco, fila)}</span>
                    <span className="truncate">{muestra?.nombre ?? 'vacío'}</span>
                  </button>
                </div>
                {casillasFila(fila, silenciado || apagadoPorSolo)}
              </div>
            );
          })}

          {canales.length > 0 && (
            <div
              className="flex items-center gap-2 pt-2 text-[11px] tracking-wide text-texto-suave uppercase"
              style={{ width: ANCHO_CABECERA }}
            >
              Instrumentos
            </div>
          )}
          {canales.map((canal) => {
            const conSolo = solos.has(claveSolo(banco, canal.id));
            const apagadoPorSolo = solos.size > 0 && !conSolo;
            const estado = estados[canal.id];
            const esElegido = filaElegida === canal.id;
            return (
              <div key={canal.id} className="flex items-center gap-1">
                <div className="flex shrink-0 items-center gap-1" style={{ width: ANCHO_CABECERA }}>
                  <button
                    type="button"
                    onClick={() => alternarSilencio(banco, canal.id)}
                    aria-pressed={!canal.silenciado}
                    aria-label={`${canal.silenciado ? 'Activar' : 'Silenciar'} ${canal.nombre}`}
                    className={`h-4 w-4 shrink-0 rounded-full border ${canal.silenciado ? 'border-borde-fuerte bg-fondo' : 'border-acento bg-acento'}`}
                  />
                  <button
                    type="button"
                    onClick={(evento) =>
                      alternarSolo(banco, canal.id, !(evento.metaKey || evento.ctrlKey))
                    }
                    aria-pressed={conSolo}
                    aria-label={`Solo de ${canal.nombre}`}
                    title="Solo: en los patrones solo suenan los canales con solo. ⌘ + clic suma varios"
                    className={`h-5 w-5 shrink-0 rounded-sm border font-mono text-[10px] leading-none ${
                      conSolo
                        ? 'border-amber-400 bg-amber-400 text-fondo'
                        : 'border-borde-fuerte text-texto-suave hover:text-texto'
                    }`}
                  >
                    S
                  </button>
                  <Ruleta
                    etiqueta={`Panorama de ${canal.nombre}`}
                    valor={canal.pan}
                    minimo={-1}
                    maximo={1}
                    porDefecto={0}
                    bipolar
                    formatear={textoPan}
                    alCambiar={(pan) =>
                      cambiarCanal(canal.id, { pan: Math.round(pan * 100) / 100 })
                    }
                  />
                  <Ruleta
                    etiqueta={`Volumen de ${canal.nombre}`}
                    valor={Math.max(VOLUMEN_RULETA.minimo, canal.volumen)}
                    minimo={VOLUMEN_RULETA.minimo}
                    maximo={VOLUMEN_RULETA.maximo}
                    porDefecto={0}
                    formatear={textoDb}
                    alCambiar={(volumen) =>
                      cambiarCanal(canal.id, { volumen: Math.round(volumen * 2) / 2 })
                    }
                  />
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      estado?.tipo === 'error'
                        ? 'bg-red-500'
                        : estado?.tipo === 'cargando'
                          ? 'animate-pulse bg-amber-400'
                          : 'bg-emerald-500'
                    }`}
                    title={
                      estado?.tipo === 'error'
                        ? estado.texto
                        : estado?.tipo === 'cargando'
                          ? 'Preparando el instrumento…'
                          : 'Listo'
                    }
                  />
                  <SelectorPista
                    banco={banco}
                    indice={0}
                    canal={canal.id}
                    nombreNueva={canal.nombre}
                    className="h-6 w-16 shrink-0 rounded-sm border border-borde-fuerte bg-fondo px-0.5 text-[10px]"
                  />
                  <button
                    type="button"
                    onClick={() => abrirInstrumento(canal.id)}
                    onContextMenu={(evento) => abrirMenu(evento, canal.id)}
                    title="Clic: elegir el instrumento (lo tocan la MPD en modo teclado y el teclado del ordenador) y abrir su ventana · Clic derecho: piano roll, copiar, cortar, pegar, duplicar o eliminar"
                    className={`flex h-7 min-w-0 flex-1 items-center gap-2 truncate rounded-md border px-2 text-left text-xs ${
                      esElegido ? 'border-acento bg-acento/20' : 'border-borde-fuerte bg-superficie'
                    }`}
                  >
                    <span aria-hidden="true" className="text-texto-suave">
                      ♪
                    </span>
                    <span className="truncate">{canal.nombre}</span>
                  </button>
                </div>
                {casillasFila(canal.id, canal.silenciado || apagadoPorSolo)}
              </div>
            );
          })}

          {filaElegida !== null && patron !== undefined && casillasElegida !== null && (
            <div className="flex items-end gap-1 pt-2">
              <div
                className="flex shrink-0 flex-col items-end gap-1 pr-2 text-xs"
                style={{ width: ANCHO_CABECERA }}
              >
                <span className="text-texto-suave">
                  {datosParametro.nombre} de {nombreFila(banco, filaElegida)}
                </span>
                <div
                  role="group"
                  aria-label="Parámetro del carril"
                  className="flex flex-wrap justify-end gap-0.5"
                >
                  {PARAMETROS_NOTA.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setParametro(p.id)}
                      aria-pressed={parametro === p.id}
                      className={`rounded-sm border px-2 py-1 text-xs ${
                        parametro === p.id
                          ? 'border-acento bg-acento/25'
                          : 'border-borde-fuerte text-texto-suave hover:text-texto'
                      }`}
                    >
                      {p.nombre}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex gap-0.5">
                {pasos.map((paso) => {
                  const nota = casillasElegida.get(paso)?.[0];
                  const f = nota === undefined ? 0 : fraccionParametro(parametro, nota[parametro]);
                  return (
                    <div
                      key={paso}
                      onPointerDown={(evento) => alParametro(evento, paso)}
                      onPointerMove={(evento) => alParametro(evento, paso)}
                      onDoubleClick={() =>
                        cambiarParametroCasilla(
                          banco,
                          filaElegida,
                          paso,
                          parametro,
                          datosParametro.porDefecto,
                        )
                      }
                      className={`relative h-24 w-6 shrink-0 rounded-sm bg-fondo ${
                        paso % PASOS_POR_PULSO === 0 && paso > 0 ? 'ml-1' : ''
                      } ${nota !== undefined ? 'cursor-ns-resize' : ''}`}
                      title={
                        nota === undefined ? undefined : textoParametro(parametro, nota[parametro])
                      }
                    >
                      {datosParametro.bipolar && (
                        <span className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-borde-fuerte" />
                      )}
                      {nota !== undefined && (
                        <span
                          className="absolute inset-x-1 rounded-sm bg-acento-claro"
                          style={
                            datosParametro.bipolar
                              ? {
                                  bottom: `${Math.min(f, 0.5) * 100}%`,
                                  height: `${Math.max(3, Math.abs(f - 0.5) * 100)}%`,
                                }
                              : { bottom: 0, height: `${Math.max(4, f * 100)}%` }
                          }
                        />
                      )}
                      {nota !== undefined && parametro === 'ratchet' && nota.ratchet > 1 && (
                        <span className="pointer-events-none absolute inset-x-0 top-0 text-center font-mono text-[9px]">
                          ×{nota.ratchet}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      <p className="text-xs text-texto-suave">
        Clic en una casilla: poner o quitar (arrastra para pintar; clic derecho borra) · Carril de
        abajo: velocidad, probabilidad, ratchet, paneo o filtro de cada paso del pad elegido
        (arrastra en vertical; doble clic, por defecto) · Punto: silenciar · S: solo (⌘ + clic suma
        varios) · Ruletas: panorama, volumen, tono y largo (Mayús para afinar, doble clic para el
        valor de origen) · Salida: máster o bus · Clic derecho en el nombre: piano roll, copiar,
        cortar, pegar o eliminar · Espacio: play / stop
      </p>
      {menu !== null && (
        <MenuContextual
          x={menu.x}
          y={menu.y}
          titulo={nombreFila(banco, menu.fila)}
          opciones={opcionesMenu(menu.fila)}
          alCerrar={cerrarMenu}
        />
      )}
    </section>
  );
};
