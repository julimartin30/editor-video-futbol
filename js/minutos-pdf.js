// Lee un PDF con el minutaje de un partido (acta, informe de minutos, estadística
// del programa de vídeo…) y saca los minutos de cada jugador. No depende de un
// formato concreto: en cada línea busca el nombre de algún jugador (sin tildes,
// en cualquier orden: «GÓMEZ, PABLO», «P. Gómez», «Pablo Gómez García») y toma
// el tiempo que le sigue (23:45, 0:23:45, 24', 24 min). Si hay varias columnas de
// tiempo (1ª parte, 2ª parte, total) se queda con la mayor, que es el total.
// Si el nombre solo coincide en parte («GÓMEZ» para «Pablo Gómez»), vale cuando el
// dorsal de esa línea es el del jugador (sin ceros a la izquierda: 7 = 07).

import { cargarPdfjs, claveNombre } from './calendario-pdf.js?v=2026-12-04.16';

const VACIAS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'i', 'da', 'do', 'dos']);
const tokens = (s) => claveNombre(s).split(' ').filter((t) => t && !VACIAS.has(t));

/** Filas de texto de todas las páginas: cada fila es una lista de palabras con su texto original. */
async function filasPdf(archivo) {
  const { getDocument } = await cargarPdfjs();
  const doc = await getDocument({ data: new Uint8Array(await archivo.arrayBuffer()) }).promise;
  const filas = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const p = await doc.getPage(i);
    const trozos = (await p.getTextContent()).items.filter((it) => it.str.trim())
      .map((it) => ({ s: it.str, x: it.transform[4], y: it.transform[5] }));
    const deLaPag = [];
    for (const t of trozos) {
      let f = deLaPag.find((f) => Math.abs(f.y - t.y) < 3);
      if (!f) deLaPag.push((f = { y: t.y, trozos: [] }));
      f.trozos.push(t);
    }
    deLaPag.sort((a, b) => b.y - a.y);
    for (const f of deLaPag) {
      f.trozos.sort((a, b) => a.x - b.x);
      filas.push(f.trozos.flatMap((t) => t.s.split(/\s+/).filter(Boolean).map((raw) => ({ raw, t: claveNombre(raw), x: t.x }))));
    }
  }
  return filas;
}

const RE_TIEMPO = /(?<![\d:])(\d{1,2}):(\d{2})(?::(\d{2}))?(?![\d:])/g;
const RE_MIN = /(?<![\d:])(\d{1,3})\s*(?:'|′|’|min\b|m\b)/gi;
/** Minutos que aparecen en un trozo de texto (el mayor, redondeado). */
function minutosDe(txt, soloNumeros) {
  const c = [];
  for (const m of txt.matchAll(RE_TIEMPO)) c.push(m[3] != null ? +m[1] * 60 + +m[2] + +m[3] / 60 : +m[1] + +m[2] / 60);
  for (const m of txt.matchAll(RE_MIN)) c.push(+m[1]);
  if (!c.length && soloNumeros) {
    // Sin formato de tiempo en todo el PDF: el primer número tras el nombre (columna de minutos)
    const ns = [...txt.matchAll(/(?<![\d.,:])(\d{1,2})(?![\d.,:])/g)].map((m) => +m[1]).filter((n) => n <= 60);
    if (ns.length) c.push(ns[0]);
  }
  const ok = c.filter((n) => n <= 90);
  return ok.length ? Math.round(Math.max(...ok)) : null;
}

/**
 * @param {File} archivo
 * @param {{id: string, nombre: string, dorsal?: string}[]} jugadores
 * @returns {Promise<{minutos: Record<string, number>, sinTexto: boolean}>}
 */
export async function leerMinutosPdf(archivo, jugadores) {
  const filas = await filasPdf(archivo);
  const sinTexto = !filas.length;
  const todo = filas.map((f) => f.map((w) => w.raw).join(' ')).join('\n');
  const soloNumeros = !RE_TIEMPO.test(todo) && !/\d\s*(?:'|′|’)/.test(todo);
  RE_TIEMPO.lastIndex = 0;
  const js = jugadores.map((j) => ({ ...j, tk: [...new Set(tokens(j.nombre || ''))] })).filter((j) => j.tk.length);
  const minutos = {};
  const porFila = [];
  for (const fila of filas) {
    // Dónde aparece cada jugador en la fila y con qué seguridad
    const hallados = [];
    for (const j of js) {
      let punt = 0, pos = Infinity;
      for (const n of j.tk) {
        const k = fila.findIndex((w) => w.t === n);
        if (k >= 0) { punt += 1; pos = Math.min(pos, k); continue; }
        // Diminutivo o nombre abreviado: «Dani» ~ «Daniel»
        const pre = n.length >= 3 ? fila.findIndex((w) => w.t.length >= 3 && (w.t.startsWith(n) || n.startsWith(w.t))) : -1;
        if (pre >= 0) { punt += 0.75; pos = Math.min(pos, pre); continue; }
        const ini = fila.findIndex((w) => w.t.length === 1 && w.t === n[0] && /^\p{L}\.?$/u.test(w.raw));
        if (ini >= 0) { punt += 0.5; pos = Math.min(pos, ini); }
      }
      if (!punt) continue;
      // Dorsal junto al nombre (antes o después), sin ceros a la izquierda: 7 = 07
      const dorsal = parseInt(j.dorsal, 10);
      const conDorsal = Number.isFinite(dorsal) && fila.some((w, k) => k >= pos - 3 && k <= pos + j.tk.length + 2
        && /^(?:#|nº|n\.?º?)?0*\d{1,3}\.?$/i.test(w.raw) && parseInt(w.raw.replace(/\D/g, ''), 10) === dorsal);
      // Nombre completo, o nombre parcial confirmado por el dorsal
      const minimo = j.tk.length === 1 ? 1 : 1.5;
      if (punt >= minimo || conDorsal) hallados.push({ j, punt: punt + (conDorsal ? 2 : 0), pos, x: fila[pos].x, fuerte: punt >= minimo });
    }
    porFila.push([fila, hallados]);
  }
  // Los aciertos parciales (nombre incompleto + dorsal) solo valen en la columna donde están los
  // nombres completos de tu equipo: así no se cuela un rival con el mismo dorsal y apellido.
  const xs = porFila.flatMap(([, hs]) => hs.filter((h) => h.fuerte).map((h) => h.x));
  for (const [fila, todos] of porFila) {
    const hallados = todos.filter((h) => h.fuerte || !xs.length || xs.some((x) => Math.abs(x - h.x) < 60));
    if (!hallados.length) continue;
    // Si dos jugadores comparten palabras (apellido), se queda el que más coincide en esa posición
    hallados.sort((a, b) => a.pos - b.pos || b.punt - a.punt);
    const unicos = hallados.filter((h, i) => !hallados.some((o, k) => k !== i && Math.abs(o.pos - h.pos) <= 1 && (o.punt > h.punt || (o.punt === h.punt && k < i))));
    unicos.forEach((h, i) => {
      // El trozo del jugador acaba en el siguiente jugador o, tras sus cifras, en la primera palabra
      // (otra columna, p. ej. el equipo rival en un acta a dos columnas)
      let fin = unicos[i + 1]?.pos ?? fila.length, cifras = false;
      for (let k = h.pos; k < fin; k++) {
        if (/\d/.test(fila[k].raw)) cifras = true;
        else if (cifras && /\p{L}{2}/u.test(fila[k].raw) && !/^min/i.test(fila[k].raw)) { fin = k; break; }
      }
      const txt = fila.slice(h.pos, fin).map((w) => w.raw).join(' ');
      const m = minutosDe(txt, soloNumeros);
      if (m != null && minutos[h.j.id] == null) minutos[h.j.id] = m;
    });
  }
  return { minutos, sinTexto };
}
