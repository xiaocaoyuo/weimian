import React from 'react';
import { AppState, ThemeColors, WorkbenchItem } from '../types';
import {
  ChevronLeft, Code2, Paintbrush, Play, Trash2, Check,
  Copy, Download, Plus, RotateCcw, Pin, MessageSquareQuote, X, PinOff,
  Pencil, Bookmark, BookOpen, PenLine, Sparkles, Globe, Navigation2
} from 'lucide-react';
import {
  buildThemeFromPatch,
  isBeautifyWorkbenchItem,
  isWidgetWorkbenchItem,
  tryParseThemePatch,
  wrapWorkbenchWidgetHtml,
} from '../utils/workbench';
import { materializeThemeComponents, resolveComponentStyle, resolveThemeBars } from '../utils/themeStyle';
import { copyTextToClipboard, saveExportFile } from '../utils/deviceTransfer';
import { NovelReaderView } from './NovelReaderView';
import { CoWriteNovelView } from './CoWriteNovelView';
import { TarotView } from './TarotView';
import { BrowserView } from './BrowserView';
import { MotionCuesView } from './MotionCuesView';
import { MotionCuesConfig, loadMotionCuesConfig, saveMotionCuesConfig, trySyncNativeMotionOverlay } from './MotionCuesOverlay';
import { ExpandableTextarea } from './ExpandableTextarea';

interface Props {
  state: AppState;
  onApplyTheme: (theme: ThemeColors) => void;
  onApplyCustomCss: (css: string) => void;
  onResetThemeAndCss: () => void;
  onAddItem: (item: WorkbenchItem) => void;
  onRenameItem?: (id: string, nextTitle: string) => void;
  onToggleItemApplied: (id: string, applied: boolean) => void;
  onDeleteItem: (id: string) => void;
  onTogglePinWidget: (id: string) => void;
  onReferenceToChat: (item: WorkbenchItem) => void;
  onClose: () => void;
  isDrawerOpen?: boolean;
  novelReaderOpen?: boolean;
  onSetNovelReaderOpen?: (open: boolean) => void;
  novelReaderLocked?: boolean;
  onToggleNovelReaderLocked?: () => void;
  coWriteOpen?: boolean;
  onSetCoWriteOpen?: (open: boolean) => void;
  coWriteLocked?: boolean;
  onToggleCoWriteLocked?: () => void;
  tarotOpen?: boolean;
  onSetTarotOpen?: (open: boolean) => void;
  tarotLocked?: boolean;
  onToggleTarotLocked?: () => void;
  browserOpen?: boolean;
  onSetBrowserOpen?: (open: boolean) => void;
  browserLocked?: boolean;
  onToggleBrowserLocked?: () => void;
  motionCuesConfig?: MotionCuesConfig;
  onChangeMotionCuesConfig?: (next: MotionCuesConfig) => void;
}

export const WorkbenchView: React.FC<Props> = ({
  state,
  onApplyTheme,
  onApplyCustomCss,
  onResetThemeAndCss,
  onAddItem,
  onRenameItem,
  onToggleItemApplied,
  onDeleteItem,
  onTogglePinWidget,
  onReferenceToChat,
  onClose,
  isDrawerOpen = true,
  novelReaderOpen: controlledNovelReaderOpen,
  onSetNovelReaderOpen,
  novelReaderLocked: controlledNovelReaderLocked,
  onToggleNovelReaderLocked,
  coWriteOpen: controlledCoWriteOpen,
  onSetCoWriteOpen,
  coWriteLocked: controlledCoWriteLocked,
  onToggleCoWriteLocked,
  tarotOpen: controlledTarotOpen,
  onSetTarotOpen,
  tarotLocked: controlledTarotLocked,
  onToggleTarotLocked,
  browserOpen: controlledBrowserOpen,
  onSetBrowserOpen,
  browserLocked: controlledBrowserLocked,
  onToggleBrowserLocked,
  motionCuesConfig: controlledMotionCuesConfig,
  onChangeMotionCuesConfig,
}) => {
  const items = state.workbenchItems || [];
  const pinnedWidgetId = state.pinnedWidgetId || '';
  const [filter, setFilter] = React.useState<'all' | 'beautify' | 'widget'>('all');
  const [previewItem, setPreviewItem] = React.useState<WorkbenchItem | null>(null);
  const [showCreate, setShowCreate] = React.useState(false);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [toast, setToast] = React.useState<string | null>(null);
  const [renamingId, setRenamingId] = React.useState<string | null>(null);
  const [renameDraft, setRenameDraft] = React.useState('');
  const [saveThemeOpen, setSaveThemeOpen] = React.useState(false);
  const [saveThemeName, setSaveThemeName] = React.useState('');
  const [localNovelReaderOpen, setLocalNovelReaderOpen] = React.useState(false);
  const [localNovelReaderLocked, setLocalNovelReaderLocked] = React.useState(false);
  const [localCoWriteOpen, setLocalCoWriteOpen] = React.useState(false);
  const [localCoWriteLocked, setLocalCoWriteLocked] = React.useState(false);
  const [localTarotOpen, setLocalTarotOpen] = React.useState(false);
  const [localTarotLocked, setLocalTarotLocked] = React.useState(false);
  const [localBrowserOpen, setLocalBrowserOpen] = React.useState(false);
  const [localBrowserLocked, setLocalBrowserLocked] = React.useState(false);
  const [motionCuesOpen, setMotionCuesOpen] = React.useState(false);
  const [localMotionCuesConfig, setLocalMotionCuesConfig] = React.useState<MotionCuesConfig>(() => loadMotionCuesConfig());

  const motionCuesConfig = controlledMotionCuesConfig ?? localMotionCuesConfig;
  const handleChangeMotionCuesConfig = (next: MotionCuesConfig) => {
    if (onChangeMotionCuesConfig) {
      onChangeMotionCuesConfig(next);
    } else {
      setLocalMotionCuesConfig(next);
      saveMotionCuesConfig(next);
      trySyncNativeMotionOverlay(next);
    }
  };

  const TOOL_ORDER_KEY = 'weimian_library_tool_order_v1';
  const DEFAULT_TOOL_ORDER = ['novel', 'cowrite', 'tarot', 'browser', 'motion_cues'] as const;
  type BuiltinToolId = (typeof DEFAULT_TOOL_ORDER)[number];

  const [toolOrder, setToolOrder] = React.useState<BuiltinToolId[]>(() => {
    try {
      const raw = localStorage.getItem(TOOL_ORDER_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const valid = parsed.filter((id): id is BuiltinToolId =>
            (DEFAULT_TOOL_ORDER as readonly string[]).includes(String(id))
          );
          const unique = Array.from(new Set(valid));
          for (const defId of DEFAULT_TOOL_ORDER) {
            if (!unique.includes(defId)) unique.push(defId);
          }
          return unique;
        }
      }
    } catch {
      // ignore storage failure
    }
    return [...DEFAULT_TOOL_ORDER];
  });
  const [draggingToolId, setDraggingToolId] = React.useState<BuiltinToolId | null>(null);
  const toolOrderRef = React.useRef<BuiltinToolId[]>(toolOrder);
  toolOrderRef.current = toolOrder;
  const listScrollRef = React.useRef<HTMLDivElement | null>(null);
  const toolCardRefs = React.useRef<Partial<Record<BuiltinToolId, HTMLDivElement | null>>>({});
  const toolDragTimerRef = React.useRef<number | null>(null);
  const toolDraggingRef = React.useRef<BuiltinToolId | null>(null);
  const toolStartPtrRef = React.useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const toolDidDragRef = React.useRef(false);

  const persistToolOrder = React.useCallback((next: BuiltinToolId[]) => {
    try {
      localStorage.setItem(TOOL_ORDER_KEY, JSON.stringify(next));
    } catch {
      // ignore storage failure
    }
  }, []);

  const clearToolDragTimer = React.useCallback(() => {
    if (toolDragTimerRef.current) {
      window.clearTimeout(toolDragTimerRef.current);
      toolDragTimerRef.current = null;
    }
  }, []);

  const reorderToolByClientY = React.useCallback((clientY: number) => {
    const activeId = toolDraggingRef.current;
    if (!activeId) return;
    const order = toolOrderRef.current;
    const currentIdx = order.indexOf(activeId);
    if (currentIdx === -1) return;

    let targetIdx = currentIdx;
    for (let i = 0; i < order.length; i += 1) {
      if (i === currentIdx) continue;
      const el = toolCardRefs.current[order[i]];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      if (i < currentIdx && clientY < midY) {
        targetIdx = i;
        break;
      }
      if (i > currentIdx && clientY > midY) {
        targetIdx = i;
      }
    }

    if (targetIdx !== currentIdx) {
      const next = [...order];
      const [moved] = next.splice(currentIdx, 1);
      next.splice(targetIdx, 0, moved);
      toolOrderRef.current = next;
      setToolOrder(next);
    }
  }, []);

  const finishToolDrag = React.useCallback(() => {
    clearToolDragTimer();
    const activeId = toolDraggingRef.current;
    if (!activeId) return;
    toolDraggingRef.current = null;
    setDraggingToolId(null);
    persistToolOrder(toolOrderRef.current);
    window.setTimeout(() => {
      toolDidDragRef.current = false;
    }, 140);
  }, [clearToolDragTimer, persistToolOrder]);

  const startToolDragNow = React.useCallback((toolId: BuiltinToolId) => {
    clearToolDragTimer();
    toolDraggingRef.current = toolId;
    toolDidDragRef.current = true;
    setDraggingToolId(toolId);
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(15);
      } catch {
        // ignore
      }
    }
  }, [clearToolDragTimer]);

  // 移动端必须在非 passive 的 touchmove 中 preventDefault，才能真正阻断外层列表联动滚动
  React.useEffect(() => {
    const container = listScrollRef.current;
    const onNativeTouchMove = (e: TouchEvent) => {
      if (!toolDraggingRef.current) return;
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      const touch = e.touches[0];
      if (touch) {
        reorderToolByClientY(touch.clientY);
      }
    };
    const onNativeTouchEnd = () => {
      if (toolDraggingRef.current) {
        finishToolDrag();
      } else {
        clearToolDragTimer();
      }
    };
    const onWindowPointerMove = (e: PointerEvent) => {
      if (!toolDraggingRef.current) return;
      if (e.pointerType === 'touch') return;
      e.preventDefault();
      reorderToolByClientY(e.clientY);
    };
    const onWindowPointerUp = () => {
      if (toolDraggingRef.current) {
        finishToolDrag();
      } else {
        clearToolDragTimer();
      }
    };

    if (container) {
      container.addEventListener('touchmove', onNativeTouchMove, { passive: false });
    }
    window.addEventListener('touchend', onNativeTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onNativeTouchEnd, { passive: true });
    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('pointercancel', onWindowPointerUp);
    return () => {
      clearToolDragTimer();
      if (container) {
        container.removeEventListener('touchmove', onNativeTouchMove);
      }
      window.removeEventListener('touchend', onNativeTouchEnd);
      window.removeEventListener('touchcancel', onNativeTouchEnd);
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('pointercancel', onWindowPointerUp);
    };
  }, [clearToolDragTimer, finishToolDrag, reorderToolByClientY]);

  const handleToolPointerDown = (toolId: BuiltinToolId, e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if ((e.target as HTMLElement | null)?.closest('button')) return;
    toolStartPtrRef.current = { x: e.clientX, y: e.clientY };
    toolDidDragRef.current = false;
    clearToolDragTimer();

    const pointerId = e.pointerId;
    const targetEl = e.currentTarget;
    toolDragTimerRef.current = window.setTimeout(() => {
      startToolDragNow(toolId);
      try {
        targetEl.setPointerCapture(pointerId);
      } catch {
        // ignore pointer capture failure
      }
    }, 220);
  };

  const handleToolPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!toolDraggingRef.current) {
      const dx = e.clientX - toolStartPtrRef.current.x;
      const dy = e.clientY - toolStartPtrRef.current.y;
      if (Math.hypot(dx, dy) > 10) {
        clearToolDragTimer();
      }
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    reorderToolByClientY(e.clientY);
  };

  const handleToolPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    finishToolDrag();
  };
  const novelReaderOpen = controlledNovelReaderOpen ?? localNovelReaderOpen;
  const setNovelReaderOpen = onSetNovelReaderOpen ?? setLocalNovelReaderOpen;
  const novelReaderLocked = controlledNovelReaderLocked ?? localNovelReaderLocked;
  const handleToggleNovelReaderLocked =
    onToggleNovelReaderLocked ?? (() => setLocalNovelReaderLocked(prev => !prev));
  const coWriteOpen = controlledCoWriteOpen ?? localCoWriteOpen;
  const setCoWriteOpen = onSetCoWriteOpen ?? setLocalCoWriteOpen;
  const coWriteLocked = controlledCoWriteLocked ?? localCoWriteLocked;
  const handleToggleCoWriteLocked =
    onToggleCoWriteLocked ?? (() => setLocalCoWriteLocked(prev => !prev));
  const tarotOpen = controlledTarotOpen ?? localTarotOpen;
  const setTarotOpen = onSetTarotOpen ?? setLocalTarotOpen;
  const tarotLocked = controlledTarotLocked ?? localTarotLocked;
  const handleToggleTarotLocked =
    onToggleTarotLocked ?? (() => setLocalTarotLocked(prev => !prev));
  const browserOpen = controlledBrowserOpen ?? localBrowserOpen;
  const setBrowserOpen = onSetBrowserOpen ?? setLocalBrowserOpen;
  const browserLocked = controlledBrowserLocked ?? localBrowserLocked;
  const handleToggleBrowserLocked =
    onToggleBrowserLocked ?? (() => setLocalBrowserLocked(prev => !prev));

  const [newTitle, setNewTitle] = React.useState('');
  const [newKind, setNewKind] = React.useState<'beautify' | 'widget'>('beautify');
  const [newLang, setNewLang] = React.useState<'theme' | 'css' | 'html' | 'js'>('theme');
  const [newContent, setNewContent] = React.useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const handleSaveCurrentBeautify = (e?: React.FormEvent) => {
    e?.preventDefault();
    const title = saveThemeName.trim() || newTitle.trim() || `我的美化方案 ${new Date().toLocaleDateString()}`;
    let themeSnapshot: ThemeColors;
    try {
      themeSnapshot = JSON.parse(JSON.stringify(materializeThemeComponents(state.theme))) as ThemeColors;
    } catch {
      themeSnapshot = materializeThemeComponents(state.theme);
    }
    const created: WorkbenchItem = {
      id: `wb_theme_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      characterName: '当前美化',
      title,
      kind: 'beautify',
      language: 'theme',
      content: JSON.stringify(themeSnapshot, null, 2),
      themePatch: themeSnapshot,
      customCss: state.appliedWorkbenchCss || '',
      applied: true,
      createdAt: Date.now(),
    };
    onAddItem(created);
    setSaveThemeName('');
    setNewTitle('');
    setSaveThemeOpen(false);
    setShowCreate(false);
    showToast(`已保存美化「${title}」`);
  };

  const handleCommitRename = (id: string) => {
    const clean = renameDraft.trim();
    if (!clean) {
      setRenamingId(null);
      return;
    }
    onRenameItem?.(id, clean);
    setRenamingId(null);
    showToast(`已重命名为「${clean}」`);
  };

  const filteredItems = items.filter(item => {
    if (filter === 'all') return true;
    if (filter === 'beautify') return isBeautifyWorkbenchItem(item);
    return !isBeautifyWorkbenchItem(item);
  });

  const handleApply = (item: WorkbenchItem) => {
    const parsedPatch = item.themePatch || tryParseThemePatch(item.content);
    if (parsedPatch) {
      const nextTheme = buildThemeFromPatch(state.theme, parsedPatch);
      onApplyTheme(nextTheme);
      if (item.customCss !== undefined) {
        onApplyCustomCss(item.customCss);
      }
      onToggleItemApplied(item.id, true);
      showToast(`已将「${item.title}」主题配色应用到当前界面`);
      return;
    }

    const lang = item.language.toLowerCase();
    if (lang === 'css') {
      onApplyCustomCss(item.content);
      onToggleItemApplied(item.id, true);
      showToast(`已注入「${item.title}」界面样式到当前应用`);
      return;
    }

    if (lang === 'html') {
      const styleMatches = Array.from(item.content.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi))
        .map(m => m[1]?.trim())
        .filter(Boolean);
      if (styleMatches.length > 0 && isBeautifyWorkbenchItem(item)) {
        onApplyCustomCss(styleMatches.join('\n\n'));
        onToggleItemApplied(item.id, true);
        showToast(`已提取「${item.title}」中的样式应用到当前界面`);
        return;
      }
    }

    if (isWidgetWorkbenchItem(item)) {
      setPreviewItem(item);
    } else {
      handleCopy(item);
    }
  };

  const handleCopy = async (item: WorkbenchItem) => {
    const ok = await copyTextToClipboard(item.content, `已复制「${item.title}」`);
    if (ok) {
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 1600);
    } else {
      showToast('剪贴板复制失败');
    }
  };

  const handleDownload = async (item: WorkbenchItem) => {
    const extMap: Record<string, string> = {
      theme: 'json',
      json: 'json',
      css: 'css',
      html: 'html',
      svg: 'svg',
      js: 'js',
      javascript: 'js',
      python: 'py',
      typescript: 'ts',
    };
    const ext = extMap[item.language.toLowerCase()] || item.language || 'txt';
    const safeName = item.title.replace(/[^\u4e00-\u9fa5a-zA-Z0-9_-]/g, '_');
    const filename = safeName.endsWith(`.${ext}`) ? safeName : `${safeName}.${ext}`;
    const res = await saveExportFile({
      filename,
      content: item.content,
      mimeType: ext === 'json' ? 'application/json' : 'text/plain',
    });
    showToast(res.detail);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;
    let themePatch: Partial<ThemeColors> | undefined;
    if (newLang === 'theme') {
      themePatch = tryParseThemePatch(newContent);
      if (!themePatch) {
        showToast('主题 JSON 格式或配色字段有误，请检查括号与引号');
        return;
      }
    }
    const created: WorkbenchItem = {
      id: `wb_${Date.now()}`,
      characterName: '自定义',
      title: newTitle.trim() || (newKind === 'beautify' ? '自定义界面方案' : '自定义桌面组件'),
      kind: newKind,
      language: newLang,
      content: newContent.trim(),
      themePatch,
      createdAt: Date.now(),
    };
    onAddItem(created);
    setNewTitle('');
    setNewContent('');
    setShowCreate(false);
    showToast('已保存至库');
  };

  const bars = resolveThemeBars(state.theme);
  const drawerStyle = resolveComponentStyle(state.theme, 'homeLibraryDrawer');
  const cardStyle = resolveComponentStyle(state.theme, 'homeLibraryCard');
  // 外层抽屉本身已有 backdrop-filter 模糊；卡片内再嵌套 7+ 层 backdrop-filter 在安卓 WebView + 滚动容器下会触发 GPU 裁切导致下部卡片消失
  const cardSafeBoxStyle: React.CSSProperties = {
    ...cardStyle.boxStyle,
    backdropFilter: 'none',
    WebkitBackdropFilter: 'none',
  };

  if (coWriteOpen) {
    return (
      <CoWriteNovelView
        state={state}
        isActive={isDrawerOpen}
        locked={coWriteLocked}
        onToggleLock={handleToggleCoWriteLocked}
        onExitDrawer={onClose}
        onClose={() => {
          if (coWriteLocked) {
            onClose();
          } else {
            setCoWriteOpen(false);
          }
        }}
      />
    );
  }

  if (tarotOpen) {
    return (
      <TarotView
        state={state}
        isActive={isDrawerOpen}
        locked={tarotLocked}
        onToggleLock={handleToggleTarotLocked}
        onExitDrawer={onClose}
        onClose={() => {
          if (tarotLocked) {
            onClose();
          } else {
            setTarotOpen(false);
          }
        }}
      />
    );
  }

  if (novelReaderOpen) {
    return (
      <NovelReaderView
        apiConfig={state.apiConfig}
        isActive={isDrawerOpen}
        locked={novelReaderLocked}
        onToggleLock={handleToggleNovelReaderLocked}
        onExitDrawer={onClose}
        onClose={() => {
          if (novelReaderLocked) {
            onClose();
          } else {
            setNovelReaderOpen(false);
          }
        }}
      />
    );
  }

  if (browserOpen) {
    return (
      <BrowserView
        isActive={isDrawerOpen}
        locked={browserLocked}
        onToggleLock={handleToggleBrowserLocked}
        onExitDrawer={onClose}
        onClose={() => {
          if (browserLocked) {
            onClose();
          } else {
            setBrowserOpen(false);
          }
        }}
      />
    );
  }

  if (motionCuesOpen) {
    return (
      <MotionCuesView
        isActive={isDrawerOpen}
        config={motionCuesConfig}
        onChangeConfig={handleChangeMotionCuesConfig}
        onClose={() => setMotionCuesOpen(false)}
      />
    );
  }

  const drawerRadius = drawerStyle.config.radiusPx ?? 24;

  return (
    <div
      data-ui-component="homeLibraryDrawer"
      className="flex flex-col h-full min-h-0 w-full m-0 relative overflow-hidden transition-colors"
      style={{
        ...drawerStyle.surfaceStyle,
        borderLeft: 'none',
        borderTop: 'none',
        borderBottom: 'none',
        borderTopLeftRadius: '0px',
        borderBottomLeftRadius: '0px',
        borderTopRightRadius: `${drawerRadius}px`,
        borderBottomRightRadius: `${drawerRadius}px`,
        color: drawerStyle.textColor,
      }}
    >
      {/* 头部 */}
      <header
        className="px-3 py-3 flex items-center justify-between shrink-0 transition-colors border-b border-white/30"
        style={{
          color: drawerStyle.textColor,
        }}
      >
        <button
          type="button"
          onClick={onClose}
          className="min-w-[44px] min-h-[44px] -ml-1 px-2 flex items-center gap-1 hover:opacity-80 cursor-pointer"
          style={{ color: drawerStyle.textColor }}
        >
          <ChevronLeft className="w-5 h-5" />
          <span className="text-sm font-medium">返回</span>
        </button>
        <div className="text-[15px] font-semibold" style={{ color: drawerStyle.textColor }}>库</div>
        <button
          type="button"
          onClick={() => setShowCreate(!showCreate)}
          className="min-h-[36px] px-3 rounded-xl bg-slate-900/85 hover:bg-slate-800 text-white text-xs font-medium flex items-center gap-1 cursor-pointer backdrop-blur-md"
        >
          <Plus className="w-3.5 h-3.5" /> 新建
        </button>
      </header>

      {toast && (
        <div className="mx-3.5 mt-2.5 px-3 py-2 rounded-xl bg-slate-900/90 text-white text-xs text-center shadow-md shrink-0">
          {toast}
        </div>
      )}

      {/* 筛选与全局重置栏 */}
      <div
        className="px-3 py-2.5 flex items-center justify-between gap-2 shrink-0 transition-colors border-b border-white/25 overflow-x-auto"
        style={{ color: drawerStyle.textColor }}
      >
        <div className="flex items-center gap-0.5 p-1 rounded-xl bg-slate-900/[0.06] shrink-0">
          {([
            { id: 'all', label: `全部 (${items.length})` },
            { id: 'beautify', label: '样式' },
            { id: 'widget', label: '组件' },
          ] as const).map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                filter === t.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {(filter === 'beautify' || filter === 'all') ? (
          <button
            type="button"
            onClick={() => {
              setSaveThemeOpen(v => !v);
              setShowCreate(false);
            }}
            className="px-2.5 py-1.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-[11px] font-medium flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Bookmark className="w-3 h-3" /> 保存当前美化
          </button>
        ) : (state.appliedWorkbenchCss || pinnedWidgetId) ? (
          <button
            type="button"
            onClick={() => {
              onResetThemeAndCss();
              if (pinnedWidgetId) onTogglePinWidget(pinnedWidgetId);
              showToast('已还原库界面注入与固定组件');
            }}
            className="px-2.5 py-1.5 rounded-xl border text-[11px] font-medium flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap hover:text-rose-600"
            style={bars.inputStyle}
          >
            <RotateCcw className="w-3 h-3" /> 还原默认
          </button>
        ) : null}
      </div>

      {/* 保存当前全部美化表单 */}
      {saveThemeOpen && (
        <form onSubmit={handleSaveCurrentBeautify} className="p-3.5 border-b border-white/55 bg-white/95 space-y-2.5 shrink-0">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={saveThemeName}
              onChange={e => setSaveThemeName(e.target.value)}
              placeholder="输入美化方案名称"
              autoFocus
              className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white text-slate-900 outline-none focus:border-slate-400"
            />
            <button
              type="submit"
              className="px-3.5 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-medium cursor-pointer shrink-0"
            >
              保存
            </button>
            <button
              type="button"
              onClick={() => setSaveThemeOpen(false)}
              className="px-2.5 py-2 rounded-xl bg-slate-100 text-slate-600 text-xs cursor-pointer shrink-0"
            >
              取消
            </button>
          </div>
          {(state.appliedWorkbenchCss || pinnedWidgetId) && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  onResetThemeAndCss();
                  if (pinnedWidgetId) onTogglePinWidget(pinnedWidgetId);
                  showToast('已还原库界面注入与固定组件');
                }}
                className="text-[11px] text-slate-500 hover:text-rose-600 flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> 还原默认界面
              </button>
            </div>
          )}
        </form>
      )}

      {/* 手动新建表单 */}
      {showCreate && (
        <form onSubmit={handleCreateSubmit} className="p-3.5 border-b border-white/55 bg-white/95 space-y-2.5 shrink-0 max-h-[55vh] overflow-y-auto">
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={newTitle}
              onChange={e => setNewTitle(e.target.value)}
              placeholder="材料名称"
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white text-slate-900 outline-none focus:border-slate-400"
            />
            <select
              value={newLang}
              onChange={e => {
                const v = e.target.value as 'theme' | 'css' | 'html' | 'js';
                setNewLang(v);
                setNewKind(v === 'theme' || v === 'css' ? 'beautify' : 'widget');
              }}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white text-slate-900 outline-none"
            >
              <option value="theme">主题配色方案 (JSON)</option>
              <option value="css">界面样式补丁 (CSS)</option>
              <option value="html">屏幕交互组件 (HTML)</option>
              <option value="js">互动脚本组件 (JS)</option>
            </select>
          </div>
          <ExpandableTextarea
            modalTitle="编辑组件 / 主题代码"
            rows={4}
            value={newContent}
            onChange={e => setNewContent(e.target.value)}
            placeholder={
              newLang === 'theme'
                ? '{"gradientStart":"#fbcfe8","gradientEnd":"#bfdbfe","userBubbleColor":"#ec4899"}'
                : newLang === 'css'
                ? '.wechat-app-shell { filter: saturate(1.06); }'
                : '<div style="padding:12px;font-family:sans-serif">我的小组件</div>'
            }
            className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 bg-white text-slate-900 outline-none focus:border-slate-400"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => handleSaveCurrentBeautify()}
              className="px-3.5 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 text-xs font-medium flex items-center gap-1 cursor-pointer"
            >
              <Bookmark className="w-3.5 h-3.5" /> 保存当前美化
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-100 text-slate-600 text-xs cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-medium cursor-pointer"
              >
                保存到库
              </button>
            </div>
          </div>
        </form>
      )}

      {/* 材料列表 */}
      <div
        ref={listScrollRef}
        onScroll={() => {
          if (!toolDraggingRef.current) clearToolDragTimer();
        }}
        className={`flex-1 min-h-0 px-4 pt-3.5 pb-12 space-y-3 overscroll-contain ${draggingToolId ? 'overflow-hidden' : 'overflow-y-auto'}`}
        style={{
          touchAction: draggingToolId ? 'none' : 'pan-y',
          WebkitOverflowScrolling: 'touch',
        }}
      >
        {(filter === 'widget' || filter === 'all') && (
          <>
            {toolOrder.map(toolId => {
              const isDraggingThis = draggingToolId === toolId;
              const toolConfig =
                toolId === 'novel'
                  ? {
                      title: 'TXT 小说阅读器',
                      actionLabel: '打开',
                      icon: <BookOpen className="w-5 h-5" />,
                      onOpen: () => setNovelReaderOpen(true),
                    }
                  : toolId === 'cowrite'
                    ? {
                        title: '共写小说',
                        actionLabel: '进入',
                        icon: <PenLine className="w-5 h-5" />,
                        onOpen: () => setCoWriteOpen(true),
                      }
                    : toolId === 'tarot'
                      ? {
                          title: '仲夏之子塔罗',
                          actionLabel: '抽牌',
                          icon: <Sparkles className="w-5 h-5" />,
                          onOpen: () => setTarotOpen(true),
                        }
                      : toolId === 'browser'
                        ? {
                            title: 'API快捷查询',
                            actionLabel: '打开',
                            icon: <Globe className="w-5 h-5" />,
                            onOpen: () => setBrowserOpen(true),
                          }
                        : {
                            title: '防晕车',
                            actionLabel: motionCuesConfig.enabled ? '已开' : '打开',
                            icon: <Navigation2 className="w-5 h-5" />,
                            onOpen: () => setMotionCuesOpen(true),
                          };

              return (
                <div
                  key={toolId}
                  ref={el => {
                    toolCardRefs.current[toolId] = el;
                  }}
                  data-ui-component="homeLibraryCard"
                  data-no-lib-swipe="true"
                  onPointerDown={e => handleToolPointerDown(toolId, e)}
                  onPointerMove={handleToolPointerMove}
                  onPointerUp={handleToolPointerEnd}
                  onPointerCancel={handleToolPointerEnd}
                  onContextMenu={e => {
                    if (draggingToolId) e.preventDefault();
                  }}
                  className={`w-full shadow-xs flex items-center justify-between gap-2.5 transition-all select-none shrink-0 ${
                    isDraggingThis ? 'scale-[1.03] shadow-xl relative z-20 opacity-95 ring-2 ring-slate-900/25' : ''
                  }`}
                  style={{
                    ...cardSafeBoxStyle,
                    color: cardStyle.textColor,
                    touchAction: isDraggingThis ? 'none' : 'pan-y',
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-slate-900/10 flex items-center justify-center shrink-0" style={{ color: cardStyle.textColor }}>
                      {toolConfig.icon}
                    </div>
                    <div className="text-[13px] font-semibold truncate">{toolConfig.title}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (toolDidDragRef.current) return;
                      toolConfig.onOpen();
                    }}
                    className="px-3.5 py-2 rounded-2xl bg-slate-900/85 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer shrink-0"
                  >
                    {toolConfig.actionLabel}
                  </button>
                </div>
              );
            })}
          </>
        )}

        {filteredItems.length === 0 ? (
          <div className="py-12 text-center space-y-2.5 px-6">
            <div className="w-12 h-12 rounded-2xl bg-white/30 mx-auto flex items-center justify-center opacity-60">
              <Code2 className="w-6 h-6" />
            </div>
            <div className="text-sm font-medium opacity-75">库中暂无材料</div>
          </div>
        ) : (
          filteredItems.map(item => {
            const isBeautify = isBeautifyWorkbenchItem(item);
            const isWidget = isWidgetWorkbenchItem(item);
            const isPinned = pinnedWidgetId === item.id;

            return (
              <div
                key={item.id}
                data-ui-component="homeLibraryCard"
                className="w-full shadow-xs space-y-3 transition-all shrink-0"
                style={{
                  ...cardSafeBoxStyle,
                  color: cardStyle.textColor,
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 ${
                        isBeautify ? 'bg-rose-500/10 text-rose-600' : 'bg-slate-900/5 text-slate-700'
                      }`}
                    >
                      {isBeautify ? <Paintbrush className="w-4 h-4" /> : <Code2 className="w-4 h-4" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      {renamingId === item.id ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={renameDraft}
                            onChange={e => setRenameDraft(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') handleCommitRename(item.id);
                              if (e.key === 'Escape') setRenamingId(null);
                            }}
                            autoFocus
                            className="flex-1 min-w-0 px-2.5 py-1 text-xs rounded-lg border border-slate-300 bg-white outline-none focus:border-slate-500"
                          />
                          <button
                            type="button"
                            onClick={() => handleCommitRename(item.id)}
                            className="p-1.5 rounded-lg bg-slate-900 text-white cursor-pointer"
                            aria-label="确认名称"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingId(null)}
                            className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"
                            aria-label="取消"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="text-[13px] font-semibold text-slate-900 truncate">
                            {item.title}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                            {item.characterName || 'TA'} · {item.language.toUpperCase()}
                            {item.applied ? ' · 已应用' : ''}
                            {isPinned ? ' · 已固定屏幕' : ''}
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    {onRenameItem && renamingId !== item.id && (
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(item.id);
                          setRenameDraft(item.title);
                        }}
                        className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                        aria-label="修改名称"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleCopy(item)}
                      className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                      aria-label="复制内容"
                    >
                      {copiedId === item.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownload(item)}
                      className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                      aria-label="导出文件"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteItem(item.id)}
                      className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      aria-label="删除"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* 精简代码摘要 */}
                <pre className="text-[10px] font-mono bg-slate-900/[0.04] border border-slate-900/5 rounded-2xl p-3 max-h-20 overflow-hidden text-slate-600 leading-relaxed whitespace-pre-wrap break-all">
                  {item.content.slice(0, 200)}
                  {item.content.length > 200 ? '...' : ''}
                </pre>

                {/* 核心动作栏：应用 / 固定屏幕 / 预览 / 引用到聊天 */}
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onReferenceToChat(item)}
                    className="min-h-[36px] px-3.5 py-1.5 rounded-2xl bg-slate-900/5 hover:bg-slate-900/10 text-slate-800 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <MessageSquareQuote className="w-3.5 h-3.5" /> 引用到聊天
                  </button>

                  {(item.themePatch || item.language.toLowerCase() === 'css' || item.language.toLowerCase() === 'theme' || Boolean(tryParseThemePatch(item.content))) && (
                    <button
                      type="button"
                      onClick={() => handleApply(item)}
                      className="min-h-[36px] px-3.5 py-1.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
                    >
                      <Paintbrush className="w-3.5 h-3.5" /> 应用到应用
                    </button>
                  )}

                  {isWidget && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          onTogglePinWidget(item.id);
                          showToast(isPinned ? '已取消屏幕固定' : `已将「${item.title}」固定到微信屏幕`);
                        }}
                        className={`min-h-[36px] px-3.5 py-1.5 rounded-2xl text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                          isPinned
                            ? 'bg-white/45 hover:bg-white/75 backdrop-blur-md border border-slate-300/80 text-slate-900'
                            : 'bg-slate-900 hover:bg-slate-800 text-white'
                        }`}
                      >
                        {isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                        {isPinned ? '取消固定' : '固定到屏幕'}
                      </button>

                      <button
                        type="button"
                        onClick={() => setPreviewItem(item)}
                        className="min-h-[36px] px-3.5 py-1.5 rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" /> 预览
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* 沙盒预览浮层 */}
      {previewItem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden flex flex-col h-[80vh]">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <div className="text-sm font-semibold text-slate-800 truncate">{previewItem.title}</div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <iframe
              title={previewItem.title}
              sandbox="allow-scripts allow-forms allow-modals"
              srcDoc={wrapWorkbenchWidgetHtml(previewItem)}
              className="flex-1 w-full border-0 bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
};
