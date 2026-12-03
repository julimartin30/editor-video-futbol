// Pasarela de acceso: inicio de sesión de entrenadores, «Mi cuenta», panel del
// administrador (alta de entrenadores con usuario y contraseña), activación
// inicial y la sección «Entrenadores con acceso» de cada equipo.
import { esc } from './util.js?v=2026-12-03.16';
import { abrirModal, cerrarModal, aviso } from './ui.js?v=2026-12-03.16';
import * as nube from './cuentas.js?v=2026-12-03.16';
import { deducir } from './github.js?v=2026-12-03.16';

const ROLES = { entrenador: 'Entrenador', admin: 'Administrador' };
const urlApp = () => location.origin + location.pathname;
const generarClave = () => {
  const letras = 'abcdefghjkmnpqrstuvwxyz', nums = '23456789';
  const r = (s, n) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (x) => s[x % s.length]).join('');
  return `${r(letras, 4)}-${r(nums, 4)}-${r(letras, 4)}`;
};
const usuarioSugerido = (nombre) => nombre.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '').slice(0, 30);
const error = (caja, x) => { const p = caja.querySelector('.acceso-error'); p.textContent = typeof x === 'string' ? x : nube.mensajeError(x); p.hidden = false; };
async function ocupado(boton, texto, fn) {
  const antes = boton.textContent;
  boton.disabled = true; boton.textContent = texto;
  try { return await fn(); } finally { boton.disabled = false; boton.textContent = antes; }
}

// ---------------------------------------------------------------------------
// Inicio de sesión
// ---------------------------------------------------------------------------
/** Pinta el formulario de acceso en `caja` y resuelve con la sesión al entrar. */
export function pedirAcceso(caja) {
  return new Promise((ok) => {
    caja.innerHTML = `
      <form class="acceso" id="f-acceso" autocomplete="on">
        <p class="acceso-intro">Entra con el usuario y la contraseña que te ha dado el administrador del club.</p>
        <label class="campo"><span>Usuario</span><input name="usuario" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
        <label class="campo"><span>Contraseña</span>
          <span class="clave-caja"><input name="clave" type="password" autocomplete="current-password" required>
          <button type="button" class="btn peq" data-ver-clave aria-label="Mostrar contraseña">Ver</button></span></label>
        <p class="acceso-error" role="alert" hidden></p>
        <button class="btn prim acceso-entrar">Entrar</button>
        <p class="muted acceso-pie">¿No tienes usuario? Pídeselo al administrador.</p>
      </form>`;
    const f = caja.querySelector('form');
    f.querySelector('[data-ver-clave]').onclick = (e) => {
      const i = f.clave;
      i.type = i.type === 'password' ? 'text' : 'password';
      e.target.textContent = i.type === 'password' ? 'Ver' : 'Ocultar';
    };
    f.onsubmit = async (e) => {
      e.preventDefault();
      f.querySelector('.acceso-error').hidden = true;
      try { ok(await ocupado(f.querySelector('.acceso-entrar'), 'Entrando…', () => nube.entrar(f.usuario.value, f.clave.value))); }
      catch (x) { error(f, x); }
    };
  });
}

// ---------------------------------------------------------------------------
// Activación (primera vez): el administrador conecta la app con GitHub
// ---------------------------------------------------------------------------
export function abrirActivacion(alActivar) {
  const repo = deducir();
  const caja = abrirModal(`
    <form class="form-modal activar" id="f-activar">
      <h3>Activar el acceso de entrenadores</h3>
      <p>Los datos se guardarán <b>cifrados</b> en el repositorio de GitHub de la app${repo ? ` (<b>${esc(repo.owner)}/${esc(repo.repo)}</b>, rama «datos»)` : ''}. Así los entrenadores entran con su usuario desde cualquier dispositivo y comparten sus equipos, sin servidor.</p>
      ${repo ? '' : '<p class="acceso-error">Abre la app desde su dirección de GitHub Pages (usuario.github.io/repositorio) para activarlo.</p>'}
      <h4>Tu usuario de administrador</h4>
      <div class="rejilla-2">
        <label class="campo"><span>Nombre</span><input name="nombre" required maxlength="60" autofocus></label>
        <label class="campo"><span>Usuario</span><input name="usuario" required maxlength="40" autocapitalize="none" spellcheck="false" pattern="[a-z0-9._\\-]+" title="Minúsculas, números, punto o guion"></label>
        <label class="campo"><span>Contraseña</span><input name="clave" type="password" minlength="8" required autocomplete="new-password"></label>
        <label class="campo"><span>Repite la contraseña</span><input name="repite" type="password" minlength="8" required autocomplete="new-password"></label>
      </div>
      <p class="muted">La contraseña cifra los datos: si la olvidas no se pueden recuperar.</p>
      <h4>Clave de GitHub</h4>
      <ol class="pasos">
        <li>En GitHub: tu foto → <b>Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token</b>.</li>
        <li>En «Repository access» elige <b>Only select repositories</b> y este repositorio.</li>
        <li>En «Permissions → Repository permissions», <b>Contents: Read and write</b>. Pon la caducidad más larga que permita.</li>
        <li>Copia la clave (empieza por <code>github_pat_</code>) y pégala aquí.</li>
      </ol>
      <label class="campo"><span>Clave de GitHub</span><input name="token" required spellcheck="false" autocomplete="off" placeholder="github_pat_…"></label>
      <p class="acceso-error" role="alert" hidden></p>
      <div class="fila sep"><span class="espacio"></span>
        <button type="button" class="btn" data-x>Cancelar</button>
        <button class="btn prim" ${repo ? '' : 'disabled'}>Activar</button></div>
    </form>`);
  const f = caja.querySelector('form');
  caja.querySelector('[data-x]').onclick = cerrarModal;
  let tocado = false;
  f.usuario.addEventListener('input', () => (tocado = true));
  f.nombre.addEventListener('input', () => { if (!tocado) f.usuario.value = usuarioSugerido(f.nombre.value); });
  f.onsubmit = async (e) => {
    e.preventDefault();
    f.querySelector('.acceso-error').hidden = true;
    if (f.clave.value !== f.repite.value) return error(f, 'Las dos contraseñas no coinciden.');
    try {
      await ocupado(f.querySelector('.btn.prim'), 'Activando…', () => nube.activar({ nombre: f.nombre.value.trim(), usuario: f.usuario.value, password: f.clave.value, token: f.token.value.trim() }));
      cerrarModal();
      alActivar();
    } catch (x) { error(f, x); }
  };
}

// ---------------------------------------------------------------------------
// Barra de la cuenta (pantalla de equipos)
// ---------------------------------------------------------------------------
export function htmlCuenta() {
  const p = nube.perfil();
  return `<div class="cuenta-barra">
    <span class="cuenta-quien"><b>${esc(p.nombre)}</b><small>${esc(ROLES[p.rol] || p.rol)} · @${esc(nube.sesion.usuario)}</small></span>
    <span class="estado-sync" id="estado-sync"></span>
    <span class="espacio"></span>
    ${nube.esAdmin() ? '<button type="button" class="btn peq" data-cuenta="admin">Administración</button>' : ''}
    <button type="button" class="btn peq" data-cuenta="mia">Mi cuenta</button>
    <button type="button" class="btn peq" data-cuenta="salir">Salir</button>
  </div>`;
}
const ESTADOS = { enviando: 'Guardando…', pendiente: 'Cambios sin enviar', guardado: 'Guardado' };
nube.alCambiarEstado((e) => {
  document.querySelectorAll('#estado-sync, #estado-sync-lat').forEach((el) => { el.textContent = ESTADOS[e] || ''; el.dataset.estado = e; });
});

export async function accionCuenta(acc, alCambiar) {
  if (acc === 'salir') {
    const pend = nube.pendientes();
    if (!confirm(pend ? `Hay ${pend} cambio(s) sin enviar; se intentarán enviar ahora. ¿Cerrar la sesión en este dispositivo?` : '¿Cerrar la sesión en este dispositivo?')) return;
    await nube.salir();
    location.hash = '';
    location.reload();
  }
  if (acc === 'mia') abrirMiCuenta();
  if (acc === 'admin') abrirAdministracion(alCambiar);
}

function abrirMiCuenta() {
  const p = nube.perfil();
  const caja = abrirModal(`
    <form class="form-modal" id="f-cuenta">
      <h3>Mi cuenta</h3>
      <p><b>${esc(p.nombre)}</b> · @${esc(nube.sesion.usuario)} · ${esc(ROLES[p.rol] || p.rol)}</p>
      <h4>Cambiar la contraseña</h4>
      <label class="campo"><span>Contraseña actual</span><input name="actual" type="password" autocomplete="current-password" required></label>
      <div class="rejilla-2">
        <label class="campo"><span>Nueva contraseña</span><input name="nueva" type="password" autocomplete="new-password" minlength="6" required></label>
        <label class="campo"><span>Repite la nueva</span><input name="repite" type="password" autocomplete="new-password" minlength="6" required></label>
      </div>
      <p class="acceso-error" role="alert" hidden></p>
      <div class="fila sep"><span class="espacio"></span>
        <button type="button" class="btn" data-x>Cerrar</button>
        <button class="btn prim">Cambiar contraseña</button></div>
    </form>`);
  const f = caja.querySelector('form');
  caja.querySelector('[data-x]').onclick = cerrarModal;
  f.onsubmit = async (e) => {
    e.preventDefault();
    f.querySelector('.acceso-error').hidden = true;
    if (f.nueva.value !== f.repite.value) return error(f, 'Las dos contraseñas nuevas no coinciden.');
    try {
      await ocupado(f.querySelector('.btn.prim'), 'Cambiando…', () => nube.cambiarClave(f.actual.value, f.nueva.value));
      cerrarModal(); aviso('Contraseña cambiada', '#000');
    } catch (x) { error(f, x.message === 'CREDENCIALES' ? 'La contraseña actual no es correcta.' : x); }
  };
}

// ---------------------------------------------------------------------------
// Administración
// ---------------------------------------------------------------------------
const textoCredenciales = (u, clave, nueva) => `*Futsal Coachdrawer*\nHola ${u.nombre}, ${nueva ? 'esta es tu nueva contraseña' : 'ya tienes acceso a la app'}.\n\n🔗 ${urlApp()}\n👤 Usuario: ${u.usuario}\n🔑 Contraseña: ${clave}\n\nPuedes cambiar la contraseña en «Mi cuenta».`;

function abrirAdministracion(alCambiar, pestaña = 'entrenadores') {
  const tabs = { entrenadores: 'Entrenadores', equipos: 'Equipos', github: 'Clave de GitHub' };
  const caja = abrirModal(`<div class="admin"><h3>Administración</h3>
    <div class="seg admin-tabs">${Object.entries(tabs).map(([t, n]) => `<button type="button" data-tab="${t}" class="${t === pestaña ? 'on' : ''}">${n}</button>`).join('')}</div>
    <div id="admin-cuerpo"></div>
    <div class="fila sep"><span class="espacio"></span><button type="button" class="btn" data-x>Cerrar</button></div></div>`);
  caja.classList.add('ancha');
  caja.querySelector('[data-x]').onclick = cerrarModal;
  caja.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => abrirAdministracion(alCambiar, b.dataset.tab)));
  const cuerpo = caja.querySelector('#admin-cuerpo');
  if (pestaña === 'entrenadores') pintarEntrenadores(cuerpo);
  else if (pestaña === 'equipos') pintarEquiposAdmin(cuerpo, alCambiar);
  else pintarGitHub(cuerpo);
}

function pintarEntrenadores(cuerpo, aviso_ = '') {
  const us = nube.usuarios().sort((a, b) => (b.activo - a.activo) || a.nombre.localeCompare(b.nombre, 'es'));
  cuerpo.innerHTML = `
    <form class="admin-nuevo" id="f-alta">
      <h4>Nuevo entrenador</h4>
      <div class="admin-alta">
        <label class="campo"><span>Nombre</span><input name="nombre" required maxlength="60" placeholder="Nombre y apellido"></label>
        <label class="campo"><span>Usuario</span><input name="usuario" required maxlength="40" autocapitalize="none" spellcheck="false" pattern="[a-z0-9._\\-]+" title="Minúsculas, números, punto o guion"></label>
        <label class="campo"><span>Contraseña</span><input name="clave" required minlength="6" value="${generarClave()}" spellcheck="false"></label>
      </div>
      <p class="acceso-error" role="alert" hidden></p>
      <div class="fila"><span class="espacio"></span><button class="btn prim">Crear usuario</button></div>
    </form>
    <div id="alta-ok">${aviso_}</div>
    <h4>Entrenadores (${us.length})</h4>
    ${us.length ? `<div class="admin-tabla">${us.map((u) => `<div class="admin-fila${u.activo ? '' : ' inactivo'}" data-usuario="${esc(u.usuario)}">
        <span class="admin-nombre"><b>${esc(u.nombre)}</b><small>@${esc(u.usuario)}${u.activo ? '' : ' · desactivado'}</small></span>
        <button type="button" class="btn peq" data-nueva-clave>${u.activo ? 'Nueva contraseña' : 'Activar'}</button>
        ${u.activo ? '<button type="button" class="btn peq peligro" data-desactivar>Desactivar</button>' : '<span></span>'}
      </div>`).join('')}</div>` : '<p class="muted">Aún no hay entrenadores.</p>'}
    <p class="muted admin-nota">Un entrenador desactivado no puede entrar. Si alguien olvida su contraseña, dale una nueva: sus equipos no se pierden.</p>`;
  const f = cuerpo.querySelector('#f-alta');
  let tocado = false;
  f.usuario.addEventListener('input', () => (tocado = true));
  f.nombre.addEventListener('input', () => { if (!tocado) f.usuario.value = usuarioSugerido(f.nombre.value); });
  f.onsubmit = async (e) => {
    e.preventDefault();
    f.querySelector('.acceso-error').hidden = true;
    const clave = f.clave.value;
    try {
      const u = await ocupado(f.querySelector('.btn.prim'), 'Creando…', () => nube.crearUsuario({ nombre: f.nombre.value.trim(), usuario: f.usuario.value, password: clave }));
      pintarEntrenadores(cuerpo, htmlCredenciales(u, clave));
      activarCredenciales(cuerpo);
    } catch (x) { error(f, x); }
  };
  cuerpo.querySelector('.admin-tabla')?.addEventListener('click', async (e) => {
    const fila = e.target.closest('[data-usuario]');
    if (!fila) return;
    const u = us.find((x) => x.usuario === fila.dataset.usuario);
    try {
      if (e.target.matches('[data-nueva-clave]')) {
        const clave = generarClave();
        await ocupado(e.target, 'Guardando…', () => nube.reiniciarClave(u.usuario, clave));
        pintarEntrenadores(cuerpo, htmlCredenciales(u, clave, true));
        activarCredenciales(cuerpo);
      }
      if (e.target.matches('[data-desactivar]') && confirm(`¿Desactivar a ${u.nombre}? No podrá entrar hasta que le des una nueva contraseña.`)) {
        await ocupado(e.target, 'Desactivando…', () => nube.desactivar(u.usuario));
        pintarEntrenadores(cuerpo);
      }
    } catch (x) { aviso(nube.mensajeError(x), '#c00000'); }
  });
}

const htmlCredenciales = (u, clave, nueva) => `<div class="credenciales">
    <p><b>${nueva ? 'Contraseña nueva' : 'Usuario creado'}.</b> Pásale estos datos a ${esc(u.nombre)}; la contraseña no se vuelve a mostrar.</p>
    <pre>${esc(textoCredenciales(u, clave, nueva))}</pre>
    <div class="fila"><span class="espacio"></span>
      <button type="button" class="btn" data-copiar>Copiar</button>
      <a class="btn prim" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(textoCredenciales(u, clave, nueva))}">WhatsApp</a></div>
  </div>`;
function activarCredenciales(cuerpo) {
  cuerpo.querySelector('[data-copiar]').onclick = async () => {
    try { await navigator.clipboard.writeText(cuerpo.querySelector('.credenciales pre').textContent); aviso('Copiado', '#000'); }
    catch { aviso('No se pudo copiar', '#c00000'); }
  };
}

function pintarEquiposAdmin(cuerpo, alCambiar) {
  const eqs = nube.equiposAdmin().sort((a, b) => (a.entidad || '').localeCompare(b.entidad || '', 'es') || a.nombre.localeCompare(b.nombre, 'es'));
  cuerpo.innerHTML = eqs.length ? `<div class="admin-tabla">${eqs.map((eq) => `
    <div class="admin-fila admin-eq" data-eq="${eq.id}">
      <span class="admin-nombre"><b>${esc(eq.nombre)}</b><small>${esc([eq.entidad, eq.temporada].filter(Boolean).join(' · '))}</small></span>
      <span class="admin-miembros">${eq.miembros.map((m) => esc(m.nombre || '@' + m.usuario)).join(', ') || '—'}</span>
      <button type="button" class="btn peq" data-gestionar>Accesos</button>
    </div>`).join('')}</div>` : '<p class="muted">Aún no hay equipos.</p>';
  cuerpo.querySelectorAll('[data-gestionar]').forEach((b) => (b.onclick = () => {
    const fila = b.closest('.admin-fila');
    let det = fila.nextElementSibling;
    if (det?.classList.contains('admin-acceso')) return det.remove();
    det = document.createElement('div');
    det.className = 'admin-acceso';
    fila.after(det);
    pintarCompartir(det, fila.dataset.eq, { alCambiar: () => { const m = nube.miembros(fila.dataset.eq); fila.querySelector('.admin-miembros').textContent = m.map((x) => x.nombre || '@' + x.usuario).join(', '); alCambiar?.(); } });
  }));
}

function pintarGitHub(cuerpo) {
  cuerpo.innerHTML = `
    <form id="f-token">
      <p>La app guarda los datos cifrados en el repositorio con esta clave. Cuando caduque, crea otra en GitHub (Fine-grained, este repositorio, «Contents: Read and write») y pégala aquí: se actualiza para todos los entrenadores.</p>
      <label class="campo"><span>Nueva clave de GitHub</span><input name="token" required spellcheck="false" autocomplete="off" placeholder="github_pat_…"></label>
      <p class="acceso-error" role="alert" hidden></p>
      <div class="fila"><span class="espacio"></span><button class="btn prim">Cambiar la clave</button></div>
    </form>`;
  const f = cuerpo.querySelector('form');
  f.onsubmit = async (e) => {
    e.preventDefault();
    f.querySelector('.acceso-error').hidden = true;
    try { await ocupado(f.querySelector('.btn.prim'), 'Actualizando…', () => nube.cambiarToken(f.token.value.trim())); f.reset(); aviso('Clave de GitHub cambiada para todos', '#000'); }
    catch (x) { error(f, x); }
  };
}

// ---------------------------------------------------------------------------
// Entrenadores con acceso a un equipo
// ---------------------------------------------------------------------------
/** Lista de entrenadores con acceso al equipo y el campo para dar acceso a otro por su usuario. */
export function pintarCompartir(caja, equipoId, { alCambiar } = {}) {
  const pintar = () => {
    const ms = nube.miembros(equipoId);
    const sugerencias = nube.esAdmin() ? nube.usuarios().filter((u) => u.activo && !ms.some((m) => m.usuario === u.usuario)) : [];
    caja.innerHTML = `
      <div class="compartir-lista">${ms.map((m) => `<span class="chip-ent">${esc(m.nombre || '@' + m.usuario)}${m.usuario === nube.sesion.usuario ? ' <small>(tú)</small>' : ''}
          ${m.usuario !== nube.sesion.usuario ? `<button type="button" data-quitar-m="${esc(m.usuario)}" aria-label="Quitar acceso a ${esc(m.nombre || m.usuario)}">✕</button>` : ''}</span>`).join('')}</div>
      <div class="compartir-add">
        <input data-usuario-m placeholder="Usuario del entrenador" autocapitalize="none" spellcheck="false" list="sug-ent-${equipoId}" aria-label="Usuario del entrenador al que dar acceso">
        <datalist id="sug-ent-${equipoId}">${sugerencias.map((u) => `<option value="${esc(u.usuario)}">${esc(u.nombre)}</option>`).join('')}</datalist>
        <button type="button" class="btn peq" data-dar-acceso>Dar acceso</button>
      </div>`;
  };
  caja.onclick = async (e) => {
    const quitar = e.target.closest('[data-quitar-m]');
    try {
      if (quitar) {
        const u = quitar.dataset.quitarM;
        if (!confirm(`¿Quitar el acceso a @${u}? El equipo cambiará de clave para que deje de verlo.`)) return;
        await ocupado(quitar, '…', () => nube.quitarAcceso(equipoId, u));
        pintar(); alCambiar?.(); aviso('Acceso retirado', '#000');
      }
      if (e.target.matches('[data-dar-acceso]')) {
        const u = caja.querySelector('[data-usuario-m]').value.trim();
        if (!u) return;
        await ocupado(e.target, 'Dando acceso…', () => nube.compartir(equipoId, u));
        pintar(); alCambiar?.(); aviso('Acceso concedido: lo verá la próxima vez que entre', '#000');
      }
    } catch (x) { aviso(nube.mensajeError(x), '#c00000'); }
  };
  caja.onkeydown = (e) => { if (e.key === 'Enter' && e.target.matches('[data-usuario-m]')) { e.preventDefault(); caja.querySelector('[data-dar-acceso]').click(); } };
  pintar();
}

/** Ofrece subir a la cuenta los equipos guardados en el dispositivo sin sesión. */
export function ofrecerSubida(n, subir) {
  return new Promise((ok) => {
    const caja = abrirModal(`
      <div class="form-modal">
        <h3>Datos en este dispositivo</h3>
        <p>Este dispositivo tiene <b>${n} equipo${n === 1 ? '' : 's'}</b> guardado${n === 1 ? '' : 's'} sin cuenta (con su calendario, ejercicios, semanas y análisis).</p>
        <p>¿Quieres subirlos a tu cuenta para verlos desde otros dispositivos y compartirlos? Los vídeos se quedan en este dispositivo.</p>
        <div class="fila sep"><span class="espacio"></span>
          <button type="button" class="btn" data-no>Ahora no</button>
          <button type="button" class="btn prim" data-si>Subir a mi cuenta</button></div>
      </div>`);
    caja.querySelector('[data-no]').onclick = () => { cerrarModal(); ok(false); };
    caja.querySelector('[data-si]').onclick = async (e) => {
      e.target.disabled = true; e.target.textContent = 'Subiendo…';
      try { await subir(); cerrarModal(); aviso('Datos subidos a tu cuenta', '#000'); ok(true); }
      catch (x) { cerrarModal(); aviso(nube.mensajeError(x), '#c00000'); ok(false); }
    };
  });
}

export { nube };
