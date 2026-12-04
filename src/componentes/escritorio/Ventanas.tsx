import { Ventana } from '@/componentes/escritorio/Ventana';
import { EditorPad } from '@/componentes/pads/EditorPad';
import { PanelEfectos } from '@/componentes/pads/PanelEfectos';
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
    <RejillaPads />
  </Ventana>
);

export const VentanaEditorPad = () => (
  <Ventana id="editorPad">
    <EditorPad />
  </Ventana>
);

export const VentanaEfectos = () => (
  <Ventana id="efectos">
    <PanelEfectos />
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
