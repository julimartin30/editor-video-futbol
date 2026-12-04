// Guardado de la app. Sin sesión, todo va al dispositivo (IndexedDB). Con
// sesión de entrenador, equipos, calendario, ejercicios, semanas, análisis y
// escudos van cifrados al repositorio (cuentas.js) y se comparten entre
// dispositivos y entrenadores. Los vídeos y las miniaturas de los cortes se
// quedan siempre en el dispositivo.
import * as nube from './cuentas.js?v=2026-12-04.15';

const NOMBRE = 'analisis-video';
let dbp = null;

function abrir() {
  if (!dbp) {
    dbp = new Promise((ok, ko) => {
      const r = indexedDB.open(NOMBRE, 4);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('proyectos')) db.createObjectStore('proyectos', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('videos')) db.createObjectStore('videos');
        if (!db.objectStoreNames.contains('ajustes')) db.createObjectStore('ajustes');
        if (!db.objectStoreNames.contains('miniaturas')) db.createObjectStore('miniaturas');
        for (const n of ['equipos', 'eventos', 'ejercicios', 'semanas']) {
          if (!db.objectStoreNames.contains(n)) db.createObjectStore(n, { keyPath: 'id' });
        }
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ko(r.error);
    });
  }
  return dbp;
}

async function op(almacen, modo, fn) {
  const db = await abrir();
  return new Promise((ok, ko) => {
    const tx = db.transaction(almacen, modo);
    const req = fn(tx.objectStore(almacen));
    tx.oncomplete = () => ok(req ? req.result : undefined);
    tx.onerror = () => ko(tx.error);
    tx.onabort = () => ko(tx.error || new Error('Operación cancelada'));
  });
}

const enNube = () => !!nube.sesion;
const deEquipo = (lista, equipoId) => (equipoId ? lista.filter((x) => x.equipoId === equipoId) : lista);

// Las miniaturas (imágenes de cada corte) no se suben: se guardan aparte en el
// dispositivo y se vuelven a poner al leer el análisis.
function separarMiniaturas(p) {
  const minis = {};
  const clips = (p.clips || []).map((c) => {
    if (!c.miniatura) return c;
    minis[c.id] = c.miniatura;
    const { miniatura, ...resto } = c;
    return resto;
  });
  return [{ ...p, clips }, minis];
}
async function conMiniaturas(p) {
  if (!p) return p;
  const minis = (await op('miniaturas', 'readonly', (s) => s.get(p.id)).catch(() => null)) || {};
  for (const c of p.clips || []) if (!c.miniatura && minis[c.id]) c.miniatura = minis[c.id];
  return p;
}

const local = {
  lista: () => op('proyectos', 'readonly', (s) => s.getAll()),
  leer: (id) => op('proyectos', 'readonly', (s) => s.get(id)),
  guardar: (p) => op('proyectos', 'readwrite', (s) => s.put(p)),
  todos: (tabla) => op(tabla, 'readonly', (s) => s.getAll()),
  poner: (tabla, obj) => op(tabla, 'readwrite', (s) => s.put(obj)),
  quitar: (tabla, id) => op(tabla, 'readwrite', (s) => s.delete(id)),
  leerAjuste: (k) => op('ajustes', 'readonly', (s) => s.get(k)),
  guardarAjuste: (k, valor) => op('ajustes', 'readwrite', (s) => s.put(valor, k)),
};
export const almacenLocal = local;

export const almacen = {
  // Análisis de vídeo
  async lista(equipoId) {
    if (!enNube()) return deEquipo(await local.lista(), equipoId);
    return Promise.all(nube.deEquipo('proyectos', equipoId).map(conMiniaturas));
  },
  async leer(id) {
    if (!enNube()) return local.leer(id);
    return conMiniaturas(nube.buscar('proyectos', id));
  },
  async guardar(p) {
    if (!enNube()) return local.guardar(p);
    const [sin, minis] = separarMiniaturas(p);
    await op('miniaturas', 'readwrite', (s) => s.put(minis, p.id)).catch(() => {});
    return nube.poner('proyectos', sin);
  },
  async borrar(id) {
    if (enNube()) await nube.quitar('proyectos', id);
    else await op('proyectos', 'readwrite', (s) => s.delete(id));
    await op('miniaturas', 'readwrite', (s) => s.delete(id)).catch(() => {});
    await op('videos', 'readwrite', (s) => s.delete(id)).catch(() => {});
  },
  // Vídeo: siempre en el dispositivo
  leerVideo: (id) => op('videos', 'readonly', (s) => s.get(id)),
  guardarVideo: (id, handle) => op('videos', 'readwrite', (s) => s.put(handle, id)),
  borrarVideo: (id) => op('videos', 'readwrite', (s) => s.delete(id)),
  // Ajustes: los escudos de las entidades se comparten; el resto es del dispositivo
  leerAjuste: async (k) => (enNube() && k === 'logosEntidad' ? nube.logos() : local.leerAjuste(k)),
  guardarAjuste: (k, valor) => (enNube() && k === 'logosEntidad' ? nube.guardarLogos(valor) : local.guardarAjuste(k, valor)),
  // Equipos, eventos, ejercicios y semanas (las tablas de un equipo, con su id)
  async todos(tabla, equipoId) {
    if (!enNube()) return deEquipo(await local.todos(tabla), equipoId);
    return tabla === 'equipos' ? nube.listaEquipos() : nube.deEquipo(tabla, equipoId);
  },
  poner: (tabla, obj) => (enNube() ? nube.poner(tabla, obj) : local.poner(tabla, obj)),
  quitar: (tabla, id) => (enNube() ? nube.quitar(tabla, id) : local.quitar(tabla, id)),
};
