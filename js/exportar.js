// Exporta uno o varios cortes a un archivo de vídeo, con los dibujos y pausas incrustados.
// Se graba en tiempo real con MediaRecorder: tarda lo mismo que dura el resultado.
import { dibujarFormas } from './dibujo.js?v=2026-12-03.10';
import { evento, fmt } from './util.js?v=2026-12-03.10';

const TIPOS = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

export function puedeExportar() {
  return typeof MediaRecorder !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream;
}

function elegirTipo() {
  return TIPOS.find((t) => MediaRecorder.isTypeSupported(t)) || '';
}

/** Anotaciones visibles en el instante t. */
export function formasVisibles(anots, t, congelada) {
  const out = [];
  for (const a of anots) {
    if (a === congelada || (t >= a.t - 0.03 && t <= a.t + (a.visible || 0))) out.push(...a.formas);
  }
  return out;
}

export function duracionTotal(clips) {
  return clips.reduce((s, c) => s + (c.fin - c.inicio) + c.anotaciones.reduce((x, a) => x + (a.pausa || 0), 0), 0);
}

/**
 * @param {object} o
 * @param {string} o.src           dirección del vídeo
 * @param {boolean} o.cors         cargar con crossOrigin
 * @param {Array} o.clips          cortes en orden
 * @param {(c)=>{nombre,color}} o.categoria
 * @param {boolean} o.rotulos      mostrar rótulo de categoría y minuto
 * @param {(fraccion, texto)=>void} o.alProgreso
 * @param {AbortSignal} o.senal
 * @returns {Promise<{blob: Blob, extension: string}>}
 */
export async function exportarVideo({ src, cors, clips, categoria, rotulos = true, alProgreso = () => {}, senal }) {
  const ve = document.createElement('video');
  ve.preload = 'auto';
  ve.playsInline = true;
  if (cors) ve.crossOrigin = 'anonymous';
  ve.src = src;
  await evento(ve, 'loadedmetadata', 20000);

  const escala = Math.min(1, 1080 / ve.videoHeight);
  const W = Math.round((ve.videoWidth * escala) / 2) * 2;
  const H = Math.round((ve.videoHeight * escala) / 2) * 2;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  const r = { x: 0, y: 0, w: W, h: H };

  const stream = cv.captureStream(30);
  let actx = null;
  try {
    actx = new AudioContext();
    const origen = actx.createMediaElementSource(ve);
    const destino = actx.createMediaStreamDestination();
    origen.connect(destino);
    destino.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    await actx.resume();
  } catch {
    ve.muted = true;
  }

  const tipo = elegirTipo();
  const rec = new MediaRecorder(stream, tipo ? { mimeType: tipo, videoBitsPerSecond: 8_000_000 } : undefined);
  const partes = [];
  rec.ondataavailable = (e) => e.data.size && partes.push(e.data);
  const parado = new Promise((ok) => (rec.onstop = ok));

  let formas = [];
  let rotulo = null;
  let pausaInfo = null;
  let pintando = true;
  const pintar = () => {
    if (!pintando) return;
    ctx.drawImage(ve, 0, 0, W, H);
    dibujarFormas(ctx, formas, r);
    if (rotulo) dibujarRotulo(ctx, rotulo, W, H);
    if (pausaInfo) {
      const f = Math.min(1, (performance.now() - pausaInfo.desde) / pausaInfo.ms);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(0, 0, W * f, Math.max(3, H / 240));
    }
    requestAnimationFrame(pintar);
  };

  const total = duracionTotal(clips) || 1;
  let hecho = 0;
  const reproducir = () => ve.play().catch(() => { ve.muted = true; return ve.play(); });

  try {
    for (let i = 0; i < clips.length; i++) {
      const c = clips[i];
      const k = categoria(c);
      rotulo = rotulos ? { texto: `${k.nombre} · ${fmt(c.marca ?? c.inicio, false)}`, color: k.color } : null;
      const anots = c.anotaciones.filter((a) => a.t >= c.inicio - 0.05 && a.t <= c.fin + 0.05).sort((a, b) => a.t - b.t);
      ve.currentTime = c.inicio;
      await evento(ve, 'seeked', 20000);
      if (i === 0) {
        rec.start(500);
        requestAnimationFrame(pintar);
      }
      await reproducir();
      await new Promise((ok, ko) => {
        const disparadas = new Set();
        let congelada = null;
        let pausas = 0;
        const paso = () => {
          if (senal?.aborted) return ko(new DOMException('Cancelado', 'AbortError'));
          const t = ve.currentTime;
          if (congelada) {
            if (performance.now() - pausaInfo.desde >= pausaInfo.ms) {
              pausas += congelada.pausa;
              congelada = null;
              pausaInfo = null;
              reproducir();
            }
          } else {
            const a = anots.find((x) => x.pausa > 0 && !disparadas.has(x.id) && t >= x.t);
            if (a) {
              disparadas.add(a.id);
              ve.pause();
              ve.currentTime = a.t;
              congelada = a;
              pausaInfo = { desde: performance.now(), ms: a.pausa * 1000 };
            } else if (t >= c.fin || ve.ended) {
              ve.pause();
              hecho += c.fin - c.inicio + pausas;
              return ok();
            }
          }
          formas = formasVisibles(anots, ve.currentTime, congelada);
          const enPausa = pausaInfo ? (performance.now() - pausaInfo.desde) / 1000 : 0;
          alProgreso(Math.min(1, (hecho + Math.max(0, t - c.inicio) + pausas + enPausa) / total), `Corte ${i + 1} de ${clips.length}`);
          setTimeout(paso, 20);
        };
        paso();
      });
    }
    await new Promise((ok) => setTimeout(ok, 300));
  } finally {
    pintando = false;
    ve.pause();
    if (rec.state !== 'inactive') rec.stop();
    await parado.catch(() => {});
    stream.getTracks().forEach((t) => t.stop());
    actx?.close().catch(() => {});
    ve.removeAttribute('src');
    ve.load();
  }
  const mime = rec.mimeType || tipo || 'video/webm';
  return { blob: new Blob(partes, { type: mime.split(';')[0] }), extension: mime.includes('mp4') ? 'mp4' : 'webm' };
}

function dibujarRotulo(ctx, { texto, color }, W, H) {
  const tam = Math.round(H / 26);
  ctx.save();
  ctx.font = `700 ${tam}px "Barlow Condensed", system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(texto).width;
  const x = Math.round(H / 30), y = H - Math.round(H / 30) - tam * 1.7;
  ctx.fillStyle = 'rgba(0,0,0,0.7)';
  ctx.fillRect(x, y, w + tam * 1.4, tam * 1.7);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, tam * 0.35, tam * 1.7);
  ctx.fillStyle = '#fff';
  ctx.fillText(texto, x + tam * 0.85, y + tam * 0.87);
  ctx.restore();
}
