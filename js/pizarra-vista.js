// Pestaña «Pizarra»: pizarra táctica a pantalla completa que se puede grabar.
// La grabación es de la propia pizarra (no de toda la pantalla): cada vez que se
// redibuja, el SVG se pasa a un <canvas> y su vídeo se graba con MediaRecorder,
// con la voz del micrófono si se activa. Así funciona igual en ordenador, tablet
// y móvil. Los clips se guardan en el dispositivo (como los vídeos de los análisis).
import { editorPizarra } from './pizarra.js?v=2026-12-04.17';
import { almacen } from './almacen.js?v=2026-12-04.17';
import { esc, uid } from './util.js?v=2026-12-04.17';
import { abrirModal, cerrarModal, aviso } from './ui.js?v=2026-12-04.17';

const ANCHO = 1680, ALTO = 880; // 4 px por unidad de la pista (420 × 220)
const claveDibujo = (eqId) => `pizarra:${eqId}`;
const claveClips = (eqId) => `pizarraClips:${eqId}`;
const claveVideo = (id) => `pizarra:${id}`;

let actual = null; // { eq, cont, dibujo, rec, mic }

const formatoGrabacion = () => {
  if (typeof MediaRecorder === 'undefined') return null;
  const ops = [['video/mp4;codecs=avc1', 'mp4'], ['video/mp4', 'mp4'], ['video/webm;codecs=vp9', 'webm'], ['video/webm;codecs=vp8', 'webm'], ['video/webm', 'webm']];
  return ops.find(([m]) => MediaRecorder.isTypeSupported?.(m)) || null;
};
const duracion = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const fechaClip = (t) => new Date(t).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function htmlPizarraVista() {
  return `
    <header class="vista-cab pzv-cab">
      <h1>Pizarra</h1>
      <span class="espacio"></span>
      <span class="muted pzv-ayuda">Coloca jugadores, balón y flechas, o dibuja con el rotulador. Pulsa «Grabar» para hacer un vídeo de la explicación.</span>
    </header>
    <div class="pizarra pzv" id="pzv"></div>
    <section class="pzv-clips">
      <h4 class="sec-t">Clips grabados <span class="cuenta" id="pzv-n"></span></h4>
      <div id="pzv-lista"></div>
      <p class="muted pzv-nota">Los clips se guardan en este dispositivo. Descárgalos o compártelos para tenerlos en otro sitio.</p>
    </section>`;
}

const extraBarra = () => `
  <span class="pzv-sep"></span>
  <button type="button" class="pz-h pzv-mic" data-pzv="mic" aria-pressed="false" title="Grabar también la voz (micrófono)"><svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3" fill="none"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" fill="none"/></svg></button>
  <button type="button" class="pz-h pzv-rec" data-pzv="grabar" title="Grabar la pizarra"><i></i><span>Grabar</span></button>
  <button type="button" class="pz-h" data-pzv="foto" title="Descargar una imagen de la pizarra"><svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="13" rx="2" fill="none"/><circle cx="12" cy="12.5" r="3.5" fill="none"/><path d="M8 6l1.5-2h5L16 6" fill="none"/></svg></button>
  <button type="button" class="pz-h" data-pzv="completa" title="Pantalla completa"><svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none"/></svg></button>`;

/** Monta la pizarra en la vista (después de pintar htmlPizarraVista). */
export async function montarPizarra(raiz, eq) {
  pararPizarra();
  const dibujo = (await almacen.leerAjuste(claveDibujo(eq.id)).catch(() => null)) || [];
  const cont = raiz.querySelector('#pzv');
  if (!cont) return;
  const st = { eq, raiz, cont, dibujo, rec: null, mic: false, svg: null };
  actual = st;
  editorPizarra(cont, dibujo, () => { almacen.guardarAjuste(claveDibujo(eq.id), JSON.parse(JSON.stringify(dibujo))).catch(() => {}); }, {
    extra: extraBarra(),
    alPintar: (svg) => { st.svg = svg; if (st.rec) fotograma(st.rec, svg); },
  });
  cont.querySelector('.pz-barra').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pzv]');
    if (!b) return;
    const a = b.dataset.pzv;
    if (a === 'mic') { st.mic = !st.mic; b.setAttribute('aria-pressed', st.mic); b.classList.toggle('on', st.mic); }
    if (a === 'grabar') return st.rec ? detener(st) : grabar(st);
    if (a === 'completa') return pantallaCompleta(st);
    if (a === 'foto') return descargarImagen(st);
  });
  raiz.querySelector('#pzv-lista').addEventListener('click', (e) => accionClip(st, e));
  raiz.querySelector('#pzv-lista').addEventListener('change', (e) => renombrar(st, e.target));
  pintarClips(st);
}

/** Al salir de la pestaña: si se está grabando, se termina y se guarda el clip. */
export function pararPizarra() {
  if (actual?.rec) detener(actual, { sinVista: true });
  if (document.fullscreenElement && actual?.cont.contains(document.fullscreenElement)) document.exitFullscreen?.().catch(() => {});
  document.body.classList.remove('pzv-completa-on');
  actual = null;
}

// ---------------------------------------------------------------------------
// Pantalla completa (API del navegador si existe; si no, la pizarra ocupa la ventana)
// ---------------------------------------------------------------------------
function pantallaCompleta(st) {
  const on = !st.cont.classList.contains('pzv-completa');
  if (on) {
    st.cont.classList.add('pzv-completa'); document.body.classList.add('pzv-completa-on');
    st.cont.requestFullscreen?.().catch(() => {});
    const salir = () => {
      if (document.fullscreenElement) return;
      st.cont.classList.remove('pzv-completa'); document.body.classList.remove('pzv-completa-on');
      document.removeEventListener('fullscreenchange', salir);
    };
    document.addEventListener('fullscreenchange', salir);
    const esc = (e) => { if (e.key === 'Escape' && !document.fullscreenElement) { pantallaCompleta(st); } };
    st.salirTecla = esc; document.addEventListener('keydown', esc);
  } else {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    st.cont.classList.remove('pzv-completa'); document.body.classList.remove('pzv-completa-on');
    if (st.salirTecla) document.removeEventListener('keydown', st.salirTecla);
  }
  st.cont.querySelector('[data-pzv=completa]').classList.toggle('on', on);
}

// ---------------------------------------------------------------------------
// Grabación
// ---------------------------------------------------------------------------
function fotograma(rec, svg) {
  if (!svg) return;
  const n = ++rec.pedido;
  const xml = new XMLSerializer().serializeToString(svg);
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }));
  const im = new Image();
  im.onload = () => { URL.revokeObjectURL(url); if (n >= rec.listo) { rec.listo = n; rec.img = im; } };
  im.onerror = () => URL.revokeObjectURL(url);
  im.src = url;
}

async function grabar(st) {
  const fmt = formatoGrabacion();
  const canvas = document.createElement('canvas');
  if (!fmt || !canvas.captureStream) return aviso('Este navegador no permite grabar vídeo. Prueba con Chrome, Edge o Safari actualizados.', '#c00000');
  canvas.width = ANCHO; canvas.height = ALTO;
  const ctx = canvas.getContext('2d');
  const stream = canvas.captureStream(30);
  let audio = null;
  if (st.mic) {
    try { audio = await navigator.mediaDevices.getUserMedia({ audio: true }); audio.getAudioTracks().forEach((t) => stream.addTrack(t)); } catch { aviso('Sin acceso al micrófono: se graba sin voz', '#c00000'); }
  }
  const rec = { fmt, canvas, stream, audio, trozos: [], pedido: 0, listo: 0, img: null, t0: Date.now() };
  // Se dibuja el último fotograma 30 veces por segundo para que el vídeo avance aunque la pizarra no cambie
  rec.bucle = setInterval(() => { if (rec.img) { ctx.drawImage(rec.img, 0, 0, ANCHO, ALTO); } }, 1000 / 30);
  try { rec.mr = new MediaRecorder(stream, { mimeType: fmt[0], videoBitsPerSecond: 5e6 }); } catch { rec.mr = new MediaRecorder(stream); }
  rec.mr.ondataavailable = (e) => { if (e.data?.size) rec.trozos.push(e.data); };
  st.rec = rec;
  fotograma(rec, st.svg);
  rec.mr.start(1000);
  const b = st.cont.querySelector('[data-pzv=grabar]');
  b.classList.add('grabando'); b.title = 'Detener la grabación';
  const reloj = () => { b.querySelector('span').textContent = duracion((Date.now() - rec.t0) / 1000); };
  reloj(); rec.reloj = setInterval(reloj, 500);
}

function detener(st, { sinVista = false } = {}) {
  const rec = st.rec;
  if (!rec) return;
  st.rec = null;
  clearInterval(rec.reloj);
  const b = st.cont.querySelector('[data-pzv=grabar]');
  if (b) { b.classList.remove('grabando'); b.title = 'Grabar la pizarra'; b.querySelector('span').textContent = 'Grabar'; }
  const seg = (Date.now() - rec.t0) / 1000;
  rec.mr.onstop = async () => {
    clearInterval(rec.bucle);
    rec.stream.getTracks().forEach((t) => t.stop());
    rec.audio?.getTracks().forEach((t) => t.stop());
    const tipo = (rec.mr.mimeType || rec.fmt[0]).split(';')[0];
    const blob = new Blob(rec.trozos, { type: tipo });
    if (!blob.size) return aviso('La grabación ha salido vacía', '#c00000');
    // Miniatura con el estado final de la pizarra
    const mini = document.createElement('canvas'); mini.width = 240; mini.height = 126;
    if (rec.img) mini.getContext('2d').drawImage(rec.img, 0, 0, 240, 126);
    const clip = { id: uid(), nombre: `Pizarra ${fechaClip(Date.now())}`, fecha: Date.now(), dur: Math.round(seg), tipo, ext: tipo.includes('mp4') ? 'mp4' : 'webm', tam: blob.size, mini: mini.toDataURL('image/jpeg', 0.7) };
    try {
      await almacen.guardarVideo(claveVideo(clip.id), blob);
      const l = (await almacen.leerAjuste(claveClips(st.eq.id)).catch(() => null)) || [];
      l.unshift(clip);
      await almacen.guardarAjuste(claveClips(st.eq.id), l);
    } catch (err) {
      console.warn(err);
      aviso('No se ha podido guardar el clip en el dispositivo; descárgalo ahora', '#c00000');
      return verClip(st, clip, blob);
    }
    if (sinVista) return aviso('Clip de la pizarra guardado');
    if (st.cont.classList.contains('pzv-completa')) pantallaCompleta(st);
    await pintarClips(st);
    verClip(st, clip, blob, true);
  };
  rec.mr.stop();
}

// ---------------------------------------------------------------------------
// Clips guardados
// ---------------------------------------------------------------------------
const listaClips = async (st) => (await almacen.leerAjuste(claveClips(st.eq.id)).catch(() => null)) || [];
const tam = (b) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);

async function pintarClips(st) {
  const l = await listaClips(st);
  const cont = st.raiz.querySelector('#pzv-lista');
  if (!cont) return;
  st.raiz.querySelector('#pzv-n').textContent = l.length || '';
  cont.innerHTML = l.length ? `<ul class="pzv-lista">${l.map((c) => `<li data-clip="${c.id}">
      <button type="button" class="pzv-mini" data-c="ver" title="Ver el clip"><img src="${c.mini}" alt=""><b>${duracion(c.dur)}</b></button>
      <div class="pzv-datos"><input value="${esc(c.nombre)}" data-c="nombre" maxlength="80" aria-label="Nombre del clip"><small>${fechaClip(c.fecha)} · ${tam(c.tam)} · ${c.ext.toUpperCase()}</small></div>
      <div class="pzv-acc">
        <button type="button" class="btn peq" data-c="ver">▶ Ver</button>
        <button type="button" class="btn peq" data-c="bajar">Descargar</button>
        ${navigator.share ? '<button type="button" class="btn peq" data-c="compartir">Compartir</button>' : ''}
        <button type="button" class="btn peq peligro" data-c="borrar" title="Borrar el clip" aria-label="Borrar el clip">✕</button>
      </div></li>`).join('')}</ul>`
    : '<div class="vacio peq">Aún no hay clips. Pulsa «Grabar» en la barra de la pizarra.</div>';
}

async function renombrar(st, inp) {
  if (inp.dataset.c !== 'nombre') return;
  const id = inp.closest('[data-clip]').dataset.clip;
  const l = await listaClips(st);
  const c = l.find((x) => x.id === id);
  if (!c) return;
  c.nombre = inp.value.trim() || c.nombre;
  await almacen.guardarAjuste(claveClips(st.eq.id), l);
}

const nombreArchivo = (c) => `${c.nombre.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'pizarra'}.${c.ext}`;
function descargar(blob, nombre) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nombre;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function compartir(blob, c) {
  const f = new File([blob], nombreArchivo(c), { type: c.tipo });
  if (navigator.canShare?.({ files: [f] })) return navigator.share({ files: [f], title: c.nombre }).catch(() => {});
  aviso('Este dispositivo no permite compartir vídeos: descárgalo', '#c00000');
}

async function accionClip(st, e) {
  const b = e.target.closest('button[data-c]');
  if (!b) return;
  const id = b.closest('[data-clip]').dataset.clip;
  const l = await listaClips(st);
  const c = l.find((x) => x.id === id);
  if (!c) return;
  if (b.dataset.c === 'borrar') {
    if (!confirm(`¿Borrar el clip «${c.nombre}»?`)) return;
    await almacen.borrarVideo(claveVideo(id)).catch(() => {});
    await almacen.guardarAjuste(claveClips(st.eq.id), l.filter((x) => x.id !== id));
    return pintarClips(st);
  }
  const blob = await almacen.leerVideo(claveVideo(id)).catch(() => null);
  if (!blob) return aviso('El vídeo de este clip ya no está en el dispositivo', '#c00000');
  if (b.dataset.c === 'ver') return verClip(st, c, blob);
  if (b.dataset.c === 'bajar') return descargar(blob, nombreArchivo(c));
  if (b.dataset.c === 'compartir') return compartir(blob, c);
}

function verClip(st, c, blob, recien = false) {
  const url = URL.createObjectURL(blob);
  const caja = abrirModal(`<div class="pzv-ver">
      <div class="hoja-acc"><h3 class="conv-t">${recien ? 'Clip guardado' : esc(c.nombre)}</h3><span class="espacio"></span>
        <button type="button" class="btn" data-v="bajar">Descargar</button>
        ${navigator.share ? '<button type="button" class="btn" data-v="compartir">Compartir</button>' : ''}
        <button type="button" class="btn prim" data-v="x">Cerrar</button></div>
      <video controls playsinline src="${url}"></video>
      ${recien ? '<p class="muted">Se ha guardado en «Clips grabados», debajo de la pizarra. Puedes cambiarle el nombre allí.</p>' : ''}
    </div>`);
  caja.classList.add('muy-ancha');
  const v = caja.querySelector('video');
  // Los vídeos de MediaRecorder (webm) no traen la duración: se calcula yendo al final
  v.addEventListener('loadedmetadata', () => {
    if (v.duration === Infinity) { v.currentTime = 1e7; v.addEventListener('timeupdate', function f() { v.removeEventListener('timeupdate', f); v.currentTime = 0; }); }
  });
  caja.addEventListener('click', (e) => {
    const a = e.target.closest('[data-v]')?.dataset.v;
    if (a === 'x') cerrarModal();
    if (a === 'bajar') descargar(blob, nombreArchivo(c));
    if (a === 'compartir') compartir(blob, c);
  });
  const obs = new MutationObserver(() => { if (!document.contains(v)) { URL.revokeObjectURL(url); obs.disconnect(); } });
  obs.observe(document.body, { childList: true, subtree: true });
}

// Imagen PNG de la pizarra tal como está
function descargarImagen(st) {
  if (!st.svg) return;
  const xml = new XMLSerializer().serializeToString(st.svg);
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }));
  const im = new Image();
  im.onload = () => {
    const c = document.createElement('canvas'); c.width = ANCHO; c.height = ALTO;
    c.getContext('2d').drawImage(im, 0, 0, ANCHO, ALTO);
    URL.revokeObjectURL(url);
    c.toBlob((b) => descargar(b, `Pizarra ${fechaClip(Date.now()).replace(/[/:]/g, '-')}.png`), 'image/png');
  };
  im.src = url;
}
