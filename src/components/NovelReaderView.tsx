import React from 'react';
import { ApiConfig, NovelBook, NovelBookmark, NovelReaderSettings } from '../types';
import {
  ChevronLeft, BookOpen, Upload, Trash2, Bookmark, BookmarkPlus,
  Play, Pause, Square, SkipBack, SkipForward, Palette, Headphones,
  List, X, Pencil, Check, Loader2, RefreshCw, Plus, Minus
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

function isDarkHex(hex: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return false;
  const num = parseInt(m[1], 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return r * 0.299 + g * 0.587 + b * 0.114 < 140;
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

  // 阅读器状态
  const [panel, setPanel] = React.useState<'none' | 'toc' | 'bookmarks' | 'style' | 'tts'>('none');
  const [pageStartIdx, setPageStartIdx] = React.useState(0);
  const PAGE_SIZE = 40;
  const [bookmarkLabel, setBookmarkLabel] = React.useState('');
  const [selectedStartIdx, setSelectedStartIdx] = React.useState(0);

  // 听书状态
  const [isSpeaking, setIsSpeaking] = React.useState(false);
  const [speakingIdx, setSpeakingIdx] = React.useState<number | null>(null);
  const speakingRef = React.useRef(false);
  const speakingIdxRef = React.useRef<number | null>(null);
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

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2400);
  };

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
    };
  }, []);

  const paragraphs = React.useMemo(() => {
    if (!activeBook) return [];
    const arr = splitNovelParagraphs(activeBook.content);
    paragraphsRef.current = arr;
    return arr;
  }, [activeBook]);

  const chapters = React.useMemo(() => detectNovelChapters(paragraphs), [paragraphs]);

  const updateSettings = (patch: Partial<NovelReaderSettings>) => {
    setSettings(prev => {
      const next = { ...prev, ...patch };
      saveNovelReaderSettings(next);
      return next;
    });
  };

  const persistBook = async (nextBook: NovelBook) => {
    setActiveBook(prev => (prev && prev.id === nextBook.id ? nextBook : prev));
    setBooks(prev => {
      const exists = prev.some(b => b.id === nextBook.id);
      return exists ? prev.map(b => (b.id === nextBook.id ? nextBook : b)) : [nextBook, ...prev];
    });
    await saveNovelBook(nextBook);
  };

  const stopReadingAloud = React.useCallback(() => {
    speakingRef.current = false;
    speakingIdxRef.current = null;
    setIsSpeaking(false);
    setSpeakingIdx(null);
    sounds.stopSpeaking();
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
      setSelectedStartIdx(clamped);

      const newPageStart = Math.floor(clamped / PAGE_SIZE) * PAGE_SIZE;
      setPageStartIdx(newPageStart);

      const updated: NovelBook = { ...book, lastParagraphIndex: clamped };
      void persistBook(updated);

      window.setTimeout(() => {
        paraRefs.current[clamped]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);

      const text = list[clamped];
      const curSettings = settingsRef.current;
      const baseCfg = apiConfigRef.current;
      const mergedTtsCfg: ApiConfig = {
        ...baseCfg,
        ttsProvider: curSettings.ttsProvider,
        edgeVoice: curSettings.edgeVoice || baseCfg.edgeVoice || 'zh-CN-XiaoxiaoNeural',
        minimaxVoiceId: curSettings.minimaxVoiceId || baseCfg.minimaxVoiceId || 'female-shaonv',
        minimaxCustomVoiceId: curSettings.minimaxCustomVoiceId?.trim() || '',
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
    [stopReadingAloud]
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
    const start = Math.max(0, book.lastParagraphIndex || 0);
    setSelectedStartIdx(start);
    setPageStartIdx(Math.floor(start / PAGE_SIZE) * PAGE_SIZE);
    setPanel('none');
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

  const handleAddBookmark = async () => {
    if (!activeBook) return;
    const idx = speakingIdx ?? selectedStartIdx ?? pageStartIdx;
    const snippet = (paragraphs[idx] || '').slice(0, 36);
    const bm: NovelBookmark = {
      id: `bm_${Date.now()}`,
      paragraphIndex: idx,
      label: bookmarkLabel.trim() || `第 ${idx + 1} 段`,
      snippet,
      createdAt: Date.now(),
    };
    const nextBook: NovelBook = {
      ...activeBook,
      lastParagraphIndex: idx,
      bookmarks: [bm, ...(activeBook.bookmarks || [])],
    };
    await persistBook(nextBook);
    setBookmarkLabel('');
    showToast('已添加书签');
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
    setSelectedStartIdx(clamped);
    setPageStartIdx(Math.floor(clamped / PAGE_SIZE) * PAGE_SIZE);
    await persistBook({ ...activeBook, lastParagraphIndex: clamped });
    window.setTimeout(() => {
      paraRefs.current[clamped]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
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
  const surfaceBg = dark ? 'rgba(15,23,42,0.88)' : 'rgba(255,255,255,0.88)';
  const borderColor = dark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.1)';

  const pageEndIdx = Math.min(paragraphs.length, pageStartIdx + PAGE_SIZE);
  const visibleParagraphs = paragraphs.slice(pageStartIdx, pageEndIdx);
  const totalPages = Math.max(1, Math.ceil(paragraphs.length / PAGE_SIZE));
  const currentPage = Math.floor(pageStartIdx / PAGE_SIZE) + 1;

  return (
    <div
      className="flex flex-col h-full relative transition-colors"
      style={{ backgroundColor: settings.bgColor, color: textColor }}
    >
      {/* 顶部栏 */}
      <header
        className="px-3 py-2.5 flex items-center justify-between gap-2 shrink-0 backdrop-blur-md"
        style={{ backgroundColor: surfaceBg, borderBottom: `1px solid ${borderColor}` }}
      >
        <button
          type="button"
          onClick={() => {
            stopReadingAloud();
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
          onClick={() => void handleAddBookmark()}
          className="p-2 rounded-xl hover:bg-black/5 cursor-pointer shrink-0"
          aria-label="添加书签"
        >
          <BookmarkPlus className="w-4 h-4" />
        </button>
      </header>

      {toast && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-40 px-3.5 py-1.5 rounded-full bg-slate-900/90 text-white text-xs shadow-lg">
          {toast}
        </div>
      )}

      {/* 正文滚动区域 */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5 leading-relaxed">
        {visibleParagraphs.map((para, offset) => {
          const absIdx = pageStartIdx + offset;
          const isSpeakingThis = speakingIdx === absIdx;
          const isSelectedStart = selectedStartIdx === absIdx;
          const isBookmarked = (activeBook.bookmarks || []).some(b => b.paragraphIndex === absIdx);

          return (
            <p
              key={absIdx}
              ref={el => {
                paraRefs.current[absIdx] = el;
              }}
              onClick={() => {
                setSelectedStartIdx(absIdx);
                void persistBook({ ...activeBook, lastParagraphIndex: absIdx });
              }}
              className="rounded-xl px-2 py-1 -mx-2 transition-colors cursor-pointer"
              style={{
                fontSize: `${settings.fontSizePx}px`,
                backgroundColor: isSpeakingThis
                  ? dark
                    ? 'rgba(245,158,11,0.28)'
                    : 'rgba(251,191,36,0.28)'
                  : isSelectedStart
                    ? dark
                      ? 'rgba(255,255,255,0.08)'
                      : 'rgba(15,23,42,0.05)'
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

        {/* 翻页控制 */}
        <div className="pt-4 pb-6 flex items-center justify-between gap-2 text-xs" style={{ color: mutedColor }}>
          <button
            type="button"
            disabled={pageStartIdx <= 0}
            onClick={() => {
              const prevStart = Math.max(0, pageStartIdx - PAGE_SIZE);
              setPageStartIdx(prevStart);
              setSelectedStartIdx(prevStart);
              void persistBook({ ...activeBook, lastParagraphIndex: prevStart });
            }}
            className="px-3.5 py-2 rounded-xl border disabled:opacity-40 cursor-pointer"
            style={{ borderColor }}
          >
            上一页
          </button>
          <span className="tabular-nums font-mono">
            {currentPage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={pageEndIdx >= paragraphs.length}
            onClick={() => {
              const nextStart = Math.min(Math.max(0, paragraphs.length - 1), pageStartIdx + PAGE_SIZE);
              setPageStartIdx(nextStart);
              setSelectedStartIdx(nextStart);
              void persistBook({ ...activeBook, lastParagraphIndex: nextStart });
            }}
            className="px-3.5 py-2 rounded-xl border disabled:opacity-40 cursor-pointer"
            style={{ borderColor }}
          >
            下一页
          </button>
        </div>
      </div>

      {/* 弹出面板：目录 / 书签 / 外观 / 听书 */}
      {panel !== 'none' && (
        <div
          className="px-4 py-3 max-h-[54%] overflow-y-auto shrink-0 space-y-3 backdrop-blur-xl"
          style={{ backgroundColor: surfaceBg, borderTop: `1px solid ${borderColor}` }}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold">
              {panel === 'toc'
                ? `目录 (${chapters.length})`
                : panel === 'bookmarks'
                  ? `书签 (${(activeBook.bookmarks || []).length})`
                  : panel === 'style'
                    ? '阅读外观'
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
            <div className="space-y-1.5">
              {chapters.length === 0 ? (
                <div className="text-xs py-4 text-center" style={{ color: mutedColor }}>
                  未识别到章节标题，可直接按页浏览
                </div>
              ) : (
                chapters.map(ch => (
                  <button
                    key={ch.index}
                    type="button"
                    onClick={() => {
                      void jumpToParagraph(ch.index);
                      setPanel('none');
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-black/5 text-xs truncate cursor-pointer flex items-center justify-between"
                  >
                    <span className="truncate">{ch.title}</span>
                    <span className="text-[10px] font-mono shrink-0 ml-2" style={{ color: mutedColor }}>
                      #{ch.index + 1}
                    </span>
                  </button>
                ))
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
                  placeholder={`书签备注（第 ${selectedStartIdx + 1} 段）`}
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-xl border text-xs bg-white/80 text-slate-800 outline-none"
                  style={{ borderColor }}
                />
                <button
                  type="button"
                  onClick={() => void handleAddBookmark()}
                  className="px-3 py-1.5 rounded-xl bg-amber-500 text-white text-xs font-medium cursor-pointer shrink-0"
                >
                  添加书签
                </button>
              </div>
              {(activeBook.bookmarks || []).length === 0 ? (
                <div className="text-xs py-3 text-center" style={{ color: mutedColor }}>
                  暂无书签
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
            <div className="space-y-3">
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
              {/* 引擎选择 */}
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

              {/* 音色选择 */}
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

              {/* 起始段落选择 */}
              <div className="flex items-center gap-2">
                <span className="text-[11px] shrink-0">起始段</span>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, paragraphs.length)}
                  value={selectedStartIdx + 1}
                  onChange={e => {
                    const n = Math.max(1, Math.min(paragraphs.length || 1, Number(e.target.value) || 1));
                    setSelectedStartIdx(n - 1);
                  }}
                  className="w-24 px-2.5 py-1.5 rounded-xl border bg-white text-slate-800 text-xs font-mono outline-none"
                  style={{ borderColor }}
                />
                <span className="text-[10.5px] font-mono" style={{ color: mutedColor }}>
                  / {paragraphs.length}
                </span>
              </div>

              {/* 播放控制 */}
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
      )}

      {/* 底部工具栏 */}
      <footer
        className="px-2 py-2 flex items-center justify-around shrink-0 backdrop-blur-md"
        style={{ backgroundColor: surfaceBg, borderTop: `1px solid ${borderColor}` }}
      >
        {([
          { id: 'toc', label: '目录', icon: List },
          { id: 'bookmarks', label: '书签', icon: Bookmark },
          { id: 'style', label: '背景', icon: Palette },
          { id: 'tts', label: isSpeaking ? '听书中' : '听书', icon: Headphones },
        ] as const).map(item => {
          const Icon = item.icon;
          const active = panel === item.id || (item.id === 'tts' && isSpeaking);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setPanel(prev => (prev === item.id ? 'none' : item.id))}
              className={`px-3 py-1.5 rounded-xl flex flex-col items-center gap-0.5 text-[10.5px] font-medium cursor-pointer transition-colors ${
                active ? 'text-amber-600' : ''
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </footer>
    </div>
  );
};
