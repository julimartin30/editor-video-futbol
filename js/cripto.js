// Cifrado de los datos (igual que en TRACKME Fitness, más el reparto de claves
// entre entrenadores).
//
// - Cada fichero se cifra con una clave aleatoria (AES-256-GCM).
// - La clave del fichero de un usuario se «envuelve» con su contraseña
//   (PBKDF2-SHA256): sin usuario y contraseña válidos no se puede leer.
// - Cada usuario tiene además un par de claves ECDH. Para compartir un equipo,
//   su clave se envuelve con la clave pública del destinatario y se deja en su
//   «buzón»; solo él puede abrirla.
const subtle = crypto.subtle;
const enc = new TextEncoder();
const dec = new TextDecoder();
const ITER = 310000;
const CURVA = { name: 'ECDH', namedCurve: 'P-256' };

export function b64(bytes) {
  bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function unb64(s) {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
export const aleatorio = (n) => crypto.getRandomValues(new Uint8Array(n));
export const sha256Hex = async (t) => hex(await subtle.digest('SHA-256', enc.encode(t)));

export const normalizarUsuario = (u) => String(u || '').trim().toLowerCase();
/** Identificador opaco del usuario (no revela el nombre de usuario). */
export const idUsuario = (u) => sha256Hex('coachdrawer|' + normalizarUsuario(u));

async function derivar(password, sal, iter, usos) {
  const base = await subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', salt: sal, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, usos);
}
async function cifrar(clave, bytes) {
  const iv = aleatorio(12);
  return { iv: b64(iv), ct: b64(await subtle.encrypt({ name: 'AES-GCM', iv }, clave, bytes)) };
}
async function descifrar(clave, caja) {
  return new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: unb64(caja.iv) }, clave, unb64(caja.ct)));
}
const importar = (raw) => subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);

/** Envuelve la clave de un fichero para un usuario con su contraseña. */
export async function llaveParaUsuario(dek, usuario, password) {
  const sal = aleatorio(16);
  const k = await derivar(password, sal, ITER, ['encrypt']);
  return { id: await idUsuario(usuario), llave: { sal: b64(sal), iter: ITER, ...(await cifrar(k, dek)) } };
}

/** Recupera la clave con usuario y contraseña. Lanza «CREDENCIALES» si no valen. */
export async function abrirLlave(fichero, usuario, password) {
  const llave = fichero.llaves?.[await idUsuario(usuario)];
  if (!llave) throw new Error('CREDENCIALES');
  try {
    return await descifrar(await derivar(password, unb64(llave.sal), llave.iter || ITER, ['decrypt']), llave);
  } catch {
    throw new Error('CREDENCIALES');
  }
}

export const sellar = async (dek, datos) => cifrar(await importar(dek), enc.encode(JSON.stringify(datos)));
export const abrir = async (dek, caja) => JSON.parse(dec.decode(await descifrar(await importar(dek), caja)));

// ---------- Reparto de claves entre usuarios (ECDH P-256) ----------
export async function parDeClaves() {
  const par = await subtle.generateKey(CURVA, true, ['deriveKey']);
  return { publica: await subtle.exportKey('jwk', par.publicKey), privada: await subtle.exportKey('jwk', par.privateKey) };
}
const claveCompartida = async (privada, publica, usos) =>
  subtle.deriveKey({ name: 'ECDH', public: publica }, privada, { name: 'AES-GCM', length: 256 }, false, usos);

/** Envuelve `dek` para quien tenga la clave privada de `publicaJwk`. */
export async function sobrePara(publicaJwk, dek) {
  const efimera = await subtle.generateKey(CURVA, true, ['deriveKey']);
  const pub = await subtle.importKey('jwk', publicaJwk, CURVA, false, []);
  const k = await claveCompartida(efimera.privateKey, pub, ['encrypt']);
  return { efimera: await subtle.exportKey('jwk', efimera.publicKey), ...(await cifrar(k, dek)) };
}
export async function abrirSobre(privadaJwk, sobre) {
  const priv = await subtle.importKey('jwk', privadaJwk, CURVA, false, ['deriveKey']);
  const pub = await subtle.importKey('jwk', sobre.efimera, CURVA, false, []);
  return descifrar(await claveCompartida(priv, pub, ['decrypt']), sobre);
}
