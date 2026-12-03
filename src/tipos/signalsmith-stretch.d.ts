// El paquete no trae tipos: solo lo que usa el sampler.
declare module 'signalsmith-stretch' {
  export type CambioStretch = {
    active?: boolean;
    /** Segundo del contexto de audio en que empieza el cambio. */
    output?: number;
    /** Segundo de la entrada (de los buffers añadidos) que suena en ese momento. */
    input?: number;
    /** Segundos de entrada por segundo de salida: 0,5 = mitad de velocidad. */
    rate?: number;
    semitones?: number;
    loopStart?: number;
    loopEnd?: number;
  };

  export type NodoStretch = AudioWorkletNode & {
    schedule: (cambio: CambioStretch) => Promise<unknown>;
    start: (cuando?: number | CambioStretch) => Promise<unknown>;
    stop: (cuando?: number) => Promise<unknown>;
    addBuffers: (canales: Float32Array[]) => Promise<number>;
    dropBuffers: (hasta?: number) => Promise<unknown>;
    latency: () => Promise<number>;
    configure: (opciones: {
      blockMs?: number | null;
      intervalMs?: number;
      preset?: string;
    }) => Promise<unknown>;
  };

  const SignalsmithStretch: (
    contexto: BaseAudioContext,
    opciones?: AudioWorkletNodeOptions,
  ) => Promise<NodoStretch>;
  export default SignalsmithStretch;
}
