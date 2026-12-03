import { useStore } from '@nanostores/react';
import { useState, type ReactNode } from 'react';
import { CampoNumero } from '@/componentes/sampler/CampoNumero';
import { claseBoton, clasePanel } from '@/componentes/ui/clases';
import {
  CURVAS,
  ETIQUETAS_CURVA,
  ETIQUETAS_FILTRO,
  FILTROS,
  type Curva,
  type Filtro,
} from '@/lib/editor/formato';
import {
  $estado,
  $portapapeles,
  $seleccion,
  $sonido,
  LIMITES,
  aplicarFiltro,
  aplicarFundido,
  aplicarGanancia,
  aplicarTempoTono,
  borrarSeleccion,
  copiar,
  cortar,
  insertarSilencio,
  invertir,
  normalizar,
  pegar,
  quitarDc,
  recortarASeleccion,
  silenciar,
} from '@/stores/editor';

const clasePequeno = `${claseBoton} !px-2.5 !py-1 !text-xs`;
const claseSelect = 'rounded-md border border-borde-fuerte bg-fondo px-2 py-1 text-sm';

const limitar = (valor: number, { minimo, maximo }: { minimo: number; maximo: number }): number =>
  Math.min(maximo, Math.max(minimo, valor));

const Grupo = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <fieldset className="space-y-2 rounded-lg border border-borde p-3">
    <legend className="px-1 text-xs font-semibold tracking-wide text-texto-suave uppercase">
      {titulo}
    </legend>
    {children}
  </fieldset>
);

const Fila = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-wrap items-center gap-2">{children}</div>
);

/** Las operaciones del editor, por grupos. Sin selección, van a todo el audio. */
export const Herramientas = () => {
  const sonido = useStore($sonido);
  const seleccion = useStore($seleccion);
  const portapapeles = useStore($portapapeles);
  const estado = useStore($estado);

  const [silencio, setSilencio] = useState(1);
  const [db, setDb] = useState(3);
  const [pico, setPico] = useState(-0.3);
  const [curva, setCurva] = useState<Curva>('s');
  const [velocidad, setVelocidad] = useState(100);
  const [semitonos, setSemitonos] = useState(0);
  const [vinilo, setVinilo] = useState(false);
  const [bpmDe, setBpmDe] = useState(90);
  const [bpmA, setBpmA] = useState(90);
  const [filtro, setFiltro] = useState<Filtro>('pasoBajo');
  const [frecuencia, setFrecuencia] = useState(800);

  if (sonido === null) return null;
  const ocupado = estado.tipo === 'cargando';
  const sinSeleccion = seleccion === null;
  const destino = sinSeleccion ? 'a todo el audio' : 'a la selección';
  const factor = velocidad / 100;
  const semitonosTotales = semitonos + (vinilo ? 12 * Math.log2(factor) : 0);

  return (
    <section aria-labelledby="titulo-herramientas" className={`${clasePanel} !space-y-3`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="titulo-herramientas" className="text-lg font-semibold">
          Herramientas
        </h2>
        <p className="text-xs text-texto-suave">Se aplican {destino}. Todo se puede deshacer.</p>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Grupo titulo="Edición">
          <Fila>
            <button
              type="button"
              className={clasePequeno}
              disabled={ocupado || sinSeleccion}
              onClick={() => void cortar()}
              title="⌘X"
            >
              Cortar
            </button>
            <button
              type="button"
              className={clasePequeno}
              disabled={ocupado || sinSeleccion}
              onClick={copiar}
              title="⌘C"
            >
              Copiar
            </button>
            <button
              type="button"
              className={clasePequeno}
              disabled={ocupado || portapapeles === null}
              onClick={() => void pegar()}
              title={sinSeleccion ? '⌘V · Pega en el cursor' : '⌘V · Pega en lugar de la selección'}
            >
              Pegar
            </button>
            <button
              type="button"
              className={clasePequeno}
              disabled={ocupado || sinSeleccion}
              onClick={() => void borrarSeleccion()}
              title="Supr"
            >
              Borrar
            </button>
            <button
              type="button"
              className={clasePequeno}
              disabled={ocupado || sinSeleccion}
              onClick={() => void recortarASeleccion()}
              title="Mayús + Supr · Se queda solo con la selección"
            >
              Recortar a la selección
            </button>
            <button
              type="button"
              className={clasePequeno}
              disabled={ocupado}
              onClick={() => void silenciar()}
            >
              Silenciar
            </button>
          </Fila>
          <Fila>
            <CampoNumero
              etiqueta="Silencio de"
              valor={silencio}
              decimales={3}
              paso={0.1}
              sufijo="s"
              alCambiar={(valor) => setSilencio(limitar(valor, LIMITES.silencio))}
            />
            <button
              type="button"
              className={clasePequeno}
              disabled={ocupado}
              onClick={() => void insertarSilencio(silencio)}
              title={sinSeleccion ? 'En el cursor' : 'Al principio de la selección'}
            >
              Insertar silencio
            </button>
          </Fila>
        </Grupo>

        <Grupo titulo="Volumen">
          <Fila>
            <CampoNumero
              etiqueta="Ganancia"
              valor={db}
              decimales={1}
              paso={1}
              sufijo="dB"
              alCambiar={(valor) => setDb(limitar(valor, LIMITES.ganancia))}
            />
            <button
              type="button"
              className={clasePequeno}
              disabled={ocupado || db === 0}
              onClick={() => void aplicarGanancia(db)}
            >
              Aplicar ganancia
            </button>
          </Fila>
          <Fila>
            <CampoNumero
              etiqueta="Normalizar a"
              valor={pico}
              decimales={1}
              paso={0.5}
              sufijo="dB"
              alCambiar={(valor) => setPico(limitar(valor, LIMITES.normalizar))}
            />
            <button
              type="button"
              className={clasePequeno}
              disabled={ocupado}
              onClick={() => void normalizar(pico)}
              title="Sube o baja para que el pico quede en ese nivel"
            >
              Normalizar
            </button>
          </Fila>
          <Fila>
            <label className="flex items-center gap-2 text-sm">
              <span className="text-texto-suave">Curva</span>
              <select
                className={claseSelect}
                value={curva}
                onChange={(evento) =>
                  setCurva(CURVAS.find((c) => c === evento.target.value) ?? 's')
                }
              >
                {CURVAS.map((valor) => (
                  <option key={valor} value={valor}>
                    {ETIQUETAS_CURVA[valor]}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className={clasePequeno}
              disabled={ocupado}
              onClick={() => void aplicarFundido('entrada', curva)}
            >
              Fundido de entrada
            </button>
            <button
              type="button"
              className={clasePequeno}
              disabled={ocupado}
              onClick={() => void aplicarFundido('salida', curva)}
            >
              Fundido de salida
            </button>
            <button
              type="button"
              className={clasePequeno}
              disabled={ocupado}
              onClick={() => void quitarDc()}
              title="Centra la onda en cero si está desplazada"
            >
              Quitar DC
            </button>
          </Fila>
        </Grupo>

        <Grupo titulo="Tempo y tono">
          <Fila>
            <CampoNumero
              etiqueta="Velocidad"
              valor={velocidad}
              decimales={2}
              paso={1}
              sufijo="%"
              alCambiar={(valor) => setVelocidad(limitar(valor / 100, LIMITES.velocidad) * 100)}
            />
            <CampoNumero
              etiqueta="Tono"
              valor={semitonos}
              decimales={2}
              paso={1}
              sufijo="st"
              alCambiar={(valor) => setSemitonos(limitar(valor, LIMITES.semitonos))}
            />
          </Fila>
          <Fila>
            <CampoNumero
              etiqueta="De"
              valor={bpmDe}
              decimales={2}
              paso={1}
              sufijo="BPM"
              alCambiar={(valor) => setBpmDe(Math.max(1, valor))}
            />
            <CampoNumero
              etiqueta="a"
              valor={bpmA}
              decimales={2}
              paso={1}
              sufijo="BPM"
              alCambiar={(valor) => setBpmA(Math.max(1, valor))}
            />
            <button
              type="button"
              className={clasePequeno}
              onClick={() => setVelocidad(limitar(bpmA / bpmDe, LIMITES.velocidad) * 100)}
              title="Calcula la velocidad para pasar de un tempo a otro"
            >
              Calcular velocidad
            </button>
          </Fila>
          <Fila>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-acento"
                checked={vinilo}
                onChange={(evento) => setVinilo(evento.target.checked)}
              />
              Como un vinilo (el tono sigue a la velocidad)
            </label>
            <button
              type="button"
              className={clasePequeno}
              disabled={
                ocupado || (Math.abs(factor - 1) < 1e-6 && Math.abs(semitonosTotales) < 1e-6)
              }
              onClick={() => void aplicarTempoTono(factor, semitonosTotales)}
            >
              Aplicar tempo y tono
            </button>
            {vinilo && Math.abs(factor - 1) > 1e-6 && (
              <span className="text-xs text-texto-suave">
                Tono total {semitonosTotales > 0 ? '+' : ''}
                {semitonosTotales.toLocaleString('es', { maximumFractionDigits: 2 })} st
              </span>
            )}
          </Fila>
        </Grupo>

        <Grupo titulo="Efectos">
          <Fila>
            <button
              type="button"
              className={clasePequeno}
              disabled={ocupado}
              onClick={() => void invertir()}
              title="El audio suena al revés"
            >
              Invertir (reverse)
            </button>
          </Fila>
          <Fila>
            <label className="flex items-center gap-2 text-sm">
              <span className="text-texto-suave">Filtro</span>
              <select
                className={claseSelect}
                value={filtro}
                onChange={(evento) =>
                  setFiltro(FILTROS.find((f) => f === evento.target.value) ?? 'pasoBajo')
                }
              >
                {FILTROS.map((valor) => (
                  <option key={valor} value={valor}>
                    {ETIQUETAS_FILTRO[valor]}
                  </option>
                ))}
              </select>
            </label>
            <CampoNumero
              etiqueta="a"
              valor={frecuencia}
              decimales={0}
              paso={50}
              sufijo="Hz"
              alCambiar={(valor) => setFrecuencia(limitar(valor, LIMITES.frecuencia))}
            />
            <button
              type="button"
              className={clasePequeno}
              disabled={ocupado}
              onClick={() => void aplicarFiltro(filtro, frecuencia)}
              title="24 dB por octava"
            >
              Aplicar filtro
            </button>
          </Fila>
        </Grupo>
      </div>
    </section>
  );
};
