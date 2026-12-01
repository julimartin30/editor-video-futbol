// Utilidades compartidas.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-5);

export const r2 = (n) => Math.round(n * 100) / 100;

/** 754.3 → "12:34.3" (o "1:02:34.3"). */
export function fmt(t, dec = true) {
  if (!isFinite(t) || t < 0) t = 0;
  t = dec ? Math.floor(t * 10 + 1e-6) / 10 : Math.floor(t);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const ss = dec ? s.toFixed(1).padStart(4, '0') : String(Math.floor(s)).padStart(2, '0');
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + ss;
}

/** "12:34.5", "1:02:34", "75" → segundos. Devuelve NaN si no se entiende. */
export function leerTiempo(txt) {
  const p = String(txt).trim().replace(',', '.').split(':');
  if (!p.length || p.length > 3 || p.some((x) => x === '' || isNaN(x))) return NaN;
  return p.reduce((acc, x) => acc * 60 + parseFloat(x), 0);
}

export function conAlfa(hex, a) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return `rgba(255,255,255,${a})`;
  const n = parseInt(m[1], 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Espera un evento de un elemento, con tiempo máximo. */
export function evento(el, nombre, ms = 8000) {
  return new Promise((ok, ko) => {
    const t = setTimeout(() => { el.removeEventListener(nombre, f); ko(new Error('Tiempo agotado esperando ' + nombre)); }, ms);
    const f = () => { clearTimeout(t); ok(); };
    el.addEventListener(nombre, f, { once: true });
  });
}

export function descargar(blob, nombre) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

export const nombreArchivo = (s) =>
  String(s || 'analisis').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') || 'analisis';
