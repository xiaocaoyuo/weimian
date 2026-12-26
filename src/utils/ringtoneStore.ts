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

export interface SerializedRingtoneEntry {
  id: string;
  mimeType: string;
  dataUrl: string;
}

function blobToDataUrlSimple(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('READ_BLOB_FAILED'));
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlobSimple(dataUrl: string, fallbackMime = 'audio/mpeg'): Blob {
  const parts = dataUrl.split(',');
  const header = parts[0] || '';
  const body = parts[1] || '';
  const mimeMatch = header.match(/data:([^;]+);base64/i);
  const mime = mimeMatch ? mimeMatch[1] : fallbackMime;
  const bin = atob(body);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export async function exportAllRingtoneBlobs(maxTotalBytes = 12 * 1024 * 1024): Promise<SerializedRingtoneEntry[]> {
  try {
    const db = await openDb();
    try {
      const { keys, values } = await new Promise<{ keys: IDBValidKey[]; values: unknown[] }>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const kReq = store.getAllKeys();
        const vReq = store.getAll();
        let keysRes: IDBValidKey[] = [];
        let valsRes: unknown[] = [];
        let done = 0;
        const finish = () => {
          done += 1;
          if (done === 2) resolve({ keys: keysRes, values: valsRes });
        };
        kReq.onsuccess = () => {
          keysRes = kReq.result || [];
          finish();
        };
        vReq.onsuccess = () => {
          valsRes = vReq.result || [];
          finish();
        };
        kReq.onerror = () => reject(kReq.error);
        vReq.onerror = () => reject(vReq.error);
      });

      const entries: SerializedRingtoneEntry[] = [];
      let totalBytes = 0;
      for (let i = 0; i < keys.length; i++) {
        const id = String(keys[i] ?? '');
        const val = values[i];
        if (!id || !(val instanceof Blob)) continue;
        if (totalBytes + val.size > maxTotalBytes) continue;
        const dataUrl = await blobToDataUrlSimple(val);
        if (!dataUrl.startsWith('data:')) continue;
        entries.push({ id, mimeType: val.type || 'audio/mpeg', dataUrl });
        totalBytes += val.size;
      }
      return entries;
    } finally {
      db.close();
    }
  } catch {
    return [];
  }
}

export async function restoreAllRingtoneBlobs(entries: unknown): Promise<number> {
  if (!Array.isArray(entries) || entries.length === 0) return 0;
  let restored = 0;
  try {
    const db = await openDb();
    try {
      for (const item of entries) {
        if (!item || typeof item !== 'object') continue;
        const { id, mimeType, dataUrl } = item as Partial<SerializedRingtoneEntry>;
        if (!id || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) continue;
        try {
          const blob = dataUrlToBlobSimple(dataUrl, mimeType || 'audio/mpeg');
          await new Promise<void>((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            tx.objectStore(STORE_NAME).put(blob, id);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          });
          const old = objectUrlCache.get(id);
          if (old) URL.revokeObjectURL(old);
          objectUrlCache.set(id, URL.createObjectURL(blob));
          restored += 1;
        } catch {
          // skip corrupt ringtone entry
        }
      }
    } finally {
      db.close();
    }
  } catch {
    // ignore IDB errors
  }
  return restored;
}
