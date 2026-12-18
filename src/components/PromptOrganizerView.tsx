import React from 'react';
import { ApiConfig, AppState, ModeSamplingPreset, PromptBlockItem, PromptMode } from '../types';
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Layers,
  Plus,
  Trash2,
  RotateCcw,
  Eye,
  CheckCircle2,
  Coins,
} from 'lucide-react';
import { buildPromptContext, resolveModePreset } from '../utils/ai';
import { DEFAULT_WECHAT_PROMPT_BLOCKS, DEFAULT_NOVEL_PROMPT_BLOCKS } from '../utils/stDefaults';
import { resolveThemeBars } from '../utils/themeStyle';

interface Props {
  config: ApiConfig;
  state: AppState;
  onSave: (config: ApiConfig) => void;
  onClose: () => void;
}

export const PromptOrganizerView: React.FC<Props> = ({ config, state, onSave, onClose }) => {
  const bars = resolveThemeBars(state.theme);

  const [formData, setFormData] = React.useState<ApiConfig>(() => ({
    ...config,
    wechatPreset: resolveModePreset({ ...config, globalPresetScope: 'none' }, 'wechat'),
    novelPreset: resolveModePreset({ ...config, globalPresetScope: 'none' }, 'novel'),
  }));
  const [savedTip, setSavedTip] = React.useState(false);

  const commitConfig = (next: ApiConfig) => {
    setFormData(next);
    onSave(next);
    setSavedTip(true);
    window.setTimeout(() => setSavedTip(false), 1600);
  };

  const getBlocks = (mode: PromptMode): PromptBlockItem[] => {
    const preset = mode === 'novel' ? formData.novelPreset : formData.wechatPreset;
    const defaults = mode === 'novel' ? DEFAULT_NOVEL_PROMPT_BLOCKS : DEFAULT_WECHAT_PROMPT_BLOCKS;
    return Array.isArray(preset?.promptBlocks) && preset.promptBlocks.length > 0
      ? preset.promptBlocks
      : defaults.map(b => ({ ...b }));
  };

  const updateModeBlocks = (mode: PromptMode, blocks: PromptBlockItem[], immediate = true) => {
    const currentPreset: ModeSamplingPreset =
      (mode === 'novel' ? formData.novelPreset : formData.wechatPreset) ||
      resolveModePreset(formData, mode);
    const nextPreset: ModeSamplingPreset = { ...currentPreset, promptBlocks: blocks };
    const next: ApiConfig = {
      ...formData,
      ...(mode === 'novel' ? { novelPreset: nextPreset } : { wechatPreset: nextPreset }),
    };
    if (immediate) {
      commitConfig(next);
    } else {
      setFormData(next);
    }
  };

  const handleMoveBlock = (mode: PromptMode, idx: number, dir: -1 | 1) => {
    const blocks = [...getBlocks(mode)];
    const target = idx + dir;
    if (target < 0 || target >= blocks.length) return;
    const [picked] = blocks.splice(idx, 1);
    blocks.splice(target, 0, picked);
    updateModeBlocks(mode, blocks, true);
  };

  const handleAddCustomBlock = (mode: PromptMode) => {
    const blocks = getBlocks(mode);
    const next: PromptBlockItem[] = [
      ...blocks,
      {
        id: `custom_${mode}_${Date.now()}`,
        name: `自定义指令 ${blocks.filter(b => b.kind === 'custom').length + 1}`,
        role: 'system',
        enabled: true,
        kind: 'custom',
        content: '',
      },
    ];
    updateModeBlocks(mode, next, true);
  };

  const handleResetOrder = (mode: PromptMode) => {
    const defaults = mode === 'novel' ? DEFAULT_NOVEL_PROMPT_BLOCKS : DEFAULT_WECHAT_PROMPT_BLOCKS;
    updateModeBlocks(mode, defaults.map(b => ({ ...b })), true);
  };

  const activeChar = state.characters?.find(c => c.id === state.activeCharacterId);

  const wechatPreview = React.useMemo(
    () =>
      buildPromptContext({ ...state, apiConfig: formData }, '(预览当前对话输入)', {
        ignoreProbability: true,
        chatMode: 'wechat',
        includeThoughtChain: Boolean(activeChar?.showThoughtChain),
      }),
    [state, formData, activeChar?.showThoughtChain]
  );

  const novelPreview = React.useMemo(
    () =>
      buildPromptContext({ ...state, apiConfig: formData }, '(预览当前对话输入)', {
        ignoreProbability: true,
        chatMode: 'novel',
        includeThoughtChain: Boolean(activeChar?.showThoughtChain),
      }),
    [state, formData, activeChar?.showThoughtChain]
  );

  const renderColumn = (
    mode: PromptMode,
    title: string,
    accentBadgeClass: string,
    preview: ReturnType<typeof buildPromptContext>
  ) => {
    const blocks = getBlocks(mode);
    const enabledCount = blocks.filter(b => b.enabled).length;

    return (
      <div className="min-w-0 flex flex-col gap-2.5 p-2.5 rounded-2xl bg-white/76 backdrop-blur-xl border border-white/85 shadow-sm">
        {/* 列头 */}
        <div className="flex items-center justify-between gap-1 flex-wrap">
          <div className="flex items-center gap-1 min-w-0">
            <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${accentBadgeClass}`}>
              {title}
            </span>
            <span className="text-[10px] text-slate-500 font-mono">
              {enabledCount}/{blocks.length}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => handleResetOrder(mode)}
              className="p-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
              title="恢复默认排序"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => handleAddCustomBlock(mode)}
              className="px-1.5 py-0.5 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 text-[10px] font-medium flex items-center gap-0.5 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>加块</span>
            </button>
          </div>
        </div>

        {/* 提示词块列表 */}
        <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-0.5">
          {blocks.map((block, idx) => (
            <div
              key={block.id}
              className={`p-1.5 rounded-xl border text-[10.5px] space-y-1 transition-opacity ${
                block.enabled ? 'bg-white border-slate-200' : 'bg-slate-50/75 border-slate-200/60 opacity-60'
              }`}
            >
              <div className="flex items-center gap-1 min-w-0">
                <input
                  type="checkbox"
                  checked={block.enabled}
                  onChange={e => {
                    const next = [...blocks];
                    next[idx] = { ...block, enabled: e.target.checked };
                    updateModeBlocks(mode, next, true);
                  }}
                  className="w-3 h-3 accent-blue-600 cursor-pointer shrink-0"
                />
                {block.kind === 'custom' ? (
                  <input
                    type="text"
                    value={block.name}
                    onChange={e => {
                      const next = [...blocks];
                      next[idx] = { ...block, name: e.target.value };
                      updateModeBlocks(mode, next, false);
                    }}
                    onBlur={() => commitConfig(formData)}
                    className="flex-1 min-w-0 px-1 py-0.5 rounded border border-slate-200 text-[10px] font-medium text-slate-800 outline-none"
                  />
                ) : (
                  <span className="flex-1 min-w-0 truncate font-medium text-slate-800">
                    {block.name}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between gap-1 pl-4">
                <select
                  value={block.role}
                  onChange={e => {
                    const next = [...blocks];
                    next[idx] = { ...block, role: e.target.value as 'system' | 'user' | 'assistant' };
                    updateModeBlocks(mode, next, true);
                  }}
                  className="px-1 py-0.5 rounded border border-slate-200 bg-slate-50 text-[9.5px] font-mono text-slate-700 outline-none"
                >
                  <option value="system">system</option>
                  <option value="user">user</option>
                  <option value="assistant">assistant</option>
                </select>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleMoveBlock(mode, idx, -1)}
                    disabled={idx === 0}
                    className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                    title="上移"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMoveBlock(mode, idx, 1)}
                    disabled={idx === blocks.length - 1}
                    className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                    title="下移"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                  {block.kind === 'custom' && (
                    <button
                      type="button"
                      onClick={() => updateModeBlocks(mode, blocks.filter((_, i) => i !== idx), true)}
                      className="p-0.5 text-rose-400 hover:text-rose-600 cursor-pointer"
                      title="删除"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              {block.kind === 'custom' && (
                <textarea
                  value={block.content || ''}
                  onChange={e => {
                    const next = [...blocks];
                    next[idx] = { ...block, content: e.target.value };
                    updateModeBlocks(mode, next, false);
                  }}
                  onBlur={() => commitConfig(formData)}
                  rows={2}
                  placeholder="编写自定义内容（支持 {{char}} / {{user}}）"
                  className="w-full p-1.5 rounded-lg border border-slate-200 bg-slate-50 text-[10px] text-slate-800 outline-none focus:border-blue-500 resize-y"
                />
              )}
            </div>
          ))}
        </div>

        {/* 完整提示词组装与 Token 估算 */}
        <div className="rounded-xl bg-slate-900/[0.04] border border-slate-200/80 p-2 space-y-1.5">
          <div className="flex items-center justify-between gap-1 flex-wrap">
            <span className="text-[10.5px] font-bold text-slate-700 flex items-center gap-1">
              <Eye className="w-3 h-3 text-indigo-600 shrink-0" />
              <span>完整提示词组装</span>
            </span>
            <span className="text-[10px] font-mono font-bold text-indigo-600 flex items-center gap-0.5">
              <Coins className="w-3 h-3" />
              ~{preview.estimatedTokens} tok
            </span>
          </div>
          <div className="text-[9.5px] text-slate-500">
            命中世界书：{preview.matchedWorldBookTitles.length} 条 · 上下文上限 {Math.round((preview.resolvedPreset.maxContextTokens || 32768) / 1024)}K
          </div>

          <div className="max-h-[260px] overflow-y-auto space-y-1.5 pr-0.5">
            {preview.messagesToSend.map((msg, idx) => (
              <div
                key={idx}
                className="p-1.5 rounded-lg bg-white border border-slate-200/90 space-y-0.5 font-mono text-[9.5px]"
              >
                <div className="font-bold uppercase text-indigo-600">[{msg.role}]</div>
                <div className="whitespace-pre-wrap break-words text-slate-700 leading-relaxed">
                  {msg.content}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full bg-transparent text-slate-800">
      {/* 顶栏 */}
      <div
        className="h-13 px-3 flex items-center justify-between sticky top-0 z-10 shrink-0 transition-all"
        style={{ ...bars.topNavStyle, color: bars.navTextColor }}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-0.5 px-2 py-1.5 -ml-1 rounded-xl hover:bg-white/40 active:scale-95 transition-all cursor-pointer"
            style={{ color: bars.navTextColor }}
          >
            <ArrowLeft className="w-5 h-5 stroke-[2.2]" />
            <span className="text-xs font-semibold">返回</span>
          </button>
          <div className="w-[1px] h-4 bg-slate-400/30 mx-0.5" />
          <Layers className="w-4 h-4 text-indigo-600" />
          <h2 className="font-bold text-sm" style={{ color: bars.navTextColor }}>
            Prompt 编排器
          </h2>
        </div>

        <button
          type="button"
          onClick={() => commitConfig(formData)}
          className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer shadow-xs"
        >
          {savedTip ? (
            <>
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>已保存</span>
            </>
          ) : (
            <span>保存编排</span>
          )}
        </button>
      </div>

      {/* 左右分栏主体：左 微信编排器 | 右 小说编排器 */}
      <div className="flex-1 overflow-y-auto p-2.5">
        <div className="grid grid-cols-2 gap-2.5 items-start">
          {renderColumn(
            'wechat',
            '微信编排器',
            'bg-emerald-100 text-emerald-700',
            wechatPreview
          )}
          {renderColumn(
            'novel',
            '小说编排器',
            'bg-amber-100 text-amber-800',
            novelPreview
          )}
        </div>
      </div>
    </div>
  );
};
