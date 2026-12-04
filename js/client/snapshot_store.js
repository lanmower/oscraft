const DB_NAME = "oscraft-snapshots";
const STORE = "snapshots";

let database = null;

const open = () => new Promise((resolve, reject) => {
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE);
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
  request.onblocked = () => reject(new Error("snapshot database blocked"));
});

const db = () => {
  database ??= open();
  return database;
};

export const putSnapshot = async (key, record) => {
  const handle = await db();
  await new Promise((resolve, reject) => {
    const tx = handle.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(record, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
};

export const getSnapshot = async (key) => {
  const handle = await db();
  return new Promise((resolve, reject) => {
    const request = handle.transaction(STORE, "readonly").objectStore(STORE).get(key);
    request.onsuccess = () => resolve(request.result ?? null);
    request.onerror = () => reject(request.error);
  });
};
