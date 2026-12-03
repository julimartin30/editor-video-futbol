// Guardado local (IndexedDB): equipos, calendario, ejercicios, semanas, análisis
// de vídeo y, cuando el navegador lo permite, el acceso al archivo de vídeo.
const NOMBRE = 'analisis-video';
let dbp = null;

function abrir() {
  if (!dbp) {
    dbp = new Promise((ok, ko) => {
      const r = indexedDB.open(NOMBRE, 3);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('proyectos')) db.createObjectStore('proyectos', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('videos')) db.createObjectStore('videos');
        if (!db.objectStoreNames.contains('ajustes')) db.createObjectStore('ajustes');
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

export const almacen = {
  lista: () => op('proyectos', 'readonly', (s) => s.getAll()),
  leer: (id) => op('proyectos', 'readonly', (s) => s.get(id)),
  guardar: (p) => op('proyectos', 'readwrite', (s) => s.put(p)),
  async borrar(id) {
    await op('proyectos', 'readwrite', (s) => s.delete(id));
    await op('videos', 'readwrite', (s) => s.delete(id)).catch(() => {});
  },
  leerVideo: (id) => op('videos', 'readonly', (s) => s.get(id)),
  guardarVideo: (id, handle) => op('videos', 'readwrite', (s) => s.put(handle, id)),
  borrarVideo: (id) => op('videos', 'readwrite', (s) => s.delete(id)),
  leerAjuste: (k) => op('ajustes', 'readonly', (s) => s.get(k)),
  guardarAjuste: (k, valor) => op('ajustes', 'readwrite', (s) => s.put(valor, k)),
  // Equipos, eventos, ejercicios y semanas
  todos: (tabla) => op(tabla, 'readonly', (s) => s.getAll()),
  poner: (tabla, obj) => op(tabla, 'readwrite', (s) => s.put(obj)),
  quitar: (tabla, id) => op(tabla, 'readwrite', (s) => s.delete(id)),
};
