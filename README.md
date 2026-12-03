# Diggin'

**Diseña el prompt para crear samples con inteligencia artificial.**

Antes, el sample perfecto se buscaba en cajas de vinilos: _diggin' in the crates_. Diggin' hace lo mismo con IA. Configuras el sonido que buscas y la herramienta escribe un prompt para la música de **Gemini** que genera **tramos melódicos limpios**, sin batería ni voces, listos para cortar y repetir en bucle en tu DAW o en tu sampler. Y con el **sampler** integrado, los cortas en el propio navegador.

🔗 **Pruébalo:** [diggin-samples.vercel.app](https://diggin-samples.vercel.app/)

---

## Índice

- [Qué hace](#qué-hace)
- [Cómo usarlo](#cómo-usarlo)
- [El sampler](#el-sampler)
- [El editor](#el-editor)
- [Los pads](#los-pads)
- [Cómo configurar Gemini](#cómo-configurar-gemini)
- [Instalación en local](#instalación-en-local)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Stack y convenciones](#stack-y-convenciones)

---

## Qué hace

- **Genera prompts en inglés** con un formato probado: una cabecera con el sonido, secciones con marcas de tiempo y una frase final con lo que no debe sonar.

  ```
  Instrumental piece at 90 BPM in A minor, melancholic, warm dusty 70s soul record sound, with vinyl crackle. Follow this structure exactly:
  [0:00–0:11] Solo Rhodes electric piano alone, 4-bar chord progression, nothing else playing
  [0:11–0:21] The same 4 bars repeated, Rhodes electric piano alone
  [0:21–0:32] String section joins the Rhodes electric piano, still no drums or percussion
  There are no drums, no percussion, no vocals and no bass at any point.
  ```

- **Calcula las marcas de tiempo al compás** a partir del BPM y del número de compases, así que cada sección empieza y termina justo en el compás.
- **Plantillas de estructura editables.** Cada sección se puede ajustar: tipo (solo, repetición o entra capa), compases e instrumentos. También se pueden añadir, quitar y reordenar secciones.
- **Detecta contradicciones.** Avisa si pides un estilo percusivo sin percusión, si eliges un instrumento que choca con una exclusión, si el BPM se sale del rango del estilo o si la estructura es demasiado larga para una pista "Corta".
- **Te dice cómo configurar Gemini** para cada prompt: Duración, Voces y Género.
- **Modo sorpresa** con semilla: aleatoriza tonalidad, BPM e instrumentos, y la misma semilla repite el mismo resultado.
- **Presets** con nombre e **historial** de los últimos 20 prompts, con la opción de marcar los que funcionaron.
- **Sampler integrado:** carga el audio de Gemini, córtalo al compás, al pulso o a semicorchea, escúchalo en bucle y exporta los cortes a WAV. Ver [El sampler](#el-sampler).
- **Sin cuentas ni servidor.** Todo se guarda en tu navegador.

## Cómo usarlo

### 1. Configura el sonido

En el panel **Filtros**:

| Bloque         | Qué eliges                                                                                                                                                      |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Estilo y tempo | Estilo base (boombap, NY 90s, oscuro…), BPM, feel (normal, half-time, double-time) y swing                                                                      |
| Tonalidad      | Modo (mayor, menor o libre) y tónica (de Do a Si)                                                                                                               |
| Carácter       | Estado de ánimo, textura (vinilo, cinta, SP-1200…) y referencias de artistas. Los nombres de artista nunca llegan al prompt: se traducen a descriptores sonoros |
| Instrumentos   | **Instrumento principal**, el que suena solo en los tramos limpios, y **capas**, los que entran después                                                         |
| Exclusiones    | Lo que no debe sonar: percusión, batería, voces, bajo o reverb excesiva                                                                                         |

¿No sabes por dónde empezar? Pulsa **Sorpresa**.

### 2. Elige la estructura

En el panel **Estructura**, elige una plantilla:

| Plantilla                    | Para qué sirve                                                                    |
| ---------------------------- | --------------------------------------------------------------------------------- |
| **Solo → repetición → capa** | El principal solo dos veces y al final entran las capas. Es la más probada.       |
| **Solo puro**                | Solo el instrumento principal durante toda la pista.                              |
| **Capas progresivas**        | Entra una capa nueva en cada sección: cada tramo es un sample distinto.           |
| **Ida y vuelta**             | Solo, entran las capas y vuelve a quedarse solo. Los dos extremos quedan limpios. |

Después puedes retocar cada sección. Ten en cuenta que, si cambias la plantilla, el instrumento principal o las capas, las secciones se regeneran y se pierden los retoques.

### 3. Copia el prompt

Pulsa **Copiar** en el panel **Prompt para Gemini** y pégalo en Gemini con los ajustes que te indica la tarjeta **Ajustes en Gemini** (ver la sección siguiente).

### 4. Corta el sample

Las marcas de tiempo del prompt te dicen dónde está cada tramo. Las secciones de tipo **solo** son las más limpias para samplear. Como las marcas caen en el compás exacto, puedes cortar el audio en esos puntos y el loop encajará.

Lo más cómodo es pulsar **Abrir en el sampler** en el historial y soltar ahí el audio que te dio Gemini: se corta solo por las secciones del prompt. Ver [El sampler](#el-sampler).

### 5. Guarda lo que funciona

- Al copiar un prompt, se guarda solo en el **historial**. Si el resultado te sirvió, marca **Funcionó en Gemini**.
- Si quieres reutilizar una configuración, guárdala como **preset** con un nombre.

## El sampler

En [`/sampler`](https://diggin-samples.vercel.app/sampler) (o con **Sampler →** desde el generador).

**Cargar y ajustar la rejilla**

- Arrastra un audio (MP3, WAV, M4A, OGG o FLAC) o un proyecto `.diggin`. Si lo abres desde el historial con **Abrir en el sampler**, ya sabe el BPM y la estructura del prompt.
- Al cargar el audio, el sampler busca el pulso de la música. La rejilla **sigue la música**: cada línea cae en un pulso real, aunque el tempo se acelere o se frene (Gemini rara vez toca a un tempo exacto). El BPM que se muestra es la media.
- Si un pulso no cae en su golpe, **Alt + arrastrar** su línea lo corrige. **Volver a detectar** repite el análisis.
- La rejilla **Fija** usa un tempo constante con decimales, para audios hechos con metrónomo.
- Si la rejilla va a medio o doble tempo, usa **÷2** y **×2**.
- La **marca naranja 1** (o **Inicio del compás 1**) dice dónde empieza el compás 1. Con la rejilla que sigue la música salta de pulso en pulso.

**Recortar el audio**

- Arrastra los tiradores **[ ]** de abajo de la onda, o elige un corte y pulsa **Recortar al corte elegido**, para quedarte solo con una parte. Lo de fuera se oscurece.
- El recorte no destruye nada: el audio original sigue guardado. **Quitar recorte** vuelve al audio entero y ⌘Z deshace cada paso.
- Reproducir, cortar y Sorpresa trabajan solo dentro del recorte. Al recortar, los cortes de fuera se quitan.
- **Exportar recorte (WAV)** descarga solo esa parte.

**Cortar**

- **Cortar todo** en 4 compases, 2 compases, compases, pulsos, corcheas o semicorcheas (hasta 1000 cortes). Los cortes se llaman por su posición: `3.2.1` es compás 3, pulso 2, primera semicorchea.
- **Por secciones del prompt**, si el audio viene del historial. Los tramos de un solo instrumento salen en verde: son los más limpios.
- **Sorpresa:** 16, 32 o 64 cortes al azar (uno, dos o cuatro bancos de 16 pads). La misma semilla repite la tirada.
- **Trocear** un corte en pulsos, corcheas o semicorcheas, desde la lista.
- **A mano:** arrastra sobre la onda para dibujar un corte. El corte elegido se mueve y se estira por los bordes. El **imán** lo ajusta a la rejilla.
- **Marcar varios:** con la casilla de cada fila (Mayús + clic marca un rango), con ⌘ + clic en la onda o con X. Los marcados se pueden exportar o borrar juntos. **Eliminar todos** vacía la lista.
- Todo se puede **deshacer** (hasta 30 pasos).

**Tempo y tono**

- **Tempo de destino** lleva el audio al BPM que quieras. Con la rejilla que sigue la música, además lo cuadra pulso a pulso: un audio de Gemini que iba de 91 a 94 sale a 94,00 clavado, como el warp de Ableton.
- **Tono** lo sube o baja en semitonos (admite decimales para afinar).
- **Conservar tono** cambia el tempo sin tocar el tono. **Como un vinilo** hace que el tono suba o baje con la velocidad, como en un plato o una SP-404.
- Afecta a todo lo que suena y a todo lo que exportas. La onda, la rejilla y los cortes siguen en el tiempo del original. **Restablecer** vuelve al audio sin procesar.

**Escuchar y exportar**

- Con el **bucle** activado, cada corte que eliges suena en bucle. Con ← → recorres los cortes uno a uno.
- La onda viaja hasta el corte que suena y el cursor lo sigue.
- **WAV** exporta un corte; **Exportar todos (ZIP)** o **Exportar marcados (ZIP)** los exportan numerados. Salen con el tempo y el tono elegidos, y llevan un fundido de 3 ms para que no hagan clic.

**Guardar**

- Cada proyecto **se guarda solo** en tu navegador mientras trabajas y aparece en **Mis proyectos**. Solo desaparece si lo eliminas tú.
- Para **renombrar** un proyecto, haz doble clic en su nombre o pulsa ✎, arriba o en Mis proyectos.
- **Guardar .diggin** (⌘S) crea un archivo con el proyecto y su audio para llevártelo a otro navegador u ordenador. En Chrome y Edge, ⌘S vuelve a guardar en el mismo archivo; en Safari y Firefox, descarga una copia cada vez.

**Atajos de teclado**

| Tecla                 | Acción                                 |
| --------------------- | -------------------------------------- |
| Espacio               | Reproducir o parar el audio completo   |
| Inicio                | Reproducir desde el principio          |
| Clic / ← →            | Elegir corte / anterior o siguiente    |
| Enter o doble clic    | Escuchar el corte elegido              |
| L                     | Activar o desactivar el bucle          |
| Esc                   | Parar y quitar las marcas              |
| Supr                  | Borrar el corte elegido                |
| M                     | Activar o desactivar el imán           |
| X / ⌘ + clic          | Marcar o desmarcar un corte            |
| ⌘A                    | Marcar todos los cortes                |
| Mayús + Supr          | Borrar los cortes marcados             |
| Rueda o RePág / AvPág | Zoom                                   |
| Alt + arrastrar línea | Corregir un pulso de la rejilla        |
| ⌘Z / Ctrl+Z           | Deshacer                               |
| ⌘S / Ctrl+S (⌘⇧S)     | Guardar el `.diggin` (en otro archivo) |

## El editor

En `/editor`, un editor de audio al estilo de Edison: abre un audio (o grábalo), edítalo y llévalo al sampler o a tu DAW.

- **No destructivo:** se guarda el audio original y la lista de lo que le haces. Puedes deshacer, rehacer o volver a cualquier paso del **Historial**, aunque hayan pasado días. Si deshaces y haces algo nuevo, lo que se podía rehacer se pierde, como en cualquier editor.
- **Edición:** arrastra sobre la onda para seleccionar; con un clic pones el cursor. Cortar, copiar, pegar (en el cursor o en lugar de la selección), borrar, recortar a la selección, silenciar e insertar silencio.
- **Volumen:** ganancia en dB, normalizar, fundidos de entrada y salida (curva lineal, exponencial o en S) y quitar DC.
- **Tempo y tono:** velocidad en % (o de un BPM a otro) y tono en semitonos, con el mismo motor que el sampler. "Como un vinilo" hace que el tono siga a la velocidad.
- **Efectos:** invertir (reverse) y filtro paso bajo o paso alto de 24 dB/octava.
- **Grabar:** desde el micrófono o una entrada de audio, sin compresión ni filtros. Sin nada abierto, crea una edición nueva; con una edición abierta, entra en el cursor o en lugar de la selección.
- Sin selección, las operaciones van a todo el audio.
- **Con el sampler:** en el sampler, "Editar en el editor →" (el audio o su recorte) y "Editar" en cada corte abren el editor con ese audio tal como suena. En el editor, "Enviar al sampler →" crea un proyecto nuevo del sampler con el audio (o con la selección).
- **Exportar WAV** del audio entero o de la selección, sin fundidos añadidos.
- Las ediciones se guardan solas en este navegador, en **Mis ediciones**.

| Atajo                     | Acción                               |
| ------------------------- | ------------------------------------ |
| Espacio                   | Reproducir (la selección, si la hay) |
| L                         | Bucle de la selección                |
| ⌘X / ⌘C / ⌘V              | Cortar / copiar / pegar              |
| Supr                      | Borrar la selección                  |
| Mayús + Supr              | Quedarse solo con la selección       |
| ⌘A o doble clic           | Seleccionar todo                     |
| Mayús + clic o los bordes | Ajustar la selección                 |
| Esc                       | Parar y quitar la selección          |
| ⌘Z / ⌘⇧Z (Ctrl+Y)         | Deshacer / rehacer                   |
| Inicio / Fin              | Cursor al principio / al final       |
| Rueda                     | Zoom (con Mayús, desplazar)          |
| + / − / 0                 | Acercar / alejar / ver todo          |

## Los pads

En `/pads`, 4 bancos (A–D) de 16 pads al estilo de la SP-404 y la MPC, con los cortes del proyecto del sampler.

- **Vinculados al sampler:** cada pad apunta a un corte. Si mueves el corte en el sampler, el pad cambia con él; si lo borras, el pad sigue sonando con el tramo que tenía ("desvinculado"). Suenan con el tempo y el tono del proyecto. Asigna con "→ Pad" en la lista de cortes del sampler, arrastrando un corte a un pad o con doble clic (va al pad elegido). Arrastra un pad sobre otro para intercambiarlos.
- **Por pad:** volumen, panorama, tono (como en la SP-404, más agudo es más rápido), afinación fina, reverse, modo (una vez, mientras pulsas o bucle), grupo de corte (choke), filtro con resonancia, salida (máster, Bus 1 o Bus 2) y envolvente ADSR.
- **Asignar todos a la vez:** en `/pads`, "Repartir los N en A1–…" pone todos los cortes en orden desde el pad 1 del banco que ves (si son más de 16, siguen en los bancos de después) y "Vaciar el banco" lo deja limpio. En el sampler, marca varios cortes y pulsa "Marcados → Pads": van en orden a los pads vacíos.
- **Un pad a la vez (para samplear):** "Un pad a la vez" mete los 16 pads del banco en su grupo de corte: al tocar uno, se calla el que sonaba. Con "Elegir pads", tocar un pad (ratón, teclado o MPD) lo mete o lo saca del grupo; los que están dentro llevan la marca MONO. Cada banco tiene su grupo, así que no se cortan con los de otros bancos.
- **ADSR en tres niveles:** la del pad, si no la del banco y, si no, la global.
- **Efectos:** Bus 1, Bus 2 y máster, cada uno con un efecto (filtro DJ, isolator, lo-fi, vinilo, compresor, delay, reverb o stutter), 3 parámetros y su volumen. Los delay y stutter van a tempo.
- **Full Level:** todos los golpes a velocidad máxima.
- **16 Levels:** los 16 pads tocan el pad elegido con 16 valores de velocidad, tono, filtro, ataque o decaimiento.
- **Note Repeat:** mantén un pad y se repite a 1/4, 1/8, 1/16, 1/32 o en tresillos, con swing, al tempo del proyecto.
- **Teclado:** 1-4 / Q-R / A-F / Z-V son la rejilla de 4 × 4 (1-4 arriba, como los pads 13-16); `[` y `]` cambian de banco; Esc para todo. Con el ratón, más arriba en el pad suena más fuerte; Mayús + clic elige un pad sin tocarlo.
- La configuración de los pads se guarda en el proyecto (y viaja en el `.diggin`).

### Akai MPD226 (y otros controladores MIDI)

Web MIDI solo funciona en Chrome, Edge y Opera.

- **Pads:** las notas 36 a 99 son A1–D16, como el preset de fábrica de la MPD226 (los 4 bancos de pads de la MPD cambian el banco que se ve). Si tu preset empieza en otra nota, pulsa "Detectar pads" y toca el pad 1 del banco A. Los pads responden en cualquier canal.
- **Asistente:** mapea los Q-Links, faders y botones de los 3 bancos de control en 10 pasos, moviendo 4 controles de izquierda a derecha en cada uno. Banco A: buses de efectos. Banco B: máster, ADSR y modos. Banco C: pad elegido y Note Repeat. Al final, el transporte.
- **MIDI learn:** "Aprender" en cualquier destino y mueve el control. Un control solo hace una cosa y una cosa solo tiene un control. El mapa se guarda en el navegador.
- **Transporte:** Play y Stop de la MPD (en MIDI o en MMC; MMC necesita el permiso de SysEx, botón "Permitir el transporte MMC").
- **Reloj MIDI:** con Play, la página manda reloj MIDI a la MPD, para que su propio Note Repeat vaya al tempo del proyecto.
- **Monitor:** lo último que llega de la MPD, para comprobar qué manda cada control.

## Cómo configurar Gemini

1. Abre [Gemini](https://gemini.google.com/) y, en el cuadro de texto, elige la herramienta **Música**.
2. Debajo del cuadro de texto hay tres desplegables. Configúralos así:

   | Desplegable  | Valor                    | Por qué                                                                                                                                                                        |
   | ------------ | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
   | **Duración** | **Corta** o **Estándar** | Elige el que indique Diggin' en "Ajustes en Gemini". Depende de lo que dure la estructura: las estructuras de unos 30 s caben en "Corta"; las más largas necesitan "Estándar". |
   | **Voces**    | **Instrumental**         | Evita que añada voces o letra.                                                                                                                                                 |
   | **Género**   | **Personalizado**        | Así Gemini sigue tu descripción. Géneros como "Hip-hop y rap" añaden batería aunque el prompt diga que no.                                                                     |

3. Pega el prompt en **Describe la pista musical** y genera.
4. Si el resultado no encaja, genera otra vez con el mismo prompt o prueba con la plantilla **Solo puro**, que es la más fácil de seguir para el modelo.

## Instalación en local

### Requisitos

- [Node.js](https://nodejs.org/) 22.23 o superior
- [pnpm](https://pnpm.io/installation)

### Pasos

```sh
git clone https://github.com/Juanpedrogomezespinosa/diggin.git
cd diggin
pnpm install
pnpm dev
```

Abre http://localhost:4321.

### Comandos

| Comando        | Qué hace                                          |
| -------------- | ------------------------------------------------- |
| `pnpm dev`     | Servidor de desarrollo con recarga en caliente    |
| `pnpm check`   | Comprobación de tipos (`astro check`)             |
| `pnpm build`   | Comprobación de tipos y build estático en `dist/` |
| `pnpm preview` | Sirve `dist/` en local para revisar el build      |
| `pnpm format`  | Formatea el código con Prettier                   |

## Estructura del proyecto

```
src/
├── datos/                  # Catálogos: estilos, instrumentos, referencias, plantillas…
├── tipos/filtros.ts        # listas de opciones y tipos
├── lib/
│   ├── construirPrompt.ts  # función pura: filtros → { prompt, ajustes, duracionSegundos, avisos }
│   ├── aleatorio.ts        # PRNG con semilla y modo sorpresa
│   ├── duracion.ts         # compases → segundos y formato m:ss
│   ├── almacenamiento.ts   # lectura y validación de localStorage
│   ├── audio/              # sampler: motor (Web Audio), rejilla, cortes automáticos, WAV
│   ├── editor/             # editor: formato, operaciones, historial (aplicar), grabar, IndexedDB
│   ├── pads/               # pads: formato, validación, motor de voces, efectos, MIDI
│   └── proyecto/           # sampler: formato .diggin, validación, ZIP, IndexedDB
├── stores/                 # estado compartido entre islas (nanostores)
├── hooks/                  # useStorePersistido (evita errores de hidratación)
├── componentes/            # islas: PanelFiltros, EditorSecciones, ResultadoPrompt, PanelPresets, PanelHistorial
│   ├── sampler/            # islas del sampler: ZonaCarga, ListaProyectos, ControlesRejilla, FormaOnda, ListaCortes
│   ├── editor/             # islas del editor: ZonaEditor, ListaEdiciones, OndaEditor, Herramientas, HistorialEdicion
│   └── pads/               # islas de los pads: CabeceraPads, RejillaPads, CortesPads, EditorPad, PanelEfectos, PanelInterpretacion, PanelMidi
├── layouts/Base.astro
├── pages/                  # index.astro (generador), sampler.astro, editor.astro y pads.astro
└── estilos/global.css
public/                     # favicon.svg, favicon.ico, apple-touch-icon.png
```

## Stack y convenciones

**Stack:**

- [Astro](https://astro.build/) 7 con output estático
- Islas [React](https://react.dev/) 19
- [Tailwind CSS](https://tailwindcss.com/) v4 con `@tailwindcss/vite`
- [nanostores](https://github.com/nanostores/nanostores) para el estado compartido entre islas
- [wavesurfer.js](https://wavesurfer.xyz/) para la forma de onda del sampler y [fflate](https://github.com/101arrowz/fflate) para los ZIP (`.diggin` y exportación), y [Signalsmith Stretch](https://signalsmith-audio.co.uk/code/stretch/) (MIT) para cambiar el tempo y el tono
- TypeScript en modo `strictest`, sin `any`. Se usa TypeScript 6 porque `@astrojs/check` todavía no es compatible con la versión 7.

**Convenciones:**

- Código, comentarios e interfaz en español; el prompt generado, en inglés.
- Componentes con arrow functions y exportación nombrada.
- Tipos con `type` y uniones derivadas de arrays `as const`.
- Prettier: comillas simples, punto y coma, 2 espacios.
- Los presets y el historial se guardan en `localStorage`, con claves que empiezan por `diggin:v2:`. Los proyectos del sampler, con sus audios, van en IndexedDB (base `diggin-sampler`), porque un audio no cabe en `localStorage`.
