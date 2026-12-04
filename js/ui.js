// Piezas de interfaz compartidas por la gestión del equipo y el editor de vídeo.
import { $, esc } from './util.js?v=2026-12-04.10';

// ---------------------------------------------------------------------------
// Ventana modal
// ---------------------------------------------------------------------------
export const modal = $('#modal');

export function abrirModal(html) {
  $('#modal-caja').innerHTML = html;
  modal.hidden = false;
  const f = $('#modal-caja').querySelector('[autofocus], input, textarea, select, button.prim');
  f?.focus();
  return $('#modal-caja');
}

export function cerrarModal() {
  modal.hidden = true;
  $('#modal-caja').innerHTML = '';
  $('#modal-caja').className = 'modal-caja';
  delete modal.dataset.fijo;
  const f = modal.onCerrar;
  modal.onCerrar = null;
  f?.();
}
modal.addEventListener('pointerdown', (e) => { if (e.target === modal && !modal.dataset.fijo) cerrarModal(); });

export function pedirTexto(titulo, valor = '', { multilinea = false, aceptar = 'Aceptar' } = {}) {
  return new Promise((ok) => {
    const caja = abrirModal(`
      <form class="form-modal">
        <h3>${esc(titulo)}</h3>
        ${multilinea ? `<textarea name="t" rows="3" autofocus>${esc(valor)}</textarea>` : `<input name="t" value="${esc(valor)}" autofocus>`}
        <div class="fila der"><button type="button" class="btn" data-x>Cancelar</button><button class="btn prim">${esc(aceptar)}</button></div>
      </form>`);
    const campo = caja.querySelector('[name=t]');
    campo.select?.();
    let resuelto = false;
    const fin = (r) => { if (!resuelto) { resuelto = true; ok(r); } };
    modal.onCerrar = () => fin(null);
    caja.querySelector('[data-x]').onclick = () => cerrarModal();
    caja.querySelector('form').onsubmit = (e) => { e.preventDefault(); fin(campo.value); cerrarModal(); };
    if (multilinea) campo.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); caja.querySelector('form').requestSubmit(); } });
  });
}

// Aviso breve fuera del editor de vídeo.
let tAviso;
export function aviso(txt, color) {
  const t = $('#toast-global');
  t.textContent = txt;
  t.style.setProperty('--c', color || 'var(--marcador)');
  t.hidden = false;
  clearTimeout(tAviso);
  tAviso = setTimeout(() => (t.hidden = true), 2200);
}

// ---------------------------------------------------------------------------
// Jugadores
// ---------------------------------------------------------------------------
export const POSICIONES = ['', 'Portero', 'Cierre', 'Ala', 'Pívot', 'Universal'];
export const ordenDorsal = (a, b) => (parseInt(a.dorsal) || 999) - (parseInt(b.dorsal) || 999) || (a.nombre || '').localeCompare(b.nombre || '');
export const iniciales = (j) => (j.nombre || '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
// Foto redonda con el dorsal en la esquina inferior derecha.
// Lesión en curso: dada de baja (hoy o antes) y sin alta, o con el alta aún por llegar.
export const lesionActual = (j) => {
  const h = iso(new Date());
  return (j?.lesiones || []).filter((l) => l.baja && l.baja <= h && (!l.alta || l.alta > h)).sort((a, b) => b.baja.localeCompare(a.baja))[0] || null;
};
// Foto redonda con el dorsal en la esquina inferior derecha y una cruz roja si está lesionado.
export const avatarJug = (j) => {
  const les = lesionActual(j);
  return `<span class="avatar${les ? ' lesionado' : ''}"${j.foto ? ` style="background-image:url(${j.foto})"` : ''}>${j.foto ? '' : `<i>${esc(iniciales(j))}</i>`}${j.dorsal ? `<b class="av-dorsal">${esc(j.dorsal)}</b>` : ''}${les ? `<b class="av-lesion" title="Lesionado${les.tipo ? ': ' + esc(les.tipo) : ''}"><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M3.6 1h2.8v2.6H9v2.8H6.4V9H3.6V6.4H1V3.6h2.6z"/></svg></b>` : ''}</span>`;
};

// Reduce una imagen. Con `cuadrado`, recorta un cuadrado algo alto (donde suele estar la cara).
export async function reducirImagen(file, { lado = 192, cuadrado = true, calidad = 0.85, tipo = 'image/jpeg' } = {}) {
  const img = await createImageBitmap(file);
  const cv = document.createElement('canvas');
  const g = cv.getContext('2d');
  if (cuadrado) {
    const m = Math.min(img.width, img.height);
    cv.width = cv.height = lado;
    g.drawImage(img, (img.width - m) / 2, (img.height - m) * 0.3, m, m, 0, 0, lado, lado);
  } else {
    const f = Math.min(1, lado / Math.max(img.width, img.height));
    cv.width = Math.round(img.width * f);
    cv.height = Math.round(img.height * f);
    g.drawImage(img, 0, 0, cv.width, cv.height);
  }
  img.close?.();
  return cv.toDataURL(tipo, calidad);
}

// ---------------------------------------------------------------------------
// Fechas (siempre en hora local, como 'AAAA-MM-DD')
// ---------------------------------------------------------------------------
const dos = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
export const deIso = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const sumarDias = (s, n) => { const d = deIso(s); d.setDate(d.getDate() + n); return iso(d); };
export const lunesDe = (s) => { const d = deIso(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); };
export const hoy = () => iso(new Date());
export function semanaIso(s) {
  const d = deIso(s);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const ene4 = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d - ene4) / 864e5 - 3 + ((ene4.getDay() + 6) % 7)) / 7);
}
export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
export const fechaLarga = (s) => deIso(s).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
export const fechaCorta = (s) => deIso(s).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
// Año de nacimiento (o fecha completa de fichas antiguas): edad que cumple este año.
export const anioNac = (j) => parseInt(j?.anio) || (j?.nacimiento ? parseInt(j.nacimiento) : null) || null;
export function edad(nac) {
  if (!nac) return null;
  if (/^\d{4}$/.test(String(nac))) return new Date().getFullYear() - Number(nac);
  const n = deIso(nac), h = new Date();
  return h.getFullYear() - n.getFullYear() - (h < new Date(h.getFullYear(), n.getMonth(), n.getDate()) ? 1 : 0);
}
