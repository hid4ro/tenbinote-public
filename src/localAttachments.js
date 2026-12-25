import {validateFile} from './attachments.js';
import {isDemo} from './mode.js';

let connection;
function database() {
  if (connection) return connection;
  connection = new Promise((resolve, reject) => {
    const request = indexedDB.open(isDemo ? 'tenbin-attachments-demo' : 'tenbin-attachments', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('files', {keyPath: ['companyId', 'name']}).createIndex('company', 'companyId');
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        connection = undefined;
      };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  }).catch(error => {
    connection = undefined;
    throw error;
  });
  return connection;
}

async function transaction(mode, run) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', mode);
    const result = run(tx.objectStore('files'));
    tx.oncomplete = () => resolve(result?.result);
    tx.onabort = () => reject(tx.error);
  });
}

export const localAttachments = {
  async list(companyId) {
    const files = await transaction('readonly', store => store.index('company').getAll(companyId));
    return files.sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  async upload(companyId, file) {
    const type = validateFile(file);
    const name = crypto.randomUUID();
    await transaction('readwrite', store => store.add({
      companyId, name, displayName: file.name,
      created_at: new Date().toISOString(), metadata: {size: file.size}, blob: new Blob([file], {type}),
    }));
    return name;
  },
  async download(companyId, name) {
    const entry = await transaction('readonly', store => store.get([companyId, name]));
    if (!entry) throw new Error('添付ファイルが見つかりません。');
    return entry.blob;
  },
  remove(companyId, name) {
    return transaction('readwrite', store => store.delete([companyId, name]));
  },
  removeImported(files) {
    if (!files.length) return Promise.resolve();
    return transaction('readwrite', store => {
      for (const {companyId, name} of files) store.delete([companyId, name]);
    });
  },
  clear(companyIds) {
    if (companyIds == null) return transaction('readwrite', store => store.clear());
    return transaction('readwrite', store => {
      for (const id of companyIds) {
        const request = store.index('company').openKeyCursor(id);
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) return;
          store.delete(cursor.primaryKey);
          cursor.continue();
        };
      }
    });
  },
};
