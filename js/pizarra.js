// Pizarra de ejercicios: pista de fútbol sala en SVG con jugadores, balones,
// conos y flechas. Coordenadas en el sistema de la pista (viewBox 0 0 420 220,
// pista de juego de 400 × 200 = 40 × 20 m, a 10 unidades por metro).

export const COLORES_JUG = {
  azul: { color: '#4a90d9', nombre: 'Equipo azul' },
  naranja: { color: '#f08a3a', nombre: 'Equipo naranja' },
  verde: { color: '#1f9d55', nombre: 'Portero' },
  amarillo: { color: '#f2d02c', nombre: 'Comodín' },
};
const TINTA = '#1d2733';
export const COLORES_TRAZO = { rojo: '#e11d2e', negro: '#1d2733', blanco: '#ffffff' };
let nSvg = 0;

function pistaFondo() {
  return `
    <rect x="0" y="0" width="420" height="220" fill="#b3262e"/>
    <rect x="10" y="10" width="400" height="200" fill="#a9abae"/>
    <g fill="none" stroke="#fff" stroke-width="1.6">
      <rect x="10" y="10" width="400" height="200"/>
      <path d="M210 10v200"/>
      <circle cx="210" cy="110" r="30"/>
      <path d="M10 35A60 60 0 0 1 70 95L70 125A60 60 0 0 1 10 185"/>
      <path d="M410 35A60 60 0 0 0 350 95L350 125A60 60 0 0 0 410 185"/>
    </g>
    <g fill="#fff"><circle cx="210" cy="110" r="1.8"/><circle cx="70" cy="110" r="1.6"/><circle cx="110" cy="110" r="1.6"/><circle cx="350" cy="110" r="1.6"/><circle cx="310" cy="110" r="1.6"/></g>
    <g fill="#e6e6e6" stroke="#fff" stroke-width="1"><rect x="1.5" y="95" width="8.5" height="30"/><rect x="410" y="95" width="8.5" height="30"/></g>
    <g stroke="#9a9a9a" stroke-width=".6"><path d="M1.5 100h8.5M1.5 105h8.5M1.5 110h8.5M1.5 115h8.5M1.5 120h8.5M410 100h8.5M410 105h8.5M410 110h8.5M410 115h8.5M410 120h8.5M5 95v30M415 95v30"/></g>`;
}

function elementoSvg(e, i, id) {
  const d = `data-i="${i}"`;
  if (e.t === 'jug') {
    const c = COLORES_JUG[e.c]?.color || COLORES_JUG.azul.color;
    return `<g ${d} class="pz-el"><circle cx="${e.x}" cy="${e.y}" r="8.5" fill="${c}" stroke="${TINTA}" stroke-width="1.4"/>${e.n ? `<text x="${e.x}" y="${e.y + 3.6}" text-anchor="middle" font-size="10" font-weight="700" fill="${TINTA}" font-family="Barlow Condensed, Arial Narrow, sans-serif">${String(e.n).replace(/[<&]/g, '')}</text>` : ''}</g>`;
  }
  if (e.t === 'balon') {
    return `<g ${d} class="pz-el"><circle cx="${e.x}" cy="${e.y}" r="5.5" fill="#fff" stroke="${TINTA}" stroke-width="1"/><path d="M${e.x} ${e.y - 2.4}l2.3 1.7-.9 2.7h-2.8l-.9-2.7z" fill="${TINTA}"/></g>`;
  }
  if (e.t === 'cono') {
    return `<g ${d} class="pz-el"><path d="M${e.x} ${e.y - 7}L${e.x + 5.5} ${e.y + 5}H${e.x - 5.5}Z" fill="#f59e0b" stroke="${TINTA}" stroke-width="1"/></g>`;
  }
  if (e.t === 'trazo') {
    // Rotulador a mano alzada
    const pts = e.p || [];
    if (!pts.length) return '';
    const path = 'M' + pts.map(([x, y]) => `${x} ${y}`).join('L');
    const color = COLORES_TRAZO[e.c] || COLORES_TRAZO.rojo;
    return `<g ${d} class="pz-el"><path d="${path}" fill="none" stroke="transparent" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/><path d="${path}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></g>`;
  }
  if (e.t === 'flecha') {
    const dash = e.estilo === 'pase' ? ' stroke-dasharray="6 4"' : '';
    let path = `M${e.x1} ${e.y1}L${e.x2} ${e.y2}`;
    if (e.estilo === 'conduccion') {
      // Línea ondulada para la conducción
      const dx = e.x2 - e.x1, dy = e.y2 - e.y1, L = Math.hypot(dx, dy) || 1, n = Math.max(2, Math.round(L / 12));
      const ux = dx / L, uy = dy / L;
      path = `M${e.x1} ${e.y1}`;
      for (let k = 1; k <= n; k++) {
        const t = (k - 0.5) / n, s = k % 2 ? 4 : -4;
        path += `Q${e.x1 + dx * t - uy * s} ${e.y1 + dy * t + ux * s} ${e.x1 + (dx * k) / n} ${e.y1 + (dy * k) / n}`;
      }
    }
    return `<g ${d} class="pz-el"><path d="${path}" fill="none" stroke="transparent" stroke-width="10"/><path d="${path}" fill="none" stroke="${TINTA}" stroke-width="1.8"${dash} marker-end="url(#pz-p${id})"/></g>`;
  }
  return '';
}

/** SVG de la pista con el dibujo del ejercicio. */
export function svgPista(dibujo = [], { clase = '' } = {}) {
  const id = ++nSvg;
  return `<svg class="pista-ej ${clase}" viewBox="0 0 420 220" xmlns="http://www.w3.org/2000/svg">
    <defs><marker id="pz-p${id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${TINTA}"/></marker></defs>
    ${pistaFondo()}
    <g class="pz-capa">${dibujo.map((e, i) => elementoSvg(e, i, id)).join('')}</g>
  </svg>`;
}

export const HERRAMIENTAS = [
  ['mover', 'Mover', '<path d="M5 3l14 8-6 1.5L9.5 19z"/>'],
  ['jug:azul', 'Jugador azul', `<circle cx="12" cy="12" r="7" fill="${COLORES_JUG.azul.color}"/>`],
  ['jug:naranja', 'Jugador naranja', `<circle cx="12" cy="12" r="7" fill="${COLORES_JUG.naranja.color}"/>`],
  ['jug:verde', 'Portero', `<circle cx="12" cy="12" r="7" fill="${COLORES_JUG.verde.color}"/>`],
  ['jug:amarillo', 'Comodín', `<circle cx="12" cy="12" r="7" fill="${COLORES_JUG.amarillo.color}"/>`],
  ['balon', 'Balón', '<circle cx="12" cy="12" r="6.5" fill="#fff"/><path d="M12 9l2.6 1.9-1 3h-3.2l-1-3z" fill="#1d2733"/>'],
  ['cono', 'Cono', '<path d="M12 4l6 15H6z" fill="#f59e0b"/>'],
  ['flecha:mov', 'Movimiento (flecha continua)', '<path d="M4 18L18 6M11 6h7v7" fill="none"/>'],
  ['flecha:pase', 'Pase (flecha discontinua)', '<path d="M4 18L18 6" fill="none" stroke-dasharray="3 3"/><path d="M11 6h7v7" fill="none"/>'],
  ['flecha:conduccion', 'Conducción (flecha ondulada)', '<path d="M3 17q2-4 4-1t4-1 4-1 3-6" fill="none"/><path d="M14 7h5v5" fill="none"/>'],
  ['trazo:rojo', 'Rotulador rojo (dibujo a mano alzada)', `<path d="M3 21l2.5-.8L17 8.7 15.3 7 3.8 18.5z" fill="none"/><circle cx="18.5" cy="18.5" r="3.2" fill="${COLORES_TRAZO.rojo}"/>`],
  ['trazo:negro', 'Rotulador negro (dibujo a mano alzada)', `<path d="M3 21l2.5-.8L17 8.7 15.3 7 3.8 18.5z" fill="none"/><circle cx="18.5" cy="18.5" r="3.2" fill="${COLORES_TRAZO.negro}"/>`],
  ['borrar', 'Borrar elemento', '<path d="M6 6l12 12M18 6L6 18" fill="none"/>'],
];

/**
 * Editor de la pizarra dentro de `cont`. `dibujo` se modifica en el sitio; `alCambiar` avisa.
 * Opciones: `extra` (HTML que se añade al final de la barra) y `alPintar(svg)` (cada vez que se
 * redibuja, también mientras se arrastra: lo usa la grabación).
 */
export function editorPizarra(cont, dibujo, alCambiar = () => {}, { extra = '', alPintar = null } = {}) {
  let herr = 'jug:azul';
  const historial = [];
  let arrastre = null;

  cont.innerHTML = `
    <div class="pz-barra">${HERRAMIENTAS.map(([k, t, ic]) => `<button type="button" class="pz-h" data-h="${k}" title="${t}" aria-label="${t}"><svg viewBox="0 0 24 24">${ic}</svg></button>`).join('')}
      <span class="espacio"></span>
      <button type="button" class="pz-h" data-acc="deshacer" title="Deshacer" aria-label="Deshacer"><svg viewBox="0 0 24 24"><path d="M9 7L4 12l5 5M4 12h10a6 6 0 0 1 0 12" fill="none"/></svg></button>
      <button type="button" class="pz-h" data-acc="limpiar" title="Vaciar la pizarra" aria-label="Vaciar">🗑</button>
      ${extra}
    </div>
    <div class="pz-lienzo"></div>`;
  const lienzo = cont.querySelector('.pz-lienzo');

  const pintar = () => {
    lienzo.innerHTML = svgPista(dibujo, { clase: 'editable' });
    cont.querySelectorAll('[data-h]').forEach((b) => b.classList.toggle('on', b.dataset.h === herr));
    lienzo.dataset.herr = herr.split(':')[0];
    alPintar?.(lienzo.querySelector('svg'));
  };
  const guardarEstado = () => { historial.push(JSON.stringify(dibujo)); if (historial.length > 60) historial.shift(); };
  const cambiado = () => { pintar(); alCambiar(dibujo); };
  const punto = (ev) => {
    const svg = lienzo.querySelector('svg');
    const p = svg.createSVGPoint();
    p.x = ev.clientX; p.y = ev.clientY;
    const q = p.matrixTransform(svg.getScreenCTM().inverse());
    return { x: Math.round(Math.max(4, Math.min(416, q.x)) * 10) / 10, y: Math.round(Math.max(4, Math.min(216, q.y)) * 10) / 10 };
  };

  cont.querySelector('.pz-barra').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.h) { herr = b.dataset.h; return pintar(); }
    if (b.dataset.acc === 'deshacer' && historial.length) { dibujo.splice(0, dibujo.length, ...JSON.parse(historial.pop())); cambiado(); }
    if (b.dataset.acc === 'limpiar' && dibujo.length && confirm('¿Vaciar la pizarra?')) { guardarEstado(); dibujo.length = 0; cambiado(); }
  });

  lienzo.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const p = punto(e);
    const el = e.target.closest('.pz-el');
    const i = el ? +el.dataset.i : -1;
    if (herr === 'borrar') { if (i >= 0) { guardarEstado(); dibujo.splice(i, 1); cambiado(); } return; }
    if (herr === 'mover') {
      if (i < 0) return;
      guardarEstado();
      arrastre = { i, p0: p, orig: { ...dibujo[i] } };
    } else if (herr.startsWith('trazo')) {
      guardarEstado();
      dibujo.push({ t: 'trazo', c: herr.split(':')[1], p: [[p.x, p.y]] });
      arrastre = { trazo: dibujo.length - 1 };
    } else if (herr.startsWith('flecha')) {
      guardarEstado();
      dibujo.push({ t: 'flecha', estilo: herr.split(':')[1], x1: p.x, y1: p.y, x2: p.x, y2: p.y });
      arrastre = { nueva: dibujo.length - 1 };
    } else {
      guardarEstado();
      const [t, c] = herr.split(':');
      dibujo.push(t === 'jug' ? { t, c, x: p.x, y: p.y } : { t, x: p.x, y: p.y });
      return cambiado();
    }
    lienzo.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  lienzo.addEventListener('pointermove', (e) => {
    if (!arrastre) return;
    const p = punto(e);
    if (arrastre.trazo != null) {
      const pts = dibujo[arrastre.trazo].p, u = pts[pts.length - 1];
      if (Math.hypot(p.x - u[0], p.y - u[1]) < 1.5) return;
      pts.push([p.x, p.y]);
    } else if (arrastre.nueva != null) {
      Object.assign(dibujo[arrastre.nueva], { x2: p.x, y2: p.y });
    } else {
      const o = arrastre.orig, dx = p.x - arrastre.p0.x, dy = p.y - arrastre.p0.y;
      dibujo[arrastre.i] = o.t === 'trazo' ? { ...o, p: o.p.map(([x, y]) => [Math.round((x + dx) * 10) / 10, Math.round((y + dy) * 10) / 10]) } : o.t === 'flecha' ? { ...o, x1: o.x1 + dx, y1: o.y1 + dy, x2: o.x2 + dx, y2: o.y2 + dy } : { ...o, x: o.x + dx, y: o.y + dy };
    }
    pintar();
  });
  const soltar = () => {
    if (!arrastre) return;
    if (arrastre.trazo != null && dibujo[arrastre.trazo].p.length < 2) { dibujo.splice(arrastre.trazo, 1); historial.pop(); }
    if (arrastre.nueva != null) {
      const f = dibujo[arrastre.nueva];
      if (Math.hypot(f.x2 - f.x1, f.y2 - f.y1) < 8) { dibujo.splice(arrastre.nueva, 1); historial.pop(); }
    }
    arrastre = null;
    cambiado();
  };
  lienzo.addEventListener('pointerup', soltar);
  lienzo.addEventListener('pointercancel', soltar);
  pintar();
  return { pintar, lienzo };
}
