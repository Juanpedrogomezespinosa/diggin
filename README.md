# Diggin'

**Diseña el prompt para crear samples con inteligencia artificial.**

Antes, el sample perfecto se buscaba en cajas de vinilos: _diggin' in the crates_. Diggin' hace lo mismo con IA. Configuras el sonido que buscas y la herramienta escribe un prompt para la música de **Gemini** que genera **tramos melódicos limpios**, sin batería ni voces, listos para cortar y repetir en bucle en tu DAW o en tu sampler.

🔗 **Pruébalo:** [diggin-samples.vercel.app](https://diggin-samples.vercel.app/)

---

## Índice

- [Qué hace](#qué-hace)
- [Cómo usarlo](#cómo-usarlo)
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
- **Sin cuentas ni servidor.** Todo se guarda en tu navegador.

## Cómo usarlo

### 1. Configura el sonido

En el panel **Filtros**:

| Bloque | Qué eliges |
|---|---|
| Estilo y tempo | Estilo base (boombap, NY 90s, oscuro…), BPM, feel (normal, half-time, double-time) y swing |
| Tonalidad | Modo (mayor, menor o libre) y tónica (de Do a Si) |
| Carácter | Estado de ánimo, textura (vinilo, cinta, SP-1200…) y referencias de artistas. Los nombres de artista nunca llegan al prompt: se traducen a descriptores sonoros |
| Instrumentos | **Instrumento principal**, el que suena solo en los tramos limpios, y **capas**, los que entran después |
| Exclusiones | Lo que no debe sonar: percusión, batería, voces, bajo o reverb excesiva |

¿No sabes por dónde empezar? Pulsa **Sorpresa**.

### 2. Elige la estructura

En el panel **Estructura**, elige una plantilla:

| Plantilla | Para qué sirve |
|---|---|
| **Solo → repetición → capa** | El principal solo dos veces y al final entran las capas. Es la más probada. |
| **Solo puro** | Solo el instrumento principal durante toda la pista. |
| **Capas progresivas** | Entra una capa nueva en cada sección: cada tramo es un sample distinto. |
| **Ida y vuelta** | Solo, entran las capas y vuelve a quedarse solo. Los dos extremos quedan limpios. |

Después puedes retocar cada sección. Ten en cuenta que, si cambias la plantilla, el instrumento principal o las capas, las secciones se regeneran y se pierden los retoques.

### 3. Copia el prompt

Pulsa **Copiar** en el panel **Prompt para Gemini** y pégalo en Gemini con los ajustes que te indica la tarjeta **Ajustes en Gemini** (ver la sección siguiente).

### 4. Corta el sample

Las marcas de tiempo del prompt te dicen dónde está cada tramo. Las secciones de tipo **solo** son las más limpias para samplear. Como las marcas caen en el compás exacto, puedes cortar el audio en esos puntos y el loop encajará.

### 5. Guarda lo que funciona

- Al copiar un prompt, se guarda solo en el **historial**. Si el resultado te sirvió, marca **Funcionó en Gemini**.
- Si quieres reutilizar una configuración, guárdala como **preset** con un nombre.

## Cómo configurar Gemini

1. Abre [Gemini](https://gemini.google.com/) y, en el cuadro de texto, elige la herramienta **Música**.
2. Debajo del cuadro de texto hay tres desplegables. Configúralos así:

   | Desplegable | Valor | Por qué |
   |---|---|---|
   | **Duración** | **Corta** o **Estándar** | Elige el que indique Diggin' en "Ajustes en Gemini". Depende de lo que dure la estructura: las estructuras de unos 30 s caben en "Corta"; las más largas necesitan "Estándar". |
   | **Voces** | **Instrumental** | Evita que añada voces o letra. |
   | **Género** | **Personalizado** | Así Gemini sigue tu descripción. Géneros como "Hip-hop y rap" añaden batería aunque el prompt diga que no. |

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

| Comando | Qué hace |
|---|---|
| `pnpm dev` | Servidor de desarrollo con recarga en caliente |
| `pnpm check` | Comprobación de tipos (`astro check`) |
| `pnpm build` | Comprobación de tipos y build estático en `dist/` |
| `pnpm preview` | Sirve `dist/` en local para revisar el build |
| `pnpm format` | Formatea el código con Prettier |

## Estructura del proyecto

```
src/
├── datos/                  # Catálogos: estilos, instrumentos, referencias, plantillas…
├── tipos/filtros.ts        # listas de opciones y tipos
├── lib/
│   ├── construirPrompt.ts  # función pura: filtros → { prompt, ajustes, duracionSegundos, avisos }
│   ├── aleatorio.ts        # PRNG con semilla y modo sorpresa
│   ├── duracion.ts         # compases → segundos y formato m:ss
│   └── almacenamiento.ts   # lectura y validación de localStorage
├── stores/                 # estado compartido entre islas (nanostores)
├── hooks/                  # useStorePersistido (evita errores de hidratación)
├── componentes/            # islas: PanelFiltros, EditorSecciones, ResultadoPrompt, PanelPresets, PanelHistorial
├── layouts/Base.astro
├── pages/index.astro
└── estilos/global.css
public/                     # favicon.svg, favicon.ico, apple-touch-icon.png
```

## Stack y convenciones

**Stack:**

- [Astro](https://astro.build/) 7 con output estático
- Islas [React](https://react.dev/) 19
- [Tailwind CSS](https://tailwindcss.com/) v4 con `@tailwindcss/vite`
- [nanostores](https://github.com/nanostores/nanostores) para el estado compartido entre islas
- TypeScript en modo `strictest`, sin `any`. Se usa TypeScript 6 porque `@astrojs/check` todavía no es compatible con la versión 7.

**Convenciones:**

- Código, comentarios e interfaz en español; el prompt generado, en inglés.
- Componentes con arrow functions y exportación nombrada.
- Tipos con `type` y uniones derivadas de arrays `as const`.
- Prettier: comillas simples, punto y coma, 2 espacios.
- Los presets y el historial se guardan en `localStorage`, con claves que empiezan por `diggin:v2:`.
