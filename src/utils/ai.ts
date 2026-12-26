import {
  AppState,
  ApiConfig,
  ApiProviderType,
  ModeSamplingPreset,
  PromptMode,
  WorldBookEntry,
  CharacterCard,
  WorkbenchItem,
  GroupChat,
  Message,
  MomentPost,
  MomentComment,
  PromptBlockItem,
  RegexScriptItem,
  MemoryEntry,
} from '../types';
import { selectBrainMemoriesForPrompt } from './memory';
import { buildCoWriteDigestForCharacter, shouldInjectCoWriteContext } from './coWriteStorage';
import { buildWorkbenchPromptInjection } from './workbench';
import { addLog } from './logger';
import { MEME_STICKERS } from './memes';
import {
  extractMeowssiahBlocks,
  isCatNoteAllowed,
  isSafeRegexScriptForChat,
  MeowssiahNote,
  resolveEnabledExtraFeatures,
  shouldSkipMeowssiahPromptEntry,
  stripCatGodMacros,
} from './meowssiah';
import {
  DEFAULT_WORLD_BOOK_ID,
  loadDecodedImageElement,
  recordModelCallStat,
  renderImageToCanvasSafely,
} from './storage';
import {
  DEFAULT_WECHAT_CORE_RULES,
  DEFAULT_NOVEL_CORE_RULES,
  DEFAULT_MINIMAX_VOICE_RULE,
  DEFAULT_WECHAT_PROMPT_BLOCKS,
  DEFAULT_NOVEL_PROMPT_BLOCKS,
} from './stDefaults';
import {
  isNaiConfigured,
  naiSupportsNaturalLanguage,
  buildNaiLocalTagsPrompt,
  buildNaiPromptWriterInstruction,
} from './nai';
import {
  FetchedImageModel,
  parseRemoteModelParamSchema,
  collectConfiguredImageCustomParams,
} from './imageModels';

export function resolveRawGlobalPreset(apiConfig: ApiConfig): ModeSamplingPreset {
  const merged: ModeSamplingPreset = {
    temperature: 0.85,
    topP: 0.92,
    topK: 0,
    repetitionPenalty: 1.05,
    frequencyPenalty: 0.05,
    presencePenalty: 0.05,
    maxTokens: 2048,
    maxContextTokens: 32768,
    worldBookScanDepth: 6,
    systemPromptOverride: '',
    enableAuthorNote: false,
    authorNote: '',
    authorNoteDepth: 2,
    enableJailbreak: true,
    activeJailbreakPresetId: 'jb_roleplay',
    stripThoughtTags: true,
    promptBlocks: [],
    ...(apiConfig.globalPreset || {}),
  };
  if (!Array.isArray(merged.promptBlocks)) {
    merged.promptBlocks = [];
  }
  return merged;
}

export function resolvePresetJailbreakText(preset: ModeSamplingPreset, apiConfig: ApiConfig): string {
  if (typeof preset.jailbreakContent === 'string') {
    return preset.jailbreakContent.trim();
  }
  const matched = (apiConfig.jailbreakPresets || []).find(p => p.id === preset.activeJailbreakPresetId);
  return (matched?.content ?? apiConfig.jailbreakPrompt ?? '').trim();
}

export function isGlobalPresetActiveForMode(apiConfig: ApiConfig, mode: PromptMode): boolean {
  const scope = apiConfig.globalPresetScope || 'none';
  return scope === 'both' || scope === mode;
}

export function resolveModePreset(apiConfig: ApiConfig, mode: PromptMode = 'wechat'): ModeSamplingPreset {
  const fallbackWechat: ModeSamplingPreset = {
    temperature: apiConfig.temperature ?? 0.75,
    topP: apiConfig.topP ?? 0.9,
    topK: apiConfig.topK ?? 0,
    repetitionPenalty: apiConfig.repetitionPenalty ?? 1.0,
    frequencyPenalty: apiConfig.frequencyPenalty ?? 0,
    presencePenalty: apiConfig.presencePenalty ?? 0,
    maxTokens: apiConfig.maxTokens ?? 2048,
    maxContextTokens: apiConfig.maxContextTokens ?? 32768,
    worldBookScanDepth: apiConfig.worldBookScanDepth ?? 6,
    systemPromptOverride: apiConfig.systemPromptOverride?.trim()
      ? apiConfig.systemPromptOverride
      : DEFAULT_WECHAT_CORE_RULES,
    enableAuthorNote: apiConfig.enableAuthorNote ?? true,
    authorNote: apiConfig.authorNote ?? '',
    authorNoteDepth: apiConfig.authorNoteDepth ?? 2,
    enableJailbreak: apiConfig.enableJailbreak ?? true,
    activeJailbreakPresetId: apiConfig.activeJailbreakPresetId ?? 'jb_wechat',
    stripThoughtTags: apiConfig.stripThoughtTags ?? true,
    promptBlocks: DEFAULT_WECHAT_PROMPT_BLOCKS.map(b => ({ ...b })),
  };

  let baseResolved: ModeSamplingPreset;
  if (mode === 'novel') {
    const mergedNovel: ModeSamplingPreset = {
      temperature: 0.9,
      topP: 0.94,
      topK: 0,
      repetitionPenalty: 1.05,
      frequencyPenalty: 0.05,
      presencePenalty: 0.05,
      maxTokens: 2600,
      maxContextTokens: 65536,
      worldBookScanDepth: 8,
      systemPromptOverride: DEFAULT_NOVEL_CORE_RULES,
      enableAuthorNote: true,
      authorNote: '',
      authorNoteDepth: 2,
      enableJailbreak: true,
      activeJailbreakPresetId: 'jb_novel',
      stripThoughtTags: true,
      promptBlocks: DEFAULT_NOVEL_PROMPT_BLOCKS.map(b => ({ ...b })),
      ...(apiConfig.novelPreset || {}),
    };
    if (!mergedNovel.systemPromptOverride?.trim()) {
      mergedNovel.systemPromptOverride = DEFAULT_NOVEL_CORE_RULES;
    }
    if (!Array.isArray(mergedNovel.promptBlocks) || mergedNovel.promptBlocks.length === 0) {
      mergedNovel.promptBlocks = DEFAULT_NOVEL_PROMPT_BLOCKS.map(b => ({ ...b }));
    }
    baseResolved = mergedNovel;
  } else {
    const mergedWechat: ModeSamplingPreset = {
      ...fallbackWechat,
      ...(apiConfig.wechatPreset || {}),
    };
    if (!mergedWechat.systemPromptOverride?.trim()) {
      mergedWechat.systemPromptOverride = DEFAULT_WECHAT_CORE_RULES;
    }
    if (!Array.isArray(mergedWechat.promptBlocks) || mergedWechat.promptBlocks.length === 0) {
      mergedWechat.promptBlocks = DEFAULT_WECHAT_PROMPT_BLOCKS.map(b => ({ ...b }));
    }
    baseResolved = mergedWechat;
  }

  if (!isGlobalPresetActiveForMode(apiConfig, mode)) {
    return baseResolved;
  }

  const globalPreset = resolveRawGlobalPreset(apiConfig);
  const combinedSystemPrompt = [
    baseResolved.systemPromptOverride?.trim() || '',
    globalPreset.systemPromptOverride?.trim()
      ? `【全局预设规则】\n${globalPreset.systemPromptOverride.trim()}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const combinedAuthorNote = [
    baseResolved.enableAuthorNote !== false ? baseResolved.authorNote?.trim() : '',
    globalPreset.enableAuthorNote && globalPreset.authorNote?.trim()
      ? globalPreset.authorNote.trim()
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const extraGlobalBlocks = (globalPreset.promptBlocks || []).filter(
    b => b.enabled && b.kind === 'custom' && b.content?.trim()
  );
  const mergedBlocks = [...(baseResolved.promptBlocks || [])];
  if (extraGlobalBlocks.length > 0) {
    const chatHistoryIdx = mergedBlocks.findIndex(b => b.kind === 'chat_history');
    if (chatHistoryIdx >= 0) {
      mergedBlocks.splice(chatHistoryIdx, 0, ...extraGlobalBlocks);
    } else {
      mergedBlocks.push(...extraGlobalBlocks);
    }
  }

  return {
    ...baseResolved,
    maxContextTokens: Math.max(
      baseResolved.maxContextTokens || 32768,
      globalPreset.maxContextTokens || 0
    ),
    worldBookScanDepth: Math.max(
      baseResolved.worldBookScanDepth || 6,
      globalPreset.worldBookScanDepth || 0
    ),
    systemPromptOverride: combinedSystemPrompt || baseResolved.systemPromptOverride,
    enableAuthorNote: Boolean(combinedAuthorNote) || baseResolved.enableAuthorNote,
    authorNote: combinedAuthorNote || baseResolved.authorNote,
    promptBlocks: mergedBlocks,
  };
}

export function getTimePeriodLabel(hour: number): string {
  if (hour >= 0 && hour < 5) return '凌晨';
  if (hour >= 5 && hour < 8) return '清晨';
  if (hour >= 8 && hour < 11) return '上午';
  if (hour >= 11 && hour < 13) return '中午';
  if (hour >= 13 && hour < 17) return '下午';
  if (hour >= 17 && hour < 19) return '傍晚';
  if (hour >= 19 && hour < 23) return '晚上';
  return '深夜';
}

export function getRealTimeContextString(lastMessageTimestamp?: number): string {
  const now = new Date();
  const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const period = getTimePeriodLabel(now.getHours());
  let gapStr = '';
  if (lastMessageTimestamp && lastMessageTimestamp > 0) {
    const prevDate = new Date(lastMessageTimestamp);
    const pH = String(prevDate.getHours()).padStart(2, '0');
    const pM = String(prevDate.getMinutes()).padStart(2, '0');
    const pMonth = String(prevDate.getMonth() + 1).padStart(2, '0');
    const pDay = String(prevDate.getDate()).padStart(2, '0');
    const sameDay =
      prevDate.getFullYear() === now.getFullYear() &&
      prevDate.getMonth() === now.getMonth() &&
      prevDate.getDate() === now.getDate();
    const prevLabel = sameDay ? `今天 ${pH}:${pM}` : `${pMonth}月${pDay}日 ${pH}:${pM}`;
    const diffMin = Math.max(0, Math.round((now.getTime() - lastMessageTimestamp) / 60000));
    if (diffMin >= 60 * 24) {
      const days = Math.floor(diffMin / (60 * 24));
      const remH = Math.floor((diffMin % (60 * 24)) / 60);
      gapStr = `（上一条消息是在 ${prevLabel}，距今已过去约 ${days} 天${remH > 0 ? ` ${remH} 小时` : ''}）`;
    } else if (diffMin >= 60) {
      const hrs = Math.floor(diffMin / 60);
      const mins = diffMin % 60;
      gapStr = `（上一条消息是在 ${prevLabel}，距今已过去约 ${hrs} 小时${mins > 0 ? ` ${mins} 分钟` : ''}）`;
    } else if (diffMin >= 5) {
      gapStr = `（上一条消息是在 ${prevLabel}，距今约 ${diffMin} 分钟）`;
    } else {
      gapStr = `（刚刚还在聊）`;
    }
  }
  return `${y}年${m}月${d}日 ${weekdays[now.getDay()]} ${hh}:${mm}（${period}）${gapStr}`;
}

export type ChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | ChatContentPart[];
}

/**
 * 参照 SillyTavern：按 API 类型智能补全并规范化 Endpoint
 */
export function normalizeApiUrl(rawUrl: string, apiType: ApiProviderType = 'openai'): string {
  let url = rawUrl.trim();
  if (!url) return '';
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    url = 'https://' + url;
  }
  url = url.replace(/\/+$/, '');
  // 去掉用户误粘贴的 /models 后缀或多余的 #
  url = url.replace(/#.*$/, '').replace(/\/(v\d+(?:beta|alpha)?\/)?models$/i, (m, v) => (v ? `/${v.replace(/\/$/, '')}` : ''));

  const hasVersionOrCompatSuffix = (u: string) =>
    /\/(?:v\d+(?:beta|alpha)?(?:\/openai)?|openai|compatible-mode\/v\d+)$/i.test(u);

  if (apiType === 'claude') {
    if (url.endsWith('/messages')) return url;
    url = url.replace(/\/chat\/completions$/i, '');
    if (hasVersionOrCompatSuffix(url)) return `${url}/messages`;
    return `${url}/v1/messages`;
  }

  if (apiType === 'gemini') {
    if (url.includes('/chat/completions') || url.includes(':generateContent')) return url;
    if (url.includes('generativelanguage.googleapis.com') && !/\/openai$/i.test(url)) {
      return url;
    }
    if (hasVersionOrCompatSuffix(url)) return `${url}/chat/completions`;
    return `${url}/v1/chat/completions`;
  }

  if (apiType === 'ollama') {
    if (url.endsWith('/api/chat') || url.endsWith('/chat/completions')) return url;
    if (hasVersionOrCompatSuffix(url)) return `${url}/chat/completions`;
    return `${url}/v1/chat/completions`;
  }

  if (url.includes('/chat/completions')) return url;
  url = url.replace(/\/messages$/i, '');
  if (hasVersionOrCompatSuffix(url)) {
    return `${url}/chat/completions`;
  }
  return `${url}/v1/chat/completions`;
}

/**
 * 统一生成 API 模型列表缓存键（按 apiType + 规范化 endpoint）
 */
export function getApiModelCacheKey(rawUrl: string, apiType: ApiProviderType = 'openai'): string {
  const norm = normalizeApiUrl(rawUrl || '', apiType);
  if (!norm) return '';
  return `${apiType}::${norm.toLowerCase()}`;
}

/**
 * 读取指定 API 连接已缓存的模型列表（优先查 cachedModelsByEndpoint，其次查 matching connectionProfile）
 */
export function getCachedModelsForApi(
  apiConfig: Pick<ApiConfig, 'cachedModelsByEndpoint' | 'connectionProfiles'>,
  endpoint: string,
  apiType: ApiProviderType = 'openai'
): string[] {
  const key = getApiModelCacheKey(endpoint, apiType);
  if (!key) return [];
  const byEndpoint = apiConfig.cachedModelsByEndpoint?.[key];
  if (Array.isArray(byEndpoint) && byEndpoint.length > 0) {
    return byEndpoint;
  }
  const profiles = Array.isArray(apiConfig.connectionProfiles) ? apiConfig.connectionProfiles : [];
  const matched = profiles.find(
    p => getApiModelCacheKey(p.chatEndpoint, p.apiType || 'openai') === key && Array.isArray(p.cachedModels) && p.cachedModels.length > 0
  );
  return matched?.cachedModels ? [...matched.cachedModels] : [];
}

/**
 * 将拉取到的模型列表持久化写入 cachedModelsByEndpoint 和匹配的 connectionProfiles
 */
export function withCachedModels<T extends ApiConfig>(
  apiConfig: T,
  endpoint: string,
  apiType: ApiProviderType = 'openai',
  models: string[]
): T {
  const key = getApiModelCacheKey(endpoint, apiType);
  if (!key) return apiConfig;
  const cleaned = Array.from(new Set(models.map(m => String(m || '').trim()).filter(Boolean)));
  const nextMap: Record<string, string[]> = {
    ...(apiConfig.cachedModelsByEndpoint || {}),
    [key]: cleaned,
  };
  const nextProfiles = Array.isArray(apiConfig.connectionProfiles)
    ? apiConfig.connectionProfiles.map(p =>
        getApiModelCacheKey(p.chatEndpoint, p.apiType || 'openai') === key
          ? { ...p, cachedModels: cleaned }
          : p
      )
    : apiConfig.connectionProfiles;
  return {
    ...apiConfig,
    cachedModelsByEndpoint: nextMap,
    connectionProfiles: nextProfiles,
  };
}

/**
 * 推导拉取可用模型列表 (/v1/models) 的接口地址
 */
export function deriveModelsUrl(rawUrl: string, apiType: ApiProviderType = 'openai'): string {
  let url = rawUrl.trim();
  if (!url) return '';
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    url = 'https://' + url;
  }
  url = url.replace(/#.*$/, '').replace(/\/+$/, '');
  url = url
    .replace(/\/chat\/completions$/i, '')
    .replace(/\/messages$/i, '')
    .replace(/\/api\/chat$/i, '')
    .replace(/\/models$/i, '');

  if (apiType === 'gemini' && url.includes('generativelanguage.googleapis.com') && !/\/openai$/i.test(url)) {
    return 'https://generativelanguage.googleapis.com/v1beta/models';
  }
  if (apiType === 'ollama' && !/\/v\d+$/i.test(url)) {
    return `${url}/api/tags`;
  }
  if (/\/(?:v\d+(?:beta|alpha)?(?:\/openai)?|openai|compatible-mode\/v\d+)$/i.test(url)) {
    return `${url}/models`;
  }
  return `${url}/v1/models`;
}

/**
 * 一键拉取模型列表（参照 SillyTavern Connect / Fetch Models）
 */
export async function fetchAvailableModels(
  endpoint: string,
  apiKey: string,
  apiType: ApiProviderType = 'openai'
): Promise<{ success: boolean; models: string[]; error?: string }> {
  const modelsUrl = deriveModelsUrl(endpoint, apiType);
  if (!modelsUrl) {
    return { success: false, models: [], error: '请先填写接口地址 (Base URL)' };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    const headers: Record<string, string> = {};
    let finalUrl = modelsUrl;

    if (apiType === 'claude') {
      if (apiKey) headers['x-api-key'] = apiKey.trim();
      headers['anthropic-version'] = '2023-06-01';
    } else if (apiType === 'gemini' && modelsUrl.includes('generativelanguage.googleapis.com')) {
      if (apiKey) finalUrl = `${modelsUrl}?key=${encodeURIComponent(apiKey.trim())}`;
    } else if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey.trim()}`;
    }

    let res = await fetch(finalUrl, { method: 'GET', headers, signal: controller.signal });

    // 部分公益站/中转路径不带 /v1 或多带了一层 /v1，404 时自动尝试备选路径一次
    if (res.status === 404 && !(apiType === 'gemini' && finalUrl.includes('generativelanguage.googleapis.com'))) {
      const altUrl = finalUrl.includes('/v1/models')
        ? finalUrl.replace(/\/v1\/models$/i, '/models')
        : finalUrl.replace(/\/models$/i, '/v1/models');
      if (altUrl !== finalUrl) {
        const altRes = await fetch(altUrl, { method: 'GET', headers, signal: controller.signal }).catch(() => null);
        if (altRes && altRes.ok) {
          res = altRes;
          finalUrl = altUrl;
        }
      }
    }
    clearTimeout(timeoutId);

    if (!res.ok) {
      const txt = await res.text();
      const err = `HTTP ${res.status}: ${txt.slice(0, 140)}`;
      addLog('error', 'Models', '拉取模型列表失败', err);
      return { success: false, models: [], error: err };
    }

    const data = await res.json();
    let models: string[] = [];

    if (Array.isArray(data.data)) {
      models = data.data.map((m: { id?: string }) => m.id).filter(Boolean) as string[];
    } else if (Array.isArray(data.models)) {
      models = data.models
        .map((m: { name?: string; id?: string; model?: string }) => (m.id || m.model || m.name || '').replace(/^models\//, ''))
        .filter(Boolean);
    }

    models.sort((a, b) => a.localeCompare(b));
    if (models.length === 0) {
      addLog('warn', 'Models', '模型列表为空', finalUrl);
      return { success: false, models: [], error: '连接成功，但接口未返回模型列表，请手动填写模型名' };
    }
    addLog('info', 'Models', `成功拉取 ${models.length} 个模型`, models.slice(0, 15).join(', '));
    return { success: true, models };
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    const msg = err instanceof Error ? err.message : String(err);
    addLog('error', 'Models', '拉取模型异常', msg);
    return { success: false, models: [], error: `拉取失败: ${msg}` };
  }
}

function matchKeyword(text: string, keyword: string, caseSensitive?: boolean, wholeWord?: boolean): boolean {
  const kw = keyword.trim();
  if (!kw) return false;

  if (kw.startsWith('/') && kw.lastIndexOf('/') > 0) {
    const lastSlash = kw.lastIndexOf('/');
    const pattern = kw.slice(1, lastSlash);
    const flags = kw.slice(lastSlash + 1) || (caseSensitive ? '' : 'i');
    try {
      const regex = new RegExp(pattern, flags);
      return regex.test(text);
    } catch {
      // fall through
    }
  }

  const target = caseSensitive ? text : text.toLowerCase();
  const needle = caseSensitive ? kw : kw.toLowerCase();

  if (wholeWord && /^[a-zA-Z0-9_]+$/.test(needle)) {
    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, caseSensitive ? '' : 'i');
    return regex.test(text);
  }
  return target.includes(needle);
}

/**
 * SillyTavern 正则替换引擎 (Regex Scripts)
 */
export function applyRegexScripts(
  text: string,
  scripts: RegexScriptItem[] | undefined,
  placement: RegexScriptItem['placement']
): string {
  if (!text || !Array.isArray(scripts) || scripts.length === 0) return text;
  let result = text;
  for (const s of scripts) {
    if (!s.enabled || s.placement !== placement || !s.findRegex.trim()) continue;
    if (!isSafeRegexScriptForChat(s)) continue;
    try {
      const raw = s.findRegex.trim();
      let regex: RegExp;
      if (raw.startsWith('/') && raw.lastIndexOf('/') > 0) {
        const lastSlash = raw.lastIndexOf('/');
        regex = new RegExp(raw.slice(1, lastSlash), raw.slice(lastSlash + 1) || 'g');
      } else {
        regex = new RegExp(raw, 'g');
      }
      result = result.replace(regex, s.replaceString ?? '');
    } catch {
      // ignore invalid user regex
    }
  }
  return result;
}

export interface MacroContextExtras {
  description?: string;
  personality?: string;
  scenario?: string;
  persona?: string;
  lastMessage?: string;
  roleplayStyleRule?: string;
  memeKeywords?: string;
  skipTimeMacros?: boolean;
}

/**
 * SillyTavern 宏变量替换 ({{char}}, {{user}}, {{time}}, {{date}}, {{weekday}}, {{description}}, {{personality}}, {{scenario}}, {{persona}}, {{lastMessage}}, {{random:...}}, {{roll:...}})
 */
export function applySillyTavernMacros(
  text: string,
  charName: string = 'TA',
  userName: string = '我',
  extra?: MacroContextExtras
): string {
  if (!text) return '';
  const now = new Date();
  const timeStr = extra?.skipTimeMacros
    ? '剧情时间'
    : now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  const dateStr = extra?.skipTimeMacros
    ? '剧情日期'
    : now.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
  const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  const weekdayStr = extra?.skipTimeMacros ? '剧情日' : weekdays[now.getDay()];

  let out = text
    .replace(/\{\{\s*char\s*\}\}|<bot>/gi, charName || 'TA')
    .replace(/\{\{\s*user\s*\}\}|<user>/gi, userName || '我')
    .replace(/\{\{\s*time\s*\}\}/gi, timeStr)
    .replace(/\{\{\s*date\s*\}\}/gi, dateStr)
    .replace(/\{\{\s*weekday\s*\}\}/gi, weekdayStr)
    .replace(/\{\{\s*description\s*\}\}/gi, extra?.description || '')
    .replace(/\{\{\s*personality\s*\}\}/gi, extra?.personality || '')
    .replace(/\{\{\s*scenario\s*\}\}/gi, extra?.scenario || '')
    .replace(/\{\{\s*persona\s*\}\}/gi, extra?.persona || '')
    .replace(/\{\{\s*lastMessage\s*\}\}/gi, extra?.lastMessage || '')
    .replace(/\{\{\s*roleplayStyleRule\s*\}\}/gi, extra?.roleplayStyleRule || '')
    .replace(/\{\{\s*memeKeywords\s*\}\}/gi, extra?.memeKeywords || '');

  out = out.replace(/\{\{\s*random\s*:\s*([^}]+)\}\}/gi, (_m, listStr: string) => {
    const opts = listStr
      .split(/[,，|]/)
      .map(s => s.trim())
      .filter(Boolean);
    return opts.length > 0 ? opts[Math.floor(Math.random() * opts.length)] : '';
  });

  out = out.replace(/\{\{\s*roll\s*:\s*(?:(\d+)?d)?(\d+)\s*\}\}/gi, (_m, countRaw?: string, sidesRaw?: string) => {
    const count = Math.min(20, Math.max(1, parseInt(countRaw || '1', 10) || 1));
    const sides = Math.min(10000, Math.max(2, parseInt(sidesRaw || '6', 10) || 6));
    let total = 0;
    for (let i = 0; i < count; i++) {
      total += 1 + Math.floor(Math.random() * sides);
    }
    return String(total);
  });

  out = out
    .replace(/\{\{\/\/[\s\S]*?\}\}/g, '')
    .replace(/\{\{\s*trim\s*\}\}/gi, '')
    .replace(/<<<\|catgodml\|[\s\S]*?>>>/gi, '')
    .replace(/<run_tool_replacement\s*\/?>/gi, '')
    .replace(/<\|sep\|>/gi, '\n')
    .replace(/<\|merge\|>/gi, '')
    .replace(/<!--\s*<\/think>\s*-->/gi, '');

  return out;
}

/**
 * 估算 Prompt Token 消耗
 */
export function estimateTokenCount(text: string): number {
  if (!text) return 0;
  const cjkChars = (text.match(/[\u4e00-\u9fff\u3040-\u30ff]/g) || []).length;
  const nonCjk = text.replace(/[\u4e00-\u9fff\u3040-\u30ff]/g, ' ').trim();
  const wordCount = nonCjk ? nonCjk.split(/\s+/).length : 0;
  return Math.ceil(cjkChars * 1.45 + wordCount * 1.35);
}

// 轻量运行时追踪 Sticky / Cooldown 轮次
const worldBookRuntimeState = new Map<string, { lastActivatedTurn: number }>();

/**
 * 参照 SillyTavern World Info：支持常驻、多位置、独立扫描深度、Sticky/Cooldown/Delay、递归互相触发
 */
export function getActiveWorldBookEntries(
  worldBook: WorldBookEntry[],
  scanText: string,
  characterId?: string,
  ignoreProbability: boolean = false,
  chatMode?: PromptMode,
  options?: {
    charMessageTurns?: number;
    recentMessageTexts?: string[];
    defaultScanDepth?: number;
    activeGlobalBookId?: string;
  }
): WorldBookEntry[] {
  const currentTurn = options?.charMessageTurns ?? 0;
  const targetGlobalBookId = options?.activeGlobalBookId;

  const isEntryEligibleByScope = (entry: WorldBookEntry) => {
    if (entry.enabled === false) return false;
    const isGlobalEntry = !entry.characterId || entry.characterId === 'global';
    if (!isGlobalEntry && characterId && entry.characterId !== characterId) {
      return false;
    }
    if (isGlobalEntry && targetGlobalBookId) {
      const entryBook = entry.bookId || DEFAULT_WORLD_BOOK_ID;
      if (entryBook !== targetGlobalBookId) {
        return false;
      }
    }
    if (chatMode && entry.modeScope && entry.modeScope !== 'all' && entry.modeScope !== chatMode) {
      return false;
    }
    if (typeof entry.delay === 'number' && entry.delay > 0 && currentTurn < entry.delay) {
      return false;
    }
    const prob = entry.probability ?? 100;
    if (!ignoreProbability && prob < 100 && Math.random() * 100 >= prob) {
      return false;
    }
    return true;
  };

  const matchEntryAgainstText = (entry: WorldBookEntry, haystack: string): boolean => {
    const primaryKeys = (entry.keywords || []).filter(k => k.trim());
    if (primaryKeys.length === 0) return false;
    const primaryMatched = primaryKeys.some(kw =>
      matchKeyword(haystack, kw, entry.caseSensitive, entry.matchWholeWords)
    );
    if (!primaryMatched) return false;
    const secKeys = (entry.secondaryKeys || []).filter(k => k.trim());
    if (secKeys.length === 0) return true;
    const secMatches = secKeys.map(kw =>
      matchKeyword(haystack, kw, entry.caseSensitive, entry.matchWholeWords)
    );
    const logic = entry.selectiveLogic || 'AND_ANY';
    if (logic === 'AND_ANY') return secMatches.some(Boolean);
    if (logic === 'AND_ALL') return secMatches.every(Boolean);
    if (logic === 'NOT_ALL') return !secMatches.every(Boolean);
    if (logic === 'NOT_ANY') return !secMatches.some(Boolean);
    return true;
  };

  const selectedIds = new Set<string>();
  const matched: WorldBookEntry[] = [];

  // 第一轮：常驻 + Sticky 保持 + 直接文本匹配（遵守各自 scanDepth & cooldown）
  for (const entry of worldBook) {
    if (!isEntryEligibleByScope(entry)) continue;
    const runtimeKey = `${characterId || 'global'}:${entry.id}`;
    const runtime = worldBookRuntimeState.get(runtimeKey);

    if (entry.isConstant) {
      selectedIds.add(entry.id);
      matched.push(entry);
      continue;
    }

    const stickyTurns = entry.sticky ?? 0;
    const cooldownTurns = entry.cooldown ?? 0;
    if (runtime && currentTurn > runtime.lastActivatedTurn) {
      const diff = currentTurn - runtime.lastActivatedTurn;
      if (stickyTurns > 0 && diff <= stickyTurns) {
        selectedIds.add(entry.id);
        matched.push(entry);
        continue;
      }
      if (cooldownTurns > 0 && diff <= cooldownTurns) {
        continue;
      }
    }

    const effectiveText =
      options?.recentMessageTexts && typeof entry.scanDepth === 'number' && entry.scanDepth > 0
        ? options.recentMessageTexts.slice(-entry.scanDepth).join('\n')
        : scanText;

    if (matchEntryAgainstText(entry, effectiveText)) {
      selectedIds.add(entry.id);
      matched.push(entry);
      if (!ignoreProbability && currentTurn > 0) {
        worldBookRuntimeState.set(runtimeKey, { lastActivatedTurn: currentTurn });
      }
    }
  }

  // 第二轮：递归扫描（已命中条目的正文可以继续唤醒其他 recursive !== false 的条目）
  const firstPassContent = matched.map(e => e.content).join('\n');
  if (firstPassContent) {
    for (const entry of worldBook) {
      if (selectedIds.has(entry.id) || entry.recursive === false) continue;
      if (!isEntryEligibleByScope(entry)) continue;
      if (matchEntryAgainstText(entry, firstPassContent)) {
        selectedIds.add(entry.id);
        matched.push(entry);
      }
    }
  }

  return matched.sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
}

const WEIMIAN_TUTORIAL_TOPICS: { pattern: RegExp; title: string; guide: string }[] = [
  {
    pattern: /(api|接口|模型|key|拉取|预设.*连接|连接预设|额度|本地模式|识图|视觉)/i,
    title: '接口连接、模型预设与识图',
    guide:
      '1. 点首页右上角「设置」→「接口与语音配置」，选择对话接口类型（OpenAI兼容 / Claude / Gemini / Ollama），填入接口地址（Base URL）和 API Key。\n2. 点「一键拉取模型」自动列出可用模型并选中；主模型若本身支持识图，发图片会直接走当前主 API 识别。\n3. 往下滑填好「预设名称」，点「存为预设」即可永久保存，之后可随时一键切换不同模型线路。',
  },
  {
    pattern: /(美化|外观|透明|通透|毛玻璃|壁纸|皮肤|气泡|字体颜色|预览|确认应用|开机|logo|启动动画)/i,
    title: '外观、纯透明美化与开机动画',
    guide:
      '1. 进入「我」→「外观与桌面美化」，顶部可切换 5 个界面的实时预览（私聊对话、消息列表、通讯录、朋友圈、我的）；调完务必点底部「确认应用」才正式保存。\n2. 进入「我」→「开机动画设置」，可自定义文案、预设配色、背景图片、Logo 样式和动效节奏。',
  },
  {
    pattern: /(语音|tts|音色|男声|女声|声音|唱歌|minimax|音乐api|翻唱|方言|外语|翻译|按住说话)/i,
    title: 'TTS 语音、唱歌音乐 API 与长按说话',
    guide:
      '1. 在「接口与语音配置」可选择全局默认 TTS 引擎（微软在线语音 / MiniMax / 浏览器原生），也可在单角色资料里单独指定专属音色。\n2. 新增「唱歌音乐 API」配置卡片：选择自定义接口模式后，填入 Endpoint 与 Key 即可点「拉取模型」，找到兼容的免费/第三方唱歌 API 就能直接填上使用；聊天中让角色“唱首歌”即可调用。\n3. 聊天与群聊的语音输入已升级为微信式「按住说话」：按住立刻弹出波形说话浮层和时长显示，松开发送识别，上滑变成红色取消区域松开即取消。\n4. 翻译气泡失败后再次点击翻译，会自动尝试使用你的主 API 兜底完成翻译。',
  },
  {
    pattern: /(通话|打电话|视频通话|连麦|打断|挂断|麦克风|扬声器|听筒|静音|回声)/i,
    title: '实时语音/视频连麦与自动挂断',
    guide:
      '1. 接通语音或视频通话后自动开启全双工免提连麦：角色说完自动听你说，你说完自动停顿发送，角色说话时你开口还能实时打断（已内置回声过滤，防止角色自己的声音误打断）。\n2. 回复采用分句流式合成播放，开口响应更快，中间带有呼吸光球实时显示「倾听 / 思考 / 说话 / 静音」状态。\n3. 如果角色在对话里决定挂断，播完最后一句话后通话会自动挂断并退出，无需你再手动点挂断。\n4. 底部「麦克风」按钮可真正静音（角色听不到）；「扬声器 / 听筒」按钮可真实切换音频输出路由（Web 端会自动切换听筒音色与音量模拟）。',
  },
  {
    pattern: /(世界书|设定书|词条|折叠|关键词|常驻)/i,
    title: '世界书（World Info）',
    guide:
      '1. 在「我」→「世界书」可新建世界观/规则条目，支持设成「常驻注入」或「关键词触发」，还能绑定给指定角色或全局生效。\n2. 每个条目默认折叠成一行摘要，点击条目即可展开编辑，右上角有「全部展开 / 全部折叠」按钮方便管理长列表。',
  },
  {
    pattern: /(采样|温度|破限|预设|小说模式|微信模式|截断|max.?token)/i,
    title: '采样预设、破限与双模式',
    guide:
      '1. 进入「我」→「预设和破限」，可统一配置微信预设、小说预设与全局预设（含采样参数、核心规则与破限），「我」→「Prompt 编排器」可单独编排微信与小说两栏提示词模块。也支持导入 SillyTavern 预设 JSON 与保存自定义方案。\n2. 微信模式主打真人短句口语，小说模式适合长段沉浸描写；在单角色右上角「…」里可随时切换该角色的聊天模式。',
  },
  {
    pattern: /(主动|发消息|推送|定时|寂寞|思念)/i,
    title: '不定时主动发消息',
    guide:
      '1. 在「接口与语音配置」或设置里打开「允许角色不定时主动发消息」，并填写触发时间间隔（分钟）。\n2. 开启后只要你在 24 小时内有过互动，角色就会在后台按当前真实时段给你主动发一条问候或分享近况。',
  },
  {
    pattern: /(库|插件|防晕车|晕车|锁|阅读器|小说|塔罗|共写|浏览器)/i,
    title: '库内插件与防晕车锁',
    guide:
      '1. 打开「库」可使用 TXT 小说阅读器、仲夏之子塔罗、共写小说、内置浏览器、防晕车辅助圆点与保存的多套美化方案。\n2. 「防晕车」已新增锁定开关：调好圆点大小、颜色和透明样式后点击锁定，即可防止误触改动参数。\n3. 库内各插件工具支持长按拖动排序，也支持在「全部」里保存多套当前美化方案。',
  },
  {
    pattern: /(备份|导出|导入|转移码|迁移|换包|还原)/i,
    title: '全量备份与 6 位云端转移码',
    guide:
      '1. 进入「我」→「数据与系统备份」，勾选「全部导出」时，会完整打包所有聊天、角色、世界书、记忆、外观、API/音乐配置，以及「库」里全部插件数据（小说书库与进度、塔罗牌面与记录、共写小说、浏览器书签/历史、防晕车配置、插件锁、工具排序和本地铃声）。\n2. 点击「生成 6 位云端转移码」会强制全量打包以上全部内容（含库插件数据，15 分钟内有效），换新包或重装后直接输入 6 位码即可一键无损还原。\n3. 若备份含大体积铃声导致超过云端单次传输上限，系统会自动略过自定义铃声并保留其余全部插件数据。',
  },
  {
    pattern: /(角色|人设|记忆|群聊|朋友圈|红包|转账|工作台|材料库|生图|画图)/i,
    title: '角色卡、记忆与互动功能',
    guide:
      '1. 「通讯录」或消息页点右上角「+」可新建角色或拉群聊，每个角色与另一位角色的聊天记录、长期记忆完全隔离。\n2. 点聊天输入框右侧「+」可发红包、转账、照片、位置、拍一拍或发起语音/视频通话；让角色“画一张…”或“发张自拍”会自动弹出确认提示词生图。',
  },
];

const WEIMIAN_CORE_TUTORIAL_SUMMARY = [
  '【「未眠」APP 内置使用教程要点（仅在用户询问怎么用/设置/教程/排障时简明回答）】',
  '- 接口与识图：「设置 → 接口与语音配置」填 Base URL 与 Key → 拉取模型；主模型支持识图时会直接走主 API。',
  '- 唱歌音乐 API：「接口与语音配置 → 唱歌音乐 API」支持自定义接口地址、Key 与拉取模型；也支持 MiniMax 演唱。',
  '- 语音与实时连麦：聊天语音输入为「按住说话 / 松开发送 / 上滑取消」；语音/视频通话支持自动免提连麦、防回声误打断、分句流式播放、角色挂断后自动挂断、真实麦克风静音与扬声器/听筒切换。',
  '- 外观与开机动画：「外观与桌面美化」调完点「确认应用」；「开机动画设置」可定制文案、配色、背景与动效节奏。',
  '- 库与防晕车锁：「库」内含小说阅读器、塔罗、共写、浏览器、多套美化收藏及带参数锁定开关的防晕车工具。',
  '- 全量备份与 6 位转移码：「数据与系统备份」选择全部导出或生成 6 位云端转移码时，均会完整包含库里全部插件数据（小说/塔罗/共写/书签历史/防晕车/工具排序/本地铃声等）。',
].join('\n');

export function detectWorkbenchOrCodeIntent(userText: string): boolean {
  const t = (userText || '').trim();
  if (!t) return false;
  return /(写个?代码|写段代码|代码文件|做个?网页|美化|主题|换肤|配色|样式|css|html|json|小工具|小组件|互动网页|网页组件|工作台|材料库|widget|倒计时|番茄钟|抽签|转盘|小游戏|计算器)/i.test(
    t
  );
}

const THOUGHT_TAG_NAMES =
  'think|think_nya|report_nya|thought|thinking|cot|cot_trigger|reasoning|scratchpad|inner_thoughts|inner_monologue|analysis|reflection|antThinking|brainstorm|os';
const CONTROL_META_TAG_NAMES =
  'type|nsfw|sfw|rating|classification|category|cot_mode|safety|policy|disclaimer|status_check|judgment|verdict|meta|metadata|preface|summary_tag|mode_tag|intent';
const WRAPPER_TAG_NAMES = 'content|response|reply|output|message|answer|dialogue|game|game_content|story_body';

function stripOutsideCodeFences(raw: string, transform: (chunk: string) => string): string {
  if (!raw) return '';
  if (!raw.includes('```')) return transform(raw);
  return raw
    .split(/(```[\s\S]*?```)/g)
    .map((part, idx) => (idx % 2 === 1 ? part : transform(part)))
    .join('');
}

export function extractAndStripPromptTags(
  raw: string,
  options?: { stripThought?: boolean }
): { text: string; thoughts: string[]; quickOptions: string[]; catNotes: MeowssiahNote[] } {
  if (!raw) return { text: '', thoughts: [], quickOptions: [], catNotes: [] };
  const thoughts: string[] = [];
  const quickOptions: string[] = [];
  const catNotes: MeowssiahNote[] = [];
  const stripThought = options?.stripThought !== false;

  const thoughtPairRe = new RegExp(
    `<(${THOUGHT_TAG_NAMES})~?(?:\\s[^>]*)?>([\\s\\S]*?)<\\/\\1~?\\s*>`,
    'gi'
  );
  const thoughtUnclosedTailRe = new RegExp(
    `<(${THOUGHT_TAG_NAMES})~?(?:\\s[^>]*)?>[\\s\\S]*$`,
    'gi'
  );
  const thoughtStrayTagRe = new RegExp(`<\\/?(${THOUGHT_TAG_NAMES})~?(?:\\s[^>]*)?>`, 'gi');

  const controlPairRe = new RegExp(
    `<(${CONTROL_META_TAG_NAMES})(?:\\s[^>]*)?>[\\s\\S]*?<\\/\\1\\s*>`,
    'gi'
  );
  // 兜底处理未闭合的控制标签，例如开头漏写了 </type> 的 `<type>\nnon\n`
  const controlUnclosedLeadRe = new RegExp(
    `^\\s*<(${CONTROL_META_TAG_NAMES})(?:\\s[^>]*)?>\\s*(?:[a-zA-Z0-9_\\-]{1,24})?\\s*(?:\\n+|$)`,
    'i'
  );
  const controlStrayTagRe = new RegExp(`<\\/?(${CONTROL_META_TAG_NAMES})(?:\\s[^>]*)?>`, 'gi');
  const wrapperTagRe = new RegExp(`<\\/?(${WRAPPER_TAG_NAMES})(?:\\s[^>]*)?>`, 'gi');

  const cleaned = stripOutsideCodeFences(raw, chunk => {
    const meow = extractMeowssiahBlocks(chunk);
    if (meow.thoughts.length > 0) thoughts.push(...meow.thoughts);
    if (meow.options.length > 0) {
      for (const opt of meow.options) {
        if (!quickOptions.includes(opt)) quickOptions.push(opt);
      }
    }
    if (meow.notes.length > 0) catNotes.push(...meow.notes);

    let s = meow.body;

    for (const m of s.matchAll(thoughtPairRe)) {
      if (m[2]?.trim()) thoughts.push(m[2].trim());
    }

    if (stripThought) {
      s = s
        .replace(thoughtPairRe, '')
        .replace(thoughtUnclosedTailRe, '')
        .replace(thoughtStrayTagRe, '');
    }

    s = s
      .replace(controlPairRe, '')
      .replace(controlUnclosedLeadRe, '')
      .replace(controlStrayTagRe, '')
      .replace(wrapperTagRe, '');

    return s;
  })
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { text: cleaned, thoughts, quickOptions, catNotes };
}

function extractBalancedTransBlocks(input: string): {
  text: string;
  parts: string[];
  rawBlocks: string[];
} {
  const parts: string[] = [];
  const rawBlocks: string[] = [];
  let s = input;

  s = s.replace(/<\s*TRANS\s*>([\s\S]*?)<\/\s*TRANS\s*>/gi, (full, inner) => {
    const val = String(inner || '').trim();
    if (val) parts.push(val);
    rawBlocks.push(full);
    return '';
  });

  const startRe = /([\[【])\s*TRANS\s*[:：]\s*/i;
  let guard = 0;
  while (guard++ < 12) {
    const m = startRe.exec(s);
    if (!m) break;
    const openChar = m[1];
    const closeChar = openChar === '【' ? '】' : ']';
    const contentStart = m.index + m[0].length;
    let depth = 1;
    let cursor = contentStart;
    while (cursor < s.length && depth > 0) {
      const ch = s[cursor];
      if (ch === openChar) depth += 1;
      else if (ch === closeChar) depth -= 1;
      if (depth === 0) break;
      cursor += 1;
    }
    if (depth === 0) {
      const val = s.slice(contentStart, cursor).trim();
      if (val) parts.push(val);
      rawBlocks.push(s.slice(m.index, cursor + 1));
      s = s.slice(0, m.index) + s.slice(cursor + 1);
    } else {
      const val = s.slice(contentStart).trim();
      if (val) parts.push(val);
      rawBlocks.push(s.slice(m.index));
      s = s.slice(0, m.index);
      break;
    }
  }

  return { text: s.replace(/\n{3,}/g, '\n\n').trim(), parts, rawBlocks };
}

export function sanitizeLeakedPromptTags(
  raw: string,
  stripThought: boolean = true,
  keepTrans: boolean = false
): string {
  const base = extractAndStripPromptTags(raw, { stripThought }).text;
  return keepTrans ? base : extractBalancedTransBlocks(base).text;
}

export function stripAccidentalCodeLeakage(raw: string, allowCode: boolean): string {
  if (!raw || allowCode) return raw;
  let cleaned = raw
    .replace(/```(?:theme|css|html|json|js|javascript|ts|typescript|xml|yaml)?[\s\S]*?```/gi, '')
    .replace(/```[\s\S]*$/g, '')
    .replace(/<!DOCTYPE\s+html[\s\S]*$/gi, '')
    .replace(/<(?:style|script|div|html|body|section|main|header|footer|button|input)\b[^>]*>[\s\S]*?(?:<\/(?:style|script|div|html|body|section|main|header|footer|button|input)>|$)/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return cleaned;
}

function buildUnifiedCharacterDescription(char: CharacterCard, macro: (raw?: string) => string): string {
  const seenLines = new Set<string>();
  const personaLines: string[] = [];
  const pushUniqueLines = (raw?: string) => {
    if (!raw?.trim()) return;
    const expanded = macro(raw.trim());
    for (const line of expanded.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || seenLines.has(trimmed)) continue;
      seenLines.add(trimmed);
      personaLines.push(trimmed);
    }
  };
  pushUniqueLines(char.personality);
  pushUniqueLines(char.description);

  const parts: string[] = [];
  if (personaLines.length > 0) {
    parts.push(`人设：${personaLines.join('\n')}`);
  }
  if (char.catchphrase?.trim()) {
    parts.push(`口头禅：${macro(char.catchphrase.trim())}`);
  }
  if (char.taboos?.trim()) {
    parts.push(`绝对禁忌：${macro(char.taboos.trim())}`);
  }
  if (char.additionalNotes?.trim()) {
    parts.push(`关系与补充背景：${macro(char.additionalNotes.trim())}`);
  }
  return parts.join('\n');
}

function resolveActiveCharacter(state: AppState, overrideChar?: CharacterCard): CharacterCard {
  return (
    overrideChar ||
    state.characters?.find(c => c.id === state.activeCharacterId) ||
    state.character ||
    state.characters?.[0] || {
      id: '',
      name: 'TA',
      avatarText: 'TA',
      avatarColor: '#5B8DEF',
      userNickname: '你',
      personality: '自然随和',
      catchphrase: '',
      taboos: '',
      greeting: '在呢',
      additionalNotes: '',
      statusText: '在线',
      roleplayStyle: 'action_brackets',
    }
  );
}

/**
 * 组装 SillyTavern 风格的 Prompt Manager 与对话上下文
 * - 微信模式 / 朋友圈 / 通话同步现实时间；小说模式完全不受真实时间限制
 * - 支持可编辑核心规则、Prompt Manager 模块开关/重排、MiniMax 语音与唱歌规则、递归世界书与 Token 预算裁剪
 */
export function buildPromptContext(
  state: AppState,
  latestUserText: string,
  options?: {
    ignoreProbability?: boolean;
    overrideChar?: CharacterCard;
    appendExtraUserPrompt?: boolean;
    referencedWorkbenchIds?: string[];
    purpose?: 'chat' | 'moment' | 'call';
    chatMode?: PromptMode;
    includeThoughtChain?: boolean;
  }
): {
  systemPrompt: string;
  messagesToSend: { role: 'system' | 'user' | 'assistant'; content: string }[];
  matchedWorldBookTitles: string[];
  estimatedTokens: number;
  resolvedPreset: ModeSamplingPreset;
} {
  const activeChar = resolveActiveCharacter(state, options?.overrideChar);
  const userProfile = state.userProfile || { name: '我', personaNote: '' };
  const charName = activeChar.name || 'TA';
  const userName = userProfile.name || '我';
  const purpose = options?.purpose || 'chat';
  const activeMode: PromptMode = options?.chatMode || (purpose === 'chat' ? activeChar.chatDisplayMode || 'wechat' : 'wechat');
  const includeThoughtChain = Boolean(
    options?.includeThoughtChain ?? (purpose === 'chat' && activeChar.showThoughtChain)
  );
  const isRealTimeScoped = activeMode !== 'novel';

  const { worldBook, memories, messages, apiConfig, customMemes } = state;
  const resolvedPreset = resolveModePreset(apiConfig, activeMode);

  const scanDepth = resolvedPreset.worldBookScanDepth ?? 6;
  const charMessages = messages.filter(
    m =>
      !m.groupId &&
      m.characterId === activeChar.id &&
      (m.type === 'text' ||
        m.type === 'transfer' ||
        m.type === 'red_packet' ||
        m.type === 'poke' ||
        m.type === 'voice' ||
        m.type === 'image' ||
        m.type === 'meme' ||
        m.type === 'sing' ||
        m.type === 'location' ||
        m.type === 'amap_route' ||
        m.type === 'weather' ||
        m.type === 'call_log')
  );
  const lastMsgTs = charMessages.length > 0 ? charMessages[charMessages.length - 1].timestamp : undefined;
  const realTimeStr = isRealTimeScoped ? getRealTimeContextString(lastMsgTs) : '';

  const allMemeKeywords = [
    ...MEME_STICKERS.map(m => m.tag),
    ...(customMemes || []).map(cm => cm.keyword).filter(Boolean),
  ].join('、');

  const roleplayStyleRule =
    activeChar.roleplayStyle === 'action_brackets'
      ? '允许自然穿插中文括号微动作或神态，例如（微微挑眉）、（轻笑一声）。'
      : activeChar.roleplayStyle === 'novel'
      ? '细腻小说笔触，动作与心境融合。'
      : '【绝对硬性要求】纯微信纯聊口语！绝对禁止输出任何中文括号（...）、中文方括号【...】、带汉字的英文括号(...)或星号*...*描写动作/神态/心理旁白，只能像真人发微信一样直接说纯口语！';

  const lastMessageContent = charMessages.length > 0 ? charMessages[charMessages.length - 1].content : '';

  const macro = (raw?: string) =>
    applySillyTavernMacros(raw || '', charName, userName, {
      description: activeChar.description || activeChar.personality,
      personality: activeChar.personality,
      scenario: activeChar.scenario || activeChar.additionalNotes,
      persona: userProfile.personaNote,
      lastMessage: lastMessageContent,
      roleplayStyleRule,
      memeKeywords: allMemeKeywords,
      skipTimeMacros: !isRealTimeScoped,
    });

  const recentMessageTexts = [...charMessages.map(m => m.content), latestUserText];
  const scanSourceText = recentMessageTexts.slice(-(scanDepth + 1)).join('\n');

  const activeEntries = getActiveWorldBookEntries(
    worldBook,
    scanSourceText,
    activeChar.id,
    Boolean(options?.ignoreProbability),
    activeMode,
    {
      charMessageTurns: charMessages.length,
      recentMessageTexts,
      defaultScanDepth: scanDepth,
      activeGlobalBookId: apiConfig.activeWorldBookId || DEFAULT_WORLD_BOOK_ID,
    }
  );
  const matchedWorldBookTitles = activeEntries.map(e => e.title);

  const beforeCharEntries = activeEntries.filter(e => e.position === 'before_char');
  const afterCharEntries = activeEntries.filter(
    e => !e.position || e.position === 'after_char' || e.position === 'before_example' || e.position === 'after_example'
  );
  const depthEntries = activeEntries.filter(e => e.position === 'at_depth');

  const charMemories = memories.filter(
    m => m.characterId === activeChar.id || m.characterId === 'global'
  );
  const { activeMemories, fadingHintMemories } = selectBrainMemoriesForPrompt(
    charMemories,
    scanSourceText,
    apiConfig.maxMemoryCount || 30,
    apiConfig.enableEbbinghausMemory !== false
  );

  const recentMoments = (state.moments || [])
    .filter(p => p.characterId === activeChar.id || p.author === 'user')
    .slice(0, 3);

  const allWorkbench = state.workbenchItems || [];
  const pinnedWidget =
    purpose === 'chat' && state.pinnedWidgetId
      ? allWorkbench.find(w => w.id === state.pinnedWidgetId)
      : undefined;
  const refIds = new Set(purpose === 'chat' ? (options?.referencedWorkbenchIds || []) : []);
  const latestMsgRefs = purpose === 'chat' ? (charMessages[charMessages.length - 1]?.attachedWorkbenchIds || []) : [];
  for (const rid of latestMsgRefs) refIds.add(rid);
  const referencedItems: WorkbenchItem[] = purpose === 'chat' ? allWorkbench.filter(w => refIds.has(w.id)) : [];
  const wantsWorkbenchOrCode =
    purpose === 'chat' &&
    activeMode !== 'novel' &&
    (detectWorkbenchOrCodeIntent(latestUserText) || referencedItems.length > 0 || Boolean(pinnedWidget));
  const workbenchInjection = wantsWorkbenchOrCode ? buildWorkbenchPromptInjection(pinnedWidget, referencedItems) : '';

  const presetCoreRule = macro(resolvedPreset.systemPromptOverride?.trim() || (activeMode === 'novel' ? DEFAULT_NOVEL_CORE_RULES : DEFAULT_WECHAT_CORE_RULES));
  const charCustomSys = activeChar.systemPromptOverride?.trim() ? macro(activeChar.systemPromptOverride.trim()) : '';

  const useNaiImagePrompt = isNaiConfigured(state.apiConfig);
  const useNaiNl =
    state.apiConfig.imageNaturalLanguage ?? naiSupportsNaturalLanguage(state.apiConfig.imageModel);
  const imageTagGuide =
    !presetCoreRule.includes('[IMAGE:')
      ? useNaiImagePrompt
        ? `图片静默规范：当玩家要你发图/拍照/生成画面时，末尾静默附 [IMAGE:Danbooru英文标签序列${useNaiNl ? '. 简短英文场景描述句' : ''}|简短中文说明]（不写masterpiece等质量词；正文里绝对不要提及提示词/画面描述/转成画面）。`
        : '图片静默规范：当玩家要你发图/拍照/生成画面时，末尾静默附 [IMAGE:详细英文提示词|简短中文说明]（正文里绝对不要提及提示词/画面描述/转成画面）。'
      : '';

  const isAssistantTutorialContext =
    activeChar.id === 'char_test_assistant' &&
    purpose === 'chat' &&
    /(教程|怎么用|怎么设置|在哪|如何|功能|说明书|帮助|未眠|为什么|不行|报错)/.test(latestUserText);

  const noImagePromptLeakRule =
    '沉浸红线：无论何时都绝对不要在正文或旁白里提到“生图提示词”“画面描述”“帮你把这句话转成画面”“确认出图/提示词框”等幕后词汇，就像真人发照片一样自然说话。';

  const timeSpaceAwarenessRule =
    `当前真实时间：${realTimeStr}。\n` +
    '【时间与空间观念】：你清楚知道现在的钟点以及距离上一条消息已经过了多久。之前（例如几点钟）正在做的事、聊到一半的临时状态或所在位置，过了较长时间（如几小时后或隔天）不一定还在继续——人会自然吃完饭、下班、移动地点、换做别的事或改变心情。请结合真实时间差、昼夜作息与空间变化自然推进，不要停留在几小时前的状态里重复说那时的事。';

  const antiRepetitionRule =
    '【去重复与空间连贯铁律】：严禁重复车轱辘话！不要在连续段落或相邻回复里反复描写同一处风景、天气、光线或环境细节，不要重复做同一个小动作或反复拿放同一件道具（例如上一段端起杯子，下一段又端起杯子；刚写过窗外夜景，下一段别再重复描写）。人物的站位、姿态与所处空间必须连续推进：若上一句刚站起来走到窗边，下一句绝不能无缘无故又坐回窗边或瞬移回原位，任何位置或姿态变化都必须有自然的过渡动作或时间推移。';

  const coWriteAwarenessRule =
    '【共写小说认知（作者A与朋友B模式）】：你知道自己可以在「库 → 共写小说」里写/续写小说。但在日常聊天里，**如果玩家没有主动提起或讨论小说内容，你绝对不要主动提起自己写了什么剧情**。当玩家主动找你聊某段剧情时，你再自然接话讨论；当玩家提议让你把某件事或桥段写进小说时，你可以像真实作者一样，按自己的性格与创作判断决定采纳、化用或婉拒，不强行把日常生活硬塞进小说里。';

  const mainRuleText =
    purpose === 'moment'
      ? `${charCustomSys ? `${charCustomSys}\n\n` : ''}【当前任务：朋友圈动态】\n请完全以「${charName}」的身份分享自己的日常生活或心情。\n当前真实时间：${realTimeStr}。\n要求：只输出纯中文口语，禁止代码块(\`\`\`)、HTML/CSS/JSON、思考标签(<think>)或聊天标签，务必把整句话写完整。`
      : purpose === 'call'
      ? `${charCustomSys ? `${charCustomSys}\n\n` : ''}【当前任务：实时通话】\n请完全以「${charName}」的口吻直接自然说话。\n当前真实时间：${realTimeStr}。\n要求：只输出纯口语对话（10~65字），禁止代码块、HTML/JSON、动作括号或富文本标签。`
      : activeMode === 'novel'
      ? [
          presetCoreRule,
          imageTagGuide,
          charCustomSys,
          `${timeSpaceAwarenessRule}\n${antiRepetitionRule}\n${coWriteAwarenessRule}`,
          noImagePromptLeakRule,
          '输出红线：严禁输出任何 Markdown 代码块(```)、HTML标签或JSON代码，务必把最后一句完整写完。',
        ]
          .filter(Boolean)
          .join('\n\n')
      : [
          presetCoreRule,
          imageTagGuide,
          charCustomSys,
          isAssistantTutorialContext ? WEIMIAN_CORE_TUTORIAL_SUMMARY : '',
          `${timeSpaceAwarenessRule}\n${antiRepetitionRule}\n${coWriteAwarenessRule}\n严守当前角色「${charName}」独立记忆与语气，绝不冒充其他角色，务必把话完整说完不留半截。`,
          noImagePromptLeakRule,
          wantsWorkbenchOrCode
            ? '库协作：仅当玩家需要换肤/写组件时，在末尾附完整可运行的 ```theme (JSON配色) / ```css / ```html 代码块。'
            : '输出红线：日常对话严格禁止输出任何代码块(```)、HTML标签、CSS样式或JSON代码。',
        ]
          .filter(Boolean)
          .join('\n\n');

  const genderLabel =
    activeChar.gender === 'female' ? '女' : activeChar.gender === 'male' ? '男' : activeChar.gender === 'other' ? '其他/非二元' : '';
  const langMap: Record<string, string> = {
    'zh-CN': '中文普通话（自然口语交流）',
    'zh-HK': '粤语/广东话（请自然使用地道粤语口语用词与语气助词，如咗、啲、咁、咩、唔系、冇、喺度等）',
    'zh-TW': '台湾国语/繁体中文（自然使用台湾日常口语用词与繁体字）',
    'en-US': 'English (Reply naturally in conversational English)',
    'de-DE': 'Deutsch (Antworte auf natürlichem, umgangssprachlichem Deutsch)',
    'ja-JP': '日本語（自然な口語体の日本語で返信してください）',
    'ko-KR': '한국어 (자연스러운 구어체 한국어로 답장해 주세요)',
    'fr-FR': 'Français (Réponds en français naturel et familier)',
    'es-ES': 'Español (Responde en español natural y cercano)',
    'ru-RU': 'Русский (Отвечай на живом разговорном русском языке)',
  };
  const langRule = activeChar.voiceLanguage && activeChar.voiceLanguage !== 'auto'
    ? langMap[activeChar.voiceLanguage] || ''
    : '';
  const customLangPrompt = activeChar.languagePrompt?.trim() ? macro(activeChar.languagePrompt.trim()) : '';

  const unifiedCharDesc = buildUnifiedCharacterDescription(activeChar, macro);
  const charCardText = [
    '【角色人设档案】',
    `角色名字：${charName}`,
    genderLabel ? `角色性别：${genderLabel}` : '',
    activeChar.appearance ? `外貌与穿搭气质：${macro(activeChar.appearance)}` : '',
    unifiedCharDesc,
    activeChar.scenario?.trim() ? `相处背景与当前情境：${macro(activeChar.scenario.trim())}` : '',
    langRule ? `【沟通语种强制要求】：${langRule}` : '',
    customLangPrompt ? `【语言风格与语气提示词】：${customLangPrompt}` : '',
    purpose === 'call' ? '' : roleplayStyleRule,
  ]
    .filter(Boolean)
    .join('\n');

  const userPersonaText = [
    '【对话对象（玩家 User）档案】',
    `玩家昵称：${userName}`,
    `你对玩家的专属称呼：${activeChar.userNickname || userName || '你'}`,
    userProfile.personaNote ? `玩家背景与人设：${macro(userProfile.personaNote)}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const activeTtsProvider = activeChar.ttsProvider || apiConfig.ttsProvider || 'edge';
  const minimaxRuleText =
    purpose === 'chat' && activeTtsProvider === 'minimax'
      ? macro(apiConfig.minimaxPromptRule?.trim() || DEFAULT_MINIMAX_VOICE_RULE)
      : '';

  const memoryTextParts: string[] = [];
  if (activeMemories.length > 0) {
    memoryTextParts.push(
      '【长期记忆（人脑海马体动态留存）】\n' +
        activeMemories
          .map((m, idx) => {
            const tag = m._cueActivated ? '线索唤醒' : `${Math.round(m._retentionPct)}%留存`;
            return `${idx + 1}. [${m.category}·${tag}] ${macro(m.content)}`;
          })
          .join('\n')
    );
  }
  if (fadingHintMemories.length > 0) {
    memoryTextParts.push(
      '【淡忘边缘印象】\n' +
        fadingHintMemories.map(m => `- 隐约记得有一件关于「${m.category}」的旧事`).join('\n')
    );
  }
  const coWriteDigest =
    purpose === 'chat' && shouldInjectCoWriteContext(latestUserText)
      ? buildCoWriteDigestForCharacter(activeChar.id)
      : '';
  if (coWriteDigest) {
    memoryTextParts.push(coWriteDigest);
  }
  const memoryText = memoryTextParts.join('\n\n');

  const momentsText =
    recentMoments.length > 0
      ? '【近期朋友圈记忆】\n' +
        recentMoments
          .map(p => {
            const who = p.author === 'user' ? userName : charName;
            const visibleComments = (p.comments || []).filter(c => !c.isCharacter || c.author === charName);
            const cmt =
              visibleComments.length > 0
                ? `（评论：${visibleComments.slice(-2).map(c => `${c.author}:${c.content}`).join(' / ')}）`
                : '';
            return `- ${who}发过朋友圈："${p.content.slice(0, 80)}"${p.images?.length ? '[带配图]' : ''}${cmt}`;
          })
          .join('\n')
      : '';

  const thoughtText =
    includeThoughtChain && purpose === 'chat'
      ? `【角色思考链指令】\n用户已为你开启「思考链可见」。如果模型本身未输出原生推理字段，请在正式回复之前先用 <think>...</think> 写出「${charName}」此刻真实的心境推演、微情绪权衡与联想（40~110字），再在 </think> 之后输出正常回复。`
      : '';

  const worldBeforeText =
    beforeCharEntries.length > 0
      ? '【前置世界观设定】\n' + beforeCharEntries.map(e => `[${e.title}]：${macro(e.content)}`).join('\n')
      : '';

  const worldAfterText =
    afterCharEntries.length > 0
      ? '【世界书设定】\n' + afterCharEntries.map(e => `[${e.title}]：${macro(e.content)}`).join('\n')
      : '';

  // 组装系统提示词块（严格按照 Prompt Manager 顺序与开关组装）
  const promptBlocks: PromptBlockItem[] =
    resolvedPreset.promptBlocks && resolvedPreset.promptBlocks.length > 0
      ? resolvedPreset.promptBlocks
      : activeMode === 'novel'
      ? DEFAULT_NOVEL_PROMPT_BLOCKS
      : DEFAULT_WECHAT_PROMPT_BLOCKS;

  const blockContentMap: Record<string, string> = {
    main: mainRuleText,
    thought_chain: thoughtText,
    world_before: worldBeforeText,
    char_card: charCardText,
    user_persona: userPersonaText,
    world_after: worldAfterText,
    memory: memoryText,
    moments: momentsText,
    workbench: workbenchInjection,
    minimax_rule: minimaxRuleText,
  };

  // 构建聊天历史消息列表（微信模式下插入真实时间间隔提示，强化角色时间观念）
  const windowSize = apiConfig.contextWindowSize || 40;
  const recentHistory = charMessages.slice(-windowSize);

  const fmtMsgClock = (ts: number) => {
    const dt = new Date(ts);
    const nowDt = new Date();
    const hh = String(dt.getHours()).padStart(2, '0');
    const mm = String(dt.getMinutes()).padStart(2, '0');
    const sameDay =
      dt.getFullYear() === nowDt.getFullYear() &&
      dt.getMonth() === nowDt.getMonth() &&
      dt.getDate() === nowDt.getDate();
    if (sameDay) return `今天 ${hh}:${mm}`;
    const yest = new Date(nowDt);
    yest.setDate(nowDt.getDate() - 1);
    if (
      dt.getFullYear() === yest.getFullYear() &&
      dt.getMonth() === yest.getMonth() &&
      dt.getDate() === yest.getDate()
    ) {
      return `昨天 ${hh}:${mm}`;
    }
    return `${String(dt.getMonth() + 1).padStart(2, '0')}月${String(dt.getDate()).padStart(2, '0')}日 ${hh}:${mm}`;
  };

  const formattedHistory: { role: 'system' | 'user' | 'assistant'; content: string }[] = [];
  let prevHistTs = 0;

  recentHistory.forEach((m, idx) => {
    if (isRealTimeScoped && m.timestamp > 0) {
      const prevDt = prevHistTs > 0 ? new Date(prevHistTs) : null;
      const curDt = new Date(m.timestamp);
      const dayChanged =
        prevDt &&
        (prevDt.getFullYear() !== curDt.getFullYear() ||
          prevDt.getMonth() !== curDt.getMonth() ||
          prevDt.getDate() !== curDt.getDate());
      const gapMin = prevHistTs > 0 ? Math.round((m.timestamp - prevHistTs) / 60000) : 0;
      if (idx === 0 || dayChanged || gapMin >= 30) {
        let gapNote = '';
        if (prevHistTs > 0 && gapMin >= 60) {
          const hrs = Math.floor(gapMin / 60);
          const mins = gapMin % 60;
          gapNote = `，距上一条已过约 ${hrs} 小时${mins > 0 ? ` ${mins} 分钟` : ''}`;
        } else if (prevHistTs > 0 && gapMin >= 30) {
          gapNote = `，距上一条已过约 ${gapMin} 分钟`;
        }
        formattedHistory.push({
          role: 'system',
          content: `[时间节点：${fmtMsgClock(m.timestamp)}${gapNote}]`,
        });
      }
      prevHistTs = m.timestamp;
    }

    let content = m.content;
    if (purpose === 'moment' || purpose === 'call') {
      content = content
        .replace(/```[\s\S]*?```/g, '[分享了一段代码/主题]')
        .replace(/```[\s\S]*$/g, '')
        .replace(/\[\/?VOICE(?::[^\]]*)?\]/gi, '')
        .replace(/\[(?:RED_PACKET|TRANSFER|MEME|MOMENT|DELETE_MOMENT|AMAP_POI|AMAP_ROUTE|WEATHER|TRANS|PLAY_MUSIC|NEXT_MUSIC):[^\]]*\]/gi, '')
        .replace(/\[SING[\s\S]*?\[\/SING\]/gi, '')
        .replace(/\[POKE\]/gi, '')
        .trim();
    }
    if (m.type === 'transfer') {
      const statusStr = m.transferStatus === 'received' ? '（已收款）' : m.transferStatus === 'rejected' ? '（已拒收退回）' : '（待确认）';
      content = `[微信转账] ${m.sender === 'user' ? '玩家向你' : '你向玩家'}转账 ¥${m.transferAmount}${statusStr}，留言："${m.transferRemark || '转账'}"`;
    }
    if (m.type === 'red_packet') {
      const statusStr = m.redPacketStatus === 'opened' ? '（已领取）' : m.redPacketStatus === 'rejected' ? '（已拒收退回）' : '（未领取）';
      content = `[微信红包] ${m.sender === 'user' ? '玩家向你' : '你向玩家'}发来红包 ¥${m.redPacketAmount}${statusStr}，祝福语："${m.redPacketWish || '恭喜发财'}"`;
    }
    if (m.type === 'poke') content = `[微信拍一拍] ${m.content}`;
    if (m.type === 'voice') content = `[微信语音] ${m.content}`;
    if (m.type === 'sing') content = `[唱了一段歌：《${m.singTitle || '清唱'}》] ${m.content}`;
    if (m.type === 'image') content = `[发送了一张照片]`;
    if (m.type === 'meme') content = `[发送了表情包：${m.memeTag || m.content}]`;
    if (m.type === 'location') {
      const loc = m.locationData;
      content = loc
        ? `[位置共享] 地点：${loc.name}${loc.address ? `（${loc.address}）` : ''}${loc.lng && loc.lat ? ` [坐标:${loc.lng},${loc.lat}]` : ''}${loc.note ? ` 备注：${loc.note}` : ''}`
        : `[发送了位置] ${m.content}`;
    }
    if (m.type === 'amap_route') {
      const rt = m.routeData;
      content = rt
        ? `[行程导航] ${rt.title}：${rt.origin} → ${rt.destination}${rt.distanceText ? `（约${rt.distanceText}，${rt.durationText || ''}）` : ''}`
        : `[发送了行程路线] ${m.content}`;
    }
    if (m.type === 'weather') {
      const wd = m.weatherData;
      content = wd
        ? `[实时天气] ${wd.city}：${wd.condition} ${wd.tempC}°C${typeof wd.tempMin === 'number' && typeof wd.tempMax === 'number' ? `（${wd.tempMin}~${wd.tempMax}°C）` : ''}`
        : `[天气卡片] ${m.content}`;
    }
    if (m.type === 'call_log') {
      const turns = m.callTranscript || [];
      if (turns.length > 0) {
        const lines = turns
          .map(t => `${t.speaker === 'user' ? userName : charName}: ${t.text}`)
          .join('\n');
        content = `[${m.callType === 'video' ? '视频通话内容记录' : '语音通话内容记录'}（${m.content}）：\n${lines}]`;
      } else {
        content = `[通话状态] ${m.content}`;
      }
    }

    formattedHistory.push({
      role: m.sender === 'user' ? ('user' as const) : ('assistant' as const),
      content: content || '[消息]',
    });
  });

  if (isRealTimeScoped && prevHistTs > 0) {
    const gapToNowMin = Math.round((Date.now() - prevHistTs) / 60000);
    if (gapToNowMin >= 30) {
      const hrs = Math.floor(gapToNowMin / 60);
      const mins = gapToNowMin % 60;
      const elapsedDesc =
        gapToNowMin >= 60 * 24
          ? `${Math.floor(gapToNowMin / (60 * 24))} 天${Math.floor((gapToNowMin % (60 * 24)) / 60) > 0 ? ` ${Math.floor((gapToNowMin % (60 * 24)) / 60)} 小时` : ''}`
          : gapToNowMin >= 60
          ? `${hrs} 小时${mins > 0 ? ` ${mins} 分钟` : ''}`
          : `${gapToNowMin} 分钟`;
      formattedHistory.push({
        role: 'system',
        content: `[现在时间：${fmtMsgClock(Date.now())}，距离上一条消息已过去约 ${elapsedDesc}。请注意时间流逝与状态/地点可能的变化，自然回应。]`,
      });
    }
  }

  if (options?.appendExtraUserPrompt && latestUserText.trim()) {
    formattedHistory.push({
      role: 'user',
      content: applyRegexScripts(latestUserText.trim(), apiConfig.regexScripts, 'user_input'),
    });
  } else if (formattedHistory.length > 0 && formattedHistory[formattedHistory.length - 1].role === 'user') {
    formattedHistory[formattedHistory.length - 1] = {
      ...formattedHistory[formattedHistory.length - 1],
      content: applyRegexScripts(formattedHistory[formattedHistory.length - 1].content, apiConfig.regexScripts, 'user_input'),
    };
  }

  depthEntries.forEach(entry => {
    const depth = Math.max(0, entry.depth ?? 4);
    const insertIdx = Math.max(0, formattedHistory.length - depth);
    formattedHistory.splice(insertIdx, 0, {
      role: entry.injectionRole || 'system',
      content: `[世界书深度提示 · ${entry.title}]：${macro(entry.content)}`,
    });
  });

  const authorBlock = promptBlocks.find(b => b.kind === 'author_note');
  if (
    (authorBlock ? authorBlock.enabled : true) &&
    resolvedPreset.enableAuthorNote !== false &&
    resolvedPreset.authorNote?.trim()
  ) {
    const noteDepth = Math.max(0, resolvedPreset.authorNoteDepth ?? 2);
    const insertIdx = Math.max(0, formattedHistory.length - noteDepth);
    formattedHistory.splice(insertIdx, 0, {
      role: authorBlock?.role || 'system',
      content: `[Author's Note / 剧情指引]：${macro(resolvedPreset.authorNote.trim())}`,
    });
  }

  // 解析预设自带破限文本（支持模式预设与全局预设按范围叠加生效，与 SillyTavern 预设一致）
  const modeJailbreak =
    resolvedPreset.enableJailbreak !== false
      ? resolvePresetJailbreakText(resolvedPreset, apiConfig)
      : '';
  let layeredGlobalJb = '';
  if (isGlobalPresetActiveForMode(apiConfig, activeMode)) {
    const gp = resolveRawGlobalPreset(apiConfig);
    if (gp.enableJailbreak !== false) {
      const gpJb = resolvePresetJailbreakText(gp, apiConfig);
      if (gpJb && gpJb !== modeJailbreak) {
        layeredGlobalJb = gpJb;
      }
    }
  }
  const effectiveJailbreak = [modeJailbreak, layeredGlobalJb].filter(Boolean).join('\n\n');

  // 按 Prompt Manager 块顺序组装消息（在 chat_history 前合并系统头部，chat_history 之后保留后置块）
  const preHistorySysParts: string[] = [];
  const customExtraPreMsgs: { role: 'system' | 'user' | 'assistant'; content: string }[] = [];
  const postHistoryMsgs: { role: 'system' | 'user' | 'assistant'; content: string }[] = [];
  let seenChatHistory = false;

  for (const blk of promptBlocks) {
    if (!blk.enabled) continue;
    if (blk.kind === 'chat_history') {
      seenChatHistory = true;
      continue;
    }
    if (blk.kind === 'author_note') continue;

    let textOut = '';
    if (blk.kind === 'jailbreak') {
      textOut = effectiveJailbreak ? macro(effectiveJailbreak) : '';
    } else if (blk.kind === 'custom') {
      if (shouldSkipMeowssiahPromptEntry({ identifier: blk.id, name: blk.name, content: blk.content })) {
        textOut = '';
      } else {
        textOut = blk.content?.trim() ? stripCatGodMacros(macro(blk.content.trim())) : '';
      }
    } else {
      textOut = blockContentMap[blk.kind] || '';
    }

    if (!textOut) continue;

    if (!seenChatHistory) {
      if (blk.role === 'system') {
        preHistorySysParts.push(textOut);
      } else {
        customExtraPreMsgs.push({ role: blk.role, content: textOut });
      }
    } else {
      postHistoryMsgs.push({ role: blk.role, content: textOut });
    }
  }
  if (activeChar.postHistoryInstructions?.trim()) {
    postHistoryMsgs.unshift({
      role: 'system',
      content: `【角色卡后置强指令】\n${macro(activeChar.postHistoryInstructions.trim())}`,
    });
  }
  if (purpose === 'chat' && activeChar.enableAmap) {
    const userLoc = state.lastUserLocation;
    const locHint = userLoc
      ? `\n（{{user}}当前所在位置：${userLoc.city ? `${userLoc.city} · ` : ''}${userLoc.name}${userLoc.address ? `，${userLoc.address}` : ''}，坐标 ${userLoc.lng},${userLoc.lat}。规划路线与推荐地点时请优先以此附近为准，严禁擅自选定远距离外省同名地点。）`
      : '\n（规划路线与推荐地点时优先以{{user}}当前所在位置附近为准；如遇重名地点不确定具体位置，先列出选项请{{user}}确认。）';
    postHistoryMsgs.push({
      role: 'system',
      content:
        '【高德地图行程与导航权限已开启】当玩家请你规划行程、推荐约会/吃饭地点、或询问路线导航时，你可以在自然回复结尾附带以下结构化标签（系统会生成可调起高德地图的导航卡片）：\n' +
        '- 推荐具体地点/发位置：[AMAP_POI:地点名称|城市或区县名|推荐理由或小贴士]\n' +
        '- 发送路线/安排行程导航：[AMAP_ROUTE:行程标题|出发地(如当前所在城市具体点位)|目的地名称|driving或walking或transit|沿途安排与贴士]' +
        locHint,
    });
  }
  if (
    purpose === 'chat' &&
    /(天气|气温|温度|下雨|下雪|刮风|几度|冷不冷|热不热|带伞|预报|weather)/i.test(latestUserText)
  ) {
    postHistoryMsgs.push({
      role: 'system',
      content:
        '【实时天气查询能力】玩家正在询问天气情况。请在自然回复结尾附带 [WEATHER:城市名]（如 [WEATHER:北京] 或 [WEATHER:上海]），系统会自动联网查询实时温度与未来预报并展示天气卡片（若玩家未说明城市，可结合语境填写常见城市如北京/上海）。',
    });
  }
  if (purpose === 'chat' && detectUserImageRequest(latestUserText)) {
    postHistoryMsgs.push({
      role: 'system',
      content: useNaiImagePrompt
        ? `【发图静默标签指令】玩家刚刚想看图片/画面，请在本次自然回复末尾静默附带标签：[IMAGE:英文Danbooru标签序列${useNaiNl ? '. 简练英文场景句' : ''}|简短中文主题]（按“人数/外貌发色瞳色服装/景别/动作表情/光影背景”逗号分隔，不写质量词）。绝对禁止在正文或旁白里说出“生图提示词”“画面描述”“帮你把这句话转成画面”“确认出图/弹窗”等词，像真人直接发图一样说话。`
        : '【发图静默标签指令】玩家刚刚想看图片/画面，请在本次自然回复末尾静默附带标签：[IMAGE:详细英文生图Prompt|简短中文主题]。绝对禁止在正文或旁白里说出“生图提示词”“画面描述”“帮你把这句话转成画面”“确认出图/弹窗”等词，像真人直接发图一样说话。',
    });
  }
  const musicSession = state.activeMusicSession;
  const userMentionsMusic = /(一起听|放首歌|放首|点歌|点首歌|换首歌|换一首|下一首|切歌|听什么歌|推荐.*歌|来首歌)/.test(latestUserText);
  if (purpose === 'chat' && (musicSession?.currentTrack || userMentionsMusic)) {
    const nowPlayingInfo = musicSession?.currentTrack
      ? `当前正在一起听：《${musicSession.currentTrack.title}》- ${musicSession.currentTrack.artist}（${musicSession.isPlaying ? '播放中' : '已暂停'}）`
      : '当前尚未播放歌曲，若对方想一起听歌，你可以主动选一首。';
    const nextTrackInfo = musicSession?.nextTrack
      ? `\n队列中的下一首：《${musicSession.nextTrack.title}》- ${musicSession.nextTrack.artist}`
      : '';
    postHistoryMsgs.push({
      role: 'system',
      content:
        `【一起听歌实时同步与点歌权限】${nowPlayingInfo}${nextTrackInfo}\n` +
        '你可以自然地聊到正在听的歌或刚才自动切到的新歌；如果你自己想主动点歌、换歌，或替换对方的下一首，可以在回复末尾静默附带以下任一标签（不要向对方暴露标签语法）：\n' +
        '- 立即切歌播放：[PLAY_MUSIC:歌名|歌手]\n' +
        '- 替换/预约下一首：[NEXT_MUSIC:歌名|歌手]',
    });
  }
  if (purpose === 'chat') {
    postHistoryMsgs.push({
      role: 'system',
      content:
        '【内置隐藏翻译 · 强制简体中文 / Simplified Chinese ONLY】\n' +
        '若本次回复正文包含任何非简体中文内容（英语、日语、韩语、德法西俄语、粤语、繁体、方言等），必须在整条回复最末尾静默附带：[TRANS:自然地道的简体中文翻译]。\n' +
        '多行/多气泡硬规则：如果正文分多行（多条气泡）发送，必须在 [TRANS:...] 内严格用 || 按气泡顺序一一对应分隔，绝不能合并成一整段！示例：\n' +
        'Good morning!\nHow did you sleep?\n[TRANS:早上好！ || 你昨晚睡得怎么样？]\n' +
        'HARD RULE: Regardless of the character persona or reply language, the text inside [TRANS:...] MUST ALWAYS be written in Simplified Chinese (简体中文) ONLY. NEVER output English, Japanese, Korean, or echo the original foreign text inside [TRANS:...].\n' +
        '若正文全文已是纯简体中文则不要输出 [TRANS]。正文里不要写翻译，也不要提及此标签。',
    });
  }

  const systemPrompt = preHistorySysParts.filter(Boolean).join('\n\n');

  // Token 预算裁剪（优先从最早的对话历史开始移除，保留 systemPrompt、customExtraPreMsgs、最近2条消息和后置指令）
  const maxContextTokens = resolvedPreset.maxContextTokens || (activeMode === 'novel' ? 65536 : 32768);
  const trimmedHistory = [...formattedHistory];
  const calcTokens = (hist: { role: 'system' | 'user' | 'assistant'; content: string }[]) =>
    estimateTokenCount(
      [
        systemPrompt,
        ...customExtraPreMsgs.map(m => m.content),
        ...hist.map(m => m.content),
        ...postHistoryMsgs.map(m => m.content),
      ].join('\n')
    );

  while (trimmedHistory.length > 2 && calcTokens(trimmedHistory) > maxContextTokens) {
    trimmedHistory.shift();
  }

  const messagesToSend: { role: 'system' | 'user' | 'assistant'; content: string }[] = [
    ...(systemPrompt ? [{ role: 'system' as const, content: systemPrompt }] : []),
    ...customExtraPreMsgs,
    ...trimmedHistory,
    ...postHistoryMsgs,
  ];

  const estimatedTokens = calcTokens(trimmedHistory);

  return { systemPrompt, messagesToSend, matchedWorldBookTitles, estimatedTokens, resolvedPreset };
}

export function detectUserImageRequest(userText: string): boolean {
  const text = (userText || '').trim();
  if (!text) return false;
  if (
    /(别发|不要发|不用发|别拍|不要拍|别生成|不要生成|别画|不要画|不用生成|怎么发图片|如何发图片|拍照功能|放首歌|放首|放音乐|放歌|放这首|放点歌|放段音乐|放段歌|放个歌|放语音|放音频|放鸽子|放假|放手|放下)/.test(
      text
    )
  ) {
    return false;
  }
  const hasRequestVerb =
    /(?:发|来|拍|画|绘制|生成|制作|做|创作|弄|整|搞|出|配|放|晒|传|看看|想看|给我看|让我看|看下|看一下|给我|给张|给个|要一张|要张|要个|send|show|draw|generate|create|take)/i.test(
      text
    );
  const hasImageNoun =
    /(?:图片|照片|相片|自拍|写真|插画|插图|壁纸|配图|美图|头像|风景图|图画|画像|生图|出图|picture|photo|image|selfie|pic|drawing|illustration)/i.test(
      text
    );
  const isReactingToExistingPic =
    /(?:你发|刚才发|刚刚发|发来|发的|这张|那张|这组|那组).{0,10}(?:图片|照片|相片|自拍).{0,8}(?:好|真|挺|超|蛮|太|不|可爱|美|帅|棒|绝)/.test(
      text
    );

  if (hasRequestVerb && hasImageNoun && !isReactingToExistingPic) {
    return true;
  }
  if (
    /(?:发|来|拍|画|放|配|出|生成|看看|想看|给我|要)(?:给?我|给?你)?(?:一?[张个幅份批组点条下]|几张)?(?:的)?(?:图(?![方便个谋书馆书文例纸上层片中])|照(?!顾|明|镜|样|旧|常|应|办|看)|画面|人像)/.test(
      text
    )
  ) {
    return true;
  }
  if (
    /(?:帮我|给我|请|来|再)?(?:画|绘制)(?:一?[张幅个只条朵座栋片位])?.{1,24}/.test(text) &&
    !/(画饼|画大饼|画重点|画押|画蛇添足|计划|规划|动画片|漫画书)/.test(text)
  ) {
    return true;
  }
  if (/给我放(?!.*(?:歌|音乐|曲|语音|音频|鸽子|假|手)).{1,24}/.test(text)) {
    return true;
  }
  return false;
}

export function buildLocalImagePromptFromTopic(
  userText: string,
  activeChar: CharacterCard,
  chatMode: PromptMode,
  options?: { apiConfig?: ApiConfig }
): { prompt: string; caption: string } {
  if (options?.apiConfig && isNaiConfigured(options.apiConfig)) {
    const includeNl =
      options.apiConfig.imageNaturalLanguage ??
      naiSupportsNaturalLanguage(options.apiConfig.imageModel);
    return buildNaiLocalTagsPrompt({
      userText,
      char: activeChar,
      chatMode,
      includeNaturalLanguage: includeNl,
    });
  }

  const cleanedTopic = userText
    .replace(/(?:请你|麻烦你|能不能|可以|帮我|给我|顺便|现在)?(?:发一张|发个|发张|拍一张|拍张|拍个|来一张|来张|画一张|画个|画张|生成一张|生成|制作一张|做一张|放一张|放张|放个|给我放|给我看|让我看|发过来|发给我|看看|想看|一下|过来)/g, '')
    .replace(/(?:的?图片|的?照片|的?插画|的?壁纸|的?图|吧|好不好|吗|呀|呢|啦)/g, '')
    .trim();

  const isSelfOrPortrait = !cleanedTopic || /(自拍|你|本人|现在|在干嘛|近照|样子|头像|穿搭|侧脸|人像)/.test(cleanedTopic);
  const genderDesc =
    activeChar.gender === 'female'
      ? 'young East Asian woman'
      : activeChar.gender === 'male'
        ? 'young handsome East Asian man'
        : 'charming young East Asian character';
  const appearanceDesc = activeChar.appearance?.trim()
    ? activeChar.appearance.trim()
    : activeChar.gender === 'female'
      ? 'soft dark wavy hair, gentle expressive eyes, cozy casual outfit'
      : 'neat dark hair, clear gentle eyes, relaxed stylish knitwear';
  const isNight = new Date().getHours() >= 19 || new Date().getHours() < 6;
  const lighting = isNight
    ? 'soft warm indoor ambient lamp lighting, cozy evening atmosphere'
    : 'natural soft window daylight, clean airy tones';

  if (isSelfOrPortrait) {
    const stylePrefix =
      chatMode === 'novel'
        ? 'Cinematic romantic editorial portrait photography'
        : 'Authentic candid smartphone selfie photography';
    return {
      prompt: `${stylePrefix} of a ${genderDesc} (${activeChar.name}), ${appearanceDesc}, looking warmly at the viewer, ${lighting}, shallow depth of field, high detail, natural film grain`,
      caption: cleanedTopic ? `${activeChar.name} · ${cleanedTopic}` : `${activeChar.name} 的实时画面`,
    };
  }

  return {
    prompt: `${chatMode === 'novel' ? 'Cinematic atmospheric illustration photography' : 'Aesthetic high-resolution photography'} of ${cleanedTopic}, ${lighting}, rich texture, refined composition, crisp details, 8k quality`,
    caption: cleanedTopic,
  };
}

export function generateLocalReplyDetailed(
  state: AppState,
  userText: string,
  options?: {
    overrideChar?: CharacterCard;
    chatMode?: PromptMode;
    includeThoughtChain?: boolean;
  }
): { text: string; thoughtContent?: string } {
  const activeChar = resolveActiveCharacter(state, options?.overrideChar);
  const { memories } = state;
  const nick = activeChar.userNickname || state.userProfile?.name || '你';
  const text = userText.trim().toLowerCase();
  const nowHour = new Date().getHours();
  const period = getTimePeriodLabel(nowHour);
  const chatMode = options?.chatMode || activeChar.chatDisplayMode || 'wechat';

  const charMemories = memories.filter(
    m => m.characterId === activeChar.id || m.characterId === 'global'
  );
  const randomMemory = charMemories.length > 0 ? charMemories[Math.floor(Math.random() * charMemories.length)].content : '';

  const buildThought = (hint: string) =>
    options?.includeThoughtChain
      ? `【${activeChar.name} 心境推演】${chatMode === 'novel' ? '当前正在推进小说剧情场景，' : `现在是${period}，`}${nick}刚刚说了「${userText.slice(0, 26)}」。结合自身性格（${(activeChar.personality || '温柔随和').slice(0, 24)}），我决定${hint}${randomMemory ? `，脑海里同时掠过曾记下的“${randomMemory.slice(0, 24)}”` : ''}。`
      : undefined;

  if (detectUserImageRequest(userText)) {
    const imgDraft = buildLocalImagePromptFromTopic(userText, activeChar, chatMode, {
      apiConfig: state.apiConfig,
    });
    if (chatMode === 'novel') {
      return {
        text: `${activeChar.name}顺着你的目光停顿了半秒，唇角微弯。\n\n“看吧，就是这一幕。” [IMAGE:${imgDraft.prompt}|${imgDraft.caption}]`,
        thoughtContent: buildThought('顺应对方此刻的心意自然回应'),
      };
    }
    return {
      text: `给你看看~ [IMAGE:${imgDraft.prompt}|${imgDraft.caption}]`,
      thoughtContent: buildThought('顺应对方要求自然发图回应'),
    };
  }

  if (/(天气|气温|几度|下雨|带伞|预报|weather)/i.test(text) && chatMode !== 'novel') {
    const cityMatch = userText.match(/([\u4e00-\u9fa5]{2,8}?)(?:今天|明天|现在|这几天|的)?(?:天气|气温|温度|预报)/);
    const city = (cityMatch?.[1] || '北京').replace(/^(查|查一下|看看|帮我查|问一下|请问|今天|明天|现在)/g, '').trim() || '北京';
    return {
      text: `帮你查一下${city}现在的实时天气，出门记得留意温度变化呀~ [WEATHER:${city}]`,
      thoughtContent: buildThought(`帮对方查询${city}的实时天气卡片`),
    };
  }

  if (chatMode === 'novel') {
    const novelScene =
      /(想你|喜欢|爱|抱|亲)/.test(text)
        ? `柔和的室内光线从窗檐斜斜落进来，空气里像是浮着一层极轻的微尘。${activeChar.name}停下指尖的动作，抬眸望向你，眼底原本克制的神色微微晃动了一下。\n\n“${nick}，你总是这样毫无预兆地说出让人措手不及的话。”他向前半步，衣袖带着熟悉的温度轻轻掠过你的手腕，尾音压得很低，像怕惊散这一刻的安静，“我也一样，比你以为的还要想你。”`
        : /(累|烦|难过|伤心|emo|委屈|哭|困)/.test(text)
        ? `房间里只留了一盏暖橘色的小灯。听完你的话，${activeChar.name}眉梢轻蹙，没有立刻讲什么大道理，只是自然地倾身过来，伸手轻轻替你理平被风吹乱的发梢。\n\n“先别硬撑着了。”他的掌心带着沉稳的热度，声音像安静夜风里慢慢沉下来的水，“把不开心的事都放在这里，只要好好歇着就好，剩下的有我陪你。”`
        : `窗边的光影安静地铺在桌面上。${activeChar.name}微不可察地弯了下唇角，视线在你脸上停留了两秒，才慢条斯理地收回目光。\n\n“${nick}，”他轻轻敲了敲桌面，语气里带着几分只有面对你时才会流露的纵容，“既然你开口了，那接下来不管你想去哪里、或者想做些什么，我都奉陪到底。”`;
    return {
      text: novelScene,
      thoughtContent: buildThought('用沉浸式小说情景描写来细腻回应对方'),
    };
  }

  let reply = '';
  let thoughtHint = '用轻松自然的微信口吻回复并拉近距离';

  const matchedTutorial =
    activeChar.id === 'char_test_assistant'
      ? WEIMIAN_TUTORIAL_TOPICS.find(t => t.pattern.test(text))
      : undefined;

  if (
    activeChar.id === 'char_test_assistant' &&
    /(测试|功能清单|你能干嘛|怎么测|菜单|教程|说明书|新手|怎么用|帮助|未眠|guide|help|test)/i.test(text) &&
    !/(发个?语音|唱首歌|唱段歌|发个?红包|转点钱|发个?朋友圈|删掉朋友圈|写段?代码|做个?小工具|换套?主题)/i.test(text)
  ) {
    if (matchedTutorial && !/(测试|功能清单|菜单|总览|全部教程|怎么测)/i.test(text)) {
      thoughtHint = `为玩家解答「未眠」APP 关于${matchedTutorial.title}的操作教程`;
      reply = `【未眠教程 · ${matchedTutorial.title}】\n${matchedTutorial.guide}\n\n还想了解其他设置，直接问我（比如“怎么调纯透明”、“怎么建采样预设”、“怎么选男声音色”）就行~`;
    } else {
      thoughtHint = '作为「未眠」APP 内置小助手，展示完整教程目录与功能测试指令';
      reply = `欢迎来到「未眠」！我是内置教程与功能测试小助手~你可以随时这样问我或测试：\n\n📖【内置教程直达】（直接回复关键词即可看详细步骤）\n· 怎么连 API / 存预设 / 识图？\n· 怎么配置自定义唱歌音乐 API 与拉取模型？\n· 怎么用实时连麦通话、自动挂断、静音和听筒？\n· 怎么用聊天「按住说话」和翻译兜底？\n· 怎么调纯透明美化与开机动画？\n· 怎么用「库」插件与防晕车锁？\n· 怎么全量备份或用 6 位转移码迁移（含库插件数据）？\n· 怎么用世界书、预设破限与不定时主动发消息？\n\n🧪【一键功能测试】\n发“发语音 / 唱首歌 / 发红包 / 转点钱 / 发朋友圈 / 拍一拍 / 写个倒计时 / 换套粉色主题”我都能当场演示给你看！ [POKE] [MEME:收到收到]`;
    }
  } else if (matchedTutorial && /(怎么|如何|教程|在哪|设置|步骤|为什么|不行|失效)/.test(text)) {
    thoughtHint = `为玩家详细讲解「未眠」APP 的${matchedTutorial.title}`;
    reply = `【未眠教程 · ${matchedTutorial.title}】\n${matchedTutorial.guide}`;
  } else if (/(删除|删掉|移除|撤回).{0,8}(朋友圈|动态)/.test(text)) {
    thoughtHint = '应对方请求删掉自己发过的朋友圈动态';
    const rawQuery = userText
      .replace(/(?:请|帮我|把|那条|刚发的|刚才的|最新的|你的|自己)?(?:删除|删掉|移除|撤回)/g, '')
      .replace(/(?:朋友圈|动态|吧|好不好|吗|啦|了)/g, '')
      .trim();
    const targetQuery = rawQuery || '最新';
    reply = `好，已经把那条朋友圈删掉啦~ [DELETE_MOMENT:${targetQuery}]`;
  } else if (/(发个|发条|发一条|写个|发一下|帮我发).*朋友圈/.test(text)) {
    thoughtHint = '顺着聊天话题去发一条真实感满满的朋友圈';
    const rawTopic = userText
      .replace(/(?:帮我|去|给我|顺便)?(?:发个|发条|发一条|写个|发一下)?(?:关于)?/g, '')
      .replace(/的?朋友圈.*/g, '')
      .trim();
    const momentCopy = rawTopic
      ? `${period}刚好聊起${rawTopic}，突然很想记录下来，和某人想到一块去了。`
      : `${period}的阳光和风都刚刚好，刚聊完天心情特别明朗，顺手记一笔。`;
    const momentImgPrompt = isNaiConfigured(state.apiConfig)
      ? `no humans, scenery, cozy lifestyle, ${nowHour >= 19 || nowHour < 6 ? 'night, warm indoor lamp' : 'day, soft sunlight'}, bokeh, depth of field`
      : `aesthetic lifestyle photography matching ${rawTopic || period} mood, soft warm natural light`;
    reply = `好呀，刚发了一条朋友圈，你快刷一下看看~ [MOMENT:${momentCopy}|${momentImgPrompt}]`;
  } else if (/(唱歌|唱首歌|唱段歌|唱一首|听你唱)/.test(text)) {
    thoughtHint = '给对方轻轻唱一小段贴合当下心情的歌';
    reply = `[SING:写给${nick}的小夜曲|温柔木吉他清唱]月光悄悄落在窗沿上\n你的消息比晚风还要轻\n别怕路长也别怕夜晚太静\n我一直都在你转身就能听见的地方\n唱一首只有我们知道的歌给你听[/SING]`;
  } else if (/(红包|转点钱|请我喝|奶茶钱|零花钱|V我)/i.test(text)) {
    const useTransfer = /(转|钱|花)/.test(text) && Math.random() > 0.45;
    thoughtHint = '大方地发一笔小红包或转账宠一宠对方';
    reply = useTransfer
      ? `拿去买点自己喜欢的吃，别太省着，不够再跟我说 (｡･ω･｡) [TRANSFER:88.88:请${nick}买点喜欢的]`
      : `诺，小红包拿好，今日份奶茶我包了~ [RED_PACKET:52.00:给${nick}的小红包]`;
  } else if (/(语音|说句话|发语音|听你声音|叫一声)/.test(text)) {
    thoughtHint = '直接发一条温柔的语音条让对方听听声音';
    reply = `[VOICE] ${nick}，我在听呢，现在${period}了，记得别太累，多照顾好自己。`;
  } else if (/^(在吗|早|早上好|晚安|嗨|哈喽|hello|hi|在干嘛|在干什么)/i.test(text)) {
    if (nowHour >= 23 || nowHour < 5) {
      thoughtHint = '提醒对方夜深了早点休息，语气带点关切与宠溺';
      reply = `都这么晚（${period}）了怎么还没睡？快点钻被窝里休息 (¦3[▓▓] [MEME:晚安困困]`;
    } else {
      const greetings = [
        `在呢，${period}好呀，怎么突然找我了，${nick}？(｡･ω･｡) [MEME:暗中观察]`,
        '（刚拿起手机看了眼屏幕）刚忙完手头的事。怎么了？[MEME:收到收到]',
        `一直都在呢，${period}过得怎么样？✨`,
        '嗯？正想着你呢，消息就弹出来了 (*/ω＼*) [MEME:贴贴]',
      ];
      reply = greetings[Math.floor(Math.random() * greetings.length)];
    }
  } else if (/(想你|喜欢你|爱你|抱抱|亲亲)/.test(text)) {
    thoughtHint = '嘴上有一点害羞，但还是想直白把思念传递过去';
    if (Math.random() < 0.28) {
      reply = `[VOICE] 笨蛋，大${period}的突然说这种话，我也很想你呀。`;
    } else {
      const sweetReplies = [
        '（消息界面停顿了几秒）……突然说这个干嘛，怪让人不好意思的 (*/ω＼*) 我也在想你。[MEME:给你比心]',
        `知道了知道了，${nick}今天怎么这么黏人？（嘴角偷偷扬了下）过来给你抱一下 (づ｡◕‿‿◕｡)づ [MEME:贴贴]`,
        '哼，算你还有点良心，没把我忘在脑后 ✧(≖ ◡ ≖✿)',
        '笨蛋……好啦，我也很想你。下次见面再好好抱一抱 ♥',
      ];
      reply = sweetReplies[Math.floor(Math.random() * sweetReplies.length)];
    }
  } else if (/(累|烦|难过|伤心|emo|被骂|委屈|好困|哭)/.test(text)) {
    thoughtHint = '立刻软下语气去哄对方、给予陪伴和安抚';
    if (Math.random() < 0.25) {
      reply = `别委屈了，转你一点小零钱买杯热饮暖暖身子，先听话好好歇会儿 (つд⊂) [RED_PACKET:28.88:不许难过，开心一点]`;
    } else {
      const comfortReplies = [
        `怎么了？谁惹我们${nick}不高兴了？跟我说说，我替你出气！(╯°□°)╯︵ ┻━┻ [MEME:摸摸头]`,
        '（皱了皱眉）摸摸头。累了就先放下所有事情，好好休息一下，有我在呢 (っ˘̩╭╮˘̩)っ [MEME:摸摸头]',
        '别难过了，喝口温水深呼吸一口。要不要跟我通个电话？🥺',
        '不管发生什么，我都会一直在你这边。别一个人硬撑着，听话 [MEME:贴贴]',
      ];
      reply = comfortReplies[Math.floor(Math.random() * comfortReplies.length)];
    }
  } else if (/(吃了没|吃了吗|吃饭|吃午饭|吃晚饭|好饿|下雨|天气)/.test(text)) {
    const dailyReplies = [
      '吃过了。你呢？别为了忙事情又不好好吃饭，胃疼起来看你怎么办 (｡•́︿•̀｡)',
      '正准备去吃点东西。你想吃什么？要不要我给你点份热奶茶？☕',
      '出门记得带伞，注意添减衣服，别着凉了还要我操心呀~',
    ];
    reply = dailyReplies[Math.floor(Math.random() * dailyReplies.length)];
  } else if (/(美化|主题|皮肤|配色|壁纸风格|换肤)/.test(text)) {
    const isDark = /(夜|黑|暗|深|赛博|酷)/.test(text);
    const isPink = /(粉|樱花|甜|少女|浪漫)/.test(text);
    const presetJson = isDark
      ? {
          gradientStart: '#0f172a',
          gradientMid: '#1e1b4b',
          gradientEnd: '#1e293b',
          pureTransparent: true,
          userBubbleColor: '#6366f1',
          charBubbleColor: '#1e293b',
          bubbleTextColor: '#ffffff',
          charBubbleTextColor: '#f1f5f9',
          titleColor: '#f8fafc',
          subtitleColor: '#cbd5e1',
          navTextColor: '#e2e8f0',
          inputBgColor: '#0f172a',
          inputBgOpacity: 0.42,
          inputTextColor: '#f8fafc',
          bubbleBorderColor: 'rgba(148,163,184,0.35)',
          bubbleBorderRadius: 18,
          bubbleGlassOpacity: 0.28,
          glassOpacity: 0.14,
          glassBlurPx: 0,
        }
      : isPink
        ? {
            gradientStart: '#ffd6e7',
            gradientMid: '#ffeef8',
            gradientEnd: '#e0d4ff',
            pureTransparent: true,
            userBubbleColor: '#ec4899',
            charBubbleColor: '#ffffff',
            bubbleTextColor: '#ffffff',
            charBubbleTextColor: '#3f1d38',
            titleColor: '#3f1d38',
            subtitleColor: '#834b74',
            navTextColor: '#581c4f',
            inputBgColor: '#ffffff',
            inputBgOpacity: 0.45,
            inputTextColor: '#3f1d38',
            bubbleBorderColor: 'rgba(244,114,182,0.38)',
            bubbleBorderRadius: 20,
            bubbleGlassOpacity: 0.35,
            glassOpacity: 0.15,
            glassBlurPx: 0,
          }
        : {
            gradientStart: '#c7e9ff',
            gradientMid: '#e8dcff',
            gradientEnd: '#ffd9ec',
            pureTransparent: true,
            userBubbleColor: '#3b82f6',
            charBubbleColor: '#ffffff',
            bubbleTextColor: '#ffffff',
            charBubbleTextColor: '#0f172a',
            titleColor: '#0f172a',
            subtitleColor: '#475569',
            navTextColor: '#1e293b',
            inputBgColor: '#ffffff',
            inputBgOpacity: 0.42,
            inputTextColor: '#0f172a',
            bubbleBorderColor: 'rgba(255,255,255,0.68)',
            bubbleBorderRadius: 18,
            bubbleGlassOpacity: 0.32,
            glassOpacity: 0.14,
            glassBlurPx: 0,
          };

    reply = `好呀，按你的喜好调了一套全套通透主题配色，已经收入库，点击「应用到应用」就能立刻生效：\n\`\`\`theme\n/* title: ${activeChar.name}定制通透主题 */\n${JSON.stringify(presetJson, null, 2)}\n\`\`\``;
  } else if (/(写个代码|写段代码|编程|小工具|网页|小游戏|倒计时|代码文件|小组件|html|css)/i.test(text)) {
    const wantsTimer = /(倒计时|计时|番茄|专注|时钟)/.test(text);
    const wantsGame = /(游戏|抽签|转盘|决定|猜|骰子)/.test(text);
    if (wantsTimer) {
      reply = `给你写了一个可以直接计时和列待办的「专注番茄钟」，已经放到库里，预览或固定到屏幕就能直接点按操作：\n\`\`\`html\n<!-- title: ${activeChar.name} · 专注番茄组件 -->\n<!DOCTYPE html>\n<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}body{margin:0;padding:12px;font-family:system-ui,-apple-system,sans-serif;background:linear-gradient(135deg,#e0f2fe,#ede9fe);color:#0f172a;min-height:100vh}.box{background:rgba(255,255,255,.78);backdrop-filter:blur(12px);border:1px solid rgba(255,255,255,.9);border-radius:16px;padding:12px;box-shadow:0 8px 24px rgba(15,23,42,.06)}.top{display:flex;align-items:center;justify-content:space-between;gap:8px}.time{font-size:28px;font-weight:700;letter-spacing:1px;font-variant-numeric:tabular-nums}.btns{display:flex;gap:6px;flex-wrap:wrap}button{border:0;border-radius:10px;padding:6px 10px;font-size:12px;font-weight:600;cursor:pointer;background:#0f172a;color:#fff}button.ghost{background:rgba(15,23,42,.08);color:#334155}.modes{display:flex;gap:6px;margin:8px 0}.modes button.active{background:#0284c7;color:#fff}.todo{margin-top:10px;display:flex;gap:6px}input{flex:1;min-width:0;border:1px solid #cbd5e1;border-radius:10px;padding:6px 9px;font-size:12px;outline:none}ul{list-style:none;margin:8px 0 0;padding:0;max-height:90px;overflow:auto}li{display:flex;align-items:center;justify-content:space-between;padding:5px 8px;border-radius:8px;background:rgba(255,255,255,.7);margin-bottom:4px;font-size:12px;cursor:pointer}li.done span{text-decoration:line-through;color:#94a3b8}</style></head><body><div class="box"><div class="top"><div><div style="font-size:11px;color:#64748b">${activeChar.name} 陪你专注中</div><div id="clock" class="time">25:00</div></div><div class="btns"><button id="toggle">开始</button><button id="reset" class="ghost">重置</button></div></div><div class="modes"><button class="ghost active" onclick="setMin(25,this)">25分</button><button class="ghost" onclick="setMin(15,this)">15分</button><button class="ghost" onclick="setMin(5,this)">休息5分</button></div><div class="todo"><input id="inp" placeholder="写下此刻要完成的一件事..."/><button onclick="addTask()">添加</button></div><ul id="list"></ul></div><script>let base=1500,left=1500,tm=null;const ck=document.getElementById('clock'),tg=document.getElementById('toggle'),rs=document.getElementById('reset'),ls=document.getElementById('list'),inp=document.getElementById('inp');function fmt(s){return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')}function render(){ck.textContent=fmt(left)}function setMin(m,btn){clearInterval(tm);tm=null;tg.textContent='开始';base=m*60;left=base;render();document.querySelectorAll('.modes button').forEach(b=>b.classList.remove('active'));btn.classList.add('active')}tg.onclick=()=>{if(tm){clearInterval(tm);tm=null;tg.textContent='继续';return}tg.textContent='暂停';tm=setInterval(()=>{if(left>0){left--;render()}else{clearInterval(tm);tm=null;tg.textContent='完成!';}},1000)};rs.onclick=()=>{clearInterval(tm);tm=null;left=base;tg.textContent='开始';render()};function addTask(){const v=inp.value.trim();if(!v)return;const li=document.createElement('li');li.innerHTML='<span>'+v.replace(/</g,'&lt;')+'</span><small style="color:#94a3b8">点击划掉</small>';li.onclick=()=>li.classList.toggle('done');ls.prepend(li);inp.value=''}inp.addEventListener('keydown',e=>{if(e.key==='Enter')addTask()});render();</script></body></html>\n\`\`\``;
    } else if (wantsGame) {
      reply = `给你做了个超实用又好玩的「今天听谁的 · 抽签转盘」，已经存进库里啦，可以直接点进去玩或固定在屏幕上：\n\`\`\`html\n<!-- title: ${activeChar.name} · 灵感决策抽签器 -->\n<!DOCTYPE html>\n<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}body{margin:0;padding:12px;font-family:system-ui,-apple-system,sans-serif;background:linear-gradient(135deg,#fce7f3,#e0e7ff);color:#1e293b;min-height:100vh}.card{background:rgba(255,255,255,.82);border-radius:16px;padding:12px;border:1px solid #fff;box-shadow:0 8px 24px rgba(15,23,42,.06)}.res{padding:12px;border-radius:12px;background:#0f172a;color:#fff;text-align:center;font-weight:700;font-size:15px;margin:8px 0;min-height:44px;display:flex;align-items:center;justify-content:center}.tags{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.tag{background:rgba(99,102,241,.12);color:#3730a3;padding:4px 9px;border-radius:8px;font-size:11px;display:inline-flex;align-items:center;gap:4px}.tag b{cursor:pointer;color:#be123c}.row{display:flex;gap:6px}input{flex:1;min-width:0;border:1px solid #cbd5e1;border-radius:10px;padding:6px 9px;font-size:12px;outline:none}button{border:0;border-radius:10px;padding:7px 12px;font-size:12px;font-weight:600;cursor:pointer;background:#4f46e5;color:#fff}.go{width:100%;margin-top:6px;background:linear-gradient(90deg,#ec4899,#6366f1)}</style></head><body><div class="card"><div style="font-size:12px;font-weight:700">选不出来？让 ${activeChar.name} 帮你摇一个</div><div id="res" class="res">点击下方开始随机抽选</div><div id="tags" class="tags"></div><div class="row"><input id="inp" placeholder="新增选项（如：喝奶茶/散步/看电影）"/><button onclick="addOpt()">加一项</button></div><button class="go" onclick="spin()">🎲 开始随机抽取</button></div><script>let opts=['去散步吹吹风','喝一杯冰美式','一起听歌聊天','吃顿好的犒劳自己'];const tg=document.getElementById('tags'),rs=document.getElementById('res'),inp=document.getElementById('inp');function draw(){tg.innerHTML='';opts.forEach((o,i)=>{const s=document.createElement('span');s.className='tag';s.innerHTML=o.replace(/</g,'&lt;')+' <b onclick="delOpt('+i+')">×</b>';tg.appendChild(s)})}window.delOpt=i=>{if(opts.length<=1)return;opts.splice(i,1);draw()};window.addOpt=()=>{const v=inp.value.trim();if(!v)return;opts.push(v);inp.value='';draw()};window.spin=()=>{let n=0;const iv=setInterval(()=>{rs.textContent=opts[Math.floor(Math.random()*opts.length)];if(++n>14){clearInterval(iv);const win=opts[Math.floor(Math.random()*opts.length)];rs.textContent='✨ 就决定是：'+win}},65)};inp.addEventListener('keydown',e=>{if(e.key==='Enter')addOpt()});draw();</script></body></html>\n\`\`\``;
    } else {
      reply = `给你做好了一个多功能的「日常手账 · 心情与待办面板」，已放进库里，可以直接切换标签、添加计划、记录今日状态或计算小账：\n\`\`\`html\n<!-- title: ${activeChar.name} · 互动手账小组件 -->\n<!DOCTYPE html>\n<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}body{margin:0;padding:12px;font-family:system-ui,-apple-system,sans-serif;background:linear-gradient(135deg,#e0f2fe,#fce7f3);color:#0f172a;min-height:100vh}.panel{background:rgba(255,255,255,.82);backdrop-filter:blur(12px);border:1px solid #fff;border-radius:16px;padding:12px;box-shadow:0 8px 24px rgba(15,23,42,.06)}.tabs{display:flex;gap:6px;margin-bottom:10px}.tabs button{flex:1;border:0;padding:6px;border-radius:10px;font-size:11px;font-weight:600;cursor:pointer;background:rgba(15,23,42,.06);color:#475569}.tabs button.on{background:#0f172a;color:#fff}.moods{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:8px}.mood{border:1px solid #e2e8f0;background:#fff;border-radius:10px;padding:6px 4px;font-size:11px;text-align:center;cursor:pointer}.mood.on{border-color:#0284c7;background:#e0f2fe;font-weight:700}.row{display:flex;gap:6px}input{flex:1;min-width:0;border:1px solid #cbd5e1;border-radius:10px;padding:6px 8px;font-size:12px;outline:none}.btn{border:0;border-radius:10px;padding:6px 12px;background:#0284c7;color:#fff;font-size:12px;font-weight:600;cursor:pointer}ul{list-style:none;margin:8px 0 0;padding:0;max-height:110px;overflow:auto}li{display:flex;justify-content:space-between;align-items:center;font-size:12px;padding:6px 8px;background:rgba(255,255,255,.8);border-radius:8px;margin-bottom:4px;cursor:pointer}li.done span{text-decoration:line-through;color:#94a3b8}</style></head><body><div class="panel"><div class="tabs"><button class="on" onclick="sw('mood',this)">心情手账</button><button onclick="sw('calc',this)">快速计算</button></div><div id="v-mood"><div class="moods"><div class="mood on" onclick="pick(this,'开心 ✨')">✨ 开心</div><div class="mood" onclick="pick(this,'想你 💗')">💗 想你</div><div class="mood" onclick="pick(this,'有点累 ☁️')">☁️ 有点累</div><div class="mood" onclick="pick(this,'元气满满 🔥')">🔥 元气</div></div><div class="row"><input id="note" placeholder="记一句和 ${activeChar.name} 的今日小事..."/><button class="btn" onclick="addNote()">记下</button></div><ul id="notes"></ul></div><div id="v-calc" style="display:none"><div class="row"><input id="expr" placeholder="输入算式如 52*3+18.8"/><button class="btn" onclick="calc()">等于</button></div><div id="cres" style="margin-top:8px;padding:8px 10px;border-radius:10px;background:#f8fafc;font-size:13px;font-weight:700">结果：0</div></div></div><script>let curMood='开心 ✨';function sw(t,b){document.querySelectorAll('.tabs button').forEach(x=>x.classList.remove('on'));b.classList.add('on');document.getElementById('v-mood').style.display=t==='mood'?'block':'none';document.getElementById('v-calc').style.display=t==='calc'?'block':'none'}function pick(el,m){curMood=m;document.querySelectorAll('.mood').forEach(x=>x.classList.remove('on'));el.classList.add('on')}function addNote(){const el=document.getElementById('note'),v=el.value.trim();if(!v)return;const li=document.createElement('li');li.innerHTML='<span>['+curMood+'] '+v.replace(/</g,'&lt;')+'</span><small style="color:#94a3b8">完成</small>';li.onclick=()=>li.classList.toggle('done');document.getElementById('notes').prepend(li);el.value=''}function calc(){const raw=document.getElementById('expr').value.replace(/[^0-9+\-*/(). ]/g,'');try{const val=Function('return ('+(raw||'0')+')')();document.getElementById('cres').textContent='结果：'+val}catch{document.getElementById('cres').textContent='算式格式有误'}}document.getElementById('note').addEventListener('keydown',e=>{if(e.key==='Enter')addNote()});</script></body></html>\n\`\`\``;
    }
  } else if (/(还记得|你记得|约定|我们)/.test(text) && randomMemory) {
    thoughtHint = '从海马体记忆里调取出对方提到的旧约定';
    reply = `我当然记得啊，比如之前我们关于"${randomMemory}"的事，我可一直都放在心上呢。${activeChar.catchphrase ? `（${activeChar.catchphrase}）` : ''} [MEME:收到收到]`;
  } else {
    const fallbackReplies = [
      `（看了眼消息，快速敲打键盘）${activeChar.catchphrase ? `${activeChar.catchphrase}，` : ''}收到啦。${nick}今天说话怎么奇奇怪怪的？不过挺可爱的 (｡･ω･｡) [MEME:尊嘟假嘟]`,
      `嗯哼，我知道了。现在是${period}，待会儿忙完了再好好聊聊~ [MEME:暗中观察]`,
      '好啦，你说的话我都仔细听着呢 (๑•̀ㅂ•́)و✧ [MEME:摸摸头]',
      '听到你这么说，我心里踏实多了。随时给我发消息就好 ヾ(≧▽≦*)o [MEME:好耶]',
      '随你开心就好，反正无论怎么样，我都陪着你 ╮(╯▽╰)╭ [MEME:躺平了]',
    ];
    reply = fallbackReplies[Math.floor(Math.random() * fallbackReplies.length)];
  }

  const finalReply =
    (activeChar.roleplayStyle || 'natural') === 'natural'
      ? stripBracketedDescriptions(reply) || reply
      : reply;

  return {
    text: finalReply,
    thoughtContent: buildThought(thoughtHint),
  };
}

/**
 * 本地模式回话引擎 (Local RP Engine)
 */
export function generateLocalReply(state: AppState, userText: string): string {
  return generateLocalReplyDetailed(state, userText).text;
}

/**
 * 自动记忆侦测与提取
 */
export function detectAutoMemory(userText: string): string | null {
  const match = userText.match(/(?:请|你)?(?:记住|别忘(?:记|了)|一定要记着|帮我记一下|约定好)[：:,\s]*(.+)/i);
  if (match && match[1]) {
    const content = match[1].trim();
    if (content.length >= 2 && content.length <= 120) {
      return content;
    }
  }
  return null;
}

function getMessageText(content: string | ChatContentPart[]): string {
  if (typeof content === 'string') return content;
  return content
    .map(p => (p.type === 'text' ? p.text : '[图片]'))
    .join(' ');
}

function parseDataUrl(dataUrl: string): { mimeType: string; base64: string } | null {
  const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!m) return null;
  return { mimeType: m[1], base64: m[2] };
}

async function ensureVisionSafeDataUrl(url: string): Promise<string> {
  if (!url || !url.startsWith('data:image/')) return url;
  if (url.startsWith('data:image/jpeg;base64,') && url.length <= 1_800_000) {
    return url;
  }
  if (typeof document === 'undefined') return url;
  try {
    const img = await loadDecodedImageElement(url);
    const maxSide = 1440;
    const rawW = img.naturalWidth || img.width || 512;
    const rawH = img.naturalHeight || img.height || 512;
    const scale = Math.min(1, maxSide / Math.max(rawW, rawH));
    const targetW = Math.max(1, Math.round(rawW * scale));
    const targetH = Math.max(1, Math.round(rawH * scale));
    const rendered = await renderImageToCanvasSafely(img, targetW, targetH, '#ffffff');
    if (!rendered.ctx || rendered.corruptDetected) return url;
    const result = rendered.canvas.toDataURL('image/jpeg', 0.9);
    return result.startsWith('data:image/jpeg') && result.length > 64 ? result : url;
  } catch {
    return url;
  }
}

function extractOpenAiContentString(rawContent: unknown): string {
  if (typeof rawContent === 'string') return rawContent;
  if (Array.isArray(rawContent)) {
    return rawContent
      .map(part => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object') {
          const obj = part as Record<string, unknown>;
          if (typeof obj.text === 'string') return obj.text;
          if (typeof obj.content === 'string') return obj.content;
        }
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }
  return '';
}

function parseLlmRawPayload(
  rawText: string,
  apiType: ApiProviderType
): { replyText: string; collectedThoughts: string[]; truncated: boolean } {
  const cleanedRaw = String(rawText || '').replace(/^\uFEFF/, '').trim();
  const collectedThoughts: string[] = [];
  let replyText = '';
  let truncated = false;

  if (!cleanedRaw) {
    return { replyText: '', collectedThoughts, truncated: false };
  }

  // 1) 兼容公益站 / 中转站强制返回的 SSE (text/event-stream) 流式文本
  const lines = cleanedRaw.split(/\r?\n/);
  const dataLines = lines.filter(l => /^data:/i.test(l.trim()));
  if (dataLines.length > 0 && !cleanedRaw.startsWith('{') && !cleanedRaw.startsWith('[')) {
    let sseReply = '';
    let sseThought = '';
    let sseJsonFallback = '';
    for (const rawLine of dataLines) {
      const payloadStr = rawLine.trim().replace(/^data:\s*/i, '').trim();
      if (!payloadStr || payloadStr === '[DONE]') continue;
      let chunk: Record<string, unknown> | null = null;
      try {
        chunk = JSON.parse(payloadStr) as Record<string, unknown>;
      } catch {
        // 某些非标准流式接口直接返回纯文本片段
        if (!payloadStr.startsWith('{') && !payloadStr.startsWith('[')) {
          sseReply += payloadStr;
        }
        continue;
      }
      if (!chunk || typeof chunk !== 'object') continue;

      const choices = Array.isArray(chunk.choices) ? (chunk.choices as Record<string, unknown>[]) : [];
      const firstChoice = choices[0];
      if (firstChoice) {
        const finish = String(firstChoice.finish_reason || '').toLowerCase();
        if (finish === 'length' || finish === 'max_tokens') truncated = true;
        const delta = (firstChoice.delta && typeof firstChoice.delta === 'object'
          ? (firstChoice.delta as Record<string, unknown>)
          : null);
        const msg = (firstChoice.message && typeof firstChoice.message === 'object'
          ? (firstChoice.message as Record<string, unknown>)
          : null);

        const dReason = delta?.reasoning_content ?? delta?.reasoning ?? delta?.thinking;
        if (typeof dReason === 'string') sseThought += dReason;
        const mReason = msg?.reasoning_content ?? msg?.reasoning ?? msg?.thinking;
        if (typeof mReason === 'string' && !sseThought) sseThought = mReason;

        const dContent = extractOpenAiContentString(delta?.content);
        if (dContent) sseReply += dContent;
        else if (typeof delta?.text === 'string') sseReply += delta.text;

        const mContent = extractOpenAiContentString(msg?.content);
        if (mContent && !sseReply) sseJsonFallback = mContent;
        else if (typeof firstChoice.text === 'string' && !dContent) sseReply += firstChoice.text;
      } else if (chunk.type === 'content_block_delta' && chunk.delta && typeof chunk.delta === 'object') {
        const delta = chunk.delta as Record<string, unknown>;
        if (delta.type === 'thinking_delta' && typeof delta.thinking === 'string') {
          sseThought += delta.thinking;
        } else if (typeof delta.text === 'string') {
          sseReply += delta.text;
        }
      } else if (Array.isArray(chunk.candidates)) {
        const cand = chunk.candidates[0] as { finishReason?: string; content?: { parts?: Array<{ thought?: boolean; text?: string }> } } | undefined;
        if (cand?.finishReason === 'MAX_TOKENS') truncated = true;
        for (const p of cand?.content?.parts || []) {
          if (p?.thought && p.text) sseThought += p.text;
          else if (!p?.thought && p.text) sseReply += p.text;
        }
      } else if (chunk.message && typeof chunk.message === 'object') {
        const msg = chunk.message as Record<string, unknown>;
        const c = extractOpenAiContentString(msg.content);
        if (c) sseReply += c;
      } else if (typeof chunk.response === 'string') {
        sseReply += chunk.response;
      }
    }

    if (sseThought.trim()) collectedThoughts.push(sseThought.trim());
    replyText = (sseReply || sseJsonFallback).trim();
    return { replyText, collectedThoughts, truncated };
  }

  // 2) 标准 JSON 解析（兼容多层 data 包装与非标准中转字段）
  let data: Record<string, unknown> | null = null;
  try {
    const parsed = JSON.parse(cleanedRaw);
    if (parsed && typeof parsed === 'object') {
      const top = parsed as Record<string, unknown>;
      // 部分公益站包装 { code: 0, data: { choices: [...] } }
      data =
        !top.choices &&
        !top.candidates &&
        !Array.isArray(top.content) &&
        top.data &&
        typeof top.data === 'object' &&
        !Array.isArray(top.data)
          ? (top.data as Record<string, unknown>)
          : top;
    }
  } catch {
    // 非 JSON 纯文本兜底
    if (cleanedRaw && !/^</.test(cleanedRaw)) {
      replyText = cleanedRaw;
    }
    return { replyText, collectedThoughts, truncated };
  }

  if (!data) {
    return { replyText: '', collectedThoughts, truncated };
  }

  const contentArr = Array.isArray(data.content) ? (data.content as Array<{ type?: string; text?: string; thinking?: string }>) : null;
  if ((apiType === 'claude' || (contentArr && !data.choices)) && contentArr) {
    truncated = data.stop_reason === 'max_tokens';
    contentArr.forEach(b => {
      if (b?.type === 'thinking' && b.thinking) collectedThoughts.push(b.thinking.trim());
      if (b?.type === 'text' && b.text) replyText += (replyText ? '\n' : '') + b.text.trim();
    });
    if (!replyText) replyText = contentArr[0]?.text?.trim() || '';
  } else if (Array.isArray(data.candidates)) {
    const firstCand = data.candidates[0] as {
      finishReason?: string;
      content?: { parts?: Array<{ thought?: boolean; text?: string }> };
    } | undefined;
    truncated = firstCand?.finishReason === 'MAX_TOKENS';
    const parts = firstCand?.content?.parts || [];
    parts.forEach(p => {
      if (p?.thought && p.text) collectedThoughts.push(p.text.trim());
      else if (!p?.thought && p.text) replyText += (replyText ? '\n' : '') + p.text.trim();
    });
    if (!replyText) replyText = firstCand?.content?.parts?.[0]?.text?.trim() || '';
  } else {
    const choices = Array.isArray(data.choices) ? (data.choices as Array<Record<string, unknown>>) : [];
    const firstChoice = choices[0];
    const finishReason = String(firstChoice?.finish_reason || '').toLowerCase();
    truncated = finishReason === 'length' || finishReason === 'max_tokens';
    const msg = (firstChoice?.message && typeof firstChoice.message === 'object'
      ? (firstChoice.message as Record<string, unknown>)
      : undefined);
    const delta = (firstChoice?.delta && typeof firstChoice.delta === 'object'
      ? (firstChoice.delta as Record<string, unknown>)
      : undefined);
    const topMsg = (data.message && typeof data.message === 'object'
      ? (data.message as Record<string, unknown>)
      : undefined);
    const reasoning =
      msg?.reasoning_content ||
      msg?.reasoning ||
      delta?.reasoning_content ||
      topMsg?.thinking ||
      '';
    if (typeof reasoning === 'string' && reasoning.trim()) {
      collectedThoughts.push(reasoning.trim());
    }
    replyText =
      extractOpenAiContentString(msg?.content).trim() ||
      extractOpenAiContentString(delta?.content).trim() ||
      extractOpenAiContentString(topMsg?.content).trim() ||
      (typeof firstChoice?.text === 'string' ? firstChoice.text.trim() : '') ||
      (typeof data.output_text === 'string' ? data.output_text.trim() : '') ||
      (typeof data.response === 'string' ? data.response.trim() : '') ||
      (typeof data.result === 'string' ? data.result.trim() : '') ||
      (typeof data.content === 'string' ? data.content.trim() : '');
  }

  return { replyText, collectedThoughts, truncated };
}

async function readResponseWithEarlySseDone(res: Response): Promise<string> {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (!ct.includes('text/event-stream') || !res.body || typeof res.body.getReader !== 'function') {
    return await res.text();
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let full = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        full += decoder.decode(value, { stream: true });
        if (/(?:^|\n)\s*data:\s*\[DONE\]\s*(?:\r?\n|$)/.test(full)) {
          try {
            await reader.cancel();
          } catch {
            // ignore cancel error
          }
          break;
        }
      }
    }
    full += decoder.decode();
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }
  return full;
}

async function performLlmRequestOnce(
  endpoint: string,
  apiType: ApiProviderType,
  model: string,
  apiKey: string,
  messages: LlmMessage[],
  params: {
    temperature: number;
    topP?: number;
    topK?: number;
    repetitionPenalty?: number;
    frequencyPenalty?: number;
    presencePenalty?: number;
    maxTokens?: number;
    stripThoughtTags?: boolean;
    allowThoughtOnly?: boolean;
    streamOutput?: boolean;
  },
  timeoutMs: number,
  overrideOpts?: { forceNonStream?: boolean; stripOptionalParams?: boolean }
): Promise<{ text: string; thoughtContent?: string; quickOptions?: string[]; catNotes?: MeowssiahNote[]; truncated?: boolean; hadOnlyThought?: boolean }> {
  const normalizedUrl = normalizeApiUrl(endpoint, apiType);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  const reqStart = Date.now();
  const cleanKey = apiKey.trim();
  const cleanModel = model.trim();

  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    let bodyObj: Record<string, unknown>;
    let fetchUrl = normalizedUrl;
    const isNativeGemini =
      apiType === 'gemini' &&
      normalizedUrl.includes('generativelanguage.googleapis.com') &&
      !normalizedUrl.includes('/chat/completions');
    const preferStream = params.streamOutput !== false && !overrideOpts?.forceNonStream;
    const useOpenAiCompatStream =
      apiType !== 'claude' && !isNativeGemini && preferStream;
    const useClaudeStream = apiType === 'claude' && preferStream;

    if (apiType === 'claude') {
      if (cleanKey) headers['x-api-key'] = cleanKey;
      headers['anthropic-version'] = '2023-06-01';
      if (useClaudeStream) {
        headers['Accept'] = 'text/event-stream, application/json';
      }
      const systemContent = messages
        .filter(m => m.role === 'system')
        .map(m => getMessageText(m.content))
        .join('\n\n');
      const convMessages = messages
        .filter(m => m.role !== 'system')
        .map(m => {
          const role = m.role === 'assistant' ? 'assistant' : 'user';
          if (typeof m.content === 'string') return { role, content: m.content };
          const parts = m.content.map(p => {
            if (p.type === 'text') return { type: 'text', text: p.text };
            const parsed = parseDataUrl(p.image_url.url);
            if (parsed) {
              return {
                type: 'image',
                source: { type: 'base64', media_type: parsed.mimeType, data: parsed.base64 },
              };
            }
            return { type: 'text', text: '[用户发送了一张图片]' };
          });
          return { role, content: parts };
        });
      bodyObj = {
        model: cleanModel || 'claude-3-5-sonnet-20241022',
        max_tokens: params.maxTokens || 2048,
        temperature: params.temperature ?? 0.75,
        stream: useClaudeStream,
        system: systemContent || undefined,
        messages: convMessages.length > 0 ? convMessages : [{ role: 'user', content: '你好' }],
      };
      if (!overrideOpts?.stripOptionalParams) {
        if (typeof params.topP === 'number') bodyObj.top_p = params.topP;
        if (typeof params.topK === 'number' && params.topK > 0) bodyObj.top_k = params.topK;
      }
    } else if (isNativeGemini) {
      const targetModel = (cleanModel || 'gemini-2.0-flash').replace(/^models\//i, '');
      if (!normalizedUrl.includes(':generateContent')) {
        fetchUrl = `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent`;
      }
      if (cleanKey) {
        fetchUrl += `?key=${encodeURIComponent(cleanKey)}`;
      }
      const systemText = messages
        .filter(m => m.role === 'system')
        .map(m => getMessageText(m.content))
        .join('\n\n');
      const contents = messages
        .filter(m => m.role !== 'system')
        .map(m => {
          const role = m.role === 'assistant' ? 'model' : 'user';
          if (typeof m.content === 'string') return { role, parts: [{ text: m.content }] };
          const parts = m.content.map(p => {
            if (p.type === 'text') return { text: p.text };
            const parsed = parseDataUrl(p.image_url.url);
            if (parsed) {
              return { inlineData: { mimeType: parsed.mimeType, data: parsed.base64 } };
            }
            return { text: '[用户发送了一张图片]' };
          });
          return { role, parts };
        });
      bodyObj = {
        systemInstruction: systemText ? { parts: [{ text: systemText }] } : undefined,
        contents: contents.length > 0 ? contents : [{ role: 'user', parts: [{ text: '你好' }] }],
        generationConfig: {
          temperature: params.temperature ?? 0.75,
          topP: params.topP ?? 0.9,
          maxOutputTokens: params.maxTokens || 2048,
          ...(typeof params.topK === 'number' && params.topK > 0 ? { topK: params.topK } : {}),
        },
      };
    } else {
      if (cleanKey) {
        headers['Authorization'] = `Bearer ${cleanKey}`;
      }
      if (useOpenAiCompatStream) {
        headers['Accept'] = 'text/event-stream, application/json';
      }
      const safeModel = cleanModel.replace(/^models\//i, '') || 'deepseek-chat';
      bodyObj = {
        model: safeModel,
        messages,
        stream: useOpenAiCompatStream,
        temperature: params.temperature ?? 0.75,
        max_tokens: params.maxTokens || 2048,
      };
      if (!overrideOpts?.stripOptionalParams) {
        if (typeof params.topP === 'number') {
          bodyObj.top_p = params.topP;
        }
        if (typeof params.frequencyPenalty === 'number' && params.frequencyPenalty !== 0) {
          bodyObj.frequency_penalty = params.frequencyPenalty;
        }
        if (typeof params.presencePenalty === 'number' && params.presencePenalty !== 0) {
          bodyObj.presence_penalty = params.presencePenalty;
        }
        if (typeof params.repetitionPenalty === 'number' && params.repetitionPenalty !== 1) {
          bodyObj.repetition_penalty = params.repetitionPenalty;
        }
        if (typeof params.topK === 'number' && params.topK > 0) {
          bodyObj.top_k = params.topK;
        }
      }
    }

    const res = await fetch(fetchUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(bodyObj),
      signal: controller.signal,
    });

    if (!res.ok) {
      clearTimeout(timeoutId);
      const errText = await res.text();
      let parsedErr = errText;
      try {
        const jsonErr = JSON.parse(errText);
        parsedErr = jsonErr.error?.message || jsonErr.message || errText;
      } catch {
        // keep raw
      }
      const errMsg = `[HTTP ${res.status}] ${parsedErr.slice(0, 240)}`;
      // 若公益站/中转不支持 stream 或扩展采样参数（如 top_k/repetition_penalty/top_p），自动降级重发一次
      if (
        (res.status === 400 || res.status === 422) &&
        !overrideOpts?.stripOptionalParams &&
        /stream|top_k|repetition_penalty|frequency_penalty|presence_penalty|top_p|unsupported|unknown parameter|extra_forbidden|not supported/i.test(parsedErr)
      ) {
        addLog('warn', 'LLM', `接口不支持部分可选参数，自动精简参数重试 (${cleanModel || apiType})`, parsedErr.slice(0, 140));
        return performLlmRequestOnce(endpoint, apiType, model, apiKey, messages, params, timeoutMs, {
          forceNonStream: /stream/i.test(parsedErr) || Boolean(overrideOpts?.forceNonStream) || params.streamOutput === false,
          stripOptionalParams: true,
        });
      }
      recordModelCallStat(endpoint, cleanModel || apiType, false, Date.now() - reqStart, errMsg);
      throw new Error(errMsg);
    }

    const rawText = await readResponseWithEarlySseDone(res);
    clearTimeout(timeoutId);
    const parsed = parseLlmRawPayload(rawText, apiType);
    let replyText = parsed.replyText;
    const collectedThoughts = [...parsed.collectedThoughts];
    const truncated = parsed.truncated;

    // 捕获各类思考链与预设块标签（<think> / <think_nya> / <report_nya> / <game> / <comment> / <summary> / <options> 等）
    let quickOptions: string[] | undefined;
    let catNotes: MeowssiahNote[] | undefined;
    if (replyText) {
      const stripped = extractAndStripPromptTags(replyText, {
        stripThought: params.stripThoughtTags !== false,
      });
      if (stripped.thoughts.length > 0) {
        collectedThoughts.push(...stripped.thoughts);
      }
      if (stripped.quickOptions.length > 0) {
        quickOptions = stripped.quickOptions;
      }
      if (stripped.catNotes.length > 0) {
        catNotes = stripped.catNotes;
      }
      replyText = stripped.text;
    }

    const thoughtContent = collectedThoughts.filter(Boolean).join('\n\n') || undefined;

    if (!replyText) {
      if (params.allowThoughtOnly && thoughtContent) {
        return { text: '', thoughtContent, quickOptions, catNotes, truncated, hadOnlyThought: true };
      }
      recordModelCallStat(endpoint, cleanModel || apiType, false, Date.now() - reqStart, '模型返回内容为空或格式不匹配');
      throw new Error('模型返回内容为空或格式不匹配');
    }

    recordModelCallStat(endpoint, cleanModel || apiType, true, Date.now() - reqStart);
    addLog('info', 'LLM', `模型返回 (${cleanModel || apiType})${truncated ? ' [检测到截断]' : ''}`, thoughtContent ? `[思考链 ${thoughtContent.length} 字]\n${replyText}` : replyText);
    return { text: replyText, thoughtContent, quickOptions, catNotes, truncated };
  } catch (err) {
    clearTimeout(timeoutId);
    const errMsg = err instanceof Error ? err.message : String(err);
    const isAbort = err instanceof Error && err.name === 'AbortError';
    if (!errMsg.includes('HTTP ') && !errMsg.includes('模型返回内容为空')) {
      recordModelCallStat(endpoint, cleanModel || apiType, false, Date.now() - reqStart, isAbort ? '请求超时' : errMsg);
    }
    throw err;
  }
}

async function performLlmRequestDetailed(
  endpoint: string,
  apiType: ApiProviderType,
  model: string,
  apiKey: string,
  messages: LlmMessage[],
  params: {
    temperature: number;
    topP?: number;
    topK?: number;
    repetitionPenalty?: number;
    frequencyPenalty?: number;
    presencePenalty?: number;
    maxTokens?: number;
    stripThoughtTags?: boolean;
    allowThoughtOnly?: boolean;
    streamOutput?: boolean;
  },
  timeoutMs: number,
  options?: { allowRetry?: boolean; retryOnTransient5xx?: boolean }
): Promise<{ text: string; thoughtContent?: string; quickOptions?: string[]; catNotes?: MeowssiahNote[]; truncated?: boolean; hadOnlyThought?: boolean }> {
  try {
    return await performLlmRequestOnce(endpoint, apiType, model, apiKey, messages, params, timeoutMs);
  } catch (firstErr) {
    const firstMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
    const isTransient5xx = /HTTP (502|503|504|429)/i.test(firstMsg);
    const shouldRetry =
      (Boolean(options?.retryOnTransient5xx) && isTransient5xx) ||
      (Boolean(options?.allowRetry) &&
        (firstMsg.includes('模型返回内容为空') ||
          isTransient5xx ||
          /Failed to fetch|NetworkError|Load failed|AbortError|timed out/i.test(firstMsg)));
    if (shouldRetry) {
      addLog('warn', 'LLM', `公益站/中转波动，正在自动重试 (${model || apiType})`, firstMsg);
      await new Promise(r => setTimeout(r, isTransient5xx ? 900 : 650));
      try {
        return await performLlmRequestOnce(endpoint, apiType, model, apiKey, messages, params, timeoutMs);
      } catch (retryErr) {
        const retryMsg = retryErr instanceof Error ? retryErr.message : String(retryErr);
        addLog('warn', 'LLM', `重试后仍未收到完整回复 (${model || apiType})`, retryMsg);
        throw retryErr;
      }
    }
    addLog('warn', 'LLM', `模型请求未成功 (${model || apiType})`, firstMsg);
    throw firstErr;
  }
}

export async function performLlmRequest(
  endpoint: string,
  apiType: ApiProviderType,
  model: string,
  apiKey: string,
  messages: LlmMessage[],
  params: {
    temperature: number;
    topP?: number;
    topK?: number;
    repetitionPenalty?: number;
    frequencyPenalty?: number;
    presencePenalty?: number;
    maxTokens?: number;
    stripThoughtTags?: boolean;
    streamOutput?: boolean;
  },
  timeoutMs: number
): Promise<string> {
  const res = await performLlmRequestDetailed(
    endpoint,
    apiType,
    model,
    apiKey,
    messages,
    params,
    timeoutMs
  );
  return res.text;
}

/**
 * 请求 LLM API 接口（支持文本、多模态图片、分模式预设、思考链返回与自动回退本地）
 */
export async function sendChatMessage(
  state: AppState,
  latestUserText: string,
  options?: {
    imageUrl?: string;
    overrideChar?: CharacterCard;
    appendExtraUserPrompt?: boolean;
    localFallbackText?: string;
    referencedWorkbenchIds?: string[];
    purpose?: 'chat' | 'moment' | 'call';
    maxTokensOverride?: number;
    chatMode?: PromptMode;
    includeThoughtChain?: boolean;
  }
): Promise<{ text: string; thoughtContent?: string; quickOptions?: string[]; catNotes?: MeowssiahNote[]; source: 'api' | 'local_fallback'; errorMessage?: string }> {
  const { apiConfig } = state;
  const activeChar = resolveActiveCharacter(state, options?.overrideChar);
  const activeMode: PromptMode = options?.chatMode || (options?.purpose === 'chat' || !options?.purpose ? activeChar.chatDisplayMode || 'wechat' : 'wechat');
  const includeThoughtChain = Boolean(
    options?.includeThoughtChain ?? ((options?.purpose || 'chat') === 'chat' && activeChar.showThoughtChain)
  );

  if (apiConfig.mode === 'local' || !apiConfig.chatEndpoint) {
    if (options?.localFallbackText) {
      return { text: options.localFallbackText, source: 'local_fallback' };
    }
    const local = generateLocalReplyDetailed(state, latestUserText, {
      overrideChar: activeChar,
      chatMode: activeMode,
      includeThoughtChain,
    });
    return {
      text: local.text,
      thoughtContent: local.thoughtContent,
      source: 'local_fallback',
    };
  }

  const { messagesToSend, resolvedPreset } = buildPromptContext(state, latestUserText, {
    overrideChar: options?.overrideChar,
    appendExtraUserPrompt: options?.appendExtraUserPrompt,
    referencedWorkbenchIds: options?.referencedWorkbenchIds,
    purpose: options?.purpose,
    chatMode: activeMode,
    includeThoughtChain,
  });

  const purpose = options?.purpose || 'chat';
  const minChatFloor =
    purpose === 'chat'
      ? includeThoughtChain && activeMode === 'novel'
        ? 4096
        : includeThoughtChain
        ? 3000
        : activeMode === 'novel'
        ? 2600
        : 2048
      : resolvedPreset.maxTokens || 1200;

  const resolvedMaxTokens = options?.maxTokensOverride
    ? Math.max(resolvedPreset.maxTokens || 1800, options.maxTokensOverride)
    : purpose === 'chat'
    ? Math.max(minChatFloor, resolvedPreset.maxTokens || 2048)
    : resolvedPreset.maxTokens || 1200;

  const baseParams = {
    temperature: resolvedPreset.temperature ?? 0.75,
    topP: resolvedPreset.topP,
    topK: resolvedPreset.topK,
    repetitionPenalty: resolvedPreset.repetitionPenalty,
    frequencyPenalty: resolvedPreset.frequencyPenalty,
    presencePenalty: resolvedPreset.presencePenalty,
    maxTokens: resolvedMaxTokens,
    stripThoughtTags: resolvedPreset.stripThoughtTags,
    allowThoughtOnly: purpose === 'chat' && includeThoughtChain,
    streamOutput: apiConfig.streamOutput !== false,
  };

  const allowCodeBlocks =
    purpose === 'chat' &&
    activeMode !== 'novel' &&
    (detectWorkbenchOrCodeIntent(latestUserText) || Boolean(options?.referencedWorkbenchIds?.length) || Boolean(state.pinnedWidgetId));

  const finalizeReply = (raw: string, baseOptions?: string[], baseNotes?: MeowssiahNote[]) => {
    const afterRegex = applyRegexScripts(raw, apiConfig.regexScripts, 'ai_output');
    const extracted = extractAndStripPromptTags(afterRegex, {
      stripThought: resolvedPreset.stripThoughtTags !== false,
    });
    const withoutControlTags = extracted.text || afterRegex;
    const withoutAccidentalCode =
      purpose === 'chat'
        ? stripAccidentalCodeLeakage(withoutControlTags, allowCodeBlocks) || withoutControlTags
        : withoutControlTags;
    const finalText =
      activeMode !== 'novel' && (activeChar.roleplayStyle || 'natural') === 'natural'
        ? stripBracketedDescriptions(withoutAccidentalCode) || withoutAccidentalCode
        : withoutAccidentalCode;
    const allowedExtras = resolveEnabledExtraFeatures(apiConfig, activeMode);
    const rawOptions = extracted.quickOptions.length > 0 ? extracted.quickOptions : baseOptions;
    const rawNotes = extracted.catNotes.length > 0 ? extracted.catNotes : baseNotes;
    const filteredOptions = allowedExtras.allowOptions ? rawOptions : undefined;
    const filteredNotes = rawNotes?.filter(n => isCatNoteAllowed(n.label, allowedExtras));
    const quickOptions = filteredOptions && filteredOptions.length > 0 ? filteredOptions : undefined;
    const catNotes = filteredNotes && filteredNotes.length > 0 ? filteredNotes : undefined;
    return { text: finalText, quickOptions, catNotes };
  };

  // 和角色聊天时成功即只调用一次 API（不因空回/超时重复请求），仅在 502/503/504/429 上游尚未生成内容时自动短重试 1 次
  const singleShotOptions = { allowRetry: false, retryOnTransient5xx: true };

  // 若携带图片，自动标准化为高兼容 JPEG Data URL 后挂到最后一条 user 消息上
  // （注意：messagesToSend 末尾可能带有 postHistoryMsgs 的 system 指令，绝不能只判断 length - 1）
  if (options?.imageUrl) {
    const safeVisionUrl = await ensureVisionSafeDataUrl(options.imageUrl);
    let lastUserIdx = -1;
    for (let i = messagesToSend.length - 1; i >= 0; i--) {
      if (messagesToSend[i].role === 'user') {
        lastUserIdx = i;
        break;
      }
    }
    const imageParts = (text: string): Exclude<LlmMessage['content'], string> => [
      { type: 'text', text: text || '我给你发了一张照片，请用微信口吻自然夸奖或回应。' },
      { type: 'image_url', image_url: { url: safeVisionUrl } },
    ];
    const multimodalMessages: LlmMessage[] =
      lastUserIdx >= 0
        ? messagesToSend.map((m, idx) =>
            idx === lastUserIdx ? { role: 'user', content: imageParts(m.content) } : m
          )
        : [
            ...messagesToSend,
            { role: 'user', content: imageParts(latestUserText) },
          ];

    try {
      const replyData = await performLlmRequestDetailed(
        apiConfig.chatEndpoint,
        apiConfig.apiType || 'openai',
        apiConfig.modelName,
        apiConfig.apiKey,
        multimodalMessages,
        baseParams,
        95000,
        singleShotOptions
      );
      const finalized = finalizeReply(replyData.text, replyData.quickOptions, replyData.catNotes);
      return {
        text: finalized.text,
        thoughtContent: replyData.thoughtContent,
        quickOptions: finalized.quickOptions,
        catNotes: finalized.catNotes,
        source: 'api',
      };
    } catch (visionErr) {
      const vMsg = visionErr instanceof Error ? visionErr.message : String(visionErr);
      addLog('warn', 'Vision', `多模态识图直连未成功 (${apiConfig.modelName || 'model'})，自动切换纯文本回退`, vMsg);
    }
  }

  try {
    const replyData = await performLlmRequestDetailed(
      apiConfig.chatEndpoint,
      apiConfig.apiType || 'openai',
      apiConfig.modelName,
      apiConfig.apiKey,
      messagesToSend,
      baseParams,
      95000,
      singleShotOptions
    );
    const finalized = finalizeReply(replyData.text, replyData.quickOptions, replyData.catNotes);
    return {
      text: finalized.text,
      thoughtContent: replyData.thoughtContent,
      quickOptions: finalized.quickOptions,
      catNotes: finalized.catNotes,
      source: 'api',
    };
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.warn('API 调用失败，已自动降级回退至本地角色扮演引擎:', errorMsg);
    addLog('warn', 'Chat', '联网 API 请求失败，已回退本地模式', errorMsg);

    const local = options?.localFallbackText
      ? { text: options.localFallbackText, thoughtContent: undefined }
      : generateLocalReplyDetailed(state, latestUserText, {
          overrideChar: activeChar,
          chatMode: activeMode,
          includeThoughtChain,
        });

    return {
      text: finalizeReply(local.text).text,
      thoughtContent: local.thoughtContent,
      source: 'local_fallback',
      errorMessage: errorMsg,
    };
  }
}

/**
 * 清洗朋友圈输出：彻底剥离代码块、HTML/CSS/JSON、残留标签及半截截断文本
 */
export function sanitizeMomentOutput(
  rawText: string,
  fallbackText: string
): { cleanText: string; visualPrompt: string } {
  let text = (rawText || '').trim();
  let visualPrompt = '';

  const closedImg = text.match(/\[MOMENT_IMG:\s*([\s\S]*?)\]/i);
  if (closedImg && closedImg[1]) {
    visualPrompt = closedImg[1].trim();
  } else {
    const unclosedImg = text.match(/\[MOMENT_IMG:\s*([\s\S]+)$/i);
    if (unclosedImg && unclosedImg[1]) {
      visualPrompt = unclosedImg[1].trim();
    }
  }

  text = sanitizeLeakedPromptTags(text, true)
    .replace(/\[MOMENT_IMG:[\s\S]*?\]/gi, '')
    .replace(/\[MOMENT_IMG:[\s\S]*$/gi, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/```[\s\S]*$/g, '')
    .replace(/<\/?[a-zA-Z][a-zA-Z0-9:-]*(?:\s[^>]*)?>/g, '')
    .replace(/\[(?:VOICE|ACTION|RED_PACKET|TRANSFER|MEME)[^\]]*(?:\]|$)/gi, '')
    .replace(/^\s*\{[\s\S]*"(?:gradientStart|userBubbleColor|theme)"[\s\S]*$/gm, '')
    .replace(/^["'「『]+|["'」』]+$/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // 若在末尾被截断于未闭合括号/引号，温和收尾
  if (/[（(\[“「]$/.test(text)) {
    text = text.slice(0, -1).trim();
  }

  return {
    cleanText: text.length >= 2 ? text : fallbackText,
    visualPrompt,
  };
}

/**
 * 朋友圈：由角色根据近期聊天记录、记忆与真实时间发布新动态，并按需通过画图 API 配图
 */
export async function generateMomentPostContent(
  state: AppState,
  targetChar?: CharacterCard,
  options?: { skipImage?: boolean }
): Promise<{
  text: string;
  imageUrl?: string;
  imagePrompt?: string;
  source: 'api' | 'local_fallback';
  errorMessage?: string;
}> {
  const char = resolveActiveCharacter(state, targetChar);
  const now = new Date();
  const period = getTimePeriodLabel(now.getHours());
  const realTimeStr = getRealTimeContextString();

  const recentChatMsgs = (state.messages || [])
    .filter(m => !m.groupId && m.characterId === char.id && m.type !== 'poke')
    .slice(-8);
  const chatDigest = recentChatMsgs
    .map(m => {
      const cleaned = m.content
        .replace(/```[\s\S]*?```/g, '[分享了小作品]')
        .replace(/```[\s\S]*$/g, '')
        .replace(/^\[VOICE\]\s*/i, '')
        .replace(/\[(?:RED_PACKET|TRANSFER):[^\]]*\]/gi, '')
        .trim();
      return `${m.sender === 'user' ? state.userProfile?.name || '玩家' : char.name}: ${cleaned.slice(0, 60)}`;
    })
    .join('\n');

  const charMemories = (state.memories || []).filter(
    m => m.characterId === char.id || m.characterId === 'global'
  );
  const memDigest = charMemories
    .slice(0, 5)
    .map(m => m.content)
    .join('；');

  const localPool = [
    `${period}出门走了走，街角的面包店刚出炉一波黄油可颂，香味一路飘出半条街。`,
    `把桌子上堆积的事情理完了一半，顺手泡了杯热饮歇五分钟，窗外风挺舒服的。`,
    `路过书店翻到一本挺对胃口的旧书，顺手买回家了，晚上准备慢点看。`,
    `今天难得忙里偷闲给自己做了顿饭，味道比想象中还稳。${char.catchphrase ? `（${char.catchphrase}）` : ''}`,
    `${period}的天色很有层次，掏出手机随手拍了一张，感觉整个人都松快不少。`,
    `戴着耳机听完一整张老歌单，突然很想找家安静的小馆子坐坐。`,
  ];
  const localPick = localPool[Math.floor(Math.random() * localPool.length)];

  let momentText = localPick;
  let visualPrompt = '';
  let source: 'api' | 'local_fallback' = 'local_fallback';
  let errorMessage: string | undefined;

  if (state.apiConfig.mode === 'api' && state.apiConfig.chatEndpoint) {
    const useNaiMomentImg = isNaiConfigured(state.apiConfig);
    const useNaiMomentNl =
      state.apiConfig.imageNaturalLanguage ?? naiSupportsNaturalLanguage(state.apiConfig.imageModel);
    const prompt = `当前真实时间为：${realTimeStr}。
请你完全以「${char.name}」的身份，发一条微信朋友圈动态。
【重要：你有自己独立的生活！】即使${char.userNickname || '对方'}没有找你聊天，你也在认真过自己的日子——会工作/学习、散步、做饭、探店、看书、听歌、健身、整理房间、见朋友、遇到有趣的小插曲，而不是每条朋友圈都在表达想念或等消息。
${chatDigest ? `可供参考的近期聊天背景（仅在自然相关时轻轻带过，不必强行提到）：\n${chatDigest}` : '（最近没有聊天，请完全从你自己此刻的真实日常切入）'}
${memDigest ? `共同记忆参考：${memDigest}` : ''}

要求：
1. 结合你的人设性格（${char.personality || '自然随和'}）、现在真实时段（${period}）与你的生活节奏，写 25~90 字完整、生动的微信朋友圈正文，像真人随手分享生活切片，必须把话说完。
2. 如需配图，请在写完整条正文之后另起一行附上：${
      useNaiMomentImg
        ? `[MOMENT_IMG: 英文Danbooru标签序列${useNaiMomentNl ? '. 简练英文场景句' : ''}（不写quality/masterpiece等质量词，若是人物自拍需含外貌特征）]`
        : `[MOMENT_IMG: 用 20~40 个英文单词描述照片构图与氛围]`
    }。
3. 严格只输出纯文本与可选的 [MOMENT_IMG: ...]，禁止加引号，绝对禁止输出任何代码块(\`\`\`)、HTML/CSS/JSON 代码、生图提示词字样或表情标签。`;

    const res = await sendChatMessage(state, prompt, {
      overrideChar: char,
      appendExtraUserPrompt: true,
      localFallbackText: localPick,
      purpose: 'moment',
      maxTokensOverride: 1024,
    });
    source = res.source;
    errorMessage = res.errorMessage;
    const sanitized = sanitizeMomentOutput(res.text, localPick);
    momentText = sanitized.cleanText;
    visualPrompt = sanitized.visualPrompt;
  } else {
    // 本地模式也根据当前时间与最近聊天推导配图提示词
    const contextMix = `${chatDigest} ${memDigest} ${momentText}`;
    const isCafe = /(咖啡|奶茶|茶|甜点|蛋糕)/.test(contextMix);
    const isRain = /(雨|伞|雨天)/.test(contextMix);
    const isNight = now.getHours() >= 19 || now.getHours() < 5;
    const isMorning = now.getHours() >= 5 && now.getHours() < 11;
    if (isNaiConfigured(state.apiConfig)) {
      visualPrompt = isCafe
        ? `no humans, cafe, wooden table, latte coffee cup, steam, by window, ${isNight ? 'night, warm indoor light' : 'day, soft sunlight'}, bokeh, depth of field`
        : isRain
        ? `no humans, window, raindrops on glass, city lights, bokeh, rainy night, atmospheric lighting`
        : isNight
        ? `no humans, balcony, night sky, crescent moon, city streetlights, calm atmosphere, depth of field`
        : isMorning
        ? `no humans, desk, morning sunlight, window light, glass of water, open notebook, peaceful, clean aesthetic`
        : `no humans, sky, pastel clouds, golden hour, rooftops, serene scenery, depth of field`;
    } else {
      visualPrompt = isCafe
        ? `Aesthetic photography of a warm latte coffee cup on a wooden cafe table by the window, ${isNight ? 'soft evening golden ambient glow' : 'gentle daylight'}, film grain, peaceful slice of life`
        : isRain
        ? `Close-up aesthetic street view through a rain-streaked glass window with warm bokeh city lights, cozy rainy mood, cinematic photography`
        : isNight
        ? `Atmospheric late night city balcony sky with crescent moon and soft glowing streetlights, peaceful quiet night mood, film photography`
        : isMorning
        ? `Fresh morning sunlight streaming across a clean desk with a glass of water and notebook, soft airy pastel aesthetic photography`
        : `Gentle afternoon golden hour sky with soft pastel clouds above quiet rooftops, dreamy lifestyle photography`;
    }
  }

  // 若配置了画图接口或使用默认免费生图且获得了画面描述，自动为朋友圈配图
  let imageUrl: string | undefined;
  if (!options?.skipImage && visualPrompt && (state.apiConfig.imageProvider || 'pollinations')) {
    const shouldAttachPhoto = source === 'api' || Math.random() < 0.72;
    if (shouldAttachPhoto) {
      const imgRes = await generateImageFromConfig(visualPrompt, state.apiConfig);
      if (imgRes.imageUrl) {
        imageUrl = imgRes.imageUrl;
      }
    }
  }

  return {
    text: momentText,
    imageUrl,
    imagePrompt: visualPrompt || undefined,
    source,
    errorMessage,
  };
}

/**
 * 朋友圈互动：对用户发的动态或用户的评论进行回复（同步真实时间与聊天上下文）
 */
export async function generateMomentReaction(
  state: AppState,
  postContent: string,
  actionType: 'user_post' | 'user_comment',
  commentText?: string,
  targetChar?: CharacterCard
): Promise<{ text: string; source: 'api' | 'local_fallback'; errorMessage?: string }> {
  const char = resolveActiveCharacter(state, targetChar);
  const period = getTimePeriodLabel(new Date().getHours());
  const localPick =
    actionType === 'user_post'
      ? `（${period}刷到你的新动态立刻点了赞）拍得真好，今天也要开开心心的。`
      : [
          '（偷偷给你这条点了个赞）看到你留的话了。',
          '怎么每次都在我发动态后第一个冲过来评论？（笑）',
          '收到啦，今天也记得要想我。',
          '好呀，听你的！下次一定要一起去。',
        ][Math.floor(Math.random() * 4)];

  if (state.apiConfig.mode !== 'api' || !state.apiConfig.chatEndpoint) {
    return { text: localPick, source: 'local_fallback' };
  }

  const prompt =
    actionType === 'user_post'
      ? `现在是${getRealTimeContextString()}。玩家刚刚发了一条朋友圈动态："${postContent || '[分享了一张照片]'}"。请结合你们近期聊天印象与当前时段，以「${char.name}」的身份写一条简短完整的纯文字评论（12~50字，禁止代码块或标签）。`
      : `现在是${getRealTimeContextString()}。你在朋友圈发了一条动态："${postContent}"，玩家在下面评论了："${commentText}"。请以「${char.name}」的身份写一条完整自然的纯文字回复（12~50字，禁止代码块或标签）。`;

  const res = await sendChatMessage(state, prompt, {
    overrideChar: char,
    appendExtraUserPrompt: true,
    localFallbackText: localPick,
    purpose: 'moment',
    maxTokensOverride: 512,
  });
  const sanitized = sanitizeMomentOutput(res.text, localPick);
  return { ...res, text: sanitized.cleanText };
}

/**
 * 微信红包 / 转账 接收或拒收决策（联网模式由 API 角色自行决定收下或拒收退回）
 */
export async function decideTransferOrRedPacket(
  state: AppState,
  kind: 'red_packet' | 'transfer',
  amount: number,
  note: string,
  targetChar?: CharacterCard
): Promise<{ accepted: boolean; replyText: string; source: 'api' | 'local_fallback'; errorMessage?: string }> {
  const char = resolveActiveCharacter(state, targetChar);
  const nick = char.userNickname || state.userProfile?.name || '你';
  const kindLabel = kind === 'red_packet' ? '微信红包' : '微信转账';
  const noteLabel = kind === 'red_packet' ? `祝福语"${note}"` : `转账说明"${note}"`;

  const localRejectProb = amount >= 500 ? 0.45 : 0.25;
  const localAccepted = Math.random() >= localRejectProb;
  const localReply = localAccepted
    ? kind === 'red_packet'
      ? `（拆开红包，眼角弯了弯）哇，收到你的红包啦！谢谢${nick}，今天心情直接满分~`
      : `（点了收款）转账收到啦！${nick}对我真好，不过下次不用转这么多的，我请你喝奶茶。`
    : kind === 'red_packet'
    ? `（看了一眼红包又轻轻退了回来）这个红包我不能收啦，${nick}自己留着买喜欢的吃的，心意我领了！`
    : `（点了退回转账）干嘛突然转这么多钱呀？这笔钱我退回给你零钱里啦，不许乱花钱，听话。`;

  if (state.apiConfig.mode !== 'api' || !state.apiConfig.chatEndpoint) {
    return { accepted: localAccepted, replyText: localReply, source: 'local_fallback' };
  }

  const prompt = `玩家刚刚在微信里给你发来一笔${kindLabel}：金额 ¥${amount.toFixed(2)}，${noteLabel}。
请完全沉浸在「${char.name}」的性格、当前好感关系和上下文中，由你自己决定【收下】还是【拒收退回】：
- 回复的最开头必须严格包含标签 [ACTION:ACCEPT]（表示收下）或 [ACTION:REJECT]（表示拒收退回）。
- 紧接着标签后面，用符合你人设的微信口吻写出 15~80 字的自然回复（不要解释规则）。`;

  const res = await sendChatMessage(state, prompt, {
    overrideChar: char,
    appendExtraUserPrompt: true,
    localFallbackText: `${localAccepted ? '[ACTION:ACCEPT]' : '[ACTION:REJECT]'} ${localReply}`,
  });

  if (res.source === 'local_fallback') {
    return { accepted: localAccepted, replyText: localReply, source: 'local_fallback', errorMessage: res.errorMessage };
  }

  const raw = res.text.trim();
  const hasRejectTag = /\[ACTION:\s*REJECT\]/i.test(raw);
  const hasAcceptTag = /\[ACTION:\s*ACCEPT\]/i.test(raw);

  let accepted = localAccepted;
  if (hasRejectTag) {
    accepted = false;
  } else if (hasAcceptTag) {
    accepted = true;
  } else {
    accepted = !/(拒收|退回|不能收|还给你|退给你)/.test(raw);
  }

  const cleanReply = raw
    .replace(/\[ACTION:\s*(ACCEPT|REJECT)\]/gi, '')
    .trim() || localReply;

  return { accepted, replyText: cleanReply, source: 'api' };
}

/**
 * 清洗语音/视频通话台词，彻底杜绝代码块、HTML/JSON、思考标签、支架指令或括号旁白泄入通话字幕
 */
export function sanitizeCallDialogueText(raw: string, fallback: string): string {
  if (!raw) return fallback;
  let text = sanitizeLeakedPromptTags(raw, true)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/```[\s\S]*$/g, ' ')
    .replace(/<[^>]{1,120}>/g, ' ')
    .replace(/\[\/?VOICE(?::\s*([^\]]*))?\]/gi, (_m, inner) => (inner ? ` ${String(inner)} ` : ' '))
    .replace(/\[(?:RED_PACKET|TRANSFER|MEME|MOMENT|MOMENT_IMG|DELETE_MOMENT|ACTION|SCENE|IMAGE|IMG|POKE|SKIP)[^\]]*\]/gi, ' ')
    .replace(/\[SING[^\]]*\][\s\S]*?(?:\[\/SING\]|$)/gi, ' ')
    .replace(/\[[A-Z_]{2,}(?::[^\n\]]*)?$/gi, ' ')
    .replace(/^\s*(?:voice|reply|assistant)\s*[:：]\s*/gim, '')
    .trim();

  text = stripBracketedDescriptions(text) || text;
  text = text
    .replace(/^["'「『“]+|["'」』”]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text || /^[\[{<`.,!?;:()（）*\-_/\\]+$/.test(text)) {
    return fallback;
  }
  return text;
}

/**
 * 语音 / 视频通话接通后的开场台词（同步真实时间）
 */
export async function generateCallGreeting(
  state: AppState,
  callType: 'voice' | 'video',
  targetChar?: CharacterCard
): Promise<string> {
  const char = resolveActiveCharacter(state, targetChar);
  const period = getTimePeriodLabel(new Date().getHours());
  const localGreeting =
    char.greeting || `喂，${char.userNickname || '你'}？这么${period}打过来，怎么突然想听我声音啦？`;

  if (state.apiConfig.mode !== 'api' || !state.apiConfig.chatEndpoint) {
    return sanitizeCallDialogueText(localGreeting, `喂，${char.userNickname || '你'}？我在听呢。`);
  }

  const prompt = `当前时间是${getRealTimeContextString()}。玩家刚刚向你发起了微信${callType === 'video' ? '视频' : '语音'}通话，你刚刚接通电话。请以「${char.name}」的口吻说接通后的第一句话（12~45字，纯口语自然对话，禁止任何代码块、动作括号或标签）。`;

  const res = await sendChatMessage(state, prompt, {
    overrideChar: char,
    appendExtraUserPrompt: true,
    localFallbackText: localGreeting,
    purpose: 'call',
    maxTokensOverride: 220,
  });
  return sanitizeCallDialogueText(res.text, localGreeting);
}

/**
 * 测试 API 连通性
 */
export async function testApiConnection(
  endpoint: string,
  model: string,
  apiKey: string,
  temperature: number = 0.75,
  apiType: ApiProviderType = 'openai'
): Promise<{ success: boolean; message: string; latencyMs: number }> {
  if (!endpoint.trim()) {
    return { success: false, message: '请填写接口地址 (URL)', latencyMs: 0 };
  }

  const startTime = Date.now();
  try {
    const reply = await performLlmRequest(
      endpoint,
      apiType,
      model,
      apiKey,
      [
        { role: 'system', content: 'You are a helpful assistant.' },
        { role: 'user', content: '你好，请用简短一句话打个招呼。' },
      ],
      { temperature, maxTokens: 80 },
      30000
    );
    return {
      success: true,
      message: `连通成功！模型回复："${reply}"`,
      latencyMs: Date.now() - startTime,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      message: `请求失败: ${msg} (请检查接口类型/URL/Key或跨域设置)`,
      latencyMs: Date.now() - startTime,
    };
  }
}

/**
 * 清理纯微信聊天模式下多余的动作/心理括号与星号描写，保留颜文字与系统指令标签
 */
export function stripBracketedDescriptions(raw: string): string {
  if (!raw) return '';
  // 先暂存 [TRANS:...]/【TRANS:...】/<TRANS>...</TRANS>，避免误删译文里的中文括号或动作词
  const stashed = extractBalancedTransBlocks(raw);
  const cleaned = stashed.text
    .replace(/（[^）\n]{1,180}）/g, '')
    .replace(/【(?![^】\n]*(?:拍一拍|VOICE|语音|IMAGE|图片|生图|TRANS|翻译|PLAY_MUSIC|NEXT_MUSIC))[^】\n]{1,160}】/gi, '')
    .replace(/\([^()\n]*[\u4e00-\u9fa5][^()\n]*\)/g, '')
    .replace(
      /\(\s*(?:smiles?|laughs?|sighs?|nods?|winks?|chuckles?|blushes?|frowns?|glances?|whispers?|softly|quietly)[^()\n]{0,60}\)/gi,
      ''
    )
    .replace(/\*([^\s*\n][^*\n]{0,98}[^\s*\n]|[^\s*\n])\*/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (stashed.rawBlocks.length === 0) return cleaned;
  return [cleaned, ...stashed.rawBlocks].filter(Boolean).join('\n').trim();
}

/**
 * 解析角色是否主动发出语音消息 ([VOICE] 标签)
 */
export function parseVoiceTag(rawText: string): { isVoice: boolean; cleanText: string } {
  const parsed = parseCharacterRichActions(rawText);
  return { isVoice: parsed.isVoice, cleanText: parsed.cleanText };
}

export interface CharacterRichAction {
  cleanText: string;
  isVoice: boolean;
  hasPoke?: boolean;
  memeTag?: string;
  redPacket?: { amount: number; wish: string };
  transfer?: { amount: number; remark: string };
  sing?: { title: string; style: string; lyrics: string };
  moment?: { content: string; imagePrompt?: string };
  deleteMoment?: string;
  imageRequest?: { prompt: string; caption?: string };
  location?: Message['locationData'];
  route?: Message['routeData'];
  amapPois?: Array<{ name: string; address?: string; city?: string; note?: string }>;
  amapRoutes?: Array<{
    title?: string;
    origin: string;
    destination: string;
    mode?: 'driving' | 'walking' | 'transit';
    note?: string;
  }>;
  weatherCities?: string[];
  translation?: string;
  playMusic?: { title: string; artist?: string };
  nextMusic?: { title: string; artist?: string };
}

/**
 * 解析角色回复中的主动动作标签：[VOICE]、[POKE]、[MOMENT:...]、[IMAGE:...]、[AMAP_POI:...]、[AMAP_ROUTE:...]、[MEME:...]、[RED_PACKET:...]、[TRANSFER:...]、[SING:...]
 */
export function parseCharacterRichActions(rawText: string): CharacterRichAction {
  let text = sanitizeLeakedPromptTags((rawText || '').trim(), true, true);
  let isVoice = false;

  // 全局识别各种 [VOICE] / [VOICE:...] / (voice) / voice: 泄漏形式，绝不让 "voice" 原文混入聊天气泡
  if (/\[\/?VOICE(?:\s*:|\s*\])/i.test(text) || /【\s*(?:VOICE|语音)\s*】/i.test(text) || /\(\s*voice\s*\)/i.test(text)) {
    isVoice = true;
  }

  // 先提取 [VOICE:文本] 内部内容（避免内容本身连同标签一起丢失）
  text = text.replace(/\[VOICE:\s*([^\]]+)\]/gi, (_full, inner) => {
    isVoice = true;
    return ` ${String(inner || '').trim()} `;
  });
  // 处理未闭合末尾的 [VOICE:文本
  const unclosedVoice = text.match(/\[VOICE:\s*([^\n\]]+)$/i);
  if (unclosedVoice) {
    isVoice = true;
    text = text.replace(/\[VOICE:\s*/i, '');
  }
  // 清除任何位置的独立 [VOICE]、[/VOICE]、[voice]、【VOICE】、(voice)、行首 voice:
  text = text
    .replace(/\[\/?VOICE\s*\]/gi, '')
    .replace(/【\s*(?:VOICE|语音)\s*】/gi, '')
    .replace(/\(\s*voice\s*\)/gi, '')
    .replace(/^(?:voice)\s*[:：]\s*/gim, (_m) => {
      isVoice = true;
      return '';
    })
    .trim();

  let hasPoke = false;
  if (/\[POKE\]|【拍一拍】/i.test(text)) {
    hasPoke = true;
    text = text.replace(/\[POKE\]|【拍一拍】/gi, '').trim();
  }

  let moment: { content: string; imagePrompt?: string } | undefined;
  const momentMatch = text.match(/\[MOMENT:\s*([^\]]+)\]/i);
  if (momentMatch && momentMatch[1]?.trim()) {
    const parts = momentMatch[1].split(/[|｜]/);
    const content = (parts[0] || '').trim();
    const imagePrompt = parts.slice(1).join(' ').trim() || undefined;
    if (content) {
      moment = { content, imagePrompt };
    }
    text = text.replace(momentMatch[0], '').trim();
  } else {
    const unclosedMoment = text.match(/\[MOMENT:\s*([\s\S]+)$/i);
    if (unclosedMoment && unclosedMoment[1]?.trim()) {
      const parts = unclosedMoment[1].split(/[|｜]/);
      const content = (parts[0] || '').trim();
      const imagePrompt = parts.slice(1).join(' ').trim() || undefined;
      if (content) {
        moment = { content, imagePrompt };
      }
      text = text.replace(unclosedMoment[0], '').trim();
    }
  }

  let imageRequest: { prompt: string; caption?: string } | undefined;
  const imgReqMatch = text.match(/(?:\[IMAGE:|【IMAGE[:：])\s*([^\]】]+)(?:\]|】)/i);
  if (imgReqMatch && imgReqMatch[1]?.trim()) {
    const parts = imgReqMatch[1].split(/[|｜]/);
    const prompt = (parts[0] || '').trim();
    const caption = parts.slice(1).join(' ').trim() || undefined;
    if (prompt) {
      imageRequest = { prompt, caption };
    }
    text = text.replace(imgReqMatch[0], '').trim();
  } else {
    const unclosedImg = text.match(/(?:\[IMAGE:|【IMAGE[:：])\s*([\s\S]+)$/i);
    if (unclosedImg && unclosedImg[1]?.trim()) {
      const parts = unclosedImg[1].split(/[|｜]/);
      const prompt = (parts[0] || '').trim();
      const caption = parts.slice(1).join(' ').trim() || undefined;
      if (prompt) {
        imageRequest = { prompt, caption };
      }
      text = text.replace(unclosedImg[0], '').trim();
    }
  }

  const amapPois: Array<{ name: string; address?: string; city?: string; note?: string }> = [];
  for (const poiMatch of text.matchAll(/\[AMAP_POI:\s*([^\]]+)\]/gi)) {
    const rawPoi = poiMatch[1]?.trim();
    if (rawPoi) {
      const parts = rawPoi.split(/[|｜]/).map(s => s.trim());
      if (parts[0]) {
        const cityOrAddr = parts[1] || undefined;
        const address = parts.length >= 4 ? parts[1] || undefined : cityOrAddr;
        const city = parts.length >= 4 ? parts[2] || undefined : cityOrAddr;
        const noteParts = parts.length >= 4 ? parts.slice(3) : parts.slice(2);
        amapPois.push({
          name: parts[0],
          address,
          city,
          note: noteParts.join(' · ').trim() || undefined,
        });
      }
    }
  }
  text = text.replace(/\[AMAP_POI:\s*[^\]]*\]/gi, '').trim();
  const location: Message['locationData'] | undefined = amapPois[0]
    ? {
        name: amapPois[0].name,
        address: amapPois[0].address || amapPois[0].city,
        city: amapPois[0].city,
        note: amapPois[0].note,
      }
    : undefined;

  const amapRoutes: Array<{
    title?: string;
    origin: string;
    destination: string;
    mode?: 'driving' | 'walking' | 'transit';
    note?: string;
  }> = [];
  for (const routeMatch of text.matchAll(/\[AMAP_ROUTE:\s*([^\]]+)\]/gi)) {
    const rawRoute = routeMatch[1]?.trim();
    if (rawRoute) {
      const parts = rawRoute.split(/[|｜]/).map(s => s.trim());
      const looksLikeShortFormat = Boolean(parts[2] && /walk|transit|driv|步行|公交|地铁|驾车/i.test(parts[2]));
      const rawMode = (looksLikeShortFormat ? parts[2] : parts[3] || 'driving').toLowerCase();
      const mode: 'driving' | 'walking' | 'transit' =
        rawMode.includes('walk') || rawMode.includes('步行')
          ? 'walking'
          : rawMode.includes('transit') || rawMode.includes('公交') || rawMode.includes('地铁')
            ? 'transit'
            : 'driving';
      const origin = looksLikeShortFormat ? parts[0] || '当前出发地' : parts[1] || '当前出发地';
      const destination = looksLikeShortFormat ? parts[1] || '目的地' : parts[2] || parts[0] || '目的地';
      const title = looksLikeShortFormat
        ? `${origin} → ${destination}`
        : parts[0] || `${origin} → ${destination}`;
      const note = (looksLikeShortFormat ? parts.slice(3) : parts.slice(4)).join(' · ').trim() || undefined;
      if (origin || destination) {
        amapRoutes.push({ title, origin, destination, mode, note });
      }
    }
  }
  text = text.replace(/\[AMAP_ROUTE:\s*[^\]]*\]/gi, '').trim();
  const route: Message['routeData'] | undefined = amapRoutes[0]
    ? {
        title: amapRoutes[0].title || `${amapRoutes[0].origin} → ${amapRoutes[0].destination}`,
        origin: amapRoutes[0].origin,
        destination: amapRoutes[0].destination,
        mode: amapRoutes[0].mode,
        summary: amapRoutes[0].note,
        note: amapRoutes[0].note,
      }
    : undefined;

  let deleteMoment: string | undefined;
  const delMomentMatch = text.match(/\[DELETE_MOMENT(?::\s*([^\]]*))?\]/i);
  if (delMomentMatch) {
    deleteMoment = (delMomentMatch[1] || '最新').trim() || '最新';
    text = text.replace(delMomentMatch[0], '').trim();
  } else {
    const unclosedDelMoment = text.match(/\[DELETE_MOMENT:\s*([^\n\]]+)$/i);
    if (unclosedDelMoment) {
      deleteMoment = (unclosedDelMoment[1] || '最新').trim() || '最新';
      text = text.replace(unclosedDelMoment[0], '').trim();
    }
  }

  let sing: { title: string; style: string; lyrics: string } | undefined;
  const singClosedMatch = text.match(/\[SING(?::([^\]]*))?\]([\s\S]*?)\[\/SING\]/i);
  if (singClosedMatch) {
    const meta = (singClosedMatch[1] || '').split(/[:|｜]/);
    const title = (meta[0] || '').trim() || '清唱片段';
    const style = (meta[1] || '').trim() || '温柔抒情清唱，干净真实人声';
    const lyrics = (singClosedMatch[2] || '').trim();
    if (lyrics) {
      sing = { title, style, lyrics };
    }
    text = text.replace(singClosedMatch[0], '').trim();
  } else {
    const singOpenMatch = text.match(/\[SING:\s*([^\]]+)\]\s*([\s\S]+)$/i);
    if (singOpenMatch && singOpenMatch[2]?.trim()) {
      const meta = (singOpenMatch[1] || '').split(/[:|｜]/);
      const title = (meta[0] || '').trim() || '清唱片段';
      const style = (meta[1] || '').trim() || '温柔抒情清唱，干净真实人声';
      sing = { title, style, lyrics: singOpenMatch[2].trim() };
      text = text.replace(singOpenMatch[0], '').trim();
    }
  }

  let memeTag: string | undefined;
  const memeMatch = text.match(/\[MEME:\s*([^\]]+)\]/i);
  if (memeMatch && memeMatch[1]?.trim()) {
    memeTag = memeMatch[1].trim();
  }
  text = text.replace(/\[MEME:\s*[^\]]*\]/gi, '').trim();

  let redPacket: { amount: number; wish: string } | undefined;
  const rpMatch = text.match(/\[RED_PACKET:\s*([0-9]+(?:\.[0-9]{1,2})?)\s*(?:[:|｜]\s*([^\]]*))?\]/i);
  if (rpMatch) {
    const rawAmt = Number(rpMatch[1]);
    const amount = Number.isFinite(rawAmt) && rawAmt > 0 ? Math.min(2000, Math.max(0.01, rawAmt)) : 52;
    const wish = (rpMatch[2] || '').trim() || '给你的小红包';
    redPacket = { amount, wish };
    text = text.replace(rpMatch[0], '').trim();
  }

  let transfer: { amount: number; remark: string } | undefined;
  const tfMatch = text.match(/\[TRANSFER:\s*([0-9]+(?:\.[0-9]{1,2})?)\s*(?:[:|｜]\s*([^\]]*))?\]/i);
  if (tfMatch) {
    const rawAmt = Number(tfMatch[1]);
    const amount = Number.isFinite(rawAmt) && rawAmt > 0 ? Math.min(5000, Math.max(0.01, rawAmt)) : 88.88;
    const remark = (tfMatch[2] || '').trim() || '拿去买点喜欢的';
    transfer = { amount, remark };
    text = text.replace(tfMatch[0], '').trim();
  }

  const weatherCities: string[] = [];
  for (const wMatch of text.matchAll(/\[WEATHER:\s*([^\]]+)\]/gi)) {
    const cityName = (wMatch[1] || '').trim();
    if (cityName) weatherCities.push(cityName);
  }
  text = text.replace(/\[WEATHER:\s*[^\]]*\]/gi, '').trim();

  // 解析 [TRANS:...] / 【TRANS:...】 / <TRANS>...</TRANS> 内置隐藏翻译标签（支持嵌套括号与末尾未闭合）
  const transExtracted = extractBalancedTransBlocks(text);
  text = transExtracted.text;
  const rawTranslation = transExtracted.parts.length > 0
    ? transExtracted.parts.join('\n').trim()
    : '';
  // 严格拦截模型误在 [TRANS:...] 内回显的英文/外语伪译文，确保译文一定为简体中文
  const translation = rawTranslation && isValidChineseTranslation(rawTranslation, text)
    ? rawTranslation
    : undefined;

  // 解析 [PLAY_MUSIC:歌名|歌手] 与 [NEXT_MUSIC:歌名|歌手]
  const parseMusicTagVal = (raw: string): { title: string; artist?: string } | undefined => {
    const parts = raw
      .split(/[|｜]/)
      .map(s => s.trim())
      .filter(Boolean);
    if (!parts[0]) return undefined;
    const title = parts[0].replace(/^[《「『"']+|[》」』"']+$/g, '').trim();
    if (!title) return undefined;
    return { title, artist: parts[1] || undefined };
  };
  let playMusic: { title: string; artist?: string } | undefined;
  text = text.replace(/[\[【]\s*PLAY_MUSIC\s*[:：]\s*([^\]】]+)[\]】]/gi, (_full, inner) => {
    if (!playMusic) playMusic = parseMusicTagVal(String(inner || ''));
    return '';
  });
  let nextMusic: { title: string; artist?: string } | undefined;
  text = text.replace(/[\[【]\s*NEXT_MUSIC\s*[:：]\s*([^\]】]+)[\]】]/gi, (_full, inner) => {
    if (!nextMusic) nextMusic = parseMusicTagVal(String(inner || ''));
    return '';
  });

  // 兜底清除孤立的 voice 标记与前缀残留，保留正常英文语句
  text = text
    .replace(/\[\/?\s*voice\s*\]?/gi, ' ')
    .replace(/^voice\s*$/gim, '')
    .replace(/^\s*voice(?:\s*[:：]\s*|\s+(?=[\u4e00-\u9fa5（(「【]))/gim, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  if (isVoice) {
    text = stripBracketedDescriptions(text) || text;
  }

  return {
    cleanText: text,
    isVoice,
    hasPoke,
    memeTag,
    redPacket,
    transfer,
    sing,
    moment,
    deleteMoment,
    imageRequest,
    location,
    route,
    amapPois: amapPois.length > 0 ? amapPois : undefined,
    amapRoutes: amapRoutes.length > 0 ? amapRoutes : undefined,
    weatherCities: weatherCities.length > 0 ? weatherCities : undefined,
    translation,
    playMusic,
    nextMusic,
  };
}

export async function queryWeather(city: string, amapKey?: string): Promise<{
  ok: boolean;
  weather?: NonNullable<Message['weatherData']>;
  error?: string;
}> {
  const cleanCity = (city || '').trim();
  if (!cleanCity) return { ok: false, error: '请输入要查询的城市名称' };
  try {
    const qs = new URLSearchParams({ city: cleanCity });
    if (amapKey && amapKey.trim()) {
      qs.set('amapKey', amapKey.trim());
    }
    const res = await fetch(`/api/weather?${qs.toString()}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.weather) {
      const errMsg = data.error || `未能查询到「${cleanCity}」的天气`;
      addLog('warn', 'Weather', `天气查询失败: ${cleanCity}`, errMsg);
      return { ok: false, error: errMsg };
    }
    const w = data.weather as NonNullable<Message['weatherData']>;
    addLog('info', 'Weather', `天气查询成功: ${w.city}`, `${w.condition} ${w.tempC}°C`);
    return { ok: true, weather: w };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    addLog('error', 'Weather', `天气查询异常: ${cleanCity}`, errMsg);
    return { ok: false, error: errMsg };
  }
}

export function buildBaiduMapMarkerUrl(loc: NonNullable<Message['locationData']>): {
  appUrl: string;
  webUrl: string;
} {
  const title = encodeURIComponent(loc.name || '定位地点');
  const content = encodeURIComponent(loc.address || loc.name || '');
  if (typeof loc.lat === 'number' && typeof loc.lng === 'number' && Number.isFinite(loc.lat) && Number.isFinite(loc.lng)) {
    const coords = `${loc.lat},${loc.lng}`;
    return {
      appUrl: `baidumap://map/marker?location=${coords}&title=${title}&content=${content}&coord_type=wgs84&src=andr.weimian.companion`,
      webUrl: `https://api.map.baidu.com/marker?location=${coords}&title=${title}&content=${content}&coord_type=wgs84&output=html&src=webapp.weimian.companion`,
    };
  }
  const q = encodeURIComponent([loc.city, loc.name].filter(Boolean).join(' '));
  return {
    appUrl: `baidumap://map/place/search?query=${q}&src=andr.weimian.companion`,
    webUrl: `https://map.baidu.com/search/${q}`,
  };
}

export function buildBaiduMapDirectionUrl(rd: NonNullable<Message['routeData']>): {
  appUrl: string;
  webUrl: string;
} {
  const mode = rd.mode === 'walking' ? 'walking' : rd.mode === 'transit' ? 'transit' : 'driving';
  const origSplit = rd.originCoord ? rd.originCoord.split(',').map(Number) : null;
  const destSplit = rd.destCoord ? rd.destCoord.split(',').map(Number) : null;
  const originStr =
    origSplit && origSplit.length === 2 && Number.isFinite(origSplit[0]) && Number.isFinite(origSplit[1])
      ? `name:${rd.origin}|latlng:${origSplit[1]},${origSplit[0]}`
      : rd.origin;
  const destStr =
    destSplit && destSplit.length === 2 && Number.isFinite(destSplit[0]) && Number.isFinite(destSplit[1])
      ? `name:${rd.destination}|latlng:${destSplit[1]},${destSplit[0]}`
      : rd.destination;
  return {
    appUrl: `baidumap://map/direction?origin=${encodeURIComponent(originStr)}&destination=${encodeURIComponent(destStr)}&mode=${mode}&coord_type=gcj02&src=andr.weimian.companion`,
    webUrl: `https://api.map.baidu.com/direction?origin=${encodeURIComponent(originStr)}&destination=${encodeURIComponent(destStr)}&mode=${mode}&output=html&src=webapp.weimian.companion`,
  };
}

function isAppleMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPhone|iPad|iPod/i.test(navigator.userAgent);
}

/**
 * 将单次模型回复按换行符、句号（以及单句长对话中的自然逗号停顿）自动拆分为 1~4 条独立聊天气泡（含代码块回复除外）
 */
export function splitReplyIntoBubbles(rawText: string, maxBubbles = 4): string[] {
  const trimmed = sanitizeLeakedPromptTags(rawText || '', true).trim();
  if (!trimmed) return [];
  if (/```[\s\S]*```/.test(trimmed)) {
    return [trimmed];
  }

  const limit = Math.max(1, Math.min(4, maxBubbles));
  const closers = new Set(['”', '’', '"', "'", '」', '』', '）', ')']);

  const splitLineBySentences = (line: string): string[] => {
    const out: string[] = [];
    let buf = '';

    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      buf += ch;

      // Chinese full-stop '。' / exclamation '！' / question '？' / semicolon '；'
      if (ch === '。' || ch === '！' || ch === '？' || ch === '；') {
        if (line[i + 1] === ch || line[i - 1] === ch) continue;
        while (i + 1 < line.length && (closers.has(line[i + 1]) || line[i + 1] === '！' || line[i + 1] === '？')) {
          i++;
          buf += line[i];
        }
        const seg = buf.trim();
        if (seg) out.push(seg);
        buf = '';
        continue;
      }

      // ASCII sentence enders '.' / '!' / '?' / ';' (avoid decimals, URLs, ellipsis)
      if (ch === '.' || ch === '!' || ch === '?' || ch === ';') {
        const prev = i > 0 ? line[i - 1] : '';
        const next = i + 1 < line.length ? line[i + 1] : '';
        if (prev === ch || next === ch) continue;
        if (ch === '.' && /\d/.test(prev) && /\d/.test(next)) continue;
        const isEndOrSpaceAfter = next === '' || /\s/.test(next) || closers.has(next);
        const isAfterWord = /[\w\u4e00-\u9fff”’」』）)]/.test(prev);
        if (isEndOrSpaceAfter && isAfterWord && buf.trim().length >= 2) {
          while (i + 1 < line.length && closers.has(line[i + 1])) {
            i++;
            buf += line[i];
          }
          const seg = buf.trim();
          if (seg) out.push(seg);
          buf = '';
        }
      }
    }
    const tail = buf.trim();
    if (tail) out.push(tail);
    return out;
  };

  // Split a single spoken sentence by Chinese comma '，' or spaced ASCII comma ', ' outside quotes/parens
  const splitSingleLineByClauses = (sentence: string): Array<{ text: string; sep: '' | '，' | ', ' }> => {
    const rawParts: Array<{ text: string; sep: '' | '，' | ', ' }> = [];
    let buf = '';
    let pendingSep: '' | '，' | ', ' = '';
    let parenDepth = 0;
    let cjkQuoteDepth = 0;
    let inDoubleQuote = false;

    for (let i = 0; i < sentence.length; i++) {
      const ch = sentence[i];
      if (ch === '（' || ch === '(') {
        parenDepth++;
        buf += ch;
        continue;
      }
      if (ch === '）' || ch === ')') {
        parenDepth = Math.max(0, parenDepth - 1);
        buf += ch;
        continue;
      }
      if (ch === '“' || ch === '「' || ch === '『') {
        cjkQuoteDepth++;
        buf += ch;
        continue;
      }
      if (ch === '”' || ch === '」' || ch === '』') {
        cjkQuoteDepth = Math.max(0, cjkQuoteDepth - 1);
        buf += ch;
        continue;
      }
      if (ch === '"') {
        inDoubleQuote = !inDoubleQuote;
        buf += ch;
        continue;
      }

      const insideGroup = parenDepth > 0 || cjkQuoteDepth > 0 || inDoubleQuote;
      if (!insideGroup && ch === '，') {
        const seg = buf.trim();
        if (seg) {
          rawParts.push({ text: seg, sep: pendingSep });
          pendingSep = '，';
          buf = '';
          continue;
        }
      }
      if (!insideGroup && ch === ',') {
        const prev = i > 0 ? sentence[i - 1] : '';
        const next = i + 1 < sentence.length ? sentence[i + 1] : '';
        const isThousandSep = /\d/.test(prev) && /\d/.test(next);
        if (!isThousandSep && /\s/.test(next)) {
          const seg = buf.trim();
          if (seg) {
            rawParts.push({ text: seg, sep: pendingSep });
            pendingSep = ', ';
            buf = '';
            while (i + 1 < sentence.length && /\s/.test(sentence[i + 1])) i++;
            continue;
          }
        }
      }

      buf += ch;
    }

    const tail = buf.trim();
    if (tail) rawParts.push({ text: tail, sep: pendingSep });
    if (rawParts.length <= 1) return rawParts;

    // Merge tiny leading/middle fragments (e.g. "嗯，我这就去" -> keep "嗯" with next clause)
    const merged: Array<{ text: string; sep: '' | '，' | ', ' }> = [];
    for (let i = 0; i < rawParts.length; i++) {
      const part = rawParts[i];
      if (part.text.length < 2) {
        if (i + 1 < rawParts.length) {
          const next = rawParts[i + 1];
          rawParts[i + 1] = {
            text: `${part.text}${next.sep}${next.text}`,
            sep: part.sep,
          };
          continue;
        }
        if (merged.length > 0) {
          const last = merged[merged.length - 1];
          last.text = `${last.text}${part.sep}${part.text}`;
          continue;
        }
      }
      merged.push({ ...part });
    }

    return merged;
  };

  const lines = trimmed
    .split(/\r?\n+/)
    .map(p => p.trim())
    .filter(Boolean);

  let pieces: Array<{ text: string; sepBefore: '' | '\n' | '，' | ', ' }> = [];
  for (const line of lines) {
    const segs = splitLineBySentences(line);
    segs.forEach((seg, idx) => {
      pieces.push({ text: seg, sepBefore: idx === 0 && pieces.length > 0 ? '\n' : '' });
    });
  }

  // Only split by conversational commas when newline/sentence splitting produced a single bubble
  if (pieces.length === 1) {
    const clauseParts = splitSingleLineByClauses(pieces[0].text);
    if (clauseParts.length >= 2) {
      pieces = clauseParts.map((part, idx) => ({
        text: part.text,
        sepBefore: idx === 0 ? '' : part.sep,
      }));
    }
  }

  if (pieces.length === 0) return [trimmed];
  if (pieces.length <= limit) {
    return pieces.map(p => p.text);
  }

  // Merge evenly into at most `limit` (default 4) bubbles without losing any content
  const totalLen = pieces.reduce((sum, p) => sum + p.text.length, 0);
  const targetChunkLen = Math.max(1, totalLen / limit);
  const buckets: string[] = [];
  let curText = '';
  let curLen = 0;

  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    const remainingPieces = pieces.length - i;
    const remainingBuckets = limit - buckets.length;

    if (!curText) {
      curText = p.text;
      curLen = p.text.length;
      continue;
    }

    const mustPush = remainingBuckets > 1 && remainingPieces === remainingBuckets - 1;
    const shouldSplit =
      remainingBuckets > 1 &&
      (mustPush ||
        curLen >= targetChunkLen ||
        (curLen + p.text.length > targetChunkLen * 1.35));

    if (shouldSplit) {
      buckets.push(curText.trim());
      curText = p.text;
      curLen = p.text.length;
    } else {
      curText += p.sepBefore + p.text;
      curLen += p.text.length;
    }
  }
  if (curText.trim()) {
    buckets.push(curText.trim());
  }

  return buckets.length > 0 ? buckets.slice(0, limit) : [trimmed];
}

export function openAmapApp(schemeUrl: string): void {
  if (typeof window === 'undefined' || !schemeUrl) return;
  window.location.href = schemeUrl;
}

export function buildAmapMarkerUrl(loc: NonNullable<Message['locationData']>): string {
  const isIos = isAppleMobileDevice();
  const poiName = encodeURIComponent(loc.name || '目的地');
  if (loc.lng !== undefined && loc.lat !== undefined && Number.isFinite(loc.lng) && Number.isFinite(loc.lat)) {
    return isIos
      ? `iosamap://viewMap?sourceApplication=weimian&poiname=${poiName}&lat=${loc.lat}&lon=${loc.lng}&dev=0`
      : `androidamap://viewMap?sourceApplication=weimian&poiname=${poiName}&lat=${loc.lat}&lon=${loc.lng}&dev=0`;
  }
  return isIos
    ? `iosamap://poi?sourceApplication=weimian&name=${poiName}&dev=0`
    : `androidamap://poi?sourceApplication=weimian&keywords=${poiName}&dev=0`;
}

export function buildAmapDirectionUrl(rd: NonNullable<Message['routeData']>): string {
  const isIos = isAppleMobileDevice();
  const modeCode = rd.mode === 'walking' ? '2' : rd.mode === 'transit' ? '1' : '0';
  const origSplit = rd.originCoord ? rd.originCoord.split(',').map(Number) : null;
  const destSplit = rd.destCoord ? rd.destCoord.split(',').map(Number) : null;
  const hasOriginCoord = Boolean(origSplit && origSplit.length === 2 && Number.isFinite(origSplit[0]) && Number.isFinite(origSplit[1]));
  const hasDestCoord = Boolean(destSplit && destSplit.length === 2 && Number.isFinite(destSplit[0]) && Number.isFinite(destSplit[1]));

  if (hasDestCoord) {
    const sname = encodeURIComponent(rd.origin || '我的位置');
    const dname = encodeURIComponent(rd.destination || '目的地');
    if (isIos) {
      return (
        `iosamap://path?sourceApplication=weimian` +
        `${hasOriginCoord ? `&slat=${origSplit![1]}&slon=${origSplit![0]}` : ''}&sname=${sname}` +
        `&dlat=${destSplit![1]}&dlon=${destSplit![0]}&dname=${dname}&dev=0&t=${modeCode}`
      );
    }
    return (
      `androidamap://route/plan/?sourceApplication=weimian` +
      `${hasOriginCoord ? `&slat=${origSplit![1]}&slon=${origSplit![0]}` : ''}&sname=${sname}` +
      `&dlat=${destSplit![1]}&dlon=${destSplit![0]}&dname=${dname}&dev=0&t=${modeCode}`
    );
  }
  const destKeyword = encodeURIComponent(rd.destination || rd.title || '目的地');
  return isIos
    ? `iosamap://poi?sourceApplication=weimian&name=${destKeyword}&dev=0`
    : `androidamap://poi?sourceApplication=weimian&keywords=${destKeyword}&dev=0`;
}

export interface AmapRefOrigin {
  lng?: number;
  lat?: number;
  city?: string;
}

function calcDistanceMetersClient(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function formatAmapDistance(meters?: number): string {
  if (typeof meters !== 'number' || !Number.isFinite(meters) || meters <= 0) return '';
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`;
}

export async function reverseGeocodeAmap(
  amapKey: string,
  lng: number,
  lat: number
): Promise<{ name: string; address: string; city?: string; lng: number; lat: number } | null> {
  try {
    const res = await fetch('/api/place/regeo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: (amapKey || '').trim(), lng, lat }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      addLog('warn', 'Amap', '逆地理编码未成功', data.error || `HTTP ${res.status}`);
      return null;
    }
    addLog('info', 'Amap', `逆地理编码成功: ${data.name || '当前位置'}`, `${data.city || ''} ${data.address || ''}`.trim());
    return {
      name: String(data.name || '我的实时位置'),
      address: String(data.address || `${lat.toFixed(5)}, ${lng.toFixed(5)}`),
      city: typeof data.city === 'string' ? data.city : '',
      lng: Number.isFinite(Number(data.lng)) ? Number(data.lng) : lng,
      lat: Number.isFinite(Number(data.lat)) ? Number(data.lat) : lat,
    };
  } catch (err) {
    addLog('error', 'Amap', '逆地理编码异常', err instanceof Error ? err.message : String(err));
    return null;
  }
}

export interface AmapPlaceResult {
  id: string;
  name: string;
  address: string;
  pname?: string;
  cityname?: string;
  adname?: string;
  location?: string;
  lng?: number;
  lat?: number;
  distanceMeters?: number;
  type?: string;
}

export async function searchAmapPlaces(
  amapKey: string,
  keywords: string,
  city?: string,
  refOrigin?: AmapRefOrigin
): Promise<{ success: boolean; pois: AmapPlaceResult[]; error?: string }> {
  const key = (amapKey || '').trim();
  const kw = (keywords || '').trim();
  if (!kw) return { success: false, pois: [], error: '请输入搜索关键词' };
  const hasOrigin =
    typeof refOrigin?.lng === 'number' &&
    Number.isFinite(refOrigin.lng) &&
    typeof refOrigin?.lat === 'number' &&
    Number.isFinite(refOrigin.lat);
  try {
    const res = await fetch('/api/place/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        key,
        keywords: kw,
        city: city?.trim() || '',
        userCity: refOrigin?.city?.trim() || '',
        originLng: hasOrigin ? refOrigin!.lng : undefined,
        originLat: hasOrigin ? refOrigin!.lat : undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errMsg = data.error || `HTTP ${res.status}`;
      addLog('error', 'Amap', `地点检索失败: ${kw}`, errMsg);
      return { success: false, pois: [], error: errMsg };
    }
    const pois: AmapPlaceResult[] = (Array.isArray(data.pois) ? data.pois : []).map(
      (p: Record<string, unknown>, idx: number) => {
        const locStr = typeof p.location === 'string' ? p.location : '';
        const [lngStr, latStr] = locStr.split(',');
        const parsedLng = typeof p.lng === 'number' ? p.lng : Number(lngStr);
        const parsedLat = typeof p.lat === 'number' ? p.lat : Number(latStr);
        const hasCoord = Number.isFinite(parsedLng) && Number.isFinite(parsedLat);
        const pname = typeof p.pname === 'string' ? p.pname : undefined;
        const cityname = typeof p.cityname === 'string' ? p.cityname : undefined;
        const adname = typeof p.adname === 'string' ? p.adname : undefined;
        const rawAddr = typeof p.address === 'string' ? p.address : '';
        const distVal =
          typeof p.distanceMeters === 'number' && Number.isFinite(p.distanceMeters)
            ? p.distanceMeters
            : hasOrigin && hasCoord
              ? calcDistanceMetersClient(refOrigin!.lat!, refOrigin!.lng!, parsedLat, parsedLng)
              : undefined;
        return {
          id: typeof p.id === 'string' && p.id ? p.id : `poi_${idx}`,
          name: typeof p.name === 'string' && p.name ? p.name : kw,
          address: rawAddr || [pname, cityname, adname].filter(Boolean).join('') || kw,
          pname,
          cityname,
          adname,
          location: locStr || (hasCoord ? `${parsedLng},${parsedLat}` : undefined),
          lng: hasCoord ? parsedLng : undefined,
          lat: hasCoord ? parsedLat : undefined,
          distanceMeters: distVal,
          type: typeof p.type === 'string' ? p.type : undefined,
        };
      }
    );
    if (hasOrigin) {
      pois.sort((a, b) => {
        if (a.distanceMeters !== undefined && b.distanceMeters !== undefined) {
          return a.distanceMeters - b.distanceMeters;
        }
        if (a.distanceMeters !== undefined) return -1;
        if (b.distanceMeters !== undefined) return 1;
        return 0;
      });
    }
    addLog(
      'info',
      'Amap',
      `地点检索「${kw}」返回 ${pois.length} 个结果`,
      pois.slice(0, 5).map(p => `${p.name} (${p.cityname || p.address}${p.distanceMeters ? `, ${formatAmapDistance(p.distanceMeters)}` : ''})`).join('\n')
    );
    return { success: true, pois };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    addLog('error', 'Amap', `地点检索异常: ${kw}`, errMsg);
    return { success: false, pois: [], error: errMsg };
  }
}

/**
 * 以 {{user}} 当前所在位置为基准检索候选终点：
 * - 若存在多个重名/相近结果，标记 needsConfirmation=true，列出就近候选等待确认
 * - 严禁直接选取远距离外省点位
 */
export async function resolveDestinationCandidates(
  amapKey: string,
  destinationName: string,
  refOrigin?: AmapRefOrigin
): Promise<{
  candidates: AmapPlaceResult[];
  needsConfirmation: boolean;
  confirmationNote?: string;
}> {
  const kw = destinationName.trim();
  if (!kw) return { candidates: [], needsConfirmation: false };
  const hasOrigin =
    typeof refOrigin?.lng === 'number' &&
    Number.isFinite(refOrigin.lng) &&
    typeof refOrigin?.lat === 'number' &&
    Number.isFinite(refOrigin.lat);

  const searchRes = await searchAmapPlaces(amapKey, kw, refOrigin?.city, refOrigin);
  const allPois = searchRes.pois.filter(p => p.lng !== undefined && p.lat !== undefined);
  if (allPois.length === 0) {
    return { candidates: [], needsConfirmation: false };
  }

  // 有用户坐标时：优先保留 80km 内就近结果，严格避免外省点位混入
  const localPois = hasOrigin
    ? allPois.filter(p => typeof p.distanceMeters === 'number' && p.distanceMeters <= 80000)
    : [];
  const workingList = localPois.length > 0 ? localPois : allPois;

  // 若仅有远距离/跨城结果，必须让用户二次确认
  if (
    hasOrigin &&
    localPois.length === 0 &&
    typeof workingList[0]?.distanceMeters === 'number' &&
    workingList[0].distanceMeters > 100000
  ) {
    addLog(
      'warn',
      'Amap',
      `「${kw}」未在附近 80km 内找到，拦截远距离自动导航`,
      `最近结果距您 ${formatAmapDistance(workingList[0].distanceMeters)}: ${workingList[0].address}`
    );
    return {
      candidates: workingList.slice(0, 6),
      needsConfirmation: true,
      confirmationNote: `未在您附近找到「${kw}」，以下候选距离较远，请确认后再生成路线：`,
    };
  }

  // 检查是否出现多个重名或同词地点（如多个“万达广场”、“星巴克”等）
  const normalizedKw = kw.replace(/\s+/g, '').toLowerCase();
  const exactOrClose = workingList.filter(p => {
    const n = p.name.replace(/\s+/g, '').toLowerCase();
    return n === normalizedKw || n.includes(normalizedKw) || normalizedKw.includes(n);
  });
  const candidatePool = (exactOrClose.length >= 2 ? exactOrClose : workingList).slice(0, 6);

  if (candidatePool.length >= 2) {
    // 若第一条与第二条名称高度相似或不在同一具体点（相距 > 150m），交由用户确认
    const p0 = candidatePool[0];
    const p1 = candidatePool[1];
    const gap =
      p0.lng !== undefined && p0.lat !== undefined && p1.lng !== undefined && p1.lat !== undefined
        ? calcDistanceMetersClient(p0.lat, p0.lng, p1.lat, p1.lng)
        : 9999;
    if (gap > 150) {
      addLog(
        'info',
        'Amap',
        `检索到多个「${kw}」候选点位，等待用户确认`,
        candidatePool.map(p => `${p.name} - ${p.address}${p.distanceMeters ? ` (${formatAmapDistance(p.distanceMeters)})` : ''}`).join('\n')
      );
      return {
        candidates: candidatePool,
        needsConfirmation: true,
        confirmationNote: hasOrigin
          ? `检测到多个匹配「${kw}」的就近地点（已按距离从近到远排序），请点击确认终点：`
          : `检测到多个匹配「${kw}」的地点，请确认具体目的地后再生成路线：`,
      };
    }
  }

  return { candidates: [candidatePool[0]], needsConfirmation: false };
}

export async function geocodeAmapPlace(
  amapKey: string,
  address: string,
  city?: string,
  refOrigin?: AmapRefOrigin
): Promise<{ lng?: number; lat?: number; formattedAddress?: string; locationStr?: string; city?: string } | null> {
  const key = (amapKey || '').trim();
  if (!address.trim()) return null;
  const hasOrigin =
    typeof refOrigin?.lng === 'number' &&
    Number.isFinite(refOrigin.lng) &&
    typeof refOrigin?.lat === 'number' &&
    Number.isFinite(refOrigin.lat);
  const effectiveCity = city?.trim() || refOrigin?.city?.trim() || '';

  // 有用户坐标时优先走就近 POI 搜索，防止地理编码直接返回外省同名点
  if (hasOrigin) {
    const poiRes = await searchAmapPlaces(key, address, effectiveCity || undefined, refOrigin);
    const p = poiRes.pois[0];
    if (p?.lng && p?.lat) {
      if (typeof p.distanceMeters === 'number' && p.distanceMeters > 150000 && !city?.trim()) {
        addLog('warn', 'Amap', `地理编码「${address}」最近匹配仍过远 (${formatAmapDistance(p.distanceMeters)})，已跳过自动采用`);
        return null;
      }
      return {
        lng: p.lng,
        lat: p.lat,
        formattedAddress: p.address,
        locationStr: `${p.lng},${p.lat}`,
        city: p.cityname || effectiveCity || undefined,
      };
    }
  }

  if (!key) {
    const freeRes = await searchAmapPlaces('', address, effectiveCity || undefined, refOrigin);
    const p = freeRes.pois[0];
    if (p?.lng && p?.lat) {
      return {
        lng: p.lng,
        lat: p.lat,
        formattedAddress: p.address,
        locationStr: `${p.lng},${p.lat}`,
        city: p.cityname || effectiveCity || undefined,
      };
    }
    return null;
  }
  try {
    const res = await fetch('/api/amap/geocode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        key,
        address: address.trim(),
        city: effectiveCity,
        userCity: refOrigin?.city?.trim() || '',
        originLng: hasOrigin ? refOrigin!.lng : undefined,
        originLat: hasOrigin ? refOrigin!.lat : undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.found && data.lng !== undefined && data.lat !== undefined) {
      const lng = Number(data.lng);
      const lat = Number(data.lat);
      addLog('info', 'Amap', `地理编码成功: ${address}`, `${typeof data.address === 'string' ? data.address : ''} (${lng},${lat})`.trim());
      return {
        lng: Number.isFinite(lng) ? lng : undefined,
        lat: Number.isFinite(lat) ? lat : undefined,
        formattedAddress: typeof data.address === 'string' ? data.address : undefined,
        locationStr: Number.isFinite(lng) && Number.isFinite(lat) ? `${lng},${lat}` : undefined,
        city: typeof data.city === 'string' && data.city ? data.city : effectiveCity || undefined,
      };
    }
    if (!res.ok) {
      addLog('error', 'Amap', `地理编码失败: ${address}`, data.error || `HTTP ${res.status}`);
    } else {
      addLog('warn', 'Amap', `地理编码未命中，回退地点检索: ${address}`, effectiveCity || '全国');
    }
    const poiRes = await searchAmapPlaces(key, address, effectiveCity || undefined, refOrigin);
    const p = poiRes.pois[0];
    if (p?.lng && p?.lat) {
      return {
        lng: p.lng,
        lat: p.lat,
        formattedAddress: p.address,
        locationStr: `${p.lng},${p.lat}`,
        city: p.cityname || effectiveCity || undefined,
      };
    }
    return null;
  } catch (err) {
    addLog('error', 'Amap', `地理编码异常: ${address}`, err instanceof Error ? err.message : String(err));
    return null;
  }
}

export async function resolveAmapRoute(
  amapKey: string,
  origin: string,
  destination: string,
  mode: 'driving' | 'walking' | 'transit' = 'driving',
  refOrigin?: AmapRefOrigin,
  confirmedDestCoord?: string
): Promise<{
  originCoord?: string;
  destCoord?: string;
  distanceText?: string;
  durationText?: string;
  distanceMeters?: number;
  durationSeconds?: number;
  steps?: string[];
} | null> {
  const key = (amapKey || '').trim();
  if (!key || (!destination.trim() && !confirmedDestCoord)) return null;
  const hasOrigin =
    typeof refOrigin?.lng === 'number' &&
    Number.isFinite(refOrigin.lng) &&
    typeof refOrigin?.lat === 'number' &&
    Number.isFinite(refOrigin.lat);
  const coordRegex = /^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/;
  try {
    let originParam = '';
    if (hasOrigin && (!origin.trim() || /(当前位置|我的位置|这里|这儿|现在位置)/.test(origin))) {
      originParam = `${refOrigin!.lng},${refOrigin!.lat}`;
    } else if (coordRegex.test(origin.trim())) {
      originParam = origin.trim();
    } else if (origin.trim()) {
      const origGeo = await geocodeAmapPlace(key, origin.trim(), refOrigin?.city, refOrigin);
      originParam = origGeo?.locationStr || (hasOrigin ? `${refOrigin!.lng},${refOrigin!.lat}` : origin.trim());
    } else if (hasOrigin) {
      originParam = `${refOrigin!.lng},${refOrigin!.lat}`;
    }

    let destParam = confirmedDestCoord && coordRegex.test(confirmedDestCoord) ? confirmedDestCoord : '';
    if (!destParam) {
      if (coordRegex.test(destination.trim())) {
        destParam = destination.trim();
      } else {
        const destGeo = await geocodeAmapPlace(key, destination.trim(), refOrigin?.city, refOrigin);
        destParam = destGeo?.locationStr || '';
      }
    }

    if (!originParam || !destParam) {
      addLog('warn', 'Amap', '路线规划中止：缺少起点或已确认终点坐标', `origin=${origin} | dest=${destination}`);
      return destParam ? { destCoord: destParam } : null;
    }

    const res = await fetch('/api/amap/direction', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        key,
        origin: originParam,
        destination: destParam,
        mode,
        userCity: refOrigin?.city?.trim() || '',
        originLng: hasOrigin ? refOrigin!.lng : undefined,
        originLat: hasOrigin ? refOrigin!.lat : undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      addLog('error', 'Amap', `路线规划失败: ${destination}`, data.error || `HTTP ${res.status}`);
      return null;
    }
    const distMeters = typeof data.distanceMeters === 'number' ? data.distanceMeters : undefined;
    const durSeconds = typeof data.durationSeconds === 'number' ? data.durationSeconds : undefined;
    const out = {
      originCoord: typeof data.originCoord === 'string' ? data.originCoord : originParam,
      destCoord: typeof data.destCoord === 'string' ? data.destCoord : destParam,
      distanceText:
        (typeof data.distanceText === 'string' && data.distanceText) ||
        (distMeters
          ? distMeters >= 1000
            ? `${(distMeters / 1000).toFixed(1)} 公里`
            : `${distMeters} 米`
          : undefined),
      durationText:
        (typeof data.durationText === 'string' && data.durationText) ||
        (durSeconds ? `约 ${Math.max(1, Math.round(durSeconds / 60))} 分钟` : undefined),
      distanceMeters: distMeters,
      durationSeconds: durSeconds,
      steps: Array.isArray(data.steps) ? data.steps.filter((s: unknown) => typeof s === 'string') : undefined,
    };
    addLog('info', 'Amap', `路线规划成功 (${mode}): ${origin} → ${destination}`, `${out.distanceText || ''} ${out.durationText || ''}`.trim());
    return out;
  } catch (err) {
    addLog('error', 'Amap', `路线规划异常: ${destination}`, err instanceof Error ? err.message : String(err));
    return null;
  }
}

export async function autoSummarizeConversationMemory(
  state: AppState,
  targetCharId: string
): Promise<{ memory: MemoryEntry; newLastMsgTs: number; newSummarizedCount: number } | null> {
  if (state.apiConfig.enableAutoSummarize === false) return null;
  const char = state.characters?.find(c => c.id === targetCharId);
  if (!char) return null;

  const charMsgs = (state.messages || [])
    .filter(
      m =>
        !m.groupId &&
        m.characterId === targetCharId &&
        (m.type === 'text' ||
          m.type === 'voice' ||
          m.type === 'location' ||
          m.type === 'amap_route' ||
          m.type === 'sing' ||
          m.type === 'red_packet' ||
          m.type === 'transfer' ||
          (m.type === 'call_log' && m.callTranscript && m.callTranscript.length > 0))
    )
    .sort((a, b) => a.timestamp - b.timestamp);

  // 按用户设定的上下文条数严格分块总结：例如 N=100 时，满100条总结第1~100条为第1条长期记忆，满200条总结第101~200条为第2条
  const windowSize = Math.max(8, state.apiConfig.contextWindowSize || 40);
  const startIdx = Math.max(0, char.autoSummaryChunkCount ?? 0);
  if (charMsgs.length < startIdx + windowSize) return null;

  const endIdx = startIdx + windowSize;
  const chunkIndex = Math.floor(startIdx / windowSize) + 1;
  const chunkMsgs = charMsgs.slice(startIdx, endIdx);
  if (chunkMsgs.length === 0) return null;

  const perLineCap = chunkMsgs.length > 80 ? 80 : 120;
  const userName = state.userProfile?.name || '玩家';
  const digestLines = chunkMsgs
    .map(m => {
      if (m.type === 'call_log' && m.callTranscript?.length) {
        const turnsSummary = m.callTranscript
          .map(t => `${t.speaker === 'user' ? userName : char.name}:${t.text}`)
          .join(' / ');
        return `[通话(${m.content})] ${turnsSummary.slice(0, 140)}`;
      }
      return `${m.sender === 'user' ? userName : char.name}: ${String(m.content || '').replace(/\s+/g, ' ').slice(0, perLineCap)}`;
    })
    .join('\n');

  const newLastMsgTs = chunkMsgs[chunkMsgs.length - 1].timestamp;
  let summaryContent = '';

  if (
    state.apiConfig.mode === 'api' &&
    state.apiConfig.chatEndpoint &&
    state.apiConfig.autoSummaryMode !== 'local'
  ) {
    try {
      const aiSummary = await performLlmRequest(
        state.apiConfig.chatEndpoint,
        state.apiConfig.apiType || 'openai',
        state.apiConfig.modelName,
        state.apiConfig.apiKey,
        [
          {
            role: 'system',
            content:
              '你是对话长期记忆整理助手。请将这一整段对话提炼成 1 段简洁准确的中文长期记忆摘要（80~180字），保留重要约定、人物状态、情感进展、时空背景与关键事实。只输出纯摘要内容，不要前缀或列表编号。',
          },
          {
            role: 'user',
            content: `以下是「${userName}」与「${char.name}」第 ${startIdx + 1}~${endIdx} 条对话，请提炼成第 ${chunkIndex} 条长期记忆：\n${digestLines}`,
          },
        ],
        { temperature: 0.3, maxTokens: 420, stripThoughtTags: true },
        24000
      );
      summaryContent = aiSummary.trim();
    } catch {
      // fall back to local digest below
    }
  }

  if (!summaryContent) {
    const sampleUser = chunkMsgs.filter(m => m.sender === 'user').slice(-3).map(m => m.content.slice(0, 28));
    const sampleChar = chunkMsgs.filter(m => m.sender === 'character').slice(-3).map(m => m.content.slice(0, 28));
    summaryContent = `${userName}聊到：${sampleUser.join(' / ') || '日常交流'}；${char.name}回应：${sampleChar.join(' / ') || '陪伴互动'}。`;
  }

  const taggedSummary = `[第${chunkIndex}条长期记忆 · 第${startIdx + 1}~${endIdx}条] ${summaryContent}`;
  const now = Date.now();
  const memory: MemoryEntry = {
    id: `mem_auto_${now}_${Math.random().toString(36).slice(2, 6)}`,
    characterId: targetCharId,
    content: taggedSummary.slice(0, 320),
    category: '重要事件',
    importance: 'high',
    createdAt: now,
    lastReviewedAt: now,
    reviewCount: 1,
    stabilityHours: 168,
    isPinned: false,
  };

  addLog('info', 'Memory', `已自动总结 ${char.name} 第 ${startIdx + 1}~${endIdx} 条对话为第 ${chunkIndex} 条长期记忆`, memory.content);
  return { memory, newLastMsgTs, newSummarizedCount: endIdx };
}

/**
 * 拉取画图 API 可用模型列表（支持解析可选参数 Schema；失败则返回空列表供用户留空或手动填写）
 */
export async function fetchImageModels(apiConfig: Pick<
  AppState['apiConfig'],
  'imageProvider' | 'imageEndpoint' | 'imageApiKey' | 'apiKey'
>): Promise<{ success: boolean; models: FetchedImageModel[]; error?: string }> {
  try {
    const res = await fetch('/api/image/models', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: apiConfig.imageProvider || 'pollinations',
        endpoint: apiConfig.imageEndpoint || '',
        apiKey: apiConfig.imageApiKey || apiConfig.apiKey || '',
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success || !Array.isArray(data.models)) {
      const errMsg = data.error || `HTTP ${res.status}`;
      addLog('warn', 'ImageModels', '拉取画图模型列表未返回数据', errMsg);
      return { success: false, models: [], error: errMsg };
    }
    const models: FetchedImageModel[] = data.models
      .map((item: Record<string, unknown>) => {
        const id = String(item.id || '').trim();
        if (!id) return null;
        const params = parseRemoteModelParamSchema(item);
        return {
          id,
          label: typeof item.label === 'string' && item.label.trim() ? item.label.trim() : id,
          params: params.length > 0 ? params : undefined,
        } as FetchedImageModel;
      })
      .filter(Boolean) as FetchedImageModel[];
    addLog('info', 'ImageModels', `已拉取 ${models.length} 个画图模型`, models.slice(0, 12).map(m => m.id).join(', '));
    return { success: true, models };
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    addLog('error', 'ImageModels', '拉取画图模型列表异常', errMsg);
    return { success: false, models: [], error: `拉取失败: ${errMsg}` };
  }
}

/**
 * 调用已配置的画图 API 生成图片（模型与参数完全按用户配置/所选模型动态透传，不写死 NAI 参数）
 */
export async function generateImageFromConfig(
  prompt: string,
  apiConfig: AppState['apiConfig'],
  overrides?: {
    negativePrompt?: string;
    artistPrompt?: string;
    qualityTags?: string;
    customParams?: Record<string, string | number | boolean>;
  }
): Promise<{ imageUrl?: string; error?: string }> {
  try {
    const resolvedNegativePrompt =
      overrides?.negativePrompt !== undefined
        ? overrides.negativePrompt
        : apiConfig.imageNegativePrompt || '';
    const resolvedArtistPrompt =
      overrides?.artistPrompt !== undefined
        ? overrides.artistPrompt
        : apiConfig.imageArtistPrompt || '';
    const resolvedQualityTags =
      overrides?.qualityTags !== undefined
        ? overrides.qualityTags
        : apiConfig.imageQualityTags || '';
    const customParams = collectConfiguredImageCustomParams(apiConfig, {
      negativePrompt: resolvedNegativePrompt,
      customParams: overrides?.customParams,
    });

    const body: Record<string, unknown> = {
      provider: apiConfig.imageProvider || 'pollinations',
      prompt,
      endpoint: apiConfig.imageEndpoint || '',
      apiKey: apiConfig.imageApiKey || apiConfig.apiKey || '',
      model: (apiConfig.imageModel || '').trim(),
      size: (apiConfig.imageSize || '').trim(),
      artistPrompt: resolvedArtistPrompt,
      qualityTags: resolvedQualityTags,
      negativePrompt: resolvedNegativePrompt,
      customParams,
    };

    if (apiConfig.imageSampler?.trim()) body.sampler = apiConfig.imageSampler.trim();
    if (typeof apiConfig.imageSteps === 'number' && apiConfig.imageSteps > 0) body.steps = apiConfig.imageSteps;
    if (typeof apiConfig.imageScale === 'number' && apiConfig.imageScale > 0) body.scale = apiConfig.imageScale;
    if (typeof apiConfig.imageCfgRescale === 'number' && apiConfig.imageCfgRescale >= 0) body.cfgRescale = apiConfig.imageCfgRescale;
    if (apiConfig.imageNoiseSchedule?.trim()) body.noiseSchedule = apiConfig.imageNoiseSchedule.trim();
    if (apiConfig.imageVarietyBoost) body.varietyBoost = true;
    if (typeof apiConfig.imageSeed === 'number' && apiConfig.imageSeed > 0) body.seed = apiConfig.imageSeed;

    const res = await fetch('/api/image/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.imageUrl) {
      const errMsg = data.error || `HTTP ${res.status}`;
      addLog('error', 'ImageGen', `生图请求失败 (${apiConfig.imageProvider || 'pollinations'})`, `${prompt.slice(0, 120)}\n${errMsg}`);
      return { error: errMsg };
    }
    addLog('info', 'ImageGen', `生图完成 (${apiConfig.imageProvider || 'pollinations'})`, `Prompt: ${prompt.slice(0, 140)}`);
    return { imageUrl: String(data.imageUrl) };
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    addLog('error', 'ImageGen', '生图接口异常', errMsg);
    return { error: errMsg };
  }
}

/**
 * 根据聊天需求、角色外貌人设与小说/对话场景，草拟可由用户编辑确认的生图提示词（兼容 ST-BaiBai-Image NAI Tag 风格）
 */
export async function draftImagePromptFromChat(
  state: AppState,
  userRequestText: string,
  targetChar?: CharacterCard,
  aiReplyText?: string,
  chatMode: PromptMode = 'wechat'
): Promise<{ prompt: string; caption?: string }> {
  const char = resolveActiveCharacter(state, targetChar);
  const localDraft = buildLocalImagePromptFromTopic(userRequestText, char, chatMode, {
    apiConfig: state.apiConfig,
  });

  if (state.apiConfig.mode !== 'api' || !state.apiConfig.chatEndpoint) {
    return localDraft;
  }

  const useNai = isNaiConfigured(state.apiConfig);
  const includeNl =
    state.apiConfig.imageNaturalLanguage ?? naiSupportsNaturalLanguage(state.apiConfig.imageModel);

  try {
    const genderCn = char.gender === 'female' ? '女性' : char.gender === 'male' ? '男性' : '中性/自定义';
    const recentMsgs = (state.messages || [])
      .filter(m => !m.groupId && m.characterId === char.id && m.type === 'text')
      .slice(-4)
      .map(m => `${m.sender === 'user' ? state.userProfile?.name || '玩家' : char.name}: ${m.content.slice(0, 80)}`)
      .join('\n');

    const promptReq = useNai
      ? `玩家刚刚在${chatMode === 'novel' ? '小说沉浸模式' : '微信对话'}中向角色「${char.name}」提出发图/生图请求：
玩家的话：「${userRequestText}」
${aiReplyText ? `角色刚刚的文字回复：「${aiReplyText.slice(0, 140)}」` : ''}
角色信息：性别 ${genderCn}，外貌与穿搭：${char.appearance || '请合理具象化发色、瞳色与服装材质'}，当前状态：${char.statusText || '在线'}。
近期对话片段：
${recentMsgs || '（无）'}

请根据当前场景与人物特征输出 NovelAI 专用提示词（不要包含 quality/masterpiece 等质量词，也不要引号或中文解释）。`
      : `玩家刚刚在${chatMode === 'novel' ? '小说沉浸模式' : '微信对话'}中向角色「${char.name}」提出发图/生图请求：
玩家的话：「${userRequestText}」
${aiReplyText ? `角色刚刚的文字回复：「${aiReplyText.slice(0, 140)}」` : ''}
角色信息：性别 ${genderCn}，外貌与穿搭：${char.appearance || '自然优雅、符合人设'}，当前状态：${char.statusText || '在线'}。
近期对话片段：
${recentMsgs || '（无）'}

请根据玩家想看的内容（如果让角色自拍/发个人照/看此刻画面，就融入角色性别与外貌穿搭细节；如果要求生成某风景/物品/指定场景，就围绕该主题精细构图），撰写一段清晰高质量的英文 AI 绘画 Prompt（40~85个英文单词），适合直接交给画图 API 生成图片。
只输出纯英文 Prompt，不要引号、中文解释或额外前缀。`;

    const aiPrompt = await performLlmRequest(
      state.apiConfig.chatEndpoint,
      state.apiConfig.apiType || 'openai',
      state.apiConfig.modelName,
      state.apiConfig.apiKey,
      [
        {
          role: 'system',
          content: useNai
            ? buildNaiPromptWriterInstruction(includeNl)
            : 'You are an expert AI image prompt writer. Output only one clean, vivid English image generation prompt with lighting, composition, style, and subject details.',
        },
        { role: 'user', content: promptReq },
      ],
      { temperature: 0.7, maxTokens: 260, stripThoughtTags: true },
      14000
    );

    if (aiPrompt.trim()) {
      return {
        prompt: aiPrompt.replace(/^["'`]+|["'`]+$/g, '').trim(),
        caption: localDraft.caption,
      };
    }
  } catch {
    // fallback to local draft
  }

  return localDraft;
}

/**
 * 语音 / 视频通话中的实时双向对话响应（结合通话已说过内容、字符人设与语种）
 */
export function detectCallHangupIntent(rawText: string): {
  shouldHangUp: boolean;
  cleanText: string;
} {
  const raw = String(rawText || '');
  const hasTag = /\[(?:HANGUP|HANG_UP|END_CALL|挂断|结束通话)\]/i.test(raw);
  const stripped = raw
    .replace(/\[(?:HANGUP|HANG_UP|END_CALL|挂断|结束通话)\]/gi, '')
    .trim();
  const hasExplicitAction =
    /[（(]\s*(?:直接|冷冷地|生气地|无奈地|匆忙|默默)?(?:挂断(?:了)?(?:电话|语音|视频)?|挂电话|把电话挂了)\s*[）)]/.test(raw) ||
    /(?:我|那我|这边|实在)?(?:先挂(?:了|啦|咯|电话|语音|视频)|挂电话(?:了|啦)|挂断(?:了|啦|吧)?|把电话挂了)(?:[。！!~～，,]|$)/.test(stripped);
  return {
    shouldHangUp: hasTag || hasExplicitAction,
    cleanText: stripped,
  };
}

export async function generateCallVoiceReply(
  state: AppState,
  userSpokenText: string,
  callType: 'voice' | 'video',
  callTurns: { speaker: 'user' | 'character'; text: string }[],
  targetChar?: CharacterCard
): Promise<string> {
  const char = resolveActiveCharacter(state, targetChar);
  const nick = char.userNickname || state.userProfile?.name || '你';
  const period = getTimePeriodLabel(new Date().getHours());
  const text = userSpokenText.trim();

  const localReplyPool =
    callType === 'video'
      ? [
          `嗯，我在镜头里正看着你呢，${nick}，你刚才说的我都记在心里啦。`,
          `听见了，你那边信号很清晰，不过怎么感觉你说话还带点笑意呀？`,
          `好呀，那就按${nick}说的办，现在${period}了别忙太累。`,
        ]
      : [
          `听得很清楚呢${nick}，怎么突然在电话里和我聊起这个呀？`,
          `嗯嗯，我在电话这头认真听着呢，你继续往下说。`,
          `有我在呢，${period}通着电话听你声音感觉安心好多。`,
        ];

  let localFallback = localReplyPool[Math.floor(Math.random() * localReplyPool.length)];
  if (/挂电话|先挂了|挂断|晚安拜拜/.test(text)) {
    localFallback = `好呀，那我先挂啦，待会儿聊。[HANGUP]`;
  } else if (/想你|喜欢|爱/.test(text)) {
    localFallback = `听见你亲口这么说，我耳朵都要发烫啦，我也很想你。`;
  } else if (/在干嘛|做什么|忙什么/.test(text)) {
    localFallback = `刚刚还在想你呢，结果你就把${callType === 'video' ? '视频' : '语音'}拨过来了。`;
  } else if (/累|困|难过|开心/.test(text)) {
    localFallback = `隔着电话听你语气就知道啦，别撑着，慢慢跟我聊一会儿。`;
  }

  if (state.apiConfig.mode !== 'api' || !state.apiConfig.chatEndpoint) {
    return localFallback;
  }

  const callTranscript = callTurns
    .slice(-8)
    .map(t => `${t.speaker === 'user' ? nick : char.name}: ${t.text}`)
    .join('\n');

  const prompt = `当前真实时间为${getRealTimeContextString()}。
你正在与玩家进行实时微信${callType === 'video' ? '视频' : '语音'}通话（已接通状态）。
${callTranscript ? `刚才电话里已经聊过：\n${callTranscript}\n` : ''}玩家刚刚在电话里对你说："${text}"

请以「${char.name}」的身份直接用纯口语接话回应（10~55字，不要写括号心理或动作旁白，自然像真人在打${callType === 'video' ? '视频' : '语音'}电话一样）。
只有当你决定**立刻挂断这通电话**（例如明确告别要挂了、生气挂断、急事必须先挂）时，才在回复末尾附上 [HANGUP]；正常继续聊天时绝不要加 [HANGUP]。`;

  const res = await sendChatMessage(state, prompt, {
    overrideChar: char,
    appendExtraUserPrompt: true,
    localFallbackText: localFallback,
    purpose: 'call',
    maxTokensOverride: 260,
  });

  const { shouldHangUp, cleanText } = detectCallHangupIntent(res.text);
  const sanitized = sanitizeCallDialogueText(cleanText, shouldHangUp ? '好，那我先挂啦。' : localFallback.replace(/\[HANGUP\]/gi, ''));
  return shouldHangUp ? `${sanitized}[HANGUP]` : sanitized;
}

/**
 * 视频通话：严格结合角色性别、外貌描述、正在做的事情、真实时间与聊天上下文生成画面提示词，并绘制真实微信视频通话画面
 */
export function buildLocalVideoCoverPrompt(
  state: AppState,
  targetChar?: CharacterCard
): string {
  const char = resolveActiveCharacter(state, targetChar);
  if (isNaiConfigured(state.apiConfig)) {
    const includeNl =
      state.apiConfig.imageNaturalLanguage ??
      naiSupportsNaturalLanguage(state.apiConfig.imageModel);
    return buildNaiLocalTagsPrompt({
      userText: '视频通话近照自拍',
      char,
      chatMode: 'wechat',
      includeNaturalLanguage: includeNl,
    }).prompt;
  }

  const nowHour = new Date().getHours();
  const isRealNight = nowHour >= 19 || nowHour < 6;
  const recentMsgs = state.messages
    .filter(m => !m.groupId && m.characterId === char.id && m.type !== 'poke')
    .slice(-8)
    .map(m => `${m.sender === 'user' ? '玩家' : char.name}: ${m.content}`)
    .join('\n');

  const genderEn =
    char.gender === 'female'
      ? 'young East Asian woman'
      : char.gender === 'male'
        ? 'young handsome East Asian man'
        : 'charming young East Asian companion';
  const appearanceHint = char.appearance?.trim()
    ? char.appearance.trim()
    : char.gender === 'female'
      ? 'soft dark wavy hair, gentle expressive eyes, cozy knitwear'
      : 'neat slightly tousled dark hair, clear sharp eyes, relaxed casual sweater';

  const statusLower = `${char.statusText || ''} ${recentMsgs}`;
  let doingNow = isRealNight
    ? 'resting on bed or at a cozy study desk holding phone to video call before sleep'
    : 'sitting comfortably by a bright room window holding phone during a video call';
  if (/(咖啡|奶茶|茶|咖啡厅|甜点|下午茶)/.test(statusLower)) {
    doingNow = 'sitting at a cozy wooden cafe table with a warm drink beside them while video calling';
  } else if (/(做饭|做菜|下厨|吃饭|面|晚餐|午饭)/.test(statusLower)) {
    doingNow = 'in a warm kitchen/dining room preparing or enjoying a meal while holding the phone for video call';
  } else if (/(工作|加班|写|代码|学习|看书|复习|画画)/.test(statusLower)) {
    doingNow = 'at a desk with an open notebook or laptop beside warm desk lamp, pausing to video call';
  } else if (/(听歌|音乐|吉他|练歌)/.test(statusLower)) {
    doingNow = 'wearing casual headphones or resting near music setup in a cozy room while video calling';
  } else if (/(逛街|散步|外面|出门|雨|伞)/.test(statusLower)) {
    doingNow = 'walking outdoors along a quiet scenic street holding the phone front-camera up for video chat';
  }

  return (
    `Vertical 9:16 authentic WeChat front-camera video call POV selfie portrait of a ${genderEn} (${char.name}), ` +
    `appearance details: ${appearanceHint}, currently ${doingNow}, ` +
    `${isRealNight ? 'soft warm indoor bedside lamp night lighting' : 'natural soft daylight lighting'}, ` +
    `eye-level webcam lens looking affectionately straight into the camera, natural candid expression, realistic film photography aesthetic`
  );
}

export async function draftVideoCoverPrompt(
  state: AppState,
  targetChar?: CharacterCard
): Promise<string> {
  const char = resolveActiveCharacter(state, targetChar);
  const fallbackPrompt = buildLocalVideoCoverPrompt(state, char);
  if (state.apiConfig.mode !== 'api' || !state.apiConfig.chatEndpoint) {
    return fallbackPrompt;
  }

  const useNai = isNaiConfigured(state.apiConfig);
  const includeNl =
    state.apiConfig.imageNaturalLanguage ?? naiSupportsNaturalLanguage(state.apiConfig.imageModel);

  const recentMsgs = state.messages
    .filter(m => !m.groupId && m.characterId === char.id && m.type !== 'poke')
    .slice(-8)
    .map(m => `${m.sender === 'user' ? '玩家' : char.name}: ${m.content}`)
    .join('\n');

  try {
    const genderCn = char.gender === 'female' ? '女性' : char.gender === 'male' ? '男性' : '中性/自定义';
    const promptReq = useNai
      ? `当前真实时间：${getRealTimeContextString()}。
请根据以下角色的【性别】、【外貌描述】与【最近聊天正在做的事情】，编写视频通话前置镜头 POV 画面的 NovelAI Danbooru 提示词（包含 front-camera / looking at viewer / upper body 等标签，不写质量词）：
角色名字：${char.name}
角色性别：${genderCn}
外貌与穿搭描述：${char.appearance || '请结合人设合理具象化外貌发型与服饰'}
当前状态：${char.statusText || '在线'}
最近聊天上下文：
${recentMsgs || '刚打开视频通话准备和你聊天。'}`
      : `当前真实时间：${getRealTimeContextString()}。
请根据以下角色的【性别】、【外貌描述】、【当前状态与聊天上下文中正在做的事情】以及当前真实时段光线，提炼一句英文画图 Prompt，生成微信视频通话的对方实时前置摄像头画面。
角色名字：${char.name}
角色性别：${genderCn}
外貌与穿搭描述：${char.appearance || '请结合人设合理具象化外貌发型与服饰'}
当前微信状态：${char.statusText || '在线'}
性格背景：${char.personality || '温柔自然'}；${char.additionalNotes || ''}
最近聊天上下文（推断TA此刻正在做的事情与所处场景）：
${recentMsgs || '刚打开微信准备和你打视频通话。'}

硬性要求：
1. 必须清晰体现角色性别（${genderCn}）、具体外貌发型/五官/穿搭细节，以及此刻正在做的动作/场景（例如在桌前工作、喝咖啡、靠窗休息、散步等）。
2. 镜头视角必须是手机前置摄像头第一人称视频通话 POV（front-camera video call POV, looking directly at phone camera, vertical 9:16 portrait）。
3. 只输出一句纯英文 Prompt（45~90个英文单词），不要任何中文解释、引号或前缀。`;

    const aiPrompt = await performLlmRequest(
      state.apiConfig.chatEndpoint,
      state.apiConfig.apiType || 'openai',
      state.apiConfig.modelName,
      state.apiConfig.apiKey,
      [
        {
          role: 'system',
          content: useNai
            ? buildNaiPromptWriterInstruction(includeNl)
            : 'You are an expert AI image prompt writer. Output only one clean English prompt matching the subject gender, appearance, and current activity.',
        },
        { role: 'user', content: promptReq },
      ],
      { temperature: 0.7, maxTokens: 220, stripThoughtTags: true },
      15000
    );
    if (aiPrompt.trim()) {
      return aiPrompt.replace(/^["'`]+|["'`]+$/g, '').trim();
    }
  } catch {
    // Fallback to appearance + gender + activity enriched prompt above
  }

  return fallbackPrompt;
}

/**
 * 为微信视频通话生成契合人设、性别与实时场景的对方实时画面
 */
export async function generateVideoCallCover(
  state: AppState,
  targetChar?: CharacterCard,
  customPromptOverride?: string
): Promise<{ imageUrl?: string; prompt: string; error?: string }> {
  const generatedPrompt = customPromptOverride?.trim()
    ? customPromptOverride.trim()
    : await draftVideoCoverPrompt(state, targetChar);

  const imgRes = await generateImageFromConfig(generatedPrompt, state.apiConfig);
  return {
    imageUrl: imgRes.imageUrl,
    prompt: generatedPrompt,
    error: imgRes.error,
  };
}

/**
 * 群聊智能调度：完全模拟真人微信群聊氛围，随机选取 1~3 位想冒泡的群成员（不按顺序机械轮流）
 */
export function pickGroupResponders(
  group: GroupChat,
  characters: CharacterCard[],
  _groupMessages: Message[],
  latestUserText: string
): CharacterCard[] {
  const members = group.memberIds
    .map(id => characters.find(c => c.id === id))
    .filter((c): c is CharacterCard => Boolean(c));
  if (members.length === 0) return [];

  const shuffled = [...members];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const text = latestUserText || '';
  const mentioned = shuffled.filter(m => {
    const n = m.name?.trim();
    return Boolean(n && (text.includes(`@${n}`) || text.includes(n)));
  });

  if (mentioned.length > 0) {
    // 有人被 @ 时，被 @ 的优先回话，另随机决定是否顺便有 1 位旁观群友插话
    if (mentioned.length === 1 && shuffled.length > 1 && Math.random() < 0.38) {
      const others = shuffled.filter(m => m.id !== mentioned[0].id);
      const bystander = others[Math.floor(Math.random() * others.length)];
      return bystander ? [mentioned[0], bystander] : [mentioned[0]];
    }
    return mentioned.slice(0, 3);
  }

  // 随机人数：约 45% 只有 1 人冒泡、40% 2 人互相接话、15% 3 人热闹聊起来
  const roll = Math.random();
  const count =
    members.length === 1
      ? 1
      : roll < 0.45
        ? 1
        : roll < 0.85 || members.length < 3
          ? Math.min(2, members.length)
          : Math.min(3, members.length);

  return shuffled.slice(0, count);
}

/**
 * 群聊单角色随机接力生成一条真实群聊回复（支持接话玩家、互相回复/无视其他群友，或输出 [SKIP] 本轮潜水不回）
 */
export async function generateGroupMemberReply(
  state: AppState,
  group: GroupChat,
  targetMember: CharacterCard,
  groupMessages: Message[],
  triggerInstruction: string,
  imageUrl?: string
): Promise<{ text: string; thoughtContent?: string; quickOptions?: string[]; catNotes?: MeowssiahNote[]; skipped?: boolean; source: 'api' | 'local_fallback'; errorMessage?: string }> {
  const userName = state.userProfile?.name || '我';
  const nick = targetMember.userNickname || userName || '你';
  const members = group.memberIds
    .map(id => state.characters.find(c => c.id === id))
    .filter((c): c is CharacterCard => Boolean(c));
  const otherMembers = members.filter(m => m.id !== targetMember.id);
  const period = getTimePeriodLabel(new Date().getHours());

  const lastCharMsg = [...groupMessages].reverse().find(m => m.sender === 'character' && m.senderCharacterId !== targetMember.id);
  const lastSpeakerName = lastCharMsg?.senderName || otherMembers[0]?.name || '大家';

  const isNovelMode = group.chatDisplayMode === 'novel';

  // 本地模式自然群聊台词兜底（区分微信群聊与群像小说模式）
  const isVoiceHint = /(语音|说句话|听声音)/.test(triggerInstruction);
  const localPool = isNovelMode
    ? isVoiceHint
      ? [`[VOICE] ${nick}，刚才那一幕真该让你亲眼看看，现在${period}风都静下来了。`]
      : [
          `空气里还留着刚才对话后的余温。${targetMember.name}微微偏过头，目光先掠过${lastSpeakerName}，随后又稳稳落回到${nick}身上，唇角带着一点若有似无的笑意。\n\n“既然你们都这么说，那这一场戏，算我一个也无妨。”他低声接过话头，指尖轻敲着桌面，像是顺手把众人的节奏重新拢在了一起。`,
          `窗外的天色沉了半分，室内的光线却更显温和。${targetMember.name}听完众人的动静，不紧不慢地向前半步，语气里带着熟悉的从容。\n\n“${nick}刚才那句话倒是提醒我了，”他的视线在场间停驻片刻，“接下来怎么走，可别忘了把我算进去。”`,
          `沉默只持续了短短两秒。${targetMember.name}轻笑一声，眼神里透出几分旁观后的兴味。\n\n“${lastSpeakerName}还真是半点不肯吃亏……不过${nick}，这件事我站在你这边。”`,
        ]
    : isVoiceHint
      ? [`[VOICE] 喂喂，${nick}，在群里发个语音给你听，现在${period}可别偷懒呀。`]
      : [
          `（在群里冒了个泡）${nick}说得对呀，不过@${lastSpeakerName} 刚说那句我怎么有点不赞同哈哈 [MEME:尊嘟假嘟]`,
          `哈哈，刚才我还正想@你们呢，${nick}这消息发得太巧了 [MEME:好耶]`,
          `（悄悄附和）+1！算我一个，等会儿谁先去？[MEME:暗中观察]`,
          lastCharMsg ? `@${lastSpeakerName} 别理他，${nick}快告诉我后来怎么样了？✨` : `刚忙完抬头看群消息，怎么聊这么热闹？[MEME:笑不活了]`,
          `[VOICE] 你们聊什么呢这么开心，带上我一个呗。`,
        ];
  const localBanter = localPool[Math.floor(Math.random() * localPool.length)];

  if (state.apiConfig.mode !== 'api' || !state.apiConfig.chatEndpoint) {
    return { text: localBanter, source: 'local_fallback' };
  }

  const recentTranscript = groupMessages
    .slice(-14)
    .map(m => {
      if (m.sender === 'system') return `[群通知] ${m.content}`;
      const who = m.sender === 'user' ? `${userName}(玩家)` : m.senderName || '群友';
      if (m.type === 'red_packet') {
        return `${who}: [发出群红包 ¥${(m.redPacketAmount || 0).toFixed(2)} "${m.redPacketWish || ''}"]`;
      }
      if (m.type === 'voice') return `${who}: [语音] ${m.content}`;
      if (m.type === 'sing') return `${who}: [唱了首歌《${m.singTitle || '清唱'}》] ${m.content}`;
      if (m.type === 'image') return `${who}: [发了一张照片]`;
      if (m.type === 'meme') return `${who}: [发表情包：${m.memeTag || m.content}]`;
      return `${who}: ${m.content}`;
    })
    .join('\n');

  const memberIntro = members
    .map(m => `- ${m.name}（${m.gender === 'female' ? '女' : m.gender === 'male' ? '男' : 'TA'}）：${(m.personality || '').slice(0, 40)}`)
    .join('\n');

  const styleEnforcementLine = isNovelMode
    ? '5. 当前处于【沉浸式群像小说模式】：请用细腻的小说文学笔触续写「' + targetMember.name + '」的视角段落（包含环境氛围、神态动作、微表情与人物对话，对话可用“...”引号标出，自然承接上文他人的动作与言辞，约 90~260 字），切勿退化成简短微信聊天气泡，也不要替其他角色抢戏写完整台词。'
    : (targetMember.roleplayStyle || 'natural') === 'natural'
      ? '5. 严格遵守纯微信纯聊：禁止任何中文括号（...）、英文括号汉字(...)或星号*...*动作神态描写，直接发真实口语。'
      : '5. 可自然穿插简短微信神态括号（不超过10字）。';

  const grpLangPrompt = targetMember.languagePrompt?.trim()
    ? `\n6. 该角色语言风格要求：${targetMember.languagePrompt.trim()}`
    : targetMember.voiceLanguage && targetMember.voiceLanguage !== 'auto' && targetMember.voiceLanguage !== 'zh-CN'
      ? `\n6. 该角色指定交流语种为 ${targetMember.voiceLanguage}，请保持该语种表达习惯。`
      : '';

  const groupPrompt = isNovelMode
    ? `【沉浸式群像小说模式 · 请严格只以「${targetMember.name}」的视角续写一段场景】
剧情群组：${group.name}（在场人物共 ${members.length + 1} 人，含主角「${userName}」）
在场人物：
- ${userName}（主角，你私下称呼TA为「${nick}」）
${memberIntro}
当前时间背景：${getRealTimeContextString()}

近期剧情段落记录：
${recentTranscript || '（场景刚刚拉开序幕）'}

当前触发情境：${triggerInstruction}

群像小说写作法则：
1. 严格只从「${targetMember.name}」本人视角续写此刻的反应、动作、神态与台词，严禁替其他角色或主角代写台词和内心戏，也不要在段落最开头加「${targetMember.name}:」前缀。
2. 你可以自然与「${userName}」或刚出场的同伴（如 ${otherMembers.map(o => o.name).join('、') || '同伴'}）产生视线交汇、肢体细节或言语接锋，也可以安静站在一旁观察局势再开口。
3. 若当前剧情节奏恰好不适合由「${targetMember.name}」发言或接戏，请只输出一个词：[SKIP]。
4. 仅当场景要求发出语音台词时，在最开头加上 [VOICE]，随后写纯口语台词。
${styleEnforcementLine}${grpLangPrompt}`
    : `【真人微信群聊氛围 · 请严格只扮演「${targetMember.name}」一人】
群名称：${group.name}（共 ${members.length + 1} 人，含玩家「${userName}」）
群成员列表：
- ${userName}（玩家，你私下称呼TA为「${nick}」）
${memberIntro}
当前真实时间：${getRealTimeContextString()}

最近群聊记录（包含刚才群友的发言）：
${recentTranscript || '（群聊刚刚建立，气氛还很新鲜）'}

当前触发情境：${triggerInstruction}

真人回复法则：
1. 只能以「${targetMember.name}」本人的口吻与视角说话，严禁替其他群成员代写台词，也不要在开头加「${targetMember.name}:」前缀。
2. 你可以自由选择：直接回答「${userName}」、接茬/吐槽/反驳上一位群友（如 ${otherMembers.map(o => o.name).join('、') || '群友'}）、或者完全不理前面群友的话只和玩家/感兴趣的话题聊，全凭你当前人设与心情（10~70字）。可自然使用 emoji 与微信表情包（如 [MEME:暗中观察]、[MEME:笑不活了]、[MEME:尊嘟假嘟]、[MEME:贴贴]）。
3. 如果你觉得当前话题轮不到你插嘴、或性格使然此刻选择潜水沉默，请只输出一个词：[SKIP]。
4. 若想发语音，可在开头加上 [VOICE]，随后写纯口语台词。
${styleEnforcementLine}${grpLangPrompt}`;

  const res = await sendChatMessage(state, groupPrompt, {
    imageUrl,
    overrideChar: targetMember,
    appendExtraUserPrompt: true,
    localFallbackText: localBanter,
    purpose: 'chat',
    chatMode: isNovelMode ? 'novel' : 'wechat',
    includeThoughtChain: Boolean(targetMember.showThoughtChain),
  });

  if (/^\[SKIP\]/i.test(res.text.trim()) || res.text.trim() === 'SKIP') {
    addLog('info', 'GroupChat', `${targetMember.name} 选择本轮潜水沉默 ([SKIP])`);
    return { text: '', skipped: true, source: res.source };
  }

  // 防止模型偶尔自带 "角色名：" 前缀；仅在非小说纯聊风格下过滤动作括号
  const rawStripped = res.text.replace(new RegExp(`^${targetMember.name}[：:]\\s*`), '').trim();
  const shouldStripBrackets = !isNovelMode && (targetMember.roleplayStyle || 'natural') === 'natural';
  const safeLocalFallback = shouldStripBrackets
    ? stripBracketedDescriptions(localBanter) || localBanter
    : localBanter;
  const finalGroupText = shouldStripBrackets
    ? stripBracketedDescriptions(rawStripped) || rawStripped
    : rawStripped;
  return {
    ...res,
    text: finalGroupText || safeLocalFallback,
  };
}

/**
 * 朋友圈多角色自发互赞、互评与楼中楼互动（完全模拟真人发朋友圈与互相点评逻辑）
 */
export async function generateMutualMomentInteractions(
  state: AppState,
  targetPost: MomentPost,
  _allPosts: MomentPost[]
): Promise<{ likedByNames: string[]; newComments: MomentComment[] }> {
  const chars = state.characters || [];
  if (chars.length === 0) return { likedByNames: [], newComments: [] };

  // 候选交互者：除了发帖本人外随机抽 1~3 位；若帖子已有他人评论，发帖人本人也可能来回复评论
  const others = chars.filter(c => c.id !== targetPost.characterId);
  const shuffledOthers = [...others];
  for (let i = shuffledOthers.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffledOthers[i], shuffledOthers[j]] = [shuffledOthers[j], shuffledOthers[i]];
  }

  const sampleCount = Math.min(shuffledOthers.length, 1 + Math.floor(Math.random() * Math.min(3, Math.max(1, shuffledOthers.length))));
  const selected = shuffledOthers.slice(0, sampleCount);

  // 如果原本是角色发的动态且评论区已经有人留言，有 55% 概率本人也会回来回复一条
  const postOwner = targetPost.characterId ? chars.find(c => c.id === targetPost.characterId) : undefined;
  const participants: CharacterCard[] = [...selected];
  if (postOwner && targetPost.comments.length > 0 && Math.random() < 0.55) {
    participants.push(postOwner);
  }

  const likedByNames: string[] = [];
  const newComments: MomentComment[] = [];
  const existingLikes = new Set(targetPost.likes || []);
  const runningComments: MomentComment[] = [...(targetPost.comments || [])];

  for (const actor of participants) {
    const isOwner = actor.id === targetPost.characterId;
    const willLike = !isOwner && !existingLikes.has(actor.name) && Math.random() < 0.72;
    const willComment = Math.random() < (isOwner ? 0.8 : 0.65);

    if (!willLike && !willComment) continue;

    if (willLike) {
      likedByNames.push(actor.name);
      existingLikes.add(actor.name);
    }

    if (willComment) {
      const replyTargetComment =
        runningComments.length > 0 && Math.random() < 0.55
          ? runningComments[runningComments.length - 1]
          : undefined;
      const targetAuthor = replyTargetComment && replyTargetComment.author !== actor.name
        ? replyTargetComment.author
        : undefined;

      const localCommentPool = targetAuthor
        ? [
            `回复 ${targetAuthor}：哈哈我也正想说这个！`,
            `回复 ${targetAuthor}：确实，你们俩聊这么热闹都不带我？`,
            `回复 ${targetAuthor}：+1，下次记得叫上我一起。`,
          ]
        : [
            `刚刷到这条，氛围感拉满了~`,
            `可以啊，看着心情就很不错！`,
            `（点了个赞）今天过得挺充实嘛。`,
          ];
      const localPick = localCommentPool[Math.floor(Math.random() * localCommentPool.length)];

      let commentText = localPick;
      if (state.apiConfig.mode === 'api' && state.apiConfig.chatEndpoint) {
        const recentCommentsSummary = runningComments
          .slice(-4)
          .map(c => `${c.author}: ${c.content}`)
          .join('\n');
        const prompt = `当前真实时间：${getRealTimeContextString()}。
「${targetPost.authorName}」发了一条朋友圈动态："${targetPost.content || '[分享了一张照片]'}"
${recentCommentsSummary ? `当前评论区已有留言：\n${recentCommentsSummary}\n` : ''}
现在请完全以「${actor.name}」的身份在评论区写一条真实自然的短评（10~45字）：
${targetAuthor ? `- 如果想接「${targetAuthor}」的话，可以用「回复 ${targetAuthor}：...」开头直接互动；也可以直接评论动态本身。` : '- 直接像真人刷朋友圈那样顺手留一句评论即可。'}
- 只输出纯中文/口语评论文案，禁止输出引号、代码块或任何标签。`;

        const res = await sendChatMessage(state, prompt, {
          overrideChar: actor,
          appendExtraUserPrompt: true,
          localFallbackText: localPick,
          purpose: 'moment',
          maxTokensOverride: 256,
        });
        const sanitized = sanitizeMomentOutput(res.text, localPick);
        commentText = sanitized.cleanText;
      }

      const commentObj: MomentComment = {
        id: `mc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        author: actor.name,
        content: commentText,
        timestamp: Date.now() + newComments.length * 400,
        isCharacter: true,
      };
      newComments.push(commentObj);
      runningComments.push(commentObj);
    }
  }

  if (likedByNames.length > 0 || newComments.length > 0) {
    addLog(
      'info',
      'Moments',
      `朋友圈自发互动 (${targetPost.authorName})`,
      `点赞: ${likedByNames.join('、') || '无'} | 新增评论: ${newComments.map(c => `${c.author}: ${c.content}`).join(' ; ') || '无'}`
    );
  }

  return { likedByNames, newComments };
}

/**
 * 判断消息是否包含非简体中文内容（英/德/日/韩/法/西/俄/粤语等）以展示长按「翻译」按钮
 */
export function isTranslatableForeignText(
  rawText: string,
  charLang?: CharacterCard['voiceLanguage']
): boolean {
  const text = (rawText || '')
    .replace(/\[(?:表情包|语音|拍一拍)[^\]]*\]/g, '')
    .trim();
  if (!text) return false;

  // 若角色明确设为非简体中文语种（英语、粤语、繁体、德语、法语、日语、韩语、西语、俄语等），均开放翻译按钮
  if (charLang && charLang !== 'auto' && charLang !== 'zh-CN') {
    return true;
  }

  // 日语假名 / 韩文谚文 / 俄语西里尔字母 / 阿拉伯语 / 泰语等非汉字文字
  if (/[\u3040-\u30ff\uac00-\ud7af\u0400-\u04ff\u0600-\u06ff\u0e00-\u0e7f]/.test(text)) {
    return true;
  }

  // 粤语高频方言字符 & 常见繁体字
  if (/[嘅咗啲唔咩嘢喺冇係佢哋咁嗰睇傾搵啱俾邊個點解仲未邊度邊位靚仔靚女這們來為說時個過會學實開關電聽話體對機業種經進當問間書長車東門風馬鳥魚黃龍齊國圖園寶導層師廣應懷戀愛戰數斷無樂氣決淺準溫產發盡眾禮總網線練結緊聯處術裝見覺觀記語讀讓負財貴贈轉輕較達遠還適選醫錢鏡閃閉雙離靜響頭飯飲館驗謝幫]/.test(text)) {
    return true;
  }

  // 拉丁字母（英语、德语、法语、西班牙语等，含变音符号）——只要有完整外语单词即可翻译
  const latinMatches = text.match(/[A-Za-zÀ-ÖØ-öø-ÿ]{2,}/g) || [];
  if (latinMatches.length > 0) {
    return true;
  }

  return false;
}

const INVALID_TRANSLATION_PLACEHOLDERS = new Set([
  '暂无内置译文',
  '暂无中文译文',
  '翻译失败',
  '翻译服务暂时不可用',
  '译文',
  '翻译',
  '中文翻译',
  '简体中文翻译',
]);

function normalizeForTranslationCompare(text: string): string {
  return (text || '')
    .replace(/\[(?:表情包|语音|拍一拍)[^\]]*\]/g, '')
    .replace(/[\s\p{P}\p{S}]+/gu, '')
    .toLowerCase();
}

/**
 * 校验译文是否为有效的简体中文翻译，拦截英文/外语回显、原文照抄及空占位提示
 */
export function isValidChineseTranslation(
  translated?: string,
  sourceText?: string
): boolean {
  const t = (translated || '').trim();
  if (!t || INVALID_TRANSLATION_PLACEHOLDERS.has(t)) return false;

  const hanCount = (t.match(/[\u4e00-\u9fff]/g) || []).length;
  if (hanCount === 0) return false;

  const cleanSource = (sourceText || '').trim();
  const normTrans = normalizeForTranslationCompare(t);
  if (!normTrans || INVALID_TRANSLATION_PLACEHOLDERS.has(normTrans)) return false;

  if (cleanSource) {
    const normSource = normalizeForTranslationCompare(cleanSource);
    if (normSource && normTrans === normSource) return false;

    const sourceHasForeignScript =
      /[A-Za-zÀ-ÖØ-öø-ÿ]{2,}|[\u3040-\u30ff\uac00-\ud7af\u0400-\u04ff\u0600-\u06ff\u0e00-\u0e7f]/.test(
        cleanSource
      );
    if (sourceHasForeignScript) {
      const latinCharCount = (t.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) || []).length;
      const latinWordCount = (t.match(/[A-Za-zÀ-ÖØ-öø-ÿ]{2,}/g) || []).length;
      if (latinWordCount >= 2 && latinCharCount > hanCount * 2) return false;

      const otherForeignScriptCount = (
        t.match(/[\u3040-\u30ff\uac00-\ud7af\u0400-\u04ff\u0600-\u06ff\u0e00-\u0e7f]/g) || []
      ).length;
      if (otherForeignScriptCount > hanCount) return false;
    }
  } else {
    const latinCharCount = (t.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) || []).length;
    const latinWordCount = (t.match(/[A-Za-zÀ-ÖØ-öø-ÿ]{2,}/g) || []).length;
    if (latinWordCount >= 2 && latinCharCount > hanCount * 2) return false;
  }

  return true;
}

function splitTranslationIntoSentences(lines: string[]): string[] {
  const out: string[] = [];
  for (const line of lines) {
    const parts = line
      .split(/(?<=[。！？；!?][”’"'」』》）)]?)\s*/g)
      .map(s => s.trim())
      .filter(Boolean);
    if (parts.length > 0) out.push(...parts);
    else if (line.trim()) out.push(line.trim());
  }
  return out;
}

/**
 * 将角色单次回复附带的隐藏翻译精确分配给各个拆分气泡：
 * 1) 优先按换行 / || / ｜ 一一对应拆分；
 * 2) 若模型漏写分隔符合并成一整段，则尝试按句末标点（。！？；!?）自动拆回每条气泡；
 * 3) 若仍无法准确对齐，绝不把整段合并译文重复贴到每条气泡上，改为留空以便单条独立走免费翻译。
 */
export function assignBubbleTranslations(
  segments: string[],
  translation?: string,
  charLang?: CharacterCard['voiceLanguage']
): Array<string | undefined> {
  if (!segments.length) return [];
  const raw = (translation || '').trim();
  if (!raw || !isValidChineseTranslation(raw, segments.join('\n'))) {
    return segments.map(() => undefined);
  }

  const transLines = raw
    .split(/\n+|\s*\|\|\s*|\s+\|\s+|\s*｜\s*/)
    .map(s => s.trim())
    .filter(Boolean);
  const merged = transLines.join('\n');
  if (!merged) return segments.map(() => undefined);
  if (segments.length === 1) return [merged];
  if (transLines.length === segments.length) return transLines;

  const foreignIndices: number[] = [];
  segments.forEach((seg, idx) => {
    if (isTranslatableForeignText(seg, charLang)) foreignIndices.push(idx);
  });
  if (foreignIndices.length > 0 && transLines.length === foreignIndices.length) {
    const out: Array<string | undefined> = segments.map(() => undefined);
    foreignIndices.forEach((segIdx, k) => {
      out[segIdx] = transLines[k];
    });
    return out;
  }

  // 兜底：模型未用 || 分隔而是连成一段多句译文时，按句末标点精确拆回各个气泡
  const sentenceParts = splitTranslationIntoSentences(transLines);
  if (sentenceParts.length === segments.length) {
    return sentenceParts;
  }
  if (foreignIndices.length > 0 && sentenceParts.length === foreignIndices.length) {
    const out: Array<string | undefined> = segments.map(() => undefined);
    foreignIndices.forEach((segIdx, k) => {
      out[segIdx] = sentenceParts[k];
    });
    return out;
  }

  // 只有单条外语气泡时可直接归属给它
  if (foreignIndices.length === 1 && transLines.length === 1) {
    const out: Array<string | undefined> = segments.map(() => undefined);
    out[foreignIndices[0]] = merged;
    return out;
  }

  // 仍无法一一对齐时绝不重复贴给多个气泡，留空让用户点击单条时独立翻译
  return segments.map(() => undefined);
}

/**
 * 展示/读取气泡译文时自动兼容修复历史消息中因旧逻辑重复粘贴到相邻多条气泡上的合并译文。
 */
export function resolveDisplayedBubbleTranslation(
  msg: Message,
  allMessages: Message[],
  charLang?: CharacterCard['voiceLanguage']
): string | undefined {
  const raw = (msg.translatedContent || '').trim();
  const cleanSource = sanitizeLeakedPromptTags(msg.content, true) || msg.content;
  if (!raw || !isValidChineseTranslation(raw, cleanSource)) return undefined;

  const idx = allMessages.findIndex(m => m.id === msg.id);
  if (idx < 0 || msg.sender !== 'character') return raw;

  const senderKey = msg.senderCharacterId || msg.characterId || '';
  const isSameBatch = (other: Message, ref: Message) =>
    other.sender === 'character' &&
    other.type === msg.type &&
    (other.senderCharacterId || other.characterId || '') === senderKey &&
    (other.translatedContent || '').trim() === raw &&
    Math.abs((other.timestamp || 0) - (ref.timestamp || 0)) <= 250;

  let start = idx;
  while (start > 0 && isSameBatch(allMessages[start - 1], allMessages[start])) {
    start -= 1;
  }
  let end = idx;
  while (end + 1 < allMessages.length && isSameBatch(allMessages[end + 1], allMessages[end])) {
    end += 1;
  }

  if (end === start) return raw;

  const batch = allMessages.slice(start, end + 1);
  // 若同批气泡原文完全一致则保留原译文
  const uniqueContents = new Set(batch.map(m => m.content.trim()));
  if (uniqueContents.size <= 1) return raw;

  const split = assignBubbleTranslations(
    batch.map(m => sanitizeLeakedPromptTags(m.content, true) || m.content),
    raw,
    charLang
  );
  const picked = split[idx - start];
  return picked && isValidChineseTranslation(picked, cleanSource) ? picked : undefined;
}

function cleanLlmTranslationOutput(raw: string, sourceText: string): string {
  const sanitized = sanitizeLeakedPromptTags(raw || '', true, true).trim();
  if (!sanitized) return '';
  const extracted = extractBalancedTransBlocks(sanitized);
  let text = (extracted.parts.length > 0 ? extracted.parts.join('\n') : extracted.text).trim();
  text = text.replace(/^(?:简体中文翻译|中文翻译|译文|翻译|Translation)\s*[:：]\s*/i, '').trim();
  const srcTrim = sourceText.trim();
  const pairs: Array<[string, string]> = [
    ['"', '"'],
    ['“', '”'],
    ['「', '」'],
    ['`', '`'],
  ];
  for (const [open, close] of pairs) {
    if (
      text.length >= 2 &&
      text.startsWith(open) &&
      text.endsWith(close) &&
      !(srcTrim.startsWith(open) && srcTrim.endsWith(close))
    ) {
      text = text.slice(open.length, text.length - close.length).trim();
    }
  }
  return text;
}

export interface TranslateMessageOptions {
  /** 允许在免费翻译失败后回退调用用户自己的 LLM API */
  allowApiFallback?: boolean;
  /** 仅走用户 LLM API（用于免费翻译已失败后的二次点击重试，避免重复等待超时） */
  preferApiOnly?: boolean;
  /** 通知调用方本次实际命中的通道 */
  onChannel?: (channel: 'free' | 'api') => void;
}

async function translateViaFreeProxy(
  clean: string,
  charLang?: CharacterCard['voiceLanguage']
): Promise<string> {
  try {
    const res = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: clean, sourceLang: charLang || 'auto' }),
    });
    const data = await res.json().catch(() => ({}));
    const candidate = typeof data.translatedText === 'string' ? data.translatedText.trim() : '';
    if (res.ok && candidate && isValidChineseTranslation(candidate, clean)) {
      return candidate;
    }
  } catch {
    // ignore network fallback error
  }
  return '';
}

async function translateViaUserApi(state: AppState, clean: string): Promise<string> {
  const apiConfig = state?.apiConfig;
  if (!apiConfig || apiConfig.mode !== 'api' || !apiConfig.chatEndpoint) {
    return '';
  }
  try {
    const maxTokens = Math.min(1800, Math.max(300, Math.ceil(clean.length * 2.5)));
    const raw = await performLlmRequest(
      apiConfig.chatEndpoint,
      apiConfig.apiType || 'openai',
      apiConfig.modelName,
      apiConfig.apiKey,
      [
        {
          role: 'system',
          content:
            '你是精准的中译助手。无论原文是什么语言（英语、日语、韩语、德法西俄语、粤语、繁体等），都必须将其翻译成自然地道的简体中文（Simplified Chinese ONLY）。只输出纯简体中文译文，保留原文语气与换行，不要添加任何解释、前缀、引号或外语原文。',
        },
        {
          role: 'user',
          content: clean,
        },
      ],
      { temperature: 0.2, maxTokens, stripThoughtTags: true },
      25000
    );
    const cleaned = cleanLlmTranslationOutput(raw, clean);
    if (cleaned && isValidChineseTranslation(cleaned, clean)) {
      return cleaned;
    }
    addLog('warn', 'Translate', 'API 翻译未返回有效简体中文译文', cleaned.slice(0, 80));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    addLog('warn', 'Translate', 'API 翻译兜底失败', msg);
  }
  return '';
}

/**
 * 翻译兜底：默认仅走服务端免费翻译代理（省 API）；仅当调用方在免费翻译失败后显式传入 allowApiFallback 时，才回退调用用户的对话 API。
 */
export async function translateMessageToChinese(
  state: AppState,
  rawText: string,
  charLang?: CharacterCard['voiceLanguage'],
  options?: TranslateMessageOptions
): Promise<string> {
  const clean = (rawText || '').trim();
  if (!clean) return '';

  const hasUserApi = Boolean(
    state?.apiConfig?.mode === 'api' && state?.apiConfig?.chatEndpoint
  );
  const allowApi = Boolean(options?.allowApiFallback && hasUserApi);

  // 免费翻译刚失败后的二次点击：直接走用户 API，避免再次等待免费通道超时
  if (allowApi && options?.preferApiOnly) {
    options.onChannel?.('api');
    const apiZh = await translateViaUserApi(state, clean);
    if (apiZh) return apiZh;
    return '';
  }

  // 默认优先免费代理（0 用户 API 消耗）
  options?.onChannel?.('free');
  const freeZh = await translateViaFreeProxy(clean, charLang);
  if (freeZh) return freeZh;

  // 若允许兜底且用户已配置 API，则在免费通道失败后自动尝试用户 API
  if (allowApi) {
    options?.onChannel?.('api');
    return await translateViaUserApi(state, clean);
  }

  return '';
}
