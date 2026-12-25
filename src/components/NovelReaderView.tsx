import React from 'react';
import { ApiConfig, NovelBook, NovelBookmark, NovelReaderSettings } from '../types';
import {
  ChevronLeft, BookOpen, Upload, Trash2, Bookmark, BookmarkPlus, BookmarkMinus,
  Play, Pause, Square, SkipBack, SkipForward, Palette, Headphones,
  List, X, Pencil, Check, Loader2, RefreshCw, Plus, Minus,
  ScrollText, BookOpenText, Lock, Unlock, Search, ExternalLink, Link2, Download, FileText
} from 'lucide-react';
import {
  decodeTxtFile,
  deleteNovelBook,
  detectNovelChapters,
  loadNovelBooks,
  loadNovelReaderSettings,
  saveNovelBook,
  saveNovelReaderSettings,
  splitNovelParagraphs,
} from '../utils/novelStorage';
import { EdgeVoiceItem, fetchEdgeVoices, fetchMinimaxVoices, MinimaxVoiceItem, sounds } from '../utils/audio';
import { useBackHandler } from '../utils/backNav';
import {
  computeBookFoldGeometry,
  polygonToCssClipPath,
  polygonToSvgPoints,
  shadePaperBackColor,
} from '../utils/bookFold';

interface Props {
  apiConfig: ApiConfig;
  onClose: () => void;
  isActive?: boolean;
  locked?: boolean;
  onToggleLock?: () => void;
  onExitDrawer?: () => void;
}

const LAST_BOOK_STORAGE_KEY = 'weimian_novel_reader_last_book_id';
const NOVEL_SITES_STORAGE_KEY = 'weimian_novel_sites_v1';

interface DiscoverBookItem {
  id: string;
  title: string;
  authors: string;
  downloads: number;
  language: string;
  txtUrl: string;
  coverUrl?: string;
}

interface NovelSiteItem {
  id: string;
  name: string;
  url: string;
  builtin?: boolean;
}

const BUILTIN_NOVEL_SITES: NovelSiteItem[] = [
  { id: 'qidian', name: '起点中文网新书榜', url: 'https://www.qidian.com/rank/newbook/', builtin: true },
  { id: 'fanqie', name: '番茄小说巅峰榜', url: 'https://fanqienovel.com/rank', builtin: true },
  { id: 'jjwxc', name: '晋江文学城排行榜', url: 'https://www.jjwxc.net/topten.php', builtin: true },
  { id: 'qimao', name: '七猫中文网热榜', url: 'https://www.qimao.com/paihang/', builtin: true },
  { id: 'douban', name: '豆瓣读书新书速递', url: 'https://book.douban.com/latest', builtin: true },
];

type NovelShellBridgeWindow = Window & {
  AndroidBridge?: {
    openUrl?: (url: string) => void;
    openExternalUrl?: (url: string) => void;
    openBrowser?: (url: string) => void;
  };
  WeimianNativeFiles?: { openUrl?: (url: string) => void };
  plus?: { runtime?: { openURL?: (url: string) => void } };
};

function normalizeSafeHttpUrl(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  const withScheme = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.toString();
  } catch {
    return null;
  }
}

function openExternalNovelSite(rawUrl: string): boolean {
  const safeUrl = normalizeSafeHttpUrl(rawUrl);
  if (!safeUrl || typeof window === 'undefined') return false;
  const w = window as NovelShellBridgeWindow;
  try {
    if (typeof w.plus?.runtime?.openURL === 'function') {
      w.plus.runtime.openURL(safeUrl);
      return true;
    }
    if (typeof w.AndroidBridge?.openExternalUrl === 'function') {
      w.AndroidBridge.openExternalUrl(safeUrl);
      return true;
    }
    if (typeof w.AndroidBridge?.openBrowser === 'function') {
      w.AndroidBridge.openBrowser(safeUrl);
      return true;
    }
    if (typeof w.AndroidBridge?.openUrl === 'function') {
      w.AndroidBridge.openUrl(safeUrl);
      return true;
    }
    if (typeof w.WeimianNativeFiles?.openUrl === 'function') {
      w.WeimianNativeFiles.openUrl(safeUrl);
      return true;
    }
  } catch {
    // fall through
  }
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isWv = (/Android/i.test(ua) && /;\s*wv\b/i.test(ua)) || Boolean(w.Capacitor || w.AndroidBridge || w.WeimianNativeFiles || w.plus);
  if (isWv) {
    window.location.href = safeUrl;
    return true;
  }
  return false;
}

const BG_PRESETS = [
  { label: '纯白', value: '#ffffff' },
  { label: '羊皮', value: '#f5efe1' },
  { label: '暖米', value: '#fdf6e3' },
  { label: '护眼', value: '#cce8cf' },
  { label: '柔灰', value: '#e6e8ec' },
  { label: '夜读', value: '#1f242d' },
];

const SCROLL_CHUNK = 60;
const FALLBACK_SECTION_SIZE = 120;
const TTS_RATE_OPTIONS = [0.75, 1.0, 1.25, 1.5, 1.75, 2.0];

function formatEdgeRateFromMultiplier(mult: number): string {
  const safe = Math.min(2.0, Math.max(0.5, Number.isFinite(mult) ? mult : 1.0));
  const pct = Math.round((safe - 1) * 100);
  return `${pct >= 0 ? '+' : ''}${pct}%`;
}

interface PageLineBlock {
  absIdx: number;
  text: string;
  isChapterTitle: boolean;
  isContinuation: boolean;
}

interface ReaderPage {
  blocks: PageLineBlock[];
  firstAbsIdx: number;
  lastAbsIdx: number;
}

function isDarkHex(hex: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return false;
  const num = parseInt(m[1], 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return r * 0.299 + g * 0.587 + b * 0.114 < 140;
}

/** 估算字符串在给定字号下的排版宽度（中文/全角约 1em，英文/数字约 0.55em） */
function estimateTextUnits(text: string): number {
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code <= 0x7f) {
      units += code === 32 ? 0.32 : 0.54;
    } else if (code >= 0x2000 && code <= 0x206f) {
      units += 0.6;
    } else {
      units += 1.02;
    }
  }
  return units;
}

function splitParagraphByUnits(text: string, maxUnits: number): string[] {
  if (estimateTextUnits(text) <= maxUnits) return [text];
  const parts: string[] = [];
  let cursor = 0;
  while (cursor < text.length) {
    let units = 0;
    let end = cursor;
    let lastBreak = -1;
    while (end < text.length) {
      const code = text.charCodeAt(end);
      const chUnits = code <= 0x7f ? (code === 32 ? 0.32 : 0.54) : 1.02;
      if (units + chUnits > maxUnits && end > cursor) break;
      units += chUnits;
      const ch = text[end];
      if ('。！？；，、,.!?; '.includes(ch)) {
        lastBreak = end + 1;
      }
      end++;
    }
    if (end < text.length && lastBreak > cursor + Math.floor((end - cursor) * 0.55)) {
      end = lastBreak;
    }
    parts.push(text.slice(cursor, end).trim());
    cursor = end;
  }
  return parts.filter(Boolean);
}

/** 将一段连续段落区间按容器可用尺寸精确分页 */
function paginateParagraphRange(
  paragraphs: string[],
  startIdx: number,
  endIdx: number,
  chapterTitleSet: Set<number>,
  widthPx: number,
  heightPx: number,
  fontSizePx: number
): ReaderPage[] {
  const usableW = Math.max(180, widthPx - 44);
  const usableH = Math.max(220, heightPx - 64);
  const unitsPerLine = Math.max(8, usableW / Math.max(12, fontSizePx));
  const lineHeight = fontSizePx * 1.72;
  const paraGap = Math.max(10, fontSizePx * 0.72);
  const titleLineHeight = (fontSizePx + 3) * 1.5;

  const pages: ReaderPage[] = [];
  let currentBlocks: PageLineBlock[] = [];
  let usedH = 0;

  const flush = () => {
    if (currentBlocks.length > 0) {
      pages.push({
        blocks: currentBlocks,
        firstAbsIdx: currentBlocks[0].absIdx,
        lastAbsIdx: currentBlocks[currentBlocks.length - 1].absIdx,
      });
      currentBlocks = [];
      usedH = 0;
    }
  };

  for (let absIdx = startIdx; absIdx < endIdx && absIdx < paragraphs.length; absIdx++) {
    const raw = paragraphs[absIdx];
    const isChapterTitle = chapterTitleSet.has(absIdx);
    const curLineH = isChapterTitle ? titleLineHeight : lineHeight;
    const curUnitsPerLine = isChapterTitle ? Math.max(6, usableW / (fontSizePx + 3)) : unitsPerLine;
    const topExtra = isChapterTitle && currentBlocks.length > 0 ? 12 : 0;

    const totalLines = Math.max(1, Math.ceil(estimateTextUnits(raw) / curUnitsPerLine));
    const fullH = totalLines * curLineH + (currentBlocks.length > 0 ? paraGap + topExtra : 0);

    // 本页放得下整段
    if (usedH + fullH <= usableH) {
      currentBlocks.push({ absIdx, text: raw, isChapterTitle, isContinuation: false });
      usedH += fullH;
      continue;
    }

    // 计算当前页剩余可放行数
    const remainingH = usableH - usedH - (currentBlocks.length > 0 ? paraGap + topExtra : 0);
    const remainingLines = Math.floor(remainingH / curLineH);

    // 如果剩余空间够放 >= 2 行且不是标题，则将长段落拆开填满本页
    if (!isChapterTitle && remainingLines >= 2) {
      const maxUnitsFirst = Math.max(6, remainingLines * curUnitsPerLine * 0.94);
      const chunks = splitParagraphByUnits(raw, maxUnitsFirst);
      if (chunks.length >= 2) {
        currentBlocks.push({ absIdx, text: chunks[0], isChapterTitle: false, isContinuation: false });
        flush();
        let restText = raw.slice(chunks[0].length).trim();
        let safety = 0;
        while (restText && safety < 40) {
          safety++;
          const linesLeft = Math.max(1, Math.floor(usableH / curLineH));
          const maxUnitsPage = Math.max(8, linesLeft * curUnitsPerLine * 0.94);
          const restLines = Math.max(1, Math.ceil(estimateTextUnits(restText) / curUnitsPerLine));
          if (restLines * curLineH <= usableH) {
            currentBlocks.push({ absIdx, text: restText, isChapterTitle: false, isContinuation: true });
            usedH = restLines * curLineH;
            restText = '';
          } else {
            const subChunks = splitParagraphByUnits(restText, maxUnitsPage);
            const firstPart = subChunks[0] || restText;
            currentBlocks.push({ absIdx, text: firstPart, isChapterTitle: false, isContinuation: true });
            flush();
            restText = restText.slice(firstPart.length).trim();
          }
        }
        continue;
      }
    }

    // 否则换到下一页
    flush();
    const maxLinesFresh = Math.max(1, Math.floor(usableH / curLineH));
    if (!isChapterTitle && totalLines > maxLinesFresh) {
      const maxUnitsFresh = Math.max(8, maxLinesFresh * curUnitsPerLine * 0.94);
      const chunks = splitParagraphByUnits(raw, maxUnitsFresh);
      chunks.forEach((chunk, ci) => {
        if (ci > 0) flush();
        const chunkLines = Math.max(1, Math.ceil(estimateTextUnits(chunk) / curUnitsPerLine));
        currentBlocks.push({ absIdx, text: chunk, isChapterTitle: false, isContinuation: ci > 0 });
        usedH = chunkLines * curLineH;
      });
    } else {
      currentBlocks.push({ absIdx, text: raw, isChapterTitle, isContinuation: false });
      usedH = totalLines * curLineH;
    }
  }

  flush();
  return pages.length > 0
    ? pages
    : [{ blocks: [], firstAbsIdx: startIdx, lastAbsIdx: startIdx }];
}

export const NovelReaderView: React.FC<Props> = ({
  apiConfig,
  onClose,
  isActive = true,
  locked = false,
  onToggleLock,
  onExitDrawer,
}) => {
  const [books, setBooks] = React.useState<NovelBook[]>([]);
  const [activeBook, setActiveBook] = React.useState<NovelBook | null>(null);
  const restoredLockedBookRef = React.useRef(false);
  const [settings, setSettings] = React.useState<NovelReaderSettings>(() => loadNovelReaderSettings());
  const [importing, setImporting] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [toast, setToast] = React.useState<string | null>(null);

  const [renamingId, setRenamingId] = React.useState<string | null>(null);
  const [renameDraft, setRenameDraft] = React.useState('');

  // 书架 / 找书视图与资源导入
  const [shelfTab, setShelfTab] = React.useState<'shelf' | 'discover'>('shelf');
  const [discoverSubTab, setDiscoverSubTab] = React.useState<'public' | 'sites' | 'import'>('public');
  const [discoverLang, setDiscoverLang] = React.useState<'zh' | 'all'>('zh');
  const [discoverQuery, setDiscoverQuery] = React.useState('');
  const [discoverLoading, setDiscoverLoading] = React.useState(false);
  const [discoverError, setDiscoverError] = React.useState<string | null>(null);
  const [discoverBooks, setDiscoverBooks] = React.useState<DiscoverBookItem[]>([]);
  const [discoverLoadedOnce, setDiscoverLoadedOnce] = React.useState(false);
  const [importingBookId, setImportingBookId] = React.useState<string | null>(null);
  const [importUrlInput, setImportUrlInput] = React.useState('');
  const [importUrlTitle, setImportUrlTitle] = React.useState('');
  const [importingUrl, setImportingUrl] = React.useState(false);
  const [pasteTitle, setPasteTitle] = React.useState('');
  const [pasteContent, setPasteContent] = React.useState('');
  const [customSites, setCustomSites] = React.useState<NovelSiteItem[]>(() => {
    try {
      const raw = localStorage.getItem(NOVEL_SITES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (x): x is NovelSiteItem =>
              Boolean(x && typeof x.id === 'string' && typeof x.name === 'string' && typeof x.url === 'string')
          );
        }
      }
    } catch {
      // ignore
    }
    return [];
  });
  const [newSiteName, setNewSiteName] = React.useState('');
  const [newSiteUrl, setNewSiteUrl] = React.useState('');

  // 阅读器UI与状态
  const [panel, setPanel] = React.useState<'none' | 'toc' | 'bookmarks' | 'style' | 'tts'>('none');
  const [chromeVisible, setChromeVisible] = React.useState(true);
  const [currentAnchorIdx, setCurrentAnchorIdx] = React.useState(0);
  const [bookmarkLabel, setBookmarkLabel] = React.useState('');
  const [selectedStartIdx, setSelectedStartIdx] = React.useState(0);

  // 上下滑动模式：动态加载窗口 [scrollStartIdx, scrollEndIdx)
  const [scrollStartIdx, setScrollStartIdx] = React.useState(0);
  const [scrollEndIdx, setScrollEndIdx] = React.useState(SCROLL_CHUNK);
  const scrollContainerRef = React.useRef<HTMLDivElement | null>(null);
  const pendingPrependHeightRef = React.useRef<number | null>(null);
  const scrollSaveTimerRef = React.useRef<number | null>(null);
  const tocListRef = React.useRef<HTMLDivElement | null>(null);
  const tocTrackRef = React.useRef<HTMLDivElement | null>(null);
  const activeTocItemRef = React.useRef<HTMLButtonElement | null>(null);
  const tocScrubPointerRef = React.useRef<number | null>(null);
  const [tocThumbMetrics, setTocThumbMetrics] = React.useState<{ topPct: number; heightPct: number }>({
    topPct: 0,
    heightPct: 100,
  });
  const [tocScrubLabel, setTocScrubLabel] = React.useState<string | null>(null);

  // 左右仿真翻页模式（番茄小说风格：真实折角 + 纸张背面透字 + 随手指实时 2D 翻卷）
  const [curlSectionStart, setCurlSectionStart] = React.useState(0);
  const [curlPageIdx, setCurlPageIdx] = React.useState(0);
  const [curlPendingAnchor, setCurlPendingAnchor] = React.useState<number | 'last' | null>(null);
  const [curlSize, setCurlSize] = React.useState({ w: 360, h: 600 });
  const [foldState, setFoldState] = React.useState<{
    dir: 'next' | 'prev';
    fingerX: number;
    fingerY: number;
    cornerMode: 'top' | 'bottom' | 'mid';
  } | null>(null);
  const curlBoxRef = React.useRef<HTMLDivElement | null>(null);
  const curlRafRef = React.useRef<number | null>(null);
  const foldAnimatingRef = React.useRef(false);
  const activePointerIdRef = React.useRef<number | null>(null);
  const latestCurlMetaRef = React.useRef<{ next: typeof nextCurlMeta; prev: typeof prevCurlMeta }>({
    next: null,
    prev: null,
  });
  const curlGestureRef = React.useRef<{
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    lastTime: number;
    vx: number;
    cornerMode: 'top' | 'bottom' | 'mid';
    mode: 'pending' | 'drag' | 'locked';
    dir: 'none' | 'next' | 'prev';
    fingerX: number;
    fingerY: number;
  } | null>(null);

  // 长按段落菜单（添加/取消书签 / 从当前段落听书）
  const [longPressParaIdx, setLongPressParaIdx] = React.useState<number | null>(null);
  const longPressTimerRef = React.useRef<number | null>(null);
  const longPressOriginRef = React.useRef<{ x: number; y: number } | null>(null);
  const longPressTriggeredRef = React.useRef(false);

  // 听书状态
  const [isSpeaking, setIsSpeaking] = React.useState(false);
  const [speakingIdx, setSpeakingIdx] = React.useState<number | null>(null);
  const speakingRef = React.useRef(false);
  const speakingIdxRef = React.useRef<number | null>(null);
  const currentUtteranceBaseRateRef = React.useRef(1.0);
  const activeBookRef = React.useRef<NovelBook | null>(null);
  const settingsRef = React.useRef(settings);
  const apiConfigRef = React.useRef(apiConfig);
  const paragraphsRef = React.useRef<string[]>([]);

  const [edgeVoices, setEdgeVoices] = React.useState<EdgeVoiceItem[]>([]);
  const [minimaxVoices, setMinimaxVoices] = React.useState<MinimaxVoiceItem[]>([]);
  const [loadingVoices, setLoadingVoices] = React.useState(false);

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const paraRefs = React.useRef<Record<number, HTMLParagraphElement | null>>({});

  activeBookRef.current = activeBook;
  settingsRef.current = settings;
  apiConfigRef.current = apiConfig;

  const turnMode: 'scroll' | 'curl' = settings.turnMode === 'curl' ? 'curl' : 'scroll';

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2200);
  };

  // ==================== 逐级返回栈（侧滑/系统返回回到上一层，而不是直接跳回「我」） ====================
  const stopReadingAloud = React.useCallback(() => {
    speakingRef.current = false;
    speakingIdxRef.current = null;
    setIsSpeaking(false);
    setSpeakingIdx(null);
    sounds.stopSpeaking();
  }, []);

  useBackHandler(isActive && longPressParaIdx !== null, () => {
    setLongPressParaIdx(null);
  }, 98);
  useBackHandler(isActive && Boolean(activeBook) && panel !== 'none', () => {
    setPanel('none');
  }, 96);
  useBackHandler(isActive && Boolean(activeBook), () => {
    stopReadingAloud();
    setPanel('none');
    setLongPressParaIdx(null);
    if (locked && onExitDrawer) {
      onExitDrawer();
    } else {
      try {
        localStorage.removeItem(LAST_BOOK_STORAGE_KEY);
      } catch {
        // ignore storage errors
      }
      setActiveBook(null);
    }
  }, 94);
  useBackHandler(isActive && !activeBook, () => {
    onClose();
  }, 92);

  React.useEffect(() => {
    let alive = true;
    loadNovelBooks()
      .then(list => {
        if (!alive) return;
        setBooks(list);
        if (locked && !restoredLockedBookRef.current) {
          restoredLockedBookRef.current = true;
          try {
            const lastBookId = localStorage.getItem(LAST_BOOK_STORAGE_KEY);
            if (lastBookId) {
              const target = list.find(b => b.id === lastBookId);
              if (target) {
                setActiveBook(target);
                const start = Math.max(0, Math.min(Math.max(0, (target.totalParagraphs || 1) - 1), target.lastParagraphIndex || 0));
                setCurrentAnchorIdx(start);
                setSelectedStartIdx(start);
                setScrollStartIdx(Math.max(0, start - 6));
                setScrollEndIdx(Math.min(Math.max(SCROLL_CHUNK, target.totalParagraphs || SCROLL_CHUNK), start + SCROLL_CHUNK));
                setCurlSectionStart(start);
                setCurlPendingAnchor(start);
                setPanel('none');
                setLongPressParaIdx(null);
                setChromeVisible(settingsRef.current.turnMode !== 'curl');
                if (settingsRef.current.turnMode !== 'curl') {
                  window.setTimeout(() => {
                    paraRefs.current[start]?.scrollIntoView({ behavior: 'auto', block: 'start' });
                  }, 120);
                }
              }
            }
          } catch {
            // ignore storage errors
          }
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
      speakingRef.current = false;
      sounds.stopSpeaking();
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
      if (scrollSaveTimerRef.current) window.clearTimeout(scrollSaveTimerRef.current);
      if (curlRafRef.current) cancelAnimationFrame(curlRafRef.current);
    };
  }, []);

  const paragraphs = React.useMemo(() => {
    if (!activeBook) return [];
    const arr = splitNovelParagraphs(activeBook.content);
    paragraphsRef.current = arr;
    return arr;
  }, [activeBook]);

  const chapters = React.useMemo(() => detectNovelChapters(paragraphs), [paragraphs]);
  const chapterTitleSet = React.useMemo(
    () => new Set(chapters.map(c => c.index)),
    [chapters]
  );

  // 计算任意段落所属的章/节区间 [start, end)
  const getSectionBoundsForParagraph = React.useCallback(
    (paraIdx: number): { start: number; end: number; title: string } => {
      const total = paragraphs.length;
      if (total === 0) return { start: 0, end: 0, title: '' };
      const clamped = Math.max(0, Math.min(total - 1, paraIdx));

      if (chapters.length > 0) {
        let chPos = -1;
        for (let i = 0; i < chapters.length; i++) {
          if (chapters[i].index <= clamped) chPos = i;
          else break;
        }
        if (chPos === -1) {
          return {
            start: 0,
            end: chapters[0].index,
            title: '正文',
          };
        }
        const start = chapters[chPos].index;
        const end = chPos + 1 < chapters.length ? chapters[chPos + 1].index : total;
        return {
          start,
          end,
          title: chapters[chPos].title,
        };
      }

      const secStart = Math.floor(clamped / FALLBACK_SECTION_SIZE) * FALLBACK_SECTION_SIZE;
      const secEnd = Math.min(total, secStart + FALLBACK_SECTION_SIZE);
      return {
        start: secStart,
        end: secEnd,
        title: `第 ${Math.floor(secStart / FALLBACK_SECTION_SIZE) + 1} 节`,
      };
    },
    [paragraphs.length, chapters]
  );

  const curlBounds = React.useMemo(
    () => getSectionBoundsForParagraph(curlSectionStart),
    [getSectionBoundsForParagraph, curlSectionStart]
  );

  // 监听仿真翻页容器尺寸
  React.useEffect(() => {
    if (!activeBook || turnMode !== 'curl') return;
    const el = curlBoxRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 50 && rect.height > 80) {
        setCurlSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
      }
    };
    measure();
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [activeBook, turnMode]);

  const curlPages = React.useMemo(() => {
    if (turnMode !== 'curl' || paragraphs.length === 0) return [];
    return paginateParagraphRange(
      paragraphs,
      curlBounds.start,
      curlBounds.end,
      chapterTitleSet,
      curlSize.w,
      curlSize.h,
      settings.fontSizePx
    );
  }, [turnMode, paragraphs, curlBounds.start, curlBounds.end, chapterTitleSet, curlSize.w, curlSize.h, settings.fontSizePx]);

  // 预计算紧邻的上一页与下一页（支持跨章无缝跟手翻页）
  const safeCurlPageIdx = Math.min(curlPageIdx, Math.max(0, curlPages.length - 1));
  const currentCurlMeta = React.useMemo(() => {
    const page = curlPages[safeCurlPageIdx] || {
      blocks: [],
      firstAbsIdx: currentAnchorIdx,
      lastAbsIdx: currentAnchorIdx,
    };
    return {
      page,
      title: curlBounds.title,
      pageNum: safeCurlPageIdx + 1,
      pageTotal: Math.max(1, curlPages.length),
    };
  }, [curlPages, safeCurlPageIdx, curlBounds.title, currentAnchorIdx]);

  // 当前正在阅读的章节在 chapters 中的索引（比标题匹配更准确，避免重名章节定位错位）
  const activeChapterPos = React.useMemo(() => {
    const readingParaIdx = turnMode === 'curl' ? currentCurlMeta.page.firstAbsIdx : currentAnchorIdx;
    let found = chapters.length > 0 ? 0 : -1;
    for (let i = 0; i < chapters.length; i++) {
      if (chapters[i].index <= readingParaIdx) {
        found = i;
      } else {
        break;
      }
    }
    return found;
  }, [chapters, turnMode, currentCurlMeta.page.firstAbsIdx, currentAnchorIdx]);

  const syncTocThumb = React.useCallback(() => {
    const el = tocListRef.current;
    if (!el) return;
    const { scrollTop, scrollHeight, clientHeight } = el;
    if (scrollHeight <= clientHeight + 1) {
      setTocThumbMetrics({ topPct: 0, heightPct: 100 });
      return;
    }
    const heightPct = Math.max(12, Math.min(100, (clientHeight / scrollHeight) * 100));
    const maxScroll = Math.max(1, scrollHeight - clientHeight);
    const maxTopPct = Math.max(0, 100 - heightPct);
    const topPct = Math.max(0, Math.min(maxTopPct, (scrollTop / maxScroll) * maxTopPct));
    setTocThumbMetrics({ topPct, heightPct });
  }, []);

  // 打开目录时，直接定位到当前正在阅读的章节（如第1章显示第1章，第50章显示第50章）
  React.useEffect(() => {
    if (panel !== 'toc') {
      setTocScrubLabel(null);
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      const container = tocListRef.current;
      const target = activeTocItemRef.current;
      if (container && target) {
        const targetTop = target.offsetTop - Math.max(0, (container.clientHeight - target.offsetHeight) * 0.35);
        const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
        container.scrollTop = Math.max(0, Math.min(maxScroll, targetTop));
      }
      syncTocThumb();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [panel, activeChapterPos, chapters.length, syncTocThumb]);

  const scrubTocToClientY = (clientY: number) => {
    const track = tocTrackRef.current;
    const list = tocListRef.current;
    if (!track || !list || chapters.length === 0) return;
    const rect = track.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    const maxScroll = Math.max(0, list.scrollHeight - list.clientHeight);
    list.scrollTop = ratio * maxScroll;
    syncTocThumb();
    const estIdx = Math.max(0, Math.min(chapters.length - 1, Math.round(ratio * (chapters.length - 1))));
    setTocScrubLabel(chapters[estIdx]?.title || null);
  };

  const nextCurlMeta = React.useMemo(() => {
    if (turnMode !== 'curl' || paragraphs.length === 0) return null;
    if (safeCurlPageIdx + 1 < curlPages.length) {
      return {
        page: curlPages[safeCurlPageIdx + 1],
        title: curlBounds.title,
        pageNum: safeCurlPageIdx + 2,
        pageTotal: curlPages.length,
        isNextSection: false,
        sectionStart: curlBounds.start,
        targetPageIdx: safeCurlPageIdx + 1,
      };
    }
    if (curlBounds.end < paragraphs.length) {
      const nextBounds = getSectionBoundsForParagraph(curlBounds.end);
      const nextPages = paginateParagraphRange(
        paragraphs,
        nextBounds.start,
        nextBounds.end,
        chapterTitleSet,
        curlSize.w,
        curlSize.h,
        settings.fontSizePx
      );
      if (nextPages.length > 0) {
        return {
          page: nextPages[0],
          title: nextBounds.title,
          pageNum: 1,
          pageTotal: nextPages.length,
          isNextSection: true,
          sectionStart: nextBounds.start,
          targetPageIdx: 0,
        };
      }
    }
    return null;
  }, [turnMode, paragraphs, safeCurlPageIdx, curlPages, curlBounds.start, curlBounds.end, curlBounds.title, chapterTitleSet, curlSize.w, curlSize.h, settings.fontSizePx, getSectionBoundsForParagraph]);

  const prevCurlMeta = React.useMemo(() => {
    if (turnMode !== 'curl' || paragraphs.length === 0) return null;
    if (safeCurlPageIdx > 0) {
      return {
        page: curlPages[safeCurlPageIdx - 1],
        title: curlBounds.title,
        pageNum: safeCurlPageIdx,
        pageTotal: curlPages.length,
        isPrevSection: false,
        sectionStart: curlBounds.start,
        targetPageIdx: safeCurlPageIdx - 1,
      };
    }
    if (curlBounds.start > 0) {
      const prevBounds = getSectionBoundsForParagraph(curlBounds.start - 1);
      const prevPages = paginateParagraphRange(
        paragraphs,
        prevBounds.start,
        prevBounds.end,
        chapterTitleSet,
        curlSize.w,
        curlSize.h,
        settings.fontSizePx
      );
      if (prevPages.length > 0) {
        return {
          page: prevPages[prevPages.length - 1],
          title: prevBounds.title,
          pageNum: prevPages.length,
          pageTotal: prevPages.length,
          isPrevSection: true,
          sectionStart: prevBounds.start,
          targetPageIdx: prevPages.length - 1,
        };
      }
    }
    return null;
  }, [turnMode, paragraphs, safeCurlPageIdx, curlPages, curlBounds.start, curlBounds.title, chapterTitleSet, curlSize.w, curlSize.h, settings.fontSizePx, getSectionBoundsForParagraph]);

  latestCurlMetaRef.current = { next: nextCurlMeta, prev: prevCurlMeta };

  // 根据待定位段落同步仿真翻页页码
  React.useEffect(() => {
    if (turnMode !== 'curl' || curlPages.length === 0) return;
    if (curlPendingAnchor === 'last') {
      setCurlPageIdx(curlPages.length - 1);
      setCurlPendingAnchor(null);
      return;
    }
    if (typeof curlPendingAnchor === 'number') {
      const found = curlPages.findIndex(
        p => p.firstAbsIdx <= curlPendingAnchor && p.lastAbsIdx >= curlPendingAnchor
      );
      setCurlPageIdx(found >= 0 ? found : 0);
      setCurlPendingAnchor(null);
      return;
    }
    if (curlPageIdx >= curlPages.length) {
      setCurlPageIdx(Math.max(0, curlPages.length - 1));
    }
  }, [turnMode, curlPages, curlPendingAnchor, curlPageIdx]);

  // 向上自动预加载后保持滚动位置不跳动
  React.useLayoutEffect(() => {
    if (pendingPrependHeightRef.current === null) return;
    const scroller = scrollContainerRef.current;
    if (scroller) {
      const prevH = pendingPrependHeightRef.current;
      scroller.scrollTop += scroller.scrollHeight - prevH;
    }
    pendingPrependHeightRef.current = null;
  }, [scrollStartIdx]);

  const updateSettings = (patch: Partial<NovelReaderSettings>) => {
    setSettings(prev => {
      const next = { ...prev, ...patch };
      saveNovelReaderSettings(next);
      return next;
    });
  };

  const persistBook = React.useCallback(async (nextBook: NovelBook) => {
    setActiveBook(prev => (prev && prev.id === nextBook.id ? nextBook : prev));
    setBooks(prev => {
      const exists = prev.some(b => b.id === nextBook.id);
      return exists ? prev.map(b => (b.id === nextBook.id ? nextBook : b)) : [nextBook, ...prev];
    });
    await saveNovelBook(nextBook);
  }, []);

  const loadVoices = React.useCallback(async (provider: 'edge' | 'minimax') => {
    setLoadingVoices(true);
    try {
      if (provider === 'edge') {
        const res = await fetchEdgeVoices();
        setEdgeVoices(res.voices || []);
      } else {
        const cfg = apiConfigRef.current;
        const mmKey = cfg.minimaxApiKey || cfg.voiceApiKey || cfg.apiKey || '';
        const res = await fetchMinimaxVoices(mmKey, cfg.minimaxGroupId, cfg.minimaxEndpoint);
        setMinimaxVoices(res.voices || []);
      }
    } catch {
      showToast(provider === 'edge' ? '获取 TTS 音色失败' : '获取 MiniMax 音色失败');
    } finally {
      setLoadingVoices(false);
    }
  }, []);

  React.useEffect(() => {
    if (panel === 'tts') {
      if (settings.ttsProvider === 'edge' && edgeVoices.length === 0) {
        void loadVoices('edge');
      } else if (settings.ttsProvider === 'minimax' && minimaxVoices.length === 0) {
        void loadVoices('minimax');
      }
    }
  }, [panel, settings.ttsProvider, edgeVoices.length, minimaxVoices.length, loadVoices]);

  const focusParagraph = React.useCallback(
    (idx: number, smoothScroll = true) => {
      const total = paragraphsRef.current.length;
      if (total === 0) return;
      const clamped = Math.max(0, Math.min(total - 1, idx));
      setCurrentAnchorIdx(clamped);
      setSelectedStartIdx(clamped);

      if (settingsRef.current.turnMode === 'curl') {
        const bounds = getSectionBoundsForParagraph(clamped);
        setCurlSectionStart(bounds.start);
        setCurlPendingAnchor(clamped);
      } else {
        setScrollStartIdx(prev => {
          if (clamped < prev) return Math.max(0, clamped - 6);
          return prev;
        });
        setScrollEndIdx(prev => {
          if (clamped >= prev - 4) return Math.min(total, clamped + SCROLL_CHUNK);
          return prev;
        });
        window.setTimeout(() => {
          paraRefs.current[clamped]?.scrollIntoView({
            behavior: smoothScroll ? 'smooth' : 'auto',
            block: 'center',
          });
        }, 70);
      }
    },
    [getSectionBoundsForParagraph]
  );

  const speakParagraphAt = React.useCallback(
    (startIdx: number) => {
      const list = paragraphsRef.current;
      const book = activeBookRef.current;
      if (!book || list.length === 0) return;

      const clamped = Math.max(0, Math.min(list.length - 1, startIdx));
      speakingRef.current = true;
      speakingIdxRef.current = clamped;
      setIsSpeaking(true);
      setSpeakingIdx(clamped);
      focusParagraph(clamped, true);

      const updated: NovelBook = { ...book, lastParagraphIndex: clamped };
      void persistBook(updated);

      const text = list[clamped];
      const curSettings = settingsRef.current;
      const desiredRate = Math.min(2.0, Math.max(0.5, Number(curSettings.ttsRate ?? 1.0) || 1.0));
      currentUtteranceBaseRateRef.current = desiredRate;
      const baseCfg = apiConfigRef.current;
      const mergedTtsCfg: ApiConfig = {
        ...baseCfg,
        ttsProvider: curSettings.ttsProvider,
        edgeVoice: curSettings.edgeVoice || baseCfg.edgeVoice || 'zh-CN-XiaoxiaoNeural',
        edgeRate: formatEdgeRateFromMultiplier(desiredRate),
        minimaxVoiceId: curSettings.minimaxVoiceId || baseCfg.minimaxVoiceId || 'female-shaonv',
        minimaxCustomVoiceId: curSettings.minimaxCustomVoiceId?.trim() || '',
        minimaxSpeed: desiredRate,
      };

      const advanceNext = () => {
        if (!speakingRef.current) return;
        const nextIdx = (speakingIdxRef.current ?? clamped) + 1;
        if (nextIdx >= paragraphsRef.current.length) {
          stopReadingAloud();
          showToast('已读完本书');
          return;
        }
        speakParagraphAt(nextIdx);
      };

      void sounds.speakText(
        text,
        mergedTtsCfg,
        () => advanceNext(),
        () => {
          if (!speakingRef.current) return;
          stopReadingAloud();
          showToast('听书播放失败，请检查音色与接口设置');
        }
      );
    },
    [focusParagraph, persistBook, stopReadingAloud]
  );

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImporting(true);
    try {
      const content = await decodeTxtFile(file);
      const paras = splitNovelParagraphs(content);
      if (paras.length === 0) {
        showToast('TXT 内容为空');
        return;
      }
      const cleanTitle = file.name.replace(/\.txt$/i, '').trim() || '未命名小说';
      const book: NovelBook = {
        id: `novel_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: cleanTitle,
        content,
        fileSize: file.size,
        importedAt: Date.now(),
        lastParagraphIndex: 0,
        totalParagraphs: paras.length,
        bookmarks: [],
      };
      await persistBook(book);
      showToast(`已导入《${cleanTitle}》`);
    } catch {
      showToast('导入失败，请确认是有效的 TXT 文件');
    } finally {
      setImporting(false);
    }
  };

  const fetchDiscoverBooks = React.useCallback(
    async (queryText = '', langMode: 'zh' | 'all' = 'zh') => {
      setDiscoverLoading(true);
      setDiscoverError(null);
      try {
        const qs = new URLSearchParams({ lang: langMode });
        if (queryText.trim()) qs.set('q', queryText.trim());
        const res = await fetch(`/api/novel/discover?${qs.toString()}`);
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          books?: DiscoverBookItem[];
          error?: string;
        };
        if (!res.ok || !data.ok) {
          throw new Error(data.error || `请求失败 (${res.status})`);
        }
        setDiscoverBooks(Array.isArray(data.books) ? data.books : []);
        setDiscoverLoadedOnce(true);
      } catch (err) {
        setDiscoverError(err instanceof Error ? err.message : '书库加载失败');
        setDiscoverBooks([]);
      } finally {
        setDiscoverLoading(false);
      }
    },
    []
  );

  React.useEffect(() => {
    if (!activeBook && shelfTab === 'discover' && discoverSubTab === 'public' && !discoverLoadedOnce && !discoverLoading) {
      void fetchDiscoverBooks('', discoverLang);
    }
  }, [activeBook, shelfTab, discoverSubTab, discoverLoadedOnce, discoverLoading, discoverLang, fetchDiscoverBooks]);

  const handleImportFromUrl = async (rawUrl: string, titleHint?: string, bookKey?: string) => {
    const safeUrl = normalizeSafeHttpUrl(rawUrl);
    if (!safeUrl) {
      showToast('请输入有效的 http/https 链接');
      return;
    }
    if (bookKey) setImportingBookId(bookKey);
    else setImportingUrl(true);
    try {
      const res = await fetch('/api/novel/import-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: safeUrl, title: (titleHint || '').trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        title?: string;
        content?: string;
        byteLength?: number;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.content) {
        throw new Error(data.error || `导入失败 (${res.status})`);
      }
      const paras = splitNovelParagraphs(data.content);
      if (paras.length === 0) {
        throw new Error('正文为空');
      }
      const cleanTitle = (data.title || titleHint || '在线导入小说').trim();
      const book: NovelBook = {
        id: `novel_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: cleanTitle,
        content: data.content,
        fileSize: data.byteLength || data.content.length,
        importedAt: Date.now(),
        lastParagraphIndex: 0,
        totalParagraphs: paras.length,
        bookmarks: [],
      };
      await persistBook(book);
      showToast(`已导入《${cleanTitle}》`);
      if (!bookKey) {
        setImportUrlInput('');
        setImportUrlTitle('');
        setShelfTab('shelf');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导入失败');
    } finally {
      if (bookKey) setImportingBookId(null);
      else setImportingUrl(false);
    }
  };

  const handleSavePastedBook = async () => {
    const content = pasteContent.trim();
    if (content.length < 10) {
      showToast('请先粘贴小说正文');
      return;
    }
    const paras = splitNovelParagraphs(content);
    if (paras.length === 0) {
      showToast('正文为空');
      return;
    }
    const cleanTitle = pasteTitle.trim() || paras[0].slice(0, 18) || '粘贴小说';
    const book: NovelBook = {
      id: `novel_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: cleanTitle,
      content,
      fileSize: new TextEncoder().encode(content).length,
      importedAt: Date.now(),
      lastParagraphIndex: 0,
      totalParagraphs: paras.length,
      bookmarks: [],
    };
    await persistBook(book);
    setPasteTitle('');
    setPasteContent('');
    setShelfTab('shelf');
    showToast(`已保存《${cleanTitle}》`);
  };

  const handleAddCustomSite = () => {
    const name = newSiteName.trim();
    const safeUrl = normalizeSafeHttpUrl(newSiteUrl);
    if (!name || !safeUrl) {
      showToast('请填写名称和有效网址');
      return;
    }
    const next = [{ id: `site_${Date.now()}`, name, url: safeUrl }, ...customSites];
    setCustomSites(next);
    setNewSiteName('');
    setNewSiteUrl('');
    try {
      localStorage.setItem(NOVEL_SITES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    showToast('已添加书源');
  };

  const handleDeleteCustomSite = (id: string) => {
    const next = customSites.filter(s => s.id !== id);
    setCustomSites(next);
    try {
      localStorage.setItem(NOVEL_SITES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleToggleLockClick = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!onToggleLock) return;
    const nextLocked = !locked;
    try {
      if (nextLocked && activeBook) {
        localStorage.setItem(LAST_BOOK_STORAGE_KEY, activeBook.id);
      } else if (!nextLocked) {
        localStorage.removeItem(LAST_BOOK_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
    onToggleLock();
    showToast(nextLocked ? '已锁定，下次滑入库直接打开阅读器' : '已解锁');
  };

  const handleOpenBook = (book: NovelBook) => {
    stopReadingAloud();
    setActiveBook(book);
    if (locked) {
      try {
        localStorage.setItem(LAST_BOOK_STORAGE_KEY, book.id);
      } catch {
        // ignore storage errors
      }
    }
    const start = Math.max(0, Math.min(Math.max(0, (book.totalParagraphs || 1) - 1), book.lastParagraphIndex || 0));
    setCurrentAnchorIdx(start);
    setSelectedStartIdx(start);
    setScrollStartIdx(Math.max(0, start - 6));
    setScrollEndIdx(Math.min(Math.max(SCROLL_CHUNK, book.totalParagraphs || SCROLL_CHUNK), start + SCROLL_CHUNK));
    setCurlSectionStart(start);
    setCurlPendingAnchor(start);
    setPanel('none');
    setLongPressParaIdx(null);
    setChromeVisible(settingsRef.current.turnMode !== 'curl');
    if (settingsRef.current.turnMode !== 'curl') {
      window.setTimeout(() => {
        paraRefs.current[start]?.scrollIntoView({ behavior: 'auto', block: 'start' });
      }, 90);
    }
  };

  const handleSwitchTurnMode = (mode: 'scroll' | 'curl') => {
    if (mode === turnMode) return;
    const anchor = speakingIdx ?? currentAnchorIdx ?? selectedStartIdx ?? 0;
    updateSettings({ turnMode: mode });
    if (mode === 'curl') {
      const bounds = getSectionBoundsForParagraph(anchor);
      setCurlSectionStart(bounds.start);
      setCurlPendingAnchor(anchor);
      setChromeVisible(false);
      setPanel('none');
    } else {
      setScrollStartIdx(Math.max(0, anchor - 6));
      setScrollEndIdx(Math.min(paragraphs.length, anchor + SCROLL_CHUNK));
      setChromeVisible(true);
      window.setTimeout(() => {
        paraRefs.current[anchor]?.scrollIntoView({ behavior: 'auto', block: 'center' });
      }, 90);
    }
  };

  const handleDeleteBook = async (id: string) => {
    if (activeBook?.id === id) {
      stopReadingAloud();
      setActiveBook(null);
    }
    setBooks(prev => prev.filter(b => b.id !== id));
    await deleteNovelBook(id);
    showToast('已移除小说');
  };

  const handleSaveRename = async (book: NovelBook) => {
    const nextTitle = renameDraft.trim();
    if (!nextTitle) {
      setRenamingId(null);
      return;
    }
    await persistBook({ ...book, title: nextTitle });
    setRenamingId(null);
    showToast('已修改书名');
  };

  const handleAddBookmarkAt = async (idx: number, customLabel?: string) => {
    if (!activeBook) return;
    const clamped = Math.max(0, Math.min(Math.max(0, paragraphs.length - 1), idx));
    const snippet = (paragraphs[clamped] || '').slice(0, 36);
    const ch = getSectionBoundsForParagraph(clamped).title;
    const bm: NovelBookmark = {
      id: `bm_${Date.now()}`,
      paragraphIndex: clamped,
      label: customLabel?.trim() || (ch ? `${ch} · 第 ${clamped + 1} 段` : `第 ${clamped + 1} 段`),
      snippet,
      createdAt: Date.now(),
    };
    const nextBook: NovelBook = {
      ...activeBook,
      lastParagraphIndex: clamped,
      bookmarks: [bm, ...(activeBook.bookmarks || [])],
    };
    await persistBook(nextBook);
    setBookmarkLabel('');
    showToast('已在本处添加书签');
  };

  const handleDeleteBookmark = async (bmId: string) => {
    if (!activeBook) return;
    const nextBook: NovelBook = {
      ...activeBook,
      bookmarks: (activeBook.bookmarks || []).filter(b => b.id !== bmId),
    };
    await persistBook(nextBook);
  };

  const jumpToParagraph = async (idx: number) => {
    if (!activeBook) return;
    const clamped = Math.max(0, Math.min(Math.max(0, paragraphs.length - 1), idx));
    focusParagraph(clamped, false);
    await persistBook({ ...activeBook, lastParagraphIndex: clamped });
  };

  // ==================== 上下滑动：自动加载下一段/下一章 & 上滑补齐 ====================
  const handleScrollViewport = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 420 && scrollEndIdx < paragraphs.length) {
      setScrollEndIdx(prev => Math.min(paragraphs.length, prev + SCROLL_CHUNK));
    }
    if (el.scrollTop < 120 && scrollStartIdx > 0 && pendingPrependHeightRef.current === null) {
      pendingPrependHeightRef.current = el.scrollHeight;
      setScrollStartIdx(prev => Math.max(0, prev - Math.floor(SCROLL_CHUNK / 2)));
    }

    if (scrollSaveTimerRef.current) window.clearTimeout(scrollSaveTimerRef.current);
    scrollSaveTimerRef.current = window.setTimeout(() => {
      const containerRect = el.getBoundingClientRect();
      let firstVisible: number | null = null;
      for (let i = scrollStartIdx; i < scrollEndIdx; i++) {
        const node = paraRefs.current[i];
        if (!node) continue;
        const r = node.getBoundingClientRect();
        if (r.bottom > containerRect.top + 40) {
          firstVisible = i;
          break;
        }
      }
      if (firstVisible !== null && activeBookRef.current) {
        setCurrentAnchorIdx(firstVisible);
        setSelectedStartIdx(firstVisible);
        void persistBook({ ...activeBookRef.current, lastParagraphIndex: firstVisible });
      }
    }, 320);
  };

  // ==================== 番茄小说风格仿真折角翻页控制（2D 跟手 + 惯性收尾动画） ====================
  const cancelFoldAnimation = React.useCallback(() => {
    if (curlRafRef.current !== null) {
      cancelAnimationFrame(curlRafRef.current);
      curlRafRef.current = null;
    }
    foldAnimatingRef.current = false;
  }, []);

  const commitCurlPageTarget = React.useCallback(
    (dir: 'next' | 'prev') => {
      const book = activeBookRef.current;
      if (!book) return;
      const { next: latestNext, prev: latestPrev } = latestCurlMetaRef.current;
      if (dir === 'next' && latestNext) {
        const anchor = latestNext.page.firstAbsIdx;
        if (latestNext.isNextSection) {
          setCurlSectionStart(latestNext.sectionStart);
          setCurlPendingAnchor(anchor);
        } else {
          setCurlPageIdx(latestNext.targetPageIdx);
        }
        setCurrentAnchorIdx(anchor);
        setSelectedStartIdx(anchor);
        void persistBook({ ...book, lastParagraphIndex: anchor });
      } else if (dir === 'prev' && latestPrev) {
        const anchor = latestPrev.page.firstAbsIdx;
        if (latestPrev.isPrevSection) {
          setCurlSectionStart(latestPrev.sectionStart);
          setCurlPendingAnchor('last');
        } else {
          setCurlPageIdx(latestPrev.targetPageIdx);
        }
        setCurrentAnchorIdx(anchor);
        setSelectedStartIdx(anchor);
        void persistBook({ ...book, lastParagraphIndex: anchor });
      }
    },
    [persistBook]
  );

  const animateFoldTo = React.useCallback(
    (
      dir: 'next' | 'prev',
      cornerMode: 'top' | 'bottom' | 'mid',
      fromX: number,
      fromY: number,
      toX: number,
      toY: number,
      durationMs: number,
      onComplete?: () => void
    ) => {
      cancelFoldAnimation();
      foldAnimatingRef.current = true;
      const startTime = performance.now();

      const step = (now: number) => {
        const rawT = Math.min(1, Math.max(0, (now - startTime) / Math.max(80, durationMs)));
        // 缓出曲线：起步利落，落页干脆连贯无停顿
        const eased = 1 - Math.pow(1 - rawT, 2.4);
        const fx = fromX + (toX - fromX) * eased;
        const fy = fromY + (toY - fromY) * eased;
        setFoldState({ dir, fingerX: fx, fingerY: fy, cornerMode });
        if (rawT < 1) {
          curlRafRef.current = requestAnimationFrame(step);
        } else {
          curlRafRef.current = null;
          foldAnimatingRef.current = false;
          onComplete?.();
          setFoldState(null);
        }
      };

      curlRafRef.current = requestAnimationFrame(step);
    },
    [cancelFoldAnimation]
  );

  const turnCurlNext = () => {
    if (!activeBook || foldAnimatingRef.current) return;
    if (!nextCurlMeta) {
      showToast('已经是最后一页了');
      return;
    }
    const w = curlSize.w;
    const h = curlSize.h;
    // 终点让折痕完全扫过左侧 (0,0) 与 (0,h)，保证一次性翻彻底、无残留三角形无停顿
    animateFoldTo(
      'next',
      'bottom',
      w - 20,
      h - 28,
      -w * 1.45,
      h - 8,
      300,
      () => commitCurlPageTarget('next')
    );
  };

  const turnCurlPrev = () => {
    if (!activeBook || foldAnimatingRef.current) return;
    if (!prevCurlMeta) {
      showToast('已经是第一页了');
      return;
    }
    const w = curlSize.w;
    const h = curlSize.h;
    animateFoldTo(
      'prev',
      'mid',
      -w * 1.05,
      h * 0.52,
      w + 24,
      h * 0.52,
      280,
      () => commitCurlPageTarget('prev')
    );
  };

  const resolveCornerModeFromY = (relY: number, h: number): 'top' | 'bottom' | 'mid' => {
    if (relY < h * 0.34) return 'top';
    if (relY > h * 0.66) return 'bottom';
    return 'mid';
  };

  const startCurlDrag = (clientX: number, clientY: number) => {
    if (panel !== 'none' || longPressParaIdx !== null || foldAnimatingRef.current) {
      curlGestureRef.current = null;
      return;
    }
    const rect = curlBoxRef.current?.getBoundingClientRect();
    const localY = rect ? clientY - rect.top : curlSize.h * 0.5;
    curlGestureRef.current = {
      startX: clientX,
      startY: clientY,
      lastX: clientX,
      lastY: clientY,
      lastTime: performance.now(),
      vx: 0,
      cornerMode: resolveCornerModeFromY(localY, curlSize.h),
      mode: 'pending',
      dir: 'none',
      fingerX: curlSize.w,
      fingerY: localY,
    };
  };

  const moveCurlDrag = (clientX: number, clientY: number) => {
    const g = curlGestureRef.current;
    if (!g || g.mode === 'locked') return;
    if (longPressTriggeredRef.current) {
      g.mode = 'locked';
      setFoldState(null);
      return;
    }
    const dx = clientX - g.startX;
    const dy = clientY - g.startY;
    if (g.mode === 'pending') {
      if (Math.abs(dy) > 22 && Math.abs(dy) > Math.abs(dx) * 1.6) {
        g.mode = 'locked';
        return;
      }
      if (Math.abs(dx) < 6) return;
      clearLongPressTimer();
      g.mode = 'drag';
      g.dir = dx < 0 ? 'next' : 'prev';
    }

    const now = performance.now();
    const dt = Math.max(1, now - g.lastTime);
    g.vx = (clientX - g.lastX) / dt;
    g.lastX = clientX;
    g.lastY = clientY;
    g.lastTime = now;

    const rect = curlBoxRef.current?.getBoundingClientRect();
    const w = curlSize.w;
    const h = curlSize.h;
    const localX = rect ? clientX - rect.left : clientX;
    const localY = rect ? clientY - rect.top : clientY;
    const startLocalX = rect ? g.startX - rect.left : g.startX;

    if (g.dir === 'next') {
      if (!nextCurlMeta) {
        const clampedFx = Math.max(w - 52, w + dx * 0.2);
        g.fingerX = clampedFx;
        g.fingerY = localY;
        setFoldState({ dir: 'next', fingerX: clampedFx, fingerY: localY, cornerMode: g.cornerMode });
        return;
      }
      // 顺滑跟手：右缘紧贴指尖，中段起手也立刻响应
      const fx =
        startLocalX >= w * 0.72
          ? Math.max(-w * 1.35, Math.min(w - 2, localX))
          : Math.max(-w * 1.35, Math.min(w - 2, w + dx * 1.55));
      g.fingerX = fx;
      g.fingerY = Math.max(8, Math.min(h - 8, localY));
      setFoldState({ dir: 'next', fingerX: g.fingerX, fingerY: g.fingerY, cornerMode: g.cornerMode });
    } else if (g.dir === 'prev') {
      if (!prevCurlMeta) {
        setFoldState(null);
        return;
      }
      const progressX = Math.max(0, Math.min(w, dx * 1.35 + (startLocalX < w * 0.28 ? localX * 0.2 : 0)));
      const fx = progressX * 2 - w;
      const fy = g.cornerMode === 'mid' ? localY : g.cornerMode === 'top' ? Math.max(12, Math.min(h * 0.45, localY)) : Math.min(h - 12, Math.max(h * 0.55, localY));
      g.fingerX = fx;
      g.fingerY = fy;
      setFoldState({ dir: 'prev', fingerX: fx, fingerY: fy, cornerMode: g.cornerMode });
    }
  };

  const endCurlDrag = (clientX: number) => {
    const g = curlGestureRef.current;
    curlGestureRef.current = null;
    if (!g || g.mode !== 'drag') return;
    longPressTriggeredRef.current = true;
    window.setTimeout(() => {
      longPressTriggeredRef.current = false;
    }, 60);

    const dx = clientX - g.startX;
    const w = curlSize.w;
    const h = curlSize.h;
    const threshold = Math.max(32, w * 0.12);
    const restCornerY = g.cornerMode === 'top' ? 6 : g.cornerMode === 'bottom' ? h - 6 : g.fingerY;
    const finishY = g.cornerMode === 'top' ? 8 : g.cornerMode === 'bottom' ? h - 8 : g.fingerY;

    if (g.dir === 'next') {
      if (nextCurlMeta && (dx < -threshold || g.vx < -0.22)) {
        // 终点拉到 -1.45*w 并拉平 Y，确保一次性连贯翻过、无残留无停顿
        animateFoldTo(
          'next',
          g.cornerMode,
          g.fingerX,
          g.fingerY,
          -w * 1.45,
          finishY,
          240,
          () => commitCurlPageTarget('next')
        );
      } else {
        animateFoldTo('next', g.cornerMode, g.fingerX, g.fingerY, w - 2, restCornerY, 200);
      }
    } else if (g.dir === 'prev') {
      if (prevCurlMeta && (dx > threshold || g.vx > 0.22)) {
        animateFoldTo('prev', g.cornerMode, g.fingerX, g.fingerY, w + 24, finishY, 240, () =>
          commitCurlPageTarget('prev')
        );
      } else {
        animateFoldTo('prev', g.cornerMode, g.fingerX, g.fingerY, -w * 1.05, restCornerY, 200);
      }
    } else {
      setFoldState(null);
    }
  };

  // ==================== 长按段落检测 ====================
  const clearLongPressTimer = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
  };

  const startLongPress = (absIdx: number, clientX: number, clientY: number) => {
    clearLongPressTimer();
    longPressTriggeredRef.current = false;
    longPressOriginRef.current = { x: clientX, y: clientY };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressTriggeredRef.current = true;
      setLongPressParaIdx(absIdx);
      setSelectedStartIdx(absIdx);
      try {
        navigator.vibrate?.(18);
      } catch {
        // ignore
      }
    }, 420);
  };

  const moveLongPress = (clientX: number, clientY: number) => {
    const origin = longPressOriginRef.current;
    if (!origin) return;
    if (Math.hypot(clientX - origin.x, clientY - origin.y) > 10) {
      clearLongPressTimer();
    }
  };

  const paraLongPressHandlers = (absIdx: number) => ({
    onTouchStart: (e: React.TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      startLongPress(absIdx, t.clientX, t.clientY);
    },
    onTouchMove: (e: React.TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      moveLongPress(t.clientX, t.clientY);
    },
    onTouchEnd: () => {
      clearLongPressTimer();
    },
    onTouchCancel: () => {
      clearLongPressTimer();
    },
    onMouseDown: (e: React.MouseEvent) => {
      if (e.button !== 0) return;
      startLongPress(absIdx, e.clientX, e.clientY);
    },
    onMouseMove: (e: React.MouseEvent) => {
      moveLongPress(e.clientX, e.clientY);
    },
    onMouseUp: () => {
      clearLongPressTimer();
    },
    onMouseLeave: () => {
      clearLongPressTimer();
    },
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      clearLongPressTimer();
      longPressTriggeredRef.current = true;
      setLongPressParaIdx(absIdx);
      setSelectedStartIdx(absIdx);
    },
  });

  // 通过 bounding rect 命中段落（兼容子层 pointer-events-none，避免被 elementsFromPoint 跳过）
  const hitTestCurlParaIdx = (clientX: number, clientY: number): number | null => {
    const box = curlBoxRef.current;
    if (!box) return null;
    const nodes = box.querySelectorAll<HTMLElement>('[data-para-idx]');
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      const r = el.getBoundingClientRect();
      if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
        const idx = Number(el.dataset.paraIdx);
        if (Number.isFinite(idx)) return idx;
      }
    }
    return null;
  };

  // 仿真翻页区点击：偏左上一页 / 偏右下一页 / 偏中呼出上下边栏
  const handleCurlAreaClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    if (panel !== 'none') {
      setPanel('none');
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
    if (relX < 0.32) {
      turnCurlPrev();
    } else if (relX > 0.68) {
      turnCurlNext();
    } else {
      setChromeVisible(prev => !prev);
    }
  };

  // 冷启动恢复锁定书籍时，直接使用阅读器背景色，避免闪白屏
  if (!activeBook && loading && locked) {
    let hasLastBook = false;
    try {
      hasLastBook = Boolean(localStorage.getItem(LAST_BOOK_STORAGE_KEY));
    } catch {
      hasLastBook = false;
    }
    if (hasLastBook) {
      return (
        <div
          className="flex flex-col h-full w-full relative"
          style={{ backgroundColor: settings.bgColor || '#1f242d' }}
        />
      );
    }
  }

  // ==================== 书架视图 ====================
  if (!activeBook) {
    return (
      <div
        className="flex flex-col h-full bg-white/20 backdrop-blur-3xl text-slate-900 relative"
        style={{ WebkitBackdropFilter: 'blur(64px)', backdropFilter: 'blur(64px)' }}
      >
        <header className="px-3 py-3 border-b border-white/30 flex items-center justify-between shrink-0 bg-white/10">
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[38px] -ml-1 px-2 flex items-center gap-1 text-slate-700 hover:opacity-80 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
            <span className="text-sm font-medium">返回</span>
          </button>
          <div className="text-[15px] font-semibold flex items-center gap-1.5">
            <BookOpen className="w-4 h-4 text-amber-600" />
            <span>TXT 小说阅读器</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onToggleLock && (
              <button
                type="button"
                onClick={handleToggleLockClick}
                className={`min-w-[34px] min-h-[34px] rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
                  locked
                    ? 'bg-slate-900 text-white'
                    : 'bg-white/40 text-slate-700 hover:bg-white/60'
                }`}
                aria-label={locked ? '解锁阅读器' : '锁定阅读器'}
                title={locked ? '已锁定' : '锁定'}
              >
                {locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={importing}
              className="min-h-[34px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              {importing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              <span>导入TXT</span>
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,text/plain"
            onChange={handleImportFile}
            className="hidden"
          />
        </header>

        {toast && (
          <div className="mx-4 mt-2.5 px-3 py-2 rounded-xl bg-slate-900 text-white text-xs text-center shadow-md">
            {toast}
          </div>
        )}

        <div className="px-4 pt-2.5 pb-1 shrink-0">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-white/30 border border-white/40">
            <button
              type="button"
              onClick={() => setShelfTab('shelf')}
              className={`py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                shelfTab === 'shelf' ? 'bg-slate-900 text-white shadow-2xs' : 'text-slate-700 hover:bg-white/40'
              }`}
            >
              书架 ({books.length})
            </button>
            <button
              type="button"
              onClick={() => setShelfTab('discover')}
              className={`py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                shelfTab === 'discover' ? 'bg-slate-900 text-white shadow-2xs' : 'text-slate-700 hover:bg-white/40'
              }`}
            >
              找书 / 资源
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-transparent">
          {shelfTab === 'discover' ? (
            <div className="space-y-3">
              <div className="flex items-center gap-1.5">
                {[
                  { id: 'public' as const, label: '公版书库' },
                  { id: 'sites' as const, label: '热门榜单' },
                  { id: 'import' as const, label: '直链 / 粘贴' },
                ].map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDiscoverSubTab(tab.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-colors ${
                      discoverSubTab === tab.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-white/35 text-slate-700 border border-white/45 hover:bg-white/55'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {discoverSubTab === 'public' && (
                <div className="space-y-3">
                  <form
                    onSubmit={e => {
                      e.preventDefault();
                      void fetchDiscoverBooks(discoverQuery, discoverLang);
                    }}
                    className="flex items-center gap-2"
                  >
                    <div className="relative flex-1 min-w-0">
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={discoverQuery}
                        onChange={e => setDiscoverQuery(e.target.value)}
                        placeholder="搜索书名或作者"
                        className="w-full pl-8 pr-3 py-2 rounded-xl bg-white/45 border border-white/50 text-xs text-slate-900 placeholder:text-slate-500 outline-none focus:bg-white/70"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const nextLang = discoverLang === 'zh' ? 'all' : 'zh';
                        setDiscoverLang(nextLang);
                        void fetchDiscoverBooks(discoverQuery, nextLang);
                      }}
                      className="px-2.5 py-2 rounded-xl bg-white/40 border border-white/50 text-xs font-medium text-slate-800 cursor-pointer shrink-0"
                    >
                      {discoverLang === 'zh' ? '中文' : '全部'}
                    </button>
                    <button
                      type="submit"
                      disabled={discoverLoading}
                      className="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-medium cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      搜索
                    </button>
                  </form>

                  {discoverLoading ? (
                    <div className="py-12 flex justify-center text-slate-600">
                      <Loader2 className="w-5 h-5 animate-spin" />
                    </div>
                  ) : discoverError ? (
                    <div className="rounded-2xl bg-white/35 border border-white/45 p-4 text-center space-y-2">
                      <div className="text-xs text-rose-700">{discoverError}</div>
                      <button
                        type="button"
                        onClick={() => void fetchDiscoverBooks(discoverQuery, discoverLang)}
                        className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs cursor-pointer"
                      >
                        重试
                      </button>
                    </div>
                  ) : discoverBooks.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-600">暂无匹配书籍</div>
                  ) : (
                    <div className="space-y-2.5">
                      {discoverBooks.map(item => {
                        const isBusy = importingBookId === item.id;
                        return (
                          <div
                            key={item.id}
                            className="rounded-2xl bg-white/35 backdrop-blur-md border border-white/45 p-3 flex items-center justify-between gap-2.5"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-[13px] font-semibold text-slate-900 truncate">
                                {item.title}
                              </div>
                              <div className="text-[11px] text-slate-600 truncate mt-0.5">
                                {item.authors} · {item.downloads} 次下载
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleImportFromUrl(item.txtUrl, item.title, item.id)}
                              className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-medium flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
                            >
                              {isBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Download className="w-3.5 h-3.5" />
                              )}
                              <span>{isBusy ? '导入中' : '导入'}</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {discoverSubTab === 'sites' && (
                <div className="space-y-3">
                  <div className="rounded-2xl bg-white/35 border border-white/45 p-3 space-y-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={newSiteName}
                        onChange={e => setNewSiteName(e.target.value)}
                        placeholder="站点名称"
                        className="w-28 px-2.5 py-1.5 rounded-xl bg-white/55 border border-white/50 text-xs outline-none"
                      />
                      <input
                        type="text"
                        value={newSiteUrl}
                        onChange={e => setNewSiteUrl(e.target.value)}
                        placeholder="https://..."
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl bg-white/55 border border-white/50 text-xs outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleAddCustomSite}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-medium cursor-pointer shrink-0"
                      >
                        添加
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {[...customSites, ...BUILTIN_NOVEL_SITES].map(site => (
                      <div
                        key={site.id}
                        className="rounded-2xl bg-white/35 backdrop-blur-md border border-white/45 px-3.5 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-[13px] font-semibold text-slate-900 truncate">{site.name}</div>
                          <div className="text-[11px] text-slate-600 truncate">{site.url}</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {!site.builtin && (
                            <button
                              type="button"
                              onClick={() => handleDeleteCustomSite(site.id)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-white/40 cursor-pointer"
                              aria-label="删除书源"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <a
                            href={site.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={e => {
                              if (openExternalNovelSite(site.url)) {
                                e.preventDefault();
                              }
                            }}
                            className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-medium flex items-center gap-1 cursor-pointer"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>访问</span>
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {discoverSubTab === 'import' && (
                <div className="space-y-3">
                  <div className="rounded-2xl bg-white/35 backdrop-blur-md border border-white/45 p-3.5 space-y-2.5">
                    <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5" />
                      <span>TXT / 网页直链导入</span>
                    </div>
                    <input
                      type="text"
                      value={importUrlTitle}
                      onChange={e => setImportUrlTitle(e.target.value)}
                      placeholder="书名（可选）"
                      className="w-full px-3 py-2 rounded-xl bg-white/55 border border-white/50 text-xs outline-none"
                    />
                    <input
                      type="text"
                      value={importUrlInput}
                      onChange={e => setImportUrlInput(e.target.value)}
                      placeholder="粘贴 https://...txt 或文章链接"
                      className="w-full px-3 py-2 rounded-xl bg-white/55 border border-white/50 text-xs outline-none"
                    />
                    <button
                      type="button"
                      disabled={importingUrl || !importUrlInput.trim()}
                      onClick={() => void handleImportFromUrl(importUrlInput, importUrlTitle)}
                      className="w-full py-2 rounded-xl bg-slate-900 text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {importingUrl ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                      <span>{importingUrl ? '正在导入...' : '抓取并导入书架'}</span>
                    </button>
                  </div>

                  <div className="rounded-2xl bg-white/35 backdrop-blur-md border border-white/45 p-3.5 space-y-2.5">
                    <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5" />
                      <span>粘贴正文成书</span>
                    </div>
                    <input
                      type="text"
                      value={pasteTitle}
                      onChange={e => setPasteTitle(e.target.value)}
                      placeholder="书名（可选）"
                      className="w-full px-3 py-2 rounded-xl bg-white/55 border border-white/50 text-xs outline-none"
                    />
                    <textarea
                      value={pasteContent}
                      onChange={e => setPasteContent(e.target.value)}
                      placeholder="粘贴章节或整篇文本"
                      rows={6}
                      className="w-full px-3 py-2 rounded-xl bg-white/55 border border-white/50 text-xs outline-none resize-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSavePastedBook()}
                      disabled={pasteContent.trim().length < 10}
                      className="w-full py-2 rounded-xl bg-slate-900 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                    >
                      保存到书架
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : loading ? (
            <div className="py-20 flex justify-center text-slate-600">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
          ) : books.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <div className="w-14 h-14 rounded-3xl bg-white/40 text-amber-700 mx-auto flex items-center justify-center backdrop-blur-md">
                <BookOpen className="w-7 h-7" />
              </div>
              <div className="text-sm font-medium text-slate-800">书架暂无小说</div>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2 rounded-2xl bg-slate-900 text-white text-xs font-medium cursor-pointer"
                >
                  导入 TXT 文件
                </button>
                <button
                  type="button"
                  onClick={() => setShelfTab('discover')}
                  className="px-4 py-2 rounded-2xl bg-white/45 border border-white/55 text-slate-800 text-xs font-medium cursor-pointer"
                >
                  去书库找书
                </button>
              </div>
            </div>
          ) : (
            books.map(book => {
              const total = Math.max(1, book.totalParagraphs || 1);
              const pct = Math.min(100, Math.round(((book.lastParagraphIndex + 1) / total) * 100));
              const isRenaming = renamingId === book.id;
              return (
                <div
                  key={book.id}
                  className="rounded-2xl bg-white/35 backdrop-blur-md border border-white/45 p-3.5 shadow-2xs space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      {isRenaming ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={renameDraft}
                            onChange={e => setRenameDraft(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') void handleSaveRename(book);
                              if (e.key === 'Escape') setRenamingId(null);
                            }}
                            autoFocus
                            className="flex-1 min-w-0 px-2.5 py-1 text-xs rounded-lg border border-slate-300 outline-none focus:border-slate-500"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveRename(book)}
                            className="p-1.5 rounded-lg bg-slate-900 text-white cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingId(null)}
                            className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleOpenBook(book)}
                          className="text-left w-full cursor-pointer"
                        >
                          <div className="text-sm font-semibold text-slate-900 truncate">
                            {book.title}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                            已读 {pct}% · 书签 {(book.bookmarks || []).length} · {(book.fileSize / 1024).toFixed(1)} KB
                          </div>
                        </button>
                      )}
                    </div>
                    {!isRenaming && (
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(book.id);
                            setRenameDraft(book.title);
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                          aria-label="修改书名"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteBook(book.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          aria-label="删除小说"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full bg-amber-500 rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleOpenBook(book)}
                      className="px-3 py-1 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-medium cursor-pointer shrink-0"
                    >
                      继续阅读
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // ==================== 阅读器视图 ====================
  const dark = isDarkHex(settings.bgColor);
  const textColor = dark ? '#e2e8f0' : '#1f2937';
  const mutedColor = dark ? 'rgba(226,232,240,0.62)' : 'rgba(55,65,81,0.62)';
  const surfaceBg = dark ? 'rgba(15,23,42,0.92)' : 'rgba(255,255,255,0.94)';
  const borderColor = dark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.1)';
  const showBars = chromeVisible || panel !== 'none';

  const safeCurlPage = currentCurlMeta.page;
  const overallPct = Math.min(
    100,
    Math.round((((speakingIdx ?? currentAnchorIdx) + 1) / Math.max(1, paragraphs.length)) * 100)
  );
  const activeChapterTitle = getSectionBoundsForParagraph(
    turnMode === 'curl' ? safeCurlPage.firstAbsIdx : currentAnchorIdx
  ).title;

  const visibleScrollParagraphs = paragraphs.slice(scrollStartIdx, scrollEndIdx);

  const renderCurlSheet = (meta: { page: ReaderPage; title: string; pageNum: number; pageTotal: number }, sheetPct: number) => (
    <div
      className="w-full h-full flex flex-col overflow-hidden pointer-events-none"
      style={{ backgroundColor: settings.bgColor, color: textColor }}
    >
      <div
        className="px-5 pt-2.5 pb-1 flex items-center justify-between text-[10.5px] shrink-0"
        style={{ color: mutedColor }}
      >
        <span className="truncate max-w-[75%]">{meta.title || activeBook.title}</span>
        <span className="tabular-nums font-mono">{sheetPct}%</span>
      </div>
      <div className="flex-1 px-5 py-2 overflow-hidden flex flex-col justify-start">
        {meta.page.blocks.map((block, bi) => {
          const isSpeakingThis = speakingIdx === block.absIdx;
          const isBookmarked =
            !block.isContinuation &&
            (activeBook.bookmarks || []).some(b => b.paragraphIndex === block.absIdx);
          return (
            <p
              key={`${block.absIdx}_${bi}`}
              data-para-idx={block.absIdx}
              className={`rounded-lg px-1.5 -mx-1.5 ${
                block.isChapterTitle ? 'font-bold pb-1.5' : ''
              }`}
              style={{
                fontSize: `${block.isChapterTitle ? settings.fontSizePx + 3 : settings.fontSizePx}px`,
                lineHeight: block.isChapterTitle ? 1.5 : 1.72,
                marginTop:
                  bi === 0
                    ? 0
                    : block.isChapterTitle
                      ? '14px'
                      : `${Math.max(10, settings.fontSizePx * 0.72)}px`,
                backgroundColor: isSpeakingThis
                  ? dark
                    ? 'rgba(245,158,11,0.28)'
                    : 'rgba(251,191,36,0.28)'
                  : 'transparent',
              }}
            >
              {isBookmarked && (
                <Bookmark className="w-3.5 h-3.5 inline-block mr-1 -mt-0.5 text-amber-500 fill-amber-500" />
              )}
              {block.text}
            </p>
          );
        })}
      </div>
      <div
        className="px-5 pt-1 pb-2.5 flex items-center justify-between text-[10.5px] shrink-0"
        style={{ color: mutedColor }}
      >
        <span className="truncate">仿真翻页</span>
        <span className="tabular-nums font-mono">
          {Math.min(meta.pageNum, Math.max(1, meta.pageTotal))} / {Math.max(1, meta.pageTotal)}
        </span>
      </div>
    </div>
  );

  const paperBackColor = shadePaperBackColor(settings.bgColor, dark);
  const foldGeom =
    turnMode === 'curl' && foldState
      ? computeBookFoldGeometry(
          curlSize.w,
          curlSize.h,
          foldState.fingerX,
          foldState.fingerY,
          foldState.cornerMode
        )
      : null;

  const isFoldNext = Boolean(foldState && foldState.dir === 'next' && nextCurlMeta && foldGeom);
  const isFoldPrev = Boolean(foldState && foldState.dir === 'prev' && prevCurlMeta && foldGeom);
  const topFoldMeta = isFoldPrev ? prevCurlMeta! : currentCurlMeta;
  const underFoldMeta = isFoldNext ? nextCurlMeta! : currentCurlMeta;
  const topFoldPct = Math.min(
    100,
    Math.round(((topFoldMeta.page.firstAbsIdx + 1) / Math.max(1, paragraphs.length)) * 100)
  );
  const underFoldPct = Math.min(
    100,
    Math.round(((underFoldMeta.page.firstAbsIdx + 1) / Math.max(1, paragraphs.length)) * 100)
  );

  const longPressExistingBookmark =
    longPressParaIdx !== null
      ? (activeBook.bookmarks || []).find(b => b.paragraphIndex === longPressParaIdx) || null
      : null;

  return (
    <div
      className="flex flex-col h-full relative transition-colors overflow-hidden"
      style={{ backgroundColor: settings.bgColor, color: textColor }}
    >

      {/* ==================== 正文区域 ==================== */}
      {turnMode === 'scroll' ? (
        <div
          ref={scrollContainerRef}
          onScroll={handleScrollViewport}
          onClick={() => {
            if (longPressTriggeredRef.current) {
              longPressTriggeredRef.current = false;
              return;
            }
            if (panel !== 'none') {
              setPanel('none');
              return;
            }
            setChromeVisible(prev => !prev);
          }}
          className="flex-1 overflow-y-auto px-5 py-14 space-y-3.5 leading-[1.72] select-none"
        >
          {scrollStartIdx > 0 && (
            <div className="text-center text-[11px] py-1" style={{ color: mutedColor }}>
              上滑加载前文
            </div>
          )}

          {visibleScrollParagraphs.map((para, offset) => {
            const absIdx = scrollStartIdx + offset;
            const isSpeakingThis = speakingIdx === absIdx;
            const isChapterTitle = chapterTitleSet.has(absIdx);
            const isBookmarked = (activeBook.bookmarks || []).some(b => b.paragraphIndex === absIdx);

            return (
              <p
                key={absIdx}
                ref={el => {
                  paraRefs.current[absIdx] = el;
                }}
                {...paraLongPressHandlers(absIdx)}
                className={`rounded-xl px-2 py-1 -mx-2 transition-colors ${
                  isChapterTitle ? 'font-bold pt-4 pb-1' : ''
                }`}
                style={{
                  fontSize: `${isChapterTitle ? settings.fontSizePx + 3 : settings.fontSizePx}px`,
                  backgroundColor: isSpeakingThis
                    ? dark
                      ? 'rgba(245,158,11,0.28)'
                      : 'rgba(251,191,36,0.28)'
                    : 'transparent',
                }}
              >
                {isBookmarked && (
                  <Bookmark className="w-3.5 h-3.5 inline-block mr-1 -mt-0.5 text-amber-500 fill-amber-500" />
                )}
                {para}
              </p>
            );
          })}

          <div className="pt-4 pb-10 text-center text-[11px]" style={{ color: mutedColor }}>
            {scrollEndIdx < paragraphs.length ? '继续下滑自动加载下一章…' : '— 已至本书末尾 —'}
          </div>
        </div>
      ) : (
        <div
          ref={curlBoxRef}
          data-no-lib-swipe
          onClick={handleCurlAreaClick}
          onContextMenu={e => {
            e.preventDefault();
            const paraIdx = hitTestCurlParaIdx(e.clientX, e.clientY) ?? currentCurlMeta.page.firstAbsIdx;
            if (Number.isFinite(paraIdx)) {
              clearLongPressTimer();
              longPressTriggeredRef.current = true;
              setLongPressParaIdx(paraIdx);
              setSelectedStartIdx(paraIdx);
            }
          }}
          onPointerDown={e => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            if (panel !== 'none' || longPressParaIdx !== null) return;
            activePointerIdRef.current = e.pointerId;
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore capture errors on unsupported hosts
            }
            // 通过 bounding rect 命中段落，避免子层切换导致 touchstart 节点被卸载丢失 touchend
            const pIdx = hitTestCurlParaIdx(e.clientX, e.clientY);
            if (pIdx !== null) {
              startLongPress(pIdx, e.clientX, e.clientY);
            }
            startCurlDrag(e.clientX, e.clientY);
          }}
          onPointerMove={e => {
            if (activePointerIdRef.current !== e.pointerId) return;
            moveLongPress(e.clientX, e.clientY);
            moveCurlDrag(e.clientX, e.clientY);
          }}
          onPointerUp={e => {
            if (activePointerIdRef.current !== e.pointerId) return;
            activePointerIdRef.current = null;
            clearLongPressTimer();
            try {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            } catch {
              // ignore
            }
            endCurlDrag(e.clientX);
          }}
          onPointerCancel={e => {
            if (activePointerIdRef.current !== e.pointerId) return;
            activePointerIdRef.current = null;
            clearLongPressTimer();
            const g = curlGestureRef.current;
            curlGestureRef.current = null;
            if (g && g.mode === 'drag') {
              const w = curlSize.w;
              const h = curlSize.h;
              const dx = e.clientX - g.startX;
              const threshold = Math.max(32, w * 0.12);
              const finishY = g.cornerMode === 'top' ? 8 : g.cornerMode === 'bottom' ? h - 8 : g.fingerY;
              const restCornerY = g.cornerMode === 'top' ? 6 : g.cornerMode === 'bottom' ? h - 6 : g.fingerY;
              if (g.dir === 'next' && nextCurlMeta && (dx < -threshold || g.vx < -0.22)) {
                animateFoldTo('next', g.cornerMode, g.fingerX, g.fingerY, -w * 1.45, finishY, 220, () =>
                  commitCurlPageTarget('next')
                );
              } else if (g.dir === 'prev' && prevCurlMeta && (dx > threshold || g.vx > 0.22)) {
                animateFoldTo('prev', g.cornerMode, g.fingerX, g.fingerY, w + 24, finishY, 220, () =>
                  commitCurlPageTarget('prev')
                );
              } else if (g.dir === 'next') {
                animateFoldTo('next', g.cornerMode, g.fingerX, g.fingerY, w - 2, restCornerY, 180);
              } else {
                animateFoldTo('prev', g.cornerMode, g.fingerX, g.fingerY, -w * 1.05, restCornerY, 180);
              }
            } else {
              setFoldState(null);
            }
          }}
          onLostPointerCapture={() => {
            if (activePointerIdRef.current !== null) {
              activePointerIdRef.current = null;
              clearLongPressTimer();
              if (curlGestureRef.current?.mode === 'drag') {
                const g = curlGestureRef.current;
                curlGestureRef.current = null;
                const w = curlSize.w;
                const h = curlSize.h;
                const finishY = g.cornerMode === 'top' ? 8 : g.cornerMode === 'bottom' ? h - 8 : g.fingerY;
                const restCornerY = g.cornerMode === 'top' ? 6 : g.cornerMode === 'bottom' ? h - 6 : g.fingerY;
                if (g.dir === 'next' && nextCurlMeta && g.fingerX < w * 0.65) {
                  animateFoldTo('next', g.cornerMode, g.fingerX, g.fingerY, -w * 1.45, finishY, 200, () =>
                    commitCurlPageTarget('next')
                  );
                } else if (g.dir === 'prev' && prevCurlMeta && g.fingerX > -w * 0.3) {
                  animateFoldTo('prev', g.cornerMode, g.fingerX, g.fingerY, w + 24, finishY, 200, () =>
                    commitCurlPageTarget('prev')
                  );
                } else {
                  animateFoldTo(
                    g.dir === 'prev' ? 'prev' : 'next',
                    g.cornerMode,
                    g.fingerX,
                    g.fingerY,
                    g.dir === 'prev' ? -w * 1.05 : w - 2,
                    restCornerY,
                    180
                  );
                }
              } else {
                curlGestureRef.current = null;
                setFoldState(null);
              }
            }
          }}
          className="flex-1 relative overflow-hidden select-none touch-none"
        >
          {/* 静止状态：直接渲染当前页 */}
          {!((isFoldNext || isFoldPrev) && foldGeom) ? (
            <div className="absolute inset-0 z-0 pointer-events-none">
              {renderCurlSheet(currentCurlMeta, overallPct)}
            </div>
          ) : (
            <>
              {/* 层 0：被折角掀开后露出的底层页面 */}
              <div className="absolute inset-0 z-0 pointer-events-none">
                {renderCurlSheet(underFoldMeta, underFoldPct)}
              </div>

              {/* 层 1：折角投射在底层页面上的渐变阴影 */}
              <svg
                className="absolute inset-0 w-full h-full z-10 pointer-events-none"
                viewBox={`0 0 ${curlSize.w} ${curlSize.h}`}
                preserveAspectRatio="none"
              >
                <defs>
                  <linearGradient
                    id="wmFoldUnderShadow"
                    gradientUnits="userSpaceOnUse"
                    x1={foldGeom.midX}
                    y1={foldGeom.midY}
                    x2={foldGeom.underShadowEnd.x}
                    y2={foldGeom.underShadowEnd.y}
                  >
                    <stop offset="0%" stopColor="rgba(0,0,0,0.42)" />
                    <stop offset="38%" stopColor="rgba(0,0,0,0.18)" />
                    <stop offset="100%" stopColor="rgba(0,0,0,0)" />
                  </linearGradient>
                </defs>
                <polygon
                  points={polygonToSvgPoints(foldGeom.peeledPoly)}
                  fill="url(#wmFoldUnderShadow)"
                />
              </svg>

              {/* 层 2：尚未掀开的前景书页（按折痕精确裁剪） */}
              <div
                className="absolute inset-0 z-20 pointer-events-none"
                style={{
                  clipPath: polygonToCssClipPath(foldGeom.frontPoly, curlSize.w, curlSize.h),
                  WebkitClipPath: polygonToCssClipPath(foldGeom.frontPoly, curlSize.w, curlSize.h),
                }}
              >
                {renderCurlSheet(topFoldMeta, topFoldPct)}
              </div>

              {/* 层 3：翘起翻折的纸张背面（移除全屏 drop-shadow filter，改用纯矢量渐变阴影，杜绝安卓 WebView 卡顿停顿） */}
              <div className="absolute inset-0 z-30 pointer-events-none">
                <div
                  className="absolute inset-0 overflow-hidden"
                  style={{
                    backgroundColor: paperBackColor,
                    clipPath: polygonToCssClipPath(foldGeom.backPoly, curlSize.w, curlSize.h),
                    WebkitClipPath: polygonToCssClipPath(foldGeom.backPoly, curlSize.w, curlSize.h),
                  }}
                >
                  {/* 真实书纸背面微透出的镜像文字 */}
                  <div
                    className="w-full h-full pointer-events-none"
                    style={{
                      transformOrigin: '0 0',
                      transform: foldGeom.reflectMatrixCss,
                      opacity: dark ? 0.16 : 0.22,
                    }}
                  >
                    {renderCurlSheet(topFoldMeta, topFoldPct)}
                  </div>
                </div>

                {/* 纸背弧面高光与折痕立体阴影 */}
                <svg
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  viewBox={`0 0 ${curlSize.w} ${curlSize.h}`}
                  preserveAspectRatio="none"
                >
                  <defs>
                    <linearGradient
                      id="wmFoldBackSheen"
                      gradientUnits="userSpaceOnUse"
                      x1={foldGeom.midX}
                      y1={foldGeom.midY}
                      x2={foldGeom.backShadeEnd.x}
                      y2={foldGeom.backShadeEnd.y}
                    >
                      <stop offset="0%" stopColor={dark ? 'rgba(0,0,0,0.34)' : 'rgba(0,0,0,0.16)'} />
                      <stop offset="28%" stopColor={dark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.48)'} />
                      <stop offset="68%" stopColor={dark ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.08)'} />
                      <stop offset="100%" stopColor={dark ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0.12)'} />
                    </linearGradient>
                  </defs>
                  <polygon
                    points={polygonToSvgPoints(foldGeom.backPoly)}
                    fill="url(#wmFoldBackSheen)"
                    stroke={dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)'}
                    strokeWidth="1"
                  />
                  <line
                    x1={foldGeom.creaseStart.x}
                    y1={foldGeom.creaseStart.y}
                    x2={foldGeom.creaseEnd.x}
                    y2={foldGeom.creaseEnd.y}
                    stroke={dark ? 'rgba(0,0,0,0.35)' : 'rgba(0,0,0,0.12)'}
                    strokeWidth="1.2"
                  />
                </svg>
              </div>
            </>
          )}
        </div>
      )}

      {/* 顶部栏（可隐藏/呼出） */}
      <header
        className={`absolute top-0 inset-x-0 z-20 px-3 py-2.5 flex items-center justify-between gap-2 backdrop-blur-md transition-transform duration-200 ${
          showBars ? 'translate-y-0' : '-translate-y-full pointer-events-none'
        }`}
        style={{ backgroundColor: surfaceBg, borderBottom: `1px solid ${borderColor}` }}
      >
        <button
          type="button"
          onClick={e => {
            e.stopPropagation();
            stopReadingAloud();
            setPanel('none');
            try {
              localStorage.removeItem(LAST_BOOK_STORAGE_KEY);
            } catch {
              // ignore storage errors
            }
            setActiveBook(null);
          }}
          className="px-1.5 py-1 flex items-center gap-0.5 cursor-pointer shrink-0"
          style={{ color: textColor }}
        >
          <ChevronLeft className="w-5 h-5" />
          <span className="text-xs font-medium">书架</span>
        </button>

        <div className="text-xs font-semibold truncate flex-1 text-center">
          {activeBook.title}
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {onToggleLock && (
            <button
              type="button"
              onClick={handleToggleLockClick}
              className={`p-2 rounded-xl cursor-pointer shrink-0 transition-colors ${
                locked ? 'bg-slate-900 text-white' : 'hover:bg-black/5'
              }`}
              aria-label={locked ? '解锁阅读器' : '锁定阅读器'}
              title={locked ? '已锁定' : '锁定'}
            >
              {locked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              void handleAddBookmarkAt(speakingIdx ?? currentAnchorIdx ?? selectedStartIdx);
            }}
            className="p-2 rounded-xl hover:bg-black/5 cursor-pointer shrink-0"
            aria-label="添加书签"
          >
            <BookmarkPlus className="w-4 h-4" />
          </button>
        </div>
      </header>

      {toast && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-full bg-slate-900/90 text-white text-xs shadow-lg pointer-events-none whitespace-nowrap">
          {toast}
        </div>
      )}

      {/* 目录 / 书签 / 外观 / 听书 遮罩与面板（点击非目录区域可退出） */}
      {panel !== 'none' && (
        <div
          onClick={() => setPanel('none')}
          className="absolute inset-0 z-30 flex flex-col justify-end bg-black/25"
        >
          <div
            onClick={e => e.stopPropagation()}
            className={`mb-[54px] max-h-[60%] flex flex-col backdrop-blur-xl rounded-t-2xl shadow-2xl overflow-hidden ${
              panel === 'toc' ? 'px-4 pt-3 pb-2' : 'px-4 py-3 overflow-y-auto space-y-3'
            }`}
            style={{ backgroundColor: surfaceBg, borderTop: `1px solid ${borderColor}` }}
          >
            <div className={`flex items-center justify-between shrink-0 ${panel === 'toc' ? 'pb-2' : ''}`}>
              <span className="text-xs font-bold">
                {panel === 'toc'
                  ? `目录 (${chapters.length})`
                  : panel === 'bookmarks'
                    ? `书签 (${(activeBook.bookmarks || []).length})`
                    : panel === 'style'
                      ? '阅读设置'
                      : '听书设置'}
              </span>
              <button
                type="button"
                onClick={() => setPanel('none')}
                className="p-1 rounded-lg hover:bg-black/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {panel === 'toc' && (
              <div className="relative flex flex-1 min-h-0 overflow-hidden">
                {chapters.length === 0 ? (
                  <div className="flex-1 text-xs py-6 text-center" style={{ color: mutedColor }}>
                    未识别到章节标题
                  </div>
                ) : (
                  <>
                    {/* 章节列表（右侧预留宽拖动轨空间，自带隐藏细滚动条） */}
                    <div
                      ref={tocListRef}
                      onScroll={syncTocThumb}
                      className="flex-1 min-w-0 overflow-y-auto pr-1 space-y-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                    >
                      {chapters.map((ch, idx) => {
                        const isCurrent = idx === activeChapterPos;
                        return (
                          <button
                            key={`${ch.index}_${idx}`}
                            ref={isCurrent ? activeTocItemRef : undefined}
                            type="button"
                            onClick={() => {
                              void jumpToParagraph(ch.index);
                              setPanel('none');
                            }}
                            className={`w-full text-left px-3 py-2.5 rounded-xl text-xs truncate cursor-pointer flex items-center justify-between ${
                              isCurrent ? 'font-semibold text-amber-600 bg-amber-500/12' : 'hover:bg-black/5'
                            }`}
                          >
                            <span className="truncate">{ch.title}</span>
                            <span className="text-[10px] font-mono shrink-0 ml-2" style={{ color: mutedColor }}>
                              #{ch.index + 1}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* 加宽可拖动进度条（36px 触摸热区，手指轻松按住拖动直达任意章） */}
                    {tocThumbMetrics.heightPct < 99.5 && (
                      <div
                        ref={tocTrackRef}
                        onPointerDown={e => {
                          e.stopPropagation();
                          tocScrubPointerRef.current = e.pointerId;
                          try {
                            e.currentTarget.setPointerCapture(e.pointerId);
                          } catch {
                            // ignore
                          }
                          scrubTocToClientY(e.clientY);
                        }}
                        onPointerMove={e => {
                          if (tocScrubPointerRef.current !== e.pointerId) return;
                          e.stopPropagation();
                          scrubTocToClientY(e.clientY);
                        }}
                        onPointerUp={e => {
                          if (tocScrubPointerRef.current !== e.pointerId) return;
                          tocScrubPointerRef.current = null;
                          try {
                            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                              e.currentTarget.releasePointerCapture(e.pointerId);
                            }
                          } catch {
                            // ignore
                          }
                          setTocScrubLabel(null);
                        }}
                        onPointerCancel={() => {
                          tocScrubPointerRef.current = null;
                          setTocScrubLabel(null);
                        }}
                        onLostPointerCapture={() => {
                          tocScrubPointerRef.current = null;
                          setTocScrubLabel(null);
                        }}
                        className="relative w-9 -mr-2.5 shrink-0 touch-none select-none flex justify-center cursor-pointer"
                        aria-label="拖动快速定位目录"
                      >
                        {/* 轨道底线 */}
                        <div
                          className="w-2.5 h-full rounded-full"
                          style={{
                            backgroundColor: dark ? 'rgba(255,255,255,0.10)' : 'rgba(15,23,42,0.08)',
                          }}
                        />
                        {/* 可拖动滑块 */}
                        <div
                          className="absolute left-1/2 -translate-x-1/2 w-3.5 rounded-full shadow-sm transition-colors"
                          style={{
                            top: `${tocThumbMetrics.topPct}%`,
                            height: `${Math.max(12, tocThumbMetrics.heightPct)}%`,
                            minHeight: '36px',
                            backgroundColor: tocScrubLabel
                              ? '#d97706'
                              : dark
                                ? 'rgba(226,232,240,0.58)'
                                : 'rgba(71,85,105,0.45)',
                          }}
                        />
                      </div>
                    )}

                    {/* 拖动时浮现当前滑到的章节名 */}
                    {tocScrubLabel && (
                      <div className="pointer-events-none absolute right-10 top-1/2 -translate-y-1/2 max-w-[70%] px-3 py-1.5 rounded-xl bg-slate-900/90 text-white text-[11px] font-medium shadow-lg truncate">
                        {tocScrubLabel}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {panel === 'bookmarks' && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={bookmarkLabel}
                    onChange={e => setBookmarkLabel(e.target.value)}
                    placeholder={`书签备注（第 ${(speakingIdx ?? currentAnchorIdx) + 1} 段）`}
                    className="flex-1 min-w-0 px-3 py-1.5 rounded-xl border text-xs bg-white/85 text-slate-800 outline-none"
                    style={{ borderColor }}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void handleAddBookmarkAt(
                        speakingIdx ?? currentAnchorIdx ?? selectedStartIdx,
                        bookmarkLabel
                      )
                    }
                    className="px-3 py-1.5 rounded-xl bg-amber-500 text-white text-xs font-medium cursor-pointer shrink-0"
                  >
                    添加
                  </button>
                </div>
                {(activeBook.bookmarks || []).length === 0 ? (
                  <div className="text-xs py-4 text-center" style={{ color: mutedColor }}>
                    长按正文段落可快速添加书签
                  </div>
                ) : (
                  (activeBook.bookmarks || []).map(bm => (
                    <div
                      key={bm.id}
                      className="px-3 py-2 rounded-xl border flex items-center justify-between gap-2"
                      style={{ borderColor }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          void jumpToParagraph(bm.paragraphIndex);
                          setPanel('none');
                        }}
                        className="text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <div className="text-xs font-semibold truncate">{bm.label}</div>
                        <div className="text-[10.5px] truncate mt-0.5" style={{ color: mutedColor }}>
                          {bm.snippet}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteBookmark(bm.id)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}

            {panel === 'style' && (
              <div className="space-y-3.5">
                {/* 翻页方式选择 */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium" style={{ color: mutedColor }}>
                    翻页方式
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleSwitchTurnMode('scroll')}
                      className={`py-2 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        turnMode === 'scroll'
                          ? 'bg-amber-500 text-white border-amber-500'
                          : 'hover:bg-black/5'
                      }`}
                      style={turnMode === 'scroll' ? undefined : { borderColor }}
                    >
                      <ScrollText className="w-3.5 h-3.5" />
                      <span>上下滑动</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSwitchTurnMode('curl')}
                      className={`py-2 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        turnMode === 'curl'
                          ? 'bg-amber-500 text-white border-amber-500'
                          : 'hover:bg-black/5'
                      }`}
                      style={turnMode === 'curl' ? undefined : { borderColor }}
                    >
                      <BookOpenText className="w-3.5 h-3.5" />
                      <span>仿真翻页</span>
                    </button>
                  </div>
                </div>

                {/* 背景配色 */}
                <div className="flex flex-wrap items-center gap-2">
                  {BG_PRESETS.map(p => (
                    <button
                      key={p.value}
                      type="button"
                      onClick={() => updateSettings({ bgColor: p.value })}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-medium border cursor-pointer ${
                        settings.bgColor.toLowerCase() === p.value.toLowerCase()
                          ? 'ring-2 ring-amber-500 border-amber-500'
                          : ''
                      }`}
                      style={{
                        backgroundColor: p.value,
                        color: isDarkHex(p.value) ? '#f1f5f9' : '#1f2937',
                        borderColor,
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                  <label className="px-2.5 py-1 rounded-xl border text-[11px] flex items-center gap-1.5 cursor-pointer" style={{ borderColor }}>
                    <span>自定义</span>
                    <input
                      type="color"
                      value={settings.bgColor}
                      onChange={e => updateSettings({ bgColor: e.target.value })}
                      className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent"
                    />
                  </label>
                </div>

                {/* 字号 */}
                <div className="flex items-center justify-between">
                  <span className="text-xs">字号</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => updateSettings({ fontSizePx: Math.max(12, settings.fontSizePx - 1) })}
                      className="p-1.5 rounded-lg border cursor-pointer"
                      style={{ borderColor }}
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-xs font-mono tabular-nums w-10 text-center">
                      {settings.fontSizePx}px
                    </span>
                    <button
                      type="button"
                      onClick={() => updateSettings({ fontSizePx: Math.min(28, settings.fontSizePx + 1) })}
                      className="p-1.5 rounded-lg border cursor-pointer"
                      style={{ borderColor }}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {panel === 'tts' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  {(['edge', 'minimax'] as const).map(p => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => updateSettings({ ttsProvider: p })}
                      className={`py-2 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                        settings.ttsProvider === p
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white/70 text-slate-700'
                      }`}
                      style={settings.ttsProvider === p ? undefined : { borderColor }}
                    >
                      {p === 'edge' ? 'TTS 语音' : 'MiniMax 语音'}
                    </button>
                  ))}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span>音色</span>
                    <button
                      type="button"
                      onClick={() => void loadVoices(settings.ttsProvider)}
                      disabled={loadingVoices}
                      className="flex items-center gap-1 text-amber-600 cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${loadingVoices ? 'animate-spin' : ''}`} />
                      <span>刷新</span>
                    </button>
                  </div>

                  {settings.ttsProvider === 'edge' ? (
                    <select
                      value={settings.edgeVoice}
                      onChange={e => updateSettings({ edgeVoice: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border bg-white text-slate-800 text-xs outline-none"
                      style={{ borderColor }}
                    >
                      {edgeVoices.length === 0 && (
                        <option value={settings.edgeVoice}>{settings.edgeVoice}</option>
                      )}
                      {edgeVoices.map(v => (
                        <option key={v.ShortName} value={v.ShortName}>
                          {v.FriendlyName || v.ShortName}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="space-y-1.5">
                      <select
                        value={settings.minimaxVoiceId}
                        onChange={e => updateSettings({ minimaxVoiceId: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border bg-white text-slate-800 text-xs outline-none"
                        style={{ borderColor }}
                      >
                        {minimaxVoices.length === 0 && (
                          <option value={settings.minimaxVoiceId}>{settings.minimaxVoiceId}</option>
                        )}
                        {minimaxVoices.map(v => (
                          <option key={v.voice_id} value={v.voice_id}>
                            {v.voice_name || v.voice_id}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={settings.minimaxCustomVoiceId || ''}
                        onChange={e => updateSettings({ minimaxCustomVoiceId: e.target.value })}
                        placeholder="可选：自定义 MiniMax Voice ID"
                        className="w-full px-3 py-1.5 rounded-xl border bg-white text-slate-800 text-xs font-mono outline-none"
                        style={{ borderColor }}
                      />
                    </div>
                  )}
                </div>

                {/* 倍速选择 */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span>倍速</span>
                    <span className="font-mono font-semibold text-amber-600">
                      {(settings.ttsRate ?? 1.0).toFixed(2).replace(/\.00$/, '.0')}x
                    </span>
                  </div>
                  <div className="grid grid-cols-6 gap-1">
                    {TTS_RATE_OPTIONS.map(rate => {
                      const active = Math.abs((settings.ttsRate ?? 1.0) - rate) < 0.01;
                      return (
                        <button
                          key={rate}
                          type="button"
                          onClick={() => {
                            updateSettings({ ttsRate: rate });
                            if (isSpeaking) {
                              const base = currentUtteranceBaseRateRef.current || 1.0;
                              sounds.setSpeechPlaybackRate(rate / base);
                            }
                          }}
                          className={`py-1.5 rounded-lg text-[10.5px] font-mono font-semibold border cursor-pointer transition-colors ${
                            active
                              ? 'bg-amber-500 text-white border-amber-500'
                              : 'hover:bg-black/5'
                          }`}
                          style={active ? undefined : { borderColor }}
                        >
                          {rate}x
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => speakParagraphAt((speakingIdx ?? selectedStartIdx) - 1)}
                    className="p-2.5 rounded-xl border cursor-pointer"
                    style={{ borderColor }}
                    aria-label="上一段"
                  >
                    <SkipBack className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (isSpeaking) {
                        stopReadingAloud();
                      } else {
                        speakParagraphAt(selectedStartIdx);
                      }
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {isSpeaking ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    <span>{isSpeaking ? `暂停（第 ${(speakingIdx ?? 0) + 1} 段）` : `从第 ${selectedStartIdx + 1} 段开始听书`}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => speakParagraphAt((speakingIdx ?? selectedStartIdx) + 1)}
                    className="p-2.5 rounded-xl border cursor-pointer"
                    style={{ borderColor }}
                    aria-label="下一段"
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>
                  {isSpeaking && (
                    <button
                      type="button"
                      onClick={stopReadingAloud}
                      className="p-2.5 rounded-xl bg-rose-500/15 text-rose-600 cursor-pointer"
                      aria-label="停止听书"
                    >
                      <Square className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 底部工具栏（可隐藏/呼出） */}
      <footer
        className={`absolute bottom-0 inset-x-0 z-40 px-2 py-2 flex items-center justify-around backdrop-blur-md transition-transform duration-200 ${
          showBars ? 'translate-y-0' : 'translate-y-full pointer-events-none'
        }`}
        style={{ backgroundColor: surfaceBg, borderTop: `1px solid ${borderColor}` }}
      >
        {([
          { id: 'toc', label: '目录', icon: List },
          { id: 'bookmarks', label: '书签', icon: Bookmark },
          { id: 'style', label: '设置', icon: Palette },
          { id: 'tts', label: isSpeaking ? '听书中' : '听书', icon: Headphones },
        ] as const).map(item => {
          const Icon = item.icon;
          const active = panel === item.id || (item.id === 'tts' && isSpeaking);
          return (
            <button
              key={item.id}
              type="button"
              onClick={e => {
                e.stopPropagation();
                setPanel(prev => (prev === item.id ? 'none' : item.id));
              }}
              className={`px-3 py-1 rounded-xl flex flex-col items-center gap-0.5 text-[10.5px] font-medium cursor-pointer transition-colors ${
                active ? 'text-amber-600' : ''
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </footer>

      {/* 长按段落操作菜单：添加/取消书签 / 从当前段落听书 */}
      {longPressParaIdx !== null && (
        <div
          onClick={() => setLongPressParaIdx(null)}
          className="absolute inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-6"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-[280px] rounded-2xl shadow-2xl overflow-hidden border"
            style={{ backgroundColor: surfaceBg, borderColor }}
          >
            <div
              className="px-4 py-3 text-xs leading-relaxed line-clamp-2 border-b"
              style={{ borderColor, color: mutedColor }}
            >
              {paragraphs[longPressParaIdx] || ''}
            </div>
            {longPressExistingBookmark ? (
              <button
                type="button"
                onClick={() => {
                  const bmId = longPressExistingBookmark.id;
                  setLongPressParaIdx(null);
                  void handleDeleteBookmark(bmId);
                  showToast('已取消书签');
                }}
                className="w-full px-4 py-3 text-sm font-medium flex items-center justify-center gap-2 text-rose-500 hover:bg-black/5 cursor-pointer border-b"
                style={{ borderColor }}
              >
                <BookmarkMinus className="w-4 h-4" />
                <span>取消此处书签</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const idx = longPressParaIdx;
                  setLongPressParaIdx(null);
                  void handleAddBookmarkAt(idx);
                }}
                className="w-full px-4 py-3 text-sm font-medium flex items-center justify-center gap-2 hover:bg-black/5 cursor-pointer border-b"
                style={{ borderColor }}
              >
                <BookmarkPlus className="w-4 h-4 text-amber-500" />
                <span>在本处添加书签</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const idx = longPressParaIdx;
                setLongPressParaIdx(null);
                speakParagraphAt(idx);
              }}
              className="w-full px-4 py-3 text-sm font-medium flex items-center justify-center gap-2 hover:bg-black/5 cursor-pointer border-b"
              style={{ borderColor }}
            >
              <Headphones className="w-4 h-4 text-amber-500" />
              <span>从当前段落听书</span>
            </button>
            <button
              type="button"
              onClick={() => setLongPressParaIdx(null)}
              className="w-full px-4 py-2.5 text-xs hover:bg-black/5 cursor-pointer"
              style={{ color: mutedColor }}
            >
              取消
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
