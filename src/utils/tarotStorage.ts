import {
  DEFAULT_LITHA_DECK,
  DEFAULT_TAROT_SETTINGS,
  DrawnTarotCard,
  LITHA_DECK_VERSION,
  LITHA_SUIT_INFO,
  TarotCard,
  TarotReadingRecord,
  TarotSettingsMeta,
  TarotSpread,
  TarotSpreadSlot,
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

export function isDeckVersionOutdated(meta: TarotSettingsMeta): boolean {
  return (meta.deckVersion ?? 0) < LITHA_DECK_VERSION;
}

function mergeCardsWithDefaults(stored: TarotCard[], forceGuidebookRefresh = false): TarotCard[] {
  const byId = new Map<string, TarotCard>();
  for (const item of stored) {
    if (item && item.id) {
      byId.set(item.id, item);
    }
  }
  return DEFAULT_LITHA_DECK.map(def => {
    const saved = byId.get(def.id);
    if (!saved) return { ...def };
    if (forceGuidebookRefresh) {
      // 版本升级：刷入内置 78 张《仲夏之子》说明书全文，但保留用户上传的牌面图与补充笔记
      return {
        ...def,
        authorNote: saved.authorNote || '',
        imageUrl: saved.imageUrl || undefined,
      };
    }
    return {
      ...def,
      nameCn: saved.nameCn || def.nameCn,
      nameEn: saved.nameEn || def.nameEn,
      upright: saved.upright?.trim() ? saved.upright : def.upright,
      reversed: saved.reversed?.trim() ? saved.reversed : def.reversed,
      guidebookText: saved.guidebookText?.trim() ? saved.guidebookText : def.guidebookText,
      authorNote: saved.authorNote ?? '',
      meditation: saved.meditation?.trim() ? saved.meditation : def.meditation,
      imageUrl: saved.imageUrl || undefined,
      aliases: Array.from(new Set([...def.aliases, ...(saved.aliases || [])])),
    };
  });
}

export async function loadTarotDeck(forceGuidebookRefresh = false): Promise<TarotCard[]> {
  const db = await openTarotDb();
  if (!db) return memoryCards.map(c => ({ ...c }));
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_CARDS, 'readonly');
      const req = tx.objectStore(STORE_CARDS).getAll();
      req.onsuccess = async () => {
        const list = Array.isArray(req.result) ? (req.result as TarotCard[]) : [];
        const merged = mergeCardsWithDefaults(list, forceGuidebookRefresh);
        memoryCards = merged;
        if (forceGuidebookRefresh || list.length !== DEFAULT_LITHA_DECK.length) {
          await saveTarotCardsBatch(merged);
        }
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
      store.clear();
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
          allowReversed: val?.allowReversed ?? DEFAULT_TAROT_SETTINGS.allowReversed,
          lastSpreadId: val?.lastSpreadId || DEFAULT_TAROT_SETTINGS.lastSpreadId,
          cardBackUrl: typeof val?.cardBackUrl === 'string' && val.cardBackUrl.startsWith('data:image/') ? val.cardBackUrl : undefined,
          deckVersion: typeof val?.deckVersion === 'number' ? val.deckVersion : 0,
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

export async function exportAllTarotData(): Promise<{
  cards: TarotCard[];
  history: TarotReadingRecord[];
  settings: TarotSettingsMeta;
}> {
  const [cards, history, settings] = await Promise.all([
    loadTarotDeck(),
    loadTarotHistory(),
    loadTarotSettings(),
  ]);
  return { cards, history, settings };
}

export async function restoreAllTarotData(data: {
  cards?: unknown;
  history?: unknown;
  settings?: unknown;
}): Promise<{ cards: number; history: number }> {
  let cardsCount = 0;
  let historyCount = 0;
  if (Array.isArray(data.cards) && data.cards.length > 0) {
    const merged = mergeCardsWithDefaults(data.cards as TarotCard[], false);
    await saveTarotCardsBatch(merged);
    cardsCount = merged.length;
  }
  if (data.settings && typeof data.settings === 'object' && !Array.isArray(data.settings)) {
    const val = data.settings as Partial<TarotSettingsMeta>;
    await saveTarotSettings({
      allowReversed: val.allowReversed ?? DEFAULT_TAROT_SETTINGS.allowReversed,
      lastSpreadId: val.lastSpreadId || DEFAULT_TAROT_SETTINGS.lastSpreadId,
      cardBackUrl:
        typeof val.cardBackUrl === 'string' && val.cardBackUrl.startsWith('data:image/')
          ? val.cardBackUrl
          : undefined,
      deckVersion: typeof val.deckVersion === 'number' ? val.deckVersion : LITHA_DECK_VERSION,
    });
  }
  if (Array.isArray(data.history)) {
    const valid = data.history.filter(
      (r): r is TarotReadingRecord => Boolean(r && typeof r === 'object' && 'id' in (r as Record<string, unknown>))
    );
    memoryHistory = [...valid].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const db = await openTarotDb();
    if (db) {
      await new Promise<void>(resolve => {
        try {
          const tx = db.transaction(STORE_HISTORY, 'readwrite');
          const store = tx.objectStore(STORE_HISTORY);
          store.clear();
          for (const rec of valid) {
            store.put(rec);
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    historyCount = valid.length;
  }
  return { cards: cardsCount, history: historyCount };
}

// ===== CSPRNG 加密安全洗牌、三堆切牌与不放回抽牌 =====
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

/** 按《仲夏之子》说明书仪式：切牌分成三堆，再随机顺序合并（同时返回三堆合并顺序供动画演示） */
export function cutDeckThreePilesWithOrder<T>(items: T[]): {
  cards: T[];
  order: [number, number, number];
} {
  const len = items.length;
  if (len < 3) return { cards: [...items], order: [0, 1, 2] };
  const minPart = Math.max(1, Math.floor(len * 0.2));
  const span = Math.max(1, Math.floor(len * 0.25));
  const c1 = minPart + randomInt(span);
  const c2 = Math.min(len - 1, c1 + minPart + randomInt(span));
  const piles = [
    items.slice(0, c1),
    items.slice(c1, c2),
    items.slice(c2),
  ];
  let order = shuffleCardsSecure([0, 1, 2]) as [number, number, number];
  while (order[0] === 0 && order[1] === 1 && order[2] === 2) {
    order = shuffleCardsSecure([0, 1, 2]) as [number, number, number];
  }
  return {
    cards: [...piles[order[0]], ...piles[order[1]], ...piles[order[2]]],
    order,
  };
}

export function cutDeckThreePiles<T>(items: T[]): T[] {
  return cutDeckThreePilesWithOrder(items).cards;
}

export function createDrawnCard(
  card: TarotCard,
  slot: TarotSpreadSlot,
  allowReversed: boolean
): DrawnTarotCard {
  const isReversed = allowReversed ? randomInt(2) === 1 : false;
  return {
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
  };
}

export function drawTarotCards(
  pool: TarotCard[],
  spread: TarotSpread,
  allowReversed: boolean
): DrawnTarotCard[] {
  const prepared = cutDeckThreePiles(shuffleCardsSecure(pool));
  const count = Math.min(spread.cardCount, prepared.length);
  const drawn: DrawnTarotCard[] = [];
  for (let i = 0; i < count; i++) {
    drawn.push(createDrawnCard(prepared[i], spread.slots[i], allowReversed));
  }
  return drawn;
}

export function exportTarotDeckJson(cards: TarotCard[]): string {
  const payload = {
    deck: 'The Children of Litha Tarot (仲夏之子塔罗)',
    cardCount: cards.length,
    exportedAt: new Date().toISOString(),
    cards: cards.map(c => ({
      id: c.id,
      number: c.number,
      nameCn: c.nameCn,
      nameEn: c.nameEn,
      arcana: c.arcana,
      suitLabel: c.suitLabel,
      upright: c.upright,
      reversed: c.reversed,
      guidebookText: c.guidebookText,
      authorNote: c.authorNote,
      meditation: c.meditation,
    })),
  };
  return JSON.stringify(payload, null, 2);
}

// ===== AI 解读提示词（严格七段结构 + 元素/季节/时间跨度 + 根源牌规则） =====
export function buildTarotAiPrompt(params: {
  spread: TarotSpread;
  drawnCards: DrawnTarotCard[];
  question: string;
  background: string;
  focus: string;
  significatorCard?: TarotCard | null;
}): { system: string; user: string } {
  const { spread, drawnCards, question, background, focus, significatorCard } = params;

  // 统计牌组元素分布
  const counts: Record<string, number> = { major: 0, cups: 0, pentacles: 0, swords: 0, wands: 0 };
  for (const c of drawnCards) {
    counts[c.arcana] = (counts[c.arcana] || 0) + 1;
  }
  const distParts: string[] = [];
  if (counts.major > 0) distParts.push(`大阿卡纳 ${counts.major} 张（重大生命课题）`);
  (['cups', 'pentacles', 'swords', 'wands'] as const).forEach(suit => {
    if (counts[suit] > 0) {
      const info = LITHA_SUIT_INFO[suit];
      distParts.push(`${info.labelCn} ${counts[suit]} 张（${info.element}元素 / ${info.season} / ${info.timeUnit}）`);
    }
  });

  const system = [
    '你是《仲夏之子塔罗》（The Children of Litha Tarot）的专业塔罗解读师。',
    '【绝对铁律】',
    '1. 牌名、牌位、正位/逆位全部已由程序随机抽出，你绝对不得更改、替换、调换顺序或自行编造任何牌名与正逆位。',
    '2. 必须结合《仲夏之子》说明书的四大牌组元素与时间跨度规律辅助解读：圣杯（水/春季/以月计）、星币（土/冬季/以年计）、宝剑（风/秋季/以天计）、权杖（火/夏季/以周计）。若问卜者预先抽出某张王牌（Ace）作为「根源牌过滤器」置于牌阵一旁，需观察其余抽牌中其他牌组是否干扰或呼应该主题。',
    '3. 仅基于用户提供的问题、牌阵牌位、实际抽牌结果与说明书原文进行解析；严禁伪造未提供的原文引句。',
    '4. 严格按以下七个小标题顺序输出（使用 Markdown `##` 标题，不要增删标题名）：',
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
      const suitNote = c.arcana === 'major'
        ? '大阿卡纳（宇宙 / 重大课题）'
        : `${c.suitLabel}（${LITHA_SUIT_INFO[c.arcana].element} / ${LITHA_SUIT_INFO[c.arcana].season} / ${LITHA_SUIT_INFO[c.arcana].timeUnit}）`;
      const lines = [
        `牌位 ${c.slotIndex}【${c.slotName}】（${c.slotMeaning}）`,
        `- 实际抽到：${c.nameCn}（${c.nameEn}）｜${orientation}`,
        `- 分类与属性：${suitNote}`,
        `- ${orientation}解释：${meaning || '未录入'}`,
        `- 说明书牌意原文：${c.guidebookText.trim() || '未录入'}`,
      ];
      if (c.meditation.trim()) lines.push(`- 说明书诗句：${c.meditation.replace(/\n/g, ' / ')}`);
      if (c.authorNote.trim()) lines.push(`- 补充笔记：${c.authorNote.trim()}`);
      return lines.join('\n');
    })
    .join('\n\n');

  const user = [
    `【所选牌阵】${spread.name}（共 ${spread.cardCount} 张）`,
    `【用户问题】${question.trim() || '（用户未填写具体问题，请结合牌阵做近期能量指引）'}`,
    background.trim() ? `【问题背景】${background.trim()}` : '【问题背景】未填写',
    focus.trim() ? `【关注方向】${focus.trim()}` : '【关注方向】未指定',
    significatorCard
      ? `【根源牌（Ace 过滤器，正面朝上置于一旁）】${significatorCard.nameCn}（${significatorCard.nameEn}）— ${significatorCard.upright}`
      : '【根源牌】未设置（78 张完整参与抽牌）',
    `【牌面元素分布】${distParts.join('、')}`,
    '',
    '【程序实际抽牌结果与说明书资料】',
    cardsBlock,
    '',
    '请严格按照规定的 7 个章节结构输出完整解读。',
  ].join('\n');

  return { system, user };
}
