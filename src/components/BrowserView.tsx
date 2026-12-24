import React from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  RotateCw,
  Home,
  Star,
  Plus,
  Trash2,
  Pencil,
  Check,
  X,
  Globe,
  Lock,
  Unlock,
  Maximize2,
  Minimize2,
  ExternalLink,
  Copy,
  Loader2,
  ShieldCheck,
  AlertTriangle,
  Search,
  Sparkles,
  History,
  Undo2,
  ArrowRight,
} from 'lucide-react';
import {
  BrowserBookmark,
  BrowserHistoryEntry,
  clearBrowserHistory,
  extractHostname,
  formatBookmarkBadgeText,
  getBookmarkBadgeColor,
  isSameBrowserUrl,
  loadBrowserBookmarks,
  loadBrowserHistory,
  normalizeBrowserUrl,
  pushBrowserHistory,
  saveBrowserBookmarks,
} from '../utils/browserStorage';
import { copyTextToClipboard } from '../utils/deviceTransfer';
import { useBackHandler } from '../utils/backNav';

interface Props {
  onClose: () => void;
  isActive?: boolean;
  locked?: boolean;
  onToggleLock?: () => void;
  onExitDrawer?: () => void;
}

interface ProbeResult {
  ok: boolean;
  reachable?: boolean;
  statusCode?: number;
  finalUrl?: string;
  title?: string;
  frameBlocked?: boolean;
  frameReason?: string;
  error?: string;
}

interface ModelProbeResult {
  ok: boolean;
  origin?: string;
  siteName?: string;
  models: string[];
  pricingModelCount: number;
  authenticatedModelCount: number;
  source: 'v1_models' | 'pricing' | 'mixed' | 'none';
  errors?: string[];
  error?: string;
}

export const BrowserView: React.FC<Props> = ({
  onClose,
  isActive = true,
  locked = false,
  onToggleLock,
  onExitDrawer,
}) => {
  const [bookmarks, setBookmarks] = React.useState<BrowserBookmark[]>(() => loadBrowserBookmarks());
  const [historyList, setHistoryList] = React.useState<BrowserHistoryEntry[]>(() => loadBrowserHistory());

  // 导航栈（null 代表书签首页）
  const [navStack, setNavStack] = React.useState<(string | null)[]>([null]);
  const [navIndex, setNavIndex] = React.useState(0);
  const currentUrl = navStack[navIndex] ?? null;

  const [addressDraft, setAddressDraft] = React.useState('');
  const [iframeKey, setIframeKey] = React.useState(0);
  const [iframeLoading, setIframeLoading] = React.useState(false);
  const [forceEmbed, setForceEmbed] = React.useState(false);
  const [isFullscreen, setIsFullscreen] = React.useState(false);

  const [probeLoading, setProbeLoading] = React.useState(false);
  const [probeResult, setProbeResult] = React.useState<ProbeResult | null>(null);
  const probeSeqRef = React.useRef(0);

  // 添加/编辑书签表单
  const [showAddForm, setShowAddForm] = React.useState(false);
  const [addTitle, setAddTitle] = React.useState('');
  const [addUrl, setAddUrl] = React.useState('');
  const [addNote, setAddNote] = React.useState('');
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editTitle, setEditTitle] = React.useState('');
  const [editNote, setEditNote] = React.useState('');

  // 模型探测面板
  const [modelPanelOpen, setModelPanelOpen] = React.useState(false);
  const [modelApiKey, setModelApiKey] = React.useState('');
  const [modelSearch, setModelSearch] = React.useState('');
  const [modelLoading, setModelLoading] = React.useState(false);
  const [modelResult, setModelResult] = React.useState<ModelProbeResult | null>(null);
  const [copiedModel, setCopiedModel] = React.useState<string | null>(null);

  // 轻提示 & 撤销删除
  const [toast, setToast] = React.useState<string | null>(null);
  const [deletedBookmark, setDeletedBookmark] = React.useState<{ item: BrowserBookmark; index: number } | null>(null);
  const toastTimerRef = React.useRef<number | null>(null);

  const showToast = React.useCallback((msg: string, keepUndo = false) => {
    setToast(msg);
    if (!keepUndo) setDeletedBookmark(null);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      setDeletedBookmark(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  React.useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const persistBookmarks = React.useCallback((next: BrowserBookmark[]) => {
    setBookmarks(next);
    saveBrowserBookmarks(next);
  }, []);

  const activeBookmark = React.useMemo(() => {
    if (!currentUrl) return undefined;
    return bookmarks.find(b => isSameBrowserUrl(b.url, currentUrl));
  }, [bookmarks, currentUrl]);

  const runProbe = React.useCallback(async (url: string) => {
    const seq = ++probeSeqRef.current;
    setProbeLoading(true);
    setProbeResult(null);
    try {
      const res = await fetch('/api/browser/probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      const data = (await res.json().catch(() => ({}))) as ProbeResult;
      if (seq !== probeSeqRef.current) return;
      setProbeResult(data);
      const resolvedTitle = (data.title || '').trim();
      if (resolvedTitle) {
        setHistoryList(pushBrowserHistory(url, resolvedTitle));
      }
    } catch {
      if (seq !== probeSeqRef.current) return;
      setProbeResult({ ok: false, reachable: false, error: '连接检测失败，已直接尝试加载网页' });
    } finally {
      if (seq === probeSeqRef.current) setProbeLoading(false);
    }
  }, []);

  const navigateTo = React.useCallback(
    (rawInput: string, preferredTitle?: string) => {
      const normalized = normalizeBrowserUrl(rawInput);
      if (!normalized.ok) {
        showToast(normalized.error);
        return;
      }
      const target = normalized.url;
      setAddressDraft(target);
      setForceEmbed(false);
      setModelPanelOpen(false);
      setModelResult(null);
      setIframeLoading(true);
      setIframeKey(k => k + 1);

      const sliced = navStack.slice(0, navIndex + 1);
      if (sliced[sliced.length - 1] !== target) {
        const nextStack = [...sliced, target];
        setNavStack(nextStack);
        setNavIndex(nextStack.length - 1);
      }

      // 更新书签最近访问时间
      setBookmarks(prev => {
        let changed = false;
        const next = prev.map(b => {
          if (isSameBrowserUrl(b.url, target)) {
            changed = true;
            return { ...b, lastVisitedAt: Date.now() };
          }
          return b;
        });
        if (changed) saveBrowserBookmarks(next);
        return changed ? next : prev;
      });

      setHistoryList(pushBrowserHistory(target, preferredTitle || extractHostname(target)));
      void runProbe(target);
    },
    [navIndex, navStack, runProbe, showToast]
  );

  const handleGoHome = () => {
    probeSeqRef.current += 1;
    setProbeLoading(false);
    setProbeResult(null);
    setModelPanelOpen(false);
    setForceEmbed(false);
    setAddressDraft('');
    if (currentUrl !== null) {
      setNavStack(prev => [...prev.slice(0, navIndex + 1), null]);
      setNavIndex(prev => prev + 1);
    }
  };

  const handleGoBackHistory = React.useCallback(() => {
    if (navIndex <= 0) return;
    const nextIdx = navIndex - 1;
    const target = navStack[nextIdx];
    setNavIndex(nextIdx);
    setAddressDraft(target || '');
    setForceEmbed(false);
    setModelPanelOpen(false);
    setModelResult(null);
    if (target) {
      setIframeLoading(true);
      setIframeKey(k => k + 1);
      void runProbe(target);
    } else {
      probeSeqRef.current += 1;
      setProbeLoading(false);
      setProbeResult(null);
    }
  }, [navIndex, navStack, runProbe]);

  const handleBack = React.useCallback(() => {
    if (modelPanelOpen) {
      setModelPanelOpen(false);
      return;
    }
    if (editingId) {
      setEditingId(null);
      return;
    }
    if (showAddForm) {
      setShowAddForm(false);
      return;
    }
    if (isFullscreen) {
      setIsFullscreen(false);
      return;
    }
    if (navIndex > 0) {
      handleGoBackHistory();
      return;
    }
    if (locked && onExitDrawer) onExitDrawer();
    else onClose();
  }, [
    modelPanelOpen,
    editingId,
    showAddForm,
    isFullscreen,
    navIndex,
    handleGoBackHistory,
    locked,
    onExitDrawer,
    onClose,
  ]);

  // 优先级高于库抽屉 (55)，未锁定时逐级返回上一页/库列表
  useBackHandler(isActive, handleBack, isFullscreen ? 98 : 94);

  const handleGoForwardHistory = () => {
    if (navIndex >= navStack.length - 1) return;
    const nextIdx = navIndex + 1;
    const target = navStack[nextIdx];
    setNavIndex(nextIdx);
    setAddressDraft(target || '');
    setForceEmbed(false);
    setModelPanelOpen(false);
    setModelResult(null);
    if (target) {
      setIframeLoading(true);
      setIframeKey(k => k + 1);
      void runProbe(target);
    } else {
      probeSeqRef.current += 1;
      setProbeLoading(false);
      setProbeResult(null);
    }
  };

  const handleReload = () => {
    if (!currentUrl) return;
    setIframeLoading(true);
    setIframeKey(k => k + 1);
    void runProbe(currentUrl);
  };

  const handleAddressSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = addressDraft.trim();
    if (!raw) {
      showToast('请输入要访问的网址');
      return;
    }
    navigateTo(raw);
  };

  const handleToggleCurrentBookmark = () => {
    if (!currentUrl) {
      const normalized = normalizeBrowserUrl(addressDraft);
      if (!normalized.ok) {
        setShowAddForm(true);
        setAddUrl(addressDraft.trim());
        return;
      }
      const exists = bookmarks.find(b => isSameBrowserUrl(b.url, normalized.url));
      if (exists) {
        const idx = bookmarks.findIndex(b => b.id === exists.id);
        const next = bookmarks.filter(b => b.id !== exists.id);
        persistBookmarks(next);
        setDeletedBookmark({ item: exists, index: idx });
        showToast(`已删除「${exists.title}」`, true);
      } else {
        const created: BrowserBookmark = {
          id: `bm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          title: normalized.hostname,
          url: normalized.url,
          createdAt: Date.now(),
        };
        persistBookmarks([created, ...bookmarks]);
        showToast(`已保存「${created.title}」`);
      }
      return;
    }

    if (activeBookmark) {
      const idx = bookmarks.findIndex(b => b.id === activeBookmark.id);
      const next = bookmarks.filter(b => b.id !== activeBookmark.id);
      persistBookmarks(next);
      setDeletedBookmark({ item: activeBookmark, index: idx });
      showToast(`已取消保存「${activeBookmark.title}」`, true);
    } else {
      const suggestedTitle = (probeResult?.title || '').trim() || extractHostname(currentUrl);
      const created: BrowserBookmark = {
        id: `bm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: suggestedTitle,
        url: currentUrl,
        createdAt: Date.now(),
        lastVisitedAt: Date.now(),
      };
      persistBookmarks([created, ...bookmarks]);
      showToast(`已保存书签「${created.title}」`);
    }
  };

  const handleAddBookmarkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeBrowserUrl(addUrl);
    if (!normalized.ok) {
      showToast(normalized.error);
      return;
    }
    const existing = bookmarks.find(b => isSameBrowserUrl(b.url, normalized.url));
    if (existing) {
      showToast('该网址已在保存列表中');
      return;
    }
    const created: BrowserBookmark = {
      id: `bm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: addTitle.trim() || normalized.hostname,
      url: normalized.url,
      note: addNote.trim() || undefined,
      createdAt: Date.now(),
    };
    persistBookmarks([created, ...bookmarks]);
    setAddTitle('');
    setAddUrl('');
    setAddNote('');
    setShowAddForm(false);
    showToast(`已保存「${created.title}」`);
  };

  const handleDeleteBookmark = (item: BrowserBookmark) => {
    const idx = bookmarks.findIndex(b => b.id === item.id);
    const next = bookmarks.filter(b => b.id !== item.id);
    persistBookmarks(next);
    setDeletedBookmark({ item, index: Math.max(0, idx) });
    showToast(`已删除「${item.title}」`, true);
  };

  const handleUndoDelete = () => {
    if (!deletedBookmark) return;
    const next = [...bookmarks];
    const insertAt = Math.min(next.length, Math.max(0, deletedBookmark.index));
    next.splice(insertAt, 0, deletedBookmark.item);
    persistBookmarks(next);
    setDeletedBookmark(null);
    showToast('已恢复书签');
  };

  const handleCommitEdit = (id: string) => {
    const cleanTitle = editTitle.trim();
    if (!cleanTitle) {
      setEditingId(null);
      return;
    }
    const next = bookmarks.map(b =>
      b.id === id ? { ...b, title: cleanTitle, note: editNote.trim() || undefined } : b
    );
    persistBookmarks(next);
    setEditingId(null);
    showToast('已更新书签');
  };

  const handleProbeModels = async (targetUrl?: string) => {
    const urlToCheck = targetUrl || currentUrl;
    if (!urlToCheck) return;
    setModelPanelOpen(true);
    setModelLoading(true);
    setModelResult(null);
    try {
      const res = await fetch('/api/browser/probe-models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: urlToCheck,
          apiKey: modelApiKey.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as ModelProbeResult;
      if (!res.ok || !data.ok) {
        setModelResult({
          ok: false,
          models: [],
          pricingModelCount: 0,
          authenticatedModelCount: 0,
          source: 'none',
          error: data.error || '探测失败，请检查网址是否可访问',
        });
      } else {
        setModelResult(data);
      }
    } catch {
      setModelResult({
        ok: false,
        models: [],
        pricingModelCount: 0,
        authenticatedModelCount: 0,
        source: 'none',
        error: '网络请求异常，请稍后重试',
      });
    } finally {
      setModelLoading(false);
    }
  };

  const filteredModels = React.useMemo(() => {
    if (!modelResult?.models?.length) return [];
    const q = modelSearch.trim().toLowerCase();
    if (!q) return modelResult.models;
    return modelResult.models.filter(m => m.toLowerCase().includes(q));
  }, [modelResult, modelSearch]);

  const handleCopyModel = async (modelId: string) => {
    const ok = await copyTextToClipboard(modelId, `已复制 ${modelId}`);
    if (ok) {
      setCopiedModel(modelId);
      setTimeout(() => setCopiedModel(null), 1500);
    } else {
      showToast('复制失败');
    }
  };

  const isHttps = currentUrl ? currentUrl.startsWith('https://') : addressDraft.trim().toLowerCase().startsWith('https://');
  const showBlockedCard = Boolean(currentUrl && !forceEmbed && probeResult?.ok && probeResult.frameBlocked);

  const shellContent = (
    <div
      data-no-lib-swipe
      className={`flex flex-col bg-[#f8fafc] text-slate-900 overflow-hidden ${
        isFullscreen ? 'fixed inset-0 z-[95] h-dvh w-screen' : 'h-full w-full'
      }`}
    >
      {/* 顶部标题栏 */}
      <header className="shrink-0 h-11 px-2.5 flex items-center justify-between bg-white border-b border-slate-200/80">
        <button
          type="button"
          onClick={() => {
            if (isFullscreen) {
              setIsFullscreen(false);
              return;
            }
            if (locked && onExitDrawer) onExitDrawer();
            else onClose();
          }}
          className="min-w-[40px] h-9 px-1.5 flex items-center gap-0.5 text-[13px] font-medium text-slate-700 hover:text-slate-900 cursor-pointer shrink-0"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>{isFullscreen ? '收起' : '返回'}</span>
        </button>

        <div className="flex items-center gap-1.5 min-w-0">
          <div className="w-5 h-5 rounded-full bg-blue-500 text-white flex items-center justify-center shrink-0">
            <Globe className="w-3 h-3" />
          </div>
          <span className="text-[14px] font-semibold text-slate-900 truncate">浏览器</span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onToggleLock && !isFullscreen && (
            <button
              type="button"
              onClick={onToggleLock}
              title={locked ? '已锁定在侧边栏' : '锁定当前页'}
              className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                locked ? 'bg-slate-900 text-white' : 'text-slate-500 hover:bg-slate-100'
              }`}
            >
              {locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsFullscreen(v => !v)}
            title={isFullscreen ? '退出全屏' : '全屏浏览'}
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </header>

      {/* Chrome 风格地址栏与导航控制 */}
      <div className="shrink-0 px-2 py-2 bg-white border-b border-slate-200/80 space-y-1.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleGoBackHistory}
            disabled={navIndex <= 0}
            aria-label="后退"
            className="w-7 h-7 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleGoForwardHistory}
            disabled={navIndex >= navStack.length - 1}
            aria-label="前进"
            className="w-7 h-7 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer shrink-0"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleReload}
            disabled={!currentUrl}
            aria-label="刷新"
            className="w-7 h-7 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer shrink-0"
          >
            <RotateCw className={`w-3.5 h-3.5 ${iframeLoading || probeLoading ? 'animate-spin text-blue-600' : ''}`} />
          </button>
          <button
            type="button"
            onClick={handleGoHome}
            aria-label="书签首页"
            className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer shrink-0 ${
              !currentUrl ? 'bg-blue-50 text-blue-600' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Home className="w-3.5 h-3.5" />
          </button>

          <form
            onSubmit={handleAddressSubmit}
            className="flex-1 min-w-0 flex items-center gap-1.5 h-8 px-2.5 rounded-full bg-slate-100 border border-transparent focus-within:bg-white focus-within:border-blue-400 transition-colors"
          >
            {currentUrl && isHttps ? (
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            ) : (
              <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            )}
            <input
              type="text"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={addressDraft}
              onChange={e => setAddressDraft(e.target.value)}
              placeholder="输入网址，如 api.example.com"
              className="flex-1 min-w-0 bg-transparent text-[12px] text-slate-800 placeholder:text-slate-400 outline-none"
            />
            {addressDraft && (
              <button
                type="button"
                onClick={() => setAddressDraft('')}
                aria-label="清空"
                className="text-slate-400 hover:text-slate-600 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="submit"
              aria-label="访问"
              className="w-5 h-5 rounded-full bg-blue-500 hover:bg-blue-600 text-white flex items-center justify-center cursor-pointer shrink-0"
            >
              <ArrowRight className="w-3 h-3" />
            </button>
          </form>

          <button
            type="button"
            onClick={handleToggleCurrentBookmark}
            title={activeBookmark ? '取消保存该网址' : '保存该网址到书签'}
            className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
              activeBookmark
                ? 'text-amber-500 bg-amber-50 hover:bg-amber-100'
                : 'text-slate-500 hover:bg-slate-100'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${activeBookmark ? 'fill-amber-400' : ''}`} />
          </button>
        </div>

        {/* 浏览页面时的快捷操作条 */}
        {currentUrl && (
          <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-slate-500">
            <div className="min-w-0 truncate flex items-center gap-1.5">
              <span className="truncate font-medium text-slate-600">
                {probeResult?.title || activeBookmark?.title || extractHostname(currentUrl)}
              </span>
              {probeResult?.statusCode ? (
                <span className="tabular-nums text-[10px] text-slate-400 shrink-0">
                  HTTP {probeResult.statusCode}
                </span>
              ) : null}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (!modelPanelOpen) {
                    void handleProbeModels(currentUrl);
                  } else {
                    setModelPanelOpen(false);
                  }
                }}
                className={`px-2 py-0.5 rounded-full text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors ${
                  modelPanelOpen
                    ? 'bg-blue-600 text-white'
                    : 'bg-blue-50 text-blue-700 hover:bg-blue-100'
                }`}
              >
                <Sparkles className="w-3 h-3" /> 查模型
              </button>
              <a
                href={currentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2 py-0.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-medium flex items-center gap-1"
              >
                <ExternalLink className="w-3 h-3" /> 新窗口
              </a>
            </div>
          </div>
        )}

        {/* 加载进度细条 */}
        {(iframeLoading || probeLoading) && (
          <div className="h-[2px] w-full bg-slate-100 overflow-hidden rounded-full">
            <div className="h-full w-1/2 bg-blue-500 animate-pulse rounded-full" />
          </div>
        )}
      </div>

      {/* 轻提示（支持撤销删除） */}
      {toast && (
        <div className="shrink-0 mx-3 mt-2 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-[12px] flex items-center justify-between gap-2 shadow-sm">
          <span className="truncate">{toast}</span>
          {deletedBookmark && (
            <button
              type="button"
              onClick={handleUndoDelete}
              className="text-amber-300 hover:text-amber-200 font-medium flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Undo2 className="w-3 h-3" /> 撤销
            </button>
          )}
        </div>
      )}

      {/* 主内容区域 */}
      <div className="flex-1 min-h-0 relative overflow-hidden flex flex-col">
        {!currentUrl ? (
          /* 书签首页（类似 Chrome 新标签页） */
          <div className="flex-1 overflow-y-auto px-3.5 py-3.5 space-y-4">
            {/* 头部说明与添加书签按钮 */}
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[14px] font-semibold text-slate-900">已保存的网站</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  输入中转站、公益站或任意网址保存，下次点开即用
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAddForm(v => !v);
                  if (!showAddForm && addressDraft.trim()) {
                    setAddUrl(addressDraft.trim());
                  }
                }}
                className="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-medium flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> 添加
              </button>
            </div>

            {/* 新增书签表单 */}
            {showAddForm && (
              <form
                onSubmit={handleAddBookmarkSubmit}
                className="p-3 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-2"
              >
                <input
                  type="text"
                  value={addTitle}
                  onChange={e => setAddTitle(e.target.value)}
                  placeholder="网站名称（可留空，默认使用域名）"
                  className="w-full px-3 py-1.5 text-[12px] rounded-xl border border-slate-200 outline-none focus:border-blue-400"
                />
                <input
                  type="text"
                  inputMode="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={addUrl}
                  onChange={e => setAddUrl(e.target.value)}
                  placeholder="网址（如 https://api.example.com）"
                  required
                  className="w-full px-3 py-1.5 text-[12px] rounded-xl border border-slate-200 outline-none focus:border-blue-400"
                />
                <input
                  type="text"
                  value={addNote}
                  onChange={e => setAddNote(e.target.value)}
                  placeholder="备注（可选，例如：公益站 / 主用 Claude）"
                  className="w-full px-3 py-1.5 text-[12px] rounded-xl border border-slate-200 outline-none focus:border-blue-400"
                />
                <div className="flex justify-end gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setShowAddForm(false)}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-600 text-[11px] font-medium cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-medium cursor-pointer"
                  >
                    保存网址
                  </button>
                </div>
              </form>
            )}

            {/* 书签列表 */}
            {bookmarks.length === 0 ? (
              <div className="rounded-2xl bg-white border border-dashed border-slate-300 py-9 px-5 text-center space-y-2">
                <div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-500 mx-auto flex items-center justify-center">
                  <Globe className="w-5 h-5" />
                </div>
                <div className="text-[13px] font-medium text-slate-700">还没有保存的网址</div>
                <div className="text-[11px] text-slate-500 leading-relaxed">
                  在上方地址栏输入网址访问后点击星标，或点右上角「添加」直接收藏常用站点
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {bookmarks.map(item => {
                  const host = extractHostname(item.url);
                  const isEditing = editingId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl bg-white border border-slate-200/90 hover:border-blue-300 transition-colors p-2.5 shadow-2xs"
                    >
                      {isEditing ? (
                        <div className="space-y-2">
                          <input
                            type="text"
                            value={editTitle}
                            onChange={e => setEditTitle(e.target.value)}
                            placeholder="名称"
                            autoFocus
                            className="w-full px-2.5 py-1 text-[12px] rounded-lg border border-slate-300 outline-none focus:border-blue-400"
                          />
                          <input
                            type="text"
                            value={editNote}
                            onChange={e => setEditNote(e.target.value)}
                            placeholder="备注（可选）"
                            onKeyDown={e => {
                              if (e.key === 'Enter') handleCommitEdit(item.id);
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                            className="w-full px-2.5 py-1 text-[12px] rounded-lg border border-slate-300 outline-none focus:border-blue-400"
                          />
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] cursor-pointer"
                            >
                              取消
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCommitEdit(item.id)}
                              className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                            >
                              <Check className="w-3 h-3" /> 保存
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => navigateTo(item.url, item.title)}
                            className="flex-1 min-w-0 flex items-center gap-2.5 text-left cursor-pointer"
                          >
                            <div
                              className={`w-9 h-9 rounded-xl flex items-center justify-center text-[14px] font-bold shrink-0 ${getBookmarkBadgeColor(
                                host
                              )}`}
                            >
                              {formatBookmarkBadgeText(item.title, item.url)}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-[13px] font-semibold text-slate-900 truncate">
                                {item.title}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">
                                {item.note ? `${item.note} · ` : ''}
                                {host}
                              </div>
                            </div>
                          </button>

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(item.id);
                                setEditTitle(item.title);
                                setEditNote(item.note || '');
                              }}
                              aria-label="编辑书签"
                              className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void copyTextToClipboard(item.url, '已复制网址')}
                              aria-label="复制网址"
                              className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteBookmark(item)}
                              aria-label="删除书签"
                              className="w-7 h-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* 最近访问记录 */}
            {historyList.length > 0 && (
              <div className="pt-1 space-y-2">
                <div className="flex items-center justify-between px-0.5">
                  <div className="flex items-center gap-1.5 text-[12px] font-medium text-slate-600">
                    <History className="w-3.5 h-3.5" /> 最近访问
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      clearBrowserHistory();
                      setHistoryList([]);
                      showToast('已清空访问记录');
                    }}
                    className="text-[11px] text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    清空
                  </button>
                </div>
                <div className="rounded-2xl bg-white border border-slate-200/80 divide-y divide-slate-100 overflow-hidden">
                  {historyList.slice(0, 6).map(h => (
                    <button
                      key={h.url}
                      type="button"
                      onClick={() => navigateTo(h.url, h.title)}
                      className="w-full px-3 py-2 flex items-center justify-between gap-2 hover:bg-slate-50 text-left cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-[12px] text-slate-800 truncate">{h.title}</div>
                        <div className="text-[10px] text-slate-400 truncate">{extractHostname(h.url)}</div>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : showBlockedCard ? (
          /* 目标网站禁止 iframe 内嵌时的友好说明卡片 */
          <div className="flex-1 overflow-y-auto p-4 flex items-center justify-center">
            <div className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 p-5 space-y-3.5 shadow-sm text-center">
              <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 mx-auto flex items-center justify-center">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <div className="text-[14px] font-semibold text-slate-900">
                  {probeResult?.title || extractHostname(currentUrl)}
                </div>
                <div className="text-[11px] text-slate-500 break-all">{currentUrl}</div>
              </div>
              <div className="text-[12px] text-slate-600 bg-slate-50 rounded-xl px-3 py-2.5 leading-relaxed text-left">
                {probeResult?.frameReason || '该网站禁止被其他网页内嵌显示。'}
                <div className="text-[11px] text-slate-500 mt-1">
                  你仍可直接点下方按钮在新窗口打开，或直接探测该站点的可用模型。
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <a
                  href={currentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-medium flex items-center justify-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> 在新窗口打开该网站
                </a>
                <button
                  type="button"
                  onClick={() => void handleProbeModels(currentUrl)}
                  className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" /> 探测该站可用模型
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleToggleCurrentBookmark}
                    className="py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Star className={`w-3.5 h-3.5 ${activeBookmark ? 'fill-amber-400 text-amber-500' : ''}`} />
                    {activeBookmark ? '已保存书签' : '保存书签'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setForceEmbed(true)}
                    className="py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-medium cursor-pointer"
                  >
                    仍尝试内嵌
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* 内嵌浏览器 iframe */
          <iframe
            key={`${currentUrl}_${iframeKey}`}
            src={currentUrl}
            title={probeResult?.title || extractHostname(currentUrl)}
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
            referrerPolicy="no-referrer"
            onLoad={() => setIframeLoading(false)}
            className="flex-1 w-full h-full border-0 bg-white"
          />
        )}

        {/* 可用模型快速探测抽屉（覆盖在浏览器底部，不丢失网页） */}
        {modelPanelOpen && currentUrl && (
          <div className="absolute inset-x-0 bottom-0 max-h-[68%] bg-white border-t border-slate-200 shadow-2xl rounded-t-2xl flex flex-col overflow-hidden z-20">
            <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
                <span className="text-[13px] font-semibold text-slate-900 truncate">
                  {modelResult?.siteName ? `${modelResult.siteName} · 模型探测` : '中转站 / 公益站模型探测'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setModelPanelOpen(false)}
                className="w-7 h-7 rounded-full hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 space-y-2.5 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-1.5">
                <input
                  type="password"
                  autoComplete="off"
                  value={modelApiKey}
                  onChange={e => setModelApiKey(e.target.value)}
                  placeholder="可选：填入临时 API Key 以查 /v1/models（不保存）"
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-[11px] rounded-xl border border-slate-200 outline-none focus:border-blue-400"
                />
                <button
                  type="button"
                  onClick={() => void handleProbeModels(currentUrl)}
                  disabled={modelLoading}
                  className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-[11px] font-medium flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {modelLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : '查询'}
                </button>
              </div>
              {modelResult?.models?.length ? (
                <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100">
                  <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <input
                    type="text"
                    value={modelSearch}
                    onChange={e => setModelSearch(e.target.value)}
                    placeholder={`筛选模型（共 ${modelResult.models.length} 个）`}
                    className="flex-1 min-w-0 bg-transparent text-[11px] outline-none"
                  />
                </div>
              ) : null}
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {modelLoading ? (
                <div className="py-8 flex items-center justify-center gap-2 text-[12px] text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-500" /> 正在查询站点可用模型…
                </div>
              ) : modelResult?.error ? (
                <div className="py-6 text-center text-[12px] text-rose-600">{modelResult.error}</div>
              ) : modelResult && modelResult.models.length === 0 ? (
                <div className="py-6 px-3 text-center space-y-1.5">
                  <div className="text-[12px] text-slate-700 font-medium">未检测到公开模型列表</div>
                  <div className="text-[11px] text-slate-500 leading-relaxed">
                    部分站点需要登录后查看，或在上方填入 API Key 后点「查询」拉取 /v1/models。
                  </div>
                </div>
              ) : filteredModels.length > 0 ? (
                <>
                  <div className="text-[10px] text-slate-400 pb-1">
                    {modelResult?.source === 'v1_models'
                      ? `来自 /v1/models（${modelResult.authenticatedModelCount} 个）`
                      : modelResult?.source === 'mixed'
                        ? `来自 /v1/models 与公开模型列表（共 ${modelResult.models.length} 个）`
                        : `来自站点公开模型列表（${modelResult?.pricingModelCount || 0} 个）`}
                    ，点击即可复制模型名
                  </div>
                  <div className="space-y-1">
                    {filteredModels.map(m => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => void handleCopyModel(m)}
                        className="w-full px-2.5 py-1.5 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200/70 flex items-center justify-between gap-2 text-left cursor-pointer"
                      >
                        <span className="text-[11px] font-mono text-slate-800 truncate">{m}</span>
                        {copiedModel === m ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        ) : (
                          <Copy className="w-3 h-3 text-slate-400 shrink-0" />
                        )}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <div className="py-6 text-center text-[11px] text-slate-400">没有匹配的模型</div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  if (isFullscreen && typeof document !== 'undefined') {
    return createPortal(shellContent, document.body);
  }
  return shellContent;
};
