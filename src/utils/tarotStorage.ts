import {
  DEFAULT_LITHA_DECK,
  DEFAULT_TAROT_SETTINGS,
  DrawnTarotCard,
  TarotCard,
  TarotReadingRecord,
  TarotSettingsMeta,
  TarotSpread,
} from '../data/lithaTarotDeck';

const DB_NAME = 'weimian_tarot_db_v1';
const DB_VERSION = 1;
const STORE_CARDS = 'cards';
const STORE_HISTORY = 'history';
const STORE_META = 'meta';
const META_KEY = 'settings';

let memoryCards: TarotCard[] = DEFAULT_LITHA_DECK.map(c => ({ ...c }));
let memoryHistory: TarotReadingRecord[] = [];
let memorySettings: TarotSettingsMeta = { ...DEFAULT_TAROT_SETTINGS };

function openTarotDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise(resolve => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_CARDS)) {
          db.createObjectStore(STORE_CARDS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_HISTORY)) {
          db.createObjectStore(STORE_HISTORY, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function mergeCardsWithDefaults(stored: TarotCard[]): TarotCard[] {
  const byId = new Map<string, TarotCard>();
  for (const item of stored) {
    if (item && item.id) {
      byId.set(item.id, item);
    }
  }
  const merged = DEFAULT_LITHA_DECK.map(def => {
    const saved = byId.get(def.id);
    if (!saved) return { ...def };
    byId.delete(def.id);
    return {
      ...def,
      nameCn: saved.nameCn || def.nameCn,
      nameEn: saved.nameEn || def.nameEn,
      upright: saved.upright ?? def.upright,
      reversed: saved.reversed ?? def.reversed,
      guidebookText: saved.guidebookText ?? '',
      authorNote: saved.authorNote ?? '',
      meditation: saved.meditation ?? '',
      imageUrl: saved.imageUrl || undefined,
      aliases: Array.from(new Set([...def.aliases, ...(saved.aliases || [])])),
    };
  });
  return merged;
}

export async function loadTarotDeck(): Promise<TarotCard[]> {
  const db = await openTarotDb();
  if (!db) return memoryCards.map(c => ({ ...c }));
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_CARDS, 'readonly');
      const store = tx.objectStore(STORE_CARDS);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? (req.result as TarotCard[]) : [];
        const merged = mergeCardsWithDefaults(list);
        memoryCards = merged;
        resolve(merged);
      };
      req.onerror = () => resolve(memoryCards.map(c => ({ ...c })));
    } catch {
      resolve(memoryCards.map(c => ({ ...c })));
    }
  });
}

export async function saveTarotCard(card: TarotCard): Promise<void> {
  memoryCards = memoryCards.map(c => (c.id === card.id ? card : c));
  const db = await openTarotDb();
  if (!db) return;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_CARDS, 'readwrite');
      tx.objectStore(STORE_CARDS).put(card);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function saveTarotCardsBatch(cards: TarotCard[]): Promise<void> {
  memoryCards = cards.map(c => ({ ...c }));
  const db = await openTarotDb();
  if (!db) return;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_CARDS, 'readwrite');
      const store = tx.objectStore(STORE_CARDS);
      for (const card of cards) {
        store.put(card);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadTarotSettings(): Promise<TarotSettingsMeta> {
  const db = await openTarotDb();
  if (!db) return { ...memorySettings };
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get(META_KEY);
      req.onsuccess = () => {
        const val = req.result as Partial<TarotSettingsMeta> | undefined;
        const merged: TarotSettingsMeta = {
          ...DEFAULT_TAROT_SETTINGS,
          ...(val && typeof val === 'object' ? val : {}),
        };
        memorySettings = merged;
        resolve(merged);
      };
      req.onerror = () => resolve({ ...memorySettings });
    } catch {
      resolve({ ...memorySettings });
    }
  });
}

export async function saveTarotSettings(next: TarotSettingsMeta): Promise<void> {
  memorySettings = { ...next };
  const db = await openTarotDb();
  if (!db) return;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put(next, META_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadTarotHistory(): Promise<TarotReadingRecord[]> {
  const db = await openTarotDb();
  if (!db) return [...memoryHistory].sort((a, b) => b.createdAt - a.createdAt);
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_HISTORY, 'readonly');
      const req = tx.objectStore(STORE_HISTORY).getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? (req.result as TarotReadingRecord[]) : [];
        const sorted = list.sort((a, b) => b.createdAt - a.createdAt);
        memoryHistory = sorted;
        resolve(sorted);
      };
      req.onerror = () => resolve([...memoryHistory].sort((a, b) => b.createdAt - a.createdAt));
    } catch {
      resolve([...memoryHistory].sort((a, b) => b.createdAt - a.createdAt));
    }
  });
}

export async function saveTarotReading(record: TarotReadingRecord): Promise<void> {
  memoryHistory = [record, ...memoryHistory.filter(r => r.id !== record.id)].sort(
    (a, b) => b.createdAt - a.createdAt
  );
  const db = await openTarotDb();
  if (!db) return;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_HISTORY, 'readwrite');
      tx.objectStore(STORE_HISTORY).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteTarotReading(id: string): Promise<void> {
  memoryHistory = memoryHistory.filter(r => r.id !== id);
  const db = await openTarotDb();
  if (!db) return;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_HISTORY, 'readwrite');
      tx.objectStore(STORE_HISTORY).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

// ===== CSPRNG 加密安全洗牌与不放回抽牌 =====
function randomUint32(): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0];
  }
  return Math.floor(Math.random() * 0x100000000);
}

function randomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
  let r = randomUint32();
  while (r >= limit) {
    r = randomUint32();
  }
  return r % maxExclusive;
}

export function shuffleCardsSecure<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function drawTarotCards(
  pool: TarotCard[],
  spread: TarotSpread,
  allowReversed: boolean
): DrawnTarotCard[] {
  const shuffled = shuffleCardsSecure(pool);
  const count = Math.min(spread.cardCount, shuffled.length);
  const drawn: DrawnTarotCard[] = [];
  for (let i = 0; i < count; i++) {
    const card = shuffled[i];
    const slot = spread.slots[i];
    const isReversed = allowReversed ? randomInt(2) === 1 : false;
    drawn.push({
      slotIndex: slot.index,
      slotName: slot.name,
      slotMeaning: slot.meaning,
      cardId: card.id,
      nameCn: card.nameCn,
      nameEn: card.nameEn,
      arcana: card.arcana,
      suitLabel: card.suitLabel,
      isReversed,
      upright: card.upright,
      reversed: card.reversed,
      guidebookText: card.guidebookText,
      authorNote: card.authorNote,
      meditation: card.meditation,
      hasGuidebookText: Boolean(card.guidebookText.trim()),
    });
  }
  return drawn;
}

// ===== 牌义匹配与导入（JSON / Word .docx / TXT） =====
function normalizeToken(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\s\-_·・.。,:：;；()（）[\]【】「」『』《》"'“”‘’/\\]+/g, '')
    .trim();
}

function buildAliasLookup(cards: TarotCard[]): Map<string, TarotCard> {
  const map = new Map<string, TarotCard>();
  for (const card of cards) {
    map.set(normalizeToken(card.id), card);
    map.set(normalizeToken(card.nameCn), card);
    map.set(normalizeToken(card.nameEn), card);
    for (const alias of card.aliases) {
      const k = normalizeToken(alias);
      if (k) map.set(k, card);
    }
  }
  return map;
}

function matchCardByHeading(line: string, lookup: Map<string, TarotCard>, cards: TarotCard[]): TarotCard | null {
  const trimmed = line.replace(/^[#*\-\s\d.、IVXivx]+(?=[A-Za-z\u4e00-\u9fa5])/, '').trim();
  const cleanFull = trimmed.replace(/[：:\s（(].*$/, '').trim();
  const candidates = [trimmed, cleanFull, line.trim()];
  for (const cand of candidates) {
    const key = normalizeToken(cand);
    if (!key) continue;
    const hit = lookup.get(key);
    if (hit) return hit;
  }
  // 检查短标题行是否以某张牌名开头（例如 "愚者 The Fool" 或 "权杖王牌 / Ace of Wands"）
  if (trimmed.length <= 42) {
    const normLine = normalizeToken(trimmed);
    let bestMatch: { card: TarotCard; len: number } | null = null;
    for (const card of cards) {
      for (const alias of [card.nameEn, card.nameCn, ...card.aliases]) {
        const na = normalizeToken(alias);
        if (na.length < 2) continue;
        if (normLine === na || (normLine.startsWith(na) && normLine.length - na.length <= 18)) {
          if (!bestMatch || na.length > bestMatch.len) {
            bestMatch = { card, len: na.length };
          }
        }
      }
    }
    if (bestMatch) return bestMatch.card;
  }
  return null;
}

function extractLabeledField(block: string, labels: string[]): string {
  const escaped = labels.map(l => l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const re = new RegExp(
    `(?:^|\\n)\\s*(?:${escaped})\\s*[:：]?\\s*([\\s\\S]*?)(?=\\n\\s*(?:正位解释|正位牌意|正位含义|正位关键词|正位|逆位解释|逆位牌意|逆位含义|逆位关键词|逆位|卡牌原文|说明书原文|核心牌意|原文|牌意|释义|作者解读|作者寄语|作者的话|解读|冥想短句|冥想|肯定句|affirmation|meditation|upright|reversed|keywords?|关键词)\\s*[:：]|$)`,
    'i'
  );
  const m = block.match(re);
  return m?.[1]?.trim() || '';
}

export interface TarotImportResult {
  updatedCards: TarotCard[];
  matchedCount: number;
  matchedNames: string[];
}

export function parseGuidebookPlainText(rawText: string, existingCards: TarotCard[]): TarotImportResult {
  const text = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = text.split('\n');
  const lookup = buildAliasLookup(existingCards);

  const sections: Array<{ cardId: string; lines: string[] }> = [];
  let current: { cardId: string; lines: string[] } | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (current) current.lines.push('');
      continue;
    }
    const matched = matchCardByHeading(line, lookup, existingCards);
    if (matched) {
      // 避免正文内部短句误切分：仅在行较短或带常见分隔符时切入新牌节
      const looksLikeHeading = line.length <= 48 || /[|｜/·—\-]/.test(line.slice(0, 48));
      if (looksLikeHeading) {
        if (current) sections.push(current);
        current = { cardId: matched.id, lines: [] };
        continue;
      }
    }
    if (current) {
      current.lines.push(rawLine);
    }
  }
  if (current) sections.push(current);

  const byId = new Map<string, TarotCard>(existingCards.map(c => [c.id, { ...c }]));
  const matchedIds = new Set<string>();

  for (const sec of sections) {
    const card = byId.get(sec.cardId);
    if (!card) continue;
    const body = sec.lines.join('\n').trim();
    if (!body) continue;

    const upright = extractLabeledField(body, ['正位解释', '正位牌意', '正位含义', '正位关键词', '正位', 'upright']);
    const reversed = extractLabeledField(body, ['逆位解释', '逆位牌意', '逆位含义', '逆位关键词', '逆位', 'reversed']);
    const guidebook = extractLabeledField(body, ['卡牌原文', '说明书原文', '核心牌意', '牌意', '原文', '完整牌义', '牌义', '释义']);
    const authorNote = extractLabeledField(body, ['作者解读', '作者寄语', '作者的话', '作者注解', '解读']);
    const meditation = extractLabeledField(body, ['冥想短句', '冥想', '肯定句', 'meditation', 'affirmation']);

    if (upright) card.upright = upright;
    if (reversed) card.reversed = reversed;
    if (authorNote) card.authorNote = authorNote;
    if (meditation) card.meditation = meditation;
    if (guidebook) {
      card.guidebookText = guidebook;
    } else if (!upright && !reversed) {
      card.guidebookText = body;
    }

    matchedIds.add(card.id);
  }

  const updatedCards = existingCards.map(c => byId.get(c.id) || c);
  const matchedNames = Array.from(matchedIds)
    .map(id => byId.get(id)?.nameCn || id)
    .slice(0, 80);

  return {
    updatedCards,
    matchedCount: matchedIds.size,
    matchedNames,
  };
}

export async function parseTarotDocxImport(
  file: File,
  existingCards: TarotCard[]
): Promise<TarotImportResult> {
  const mammothMod = await import('mammoth');
  const mammoth = mammothMod.default || mammothMod;
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer });
  const rawText = String(result?.value || '');
  return parseGuidebookPlainText(rawText, existingCards);
}

function applyJsonRecordToCard(card: TarotCard, item: Record<string, unknown>): void {
  const str = (keys: string[]) => {
    for (const k of keys) {
      const v = item[k];
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
    return '';
  };
  const upright = str(['upright', '正位解释', '正位牌意', '正位含义', '正位关键词', '正位']);
  const reversed = str(['reversed', '逆位解释', '逆位牌意', '逆位含义', '逆位关键词', '逆位']);
  const guidebookText = str(['guidebookText', 'guidebook', 'original', '卡牌原文', '牌意', '核心牌意', '说明书原文', '原文', '释义']);
  const authorNote = str(['authorNote', 'author', '作者解读', '解读']);
  const meditation = str(['meditation', 'affirmation', '冥想短句', '冥想']);
  const nameCn = str(['nameCn', 'name_cn', '牌名', '中文名']);
  const nameEn = str(['nameEn', 'name_en', '英文名']);
  const imageUrl = str(['imageUrl', 'image']);

  if (nameCn) card.nameCn = nameCn;
  if (nameEn) card.nameEn = nameEn;
  if (upright) card.upright = upright;
  if (reversed) card.reversed = reversed;
  if (guidebookText) card.guidebookText = guidebookText;
  if (authorNote) card.authorNote = authorNote;
  if (meditation) card.meditation = meditation;
  if (imageUrl && imageUrl.startsWith('data:image/')) card.imageUrl = imageUrl;
}

export function parseTarotJsonImport(rawJson: string, existingCards: TarotCard[]): TarotImportResult {
  const parsed = JSON.parse(rawJson) as unknown;
  const lookup = buildAliasLookup(existingCards);
  const byId = new Map<string, TarotCard>(existingCards.map(c => [c.id, { ...c }]));
  const matchedIds = new Set<string>();

  const findCard = (keyHints: string[]): TarotCard | undefined => {
    for (const hint of keyHints) {
      const norm = normalizeToken(hint);
      if (!norm) continue;
      const hit = lookup.get(norm);
      if (hit) return byId.get(hit.id);
    }
    return undefined;
  };

  if (Array.isArray(parsed)) {
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object') continue;
      const obj = entry as Record<string, unknown>;
      const hints = [obj.id, obj.nameCn, obj.nameEn, obj.name, obj['牌名'], obj['中文名'], obj['英文名']]
        .filter((v): v is string => typeof v === 'string' && Boolean(v.trim()));
      const card = findCard(hints);
      if (card) {
        applyJsonRecordToCard(card, obj);
        matchedIds.add(card.id);
      }
    }
  } else if (parsed && typeof parsed === 'object') {
    const root = parsed as Record<string, unknown>;
    if (Array.isArray(root.cards)) {
      return parseTarotJsonImport(JSON.stringify(root.cards), existingCards);
    }
    for (const [key, val] of Object.entries(root)) {
      if (!val || typeof val !== 'object') continue;
      const obj = val as Record<string, unknown>;
      const hints = [key, obj.id, obj.nameCn, obj.nameEn, obj.name, obj['牌名']]
        .filter((v): v is string => typeof v === 'string' && Boolean(v.trim()));
      const card = findCard(hints);
      if (card) {
        applyJsonRecordToCard(card, obj);
        matchedIds.add(card.id);
      }
    }
  }

  return {
    updatedCards: existingCards.map(c => byId.get(c.id) || c),
    matchedCount: matchedIds.size,
    matchedNames: Array.from(matchedIds).map(id => byId.get(id)?.nameCn || id),
  };
}

export function exportTarotDeckJson(cards: TarotCard[]): string {
  const payload = {
    deck: 'The Children of Litha Tarot (仲夏之子塔罗)',
    exportedAt: new Date().toISOString(),
    cards: cards.map(c => ({
      id: c.id,
      number: c.number,
      nameCn: c.nameCn,
      nameEn: c.nameEn,
      arcana: c.arcana,
      suitLabel: c.suitLabel,
      isBonus: Boolean(c.isBonus),
      upright: c.upright,
      reversed: c.reversed,
      guidebookText: c.guidebookText,
      authorNote: c.authorNote,
      meditation: c.meditation,
    })),
  };
  return JSON.stringify(payload, null, 2);
}

// ===== AI 解读提示词（严格七段结构 + 防篡改防编造） =====
export function buildTarotAiPrompt(params: {
  spread: TarotSpread;
  drawnCards: DrawnTarotCard[];
  question: string;
  background: string;
  focus: string;
}): { system: string; user: string } {
  const { spread, drawnCards, question, background, focus } = params;

  const system = [
    '你是《仲夏之子塔罗》（The Children of Litha Tarot）的专业塔罗解读师。',
    '【绝对铁律】',
    '1. 牌名、牌位、正位/逆位全部已由程序随机抽出，你绝对不得更改、替换、调换顺序或自行编造任何牌名与正逆位。',
    '2. 仅基于用户提供的问题、牌阵牌位、实际抽牌结果与提供的说明书原文进行解析。',
    '3. 若某张牌的「卡牌原文（牌意）」标注为“未录入 / 说明书资料不足”，你必须在对应位置及“说明书依据”章节如实说明“说明书资料不足，以下结合当前正/逆位解释与牌位含义参考解读”，绝不能伪造或编造原作者原文引句。',
    '4. 严格按以下七个一级小标题顺序输出（使用 Markdown `##` 标题，不要增删标题名）：',
    '## 问题概述',
    '## 牌阵总览',
    '## 逐张解析',
    '## 牌与牌之间的联系',
    '## 综合结论',
    '## 行动建议',
    '## 说明书依据',
    '5. 语言温柔、沉静、洞察清晰、有实际指导性，避免空洞套话与过度宿命化断言。',
  ].join('\n');

  const cardsBlock = drawnCards
    .map(c => {
      const orientation = c.isReversed ? '逆位' : '正位';
      const meaning = c.isReversed ? c.reversed : c.upright;
      const lines = [
        `牌位 ${c.slotIndex}【${c.slotName}】（${c.slotMeaning}）`,
        `- 实际抽到：${c.nameCn}（${c.nameEn}）｜${orientation}`,
        `- 所属分类：${c.suitLabel}`,
        `- ${orientation}解释：${meaning || '未录入'}`,
        `- 卡牌原文（牌意）：${c.guidebookText.trim() || '未录入 / 说明书资料不足'}`,
      ];
      if (c.authorNote.trim()) lines.push(`- 作者解读：${c.authorNote.trim()}`);
      if (c.meditation.trim()) lines.push(`- 冥想短句：${c.meditation.trim()}`);
      return lines.join('\n');
    })
    .join('\n\n');

  const user = [
    `【所选牌阵】${spread.name}（共 ${spread.cardCount} 张）`,
    `【用户问题】${question.trim() || '（用户未填写具体问题，请结合牌阵做近期能量指引）'}`,
    background.trim() ? `【问题背景】${background.trim()}` : '【问题背景】未填写',
    focus.trim() ? `【关注方向】${focus.trim()}` : '【关注方向】未指定',
    '',
    '【程序实际抽牌结果与资料】',
    cardsBlock,
    '',
    '请严格按照规定的 7 个章节结构输出完整解读。',
  ].join('\n');

  return { system, user };
}
