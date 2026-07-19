// Promise-based IndexedDB wrapper. Single DB "orchard-db", 4 stores.
// All app data lives here; localStorage holds only the language preference.

const DB_NAME = 'orchard-db';
const DB_VERSION = 1;

export const STORES = ['trees', 'records', 'photos', 'settings'];

let dbPromise = null;

export function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('trees')) {
          const s = db.createObjectStore('trees', { keyPath: 'id' });
          s.createIndex('species', 'species');
          s.createIndex('row', 'row');
          s.createIndex('status', 'status');
        }
        if (!db.objectStoreNames.contains('records')) {
          const s = db.createObjectStore('records', { keyPath: 'id' });
          s.createIndex('type', 'type');
          s.createIndex('date', 'date');
          s.createIndex('treeIds', 'treeIds', { multiEntry: true });
        }
        if (!db.objectStoreNames.contains('photos')) {
          const s = db.createObjectStore('photos', { keyPath: 'id' });
          s.createIndex('treeId', 'treeId');
          s.createIndex('recordId', 'recordId');
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function promisify(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function uid() {
  return crypto.randomUUID();
}

// Writes resolve on transaction COMMIT (not request success) so a commit-time
// abort (e.g. QuotaExceededError storing a photo) surfaces instead of being lost.
function commitTx(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function put(store, obj) {
  const db = await openDb();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(obj);
  return commitTx(tx);
}

export async function bulkPut(store, objs) {
  const db = await openDb();
  const tx = db.transaction(store, 'readwrite');
  const os = tx.objectStore(store);
  for (const obj of objs) os.put(obj);
  return commitTx(tx);
}

export async function get(store, id) {
  const db = await openDb();
  return promisify(db.transaction(store).objectStore(store).get(id));
}

export async function getAll(store) {
  const db = await openDb();
  return promisify(db.transaction(store).objectStore(store).getAll());
}

export async function del(store, id) {
  const db = await openDb();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(id);
  return commitTx(tx);
}

// Deletes a tree, its photos, and its solo records — and strips its id from
// shared records — in ONE transaction, so an interruption can't half-cascade.
export async function deleteTreeCascade(treeId) {
  const db = await openDb();
  const tx = db.transaction(['records', 'photos', 'trees'], 'readwrite');
  const recStore = tx.objectStore('records');
  recStore.index('treeIds').getAll(treeId).onsuccess = (e) => {
    for (const rec of e.target.result) {
      if (rec.treeIds.length === 1) recStore.delete(rec.id);
      else {
        rec.treeIds = rec.treeIds.filter((id) => id !== treeId);
        recStore.put(rec);
      }
    }
  };
  const phStore = tx.objectStore('photos');
  phStore.index('treeId').getAll(treeId).onsuccess = (e) => {
    for (const p of e.target.result) phStore.delete(p.id);
  };
  tx.objectStore('trees').delete(treeId);
  return commitTx(tx);
}

export async function byIndex(store, index, value) {
  const db = await openDb();
  return promisify(db.transaction(store).objectStore(store).index(index).getAll(value));
}

export async function clearStores(names) {
  const db = await openDb();
  const tx = db.transaction(names, 'readwrite');
  for (const n of names) tx.objectStore(n).clear();
  return commitTx(tx);
}

// Replace-all import: clears stores, then inserts, in ONE transaction so a
// failed import can never leave the DB half-empty. When keepPhotos is true
// (backup was exported without photos) the photos store is left untouched, so
// restoring a photo-less backup cannot wipe the photo library.
export async function replaceAll(data, { keepPhotos = false } = {}) {
  const db = await openDb();
  const stores = keepPhotos ? STORES.filter((n) => n !== 'photos') : STORES;
  const tx = db.transaction(stores, 'readwrite');
  for (const n of stores) tx.objectStore(n).clear();
  for (const t of data.trees || []) tx.objectStore('trees').put(t);
  for (const r of data.records || []) tx.objectStore('records').put(r);
  if (!keepPhotos) for (const p of data.photos || []) tx.objectStore('photos').put(p);
  for (const s of data.settings || []) tx.objectStore('settings').put(s);
  return commitTx(tx);
}

export async function getSetting(key) {
  const entry = await get('settings', key);
  return entry ? entry.value : undefined;
}

export async function setSetting(key, value) {
  return put('settings', { key, value });
}
