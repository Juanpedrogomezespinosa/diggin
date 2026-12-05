import { useStore } from '@nanostores/react';
import { useEffect } from 'react';
import { PanelInstrumento } from '@/componentes/instrumentos/PanelInstrumento';
import { PanelHistorial } from '@/componentes/PanelHistorial';
import { PanelIzquierdo } from '@/componentes/PanelIzquierdo';
import { PanelLote } from '@/componentes/PanelLote';
import { PanelPresets } from '@/componentes/PanelPresets';
import { ResultadoPrompt } from '@/componentes/ResultadoPrompt';
import { HistorialEdicion } from '@/componentes/editor/HistorialEdicion';
import { Herramientas } from '@/componentes/editor/Herramientas';
import { ListaEdiciones } from '@/componentes/editor/ListaEdiciones';
import { OndaEditor } from '@/componentes/editor/OndaEditor';
import { ZonaEditor } from '@/componentes/editor/ZonaEditor';
import { Ventana } from '@/componentes/escritorio/Ventana';
import { CortesPads } from '@/componentes/pads/CortesPads';
import { PanelInterpretacion } from '@/componentes/pads/PanelInterpretacion';
import { PanelMidi } from '@/componentes/pads/PanelMidi';
import { ControlesRejilla } from '@/componentes/sampler/ControlesRejilla';
import { FormaOnda } from '@/componentes/sampler/FormaOnda';
import { ListaCortes } from '@/componentes/sampler/ListaCortes';
import { PanelTempoTono } from '@/componentes/sampler/PanelTempoTono';
import { ZonaCarga } from '@/componentes/sampler/ZonaCarga';
import { $instrumentoElegido } from '@/stores/instrumentos';
import { conectarPromptsAlProyecto } from '@/stores/promptsProyecto';
import { $proyecto } from '@/stores/sampler';
import { MesaMezclas } from '@/componentes/mezcla/MesaMezclas';
import { EditorPad } from '@/componentes/pads/EditorPad';
import { PanelResampleo } from '@/componentes/pads/PanelResampleo';
import { RejillaPads } from '@/componentes/pads/RejillaPads';
import { PianoRoll } from '@/componentes/secuenciador/PianoRoll';
import { RackCanales } from '@/componentes/secuenciador/RackCanales';
import { TransporteSecuenciador } from '@/componentes/secuenciador/TransporteSecuenciador';

// Cada ventana del escritorio es su propia isla (islas pequeñas, estado en nanostores).

export const VentanaCanales = () => (
  <Ventana id="canales">
    <RackCanales />
  </Ventana>
);

export const VentanaPianoRoll = () => (
  <Ventana id="pianoRoll">
    <PianoRoll />
  </Ventana>
);

export const VentanaPads = () => (
  <Ventana id="pads">
    <>
      <RejillaPads />
      <CortesPads />
    </>
  </Ventana>
);

export const VentanaEditorPad = () => (
  <Ventana id="editorPad">
    <EditorPad />
  </Ventana>
);

export const VentanaEfectos = () => (
  <Ventana id="efectos">
    <MesaMezclas />
  </Ventana>
);

export const VentanaTransporte = () => (
  <Ventana id="transporte">
    <TransporteSecuenciador />
  </Ventana>
);

export const VentanaResampleo = () => (
  <Ventana id="resampleo">
    <PanelResampleo />
  </Ventana>
);

export const VentanaSampler = () => (
  <Ventana id="sampler">
    <div className="space-y-4 p-3">
      <ZonaCarga />
      <ControlesRejilla />
      <PanelTempoTono />
      <FormaOnda />
      <ListaCortes />
    </div>
  </Ventana>
);

export const VentanaEditor = () => (
  <Ventana id="editor">
    <div className="space-y-4 p-3">
      <ZonaEditor />
      <ListaEdiciones />
      <OndaEditor />
      <Herramientas />
      <HistorialEdicion />
    </div>
  </Ventana>
);

export const VentanaMidi = () => (
  <Ventana id="midi">
    <div className="space-y-4 p-3">
      <PanelInterpretacion />
      <PanelMidi />
    </div>
  </Ventana>
);

/** La ventana del instrumento elegido (su plugin), con el nombre del canal. */
export const VentanaInstrumento = () => {
  const id = useStore($instrumentoElegido);
  const proyecto = useStore($proyecto);
  const canal = proyecto?.secuenciador.canales.find((otro) => otro.id === id);
  return (
    <Ventana id="instrumento" titulo={canal === undefined ? 'Instrumento' : `♪ ${canal.nombre}`}>
      <PanelInstrumento />
    </Ventana>
  );
};

/** El creador de prompts como un plugin más del proyecto. */
export const VentanaPrompts = () => {
  useEffect(() => conectarPromptsAlProyecto(), []);
  return (
    <Ventana id="prompts">
      <div className="space-y-4 p-3">
        <div className="grid gap-4 xl:grid-cols-2">
          <PanelIzquierdo />
          <ResultadoPrompt />
        </div>
        <PanelLote />
        <PanelPresets />
        <PanelHistorial />
      </div>
    </Ventana>
  );
};
