// Lee el PDF de «Creación de Calendario» de la federación (dos columnas de
// jornadas: «Jornada N - (dd-mm-aaaa)» y debajo los cruces «Local - Visitante»).
// La lista de equipos de la cabecera sirve para separar bien los nombres que
// llevan guion dentro («Entreparéntesis - Enertel FS Talavera»).

const RE_JORNADA = /Jornada\s+(\d+)\s*-\s*\(\s*(\d{1,2})[-/](\d{1,2})[-/](\d{4})\s*\)/i;

let pdfjs;
export async function cargarPdfjs() {
  if (!pdfjs) {
    pdfjs = await import('../lib/pdfjs/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('../lib/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  }
  return pdfjs;
}

const limpiar = (s) => s.replace(/[“”«»]/g, '"').replace(/\s+/g, ' ').trim();
/** Forma comparable de un nombre: sin tildes, comillas ni puntuación. */
export const claveNombre = (s) => limpiar(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Agrupa los trozos de texto de una página en filas (misma altura) de cada columna. */
function filasDePagina(items, ancho) {
  const trozos = items
    .filter((it) => it.str.trim())
    .map((it) => ({ s: it.str, x: it.transform[4], y: it.transform[5], w: it.width }));
  trozos.sort((a, b) => b.y - a.y || a.x - b.x);
  const filas = [];
  for (const t of trozos) {
    let f = filas.find((f) => Math.abs(f.y - t.y) < 2);
    if (!f) filas.push((f = { y: t.y, trozos: [] }));
    f.trozos.push(t);
  }
  filas.sort((a, b) => b.y - a.y);
  const mitad = ancho / 2;
  return filas.map((f) => {
    f.trozos.sort((a, b) => a.x - b.x);
    // Trozos seguidos (sin hueco grande) forman un mismo texto
    const grupos = [];
    for (const t of f.trozos) {
      const g = grupos.at(-1);
      if (g && t.x - g.fin < 6 && (g.x < mitad) === (t.x < mitad)) { g.s += (t.x - g.fin > 1 ? ' ' : '') + t.s; g.fin = t.x + t.w; }
      else grupos.push({ s: t.s, x: t.x, fin: t.x + t.w });
    }
    const col = (izq) => limpiar(f.trozos.filter((t) => (t.x < mitad) === izq).map((t) => t.s).join(' '));
    return { y: f.y, grupos: grupos.map((g) => ({ ...g, s: limpiar(g.s) })), izq: col(true), der: col(false) };
  });
}

/**
 * @returns {Promise<{competicion: string, temporada: string, equipos: string[],
 *   partidos: {jornada: number, fecha: string, local: string, visitante: string}[]}>}
 */
export async function leerCalendarioPdf(archivo) {
  const { getDocument } = await cargarPdfjs();
  const doc = await getDocument({ data: new Uint8Array(await archivo.arrayBuffer()) }).promise;
  const paginas = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const p = await doc.getPage(i);
    const { width } = p.getViewport({ scale: 1 });
    paginas.push(filasDePagina((await p.getTextContent()).items, width));
  }

  // Cabecera de la primera página: título de la competición, temporada y equipos
  const primera = paginas[0] || [];
  const iJ = primera.findIndex((f) => RE_JORNADA.test(f.izq) || RE_JORNADA.test(f.der));
  const cabecera = iJ < 0 ? [] : primera.slice(0, iJ);
  let competicion = '', temporada = '';
  const equipos = [];
  for (const f of cabecera) {
    for (const g of f.grupos) {
      const s = g.s;
      const tm = s.match(/Temporada\s+(\d{4}\s*[-/]\s*\d{2,4})/i);
      if (tm) { temporada = tm[1].replace(/\s/g, ''); continue; }
      if (/calendario|competici[oó]n|algoritmo/i.test(s)) continue;
      if (!competicion && /grupo\s+\w+\s*$|divisi[oó]n|liga|copa/i.test(s) && /,|divisi[oó]n/i.test(s)) { competicion = s; continue; }
      equipos.push(s);
    }
  }

  const partidos = [];
  const reEquipo = equipos.length
    ? new RegExp(`^(${[...equipos].sort((a, b) => b.length - a.length).map(escRe).join('|')})\\s*-\\s*(${[...equipos].sort((a, b) => b.length - a.length).map(escRe).join('|')})$`)
    : null;
  const cruce = (s) => {
    if (reEquipo) { const m = s.match(reEquipo); if (m) return [m[1], m[2]]; }
    if (!equipos.length) { const m = s.match(/^(.+?)\s+-\s+(.+)$/); if (m) return [m[1], m[2]]; }
    return null;
  };
  for (const filas of paginas) {
    const actual = { izq: null, der: null };
    for (const f of filas) {
      for (const lado of ['izq', 'der']) {
        const s = f[lado];
        if (!s) continue;
        const j = s.match(RE_JORNADA);
        if (j) { actual[lado] = { jornada: +j[1], fecha: `${j[4]}-${j[3].padStart(2, '0')}-${j[2].padStart(2, '0')}` }; continue; }
        if (!actual[lado]) continue;
        const c = cruce(s);
        if (c) partidos.push({ ...actual[lado], local: c[0], visitante: c[1] });
      }
    }
  }
  partidos.sort((a, b) => a.jornada - b.jornada);
  return { competicion, temporada, equipos, partidos };
}

/** Equipo de la lista que más se parece al nombre dado (palabras en común). */
export function equipoParecido(nombre, equipos) {
  const p = new Set(claveNombre(nombre).split(' ').filter((x) => x.length > 1));
  let mejor = '', puntos = 0;
  for (const e of equipos) {
    const n = claveNombre(e).split(' ').filter((x) => p.has(x)).length;
    if (n > puntos) { puntos = n; mejor = e; }
  }
  return mejor;
}
