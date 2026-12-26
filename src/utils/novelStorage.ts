import { NovelBook, NovelReaderSettings } from '../types';

const NOVEL_DB_NAME = 'weimian_novel_reader_db_v1';
const NOVEL_DB_VERSION = 1;
const NOVEL_STORE = 'novels';
const SETTINGS_KEY = '__reader_settings__';

const LS_BOOKS_KEY = 'weimian_novel_books_fallback_v1';
const LS_SETTINGS_KEY = 'weimian_novel_settings_v1';

export const DEFAULT_NOVEL_READER_SETTINGS: NovelReaderSettings = {
  bgColor: '#f5efe1',
  fontSizePx: 16,
  turnMode: 'scroll',
  ttsProvider: 'edge',
  ttsRate: 1.0,
  edgeVoice: 'zh-CN-XiaoxiaoNeural',
  minimaxVoiceId: 'female-shaonv',
  minimaxCustomVoiceId: '',
};

function openNovelDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('INDEXEDDB_UNAVAILABLE'));
      return;
    }
    const req = indexedDB.open(NOVEL_DB_NAME, NOVEL_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(NOVEL_STORE)) {
        db.createObjectStore(NOVEL_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('OPEN_NOVEL_DB_FAILED'));
  });
}

export async function loadNovelBooks(): Promise<NovelBook[]> {
  try {
    const db = await openNovelDb();
    try {
      return await new Promise<NovelBook[]>((resolve, reject) => {
        const tx = db.transaction(NOVEL_STORE, 'readonly');
        const store = tx.objectStore(NOVEL_STORE);
        const req = store.getAll();
        const keyReq = store.getAllKeys();
        let allVals: unknown[] = [];
        let allKeys: IDBValidKey[] = [];
        let doneCount = 0;

        const finish = () => {
          doneCount += 1;
          if (doneCount < 2) return;
          const books: NovelBook[] = [];
          allVals.forEach((v, i) => {
            if (allKeys[i] === SETTINGS_KEY) return;
            if (v && typeof v === 'object' && 'id' in (v as Record<string, unknown>)) {
              books.push(v as NovelBook);
            }
          });
          books.sort((a, b) => (b.importedAt || 0) - (a.importedAt || 0));
          resolve(books);
        };

        req.onsuccess = () => {
          allVals = req.result || [];
          finish();
        };
        keyReq.onsuccess = () => {
          allKeys = keyReq.result || [];
          finish();
        };
        req.onerror = () => reject(req.error);
        keyReq.onerror = () => reject(keyReq.error);
      });
    } finally {
      db.close();
    }
  } catch {
    try {
      const raw = localStorage.getItem(LS_BOOKS_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }
}

export async function saveNovelBook(book: NovelBook): Promise<void> {
  try {
    const db = await openNovelDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(NOVEL_STORE, 'readwrite');
        tx.objectStore(NOVEL_STORE).put(book, book.id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return;
    } finally {
      db.close();
    }
  } catch {
    try {
      const list = await loadNovelBooks();
      const next = [book, ...list.filter(b => b.id !== book.id)];
      localStorage.setItem(LS_BOOKS_KEY, JSON.stringify(next));
    } catch {
      // ignore quota error
    }
  }
}

export async function deleteNovelBook(id: string): Promise<void> {
  try {
    const db = await openNovelDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(NOVEL_STORE, 'readwrite');
        tx.objectStore(NOVEL_STORE).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return;
    } finally {
      db.close();
    }
  } catch {
    try {
      const list = await loadNovelBooks();
      localStorage.setItem(LS_BOOKS_KEY, JSON.stringify(list.filter(b => b.id !== id)));
    } catch {
      // ignore
    }
  }
}

export function loadNovelReaderSettings(): NovelReaderSettings {
  try {
    const raw = localStorage.getItem(LS_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_NOVEL_READER_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<NovelReaderSettings>;
    return {
      ...DEFAULT_NOVEL_READER_SETTINGS,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_NOVEL_READER_SETTINGS };
  }
}

export function saveNovelReaderSettings(settings: NovelReaderSettings): void {
  try {
    localStorage.setItem(LS_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export async function exportAllNovelData(): Promise<{
  books: NovelBook[];
  settings: NovelReaderSettings;
}> {
  const books = await loadNovelBooks();
  const settings = loadNovelReaderSettings();
  return { books, settings };
}

export async function restoreAllNovelData(data: {
  books?: unknown;
  settings?: unknown;
}): Promise<number> {
  let restoredCount = 0;
  if (data.settings && typeof data.settings === 'object' && !Array.isArray(data.settings)) {
    saveNovelReaderSettings({
      ...DEFAULT_NOVEL_READER_SETTINGS,
      ...(data.settings as Partial<NovelReaderSettings>),
    });
  }
  if (Array.isArray(data.books)) {
    const validBooks = data.books.filter(
      (b): b is NovelBook => Boolean(b && typeof b === 'object' && 'id' in (b as Record<string, unknown>))
    );
    try {
      const db = await openNovelDb();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(NOVEL_STORE, 'readwrite');
          const store = tx.objectStore(NOVEL_STORE);
          store.clear();
          for (const book of validBooks) {
            store.put(book, book.id);
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      } finally {
        db.close();
      }
      restoredCount = validBooks.length;
    } catch {
      try {
        localStorage.setItem(LS_BOOKS_KEY, JSON.stringify(validBooks));
        restoredCount = validBooks.length;
      } catch {
        // ignore quota error
      }
    }
  }
  return restoredCount;
}

/**
 * 智能解码 TXT 字节流（优先 UTF-8，若检测到乱码自动切换 GB18030/GBK）
 */
export async function decodeTxtFile(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const utf8Decoder = new TextDecoder('utf-8', { fatal: false });
  const utf8Text = utf8Decoder.decode(buf);

  const sample = utf8Text.slice(0, 4000);
  const replacementCount = (sample.match(/\uFFFD/g) || []).length;
  if (replacementCount >= 2) {
    try {
      const gbkDecoder = new TextDecoder('gb18030', { fatal: false });
      const gbkText = gbkDecoder.decode(buf);
      const gbkReplacementCount = (gbkText.slice(0, 4000).match(/\uFFFD/g) || []).length;
      if (gbkReplacementCount < replacementCount) {
        return gbkText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      }
    } catch {
      // fallback to utf8
    }
  }
  return utf8Text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

export function splitNovelParagraphs(content: string): string[] {
  return content
    .split(/\n+/)
    .map(line => line.trim())
    .filter(line => line.length > 0);
}

export function detectNovelChapters(paragraphs: string[]): { index: number; title: string }[] {
  const chapterRegex = /^(?:第[零一二三四五六七八九十百千万0-9]{1,8}[章节回卷部篇集].{0,40}|Chapter\s+\d+.{0,40}|序章.*|楔子.*|尾声.*|番外.*)$/i;
  const chapters: { index: number; title: string }[] = [];
  paragraphs.forEach((p, idx) => {
    if (p.length <= 48 && chapterRegex.test(p)) {
      chapters.push({ index: idx, title: p });
    }
  });
  return chapters;
}
