const DB_NAME = 'wechat_arp_ringtones_v1';
const STORE_NAME = 'ringtones';
const objectUrlCache = new Map<string, string>();

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('当前环境不支持 IndexedDB'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('打开本地铃声库失败'));
  });
}

export async function saveRingtoneBlob(id: string, blob: Blob): Promise<string> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(blob, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('保存本地铃声失败'));
  });
  const old = objectUrlCache.get(id);
  if (old) {
    URL.revokeObjectURL(old);
  }
  const objUrl = URL.createObjectURL(blob);
  objectUrlCache.set(id, objUrl);
  return `idb://${id}`;
}

export async function getRingtoneObjectUrl(idOrUri: string): Promise<string | null> {
  const id = idOrUri.startsWith('idb://') ? idOrUri.slice(6) : idOrUri;
  if (!id) return null;
  const cached = objectUrlCache.get(id);
  if (cached) return cached;

  try {
    const db = await openDb();
    const blob = await new Promise<Blob | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as Blob | undefined);
      req.onerror = () => reject(req.error);
    });
    if (!blob) return null;
    const objUrl = URL.createObjectURL(blob);
    objectUrlCache.set(id, objUrl);
    return objUrl;
  } catch {
    return null;
  }
}

export async function deleteRingtoneBlob(idOrUri: string): Promise<void> {
  const id = idOrUri.startsWith('idb://') ? idOrUri.slice(6) : idOrUri;
  if (!id) return;
  const cached = objectUrlCache.get(id);
  if (cached) {
    URL.revokeObjectURL(cached);
    objectUrlCache.delete(id);
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore cleanup failure
  }
}
