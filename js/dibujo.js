// Dibujos sobre el vídeo: pintado y editor.
// Las coordenadas se guardan normalizadas (0..1) respecto a la imagen del vídeo,
// así los dibujos encajan a cualquier tamaño de pantalla y en la exportación.
import { conAlfa } from './util.js?v=2026-12-03.16';

/** Rectángulo que ocupa la imagen dentro de un contenedor w×h (object-fit: contain). */
export function rectContenido(video, w, h) {
  const vw = video.videoWidth || 16;
  const vh = video.videoHeight || 9;
  const s = Math.min(w / vw, h / vh);
  return { x: (w - vw * s) / 2, y: (h - vh * s) / 2, w: vw * s, h: vh * s };
}

const capaFoco = document.createElement('canvas');
const medidasTexto = new WeakMap();

function cajaElipse(f, P) {
  const [a, b] = f.pts.map(P);
  return { cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2, rx: Math.max(1, Math.abs(b[0] - a[0]) / 2), ry: Math.max(1, Math.abs(b[1] - a[1]) / 2) };
}

/**
 * Pinta las formas en ctx dentro del rectángulo r (en las unidades actuales de ctx).
 * @param sel forma seleccionada (se marca con un recuadro)
 */
export function dibujarFormas(ctx, formas, r, sel = null) {
  if (!formas.length) return;
  const s = r.h / 720; // los grosores están pensados para un vídeo de 720 px de alto
  const P = (p) => [r.x + p[0] * r.w, r.y + p[1] * r.h];

  // 1) Focos: oscurecen todo menos la zona marcada.
  const focos = formas.filter((f) => f.tipo === 'foco');
  if (focos.length) {
    capaFoco.width = ctx.canvas.width;
    capaFoco.height = ctx.canvas.height;
    const c2 = capaFoco.getContext('2d');
    c2.setTransform(ctx.getTransform());
    c2.fillStyle = 'rgba(0,0,0,0.62)';
    c2.fillRect(r.x, r.y, r.w, r.h);
    c2.globalCompositeOperation = 'destination-out';
    for (const f of focos) {
      const e = cajaElipse(f, P);
      const g = c2.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0.8, 'rgba(0,0,0,1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c2.save();
      c2.translate(e.cx, e.cy);
      c2.scale(e.rx * 1.08, e.ry * 1.08);
      c2.fillStyle = g;
      c2.beginPath();
      c2.arc(0, 0, 1, 0, Math.PI * 2);
      c2.fill();
      c2.restore();
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(capaFoco, 0, 0);
    ctx.restore();
  }

  // 2) Resto de formas.
  for (const f of formas) {
    const lw = Math.max(1, (f.g || 5) * s);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = lw;
    ctx.strokeStyle = f.color;
    ctx.fillStyle = f.color;
    ctx.setLineDash(f.disc ? [lw * 2.4, lw * 2] : []);
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 5 * s;
    const pts = f.pts.map(P);

    switch (f.tipo) {
      case 'libre': {
        ctx.beginPath();
        pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
        ctx.stroke();
        break;
      }
      case 'linea':
      case 'flecha': {
        const [a, b] = pts;
        const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
        const cabeza = f.tipo === 'flecha' ? Math.max(lw * 3.4, 12 * s) : 0;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const corte = Math.min(cabeza * 0.75, len);
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0] - Math.cos(ang) * corte, b[1] - Math.sin(ang) * corte);
        ctx.stroke();
        if (cabeza) {
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(b[0], b[1]);
          ctx.lineTo(b[0] - cabeza * Math.cos(ang - 0.42), b[1] - cabeza * Math.sin(ang - 0.42));
          ctx.lineTo(b[0] - cabeza * Math.cos(ang + 0.42), b[1] - cabeza * Math.sin(ang + 0.42));
          ctx.closePath();
          ctx.fill();
        }
        break;
      }
      case 'circulo':
      case 'foco': {
        const e = cajaElipse(f, P);
        ctx.beginPath();
        ctx.ellipse(e.cx, e.cy, e.rx, e.ry, 0, 0, Math.PI * 2);
        if (f.tipo === 'circulo') {
          ctx.fillStyle = conAlfa(f.color, 0.22);
          ctx.fill();
        } else {
          ctx.lineWidth = Math.max(1, lw * 0.6);
        }
        ctx.stroke();
        break;
      }
      case 'rect': {
        const [a, b] = pts;
        ctx.beginPath();
        ctx.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
        ctx.fillStyle = conAlfa(f.color, 0.16);
        ctx.fill();
        ctx.stroke();
        break;
      }
      case 'zona': {
        ctx.beginPath();
        pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
        if (!f.abierta) {
          ctx.closePath();
          ctx.fillStyle = conAlfa(f.color, 0.3);
          ctx.fill();
        }
        ctx.stroke();
        break;
      }
      case 'texto': {
        const tam = Math.max(10, (f.tam || 30) * s);
        ctx.font = `700 ${tam}px "Barlow Condensed", system-ui, sans-serif`;
        ctx.textBaseline = 'top';
        const lineas = String(f.texto).split('\n');
        const ancho = Math.max(...lineas.map((l) => ctx.measureText(l).width));
        const pad = tam * 0.35;
        const alto = lineas.length * tam * 1.15;
        const [x, y] = pts[0];
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(0,0,0,0.66)';
        ctx.fillRect(x - pad, y - pad, ancho + pad * 2, alto + pad * 2);
        ctx.fillStyle = f.color;
        lineas.forEach((l, i) => ctx.fillText(l, x, y + i * tam * 1.15));
        medidasTexto.set(f, [(ancho + pad) / r.w, (alto + pad) / r.h]);
        break;
      }
    }
    ctx.restore();
  }

  if (sel && formas.includes(sel)) {
    const b = caja(sel);
    ctx.save();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(r.x + b[0] * r.w - 6, r.y + b[1] * r.h - 6, (b[2] - b[0]) * r.w + 12, (b[3] - b[1]) * r.h + 12);
    ctx.restore();
  }
}

/** Caja [x0, y0, x1, y1] normalizada de una forma. */
function caja(f) {
  if (f.tipo === 'texto') {
    const [w, h] = medidasTexto.get(f) || [0.1, 0.05];
    const [x, y] = f.pts[0];
    return [x, y, x + w, y + h];
  }
  const xs = f.pts.map((p) => p[0]);
  const ys = f.pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function distSegmento(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

export const HERRAMIENTAS = ['mover', 'libre', 'flecha', 'linea', 'circulo', 'foco', 'rect', 'zona', 'texto'];

export class EditorDibujo {
  /**
   * @param canvas lienzo donde se dibuja (recibe los eventos de puntero)
   * @param obtenerRect () => rect de la imagen en px CSS relativos al lienzo
   * @param pedirTexto async (valor) => texto | null
   */
  constructor(canvas, obtenerRect, pedirTexto) {
    this.c = canvas;
    this.rect = obtenerRect;
    this.pedirTexto = pedirTexto;
    this.activo = false;
    this.formas = [];
    this.herr = 'flecha';
    this.color = '#f2cc00';
    this.g = 5;
    this.disc = false;
    this.sel = null;
    this.enCurso = null;
    this.arrastre = null;
    this.hist = [];
    canvas.addEventListener('pointerdown', (e) => this.abajo(e));
    canvas.addEventListener('pointermove', (e) => this.mover(e));
    canvas.addEventListener('pointerup', (e) => this.arriba(e));
    canvas.addEventListener('dblclick', () => this.activo && this.cerrarZona());
  }

  activar(formas) {
    this.formas = formas;
    this.activo = true;
    this.hist = [];
    this.sel = null;
    this.enCurso = null;
    this.c.classList.add('dibujando');
  }

  desactivar() {
    this.activo = false;
    this.enCurso = null;
    this.sel = null;
    this.c.classList.remove('dibujando');
  }

  norm(e) {
    const b = this.c.getBoundingClientRect();
    const r = this.rect();
    return [(e.clientX - b.left - r.x) / r.w, (e.clientY - b.top - r.y) / r.h];
  }

  guardarHistoria() {
    this.hist.push(JSON.stringify(this.formas));
    if (this.hist.length > 60) this.hist.shift();
  }

  deshacer() {
    if (this.enCurso) { this.enCurso = null; return; }
    if (!this.hist.length) return;
    this.formas.splice(0, this.formas.length, ...JSON.parse(this.hist.pop()));
    this.sel = null;
  }

  borrarSeleccion() {
    if (!this.sel) return;
    this.guardarHistoria();
    this.formas.splice(this.formas.indexOf(this.sel), 1);
    this.sel = null;
  }

  vaciar() {
    if (!this.formas.length) return;
    this.guardarHistoria();
    this.formas.splice(0);
    this.sel = null;
  }

  /** Cambia una propiedad del estilo; si hay forma seleccionada, también a ella. */
  estilo(prop, valor) {
    this[prop] = valor;
    if (this.sel && prop in { color: 1, g: 1, disc: 1 }) {
      this.guardarHistoria();
      this.sel[prop] = valor;
      if (prop === 'g' && this.sel.tipo === 'texto') this.sel.tam = 14 + valor * 3.2;
    }
  }

  buscar(p) {
    const m = 0.018;
    for (let i = this.formas.length - 1; i >= 0; i--) {
      const f = this.formas[i];
      if (f.tipo === 'linea' || f.tipo === 'flecha') {
        if (distSegmento(p, f.pts[0], f.pts[1]) < m) return f;
        continue;
      }
      if (f.tipo === 'libre') {
        for (let j = 1; j < f.pts.length; j++) if (distSegmento(p, f.pts[j - 1], f.pts[j]) < m) return f;
        continue;
      }
      const [x0, y0, x1, y1] = caja(f);
      if (p[0] >= x0 - m && p[0] <= x1 + m && p[1] >= y0 - m && p[1] <= y1 + m) return f;
    }
    return null;
  }

  async abajo(e) {
    if (!this.activo || e.button > 0) return;
    e.preventDefault();
    const p = this.norm(e);
    const base = { color: this.color, g: this.g, disc: this.disc };

    if (this.herr === 'zona') {
      if (!this.enCurso) {
        this.enCurso = { tipo: 'zona', ...base, abierta: true, pts: [p, p.slice()] };
      } else {
        const pts = this.enCurso.pts;
        if (pts.length > 3 && Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) < 0.025) this.cerrarZona();
        else { pts[pts.length - 1] = p; pts.push(p.slice()); }
      }
      return;
    }
    if (this.herr === 'texto') {
      const t = await this.pedirTexto('');
      if (t && t.trim()) {
        this.guardarHistoria();
        this.formas.push({ tipo: 'texto', ...base, tam: 14 + this.g * 3.2, texto: t.trim(), pts: [p] });
      }
      return;
    }
    this.c.setPointerCapture(e.pointerId);
    if (this.herr === 'mover') {
      this.sel = this.buscar(p);
      if (this.sel) {
        this.guardarHistoria();
        this.arrastre = p;
      }
      return;
    }
    this.sel = null;
    this.enCurso = { tipo: this.herr, ...base, pts: this.herr === 'libre' ? [p] : [p, p.slice()] };
  }

  mover(e) {
    if (!this.activo) return;
    const p = this.norm(e);
    if (this.arrastre && this.sel) {
      const dx = p[0] - this.arrastre[0], dy = p[1] - this.arrastre[1];
      this.sel.pts = this.sel.pts.map((q) => [q[0] + dx, q[1] + dy]);
      this.arrastre = p;
      return;
    }
    const f = this.enCurso;
    if (!f) return;
    if (f.tipo === 'zona') f.pts[f.pts.length - 1] = p;
    else if (f.tipo === 'libre') {
      const u = f.pts[f.pts.length - 1];
      if (Math.hypot(p[0] - u[0], p[1] - u[1]) > 0.002) f.pts.push(p);
    } else f.pts[1] = p;
  }

  arriba() {
    if (!this.activo) return;
    if (this.arrastre) { this.arrastre = null; return; }
    const f = this.enCurso;
    if (!f || f.tipo === 'zona') return;
    this.enCurso = null;
    const [a, b] = [f.pts[0], f.pts[f.pts.length - 1]];
    const pequeno = Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.012;
    if (f.tipo === 'libre' && f.pts.length < 2) return;
    if ((f.tipo === 'linea' || f.tipo === 'flecha') && pequeno) return;
    if ((f.tipo === 'circulo' || f.tipo === 'foco' || f.tipo === 'rect') && pequeno) {
      // Un clic sin arrastrar: tamaño estándar para marcar a un jugador.
      const ancho = f.tipo === 'foco' ? 0.06 : 0.04;
      f.pts = [[a[0] - ancho, a[1] - ancho * 0.75], [a[0] + ancho, a[1] + ancho * 0.75]];
    }
    this.guardarHistoria();
    this.formas.push(f);
  }

  cerrarZona() {
    const f = this.enCurso;
    if (!f || f.tipo !== 'zona') return;
    this.enCurso = null;
    f.pts.pop();
    if (f.pts.length < 3) return;
    delete f.abierta;
    this.guardarHistoria();
    this.formas.push(f);
  }

  cancelarEnCurso() {
    if (this.enCurso) { this.enCurso = null; return true; }
    if (this.sel) { this.sel = null; return true; }
    return false;
  }

  pintar(ctx, r) {
    dibujarFormas(ctx, this.enCurso ? [...this.formas, this.enCurso] : this.formas, r, this.sel);
  }
}
