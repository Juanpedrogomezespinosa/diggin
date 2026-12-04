import {
  anchoEq,
  frecuenciaLog,
  gananciaEqDb,
  valorIsolator,
  type TipoEfecto,
} from '@/lib/mezcla/catalogo';

// Filtros de los efectos que son ecualizadores (EQ, filtro DJ e isolator). El motor los
// pone tal cual y el editor dibuja su curva con ellos: lo que se ve es lo que suena.

export type Banda = {
  tipo: BiquadFilterType;
  frecuencia: number;
  q: number;
  /** dB (solo en estanterías y campanas). */
  ganancia: number;
};

export const EFECTOS_CON_BANDAS = ['eq', 'filtroDj', 'isolator'] as const satisfies TipoEfecto[];
export type EfectoConBandas = (typeof EFECTOS_CON_BANDAS)[number];

export const tieneBandas = (tipo: TipoEfecto): tipo is EfectoConBandas =>
  (EFECTOS_CON_BANDAS as readonly TipoEfecto[]).includes(tipo);

/** Frecuencias fijas de las estanterías del EQ. */
export const FRECUENCIA_GRAVES_EQ = 100;
export const FRECUENCIA_AGUDOS_EQ = 8000;

export const bandasDe = (
  tipo: EfectoConBandas,
  parametros: readonly number[],
  frecuenciaMuestreo: number,
): Banda[] => {
  const nyquist = frecuenciaMuestreo / 2;
  const p = (indice: number, porDefecto: number): number => parametros[indice] ?? porDefecto;
  switch (tipo) {
    case 'eq': {
      const alto = p(0, 0);
      const bajo = p(7, 1);
      const q = anchoEq(p(8, 0.4));
      return [
        {
          tipo: 'highpass',
          frecuencia: alto < 0.01 ? 10 : frecuenciaLog(alto),
          q: 0.707,
          ganancia: 0,
        },
        {
          tipo: 'lowshelf',
          frecuencia: FRECUENCIA_GRAVES_EQ,
          q: 0.707,
          ganancia: gananciaEqDb(p(1, 0.5)),
        },
        {
          tipo: 'peaking',
          frecuencia: frecuenciaLog(p(2, 0.43)),
          q,
          ganancia: gananciaEqDb(p(3, 0.5)),
        },
        {
          tipo: 'peaking',
          frecuencia: frecuenciaLog(p(4, 0.7)),
          q,
          ganancia: gananciaEqDb(p(5, 0.5)),
        },
        {
          tipo: 'highshelf',
          frecuencia: FRECUENCIA_AGUDOS_EQ,
          q: 0.707,
          ganancia: gananciaEqDb(p(6, 0.5)),
        },
        {
          tipo: 'lowpass',
          frecuencia: bajo > 0.99 ? nyquist * 0.99 : Math.min(nyquist * 0.99, frecuenciaLog(bajo)),
          q: 0.707,
          ganancia: 0,
        },
      ];
    }
    case 'filtroDj': {
      const corte = p(0, 0.5);
      const q = 0.7 + p(1, 0.3) * 14;
      return corte < 0.5
        ? [{ tipo: 'lowpass', frecuencia: frecuenciaLog(0.25 + corte * 1.5), q, ganancia: 0 }]
        : [
            {
              tipo: 'highpass',
              frecuencia: Math.abs(corte - 0.5) < 0.02 ? 10 : frecuenciaLog((corte - 0.5) * 1.5),
              q,
              ganancia: 0,
            },
          ];
    }
    case 'isolator':
      return [
        { tipo: 'lowshelf', frecuencia: 250, q: 0.707, ganancia: valorIsolator(p(0, 0.8)) },
        { tipo: 'peaking', frecuencia: 1200, q: 0.6, ganancia: valorIsolator(p(1, 0.8)) },
        { tipo: 'highshelf', frecuencia: 4000, q: 0.707, ganancia: valorIsolator(p(2, 0.8)) },
      ];
  }
};

/** Aplica una banda a un filtro de Web Audio (suavizado, para que no haga clic). */
export const ponerBanda = (filtro: BiquadFilterNode, banda: Banda, ahora: number): void => {
  filtro.type = banda.tipo;
  filtro.frequency.setTargetAtTime(banda.frecuencia, ahora, 0.02);
  filtro.Q.setTargetAtTime(banda.q, ahora, 0.02);
  filtro.gain.setTargetAtTime(banda.ganancia, ahora, 0.02);
};

let contextoMedida: OfflineAudioContext | null = null;

/** Respuesta en dB de la cadena de bandas en cada frecuencia (para dibujar la curva). */
export const respuestaBandas = (
  bandas: readonly Banda[],
  frecuencias: Float32Array,
): Float32Array => {
  contextoMedida ??= new OfflineAudioContext(1, 1, 44100);
  const total = new Float32Array(frecuencias.length);
  const magnitud = new Float32Array(frecuencias.length);
  const fase = new Float32Array(frecuencias.length);
  for (const banda of bandas) {
    const filtro = contextoMedida.createBiquadFilter();
    filtro.type = banda.tipo;
    filtro.frequency.value = banda.frecuencia;
    filtro.Q.value = banda.q;
    filtro.gain.value = banda.ganancia;
    filtro.getFrequencyResponse(
      frecuencias as Float32Array<ArrayBuffer>,
      magnitud as Float32Array<ArrayBuffer>,
      fase as Float32Array<ArrayBuffer>,
    );
    for (let i = 0; i < total.length; i += 1)
      total[i] = (total[i] ?? 0) + 20 * Math.log10(Math.max(1e-6, magnitud[i] ?? 1));
  }
  return total;
};
