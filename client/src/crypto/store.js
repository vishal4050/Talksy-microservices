// IndexedDB, because it can hold non-extractable keys (localStorage cannot).
const open = () =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open("talksy", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("identity"); // my private keys
      request.result.createObjectStore("contacts"); // fingerprints seen first
      request.result.createObjectStore("members"); // members I know, per chat
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

let database;

const run = async (store, mode, action) => {
  database ??= open();
  const db = await database;
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, mode);
    const request = action(transaction.objectStore(store));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
};

export const read = (store, key) => run(store, "readonly", (s) => s.get(key));
export const write = (store, key, value) =>
  run(store, "readwrite", (s) => s.put(value, key));
export const clear = (store) => run(store, "readwrite", (s) => s.clear());
