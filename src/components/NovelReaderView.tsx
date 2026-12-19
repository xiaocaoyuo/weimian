import React from 'react';
import { ApiConfig, NovelBook, NovelBookmark, NovelReaderSettings } from '../types';
import {
  ChevronLeft, BookOpen, Upload, Trash2, Bookmark, BookmarkPlus, BookmarkMinus,
  Play, Pause, Square, SkipBack, SkipForward, Palette, Headphones,
  List, X, Pencil, Check, Loader2, RefreshCw, Plus, Minus,
  ScrollText, BookOpenText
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

interface Props {
  apiConfig: ApiConfig;
  onClose: () => void;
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

export const NovelReaderView: React.FC<Props> = ({ apiConfig, onClose }) => {
  const [books, setBooks] = React.useState<NovelBook[]>([]);
  const [activeBook, setActiveBook] = React.useState<NovelBook | null>(null);
  const [settings, setSettings] = React.useState<NovelReaderSettings>(() => loadNovelReaderSettings());
  const [importing, setImporting] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [toast, setToast] = React.useState<string | null>(null);

  const [renamingId, setRenamingId] = React.useState<string | null>(null);
  const [renameDraft, setRenameDraft] = React.useState('');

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

  // 左右仿真翻页模式（真实跟手拖拽翻书动画）
  const [curlSectionStart, setCurlSectionStart] = React.useState(0);
  const [curlPageIdx, setCurlPageIdx] = React.useState(0);
  const [curlPendingAnchor, setCurlPendingAnchor] = React.useState<number | 'last' | null>(null);
  const [curlSize, setCurlSize] = React.useState({ w: 360, h: 600 });
  const [curlDragX, setCurlDragX] = React.useState(0);
  const [curlDragging, setCurlDragging] = React.useState(false);
  const [curlSettling, setCurlSettling] = React.useState<'none' | 'next' | 'prev' | 'cancel'>('none');
  const [curlDragDir, setCurlDragDir] = React.useState<'none' | 'next' | 'prev'>('none');
  const curlBoxRef = React.useRef<HTMLDivElement | null>(null);
  const curlSettleTimerRef = React.useRef<number | null>(null);
  const curlGestureRef = React.useRef<{
    startX: number;
    startY: number;
    lastX: number;
    lastTime: number;
    vx: number;
    mode: 'pending' | 'drag' | 'locked';
    dir: 'none' | 'next' | 'prev';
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

  useBackHandler(longPressParaIdx !== null, () => {
    setLongPressParaIdx(null);
  }, 98);
  useBackHandler(Boolean(activeBook) && panel !== 'none', () => {
    setPanel('none');
  }, 96);
  useBackHandler(Boolean(activeBook), () => {
    stopReadingAloud();
    setPanel('none');
    setLongPressParaIdx(null);
    setActiveBook(null);
  }, 94);
  useBackHandler(!activeBook, () => {
    onClose();
  }, 92);

  React.useEffect(() => {
    let alive = true;
    loadNovelBooks()
      .then(list => {
        if (alive) setBooks(list);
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
      if (curlSettleTimerRef.current) window.clearTimeout(curlSettleTimerRef.current);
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

  const handleOpenBook = (book: NovelBook) => {
    stopReadingAloud();
    setActiveBook(book);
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

  // ==================== 左右仿真翻页控制（真实跟手拖拽翻书 + 动画收尾） ====================
  const resetCurlDragImmediate = React.useCallback(() => {
    if (curlSettleTimerRef.current) {
      window.clearTimeout(curlSettleTimerRef.current);
      curlSettleTimerRef.current = null;
    }
    setCurlDragging(false);
    setCurlSettling('none');
    setCurlDragDir('none');
    setCurlDragX(0);
  }, []);

  const commitCurlPageTarget = React.useCallback(
    (dir: 'next' | 'prev') => {
      const book = activeBookRef.current;
      if (!book) return;
      if (dir === 'next' && nextCurlMeta) {
        const anchor = nextCurlMeta.page.firstAbsIdx;
        if (nextCurlMeta.isNextSection) {
          setCurlSectionStart(nextCurlMeta.sectionStart);
          setCurlPendingAnchor(anchor);
        } else {
          setCurlPageIdx(nextCurlMeta.targetPageIdx);
        }
        setCurrentAnchorIdx(anchor);
        setSelectedStartIdx(anchor);
        void persistBook({ ...book, lastParagraphIndex: anchor });
      } else if (dir === 'prev' && prevCurlMeta) {
        const anchor = prevCurlMeta.page.firstAbsIdx;
        if (prevCurlMeta.isPrevSection) {
          setCurlSectionStart(prevCurlMeta.sectionStart);
          setCurlPendingAnchor('last');
        } else {
          setCurlPageIdx(prevCurlMeta.targetPageIdx);
        }
        setCurrentAnchorIdx(anchor);
        setSelectedStartIdx(anchor);
        void persistBook({ ...book, lastParagraphIndex: anchor });
      }
    },
    [nextCurlMeta, prevCurlMeta, persistBook]
  );

  const settleCurlTurn = React.useCallback(
    (outcome: 'next' | 'prev' | 'cancel', dirHint: 'next' | 'prev') => {
      if (curlSettleTimerRef.current) {
        window.clearTimeout(curlSettleTimerRef.current);
        curlSettleTimerRef.current = null;
      }
      setCurlDragging(false);
      setCurlDragDir(dirHint);
      setCurlSettling(outcome);

      if (outcome === 'next') {
        setCurlDragX(-curlSize.w);
      } else if (outcome === 'prev') {
        setCurlDragX(curlSize.w);
      } else {
        setCurlDragX(0);
      }

      curlSettleTimerRef.current = window.setTimeout(() => {
        curlSettleTimerRef.current = null;
        if (outcome === 'next' || outcome === 'prev') {
          commitCurlPageTarget(outcome);
        }
        setCurlSettling('none');
        setCurlDragDir('none');
        setCurlDragX(0);
      }, 255);
    },
    [curlSize.w, commitCurlPageTarget]
  );

  const turnCurlNext = () => {
    if (!activeBook || curlSettling !== 'none') return;
    if (!nextCurlMeta) {
      showToast('已经是最后一页了');
      return;
    }
    setCurlDragDir('next');
    setCurlDragX(0);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        settleCurlTurn('next', 'next');
      });
    });
  };

  const turnCurlPrev = () => {
    if (!activeBook || curlSettling !== 'none') return;
    if (!prevCurlMeta) {
      showToast('已经是第一页了');
      return;
    }
    setCurlDragDir('prev');
    setCurlDragX(0);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        settleCurlTurn('prev', 'prev');
      });
    });
  };

  const startCurlDrag = (clientX: number, clientY: number) => {
    if (panel !== 'none' || longPressParaIdx !== null || curlSettling !== 'none') {
      curlGestureRef.current = null;
      return;
    }
    curlGestureRef.current = {
      startX: clientX,
      startY: clientY,
      lastX: clientX,
      lastTime: performance.now(),
      vx: 0,
      mode: 'pending',
      dir: 'none',
    };
  };

  const moveCurlDrag = (clientX: number, clientY: number) => {
    const g = curlGestureRef.current;
    if (!g || g.mode === 'locked') return;
    if (longPressTriggeredRef.current) {
      g.mode = 'locked';
      resetCurlDragImmediate();
      return;
    }
    const dx = clientX - g.startX;
    const dy = clientY - g.startY;
    if (g.mode === 'pending') {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
        g.mode = 'locked';
        return;
      }
      if (Math.abs(dx) < 8) return;
      clearLongPressTimer();
      g.mode = 'drag';
      g.dir = dx < 0 ? 'next' : 'prev';
      setCurlDragging(true);
      setCurlDragDir(g.dir);
    }

    const now = performance.now();
    const dt = Math.max(1, now - g.lastTime);
    g.vx = (clientX - g.lastX) / dt;
    g.lastX = clientX;
    g.lastTime = now;

    if (g.dir === 'next') {
      if (!nextCurlMeta) {
        setCurlDragX(Math.max(-44, Math.min(0, dx * 0.18)));
      } else {
        setCurlDragX(Math.max(-curlSize.w, Math.min(0, dx)));
      }
    } else if (g.dir === 'prev') {
      if (!prevCurlMeta) {
        setCurlDragX(Math.min(44, Math.max(0, dx * 0.18)));
      } else {
        setCurlDragX(Math.min(curlSize.w, Math.max(0, dx)));
      }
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
    const threshold = Math.max(54, curlSize.w * 0.22);

    if (g.dir === 'next') {
      if (nextCurlMeta && (dx < -threshold || g.vx < -0.35)) {
        settleCurlTurn('next', 'next');
      } else {
        settleCurlTurn('cancel', 'next');
      }
    } else if (g.dir === 'prev') {
      if (prevCurlMeta && (dx > threshold || g.vx > 0.35)) {
        settleCurlTurn('prev', 'prev');
      } else {
        settleCurlTurn('cancel', 'prev');
      }
    } else {
      resetCurlDragImmediate();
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

  // ==================== 书架视图 ====================
  if (!activeBook) {
    return (
      <div className="flex flex-col h-full bg-white text-slate-800 relative">
        <header className="px-3 py-3 border-b border-slate-100 flex items-center justify-between shrink-0 bg-white">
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
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={importing}
            className="min-h-[34px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            {importing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            <span>导入TXT</span>
          </button>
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

        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/60">
          {loading ? (
            <div className="py-20 flex justify-center text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
          ) : books.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <div className="w-14 h-14 rounded-3xl bg-amber-100 text-amber-600 mx-auto flex items-center justify-center">
                <BookOpen className="w-7 h-7" />
              </div>
              <div className="text-sm font-medium text-slate-700">书架暂无小说</div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 rounded-2xl bg-slate-900 text-white text-xs font-medium cursor-pointer"
              >
                导入 TXT 文件
              </button>
            </div>
          ) : (
            books.map(book => {
              const total = Math.max(1, book.totalParagraphs || 1);
              const pct = Math.min(100, Math.round(((book.lastParagraphIndex + 1) / total) * 100));
              const isRenaming = renamingId === book.id;
              return (
                <div
                  key={book.id}
                  className="rounded-2xl bg-white border border-slate-200/80 p-3.5 shadow-2xs space-y-2.5"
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
      className="w-full h-full flex flex-col overflow-hidden"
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
              {...paraLongPressHandlers(block.absIdx)}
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

  const isTurningNext = curlDragDir === 'next' && (curlDragging || curlSettling !== 'none');
  const isTurningPrev = curlDragDir === 'prev' && (curlDragging || curlSettling !== 'none');
  const curlProgressNext = isTurningNext ? Math.min(1, Math.max(0, -curlDragX / Math.max(1, curlSize.w))) : 0;
  const curlProgressPrev = isTurningPrev ? Math.min(1, Math.max(0, curlDragX / Math.max(1, curlSize.w))) : 0;
  const curlTransition = curlSettling !== 'none' ? 'transform 250ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
  const curlFadeTransition = curlSettling !== 'none' ? 'opacity 250ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none';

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
          onClick={handleCurlAreaClick}
          onTouchStart={e => {
            const t = e.touches[0];
            if (!t) return;
            startCurlDrag(t.clientX, t.clientY);
          }}
          onTouchMove={e => {
            const t = e.touches[0];
            if (!t) return;
            moveCurlDrag(t.clientX, t.clientY);
          }}
          onTouchEnd={e => {
            const t = e.changedTouches[0];
            if (!t) {
              curlGestureRef.current = null;
              return;
            }
            endCurlDrag(t.clientX);
          }}
          onTouchCancel={() => {
            const g = curlGestureRef.current;
            curlGestureRef.current = null;
            if (g && g.mode === 'drag') {
              settleCurlTurn('cancel', g.dir === 'prev' ? 'prev' : 'next');
            }
          }}
          onMouseDown={e => {
            if (e.button !== 0) return;
            startCurlDrag(e.clientX, e.clientY);
          }}
          onMouseMove={e => {
            if (!curlGestureRef.current) return;
            moveCurlDrag(e.clientX, e.clientY);
          }}
          onMouseUp={e => {
            if (!curlGestureRef.current) return;
            endCurlDrag(e.clientX);
          }}
          onMouseLeave={e => {
            if (!curlGestureRef.current) return;
            endCurlDrag(e.clientX);
          }}
          className="flex-1 relative overflow-hidden select-none touch-pan-y"
        >
          {/* 底层页面：向左翻下一页时露出的下一页 / 向右翻上一页时的当前页 */}
          {isTurningNext && nextCurlMeta ? (
            <div className="absolute inset-0 z-0">
              {renderCurlSheet(
                nextCurlMeta,
                Math.min(100, Math.round(((nextCurlMeta.page.firstAbsIdx + 1) / Math.max(1, paragraphs.length)) * 100))
              )}
              <div
                className="absolute inset-0 bg-black pointer-events-none"
                style={{
                  opacity: Math.max(0, 0.2 * (1 - curlProgressNext)),
                  transition: curlFadeTransition,
                }}
              />
            </div>
          ) : (
            <div className="absolute inset-0 z-0">
              {renderCurlSheet(currentCurlMeta, overallPct)}
              {isTurningPrev && prevCurlMeta && (
                <div
                  className="absolute inset-0 bg-black pointer-events-none"
                  style={{
                    opacity: Math.max(0, 0.2 * curlProgressPrev),
                    transition: curlFadeTransition,
                  }}
                />
              )}
            </div>
          )}

          {/* 顶层跟手书页：向右->左拖动时当前页带书脊阴影平滑翻走 */}
          {isTurningNext && (
            <div
              className="absolute inset-0 z-10 will-change-transform"
              style={{
                transform: `translate3d(${curlDragX}px, 0, 0)`,
                transition: curlTransition,
                boxShadow: '12px 0 30px rgba(0,0,0,0.28), 3px 0 8px rgba(0,0,0,0.16)',
              }}
            >
              {renderCurlSheet(currentCurlMeta, overallPct)}
              <div
                className="absolute inset-y-0 right-0 w-7 pointer-events-none"
                style={{
                  background: dark
                    ? 'linear-gradient(to left, rgba(0,0,0,0.28), rgba(255,255,255,0.06) 35%, transparent)'
                    : 'linear-gradient(to left, rgba(0,0,0,0.14), rgba(255,255,255,0.25) 35%, transparent)',
                }}
              />
            </div>
          )}

          {/* 顶层跟手书页：向左->右拖动时上一页从左侧随手指带阴影翻回 */}
          {isTurningPrev && prevCurlMeta && (
            <div
              className="absolute inset-0 z-10 will-change-transform"
              style={{
                transform: `translate3d(${-curlSize.w + curlDragX}px, 0, 0)`,
                transition: curlTransition,
                boxShadow: '12px 0 30px rgba(0,0,0,0.28), 3px 0 8px rgba(0,0,0,0.16)',
              }}
            >
              {renderCurlSheet(
                prevCurlMeta,
                Math.min(100, Math.round(((prevCurlMeta.page.firstAbsIdx + 1) / Math.max(1, paragraphs.length)) * 100))
              )}
              <div
                className="absolute inset-y-0 right-0 w-7 pointer-events-none"
                style={{
                  background: dark
                    ? 'linear-gradient(to left, rgba(0,0,0,0.28), rgba(255,255,255,0.06) 35%, transparent)'
                    : 'linear-gradient(to left, rgba(0,0,0,0.14), rgba(255,255,255,0.25) 35%, transparent)',
                }}
              />
            </div>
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
            className="mb-[54px] px-4 py-3 max-h-[58%] overflow-y-auto space-y-3 backdrop-blur-xl rounded-t-2xl shadow-2xl"
            style={{ backgroundColor: surfaceBg, borderTop: `1px solid ${borderColor}` }}
          >
            <div className="flex items-center justify-between">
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
              <div className="space-y-1">
                {chapters.length === 0 ? (
                  <div className="text-xs py-6 text-center" style={{ color: mutedColor }}>
                    未识别到章节标题
                  </div>
                ) : (
                  chapters.map(ch => {
                    const isCurrent = ch.title === activeChapterTitle;
                    return (
                      <button
                        key={ch.index}
                        type="button"
                        onClick={() => {
                          void jumpToParagraph(ch.index);
                          setPanel('none');
                        }}
                        className={`w-full text-left px-3 py-2 rounded-xl text-xs truncate cursor-pointer flex items-center justify-between ${
                          isCurrent ? 'font-semibold text-amber-600 bg-amber-500/10' : 'hover:bg-black/5'
                        }`}
                      >
                        <span className="truncate">{ch.title}</span>
                        <span className="text-[10px] font-mono shrink-0 ml-2" style={{ color: mutedColor }}>
                          #{ch.index + 1}
                        </span>
                      </button>
                    );
                  })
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
