import { CharacterCard, ThemeColors, WorkbenchItem } from '../types';

const THEME_PATCH_KEYS: (keyof ThemeColors)[] = [
  'backgroundMode',
  'bgColorMode',
  'solidBgColor',
  'gradientStart',
  'gradientMid',
  'gradientEnd',
  'gradientAngle',
  'backgroundColor',
  'backgroundImage',
  'wallpaperBlurPx',
  'wallpaperOverlayOpacity',
  'pureTransparent',
  'appWidthPx',
  'appHeightVh',
  'appBezelWidthPx',
  'appOuterPaddingPx',
  'appContentPaddingPx',
  'appRadiusPx',
  'appBorderColor',
  'titleColor',
  'subtitleColor',
  'titleFontSizePx',
  'subtitleFontSizePx',
  'bubbleFontSizePx',
  'bubbleLineHeight',
  'bubblePaddingX',
  'bubblePaddingY',
  'messageGapPx',
  'bubbleTextColor',
  'charBubbleTextColor',
  'userBubbleColor',
  'charBubbleColor',
  'quoteTextColor',
  'quoteSenderColor',
  'placeholderColor',
  'inputBgColor',
  'inputBgOpacity',
  'inputBlurPx',
  'inputTextColor',
  'inputBorderColor',
  'navBgColor',
  'navBgOpacity',
  'navBlurPx',
  'navTextColor',
  'actionBarBgColor',
  'actionBarOpacity',
  'actionBarBlurPx',
  'actionBarTextColor',
  'actionBarBorderColor',
  'toolbarOpacity',
  'toolbarBlurPx',
  'glassBgColor',
  'glassOpacity',
  'avatarDashedColor',
  'quoteLineColor',
  'bubbleBorderColor',
  'bubbleHighlightColor',
  'glassBlurPx',
  'bubbleBorderRadius',
  'bubbleGlassOpacity',
  'bubbleBlurPx',
  'redPacketMode',
  'redPacketBgColor',
  'redPacketAccentColor',
  'redPacketTextColor',
  'redPacketBorderColor',
  'redPacketBorderOpacity',
  'redPacketGlassOpacity',
  'redPacketBlurPx',
  'redPacketRadiusPx',
  'transferMode',
  'transferBgColor',
  'transferAccentColor',
  'transferTextColor',
  'transferBorderColor',
  'transferBorderOpacity',
  'transferGlassOpacity',
  'transferBlurPx',
  'transferRadiusPx',
  'components',
];

export function tryParseThemePatch(rawCode: string): Partial<ThemeColors> | undefined {
  try {
    const cleaned = rawCode
      .replace(/^\s*\/\/.*$/gm, '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/,\s*([}\]])/g, '$1')
      .trim();
    const parsed = JSON.parse(cleaned);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined;

    const candidateObj =
      parsed.theme && typeof parsed.theme === 'object' && !Array.isArray(parsed.theme)
        ? parsed.theme
        : parsed.colors && typeof parsed.colors === 'object' && !Array.isArray(parsed.colors)
          ? parsed.colors
          : parsed;

    const patch: Record<string, unknown> = {};
    let matchedCount = 0;
    for (const key of THEME_PATCH_KEYS) {
      if (key in candidateObj && candidateObj[key] !== undefined) {
        patch[key] = candidateObj[key];
        matchedCount += 1;
      }
    }
    if (matchedCount === 0) return undefined;
    return patch as Partial<ThemeColors>;
  } catch {
    return undefined;
  }
}

export function isBeautifyWorkbenchItem(item: WorkbenchItem): boolean {
  return (
    item.kind === 'beautify' ||
    item.kind === 'theme_beautify' ||
    Boolean(item.themePatch) ||
    item.language.toLowerCase() === 'css' ||
    item.language.toLowerCase() === 'theme'
  );
}

export function isWidgetWorkbenchItem(item: WorkbenchItem): boolean {
  const lang = item.language.toLowerCase();
  return !isBeautifyWorkbenchItem(item) && (lang === 'html' || lang === 'svg' || lang === 'js' || lang === 'javascript' || item.kind === 'widget' || item.kind === 'code_file');
}

/**
 * 从角色聊天回复的代码块中提取工作台材料（主题配色、CSS 样式、可交互组件或文本素材）
 */
export function extractWorkbenchArtifacts(
  rawText: string,
  char?: Pick<CharacterCard, 'id' | 'name'>
): WorkbenchItem[] {
  const results: WorkbenchItem[] = [];
  const fenceRegex = /```([a-zA-Z0-9_+-]*)\s*\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = fenceRegex.exec(rawText)) !== null) {
    const rawLang = (match[1] || 'text').toLowerCase().trim();
    const content = match[2].trim();
    if (!content || content.length < 8) continue;

    idx += 1;
    const themePatch =
      rawLang === 'theme' || rawLang === 'json' || rawLang === 'wechat-theme'
        ? tryParseThemePatch(content)
        : undefined;

    const isThemeBeautify = Boolean(themePatch) || rawLang === 'theme' || rawLang === 'css';
    const titleFromComment =
      content
        .match(/(?:\/\*|\/\/|<!--|#)\s*(?:file|title|主题|文件名|名称|标题)?[:：]?\s*([^\n*->]{2,36})/i)?.[1]
        ?.trim();

    let title = titleFromComment || '';
    if (!title) {
      if (themePatch) {
        title = `${char?.name || 'TA'} 调制的主题配色`;
      } else if (rawLang === 'css') {
        title = `${char?.name || 'TA'} 设计的界面样式`;
      } else if (rawLang === 'html' || rawLang === 'svg') {
        title = `${char?.name || 'TA'} 制作的小组件`;
      } else {
        title = `${char?.name || 'TA'} 生成的材料 #${idx}`;
      }
    }

    results.push({
      id: `wb_item_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      characterId: char?.id,
      characterName: char?.name || 'TA',
      title,
      kind: isThemeBeautify ? 'beautify' : 'widget',
      language: rawLang || 'txt',
      content,
      themePatch,
      applied: false,
      pinned: false,
      createdAt: Date.now() + idx,
    });
  }

  return results;
}

/**
 * 将提取出的主题配置补丁合入当前 ThemeColors
 */
export function buildThemeFromPatch(
  current: ThemeColors,
  patch: Partial<ThemeColors>
): ThemeColors {
  const next: ThemeColors = {
    ...current,
    ...patch,
  };

  if (patch.backgroundMode === 'image' && next.backgroundImage) {
    next.backgroundMode = 'image';
  } else if (
    patch.gradientStart ||
    patch.gradientMid ||
    patch.gradientEnd ||
    patch.gradientAngle !== undefined
  ) {
    const start = next.gradientStart || '#cde7ff';
    const mid = next.gradientMid || '#f6d5f7';
    const end = next.gradientEnd || '#d2dbff';
    const angle = next.gradientAngle ?? 135;
    next.bgColorMode = 'gradient';
    next.backgroundMode = 'color';
    next.backgroundColor = `linear-gradient(${angle}deg, ${start} 0%, ${mid} 48%, ${end} 100%)`;
  } else if (patch.solidBgColor) {
    next.bgColorMode = 'solid';
    next.backgroundMode = 'color';
    next.backgroundColor = patch.solidBgColor;
  }

  if (patch.glassOpacity !== undefined) {
    next.glassBgColor = `rgba(255, 255, 255, ${Math.min(0.95, Math.max(0, patch.glassOpacity))})`;
  }
  if (patch.pureTransparent) {
    next.wallpaperOverlayOpacity = patch.wallpaperOverlayOpacity ?? 0;
    next.glassBlurPx = patch.glassBlurPx ?? 0;
    next.bubbleBlurPx = patch.bubbleBlurPx ?? 0;
  }
  if (patch.components && typeof patch.components === 'object') {
    next.components = {
      ...(current.components || {}),
      ...patch.components,
    };
  }
  next.updatedAt = Date.now();

  return next;
}

/**
 * 过滤工作台 CSS 中的危险片段，并将常见通用选择器（如 body / :root）安全映射至小手机容器
 */
export function sanitizeWorkbenchCss(rawCss: string): string {
  if (!rawCss) return '';
  return rawCss
    .replace(/@import[\s\S]*?(?:;|$)/gi, '')
    .replace(/expression\s*\(/gi, '/* blocked */(')
    .replace(/javascript\s*:/gi, '')
    .replace(/url\s*\(\s*['"]?\s*(?:javascript|data:text\/html)/gi, 'url(about:blank')
    .replace(/(^|[},\s])(?:html|body|:root)(?=\s*[,{])/gi, '$1.wechat-app-shell');
}

/**
 * 将工作台组件封装为安全的沙盒 HTML，可直接嵌入手机屏幕或预览窗口
 */
export function wrapWorkbenchWidgetHtml(item: WorkbenchItem): string {
  const lang = item.language.toLowerCase();
  if (lang === 'html') return item.content;
  if (lang === 'svg') {
    return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><style>html,body{margin:0;width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:transparent;overflow:hidden}svg{max-width:100%;max-height:100%}</style></head><body>${item.content}</body></html>`;
  }
  if (lang === 'js' || lang === 'javascript') {
    const safeJs = item.content.replace(/<\/script>/gi, '<\\/script>');
    return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><style>html,body{margin:0;padding:10px;font-family:system-ui,-apple-system,sans-serif;font-size:12px;color:#1e293b;background:rgba(255,255,255,0.75)}</style></head><body><div id="app"></div><script>${safeJs}</script></body></html>`;
  }
  if (lang === 'css') {
    const safeCss = sanitizeWorkbenchCss(item.content);
    return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><style>${safeCss}</style></head><body><div class="wechat-app-shell" style="padding:14px;font-family:sans-serif"><div class="preview-card">样式预览效果</div></div></body></html>`;
  }
  const escaped = item.content
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><style>body{margin:0;padding:12px;font-family:ui-monospace,SFMono-Regular,monospace;font-size:12px;line-height:1.5;color:#1e293b;background:#f8fafc;white-space:pre-wrap;word-break:break-word}</style></head><body>${escaped}</body></html>`;
}

/**
 * Polaris-Local-First 材料上下文注入：把当前置顶的小组件与用户引用的库材料结构化注入角色上下文
 */
export function buildWorkbenchPromptInjection(
  pinnedWidget?: WorkbenchItem,
  referencedItems: WorkbenchItem[] = []
): string {
  const uniqueMap = new Map<string, WorkbenchItem>();
  if (pinnedWidget) uniqueMap.set(pinnedWidget.id, pinnedWidget);
  for (const item of referencedItems) {
    uniqueMap.set(item.id, item);
  }
  if (uniqueMap.size === 0) return '';

  const lines: string[] = ['【当前关联的库材料】'];
  for (const item of uniqueMap.values()) {
    const tags = [
      item.pinned || pinnedWidget?.id === item.id ? '已固定在应用屏幕' : '',
      item.applied ? '已应用到界面' : '',
      referencedItems.some(r => r.id === item.id) ? '本轮被玩家引用' : '',
    ]
      .filter(Boolean)
      .join(' · ');
    const snippet = item.content.slice(0, 1200);
    lines.push(
      `--- 《${item.title}》 (${item.language}${tags ? ` · ${tags}` : ''}) ---\n${snippet}${item.content.length > 1200 ? '\n...(已截断)' : ''}`
    );
  }
  return lines.join('\n');
}
