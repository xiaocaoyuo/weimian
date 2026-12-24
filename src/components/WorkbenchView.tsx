import React from 'react';
import { AppState, ThemeColors, WorkbenchItem } from '../types';
import {
  ChevronLeft, Code2, Paintbrush, Play, Trash2, Check,
  Copy, Download, Plus, RotateCcw, Pin, MessageSquareQuote, X, PinOff,
  Pencil, Bookmark, BookOpen, PenLine, Sparkles, Globe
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

  const drawerRadius = drawerStyle.config.radiusPx ?? 24;

  return (
    <div
      data-ui-component="homeLibraryDrawer"
      className="flex flex-col h-full w-full m-0 relative overflow-hidden transition-colors"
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
        <div className="mx-3.5 mt-2.5 px-3 py-2 rounded-xl bg-slate-900/90 text-white text-xs text-center shadow-md">
          {toast}
        </div>
      )}

      {/* 筛选与全局重置栏 */}
      <div
        className="px-3.5 py-2.5 flex items-center justify-between gap-2 shrink-0 transition-colors border-b border-white/25"
        style={{ color: drawerStyle.textColor }}
      >
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-900/[0.05]">
          {([
            { id: 'all', label: `全部 (${items.length})` },
            { id: 'beautify', label: '界面样式' },
            { id: 'widget', label: '组件与代码' },
          ] as const).map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-all cursor-pointer ${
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
            className="px-2.5 py-1.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-[11px] font-medium flex items-center gap-1 cursor-pointer shrink-0"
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
            className="px-2.5 py-1.5 rounded-xl border text-[11px] font-medium flex items-center gap-1 cursor-pointer shrink-0 hover:text-rose-600"
            style={bars.inputStyle}
          >
            <RotateCcw className="w-3 h-3" /> 还原默认
          </button>
        ) : null}
      </div>

      {/* 保存当前全部美化表单 */}
      {saveThemeOpen && (
        <form onSubmit={handleSaveCurrentBeautify} className="p-3.5 border-b border-white/55 bg-white/90 space-y-2.5 shrink-0">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={saveThemeName}
              onChange={e => setSaveThemeName(e.target.value)}
              placeholder="输入美化方案名称（例如：樱花粉玻璃、暗夜护眼）"
              autoFocus
              className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white outline-none focus:border-slate-400"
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
        <form onSubmit={handleCreateSubmit} className="p-3.5 border-b border-white/55 bg-white/85 space-y-2.5 shrink-0">
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={newTitle}
              onChange={e => setNewTitle(e.target.value)}
              placeholder="材料名称"
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white outline-none focus:border-slate-400"
            />
            <select
              value={newLang}
              onChange={e => {
                const v = e.target.value as 'theme' | 'css' | 'html' | 'js';
                setNewLang(v);
                setNewKind(v === 'theme' || v === 'css' ? 'beautify' : 'widget');
              }}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white outline-none"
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
            className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 bg-white outline-none focus:border-slate-400"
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
      <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3">
        {(filter === 'widget' || filter === 'all') && (
          <>
            <div
              data-ui-component="homeLibraryCard"
              className="w-full shadow-xs flex items-center justify-between gap-3 transition-all"
              style={{
                ...cardStyle.boxStyle,
                color: cardStyle.textColor,
              }}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-slate-900/10 flex items-center justify-center shrink-0" style={{ color: cardStyle.textColor }}>
                  <BookOpen className="w-5 h-5" />
                </div>
                <div className="text-[13px] font-semibold truncate">TXT 小说阅读器</div>
              </div>
              <button
                type="button"
                onClick={() => setNovelReaderOpen(true)}
                className="px-3.5 py-2 rounded-2xl bg-slate-900/85 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer shrink-0"
              >
                打开
              </button>
            </div>

            <div
              data-ui-component="homeLibraryCard"
              className="w-full shadow-xs flex items-center justify-between gap-3 transition-all"
              style={{
                ...cardStyle.boxStyle,
                color: cardStyle.textColor,
              }}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-slate-900/10 flex items-center justify-center shrink-0" style={{ color: cardStyle.textColor }}>
                  <PenLine className="w-5 h-5" />
                </div>
                <div className="text-[13px] font-semibold truncate">共写小说</div>
              </div>
              <button
                type="button"
                onClick={() => setCoWriteOpen(true)}
                className="px-3.5 py-2 rounded-2xl bg-slate-900/85 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer shrink-0"
              >
                进入
              </button>
            </div>

            <div
              data-ui-component="homeLibraryCard"
              className="w-full shadow-xs flex items-center justify-between gap-3 transition-all"
              style={{
                ...cardStyle.boxStyle,
                color: cardStyle.textColor,
              }}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-slate-900/10 flex items-center justify-center shrink-0" style={{ color: cardStyle.textColor }}>
                  <Sparkles className="w-5 h-5" />
                </div>
                <div className="text-[13px] font-semibold truncate">仲夏之子塔罗</div>
              </div>
              <button
                type="button"
                onClick={() => setTarotOpen(true)}
                className="px-3.5 py-2 rounded-2xl bg-slate-900/85 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer shrink-0"
              >
                抽牌
              </button>
            </div>

            <div
              data-ui-component="homeLibraryCard"
              className="w-full shadow-xs flex items-center justify-between gap-3 transition-all"
              style={{
                ...cardStyle.boxStyle,
                color: cardStyle.textColor,
              }}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-slate-900/10 flex items-center justify-center shrink-0" style={{ color: cardStyle.textColor }}>
                  <Globe className="w-5 h-5" />
                </div>
                <div className="text-[13px] font-semibold truncate">API快捷查询</div>
              </div>
              <button
                type="button"
                onClick={() => setBrowserOpen(true)}
                className="px-3.5 py-2 rounded-2xl bg-slate-900/85 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer shrink-0"
              >
                打开
              </button>
            </div>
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
                className="w-full shadow-xs space-y-3 transition-all"
                style={{
                  ...cardStyle.boxStyle,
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
