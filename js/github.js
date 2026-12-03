// Lectura y escritura de los ficheros de datos en el repositorio de GitHub
// (API de contenidos), como en TRACKME Fitness. Los datos van en la rama
// «datos», aparte del código, para que guardar no vuelva a publicar la web.
const ls = (k) => { try { return localStorage.getItem('coachdrawer:' + k); } catch { return null; } };
export const API = ls('github-api') || 'https://api.github.com';
export const RAMA = 'datos';

/** Usuario y repositorio a partir de la dirección de GitHub Pages (usuario.github.io/REPO/). */
export function deducir() {
  const forzado = ls('github-repo'); // pruebas: «usuario/repositorio»
  if (forzado) { const [owner, repo] = forzado.split('/'); return { owner, repo, branch: RAMA }; }
  const m = location.hostname.match(/^([^.]+)\.github\.io$/i);
  const repo = location.pathname.split('/').filter(Boolean)[0];
  return m && repo ? { owner: m[1], repo, branch: RAMA } : null;
}

export class ErrorGitHub extends Error {
  constructor(mensaje, estado) { super(mensaje); this.estado = estado; }
}

function aBase64(texto) {
  const bytes = new TextEncoder().encode(texto);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function deBase64(b64) {
  const bin = atob(String(b64).replace(/\s/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

async function peticion(c, metodo, ruta, cuerpo) {
  let r;
  try {
    r = await fetch(`${API}/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}${ruta}`, {
      method: metodo,
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
        ...(c.token ? { Authorization: 'Bearer ' + c.token } : {}),
        'X-GitHub-Api-Version': '2022-11-28',
        ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
      },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
  } catch {
    throw new ErrorGitHub('Sin conexión.', 0);
  }
  if (r.ok) return r.status === 204 ? null : r.json();
  let msg = '';
  try { msg = (await r.json()).message || ''; } catch { /* sin cuerpo */ }
  const textos = {
    401: 'La clave de GitHub no es válida o ha caducado. Avisa al administrador.',
    403: /rate limit/i.test(msg) ? 'GitHub limita las consultas sin clave. Espera unos minutos.' : 'La clave de GitHub no tiene permiso de escritura en el repositorio.',
    404: 'No se encuentra el repositorio o el archivo.',
    409: 'Conflicto: otro cambio se guardó al mismo tiempo.',
    422: 'Conflicto: otro cambio se guardó al mismo tiempo.',
  };
  throw new ErrorGitHub(textos[r.status] || `Error de GitHub (${r.status}) ${msg}`.trim(), r.status);
}

/** Lee un JSON del repositorio: { datos, sha } (los dos null si no existe). */
export async function leer(c, ruta) {
  try {
    const r = await peticion(c, 'GET', `/contents/${ruta}?ref=${encodeURIComponent(c.branch || RAMA)}&t=${Date.now()}`);
    // Ficheros de más de 1 MB: la API no trae el contenido y se pide aparte
    const texto = r.content && r.encoding === 'base64' ? deBase64(r.content) : deBase64((await peticion(c, 'GET', `/git/blobs/${r.sha}`)).content);
    return { datos: JSON.parse(texto), sha: r.sha };
  } catch (e) {
    if (e.estado === 404) return { datos: null, sha: null };
    throw e;
  }
}

async function escribir(c, ruta, datos, sha, mensaje) {
  const r = await peticion(c, 'PUT', `/contents/${ruta}`, {
    message: mensaje,
    content: aBase64(JSON.stringify(datos)),
    branch: c.branch || RAMA,
    ...(sha ? { sha } : {}),
  });
  return r?.content?.sha || null;
}

/**
 * Lee el fichero, aplica el cambio y lo guarda. Si otro dispositivo guardó a
 * la vez, vuelve a leer y aplica el cambio sobre la versión nueva.
 * `cambiar(datos)` devuelve el fichero nuevo, o false para no guardar.
 */
export async function actualizar(c, ruta, cambiar, mensaje) {
  let ultimo;
  for (let intento = 0; intento < 6; intento++) {
    const { datos, sha } = await leer(c, ruta);
    const nuevo = await cambiar(datos);
    if (nuevo === false) return datos;
    try {
      await escribir(c, ruta, nuevo, sha, mensaje);
      return nuevo;
    } catch (e) {
      ultimo = e;
      if (e.estado !== 409 && e.estado !== 422) throw e;
      await new Promise((r) => setTimeout(r, 300 + Math.random() * 900 * (intento + 1)));
    }
  }
  throw ultimo;
}

/** Comprueba que la clave puede escribir y prepara la rama de datos. */
export async function preparar(c) {
  const repo = await peticion(c, 'GET', '');
  if (repo.permissions && repo.permissions.push === false) throw new ErrorGitHub('La clave de GitHub solo tiene permiso de lectura.', 403);
  try {
    await peticion(c, 'GET', `/git/ref/heads/${encodeURIComponent(c.branch || RAMA)}`);
  } catch (e) {
    if (e.estado !== 404) throw e;
    const base = await peticion(c, 'GET', `/git/ref/heads/${encodeURIComponent(repo.default_branch || 'main')}`);
    await peticion(c, 'POST', '/git/refs', { ref: `refs/heads/${c.branch || RAMA}`, sha: base.object.sha });
  }
  return repo;
}
