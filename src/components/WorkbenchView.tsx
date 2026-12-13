import React from 'react';
import { AppState, ThemeColors, WorkbenchItem } from '../types';
import {
  ChevronLeft, Code2, Paintbrush, Play, Trash2, Check,
  Copy, Download, Plus, RotateCcw, Pin, MessageSquareQuote, X, PinOff
} from 'lucide-react';
import {
  buildThemeFromPatch,
  isBeautifyWorkbenchItem,
  isWidgetWorkbenchItem,
  tryParseThemePatch,
  wrapWorkbenchWidgetHtml,
} from '../utils/workbench';
import { resolveThemeBars } from '../utils/themeStyle';
import { copyTextToClipboard, saveExportFile } from '../utils/deviceTransfer';

interface Props {
  state: AppState;
  onApplyTheme: (theme: ThemeColors) => void;
  onApplyCustomCss: (css: string) => void;
  onResetThemeAndCss: () => void;
  onAddItem: (item: WorkbenchItem) => void;
  onToggleItemApplied: (id: string, applied: boolean) => void;
  onDeleteItem: (id: string) => void;
  onTogglePinWidget: (id: string) => void;
  onReferenceToChat: (item: WorkbenchItem) => void;
  onClose: () => void;
}

export const WorkbenchView: React.FC<Props> = ({
  state,
  onApplyTheme,
  onApplyCustomCss,
  onResetThemeAndCss,
  onAddItem,
  onToggleItemApplied,
  onDeleteItem,
  onTogglePinWidget,
  onReferenceToChat,
  onClose,
}) => {
  const items = state.workbenchItems || [];
  const pinnedWidgetId = state.pinnedWidgetId || '';
  const [filter, setFilter] = React.useState<'all' | 'beautify' | 'widget'>('all');
  const [previewItem, setPreviewItem] = React.useState<WorkbenchItem | null>(null);
  const [showCreate, setShowCreate] = React.useState(false);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [toast, setToast] = React.useState<string | null>(null);

  const [newTitle, setNewTitle] = React.useState('');
  const [newKind, setNewKind] = React.useState<'beautify' | 'widget'>('beautify');
  const [newLang, setNewLang] = React.useState<'theme' | 'css' | 'html' | 'js'>('theme');
  const [newContent, setNewContent] = React.useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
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
    showToast('已保存至工作台');
  };

  const bars = resolveThemeBars(state.theme);

  return (
    <div className="flex flex-col h-full bg-transparent relative">
      {/* 头部 */}
      <header
        className="px-3 py-3 flex items-center justify-between shrink-0 transition-colors"
        style={bars.topNavStyle}
      >
        <button
          type="button"
          onClick={onClose}
          className="min-w-[44px] min-h-[44px] -ml-1 px-2 flex items-center gap-1 hover:opacity-80 cursor-pointer"
          style={{ color: bars.navTextColor }}
        >
          <ChevronLeft className="w-5 h-5" />
          <span className="text-sm font-medium">返回</span>
        </button>
        <div className="text-[15px] font-semibold" style={{ color: bars.navTextColor }}>工作台</div>
        <button
          type="button"
          onClick={() => setShowCreate(!showCreate)}
          className="min-h-[36px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium flex items-center gap-1 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> 新建
        </button>
      </header>

      {toast && (
        <div className="mx-3.5 mt-2.5 px-3 py-2 rounded-xl bg-slate-900 text-white text-xs text-center shadow-md">
          {toast}
        </div>
      )}

      {/* 筛选与全局重置栏 */}
      <div
        className="px-3.5 py-2.5 flex items-center justify-between gap-2 shrink-0 transition-colors"
        style={bars.subBarStyle}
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

        {(state.appliedWorkbenchCss || pinnedWidgetId) && (
          <button
            type="button"
            onClick={() => {
              onResetThemeAndCss();
              if (pinnedWidgetId) onTogglePinWidget(pinnedWidgetId);
              showToast('已还原工作台界面注入与固定组件');
            }}
            className="px-2.5 py-1.5 rounded-xl border text-[11px] font-medium flex items-center gap-1 cursor-pointer shrink-0 hover:text-rose-600"
            style={bars.inputStyle}
          >
            <RotateCcw className="w-3 h-3" /> 还原默认
          </button>
        )}
      </div>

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
          <textarea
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
            className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 bg-white outline-none focus:border-slate-400 resize-none"
          />
          <div className="flex justify-end gap-2">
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
              保存到工作台
            </button>
          </div>
        </form>
      )}

      {/* 材料列表 */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
        {filteredItems.length === 0 ? (
          <div className="py-16 text-center space-y-2 px-6">
            <div className="w-12 h-12 rounded-2xl bg-slate-900/5 mx-auto flex items-center justify-center text-slate-400">
              <Code2 className="w-6 h-6" />
            </div>
            <div className="text-sm font-medium text-slate-700">工作台暂无材料</div>
            <p className="text-xs text-slate-500 leading-relaxed">
              在聊天中让角色帮你设计界面配色、样式表或桌面小组件，生成的方案会自动收录到这里，支持引用回聊天继续完善或直接应用。
            </p>
          </div>
        ) : (
          filteredItems.map(item => {
            const isBeautify = isBeautifyWorkbenchItem(item);
            const isWidget = isWidgetWorkbenchItem(item);
            const isPinned = pinnedWidgetId === item.id;

            return (
              <div
                key={item.id}
                className="rounded-2xl border border-white/80 bg-white/75 backdrop-blur-md p-3.5 shadow-xs space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isBeautify ? 'bg-rose-500/10 text-rose-600' : 'bg-slate-900/5 text-slate-700'
                      }`}
                    >
                      {isBeautify ? <Paintbrush className="w-4 h-4" /> : <Code2 className="w-4 h-4" />}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-slate-900 truncate">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                        {item.characterName || 'TA'} · {item.language.toUpperCase()}
                        {item.applied ? ' · 已应用' : ''}
                        {isPinned ? ' · 已固定屏幕' : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopy(item)}
                      className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                      title="复制内容"
                    >
                      {copiedId === item.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownload(item)}
                      className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                      title="导出文件"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteItem(item.id)}
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="删除"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* 精简代码摘要 */}
                <pre className="text-[10px] font-mono bg-slate-900/[0.04] border border-slate-900/5 rounded-xl p-2.5 max-h-20 overflow-hidden text-slate-600 leading-relaxed whitespace-pre-wrap break-all">
                  {item.content.slice(0, 200)}
                  {item.content.length > 200 ? '...' : ''}
                </pre>

                {/* 核心动作栏：应用 / 固定屏幕 / 预览 / 引用到聊天 */}
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onReferenceToChat(item)}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-900/5 hover:bg-slate-900/10 text-slate-800 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <MessageSquareQuote className="w-3.5 h-3.5" /> 引用到聊天
                  </button>

                  {(item.themePatch || item.language.toLowerCase() === 'css' || item.language.toLowerCase() === 'theme' || Boolean(tryParseThemePatch(item.content))) && (
                    <button
                      type="button"
                      onClick={() => handleApply(item)}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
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
                        className={`min-h-[36px] px-3 py-1.5 rounded-xl text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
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
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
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
