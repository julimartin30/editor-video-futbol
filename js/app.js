import { almacen } from './almacen.js';
import { dibujarFormas, EditorDibujo, rectContenido } from './dibujo.js';
import { exportarVideo, puedeExportar, formasVisibles, duracionTotal } from './exportar.js';
import { iniciarDivisores } from './divisores.js';
import { $, $$, esc, uid, r2, fmt, leerTiempo, evento, descargar, nombreArchivo } from './util.js';

// ---------------------------------------------------------------------------
// Panel por defecto: [nombre, color, tecla, grupo, segundos antes, segundos después, modo]
// ---------------------------------------------------------------------------
const PANEL_DEFECTO = [
  ['Ataque 3-1', '#3b82f6', '1', 'Ataque', 10, 4],
  ['Ataque 4-0', '#06b6d4', '2', 'Ataque', 10, 4],
  ['ABP', '#a855f7', '3', 'Ataque', 4, 8],
  ['Defensa Posicional', '#ef4444', '4', 'Defensa', 10, 4],
  ['Defensa de ABP', '#d946ef', '5', 'Defensa', 4, 8],
  ['5x4', '#22c55e', '6', 'Situaciones especiales', 10, 5],
  ['4x5', '#f97316', '7', 'Situaciones especiales', 10, 5],
  ['Incorporaciones de portero', '#f2cc00', '8', 'Situaciones especiales', 8, 6],
];
const VERSION_PANEL = 2;

const panelPorDefecto = () =>
  PANEL_DEFECTO.map(([nombre, color, tecla, grupo, antes, despues, modo]) => ({
    id: uid(), nombre, color, tecla, grupo, antes, despues, modo: modo || 'rapido',
  }));

const TECLAS_RESERVADAS = new Set([' ', ',', '.', 'm', 'escape', 'enter']);
const PASO_FOTOGRAMA = 1 / 25;

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------
const v = $('#video');
const vm = document.createElement('video'); // vídeo oculto para miniaturas
vm.muted = true;
vm.preload = 'auto';
const capa = $('#capa');
const ctx = capa.getContext('2d');
const sinVideo = $('#sin-video');
const lateral = $('#lateral');

let P = null; // análisis abierto
let fuente = null; // { url, local }
let sinCors = false; // vídeo por URL sin permiso para leer la imagen (no hay miniaturas ni exportación)
let pestana = 'cortes';
let plantilla = []; // jugadores del equipo (común a todos los análisis)
let jugAbierto = false;
let clipAbierto = null;
const filtros = { cat: '', orden: 'cat', texto: '', jug: '' };
let seleccion = new Set();
const pendientes = new Map(); // id de categoría → segundo de inicio (modo inicio/fin)
const rep = { modo: 'libre', clip: null, lista: null, i: 0, bucle: false };
let disparadas = new Set();
let congelado = null; // { a: anotación, hasta: ms }
let ultimoT = 0;
let seekInterno = false;
let dib = null; // dibujo en edición { clip, anot, t }

const editor = new EditorDibujo(capa, () => rectContenido(v, capa.clientWidth, capa.clientHeight), (valor) =>
  pedirTexto('Texto sobre la imagen', valor, { multilinea: true, aceptar: 'Añadir' }),
);

const cat = (id) => P.panel.find((c) => c.id === id) || { id, nombre: '(sin categoría)', color: '#777' };
const videoListo = () => !!fuente && v.readyState >= 1 && isFinite(v.duration);
const clipsDeLista = (l) => l.clips.map((id) => P.clips.find((c) => c.id === id)).filter(Boolean);

// ---------------------------------------------------------------------------
// Avisos, modales
// ---------------------------------------------------------------------------
let tToast;
function toast(txt, color) {
  const t = $('#toast');
  t.textContent = txt;
  t.style.setProperty('--c', color || 'var(--acento)');
  t.hidden = false;
  t.classList.remove('sale');
  void t.offsetWidth;
  t.classList.add('entra');
  clearTimeout(tToast);
  tToast = setTimeout(() => (t.hidden = true), 2200);
}

const modal = $('#modal');
function abrirModal(html) {
  $('#modal-caja').innerHTML = html;
  modal.hidden = false;
  const f = $('#modal-caja').querySelector('[autofocus], input, textarea, select, button.prim');
  f?.focus();
  return $('#modal-caja');
}
function cerrarModal() {
  modal.hidden = true;
  $('#modal-caja').innerHTML = '';
  modal.onCerrar?.();
  modal.onCerrar = null;
}
modal.addEventListener('pointerdown', (e) => { if (e.target === modal && !modal.dataset.fijo) cerrarModal(); });

function pedirTexto(titulo, valor = '', { multilinea = false, aceptar = 'Aceptar', ayuda = '' } = {}) {
  return new Promise((ok) => {
    const caja = abrirModal(`
      <form class="form-modal">
        <h3>${esc(titulo)}</h3>
        ${ayuda ? `<p class="muted">${esc(ayuda)}</p>` : ''}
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

// ---------------------------------------------------------------------------
// Guardado
// ---------------------------------------------------------------------------
let tGuardar;
function guardar(inmediato = false) {
  if (!P) return;
  P.modificado = Date.now();
  clearTimeout(tGuardar);
  const p = P;
  const hacer = () => almacen.guardar(p).catch((e) => toast('No se pudo guardar: ' + e.message, '#ef4444'));
  if (inmediato) hacer();
  else tGuardar = setTimeout(hacer, 350);
}
document.addEventListener('visibilitychange', () => { if (document.hidden && P) guardar(true); });

function normalizar(p) {
  p.panel ||= panelPorDefecto();
  // Análisis vacíos creados con el panel antiguo: pasan al panel nuevo.
  if (!p.clips?.length && p.panel.length === 16 && p.panel[0]?.nombre === 'Gol a favor') p.panel = panelPorDefecto();
  p.clips ||= [];
  migrarPanel(p);
  p.listas ||= [];
  for (const c of p.clips) { c.anotaciones ||= []; c.nota ||= ''; c.nombre ||= ''; c.jugadores ||= []; }
  for (const k of p.panel) { k.modo ||= 'rapido'; k.grupo ||= 'Acciones'; }
  return p;
}

// Panel de la versión 1 (8 botones en un solo grupo «Acciones») → grupos Ataque / Defensa / Situaciones especiales.
function migrarPanel(p) {
  if ((p.panelVersion || 1) >= VERSION_PANEL) return;
  p.panelVersion = VERSION_PANEL;
  const v1 = ['Ataque 3-1', 'Ataque 4-0', 'Defensa Posicional', 'ABP', 'Defensa de ABP', '5x4', '4x5', 'Situaciones Especiales'];
  const deV1 = (k) => k.grupo === 'Acciones' && v1.includes(k.nombre);
  if (!p.panel.some(deV1)) return;
  const nuevo = Object.fromEntries(PANEL_DEFECTO.map(([n, , , g]) => [n, g]));
  const teclasV1 = p.panel.filter(deV1).every((k) => k.tecla === String(v1.indexOf(k.nombre) + 1));
  for (const k of p.panel) if (deV1(k) && nuevo[k.nombre]) k.grupo = nuevo[k.nombre];
  const se = p.panel.find((k) => deV1(k) && k.nombre === 'Situaciones Especiales');
  if (se) {
    // Sin cortes se convierte en el botón nuevo; con cortes se conserva y se añade el nuevo.
    if (!p.clips.some((c) => c.cat === se.id)) se.nombre = 'Incorporaciones de portero';
    se.grupo = 'Situaciones especiales';
  }
  if (!p.panel.some((k) => k.nombre === 'Incorporaciones de portero')) {
    p.panel.push({ id: uid(), nombre: 'Incorporaciones de portero', color: '#facc15', tecla: '', grupo: 'Situaciones especiales', antes: 8, despues: 6, modo: 'rapido' });
  }
  const orden = ['Ataque', 'Defensa', 'Situaciones especiales'];
  const pos = (k) => { const i = orden.indexOf(k.grupo); return i < 0 ? orden.length : i; };
  p.panel = p.panel.map((k, i) => [k, i]).sort((a, b) => pos(a[0]) - pos(b[0]) || a[1] - b[1]).map(([k]) => k);
  if (teclasV1) {
    const usadas = new Set(p.panel.filter((k) => !v1.includes(k.nombre) && k.nombre !== 'Incorporaciones de portero').map((k) => k.tecla));
    let n = 1;
    for (const k of p.panel) {
      if (!v1.includes(k.nombre) && k.nombre !== 'Incorporaciones de portero') continue;
      while (usadas.has(String(n)) && n < 10) n++;
      k.tecla = n < 10 ? String(n++) : '';
    }
  }
}

// ---------------------------------------------------------------------------
// Pantalla de inicio
// ---------------------------------------------------------------------------
async function pintarInicio() {
  const ps = (await almacen.lista()).sort((a, b) => b.modificado - a.modificado);
  $('#lista-proyectos').innerHTML = ps.length
    ? ps.map((p) => {
        const mini = p.clips.find((c) => c.miniatura)?.miniatura;
        return `<article class="proyecto" data-id="${p.id}">
          <span class="pr-mini" ${mini ? `style="background-image:url(${mini})"` : ''}></span>
          <div class="pr-info"><b>${esc(p.nombre)}</b>
          <small class="pr-meta"><span>${esc(p.video?.nombre || 'Sin vídeo')}</span>${p.video?.duracion ? `<span>${fmt(p.video.duracion, false)}</span>` : ''}</small>
          <small class="pr-meta"><span>${p.clips.length} ${p.clips.length === 1 ? 'corte' : 'cortes'}</span><span>${p.listas.length} ${p.listas.length === 1 ? 'lista' : 'listas'}</span><span>Editado el ${new Date(p.modificado).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })}</span></small></div>
          <div class="pr-acc"><button class="btn prim" data-acc="abrir">Abrir</button>
          <button class="btn" data-acc="duplicar">Duplicar</button>
          <button class="btn peligro" data-acc="borrar">Borrar</button></div>
        </article>`;
      }).join('')
    : `<div class="vacio"><b>Todavía no hay ningún análisis.</b><br>Crea uno nuevo y elige el vídeo del partido.</div>`;
}

$('#lista-proyectos').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-acc]');
  const id = e.target.closest('.proyecto')?.dataset.id;
  if (!id) return;
  const acc = b?.dataset.acc || 'abrir';
  if (acc === 'abrir') return abrirProyecto(id);
  const p = await almacen.leer(id);
  if (acc === 'borrar') {
    if (!confirm(`¿Borrar «${p.nombre}» con sus ${p.clips.length} cortes y ${p.listas.length} listas? El vídeo no se borra.`)) return;
    await almacen.borrar(id);
  } else if (acc === 'duplicar') {
    const copia = { ...structuredClone(p), id: uid(), nombre: p.nombre + ' (copia)', creado: Date.now(), modificado: Date.now() };
    await almacen.guardar(copia);
    const h = await almacen.leerVideo(id).catch(() => null);
    if (h) await almacen.guardarVideo(copia.id, h).catch(() => {});
  }
  pintarInicio();
});

$('#btn-nuevo').addEventListener('click', async () => {
  const hoy = new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
  const nombre = await pedirTexto('Nuevo análisis', `Partido ${hoy}`, { aceptar: 'Crear', ayuda: 'Por ejemplo: «J7 · Local – Visitante».' });
  if (nombre === null) return;
  const p = normalizar({ id: uid(), nombre: nombre.trim() || 'Análisis', creado: Date.now(), modificado: Date.now(), video: null, panelVersion: VERSION_PANEL });
  await almacen.guardar(p);
  abrirProyecto(p.id);
});

$('#in-importar').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const p = JSON.parse(await f.text());
    if (!p || !Array.isArray(p.clips) || !Array.isArray(p.panel)) throw new Error('El archivo no es un análisis de esta aplicación.');
    normalizar(p);
    if (Array.isArray(p.plantilla)) {
      // Añade a la plantilla los jugadores del análisis importado que no estén ya.
      let n = 0;
      for (const j of p.plantilla) if (j?.id && !plantilla.some((x) => x.id === j.id)) { plantilla.push(j); n++; }
      if (n) guardarPlantilla();
    }
    delete p.plantilla;
    if (!p.id || (await almacen.leer(p.id))) {
      if (p.id && confirm(`Ya tienes «${p.nombre}». ¿Sustituirlo por el importado? (Cancelar = guardarlo como copia)`)) {
        // se sustituye
      } else p.id = uid();
    }
    p.modificado = Date.now();
    await almacen.guardar(p);
    toast(`Importado: ${p.nombre}`);
    pintarInicio();
  } catch (err) {
    alert('No se pudo importar: ' + err.message);
  }
});

// ---------------------------------------------------------------------------
// Abrir / cerrar análisis
// ---------------------------------------------------------------------------
async function abrirProyecto(id) {
  P = normalizar(await almacen.leer(id));
  $('#inicio').hidden = true;
  $('#estudio').hidden = false;
  document.title = P.nombre + ' · Editor de vídeo';
  $('#nombre-proyecto').value = P.nombre;
  pestana = 'cortes';
  clipAbierto = null;
  filtros.cat = filtros.jug = filtros.texto = '';
  seleccion = new Set();
  pendientes.clear();
  salirModo(false);
  descargarVideo();
  pintarTodo();
  divisores.reajustar();
  await prepararVideo();
}

function cerrarProyecto() {
  if (editor.activo) terminarDibujo();
  guardar(true);
  v.pause();
  descargarVideo();
  P = null;
  $('#estudio').hidden = true;
  $('#inicio').hidden = false;
  document.title = 'Editor de vídeo · Fútbol';
  pintarInicio();
}

$('#btn-volver').addEventListener('click', cerrarProyecto);
$('#nombre-proyecto').addEventListener('input', (e) => { P.nombre = e.target.value.trim() || 'Análisis'; document.title = P.nombre + ' · Editor de vídeo'; guardar(); });

$('#btn-exportar-json').addEventListener('click', () => {
  const usados = new Set(P.clips.flatMap((c) => c.jugadores));
  const datos = { ...P, plantilla: plantilla.filter((j) => !j.baja || usados.has(j.id)) };
  const blob = new Blob([JSON.stringify(datos, null, 1)], { type: 'application/json' });
  descargar(blob, `analisis_${nombreArchivo(P.nombre)}.json`);
});

// ---------------------------------------------------------------------------
// Vídeo
// ---------------------------------------------------------------------------
function descargarVideo() {
  if (fuente?.local) URL.revokeObjectURL(fuente.url);
  fuente = null;
  for (const el of [v, vm]) { el.removeAttribute('src'); el.load(); }
}

function cargarFuente(url, local) {
  descargarVideo();
  fuente = { url, local };
  sinCors = false;
  for (const el of [v, vm]) {
    if (local) el.removeAttribute('crossorigin'); else el.crossOrigin = 'anonymous';
    el.src = url;
  }
}

async function cargarArchivo(file, handle = null) {
  if (P.video?.nombre && P.clips.length && (file.name !== P.video.nombre || (P.video.tamano && file.size !== P.video.tamano))) {
    if (!confirm(`Este análisis se hizo con «${P.video.nombre}» y has elegido «${file.name}». Los cortes solo cuadrarán si es el mismo partido. ¿Continuar?`)) return;
  }
  P.video = { nombre: file.name, tamano: file.size, duracion: P.video?.duracion };
  if (handle) almacen.guardarVideo(P.id, handle).catch(() => {});
  else almacen.borrarVideo(P.id).catch(() => {});
  guardar();
  cargarFuente(URL.createObjectURL(file), true);
}

async function elegirVideo() {
  if (window.showOpenFilePicker) {
    try {
      const [h] = await window.showOpenFilePicker({
        id: 'video-partido',
        types: [{ description: 'Vídeo', accept: { 'video/*': ['.mp4', '.m4v', '.mov', '.webm', '.mkv', '.ogv'] } }],
      });
      return cargarArchivo(await h.getFile(), h);
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = 'video/*';
  inp.onchange = () => inp.files[0] && cargarArchivo(inp.files[0]);
  inp.click();
}

async function prepararVideo() {
  if (P.video?.url) return cargarFuente(P.video.url, false);
  const h = await almacen.leerVideo(P.id).catch(() => null);
  if (h?.queryPermission) {
    try {
      if ((await h.queryPermission({ mode: 'read' })) === 'granted') return cargarArchivo(await h.getFile(), h);
    } catch {}
    return mostrarSinVideo(h);
  }
  mostrarSinVideo(null);
}

function mostrarSinVideo(handle) {
  const n = P.video?.nombre;
  sinVideo.innerHTML = `<div class="sv-caja">
    <h2>${n ? 'Abre el vídeo del partido' : 'Elige el vídeo del partido'}</h2>
    ${n ? `<p>Este análisis usa <b>${esc(n)}</b>${P.video.tamano ? ` (${(P.video.tamano / 1048576).toFixed(0)} MB)` : ''}. Por seguridad, el navegador pide que lo abras de nuevo.</p>`
        : '<p>Funciona con MP4 (H.264), WebM y, en la mayoría de navegadores, MOV. El vídeo no se sube a ningún sitio.</p>'}
    <div class="fila centro">
      ${handle ? `<button type="button" class="btn prim" data-sv="permiso">Abrir «${esc(n)}»</button>` : ''}
      <button type="button" class="btn ${handle ? '' : 'prim'}" data-sv="elegir">Elegir archivo de vídeo…</button>
    </div>
    <form class="sv-url" data-sv="url"><input type="url" name="url" placeholder="…o pega la dirección de un vídeo (https://…/partido.mp4)" value="${esc(P.video?.url || '')}"><button class="btn">Cargar</button></form>
    <p class="muted">También puedes arrastrar el archivo aquí.</p>
  </div>`;
  sinVideo.hidden = false;
  sinVideo.onclick = async (e) => {
    const b = e.target.closest('[data-sv]');
    if (!b) return;
    if (b.dataset.sv === 'elegir') elegirVideo();
    if (b.dataset.sv === 'permiso') {
      try {
        if ((await handle.requestPermission({ mode: 'read' })) === 'granted') cargarArchivo(await handle.getFile(), handle);
      } catch (err) {
        toast('No se pudo abrir: ' + err.message, '#ef4444');
      }
    }
  };
  sinVideo.querySelector('[data-sv=url]').onsubmit = (e) => {
    e.preventDefault();
    const url = e.target.url.value.trim();
    if (!/^https?:\/\//i.test(url)) return toast('Escribe una dirección que empiece por https://');
    P.video = { nombre: decodeURIComponent(url.split('/').pop().split('?')[0]) || url, url };
    almacen.borrarVideo(P.id).catch(() => {});
    guardar();
    cargarFuente(url, false);
  };
}

$('#btn-cambiar-video').addEventListener('click', () => elegirVideo());

v.addEventListener('loadedmetadata', () => {
  sinVideo.hidden = true;
  if (P) {
    P.video = { ...P.video, duracion: v.duration };
    guardar();
  }
  v.playbackRate = +$('#c-velocidad').value;
  pintarLinea();
  colaMiniaturas();
});

v.addEventListener('error', () => {
  if (!fuente || !v.getAttribute('src')) return;
  if (!fuente.local && v.crossOrigin) {
    // El servidor no permite leer la imagen: se reproduce igualmente, sin miniaturas ni exportación.
    sinCors = true;
    v.removeAttribute('crossorigin');
    v.src = fuente.url;
    return;
  }
  toast('El navegador no puede reproducir este vídeo. Prueba con un MP4 (H.264).', '#ef4444');
  if (P) mostrarSinVideo(null);
});

// Arrastrar y soltar un vídeo
$('#lienzo').addEventListener('dragover', (e) => { e.preventDefault(); $('#lienzo').classList.add('soltar'); });
$('#lienzo').addEventListener('dragleave', () => $('#lienzo').classList.remove('soltar'));
$('#lienzo').addEventListener('drop', (e) => {
  e.preventDefault();
  $('#lienzo').classList.remove('soltar');
  const item = [...e.dataTransfer.items].find((i) => i.kind === 'file');
  const file = e.dataTransfer.files[0];
  if (!file || !P) return;
  const ph = item?.getAsFileSystemHandle?.();
  if (ph) ph.then((h) => cargarArchivo(file, h?.kind === 'file' ? h : null)).catch(() => cargarArchivo(file));
  else cargarArchivo(file);
});

// ---------------------------------------------------------------------------
// Miniaturas (en segundo plano, con un vídeo oculto)
// ---------------------------------------------------------------------------
let colaActiva = false;
async function colaMiniaturas() {
  if (colaActiva || !fuente || sinCors) return;
  colaActiva = true;
  const cv = document.createElement('canvas');
  cv.width = 192;
  cv.height = 108;
  const c2 = cv.getContext('2d');
  try {
    if (vm.readyState < 2) await evento(vm, 'loadeddata', 15000);
    for (;;) {
      const p = P;
      const c = p?.clips.find((x) => !x.miniatura);
      if (!c) break;
      vm.currentTime = c.marca ?? (c.inicio + c.fin) / 2;
      await evento(vm, 'seeked', 15000);
      if (p !== P) break;
      const r = rectContenido(vm, 192, 108);
      c2.fillStyle = '#000';
      c2.fillRect(0, 0, 192, 108);
      c2.drawImage(vm, r.x, r.y, r.w, r.h);
      c.miniatura = cv.toDataURL('image/jpeg', 0.72);
      guardar();
      $$(`[data-mini="${c.id}"]`).forEach((el) => (el.style.backgroundImage = `url(${c.miniatura})`));
    }
  } catch (e) {
    console.warn('Miniaturas:', e);
  } finally {
    colaActiva = false;
  }
}

// ---------------------------------------------------------------------------
// Controles de reproducción
// ---------------------------------------------------------------------------
function irA(t, interno = false) {
  if (!videoListo()) return;
  seekInterno = interno;
  v.currentTime = Math.max(0, Math.min(v.duration, t));
}

function alternar() {
  if (!videoListo() || editor.activo) return;
  if (congelado) { congelado = null; v.play(); return; }
  if (v.paused) {
    const c = rep.clip;
    // Si el vídeo se paró al final del corte, vuelve a empezarlo; si te has movido fuera, sigue desde ahí.
    if (c && Math.abs(v.currentTime - c.fin) < 0.15) {
      disparadas = new Set();
      irA(c.inicio, true);
      ultimoT = c.inicio;
    }
    v.play().catch(() => {});
  } else v.pause();
}

function saltar(s) { congelado = null; irA(v.currentTime + s); }
function fotograma(n) { v.pause(); congelado = null; irA(v.currentTime + n * PASO_FOTOGRAMA); }

$('#c-play').addEventListener('click', alternar);
$('#controles').addEventListener('click', (e) => {
  const b = e.target.closest('[data-salto],[data-fotograma]');
  if (!b) return;
  if (b.dataset.salto) saltar(+b.dataset.salto);
  else fotograma(+b.dataset.fotograma);
});
$('#c-velocidad').addEventListener('change', (e) => { v.playbackRate = +e.target.value; e.target.blur(); });
$('#c-mute').addEventListener('click', () => { v.muted = !v.muted; });
v.addEventListener('volumechange', () => { $('#c-mute').textContent = v.muted ? '🔇' : '🔊'; });
$('#c-pantalla').addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else $('#escena').requestFullscreen?.().catch(() => {});
});
const iconoPlay = () => {
  const enMarcha = !v.paused || !!congelado;
  $('#c-play').textContent = enMarcha ? '❚❚' : '▶';
  $('#c-play').setAttribute('aria-label', enMarcha ? 'Pausa' : 'Reproducir');
};
v.addEventListener('play', iconoPlay);
v.addEventListener('pause', iconoPlay);

capa.addEventListener('click', () => { if (!editor.activo) alternar(); });
capa.addEventListener('dblclick', () => { if (!editor.activo) $('#c-pantalla').click(); });

v.addEventListener('seeked', () => {
  const t = v.currentTime;
  ultimoT = t;
  if (seekInterno) { seekInterno = false; return; }
  congelado = null;
  const c = rep.clip;
  if (c) disparadas = new Set(c.anotaciones.filter((a) => a.t < t - 0.02).map((a) => a.id));
});

// Línea de tiempo
const lt = $('#linea-tiempo');
let arrastrandoLt = false;
const tiempoLt = (e) => {
  const b = lt.getBoundingClientRect();
  return Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * v.duration;
};
lt.addEventListener('pointerdown', (e) => {
  if (!videoListo()) return;
  arrastrandoLt = true;
  lt.setPointerCapture(e.pointerId);
  congelado = null;
  irA(tiempoLt(e));
});
lt.addEventListener('pointermove', (e) => {
  if (videoListo()) lt.title = fmt(tiempoLt(e), false);
  if (arrastrandoLt) irA(tiempoLt(e));
});
lt.addEventListener('pointerup', () => (arrastrandoLt = false));

function pintarLinea() {
  const pista = $('#lt-pista');
  const d = v.duration;
  if (!P || !isFinite(d) || !d) { pista.innerHTML = ''; return; }
  const carriles = [];
  const orden = [...P.clips].sort((a, b) => a.inicio - b.inicio);
  let html = '';
  for (const c of orden) {
    let l = carriles.findIndex((f) => f <= c.inicio);
    if (l < 0) l = Math.min(carriles.length, 3);
    carriles[l] = Math.max(carriles[l] || 0, c.fin);
    const k = cat(c.cat);
    html += `<div class="lt-clip${rep.clip === c ? ' activo' : ''}" style="left:${(c.inicio / d) * 100}%;width:${Math.max(0.2, ((c.fin - c.inicio) / d) * 100)}%;top:${4 + l * 7}px;background:${k.color}"></div>`;
  }
  for (const [id, t] of pendientes) html += `<div class="lt-pend" style="left:${(t / d) * 100}%;background:${cat(id).color}"></div>`;
  pista.innerHTML = html;
}

// ---------------------------------------------------------------------------
// Bucle principal: pausas automáticas de los dibujos, fin de corte y pintado
// ---------------------------------------------------------------------------
const cActual = $('#c-actual');
const cTotal = $('#c-total');
function bucle() {
  requestAnimationFrame(bucle);
  if (!P || !fuente) return;
  const t = v.currentTime;
  const c = rep.clip;
  if (c && !editor.activo) {
    if (congelado) {
      if (performance.now() >= congelado.hasta) { congelado = null; v.play().catch(() => {}); }
    } else if (!v.paused && !v.seeking) {
      const a = c.anotaciones.find((x) => x.pausa > 0 && !disparadas.has(x.id) && t >= x.t && t - x.t < 0.6);
      if (a) {
        disparadas.add(a.id);
        v.pause();
        irA(a.t, true);
        congelado = { a, desde: performance.now(), hasta: performance.now() + a.pausa * 1000 };
        iconoPlay();
      } else if (ultimoT < c.fin && t >= c.fin) finClip();
    }
  }
  if (!v.seeking) ultimoT = t;
  const d = v.duration;
  if (isFinite(d) && d) $('#lt-cabezal').style.left = (t / d) * 100 + '%';
  const actual = fmt(t);
  if (cActual.textContent !== actual) cActual.textContent = actual;
  const total = fmt(d, false);
  if (cTotal.textContent !== total) cTotal.textContent = total;
  if (clipAbierto && recorteRango) {
    const cab = $('#rc-cabezal');
    const f = (t - recorteRango.a) / (recorteRango.b - recorteRango.a);
    if (cab) { cab.hidden = f < 0 || f > 1; cab.style.left = f * 100 + '%'; }
  }
  pintarCapa(t);
}

function pintarCapa(t) {
  const dpr = window.devicePixelRatio || 1;
  const w = capa.clientWidth, h = capa.clientHeight;
  if (capa.width !== Math.round(w * dpr) || capa.height !== Math.round(h * dpr)) {
    capa.width = Math.round(w * dpr);
    capa.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (!videoListo()) return;
  const r = rectContenido(v, w, h);
  if (editor.activo) return editor.pintar(ctx, r);
  const c = rep.clip;
  if (!c) return;
  dibujarFormas(ctx, formasVisibles(c.anotaciones, t, congelado?.a), r);
  if (congelado) {
    const f = Math.min(1, (performance.now() - congelado.desde) / (congelado.hasta - congelado.desde));
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(r.x, r.y, r.w * f, 3);
  }
}

// ---------------------------------------------------------------------------
// Modos: corte, lista
// ---------------------------------------------------------------------------
function reproducirClip(c, { lista = null, i = 0, auto = true } = {}) {
  if (!videoListo()) return toast('Primero carga el vídeo');
  rep.modo = lista ? 'lista' : 'clip';
  rep.clip = c;
  rep.lista = lista;
  rep.i = i;
  congelado = null;
  disparadas = new Set();
  irA(c.inicio, true);
  ultimoT = c.inicio;
  if (auto) v.play().catch(() => {});
  else v.pause();
  pintarAviso();
  pintarLinea();
  if (pestana === 'listas' && !clipAbierto) pintarLateral();
}

function salirModo(repintar = true) {
  rep.modo = 'libre';
  rep.clip = null;
  rep.lista = null;
  congelado = null;
  if (repintar) { pintarAviso(); pintarLinea(); if (pestana === 'listas') pintarLateral(); }
}

function finClip() {
  if (rep.modo === 'lista') return siguienteEnLista(1);
  if (rep.bucle) {
    disparadas = new Set();
    irA(rep.clip.inicio, true);
    ultimoT = rep.clip.inicio;
  } else v.pause();
}

function siguienteEnLista(d) {
  const cs = clipsDeLista(rep.lista);
  const i = rep.i + d;
  if (i < 0) return reproducirClip(cs[0], { lista: rep.lista, i: 0 });
  if (i >= cs.length) {
    v.pause();
    toast('Fin de la lista');
    return salirModo();
  }
  reproducirClip(cs[i], { lista: rep.lista, i });
}

function reproducirLista(lista) {
  const cs = clipsDeLista(lista);
  if (!cs.length) return toast('La lista está vacía');
  reproducirClip(cs[0], { lista, i: 0 });
}

function pintarAviso() {
  const el = $('#aviso-modo');
  if (rep.modo === 'libre' || !rep.clip) { el.hidden = true; return; }
  const k = cat(rep.clip.cat);
  if (rep.modo === 'lista') {
    const n = clipsDeLista(rep.lista).length;
    el.innerHTML = `<span class="punto" style="--c:${k.color}"></span><span><b>${esc(rep.lista.nombre)}</b> · ${rep.i + 1}/${n} · ${esc(rep.clip.nombre || k.nombre)}</span>
      <button type="button" data-av="ant" title="Corte anterior">⏮</button><button type="button" data-av="sig" title="Corte siguiente">⏭</button><button type="button" data-av="salir" title="Dejar la lista">✕</button>`;
  } else {
    el.innerHTML = `<span class="punto" style="--c:${k.color}"></span><span>${esc(rep.clip.nombre || k.nombre)} · ${fmt(rep.clip.inicio, false)}–${fmt(rep.clip.fin, false)}</span>
      ${clipAbierto ? '' : '<button type="button" data-av="salir" title="Ver el partido completo">✕</button>'}`;
  }
  el.hidden = false;
}
$('#aviso-modo').addEventListener('click', (e) => {
  const a = e.target.closest('[data-av]')?.dataset.av;
  if (a === 'ant') siguienteEnLista(-1);
  if (a === 'sig') siguienteEnLista(1);
  if (a === 'salir') { if (clipAbierto) cerrarEditor(); else salirModo(); }
});

// ---------------------------------------------------------------------------
// Marcar acciones
// ---------------------------------------------------------------------------
function marcar(k) {
  if (!videoListo()) return toast('Primero carga el vídeo');
  const t = v.currentTime;
  if (k.modo === 'manual') {
    if (!pendientes.has(k.id)) {
      pendientes.set(k.id, t);
      toast(`● ${k.nombre}: inicio en ${fmt(t, false)}. Vuelve a pulsar para cerrar.`, k.color);
      pintarLinea();
      pintarPanel();
      return;
    }
    const ini = pendientes.get(k.id);
    pendientes.delete(k.id);
    crearClip(k, Math.min(ini, t), Math.max(ini, t), ini);
  } else {
    crearClip(k, Math.max(0, t - k.antes), Math.min(v.duration, t + k.despues), t);
  }
}

function crearClip(k, inicio, fin, marca) {
  if (fin - inicio < 1) fin = Math.min(v.duration, inicio + 1);
  const c = { id: uid(), cat: k.id, nombre: '', inicio: r2(inicio), fin: r2(fin), marca: r2(marca), nota: '', jugadores: [], anotaciones: [], creado: Date.now() };
  P.clips.push(c);
  guardar();
  toast(`✓ ${k.nombre} · ${fmt(marca, false)}`, k.color);
  pintarPanel();
  const b = panelEl.querySelector(`.etiqueta[data-cat="${k.id}"]`);
  if (b) { b.classList.remove('destello'); void b.offsetWidth; b.classList.add('destello'); }
  pintarLinea();
  pintarContadores();
  if (pestana === 'cortes' && !clipAbierto) pintarLateral();
  colaMiniaturas();
}

function borrarClips(ids) {
  const s = new Set(ids);
  P.clips = P.clips.filter((c) => !s.has(c.id));
  for (const l of P.listas) l.clips = l.clips.filter((id) => !s.has(id));
  ids.forEach((id) => seleccion.delete(id));
  if (rep.clip && s.has(rep.clip.id)) salirModo(false);
  if (clipAbierto && s.has(clipAbierto.id)) clipAbierto = null;
  guardar();
  pintarTodo();
}

// ---------------------------------------------------------------------------
// Pintado general
// ---------------------------------------------------------------------------
function pintarTodo() {
  pintarPanel();
  pintarLateral();
  pintarLinea();
  pintarAviso();
  pintarContadores();
}

function pintarContadores() {
  $('#n-cortes').textContent = P.clips.length || '';
  $('#n-listas').textContent = P.listas.length || '';
}

$('.pestanas').addEventListener('click', (e) => {
  const b = e.target.closest('[data-pestana]');
  if (!b) return;
  if (clipAbierto) cerrarEditor(false);
  pestana = b.dataset.pestana;
  pintarLateral();
});

function pintarLateral() {
  if (!P) return;
  $$('.pestanas [data-pestana]').forEach((b) => b.classList.toggle('activa', b.dataset.pestana === pestana));
  const scroll = lateral.scrollTop;
  if (clipAbierto) lateral.innerHTML = htmlEditor(clipAbierto);
  else if (pestana === 'cortes') lateral.innerHTML = htmlCortes();
  else lateral.innerHTML = htmlListas();
  lateral.scrollTop = scroll;
  if (clipAbierto) pintarRecorte();
}

const grupos = () => [...new Set(P.panel.map((k) => k.grupo || 'Acciones'))];

// ---------------------------------------------------------------------------
// Panel de etiquetado (debajo del vídeo)
// ---------------------------------------------------------------------------
const panelEl = $('#panel-etiquetas');

function pintarPanel() {
  if (!P) return;
  const gs = grupos();
  panelEl.innerHTML = `
    <div class="pe-cab">
      <span class="pe-titulo">Panel de análisis</span>
      <span class="muted pe-ayuda">Pulsa un botón (o su tecla) en el momento de la acción para guardar el corte.</span>
      <span class="espacio"></span>
      <button type="button" class="btn peq" data-acc="deshacer-ultimo" title="Borra el último corte guardado" ${P.clips.length ? '' : 'disabled'}>Deshacer último</button>
      <button type="button" class="btn peq" data-acc="editar-panel">Editar panel</button>
    </div>
    <div class="pe-grupos">
    ${gs.map((g) => `
      <div class="pe-grupo" style="--n:${P.panel.filter((k) => (k.grupo || 'Acciones') === g).length}">
        ${gs.length > 1 ? `<span class="pe-g">${esc(g)}</span>` : ''}
        <div class="botonera">
          ${P.panel.filter((k) => (k.grupo || 'Acciones') === g).map((k) => {
            const pend = pendientes.has(k.id);
            const n = P.clips.filter((c) => c.cat === k.id).length;
            return `<button type="button" class="etiqueta${pend ? ' grabando' : ''}" data-cat="${k.id}" style="--c:${k.color}"
              title="${k.modo === 'manual' ? 'Pulsa al empezar y al terminar la jugada' : `Guarda ${k.antes} s antes y ${k.despues} s después`}">
              <span class="dorsal-k" aria-label="Tecla ${esc((k.tecla || '').toUpperCase())}">${esc((k.tecla || '').toUpperCase())}</span>
              <span class="et-nombre${k.nombre.split(' ').some((w) => w.length > 11) ? ' largo' : ''}">${esc(k.nombre).replace(/-/g, '\u2011')}</span>
              <small>${pend ? `● Desde ${fmt(pendientes.get(k.id), false)} · pulsa para cerrar` : `${n} ${n === 1 ? 'corte' : 'cortes'}`}</small>
            </button>`;
          }).join('')}
        </div>
      </div>`).join('')}
    </div>`;
}

panelEl.addEventListener('click', (e) => {
  const et = e.target.closest('.etiqueta');
  if (et) return marcar(cat(et.dataset.cat));
  const acc = e.target.closest('[data-acc]')?.dataset.acc;
  if (acc === 'editar-panel') abrirEditorPanel();
  if (acc === 'deshacer-ultimo') {
    const u = [...P.clips].sort((a, b) => b.creado - a.creado)[0];
    if (u && confirm(`¿Borrar el último corte (${cat(u.cat).nombre} · ${fmt(u.marca ?? u.inicio, false)})?`)) {
      borrarClips([u.id]);
      toast('Corte borrado');
    }
  }
});

// --- Edición del panel (en una ventana) ---
function htmlEditarPanel() {
  return `
    <h3>Editar panel</h3>
    <p class="muted">«Antes / después»: segundos que se guardan alrededor del momento en que pulsas. «Inicio y fin»: pulsas al empezar y al terminar la jugada. Los cortes ya guardados no cambian.</p>
    <datalist id="dl-grupos">${grupos().map((g) => `<option value="${esc(g)}">`).join('')}</datalist>
    <div class="filas-cat">
    ${P.panel.map((k, i) => {
      const dup = k.tecla && P.panel.some((o) => o !== k && o.tecla && o.tecla.toLowerCase() === k.tecla.toLowerCase());
      return `<div class="fila-cat" data-id="${k.id}">
        <div class="fc-1">
          <input type="color" data-k="color" value="${esc(k.color)}" title="Color">
          <input data-k="nombre" value="${esc(k.nombre)}" aria-label="Nombre" placeholder="Nombre">
          <input data-k="tecla" value="${esc(k.tecla || '')}" maxlength="1" class="tecla${dup ? ' error' : ''}" title="${dup ? 'Tecla repetida' : 'Tecla rápida'}" aria-label="Tecla">
        </div>
        <div class="fc-2">
          <input data-k="grupo" value="${esc(k.grupo)}" list="dl-grupos" aria-label="Grupo" placeholder="Grupo" class="grupo-in" title="Grupo (los botones se agrupan por este nombre)">
          <select data-k="modo" aria-label="Modo">
            <option value="rapido" ${k.modo !== 'manual' ? 'selected' : ''}>Antes / después</option>
            <option value="manual" ${k.modo === 'manual' ? 'selected' : ''}>Inicio y fin</option>
          </select>
          ${k.modo === 'manual' ? '' : `<label class="seg" title="Segundos antes">−<input type="number" data-k="antes" value="${k.antes}" min="0" max="300" step="0.5"></label>
          <label class="seg" title="Segundos después">+<input type="number" data-k="despues" value="${k.despues}" min="0" max="300" step="0.5"></label>`}
          <span class="espacio"></span>
          <button type="button" class="btn icono peq" data-acc="subir-cat" data-i="${i}" title="Subir" ${i ? '' : 'disabled'}>↑</button>
          <button type="button" class="btn icono peq" data-acc="bajar-cat" data-i="${i}" title="Bajar" ${i < P.panel.length - 1 ? '' : 'disabled'}>↓</button>
          <button type="button" class="btn icono peq peligro" data-acc="borrar-cat" title="Borrar">✕</button>
        </div>
      </div>`;
    }).join('')}
    </div>
    <div class="fila">
      <button type="button" class="btn" data-acc="nueva-cat">＋ Añadir botón</button>
      <button type="button" class="btn peq" data-acc="panel-defecto">Restaurar panel por defecto</button>
      <span class="espacio"></span>
      <button type="button" class="btn prim" data-acc="cerrar">Listo</button>
    </div>`;
}

function abrirEditorPanel() {
  const caja = abrirModal('<div id="ed-panel"></div>');
  caja.classList.add('ancha');
  const w = caja.querySelector('#ed-panel');
  const pintar = () => { const sc = caja.scrollTop; w.innerHTML = htmlEditarPanel(); caja.scrollTop = sc; };
  pintar();
  modal.onCerrar = () => { caja.classList.remove('ancha'); pintarPanel(); pintarLinea(); if (!clipAbierto) pintarLateral(); };

  w.addEventListener('click', (e) => {
    const b = e.target.closest('[data-acc]');
    if (!b) return;
    const acc = b.dataset.acc;
    if (acc === 'cerrar') return cerrarModal();
    if (acc === 'nueva-cat') {
      const usadas = new Set(P.panel.map((k) => (k.tecla || '').toLowerCase()));
      const tecla = [...'1234567890qwertyuiopasdfghjklzxcvbn'].find((t) => !usadas.has(t) && !TECLAS_RESERVADAS.has(t)) || '';
      P.panel.push({ id: uid(), nombre: 'Nueva acción', color: '#38bdf8', tecla, grupo: grupos().at(-1) || 'Acciones', antes: 8, despues: 4, modo: 'rapido' });
    } else if (acc === 'borrar-cat') {
      const id = b.closest('[data-id]').dataset.id;
      const n = P.clips.filter((x) => x.cat === id).length;
      if (n && !confirm(`Hay ${n} cortes de «${cat(id).nombre}». Si borras el botón se borran también esos cortes. ¿Continuar?`)) return;
      const ids = P.clips.filter((x) => x.cat === id).map((x) => x.id);
      P.panel = P.panel.filter((k) => k.id !== id);
      if (ids.length) borrarClips(ids);
    } else if (acc === 'subir-cat' || acc === 'bajar-cat') {
      const i = +b.dataset.i, j = acc === 'subir-cat' ? i - 1 : i + 1;
      [P.panel[i], P.panel[j]] = [P.panel[j], P.panel[i]];
    } else if (acc === 'panel-defecto') {
      if (!confirm('¿Sustituir los botones por los del panel por defecto? Los botones que ya tengan cortes se conservan.')) return;
      const conCortes = P.panel.filter((k) => P.clips.some((x) => x.cat === k.id));
      const nuevos = panelPorDefecto().filter((k) => !conCortes.some((o) => o.nombre.toLowerCase() === k.nombre.toLowerCase()));
      const usadas = new Set(conCortes.map((k) => (k.tecla || '').toLowerCase()));
      nuevos.forEach((k) => { if (usadas.has(k.tecla)) k.tecla = ''; });
      P.panel = [...nuevos, ...conCortes];
    } else return;
    guardar();
    pintar();
  });

  w.addEventListener('input', (e) => {
    const t = e.target;
    if (!t.dataset.k) return;
    const k = P.panel.find((x) => x.id === t.closest('[data-id]').dataset.id);
    let val = t.value;
    if (t.dataset.k === 'antes' || t.dataset.k === 'despues') val = Math.max(0, parseFloat(val) || 0);
    if (t.dataset.k === 'tecla') {
      val = val.toLowerCase();
      if (TECLAS_RESERVADAS.has(val)) { toast('Esa tecla se usa para el reproductor'); val = ''; t.value = ''; }
    }
    if (t.dataset.k === 'grupo') val = val.trim() || 'Acciones';
    k[t.dataset.k] = val;
    guardar();
  });
  w.addEventListener('change', (e) => {
    if (e.target.dataset.k === 'modo' || e.target.dataset.k === 'tecla') pintar();
  });
}

// ---------------------------------------------------------------------------
// Plantilla del equipo (común a todos los análisis)
// ---------------------------------------------------------------------------
const POSICIONES = ['', 'Portero', 'Cierre', 'Ala', 'Pívot', 'Universal'];
const jugador = (id) => plantilla.find((j) => j.id === id) || { id, dorsal: '?', nombre: '(jugador borrado)', baja: true };
const jugadoresActivos = () => plantilla.filter((j) => !j.baja);
const ordenDorsal = (a, b) => (parseInt(a.dorsal) || 999) - (parseInt(b.dorsal) || 999) || a.nombre.localeCompare(b.nombre);
const etiquetaJug = (j) => `${j.dorsal ? j.dorsal + ' · ' : ''}${j.nombre}`;

function guardarPlantilla() {
  almacen.guardarAjuste('plantilla', plantilla).catch((e) => toast('No se pudo guardar la plantilla: ' + e.message, '#ef4444'));
}

function htmlPlantilla() {
  const js = jugadoresActivos();
  return `
    <h3>Plantilla del equipo</h3>
    <p class="muted">Es la misma para todos los análisis. En cada corte podrás marcar qué jugadores participan.</p>
    ${js.length ? `<div class="filas-jug">${js.map((j) => `
      <div class="fila-jug" data-jug="${j.id}">
        <input data-j="dorsal" value="${esc(j.dorsal)}" class="dorsal" aria-label="Dorsal" placeholder="Nº" maxlength="3">
        <input data-j="nombre" value="${esc(j.nombre)}" aria-label="Nombre" placeholder="Nombre">
        <select data-j="pos" aria-label="Posición">${POSICIONES.map((p) => `<option value="${p}" ${p === (j.pos || '') ? 'selected' : ''}>${p || 'Posición…'}</option>`).join('')}</select>
        <button type="button" class="btn icono peq peligro" data-acc="borrar-jug" title="Quitar de la plantilla">✕</button>
      </div>`).join('')}</div>` : '<div class="vacio">Todavía no hay jugadores.</div>'}
    <div class="fila"><button type="button" class="btn" data-acc="nuevo-jug">＋ Añadir jugador</button></div>
    <details class="pegar">
      <summary>Pegar una lista de jugadores</summary>
      <p class="muted">Un jugador por línea: dorsal y nombre (por ejemplo «10 Juan Pérez»). Puedes copiarla de Excel.</p>
      <textarea rows="5" id="pegar-jug" placeholder="1 Carlos Ruiz&#10;4 Mario López&#10;10 Juan Pérez"></textarea>
      <div class="fila"><button type="button" class="btn" data-acc="pegar-jug">Añadir a la plantilla</button></div>
    </details>
    <div class="fila der"><button type="button" class="btn prim" data-acc="cerrar">Listo</button></div>`;
}

function abrirPlantilla() {
  plantilla.sort(ordenDorsal);
  const caja = abrirModal('<div id="ed-plantilla"></div>');
  const w = caja.querySelector('#ed-plantilla');
  const pintar = (foco) => {
    w.innerHTML = htmlPlantilla();
    if (foco) w.querySelector(`[data-jug="${foco}"] [data-j=dorsal]`)?.focus();
  };
  pintar();
  modal.onCerrar = () => { plantilla.sort(ordenDorsal); if (clipAbierto || pestana === 'cortes') pintarLateral(); };

  w.addEventListener('click', (e) => {
    const b = e.target.closest('[data-acc]');
    if (!b) return;
    const acc = b.dataset.acc;
    if (acc === 'cerrar') return cerrarModal();
    if (acc === 'nuevo-jug') {
      const j = { id: uid(), dorsal: '', nombre: '', pos: '' };
      plantilla.push(j);
      guardarPlantilla();
      return pintar(j.id);
    }
    if (acc === 'borrar-jug') {
      const j = jugador(b.closest('[data-jug]').dataset.jug);
      if (j.nombre && !confirm(`¿Quitar a ${etiquetaJug(j)} de la plantilla? En los cortes donde ya está marcado se seguirá viendo.`)) return;
      j.baja = true;
    }
    if (acc === 'pegar-jug') {
      const lineas = w.querySelector('#pegar-jug').value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      for (const l of lineas) {
        const m = /^(\d{1,3})?[\s\t.,;-]*(.+)$/.exec(l);
        if (!m) continue;
        const nombre = m[2].replace(/\t+/g, ' ').trim();
        const dorsal = m[1] || '';
        const existe = jugadoresActivos().find((j) => j.nombre.toLowerCase() === nombre.toLowerCase());
        if (existe) { if (dorsal) existe.dorsal = dorsal; continue; }
        plantilla.push({ id: uid(), dorsal, nombre, pos: '' });
      }
      plantilla.sort(ordenDorsal);
      toast(`${lineas.length} jugadores procesados`);
    }
    guardarPlantilla();
    pintar();
  });
  w.addEventListener('input', (e) => {
    const t = e.target;
    if (!t.dataset.j) return;
    jugador(t.closest('[data-jug]').dataset.jug)[t.dataset.j] = t.value.trim();
    guardarPlantilla();
  });
}

$('#btn-plantilla').addEventListener('click', abrirPlantilla);

// ---------------------------------------------------------------------------
// Biblioteca de cortes
// ---------------------------------------------------------------------------
function clipsFiltrados() {
  const txt = filtros.texto.trim().toLowerCase();
  return P.clips
    .filter((c) => (!filtros.cat || c.cat === filtros.cat)
      && (!filtros.jug || c.jugadores.includes(filtros.jug))
      && (!txt || c.nota.toLowerCase().includes(txt) || c.nombre.toLowerCase().includes(txt) || cat(c.cat).nombre.toLowerCase().includes(txt)))
    .sort((a, b) => a.inicio - b.inicio);
}

function ordenVisible() {
  const cs = clipsFiltrados();
  if (filtros.orden === 'tiempo') return cs;
  return P.panel.flatMap((k) => cs.filter((c) => c.cat === k.id)).concat(cs.filter((c) => !P.panel.some((k) => k.id === c.cat)));
}

function itemCorte(c, { check = true, extra = '' } = {}) {
  const k = cat(c.cat);
  const nd = c.anotaciones.length;
  const js = c.jugadores.map(jugador).sort(ordenDorsal);
  return `<li class="corte${rep.clip === c ? ' sonando' : ''}" data-clip="${c.id}" style="--c:${k.color}">
    ${check ? `<input type="checkbox" class="sel" data-sel="${c.id}" ${seleccion.has(c.id) ? 'checked' : ''} aria-label="Seleccionar">` : ''}
    <span class="mini" data-mini="${c.id}" ${c.miniatura ? `style="background-image:url(${c.miniatura})"` : ''}><em>${(c.fin - c.inicio).toFixed(0)} s</em></span>
    <span class="corte-info">
      <b>${esc(c.nombre || k.nombre)}</b>
      <small class="corte-meta"><span class="min">${fmt(c.marca ?? c.inicio, false)}</span>${c.nombre ? `<span>${esc(k.nombre)}</span>` : ''}${nd ? `<span>✎ ${nd}</span>` : ''}</small>
      ${js.length ? `<small class="jug-c" title="${esc(js.map(etiquetaJug).join(', '))}">👤 ${esc(js.map((j) => j.dorsal || j.nombre.split(' ')[0]).join(', '))}</small>` : ''}
      ${c.nota ? `<small class="nota-c">${esc(c.nota)}</small>` : ''}
    </span>${extra}
  </li>`;
}

function htmlCortes() {
  if (!P.clips.length) return `<div class="vacio">Aún no hay cortes. Pulsa los botones del <b>panel de análisis</b>, debajo del vídeo, mientras ves el partido.</div>`;
  const cs = clipsFiltrados();
  const opcionesListas = P.listas.map((l) => `<option value="${l.id}">${esc(l.nombre)}</option>`).join('');
  const conJug = [...new Set(P.clips.flatMap((c) => c.jugadores))].map(jugador).sort(ordenDorsal);
  let cuerpo = '';
  if (filtros.orden === 'tiempo') {
    cuerpo = `<ul class="cortes">${cs.map((c) => itemCorte(c)).join('')}</ul>`;
  } else {
    for (const k of P.panel) {
      const del = cs.filter((c) => c.cat === k.id);
      if (!del.length) continue;
      const todos = del.every((c) => seleccion.has(c.id));
      cuerpo += `<section class="grupo-cortes">
        <h4 class="grupo-c" style="--c:${k.color}"><input type="checkbox" data-sel-cat="${k.id}" ${todos ? 'checked' : ''} aria-label="Seleccionar todos">
          ${esc(k.nombre)} <span class="cuenta">${del.length}</span>
          <button type="button" class="btn peq" data-acc="rep-cat" data-cat="${k.id}" title="Ver todos seguidos">▶ Ver</button></h4>
        <ul class="cortes">${del.map((c) => itemCorte(c)).join('')}</ul></section>`;
    }
  }
  return `
    <div class="filtros">
      <select data-f="cat" aria-label="Categoría"><option value="">Todas las categorías</option>
        ${P.panel.filter((k) => P.clips.some((c) => c.cat === k.id)).map((k) => `<option value="${k.id}" ${filtros.cat === k.id ? 'selected' : ''}>${esc(k.nombre)}</option>`).join('')}</select>
      <select data-f="orden" aria-label="Orden">
        <option value="cat" ${filtros.orden === 'cat' ? 'selected' : ''}>Por categoría</option>
        <option value="tiempo" ${filtros.orden === 'tiempo' ? 'selected' : ''}>Por minuto</option></select>
      ${conJug.length ? `<select data-f="jug" aria-label="Jugador" class="ancho"><option value="">Todos los jugadores</option>
        ${conJug.map((j) => `<option value="${j.id}" ${filtros.jug === j.id ? 'selected' : ''}>${esc(etiquetaJug(j))}</option>`).join('')}</select>` : ''}
      <input type="search" data-f="texto" value="${esc(filtros.texto)}" placeholder="Buscar por nombre o notas…" aria-label="Buscar">
    </div>
    <div class="barra-sel">
      <label class="chk"><input type="checkbox" data-acc="sel-todo" ${cs.length && cs.every((c) => seleccion.has(c.id)) ? 'checked' : ''}> ${seleccion.size ? `<b>${seleccion.size}</b> seleccionados` : 'Seleccionar'}</label>
      ${seleccion.size ? `
        <button type="button" class="btn peq" data-acc="rep-sel">▶ Ver</button>
        <select data-acc="a-lista" aria-label="Añadir a lista"><option value="">Añadir a lista…</option>${opcionesListas}<option value="__nueva">＋ Nueva lista…</option></select>
        <button type="button" class="btn peq" data-acc="exp-sel">Exportar vídeo</button>
        <button type="button" class="btn peq peligro" data-acc="borrar-sel">Borrar</button>` : ''}
    </div>
    ${cs.length ? cuerpo : '<div class="vacio">No hay cortes con ese filtro.</div>'}`;
}

// ---------------------------------------------------------------------------
// Editor de un corte
// ---------------------------------------------------------------------------
function htmlJugadoresCorte(c) {
  const sel = c.jugadores.map(jugador).sort(ordenDorsal);
  const disponibles = [...jugadoresActivos(), ...sel.filter((j) => j.baja)].sort(ordenDorsal);
  return `
    <details class="jugadores" ${jugAbierto ? 'open' : ''}>
      <summary><span>Jugadores implicados</span> <span class="cuenta">${sel.length || ''}</span>
        <span class="muted resumen-jug">${sel.length ? esc(sel.map((j) => j.dorsal || j.nombre).join(', ')) : 'Pulsa para elegir'}</span></summary>
      ${disponibles.length ? `<div class="rejilla-jug">${disponibles.map((j) => `
        <button type="button" class="jug${c.jugadores.includes(j.id) ? ' on' : ''}" data-toggle-jug="${j.id}" aria-pressed="${c.jugadores.includes(j.id)}">
          <b>${esc(j.dorsal || '–')}</b><span>${esc(j.nombre || 'Sin nombre')}</span></button>`).join('')}</div>`
        : '<p class="muted">Aún no has creado la plantilla del equipo.</p>'}
      <div class="fila">
        <button type="button" class="btn peq" data-acc="editar-plantilla">${disponibles.length ? 'Editar plantilla' : '＋ Crear plantilla'}</button>
        ${sel.length ? '<button type="button" class="btn peq" data-acc="limpiar-jug">Quitar todos</button>' : ''}
      </div>
    </details>`;
}

function htmlEditor(c) {
  const lista = ordenVisible();
  const pos = lista.indexOf(c);
  const enListas = P.listas.filter((l) => l.clips.includes(c.id));
  const k = cat(c.cat);
  return `
    <div class="ed-cab">
      <button type="button" class="btn peq" data-acc="cerrar-editor">← Cortes</button>
      <span class="espacio"></span>
      <button type="button" class="btn icono peq" data-acc="ed-ant" title="Corte anterior" ${pos > 0 ? '' : 'disabled'}>‹</button>
      <span class="muted">${pos + 1} / ${lista.length}</span>
      <button type="button" class="btn icono peq" data-acc="ed-sig" title="Corte siguiente" ${pos >= 0 && pos < lista.length - 1 ? '' : 'disabled'}>›</button>
    </div>
    <label class="campo"><span>Nombre del corte</span>
      <input data-ed="nombre" value="${esc(c.nombre)}" placeholder="${esc(k.nombre)} · ${fmt(c.marca ?? c.inicio, false)}" maxlength="120"></label>
    <label class="campo"><span>Categoría</span>
      <select data-ed="cat">${P.panel.map((o) => `<option value="${o.id}" ${o.id === c.cat ? 'selected' : ''}>${esc(o.nombre)}</option>`).join('')}</select></label>

    ${htmlJugadoresCorte(c)}

    <div class="bloque">
      <div class="recorte" id="recorte" title="Arrastra los extremos para recortar o alargar. Si arrastras más allá del borde, la barra se amplía.">
        <div class="rc-sel" id="rc-sel"><span class="rc-asa" data-asa="inicio"></span><span class="rc-asa" data-asa="fin"></span></div>
        <div class="rc-cabezal" id="rc-cabezal"></div>
      </div>
      <div class="rc-escala"><span id="rc-a"></span><span id="rc-b"></span></div>
      <div class="tiempos">
        ${['inicio', 'fin'].map((x) => `<div class="tiempo-ed">
          <span class="te-et">${x === 'inicio' ? 'Inicio' : 'Fin'}</span>
          <button type="button" class="btn peq" data-ajuste="${x}" data-d="-5" title="5 s antes">−5</button>
          <button type="button" class="btn icono peq" data-ajuste="${x}" data-d="-0.5" title="0,5 s antes">−</button>
          <input data-ed="${x}" value="${fmt(c[x])}" aria-label="${x}">
          <button type="button" class="btn icono peq" data-ajuste="${x}" data-d="0.5" title="0,5 s después">+</button>
          <button type="button" class="btn peq" data-ajuste="${x}" data-d="5" title="5 s después">+5</button>
          <button type="button" class="btn peq" data-fijar="${x}" title="Usar el momento actual del vídeo">Aquí</button>
        </div>`).join('')}
        <div class="duracion">Duración <b id="ed-dur">${(c.fin - c.inicio).toFixed(1)} s</b></div>
      </div>
      <div class="fila">
        <button type="button" class="btn prim" data-acc="rep-clip">▶ Reproducir corte</button>
        <label class="chk"><input type="checkbox" data-ed="bucle" ${rep.bucle ? 'checked' : ''}> En bucle</label>
      </div>
      <div class="fila ver-fuera">
        <button type="button" class="btn peq" data-acc="ver-antes" title="Reproduce desde 10 s antes del inicio">◀ Ver lo anterior</button>
        <button type="button" class="btn peq" data-acc="ver-despues" title="Sigue reproduciendo después del final">Ver lo siguiente ▶</button>
        <span class="muted">y pulsa «Aquí» para ampliar</span>
      </div>
    </div>

    <label class="campo"><span>Notas</span><textarea data-ed="nota" rows="3" placeholder="Qué pasa, qué corregir…">${esc(c.nota)}</textarea></label>

    <h4 class="grupo">Dibujos</h4>
    ${c.anotaciones.length ? `<ul class="anotaciones">${c.anotaciones.map((a) => `
      <li data-anot="${a.id}">
        <div class="an-fila">
          <button type="button" class="link" data-acc="ir-anot" title="Ir a este fotograma">${fmt(a.t)}</button>
          <span>${a.formas.length} ${a.formas.length === 1 ? 'dibujo' : 'dibujos'}</span>
          <span class="espacio"></span>
          <button type="button" class="btn peq" data-acc="editar-anot">Editar</button>
          <button type="button" class="btn icono peq peligro" data-acc="borrar-anot" title="Borrar">✕</button>
        </div>
        <div class="an-fila an-tiempos">
          <label title="Segundos que la imagen se queda congelada mostrando el dibujo">Imagen congelada <input type="number" data-anot-k="pausa" value="${a.pausa}" min="0" max="120" step="0.5"> s</label>
          <label title="Segundos que el dibujo sigue en pantalla después, con el vídeo en marcha">Después, en movimiento <input type="number" data-anot-k="visible" value="${a.visible}" min="0" max="120" step="0.5"> s</label>
          <span class="muted an-total">En pantalla ${+(a.pausa + a.visible).toFixed(1)} s</span>
        </div>
      </li>`).join('')}</ul>` : '<p class="muted">Pon el vídeo en el fotograma que quieras explicar y pulsa «Dibujar». Al reproducir, la imagen se detendrá ahí mostrando los dibujos.</p>'}
    <button type="button" class="btn" data-acc="dibujar">✎ Dibujar en el fotograma actual</button>

    <h4 class="grupo">Listas de reproducción</h4>
    <div class="chips">${enListas.map((l) => `<span class="chip">${esc(l.nombre)} <button type="button" data-acc="quitar-de-lista" data-lista="${l.id}" title="Quitar de la lista">✕</button></span>`).join('') || '<span class="muted">En ninguna lista.</span>'}</div>
    <select data-acc="a-lista-uno" aria-label="Añadir a lista"><option value="">Añadir a lista…</option>
      ${P.listas.filter((l) => !l.clips.includes(c.id)).map((l) => `<option value="${l.id}">${esc(l.nombre)}</option>`).join('')}<option value="__nueva">＋ Nueva lista…</option></select>

    <div class="fila sep">
      <button type="button" class="btn" data-acc="exp-clip">Exportar vídeo</button>
      <button type="button" class="btn" data-acc="duplicar-clip">Duplicar</button>
      <span class="espacio"></span>
      <button type="button" class="btn peligro" data-acc="borrar-clip">Borrar corte</button>
    </div>`;
}

let recorteRango = null;
function rangoInicial(c) {
  const d = isFinite(v.duration) ? v.duration : c.fin + 60;
  const margen = Math.max(15, c.fin - c.inicio);
  return { id: c.id, a: Math.max(0, c.inicio - margen), b: Math.min(d, c.fin + margen) };
}

function pintarRecorte() {
  const c = clipAbierto;
  if (!$('#recorte') || !c) return;
  if (!recorteRango || recorteRango.id !== c.id) recorteRango = rangoInicial(c);
  recorteRango.a = Math.min(recorteRango.a, c.inicio);
  recorteRango.b = Math.max(recorteRango.b, c.fin);
  const { a, b } = recorteRango;
  const pct = (t) => ((t - a) / (b - a || 1)) * 100;
  $('#rc-sel').style.left = pct(c.inicio) + '%';
  $('#rc-sel').style.width = pct(c.fin) - pct(c.inicio) + '%';
  $('#rc-sel').style.setProperty('--c', cat(c.cat).color);
  $('#rc-a').textContent = fmt(a, false);
  $('#rc-b').textContent = fmt(b, false);
  $('[data-ed=inicio]').value = fmt(c.inicio);
  $('[data-ed=fin]').value = fmt(c.fin);
  $('#ed-dur').textContent = (c.fin - c.inicio).toFixed(1) + ' s';
}

function ajustarClip(c, campo, valor) {
  const d = isFinite(v.duration) ? v.duration : Infinity;
  if (campo === 'inicio') c.inicio = r2(Math.max(0, Math.min(valor, c.fin - 0.5)));
  else c.fin = r2(Math.min(d, Math.max(valor, c.inicio + 0.5)));
  if (c.marca != null && (c.marca < c.inicio || c.marca > c.fin)) {
    c.marca = r2((c.inicio + c.fin) / 2);
    c.miniatura = null;
    colaMiniaturas();
  }
  guardar();
  pintarRecorte();
  pintarLinea();
  pintarAviso();
}

// Arrastre de los extremos del recorte: se puede arrastrar más allá de la barra para alargar el corte.
let asa = null;
let escalaAsa = null;
lateral.addEventListener('pointerdown', (e) => {
  const h = e.target.closest('[data-asa]');
  if (!h || !clipAbierto) return;
  e.preventDefault();
  asa = h.dataset.asa;
  // La escala (segundos por píxel) se fija al empezar a arrastrar: fuera de la barra, el corte crece a ese ritmo.
  const bx = $('#recorte').getBoundingClientRect();
  escalaAsa = { a: recorteRango.a, b: recorteRango.b, left: bx.left, w: bx.width };
  h.setPointerCapture(e.pointerId);
  v.pause();
  congelado = null;
});
lateral.addEventListener('pointermove', (e) => {
  if (!asa) return;
  const { a, b, left, w } = escalaAsa;
  const t = a + ((e.clientX - left) / w) * (b - a);
  ajustarClip(clipAbierto, asa, t);
  irA(clipAbierto[asa], true);
});
lateral.addEventListener('pointerup', () => {
  if (!asa) return;
  asa = null;
  // Reajusta la barra para que el corte quede centrado con margen a ambos lados.
  recorteRango = rangoInicial(clipAbierto);
  pintarRecorte();
});

function abrirEditor(c, auto = true) {
  clipAbierto = c;
  pestana = 'cortes';
  recorteRango = null;
  pintarLateral();
  reproducirClip(c, { auto });
  pintarAviso();
}

function cerrarEditor(repintar = true) {
  if (editor.activo) terminarDibujo();
  clipAbierto = null;
  salirModo(false);
  if (repintar) pintarTodo();
  else { pintarAviso(); pintarLinea(); }
}

// ---------------------------------------------------------------------------
// Listas de reproducción
// ---------------------------------------------------------------------------
function htmlListas() {
  const sonando = rep.modo === 'lista' ? rep.lista : null;
  return `
    <div class="ayuda-linea"><span>Agrupa cortes para verlos seguidos o exportarlos en un solo vídeo. Se añaden desde la pestaña <b>Cortes</b>.</span>
      <button type="button" class="btn peq prim" data-acc="nueva-lista">＋ Nueva lista</button></div>
    ${P.listas.length ? P.listas.map((l) => {
      const cs = clipsDeLista(l);
      return `<section class="lista${sonando === l ? ' sonando' : ''}" data-lista="${l.id}">
        <div class="lista-cab">
          <input data-campo="lista-nombre" value="${esc(l.nombre)}" aria-label="Nombre de la lista">
          <small class="muted">${cs.length} cortes · ${fmt(duracionTotal(cs), false)}</small>
        </div>
        <div class="fila">
          <button type="button" class="btn peq prim" data-acc="rep-lista" ${cs.length ? '' : 'disabled'}>▶ Reproducir</button>
          <button type="button" class="btn peq" data-acc="exp-lista" ${cs.length ? '' : 'disabled'}>Exportar vídeo</button>
          <span class="espacio"></span>
          <button type="button" class="btn peq peligro" data-acc="borrar-lista">Borrar lista</button>
        </div>
        ${cs.length ? `<ol class="cortes lista-items">${cs.map((c, i) => itemCorte(c, {
          check: false,
          extra: `<span class="orden">
            <button type="button" class="btn icono peq" data-acc="lista-subir" data-i="${i}" title="Subir" ${i ? '' : 'disabled'}>↑</button>
            <button type="button" class="btn icono peq" data-acc="lista-bajar" data-i="${i}" title="Bajar" ${i < cs.length - 1 ? '' : 'disabled'}>↓</button>
            <button type="button" class="btn icono peq" data-acc="lista-quitar" data-i="${i}" title="Quitar de la lista">✕</button></span>`,
        }).replace('<li class="corte', `<li draggable="true" data-i="${i}" class="${sonando === l && rep.i === i ? 'actual ' : ''}corte`)).join('')}</ol>`
          : '<p class="muted">Lista vacía. En «Cortes», marca los que quieras y elige «Añadir a lista».</p>'}
      </section>`;
    }).join('') : '<div class="vacio">No hay listas. Crea una, o selecciona cortes en la pestaña «Cortes» y elige «Añadir a lista».</div>'}`;
}

async function nuevaLista(ids = []) {
  const nombre = await pedirTexto('Nueva lista de reproducción', `Lista ${P.listas.length + 1}`, { aceptar: 'Crear', ayuda: 'Por ejemplo: «Salidas de presión», «Errores en defensa», «Para el vídeo del martes».' });
  if (nombre === null) return null;
  const l = { id: uid(), nombre: nombre.trim() || 'Lista', clips: [...ids] };
  P.listas.push(l);
  guardar();
  pintarContadores();
  return l;
}

function anadirALista(l, ids) {
  const antes = l.clips.length;
  for (const id of ids) if (!l.clips.includes(id)) l.clips.push(id);
  guardar();
  toast(`${l.clips.length - antes} añadidos a «${l.nombre}»`);
}

// ---------------------------------------------------------------------------
// Eventos del panel lateral
// ---------------------------------------------------------------------------
lateral.addEventListener('click', async (e) => {
  const tj = e.target.closest('[data-toggle-jug]');
  if (tj && clipAbierto) {
    const id = tj.dataset.toggleJug;
    const js = clipAbierto.jugadores;
    js.includes(id) ? js.splice(js.indexOf(id), 1) : js.push(id);
    guardar();
    const sc = lateral.scrollTop;
    lateral.querySelector('details.jugadores').outerHTML = htmlJugadoresCorte(clipAbierto);
    lateral.scrollTop = sc;
    return;
  }

  const b = e.target.closest('[data-acc],[data-ajuste],[data-fijar]');
  const acc = b?.dataset.acc;

  // Clic en un corte (no en sus botones ni casillas) → abrir editor
  if (!b && !e.target.closest('input,select,textarea,label,summary,details')) {
    const li = e.target.closest('[data-clip]');
    if (li) {
      const c = P.clips.find((x) => x.id === li.dataset.clip);
      const lid = li.closest('[data-lista]')?.dataset.lista;
      if (lid) {
        const l = P.listas.find((x) => x.id === lid);
        return reproducirClip(c, { lista: l, i: +li.dataset.i });
      }
      return abrirEditor(c);
    }
  }
  if (!b) return;

  if (b.dataset.ajuste) {
    const x = b.dataset.ajuste;
    ajustarClip(clipAbierto, x, clipAbierto[x] + +b.dataset.d);
    v.pause();
    congelado = null;
    return irA(clipAbierto[x], true);
  }
  if (b.dataset.fijar) return ajustarClip(clipAbierto, b.dataset.fijar, v.currentTime);

  const idLista = b.closest('[data-lista]')?.dataset.lista;
  const lista = P.listas.find((l) => l.id === idLista);
  const anotId = b.closest('[data-anot]')?.dataset.anot;
  const c = clipAbierto;

  switch (acc) {
    // Cortes
    case 'rep-cat': {
      const cs = clipsFiltrados().filter((x) => x.cat === b.dataset.cat);
      return reproducirLista({ id: 'tmp', nombre: cat(b.dataset.cat).nombre, clips: cs.map((x) => x.id) });
    }
    case 'rep-sel': return reproducirLista({ id: 'tmp', nombre: 'Selección', clips: ordenVisible().filter((x) => seleccion.has(x.id)).map((x) => x.id) });
    case 'exp-sel': return exportar(ordenVisible().filter((x) => seleccion.has(x.id)), `${P.nombre} - seleccion`);
    case 'borrar-sel':
      if (!confirm(`¿Borrar ${seleccion.size} cortes? También se quitan de las listas.`)) return;
      return borrarClips([...seleccion]);

    // Editor
    case 'cerrar-editor': return cerrarEditor();
    case 'ed-ant':
    case 'ed-sig': {
      const l = ordenVisible();
      const n = l[l.indexOf(c) + (acc === 'ed-ant' ? -1 : 1)];
      if (n) abrirEditor(n);
      return;
    }
    case 'rep-clip': return reproducirClip(c);
    case 'ver-antes':
      congelado = null;
      irA(Math.max(0, c.inicio - 10));
      return v.play().catch(() => {});
    case 'ver-despues':
      congelado = null;
      irA(c.fin + 0.05);
      return v.play().catch(() => {});
    case 'editar-plantilla': return abrirPlantilla();
    case 'limpiar-jug': c.jugadores = []; guardar(); break;
    case 'dibujar': return empezarDibujo(c, null);
    case 'ir-anot': {
      const a = c.anotaciones.find((x) => x.id === anotId);
      v.pause(); congelado = null; irA(a.t, true);
      return;
    }
    case 'editar-anot': return empezarDibujo(c, c.anotaciones.find((x) => x.id === anotId));
    case 'borrar-anot':
      if (!confirm('¿Borrar este dibujo?')) return;
      c.anotaciones = c.anotaciones.filter((x) => x.id !== anotId);
      guardar();
      break;
    case 'quitar-de-lista': {
      const l = P.listas.find((x) => x.id === b.dataset.lista);
      l.clips = l.clips.filter((id) => id !== c.id);
      guardar();
      break;
    }
    case 'exp-clip': return exportar([c], `${P.nombre} - ${c.nombre || cat(c.cat).nombre} ${fmt(c.marca ?? c.inicio, false).replace(':', 'm')}s`);
    case 'duplicar-clip': {
      const copia = { ...structuredClone(c), id: uid(), creado: Date.now(), anotaciones: c.anotaciones.map((a) => ({ ...structuredClone(a), id: uid() })) };
      if (copia.nombre) copia.nombre += ' (copia)';
      P.clips.push(copia);
      guardar();
      toast('Corte duplicado');
      pintarPanel();
      return abrirEditor(copia, false);
    }
    case 'borrar-clip':
      if (!confirm('¿Borrar este corte? También se quita de las listas.')) return;
      return borrarClips([c.id]);

    // Listas
    case 'nueva-lista': await nuevaLista(); break;
    case 'rep-lista': return reproducirLista(lista);
    case 'exp-lista': return exportar(clipsDeLista(lista), lista.nombre);
    case 'borrar-lista':
      if (!confirm(`¿Borrar la lista «${lista.nombre}»? Los cortes no se borran.`)) return;
      P.listas = P.listas.filter((l) => l !== lista);
      if (rep.lista === lista) salirModo(false);
      guardar();
      pintarContadores();
      break;
    case 'lista-subir':
    case 'lista-bajar':
    case 'lista-quitar': {
      const cs = clipsDeLista(lista).map((x) => x.id);
      const i = +b.dataset.i;
      if (acc === 'lista-quitar') cs.splice(i, 1);
      else { const j = acc === 'lista-subir' ? i - 1 : i + 1; [cs[i], cs[j]] = [cs[j], cs[i]]; }
      lista.clips = cs;
      guardar();
      break;
    }
    default: return;
  }
  pintarLateral();
});

// El desplegable de jugadores recuerda si estaba abierto.
lateral.addEventListener('toggle', (e) => {
  if (e.target.matches?.('details.jugadores')) jugAbierto = e.target.open;
}, true);

lateral.addEventListener('change', async (e) => {
  const t = e.target;
  // Selección de cortes
  if (t.dataset.sel) {
    t.checked ? seleccion.add(t.dataset.sel) : seleccion.delete(t.dataset.sel);
    return pintarLateral();
  }
  if (t.dataset.selCat) {
    const ids = clipsFiltrados().filter((c) => c.cat === t.dataset.selCat).map((c) => c.id);
    ids.forEach((id) => (t.checked ? seleccion.add(id) : seleccion.delete(id)));
    return pintarLateral();
  }
  if (t.dataset.acc === 'sel-todo') {
    seleccion = t.checked ? new Set(clipsFiltrados().map((c) => c.id)) : new Set();
    return pintarLateral();
  }
  if (t.dataset.acc === 'a-lista' || t.dataset.acc === 'a-lista-uno') {
    const ids = t.dataset.acc === 'a-lista' ? ordenVisible().filter((c) => seleccion.has(c.id)).map((c) => c.id) : [clipAbierto.id];
    if (t.value === '__nueva') {
      const l = await nuevaLista(ids);
      if (l) toast(`Lista «${l.nombre}» creada con ${ids.length} cortes`);
    } else if (t.value) anadirALista(P.listas.find((l) => l.id === t.value), ids);
    return pintarLateral();
  }
  if (t.dataset.f && t.dataset.f !== 'texto') {
    filtros[t.dataset.f] = t.value;
    return pintarLateral();
  }
  // Editor de corte
  if (t.dataset.ed === 'cat') {
    clipAbierto.cat = t.value;
    guardar();
    pintarLinea();
    pintarAviso();
    pintarPanel();
    return pintarRecorte();
  }
  if (t.dataset.ed === 'bucle') { rep.bucle = t.checked; return; }
  if (t.dataset.ed === 'inicio' || t.dataset.ed === 'fin') {
    const s = leerTiempo(t.value);
    if (isNaN(s)) { toast('Escribe el tiempo como 12:34.5'); return pintarRecorte(); }
    return ajustarClip(clipAbierto, t.dataset.ed, s);
  }
});

lateral.addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.f === 'texto') {
    filtros.texto = t.value;
    const pos = t.selectionStart;
    pintarLateral();
    const n = lateral.querySelector('[data-f=texto]');
    n.focus();
    n.setSelectionRange(pos, pos);
    return;
  }
  if (t.dataset.ed === 'nota') { clipAbierto.nota = t.value; guardar(); return; }
  if (t.dataset.ed === 'nombre') { clipAbierto.nombre = t.value; guardar(); pintarAviso(); return; }
  if (t.dataset.anotK) {
    const a = clipAbierto.anotaciones.find((x) => x.id === t.closest('[data-anot]').dataset.anot);
    a[t.dataset.anotK] = Math.max(0, parseFloat(t.value.replace(',', '.')) || 0);
    guardar();
    t.closest('[data-anot]').querySelector('.an-total').textContent = `En pantalla ${+(a.pausa + a.visible).toFixed(1)} s`;
    return;
  }
  if (t.dataset.campo === 'lista-nombre') {
    P.listas.find((l) => l.id === t.closest('[data-lista]').dataset.lista).nombre = t.value;
    guardar();
  }
});

// Arrastrar para reordenar dentro de una lista
let arrastreLista = null;
lateral.addEventListener('dragstart', (e) => {
  const li = e.target.closest('li[data-i]');
  if (!li) return;
  arrastreLista = { lista: li.closest('[data-lista]').dataset.lista, i: +li.dataset.i };
  e.dataTransfer.effectAllowed = 'move';
  li.classList.add('arrastrando');
});
lateral.addEventListener('dragover', (e) => {
  if (!arrastreLista) return;
  const li = e.target.closest('li[data-i]');
  if (li && li.closest('[data-lista]').dataset.lista === arrastreLista.lista) e.preventDefault();
});
lateral.addEventListener('drop', (e) => {
  const li = e.target.closest('li[data-i]');
  if (!arrastreLista || !li) return;
  e.preventDefault();
  const l = P.listas.find((x) => x.id === arrastreLista.lista);
  const cs = clipsDeLista(l).map((c) => c.id);
  const [mov] = cs.splice(arrastreLista.i, 1);
  cs.splice(+li.dataset.i, 0, mov);
  l.clips = cs;
  arrastreLista = null;
  guardar();
  pintarLateral();
});
lateral.addEventListener('dragend', () => { arrastreLista = null; $$('.arrastrando').forEach((x) => x.classList.remove('arrastrando')); });

// ---------------------------------------------------------------------------
// Dibujo
// ---------------------------------------------------------------------------
const barra = $('#barra-dibujo');

function empezarDibujo(clip, anot) {
  if (!videoListo()) return;
  if (sinCors) toast('Aviso: con este vídeo por URL no se podrá exportar el resultado');
  v.pause();
  congelado = null;
  if (anot) irA(anot.t, true);
  const t = anot ? anot.t : v.currentTime;
  if (!anot && (t < clip.inicio - 0.05 || t > clip.fin + 0.05)) {
    if (!confirm(`El fotograma actual (${fmt(t)}) está fuera del corte. ¿Ampliar el corte para incluirlo?`)) return;
    if (t < clip.inicio) clip.inicio = r2(Math.max(0, t - 1));
    else clip.fin = r2(Math.min(v.duration, t + 2));
    pintarRecorte();
    pintarLinea();
  }
  dib = { clip, anot, t };
  editor.activar(anot ? structuredClone(anot.formas) : []);
  $('#bd-pausa').value = anot ? anot.pausa : 3;
  $('#bd-visible').value = anot ? anot.visible : 1;
  marcarHerramienta();
  barra.hidden = false;
  $('#controles').classList.add('bloqueado');
  document.body.classList.add('modo-dibujo');
}

function terminarDibujo() {
  editor.desactivar();
  dib = null;
  barra.hidden = true;
  $('#controles').classList.remove('bloqueado');
  document.body.classList.remove('modo-dibujo');
}

function guardarDibujo() {
  const { clip, anot, t } = dib;
  editor.cancelarEnCurso();
  const formas = editor.formas;
  const pausa = Math.max(0, parseFloat($('#bd-pausa').value) || 0);
  const visible = Math.max(0, parseFloat($('#bd-visible').value) || 0);
  if (!formas.length) {
    if (anot) clip.anotaciones = clip.anotaciones.filter((a) => a !== anot);
  } else if (anot) Object.assign(anot, { formas, pausa, visible });
  else clip.anotaciones.push({ id: uid(), t: r2(t), pausa, visible, formas });
  clip.anotaciones.sort((a, b) => a.t - b.t);
  guardar();
  terminarDibujo();
  // Marca la anotación como ya vista para que no se dispare al instante.
  disparadas = new Set(clip.anotaciones.filter((a) => a.t <= v.currentTime + 0.01).map((a) => a.id));
  pintarLateral();
  toast('Dibujo guardado');
}

function marcarHerramienta() {
  $$('[data-herr]', barra).forEach((b) => b.classList.toggle('activa', b.dataset.herr === editor.herr));
  $$('[data-color]', barra).forEach((b) => b.classList.toggle('activa', b.dataset.color === editor.color));
  $('#bd-color').value = editor.color;
  $('#bd-grosor').value = editor.g;
  $('#bd-disc').checked = editor.disc;
  capa.dataset.herr = editor.herr;
}

barra.addEventListener('click', (e) => {
  const h = e.target.closest('[data-herr]');
  if (h) { editor.cancelarEnCurso(); editor.herr = h.dataset.herr; return marcarHerramienta(); }
  const c = e.target.closest('[data-color]');
  if (c) { editor.estilo('color', c.dataset.color); return marcarHerramienta(); }
});
$('#bd-color').addEventListener('input', (e) => { editor.estilo('color', e.target.value); marcarHerramienta(); });
$('#bd-grosor').addEventListener('input', (e) => editor.estilo('g', +e.target.value));
$('#bd-disc').addEventListener('change', (e) => editor.estilo('disc', e.target.checked));
$('#bd-deshacer').addEventListener('click', () => editor.deshacer());
$('#bd-borrar').addEventListener('click', () => editor.borrarSeleccion());
$('#bd-vaciar').addEventListener('click', () => editor.vaciar());
$('#bd-cancelar').addEventListener('click', terminarDibujo);
$('#bd-guardar').addEventListener('click', guardarDibujo);

const TECLAS_HERR = { v: 'mover', p: 'libre', a: 'flecha', l: 'linea', c: 'circulo', f: 'foco', r: 'rect', z: 'zona', t: 'texto' };

// ---------------------------------------------------------------------------
// Exportar vídeo
// ---------------------------------------------------------------------------
function exportar(clips, nombre) {
  if (!clips.length) return toast('No hay cortes que exportar');
  if (!videoListo()) return toast('Primero carga el vídeo');
  if (!puedeExportar()) return alert('Este navegador no permite exportar vídeo. Usa Chrome, Edge o Firefox actualizados.');
  if (sinCors) return alert('Este vídeo se ha cargado desde una dirección que no permite exportarlo. Descárgalo y ábrelo como archivo.');
  v.pause();
  const total = duracionTotal(clips);
  const caja = abrirModal(`
    <h3>Exportar «${esc(nombre)}»</h3>
    <p>${clips.length} ${clips.length === 1 ? 'corte' : 'cortes'} · ${fmt(total, false)} con las pausas de los dibujos.</p>
    <p class="muted">Se graba en tiempo real, así que tarda lo mismo que dura. Mantén esta pestaña abierta y visible mientras tanto.</p>
    <label class="chk"><input type="checkbox" id="exp-rot" checked> Rótulo con la categoría y el minuto</label>
    <div id="exp-progreso" hidden><progress id="exp-barra" max="1" value="0"></progress><p id="exp-txt" class="muted"></p></div>
    <div class="fila der"><button type="button" class="btn" id="exp-cancelar">Cancelar</button><button type="button" class="btn prim" id="exp-empezar">Empezar</button></div>`);
  const ctrl = new AbortController();
  modal.dataset.fijo = '1';
  modal.onCerrar = () => { ctrl.abort(); delete modal.dataset.fijo; };
  caja.querySelector('#exp-cancelar').onclick = cerrarModal;
  caja.querySelector('#exp-empezar').onclick = async (ev) => {
    ev.target.disabled = true;
    caja.querySelector('#exp-rot').disabled = true;
    caja.querySelector('#exp-progreso').hidden = false;
    try {
      const { blob, extension } = await exportarVideo({
        src: fuente.url,
        cors: !fuente.local,
        clips,
        categoria: (c) => ({ ...cat(c.cat), nombre: c.nombre || cat(c.cat).nombre }),
        rotulos: caja.querySelector('#exp-rot').checked,
        senal: ctrl.signal,
        alProgreso: (f, txt) => {
          caja.querySelector('#exp-barra').value = f;
          caja.querySelector('#exp-txt').textContent = `${txt} · ${Math.round(f * 100)} %`;
        },
      });
      descargar(blob, `${nombreArchivo(nombre)}.${extension}`);
      toast('Vídeo exportado');
      cerrarModal();
    } catch (err) {
      if (err.name !== 'AbortError') {
        alert('No se pudo exportar: ' + err.message);
        cerrarModal();
      }
    }
  };
}

// ---------------------------------------------------------------------------
// Ayuda
// ---------------------------------------------------------------------------
$('#btn-ayuda').addEventListener('click', () => {
  abrirModal(`
    <h3>Cómo se usa</h3>
    <ol class="pasos">
      <li><b>Panel de análisis</b> (debajo del vídeo): reproduce el partido y pulsa el botón de la acción (o su tecla). Se guarda un corte con los segundos de antes y después configurados. Con «Editar panel» cambias botones, teclas y segundos.</li>
      <li><b>Cortes:</b> aparecen ordenados por categoría o por minuto. Haz clic en uno para ponerle nombre, recortarlo o alargarlo, cambiar su categoría, añadir notas, marcar los jugadores implicados y dibujar.</li>
      <li><b>Tamaño:</b> arrastra las barras entre el vídeo y el menú, o entre el vídeo y el panel, para agrandar lo que necesites. Doble clic en la barra vertical oculta o muestra el menú.</li>
      <li><b>Plantilla:</b> con el botón «Plantilla» de arriba das de alta a los jugadores del equipo una sola vez; sirve para todos los análisis.</li>
      <li><b>Dibujos:</b> en el editor de un corte, para el vídeo donde quieras y pulsa «Dibujar». Flechas, círculos bajo los jugadores, foco (sombrea el resto), zonas, texto… Al reproducir, la imagen se congela ahí los segundos indicados y el dibujo puede seguir unos segundos más con el vídeo en marcha.</li>
      <li><b>Listas:</b> selecciona cortes y añádelos a una lista. Reprodúcela entera o expórtala como un único vídeo con los dibujos.</li>
    </ol>
    <h4>Atajos de teclado</h4>
    <table class="atajos">
      <tr><td><kbd>Espacio</kbd></td><td>Reproducir / pausa</td></tr>
      <tr><td><kbd>←</kbd> <kbd>→</kbd></td><td>2 s atrás / adelante (con <kbd>Mayús</kbd>, 10 s)</td></tr>
      <tr><td><kbd>,</kbd> <kbd>.</kbd></td><td>Fotograma anterior / siguiente</td></tr>
      <tr><td><kbd>M</kbd></td><td>Silenciar</td></tr>
      <tr><td>Teclas del panel</td><td>Guardar la acción</td></tr>
      <tr><td><kbd>Esc</kbd></td><td>Anular jugadas «inicio y fin» abiertas</td></tr>
      <tr><td colspan="2"><b>Al dibujar:</b> <kbd>V</kbd> mover, <kbd>P</kbd> lápiz, <kbd>A</kbd> flecha, <kbd>L</kbd> línea, <kbd>C</kbd> círculo, <kbd>F</kbd> foco, <kbd>R</kbd> rectángulo, <kbd>Z</kbd> zona, <kbd>T</kbd> texto, <kbd>Supr</kbd> borrar, <kbd>Ctrl</kbd>+<kbd>Z</kbd> deshacer, <kbd>Intro</kbd> cerrar zona.</td></tr>
    </table>
    <p class="muted">Todo se guarda en este navegador. Usa «Exportar análisis» para hacer copia de seguridad.</p>
    <div class="fila der"><button type="button" class="btn prim" data-cerrar>Entendido</button></div>`).querySelector('[data-cerrar]').onclick = cerrarModal;
});

// ---------------------------------------------------------------------------
// Teclado
// ---------------------------------------------------------------------------
document.addEventListener('keydown', (e) => {
  if (!modal.hidden) {
    if (e.key === 'Escape' && !modal.dataset.fijo) cerrarModal();
    return;
  }
  if (!P || $('#estudio').hidden) return;
  const enCampo = e.target.matches('input:not([type=checkbox]):not([type=range]):not([type=color]), textarea, select');

  if (editor.activo) {
    if (enCampo) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); editor.deshacer(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); editor.borrarSeleccion(); return; }
    if (e.key === 'Enter') { editor.cerrarZona(); return; }
    if (e.key === 'Escape') { if (!editor.cancelarEnCurso()) terminarDibujo(); return; }
    if (TECLAS_HERR[k]) { editor.cancelarEnCurso(); editor.herr = TECLAS_HERR[k]; marcarHerramienta(); }
    return;
  }
  if (enCampo || e.ctrlKey || e.metaKey || e.altKey) return;

  switch (e.key) {
    case ' ': e.preventDefault(); alternar(); return;
    case 'ArrowLeft': e.preventDefault(); saltar(e.shiftKey ? -10 : -2); return;
    case 'ArrowRight': e.preventDefault(); saltar(e.shiftKey ? 10 : 2); return;
    case ',': fotograma(-1); return;
    case '.': fotograma(1); return;
    case 'Escape':
      if (pendientes.size) { pendientes.clear(); pintarLinea(); pintarPanel(); toast('Jugadas abiertas anuladas'); }
      return;
  }
  const k = e.key.toLowerCase();
  if (k === 'm') { v.muted = !v.muted; return; }
  const cat2 = P.panel.find((x) => x.tecla && x.tecla.toLowerCase() === k);
  if (cat2) { e.preventDefault(); marcar(cat2); }
});

// Tras pulsar un botón con el ratón, quitarle el foco para que el espacio controle el vídeo.
document.addEventListener('pointerup', (e) => {
  const b = e.target.closest?.('button');
  if (b && !b.closest('.modal')) setTimeout(() => b.blur(), 0);
});

window.addEventListener('beforeunload', () => { if (P) guardar(true); });

// ---------------------------------------------------------------------------
// Arranque
// ---------------------------------------------------------------------------
const divisores = iniciarDivisores({ trabajo: $('#trabajo'), escena: $('#escena'), divV: $('#div-v'), divH: $('#div-h'), panel: $('#panel-etiquetas') });
requestAnimationFrame(bucle);
almacen.leerAjuste('plantilla').then((p) => { if (Array.isArray(p)) plantilla = p; }).catch(() => {});
pintarInicio().catch((e) => {
  $('#lista-proyectos').innerHTML = `<div class="vacio">No se puede guardar en este navegador (${esc(e.message)}). Prueba fuera del modo incógnito.</div>`;
});
