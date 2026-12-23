export type TarotArcana = 'major' | 'wands' | 'cups' | 'swords' | 'pentacles' | 'bonus';

export interface TarotCard {
  id: string;
  number: number;
  nameCn: string;
  nameEn: string;
  arcana: TarotArcana;
  suitLabel: string;
  isBonus?: boolean;
  /** 正位含义 / 关键词 */
  upright: string;
  /** 逆位含义 / 关键词 */
  reversed: string;
  /** 说明书原文（导入后填入，用于 AI 解析引用依据） */
  guidebookText: string;
  /** 作者解读 */
  authorNote: string;
  /** 冥想短句 */
  meditation: string;
  /** 自定义上传的牌面图片（Data URL） */
  imageUrl?: string;
  /** 中英文常见别名，用于自动解析说明书 */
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
  drawnCards: DrawnTarotCard[];
  aiReading: string;
  modelUsed?: string;
}

export interface TarotSettingsMeta {
  includeBonusCards: boolean;
  allowReversed: boolean;
  lastSpreadId: string;
}

export const DEFAULT_TAROT_SETTINGS: TarotSettingsMeta = {
  includeBonusCards: false,
  allowReversed: true,
  lastSpreadId: 'three_card',
};

export const BUILT_IN_TAROT_SPREADS: TarotSpread[] = [
  {
    id: 'three_card',
    name: '三牌阵',
    subtitle: '过去 · 现在 · 未来',
    cardCount: 3,
    isBuiltIn: true,
    slots: [
      { index: 1, name: '过去', meaning: '塑造当前处境的背景、起因、已发生的经验或残留影响' },
      { index: 2, name: '现在', meaning: '此时此刻的核心能量、正在面对的现实状况与关键课题' },
      { index: 3, name: '未来', meaning: '若维持当下轨迹，事情最可能呈现的发展走向与阶段结果' },
    ],
  },
  {
    id: 'celtic_cross',
    name: '凯尔特十字',
    subtitle: '10 牌深度全景牌阵',
    cardCount: 10,
    isBuiltIn: true,
    slots: [
      { index: 1, name: '现状核心', meaning: '问题当前最核心的处境、主轴能量或当事人当下状态' },
      { index: 2, name: '横跨阻碍', meaning: '交叉影响核心议题的挑战、阻力、冲突或必须跨越的课题' },
      { index: 3, name: '潜意识基础', meaning: '事件深层的根源、未曾察觉的动机或过往埋下的伏笔' },
      { index: 4, name: '过去影响', meaning: '近期已经发生、正在逐渐退去但仍有余波的影响因素' },
      { index: 5, name: '意识目标', meaning: '显意识层面的期待、理想走向或事情可能浮现的最高方向' },
      { index: 6, name: '近期发展', meaning: '接下来很快会出现的变化、转机或即将经历的新阶段' },
      { index: 7, name: '自我态度', meaning: '你自身对这件事的态度、情绪反应、信念或处事方式' },
      { index: 8, name: '外部环境', meaning: '周围人、环境氛围、外界条件或他人的期待与影响' },
      { index: 9, name: '希望与恐惧', meaning: '内心深处最渴望发生的结果，以及最担忧面对的局面' },
      { index: 10, name: '最终结果', meaning: '综合上述所有因素后，这件事最可能抵达的整体结论' },
    ],
  },
];

const ROMAN_NUMERALS = [
  '0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X',
  'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI',
];

const MAJOR_RAW: Array<{
  num: number;
  cn: string;
  en: string;
  upright: string;
  reversed: string;
  extraAliases?: string[];
}> = [
  { num: 0, cn: '愚者', en: 'The Fool', upright: '新的开始、纯真、冒险、信任直觉、无限可能', reversed: '鲁莽冲动、逃避责任、盲目乐观、犹豫停滞', extraAliases: ['愚人', 'Fool'] },
  { num: 1, cn: '魔术师', en: 'The Magician', upright: '显化能力、专注、资源整合、创造力、行动力', reversed: '能量分散、操纵欺骗、潜力未展、缺乏规划', extraAliases: ['魔法师', 'Magician'] },
  { num: 2, cn: '女祭司', en: 'The High Priestess', upright: '直觉、静观、内在智慧、神秘洞察、等待时机', reversed: '忽视直觉、信息隐瞒、情绪失衡、表象迷惑', extraAliases: ['女教皇', 'High Priestess'] },
  { num: 3, cn: '皇后', en: 'The Empress', upright: '丰盛、滋养、创造、温柔包容、自然生长', reversed: '过度依赖、创造阻塞、忽视自我、失衡放纵', extraAliases: ['女皇', 'Empress'] },
  { num: 4, cn: '皇帝', en: 'The Emperor', upright: '秩序、结构、权威、界限清晰、稳定掌控', reversed: '僵化专断、控制过度、缺乏纪律、基础动摇', extraAliases: ['Emperor'] },
  { num: 5, cn: '教皇', en: 'The Hierophant', upright: '传统、信仰、指引、学习传承、秩序认同', reversed: '打破常规、盲从教条、独立思考、权威质疑', extraAliases: ['教宗', 'Hierophant'] },
  { num: 6, cn: '恋人', en: 'The Lovers', upright: '关系连结、真诚选择、价值契合、和谐共生', reversed: '价值观冲突、犹豫难择、失衡关系、沟通受阻', extraAliases: ['Lovers'] },
  { num: 7, cn: '战车', en: 'The Chariot', upright: '意志坚定、目标推进、克服阻碍、自我驾驭', reversed: '方向迷失、失控急躁、内外冲突、动力受阻', extraAliases: ['Chariot'] },
  { num: 8, cn: '力量', en: 'Strength', upright: '温柔的勇气、内在韧性、情绪驯化、慈悲坚持', reversed: '自我怀疑、压抑愤怒、失去耐心、脆弱退缩', extraAliases: ['Strength'] },
  { num: 9, cn: '隐士', en: 'The Hermit', upright: '独处省思、向内探索、智慧灯塔、沉静沉淀', reversed: '过度孤立、逃避现实、固执己见、迷失方向', extraAliases: ['隐者', 'Hermit'] },
  { num: 10, cn: '命运之轮', en: 'Wheel of Fortune', upright: '周期更迭、转机到来、顺势而为、因果流动', reversed: '抗拒变化、时机未到、重复循环、失控感', extraAliases: ['The Wheel of Fortune', '命运轮'] },
  { num: 11, cn: '正义', en: 'Justice', upright: '公正平衡、真相显露、因果承担、理性决断', reversed: '偏见失衡、逃避责任、不公对待、标准模糊', extraAliases: ['Justice'] },
  { num: 12, cn: '倒吊人', en: 'The Hanged Man', upright: '暂停等待、转换视角、主动放下、内在觉察', reversed: '无谓拖延、执迷牺牲、抗拒放手、停滞内耗', extraAliases: ['吊人', 'Hanged Man'] },
  { num: 13, cn: '死神', en: 'Death', upright: '终结与新生、彻底蜕变、告别旧局、转化重生', reversed: '紧抓过去、恐惧改变、蜕变缓慢、重复旧模式', extraAliases: ['死亡', 'Death'] },
  { num: 14, cn: '节制', en: 'Temperance', upright: '调和平衡、循序渐进、中道智慧、疗愈融合', reversed: '极端失衡、急躁失调、过度消耗、难以融合', extraAliases: ['Temperance'] },
  { num: 15, cn: '恶魔', en: 'The Devil', upright: '执念束缚、欲望试探、阴影面、成瘾与依赖', reversed: '觉醒松绑、挣脱束缚、直面阴影、重获自由', extraAliases: ['魔鬼', 'Devil'] },
  { num: 16, cn: '高塔', en: 'The Tower', upright: '骤然崩塌、真相震荡、打破虚幻、强制重建', reversed: '逃避剧变、延迟爆发、内在动摇、局部修正', extraAliases: ['塔', 'Tower'] },
  { num: 17, cn: '星星', en: 'The Star', upright: '希望、疗愈、灵感复苏、宁静信任、清晰愿景', reversed: '信心动摇、短暂迷茫、期望落空、忘记自我滋养', extraAliases: ['星辰', 'Star'] },
  { num: 18, cn: '月亮', en: 'The Moon', upright: '潜意识、梦境、直觉波动、迷雾与不确定', reversed: '迷雾渐散、看清幻象、释放焦虑、真相浮出', extraAliases: ['Moon'] },
  { num: 19, cn: '太阳', en: 'The Sun', upright: '光明、喜悦、坦诚活力、清晰圆满、蓬勃成长', reversed: '暂被云遮、过度乐观、能量透支、延迟满足', extraAliases: ['Sun'] },
  { num: 20, cn: '审判', en: 'Judgement', upright: '觉醒召唤、自我清算、宽恕重来、重大决断', reversed: '自我苛责、忽视召唤、困于过往、逃避复盘', extraAliases: ['Judgment', 'Judgement'] },
  { num: 21, cn: '世界', en: 'The World', upright: '圆满收束、整合完成、阶段毕业、广阔新篇', reversed: '差一步收尾、延迟完成、未竟课题、寻求闭环', extraAliases: ['World'] },
];

type SuitKey = 'wands' | 'cups' | 'swords' | 'pentacles';

const SUIT_META: Record<SuitKey, { labelCn: string; en: string; altCn: string[]; altEn: string[] }> = {
  wands: { labelCn: '权杖', en: 'Wands', altCn: ['魔杖', '火杖'], altEn: ['Wand'] },
  cups: { labelCn: '圣杯', en: 'Cups', altCn: ['水杯', '杯'], altEn: ['Cup'] },
  swords: { labelCn: '宝剑', en: 'Swords', altCn: ['剑'], altEn: ['Sword'] },
  pentacles: { labelCn: '星币', en: 'Pentacles', altCn: ['钱币', '五角星', '金币', '硬币'], altEn: ['Pentacle', 'Coins', 'Coin'] },
};

const RANK_META: Array<{
  num: number;
  cn: string;
  en: string;
  altCn: string[];
  altEn: string[];
}> = [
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

const MINOR_MEANINGS: Record<SuitKey, Array<[string, string]>> = {
  wands: [
    ['新灵感、热情萌芽、创造力爆发、主动启程', '动力不足、方向未定、灵感延迟、三分钟热度'],
    ['规划蓝图、展望远方、权衡选择、走出舒适圈', '惧怕未知、过度犹豫、计划受阻、视野受限'],
    ['推进扩展、初步成果、远行与合作机会', '进度拖延、预期落空、协调不畅、视线局促'],
    ['阶段庆典、归属稳定、社群支持、安心歇息', '氛围疏离、计划变动、短暂不安、缺乏归属'],
    ['意见分歧、竞争摩擦、能量碰撞、试炼磨合', '化解冲突、逃避争论、无谓内耗、僵持不下'],
    ['阶段胜利、获得认可、自信提升、乘势前进', '渴望肯定、受挫失落、骄傲自满、进展放缓'],
    ['坚守立场、应对质疑、自我防御、保持定力', '感到疲惫、防备过度、信心松动、选择退让'],
    ['迅速推进、消息到来、行动加速、事情落地', '进程卡壳、沟通延误、仓促失误、节奏紊乱'],
    ['韧性坚持、接近终点、边界守护、经历历练', '筋疲力尽、过度警惕、放弃边缘、固守伤痕'],
    ['重担压身、责任繁多、接近饱和、需要减负', '学会卸担、崩溃边缘、拒绝求助、任务堆积'],
    ['好奇探索、新消息、年轻热情、勇于尝试', '方向散漫、冲动草率、消息延迟、缺乏耐性'],
    ['热烈奔赴、果敢行动、追求理想、迅速变化', '鲁莽急躁、半途而废、脾气浮躁、计划失控'],
    ['自信温暖、独立魅力、领导创造、充满活力', '情绪起伏、控制欲强、嫉妒不安、能量透支'],
    ['远见担当、成熟领袖、果断推进、掌控全局', '急于求成、专断固执、期待过高、难以妥协'],
  ],
  cups: [
    ['情感涌现、直觉开启、温柔新开始、心意相通', '压抑情绪、空虚失落、爱意阻塞、忽略感受'],
    ['双向奔赴、心灵契合、平等合作、彼此滋养', '关系失衡、误会疏离、沟通断层、期待错位'],
    ['欢聚共鸣、友谊温暖、值得庆祝、分享喜悦', '社交疲惫、小团体隔阂、过度放纵、表面热络'],
    ['情绪倦怠、陷入沉思、忽略眼前机会、暂退', '重新敞开、打破闷局、察觉新机、走出低迷'],
    ['聚焦失落、懊悔沉溺、忽视身旁留存的希望', '逐步释怀、接受过去、转向当下、情绪回暖'],
    ['怀旧温情、纯粹善意、童年印记、旧人重逢', '困于回忆、不愿长大、过度理想化、告别过去'],
    ['幻想繁多、选择迷惑、渴望丰富、需辨真伪', '回归现实、拨开迷雾、看清选项、停止空想'],
    ['主动转身、离开不合之地、追寻更深意义', '犹豫难舍、反复回头、害怕变化、停在原地'],
    ['愿望满足、自我愉悦、丰盛安然、内在自足', '满足表象、贪多难足、期待落空、忽略内心'],
    ['情感圆满、和谐归属、长久幸福、内心安宁', '关系裂痕、期望不一致、表面和谐、疏远失落'],
    ['温柔直觉、细腻表达、创意灵感、新感情讯号', '情绪敏感、不切实际、逃避感受、沟通幼稚'],
    ['浪漫奔赴、理想主义、温柔邀约、感性行动', '情绪化反复、承诺摇摆、沉溺幻想、逃避现实'],
    ['共情滋养、情绪成熟、直觉敏锐、温柔包容', '情绪过载、界限模糊、讨好内耗、压抑需求'],
    ['情绪稳健、理性慈悲、外柔内刚、深沉守护', '情绪封闭、冷漠疏离、失衡操控、难以信任'],
  ],
  swords: [
    ['清醒突破、真相显现、果断决定、思维清晰', '思路混乱、沟通误解、优柔寡断、过度锐利'],
    ['暂时僵持、逃避选择、权衡两难、蒙蔽自我', '打破僵局、看清真相、信息过载、难以定夺'],
    ['心痛失落、伤心真相、情绪释放、直面裂痕', '逐步疗愈、压抑悲伤、自我安慰、苦涩延续'],
    ['休整沉淀、静养恢复、暂停内耗、留出空白', '被迫停摆、休息不足、焦虑难眠、渐准备复出'],
    ['胜负争执、两败俱伤、自我保护、警惕损耗', '渴望和解、反思代价、放下争执、怨恨积压'],
    ['渡过风浪、逐步好转、远离困扰、开启新程', '难离旧境、带着包袱、转变反复、迟滞不前'],
    ['策略灵活、独立思考、规避正面冲突、试探', '隐瞒暴露、自我欺骗、重新坦诚、顾虑太多'],
    ['自我设限、感觉受困、焦虑念头、其实可解', '看清出路、卸下恐惧、自我批判、获得松绑'],
    ['深夜焦虑、担忧循环、内耗失眠、恐惧放大', '缓解恐惧、直面忧虑、寻求支持、走出梦魇'],
    ['阶段触底、彻底结束、疼痛释放、黎明前夜', '缓慢恢复、拒绝放手、反复拉扯、重新起步'],
    ['敏锐观察、求知好奇、直率言辞、保持警觉', '流言误会、急躁尖刻、分散精力、草率下结论'],
    ['迅捷推进、直奔真相、理性果断、思路敏锐', '冲动鲁莽、言辞伤人、方向偏差、缺乏缓冲'],
    ['独立清醒、边界明确、直言不讳、洞悉本质', '刻薄防备、过度理性、情绪冰冷、孤立自我'],
    ['公正理性、清晰权威、客观判断、原则坚定', '冷酷僵硬、武断偏颇、滥用逻辑、忽视人情'],
  ],
  pentacles: [
    ['现实新机会、资源种子、踏实开端、丰盛潜力', '错失良机、规划不足、回报延迟、基础不稳'],
    ['灵活周转、多重平衡、顺势调整、节奏协调', '顾此失彼、收支失衡、忙乱焦虑、难以兼顾'],
    ['协作共创、专业打磨、团队认可、稳步建构', '配合失调、品质滑坡、缺乏沟通、单打独斗'],
    ['稳固守护、节制储蓄、安全边界、注重掌控', '过度抓紧、吝啬焦虑、拒绝变化、松开执着'],
    ['匮乏焦灼、暂遇寒冬、忽视近旁可求的援助', '转机初现、接受帮助、慢慢复原、走出低谷'],
    ['善意流动、给予与回馈、资源平衡、公平援助', '付出失衡、附加条件、财务不对等、心怀亏欠'],
    ['耐心耕耘、阶段复盘、等待成熟、长期投入', '回报焦虑、缺乏耐心、投入失衡、急于收割'],
    ['专注精进、打磨技艺、踏实重复、积累底气', '敷衍潦草、倦怠重复、方向偏差、过于苛求'],
    ['独立丰盛、自我成就、优雅自足、享受成果', '过度依赖、虚耗精力、缺乏安全感、工作失衡'],
    ['长久基业、家庭安稳、传承积累、圆满根基', '资源分歧、责任沉重、短期波动、忽视根本'],
    ['务实学习、专注新技能、踏实规划、稳健消息', '拖延懈怠、目光短浅、计划落空、缺乏行动'],
    ['可靠稳健、步步为营、忠诚守信、持续耕耘', '墨守成规、停滞僵化、过度保守、进展迟缓'],
    ['温暖务实、善待生活、丰盛滋养、照顾周全', '过度操心、失衡付出、财务不安、忽视自我'],
    ['稳健富足、商业头脑、值得信赖、扎实掌控', '固执保守、唯利是图、控制过强、失去弹性'],
  ],
};

function buildMajorCards(): TarotCard[] {
  return MAJOR_RAW.map(item => {
    const roman = ROMAN_NUMERALS[item.num] ?? String(item.num);
    const aliases = Array.from(
      new Set([
        item.cn,
        item.en,
        item.en.replace(/^The\s+/i, ''),
        `${item.num} ${item.cn}`,
        `${roman} ${item.cn}`,
        `${item.num}. ${item.cn}`,
        `${roman}. ${item.cn}`,
        ...(item.extraAliases || []),
      ])
    );
    return {
      id: `major_${String(item.num).padStart(2, '0')}`,
      number: item.num,
      nameCn: item.cn,
      nameEn: item.en,
      arcana: 'major',
      suitLabel: '大阿卡纳',
      upright: item.upright,
      reversed: item.reversed,
      guidebookText: '',
      authorNote: '',
      meditation: '',
      aliases,
    };
  });
}

function buildMinorCards(suit: SuitKey): TarotCard[] {
  const sMeta = SUIT_META[suit];
  const meanings = MINOR_MEANINGS[suit];
  return RANK_META.map((rank, idx) => {
    const [upright, reversed] = meanings[idx];
    const nameCn = `${sMeta.labelCn}${rank.cn}`;
    const nameEn = `${rank.en} of ${sMeta.en}`;
    const aliases = new Set<string>([
      nameCn,
      nameEn,
      `${rank.en} of ${sMeta.en}`.toLowerCase(),
      `${sMeta.labelCn}${rank.num}`,
      `${sMeta.labelCn} ${rank.num}`,
      `${sMeta.labelCn} ${rank.cn}`,
    ]);
    for (const ac of [sMeta.labelCn, ...sMeta.altCn]) {
      aliases.add(`${ac}${rank.cn}`);
      for (const rc of rank.altCn) {
        aliases.add(`${ac}${rc}`);
      }
    }
    for (const ae of [sMeta.en, ...sMeta.altEn]) {
      aliases.add(`${rank.en} of ${ae}`);
      for (const re of rank.altEn) {
        aliases.add(`${re} of ${ae}`);
      }
    }
    return {
      id: `${suit}_${String(rank.num).padStart(2, '0')}`,
      number: rank.num,
      nameCn,
      nameEn,
      arcana: suit,
      suitLabel: sMeta.labelCn,
      upright,
      reversed,
      guidebookText: '',
      authorNote: '',
      meditation: '',
      aliases: Array.from(aliases),
    };
  });
}

export const BONUS_LITHA_CARDS: TarotCard[] = [
  {
    id: 'bonus_the_all',
    number: 22,
    nameCn: '万物',
    nameEn: 'The All',
    arcana: 'bonus',
    suitLabel: '附加牌',
    isBonus: true,
    upright: '整体合一、无限连接、接纳万物、超越二元、圆满共鸣',
    reversed: '过度抽离、难以聚焦、迷失边界、在宏大中忽略当下',
    guidebookText: '',
    authorNote: '',
    meditation: '',
    aliases: ['万物', '一体', '全部', 'The All', 'All'],
  },
  {
    id: 'bonus_the_void',
    number: 23,
    nameCn: '虚空',
    nameEn: 'The Void',
    arcana: 'bonus',
    suitLabel: '附加牌',
    isBonus: true,
    upright: '归零留白、静止等待、未知潜能、彻底放空、孕育新生',
    reversed: '空虚迷失、逃避面对、麻木停滞、恐惧未知',
    guidebookText: '',
    authorNote: '',
    meditation: '',
    aliases: ['虚空', '空无', '归零', 'The Void', 'Void'],
  },
];

export const DEFAULT_LITHA_DECK: TarotCard[] = [
  ...buildMajorCards(),
  ...buildMinorCards('wands'),
  ...buildMinorCards('cups'),
  ...buildMinorCards('swords'),
  ...buildMinorCards('pentacles'),
  ...BONUS_LITHA_CARDS,
];

export const ARCANA_TABS: Array<{ id: 'all' | TarotArcana; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'major', label: '大阿卡纳' },
  { id: 'wands', label: '权杖' },
  { id: 'cups', label: '圣杯' },
  { id: 'swords', label: '宝剑' },
  { id: 'pentacles', label: '星币' },
  { id: 'bonus', label: '附加牌' },
];
