# Diggin'

**Diseña el prompt para crear samples con inteligencia artificial.**

Antes, el sample perfecto se buscaba en cajas de vinilos: _diggin' in the crates_. Diggin' hace lo mismo con IA. Configuras el sonido que buscas y la herramienta escribe un prompt para la música de **Gemini** que genera **tramos melódicos limpios**, sin batería ni voces, listos para cortar y repetir en bucle en tu DAW o en tu sampler.

🔗 **Demo:** _añade aquí la URL de Vercel cuando esté desplegado_

---

## Índice

- [Qué hace](#qué-hace)
- [Cómo usarlo](#cómo-usarlo)
- [Instalación en local](#instalación-en-local)
- [Despliegue en Vercel](#despliegue-en-vercel)
- [Por qué este formato de prompt](#por-qué-este-formato-de-prompt)
- [Cómo ampliar los catálogos](#cómo-ampliar-los-catálogos)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Stack y convenciones](#stack-y-convenciones)

---

## Qué hace

- **Genera prompts en inglés** con un formato probado: una cabecera, secciones con marcas de tiempo y una frase final con lo que no debe sonar.
- **Calcula las marcas de tiempo al compás** a partir del BPM y del número de compases, así que cada sección empieza y termina justo en el compás.
- **Plantillas de estructura editables.** Cada sección se puede ajustar: tipo (solo, repetición o entra capa), compases e instrumentos. También se pueden añadir, quitar y reordenar secciones.
- **Detecta contradicciones.** Avisa si pides un estilo percusivo sin percusión, si eliges un instrumento que choca con una exclusión, si el BPM se sale del rango del estilo o si la estructura es demasiado larga para una pista "Corta".
- **Ajustes recomendados para Gemini:** Duración, Voces y Género.
- **Modo sorpresa** con semilla: aleatoriza tonalidad, BPM e instrumentos, y la misma semilla repite el mismo resultado.
- **Presets** con nombre e **historial** de los últimos 20 prompts, con la opción de marcar los que funcionaron.
- **Sin cuentas ni servidor.** Todo se guarda en tu navegador (`localStorage`).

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

### 3. Copia el prompt y genera en Gemini

1. Abre Gemini y elige **Música**.
2. Configura los tres desplegables como indica la tarjeta **Ajustes en Gemini**:
   - **Duración:** "Corta" o "Estándar", según lo que dure la estructura.
   - **Voces:** Instrumental.
   - **Género:** Personalizado. No elijas "Hip-hop y rap", porque añade batería.
3. Pulsa **Copiar** en el prompt de Diggin' y pégalo en el cuadro de texto de Gemini.
4. Genera la pista.

### 4. Corta el sample

Las marcas de tiempo del prompt te dicen dónde está cada tramo. Las secciones de tipo **solo** son las más limpias para samplear. Como las marcas caen en el compás exacto, puedes cortar el audio en esos puntos y el loop encajará.

### 5. Guarda lo que funciona

- Al copiar un prompt, se guarda solo en el **historial**. Si el resultado te sirvió, marca **Funcionó en Gemini**.
- Si quieres reutilizar una configuración, guárdala como **preset** con un nombre.

> ⚠️ **Pendiente de verificar:** no se sabe cuánto dura exactamente una pista "Corta" en Gemini. La app supone unos 30 s:
>
> - hasta 30 s recomienda "Corta";
> - entre 30 y 35 s recomienda "Corta" y avisa de que puede cortar el final;
> - por encima de 35 s recomienda "Estándar".
>
> El valor se cambia en `src/lib/duracion.ts`.

## Instalación en local

### Requisitos

- [Node.js](https://nodejs.org/) 22.23 o superior
- [pnpm](https://pnpm.io/installation)

### Pasos

```sh
git clone https://github.com/TU_USUARIO/diggin.git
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

## Despliegue en Vercel

El proyecto es un sitio estático, así que Vercel lo detecta sin configuración extra: no hace falta `vercel.json`.

### Desde el panel de Vercel (recomendado)

1. Sube el repositorio a GitHub.
2. En [vercel.com/new](https://vercel.com/new), importa el repositorio.
3. Comprueba que Vercel ha detectado esto:
   - **Framework Preset:** Astro
   - **Install Command:** `pnpm install`. Lo detecta por `pnpm-lock.yaml`.
   - **Build Command:** `pnpm build`
   - **Output Directory:** `dist`
4. Pulsa **Deploy**.

A partir de ahí:
- cada `git push` a `main` despliega en producción;
- cada rama o pull request genera una URL de preview.

### Desde la terminal

```sh
pnpm add -g vercel   # una sola vez
vercel               # despliegue de preview (la primera vez enlaza el proyecto)
vercel --prod        # despliegue a producción
```

### Si el build falla en Vercel

- **Errores de tipos.** `pnpm build` ejecuta `astro check` antes de construir, así que un error de tipos hace fallar el despliegue. Ejecuta `pnpm build` en local antes de hacer push.
- **Versión de Node.** `package.json` pide Node ≥ 22.23. Si Vercel avisa de la versión, elige Node 22 o superior en **Project Settings → Build and Deployment → Node.js Version**.

## Por qué este formato de prompt

Probamos varios enfoques en Flow Music (Google) y en Gemini. Solo funcionó uno: describir la pieza **por secciones con marcas de tiempo** e instrumentación explícita.

```
Instrumental piece at 90 BPM in A minor, melancholic, warm dusty 70s soul record sound, with vinyl crackle. Follow this structure exactly:
[0:00–0:11] Solo Rhodes electric piano alone, 4-bar chord progression, nothing else playing
[0:11–0:21] The same 4 bars repeated, Rhodes electric piano alone
[0:21–0:32] String section joins the Rhodes electric piano, still no drums or percussion
There are no drums, no percussion, no vocals and no bass at any point.
```

También funcionó con estructuras largas: más de 3 minutos, con 8 instrumentos distintos tocando solos uno tras otro.

**Lo que no funcionó:**

- Una lista de etiquetas con muchas negaciones ("no drums, no hi-hats, no kick…"). El modelo lee "drums, hi-hats, kick" y los añade.
- Un encargo en lenguaje natural sin estructura.
- Etiquetas de estilo librería de samples.
- Nombres de género como "boom bap" en la descripción: arrastran la batería. Por eso los estilos se describen por el disco de origen ("warm dusty 70s soul record sound").

## Cómo ampliar los catálogos

Los catálogos están tipados: si falta una clave o un campo, `pnpm check` da error.

### Añadir un estilo

1. Añade la clave a `ESTILOS` en `src/tipos/filtros.ts`.
2. Añade sus datos en `src/datos/estilos.ts`:
   ```ts
   lofi: {
     etiqueta: 'Lo-fi',
     bpmMinimo: 70,
     bpmMaximo: 85,
     bpmPorDefecto: 78,
     descriptores: ['hazy cassette-worn jazz record sound'],
     percusivo: false, // true = aviso si se excluye la percusión
   },
   ```

### Añadir un instrumento

Añade una entrada a `INSTRUMENTOS` en `src/datos/instrumentos.ts`:

```ts
vibrafono: { familia: 'teclas', etiqueta: 'Vibráfono', termino: 'vibraphone' },
```

Aparece automáticamente en la interfaz.
- Los instrumentos de teclas, cuerdas, vientos y cuerda pulsada pueden ser el instrumento principal.
- Cualquier instrumento puede ser capa, salvo los que choquen con una exclusión.

### Añadir una referencia de artista

Añade una entrada a `REFERENCIAS_ARTISTAS` en `src/datos/referenciasArtistas.ts`:

```ts
madvillain: {
  nombre: 'Madvillain',                 // solo se muestra en la interfaz
  descriptores: ['obscure psychedelic soul', 'lo-fi dusty character'],
},
```

### Añadir una plantilla de estructura

1. Añade la clave a `PLANTILLAS` en `src/tipos/filtros.ts`.
2. Añade su etiqueta y descripción en `DATOS_PLANTILLAS`, en `src/datos/plantillas.ts`.
3. Añade un `case` en `generarSecciones()`, en el mismo archivo.

### Reglas para los descriptores

- **No usar vocabulario de canción completa:** `beat`, `song`, `track`, `rap`, `verse`, `hook`. "Instrumental" sí se permite porque está en el prompt que funcionó.
- **No mencionar percusión:** `drums`, `snare`, `kick`, `hi-hats`…
- **Describir el sonido de origen, no el género.**

Si se cuela alguna palabra prohibida, `construirPrompt` elimina ese fragmento y muestra un aviso.

## Estructura del proyecto

```
src/
├── datos/                  # Catálogos editables
│   ├── estilos.ts          # BPM orientativo y descriptores del sonido de origen
│   ├── instrumentos.ts     # catálogo por familias
│   ├── referenciasArtistas.ts
│   ├── plantillas.ts       # plantillas de estructura y generarSecciones()
│   ├── tonicas.ts
│   ├── exclusiones.ts
│   ├── descriptores.ts     # feel, modo, ánimo, textura y tipos de sección
│   └── filtrosPorDefecto.ts
├── tipos/filtros.ts        # listas de opciones y tipos
├── lib/
│   ├── construirPrompt.ts  # función pura: filtros → { prompt, ajustes, duracionSegundos, avisos }
│   ├── aleatorio.ts        # PRNG con semilla y modo sorpresa
│   ├── duracion.ts         # compases → segundos, m:ss y duración de "Corta"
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
