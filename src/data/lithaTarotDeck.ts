import { LITHA_GUIDEBOOK_ENTRIES } from './lithaTarotEntries';

export type TarotArcana = 'major' | 'cups' | 'pentacles' | 'swords' | 'wands';

export interface TarotCard {
  id: string;
  number: number;
  nameCn: string;
  nameEn: string;
  arcana: TarotArcana;
  suitLabel: string;
  /** 正位解释（来自说明书） */
  upright: string;
  /** 逆位解释（来自说明书） */
  reversed: string;
  /** 卡牌原文 / 说明书牌意 */
  guidebookText: string;
  /** 个人补充 / 作者解读笔记 */
  authorNote: string;
  /** 说明书开篇诗句 / 冥想短句 */
  meditation: string;
  /** 自定义上传的牌面图片（Data URL） */
  imageUrl?: string;
  /** 中英文别名 */
  aliases: string[];
}

export interface TarotSpreadSlot {
  index: number;
  name: string;
  meaning: string;
}

export interface TarotSpread {
  id: string;
  name: string;
  subtitle: string;
  cardCount: number;
  slots: TarotSpreadSlot[];
  isBuiltIn?: boolean;
}

export interface DrawnTarotCard {
  slotIndex: number;
  slotName: string;
  slotMeaning: string;
  cardId: string;
  nameCn: string;
  nameEn: string;
  arcana: TarotArcana;
  suitLabel: string;
  isReversed: boolean;
  upright: string;
  reversed: string;
  guidebookText: string;
  authorNote: string;
  meditation: string;
  hasGuidebookText: boolean;
}

export interface TarotReadingRecord {
  id: string;
  createdAt: number;
  spreadId: string;
  spreadName: string;
  question: string;
  background: string;
  focus: string;
  allowReversed: boolean;
  significatorCardId?: string;
  significatorLabel?: string;
  drawnCards: DrawnTarotCard[];
  aiReading: string;
  modelUsed?: string;
}

export interface TarotSettingsMeta {
  allowReversed: boolean;
  lastSpreadId: string;
  /** 整套卡牌共用的自定义背面图（Data URL） */
  cardBackUrl?: string;
  /** 内置牌库版本号，用于自动迁移补齐78张说明书内容 */
  deckVersion?: number;
}

export const LITHA_DECK_VERSION = 2;

export const DEFAULT_TAROT_SETTINGS: TarotSettingsMeta = {
  allowReversed: true,
  lastSpreadId: 'three_card_time',
  cardBackUrl: undefined,
  deckVersion: LITHA_DECK_VERSION,
};

export interface LithaSuitInfo {
  labelCn: string;
  element: string;
  season: string;
  timeUnit: string;
  theme: string;
  zodiac: string;
}

export const LITHA_SUIT_INFO: Record<Exclude<TarotArcana, 'major'>, LithaSuitInfo> = {
  cups: {
    labelCn: '圣杯',
    element: '水',
    season: '春季',
    timeUnit: '以月计',
    theme: '情感、联结、爱、创造、感受、关系与直觉',
    zodiac: '巨蟹 / 双鱼 / 天蝎',
  },
  pentacles: {
    labelCn: '星币',
    element: '土',
    season: '冬季',
    timeUnit: '以年计',
    theme: '物质世界、工作、教育、慷慨、繁荣与现实根基',
    zodiac: '金牛 / 处女 / 摩羯',
  },
  swords: {
    labelCn: '宝剑',
    element: '风',
    season: '秋季',
    timeUnit: '以天计',
    theme: '力量、智识、冲突、勇气、改变、行动与真相',
    zodiac: '天秤 / 双子 / 水瓶',
  },
  wands: {
    labelCn: '权杖',
    element: '火',
    season: '夏季',
    timeUnit: '以周计',
    theme: '原始创造、雄心、决心、灵性、成长与灵感',
    zodiac: '狮子 / 射手 / 白羊',
  },
};

export const ACE_FILTER_OPTIONS: Array<{
  id: string;
  label: string;
  hint: string;
}> = [
  { id: '', label: '不设根源牌', hint: '完整 78 张参与抽牌' },
  { id: 'cups_01', label: '圣杯王牌', hint: '情感 · 水 / 以月计' },
  { id: 'pentacles_01', label: '星币王牌', hint: '财务 · 土 / 以年计' },
  { id: 'swords_01', label: '宝剑王牌', hint: '思绪 · 风 / 以天计' },
  { id: 'wands_01', label: '权杖王牌', hint: '行动 · 火 / 以周计' },
];

/** 仅保留《仲夏之子》说明书收录的 8 个牌阵 */
export const BUILT_IN_TAROT_SPREADS: TarotSpread[] = [
  {
    id: 'three_card_time',
    name: '三张牌 · 时间',
    subtitle: '过去 · 现在 · 未来',
    cardCount: 3,
    isBuiltIn: true,
    slots: [
      { index: 1, name: '过去', meaning: '塑造当前处境的过去经验、起因与背景影响' },
      { index: 2, name: '现在', meaning: '此时此刻的核心能量、现状与正在面对的课题' },
      { index: 3, name: '未来', meaning: '沿当前轨迹发展下去最可能出现的趋势与结果' },
    ],
  },
  {
    id: 'three_card_advice',
    name: '三张牌 · 建议',
    subtitle: '问题 · 建议 · 结果',
    cardCount: 3,
    isBuiltIn: true,
    slots: [
      { index: 1, name: '问题', meaning: '你当下真正面对的核心问题与症结所在' },
      { index: 2, name: '建议', meaning: '牌面给出的行动指引、态度调整或应对方式' },
      { index: 3, name: '结果', meaning: '若采纳该建议后可能迎来的阶段性结果' },
    ],
  },
  {
    id: 'three_card_mind',
    name: '三张牌 · 身心灵',
    subtitle: '思想 · 身体 · 精神',
    cardCount: 3,
    isBuiltIn: true,
    slots: [
      { index: 1, name: '思想', meaning: '理智、念头、认知模式与当前的心理关注点' },
      { index: 2, name: '身体', meaning: '现实状态、精力消耗、行动与物质层面的反馈' },
      { index: 3, name: '精神', meaning: '内在灵魂渴望、情绪深层需求与灵性课题' },
    ],
  },
  {
    id: 'five_cross',
    name: '五牌十字阵',
    subtitle: '简化凯尔特十字 · 一周内趋势',
    cardCount: 5,
    isBuiltIn: true,
    slots: [
      { index: 1, name: '当下情况', meaning: '你当下的情况' },
      { index: 2, name: '挑战阻碍', meaning: '正在面临的挑战 / 阻碍' },
      { index: 3, name: '未来建议', meaning: '对未来的建议' },
      { index: 4, name: '最好情况', meaning: '最好的情况（若遵循指引，会发生什么）' },
      { index: 5, name: '最坏情况', meaning: '最坏情况（若忽视警示，会发生什么）' },
    ],
  },
  {
    id: 'lovers_spread',
    name: '恋人牌阵',
    subtitle: '6 牌 · 审视现有关系强度',
    cardCount: 6,
    isBuiltIn: true,
    slots: [
      { index: 1, name: '你的能量', meaning: '你的能量 / 状态' },
      { index: 2, name: '对方能量', meaning: '恋人的能量 / 状态' },
      { index: 3, name: '你们关系', meaning: '你们的关系' },
      { index: 4, name: '关系优势', meaning: '关系优势' },
      { index: 5, name: '关系劣势', meaning: '关系劣势' },
      { index: 6, name: '建议结果', meaning: '建议或结果' },
    ],
  },
  {
    id: 'litha_finance',
    name: '财务阵',
    subtitle: '仲夏专属 · 6 牌财务走向',
    cardCount: 6,
    isBuiltIn: true,
    slots: [
      { index: 1, name: '财务状况', meaning: '当前财务状况' },
      { index: 2, name: '需要保留', meaning: '需要保留的东西' },
      { index: 3, name: '需要舍弃', meaning: '需要舍弃的东西' },
      { index: 4, name: '机会优势', meaning: '机会 / 优势' },
      { index: 5, name: '挑战弱点', meaning: '挑战 / 弱点' },
      { index: 6, name: '发展结果', meaning: '结果 / 未来财务的发展趋势' },
    ],
  },
  {
    id: 'litha_anxiety',
    name: '焦虑解答阵',
    subtitle: '仲夏专属 · 7 牌情绪疏解',
    cardCount: 7,
    isBuiltIn: true,
    slots: [
      { index: 1, name: '焦虑原因', meaning: '焦虑的原因' },
      { index: 2, name: '触发事件', meaning: '触发焦虑的当前事件' },
      { index: 3, name: '应对方式', meaning: '你当下应对焦虑的方式（有效 / 无效？）' },
      { index: 4, name: '逃避之事', meaning: '我在逃避的事情' },
      { index: 5, name: '直面真相', meaning: '需要直面的真相 / 问题' },
      { index: 6, name: '最终结果', meaning: '焦虑的最终结果' },
      { index: 7, name: '隐藏因素', meaning: '隐藏的影响因素（潜意识层面）' },
    ],
  },
  {
    id: 'litha_wheel',
    name: '轮盘阵',
    subtitle: '仲夏专属 · 9 牌年度课题',
    cardCount: 9,
    isBuiltIn: true,
    slots: [
      { index: 1, name: '仲夏教训', meaning: '仲夏的教训（双子 - 巨蟹：情感与觉知的平衡）' },
      { index: 2, name: '疯癫教训', meaning: '疯癫的教训（狮子：拥抱狂野与创造力）' },
      { index: 3, name: '萨满教训', meaning: '萨满的教训（处女 - 天秤：疗愈与关系的艺术）' },
      { index: 4, name: '武士教训', meaning: '武士的教训（天蝎 - 射手：勇气与蜕变）' },
      { index: 5, name: '冬至教训', meaning: '冬至的教训（摩羯 - 水瓶：结构与革新的融合）' },
      { index: 6, name: '孩子教训', meaning: '孩子的教训（双鱼：纯真与梦想的力量）' },
      { index: 7, name: '野兽教训', meaning: '野兽的教训（白羊：原始本能与行动）' },
      { index: 8, name: '贝尔丹教训', meaning: '贝尔丹的教训（金牛 - 双子：物质与精神的对话）' },
      { index: 9, name: '隐藏玫瑰', meaning: '年度隐藏玫瑰（全局的惊喜与馈赠）' },
    ],
  },
];

const ROMAN_NUMERALS = [
  '0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X',
  'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI',
];

const MAJOR_DEFS: Array<{ num: number; cn: string; en: string; extraAliases?: string[] }> = [
  { num: 0, cn: '愚人', en: 'The Fool', extraAliases: ['愚者', 'Fool'] },
  { num: 1, cn: '魔术师', en: 'The Magician', extraAliases: ['魔法师', 'Magician'] },
  { num: 2, cn: '女祭司', en: 'The High Priestess', extraAliases: ['女教皇', 'High Priestess'] },
  { num: 3, cn: '女皇', en: 'The Empress', extraAliases: ['皇后', 'Empress'] },
  { num: 4, cn: '皇帝', en: 'The Emperor', extraAliases: ['Emperor'] },
  { num: 5, cn: '教皇', en: 'The Hierophant', extraAliases: ['教宗', 'Hierophant'] },
  { num: 6, cn: '恋人', en: 'The Lovers', extraAliases: ['Lovers'] },
  { num: 7, cn: '战车', en: 'The Chariot', extraAliases: ['Chariot'] },
  { num: 8, cn: '力量', en: 'Strength', extraAliases: ['Strength'] },
  { num: 9, cn: '隐者', en: 'The Hermit', extraAliases: ['隐士', 'Hermit'] },
  { num: 10, cn: '命运之轮', en: 'Wheel of Fortune', extraAliases: ['The Wheel of Fortune', '命运轮'] },
  { num: 11, cn: '正义', en: 'Justice', extraAliases: ['Justice'] },
  { num: 12, cn: '倒吊人', en: 'The Hanged Man', extraAliases: ['吊人', 'Hanged Man'] },
  { num: 13, cn: '死神', en: 'Death', extraAliases: ['死亡', 'Death'] },
  { num: 14, cn: '节制', en: 'Temperance', extraAliases: ['Temperance'] },
  { num: 15, cn: '恶魔', en: 'The Devil', extraAliases: ['魔鬼', 'Devil'] },
  { num: 16, cn: '塔', en: 'The Tower', extraAliases: ['高塔', 'Tower'] },
  { num: 17, cn: '星星', en: 'The Star', extraAliases: ['星辰', 'Star'] },
  { num: 18, cn: '月亮', en: 'The Moon', extraAliases: ['Moon'] },
  { num: 19, cn: '太阳', en: 'The Sun', extraAliases: ['Sun'] },
  { num: 20, cn: '审判', en: 'Judgement', extraAliases: ['Judgment', 'Judgement'] },
  { num: 21, cn: '世界', en: 'The World', extraAliases: ['World'] },
];

type SuitKey = Exclude<TarotArcana, 'major'>;

const SUIT_META: Record<SuitKey, { labelCn: string; en: string; altCn: string[]; altEn: string[] }> = {
  cups: { labelCn: '圣杯', en: 'Cups', altCn: ['水杯', '杯'], altEn: ['Cup'] },
  pentacles: { labelCn: '星币', en: 'Pentacles', altCn: ['钱币', '五角星', '金币', '硬币'], altEn: ['Pentacle', 'Coins', 'Coin'] },
  swords: { labelCn: '宝剑', en: 'Swords', altCn: ['剑'], altEn: ['Sword'] },
  wands: { labelCn: '权杖', en: 'Wands', altCn: ['魔杖', '火杖'], altEn: ['Wand'] },
};

const RANK_META: Array<{ num: number; cn: string; en: string; altCn: string[]; altEn: string[] }> = [
  { num: 1, cn: '王牌', en: 'Ace', altCn: ['首牌', '一', '1', 'A'], altEn: ['A', '1', 'One'] },
  { num: 2, cn: '二', en: 'Two', altCn: ['2', 'II'], altEn: ['2', 'II'] },
  { num: 3, cn: '三', en: 'Three', altCn: ['3', 'III'], altEn: ['3', 'III'] },
  { num: 4, cn: '四', en: 'Four', altCn: ['4', 'IV'], altEn: ['4', 'IV'] },
  { num: 5, cn: '五', en: 'Five', altCn: ['5', 'V'], altEn: ['5', 'V'] },
  { num: 6, cn: '六', en: 'Six', altCn: ['6', 'VI'], altEn: ['6', 'VI'] },
  { num: 7, cn: '七', en: 'Seven', altCn: ['7', 'VII'], altEn: ['7', 'VII'] },
  { num: 8, cn: '八', en: 'Eight', altCn: ['8', 'VIII'], altEn: ['8', 'VIII'] },
  { num: 9, cn: '九', en: 'Nine', altCn: ['9', 'IX'], altEn: ['9', 'IX'] },
  { num: 10, cn: '十', en: 'Ten', altCn: ['10', 'X'], altEn: ['10', 'X'] },
  { num: 11, cn: '侍从', en: 'Page', altCn: ['侍者', '随从'], altEn: ['Knave'] },
  { num: 12, cn: '骑士', en: 'Knight', altCn: ['武士'], altEn: [] },
  { num: 13, cn: '王后', en: 'Queen', altCn: ['皇后', '女王'], altEn: [] },
  { num: 14, cn: '国王', en: 'King', altCn: ['皇帝', '王者'], altEn: [] },
];

function buildMajorCards(): TarotCard[] {
  return MAJOR_DEFS.map(item => {
    const entry = LITHA_GUIDEBOOK_ENTRIES[item.en];
    const roman = ROMAN_NUMERALS[item.num] ?? String(item.num);
    const nameCn = entry?.nameCn || item.cn;
    const aliases = Array.from(
      new Set([
        nameCn,
        item.cn,
        item.en,
        item.en.replace(/^The\s+/i, ''),
        `${item.num} ${nameCn}`,
        `${roman} ${nameCn}`,
        ...(item.extraAliases || []),
      ])
    );
    return {
      id: `major_${String(item.num).padStart(2, '0')}`,
      number: item.num,
      nameCn,
      nameEn: item.en,
      arcana: 'major',
      suitLabel: '大阿卡纳',
      upright: entry?.upright || '',
      reversed: entry?.reversed || '',
      guidebookText: entry?.guidebookText || '',
      authorNote: '',
      meditation: entry?.meditation || '',
      aliases,
    };
  });
}

function buildMinorCards(suit: SuitKey): TarotCard[] {
  const sMeta = SUIT_META[suit];
  return RANK_META.map(rank => {
    const nameEn = `${rank.en} of ${sMeta.en}`;
    const entry = LITHA_GUIDEBOOK_ENTRIES[nameEn];
    const nameCn = entry?.nameCn || `${sMeta.labelCn}${rank.cn}`;
    const aliases = new Set<string>([
      nameCn,
      `${sMeta.labelCn}${rank.cn}`,
      nameEn,
      `${sMeta.labelCn}${rank.num}`,
      `${sMeta.labelCn} ${rank.num}`,
      `${sMeta.labelCn} ${rank.cn}`,
    ]);
    for (const ac of [sMeta.labelCn, ...sMeta.altCn]) {
      aliases.add(`${ac}${rank.cn}`);
      for (const rc of rank.altCn) aliases.add(`${ac}${rc}`);
    }
    for (const ae of [sMeta.en, ...sMeta.altEn]) {
      aliases.add(`${rank.en} of ${ae}`);
      for (const re of rank.altEn) aliases.add(`${re} of ${ae}`);
    }
    return {
      id: `${suit}_${String(rank.num).padStart(2, '0')}`,
      number: rank.num,
      nameCn,
      nameEn,
      arcana: suit,
      suitLabel: sMeta.labelCn,
      upright: entry?.upright || '',
      reversed: entry?.reversed || '',
      guidebookText: entry?.guidebookText || '',
      authorNote: '',
      meditation: entry?.meditation || '',
      aliases: Array.from(aliases),
    };
  });
}

/** 严格按《仲夏之子》说明书顺序：22 大阿卡纳 + 圣杯 14 + 星币 14 + 宝剑 14 + 权杖 14 = 78 张 */
export const DEFAULT_LITHA_DECK: TarotCard[] = [
  ...buildMajorCards(),
  ...buildMinorCards('cups'),
  ...buildMinorCards('pentacles'),
  ...buildMinorCards('swords'),
  ...buildMinorCards('wands'),
];

export const ARCANA_TABS: Array<{ id: 'all' | TarotArcana; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'major', label: '大阿卡纳' },
  { id: 'cups', label: '圣杯' },
  { id: 'pentacles', label: '星币' },
  { id: 'swords', label: '宝剑' },
  { id: 'wands', label: '权杖' },
];
