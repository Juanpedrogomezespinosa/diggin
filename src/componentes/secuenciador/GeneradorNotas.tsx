import { useState, type ReactNode } from 'react';
import { claseBoton } from '@/componentes/ui/clases';
import { generarSemilla } from '@/lib/aleatorio';
import {
  PATRONES_ARPEGIO,
  PROGRESIONES,
  RITMOS_ACORDE,
  TEXTO_PATRON_ARPEGIO,
  TEXTO_RITMO_ACORDE,
  acordesSobreNotas,
  arpegiar,
  generarMelodia,
  generarProgresion,
  generarRolls,
  type IdProgresion,
  type NotaGenerada,
  type PatronArpegio,
  type RitmoAcorde,
} from '@/lib/musica/generadores';
import { textoTonalidad, type Tonalidad } from '@/lib/musica/teoria';
import { nombreNota } from '@/lib/pads/midi';
import {
  LARGOS_PATRON,
  PASOS_MAXIMOS,
  type DatosNota,
  type Nota,
  datosDeFila,
  limitesTono,
  type Fila,
} from '@/lib/secuenciador/formato';
import { mostrarMensaje } from '@/stores/interfaz';
import { cambiarLargo, sustituirNotas } from '@/stores/secuenciador';

const clasePequeno = `${claseBoton} !px-2 !py-1 !text-xs`;
const claseSelect = 'rounded-md border border-borde-fuerte bg-fondo px-2 py-1 text-xs';
const claseActivo = '!border-acento !bg-acento/25';

export const HERRAMIENTAS_GENERAR = [
  'progresion',
  'melodia',
  'arpegio',
  'acordes',
  'rolls',
] as const;
export type HerramientaGenerar = (typeof HERRAMIENTAS_GENERAR)[number];
const TEXTO_HERRAMIENTA: Record<HerramientaGenerar, string> = {
  progresion: 'Progresión de acordes',
  melodia: 'Melodía',
  arpegio: 'Arpegio',
  acordes: 'Acordes sobre notas',
  rolls: 'Rolls de charles',
};

/** Rejillas de los arpegios, en pasos. */
const PASOS_ARPEGIO = [
  { pasos: 0.5, texto: '1/32' },
  { pasos: 2 / 3, texto: '1/16T' },
  { pasos: 1, texto: '1/16' },
  { pasos: 4 / 3, texto: '1/8T' },
  { pasos: 2, texto: '1/8' },
] as const;

type Props = {
  banco: number;
  fila: Fila;
  notaRaiz: number;
  tonalidad: Tonalidad;
  largo: number;
  pasosPorCompas: number;
  /** Notas del pad en el patrón y las elegidas (las que usan arpegio, acordes y rolls). */
  notas: readonly Nota[];
  seleccion: ReadonlySet<string>;
  alGenerar: (ids: string[]) => void;
};

const Campo = ({ etiqueta, children }: { etiqueta: string; children: ReactNode }) => (
  <label className="flex items-center gap-1 text-xs">
    <span className="text-texto-suave">{etiqueta}</span>
    {children}
  </label>
);

/**
 * Generadores del piano roll: todo sale de la tonalidad del proyecto y de la nota raíz del
 * pad, y con la misma semilla da lo mismo. Lo generado queda elegido; ⌘Z lo deshace entero.
 */
export const GeneradorNotas = ({
  banco,
  fila,
  notaRaiz,
  tonalidad,
  largo,
  pasosPorCompas,
  notas,
  seleccion,
  alGenerar,
}: Props) => {
  const [herramienta, setHerramienta] = useState<HerramientaGenerar>('progresion');
  const [semilla, setSemilla] = useState(generarSemilla);
  const [reemplazar, setReemplazar] = useState(true);
  const [compases, setCompases] = useState(Math.max(1, Math.round(largo / pasosPorCompas)));
  const [octava, setOctava] = useState(0);
  // Progresión
  const [progresion, setProgresion] = useState<IdProgresion>('aleatoria');
  const [acordesPorCompas, setAcordesPorCompas] = useState<1 | 2>(1);
  const [notasPorAcorde, setNotasPorAcorde] = useState<3 | 4>(3);
  const [ritmo, setRitmo] = useState<RitmoAcorde>('sostenido');
  const [conBajo, setConBajo] = useState(false);
  // Melodía
  const [densidad, setDensidad] = useState(0.5);
  const [rejillaMelodia, setRejillaMelodia] = useState(1);
  const [rango, setRango] = useState(12);
  // Arpegio
  const [patronArpegio, setPatronArpegio] = useState<PatronArpegio>('arriba');
  const [pasoArpegio, setPasoArpegio] = useState(1);
  const [octavasArpegio, setOctavasArpegio] = useState(1);
  const [gate, setGate] = useState(0.8);
  // Rolls
  const [baseRolls, setBaseRolls] = useState(2);
  const [densidadRolls, setDensidadRolls] = useState(0.3);
  const [subirTono, setSubirTono] = useState(false);

  const compasesMaximos = Math.max(1, Math.floor(PASOS_MAXIMOS / pasosPorCompas));
  const base = notaRaiz + octava * 12;
  const elegidas = notas.filter((nota) => seleccion.has(nota.id));
  const entrada = elegidas.length > 0 ? elegidas : notas;
  const usaEntrada = herramienta === 'arpegio' || herramienta === 'acordes';

  /** A nota del pad: semitonos sobre la raíz, plegando por octavas lo que no quepa. */
  const aDatos = (generadas: readonly NotaGenerada[]): DatosNota[] =>
    generadas.map((g) => {
      let tono = g.nota - notaRaiz;
      const limites = limitesTono(fila);
      while (tono > limites.maximo) tono -= 12;
      while (tono < limites.minimo) tono += 12;
      return {
        ...datosDeFila(fila),
        inicio: g.inicio,
        duracion: g.duracion,
        tono,
        velocidad: g.velocidad,
      };
    });
  const aEntrada = (lista: readonly Nota[]) =>
    lista.map((n) => ({
      inicio: n.inicio,
      duracion: n.duracion,
      nota: notaRaiz + n.tono,
      velocidad: n.velocidad,
    }));
  const idsEnRango = (desde: number, hasta: number): Set<string> =>
    new Set(notas.filter((n) => n.inicio >= desde - 0.001 && n.inicio < hasta).map((n) => n.id));

  /** Alarga el patrón si lo que se genera no cabe (hasta 64 pasos). */
  const asegurarLargo = (pasos: number): void => {
    if (pasos <= largo) return;
    const nuevo = LARGOS_PATRON.find((l) => l >= pasos) ?? 64;
    cambiarLargo(banco, nuevo);
    mostrarMensaje(`El patrón pasa a ${nuevo} pasos para que quepa lo generado`);
  };

  const generar = (conSemilla: number): void => {
    let generadas: NotaGenerada[] = [];
    let quitar = new Set<string>();
    const pasosTotales = compases * pasosPorCompas;
    switch (herramienta) {
      case 'progresion':
        asegurarLargo(pasosTotales);
        generadas = generarProgresion({
          tonalidad,
          progresion,
          compases,
          pasosPorCompas,
          acordesPorCompas,
          notasPorAcorde,
          base,
          ritmo,
          conBajo,
          semilla: conSemilla,
        });
        if (reemplazar) quitar = idsEnRango(0, pasosTotales);
        break;
      case 'melodia':
        asegurarLargo(pasosTotales);
        generadas = generarMelodia({
          tonalidad,
          compases,
          pasosPorCompas,
          rejilla: rejillaMelodia,
          densidad,
          base,
          rango,
          semilla: conSemilla,
        });
        if (reemplazar) quitar = idsEnRango(0, pasosTotales);
        break;
      case 'arpegio':
        generadas = arpegiar(aEntrada(entrada), {
          tonalidad,
          patron: patronArpegio,
          paso: pasoArpegio,
          octavas: octavasArpegio,
          gate,
          semilla: conSemilla,
        });
        quitar = new Set(entrada.map((n) => n.id));
        break;
      case 'acordes':
        generadas = acordesSobreNotas(aEntrada(entrada), tonalidad, notasPorAcorde, true);
        quitar = new Set(entrada.map((n) => n.id));
        break;
      case 'rolls': {
        // En la selección (de su primera a su última nota) o en todo el patrón
        const desde = elegidas.length > 0 ? Math.min(...elegidas.map((n) => n.inicio)) : 0;
        const hasta =
          elegidas.length > 0 ? Math.max(...elegidas.map((n) => n.inicio + n.duracion)) : largo;
        generadas = generarRolls({
          desde,
          hasta,
          base: baseRolls,
          densidad: densidadRolls,
          nota: base,
          subirTono,
          semilla: conSemilla,
        });
        if (reemplazar) quitar = idsEnRango(desde, hasta);
        break;
      }
    }
    if (generadas.length === 0) {
      mostrarMensaje(
        usaEntrada ? 'Pinta o elige antes algunas notas' : 'No ha salido ninguna nota',
      );
      return;
    }
    alGenerar(sustituirNotas(banco, quitar, aDatos(generadas)));
  };

  const otraVez = (): void => {
    const nueva = generarSemilla();
    setSemilla(nueva);
    generar(nueva);
  };

  const selectorCompases = (
    <Campo etiqueta="Compases">
      <select
        className={claseSelect}
        value={compases}
        onChange={(evento) => setCompases(Number(evento.target.value))}
      >
        {Array.from({ length: compasesMaximos }, (_, i) => i + 1).map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
    </Campo>
  );
  const selectorOctava = (
    <Campo etiqueta="Octava">
      <select
        className={claseSelect}
        value={octava}
        onChange={(evento) => setOctava(Number(evento.target.value))}
      >
        {[-2, -1, 0, 1].map((o) => (
          <option key={o} value={o}>
            {nombreNota(notaRaiz + o * 12)}
          </option>
        ))}
      </select>
    </Campo>
  );
  const deslizador = (
    etiqueta: string,
    valor: number,
    cambiar: (v: number) => void,
    texto: string,
    minimo = 0,
    maximo = 1,
    paso = 0.05,
  ) => (
    <Campo etiqueta={etiqueta}>
      <input
        type="range"
        min={minimo}
        max={maximo}
        step={paso}
        value={valor}
        onChange={(evento) => cambiar(Number(evento.target.value))}
        className="w-24 accent-[var(--color-acento)]"
      />
      <span className="w-10 font-mono">{texto}</span>
    </Campo>
  );

  return (
    <div className="space-y-2 rounded-md border border-acento/60 bg-superficie p-2">
      <div className="flex flex-wrap items-center gap-1">
        {HERRAMIENTAS_GENERAR.map((id) => (
          <button
            key={id}
            type="button"
            className={`${clasePequeno} ${herramienta === id ? claseActivo : ''}`}
            aria-pressed={herramienta === id}
            onClick={() => setHerramienta(id)}
          >
            {TEXTO_HERRAMIENTA[id]}
          </button>
        ))}
        <span className="ml-auto text-xs text-texto-suave">
          {textoTonalidad(tonalidad)} · raíz {nombreNota(notaRaiz)}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {herramienta === 'progresion' && (
          <>
            <Campo etiqueta="Progresión">
              <select
                className={claseSelect}
                value={progresion}
                onChange={(evento) =>
                  setProgresion(
                    PROGRESIONES.find((p) => p.id === evento.target.value)?.id ?? 'aleatoria',
                  )
                }
              >
                {PROGRESIONES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            </Campo>
            {selectorCompases}
            <Campo etiqueta="Acordes por compás">
              <select
                className={claseSelect}
                value={acordesPorCompas}
                onChange={(evento) => setAcordesPorCompas(evento.target.value === '2' ? 2 : 1)}
              >
                <option value={1}>1</option>
                <option value={2}>2</option>
              </select>
            </Campo>
            <Campo etiqueta="Notas">
              <select
                className={claseSelect}
                value={notasPorAcorde}
                onChange={(evento) => setNotasPorAcorde(evento.target.value === '4' ? 4 : 3)}
              >
                <option value={3}>Tríadas</option>
                <option value={4}>Cuatriadas (7.ª)</option>
              </select>
            </Campo>
            <Campo etiqueta="Ritmo">
              <select
                className={claseSelect}
                value={ritmo}
                onChange={(evento) =>
                  setRitmo(RITMOS_ACORDE.find((r) => r === evento.target.value) ?? 'sostenido')
                }
              >
                {RITMOS_ACORDE.map((r) => (
                  <option key={r} value={r}>
                    {TEXTO_RITMO_ACORDE[r]}
                  </option>
                ))}
              </select>
            </Campo>
            {selectorOctava}
            <label className="flex items-center gap-1 text-xs">
              <input
                type="checkbox"
                checked={conBajo}
                onChange={(evento) => setConBajo(evento.target.checked)}
              />
              Bajo una octava abajo
            </label>
          </>
        )}

        {herramienta === 'melodia' && (
          <>
            {selectorCompases}
            <Campo etiqueta="Rejilla">
              <select
                className={claseSelect}
                value={rejillaMelodia}
                onChange={(evento) => setRejillaMelodia(Number(evento.target.value))}
              >
                <option value={1}>1/16</option>
                <option value={2}>1/8</option>
              </select>
            </Campo>
            {deslizador(
              'Densidad',
              densidad,
              setDensidad,
              `${Math.round(densidad * 100)} %`,
              0.1,
              1,
            )}
            <Campo etiqueta="Registro">
              <select
                className={claseSelect}
                value={rango}
                onChange={(evento) => setRango(Number(evento.target.value))}
              >
                <option value={7}>Estrecho (±5.ª)</option>
                <option value={12}>Una octava</option>
                <option value={19}>Amplio</option>
              </select>
            </Campo>
            {selectorOctava}
          </>
        )}

        {herramienta === 'arpegio' && (
          <>
            <Campo etiqueta="Patrón">
              <select
                className={claseSelect}
                value={patronArpegio}
                onChange={(evento) =>
                  setPatronArpegio(
                    PATRONES_ARPEGIO.find((p) => p === evento.target.value) ?? 'arriba',
                  )
                }
              >
                {PATRONES_ARPEGIO.map((p) => (
                  <option key={p} value={p}>
                    {TEXTO_PATRON_ARPEGIO[p]}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo etiqueta="Velocidad">
              <select
                className={claseSelect}
                value={pasoArpegio}
                onChange={(evento) => setPasoArpegio(Number(evento.target.value))}
              >
                {PASOS_ARPEGIO.map((p) => (
                  <option key={p.texto} value={p.pasos}>
                    {p.texto}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo etiqueta="Octavas">
              <select
                className={claseSelect}
                value={octavasArpegio}
                onChange={(evento) => setOctavasArpegio(Number(evento.target.value))}
              >
                {[1, 2, 3].map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </Campo>
            {deslizador('Gate', gate, setGate, `${Math.round(gate * 100)} %`, 0.1, 1)}
          </>
        )}

        {herramienta === 'acordes' && (
          <Campo etiqueta="Notas">
            <select
              className={claseSelect}
              value={notasPorAcorde}
              onChange={(evento) => setNotasPorAcorde(evento.target.value === '4' ? 4 : 3)}
            >
              <option value={3}>Tríadas</option>
              <option value={4}>Cuatriadas (7.ª)</option>
            </select>
          </Campo>
        )}

        {herramienta === 'rolls' && (
          <>
            <Campo etiqueta="Base">
              <select
                className={claseSelect}
                value={baseRolls}
                onChange={(evento) => setBaseRolls(Number(evento.target.value))}
              >
                <option value={2}>Corcheas</option>
                <option value={1}>Semicorcheas</option>
              </select>
            </Campo>
            {deslizador(
              'Rolls',
              densidadRolls,
              setDensidadRolls,
              `${Math.round(densidadRolls * 100)} %`,
              0,
              0.8,
            )}
            {selectorOctava}
            <label className="flex items-center gap-1 text-xs">
              <input
                type="checkbox"
                checked={subirTono}
                onChange={(evento) => setSubirTono(evento.target.checked)}
              />
              Los rolls suben de tono
            </label>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-borde pt-2">
        <button
          type="button"
          className={`${clasePequeno} ${claseActivo}`}
          onClick={() => generar(semilla)}
        >
          ✦ Generar
        </button>
        <button
          type="button"
          className={clasePequeno}
          onClick={otraVez}
          title="Otra semilla: otro resultado con los mismos ajustes"
        >
          🎲 Otra
        </button>
        <Campo etiqueta="Semilla">
          <input
            type="number"
            className="w-28 rounded-md border border-borde-fuerte bg-fondo px-2 py-1 font-mono text-xs"
            value={semilla}
            onChange={(evento) =>
              setSemilla(Math.max(1, Math.round(Number(evento.target.value) || 1)))
            }
          />
        </Campo>
        {!usaEntrada && (
          <label className="flex items-center gap-1 text-xs">
            <input
              type="checkbox"
              checked={reemplazar}
              onChange={(evento) => setReemplazar(evento.target.checked)}
            />
            Reemplazar lo que hay en ese tramo
          </label>
        )}
        <span className="text-xs text-texto-suave">
          {usaEntrada
            ? `Sobre ${elegidas.length > 0 ? `las ${elegidas.length} notas elegidas` : `todas las notas del pad (${notas.length})`}`
            : herramienta === 'rolls'
              ? elegidas.length > 0
                ? 'En el tramo de las notas elegidas'
                : 'En todo el patrón'
              : `Desde el principio del patrón · ${compases} compás${compases === 1 ? '' : 'es'}`}{' '}
          · ⌘Z lo deshace
        </span>
      </div>
    </div>
  );
};
