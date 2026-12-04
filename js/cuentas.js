// Cuentas y datos compartidos, sin servidor (como TRACKME Fitness): ficheros
// cifrados en la rama «datos» del repositorio de GitHub.
//
//   club.json                 Marca que el acceso está activado (no lleva datos).
//   usuarios/<id>.json        Un fichero por usuario: { llaves, publica, buzon, datos }.
//                             datos (cifrado): perfil, clave privada, conexión con
//                             GitHub y las claves de sus equipos. El del
//                             administrador guarda además las claves de todos los usuarios.
//   equipos/<id>.json         Un fichero por equipo, cifrado con su propia clave:
//                             equipo, entrenadores, calendario, ejercicios,
//                             semanas, análisis (sin vídeos ni miniaturas) y escudo.
//
// Compartir un equipo = dejar su clave, cifrada para el otro entrenador, en su
// buzón. Al quitar a alguien, el equipo cambia de clave.
import * as C from './cripto.js?v=2026-12-04.14';
import * as G from './github.js?v=2026-12-04.14';

const RUTA_CLUB = 'club.json';
const TABLAS = ['eventos', 'ejercicios', 'semanas', 'proyectos'];
const rutaUsuario = async (u) => 'usuarios/' + (await C.idUsuario(u)).slice(0, 24) + '.json';
const rutaEquipo = (id) => `equipos/${id}.json`;
const copia = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));
const claveEnt = (s) => (s || '').trim().toLowerCase();
const ahora = () => new Date().toISOString();

let gh = null; // { owner, repo, branch, token }
/** Sesión: { usuario, ruta, dek, datos } — datos = contenido descifrado del fichero del usuario. */
export let sesion = null;
export const esAdmin = () => sesion?.datos.perfil.rol === 'admin';
export const perfil = () => sesion?.datos.perfil;
/** Equipos abiertos: id → { dek, datos: { equipo, miembros, eventos, …, logo }, cola: [] } */
const equipos = new Map();

let avisarError = (e) => console.error(e);
export const alFallarGuardado = (f) => { avisarError = f; };
let avisarEstado = () => {};
export const alCambiarEstado = (f) => { avisarEstado = f; };

// ---------------------------------------------------------------------------
// Copia en el dispositivo (para abrir sin conexión) y cambios pendientes
// ---------------------------------------------------------------------------
let dbp;
function bd() {
  dbp ||= new Promise((ok, ko) => {
    const r = indexedDB.open('coachdrawer-nube', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('ficheros'); r.result.createObjectStore('colas'); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
  return dbp;
}
async function op(tienda, modo, fn) {
  const db = await bd();
  return new Promise((ok, ko) => {
    const tx = db.transaction(tienda, modo);
    const req = fn(tx.objectStore(tienda));
    tx.oncomplete = () => ok(req?.result);
    tx.onerror = () => ko(tx.error);
  });
}
const cachear = (ruta, f) => op('ficheros', 'readwrite', (s) => s.put(f, ruta)).catch(() => {});
const deCache = (ruta) => op('ficheros', 'readonly', (s) => s.get(ruta)).catch(() => null);

/** Lee un fichero del repositorio; sin conexión, la última copia del dispositivo. */
async function leerFichero(ruta, { conClave = true } = {}) {
  const c = conClave && gh ? gh : G.deducir();
  try {
    const { datos } = await G.leer(c, ruta);
    if (datos) cachear(ruta, datos);
    return datos;
  } catch (e) {
    if (e.estado === 0) { const f = await deCache(ruta); if (f) return f; }
    throw e;
  }
}
async function actualizarFichero(ruta, cambiar, mensaje) {
  const f = await G.actualizar(gh, ruta, cambiar, mensaje);
  if (f) cachear(ruta, f);
  return f;
}

// ---------------------------------------------------------------------------
// Acceso
// ---------------------------------------------------------------------------
const ls = {
  get: (k) => { try { return localStorage.getItem('coachdrawer:' + k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem('coachdrawer:' + k, v); } catch { /* sin espacio */ } },
  del: (k) => { try { localStorage.removeItem('coachdrawer:' + k); } catch { /* nada */ } },
};

/** ¿Está activado el acceso de entrenadores en este repositorio? (null si no se sabe) */
export async function accesoActivado() {
  if (!G.deducir()) return false;
  if (ls.get('sesion')) return true;
  try { return !!(await leerFichero(RUTA_CLUB, { conClave: false })); } catch { return null; }
}

const MENSAJES = {
  CREDENCIALES: 'Usuario o contraseña incorrectos.',
  DESACTIVADO: 'Este usuario está desactivado. Pide al administrador que lo active.',
  EXISTE: 'Ya existe un usuario con ese nombre.',
  NO_USUARIO: 'No existe ningún entrenador con ese usuario.',
};
export const mensajeError = (e) => MENSAJES[e?.message] || e?.message || 'Error desconocido';

export async function entrar(usuario, password) {
  usuario = C.normalizarUsuario(usuario);
  const ruta = await rutaUsuario(usuario);
  const f = await leerFichero(ruta, { conClave: false });
  if (!f?.llaves) throw new Error('CREDENCIALES');
  if (!Object.keys(f.llaves).length) throw new Error(f.datos ? 'DESACTIVADO' : 'CREDENCIALES');
  const dek = await C.abrirLlave(f, usuario, password);
  await abrirSesion(usuario, ruta, dek, f);
  return sesion;
}

async function abrirSesion(usuario, ruta, dek, f) {
  const datos = await C.abrir(dek, f.datos);
  gh = { ...G.deducir(), ...(datos.github || {}), branch: G.RAMA };
  sesion = { usuario, ruta, dek, datos };
  ls.set('sesion', JSON.stringify({ usuario, ruta, dek: C.b64(dek) }));
  await recogerBuzon(f);
  await cargarEquipos();
}

/** Recupera la sesión recordada en el dispositivo (o null). */
export async function sesionGuardada() {
  const r = ls.get('sesion');
  if (!r) return null;
  try {
    const x = JSON.parse(r);
    const dek = C.unb64(x.dek);
    // Para leer con la clave de GitHub hay que abrir antes la copia del dispositivo
    const previa = await deCache(x.ruta);
    if (previa?.datos) { const d = await C.abrir(dek, previa.datos); gh = { ...G.deducir(), ...(d.github || {}), branch: G.RAMA }; }
    const f = await leerFichero(x.ruta, { conClave: !!gh });
    if (!f?.llaves || !Object.keys(f.llaves).length) throw new Error('fuera');
    await abrirSesion(x.usuario, x.ruta, dek, f);
    return sesion;
  } catch (e) {
    if (e.estado === 0) throw new Error('Sin conexión y sin copia de los datos en este dispositivo.');
    olvidar();
    return null;
  }
}

function olvidar() { ls.del('sesion'); sesion = null; gh = null; equipos.clear(); }

/** Cierra la sesión: envía lo pendiente y borra la copia del dispositivo. */
export async function salir() {
  await enviarTodo().catch(() => {});
  olvidar();
  await op('ficheros', 'readwrite', (s) => s.clear()).catch(() => {});
  await op('colas', 'readwrite', (s) => s.clear()).catch(() => {});
}

/** Cambia los datos cifrados del fichero del usuario (con reintento si hay conflicto). */
async function actualizarMiFichero(cambiar, mensaje) {
  await actualizarFichero(sesion.ruta, async (f) => {
    if (!f?.datos) throw new Error('Tu usuario ya no existe.');
    const d = await C.abrir(sesion.dek, f.datos);
    if ((await cambiar(d, f)) === false) return false;
    sesion.datos = d;
    return { ...f, actualizado: ahora(), datos: await C.sellar(sesion.dek, d) };
  }, mensaje);
}

export async function cambiarClave(actual, nueva) {
  const f = await leerFichero(sesion.ruta);
  await C.abrirLlave(f, sesion.usuario, actual);
  const { id, llave } = await C.llaveParaUsuario(sesion.dek, sesion.usuario, nueva);
  await actualizarFichero(sesion.ruta, (x) => ({ ...x, llaves: { [id]: llave } }), 'Cambio de contraseña');
}

// ---------------------------------------------------------------------------
// Buzón: claves de equipos que otros comparten conmigo
// ---------------------------------------------------------------------------
async function recogerBuzon(f) {
  if (!f.buzon?.length) return;
  await actualizarMiFichero(async (d, fichero) => {
    if (!fichero.buzon?.length) return false;
    for (const s of fichero.buzon) {
      try {
        const dek = C.b64(await C.abrirSobre(d.privada, s));
        const i = d.equipos.findIndex((x) => x.id === s.equipoId);
        if (i >= 0) d.equipos[i].dek = dek; else d.equipos.push({ id: s.equipoId, dek });
      } catch { /* sobre que no es para mí */ }
    }
    fichero.buzon = [];
  }, 'Equipos compartidos');
}

async function dejarEnBuzon(ruta, publica, equipoId, dek) {
  const sobre = { equipoId, ...(await C.sobrePara(publica, dek)) };
  await actualizarFichero(ruta, (f) => {
    if (!f?.publica) throw new Error('NO_USUARIO');
    return { ...f, buzon: [...(f.buzon || []).filter((x) => x.equipoId !== equipoId), sobre] };
  }, 'Equipo compartido');
}

// ---------------------------------------------------------------------------
// Equipos
// ---------------------------------------------------------------------------
async function cargarEquipos() {
  equipos.clear();
  const quitar = [];
  await Promise.all(sesion.datos.equipos.map(async ({ id, dek }) => {
    try {
      const f = await leerFichero(rutaEquipo(id));
      if (!f?.datos) { quitar.push(id); return; } // equipo borrado
      const e = { dek: C.unb64(dek), datos: null, cola: [] };
      e.datos = await C.abrir(e.dek, f.datos);
      e.cola = await leerCola(id, e.dek);
      aplicar(e.datos, e.cola);
      equipos.set(id, e);
      if (e.cola.length) programar(id);
    } catch (x) {
      if (x.estado) throw x; // problema de GitHub o de conexión: no se quita nada
      // No se puede abrir: ya no tengo acceso (cambió la clave)
      quitar.push(id);
    }
  }));
  if (quitar.length) {
    await actualizarMiFichero((d) => { d.equipos = d.equipos.filter((x) => !quitar.includes(x.id)); }, 'Equipos sin acceso').catch(() => {});
  }
}

/** Vuelve a leer un equipo del repositorio (cambios de otros entrenadores). */
export async function refrescarEquipo(id) {
  const e = equipos.get(id);
  if (!e) return;
  try {
    const f = await leerFichero(rutaEquipo(id));
    if (!f?.datos) return;
    const d = await C.abrir(e.dek, f.datos);
    aplicar(d, e.cola);
    e.datos = d;
  } catch { /* sin conexión: se sigue con lo que hay */ }
}

export const listaEquipos = () => [...equipos.values()].map((e) => copia(e.datos.equipo));
export const deEquipo = (tabla, id) => copia(equipos.get(id)?.datos[tabla] || []);
export function buscar(tabla, id) {
  for (const e of equipos.values()) { const x = e.datos[tabla].find((y) => y.id === id); if (x) return copia(x); }
  return undefined;
}
const equipoDe = (tabla, id) => [...equipos.entries()].find(([, e]) => e.datos[tabla].some((y) => y.id === id))?.[0];

/** Aplica cambios pendientes a los datos de un equipo. */
function aplicar(d, cola) {
  for (const c of cola) {
    if (c.t === 'equipo') d.equipo = c.v;
    else if (c.t === 'logo') d.logo = c.v;
    else if (c.t === 'miembro') {
      d.miembros = (d.miembros || []).filter((m) => m.usuario !== c.v.usuario);
      if (c.o === 'poner') d.miembros.push(c.v);
    } else if (c.o === 'poner') {
      const l = (d[c.t] ||= []); const i = l.findIndex((x) => x.id === c.v.id);
      if (i >= 0) l[i] = c.v; else l.push(c.v);
    } else if (c.o === 'quitar') d[c.t] = (d[c.t] || []).filter((x) => x.id !== c.v);
  }
}

// Cola de cambios por equipo: se guarda cifrada en el dispositivo y se envía
// agrupada unos segundos después (o al recuperar la conexión).
async function leerCola(id, dek) {
  const c = await op('colas', 'readonly', (s) => s.get(id)).catch(() => null);
  if (!c) return [];
  try { return await C.abrir(dek, c); } catch { return []; }
}
async function guardarCola(id) {
  const e = equipos.get(id);
  if (!e) return;
  if (!e.cola.length) return op('colas', 'readwrite', (s) => s.delete(id)).catch(() => {});
  const sellada = await C.sellar(e.dek, e.cola);
  return op('colas', 'readwrite', (s) => s.put(sellada, id)).catch(() => {});
}

const temporizadores = new Map();
function programar(id, ms = 2500) {
  clearTimeout(temporizadores.get(id));
  temporizadores.set(id, setTimeout(() => enviar(id).catch(() => {}), ms));
}
export const pendientes = () => [...equipos.values()].reduce((n, e) => n + e.cola.length, 0);

const enviando = new Map();
function enviar(id) {
  if (enviando.has(id)) return enviando.get(id).then(() => enviar(id));
  const p = (async () => {
    const e = equipos.get(id);
    if (!e?.cola.length) return;
    const lote = e.cola.slice();
    avisarEstado('enviando');
    try {
      await actualizarFichero(rutaEquipo(id), async (f) => {
        if (!f?.datos) throw new Error('Este equipo se ha borrado.');
        const d = await C.abrir(e.dek, f.datos);
        aplicar(d, lote);
        const nuevo = { ...f, actualizado: ahora(), datos: await C.sellar(e.dek, d) };
        // Lo que se haya cambiado mientras tanto sigue en la cola
        const resto = e.cola.slice(lote.length);
        aplicar(d, resto);
        e.datos = d;
        return nuevo;
      }, 'Equipo: cambios');
      e.cola.splice(0, lote.length);
      await guardarCola(id);
      avisarEstado(pendientes() ? 'pendiente' : 'guardado');
    } catch (x) {
      avisarEstado('pendiente');
      if (x.estado === 0) { programar(id, 30000); return; }
      avisarError(x);
    }
  })();
  enviando.set(id, p);
  return p.finally(() => enviando.delete(id));
}
export const enviarTodo = () => Promise.all([...equipos.keys()].map((id) => enviar(id)));
addEventListener('online', () => enviarTodo());
addEventListener('pagehide', () => enviarTodo());

function encolar(id, cambio) {
  const e = equipos.get(id);
  if (!e) return Promise.reject(new Error('No tienes acceso a ese equipo.'));
  e.cola.push(cambio);
  aplicar(e.datos, [cambio]);
  avisarEstado('pendiente');
  programar(id);
  return guardarCola(id);
}

/** Guardar en una tabla de equipo (eventos, ejercicios, semanas, proyectos). */
export function poner(tabla, obj) {
  if (tabla === 'equipos') {
    if (equipos.has(obj.id)) return encolar(obj.id, { t: 'equipo', v: copia(obj) });
    // Si ya se está creando (doble pulsación), se espera a esa misma creación
    if (!creando.has(obj.id)) creando.set(obj.id, crearEquipo(obj).finally(() => creando.delete(obj.id)));
    return creando.get(obj.id);
  }
  return encolar(obj.equipoId, { t: tabla, o: 'poner', v: copia(obj) });
}
export function quitar(tabla, id) {
  if (tabla === 'equipos') return borrarEquipo(id);
  const eq = equipoDe(tabla, id);
  return eq ? encolar(eq, { t: tabla, o: 'quitar', v: id }) : Promise.resolve();
}

const creando = new Map();
async function crearEquipo(obj) {
  const dek = C.aleatorio(32);
  const yo = { usuario: sesion.usuario, nombre: perfil().nombre };
  const datos = { equipo: copia(obj), miembros: [yo], eventos: [], ejercicios: [], semanas: [], proyectos: [], logo: '' };
  const fichero = { formato: 'coachdrawer-equipo', version: 1, actualizado: ahora(), datos: await C.sellar(dek, datos) };
  await actualizarFichero(rutaEquipo(obj.id), (f) => { if (f?.datos) throw new Error('Ese equipo ya existe.'); return fichero; }, 'Nuevo equipo');
  equipos.set(obj.id, { dek, datos, cola: [] });
  await actualizarMiFichero((d) => { if (!d.equipos.some((x) => x.id === obj.id)) d.equipos.push({ id: obj.id, dek: C.b64(dek) }); }, 'Nuevo equipo');
  // El administrador tiene acceso a todos los equipos
  if (!esAdmin() && sesion.datos.admin) await dejarEnBuzon(sesion.datos.admin.ruta, sesion.datos.admin.publica, obj.id, dek).catch((e) => avisarError(e));
}

async function borrarEquipo(id) {
  clearTimeout(temporizadores.get(id));
  await actualizarFichero(rutaEquipo(id), () => ({ formato: 'coachdrawer-borrado', borrado: ahora() }), 'Equipo borrado');
  equipos.delete(id);
  await op('colas', 'readwrite', (s) => s.delete(id)).catch(() => {});
  await actualizarMiFichero((d) => { d.equipos = d.equipos.filter((x) => x.id !== id); }, 'Equipo borrado');
}

// Escudos: cada equipo guarda el de su entidad
export function logos() {
  const m = {};
  for (const e of equipos.values()) { const k = claveEnt(e.datos.equipo.entidad); if (k && e.datos.logo) m[k] = e.datos.logo; }
  return m;
}
export function guardarLogos(mapa) {
  for (const [id, e] of equipos) {
    const k = claveEnt(e.datos.equipo.entidad);
    const nuevo = (k && mapa[k]) || '';
    if (k && (e.datos.logo || '') !== nuevo) encolar(id, { t: 'logo', v: nuevo });
  }
  return Promise.resolve();
}

// ---------------------------------------------------------------------------
// Entrenadores con acceso a un equipo
// ---------------------------------------------------------------------------
export const miembros = (id) => copia(equipos.get(id)?.datos.miembros || []);

/** Da acceso a otro entrenador (por su usuario): le deja la clave del equipo en su buzón. */
export async function compartir(id, usuario) {
  usuario = C.normalizarUsuario(usuario);
  const e = equipos.get(id);
  const ruta = await rutaUsuario(usuario);
  const f = await leerFichero(ruta);
  if (!f?.publica || !f.llaves || !Object.keys(f.llaves).length) throw new Error('NO_USUARIO');
  await dejarEnBuzon(ruta, f.publica, id, e.dek);
  const nombre = esAdmin() ? sesion.datos.usuarios?.find((u) => u.usuario === usuario)?.nombre : '';
  await encolar(id, { t: 'miembro', o: 'poner', v: { usuario, nombre: nombre || '' } });
  await enviar(id);
}

/**
 * Quita el acceso a un entrenador. El equipo pasa a otra clave, que se reparte
 * a los demás entrenadores y al administrador: quien sale ya no puede leerlo.
 */
export async function quitarAcceso(id, usuario) {
  const e = equipos.get(id);
  await enviar(id);
  const nueva = C.aleatorio(32);
  let restantes = [];
  await actualizarFichero(rutaEquipo(id), async (f) => {
    const d = await C.abrir(e.dek, f.datos);
    d.miembros = (d.miembros || []).filter((m) => m.usuario !== usuario);
    restantes = d.miembros.map((m) => m.usuario);
    e.datos = d;
    return { ...f, actualizado: ahora(), datos: await C.sellar(nueva, d) };
  }, 'Acceso retirado');
  e.dek = nueva;
  await actualizarMiFichero((d) => { const x = d.equipos.find((y) => y.id === id); if (x) x.dek = C.b64(nueva); }, 'Clave de equipo');
  const destinos = new Set(restantes.filter((u) => u !== sesion.usuario));
  if (!esAdmin() && sesion.datos.admin) destinos.add({ admin: true });
  for (const u of destinos) {
    try {
      if (u.admin) { await dejarEnBuzon(sesion.datos.admin.ruta, sesion.datos.admin.publica, id, nueva); continue; }
      const ruta = await rutaUsuario(u);
      const f = await leerFichero(ruta);
      if (f?.publica) await dejarEnBuzon(ruta, f.publica, id, nueva);
    } catch (x) { avisarError(x); }
  }
}

/** Al entrar por primera vez en un equipo compartido, el entrenador se apunta con su nombre. */
export function presentarme(id) {
  const m = equipos.get(id)?.datos.miembros || [];
  const yo = m.find((x) => x.usuario === sesion.usuario);
  if (!yo || !yo.nombre) encolar(id, { t: 'miembro', o: 'poner', v: { usuario: sesion.usuario, nombre: perfil().nombre } });
}

// ---------------------------------------------------------------------------
// Administración
// ---------------------------------------------------------------------------
export const usuarios = () => copia(sesion.datos.usuarios || []);

async function ficheroUsuarioNuevo({ nombre, usuario, password, rol, dek, par, admin }) {
  const { id, llave } = await C.llaveParaUsuario(dek, usuario, password);
  const datos = { perfil: { nombre, usuario, rol }, privada: par.privada, github: { token: gh.token }, equipos: [], ...(admin ? { admin } : { usuarios: [] }) };
  return { formato: 'coachdrawer-usuario', version: 1, actualizado: ahora(), llaves: { [id]: llave }, publica: par.publica, buzon: [], datos: await C.sellar(dek, datos) };
}

/** Alta de un entrenador con usuario y contraseña (solo el administrador). */
export async function crearUsuario({ nombre, usuario, password }) {
  usuario = C.normalizarUsuario(usuario);
  if (usuario === sesion.usuario || usuarios().some((u) => u.usuario === usuario)) throw new Error('EXISTE');
  const ruta = await rutaUsuario(usuario);
  const dek = C.aleatorio(32);
  const par = await C.parDeClaves();
  const miFichero = await leerFichero(sesion.ruta);
  const fichero = await ficheroUsuarioNuevo({ nombre, usuario, password, rol: 'entrenador', dek, par, admin: { ruta: sesion.ruta, publica: miFichero.publica } });
  await actualizarFichero(ruta, (f) => { if (f?.publica) throw new Error('EXISTE'); return fichero; }, 'Nuevo entrenador');
  const u = { nombre, usuario, ruta, dek: C.b64(dek), activo: true, alta: ahora() };
  await actualizarMiFichero((d) => { (d.usuarios ||= []).push(u); }, 'Nuevo entrenador');
  return u;
}

/** Nueva contraseña para un entrenador (también lo vuelve a activar). */
export async function reiniciarClave(usuario, password) {
  const u = usuarios().find((x) => x.usuario === usuario);
  const { id, llave } = await C.llaveParaUsuario(C.unb64(u.dek), usuario, password);
  await actualizarFichero(u.ruta, (f) => ({ ...f, llaves: { [id]: llave } }), 'Contraseña de entrenador');
  await actualizarMiFichero((d) => { d.usuarios.find((x) => x.usuario === usuario).activo = true; }, 'Entrenador activado');
}

/** Desactiva un entrenador: su contraseña deja de abrir su fichero. */
export async function desactivar(usuario) {
  const u = usuarios().find((x) => x.usuario === usuario);
  await actualizarFichero(u.ruta, (f) => ({ ...f, llaves: {} }), 'Entrenador desactivado');
  await actualizarMiFichero((d) => { d.usuarios.find((x) => x.usuario === usuario).activo = false; }, 'Entrenador desactivado');
}

/** Todos los equipos (el administrador los recibe todos en su buzón). */
export const equiposAdmin = () => [...equipos.entries()].map(([id, e]) => ({ ...copia(e.datos.equipo), id, miembros: copia(e.datos.miembros || []) }));

/** Cambia la clave de GitHub en todos los usuarios. */
export async function cambiarToken(token) {
  await G.preparar({ ...gh, token });
  gh = { ...gh, token };
  await actualizarMiFichero((d) => { d.github = { token }; }, 'Clave de GitHub');
  for (const u of usuarios()) {
    const dek = C.unb64(u.dek);
    await actualizarFichero(u.ruta, async (f) => {
      if (!f?.datos) return false;
      const d = await C.abrir(dek, f.datos); d.github = { token };
      return { ...f, datos: await C.sellar(dek, d) };
    }, 'Clave de GitHub');
  }
}

/** Primer paso: crea el administrador y prepara la rama de datos del repositorio. */
export async function activar({ nombre, usuario, password, token }) {
  const base = G.deducir();
  if (!base) throw new Error('Abre la app desde su dirección de GitHub Pages para activar el acceso.');
  gh = { ...base, token };
  await G.preparar(gh);
  if ((await G.leer(gh, RUTA_CLUB)).datos) throw new Error('El acceso ya estaba activado: entra con tu usuario.');
  usuario = C.normalizarUsuario(usuario);
  const ruta = await rutaUsuario(usuario);
  const dek = C.aleatorio(32);
  const fichero = await ficheroUsuarioNuevo({ nombre, usuario, password, rol: 'admin', dek, par: await C.parDeClaves() });
  await actualizarFichero(ruta, () => fichero, 'Administrador');
  await actualizarFichero(RUTA_CLUB, () => ({ formato: 'coachdrawer-club', version: 1, creado: ahora() }), 'Acceso de entrenadores activado');
  await abrirSesion(usuario, ruta, dek, fichero);
}
