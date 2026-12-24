export interface BrowserBookmark {
  id: string;
  title: string;
  url: string;
  note?: string;
  createdAt: number;
  lastVisitedAt?: number;
}

export const BROWSER_BOOKMARKS_STORAGE_KEY = 'weimian_browser_bookmarks_v1';
export const BROWSER_HISTORY_STORAGE_KEY = 'weimian_browser_history_v1';
export const BROWSER_LOCKED_STORAGE_KEY = 'weimian_browser_locked';

const MAX_BOOKMARKS = 200;
const MAX_HISTORY = 30;

function isDisallowedClientHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === 'localhost.localdomain' ||
    host === 'ip6-localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    return true;
  }
  if (host === '0.0.0.0' || host === '::1' || host === '[::1]') return true;
  const v4 = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const a = Number(v4[1]);
    const b = Number(v4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
  }
  return false;
}

/**
 * 规范化并校验用户输入的网址：仅允许 http/https，阻止凭证嵌入、本机/内网及同源地址
 */
export function normalizeBrowserUrl(
  rawInput: string
): { ok: true; url: string; origin: string; hostname: string } | { ok: false; error: string } {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) {
    return { ok: false, error: '请输入网址' };
  }
  if (/[\s<>]/.test(trimmed)) {
    return { ok: false, error: '网址格式不正确，请检查是否有多余空格' };
  }

  let candidate = trimmed;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
    const lower = candidate.toLowerCase();
    if (!lower.startsWith('http://') && !lower.startsWith('https://')) {
      return { ok: false, error: '仅支持 http:// 或 https:// 开头的网址' };
    }
  } else {
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: '无法识别该网址，请输入完整域名（如 api.example.com）' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: '仅支持 http 或 https 协议' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: '出于安全考虑，网址不允许包含用户名或密码' };
  }
  if (isDisallowedClientHost(parsed.hostname)) {
    return { ok: false, error: '不允许访问本机或内网地址' };
  }
  if (typeof window !== 'undefined' && parsed.origin === window.location.origin) {
    return { ok: false, error: '不支持在内置浏览器中嵌套当前应用本身' };
  }

  return {
    ok: true,
    url: parsed.toString(),
    origin: parsed.origin,
    hostname: parsed.hostname,
  };
}

export function extractHostname(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

export function formatBookmarkBadgeText(title: string, url: string): string {
  const cleanTitle = (title || '').trim();
  if (cleanTitle) {
    return cleanTitle.slice(0, 1).toUpperCase();
  }
  const host = extractHostname(url).replace(/^www\./i, '');
  return (host.slice(0, 1) || 'W').toUpperCase();
}

const BADGE_PALETTE = [
  'bg-blue-500 text-white',
  'bg-emerald-500 text-white',
  'bg-indigo-500 text-white',
  'bg-amber-500 text-white',
  'bg-rose-500 text-white',
  'bg-cyan-600 text-white',
  'bg-violet-500 text-white',
  'bg-teal-600 text-white',
];

export function getBookmarkBadgeColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return BADGE_PALETTE[Math.abs(hash) % BADGE_PALETTE.length];
}

export function loadBrowserBookmarks(): BrowserBookmark[] {
  try {
    const raw = localStorage.getItem(BROWSER_BOOKMARKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (it): it is BrowserBookmark =>
          Boolean(it) &&
          typeof it === 'object' &&
          typeof it.id === 'string' &&
          typeof it.url === 'string' &&
          typeof it.title === 'string' &&
          (it.url.startsWith('http://') || it.url.startsWith('https://'))
      )
      .slice(0, MAX_BOOKMARKS);
  } catch {
    return [];
  }
}

export function saveBrowserBookmarks(bookmarks: BrowserBookmark[]): void {
  try {
    localStorage.setItem(
      BROWSER_BOOKMARKS_STORAGE_KEY,
      JSON.stringify(bookmarks.slice(0, MAX_BOOKMARKS))
    );
  } catch {
    // ignore storage errors
  }
}

export interface BrowserHistoryEntry {
  url: string;
  title: string;
  visitedAt: number;
}

export function loadBrowserHistory(): BrowserHistoryEntry[] {
  try {
    const raw = localStorage.getItem(BROWSER_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (it): it is BrowserHistoryEntry =>
          Boolean(it) &&
          typeof it === 'object' &&
          typeof it.url === 'string' &&
          typeof it.title === 'string' &&
          (it.url.startsWith('http://') || it.url.startsWith('https://'))
      )
      .slice(0, MAX_HISTORY);
  } catch {
    return [];
  }
}

export function pushBrowserHistory(url: string, title: string): BrowserHistoryEntry[] {
  const existing = loadBrowserHistory().filter(item => item.url !== url);
  const next: BrowserHistoryEntry[] = [
    { url, title: title.trim() || extractHostname(url), visitedAt: Date.now() },
    ...existing,
  ].slice(0, MAX_HISTORY);
  try {
    localStorage.setItem(BROWSER_HISTORY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function clearBrowserHistory(): void {
  try {
    localStorage.removeItem(BROWSER_HISTORY_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

/** 比较两个 URL 是否指向同一地址（忽略末尾斜杠差异） */
export function isSameBrowserUrl(a: string, b: string): boolean {
  try {
    const ua = new URL(a);
    const ub = new URL(b);
    const pathA = ua.pathname === '/' ? '' : ua.pathname.replace(/\/+$/, '');
    const pathB = ub.pathname === '/' ? '' : ub.pathname.replace(/\/+$/, '');
    return ua.origin === ub.origin && pathA === pathB && ua.search === ub.search;
  } catch {
    return a.trim() === b.trim();
  }
}
