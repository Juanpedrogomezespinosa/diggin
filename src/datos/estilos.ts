import type { Estilo } from '@/tipos/filtros';

export type DatosEstilo = {
  readonly etiqueta: string;
  readonly bpmMinimo: number;
  readonly bpmMaximo: number;
  readonly bpmPorDefecto: number;
  /**
   * Descriptores en inglés del sonido de origen (el disco que se samplearía),
   * no del género: el género arrastra la batería. Nunca deben mencionar
   * percusión ni vocabulario de canción completa (beat, track, song...).
   */
  readonly descriptores: readonly string[];
  /** Estilo que depende de la percusión: excluirla genera un aviso. */
  readonly percusivo: boolean;
};

export const DATOS_ESTILOS: Record<Estilo, DatosEstilo> = {
  boombap: {
    etiqueta: 'Boombap',
    bpmMinimo: 84,
    bpmMaximo: 96,
    bpmPorDefecto: 90,
    descriptores: ['warm dusty 70s soul record sound'],
    percusivo: true,
  },
  swing2000s: {
    etiqueta: 'Swing 2000s',
    bpmMinimo: 88,
    bpmMaximo: 100,
    bpmPorDefecto: 94,
    descriptores: ['bright sped-up soul record sound', 'bouncy and warm'],
    percusivo: false,
  },
  oscuro: {
    etiqueta: 'Oscuro',
    bpmMinimo: 70,
    bpmMaximo: 90,
    bpmPorDefecto: 80,
    descriptores: ['dark cinematic film-score sound', 'ominous and brooding'],
    percusivo: false,
  },
  hardcore: {
    etiqueta: 'Hardcore',
    bpmMinimo: 88,
    bpmMaximo: 98,
    bpmPorDefecto: 93,
    descriptores: ['raw gritty East Coast record sound', 'menacing'],
    percusivo: true,
  },
  midwestDoubleTime: {
    etiqueta: 'Midwest double-time',
    bpmMinimo: 140,
    bpmMaximo: 160,
    bpmPorDefecto: 150,
    descriptores: ['fast energetic Midwest sound', 'rapid melodic phrasing'],
    percusivo: true,
  },
  ny90s: {
    etiqueta: 'NY 90s',
    bpmMinimo: 86,
    bpmMaximo: 98,
    bpmPorDefecto: 92,
    descriptores: ['smoky 90s New York jazz record sound'],
    percusivo: false,
  },
  epicoOrquestal: {
    etiqueta: 'Épico orquestal',
    bpmMinimo: 82,
    bpmMaximo: 96,
    bpmPorDefecto: 90,
    descriptores: ['epic orchestral film-score sound', 'grand, dramatic and militant'],
    percusivo: false,
  },
  horrorcore: {
    etiqueta: 'Horrorcore',
    bpmMinimo: 78,
    bpmMaximo: 96,
    bpmPorDefecto: 88,
    descriptores: ['horror-film soundtrack sound', 'sinister and unsettling'],
    percusivo: false,
  },
  gFunk: {
    etiqueta: 'G-funk',
    bpmMinimo: 88,
    bpmMaximo: 100,
    bpmPorDefecto: 94,
    descriptores: ['smooth 90s West Coast G-funk sound', 'laid-back and sun-soaked'],
    percusivo: false,
  },
  jazzRap: {
    etiqueta: 'Jazz rap / lo-fi',
    bpmMinimo: 78,
    bpmMaximo: 94,
    bpmPorDefecto: 86,
    descriptores: ['warm lo-fi jazz record sound', 'mellow and intimate'],
    percusivo: false,
  },
  countryRap: {
    etiqueta: 'Hip hop country',
    bpmMinimo: 80,
    bpmMaximo: 96,
    bpmPorDefecto: 88,
    descriptores: ['dusty Southern country record sound', 'raw and heartfelt'],
    percusivo: false,
  },
  flamencoRap: {
    etiqueta: 'Rap andaluz / flamenco',
    bpmMinimo: 84,
    bpmMaximo: 98,
    bpmPorDefecto: 90,
    descriptores: ['Andalusian flamenco record sound', 'passionate and raw'],
    percusivo: false,
  },
  grime: {
    etiqueta: 'Grime / UK',
    bpmMinimo: 136,
    bpmMaximo: 144,
    bpmPorDefecto: 140,
    descriptores: ['cold UK grime sound', 'sparse, icy and dark'],
    percusivo: true,
  },
};
