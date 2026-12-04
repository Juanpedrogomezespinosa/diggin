import { useMemo, useRef, type PointerEvent as EventoPuntero, type ReactNode } from 'react';
import { Ruleta } from '@/componentes/ui/Ruleta';
import {
  FRECUENCIA_AGUDOS_EQ,
  FRECUENCIA_GRAVES_EQ,
  bandasDe,
  respuestaBandas,
  tieneBandas,
} from '@/lib/mezcla/bandas';
import {
  EFECTOS,
  divisionEfecto,
  gananciaEqDb,
  relajacionCompresor,
  type Efecto,
} from '@/lib/mezcla/catalogo';
import { agruparHistorial } from '@/stores/pads';

// Editor de un efecto de la mesa: un visor que enseña lo que hace (la curva del EQ, la del
// compresor, los ecos del delay, la cola de la reverb…), con puntos que se arrastran donde
// tiene sentido, y debajo cada control con su nombre y su valor.

const ANCHO = 360;
const ALTO = 150;
const MARGEN = 10;

type Props = {
  efecto: Efecto;
  bpm: number;
  alCambiar: (parametro: number, valor: number) => void;
};

/** Controles que salen del centro (ganancias del EQ, corte del filtro DJ). */
const BIPOLARES: Partial<Record<Efecto['tipo'], readonly number[]>> = {
  eq: [1, 3, 5, 6],
  filtroDj: [0],
};

const limitar = (valor: number): number => Math.min(1, Math.max(0, valor));

// --- Escalas ---

/** Frecuencia (20 Hz – 20 kHz, logarítmica) ↔ x. La fracción es justo el valor del control. */
const xDeFrecuencia = (frecuencia: number): number => (Math.log10(frecuencia / 20) / 3) * ANCHO;

const RANGO_DB = 24;
const yDeDb = (db: number): number =>
  ALTO / 2 - (Math.max(-RANGO_DB, Math.min(RANGO_DB, db)) / RANGO_DB) * (ALTO / 2 - MARGEN);
const dbDeY = (y: number): number => ((ALTO / 2 - y) / (ALTO / 2 - MARGEN)) * RANGO_DB;

const ruta = (puntos: readonly [number, number][]): string =>
  puntos.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

const Texto = ({
  x,
  y,
  children,
  ancla = 'start',
}: {
  x: number;
  y: number;
  children: ReactNode;
  ancla?: 'start' | 'middle' | 'end';
}) => (
  <text x={x} y={y} textAnchor={ancla} className="fill-texto-suave font-mono" fontSize={9}>
    {children}
  </text>
);

/** Rejilla de frecuencias (100 Hz, 1 kHz, 10 kHz) y de dB. */
const RejillaFrecuencias = () => (
  <g>
    {[50, 100, 200, 500, 1000, 2000, 5000, 10000].map((f) => (
      <line
        key={f}
        x1={xDeFrecuencia(f)}
        x2={xDeFrecuencia(f)}
        y1={0}
        y2={ALTO}
        className="stroke-white/5"
      />
    ))}
    {[-18, -12, -6, 6, 12, 18].map((db) => (
      <line key={db} x1={0} x2={ANCHO} y1={yDeDb(db)} y2={yDeDb(db)} className="stroke-white/5" />
    ))}
    <line x1={0} x2={ANCHO} y1={yDeDb(0)} y2={yDeDb(0)} className="stroke-white/15" />
    <Texto x={xDeFrecuencia(100) + 2} y={ALTO - 3}>
      100
    </Texto>
    <Texto x={xDeFrecuencia(1000) + 2} y={ALTO - 3}>
      1k
    </Texto>
    <Texto x={xDeFrecuencia(10000) + 2} y={ALTO - 3}>
      10k
    </Texto>
    <Texto x={3} y={yDeDb(12) + 3}>
      +12
    </Texto>
    <Texto x={3} y={yDeDb(-12) + 3}>
      −12
    </Texto>
  </g>
);

const FRECUENCIAS = (() => {
  const lista = new Float32Array(180);
  for (let i = 0; i < lista.length; i += 1) lista[i] = 20 * 1000 ** (i / (lista.length - 1));
  return lista;
})();

/** Puntos que se arrastran en el visor: qué control mueve cada eje. */
type Asa = {
  id: string;
  x: number;
  y: number;
  color: string;
  etiqueta: string;
  /** Control que mueve en horizontal (la fracción de x es el valor). */
  controlX?: number;
  /** Control que mueve en vertical, y cómo pasa de y al valor. */
  controlY?: { indice: number; desdeY: (y: number) => number };
};

const asasEq = (p: readonly number[]): Asa[] => {
  const ganancia = { desdeY: (y: number) => limitar(dbDeY(y) / 36 + 0.5) };
  const alto = p[0] ?? 0;
  const bajo = p[7] ?? 1;
  return [
    {
      id: 'pa',
      x: alto < 0.01 ? 4 : alto * ANCHO,
      y: yDeDb(0),
      color: '#94a3b8',
      etiqueta: 'PA',
      controlX: 0,
    },
    {
      id: 'g',
      x: xDeFrecuencia(FRECUENCIA_GRAVES_EQ),
      y: yDeDb(gananciaEqDb(p[1] ?? 0.5)),
      color: '#ef4444',
      etiqueta: 'G',
      controlY: { indice: 1, ...ganancia },
    },
    {
      id: 'm1',
      x: (p[2] ?? 0.43) * ANCHO,
      y: yDeDb(gananciaEqDb(p[3] ?? 0.5)),
      color: '#facc15',
      etiqueta: '1',
      controlX: 2,
      controlY: { indice: 3, ...ganancia },
    },
    {
      id: 'm2',
      x: (p[4] ?? 0.7) * ANCHO,
      y: yDeDb(gananciaEqDb(p[5] ?? 0.5)),
      color: '#22c55e',
      etiqueta: '2',
      controlX: 4,
      controlY: { indice: 5, ...ganancia },
    },
    {
      id: 'a',
      x: xDeFrecuencia(FRECUENCIA_AGUDOS_EQ),
      y: yDeDb(gananciaEqDb(p[6] ?? 0.5)),
      color: '#3b82f6',
      etiqueta: 'A',
      controlY: { indice: 6, ...ganancia },
    },
    {
      id: 'pb',
      x: bajo > 0.99 ? ANCHO - 4 : bajo * ANCHO,
      y: yDeDb(0),
      color: '#a855f7',
      etiqueta: 'PB',
      controlX: 7,
    },
  ];
};

// --- Visores ---

const VisorBandas = ({ efecto }: { efecto: Efecto }) => {
  if (!tieneBandas(efecto.tipo)) return null;
  const respuesta = respuestaBandas(bandasDe(efecto.tipo, efecto.parametros, 44100), FRECUENCIAS);
  const puntos = Array.from(FRECUENCIAS, (f, i): [number, number] => [
    xDeFrecuencia(f),
    yDeDb(respuesta[i] ?? 0),
  ]);
  const linea = ruta(puntos);
  return (
    <g>
      <RejillaFrecuencias />
      <path d={`${linea} L${ANCHO},${yDeDb(0)} L0,${yDeDb(0)} Z`} className="fill-acento/15" />
      <path d={linea} className="fill-none stroke-acento" strokeWidth={2} />
    </g>
  );
};

/** Curva de entrada → salida del compresor (con rodilla y ganancia). */
const VisorCompresor = ({ efecto }: { efecto: Efecto }) => {
  const [umbral = 0.5, ratio = 0.4, ganancia = 0.3, , , rodilla = 0.2] = efecto.parametros;
  const t = -umbral * 50;
  const r = 1 + ratio * 19;
  const k = rodilla * 30;
  const g = ganancia * 24;
  const curva = (x: number): number => {
    if (2 * (x - t) < -k) return x;
    if (k > 0 && 2 * Math.abs(x - t) <= k)
      return x + ((1 / r - 1) * (x - t + k / 2) ** 2) / (2 * k);
    return t + (x - t) / r;
  };
  const xDe = (db: number): number => ((db + 60) / 60) * ANCHO;
  const yDe = (db: number): number => MARGEN + ((24 - db) / 84) * (ALTO - 2 * MARGEN);
  const puntos: [number, number][] = [];
  for (let db = -60; db <= 0; db += 0.5) puntos.push([xDe(db), yDe(curva(db) + g)]);
  return (
    <g>
      {[-48, -36, -24, -12].map((db) => (
        <line key={db} x1={xDe(db)} x2={xDe(db)} y1={0} y2={ALTO} className="stroke-white/5" />
      ))}
      <line
        x1={xDe(-60)}
        y1={yDe(-60)}
        x2={xDe(0)}
        y2={yDe(0)}
        className="stroke-white/20"
        strokeDasharray="3 3"
      />
      <line x1={0} x2={ANCHO} y1={yDe(0)} y2={yDe(0)} className="stroke-white/15" />
      <line
        x1={xDe(t)}
        x2={xDe(t)}
        y1={0}
        y2={ALTO}
        className="stroke-yellow-400/60"
        strokeDasharray="4 3"
      />
      <path d={ruta(puntos)} className="fill-none stroke-acento" strokeWidth={2.5} />
      <Texto x={xDe(t) + 4} y={14}>
        umbral {Math.round(t)} dB
      </Texto>
      <Texto x={ANCHO - 4} y={ALTO - 6} ancla="end">
        {r.toFixed(1).replace('.', ',')}:1 · +{Math.round(g)} dB
      </Texto>
      <Texto x={4} y={ALTO - 6}>
        entrada →
      </Texto>
    </g>
  );
};

const VisorLimitador = ({ efecto }: { efecto: Efecto }) => {
  const [empuje = 0.2, techo = 0.9, relajacion = 0.3] = efecto.parametros;
  const e = empuje * 18;
  const c = -(1 - techo) * 10;
  const xDe = (db: number): number => ((db + 36) / 42) * ANCHO;
  const yDe = (db: number): number => MARGEN + ((6 - db) / 42) * (ALTO - 2 * MARGEN);
  const puntos: [number, number][] = [];
  for (let db = -36; db <= 6; db += 0.25) {
    const x = db + e;
    // Recorte suave cerca del techo
    const salida = x < c - 2 ? x : c - 2 + 2 * Math.tanh((x - (c - 2)) / 2);
    puntos.push([xDe(db), yDe(salida)]);
  }
  return (
    <g>
      <line
        x1={0}
        x2={ANCHO}
        y1={yDe(c)}
        y2={yDe(c)}
        className="stroke-red-500"
        strokeDasharray="4 3"
      />
      <line
        x1={xDe(-36)}
        y1={yDe(-36)}
        x2={xDe(6)}
        y2={yDe(6)}
        className="stroke-white/20"
        strokeDasharray="3 3"
      />
      <path d={ruta(puntos)} className="fill-none stroke-acento" strokeWidth={2.5} />
      <Texto x={4} y={yDe(c) - 4}>
        techo {c.toFixed(1).replace('.', ',')} dB
      </Texto>
      <Texto x={ANCHO - 4} y={ALTO - 6} ancla="end">
        empuje +{e.toFixed(1).replace('.', ',')} dB ·{' '}
        {Math.round(relajacionCompresor(relajacion) * 1000)} ms
      </Texto>
    </g>
  );
};

/** Una onda antes (gris) y después (color) de saturarla. */
const VisorSaturacion = ({ efecto }: { efecto: Efecto }) => {
  const [empuje = 0.3, , mezcla = 1] = efecto.parametros;
  const g = 1 + empuje * 15;
  const seco = Math.cos((mezcla * Math.PI) / 2);
  const humedo = Math.sin((mezcla * Math.PI) / 2);
  const entrada: [number, number][] = [];
  const salida: [number, number][] = [];
  for (let i = 0; i <= 200; i += 1) {
    const x = (i / 200) * ANCHO;
    const s = 0.8 * Math.sin((i / 200) * Math.PI * 4);
    const y = seco * s + humedo * (Math.tanh(g * s) / Math.sqrt(g)) * 1.6;
    entrada.push([x, ALTO / 2 - s * (ALTO / 2 - MARGEN)]);
    salida.push([x, ALTO / 2 - Math.max(-1, Math.min(1, y)) * (ALTO / 2 - MARGEN)]);
  }
  return (
    <g>
      <line x1={0} x2={ANCHO} y1={ALTO / 2} y2={ALTO / 2} className="stroke-white/10" />
      <path d={ruta(entrada)} className="fill-none stroke-white/25" strokeWidth={1.5} />
      <path d={ruta(salida)} className="fill-none stroke-acento" strokeWidth={2.5} />
      <Texto x={ANCHO - 4} y={14} ancla="end">
        ×{g.toFixed(1).replace('.', ',')}
      </Texto>
    </g>
  );
};

/** Los ecos en un compás y medio (a tempo); en ping-pong, uno arriba (I) y otro abajo (D). */
const VisorDelay = ({ efecto, bpm }: { efecto: Efecto; bpm: number }) => {
  const [tiempo = 0.6, realimentacion = 0.4, mezcla = 0.35, , ping = 0] = efecto.parametros;
  const division = divisionEfecto(tiempo);
  const pulsos = 6;
  const xDe = (pulso: number): number => MARGEN + (pulso / pulsos) * (ANCHO - 2 * MARGEN);
  const pingPong = ping >= 0.5;
  const base = pingPong ? ALTO / 2 : ALTO - 16;
  const altoMaximo = pingPong ? ALTO / 2 - MARGEN : ALTO - 16 - MARGEN;
  const ecos: { x: number; nivel: number; lado: number }[] = [];
  for (let n = 1; n * division.pulsos <= pulsos && n < 64; n += 1) {
    const nivel = Math.sin((mezcla * Math.PI) / 2) * (realimentacion * 0.92) ** (n - 1);
    if (nivel < 0.02) break;
    ecos.push({ x: xDe(n * division.pulsos), nivel, lado: pingPong && n % 2 === 0 ? 1 : -1 });
  }
  return (
    <g>
      {Array.from({ length: pulsos + 1 }, (_, pulso) => (
        <line
          key={pulso}
          x1={xDe(pulso)}
          x2={xDe(pulso)}
          y1={0}
          y2={ALTO}
          className={pulso % 4 === 0 ? 'stroke-white/20' : 'stroke-white/5'}
        />
      ))}
      <line x1={0} x2={ANCHO} y1={base} y2={base} className="stroke-white/15" />
      {/* El golpe original */}
      <rect
        x={xDe(0) - 3}
        y={base - altoMaximo * Math.cos((mezcla * Math.PI) / 2)}
        width={6}
        height={altoMaximo * Math.cos((mezcla * Math.PI) / 2)}
        className="fill-white/50"
      />
      {ecos.map((eco, n) => (
        <rect
          key={n}
          x={eco.x - 3}
          y={eco.lado < 0 ? base - eco.nivel * altoMaximo : base}
          width={6}
          height={eco.nivel * altoMaximo}
          rx={1}
          className={eco.lado < 0 ? 'fill-acento' : 'fill-sky-400'}
        />
      ))}
      <Texto x={ANCHO - 4} y={12} ancla="end">
        {division.texto} · {Math.round((division.pulsos * 60000) / Math.max(20, bpm))} ms
        {pingPong ? ' · ping-pong' : ''}
      </Texto>
      {pingPong && (
        <>
          <Texto x={4} y={14}>
            I
          </Texto>
          <Texto x={4} y={ALTO - 6}>
            D
          </Texto>
        </>
      )}
    </g>
  );
};

/** La cola de la reverb: pre-delay, caída y cuánto se mezcla. */
const VisorReverb = ({ efecto }: { efecto: Efecto }) => {
  const [tamano = 0.5, , mezcla = 0.3, pre = 0] = efecto.parametros;
  const segundos = 0.3 + tamano * 5.7;
  const preDelay = pre * 0.2;
  const total = 6.5;
  const xDe = (t: number): number => MARGEN + (t / total) * (ANCHO - 2 * MARGEN);
  const base = ALTO - 16;
  const alto = (base - MARGEN) * Math.sin((mezcla * Math.PI) / 2);
  const puntos: [number, number][] = [[xDe(preDelay), base]];
  for (let i = 0; i <= 120; i += 1) {
    const f = i / 120;
    puntos.push([xDe(preDelay + f * segundos), base - alto * (1 - f) ** 3 * Math.exp(-f * 2)]);
  }
  puntos.push([xDe(preDelay + segundos), base]);
  return (
    <g>
      {[1, 2, 3, 4, 5, 6].map((s) => (
        <g key={s}>
          <line x1={xDe(s)} x2={xDe(s)} y1={0} y2={base} className="stroke-white/5" />
          <Texto x={xDe(s)} y={ALTO - 4} ancla="middle">
            {s} s
          </Texto>
        </g>
      ))}
      <line x1={0} x2={ANCHO} y1={base} y2={base} className="stroke-white/15" />
      <rect
        x={xDe(0) - 2}
        y={base - (base - MARGEN) * Math.cos((mezcla * Math.PI) / 2)}
        width={4}
        height={(base - MARGEN) * Math.cos((mezcla * Math.PI) / 2)}
        className="fill-white/50"
      />
      <path d={`${ruta(puntos)} Z`} className="fill-acento/35 stroke-acento" strokeWidth={1.5} />
      <Texto x={ANCHO - 4} y={12} ancla="end">
        {segundos.toFixed(1).replace('.', ',')} s
        {preDelay > 0 ? ` · pre ${Math.round(preDelay * 1000)} ms` : ''}
      </Texto>
    </g>
  );
};

const VisorChorus = ({ efecto }: { efecto: Efecto }) => {
  const [velocidad = 0.3, profundidad = 0.4] = efecto.parametros;
  const hercios = 0.1 + velocidad * 4.9;
  const amplitud = profundidad * (ALTO / 2 - MARGEN);
  const onda = (signo: number): [number, number][] =>
    Array.from({ length: 201 }, (_, i): [number, number] => [
      (i / 200) * ANCHO,
      ALTO / 2 - signo * amplitud * Math.sin((i / 200) * 2 * Math.PI * hercios * 2),
    ]);
  return (
    <g>
      <line x1={0} x2={ANCHO} y1={ALTO / 2} y2={ALTO / 2} className="stroke-white/10" />
      <path d={ruta(onda(1))} className="fill-none stroke-acento" strokeWidth={2} />
      <path d={ruta(onda(-1))} className="fill-none stroke-sky-400" strokeWidth={2} />
      <Texto x={ANCHO - 4} y={12} ancla="end">
        {hercios.toFixed(1).replace('.', ',')} Hz · 2 s
      </Texto>
      <Texto x={4} y={12}>
        I / D
      </Texto>
    </g>
  );
};

const VisorLofi = ({ efecto }: { efecto: Efecto }) => {
  const [bits = 0.5, muestreo = 0.4] = efecto.parametros;
  const niveles = 2 ** Math.round(16 - bits * 12);
  const salto = Math.round(1 + muestreo * 15);
  const original: [number, number][] = [];
  const escalera: [number, number][] = [];
  let retenido = 0;
  for (let i = 0; i <= 240; i += 1) {
    const s = Math.sin((i / 240) * Math.PI * 4) * 0.85;
    if (i % salto === 0) retenido = Math.round((s * niveles) / 2) / (niveles / 2);
    const x = (i / 240) * ANCHO;
    original.push([x, ALTO / 2 - s * (ALTO / 2 - MARGEN)]);
    escalera.push([x, ALTO / 2 - retenido * (ALTO / 2 - MARGEN)]);
  }
  return (
    <g>
      <path d={ruta(original)} className="fill-none stroke-white/25" strokeWidth={1.5} />
      <path d={ruta(escalera)} className="fill-none stroke-acento" strokeWidth={2} />
      <Texto x={ANCHO - 4} y={12} ancla="end">
        {Math.round(16 - bits * 12)} bits · ÷{salto}
      </Texto>
    </g>
  );
};

const VisorVinilo = ({ efecto }: { efecto: Efecto }) => {
  const [ruido = 0.4, wow = 0.3, desgaste = 0.4] = efecto.parametros;
  const puntos: [number, number][] = [];
  let semilla = 7;
  const azar = (): number => {
    semilla = (semilla * 16807) % 2147483647;
    return semilla / 2147483647;
  };
  for (let i = 0; i <= 240; i += 1) {
    const x = (i / 240) * ANCHO;
    const deriva = Math.sin((i / 240) * Math.PI * 2) * wow * 20;
    const s = Math.sin((i / 240) * Math.PI * 10 + deriva / 10) * 0.6 + (azar() - 0.5) * ruido * 0.5;
    puntos.push([x, ALTO / 2 - s * (ALTO / 2 - MARGEN)]);
  }
  const clics = Array.from({ length: Math.round(desgaste * 14) }, () => azar() * ANCHO);
  return (
    <g>
      <path d={ruta(puntos)} className="fill-none stroke-acento" strokeWidth={1.5} />
      {clics.map((x, i) => (
        <line
          key={i}
          x1={x}
          x2={x}
          y1={MARGEN + 10}
          y2={ALTO - MARGEN - 10}
          className="stroke-white/60"
        />
      ))}
    </g>
  );
};

const VisorStutter = ({ efecto }: { efecto: Efecto }) => {
  const [longitud = 0.3, retener = 0] = efecto.parametros;
  const division = divisionEfecto(longitud);
  const repeticiones = Math.max(1, Math.min(32, Math.floor(4 / division.pulsos)));
  const ancho = (ANCHO - 2 * MARGEN) / repeticiones;
  const activo = retener >= 0.5;
  return (
    <g>
      {Array.from({ length: repeticiones }, (_, i) => (
        <rect
          key={i}
          x={MARGEN + i * ancho + 1}
          y={MARGEN + 14}
          width={Math.max(1, ancho - 2)}
          height={ALTO - 2 * MARGEN - 14}
          rx={2}
          className={activo ? (i === 0 ? 'fill-acento' : 'fill-acento/50') : 'fill-white/10'}
        />
      ))}
      <Texto x={ANCHO - 4} y={12} ancla="end">
        {division.texto} · {activo ? 'repitiendo' : 'libre (sube «Retener»)'}
      </Texto>
    </g>
  );
};

// --- Editor ---

export const EditorEfecto = ({ efecto, bpm, alCambiar }: Props) => {
  const lienzo = useRef<SVGSVGElement>(null);
  const arrastre = useRef<Asa | null>(null);
  const asas = efecto.tipo === 'eq' ? asasEq(efecto.parametros) : [];
  const bipolares = BIPOLARES[efecto.tipo] ?? [];
  const definicion = EFECTOS[efecto.tipo];

  const visor = useMemo(() => {
    switch (efecto.tipo) {
      case 'eq':
      case 'filtroDj':
      case 'isolator':
        return <VisorBandas efecto={efecto} />;
      case 'compresor':
        return <VisorCompresor efecto={efecto} />;
      case 'limitador':
        return <VisorLimitador efecto={efecto} />;
      case 'saturacion':
        return <VisorSaturacion efecto={efecto} />;
      case 'delay':
        return <VisorDelay efecto={efecto} bpm={bpm} />;
      case 'reverb':
        return <VisorReverb efecto={efecto} />;
      case 'chorus':
        return <VisorChorus efecto={efecto} />;
      case 'lofi':
        return <VisorLofi efecto={efecto} />;
      case 'vinilo':
        return <VisorVinilo efecto={efecto} />;
      case 'stutter':
        return <VisorStutter efecto={efecto} />;
      case 'ninguno':
        return null;
    }
  }, [efecto, bpm]);

  const posicion = (evento: EventoPuntero<SVGSVGElement>): [number, number] => {
    const caja = evento.currentTarget.getBoundingClientRect();
    return [
      ((evento.clientX - caja.left) / caja.width) * ANCHO,
      ((evento.clientY - caja.top) / caja.height) * ALTO,
    ];
  };

  const mover = (evento: EventoPuntero<SVGSVGElement>): void => {
    const asa = arrastre.current;
    if (asa === null) return;
    const [x, y] = posicion(evento);
    if (asa.controlX !== undefined) alCambiar(asa.controlX, limitar(x / ANCHO));
    if (asa.controlY !== undefined) alCambiar(asa.controlY.indice, asa.controlY.desdeY(y));
  };

  const soltar = (): void => {
    if (arrastre.current !== null) agruparHistorial(false);
    arrastre.current = null;
  };

  return (
    <div className="space-y-2">
      <svg
        ref={lienzo}
        viewBox={`0 0 ${ANCHO} ${ALTO}`}
        className="w-full touch-none rounded-md border border-borde bg-black/50"
        onPointerMove={mover}
        onPointerUp={soltar}
        onPointerCancel={soltar}
        role="img"
        aria-label={`Visor de ${definicion.nombre}`}
      >
        {visor}
        {asas.map((asa) => (
          <g
            key={asa.id}
            className="cursor-grab active:cursor-grabbing"
            onPointerDown={(evento) => {
              if (evento.button !== 0) return;
              lienzo.current?.setPointerCapture(evento.pointerId);
              agruparHistorial(true);
              arrastre.current = asa;
            }}
          >
            <title>
              {asa.controlX !== undefined && asa.controlY !== undefined
                ? 'Arrastra: frecuencia (←→) y ganancia (↑↓)'
                : asa.controlX !== undefined
                  ? 'Arrastra: frecuencia de corte (←→)'
                  : 'Arrastra: ganancia (↑↓)'}
            </title>
            <circle cx={asa.x} cy={asa.y} r={11} className="fill-transparent" />
            <circle
              cx={asa.x}
              cy={asa.y}
              r={7}
              fill={asa.color}
              className="stroke-black/60"
              strokeWidth={1.5}
            />
            <text
              x={asa.x}
              y={asa.y + 3}
              textAnchor="middle"
              fontSize={asa.etiqueta.length > 1 ? 6 : 8}
              className="pointer-events-none fill-black font-bold"
            >
              {asa.etiqueta}
            </text>
          </g>
        ))}
      </svg>
      {efecto.tipo === 'eq' && (
        <p className="text-[10px] text-texto-suave">
          Arrastra los puntos: PA y PB, cortes · G y A, graves y agudos · 1 y 2, medios (frecuencia
          y ganancia). Doble clic en un control: valor de partida.
        </p>
      )}
      <div className="grid grid-cols-4 gap-x-1 gap-y-3">
        {definicion.parametros.map((parametro, indice) => {
          const valor = efecto.parametros[indice] ?? parametro.porDefecto;
          return (
            <div key={parametro.nombre} className="flex flex-col items-center gap-1">
              <span
                className="w-full truncate text-center text-[10px] text-texto-suave"
                title={parametro.nombre}
              >
                {parametro.nombre}
              </span>
              <Ruleta
                etiqueta={parametro.nombre}
                valor={valor}
                minimo={0}
                maximo={1}
                porDefecto={parametro.porDefecto}
                bipolar={bipolares.includes(indice)}
                tamano={38}
                formatear={parametro.texto}
                alCambiar={(nuevo) => alCambiar(indice, nuevo)}
              />
              <span className="w-full truncate text-center font-mono text-[10px]">
                {parametro.texto(valor)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
