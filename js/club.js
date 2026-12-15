// Gestión del equipo: selección de equipo, calendario, eventos (partido,
// entrenamiento, pliegues), plantilla, semanas y ejercicios. El editor de vídeo
// (app.js) es la sección «Análisis de vídeo».
import { almacen, almacenLocal } from './almacen.js?v=2026-12-15.9';
import { nube, pedirAcceso, htmlCuenta, accionCuenta, pintarCompartir, ofrecerSubida, abrirActivacion } from './acceso.js?v=2026-12-15.9';
import { deducir as repoGitHub } from './github.js?v=2026-12-15.9';
import { $, $$, esc, uid, fmt } from './util.js?v=2026-12-15.9';
import {
  modal, abrirModal, cerrarModal, aviso, POSICIONES, ordenDorsal, avatarJug, reducirImagen,
  iso, deIso, sumarDias, lunesDe, hoy, semanaIso, MESES, DIAS, fechaLarga, fechaCorta, edad, anioNac, lesionActual,
} from './ui.js?v=2026-12-15.9';
import { mostrarAnalisis, crearAnalisis, abrirProyecto } from './app.js?v=2026-12-15.9';
import { svgPista, editorPizarra } from './pizarra.js?v=2026-12-15.9';
import { leerCalendarioPdf, equipoParecido, claveNombre } from './calendario-pdf.js?v=2026-12-15.9';
import { leerMinutosPdf } from './minutos-pdf.js?v=2026-12-15.9';
import { htmlPizarraVista, montarPizarra, pararPizarra } from './pizarra-vista.js?v=2026-12-15.9';

// ---------------------------------------------------------------------------
// Catálogos
// ---------------------------------------------------------------------------
const TIPOS_EV = {
  partido: { nombre: 'Partido', color: '#c00000', hora: '18:00', duracion: 40 },
  entrenamiento: { nombre: 'Entrenamiento', color: '#000000', hora: '19:00', duracion: 90 },
  pliegues: { nombre: 'Pliegues', color: '#8a847c', hora: '10:00', duracion: 60 },
};
const ICONO_EV = {
  partido: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5l4 2.9-1.5 4.6h-5L8 10.4z"/></svg>',
  entrenamiento: '<svg viewBox="0 0 24 24"><path d="M5 19L12 4l7 15z"/><path d="M8.2 12.5h7.6"/></svg>',
  pliegues: '<svg viewBox="0 0 24 24"><path d="M4 16h16M6 16v-3M10 16v-5M14 16v-3M18 16v-5"/><path d="M5 8c3-3 11-3 14 0"/></svg>',
};
const TIPOS_EJ = {
  'Calentamiento': '#facc15',
  'Técnica': '#38c6e8',
  'Táctica': '#3b82f6',
  'ABP': '#a855f7',
  'Juego reducido': '#22c55e',
  'Situación de partido': '#f97316',
  'Físico': '#ef4444',
  'Vuelta a la calma': '#94a3b8',
};
const colorTipo = (t) => TIPOS_EJ[t] || '#7591ad';
const VISTAS = ['calendario', 'analisis', 'plantilla', 'semanas', 'ejercicios', 'pizarra'];
const LATERALIDAD = ['', 'Diestro', 'Zurdo', 'Ambidiestro'];
const COLORES_EQ = ['#38c6e8', '#ffb627', '#ef4444', '#22c55e', '#a855f7', '#f1f4f7', '#3b82f6', '#f97316'];

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------
let equipos = [];
let E = null; // equipo abierto
let eventos = [];
let ejercicios = [];
let semanas = new Map(); // lunes → datos de la semana
let vista = 'calendario';
const ahora = new Date();
let mes = { y: ahora.getFullYear(), m: ahora.getMonth() };
let semanaVista = lunesDe(hoy());
const filtroEj = { texto: '', tipo: '' };
const vistaEl = $('#vista');

const activos = () => (E?.jugadores || []).filter((j) => !j.baja).sort(ordenDorsal);
const ejercicio = (id) => ejercicios.find((x) => x.id === id) || { id, nombre: '(ejercicio borrado)', tipo: '' };
const temporadaActual = () => { const y = ahora.getFullYear(); return ahora.getMonth() >= 6 ? `${y}/${String(y + 1).slice(2)}` : `${y - 1}/${String(y).slice(2)}`; };
const inicialesEq = (n) => (n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
// Escudos: cada equipo usa el de su entidad (o el suyo si no tiene entidad).
let logos = {}; // clave de entidad → imagen
const logoDe = (eq) => (claveEnt(eq.entidad) ? logos[claveEnt(eq.entidad)] : eq.escudo) || '';
const escudo = (eq) => {
  const l = logoDe(eq);
  return l ? `<span class="escudo con-logo"><img src="${l}" alt=""></span>`
    : `<span class="escudo" style="--c:${esc(eq.color || '#c00000')}"><i>${esc(inicialesEq(eq.nombre))}</i></span>`;
};
const num = (v) => (v === '' || v == null || isNaN(+v) ? '' : +v);

function tituloEv(ev) {
  if (ev.tipo === 'partido') return `${ev.condicion === 'visitante' ? 'en' : 'vs'} ${ev.rival || 'Rival'}`;
  if (ev.tipo === 'entrenamiento') return ev.titulo || ev.objGeneral || 'Entrenamiento';
  return ev.titulo || 'Pliegues';
}
// Resultado como se lee en el marcador: goles del local - goles del visitante
const resultado = (ev) => (ev.golesFavor !== '' && ev.golesFavor != null && ev.golesContra !== '' && ev.golesContra != null
  ? (ev.condicion === 'visitante' ? `${ev.golesContra}-${ev.golesFavor}` : `${ev.golesFavor}-${ev.golesContra}`) : '');
const minutosSesion = (ev) => (ev.ejercicios || []).reduce((a, it) => a + (+it.duracion || 0), 0);
const usosEjercicio = (id) => eventos.filter((ev) => ev.tipo === 'entrenamiento' && ev.ejercicios?.some((it) => it.ejercicioId === id));

function guardarEquipo() {
  if (!E) return;
  almacen.poner('equipos', E).catch((e) => aviso('No se pudo guardar: ' + e.message, '#ef4444'));
}

// ---------------------------------------------------------------------------
// Navegación: #/ (equipos) · #/<equipo>/<vista>
// ---------------------------------------------------------------------------
function ir(eqId, v = 'calendario') { location.hash = eqId ? `#/${eqId}/${v}` : '#/'; }

async function ruta() {
  const [, eqId, v] = location.hash.split('/');
  if (!eqId) return mostrarEquipos();
  if (!E || E.id !== eqId) {
    const eq = equipos.find((x) => x.id === eqId);
    if (!eq) return ir();
    await cargarEquipo(eq);
  }
  vista = VISTAS.includes(v) ? v : 'calendario';
  if (!$('#estudio').hidden) return; // el editor de vídeo está abierto
  pintarVista();
}
window.addEventListener('hashchange', ruta);

async function cargarEquipo(eq) {
  if (nube.sesion) { await nube.refrescarEquipo(eq.id); nube.presentarme(eq.id); }
  E = eq;
  E.jugadores ||= [];
  const [evs, ejs, sems] = await Promise.all(['eventos', 'ejercicios', 'semanas'].map((t) => almacen.todos(t, eq.id)));
  eventos = evs.filter((x) => x.equipoId === eq.id);
  ejercicios = ejs.filter((x) => x.equipoId === eq.id).map(completarEjercicio);
  semanas = new Map(sems.filter((x) => x.equipoId === eq.id).map((x) => [x.lunes, x]));
  // Pliegues de los otros equipos de la entidad: un jugador medido allí también tiene esa medición en su ficha.
  const deEntidad = (await Promise.all(equiposEntidad().map((o) => almacen.todos('eventos', o.id).catch(() => [])))).flat().filter((ev) => ev.equipoId !== eq.id);
  plieguesEntidad = deEntidad.filter((ev) => ev.tipo === 'pliegues');
  partidosEntidad = deEntidad.filter((ev) => ev.tipo === 'partido');
  mes = { y: ahora.getFullYear(), m: ahora.getMonth() };
  semanaVista = lunesDe(hoy());
}

// ---------------------------------------------------------------------------
// Selección de equipo
// ---------------------------------------------------------------------------
function mostrarEquipos() {
  const volviendo = !!E; // al volver de un equipo se va directo a «Elige equipo», sin la portada
  E = null;
  $('#club').hidden = true;
  $('#equipos').hidden = false;
  document.title = '40X20 FutsalHub';
  $('#cuenta').innerHTML = nube.sesion ? htmlCuenta() : repoGitHub() ? '<div class="cuenta-barra sin-cuenta"><span>Trabajas sin usuario: los datos están solo en este dispositivo.</span><span class="espacio"></span><button type="button" class="btn peq" data-cuenta="activar">Activar acceso de entrenadores</button></div>' : '';
  $('#elige-t').textContent = 'Elige equipo';
  const tarjeta = (eq) => `
    <div class="equipo-card" style="--c:${esc(eq.color)}">
      <a href="#/${eq.id}/calendario" class="eq-abrir">${escudo(eq)}<b>${esc(eq.nombre)}</b>${eq.categoria ? `<small>${esc(eq.categoria)}</small>` : ''}</a>
      <button type="button" class="btn icono peq eq-editar" data-editar-eq="${eq.id}" title="Editar equipo">✎</button>
    </div>`;
  const nuevo = '<button type="button" class="equipo-card nuevo" data-acc="nuevo-equipo"><span class="escudo"><i>＋</i></span><b>Nuevo equipo</b></button>';
  equipos.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const grupos = new Map();
  for (const eq of equipos) {
    const k = claveEnt(eq.entidad);
    if (!grupos.has(k)) grupos.set(k, { nombre: (eq.entidad || '').trim(), eqs: [] });
    grupos.get(k).eqs.push(eq);
  }
  const lista = [...grupos.entries()].sort(([a, x], [b, y]) => (!a) - (!b) || x.nombre.localeCompare(y.nombre, 'es'));
  $('#lista-equipos').innerHTML = lista.length > 1 || lista[0]?.[0]
    ? lista.map(([k, g]) => `<h3 class="entidad-t">${esc(k ? g.nombre : 'Sin entidad')}</h3>${g.eqs.map(tarjeta).join('')}`).join('') + `<h3 class="entidad-t"></h3>${nuevo}`
    : equipos.map(tarjeta).join('') + nuevo;
  if (volviendo) requestAnimationFrame(() => $('#elige').scrollIntoView());
  else if (!$('#equipos').dataset.visto) scrollTo(0, 0);
  $('#equipos').dataset.visto = '1';
}

$('#cuenta').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cuenta]');
  if (b?.dataset.cuenta === 'activar') return abrirActivacion(async () => { equipos = []; await cargarDatos(); await subirDatosLocales(true); mostrarEquipos(); });
  if (b) accionCuenta(b.dataset.cuenta, alCambiarAccesos);
});
// El administrador cambia accesos desde su panel: se recargan los equipos visibles
async function alCambiarAccesos() {
  equipos = await almacen.todos('equipos');
  if (!E) mostrarEquipos();
}

$('#lista-equipos').addEventListener('click', (e) => {
  const ed = e.target.closest('[data-editar-eq]');
  if (ed) return abrirEquipo(equipos.find((x) => x.id === ed.dataset.editarEq));
  if (e.target.closest('[data-acc=nuevo-equipo]')) abrirEquipo(null);
});

/** Marca un formulario como «guardando» (botón principal desactivado). Devuelve false si ya lo estaba. */
function ocupado(f, texto) {
  if (f.dataset.ocupado) return false;
  f.dataset.ocupado = '1';
  const b = f.querySelector('.btn.prim');
  if (b) { b.dataset.texto = b.textContent; b.disabled = true; b.textContent = texto; }
  return true;
}
function libre(f) {
  delete f.dataset.ocupado;
  const b = f.querySelector('.btn.prim');
  if (b) { b.disabled = false; b.textContent = b.dataset.texto || b.textContent; }
}

function abrirEquipo(eq) {
  const w = eq ? { ...eq } : { id: uid(), nombre: '', categoria: '', temporada: temporadaActual(), color: COLORES_EQ[equipos.length % COLORES_EQ.length], jugadores: [], creado: Date.now() };
  const caja = abrirModal(`
    <form class="form-modal" id="f-equipo">
      <h3>${eq ? 'Editar equipo' : 'Nuevo equipo'}</h3>
      <label class="campo"><span>Nombre</span><input name="nombre" value="${esc(w.nombre)}" required autofocus maxlength="80"></label>
      <div class="rejilla-2">
        <label class="campo"><span>Categoría</span><input name="categoria" value="${esc(w.categoria)}" maxlength="60"></label>
        <label class="campo"><span>Temporada</span><input name="temporada" value="${esc(w.temporada)}" maxlength="20"></label>
      </div>
      <label class="campo"><span>Entidad</span><input name="entidad" value="${esc(w.entidad || '')}" maxlength="80" list="lista-entidades" placeholder="Club al que pertenece">
        <datalist id="lista-entidades">${[...new Set(equipos.map((x) => (x.entidad || '').trim()).filter(Boolean))].map((x) => `<option value="${esc(x)}">`).join('')}</datalist></label>
      <label class="campo"><span>Campo habitual</span><input name="campo" value="${esc(w.campo || '')}" maxlength="80" list="lista-campos" placeholder="Pabellón donde entrena y juega de local">
        <datalist id="lista-campos">${[...new Set(equipos.map((x) => (x.campo || '').trim()).filter(Boolean))].map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
        <small class="muted">Se pone por defecto como instalación de los entrenamientos y como lugar de los partidos en casa.</small></label>
      <div class="campo"><span>Escudo de la entidad</span>
        <div class="escudo-ed"><span id="escudo-prev"></span>
          <label class="btn peq">Subir imagen<input type="file" accept="image/*" data-escudo hidden></label>
          <button type="button" class="btn peq" data-quitar-escudo>Quitar</button></div>
        <small class="muted">Lo comparten todos los equipos de la misma entidad.</small></div>
      <label class="campo"><span>Abreviatura en convocatorias</span><input name="abrev" value="${esc(w.abrev || '')}" maxlength="8" placeholder="${esc(inicialesEq(w.nombre || 'Equipo'))}"></label>
      ${nube.sesion && eq ? '<div class="campo"><span>Entrenadores con acceso</span><div id="eq-compartir" class="compartir"></div><small class="muted">Todos los que tienen acceso pueden ver y editar el equipo.</small></div>' : ''}
      <div class="campo"><span>Color</span><div class="colores">${COLORES_EQ.map((c) => `<label class="color-op" style="--c:${c}"><input type="radio" name="color" value="${c}" ${c === w.color ? 'checked' : ''}><span></span></label>`).join('')}
        <input type="color" name="color-libre" value="${esc(w.color)}" title="Otro color"></div></div>
      <div class="fila sep">
        ${eq ? '<button type="button" class="btn peligro" data-borrar>Borrar equipo</button>' : ''}
        <span class="espacio"></span>
        <button type="button" class="btn" data-x>Cancelar</button>
        <button class="btn prim">${eq ? 'Guardar' : 'Crear'}</button>
      </div>
    </form>`);
  const f = caja.querySelector('form');
  // Escudo: undefined = sin cambios; '' = quitado; dataURL = nuevo
  let nuevoLogo;
  const pintarEscudo = () => {
    const ent = f.querySelector('[name=entidad]').value;
    const vista = { ...w, entidad: ent, nombre: f.querySelector('[name=nombre]').value || w.nombre || 'Equipo' };
    const l = nuevoLogo !== undefined ? nuevoLogo : logoDe(vista);
    $('#escudo-prev').innerHTML = l ? `<span class="escudo con-logo"><img src="${l}" alt=""></span>` : escudo({ ...vista, escudo: '', entidad: '' });
    f.querySelector('[data-quitar-escudo]').hidden = !l;
  };
  pintarEscudo();
  if (nube.sesion && eq) pintarCompartir(caja.querySelector('#eq-compartir'), eq.id);
  f.querySelector('[name=entidad]').addEventListener('input', pintarEscudo);
  f.querySelector('[data-escudo]').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try { nuevoLogo = await reducirImagen(file, { lado: 320, cuadrado: false, tipo: 'image/png' }); } catch { return aviso('No se pudo leer la imagen', '#c00000'); }
    pintarEscudo();
  });
  f.querySelector('[data-quitar-escudo]').addEventListener('click', () => { nuevoLogo = ''; pintarEscudo(); });
  f.querySelector('[name=color-libre]').addEventListener('input', () => { $$('[name=color]', f).forEach((r) => (r.checked = false)); });
  caja.querySelector('[data-x]').onclick = cerrarModal;
  caja.querySelector('[data-borrar]')?.addEventListener('click', async () => {
    if (!confirm(`¿Borrar «${eq.nombre}» con su calendario, semanas, ejercicios y plantilla? Los análisis de vídeo también se borran.`)) return;
    for (const t of ['eventos', 'ejercicios', 'semanas']) {
      for (const x of (await almacen.todos(t, eq.id)).filter((x) => x.equipoId === eq.id)) await almacen.quitar(t, x.id);
    }
    for (const p of (await almacen.lista(eq.id)).filter((p) => p.equipoId === eq.id)) await almacen.borrar(p.id);
    await almacen.quitar('equipos', eq.id);
    equipos = equipos.filter((x) => x.id !== eq.id);
    cerrarModal();
    mostrarEquipos();
  });
  f.onsubmit = async (e) => {
    e.preventDefault();
    // Con usuario, guardar en la nube tarda unos segundos: se bloquea el botón para no crear el equipo dos veces
    if (!ocupado(f, eq ? 'Guardando…' : 'Creando equipo…')) return;
    try { await guardarEq(); } catch (err) {
      console.warn(err);
      aviso('No se ha podido guardar el equipo: ' + (err.message || err), '#c00000');
      libre(f);
    }
  };
  const guardarEq = async () => {
    const d = new FormData(f);
    w.nombre = d.get('nombre').trim() || 'Equipo';
    w.categoria = d.get('categoria').trim();
    w.temporada = d.get('temporada').trim();
    w.abrev = (d.get('abrev') || '').trim();
    w.entidad = (d.get('entidad') || '').trim();
    w.campo = (d.get('campo') || '').trim();
    if (nuevoLogo !== undefined) {
      if (claveEnt(w.entidad)) {
        if (nuevoLogo) logos[claveEnt(w.entidad)] = nuevoLogo; else delete logos[claveEnt(w.entidad)];
        await almacen.guardarAjuste('logosEntidad', logos);
        delete w.escudo;
      } else w.escudo = nuevoLogo;
    }
    w.color = d.get('color') || d.get('color-libre');
    const obj = eq ? { ...eq, ...w } : w;
    await almacen.poner('equipos', obj);
    if (eq) Object.assign(eq, obj);
    else if (!equipos.some((x) => x.id === obj.id)) equipos.push(obj);
    cerrarModal();
    if (!eq) ir(obj.id);
    else if (E?.id === eq.id) pintarVista();
    else mostrarEquipos();
  };
}

// ---------------------------------------------------------------------------
// Estructura del equipo abierto
// ---------------------------------------------------------------------------
let vistaPintada = '';
function pintarVista() {
  // Al entrar en el equipo o cambiar de pestaña, se empieza arriba (con el banner de la marca a la vista).
  const nueva = $('#club').hidden || vistaPintada !== `${E.id}/${vista}`;
  vistaPintada = `${E.id}/${vista}`;
  $('#equipos').hidden = true;
  $('#club').hidden = false;
  if (nueva) scrollTo(0, 0);
  $('#club').style.setProperty('--eq', E.color || '#38c6e8');
  document.title = `${E.nombre} · 40X20 FutsalHub`;
  $('#club-equipo').innerHTML = `${escudo(E)}<b>${esc(E.nombre)}</b><span class="cambiar" aria-hidden="true">⇄</span>`;
  $$('#club-nav [data-vista]').forEach((a) => {
    a.href = `#/${E.id}/${a.dataset.vista}`;
    a.classList.toggle('activa', a.dataset.vista === vista);
    a.toggleAttribute('aria-current', a.dataset.vista === vista);
  });
  const enAnalisis = vista === 'analisis';
  pararPizarra(); // si se estaba grabando la pizarra, el clip se termina y se guarda
  $('#inicio').hidden = !enAnalisis;
  vistaEl.hidden = enAnalisis;
  $('#btn-mas').hidden = !['calendario', 'semanas'].includes(vista);
  if (enAnalisis) return mostrarAnalisis(E, { guardarEquipo, alCerrar: () => pintarVista(), jugadoresEntidad });
  vistaEl.innerHTML = { calendario: htmlCalendario, plantilla: htmlPlantilla, semanas: htmlSemana, ejercicios: htmlEjercicios, pizarra: htmlPizarraVista }[vista]();
  vistaEl.querySelectorAll('[data-li]').forEach(ajustarAlto);
  vistaEl.dataset.vista = vista;
  if (vista === 'pizarra') montarPizarra(vistaEl, E);
}

$('#club-equipo').addEventListener('click', () => ir());

// ---------------------------------------------------------------------------
// Calendario mensual
// ---------------------------------------------------------------------------
function eventosDe(fecha) {
  return eventos.filter((ev) => ev.fecha === fecha).sort((a, b) => (a.hora || '').localeCompare(b.hora || ''));
}

function htmlCalendario() {
  const { y, m } = mes;
  const primero = iso(new Date(y, m, 1));
  const ultimo = iso(new Date(y, m + 1, 0));
  const lunes = [];
  for (let l = lunesDe(primero); l <= ultimo; l = sumarDias(l, 7)) lunes.push(l);
  const h = hoy();
  return `
    <header class="vista-cab cal-cab">
      <h1 class="cal-mes">${MESES[m]} <span>${y}</span></h1>
      <div class="nav-grupo">
        <button type="button" class="btn icono" data-cal="-1" title="Mes anterior">‹</button>
        <button type="button" class="btn" data-cal="hoy">Hoy</button>
        <button type="button" class="btn icono" data-cal="1" title="Mes siguiente">›</button>
      </div>
      <span class="espacio"></span>
      <button type="button" class="btn" data-importar-cal>Importar calendario</button>
      <button type="button" class="btn" data-exportar="mes" title="Exportar el mes a PDF">PDF</button>
      <div class="leyenda">${Object.values(TIPOS_EV).map((t) => `<span style="--c:${t.color}">${t.nombre}</span>`).join('')}</div>
    </header>
    <div class="cal" style="--filas:${lunes.length}">
      <div class="cal-dsem cal-esq"></div>
      ${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => `<div class="cal-dsem">${d}</div>`).join('')}
      ${lunes.map((l) => `
        <div class="cal-semcol"><button type="button" class="cal-semana${semanaConInfo(semanas.get(l)) ? ' con-info' : ''}" data-semana="${l}" title="Ver la semana ${semanaIso(l)}">S${semanaIso(l)}</button>
          <button type="button" class="cal-wa" data-wa-sem="${l}" title="Plan de la semana ${semanaIso(l)} para WhatsApp" aria-label="Plan de la semana ${semanaIso(l)} para WhatsApp">${ICONO_WA}</button></div>
        ${[0, 1, 2, 3, 4, 5, 6].map((i) => {
          const f = sumarDias(l, i);
          return `<div class="cal-dia${f < primero || f > ultimo ? ' fuera' : ''}${f === h ? ' hoy' : ''}" data-fecha="${f}">
            <span class="cal-num">${deIso(f).getDate()}</span>
            <div class="cal-evs">${eventosDe(f).map((ev) => `<button type="button" class="ev ev-${ev.tipo}" data-ev="${ev.id}" style="--c:${TIPOS_EV[ev.tipo].color}" title="${esc(TIPOS_EV[ev.tipo].nombre + ' · ' + tituloEv(ev))}">
              <i class="ev-ic" aria-hidden="true">${ICONO_EV[ev.tipo]}</i>${ev.hora ? `<b>${esc(ev.hora)}</b>` : ''}<span>${esc(tituloEv(ev))}</span>${ev.tipo === 'partido' && resultado(ev) ? `<em>${resultado(ev)}</em>` : ''}</button>`).join('')}</div>
          </div>`;
        }).join('')}`).join('')}
    </div>
    ${htmlAgenda(primero, ultimo)}`;
}

// En el móvil, debajo del mes: los eventos día a día con todos sus datos.
function htmlAgenda(primero, ultimo) {
  const h = hoy();
  const dias = [...new Set(eventos.filter((ev) => ev.fecha >= primero && ev.fecha <= ultimo).map((ev) => ev.fecha))].sort();
  if (!dias.length) return `<section class="agenda"><p class="nota-vacia">No hay eventos en ${MESES[mes.m]}. Toca un día para añadir uno.</p></section>`;
  return `<section class="agenda" aria-label="Eventos de ${MESES[mes.m]}">
    ${dias.map((f) => {
      const d = deIso(f);
      return `<div class="ag-dia${f === h ? ' hoy' : ''}${f < h ? ' pasado' : ''}" id="ag-${f}">
        <div class="ag-fecha"><b>${d.getDate()}</b><span>${DIAS[(d.getDay() + 6) % 7].slice(0, 3)}</span></div>
        <div class="ag-evs">${eventosDe(f).map((ev) => {
          const t = TIPOS_EV[ev.tipo], r = ev.tipo === 'partido' && resultado(ev);
          return `<button type="button" class="ag-ev" data-ev="${ev.id}" style="--c:${t.color}">
            <i class="ag-ic" aria-hidden="true">${ICONO_EV[ev.tipo]}</i>
            <span class="ag-txt"><small>${t.nombre}${ev.hora ? ' · ' + esc(horaCorta(ev.hora)) : ''}</small><b>${esc(tituloEv(ev))}</b>${ev.lugar ? `<small>${esc(ev.lugar)}</small>` : ''}</span>
            ${r ? `<em>${r}</em>` : ''}
          </button>`;
        }).join('')}</div>
      </div>`;
    }).join('')}
  </section>`;
}
const enMovil = () => matchMedia('(max-width: 640px)').matches;

// ---------------------------------------------------------------------------
// Plantilla
// ---------------------------------------------------------------------------
let plieguesEntidad = [], partidosEntidad = [];
/** Partidos ya jugados (de este equipo o de la entidad) a los que fue convocado el jugador, con sus minutos. */
function partidosJug(jId) {
  const h = hoy();
  return [...eventos, ...partidosEntidad].filter((ev) => ev.tipo === 'partido' && ev.fecha <= h && ev.conv?.jugadores?.includes(jId))
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
    .map((ev) => ({ ev, min: num(ev.minutos?.[jId] ?? ''), eq: ev.equipoId !== E.id ? equiposEntidad().find((o) => o.id === ev.equipoId) : null }));
}
function htmlMinutosJug(jId) {
  const l = partidosJug(jId);
  if (!l.length) return '<h4 class="sec-t">Minutos</h4><p class="nota-vacia">Aún no ha sido convocado a ningún partido jugado.</p>';
  const jugados = l.filter((x) => +x.min > 0), total = jugados.reduce((t, x) => t + +x.min, 0);
  const dato = (v, t) => `<div><b>${v}</b><span>${t}</span></div>`;
  return `<h4 class="sec-t">Minutos</h4>
    <div class="min-res">${dato(total + '′', 'Minutos totales')}${dato(jugados.length, 'Partidos jugados')}${dato(l.length, 'Convocatorias')}${dato(jugados.length ? Math.round(total / jugados.length) + '′' : '–', 'Media por partido')}</div>
    <table class="tabla min-tabla"><tr><th>Fecha</th><th>Partido</th><th>Resultado</th><th>Minutos</th></tr>
      ${l.map(({ ev, min, eq }) => `<tr><td>${fechaCorta(ev.fecha)} ${deIso(ev.fecha).getFullYear()}</td>
        <td>${ev.jornada ? `<small>J${esc(ev.jornada)}</small> ` : ''}${ev.condicion === 'visitante' ? 'en ' : 'vs '}${esc(ev.rival || 'Rival')}${eq ? ` <small>(${esc(abrevEq(eq))})</small>` : ''}</td>
        <td>${resultado(ev) || '–'}</td><td><b>${min !== '' ? min + '′' : '–'}</b></td></tr>`).join('')}</table>`;
}
function medidas(jId) {
  return [...eventos, ...plieguesEntidad].filter((ev) => ev.tipo === 'pliegues' && ev.medidas?.[jId] && (ev.medidas[jId].peso !== '' || ev.medidas[jId].pliegues !== ''))
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
    .map((ev) => ({ fecha: ev.fecha, ...ev.medidas[jId] }));
}

function htmlPlantilla() {
  const js = activos();
  const orden = [...POSICIONES.slice(1), ''];
  const grupos = orden.map((p) => [p, js.filter((j) => (j.pos || '') === p)]).filter(([, l]) => l.length);
  return `
    <header class="vista-cab">
      <h1>Plantilla</h1><span class="cuenta">${js.length || ''}</span>
      <span class="espacio"></span>
      <button type="button" class="btn prim" data-acc="nuevo-jug">＋ Añadir jugador</button>
    </header>
    ${js.length ? grupos.map(([p, l]) => `
      <section class="pl-grupo">
        <h2 class="sec-t">${esc(p || 'Sin posición')} <span class="cuenta">${l.length}</span></h2>
        <div class="fichas">${l.map((j) => {
          const u = medidas(j.id)[0];
          const les = lesionActual(j);
          const datos = [['Edad', edad(anioNac(j)), ''], ['Altura', j.altura, ' cm'], ['Peso', u?.peso, ' kg'], ['Σ pliegues', u?.pliegues, ' mm']];
          return `<button type="button" class="ficha-jug" data-jug="${j.id}">
            ${avatarJug(j)}
            <b class="fj-nombre">${esc(j.nombre || 'Sin nombre')}</b>
            ${j.lateralidad ? `<span class="fj-lat">${esc(j.lateralidad)}</span>` : ''}
            ${les ? `<span class="fj-lesion">Lesionado${les.tipo ? ' · ' + esc(les.tipo) : ''}</span>` : ''}
            <dl class="fj-datos">${datos.map(([k, v, u2]) => `<div><dt>${k}</dt><dd>${v !== '' && v != null ? esc(v) + u2 : '–'}</dd></div>`).join('')}</dl>
          </button>`;
        }).join('')}</div>
      </section>`).join('') : '<div class="vacio">Sin jugadores</div>'}`;
}

// Cortes de vídeo en los que está etiquetado un jugador: análisis de su equipo
// y de los otros equipos de la entidad (donde puede estar como invitado).
async function cortesDe(jId) {
  const grupos = [];
  for (const eq of [E, ...equiposEntidad()]) {
    for (const p of await almacen.lista(eq.id).catch(() => [])) {
      const cs = (p.clips || []).filter((c) => (c.jugadores || []).includes(jId)).sort((a, b) => a.inicio - b.inicio);
      if (!cs.length) continue;
      const ev = p.eventoId && eventos.find((x) => x.id === p.eventoId);
      grupos.push({ eq, p, cs, fecha: ev?.fecha || iso(new Date(p.creado || p.modificado || 0)) });
    }
  }
  return grupos.sort((a, b) => b.fecha.localeCompare(a.fecha));
}

function htmlCortesJug(grupos) {
  const n = grupos?.reduce((t, g) => t + g.cs.length, 0) || 0;
  const cab = `<h4 class="sec-t">Cortes de vídeo ${n ? `<span class="cuenta">${n}</span>` : ''}</h4>`;
  if (!grupos) return cab + '<p class="nota-vacia">Buscando cortes…</p>';
  if (!n) return cab + '<p class="nota-vacia">Todavía no está etiquetado en ningún corte. En el editor de vídeo, abre un corte y marca a los jugadores implicados.</p>';
  return cab + grupos.map(({ eq, p, cs, fecha }) => `
    <details class="cj-analisis" open>
      <summary><b>${esc(p.nombre || 'Análisis')}</b><small>${fechaCorta(fecha)} ${deIso(fecha).getFullYear()}${eq.id !== E.id ? ' · ' + esc(eq.nombre) : ''} · ${cs.length} ${cs.length === 1 ? 'corte' : 'cortes'}</small></summary>
      <ul>${cs.map((c) => {
        const k = (p.panel || []).find((x) => x.id === c.cat) || { nombre: 'Sin categoría', color: '#777' };
        return `<li><button type="button" class="cj-corte" style="--c:${esc(k.color)}" data-corte="${esc(eq.id)}|${esc(p.id)}|${esc(c.id)}" title="Abrir el corte en el editor de vídeo">
          <span class="cj-mini"${c.miniatura ? ` style="background-image:url(${c.miniatura})"` : ''}></span>
          <span class="cj-txt"><b>${esc(c.nombre || k.nombre)}</b>
            <small>${c.nombre ? esc(k.nombre) + ' · ' : ''}${fmt(c.inicio, false)} · ${Math.max(1, Math.round(c.fin - c.inicio))} s${c.anotaciones?.length ? ' · con dibujo' : ''}</small>
            ${c.nota ? `<em>${esc(c.nota.split('\n')[0])}</em>` : ''}</span>
        </button></li>`;
      }).join('')}</ul>
    </details>`).join('');
}

/** Abre un análisis (de este equipo o de otro de la entidad) en el editor de un corte. */
async function abrirCorte(eqId, pId, cId, alVolver) {
  const eq = eqId === E.id ? E : equipos.find((x) => x.id === eqId) || E;
  const propio = eq.id === E.id;
  const opciones = (base) => ({
    guardarEquipo: base === E ? guardarEquipo : () => almacen.poner('equipos', base).catch((e) => aviso('No se pudo guardar: ' + e.message, '#ef4444')),
    jugadoresEntidad: base === E ? jugadoresEntidad
      : () => equipos.filter((x) => x.id !== base.id && claveEnt(x.entidad) === claveEnt(base.entidad)).flatMap((o) => (o.jugadores || []).filter((j) => !j.baja).map((j) => ({ j, eq: o, abrev: abrevEq(o) }))),
  });
  cerrarModal();
  mostrarAnalisis(eq, {
    ...opciones(eq),
    alCerrar: () => {
      if (!propio) mostrarAnalisis(E, { ...opciones(E), alCerrar: () => pintarVista() });
      pintarVista();
      alVolver?.();
    },
  });
  await abrirProyecto(pId, { clip: cId });
}

function abrirJugador(j) {
  const nuevo = !j;
  const w = j ? { ...j } : { id: uid(), dorsal: '', nombre: '', pos: '' };
  w.anio = anioNac(w) ?? '';
  w.lesiones = (w.lesiones || []).map((l) => ({ ...l }));
  const hist = nuevo ? [] : medidas(w.id);
  const ultPeso = hist.find((m) => num(m.peso) !== '');
  let lesEd = null; // lesión que se está añadiendo o editando
  let cortes = nuevo ? [] : null; // null mientras se buscan
  const ordenLes = () => [...w.lesiones].sort((a, b) => (b.baja || '').localeCompare(a.baja || ''));
  const fechaAnio = (f) => (f ? `${fechaCorta(f)} ${deIso(f).getFullYear()}` : '');
  const diasBaja = (l) => Math.max(0, Math.round((deIso(l.alta || hoy()) - deIso(l.baja)) / 864e5));
  const htmlLesEd = () => `
    <div class="les-ed">
      <div class="rejilla-3">
        <label class="campo"><span>Tipo de lesión</span><input data-l="tipo" list="tipos-lesion" value="${esc(lesEd.tipo || '')}" maxlength="60" placeholder="Muscular, esguince…"></label>
        <label class="campo"><span>Fecha de baja</span><input type="date" data-l="baja" value="${esc(lesEd.baja || '')}"></label>
        <label class="campo"><span>Fecha de alta</span><input type="date" data-l="alta" value="${esc(lesEd.alta || '')}"></label>
      </div>
      <label class="campo"><span>Descripción</span><textarea data-l="descripcion" rows="2" maxlength="500">${esc(lesEd.descripcion || '')}</textarea></label>
      <p class="les-error" hidden></p>
      <div class="fila">
        ${w.lesiones.some((l) => l.id === lesEd.id) ? '<button type="button" class="btn peq peligro" data-les-borrar>Borrar lesión</button>' : ''}
        <span class="espacio"></span>
        <button type="button" class="btn peq" data-les-cancelar>Cancelar</button>
        <button type="button" class="btn peq prim" data-les-guardar>Guardar lesión</button>
      </div>
    </div>`;
  const caja = abrirModal('<form class="form-modal" id="f-jug"></form>');
  caja.classList.add('ancha');
  const f = caja.querySelector('form');
  const pintar = () => {
    f.innerHTML = `
      <div class="jug-cab">
        <label class="foto-jug grande" title="${w.foto ? 'Cambiar foto' : 'Añadir foto'}">${avatarJug(w)}<input type="file" accept="image/*" data-foto hidden></label>
        <div class="jug-cab-campos">
          <input name="nombre" value="${esc(w.nombre)}" placeholder="Nombre y apellidos" class="jug-nombre-in" ${nuevo ? 'autofocus' : ''} maxlength="80" aria-label="Nombre">
          <div class="fila">
            <label class="campo-in">Dorsal <input name="dorsal" value="${esc(w.dorsal)}" class="dorsal" maxlength="3"></label>
            ${w.foto ? '<button type="button" class="btn peq" data-quitar-foto>Sin foto</button>' : ''}
          </div>
        </div>
      </div>
      <div class="rejilla-3">
        <label class="campo"><span>Posición</span><select name="pos">${POSICIONES.map((p) => `<option value="${p}" ${p === (w.pos || '') ? 'selected' : ''}>${p || '—'}</option>`).join('')}</select></label>
        <label class="campo"><span>Lateralidad</span><select name="lateralidad">${LATERALIDAD.map((p) => `<option value="${p}" ${p === (w.lateralidad || '') ? 'selected' : ''}>${p || '—'}</option>`).join('')}</select></label>
        <label class="campo"><span>Año de nacimiento</span><input type="number" name="anio" value="${esc(w.anio)}" min="1940" max="${new Date().getFullYear()}" step="1" inputmode="numeric" placeholder="${new Date().getFullYear() - 20}"></label>
        <label class="campo"><span>Altura (cm)</span><input type="number" name="altura" value="${esc(w.altura ?? '')}" min="100" max="230"></label>
        <div class="campo"><span>Peso</span><output class="dato-fijo" title="Se toma de la última medición de pliegues">${ultPeso ? `<b>${esc(ultPeso.peso)} kg</b> <small>${fechaAnio(ultPeso.fecha)}</small>` : '<small>Sin mediciones de pliegues</small>'}</output></div>
      </div>
      <label class="campo"><span>Notas</span><textarea name="notas" rows="3">${esc(w.notas || '')}</textarea></label>
      <h4 class="sec-t">Lesiones ${lesionActual(w) ? '<span class="les-chip">En curso</span>' : ''}<span class="espacio"></span>${lesEd ? '' : '<button type="button" class="btn peq" data-les-nueva>＋ Añadir lesión</button>'}</h4>
      ${lesEd ? htmlLesEd() : ''}
      ${w.lesiones.length ? `<table class="tabla lesiones"><tr><th>Lesión</th><th>Baja</th><th>Alta</th><th>Días</th></tr>
        ${ordenLes().map((l) => `<tr data-les="${l.id}" class="${lesionActual({ lesiones: [l] }) ? 'en-curso' : ''}${lesEd?.id === l.id ? ' editando' : ''}" title="Editar lesión">
          <td><b>${esc(l.tipo || 'Lesión')}</b>${l.descripcion ? `<small>${esc(l.descripcion)}</small>` : ''}</td>
          <td>${fechaAnio(l.baja)}</td><td>${l.alta ? fechaAnio(l.alta) : '<em>Sin alta</em>'}</td><td>${diasBaja(l)}</td></tr>`).join('')}</table>`
        : (lesEd ? '' : '<p class="nota-vacia">Sin lesiones registradas.</p>')}
      <datalist id="tipos-lesion">${['Muscular', 'Rotura fibrilar', 'Contractura', 'Sobrecarga', 'Esguince', 'Ligamentosa', 'Tendinopatía', 'Fractura', 'Contusión', 'Meniscal', 'Pubalgia', 'Conmoción'].map((t) => `<option value="${t}">`).join('')}</datalist>
      ${hist.length ? `<h4 class="sec-t">Pliegues</h4><table class="tabla"><tr><th>Fecha</th><th>Peso</th><th>Σ pliegues</th></tr>
        ${hist.map((m) => `<tr><td>${fechaCorta(m.fecha)} ${deIso(m.fecha).getFullYear()}</td><td>${m.peso !== '' ? esc(m.peso) + ' kg' : '–'}</td><td>${m.pliegues !== '' ? esc(m.pliegues) + ' mm' : '–'}</td></tr>`).join('')}</table>` : ''}
      ${nuevo ? '' : htmlMinutosJug(w.id)}
      ${nuevo ? '' : `<div class="cortes-jug">${htmlCortesJug(cortes)}</div>`}
      <div class="fila sep">
        ${nuevo ? '' : '<button type="button" class="btn peligro" data-baja>Quitar de la plantilla</button>'}
        <span class="espacio"></span>
        <button type="button" class="btn" data-x>Cancelar</button>
        <button class="btn prim">${nuevo ? 'Añadir' : 'Guardar'}</button>
      </div>`;
  };
  const leer = () => {
    const d = new FormData(f);
    for (const k of ['nombre', 'dorsal', 'pos', 'lateralidad', 'notas']) w[k] = (d.get(k) || '').trim();
    w.altura = num(d.get('altura'));
    w.anio = num(d.get('anio'));
    if (lesEd) for (const el of f.querySelectorAll('[data-l]')) lesEd[el.dataset.l] = el.value.trim();
  };
  // Pasa la lesión del editor a la lista; devuelve un error si no es válida.
  const aplicarLesion = () => {
    if (!lesEd) return '';
    if (!lesEd.baja) return 'Pon la fecha de baja.';
    if (lesEd.alta && lesEd.alta < lesEd.baja) return 'La fecha de alta no puede ser anterior a la de baja.';
    const i = w.lesiones.findIndex((l) => l.id === lesEd.id);
    if (i >= 0) w.lesiones[i] = lesEd; else w.lesiones.push(lesEd);
    lesEd = null;
    return '';
  };
  const errorLesion = (msg) => { const p = f.querySelector('.les-error'); p.textContent = msg; p.hidden = false; };
  pintar();
  if (!nuevo) cortesDe(w.id).then((r) => { cortes = r; const el = f.querySelector('.cortes-jug'); if (el) el.innerHTML = htmlCortesJug(cortes); });
  f.addEventListener('change', async (e) => {
    if (!e.target.matches('[data-foto]') || !e.target.files[0]) return;
    leer();
    try { w.foto = await reducirImagen(e.target.files[0]); } catch { aviso('No se pudo leer la imagen', '#ef4444'); }
    pintar();
  });
  f.addEventListener('click', (e) => {
    if (e.target.closest('[data-x]')) return cerrarModal();
    if (e.target.closest('[data-quitar-foto]')) { leer(); delete w.foto; return pintar(); }
    const corte = e.target.closest('[data-corte]');
    if (corte) {
      const [eqId, pId, cId] = corte.dataset.corte.split('|');
      return abrirCorte(eqId, pId, cId, () => { const jj = E.jugadores.find((x) => x.id === w.id); if (jj && !jj.baja) abrirJugador(jj); });
    }
    if (e.target.closest('[data-les-nueva]')) { leer(); lesEd = { id: uid(), tipo: '', descripcion: '', baja: hoy(), alta: '' }; pintar(); return f.querySelector('[data-l="tipo"]').focus(); }
    if (e.target.closest('[data-les-cancelar]')) { leer(); lesEd = null; return pintar(); }
    if (e.target.closest('[data-les-guardar]')) { leer(); const err = aplicarLesion(); return err ? errorLesion(err) : pintar(); }
    if (e.target.closest('[data-les-borrar]')) {
      if (!confirm('¿Borrar esta lesión del historial?')) return;
      leer(); w.lesiones = w.lesiones.filter((l) => l.id !== lesEd.id); lesEd = null; return pintar();
    }
    const fila = e.target.closest('tr[data-les]');
    if (fila && !lesEd) { leer(); lesEd = { ...w.lesiones.find((l) => l.id === fila.dataset.les) }; return pintar(); }
    if (e.target.closest('[data-baja]')) {
      if (!confirm(`¿Quitar a ${w.nombre || 'este jugador'} de la plantilla? En los cortes de vídeo donde ya está marcado se seguirá viendo.`)) return;
      j.baja = true;
      guardarEquipo();
      cerrarModal();
      pintarVista();
    }
  });
  f.onsubmit = (e) => {
    e.preventDefault();
    leer();
    const err = aplicarLesion();
    if (err) return errorLesion(err);
    // Campos que ya no se usan en la ficha
    delete w.telefono; delete w.peso; delete w.nacimiento;
    if (!w.lesiones.length) delete w.lesiones;
    if (nuevo) E.jugadores.push(w);
    else { for (const k of ['telefono', 'peso', 'nacimiento', 'lesiones']) delete j[k]; Object.assign(j, w); }
    guardarEquipo();
    cerrarModal();
    pintarVista();
  };
}

// ---------------------------------------------------------------------------
// Semanas
// ---------------------------------------------------------------------------
function semana(l) {
  return semanas.get(l) || { id: `${E.id}_${l}`, equipoId: E.id, lunes: l, tactico: '', feedback: '', rivalNotas: '' };
}
// Apartados de la semana que se escriben como listas (un punto por línea).
const CAMPOS_SEM = ['tactico', 'feedback', 'rivalNotas'];
const puntos = (txt) => String(txt || '').split('\n').map((x) => x.replace(/^\s*(?:[-–•·*]|\d+[.)])\s*/, '').trim()).filter(Boolean);
const semanaConInfo = (x) => !!x && CAMPOS_SEM.some((k) => puntos(x[k]).length);

/** Lista editable: cada punto es una línea; Intro añade otro y borrar en uno vacío lo quita. */
function htmlLista(campo, texto, ejemplo) {
  const ps = puntos(texto);
  const filas = (ps.length ? ps : ['']).map((p, i) => `<li><textarea data-li rows="1" aria-label="Punto ${i + 1}"${!ps.length ? ` placeholder="${esc(ejemplo)}"` : ''}>${esc(p)}</textarea><button type="button" class="li-quitar" data-li-quitar title="Quitar este punto" aria-label="Quitar este punto">×</button></li>`).join('');
  return `<ul class="lista-ed" data-lista="${campo}">${filas}</ul>
    <button type="button" class="btn peq li-mas" data-li-mas="${campo}">＋ Añadir punto</button>`;
}

function htmlSemana() {
  const l = semanaVista;
  const s = semana(l);
  const h = hoy();
  const conInfo = [...semanas.values()].filter(semanaConInfo).sort((a, b) => a.lunes.localeCompare(b.lunes));
  return `
    <header class="vista-cab">
      <h1>Semana ${semanaIso(l)}</h1>
      <span class="sem-fechas">${fechaCorta(l)} – ${fechaCorta(sumarDias(l, 6))}</span>
      <div class="nav-grupo">
        <button type="button" class="btn icono" data-semnav="-1" title="Semana anterior">‹</button>
        <button type="button" class="btn" data-semnav="hoy">Esta semana</button>
        <button type="button" class="btn icono" data-semnav="1" title="Semana siguiente">›</button>
      </div>
      <span class="espacio"></span>
      <button type="button" class="btn btn-wa" data-wa-sem="${l}" title="Plan semanal para WhatsApp">${ICONO_WA}<span>Plan</span></button>
      <button type="button" class="btn" data-exportar="semana" title="Exportar la semana a PDF">PDF</button>
      ${conInfo.length ? `<select data-sem-ir aria-label="Ir a una semana"><option value="">Semanas planificadas…</option>
        ${conInfo.map((x) => `<option value="${x.lunes}" ${x.lunes === l ? 'selected' : ''}>S${semanaIso(x.lunes)} · ${fechaCorta(x.lunes)}${puntos(x.tactico)[0] ? ' · ' + esc(puntos(x.tactico)[0].slice(0, 40)) : ''}</option>`).join('')}</select>` : ''}
    </header>
    ${htmlRivales(l, s)}
    <div class="semana">
      <section class="sem-info">
        <div class="campo"><span>Contenidos tácticos</span>${htmlLista('tactico', s.tactico, 'Ataque 3-1: rotaciones y apoyos')}</div>
      </section>
      <section class="sem-dias">
        ${[0, 1, 2, 3, 4, 5, 6].map((i) => {
          const f = sumarDias(l, i);
          const evs = eventosDe(f);
          return `<div class="sem-dia${f === h ? ' hoy' : ''}">
            <h4><span>${DIAS[i]}</span> <em>${deIso(f).getDate()}</em></h4>
            <div class="sem-evs">${evs.map((ev) => `<button type="button" class="sem-ev" data-ev="${ev.id}" style="--c:${TIPOS_EV[ev.tipo].color}">
              <span class="se-cab">${ev.hora ? `<b>${esc(ev.hora)}</b>` : ''}<span>${esc(tituloEv(ev))}</span>${ev.tipo === 'partido' && resultado(ev) ? `<em>${resultado(ev)}</em>` : ''}${ev.tipo === 'entrenamiento' && ev.ejercicios?.length ? `<em>${minutosSesion(ev)}′</em>` : ''}</span>
              ${ev.tipo === 'entrenamiento' && sinCalentamiento(ev).length ? `<ol class="se-ejs">${sinCalentamiento(ev).map((it) => { const ej = ejercicio(it.ejercicioId); return `<li style="--t:${colorTipo(ej.tipo)}"><span>${esc(ej.nombre)}</span><small>${+it.duracion || 0}′</small></li>`; }).join('')}</ol>` : ''}
            </button>`).join('')}</div>
            <button type="button" class="btn icono peq" data-nuevo-ev="${f}" title="Añadir evento">＋</button>
          </div>`;
        }).join('')}
      </section>
    </div>`;
}

// Rival de la última jornada (antes de esta semana) y del próximo partido (desde el lunes).
function rivalesDe(l) {
  const ps = eventos.filter((ev) => ev.tipo === 'partido').sort((a, b) => (a.fecha + (a.hora || '')).localeCompare(b.fecha + (b.hora || '')));
  return { ult: ps.filter((ev) => ev.fecha < l).pop(), prox: ps.find((ev) => ev.fecha >= l) };
}
function htmlRivales(l, s) {
  const { ult, prox } = rivalesDe(l);
  const fechaP = (ev) => `${DIAS[(deIso(ev.fecha).getDay() + 6) % 7]} ${deIso(ev.fecha).getDate()} ${MESES[deIso(ev.fecha).getMonth()].slice(0, 3)}${ev.hora ? ' · ' + esc(horaCorta(ev.hora)) : ''}`;
  const tarjeta = (ev, etiqueta) => {
    if (!ev) return `<div class="riv-vacio">${etiqueta === 'ult' ? 'No hay partidos anteriores en el calendario.' : 'No hay ningún partido programado a partir de esta semana.'}</div>`;
    const r = resultado(ev);
    const gf = +ev.golesFavor, gc = +ev.golesContra;
    const veredicto = r ? (gf > gc ? ['Victoria', 'v'] : gf < gc ? ['Derrota', 'd'] : ['Empate', 'e']) : null;
    const dias = Math.round((deIso(ev.fecha) - deIso(hoy())) / 864e5);
    return `<button type="button" class="riv-partido" data-ev="${ev.id}" title="Abrir el partido">
      <span class="riv-meta">${ev.jornada ? `<b>J${esc(ev.jornada)}</b>` : ''}${ev.condicion === 'visitante' ? 'Visitante' : 'Local'} · ${fechaP(ev)}</span>
      <span class="riv-nombre">${esc(ev.rival || 'Rival sin nombre')}</span>
      ${r ? `<span class="riv-res ${veredicto[1]}"><b>${r}</b>${veredicto[0]}</span>` : ''}
      ${!r && etiqueta === 'prox' ? `<span class="riv-meta">${ev.lugar ? esc(ev.lugar) + ' · ' : ''}${dias === 0 ? 'hoy' : dias === 1 ? 'mañana' : dias > 1 ? `en ${dias} días` : ''}</span>` : ''}
    </button>`;
  };
  return `<div class="sem-rivales">
    <section class="riv riv-ult">
      <h3 class="riv-t">Última jornada</h3>
      ${tarjeta(ult, 'ult')}
      <div class="campo"><span>Feedback de competición para la semana</span>${htmlLista('feedback', s.feedback, 'Qué funcionó o qué corregir esta semana')}</div>
    </section>
    <section class="riv riv-prox">
      <h3 class="riv-t">Próximo rival</h3>
      ${tarjeta(prox, 'prox')}
      <div class="campo"><span>Anotaciones sobre el próximo rival</span>${htmlLista('rivalNotas', s.rivalNotas, 'Sistema, jugadores clave, ABP, portero…')}</div>
    </section>
  </div>`;
}

let tSemana;
function guardarSemana(s) {
  semanas.set(s.lunes, s);
  clearTimeout(tSemana);
  tSemana = setTimeout(() => almacen.poner('semanas', s).catch((e) => aviso('No se pudo guardar: ' + e.message, '#ef4444')), 300);
}

// ---------------------------------------------------------------------------
// Ejercicios
// ---------------------------------------------------------------------------
const FASES = ['Calentamiento', 'Parte principal', 'Vuelta a la calma'];
// En la planificación semanal no se listan los ejercicios de calentamiento
const sinCalentamiento = (ev) => (ev.ejercicios || []).filter((it) => it.fase !== FASES[0]);
const faseDe = (ej) => (ej.tipo === 'Calentamiento' || ej.tipo === 'Vuelta a la calma' ? ej.tipo : 'Parte principal');

// Ejercicios guardados con el formato anterior: jugadores → estructura, espacio → dimensiones.
function completarEjercicio(ej) {
  ej.dibujo ||= [];
  ej.estructura ??= ej.jugadores || '';
  ej.dimensiones ??= ej.espacio || '';
  if (ej.variantes) { ej.descripcion = [ej.descripcion, ej.variantes].filter(Boolean).join('\n'); ej.variantes = ''; }
  return ej;
}

function tiposEjUsados() {
  const s = new Set(ejercicios.map((x) => x.tipo || ''));
  return [...Object.keys(TIPOS_EJ).filter((t) => s.has(t)), ...[...s].filter((t) => !TIPOS_EJ[t]).sort()];
}

function ejFiltrados({ texto = '', tipo = '' } = {}) {
  const t = texto.trim().toLowerCase();
  return ejercicios.filter((x) => (!tipo || (x.tipo || '') === tipo) && (!t || x.nombre.toLowerCase().includes(t)))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

// Gráfico del ejercicio: imagen subida, pizarra o nada.
function graficoEj(ej, clase = '') {
  if (ej.imagen) return `<img class="graf-img ${clase}" src="${ej.imagen}" alt="">`;
  if (ej.dibujo?.length) return svgPista(ej.dibujo, { clase });
  return '';
}
const miniEj = (ej) => `<span class="ej-img" style="--t:${colorTipo(ej.tipo)}">${graficoEj(ej) || '<svg viewBox="0 0 40 26" class="ej-vacio"><rect x="1" y="1" width="38" height="24" rx="1"/><path d="M20 1v24"/><circle cx="20" cy="13" r="4"/></svg>'}</span>`;

function htmlListaEj() {
  const l = ejFiltrados(filtroEj);
  if (!ejercicios.length) return '<div class="vacio">Sin ejercicios</div>';
  if (!l.length) return '<div class="vacio">Sin resultados</div>';
  const tipos = tiposEjUsados().filter((t) => l.some((x) => (x.tipo || '') === t));
  return tipos.map((t) => {
    const del = l.filter((x) => (x.tipo || '') === t);
    return `<section class="ej-grupo" style="--t:${colorTipo(t)}">
      <h2 class="sec-t tipo-t">${esc(t || 'Sin tipo')} <span class="cuenta">${del.length}</span></h2>
      <div class="ej-rejilla">${del.map((ej) => {
        const n = usosEjercicio(ej.id).length;
        return `<button type="button" class="ej-card" data-ej="${ej.id}" style="--t:${colorTipo(ej.tipo)}">
          ${miniEj(ej)}<b>${esc(ej.nombre)}</b>
          <span class="ej-meta">${ej.duracion ? `<span>${ej.duracion}′</span>` : ''}${ej.estructura ? `<span>${esc(ej.estructura)}</span>` : ''}${ej.dimensiones ? `<span>${esc(ej.dimensiones)}</span>` : ''}${n ? `<span class="usos-n">${n} ${n === 1 ? 'sesión' : 'sesiones'}</span>` : ''}</span>
        </button>`;
      }).join('')}</div>
    </section>`;
  }).join('');
}

function htmlEjercicios() {
  const tipos = tiposEjUsados();
  return `
    <header class="vista-cab">
      <h1>Ejercicios</h1><span class="cuenta">${ejercicios.length || ''}</span>
      <span class="espacio"></span>
      <input type="search" data-fej="texto" value="${esc(filtroEj.texto)}" placeholder="Buscar…" aria-label="Buscar ejercicio" class="buscar">
      <button type="button" class="btn prim" data-acc="nuevo-ej">＋ Nuevo ejercicio</button>
    </header>
    ${tipos.length > 1 ? `<div class="chips-tipo">${['', ...tipos].map((t) => `<button type="button" class="chip-tipo${filtroEj.tipo === t ? ' on' : ''}" data-fej-tipo="${esc(t)}" style="--t:${t ? colorTipo(t) : 'var(--pintura)'}">${esc(t || 'Todos')}</button>`).join('')}</div>` : ''}
    <div id="ej-res">${htmlListaEj()}</div>`;
}

const opcionesTipoEj = (sel) => [...new Set([...Object.keys(TIPOS_EJ), ...ejercicios.map((x) => x.tipo).filter(Boolean)])]
  .map((t) => `<option value="${esc(t)}" ${t === sel ? 'selected' : ''}>${esc(t)}</option>`).join('');

// Ficha de un ejercicio con el formato de la hoja de sesión:
// tiempo, estructura, dimensiones, descripción y descripción gráfica (pizarra).
function abrirEjercicio(ej, { alGuardar, alCancelar, tipo } = {}) {
  const nuevo = !ej;
  const w = completarEjercicio(ej ? structuredClone(ej) : { id: uid(), equipoId: E.id, nombre: '', tipo: tipo || filtroEj.tipo || 'Táctica', duracion: 15, estructura: '', dimensiones: '', descripcion: '', imagen: '', dibujo: [], creado: Date.now() });
  const usos = nuevo ? [] : usosEjercicio(w.id).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const caja = abrirModal('<form class="form-modal" id="f-ej"></form>');
  caja.classList.add('muy-ancha');
  const f = caja.querySelector('form');
  let guardado = false;
  modal.onCerrar = () => { if (!guardado) alCancelar?.(); };
  const pintar = () => {
    f.innerHTML = `
      <input name="nombre" value="${esc(w.nombre)}" placeholder="Nombre del ejercicio" class="ej-nombre-in" required maxlength="100" ${nuevo ? 'autofocus' : ''} aria-label="Nombre">
      <div class="rejilla-4">
        <label class="campo"><span>Tipo</span><select name="tipo">${opcionesTipoEj(w.tipo)}<option value="__otro">Otro…</option></select></label>
        <label class="campo"><span>Tiempo (min)</span><input type="number" name="duracion" value="${esc(w.duracion ?? '')}" min="0" max="240"></label>
        <label class="campo"><span>Estructura</span><input name="estructura" value="${esc(w.estructura)}" placeholder="3x2 / 4x4"></label>
        <label class="campo"><span>Dimensiones</span><input name="dimensiones" value="${esc(w.dimensiones)}" placeholder="40x20"></label>
      </div>
      <div class="ej-cuerpo">
        <label class="campo"><span>Descripción</span><textarea name="descripcion" rows="14" placeholder="- Premisas ofensivas…&#10;- Premisas defensivas…">${esc(w.descripcion)}</textarea></label>
        <div class="campo"><span>Descripción gráfica</span>
          ${w.imagen ? `<img class="graf-img" src="${w.imagen}" alt=""><div class="fila"><button type="button" class="btn peq" data-quitar-img>Quitar imagen y usar la pizarra</button></div>`
            : `<div class="pizarra" id="pz"></div><div class="fila"><label class="btn peq">Subir una imagen en su lugar<input type="file" accept="image/*" data-img hidden></label></div>`}
        </div>
      </div>
      ${usos.length ? `<h4 class="sec-t">Sesiones <span class="cuenta">${usos.length}</span></h4><ul class="usos">${usos.map((ev) => `<li>${fechaCorta(ev.fecha)} · ${esc(tituloEv(ev))}</li>`).join('')}</ul>` : ''}
      <div class="fila sep">
        ${nuevo ? '' : '<button type="button" class="btn peligro" data-borrar>Borrar</button>'}
        <span class="espacio"></span>
        <button type="button" class="btn" data-x>Cancelar</button>
        <button class="btn prim">${nuevo ? 'Crear' : 'Guardar'}</button>
      </div>`;
    const pz = f.querySelector('#pz');
    if (pz) editorPizarra(pz, w.dibujo);
  };
  const leer = () => {
    const d = new FormData(f);
    for (const k of ['nombre', 'estructura', 'dimensiones', 'descripcion']) w[k] = (d.get(k) || '').trim();
    const t = d.get('tipo');
    if (t && t !== '__otro') w.tipo = t;
    w.duracion = num(d.get('duracion'));
  };
  pintar();
  f.addEventListener('change', async (e) => {
    if (e.target.name === 'tipo' && e.target.value === '__otro') {
      const t = prompt('Nuevo tipo de ejercicio');
      leer();
      if (t?.trim()) w.tipo = t.trim();
      return pintar();
    }
    if (!e.target.matches('[data-img]') || !e.target.files[0]) return;
    leer();
    try { w.imagen = await reducirImagen(e.target.files[0], { lado: 1200, cuadrado: false, calidad: 0.82 }); } catch { aviso('No se pudo leer la imagen', '#ef4444'); }
    pintar();
  });
  f.addEventListener('click', async (e) => {
    if (e.target.closest('[data-x]')) return cerrarModal();
    if (e.target.closest('[data-quitar-img]')) { leer(); w.imagen = ''; return pintar(); }
    if (e.target.closest('[data-borrar]')) {
      if (!confirm(usos.length ? `«${w.nombre}» está en ${usos.length} sesiones. Si lo borras, se quita de ellas. ¿Borrar?` : `¿Borrar «${w.nombre}»?`)) return;
      for (const ev of usos) { ev.ejercicios = ev.ejercicios.filter((it) => it.ejercicioId !== w.id); await almacen.poner('eventos', ev); }
      ejercicios = ejercicios.filter((x) => x.id !== w.id);
      await almacen.quitar('ejercicios', w.id);
      guardado = true;
      cerrarModal();
      if (alCancelar) alCancelar(); else pintarVista();
    }
  });
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (!ocupado(f, 'Guardando…')) return;
    leer();
    const obj = nuevo ? w : { ...ej, ...w };
    try { await almacen.poner('ejercicios', obj); } catch (err) {
      console.warn(err); aviso('No se ha podido guardar el ejercicio', '#c00000'); return libre(f);
    }
    if (nuevo) { if (!ejercicios.includes(w)) ejercicios.push(w); } else Object.assign(ej, w);
    guardado = true;
    cerrarModal();
    if (alGuardar) alGuardar(obj); else pintarVista();
  };
}

// ---------------------------------------------------------------------------
// Hoja de sesión de entrenamiento
// ---------------------------------------------------------------------------
const aMin = (h) => { const m = /^(\d{1,2}):(\d{2})/.exec(h || ''); return m ? +m[1] * 60 + +m[2] : null; };
const aHora = (n) => `${String(Math.floor(n / 60) % 24).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;

// Las tareas de la sesión, ordenadas por fase (sin cambiar el orden dentro de cada fase).
function ordenarSesion(w) {
  w.ejercicios = w.ejercicios.map((it, i) => [it, i]).sort((a, b) => FASES.indexOf(a[0].fase) - FASES.indexOf(b[0].fase) || a[1] - b[1]).map(([it]) => it);
}

function horarios(w) {
  let t = aMin(w.hora);
  return w.ejercicios.map((it) => {
    if (t == null) return null;
    const r = { ini: aHora(t), fin: aHora(t + (+it.duracion || 0)) };
    t += +it.duracion || 0;
    return r;
  });
}

// Color de las franjas de la hoja: el del equipo, con texto blanco o negro según su claridad.
const CLASE_FASE = { 'Calentamiento': 'f-cal', 'Parte principal': 'f-pri', 'Vuelta a la calma': 'f-vc' };

function htmlHoja(w) {
  const d = deIso(w.fecha);
  const fecha = `${String(d.getDate()).padStart(2, '0')}-${MESES[d.getMonth()].slice(0, 3)}`;
  const largo = fechaLarga(w.fecha).replace(/^./, (c) => c.toUpperCase());
  const esp = (w.objEspecificos || '').split('\n').map((x) => x.replace(/^[-•·*]\s*/, '').trim()).filter(Boolean);
  const hs = horarios(w);
  const total = minutosSesion(w);
  const fin = aMin(w.hora) != null && total ? aHora(aMin(w.hora) + total) : '';
  const meta = [largo, w.hora ? (fin ? `${w.hora} – ${fin}` : w.hora) : '', w.lugar, extrasTexto(w, ' · ')].filter(Boolean).map(esc).join('<i></i>');
  const fases = FASES.map((fase) => {
    const its = w.ejercicios.map((it, i) => [it, i]).filter(([it]) => it.fase === fase);
    if (!its.length) return '';
    return `<section class="hj-fase ${CLASE_FASE[fase]}">
      <div class="hj-fase-et"><span>${fase}</span><em>${minFase(w, fase)}′</em></div>
      <div class="hj-filas">${its.map(([it, i]) => {
        const ej = ejercicio(it.ejercicioId);
        const g = graficoEj(ej);
        return `<div class="hj-fila">
          <div class="hj-t"><b>${+it.duracion || 0}′</b>${hs[i] ? `<span>${hs[i].ini}</span><span>${hs[i].fin}</span>` : ''}</div>
          <div class="hj-c">${esc(ej.estructura || '–')}</div>
          <div class="hj-c">${esc(ej.dimensiones || '–')}</div>
          <div class="hj-desc"><b>${esc(ej.nombre)}</b>${ej.descripcion ? `<p>${esc(ej.descripcion)}</p>` : ''}</div>
          <div class="hj-graf">${g || '<span class="hj-sin-g"></span>'}</div>
        </div>`;
      }).join('')}</div>
    </section>`;
  }).join('');
  return `<article class="hoja">
    <header class="hj-cab">
      <div class="hj-tit"><h1 class="hoja-titulo">Sesión de<br>entrenamiento</h1><p class="hj-meta">${meta}</p></div>
      <div class="hj-eq">${escudo(E)}<div><b>${esc(E.nombre)}</b>${E.temporada ? `<span>Temporada ${esc(E.temporada)}</span>` : ''}</div></div>
    </header>
    <dl class="hj-datos">
      <div><dt>Fecha</dt><dd>${fecha}</dd></div>
      <div><dt>Nº Jugadores</dt><dd>${esc(w.nJugadores || 0)}</dd></div>
      <div><dt>Nº Porteros</dt><dd>${esc(w.nPorteros || 0)}</dd></div>
      <div class="${+w.rec ? 'hay-rec' : ''}"><dt>Rec</dt><dd>${esc(w.rec || 0)}</dd></div>
    </dl>
    <section class="hj-sec">
      <h2 class="hj-h">Objetivos</h2>
      <div class="hj-obj">
        <div><h3>Generales</h3><p class="hj-gen">${esc(w.objGeneral || '—')}</p></div>
        <div><h3>Específicos</h3>${esp.length ? `<ul>${esp.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p>—</p>'}</div>
      </div>
    </section>
    <section class="hj-sec">
      <h2 class="hj-h">Contenidos <span>${total}′</span></h2>
      <div class="hj-col"><span></span><span>Tiempo</span><span>Estruc</span><span>Dim</span><span>Descripción</span><span>Descripción gráfica</span></div>
      ${fases || '<p class="hj-vacia">Sin ejercicios</p>'}
    </section>
    <footer class="hj-pie">${document.querySelector('.logo-mini')?.outerHTML || ''}<span>40X20 FutsalHub</span></footer>
  </article>`;
}

// ---------------------------------------------------------------------------
// Planificación mensual y semanal en PDF (con el estilo de la hoja de sesión)
// ---------------------------------------------------------------------------
const cabHoja = (titulo, meta) => `<header class="hj-cab">
    <div class="hj-tit"><h1 class="hoja-titulo">${titulo}</h1><p class="hj-meta">${meta.filter(Boolean).map(esc).join('<i></i>')}</p></div>
    <div class="hj-eq">${escudo(E)}<div><b>${esc(E.nombre)}</b>${E.temporada ? `<span>Temporada ${esc(E.temporada)}</span>` : ''}</div></div>
  </header>`;
const pieHoja = () => `<footer class="hj-pie">${document.querySelector('.logo-mini')?.outerHTML || ''}<span>40X20 FutsalHub</span></footer>`;
const listaHoja = (txt) => { const ps = puntos(txt); return ps.length ? `<ul class="pl-lista">${ps.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="pl-nada">—</p>'; };
const lineaEv = (ev) => {
  const r = ev.tipo === 'partido' && resultado(ev);
  const min = ev.tipo === 'entrenamiento' && minutosSesion(ev);
  return `<div class="pl-ev" style="--c:${TIPOS_EV[ev.tipo].color}">${ev.hora ? `<b>${esc(horaCorta(ev.hora))}</b>` : ''}<span>${esc(tituloEv(ev))}</span>${r ? `<em>${r}</em>` : ''}${min ? `<em>${min}′</em>` : ''}</div>`;
};

function htmlMesPdf() {
  const { y, m } = mes;
  const primero = iso(new Date(y, m, 1)), ultimo = iso(new Date(y, m + 1, 0));
  const lunes = [];
  for (let l = lunesDe(primero); l <= ultimo; l = sumarDias(l, 7)) lunes.push(l);
  const delMes = eventos.filter((ev) => ev.fecha >= primero && ev.fecha <= ultimo);
  const n = (t) => delMes.filter((ev) => ev.tipo === t).length;
  const cuenta = [n('partido') && `${n('partido')} partido${n('partido') > 1 ? 's' : ''}`, n('entrenamiento') && `${n('entrenamiento')} entrenamiento${n('entrenamiento') > 1 ? 's' : ''}`, n('pliegues') && `${n('pliegues')} de pliegues`];
  const tact = lunes.map((l) => [l, puntos(semanas.get(l)?.tactico)]).filter(([, ps]) => ps.length);
  return `<article class="hoja hoja-plan apaisada">
    ${cabHoja('Planificación<br>mensual', [`${MESES[m][0].toUpperCase() + MESES[m].slice(1)} ${y}`, ...cuenta])}
    <div class="pm-cal">
      <div></div>${DIAS.map((d) => `<div class="pm-dsem">${d}</div>`).join('')}
      ${lunes.map((l) => `<div class="pm-sem">S${semanaIso(l)}</div>${[0, 1, 2, 3, 4, 5, 6].map((i) => {
        const f = sumarDias(l, i);
        return `<div class="pm-dia${f < primero || f > ultimo ? ' fuera' : ''}"><span class="pm-num">${deIso(f).getDate()}</span>${eventosDe(f).map(lineaEv).join('')}</div>`;
      }).join('')}`).join('')}
    </div>
    <div class="pm-ley">${Object.values(TIPOS_EV).map((t) => `<span style="--c:${t.color}">${t.nombre}</span>`).join('')}</div>
    ${tact.length ? `<section class="hj-sec pm-tact"><h2 class="hj-h">Contenidos tácticos</h2>
      <div class="pm-tact-l">${tact.map(([l, ps]) => `<div><h3>S${semanaIso(l)} <span>${fechaCorta(l)} – ${fechaCorta(sumarDias(l, 6))}</span></h3><ul class="pl-lista">${ps.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('')}</div>
    </section>` : ''}
    ${pieHoja()}
  </article>`;
}

function htmlSemanaPdf() {
  const l = semanaVista, s = semana(l);
  const { ult, prox } = rivalesDe(l);
  const partido = (ev, vacio) => {
    if (!ev) return `<p class="pl-nada">${vacio}</p>`;
    const r = resultado(ev);
    return `<div class="ps-partido"><span>${[ev.jornada && `J${ev.jornada}`, ev.condicion === 'visitante' ? 'Visitante' : 'Local', fechaLarga(ev.fecha), ev.hora && horaCorta(ev.hora), ev.lugar].filter(Boolean).map(esc).join(' · ')}</span>
      <b>${esc(ev.rival || 'Rival')}</b>${r ? `<em>${r}</em>` : ''}</div>`;
  };
  const dias = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const f = sumarDias(l, i), evs = eventosDe(f);
    return `<div class="ps-dia${evs.length ? "" : " sin-ev"}">
      <div class="ps-fecha"><b>${DIAS[i]}</b><span>${deIso(f).getDate()} ${MESES[deIso(f).getMonth()].slice(0, 3)}</span></div>
      <div class="ps-evs">${evs.map((ev) => `<div class="ps-ev" style="--c:${TIPOS_EV[ev.tipo].color}">
        <div class="ps-ev-cab">${ev.hora ? `<b>${esc(horaCorta(ev.hora))}</b>` : ''}${tituloEv(ev) !== TIPOS_EV[ev.tipo].nombre ? `<span class="ps-tipo">${TIPOS_EV[ev.tipo].nombre}</span>` : ''}<strong>${esc(tituloEv(ev))}</strong>${ev.tipo === 'partido' && resultado(ev) ? `<em>${resultado(ev)}</em>` : ''}${ev.tipo === 'entrenamiento' && minutosSesion(ev) ? `<em>${minutosSesion(ev)}′</em>` : ''}</div>
        ${ev.lugar ? `<div class="ps-lugar">${esc(ev.lugar)}</div>` : ''}
        ${ev.tipo === 'entrenamiento' && sinCalentamiento(ev).length ? `<ol class="ps-ejs">${sinCalentamiento(ev).map((it) => { const ej = ejercicio(it.ejercicioId); return `<li style="--t:${colorTipo(ej.tipo)}"><span>${esc(ej.nombre)}</span><small>${+it.duracion || 0}′</small></li>`; }).join('')}</ol>` : ''}
      </div>`).join('') || '<span class="pl-nada">—</span>'}</div>
    </div>`;
  }).join('');
  return `<article class="hoja hoja-plan">
    ${cabHoja('Planificación<br>semanal', [`Semana ${semanaIso(l)}`, `${fechaCorta(l)} – ${fechaCorta(sumarDias(l, 6))} ${deIso(sumarDias(l, 6)).getFullYear()}`])}
    <div class="ps-riv">
      <section><h2 class="hj-h">Última jornada</h2>${partido(ult, 'Sin partidos anteriores')}<h3 class="ps-sub">Feedback de competición</h3>${listaHoja(s.feedback)}</section>
      <section><h2 class="hj-h">Próximo rival</h2>${partido(prox, 'Sin próximo partido')}<h3 class="ps-sub">Anotaciones</h3>${listaHoja(s.rivalNotas)}</section>
    </div>
    <section class="hj-sec"><h2 class="hj-h">Contenidos tácticos</h2>${listaHoja(s.tactico)}</section>
    <section class="hj-sec"><h2 class="hj-h">Semana</h2><div class="ps-dias">${dias}</div></section>
    ${pieHoja()}
  </article>`;
}

function abrirPlanPdf(tipo) {
  const caja = abrirModal(`<div class="hoja-acc">
      <h3 class="conv-t">${tipo === 'mes' ? 'Planificación mensual' : 'Planificación semanal'}</h3>
      <span class="espacio"></span>
      <button type="button" class="btn prim" data-acc="imprimir">Imprimir / PDF</button>
      <button type="button" class="btn" data-acc="x">Cerrar</button>
    </div>
    <div class="hoja-papel">${tipo === 'mes' ? htmlMesPdf() : htmlSemanaPdf()}</div>`);
  caja.classList.add('muy-ancha', 'con-hoja');
  const nombre = tipo === 'mes' ? `Planificación ${MESES[mes.m]} ${mes.y} · ${E.nombre}` : `Planificación semana ${semanaIso(semanaVista)} · ${E.nombre}`;
  caja.addEventListener('click', (e) => {
    const b = e.target.closest('[data-acc]');
    if (b?.dataset.acc === 'x') cerrarModal();
    if (b?.dataset.acc === 'imprimir') {
      const t = document.title; document.title = nombre; // nombre propuesto para el PDF
      imprimirHoja();
      setTimeout(() => { document.title = t; }, 1500);
    }
  });
}

function imprimirHoja() {
  document.body.classList.add('imprimiendo');
  const quitar = () => { document.body.classList.remove('imprimiendo'); window.removeEventListener('afterprint', quitar); };
  window.addEventListener('afterprint', quitar);
  window.print();
  setTimeout(quitar, 1000);
}

// ---------------------------------------------------------------------------
// Eventos: elegir tipo y ficha del evento
// ---------------------------------------------------------------------------
function elegirTipo(fecha) {
  const caja = abrirModal(`
    <h3>Nuevo evento <span class="muted fecha-t">${fechaLarga(fecha)}</span></h3>
    <div class="tipos-ev">${Object.entries(TIPOS_EV).map(([k, t]) => `
      <button type="button" class="tipo-ev" data-tipo="${k}" style="--c:${t.color}">${ICONO_EV[k]}<b>${t.nombre}</b></button>`).join('')}</div>`);
  caja.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tipo]');
    if (b) abrirEvento(nuevoEvento(b.dataset.tipo, fecha));
  });
}

// ---------------------------------------------------------------------------
// Convocatoria (entrenamientos y partidos) y su texto para WhatsApp
// ---------------------------------------------------------------------------
const TEXTO_CONV = {
  entrenamiento: 'IMPRESCINDIBLE:\n\n- Ropa de entrenamiento.\n- Zapatillas de pista.\n- Botella de agua individual.',
  partido: '👕 Ropa de paseo, dos equipaciones de juego completas y ropa de calentamiento.\n\n💳 *DNI obligatorio*',
  pliegues: 'IMPRESCINDIBLE:\n\n- Pantalón corto y camiseta.\n- Puntualidad a la hora de citación.',
};
const abrevEq = (eq) => eq.abrev || inicialesEq(eq.nombre);
const claveEnt = (x) => (x || '').trim().toLocaleLowerCase('es');
/** Otros equipos de la misma entidad que el equipo abierto. */
const equiposEntidad = () => (claveEnt(E?.entidad) ? equipos.filter((x) => x.id !== E.id && claveEnt(x.entidad) === claveEnt(E.entidad)) : []);
/** Jugadores de los otros equipos de la entidad (para convocatorias y análisis de vídeo). */
const jugadoresEntidad = () => equiposEntidad().flatMap((eq) => (eq.jugadores || []).filter((j) => !j.baja).map((j) => ({ j, eq, abrev: abrevEq(eq) })));
const citacionPorDefecto = (ev) => { const m = aMin(ev.hora); return m == null ? '' : aHora(Math.max(0, m - (ev.tipo === 'partido' ? 90 : 0))); };
const horaCorta = (h) => (h || '').replace(/^0(\d)/, '$1');
const ICONO_WA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8a9.2 9.2 0 0 0-7.9 13.9L2.9 21.2l4.6-1.2A9.2 9.2 0 1 0 12 2.8z" fill="#25d366"/><path d="M9.1 7.6c-.3 0-.7.1-1 .5-.3.4-.9 1-.9 2.3s.9 2.5 1 2.7c.1.2 1.8 2.9 4.5 3.9 2.2.9 2.7.7 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2l-.5-.3-1.8-.9c-.2-.1-.4-.1-.6.1l-.8 1c-.2.2-.3.2-.6.1a6.9 6.9 0 0 1-3.4-3c-.1-.2 0-.4.1-.5l.5-.6.3-.5v-.5l-.8-2c-.2-.5-.4-.5-.6-.5z" fill="#fff"/></svg>';

// Actividades que se añaden a un entrenamiento (casilla + hora opcional)
const EXTRAS_SES = [['gym', 'Gym', '🏋️'], ['video', 'Vídeo', '🎥']];
/** { gym: '17:30', video: '' } — clave presente = marcada. Acepta la antigua «Nota en el plan semanal». */
function extrasSes(ev) {
  const x = { ...(ev.extras || {}) }, n = ev.planNota || '';
  if (/gym/i.test(n)) x.gym ??= '';
  if (/v[ií]deo/i.test(n)) x.video ??= '';
  return x;
}
const extrasTexto = (ev, sep = ', ') => { const x = extrasSes(ev); return EXTRAS_SES.filter(([k]) => k in x).map(([k, n]) => `+${n.toLowerCase()}${x[k] ? ` ${horaCorta(x[k])}h` : ''}`).join(sep); };

/** Texto del plan de la semana (lunes `l`) para compartir por WhatsApp. */
function textoPlanSemanal(l) {
  const L = [`*Plan Semanal ${E.nombre.toLocaleUpperCase('es-ES')} (S${semanaIso(l)})*`, ''];
  for (let i = 0; i < 7; i++) {
    const f = sumarDias(l, i), d = deIso(f);
    const fecha = `${DIAS[i]} ${d.getDate()} de ${MESES[d.getMonth()]}`;
    const evs = eventosDe(f);
    if (!evs.length) {
      if (i < 5) L.push(`⏸️ ${fecha}`, '- descanso'); // el fin de semana sin eventos no se pone
      continue;
    }
    L.push(`${evs.some((ev) => ev.tipo === 'partido') ? '🆚' : '▶️'} ${fecha}`);
    for (const ev of evs) {
      if (ev.tipo === 'partido') {
        if (ev.hora) L.push(`- ⌚ ${horaCorta(ev.hora)}h`);
        L.push(`- ⚽ ${ev.jornada ? `Jornada ${ev.jornada} ` : ''}vs ${(ev.rival || 'Rival').trim()}`);
        if (ev.condicion === 'visitante' && ev.lugar) L.push(`- 🏟️ ${ev.lugar}`);
      } else if (ev.tipo === 'entrenamiento') {
        // Una línea por actividad, cada una con su emoji y su hora (⚽ = inicio del entrenamiento), por orden de hora
        const x = extrasSes(ev);
        const acts = [[ev.hora || '', `⚽ ${ev.hora ? horaCorta(ev.hora) + 'h' : 'Entrenamiento'}`],
          ...EXTRAS_SES.filter(([k]) => k in x).map(([k, n, ic]) => [x[k], `${ic} ${n}${x[k] ? ` ${horaCorta(x[k])}h` : ''}`])];
        acts.sort((a, b) => (a[0] || '99') .localeCompare(b[0] || '99'));
        for (const [, t] of acts) L.push(`- ${t}`);
        if (ev.lugar) L.push(`- 🏟️ ${ev.lugar}`);
      } else {
        L.push(`- 📏 ${tituloEv(ev)}${ev.hora ? ` ${horaCorta(ev.hora)}h` : ''}`);
        if (ev.lugar) L.push(`- 🏟️ ${ev.lugar}`);
      }
    }
  }
  return L.join('\n');
}

function abrirPlanWhatsApp(l) {
  const t = textoPlanSemanal(l);
  const caja = abrirModal(`<div class="plan-wa">
    <div class="hoja-acc">
      <h3 class="conv-t">Plan semanal · S${semanaIso(l)}</h3>
      <span class="espacio"></span>
      <button type="button" class="btn" data-p="copiar">Copiar</button>
      ${navigator.share ? '<button type="button" class="btn" data-p="compartir">Compartir</button>' : ''}
      <a class="btn prim" id="plan-wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(t)}">WhatsApp</a>
      <button type="button" class="btn" data-p="x">Cerrar</button>
    </div>
    <p class="muted">${fechaCorta(l)} – ${fechaCorta(sumarDias(l, 6))}. Puedes retocar el texto antes de enviarlo.</p>
    <textarea id="plan-txt" class="conv-txt" rows="22" spellcheck="false" aria-label="Texto del plan semanal">${esc(t)}</textarea>
  </div>`);
  caja.classList.add('ancha');
  const txt = caja.querySelector('#plan-txt');
  txt.addEventListener('input', () => { caja.querySelector('#plan-wa').href = `https://wa.me/?text=${encodeURIComponent(txt.value)}`; });
  caja.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-p]')?.dataset.p;
    if (a === 'x') cerrarModal();
    if (a === 'copiar') {
      try { await navigator.clipboard.writeText(txt.value); } catch { txt.select(); document.execCommand('copy'); }
      aviso('Texto copiado');
    }
    if (a === 'compartir') navigator.share({ text: txt.value }).catch(() => {});
  });
}
const tituloConvDefecto = (w) => (w.tipo === 'partido'
  ? [w.jornada ? `Jornada ${w.jornada}` : '', w.competicion, E.nombre].filter(Boolean).join(' ')
  : `Entrenamiento ${E.nombre}`);

function completarConv(ev) {
  if (ev.tipo !== 'partido' && ev.tipo !== 'entrenamiento') return;
  if (ev.conv && ev.conv.tipo !== ev.tipo && !ev.conv.jugadores.length) delete ev.conv;
  ev.conv ??= { tipo: ev.tipo, jugadores: [], citacion: citacionPorDefecto(ev), titulo: '' };
  delete ev.conv.texto; // las indicaciones son siempre las del club (TEXTO_CONV)
  ev.conv.tipo = ev.tipo;
  ev.conv.rec ||= [];
}

/** Jugador convocado (del equipo o de otro equipo del club). */
function jugConv(id) {
  for (const eq of [E, ...equipos.filter((x) => x.id !== E.id)]) {
    const j = eq.jugadores?.find((x) => x.id === id);
    if (j) return { j, eq, fuera: eq.id !== E.id };
  }
  return null;
}
function convocados(w) {
  return (w.conv?.jugadores || []).map(jugConv).filter(Boolean)
    .sort((a, b) => a.fuera - b.fuera || ordenDorsal(a.j, b.j));
}
const esPortero = (x) => x.j.pos === 'Portero';

function textoConvocatoria(w) {
  const d = deIso(w.fecha);
  const dia = DIAS[(d.getDay() + 6) % 7];
  // En entrenamientos, los que están en recuperación llevan «(rec)» (en vez del equipo) y van al final
  const recs = new Set(w.tipo === 'entrenamiento' ? w.conv.rec || [] : []);
  const nombre = (x) => (x.j.nombre || 'Sin nombre').trim() + (recs.has(x.j.id) ? ' (rec)' : x.fuera ? ` (${abrevEq(x.eq)})` : '');
  const l = convocados(w), sanos = l.filter((x) => !recs.has(x.j.id));
  const por = sanos.filter(esPortero).map(nombre);
  const campo = [...sanos.filter((x) => !esPortero(x)), ...l.filter((x) => recs.has(x.j.id))].map(nombre);
  const c = w.conv, titulo = (c.titulo || '').trim() || tituloConvDefecto(w);
  const L = [];
  const bloque = (...xs) => { const ys = xs.filter(Boolean); if (ys.length) { if (L.length) L.push(''); L.push(...ys); } };
  if (w.tipo === 'partido') {
    const mesN = MESES[d.getMonth()];
    bloque(`⚽ ${titulo}`);
    bloque(`🗓 ${dia} ${d.getDate()} de ${mesN}`, w.rival && `🆚 ${w.rival}`, w.lugar && `🏟 ${w.lugar}`,
      c.citacion && `⌚ Hora citación: ${horaCorta(c.citacion)}`, w.hora && `▶️ Hora inicio partido: ${horaCorta(w.hora)}`);
    if (l.length) {
      const pj = por.length > 1 ? `${por.slice(0, -1).join(', ')} y ${por.at(-1)}` : por[0];
      bloque('⏬ Convocatoria:', pj && `🥅 ${pj}.`);
      bloque(...campo);
    }
    L.push(''); bloque(TEXTO_CONV.partido);
  } else {
    const mesN = MESES[d.getMonth()];
    bloque(titulo);
    bloque(`🗓 ${dia}, ${d.getDate()} de ${mesN[0].toUpperCase() + mesN.slice(1)}`, w.lugar && `🏟️ Pabellón: ${w.lugar}`,
      c.citacion && `⌚ Citación: ${c.citacion} h.`,
      ...EXTRAS_SES.filter(([k]) => k in extrasSes(w)).map(([k, n, ic]) => `${ic} ${n}${extrasSes(w)[k] ? `: ${extrasSes(w)[k]} h.` : ''}`));
    bloque(por.length && `🥅 ${por.join(' / ')}`);
    bloque(...campo);
    bloque(TEXTO_CONV.entrenamiento);
  }
  return L.join('\n');
}

function resumenConv(w) {
  return `<span>Jugadores <b>${w.nJugadores || 0}</b></span><span>Porteros <b>${w.nPorteros || 0}</b></span><span>Rec <b>${w.rec || 0}</b></span>`;
}
/** La sesión toma de la convocatoria el nº de jugadores, porteros y en recuperación. */
function aplicarConv(w) {
  if (w.tipo !== 'entrenamiento' || !w.conv?.jugadores.length) return;
  const l = convocados(w), rec = new Set(w.conv.rec);
  const ok = l.filter((x) => !rec.has(x.j.id));
  w.nPorteros = ok.filter(esPortero).length;
  w.nJugadores = ok.length - w.nPorteros;
  w.rec = l.length - ok.length;
}

function htmlConvEd(w, sel) {
  const c = w.conv;
  const ses = w.tipo === 'entrenamiento';
  const propios = activos();
  const fuera = convocados(w).filter((x) => x.fuera);
  const otros = equiposEntidad().filter((eq) => eq.jugadores?.some((j) => !j.baja && !c.jugadores.includes(j.id)));
  const tarjeta = (j, eq) => {
    const on = c.jugadores.includes(j.id), rec = c.rec.includes(j.id);
    return `<div class="conv-item${on ? ' on' : ''}${rec ? ' rec' : ''}" data-conv-item="${j.id}">
      <button type="button" class="jug-card${on ? ' on' : ''}" data-conv-jug="${j.id}" aria-pressed="${on}">
      ${avatarJug(j)}<span class="jc-nombre">${esc(j.nombre || 'Sin nombre')}</span>${eq ? `<span class="jc-eq">${esc(abrevEq(eq))}</span>` : ''}</button>
      ${ses ? `<button type="button" class="conv-rec" data-conv-rec="${j.id}" aria-pressed="${rec}" title="Marcar en recuperación">Rec</button>` : ''}</div>`;
  };
  const cab = `<h4>Convocatoria</h4><span class="cuenta" id="conv-n">${c.jugadores.length || ''}</span>
      <span class="espacio"></span><button type="button" class="btn peq" data-acc="conv-texto">Texto para WhatsApp</button>`;
  const e = (k, label, extra = '', clase = '') => `<label class="campo ${clase}"><span>${label}</span><input data-e="${k}" value="${esc(w[k] ?? '')}" ${extra}></label>`;
  const datos = ses
    ? `<div class="rejilla-4">
        ${e('fecha', 'Fecha', 'type="date" required')}
        ${e('hora', 'Hora de inicio', 'type="time"')}
        <label class="campo"><span>Citación</span><input type="time" data-c="citacion" value="${esc(c.citacion)}"></label>
        ${e('lugar', 'Instalación', 'maxlength="80"')}
      </div>
      <div class="campo"><span>Además</span><div class="ses-extras">${EXTRAS_SES.map(([k, n, ic]) => { const on = k in (w.extras || {}); return `<label class="ses-extra${on ? ' on' : ''}"><input type="checkbox" data-extra="${k}" ${on ? 'checked' : ''}><span>${ic} ${n}</span><input type="time" data-extra-hora="${k}" value="${esc(w.extras?.[k] || '')}" ${on ? '' : 'disabled'} aria-label="Hora de ${n.toLowerCase()}"></label>`; }).join('')}</div></div>`
    : `<div class="rejilla-3">
      <label class="campo"><span>Citación</span><input type="time" data-c="citacion" value="${esc(c.citacion)}"></label>
      <label class="campo span-2"><span>Encabezado</span><input data-c="titulo" value="${esc(c.titulo)}" maxlength="120" placeholder="${esc(tituloConvDefecto(w))}"></label>
    </div>`;
  return `${ses ? `<section class="conv-ed conv-fija"><div class="conv-tit">${cab}</div>` : `<details class="conv-ed sec-barra" ${sel.conv ? 'open' : ''}><summary>${cab}</summary>`}
    ${datos}
    <div class="conv-cab"><span>Jugadores</span><span class="espacio"></span>
      <button type="button" class="btn peq" data-acc="conv-todos">Todos</button>
      <button type="button" class="btn peq" data-acc="conv-ninguno">Ninguno</button></div>
    ${ses ? '<p class="muted conv-ayuda">Toca un jugador para convocarlo; «Rec» lo marca en recuperación.</p>' : ''}
    <div class="conv-jug" role="group" aria-label="Convocados">
      ${propios.map((j) => tarjeta(j)).join('') || '<div class="vacio peq">Sin jugadores en la plantilla</div>'}
      ${fuera.map((x) => tarjeta(x.j, x.eq)).join('')}
    </div>
    ${otros.length ? `<label class="campo conv-otro"><span>Jugador de otro equipo</span><select data-conv-otro><option value="">＋ Añadir…</option>
      ${otros.map((eq) => `<optgroup label="${esc(eq.nombre)}">${eq.jugadores.filter((j) => !j.baja && !c.jugadores.includes(j.id)).sort(ordenDorsal)
        .map((j) => `<option value="${j.id}">${esc(j.nombre || 'Sin nombre')}${j.pos === 'Portero' ? ' (portero)' : ''}</option>`).join('')}</optgroup>`).join('')}</select></label>` : ''}
    ${ses ? `<div class="conv-resumen" id="conv-resumen">${resumenConv(w)}</div></section>` : '</details>'}`;
}

function htmlConvTexto(w) {
  const pl = w.tipo === 'pliegues';
  const t = pl ? textoPliegues(w) : textoConvocatoria(w);
  return `
    <div class="hoja-acc">
      <button type="button" class="btn" data-acc="conv-volver">← Volver</button>
      <h3 class="conv-t">Convocatoria</h3>
      <span class="espacio"></span>
      <button type="button" class="btn" data-acc="conv-copiar">Copiar</button>
      ${navigator.share ? '<button type="button" class="btn" data-acc="conv-compartir">Compartir</button>' : ''}
      <a class="btn prim" id="conv-wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(t)}">WhatsApp</a>
    </div>
    ${(pl ? citadosPl(w).length : w.conv.jugadores.length) ? '' : `<p class="muted conv-aviso">${pl ? 'Aún no hay jugadores con hora de citación.' : 'Aún no hay jugadores convocados.'}</p>`}
    <textarea id="conv-txt" class="conv-txt" rows="22" spellcheck="false" aria-label="Texto de la convocatoria">${esc(t)}</textarea>`;
}

function completarEvento(ev) {
  if (ev.tipo === 'partido') { ev.rival ??= ''; ev.condicion ??= 'local'; ev.competicion ??= ''; ev.jornada ??= ''; ev.golesFavor ??= ''; ev.golesContra ??= ''; ev.minutos ??= {}; }
  if (ev.tipo === 'entrenamiento') {
    ev.titulo ??= ''; ev.ejercicios ??= []; ev.objGeneral ??= ''; ev.objEspecificos ??= '';
    ev.extras = extrasSes(ev); delete ev.planNota;
    ev.nJugadores ??= ''; ev.nPorteros ??= ''; ev.rec ??= '';
    for (const it of ev.ejercicios) it.fase ||= faseDe(ejercicio(it.ejercicioId));
    ordenarSesion(ev);
  }
  if (ev.tipo === 'pliegues') { ev.titulo ??= ''; ev.medidas ??= {}; ev.extra ??= []; ev.manuales ??= []; ev.citas ??= {}; ev.fuera ??= []; ev.orden ??= []; }
  completarConv(ev);
  aplicarConv(ev);
  return ev;
}

/** Campo habitual del equipo: instalación de los entrenamientos y lugar de los partidos en casa. */
const lugarPorDefecto = (ev) => (ev.tipo === 'entrenamiento' || (ev.tipo === 'partido' && ev.condicion !== 'visitante') ? (E?.campo || '') : '');
function nuevoEvento(tipo, fecha) {
  const t = TIPOS_EV[tipo];
  const ev = completarEvento({ id: uid(), equipoId: E.id, tipo, fecha, hora: t.hora, duracion: t.duracion, lugar: '', notas: '' });
  ev.lugar = lugarPorDefecto(ev);
  return ev;
}

// `est` permite volver a la ficha tras editar un ejercicio, sin perder los cambios.
function abrirEvento(ev, est = {}) {
  const original = eventos.find((x) => x.id === ev.id);
  const w = est.w || completarEvento(structuredClone(ev));
  const sel = est.sel || { fase: '', texto: '', tipo: '', conv: w.tipo === 'partido' };
  let modoPrevio = 'editar';
  let modo = est.modo || (w.tipo === 'entrenamiento' && original ? 'hoja' : 'editar');
  const caja = abrirModal('<div id="ed-evento" class="ed-evento"></div>');
  const box = caja.querySelector('#ed-evento');
  const pintar = () => {
    const sc = caja.scrollTop;
    caja.classList.toggle('muy-ancha', w.tipo === 'entrenamiento');
    caja.classList.toggle('ancha', w.tipo !== 'entrenamiento');
    caja.classList.toggle('con-hoja', modo === 'hoja' || modo === 'conv');
    box.innerHTML = modo === 'hoja' ? htmlVistaHoja(w) : modo === 'conv' ? htmlConvTexto(w) : htmlEvento(w, !original, sel);
    box.querySelectorAll('[data-li]').forEach(ajustarAlto);
    caja.scrollTop = sc;
  };
  pintar();
  activarListas(box, (campo, texto) => { w[campo] = texto; });
  const volver = (m = 'editar') => () => abrirEvento(ev, { w, sel, modo: m });

  const guardarEv = async () => {
    if (!w.fecha) { aviso('Falta la fecha', '#ef4444'); return false; }
    if (w.tipo === 'pliegues') {
      for (const [k, m] of Object.entries(w.medidas)) if (num(m.peso) === '' && num(m.pliegues) === '') delete w.medidas[k];
      for (const [k, h] of Object.entries(w.citas)) if (!h) delete w.citas[k];
    }
    if (w.conv && w.tipo !== 'partido' && w.tipo !== 'entrenamiento') delete w.conv;
    if (w.tipo === 'partido') {
      for (const [k, m] of Object.entries(w.minutos ||= {})) if (m === '' || !w.conv.jugadores.includes(k)) delete w.minutos[k];
    } else delete w.minutos;
    if (w.tipo === 'entrenamiento') w.duracion = minutosSesion(w) || TIPOS_EV.entrenamiento.duracion;
    if (eventos.find((x) => x.id === w.id)) Object.assign(eventos.find((x) => x.id === w.id), w); else eventos.push(w);
    await almacen.poner('eventos', eventos.find((x) => x.id === w.id));
    return true;
  };

  box.addEventListener('input', (e) => {
    const t = e.target;
    if (t.dataset.e) {
      const k = t.dataset.e;
      w[k] = ['duracion', 'golesFavor', 'golesContra', 'nJugadores', 'nPorteros', 'rec'].includes(k) ? num(t.value) : t.value;
      if ((k === 'duracion' || k === 'hora') && $('#ses-total')) actualizarTotales();
      if (k === 'hora' && w.conv && !w.conv.citacionMano) {
        w.conv.citacion = citacionPorDefecto(w);
        const ci = box.querySelector('[data-c=citacion]'); if (ci) ci.value = w.conv.citacion;
      }
      if (k === 'rival') { const n = box.querySelector('[data-e=golesContra] + small'); if (n) n.textContent = t.value || 'Rival'; }
      if (['jornada', 'competicion'].includes(k)) box.querySelector('[data-c=titulo]')?.setAttribute('placeholder', tituloConvDefecto(w));
    } else if (t.dataset.c) {
      w.conv[t.dataset.c] = t.value;
      if (t.dataset.c === 'citacion') w.conv.citacionMano = true;
    } else if (t.id === 'conv-txt') {
      $('#conv-wa').href = `https://wa.me/?text=${encodeURIComponent(t.value)}`;
    } else if (t.dataset.si) {
      w.ejercicios[+t.closest('[data-i]').dataset.i].duracion = num(t.value);
      actualizarTotales();
    } else if (t.dataset.extraHora) {
      if (t.dataset.extraHora in w.extras) w.extras[t.dataset.extraHora] = t.value;
    } else if (t.dataset.min) {
      w.minutos[t.dataset.min] = num(t.value);
      $('#pp-total').textContent = convocados(w).reduce((s, x) => s + (+w.minutos[x.j.id] || 0), 0) + '′';
    } else if (t.dataset.cita) {
      w.citas[t.dataset.cita] = t.value;
    } else if (t.dataset.med) {
      const m = (w.medidas[t.dataset.jug] ||= { peso: '', pliegues: '' });
      m[t.dataset.med] = num(t.value);
    } else if (t.dataset.selt != null) {
      sel.texto = t.value;
      $('#sel-res').innerHTML = htmlResultadosSel(sel);
    }
  });
  const actualizarTotales = () => {
    $('#ses-total').innerHTML = totalSesion(w);
    const hs = horarios(w);
    $$('[data-i]', box).forEach((li) => { const h = hs[+li.dataset.i]; const s = li.querySelector('.si-hora'); if (s) s.textContent = h ? `${h.ini}–${h.fin}` : ''; });
    FASES.forEach((f) => { const el = box.querySelector(`[data-fase-min="${f}"]`); if (el) el.textContent = minFase(w, f) ? `${minFase(w, f)}′` : ''; });
  };
  // Nº de jugadores y porteros de la sesión según los convocados
  const contarConv = () => {
    w.conv.rec = w.conv.rec.filter((id) => w.conv.jugadores.includes(id));
    $('#conv-n').textContent = w.conv.jugadores.length || '';
    if (w.tipo === 'partido') { const m = $('#pp-min'); if (m) m.innerHTML = htmlMinutosEd(w); }
    if (w.tipo !== 'entrenamiento') return;
    if (!w.conv.jugadores.length) { w.nJugadores = w.nPorteros = w.rec = ''; }
    aplicarConv(w);
    const r = $('#conv-resumen'); if (r) r.innerHTML = resumenConv(w);
  };
  box.addEventListener('toggle', (e) => {
    if (e.target.matches('.conv-ed')) sel.conv = e.target.open;
    if (e.target.matches('.pl-reparto')) sel.repAbierto = e.target.open;
  }, true);
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('[data-pl-mano]')) { e.preventDefault(); box.querySelector('[data-acc=pl-mano]').click(); }
  });
  box.addEventListener('change', async (e) => {
    if (e.target.dataset.extra) {
      const k = e.target.dataset.extra, hora = box.querySelector(`[data-extra-hora="${k}"]`);
      if (e.target.checked) { w.extras[k] = hora.value || ''; hora.disabled = false; hora.focus(); } else { delete w.extras[k]; hora.disabled = true; }
      e.target.closest('.ses-extra').classList.toggle('on', e.target.checked);
      return;
    }
    if (e.target.matches('[data-min-pdf]') && e.target.files[0]) {
      const archivo = e.target.files[0]; e.target.value = '';
      // Candidatos: los convocados y el resto de la plantilla (los que tengan minutos y no estén convocados se convocan)
      const cand = [...convocados(w).map((x) => x.j), ...activos().filter((j) => !w.conv.jugadores.includes(j.id))];
      let r;
      try { r = await leerMinutosPdf(archivo, cand); } catch (err) { console.warn(err); return aviso('No se ha podido leer el PDF', '#ef4444'); }
      const ids = Object.keys(r.minutos);
      if (!ids.length) return aviso(r.sinTexto ? 'El PDF no tiene texto (¿es una imagen escaneada?)' : 'No se ha encontrado ningún jugador con minutos en el PDF', '#ef4444');
      w.minutos ||= {};
      for (const id of ids) {
        w.minutos[id] = r.minutos[id];
        if (!w.conv.jugadores.includes(id) && r.minutos[id] > 0) w.conv.jugadores.push(id);
      }
      contarConv(); pintar();
      ids.forEach((id) => box.querySelector(`[data-min="${id}"]`)?.closest('li')?.classList.add('del-pdf'));
      const falta = convocados(w).filter((x) => r.minutos[x.j.id] == null).map((x) => x.j.nombre || 'Sin nombre');
      return aviso(`Minutos cargados de ${ids.length} jugador${ids.length > 1 ? 'es' : ''}` + (falta.length ? `. Sin encontrar: ${falta.join(', ')}` : ''));
    }
    if (e.target.dataset.plOtro != null && e.target.value) {
      const id = e.target.value;
      if (w.fuera.includes(id)) w.fuera = w.fuera.filter((x) => x !== id); else w.extra.push(id);
      return pintar();
    }
    if (e.target.dataset.tact && e.target.value) {
      const t = e.target.value, k = e.target.dataset.tact;
      if (k === 'objGeneral') w.objGeneral = w.objGeneral.trim() ? `${w.objGeneral.trim()} · ${t}` : t;
      else w.objEspecificos = [...puntos(w.objEspecificos), t].join('\n');
      return pintar();
    }
    if (e.target.dataset.convOtro != null && e.target.value) { w.conv.jugadores.push(e.target.value); contarConv(); return pintar(); }
    if (e.target.dataset.selk != null) { sel.tipo = e.target.value; $('#sel-res').innerHTML = htmlResultadosSel(sel); }
  });
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.cond) {
      // Local ↔ visitante: el campo habitual entra o sale del lugar (si no se ha escrito otro)
      const antes = lugarPorDefecto(w);
      w.condicion = b.dataset.cond;
      const mc = box.querySelector('#marcador-in'); if (mc) mc.innerHTML = htmlMarcador(w);
      if (!w.lugar || w.lugar === antes) {
        w.lugar = lugarPorDefecto(w);
        const li = box.querySelector('[data-e=lugar]'); if (li) li.value = w.lugar;
      }
      b.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      return;
    }
    if (b.dataset.convJug) {
      const id = b.dataset.convJug, l = w.conv.jugadores, k = l.indexOf(id);
      if (k >= 0) l.splice(k, 1); else l.push(id);
      if (k >= 0 && jugConv(id)?.fuera) { contarConv(); return pintar(); }
      b.classList.toggle('on', k < 0); b.setAttribute('aria-pressed', k < 0);
      b.parentElement.classList.toggle('on', k < 0);
      if (k >= 0) b.parentElement.classList.remove('rec');
      return contarConv();
    }
    if (b.dataset.convRec) {
      const id = b.dataset.convRec, r = w.conv.rec;
      if (!w.conv.jugadores.includes(id)) w.conv.jugadores.push(id);
      if (r.includes(id)) r.splice(r.indexOf(id), 1); else r.push(id);
      const it = b.parentElement;
      it.classList.add('on'); it.querySelector('.jug-card').classList.add('on');
      it.classList.toggle('rec', r.includes(id)); b.setAttribute('aria-pressed', r.includes(id));
      return contarConv();
    }
    if (b.dataset.plMover) {
      // Intercambia el puesto con el vecino; las horas se quedan en su sitio, así que los dos cambian de hora
      const ps = participantesPl(w), i = ps.findIndex((x) => x.id === b.dataset.plMover), j = i + +b.dataset.dir;
      if (i < 0 || j < 0 || j >= ps.length) return;
      const a = ps[i].id, c = ps[j].id;
      w.orden = ps.map((x) => x.id);
      [w.orden[i], w.orden[j]] = [w.orden[j], w.orden[i]];
      const ha = w.citas[a], hc = w.citas[c];
      if (hc) w.citas[a] = hc; else delete w.citas[a];
      if (ha) w.citas[c] = ha; else delete w.citas[c];
      pintar();
      return box.querySelector(`[data-pl-mover="${a}"][data-dir="${b.dataset.dir}"]:not([disabled])`)?.focus();
    }
    if (b.dataset.plQuitar) {
      const id = b.dataset.plQuitar;
      const m = w.medidas[id];
      if (m && (m.peso !== '' || m.pliegues !== '') && !confirm('Este jugador ya tiene medidas en estos pliegues. ¿Quitarlo y borrar sus medidas?')) return;
      w.extra = w.extra.filter((x) => x !== id);
      w.manuales = w.manuales.filter((x) => x.id !== id);
      if (activos().some((j) => j.id === id) && !w.fuera.includes(id)) w.fuera.push(id); // jugador del equipo: queda desconvocado
      delete w.medidas[id]; delete w.citas[id];
      return pintar();
    }
    if (b.dataset.cambiarTipo) {
      const antes = lugarPorDefecto(w);
      w.tipo = b.dataset.cambiarTipo;
      completarEvento(w);
      if (!w.lugar || w.lugar === antes) w.lugar = lugarPorDefecto(w);
      return pintar();
    }
    if (b.dataset.anadirEj) {
      const ej = ejercicio(b.dataset.anadirEj);
      w.ejercicios.push({ ejercicioId: ej.id, duracion: ej.duracion || 10, fase: sel.fase });
      ordenarSesion(w);
      b.classList.add('anadido');
      setTimeout(pintar, 120);
      return;
    }
    const acc = b.dataset.acc;
    const i = +b.closest('[data-i]')?.dataset.i;
    if (acc === 'x') return cerrarModal();
    if (acc === 'ver-hoja') { modo = 'hoja'; return pintar(); }
    if (acc === 'editar-ses') { modo = 'editar'; return pintar(); }
    if (acc === 'imprimir') return imprimirHoja();
    if (acc === 'conv-texto') { e.preventDefault(); modoPrevio = modo; modo = 'conv'; caja.scrollTop = 0; return pintar(); }
    if (acc === 'conv-volver') { modo = modoPrevio; return pintar(); }
    if (acc === 'pl-mano') {
      const inp = box.querySelector('[data-pl-mano]'), nombre = inp.value.trim();
      if (!nombre) return inp.focus();
      w.manuales.push({ id: 'm_' + uid(), nombre });
      pintar();
      return box.querySelector('[data-pl-mano]').focus();
    }
    if (acc === 'pl-asignar') {
      const v = (k) => box.querySelector(`[data-rep=${k}]`).value;
      const ini = aMin(v('desde')), cada = Math.max(1, +v('cada') || 10), turno = Math.max(1, +v('turno') || 1);
      if (ini == null) { aviso('Pon la hora de la primera citación', '#ef4444'); return box.querySelector('[data-rep=desde]').focus(); }
      const ps = participantesPl(w);
      if (ps.some((x) => w.citas[x.id]) && !confirm('Algunos jugadores ya tienen hora. ¿Sustituirlas por los turnos nuevos?')) return;
      ps.forEach((x, k) => { w.citas[x.id] = aHora(ini + Math.floor(k / turno) * cada); });
      sel.repAbierto = true;
      sel.rep = { desde: v('desde'), cada, turno };
      return pintar();
    }
    if (acc === 'pl-sin-horas') { w.citas = {}; return pintar(); }
    if (acc === 'conv-copiar') {
      const t = $('#conv-txt').value;
      try { await navigator.clipboard.writeText(t); } catch { $('#conv-txt').select(); document.execCommand('copy'); }
      return aviso('Texto copiado');
    }
    if (acc === 'conv-compartir') return navigator.share({ text: $('#conv-txt').value }).catch(() => {});
    if (acc === 'conv-todos' || acc === 'conv-ninguno') {
      const ids = activos().map((j) => j.id);
      w.conv.jugadores = w.conv.jugadores.filter((id) => !ids.includes(id));
      if (acc === 'conv-todos') w.conv.jugadores.unshift(...ids);
      contarConv();
      return pintar();
    }
    if (acc === 'sel-abrir') {
      sel.fase = sel.fase === b.dataset.fase ? '' : b.dataset.fase;
      pintar();
      if (sel.fase) box.querySelector('[data-selt]')?.focus();
      return;
    }
    if (acc === 'nuevo-ej-fase') {
      const fase = b.dataset.fase;
      return abrirEjercicio(null, {
        tipo: fase === 'Parte principal' ? 'Táctica' : fase,
        alGuardar: (ej) => { w.ejercicios.push({ ejercicioId: ej.id, duracion: ej.duracion || 10, fase }); ordenarSesion(w); volver()(); },
        alCancelar: volver(),
      });
    }
    if (acc === 'editar-ej') return abrirEjercicio(ejercicio(w.ejercicios[i].ejercicioId), { alGuardar: volver(), alCancelar: volver() });
    if (acc === 'si-subir' || acc === 'si-bajar') {
      const j = acc === 'si-subir' ? i - 1 : i + 1;
      if (w.ejercicios[j]?.fase !== w.ejercicios[i].fase) return;
      [w.ejercicios[i], w.ejercicios[j]] = [w.ejercicios[j], w.ejercicios[i]];
      return pintar();
    }
    if (acc === 'si-quitar') { w.ejercicios.splice(i, 1); return pintar(); }
    if (acc === 'borrar') {
      if (!confirm(`¿Borrar «${tituloEv(w)}» del ${fechaLarga(w.fecha)}?`)) return;
      eventos = eventos.filter((x) => x.id !== w.id);
      await almacen.quitar('eventos', w.id);
      cerrarModal();
      return pintarVista();
    }
    if (acc === 'guardar') {
      if (!(await guardarEv())) return;
      aviso('Guardado');
      pintarVista();
      if (w.tipo === 'entrenamiento') { modo = 'hoja'; return pintar(); }
      return cerrarModal();
    }
    if (acc === 'analisis') {
      if (!(await guardarEv())) return;
      cerrarModal();
      const ev2 = eventos.find((x) => x.id === w.id);
      if (ev2.analisisId && (await almacen.leer(ev2.analisisId))) return abrirProyecto(ev2.analisisId);
      mostrarAnalisis(E, { guardarEquipo, alCerrar: () => pintarVista(), jugadoresEntidad });
      ev2.analisisId = await crearAnalisis(`${tituloEv(ev2)} · ${fechaCorta(ev2.fecha)}`, { eventoId: ev2.id });
      await almacen.poner('eventos', ev2);
    }
  });
}

const minFase = (w, f) => w.ejercicios.filter((it) => it.fase === f).reduce((a, it) => a + (+it.duracion || 0), 0);
const totalSesion = (w) => {
  const t = minutosSesion(w);
  const fin = aMin(w.hora) != null && t ? ` · ${w.hora}–${aHora(aMin(w.hora) + t)}` : '';
  return `<b>${t}</b> min${fin}`;
};

function htmlVistaHoja(w) {
  return `
    <div class="hoja-acc">
      <button type="button" class="btn" data-acc="editar-ses">✎ Editar sesión</button>
      <button type="button" class="btn" data-acc="imprimir">Imprimir / PDF</button>
      <button type="button" class="btn" data-acc="conv-texto">Convocatoria</button>
      <span class="espacio"></span>
      <button type="button" class="btn prim" data-acc="x">Cerrar</button>
    </div>
    <div class="hoja-papel">${htmlHoja(w)}</div>`;
}

function htmlResultadosSel(sel) {
  const l = ejFiltrados(sel);
  if (!ejercicios.length) return '<div class="vacio peq">Sin ejercicios en el catálogo</div>';
  if (!l.length) return '<div class="vacio peq">Sin resultados</div>';
  return l.map((ej) => `<button type="button" class="sel-ej" data-anadir-ej="${ej.id}" style="--t:${colorTipo(ej.tipo)}">
    ${miniEj(ej)}<span class="sel-nombre">${esc(ej.nombre)}</span><span class="tipo-chip">${esc(ej.tipo || '')}</span>${ej.duracion ? `<span class="sel-min">${ej.duracion}′</span>` : ''}<span class="sel-mas">＋</span></button>`).join('');
}

/** Desplegable para tomar un objetivo de los contenidos tácticos anotados en las semanas (primero la de la sesión). */
function htmlTactSel(w, campo) {
  const l0 = w.fecha ? lunesDe(w.fecha) : null;
  const usados = new Set(campo === 'objGeneral' ? [] : puntos(w.objEspecificos).map((x) => x.toLowerCase()));
  const grupos = [...semanas.values()].filter((x) => puntos(x.tactico).length)
    .sort((a, b) => (b.lunes === l0) - (a.lunes === l0) || b.lunes.localeCompare(a.lunes)).slice(0, 8)
    .map((x) => [x, puntos(x.tactico).filter((t) => !usados.has(t.toLowerCase()))]).filter(([, ps]) => ps.length);
  if (!grupos.length) return '';
  return `<select class="tact-sel" data-tact="${campo}" aria-label="Elegir de los contenidos tácticos"><option value="">＋ De los contenidos tácticos…</option>
    ${grupos.map(([x, ps]) => `<optgroup label="${x.lunes === l0 ? 'Esta semana · ' : ''}S${semanaIso(x.lunes)} · ${fechaCorta(x.lunes)}">${ps.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}</optgroup>`).join('')}</select>`;
}

function htmlSesionEd(w, sel) {
  const hs = horarios(w);
  return `
    ${htmlConvEd(w, sel)}
    <h4 class="sec-t sec-barra">Objetivos</h4>
    <label class="campo"><span>Objetivos generales</span><input data-e="objGeneral" value="${esc(w.objGeneral)}" maxlength="160" placeholder="MdJ ofensivo: ataque 3-1"></label>
    ${htmlTactSel(w, 'objGeneral')}
    <div class="campo"><span>Objetivos específicos</span>${htmlLista('objEspecificos', w.objEspecificos, 'Fijar al pívot rival con el cierre')}</div>
    ${htmlTactSel(w, 'objEspecificos')}
    <div class="sesion-cab sec-barra"><h4>Contenidos</h4><span class="ses-total" id="ses-total">${totalSesion(w)}</span></div>
    ${FASES.map((fase) => {
      const its = w.ejercicios.map((it, i) => [it, i]).filter(([it]) => it.fase === fase);
      return `<section class="fase-ed">
        <div class="fase-cab"><h5>${fase}</h5><span class="fase-min" data-fase-min="${fase}">${minFase(w, fase) ? minFase(w, fase) + '′' : ''}</span>
          <span class="espacio"></span>
          <button type="button" class="btn peq${sel.fase === fase ? ' activo' : ''}" data-acc="sel-abrir" data-fase="${fase}">＋ Del catálogo</button>
          <button type="button" class="btn peq" data-acc="nuevo-ej-fase" data-fase="${fase}">＋ Nuevo ejercicio</button></div>
        ${sel.fase === fase ? `<div class="selector">
          <div class="fila"><input type="search" data-selt value="${esc(sel.texto)}" placeholder="Buscar…" aria-label="Buscar ejercicio">
            <select data-selk aria-label="Tipo"><option value="">Todos los tipos</option>${tiposEjUsados().map((x) => `<option value="${esc(x)}" ${sel.tipo === x ? 'selected' : ''}>${esc(x || 'Sin tipo')}</option>`).join('')}</select></div>
          <div class="sel-res" id="sel-res">${htmlResultadosSel(sel)}</div></div>` : ''}
        ${its.length ? `<ol class="sesion">${its.map(([it, i], k) => {
          const ej = ejercicio(it.ejercicioId);
          return `<li class="sesion-item" data-i="${i}" style="--t:${colorTipo(ej.tipo)}">
            <span class="si-num">${k + 1}</span>${miniEj(ej)}
            <button type="button" class="si-info" data-acc="editar-ej" title="Editar el ejercicio"><b>${esc(ej.nombre)}</b>
              <span class="si-meta">${ej.estructura ? `<span>${esc(ej.estructura)}</span>` : ''}${ej.dimensiones ? `<span>${esc(ej.dimensiones)}</span>` : ''}<span class="si-hora">${hs[i] ? `${hs[i].ini}–${hs[i].fin}` : ''}</span></span></button>
            <label class="si-min"><input type="number" data-si="duracion" value="${esc(it.duracion)}" min="0" max="240" aria-label="Minutos">′</label>
            <span class="si-acc">
              <button type="button" class="btn icono peq" data-acc="si-subir" title="Subir" ${its[k - 1] ? '' : 'disabled'}>↑</button>
              <button type="button" class="btn icono peq" data-acc="si-bajar" title="Bajar" ${its[k + 1] ? '' : 'disabled'}>↓</button>
              <button type="button" class="btn icono peq peligro" data-acc="si-quitar" title="Quitar de la sesión">✕</button>
            </span>
          </li>`;
        }).join('')}</ol>` : ''}
      </section>`;
    }).join('')}
    <label class="campo"><span>Notas</span><textarea data-e="notas" rows="2">${esc(w.notas)}</textarea></label>`;
}

// ---------------------------------------------------------------------------
// Pliegues: jugadores (del equipo, de otros equipos de la entidad o a mano),
// hora de citación de cada uno y sus medidas
// ---------------------------------------------------------------------------
function participantesPl(w) {
  // Jugadores del equipo, salvo los desconvocados (w.fuera)
  const propios = activos().filter((j) => !(w.fuera || []).includes(j.id)).map((j) => ({ id: j.id, j, quitar: true }));
  const otros = w.extra.map(jugConv).filter(Boolean).map((x) => ({ id: x.j.id, j: x.j, eq: x.eq, quitar: true }));
  const mano = w.manuales.map((m) => ({ id: m.id, j: { id: m.id, nombre: m.nombre }, manual: true, quitar: true }));
  const todos = [...propios, ...otros, ...mano];
  // Orden elegido con las flechas; los que no estén en él, al final en su orden natural
  const pos = new Map((w.orden || []).map((id, k) => [id, k]));
  return todos.map((x, k) => [x, pos.has(x.id) ? pos.get(x.id) : 1e6 + k]).sort((a, b) => a[1] - b[1]).map(([x]) => x);
}
/** Jugadores con hora de citación, ordenados por hora. */
function citadosPl(w) {
  return participantesPl(w).filter((x) => w.citas[x.id]).sort((a, b) => w.citas[a.id].localeCompare(w.citas[b.id]));
}
const tituloPlDefecto = () => `Pliegues ${E.nombre}`;

function htmlPlieguesEd(w, sel = {}) {
  const rp = sel.rep || { desde: w.hora || '', cada: 10, turno: 2 };
  const ps = participantesPl(w);
  const usados = new Set(ps.map((x) => x.id));
  const desconv = activos().filter((j) => w.fuera.includes(j.id)).sort(ordenDorsal);
  const otros = equiposEntidad().map((eq) => [eq, (eq.jugadores || []).filter((j) => !j.baja && !usados.has(j.id)).sort(ordenDorsal)]).filter(([, l]) => l.length);
  if (desconv.length) otros.unshift([{ nombre: `${E.nombre} (desconvocados)` }, desconv]);
  const nCit = ps.filter((x) => w.citas[x.id]).length;
  return `
    <div class="pl-cab">
      <h4>Jugadores <span class="cuenta">${ps.length || ''}</span></h4>
      <span class="espacio"></span>
      <button type="button" class="btn peq" data-acc="conv-texto">Convocatoria para WhatsApp${nCit ? ` (${nCit})` : ''}</button>
    </div>
    <details class="pl-reparto" ${sel.repAbierto ? 'open' : ''}>
      <summary>Asignar horas de citación por turnos</summary>
      <div class="pl-reparto-c">
        <label class="campo"><span>Primera citación</span><input type="time" data-rep="desde" value="${esc(rp.desde)}"></label>
        <label class="campo"><span>Cada (min)</span><input type="number" data-rep="cada" value="${esc(rp.cada)}" min="1" max="120"></label>
        <label class="campo"><span>Jugadores por turno</span><input type="number" data-rep="turno" value="${esc(rp.turno)}" min="1" max="30"></label>
        <button type="button" class="btn" data-acc="pl-asignar">Asignar a todos</button>
        <button type="button" class="btn" data-acc="pl-sin-horas">Quitar horas</button>
      </div>
    </details>
    ${ps.length ? `<table class="tabla medidas pl-tabla"><tr><th>Jugador</th><th>Citación</th><th>Peso (kg)</th><th>Σ pliegues (mm)</th><th></th></tr>
      ${ps.map((x, k) => `<tr>
        <td><span class="med-jug">${avatarJug(x.j)}<span>${esc(x.j.nombre || 'Sin nombre')}${x.eq ? ` <small class="pl-eq">${esc(abrevEq(x.eq))}</small>` : ''}${x.manual ? ' <small class="pl-eq mano">a mano</small>' : ''}</span></span></td>
        <td data-l="Citación"><input type="time" data-cita="${x.id}" value="${esc(w.citas[x.id] || '')}" aria-label="Hora de citación de ${esc(x.j.nombre)}"></td>
        <td data-l="Peso (kg)"><input type="number" step="0.1" min="0" data-med="peso" data-jug="${x.id}" value="${esc(w.medidas[x.id]?.peso ?? '')}" aria-label="Peso"></td>
        <td data-l="Σ pliegues (mm)"><input type="number" step="0.1" min="0" data-med="pliegues" data-jug="${x.id}" value="${esc(w.medidas[x.id]?.pliegues ?? '')}" aria-label="Σ pliegues"></td>
        <td class="pl-acc"><button type="button" class="btn icono peq" data-pl-mover="${x.id}" data-dir="-1" title="Subir en la lista" aria-label="Subir a ${esc(x.j.nombre)}" ${k === 0 ? 'disabled' : ''}>↑</button><button type="button" class="btn icono peq" data-pl-mover="${x.id}" data-dir="1" title="Bajar en la lista" aria-label="Bajar a ${esc(x.j.nombre)}" ${k === ps.length - 1 ? 'disabled' : ''}>↓</button>${x.quitar ? `<button type="button" class="btn icono peq" data-pl-quitar="${x.id}" title="Desconvocar de los pliegues" aria-label="Desconvocar">✕</button>` : ''}</td></tr>`).join('')}</table>`
      : '<div class="vacio peq">Sin jugadores</div>'}
    <p class="muted pl-ayuda">En la convocatoria salen los jugadores que tienen hora de citación.</p>
    <div class="pl-anadir">
      ${otros.length ? `<label class="campo"><span>${desconv.length ? 'Volver a convocar o añadir de otro equipo' : 'Jugador de otro equipo'}</span><select data-pl-otro><option value="">＋ Añadir…</option>
        ${otros.map(([eq, l]) => `<optgroup label="${esc(eq.nombre)}">${l.map((j) => `<option value="${j.id}">${esc(j.nombre || 'Sin nombre')}</option>`).join('')}</optgroup>`).join('')}</select></label>` : ''}
      <label class="campo"><span>Jugador a mano</span><span class="pl-mano"><input data-pl-mano maxlength="80" placeholder="Nombre y apellidos"><button type="button" class="btn" data-acc="pl-mano">Añadir</button></span></label>
    </div>`;
}

function textoPliegues(w) {
  const d = deIso(w.fecha), mesN = MESES[d.getMonth()];
  const nombre = (x) => (x.j.nombre || 'Sin nombre').trim() + (x.eq ? ` (${abrevEq(x.eq)})` : '');
  const L = [`📏 ${(w.titulo || '').trim() || tituloPlDefecto()}`, ''];
  L.push(`🗓 ${DIAS[(d.getDay() + 6) % 7]}, ${d.getDate()} de ${mesN[0].toUpperCase() + mesN.slice(1)}`);
  if (w.lugar) L.push(`🏟️ Lugar: ${w.lugar}`);
  let hora = null;
  for (const x of citadosPl(w)) {
    if (w.citas[x.id] !== hora) { hora = w.citas[x.id]; L.push('', `⌚ ${horaCorta(hora)} h`); }
    L.push(nombre(x));
  }
  L.push('', TEXTO_CONV.pliegues);
  return L.join('\n');
}

/** Marcador: primero los goles del local y después los del visitante (se guardan como a favor / en contra). */
function htmlMarcador(w) {
  const casilla = (k, nombre) => `<label class="mc-eq"><input data-e="${k}" type="number" min="0" max="99" value="${esc(w[k])}" aria-label="Goles de ${esc(nombre)}"><small>${esc(nombre)}</small></label>`;
  const nos = casilla('golesFavor', E.nombre), ellos = casilla('golesContra', w.rival || 'Rival');
  return w.condicion === 'visitante' ? `${ellos}<b>–</b>${nos}` : `${nos}<b>–</b>${ellos}`;
}

/** Postpartido: minutos jugados por cada convocado. */
function htmlMinutosEd(w) {
  const l = convocados(w);
  w.minutos ||= {};
  if (!l.length) return '<p class="muted pp-vacio">Convoca jugadores para anotar sus minutos.</p>';
  const total = l.reduce((t, x) => t + (+w.minutos[x.j.id] || 0), 0);
  return `<ul class="pp-min">${l.map((x) => `<li>
      ${avatarJug(x.j)}<span class="pp-dorsal">${esc(x.j.dorsal ?? '')}</span>
      <span class="pp-nombre">${esc(x.j.nombre || 'Sin nombre')}${x.fuera ? ` <small>${esc(abrevEq(x.eq))}</small>` : ''}</span>
      <label class="pp-in"><input type="number" inputmode="numeric" min="0" max="60" data-min="${x.j.id}" value="${esc(w.minutos[x.j.id] ?? '')}" placeholder="0" aria-label="Minutos de ${esc(x.j.nombre || 'jugador')}">′</label>
    </li>`).join('')}</ul>
    <p class="pp-total">Total <b id="pp-total">${total}′</b></p>`;
}

function htmlEvento(w, esNuevo, sel) {
  const t = TIPOS_EV[w.tipo];
  const c = (k, label, extra = '', clase = '') => `<label class="campo ${clase}"><span>${label}</span><input data-e="${k}" value="${esc(w[k] ?? '')}" ${extra}></label>`;
  let cuerpo = '';
  if (w.tipo === 'partido') {
    cuerpo = `
      <h4 class="sec-t sec-barra">Datos del partido</h4>
      <div class="rejilla-3">
        ${c('rival', 'Rival', 'maxlength="80" autofocus', 'span-2')}
        <label class="campo"><span>Condición</span><div class="seg">${['local', 'visitante'].map((x) => `<button type="button" class="${w.condicion === x ? 'on' : ''}" data-cond="${x}">${x === 'local' ? 'Local' : 'Visitante'}</button>`).join('')}</div></label>
        ${c('fecha', 'Fecha', 'type="date" required')}
        ${c('hora', 'Hora', 'type="time"')}
        ${c('jornada', 'Jornada', 'maxlength="10"')}
        ${c('competicion', 'Competición')}
        ${c('lugar', 'Lugar', '', 'span-2')}
      </div>
      ${htmlConvEd(w, sel)}
      <h4 class="sec-t sec-barra">Postpartido</h4>
      <div class="campo"><span>Resultado <small class="muted">(local – visitante)</small></span><div class="marcador-in" id="marcador-in">${htmlMarcador(w)}</div></div>
      <div class="campo"><div class="pp-cab"><span>Minutos jugados</span>
        <label class="btn peq" title="Lee los minutos de cada jugador de un PDF (acta, informe de minutos…)">Cargar PDF de minutos<input type="file" accept="application/pdf,.pdf" data-min-pdf hidden></label></div>
        <div id="pp-min">${htmlMinutosEd(w)}</div></div>
      <div class="fila"><button type="button" class="btn" data-acc="analisis">▶ ${w.analisisId ? 'Abrir análisis de vídeo' : 'Crear análisis de vídeo'}</button></div>`;
  } else if (w.tipo === 'entrenamiento') {
    cuerpo = htmlSesionEd(w, sel);
  } else {
    cuerpo = `
      <div class="rejilla-3">${c('titulo', 'Título', 'maxlength="100" placeholder="Pliegues"', 'span-2')}${c('lugar', 'Lugar')}</div>
      ${htmlPlieguesEd(w, sel)}
      <label class="campo"><span>Notas</span><textarea data-e="notas" rows="2">${esc(w.notas)}</textarea></label>`;
  }
  return `
    <div class="ev-cab" style="--c:${t.color}">
      <div class="seg seg-tipo">${Object.entries(TIPOS_EV).map(([k, x]) => `<button type="button" class="${k === w.tipo ? 'on' : ''}" data-cambiar-tipo="${k}" style="--c:${x.color}">${ICONO_EV[k]}${x.nombre}</button>`).join('')}</div>
    </div>
    ${w.tipo !== 'pliegues' ? '' : `<div class="rejilla-3 ev-cuando">
      ${c('fecha', 'Fecha', 'type="date" required')}
      ${c('hora', 'Hora', 'type="time"')}
      ${c('duracion', 'Duración (min)', 'type="number" min="0" max="600"')}
    </div>`}
    ${cuerpo}
    <div class="fila sep">
      ${esNuevo ? '' : '<button type="button" class="btn peligro" data-acc="borrar">Borrar</button>'}
      <span class="espacio"></span>
      <button type="button" class="btn" data-acc="x">Cancelar</button>
      ${w.tipo === 'entrenamiento' && !esNuevo ? '<button type="button" class="btn" data-acc="ver-hoja">Ver hoja</button>' : ''}
      <button type="button" class="btn prim" data-acc="guardar">${esNuevo ? 'Añadir al calendario' : 'Guardar'}</button>
    </div>`;
}

// ---------------------------------------------------------------------------
// Importar el calendario de competición (PDF de la federación)
// ---------------------------------------------------------------------------
function abrirImportarCal() {
  const caja = abrirModal(`
    <form class="form-modal imp-cal" id="f-imp">
      <h3>Importar calendario de competición</h3>
      <p class="muted">Sube el PDF del calendario de la federación. Se añaden al calendario de <b>${esc(E.nombre)}</b> los partidos del equipo que elijas.</p>
      <label class="btn imp-archivo">Elegir PDF<input type="file" accept="application/pdf,.pdf" data-pdf hidden></label>
      <div id="imp-res"></div>
      <div class="fila sep">
        <span class="espacio"></span>
        <button type="button" class="btn" data-x>Cancelar</button>
        <button class="btn prim" disabled>Importar</button>
      </div>
    </form>`);
  const f = caja.querySelector('form');
  const res = caja.querySelector('#imp-res');
  const btn = f.querySelector('.btn.prim');
  let datos = null;
  caja.querySelector('[data-x]').onclick = cerrarModal;

  const existe = (p, rival) => eventos.some((ev) => ev.equipoId === E.id && ev.tipo === 'partido' && ev.fecha === p.fecha && claveNombre(ev.rival) === claveNombre(rival));
  const propios = () => {
    const eq = f.querySelector('[name=eq]').value;
    return datos.partidos.filter((p) => p.local === eq || p.visitante === eq).map((p) => {
      const local = p.local === eq, rival = local ? p.visitante : p.local;
      return { ...p, rival, condicion: local ? 'local' : 'visitante', ya: existe(p, rival) };
    });
  };
  const pintarLista = () => {
    const ps = propios(), nuevos = ps.filter((p) => !p.ya).length;
    caja.querySelector('#imp-lista').innerHTML = ps.length ? ps.map((p) => `
      <li class="${p.ya ? 'ya' : ''}"><b>J${p.jornada}</b><span>${fechaCorta(p.fecha)}</span>
        <span class="imp-cond">${p.condicion === 'local' ? 'vs' : 'en'}</span><span class="imp-rival">${esc(p.rival)}</span>${p.ya ? '<em>Ya está</em>' : ''}</li>`).join('')
      : '<li class="muted">Este equipo no tiene partidos en el documento.</li>';
    btn.disabled = !nuevos;
    btn.textContent = nuevos ? `Importar ${nuevos} partido${nuevos === 1 ? '' : 's'}` : 'Importar';
  };

  f.querySelector('[data-pdf]').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    res.innerHTML = '<p class="muted">Leyendo el calendario…</p>';
    try { datos = await leerCalendarioPdf(file); } catch (err) { console.warn(err); datos = null; }
    if (!datos?.partidos.length) { btn.disabled = true; res.innerHTML = '<p class="imp-error">No se han encontrado jornadas en este PDF. Comprueba que es el calendario de la federación («Jornada 1 - (dd-mm-aaaa)»).</p>'; return; }
    const sug = equipoParecido(E.nombre + ' ' + (E.entidad || ''), datos.equipos.length ? datos.equipos : [...new Set(datos.partidos.flatMap((p) => [p.local, p.visitante]))]);
    const lista = datos.equipos.length ? datos.equipos : [...new Set(datos.partidos.flatMap((p) => [p.local, p.visitante]))];
    res.innerHTML = `
      <div class="rejilla-2">
        <label class="campo"><span>Tu equipo en el documento</span><select name="eq">${[...lista].sort((a, b) => a.localeCompare(b, 'es')).map((x) => `<option ${x === sug ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
        <label class="campo"><span>Hora de los partidos</span><input type="time" name="hora" value="${TIPOS_EV.partido.hora}"></label>
      </div>
      <label class="campo"><span>Competición</span><input name="competicion" value="${esc(datos.competicion)}" maxlength="80"></label>
      <p class="muted imp-nota">El documento solo trae la fecha de cada jornada: la hora y el pabellón se cambian después en cada partido.</p>
      <ul class="imp-lista" id="imp-lista"></ul>`;
    f.querySelector('[name=eq]').addEventListener('change', pintarLista);
    pintarLista();
  });

  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!datos) return;
    const hora = f.querySelector('[name=hora]').value || TIPOS_EV.partido.hora;
    const competicion = f.querySelector('[name=competicion]').value.trim();
    const nuevos = propios().filter((p) => !p.ya);
    for (const p of nuevos) {
      const ev = nuevoEvento('partido', p.fecha);
      Object.assign(ev, { hora, rival: p.rival, condicion: p.condicion, competicion, jornada: String(p.jornada) });
      ev.lugar = lugarPorDefecto(ev);
      completarConv(ev);
      ev.conv.citacion = citacionPorDefecto(ev);
      await almacen.poner('eventos', ev);
      eventos.push(ev);
    }
    cerrarModal();
    const primero = nuevos.map((p) => p.fecha).sort()[0];
    if (primero) { const d = deIso(primero); mes = { y: d.getFullYear(), m: d.getMonth() }; }
    pintarVista();
    aviso(`${nuevos.length} partido${nuevos.length === 1 ? '' : 's'} añadido${nuevos.length === 1 ? '' : 's'} al calendario`, '#000');
  });
}

// ---------------------------------------------------------------------------
// Interacción en las vistas
// ---------------------------------------------------------------------------
vistaEl.addEventListener('click', (e) => {
  const t = e.target;
  const b = t.closest('button, [data-fecha]');
  if (!b) return;
  if (b.hasAttribute('data-importar-cal')) return abrirImportarCal();
  if (b.dataset.exportar) return abrirPlanPdf(b.dataset.exportar);
  if (b.dataset.cal) {
    if (b.dataset.cal === 'hoy') mes = { y: new Date().getFullYear(), m: new Date().getMonth() };
    else { const d = new Date(mes.y, mes.m + +b.dataset.cal, 1); mes = { y: d.getFullYear(), m: d.getMonth() }; }
    return pintarVista();
  }
  if (b.dataset.waSem) return abrirPlanWhatsApp(b.dataset.waSem);
  if (b.dataset.semana) { semanaVista = b.dataset.semana; return ir(E.id, 'semanas'); }
  if (b.dataset.semnav) {
    semanaVista = b.dataset.semnav === 'hoy' ? lunesDe(hoy()) : sumarDias(semanaVista, 7 * +b.dataset.semnav);
    return pintarVista();
  }
  if (b.dataset.ev) return abrirEvento(eventos.find((x) => x.id === b.dataset.ev));
  if (b.dataset.nuevoEv) return elegirTipo(b.dataset.nuevoEv);
  if (b.dataset.jug) return abrirJugador(E.jugadores.find((j) => j.id === b.dataset.jug));
  if (b.dataset.acc === 'nuevo-jug') return abrirJugador(null);
  if (b.dataset.ej) return abrirEjercicio(ejercicios.find((x) => x.id === b.dataset.ej));
  if (b.dataset.acc === 'nuevo-ej') return abrirEjercicio(null);
  if (b.dataset.fejTipo != null) {
    filtroEj.tipo = filtroEj.tipo === b.dataset.fejTipo ? '' : b.dataset.fejTipo;
    return pintarVista();
  }
  if (b.dataset.fecha && !t.closest('.ev')) {
    // En el móvil, tocar un día con eventos lleva a ese día en la agenda.
    const ag = enMovil() && document.getElementById('ag-' + b.dataset.fecha);
    if (ag) {
      ag.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
      ag.classList.remove('destacado'); void ag.offsetWidth; ag.classList.add('destacado');
      return;
    }
    return elegirTipo(b.dataset.fecha);
  }
});

vistaEl.addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.fej === 'texto') { filtroEj.texto = t.value; $('#ej-res').innerHTML = htmlListaEj(); return; }
  if (t.dataset.s) { const s = semana(semanaVista); s[t.dataset.s] = t.value; guardarSemana(s); }
});
// Listas editables (semana y objetivos de la sesión): Intro crea un punto debajo;
// borrar en un punto vacío lo quita. Cada punto crece en alto con su texto.
function ajustarAlto(t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }
function nuevoPunto(ul, trasLi, valor = '') {
  const li = document.createElement('li');
  li.innerHTML = `<textarea data-li rows="1" aria-label="Punto"></textarea><button type="button" class="li-quitar" data-li-quitar title="Quitar este punto" aria-label="Quitar este punto">×</button>`;
  li.querySelector('textarea').value = valor;
  if (trasLi) trasLi.after(li); else ul.append(li);
  ul.querySelectorAll('[data-li]').forEach((x) => x.removeAttribute('placeholder'));
  ajustarAlto(li.querySelector('textarea'));
  li.querySelector('textarea').focus();
  return li;
}
/** Activa las listas de `root`; `guardar(campo, texto)` recibe el texto con un punto por línea. */
function activarListas(root, guardar) {
  const guardarLista = (ul) => guardar(ul.dataset.lista, [...ul.querySelectorAll('[data-li]')].map((i) => i.value.trim()).filter(Boolean).join('\n'));
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-li-mas], [data-li-quitar]');
    if (!b) return;
    if (b.dataset.liMas) return nuevoPunto(root.querySelector(`[data-lista="${b.dataset.liMas}"]`), null);
    const li = b.closest('li'), ul = li.parentElement;
    if (ul.children.length > 1) li.remove(); else li.querySelector('[data-li]').value = '';
    guardarLista(ul);
  });
  root.addEventListener('input', (e) => {
    if (e.target.hasAttribute?.('data-li')) { ajustarAlto(e.target); guardarLista(e.target.closest('[data-lista]')); }
  });
  root.addEventListener('keydown', (e) => {
    const t = e.target;
    if (!t.hasAttribute?.('data-li') || e.isComposing) return;
    const li = t.closest('li'), ul = li.parentElement;
    if (e.key === 'Enter') {
      e.preventDefault();
      const resto = t.value.slice(t.selectionEnd);
      t.value = t.value.slice(0, t.selectionStart);
      const n = nuevoPunto(ul, li, resto.trim());
      n.querySelector('[data-li]').setSelectionRange(0, 0);
      guardarLista(ul);
    } else if (e.key === 'Backspace' && !t.value && ul.children.length > 1) {
      e.preventDefault();
      const prev = li.previousElementSibling || li.nextElementSibling;
      li.remove();
      const pi = prev.querySelector('[data-li]'); pi.focus(); pi.setSelectionRange(pi.value.length, pi.value.length);
      guardarLista(ul);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const enBorde = e.key === 'ArrowDown' ? t.selectionStart === t.value.length : t.selectionStart === 0;
      const otro = enBorde && (e.key === 'ArrowDown' ? li.nextElementSibling : li.previousElementSibling)?.querySelector('[data-li]');
      if (otro) { e.preventDefault(); otro.focus(); }
    }
  });
  // Pegar varias líneas: un punto por línea.
  root.addEventListener('paste', (e) => {
    const t = e.target;
    if (!t.hasAttribute?.('data-li')) return;
    const ls = puntos(e.clipboardData.getData('text'));
    if (ls.length < 2) return;
    e.preventDefault();
    const li = t.closest('li'), ul = li.parentElement;
    t.value = (t.value.slice(0, t.selectionStart) + ls[0]).trim();
    ajustarAlto(t);
    let ult = li;
    for (const x of ls.slice(1)) ult = nuevoPunto(ul, ult, x);
    guardarLista(ul);
  });
}
activarListas(vistaEl, (campo, texto) => { const s = semana(semanaVista); s[campo] = texto; guardarSemana(s); });
vistaEl.addEventListener('change', (e) => {
  if (e.target.matches('[data-sem-ir]') && e.target.value) { semanaVista = e.target.value; pintarVista(); }
});

$('#btn-mas').addEventListener('click', () => {
  if (vista === 'semanas') return elegirTipo(semanaVista === lunesDe(hoy()) ? hoy() : semanaVista);
  const h = hoy();
  const enMes = deIso(h).getFullYear() === mes.y && deIso(h).getMonth() === mes.m;
  elegirTipo(enMes ? h : iso(new Date(mes.y, mes.m, 1)));
});

// ---------------------------------------------------------------------------
// Arranque (con paso de los datos anteriores a un primer equipo)
// ---------------------------------------------------------------------------
async function migrar() {
  const [ps, pl] = await Promise.all([almacen.lista(), almacen.leerAjuste('plantilla').catch(() => null)]);
  if (!ps.length && !(Array.isArray(pl) && pl.length)) return;
  const eq = { id: uid(), nombre: 'Mi equipo', categoria: '', temporada: temporadaActual(), color: COLORES_EQ[0], jugadores: Array.isArray(pl) ? pl : [], creado: Date.now() };
  await almacen.poner('equipos', eq);
  equipos.push(eq);
  for (const p of ps) if (!p.equipoId) { p.equipoId = eq.id; await almacen.guardar(p); }
}

nube.alFallarGuardado((e) => aviso('No se pudo guardar en la nube: ' + nube.mensajeError(e), '#c00000'));

async function cargarDatos() {
  equipos = await almacen.todos('equipos');
  logos = (await almacen.leerAjuste('logosEntidad').catch(() => null)) || {};
  if (!nube.sesion && !equipos.length) await migrar();
}

/** Copia a la cuenta lo guardado en el dispositivo antes de tener usuario. */
async function subirDatosLocales(siempre = false) {
  const eqs = await almacenLocal.todos('equipos').catch(() => []);
  const marca = 'subido-' + nube.sesion.usuario;
  if (!eqs.length || (!siempre && (await almacenLocal.leerAjuste(marca).catch(() => null)))) return;
  const ya = new Set(equipos.map((x) => x.id));
  const nuevos = eqs.filter((x) => !ya.has(x.id));
  if (!nuevos.length) return;
  const subir = async () => {
    const ids = new Set(nuevos.map((x) => x.id));
    for (const eq of nuevos) await almacen.poner('equipos', eq);
    for (const t of ['eventos', 'ejercicios', 'semanas']) {
      for (const x of await almacenLocal.todos(t)) if (ids.has(x.equipoId)) await almacen.poner(t, x);
    }
    for (const p of await almacenLocal.lista()) if (ids.has(p.equipoId)) await almacen.guardar(p);
    const lgs = (await almacenLocal.leerAjuste('logosEntidad').catch(() => null)) || {};
    if (Object.keys(lgs).length) { logos = { ...lgs, ...logos }; await almacen.guardarAjuste('logosEntidad', logos); }
    equipos.push(...nuevos);
  };
  await ofrecerSubida(nuevos.length, subir);
  await almacenLocal.guardarAjuste(marca, Date.now());
}

(async () => {
  try {
    let s = null;
    try { s = await nube.sesionGuardada(); } catch (x) { aviso(nube.mensajeError(x), '#c00000'); }
    if (!s && (await nube.accesoActivado())) {
      // Pasarela de acceso: portada y, debajo, el formulario para entrar
      $('#equipos').hidden = false;
      $('#elige-t').textContent = 'Acceso entrenadores';
      $('.portada-saltar').textContent = 'Ir al acceso ↓';
      await pedirAcceso($('#lista-equipos'));
      $('.portada-saltar').textContent = 'Ir a equipos ↓';
    }
    await cargarDatos();
    if (nube.sesion) await subirDatosLocales();
  } catch (e) {
    $('#equipos').hidden = false;
    $('#lista-equipos').innerHTML = `<div class="vacio">No se pueden cargar los datos (${esc(nube.mensajeError(e))}).</div>`;
    return;
  }
  ruta();
})();
