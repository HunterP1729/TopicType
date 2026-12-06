// Test history kept in this browser's IndexedDB. Nothing leaves the device.

const DB_NAME = "topictype";
const STORE = "tests";
const VERSION = 1;

let dbPromise = null;

function openDb() {
  dbPromise ??= new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) { reject(new Error("This browser cannot store history.")); return; }
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Could not open history."));
  });
  return dbPromise;
}

// Run `fn(store)` in one transaction; resolves with the result of the request it returns, if any.
async function withStore(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error("History update was aborted."));
  });
}

export const saveTest = (record) => withStore("readwrite", (s) => s.add(record));

export async function allTests() {
  const tests = (await withStore("readonly", (s) => s.getAll())) ?? [];
  return tests.sort((a, b) => a.date.localeCompare(b.date));
}

export const clearTests = () => withStore("readwrite", (s) => s.clear());

// Add records (already validated, without ids) in one transaction.
export const addTests = (records) => withStore("readwrite", (s) => { records.forEach((r) => s.add(r)); });
