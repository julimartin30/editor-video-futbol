// Divisores arrastrables: ancho del menú lateral y alto del panel de análisis.
// Los tamaños se recuerdan en este navegador.
const CLAVES = { lateral: 'ev-ancho-lateral', previo: 'ev-ancho-lateral-previo', panel: 'ev-alto-panel' };
const ANCHO_DEFECTO = 390;

const leer = (k) => { try { const v = parseFloat(localStorage.getItem(k)); return isFinite(v) ? v : null; } catch { return null; } };
const escribir = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, String(Math.round(v))); } catch {} };

function arrastrable(el, { mover, fin }) {
  el.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    document.body.classList.add('redimensionando', el.classList.contains('divisor-v') ? 'red-v' : 'red-h');
    const alMover = (ev) => mover(ev);
    const alSoltar = () => {
      el.removeEventListener('pointermove', alMover);
      el.removeEventListener('pointerup', alSoltar);
      el.removeEventListener('pointercancel', alSoltar);
      document.body.classList.remove('redimensionando', 'red-v', 'red-h');
      fin();
    };
    el.addEventListener('pointermove', alMover);
    el.addEventListener('pointerup', alSoltar);
    el.addEventListener('pointercancel', alSoltar);
  });
}

export function iniciarDivisores({ trabajo, escena, divV, divH, panel }) {
  const raiz = document.documentElement.style;

  // --- Ancho del menú lateral ---
  let ancho = leer(CLAVES.lateral);
  let anchoPrevio = ancho || leer(CLAVES.previo) || ANCHO_DEFECTO;
  const maxAncho = () => Math.max(260, trabajo.clientWidth - 360);
  const limitarAncho = (w) => (w < 140 ? 0 : Math.min(Math.max(w, 260), maxAncho()));
  const aplicarAncho = () => {
    if (ancho == null) raiz.removeProperty('--ancho-lateral');
    else raiz.setProperty('--ancho-lateral', ancho + 'px');
    trabajo.classList.toggle('lateral-oculto', ancho === 0);
    divV.setAttribute('aria-valuenow', String(ancho ?? ANCHO_DEFECTO));
  };
  const fijarAncho = (w) => {
    ancho = w == null ? null : limitarAncho(w);
    if (ancho) { anchoPrevio = ancho; escribir(CLAVES.previo, ancho); }
    aplicarAncho();
    escribir(CLAVES.lateral, ancho);
  };
  arrastrable(divV, {
    mover: (e) => { ancho = limitarAncho(trabajo.getBoundingClientRect().right - e.clientX - divV.offsetWidth / 2); aplicarAncho(); },
    fin: () => fijarAncho(ancho),
  });
  // Doble clic: oculta el menú para ver el vídeo lo más grande posible, o lo vuelve a mostrar.
  divV.addEventListener('dblclick', () => fijarAncho(ancho === 0 ? anchoPrevio : 0));
  divV.addEventListener('keydown', (e) => {
    const paso = e.shiftKey ? 80 : 20;
    const actual = ancho ?? $lateralAncho();
    if (e.key === 'ArrowLeft') { e.preventDefault(); fijarAncho(actual + paso); }
    if (e.key === 'ArrowRight') { e.preventDefault(); fijarAncho(actual - paso); }
    if (e.key === 'Enter') { e.preventDefault(); fijarAncho(ancho === 0 ? anchoPrevio : 0); }
  });
  const $lateralAncho = () => trabajo.querySelector('.lateral').getBoundingClientRect().width;

  // --- Alto del panel de análisis ---
  let alto = leer(CLAVES.panel);
  const maxAlto = () => Math.max(80, escena.clientHeight - 260);
  const limitarAlto = (h) => Math.min(Math.max(h, 44), maxAlto());
  const aplicarAlto = () => {
    if (alto == null) raiz.removeProperty('--alto-panel');
    else raiz.setProperty('--alto-panel', alto + 'px');
  };
  const fijarAlto = (h) => {
    alto = h == null ? null : limitarAlto(h);
    aplicarAlto();
    escribir(CLAVES.panel, alto);
  };
  arrastrable(divH, {
    mover: (e) => { alto = limitarAlto(panel.getBoundingClientRect().bottom - e.clientY - divH.offsetHeight / 2); aplicarAlto(); },
    fin: () => fijarAlto(alto),
  });
  // Doble clic: vuelve al tamaño automático (el justo para los botones).
  divH.addEventListener('dblclick', () => fijarAlto(null));
  divH.addEventListener('keydown', (e) => {
    const paso = e.shiftKey ? 80 : 20;
    const actual = alto ?? panel.getBoundingClientRect().height;
    if (e.key === 'ArrowUp') { e.preventDefault(); fijarAlto(actual + paso); }
    if (e.key === 'ArrowDown') { e.preventDefault(); fijarAlto(actual - paso); }
    if (e.key === 'Enter') { e.preventDefault(); fijarAlto(null); }
  });

  // Si la ventana se estrecha, los tamaños guardados se ajustan para que todo quepa.
  const reajustar = () => {
    if (!trabajo.clientWidth || !escena.clientHeight) return; // estudio oculto
    if (ancho) { ancho = limitarAncho(ancho); aplicarAncho(); }
    if (alto != null) { alto = limitarAlto(alto); aplicarAlto(); }
  };
  window.addEventListener('resize', reajustar);

  aplicarAncho();
  aplicarAlto();
  return { reajustar };
}
