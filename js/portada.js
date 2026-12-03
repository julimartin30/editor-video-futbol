// Portada: el logotipo sobre fondo hueso. Al deslizar se apartan las letras,
// la pizarra se acerca y sus fichas juegan la jugada dibujada (conducción,
// desmarque y pase), aparece el lema «ALL TOGETHER» y, al seguir, la portada
// queda atrás y aparece «Elige equipo».
const portada = document.getElementById('portada');
const svg = document.getElementById('pizarra-viva');
const NS = 'http://www.w3.org/2000/svg';

const lim = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const suave = (x) => x * x * (3 - 2 * x);
/** Avance 0..1 dentro del tramo [t0, t1] de la jugada, con aceleración suave. */
const tramo = (t, t0, t1) => suave(lim((t - t0) / (t1 - t0)));

// Trayectos de la jugada en coordenadas del logotipo (viewBox 0 0 100 130)
function trayecto(d) {
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', d);
  p.setAttribute('fill', 'none');
  p.setAttribute('stroke', 'none');
  svg.appendChild(p);
  return { p, L: p.getTotalLength() };
}
const punto = (tr, u) => tr.p.getPointAtLength(tr.L * u);

const pieza = (id) => svg.querySelector(`#${id}`);
const mover = (el, x, y) => el.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);

const jugada = [
  // El defensor central sale a presionar la conducción
  { el: pieza('pv-x2'), tr: trayecto('M50 68.5Q52 76 52 83'), t0: 0.08, t1: 0.42 },
  // Conducción por la flecha de abajo
  { el: pieza('pv-o1'), tr: trayecto('M31 106L37 101Q44 85 62 79'), t0: 0.0, t1: 0.42 },
  // El ala abre espacio hacia arriba
  { el: pieza('pv-o3'), tr: trayecto('M27 47Q21 38 25 29'), t0: 0.28, t1: 0.6 },
  // Desmarque por la flecha de arriba
  { el: pieza('pv-o2'), tr: trayecto('M74 71Q66 66 60 63Q53 51 39 47.5'), t0: 0.3, t1: 0.74 },
  // El otro defensor persigue el desmarque, tarde
  { el: pieza('pv-x1'), tr: trayecto('M65 51Q58 53 49 52'), t0: 0.42, t1: 0.86 },
];
const balon = pieza('pv-balon');
const pase = pieza('pv-pase');
const desdePase = { x: 65.4, y: 77 }, hastaPase = { x: 42.6, y: 50.4 };

// Las flechas dibujadas se «gastan» detrás del jugador que las recorre.
function flecha(id, previo, recorrido) {
  const linea = pieza(id), punta = pieza(`${id}-p`);
  const L = linea.getTotalLength();
  linea.style.strokeDasharray = `${L} ${L}`;
  // fracción del trayecto del jugador que va antes de empezar la flecha
  const antes = trayecto(previo).L / recorrido.L;
  return (u) => {
    const f = lim((u - antes) / (1 - antes));
    linea.style.strokeDashoffset = (-f * L).toFixed(2);
    linea.style.opacity = f > 0.995 ? '0' : '1'; // sin el remate redondo suelto al final
    punta.style.opacity = (1 - lim((f - 0.82) / 0.18)).toFixed(3);
  };
}
const T_PASE = [0.6, 0.82];

const gastarB = flecha('pv-fb', 'M31 106L37 101', jugada[1].tr);
const gastarA = flecha('pv-fa', 'M74 71Q66 66 60 63', jugada[3].tr);

function jugar(t) {
  for (const m of jugada) { const q = punto(m.tr, tramo(t, m.t0, m.t1)); mover(m.el, q.x, q.y); }
  gastarB(tramo(t, jugada[1].t0, jugada[1].t1));
  gastarA(tramo(t, jugada[3].t0, jugada[3].t1));
  const u = tramo(t, ...T_PASE);
  if (u <= 0) {
    // El balón va pegado al pie del que conduce
    const q = punto(jugada[1].tr, tramo(t, jugada[1].t0, jugada[1].t1));
    mover(balon, q.x + 3.4, q.y - 2.6 * (1 - tramo(t, 0.35, 0.42)) - 2 * tramo(t, 0.35, 0.42));
    pase.setAttribute('opacity', '0');
  } else {
    const x = desdePase.x + (hastaPase.x - desdePase.x) * u, y = desdePase.y + (hastaPase.y - desdePase.y) * u;
    mover(balon, x, y);
    pase.setAttribute('d', `M${desdePase.x} ${desdePase.y}L${x.toFixed(2)} ${y.toFixed(2)}`);
    pase.setAttribute('opacity', '1');
  }
}

const reducido = matchMedia('(prefers-reduced-motion: reduce)');
const TRAMOS = { fuera: [0.04, 0.3], acerca: [0.04, 0.36], sube: [0.24, 0.5], entra: [0.3, 0.5], sale: [0.7, 0.9], desv: [0.74, 0.98] };
let pendiente = false;
function pintar() {
  pendiente = false;
  if (!portada.offsetParent) return; // la pantalla de equipos no está visible
  if (reducido.matches) { for (const k in TRAMOS) portada.style.removeProperty(`--${k}`); return jugar(1); }
  const recorrido = portada.offsetHeight - innerHeight;
  const p = recorrido > 0 ? lim(-portada.getBoundingClientRect().top / recorrido) : 0;
  for (const [k, [a, b]] of Object.entries(TRAMOS)) portada.style.setProperty(`--${k}`, lim((p - a) / (b - a)).toFixed(4));
  // La jugada se juega mientras el lema está en pantalla
  jugar(lim((p - 0.3) / 0.42));
}
const pedir = () => { if (!pendiente) { pendiente = true; requestAnimationFrame(pintar); } };
addEventListener('scroll', pedir, { passive: true });
addEventListener('resize', pedir);
reducido.addEventListener?.('change', pedir);
// club.js muestra la pantalla de equipos después de cargar
new MutationObserver(pedir).observe(document.getElementById('equipos'), { attributes: true, attributeFilter: ['hidden'] });
pedir();
