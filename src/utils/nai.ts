import { CharacterCard, ImageGenProviderType, PromptMode } from '../types';

export interface NaiModelOption {
  id: string;
  label: string;
  family: 'v5' | 'v4.5' | 'v4' | 'v3';
  defaultNaturalLanguage: boolean;
}

export const NAI_MODELS: NaiModelOption[] = [
  { id: 'nai-diffusion-5-full', label: 'NAI V5 Full (推荐·支持Tag+自然语言)', family: 'v5', defaultNaturalLanguage: true },
  { id: 'nai-diffusion-5-full-medium', label: 'NAI V5 Medium (快速省额)', family: 'v5', defaultNaturalLanguage: true },
  { id: 'nai-diffusion-5-curated', label: 'NAI V5 Curated (清新精选)', family: 'v5', defaultNaturalLanguage: true },
  { id: 'nai-diffusion-4-5-full', label: 'NAI V4.5 Full (纯Tag高清细节)', family: 'v4.5', defaultNaturalLanguage: false },
  { id: 'nai-diffusion-4-5-curated', label: 'NAI V4.5 Curated (纯Tag精选)', family: 'v4.5', defaultNaturalLanguage: false },
  { id: 'nai-diffusion-4-full', label: 'NAI V4 Full', family: 'v4', defaultNaturalLanguage: false },
  { id: 'nai-diffusion-4-curated-preview', label: 'NAI V4 Curated', family: 'v4', defaultNaturalLanguage: false },
  { id: 'nai-diffusion-3', label: 'NAI V3', family: 'v3', defaultNaturalLanguage: false },
];

export const NAI_SAMPLERS = [
  { id: 'k_euler_ancestral', label: 'k_euler_ancestral (推荐)' },
  { id: 'k_euler', label: 'k_euler' },
  { id: 'k_dpmpp_2s_ancestral', label: 'k_dpmpp_2s_ancestral' },
  { id: 'k_dpmpp_2m_sde', label: 'k_dpmpp_2m_sde' },
  { id: 'k_dpmpp_2m', label: 'k_dpmpp_2m' },
  { id: 'k_dpmpp_sde', label: 'k_dpmpp_sde' },
];

export const NAI_NOISE_SCHEDULES = [
  { id: 'karras', label: 'karras (推荐)' },
  { id: 'exponential', label: 'exponential' },
  { id: 'polyexponential', label: 'polyexponential' },
  { id: 'native', label: 'native' },
];

export const NAI_SIZES = [
  { value: '832x1216', label: '832x1216 (NAI 标准竖屏)' },
  { value: '1216x832', label: '1216x832 (NAI 标准横屏)' },
  { value: '1024x1024', label: '1024x1024 (正方形)' },
  { value: '768x1024', label: '768x1024 (竖屏通话适配)' },
  { value: '1024x1536', label: '1024x1536 (高分辨率竖屏)' },
];

export const DEFAULT_NAI_ARTIST_PRESETS: { label: string; value: string }[] = [
  { label: '官方清爽', value: 'year 2024, newest, very aesthetic' },
  { label: '日系透明感', value: 'ciloranko, sho_(sho_lwlw), year 2024, newest, translucent lighting' },
  { label: '厚涂插画', value: 'ask_(askzy), nixeu, wlwl, painterly, rich lighting' },
  { label: '温柔赛璐璐', value: 'mika_pikazo, fuzichoco, vibrant colors, crisp lineart' },
  { label: '清空画师串', value: '' },
];

export function isNaiModel(model?: string): boolean {
  const m = String(model || '').trim().toLowerCase();
  return m.startsWith('nai-diffusion');
}

export function isNaiEndpointUrl(endpoint?: string): boolean {
  const url = String(endpoint || '').trim().toLowerCase();
  if (!url) return false;
  return (
    url.includes('novelai.net') ||
    url.includes('/ai/generate-image') ||
    url.endsWith('/generate-image')
  );
}

export function isNaiConfigured(params: {
  imageProvider?: ImageGenProviderType;
  imageEndpoint?: string;
  imageModel?: string;
}): boolean {
  if (params.imageProvider === 'novelai') return true;
  if (params.imageProvider === 'custom' || !params.imageProvider) {
    return isNaiModel(params.imageModel) || isNaiEndpointUrl(params.imageEndpoint);
  }
  return false;
}

export function naiSupportsNaturalLanguage(model?: string): boolean {
  const m = String(model || '').trim().toLowerCase();
  if (!m) return true;
  if (m.includes('nai-diffusion-4-5') || m.includes('nai-diffusion-4-') || m === 'nai-diffusion-3') {
    return false;
  }
  return true;
}

export function naiDefaultQualityTags(model?: string): string {
  const m = String(model || 'nai-diffusion-5-full').trim().toLowerCase();
  if (m.startsWith('nai-diffusion-5')) {
    return 'very aesthetic, masterpiece, no text';
  }
  if (m === 'nai-diffusion-4-5-curated') {
    return 'location, masterpiece, no text, -0.8::feet::, rating:general';
  }
  if (m.startsWith('nai-diffusion-4-5')) {
    return 'location, very aesthetic, masterpiece, no text';
  }
  if (m.startsWith('nai-diffusion-4')) {
    return 'no text, best quality, very aesthetic, absurdres';
  }
  return 'best quality, amazing quality, very aesthetic, absurdres';
}

export function naiDefaultUndesired(model?: string): string {
  const m = String(model || 'nai-diffusion-5-full').trim().toLowerCase();
  if (m === 'nai-diffusion-5-full') {
    return 'lowres, artistic error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, dithering, halftone, screentone, multiple views, logo, too many watermarks, negative space, blank page, text, watermark, signature, username, artist name, bad anatomy, bad hands, bad feet, extra digits, fewer digits, extra fingers, fused fingers, extra limbs, missing limbs, long neck, blurry, poorly drawn, unfinished, plastic skin, waxy skin, oversaturated, washed out';
  }
  return 'lowres, artistic error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, dithering, halftone, screentone, multiple views, logo, too many watermarks, negative space, blank page';
}

export function assembleNaiFullPositive(options: {
  rawPrompt: string;
  artistPrompt?: string;
  qualityTags?: string;
  model?: string;
}): string {
  const parts: string[] = [];
  const artist = String(options.artistPrompt || '').trim().replace(/[,\s]+$/, '');
  const body = String(options.rawPrompt || '').trim().replace(/^[,\s]+|[,\s]+$/g, '');
  const qualityRaw =
    options.qualityTags !== undefined && options.qualityTags.trim() !== ''
      ? options.qualityTags.trim()
      : naiDefaultQualityTags(options.model);
  const quality = qualityRaw.replace(/^[,\s]+|[,\s]+$/g, '');

  if (artist && !body.toLowerCase().includes(artist.toLowerCase())) {
    parts.push(artist);
  }
  if (body) {
    parts.push(body);
  }
  if (quality) {
    const bodyLower = body.toLowerCase();
    const missingQualityTokens = quality
      .split(',')
      .map(s => s.trim())
      .filter(token => token && !bodyLower.includes(token.toLowerCase()));
    if (missingQualityTokens.length > 0) {
      parts.push(missingQualityTokens.join(', '));
    }
  }
  return parts.join(', ');
}

function inferAppearanceTags(char: CharacterCard): string {
  const raw = `${char.appearance || ''} ${char.personality || ''}`.trim();
  const tags: string[] = [];

  if (char.gender === 'female') {
    tags.push('1girl', 'solo');
  } else if (char.gender === 'male') {
    tags.push('1boy', 'solo');
  } else {
    tags.push('1other', 'solo');
  }

  if (/(银发|白发|silver hair|white hair)/i.test(raw)) tags.push('silver hair');
  else if (/(金发|黄发|blonde)/i.test(raw)) tags.push('blonde hair');
  else if (/(红发|酒红|red hair)/i.test(raw)) tags.push('red hair');
  else if (/(粉发|pink hair)/i.test(raw)) tags.push('pink hair');
  else if (/(蓝发|blue hair)/i.test(raw)) tags.push('blue hair');
  else if (/(棕发|栗色|brown hair)/i.test(raw)) tags.push('brown hair');
  else tags.push('black hair');

  if (/(长发|long hair)/i.test(raw)) tags.push('long hair');
  else if (/(短发|short hair)/i.test(raw)) tags.push('short hair');
  else if (/(马尾|ponytail)/i.test(raw)) tags.push('ponytail');
  else if (/(双马尾|twintails)/i.test(raw)) tags.push('twintails');
  else if (char.gender === 'female') tags.push('medium hair');

  if (/(蓝眼|蓝瞳|blue eyes)/i.test(raw)) tags.push('blue eyes');
  else if (/(红眼|红瞳|赤瞳|red eyes)/i.test(raw)) tags.push('red eyes');
  else if (/(金眼|金瞳|amber|yellow eyes)/i.test(raw)) tags.push('yellow eyes');
  else if (/(绿眼|绿瞳|green eyes)/i.test(raw)) tags.push('green eyes');
  else if (/(紫眼|紫瞳|purple eyes)/i.test(raw)) tags.push('purple eyes');
  else tags.push('brown eyes');

  if (/(眼镜|glasses)/i.test(raw)) tags.push('glasses');
  if (/(西装|正装|suit)/i.test(raw)) tags.push('suit');
  else if (/(衬衫|shirt)/i.test(raw)) tags.push('white shirt');
  else if (/(连衣裙|裙|dress)/i.test(raw)) tags.push('casual dress');
  else if (/(卫衣|hoodie)/i.test(raw)) tags.push('hoodie');
  else if (/(毛衣|针织|sweater|knit)/i.test(raw)) tags.push('sweater');
  else tags.push('casual clothes');

  return Array.from(new Set(tags)).join(', ');
}

export function buildNaiLocalTagsPrompt(options: {
  userText: string;
  char: CharacterCard;
  chatMode: PromptMode;
  includeNaturalLanguage: boolean;
}): { prompt: string; caption: string } {
  const cleanedTopic = options.userText
    .replace(/(?:请你|麻烦你|能不能|可以|帮我|给我|顺便|现在)?(?:发一张|发个|发张|拍一张|拍张|拍个|来一张|来张|画一张|画个|画张|生成一张|生成|制作一张|做一张|放一张|放张|放个|给我放|给我看|让我看|发过来|发给我|看看|想看|一下|过来)/g, '')
    .replace(/(?:的?图片|的?照片|的?插画|的?壁纸|的?图|吧|好不好|吗|呀|呢|啦)/g, '')
    .trim();

  const isSelfOrPortrait =
    !cleanedTopic || /(自拍|你|本人|现在|在干嘛|近照|样子|头像|穿搭|侧脸|人像|写真|视频)/.test(cleanedTopic);
  const hour = new Date().getHours();
  const isNight = hour >= 19 || hour < 6;
  const lightingTags = isNight
    ? 'night, warm lighting, soft indoor lamp, cinematic shadows, depth of field'
    : 'day, soft window light, warm sunlight, depth of field';

  const charTags = inferAppearanceTags(options.char);

  if (isSelfOrPortrait) {
    const shotTag = /(全身|穿搭)/.test(cleanedTopic) ? 'full body' : 'upper body';
    const poseTags = /(侧脸)/.test(cleanedTopic)
      ? 'looking away, profile, gentle smile'
      : 'looking at viewer, gentle smile, slightly tilted head';
    const sceneTags =
      options.chatMode === 'novel'
        ? 'detailed background, atmospheric, bokeh'
        : 'selfie, smartphone in hand, indoors, cozy room, window';
    const tagStr = `${charTags}, ${shotTag}, ${poseTags}, ${sceneTags}, ${lightingTags}`;
    const nl = options.includeNaturalLanguage
      ? `. The character looks toward the camera with a natural, warm expression in ${isNight ? 'a softly lit evening room' : 'soft natural daylight'}.`
      : '';
    return {
      prompt: `${tagStr}${nl}`,
      caption: cleanedTopic ? `${options.char.name} · ${cleanedTopic}` : `${options.char.name} 的实时画面`,
    };
  }

  // Scene / scenery / object requested
  const sceneryHints: string[] = ['no humans', 'scenery'];
  if (/(猫|cat)/i.test(cleanedTopic)) {
    sceneryHints.length = 0;
    sceneryHints.push('cat, cute, furry, resting');
  } else if (/(狗|dog)/i.test(cleanedTopic)) {
    sceneryHints.length = 0;
    sceneryHints.push('dog, cute, resting');
  }
  if (/(海|beach|sea|ocean)/i.test(cleanedTopic)) sceneryHints.push('ocean, beach, waves, horizon');
  if (/(雨|rain)/i.test(cleanedTopic)) sceneryHints.push('rain, wet reflections, overcast sky');
  if (/(咖啡|奶茶|茶|cafe)/i.test(cleanedTopic)) sceneryHints.push('cafe, wooden table, warm cup, latte art');
  if (/(樱花|花|cherry|flower)/i.test(cleanedTopic)) sceneryHints.push('cherry blossoms, petals, spring');
  if (/(雪|snow)/i.test(cleanedTopic)) sceneryHints.push('snow, winter scenery');
  if (/(夜景|星空|月|night|moon|star)/i.test(cleanedTopic)) sceneryHints.push('starry sky, crescent moon, city lights');

  const tagStr = `${sceneryHints.join(', ')}, detailed background, ${lightingTags}`;
  const nl = options.includeNaturalLanguage
    ? `. A vivid scene depicting ${cleanedTopic}, composed with balanced depth and atmospheric lighting.`
    : '';
  return {
    prompt: `${tagStr}${nl}`,
    caption: cleanedTopic,
  };
}

/**
 * Ported from ST-BaiBai-Image Danbooru + optional NL prompt spec
 */
export function buildNaiPromptWriterInstruction(includeNaturalLanguage: boolean): string {
  const baseSpec = [
    '你是专业 NovelAI (Danbooru Tag) 绘画提示词设计师（参考 ST-BaiBai-Image 规范）。',
    '核心原则：',
    '1. 使用精准英文 Danbooru 标签（逗号分隔，不要写 quality/masterpiece/best quality 等质量词，系统会自动追加质量词与画师串）。',
    '2. 人物计数与特征先行：1girl / 1boy / 2girls / no humans、发色与发型、瞳色与神态、具体服装穿搭（避免笼统 "casual clothes"，尽量写出材质/款式如 white knit sweater, pleated skirt）。',
    '3. 单一景别标签：从 close-up, upper body, medium shot, full body, wide shot 中任选一个。',
    '4. 视线与表情标签：如 looking at viewer, looking away, gentle smile, blush, parted lips。',
    '5. 动作与环境光影：给出明确姿势、背景地点与光线色调（如 warm lamp light, sunset, bokeh, depth of field）。',
    '6. 强调重点可用 NAI 权重语法（如 1.2::tag:: 或 {tag}），不要输出 Markdown、中文解释或引号。',
  ];

  if (includeNaturalLanguage) {
    baseSpec.push(
      '7. 自然语言补全（NAI V5 推荐）：先输出 Danbooru 标签行，紧接英文句号 `.` 后补一句简练英文自然语言场景句（20~40词），补充空间站位、情绪张力与互动细节。'
    );
  } else {
    baseSpec.push(
      '7. 纯标签模式（NAI 4.5 推荐）：只输出干净简洁的英文 Danbooru 标签序列（20~45个核心标签），不要写长句自然语言散文。'
    );
  }

  return baseSpec.join('\n');
}
