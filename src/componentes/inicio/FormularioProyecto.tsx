import { useState } from 'react';
import { claseBoton, claseBotonPrimario, claseInput } from '@/componentes/ui/clases';
import { ESCALAS, NOMBRES_TONICA, TONALIDAD_POR_DEFECTO, type IdEscala } from '@/lib/musica/teoria';
import {
  BPM_POR_DEFECTO,
  ETIQUETAS_INSTRUMENTO,
  INSTRUMENTOS_PROYECTO,
  LARGO_NOTAS_PROYECTO,
  PULSOS_POR_DEFECTO,
  type InstrumentoProyecto,
} from '@/lib/proyecto/formato';
import { BPM_SECUENCIADOR } from '@/lib/secuenciador/formato';
import { COMPAS, LARGO_NOMBRE_PROYECTO, crearProyectoNuevo } from '@/stores/sampler';

const claseEtiqueta = 'text-xs font-medium text-texto-suave';
const claseCasilla = 'size-4 accent-acento';

/** Formulario de proyecto nuevo: al crearlo se entra en el estudio. */
export const FormularioProyecto = ({ alCancelar }: { alCancelar: () => void }) => {
  const [nombre, setNombre] = useState('');
  const [bpm, setBpm] = useState(BPM_POR_DEFECTO);
  const [pulsos, setPulsos] = useState(PULSOS_POR_DEFECTO);
  const [tonica, setTonica] = useState(TONALIDAD_POR_DEFECTO.tonica);
  const [escala, setEscala] = useState<IdEscala>(TONALIDAD_POR_DEFECTO.escala);
  const [plantillaMezcla, setPlantillaMezcla] = useState(true);
  const [kit, setKit] = useState(false);
  const [notas, setNotas] = useState('');
  const [instrumentos, setInstrumentos] = useState<InstrumentoProyecto[]>([]);
  const [creando, setCreando] = useState(false);

  const bpmValido =
    Number.isFinite(bpm) && bpm >= BPM_SECUENCIADOR.minimo && bpm <= BPM_SECUENCIADOR.maximo;
  const valido = nombre.trim() !== '' && bpmValido;

  const alternarInstrumento = (instrumento: InstrumentoProyecto): void =>
    setInstrumentos((lista) =>
      lista.includes(instrumento)
        ? lista.filter((otro) => otro !== instrumento)
        : INSTRUMENTOS_PROYECTO.filter((otro) => otro === instrumento || lista.includes(otro)),
    );

  const alEnviar = async (): Promise<void> => {
    if (!valido || creando) return;
    setCreando(true);
    await crearProyectoNuevo({
      nombre,
      bpm,
      pulsosPorCompas: pulsos,
      tonalidad: { tonica, escala },
      plantillaMezcla,
      kit,
      notas,
      instrumentos,
    });
    window.location.href = '/estudio';
  };

  return (
    <form
      onSubmit={(evento) => {
        evento.preventDefault();
        void alEnviar();
      }}
      className="space-y-5"
    >
      <label className="block space-y-1">
        <span className={claseEtiqueta}>Nombre del proyecto *</span>
        <input
          className={claseInput}
          value={nombre}
          maxLength={LARGO_NOMBRE_PROYECTO}
          onChange={(evento) => setNombre(evento.target.value)}
          placeholder="Beat de los domingos"
          required
          autoFocus
        />
      </label>

      <fieldset className="grid gap-4 sm:grid-cols-4">
        <legend className="sr-only">Tempo, compás y tonalidad</legend>
        <label className="space-y-1">
          <span className={claseEtiqueta}>Tempo (BPM)</span>
          <input
            type="number"
            className={claseInput}
            min={BPM_SECUENCIADOR.minimo}
            max={BPM_SECUENCIADOR.maximo}
            step={1}
            value={Number.isFinite(bpm) ? bpm : ''}
            onChange={(evento) => setBpm(evento.target.valueAsNumber)}
            aria-invalid={!bpmValido}
          />
        </label>
        <label className="space-y-1">
          <span className={claseEtiqueta}>Compás</span>
          <select
            className={claseInput}
            value={pulsos}
            onChange={(evento) => setPulsos(Number(evento.target.value))}
          >
            {Array.from(
              { length: COMPAS.maximo - COMPAS.minimo + 1 },
              (_, i) => COMPAS.minimo + i,
            ).map((valor) => (
              <option key={valor} value={valor}>
                {valor}/4
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className={claseEtiqueta}>Tónica</span>
          <select
            className={claseInput}
            value={tonica}
            onChange={(evento) => setTonica(Number(evento.target.value))}
          >
            {NOMBRES_TONICA.map((nota, indice) => (
              <option key={nota} value={indice}>
                {nota}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className={claseEtiqueta}>Escala</span>
          <select
            className={claseInput}
            value={escala}
            onChange={(evento) => setEscala(evento.target.value as IdEscala)}
          >
            {ESCALAS.map((opcion) => (
              <option key={opcion.id} value={opcion.id}>
                {opcion.nombre}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      {!bpmValido && (
        <p role="alert" className="text-xs text-aviso">
          El tempo tiene que estar entre {BPM_SECUENCIADOR.minimo} y {BPM_SECUENCIADOR.maximo} BPM.
        </p>
      )}

      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className={`${claseEtiqueta} mb-2`}>Para empezar</legend>
        <label className="flex items-start gap-2 rounded-md border border-borde p-3 text-sm">
          <input
            type="checkbox"
            className={`${claseCasilla} mt-0.5`}
            checked={plantillaMezcla}
            onChange={(evento) => setPlantillaMezcla(evento.target.checked)}
          />
          <span>
            Plantilla de mezcla
            <span className="block text-xs text-texto-suave">
              Grupos por colores (batería, bajo, samples, teclas…) con sus buses. Sin marcar: la
              mesa vacía, solo con el máster.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-2 rounded-md border border-borde p-3 text-sm">
          <input
            type="checkbox"
            className={`${claseCasilla} mt-0.5`}
            checked={kit}
            onChange={(evento) => setKit(evento.target.checked)}
          />
          <span>
            Kit de batería 808/909
            <span className="block text-xs text-texto-suave">
              En los 16 pads del grupo A. Sin marcar: los pads vacíos.
            </span>
          </span>
        </label>
      </fieldset>

      <fieldset>
        <legend className={`${claseEtiqueta} mb-2`}>Instrumentos que te gustaría meterle</legend>
        <div className="flex flex-wrap gap-2">
          {INSTRUMENTOS_PROYECTO.map((instrumento) => {
            const elegido = instrumentos.includes(instrumento);
            return (
              <button
                key={instrumento}
                type="button"
                aria-pressed={elegido}
                onClick={() => alternarInstrumento(instrumento)}
                className={`${claseBoton} !px-2.5 !py-1 !text-xs ${elegido ? '!border-acento !bg-acento/25' : ''}`}
              >
                {ETIQUETAS_INSTRUMENTO[instrumento]}
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 text-xs text-texto-suave">
          Quedan apuntados en el proyecto, para cuando lleguen los instrumentos nativos.
        </p>
      </fieldset>

      <label className="block space-y-1">
        <span className={claseEtiqueta}>Notas y referencias</span>
        <textarea
          className={`${claseInput} min-h-20`}
          value={notas}
          maxLength={LARGO_NOTAS_PROYECTO}
          onChange={(evento) => setNotas(evento.target.value)}
          placeholder="La idea del beat, artistas o canciones de referencia…"
        />
      </label>

      <div className="flex justify-end gap-2">
        <button type="button" className={claseBoton} onClick={alCancelar}>
          Cancelar
        </button>
        <button type="submit" className={claseBotonPrimario} disabled={!valido || creando}>
          {creando ? 'Creando…' : 'Crear y entrar'}
        </button>
      </div>
    </form>
  );
};
