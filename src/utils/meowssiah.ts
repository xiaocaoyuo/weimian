import type { ApiConfig, PromptBlockItem, PromptMode, RegexScriptItem } from '../types';

export interface MeowssiahNote {
  label: string;
  content: string;
}

export interface ExtractedMeowssiahResult {
  body: string;
  thoughts: string[];
  options: string[];
  notes: MeowssiahNote[];
}

const SKIPPED_PROMPT_IDENTIFIERS = new Set([
  'SPresetSettings',
  'version_info',
  'catgod-macro-tutorial-doc',
  'catgod-deepthink-steps-base',
  '3df19ba7-b44d-4d46-b17a-de514d86e5d5',
  'a00fb1fe-9907-4709-b230-43ae0d236529',
  '7a077e05-2616-4b58-b725-53c80ecf4931',
  'ab29af7b-4f0e-402f-8236-80b15800e554',
  '34aca678-07d4-4aeb-96ca-37f78617c525',
  '2cb59685-23fb-4187-9dec-4d9765af9e79',
  '456c5c49-f1b4-4fc2-afc9-3a1851f1a20f',
  '968c1caa-a85b-42c0-a81a-840c372d61a8',
  'b614d087-a9c0-44cd-a006-0045e95dd014',
  'c0db6fd9-86a0-4678-b896-d26ee9a02771',
  'enhanceDefinitions',
  'nsfw',
  'jailbreak',
  '9c015364-9395-46a6-b6dc-fca5637e9f06',
]);

const MEOW_THOUGHT_TAGS = 'think_nya|report_nya|thought|os';
const MEOW_META_TAG_NAMES = 'comment|background|options|option|summary|game|game_content|story_body|think_nya|report_nya|os|thought';

/**
 * 清理 SillyTavern / 小猫之神 (Meowssiah) 预设中的注释宏、CatGodML 指令和内部占位符。
 */
export function stripCatGodMacros(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/\{\{\/\/[\s\S]*?\}\}/g, '')
    .replace(/\{\{\s*trim\s*\}\}/gi, '')
    .replace(/<<<\|catgodml\|[\s\S]*?>>>/gi, '')
    .replace(/<run_tool_replacement\s*\/?>/gi, '')
    .replace(/<\|sep\|>/gi, '\n')
    .replace(/<\|merge\|>/gi, '')
    .replace(/<!--\s*<\/think>\s*-->/gi, '')
    .replace(/\|(?:小猫之神|友人|模型|用户)(?:：[^|]*)?\|/g, '')
    .replace(/^\s*<\/?(?:char|user)\s*>\s*$/gim, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * 判断正则脚本是否适合在微信/小说气泡内运行。
 * 屏蔽依赖 SillyTavern iframe/HTML 渲染、外链样式或损坏转义的脚本，避免把整段 HTML/CSS 塞进聊天记录。
 */
export function isSafeRegexScriptForChat(script: {
  findRegex?: string;
  replaceString?: string;
  scriptName?: string;
  name?: string;
}): boolean {
  const rep = script.replaceString || '';
  const name = (script.scriptName || script.name || '').trim();
  const find = script.findRegex || '';

  // 屏蔽明显为前端 HTML/iframe 面板或外链 JS/CSS 的替换脚本
  if (
    /<!DOCTYPE\s+html|<html\b|<script\b|<style\b|<iframe\b|window\.top\.SillyTavern|window\.parent|SillyTavern|catbox\.moe|postcss/i.test(
      rep
    )
  ) {
    return false;
  }
  // 屏蔽会直接吞掉正文或把 XML 标签改成 <details> / HTML 实体的 SillyTavern 专用脚本
  if (
    /<details\b/i.test(rep) ||
    /&lt;&#8203;/i.test(rep) ||
    /修剪小总结|思维链标签转义|思维链折叠|前端综合面板|背景剧情喵/.test(name)
  ) {
    return false;
  }
  // 防止 JSON 里双重转义成破损正则导致误删正文
  if (/^\/\[\\s\\S\]\*\?/.test(find) && /<summary>/.test(find)) {
    return false;
  }
  return true;
}

/**
 * 判断某条 SillyTavern / Meowssiah 预设条目是否属于内部脚本、分隔头或控制占位，导入和发送时均应跳过。
 */
export function shouldSkipMeowssiahPromptEntry(entry: {
  identifier?: string;
  name?: string;
  content?: string;
  marker?: boolean;
}): boolean {
  if (!entry || entry.marker) return true;
  const id = (entry.identifier || '').trim();
  const name = (entry.name || '').trim();
  if (SKIPPED_PROMPT_IDENTIFIERS.has(id)) return true;
  if (/^-{2,}.*-{2,}$/.test(name)) return true;
  if (/（不要关）|（必看）|【别关】|^别关$/.test(name)) return true;
  if (/^SPreset/i.test(id) || /^catgod-/i.test(id)) return true;

  const content = (entry.content || '').trim();
  if (!content) return true;
  // 识别 SPresetSettings JSON/JS 脚本块或教程说明
  if (/^\s*\{[\s\S]*"ChatSquash"|tavern_helper|registerThinkingStep|window\.top\.SillyTavern/i.test(content)) {
    return true;
  }
  // 跳过只写了“正文要用 <game></game> 标签包裹”或纯宏占位的格式片段，由本 APP 原生接管格式解析
  if (/正文要用\s*<game>|<summary><\/summary>|<comment><\/comment>|<options><option>/i.test(content)) {
    // 保留行动选项、小总结、猫猫留言的语义？不，在微信聊天场景中它们会污染单聊气泡，
    // 改为仅跳过纯占位；如果确实需要输出这些块，APP 仍会自动解析不泄露。
  }
  return false;
}

/**
 * 判断某条预设条目是否属于容易和微信原生聊天气泡冲突的附加输出块
 * （悄悄话 / 场记卡 / 背景剧情 / 行动选项）。导入时默认关闭，需要时可在预设条目列表中手动开启。
 */
export function isConflictingWechatFormatEntry(entry: {
  identifier?: string;
  name?: string;
  content?: string;
}): boolean {
  const probe = `${entry.identifier || ''} ${entry.name || ''} ${entry.content || ''}`;
  return /猫猫留言|悄悄话|<comment\b|小总结|场记卡|<summary\b|背景剧情|<background\b|行动选项|<options\b/i.test(
    probe
  );
}

export interface EnabledPresetExtraFeatures {
  allowComment: boolean;
  allowSummary: boolean;
  allowBackground: boolean;
  allowOptions: boolean;
}

/**
 * 根据当前模式预设（及生效的全局预设）里已启用的条目，决定是否允许显示悄悄话/场记卡/背景剧情/行动选项。
 * 只要对应条目被关闭或不存在，这些附加块就不会出现在聊天界面中。
 */
export function resolveEnabledExtraFeatures(
  apiConfig: ApiConfig | undefined,
  mode: PromptMode
): EnabledPresetExtraFeatures {
  const flags: EnabledPresetExtraFeatures = {
    allowComment: false,
    allowSummary: false,
    allowBackground: false,
    allowOptions: false,
  };
  if (!apiConfig) return flags;

  const blockLists: (PromptBlockItem[] | undefined)[] = [
    mode === 'novel' ? apiConfig.novelPreset?.promptBlocks : apiConfig.wechatPreset?.promptBlocks,
  ];
  const scope = apiConfig.globalPresetScope || 'none';
  if (scope === 'both' || scope === mode) {
    blockLists.push(apiConfig.globalPreset?.promptBlocks);
  }

  for (const list of blockLists) {
    if (!Array.isArray(list)) continue;
    for (const blk of list) {
      if (!blk.enabled || blk.kind !== 'custom') continue;
      const probe = `${blk.id || ''} ${blk.name || ''} ${blk.content || ''}`;
      if (/猫猫留言|悄悄话|<comment\b/i.test(probe)) flags.allowComment = true;
      if (/小总结|场记卡|<summary\b/i.test(probe)) flags.allowSummary = true;
      if (/背景剧情|<background\b/i.test(probe)) flags.allowBackground = true;
      if (/行动选项|<options\b/i.test(probe)) flags.allowOptions = true;
    }
  }
  return flags;
}

export function isCatNoteAllowed(
  label: string,
  allowed: EnabledPresetExtraFeatures
): boolean {
  if (label === '悄悄话') return allowed.allowComment;
  if (label === '场记卡') return allowed.allowSummary;
  if (label === '背景剧情') return allowed.allowBackground;
  return false;
}

/**
 * 判断一条历史消息文本是否“全都是残留标签”，剥离后为空时直接隐藏该条气泡，不再回退显示原始 XML。
 */
export function isPureLeakedMetaText(raw: string): boolean {
  if (!raw) return false;
  return new RegExp(`<(?:\\/?(?:${MEOW_META_TAG_NAMES})\\b[^>]*>|!--\\s*<\\/think>\\s*-->)`, 'i').test(raw);
}

/**
 * 从模型原始回复中结构化提取：
 * - thoughts: <think_nya> / <report_nya> / <thought> / <os>
 * - options: <options><option>...</option></options>（支持未闭合尾巴兜底）
 * - notes: <comment> 悄悄话 / 独立 <summary> 场记卡 / <background> 背景剧情
 * - body: 干净的正文（自动解包 <game> / <game_content> / <story_body>，不留任何标签残片）
 */
export function extractMeowssiahBlocks(raw: string): ExtractedMeowssiahResult {
  if (!raw) return { body: '', thoughts: [], options: [], notes: [] };

  const thoughts: string[] = [];
  const options: string[] = [];
  const notes: MeowssiahNote[] = [];

  let s = raw
    .replace(/<!--\s*<\/think>\s*-->/gi, '')
    .replace(/<<<\|catgodml\|[\s\S]*?>>>/gi, '')
    .replace(/<run_tool_replacement\s*\/?>/gi, '')
    .replace(/<\|sep\|>/gi, '\n')
    .replace(/<\|merge\|>/gi, '');

  // 1. 提取思考链标签（支持 ~ 尾缀如 <think_nya~>）
  const thoughtPairRe = new RegExp(
    `<(${MEOW_THOUGHT_TAGS})~?(?:\\s[^>]*)?>([\\s\\S]*?)<\\/\\1~?\\s*>`,
    'gi'
  );
  for (const m of s.matchAll(thoughtPairRe)) {
    const val = (m[2] || '').trim();
    if (val) thoughts.push(val);
  }
  s = s.replace(thoughtPairRe, '');

  // 2. 提取 <options><option>...</option></options>
  const pushOption = (text: string) => {
    const clean = text.replace(/<[^>]+>/g, '').trim();
    if (clean && !options.includes(clean)) {
      options.push(clean);
    }
  };
  s = s.replace(/<options\b[^>]*>([\s\S]*?)<\/options\s*>/gi, (_m, inner: string) => {
    const optMatches = [...inner.matchAll(/<option\b[^>]*>([\s\S]*?)<\/option\s*>/gi)];
    if (optMatches.length > 0) {
      optMatches.forEach(om => pushOption(om[1] || ''));
    } else {
      inner
        .split('\n')
        .map(line => line.replace(/^[-*•\d.]+\s*/, '').trim())
        .filter(Boolean)
        .forEach(pushOption);
    }
    return '';
  });
  // 处理未闭合 <options> 尾巴
  s = s.replace(/<options\b[^>]*>([\s\S]*)$/gi, (_m, inner: string) => {
    for (const om of inner.matchAll(/<option\b[^>]*>([\s\S]*?)(?:<\/option\s*>|$)/gi)) {
      pushOption(om[1] || '');
    }
    return '';
  });
  // 处理游离的 <option>...</option>
  s = s.replace(/<option\b[^>]*>([\s\S]*?)<\/option\s*>/gi, (_m, inner: string) => {
    pushOption(inner || '');
    return '';
  });

  // 3. 提取 <comment> 悄悄话
  s = s.replace(/<comment\b[^>]*>([\s\S]*?)<\/comment\s*>/gi, (_m, inner: string) => {
    const clean = (inner || '').trim();
    if (clean) notes.push({ label: '悄悄话', content: clean });
    return '';
  });
  s = s.replace(/<comment\b[^>]*>([\s\S]*)$/gi, (_m, inner: string) => {
    const clean = (inner || '').trim();
    if (clean) notes.push({ label: '悄悄话', content: clean });
    return '';
  });

  // 4. 提取 <background> 背景剧情
  s = s.replace(/<background\b[^>]*>([\s\S]*?)<\/background\s*>/gi, (_m, inner: string) => {
    const clean = (inner || '').trim();
    if (clean) notes.push({ label: '背景剧情', content: clean });
    return '';
  });
  s = s.replace(/<background\b[^>]*>([\s\S]*)$/gi, (_m, inner: string) => {
    const clean = (inner || '').trim();
    if (clean) notes.push({ label: '背景剧情', content: clean });
    return '';
  });

  // 5. 提取独立 <summary> 高密度场记卡（避开 <details><summary>...</summary>）
  s = s.replace(/(?<!<details\b[^>]*>\s*)<summary\b[^>]*>([\s\S]*?)<\/summary\s*>/gi, (_m, inner: string) => {
    const clean = (inner || '').trim();
    if (clean && clean.length >= 12) notes.push({ label: '场记卡', content: clean });
    return '';
  });
  s = s.replace(/(?<!<details\b[^>]*>\s*)<summary\b[^>]*>([\s\S]*)$/gi, (_m, inner: string) => {
    const clean = (inner || '').trim();
    if (clean && clean.length >= 12) notes.push({ label: '场记卡', content: clean });
    return '';
  });

  // 6. 解包 <game> / <game_content> / <story_body>（保留内部正文）
  s = s.replace(/<\/?(?:game|game_content|story_body)\b[^>]*>/gi, '');

  // 7. 清理任何未闭合或孤立的残留开闭标签
  s = s
    .replace(new RegExp(`<(${MEOW_THOUGHT_TAGS})~?(?:\\s[^>]*)?>[\\s\\S]*$`, 'gi'), '')
    .replace(new RegExp(`<\\/?(?:${MEOW_THOUGHT_TAGS})~?(?:\\s[^>]*)?>`, 'gi'), '')
    .replace(/<\/?(?:comment|background|options|option|summary)\b[^>]*>/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return {
    body: s,
    thoughts,
    options: options.slice(0, 6),
    notes,
  };
}

export interface ImportedStPresetResult {
  isMeowssiahLike: boolean;
  temperature?: number;
  topP?: number;
  topK?: number;
  repetitionPenalty?: number;
  frequencyPenalty?: number;
  presencePenalty?: number;
  maxTokens?: number;
  maxContextTokens?: number;
  systemPromptOverride?: string;
  enableJailbreak?: boolean;
  jailbreakContent?: string;
  promptBlocks?: PromptBlockItem[];
  safeRegexScripts?: RegexScriptItem[];
  skippedRegexCount: number;
  skippedPromptCount: number;
  importedBlockCount: number;
}

/**
 * 解析 SillyTavern / 小猫之神 (Meowssiah) 预设 JSON：
 * - 优先按 prompt_order (100001) 读取启用条目与顺序
 * - 自动过滤 SPresetSettings JS 脚本、教程文档、CatGodML 占位及纯分隔头
 * - 自动清理 {{// ...}}、{{trim}}、<<<|catgodml|...>>> 等宏
 * - 自动屏蔽会破坏气泡排版的 HTML/iframe 正则脚本
 */
export function parseSillyTavernPresetJson(json: Record<string, unknown>): ImportedStPresetResult {
  const result: ImportedStPresetResult = {
    isMeowssiahLike: false,
    skippedRegexCount: 0,
    skippedPromptCount: 0,
    importedBlockCount: 0,
  };

  if (typeof json.temperature === 'number') result.temperature = json.temperature;
  if (typeof json.top_p === 'number') result.topP = json.top_p;
  if (typeof json.top_k === 'number') result.topK = json.top_k;
  if (typeof json.repetition_penalty === 'number') result.repetitionPenalty = json.repetition_penalty;
  if (typeof json.frequency_penalty === 'number') result.frequencyPenalty = json.frequency_penalty;
  if (typeof json.presence_penalty === 'number') result.presencePenalty = json.presence_penalty;
  if (typeof json.openai_max_tokens === 'number') {
    result.maxTokens = Math.min(1000000, Math.max(100, json.openai_max_tokens));
  }
  if (typeof json.openai_max_context === 'number') {
    result.maxContextTokens = Math.min(1000000, Math.max(1024, json.openai_max_context));
  }

  const rawPrompts = Array.isArray(json.prompts)
    ? (json.prompts as Array<{
        identifier?: string;
        name?: string;
        role?: string;
        content?: string;
        enabled?: boolean;
        marker?: boolean;
      }>)
    : [];

  const ext = (json.extensions && typeof json.extensions === 'object' ? json.extensions : {}) as Record<string, unknown>;
  const hasCatGod =
    Boolean(ext.SPreset) ||
    rawPrompts.some(p => /catgodml|SPresetSettings|think_nya/i.test(`${p.identifier || ''} ${p.content || ''}`));
  result.isMeowssiahLike = hasCatGod;

  // 若是未眠原生导出，直接沿用 prompt_order_wechat_rp
  if (Array.isArray(json.prompt_order_wechat_rp)) {
    result.promptBlocks = json.prompt_order_wechat_rp as PromptBlockItem[];
    result.importedBlockCount = result.promptBlocks.length;
  }

  if (rawPrompts.length > 0) {
    const promptMap = new Map<string, (typeof rawPrompts)[number]>();
    for (const p of rawPrompts) {
      if (p.identifier) promptMap.set(p.identifier, p);
    }

    const rawOrders = Array.isArray(json.prompt_order)
      ? (json.prompt_order as Array<{ character_id?: number; order?: Array<{ identifier?: string; enabled?: boolean }> }>)
      : [];
    const primaryOrder =
      rawOrders.find(o => o.character_id === 100001)?.order ||
      rawOrders[rawOrders.length - 1]?.order ||
      [];

    // 整理主提示词与破限（若是 Meowssiah，跳过其免责声明/召唤术，不覆盖用户本机微信规则）
    if (!hasCatGod) {
      const mainItem = promptMap.get('main');
      if (mainItem?.content?.trim()) {
        result.systemPromptOverride = stripCatGodMacros(mainItem.content);
      }
      const jbItem = promptMap.get('jailbreak') || promptMap.get('nsfw');
      if (jbItem?.content?.trim()) {
        result.enableJailbreak = jbItem.enabled !== false;
        result.jailbreakContent = stripCatGodMacros(jbItem.content);
      }
    }

    if (!result.promptBlocks) {
      const orderedItems: Array<{ p: (typeof rawPrompts)[number]; enabled: boolean }> = [];
      if (primaryOrder.length > 0) {
        for (const o of primaryOrder) {
          if (!o.identifier) continue;
          const p = promptMap.get(o.identifier);
          if (!p) continue;
          orderedItems.push({ p, enabled: o.enabled !== false });
        }
      } else {
        for (const p of rawPrompts) {
          orderedItems.push({ p, enabled: p.enabled !== false });
        }
      }

      const addedBlocks: PromptBlockItem[] = [];
      const seenIds = new Set<string>();
      orderedItems.forEach(({ p, enabled }, i) => {
        const id = (p.identifier || `custom_imp_${Date.now()}_${i}`).trim();
        if (seenIds.has(id)) return;
        seenIds.add(id);

        if (!hasCatGod && (id === 'main' || id === 'jailbreak' || id === 'nsfw')) {
          return;
        }
        if (hasCatGod && id === 'main') {
          result.skippedPromptCount++;
          return;
        }
        if (shouldSkipMeowssiahPromptEntry(p)) {
          if (!p.marker && p.content?.trim()) result.skippedPromptCount++;
          return;
        }
        const cleaned = stripCatGodMacros(p.content || '');
        if (!cleaned) {
          result.skippedPromptCount++;
          return;
        }
        const defaultEnabled = isConflictingWechatFormatEntry(p) ? false : enabled;
        addedBlocks.push({
          id,
          name: (p.name || `导入片段 ${addedBlocks.length + 1}`).trim(),
          role: (p.role === 'user' || p.role === 'assistant' ? p.role : 'system') as 'system' | 'user' | 'assistant',
          enabled: defaultEnabled,
          kind: 'custom',
          content: cleaned,
        });
      });

      result.promptBlocks = addedBlocks;
      result.importedBlockCount = addedBlocks.length;
    }
  }

  // 安全筛选 SillyTavern 正则脚本（兼容 extensions.regex_scripts 与 SPreset.RegexBinding.regexes）
  const rawRegexes: Array<{
    id?: string;
    scriptName?: string;
    name?: string;
    findRegex?: string;
    replaceString?: string;
    disabled?: boolean;
    enabled?: boolean;
    placement?: number[] | string;
  }> = [];

  if (Array.isArray(ext.regex_scripts)) {
    rawRegexes.push(...(ext.regex_scripts as typeof rawRegexes));
  } else if (
    ext.SPreset &&
    typeof ext.SPreset === 'object' &&
    (ext.SPreset as { RegexBinding?: { regexes?: unknown[] } }).RegexBinding?.regexes &&
    Array.isArray((ext.SPreset as { RegexBinding?: { regexes?: unknown[] } }).RegexBinding?.regexes)
  ) {
    rawRegexes.push(...((ext.SPreset as { RegexBinding: { regexes: typeof rawRegexes } }).RegexBinding.regexes));
  }

  if (rawRegexes.length > 0) {
    const safeList: RegexScriptItem[] = [];
    for (let i = 0; i < rawRegexes.length; i++) {
      const r = rawRegexes[i];
      if (!r?.findRegex?.trim()) continue;
      if (!isSafeRegexScriptForChat(r)) {
        result.skippedRegexCount++;
        continue;
      }
      const pList = Array.isArray(r.placement) ? r.placement : [];
      const mappedPlacement: RegexScriptItem['placement'] =
        pList.includes(1) && !pList.includes(2) ? 'user_input' : 'ai_output';
      safeList.push({
        id: r.id || `rx_imp_${Date.now()}_${i}`,
        name: r.scriptName || r.name || `导入正则 ${safeList.length + 1}`,
        findRegex: r.findRegex,
        replaceString: r.replaceString ?? '',
        enabled: r.disabled === true ? false : r.enabled !== false,
        placement: mappedPlacement,
      });
    }
    result.safeRegexScripts = safeList;
  }

  return result;
}
