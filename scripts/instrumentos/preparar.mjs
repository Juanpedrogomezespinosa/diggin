// Prepara los bancos de samples de los instrumentos nativos a partir de librerías CC0 o de
// dominio público (ver fuentes.mjs): recorta el silencio del principio, corta el largo
// útil con un fundido, normaliza por instrumento (no por sample, para que las capas de
// velocidad conserven su dinámica), crea bucles sin clic para los sonidos sostenidos y
// codifica en Opus. Deja en public/instrumentos/<id>/ los audios y su manifiesto.json.
//
// Uso: node scripts/instrumentos/preparar.mjs [id ...]
// Necesita ffmpeg con libopus. Las fuentes se buscan en DIGGIN_SAMPLES
// (por defecto ~/developer/diggin-samples-fuente).

import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative } from 'node:path';
import { INSTRUMENTOS } from './fuentes.mjs';

const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const FUENTE = process.env.DIGGIN_SAMPLES ?? join(homedir(), 'developer', 'diggin-samples-fuente');
const DESTINO = join(import.meta.dirname, '..', '..', 'public', 'instrumentos');
const FRECUENCIA = 48000;
/** Pico al que se normaliza cada instrumento, en dB. */
const PICO_DB = -1;

// --- Audio ---

/** Decodifica a muestras float estéreo intercaladas a 48 kHz. */
const decodificar = (archivo) => {
  const r = spawnSync(
    FFMPEG,
    ['-v', 'error', '-i', archivo, '-ac', '2', '-ar', String(FRECUENCIA), '-f', 'f32le', '-'],
    { maxBuffer: 1024 * 1024 * 1024 },
  );
  if (r.status !== 0) throw new Error(`ffmpeg no puede leer ${archivo}: ${r.stderr}`);
  const b = r.stdout;
  return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4).slice();
};

const codificar = (muestras, salida, kbps) => {
  const r = spawnSync(
    FFMPEG,
    [
      '-v',
      'error',
      '-y',
      '-f',
      'f32le',
      '-ar',
      String(FRECUENCIA),
      '-ac',
      '2',
      '-i',
      '-',
      '-c:a',
      'libopus',
      '-b:a',
      `${kbps}k`,
      '-vbr',
      'on',
      '-application',
      'audio',
      salida,
    ],
    { input: Buffer.from(muestras.buffer, muestras.byteOffset, muestras.byteLength) },
  );
  if (r.status !== 0) throw new Error(`ffmpeg no puede codificar ${salida}: ${r.stderr}`);
};

const pico = (muestras) => {
  let p = 0;
  for (let i = 0; i < muestras.length; i += 1) p = Math.max(p, Math.abs(muestras[i]));
  return p;
};

/** Primera muestra (por fotograma estéreo) que supera el umbral, menos 3 ms de margen. */
const inicioSonido = (muestras, umbral) => {
  for (let i = 0; i < muestras.length; i += 1)
    if (Math.abs(muestras[i]) > umbral) return Math.max(0, Math.floor(i / 2) - FRECUENCIA * 0.003);
  return 0;
};

/** Mono para analizar. */
const mono = (muestras, desde, largo) => {
  const salida = new Float32Array(largo);
  for (let i = 0; i < largo; i += 1)
    salida[i] = ((muestras[(desde + i) * 2] ?? 0) + (muestras[(desde + i) * 2 + 1] ?? 0)) / 2;
  return salida;
};

/** YIN: frecuencia de una ventana (o null). */
const yin = (datos) => {
  const largo = datos.length;
  const tauMax = Math.min(Math.floor(FRECUENCIA / 25), Math.floor(largo / 2));
  const tauMin = Math.floor(FRECUENCIA / 4200);
  const dif = new Float64Array(tauMax + 1);
  for (let tau = 1; tau <= tauMax; tau += 1) {
    let s = 0;
    for (let i = 0; i < largo - tauMax; i += 1) {
      const d = datos[i] - datos[i + tau];
      s += d * d;
    }
    dif[tau] = s;
  }
  const norm = new Float64Array(tauMax + 1);
  let acumulada = 0;
  for (let tau = 1; tau <= tauMax; tau += 1) {
    acumulada += dif[tau];
    norm[tau] = acumulada === 0 ? 1 : (dif[tau] * tau) / acumulada;
  }
  for (let tau = tauMin; tau < tauMax; tau += 1) {
    if (norm[tau] < 0.12) {
      while (tau + 1 < tauMax && norm[tau + 1] < norm[tau]) tau += 1;
      const a = norm[tau - 1];
      const b = norm[tau];
      const c = norm[tau + 1];
      const div = a - 2 * b + c;
      return FRECUENCIA / (tau + (div === 0 ? 0 : (a - c) / (2 * div)));
    }
  }
  return null;
};

/** Nota medida (MIDI con decimales) con varias ventanas tras el ataque. */
const medirNota = (muestras, inicio) => {
  const total = muestras.length / 2;
  const notas = [];
  for (const t of [0.15, 0.3, 0.5, 0.8]) {
    const desde = inicio + Math.floor(t * FRECUENCIA);
    if (desde + 4096 > total) break;
    const f = yin(mono(muestras, desde, 4096));
    if (f !== null) notas.push(69 + 12 * Math.log2(f / 440));
  }
  if (notas.length === 0) return null;
  notas.sort((a, b) => a - b);
  return notas[Math.floor(notas.length / 2)];
};

/**
 * Bucle sin clic: el final del tramo [a, b] se funde con lo que hay justo antes de a, así
 * que al saltar de b a a la onda continúa. Devuelve las muestras hasta b.
 */
const hornearBucle = (muestras, a, b, fundido) => {
  const salida = muestras.slice(0, b * 2);
  for (let i = 0; i < fundido; i += 1) {
    const f = i / fundido;
    // Potencia constante
    const gEntra = Math.sin((f * Math.PI) / 2);
    const gSale = Math.cos((f * Math.PI) / 2);
    for (let c = 0; c < 2; c += 1) {
      const destino = (b - fundido + i) * 2 + c;
      const origen = (a - fundido + i) * 2 + c;
      salida[destino] = muestras[destino] * gSale + muestras[origen] * gEntra;
    }
  }
  return salida;
};

// --- Notas ---

const NOMBRES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** «C#3» → semitono y octava. */
const leerNota = (texto) => {
  const m = /^([A-Ga-g])([#b]?)(-?\d+)$/.exec(texto);
  if (m === null) return null;
  const base = NOMBRES[m[1].toUpperCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return { semitono: base, octava: Number(m[3]) };
};

const listar = (carpeta) => {
  const archivos = [];
  for (const nombre of readdirSync(carpeta)) {
    const ruta = join(carpeta, nombre);
    if (statSync(ruta).isDirectory()) archivos.push(...listar(ruta));
    else if (/\.(wav|flac)$/i.test(nombre)) archivos.push(ruta);
  }
  return archivos;
};

// --- Instrumento ---

/** Lee una parte de un instrumento (una carpeta) y le pone a cada sample su nota MIDI. */
const leerParte = (inst, parte) => {
  const carpeta = join(FUENTE, parte.carpeta);
  const muestras = [];
  for (const ruta of listar(carpeta)) {
    const rel = relative(carpeta, ruta);
    const m = parte.patron.exec(rel);
    if (m === null) continue;
    const { nota, rr } = m.groups;
    // Capa de velocidad (en minúsculas: «MF» y «Mf» son la misma)
    const capa = (parte.capaDe?.(m.groups) ?? m.groups.capa ?? '_').toLowerCase();
    if (inst.capas !== undefined && inst.capas[capa] === undefined) continue;
    const leida = leerNota(decodeURIComponent(nota));
    if (leida === null) continue;
    muestras.push({ ruta, rel, leida, capa, rr: rr ?? '1' });
  }
  if (muestras.length === 0) throw new Error(`No hay samples de ${inst.id} en ${carpeta}`);

  // Decodificar, recortar el silencio del principio y medir la nota
  for (const s of muestras) {
    s.audio = decodificar(s.ruta);
    s.pico = pico(s.audio);
    s.inicio = inicioSonido(s.audio, s.pico * 0.02);
    s.medida = inst.sinAfinacion === true ? null : medirNota(s.audio, s.inicio);
  }

  // Convención de octavas: la que mejor cuadra con lo medido (C3 = 60 o C4 = 60)
  const candidatas = parte.doCero === undefined ? [24, 12, 36] : [parte.doCero];
  let mejor = candidatas[0];
  let error = Infinity;
  for (const doCero of candidatas) {
    const errores = muestras
      .filter((s) => s.medida !== null)
      .map((s) => {
        const nombre = doCero + s.leida.octava * 12 + s.leida.semitono;
        // Errores de octava del detector: se cuenta la distancia dentro de la octava…
        const d = Math.abs(s.medida - nombre);
        return Math.min(d, Math.abs(d - 12), Math.abs(d - 24)) + (d > 6 ? 0.5 : 0);
      })
      .sort((a, b) => a - b);
    const mediana = errores[Math.floor(errores.length / 2)] ?? 0;
    if (mediana < error) {
      error = mediana;
      mejor = doCero;
    }
  }
  console.log(
    `   ${parte.carpeta}: ${muestras.length} samples · C0 = MIDI ${mejor} · desvío mediano ${error.toFixed(2)} st`,
  );
  for (const s of muestras) {
    s.raiz = mejor + s.leida.octava * 12 + s.leida.semitono;
    if (
      s.medida !== null &&
      Math.abs(s.medida - s.raiz) > 0.6 &&
      Math.abs(Math.abs(s.medida - s.raiz) - 12) > 0.6
    )
      console.log(`   aviso: ${s.rel} medido ${s.medida.toFixed(2)}, nombre ${s.raiz}`);
  }
  // Solo las notas que le tocan a esta parte (en las secciones que se reparten el teclado)
  const elegidas = muestras.filter(
    (s) => parte.raices === undefined || (s.raiz >= parte.raices[0] && s.raiz <= parte.raices[1]),
  );
  // Cada parte al mismo pico, si se graban a distinto nivel (secciones distintas)
  if (inst.normalizarPorParte === true) {
    const picoParte = Math.max(...elegidas.map((s) => s.pico));
    for (const s of elegidas) {
      const g = 1 / picoParte;
      for (let k = 0; k < s.audio.length; k += 1) s.audio[k] *= g;
      s.pico *= g;
    }
  }
  return elegidas;
};

const preparar = (inst) => {
  console.log(`\n== ${inst.id}: ${inst.nombre}`);
  const muestrasInst = (inst.partes ?? [inst]).flatMap((parte) => leerParte(inst, parte));
  const fuera = muestrasInst.filter(
    (s) => inst.rango !== undefined && (s.raiz < inst.rango[0] - 6 || s.raiz > inst.rango[1] + 6),
  );
  if (fuera.length > 0) console.log(`   aviso: ${fuera.length} samples fuera del rango`);

  // Normalización común
  const picoGlobal = Math.max(...muestrasInst.map((s) => s.pico));
  const ganancia = 10 ** (PICO_DB / 20) / picoGlobal;

  const salida = join(DESTINO, inst.id);
  rmSync(salida, { recursive: true, force: true });
  mkdirSync(salida, { recursive: true });

  const zonas = [];
  let bytes = 0;
  muestrasInst.sort(
    (a, b) => a.raiz - b.raiz || a.capa.localeCompare(b.capa) || a.rr.localeCompare(b.rr),
  );
  muestrasInst.forEach((s, indice) => {
    const total = s.audio.length / 2;
    const segundos = inst.duracion(s.raiz);
    let fin = Math.min(total, s.inicio + Math.floor(segundos * FRECUENCIA));
    let tramo = s.audio.slice(s.inicio * 2, fin * 2);
    fin -= s.inicio;
    let bucle;
    if (inst.bucle !== undefined && fin > FRECUENCIA * 1.5) {
      // Bucle en la parte estable del sonido
      const a = Math.floor(fin * inst.bucle[0]);
      const b = Math.floor(fin * inst.bucle[1]);
      const fundido = Math.min(Math.floor(FRECUENCIA * 0.25), Math.floor((b - a) / 3), a);
      tramo = hornearBucle(tramo, a, b, fundido);
      bucle = [a / FRECUENCIA, b / FRECUENCIA];
      fin = b;
    } else {
      // Fundido final para que el corte no se oiga
      const fundido = Math.min(fin, Math.floor(FRECUENCIA * Math.min(1.2, segundos * 0.35)));
      for (let i = 0; i < fundido; i += 1) {
        const g = (1 - i / fundido) ** 2;
        tramo[(fin - fundido + i) * 2] *= g;
        tramo[(fin - fundido + i) * 2 + 1] *= g;
      }
    }
    for (let i = 0; i < tramo.length; i += 1) tramo[i] *= ganancia;
    const archivo = `${String(indice).padStart(3, '0')}.ogg`;
    codificar(tramo, join(salida, archivo), inst.kbps ?? 96);
    bytes += statSync(join(salida, archivo)).size;
    const [velDesde, velHasta] = inst.capas?.[s.capa] ?? [0, 127];
    zonas.push({
      archivo,
      raiz: s.raiz,
      capa: s.capa,
      velDesde,
      velHasta,
      ...(bucle === undefined ? {} : { bucle }),
    });
    s.audio = null;
  });

  // Rangos de notas: cada capa reparte el teclado entre sus notas grabadas (a medio camino)
  const [rangoDesde, rangoHasta] = inst.rango ?? [21, 108];
  const todas = zonas.map((z) => z.raiz);
  const minimoGlobal = Math.min(...todas);
  const maximoGlobal = Math.max(...todas);
  for (const capa of new Set(zonas.map((z) => z.capa))) {
    const raices = [...new Set(zonas.filter((z) => z.capa === capa).map((z) => z.raiz))].sort(
      (a, b) => a - b,
    );
    for (const z of zonas.filter((zona) => zona.capa === capa)) {
      const i = raices.indexOf(z.raiz);
      const anterior = raices[i - 1];
      const siguiente = raices[i + 1];
      z.desde =
        anterior === undefined
          ? z.raiz === minimoGlobal
            ? Math.min(rangoDesde, z.raiz)
            : z.raiz - 2
          : Math.floor((anterior + z.raiz) / 2) + 1;
      z.hasta =
        siguiente === undefined
          ? z.raiz === maximoGlobal
            ? Math.max(rangoHasta, z.raiz)
            : z.raiz + 2
          : Math.floor((z.raiz + siguiente) / 2);
    }
  }

  const manifiesto = {
    id: inst.id,
    nombre: inst.nombre,
    version: 1,
    licencia: inst.licencia,
    origen: inst.origen,
    bytes,
    zonas: zonas.map(({ capa: _capa, ...zona }) => zona),
  };
  writeFileSync(join(salida, 'manifiesto.json'), `${JSON.stringify(manifiesto, null, 1)}\n`);
  console.log(`   ${zonas.length} zonas · ${(bytes / 1e6).toFixed(1)} MB`);
  return bytes;
};

const pedidos = process.argv.slice(2);
const elegidos =
  pedidos.length === 0 ? INSTRUMENTOS : INSTRUMENTOS.filter((i) => pedidos.includes(i.id));
let total = 0;
for (const inst of elegidos) total += preparar(inst);
console.log(`\nTotal: ${(total / 1e6).toFixed(1)} MB`);
