import React from 'react';
import {
  ChevronLeft,
  Plus,
  Trash2,
  Pencil,
  Check,
  X,
  Globe,
  Lock,
  Unlock,
  ExternalLink,
  Copy,
} from 'lucide-react';
import {
  BrowserBookmark,
  extractHostname,
  formatBookmarkBadgeText,
  getBookmarkBadgeColor,
  isSameBrowserUrl,
  loadBrowserBookmarks,
  normalizeBrowserUrl,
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

type ShellBridgeWindow = Window & {
  AndroidBridge?: {
    openUrl?: (url: string) => void;
    openExternalUrl?: (url: string) => void;
    openBrowser?: (url: string) => void;
  };
  WeimianNativeFiles?: {
    openUrl?: (url: string) => void;
  };
  plus?: {
    runtime?: {
      openURL?: (url: string, errorCB?: () => void) => void;
    };
  };
};

function isAndroidWebViewShell(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const w = typeof window !== 'undefined' ? (window as ShellBridgeWindow) : undefined;
  if (/Android/i.test(ua) && /;\s*wv\b/i.test(ua)) return true;
  if (w && (w.Capacitor || w.AndroidBridge || w.WeimianNativeFiles || w.plus)) return true;
  return false;
}

function tryOpenViaNativeOrWebView(safeUrl: string): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as ShellBridgeWindow;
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
    // fall through to standard navigation
  }
  if (isAndroidWebViewShell()) {
    window.location.href = safeUrl;
    return true;
  }
  return false;
}

export const BrowserView: React.FC<Props> = ({
  onClose,
  isActive = true,
  locked = false,
  onToggleLock,
  onExitDrawer,
}) => {
  const [items, setItems] = React.useState<BrowserBookmark[]>(() => loadBrowserBookmarks());
  const [showAdd, setShowAdd] = React.useState(false);
  const [draftTitle, setDraftTitle] = React.useState('');
  const [draftUrl, setDraftUrl] = React.useState('');

  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editTitle, setEditTitle] = React.useState('');
  const [editUrl, setEditUrl] = React.useState('');

  const [toast, setToast] = React.useState<string | null>(null);
  const timerRef = React.useRef<number | null>(null);

  const showToast = React.useCallback((msg: string) => {
    setToast(msg);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setToast(null);
      timerRef.current = null;
    }, 2000);
  }, []);

  React.useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const persist = React.useCallback((next: BrowserBookmark[]) => {
    setItems(next);
    saveBrowserBookmarks(next);
  }, []);

  const handleBack = React.useCallback(() => {
    if (editingId) {
      setEditingId(null);
      return;
    }
    if (showAdd) {
      setShowAdd(false);
      return;
    }
    if (locked && onExitDrawer) onExitDrawer();
    else onClose();
  }, [editingId, showAdd, locked, onExitDrawer, onClose]);

  useBackHandler(isActive, handleBack, 94);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeBrowserUrl(draftUrl);
    if (!normalized.ok) {
      showToast(normalized.error);
      return;
    }
    if (items.some(it => isSameBrowserUrl(it.url, normalized.url))) {
      showToast('已存在');
      return;
    }
    const created: BrowserBookmark = {
      id: `bm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: draftTitle.trim() || normalized.hostname,
      url: normalized.url,
      createdAt: Date.now(),
    };
    persist([created, ...items]);
    setDraftTitle('');
    setDraftUrl('');
    setShowAdd(false);
    showToast('已保存');
  };

  const handleStartEdit = (item: BrowserBookmark) => {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditUrl(item.url);
    setShowAdd(false);
  };

  const handleSaveEdit = (e: React.FormEvent, id: string) => {
    e.preventDefault();
    const normalized = normalizeBrowserUrl(editUrl);
    if (!normalized.ok) {
      showToast(normalized.error);
      return;
    }
    if (items.some(it => it.id !== id && isSameBrowserUrl(it.url, normalized.url))) {
      showToast('网址已存在');
      return;
    }
    const next = items.map(it =>
      it.id === id
        ? {
            ...it,
            title: editTitle.trim() || normalized.hostname,
            url: normalized.url,
          }
        : it
    );
    persist(next);
    setEditingId(null);
    showToast('已修改');
  };

  const handleDelete = (id: string) => {
    persist(items.filter(it => it.id !== id));
    if (editingId === id) setEditingId(null);
    showToast('已删除');
  };

  return (
    <div
      data-no-lib-swipe
      className="flex flex-col h-full w-full text-slate-900 overflow-hidden bg-white/20 backdrop-blur-3xl"
      style={{
        WebkitBackdropFilter: 'blur(64px)',
        backdropFilter: 'blur(64px)',
      }}
    >
      <header className="shrink-0 h-12 px-3 flex items-center justify-between border-b border-white/30 bg-white/10">
        <button
          type="button"
          onClick={() => {
            if (locked && onExitDrawer) onExitDrawer();
            else onClose();
          }}
          className="min-w-[44px] h-9 -ml-1 px-1.5 flex items-center gap-0.5 text-[14px] font-medium text-slate-800 hover:opacity-75 cursor-pointer shrink-0"
        >
          <ChevronLeft className="w-5 h-5" />
          <span>返回</span>
        </button>

        <div className="flex items-center gap-1.5 min-w-0">
          <Globe className="w-4 h-4 text-slate-800 shrink-0" />
          <span className="text-[15px] font-semibold text-slate-900 truncate">API快捷查询</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onToggleLock && (
            <button
              type="button"
              onClick={onToggleLock}
              aria-label={locked ? '解锁' : '锁定'}
              className={`w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
                locked ? 'bg-slate-900 text-white' : 'bg-white/40 text-slate-700 hover:bg-white/60'
              }`}
            >
              {locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setShowAdd(v => !v);
              setEditingId(null);
            }}
            className="h-8 px-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-white text-xs font-medium flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>添加</span>
          </button>
        </div>
      </header>

      {toast && (
        <div className="shrink-0 mx-4 mt-2.5 px-3 py-1.5 rounded-xl bg-slate-900/90 text-white text-xs text-center shadow-sm">
          {toast}
        </div>
      )}

      {showAdd && (
        <form
          onSubmit={handleAddSubmit}
          className="shrink-0 mx-4 mt-3 p-3.5 rounded-2xl bg-white/35 backdrop-blur-md border border-white/45 space-y-2.5"
        >
          <input
            type="text"
            value={draftTitle}
            onChange={e => setDraftTitle(e.target.value)}
            placeholder="名称"
            className="w-full px-3 py-2 text-[13px] rounded-xl bg-white/65 border border-white/60 text-slate-900 placeholder:text-slate-500 outline-none focus:bg-white/85"
          />
          <input
            type="text"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={draftUrl}
            onChange={e => setDraftUrl(e.target.value)}
            placeholder="网址"
            required
            className="w-full px-3 py-2 text-[13px] rounded-xl bg-white/65 border border-white/60 text-slate-900 placeholder:text-slate-500 outline-none focus:bg-white/85"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-3.5 py-1.5 rounded-xl bg-white/50 hover:bg-white/70 text-slate-700 text-xs font-medium cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer"
            >
              保存
            </button>
          </div>
        </form>
      )}

      <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-2.5">
        {items.length === 0 ? (
          <div className="py-20 text-center text-xs text-slate-700/70">暂无保存</div>
        ) : (
          items.map(item => {
            const host = extractHostname(item.url);
            const isEditing = editingId === item.id;
            const normalized = normalizeBrowserUrl(item.url);
            const safeUrl = normalized.ok ? normalized.url : '';
            const isShell = isAndroidWebViewShell();

            return (
              <div
                key={item.id}
                className="rounded-2xl bg-white/35 backdrop-blur-md border border-white/45 p-3 shadow-2xs"
              >
                {isEditing ? (
                  <form onSubmit={e => handleSaveEdit(e, item.id)} className="space-y-2">
                    <input
                      type="text"
                      value={editTitle}
                      onChange={e => setEditTitle(e.target.value)}
                      placeholder="名称"
                      autoFocus
                      className="w-full px-3 py-1.5 text-[13px] rounded-xl bg-white/70 border border-white/60 text-slate-900 outline-none focus:bg-white/90"
                    />
                    <input
                      type="text"
                      inputMode="url"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      value={editUrl}
                      onChange={e => setEditUrl(e.target.value)}
                      placeholder="网址"
                      required
                      className="w-full px-3 py-1.5 text-[13px] rounded-xl bg-white/70 border border-white/60 text-slate-900 outline-none focus:bg-white/90"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-3 py-1 rounded-xl bg-white/50 text-slate-700 text-xs flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3 h-3" /> 取消
                      </button>
                      <button
                        type="submit"
                        className="px-3 py-1 rounded-xl bg-slate-900 text-white text-xs font-medium flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3 h-3" /> 保存
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex items-center gap-2.5">
                    <a
                      href={safeUrl || '#'}
                      {...(!isShell && safeUrl ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                      onClick={e => {
                        if (!safeUrl) {
                          e.preventDefault();
                          showToast('网址无效');
                          return;
                        }
                        if (tryOpenViaNativeOrWebView(safeUrl)) {
                          e.preventDefault();
                        }
                      }}
                      className="flex-1 min-w-0 flex items-center gap-2.5 cursor-pointer"
                    >
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center text-[14px] font-bold shrink-0 ${getBookmarkBadgeColor(
                          host
                        )}`}
                      >
                        {formatBookmarkBadgeText(item.title, item.url)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-semibold text-slate-900 truncate flex items-center gap-1">
                          <span className="truncate">{item.title}</span>
                          <ExternalLink className="w-3 h-3 text-slate-600/80 shrink-0" />
                        </div>
                        <div className="text-[11px] text-slate-700/80 truncate">{item.url}</div>
                      </div>
                    </a>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void copyTextToClipboard(item.url, '已复制')}
                        aria-label="复制"
                        className="w-8 h-8 rounded-xl bg-white/40 hover:bg-white/70 text-slate-700 flex items-center justify-center cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartEdit(item)}
                        aria-label="修改"
                        className="w-8 h-8 rounded-xl bg-white/40 hover:bg-white/70 text-slate-700 flex items-center justify-center cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(item.id)}
                        aria-label="删除"
                        className="w-8 h-8 rounded-xl bg-white/40 hover:bg-rose-500/80 hover:text-white text-slate-700 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
