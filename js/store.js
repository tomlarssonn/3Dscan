// IndexedDB storage for scans and their photos (photos stay on disk as Blobs).
(function (root) {
  'use strict';
  let dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open('scan-app', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('scans', { keyPath: 'id' });
        const p = d.createObjectStore('photos', { keyPath: 'key' });
        p.createIndex('scan', 'scanId');
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  function tx(stores, mode, fn) {
    return db().then(d => new Promise((res, rej) => {
      const t = d.transaction(stores, mode); let out;
      Promise.resolve(fn(t)).then(v => { out = v; });
      t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('Storage aborted'));
    }));
  }
  const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

  const Store = {
    listScans: () => tx(['scans'], 'readonly', t => req(t.objectStore('scans').getAll())),
    getScan: id => tx(['scans'], 'readonly', t => req(t.objectStore('scans').get(id))),
    putScan: s => tx(['scans'], 'readwrite', t => { t.objectStore('scans').put(s); }),
    addPhoto: (scan, photo) => tx(['scans', 'photos'], 'readwrite', t => {
      t.objectStore('photos').put(photo); t.objectStore('scans').put(scan);
    }),
    photos: scanId => tx(['photos'], 'readonly', t => req(t.objectStore('photos').index('scan').getAll(scanId))),
    deletePhoto: (scan, key) => tx(['scans', 'photos'], 'readwrite', t => {
      t.objectStore('photos').delete(key); t.objectStore('scans').put(scan);
    }),
    deleteScan: id => tx(['scans', 'photos'], 'readwrite', t => {
      t.objectStore('scans').delete(id);
      const idx = t.objectStore('photos').index('scan');
      idx.openKeyCursor(IDBKeyRange.only(id)).onsuccess = e => {
        const c = e.target.result; if (c) { t.objectStore('photos').delete(c.primaryKey); c.continue(); }
      };
    }),
    estimate: () => (navigator.storage && navigator.storage.estimate) ? navigator.storage.estimate() : Promise.resolve(null),
    persist: () => (navigator.storage && navigator.storage.persist) ? navigator.storage.persist() : Promise.resolve(false),
  };
  root.Store = Store;
})(self);
