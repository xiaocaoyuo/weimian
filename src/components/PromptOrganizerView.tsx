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
  GripVertical,
} from 'lucide-react';
import { buildPromptContext, resolveModePreset } from '../utils/ai';
import { DEFAULT_WECHAT_PROMPT_BLOCKS, DEFAULT_NOVEL_PROMPT_BLOCKS } from '../utils/stDefaults';
import { resolveThemeBars } from '../utils/themeStyle';
import { ExpandableTextarea } from './ExpandableTextarea';

const BLOCK_HINT_MAP: Record<string, string> = {
  main: '决定角色说话方式、格式与回复底线',
  thought_chain: '开启后允许模型先输出内心推演再回复',
  world_before: '插入在角色卡之前的基础世界观设定',
  char_card: '当前角色的人设、性格、背景与开场白',
  user_persona: '你在「我」页面填写的个人设定',
  world_after: '插入在角色卡之后的补充词条设定',
  memory: '自动检索高权重的长期记忆与约定',
  moments: '近期朋友圈动态与互动背景',
  workbench: '已固定到上下文中的库挂件内容',
  minimax_rule: '控制何时发语音、唱歌及断句规则',
  chat_history: '最近的聊天上下文与对话示例',
  author_note: '按深度插入的作者注释与氛围提示',
  jailbreak: '末尾追加的风格强化与破限指令',
  custom: '可自由编辑并拖动排序的自定义提示词',
};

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
  const [activeMode, setActiveMode] = React.useState<PromptMode>('wechat');
  const [draggingId, setDraggingId] = React.useState<string | null>(null);
  const [dragOrder, setDragOrder] = React.useState<PromptBlockItem[] | null>(null);
  const scrollContainerRef = React.useRef<HTMLDivElement | null>(null);
  const itemRefs = React.useRef<Record<string, HTMLDivElement | null>>({});
  const longPressTimerRef = React.useRef<number | null>(null);
  const pressStartRef = React.useRef<{ x: number; y: number; blockId: string; mode: PromptMode } | null>(null);
  const dragOrderRef = React.useRef<PromptBlockItem[] | null>(null);
  const draggingIdRef = React.useRef<string | null>(null);
  const activeModeRef = React.useRef<PromptMode>(activeMode);
  activeModeRef.current = activeMode;
  dragOrderRef.current = dragOrder;
  draggingIdRef.current = draggingId;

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

  const activePreview = React.useMemo(
    () =>
      buildPromptContext({ ...state, apiConfig: formData }, '当前对话', {
        ignoreProbability: true,
        chatMode: activeMode,
        includeThoughtChain: Boolean(activeChar?.showThoughtChain),
      }),
    [state, formData, activeMode, activeChar?.showThoughtChain]
  );

  const blocks = dragOrder && draggingId ? dragOrder : getBlocks(activeMode);
  const enabledCount = blocks.filter(b => b.enabled).length;
  const isNovel = activeMode === 'novel';

  const clearLongPressTimer = React.useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  const finishDrag = React.useCallback(() => {
    clearLongPressTimer();
    const finalOrder = dragOrderRef.current;
    const wasDragging = Boolean(draggingIdRef.current);
    const mode = pressStartRef.current?.mode || activeModeRef.current;
    pressStartRef.current = null;
    setDraggingId(null);
    setDragOrder(null);
    if (wasDragging && finalOrder && finalOrder.length > 0) {
      updateModeBlocks(mode, finalOrder, true);
    }
  }, [clearLongPressTimer, updateModeBlocks]);

  const handleDragMoveClientY = React.useCallback((clientY: number) => {
    const activeId = draggingIdRef.current;
    const currentOrder = dragOrderRef.current;
    if (!activeId || !currentOrder) return;

    // 靠近列表上下边缘时自动滚动
    const scroller = scrollContainerRef.current;
    if (scroller) {
      const sRect = scroller.getBoundingClientRect();
      if (clientY < sRect.top + 56) {
        scroller.scrollTop -= 12;
      } else if (clientY > sRect.bottom - 56) {
        scroller.scrollTop += 12;
      }
    }

    const curIdx = currentOrder.findIndex(b => b.id === activeId);
    if (curIdx < 0) return;

    let targetIdx = curIdx;
    for (let i = 0; i < currentOrder.length; i++) {
      const el = itemRefs.current[currentOrder[i].id];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      if (i < curIdx && clientY < midY) {
        targetIdx = i;
        break;
      }
      if (i > curIdx && clientY > midY) {
        targetIdx = i;
      }
    }

    if (targetIdx !== curIdx) {
      const next = [...currentOrder];
      const [moved] = next.splice(curIdx, 1);
      next.splice(targetIdx, 0, moved);
      dragOrderRef.current = next;
      setDragOrder(next);
    }
  }, []);

  React.useEffect(() => {
    const onWindowPointerMove = (e: PointerEvent) => {
      if (draggingIdRef.current) {
        e.preventDefault();
        handleDragMoveClientY(e.clientY);
        return;
      }
      const start = pressStartRef.current;
      if (start) {
        const dx = Math.abs(e.clientX - start.x);
        const dy = Math.abs(e.clientY - start.y);
        if (dx > 8 || dy > 8) {
          clearLongPressTimer();
          pressStartRef.current = null;
        }
      }
    };
    const onWindowTouchMove = (e: TouchEvent) => {
      if (draggingIdRef.current && e.touches[0]) {
        e.preventDefault();
        handleDragMoveClientY(e.touches[0].clientY);
        return;
      }
      const start = pressStartRef.current;
      if (start && e.touches[0]) {
        const dx = Math.abs(e.touches[0].clientX - start.x);
        const dy = Math.abs(e.touches[0].clientY - start.y);
        if (dx > 8 || dy > 8) {
          clearLongPressTimer();
          pressStartRef.current = null;
        }
      }
    };
    const onEnd = () => {
      if (pressStartRef.current || draggingIdRef.current) {
        finishDrag();
      }
    };
    window.addEventListener('pointermove', onWindowPointerMove, { passive: false });
    window.addEventListener('touchmove', onWindowTouchMove, { passive: false });
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', onEnd);
    return () => {
      clearLongPressTimer();
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('touchmove', onWindowTouchMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    };
  }, [clearLongPressTimer, finishDrag, handleDragMoveClientY]);

  const startLongPress = (blockId: string, clientX: number, clientY: number) => {
    clearLongPressTimer();
    const mode = activeMode;
    pressStartRef.current = { x: clientX, y: clientY, blockId, mode };
    longPressTimerRef.current = window.setTimeout(() => {
      const snapshot = [...getBlocks(mode)];
      dragOrderRef.current = snapshot;
      draggingIdRef.current = blockId;
      setDragOrder(snapshot);
      setDraggingId(blockId);
      try {
        navigator.vibrate?.(18);
      } catch {
        // ignore
      }
    }, 260);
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

      {/* 顶部模式切换标签：左 微信编排器 | 右 小说编排器 */}
      <div className="px-4 pt-3 pb-1 shrink-0">
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-white/75 backdrop-blur-md border border-white/85 shadow-2xs">
          <button
            type="button"
            onClick={() => setActiveMode('wechat')}
            className={`py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              activeMode === 'wechat'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
            }`}
          >
            <span>微信编排器</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveMode('novel')}
            className={`py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              activeMode === 'novel'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
            }`}
          >
            <span>小说编排器</span>
          </button>
        </div>
      </div>

      {/* 全宽单模式编排区 */}
      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-3.5">
        <div className="p-4 rounded-3xl bg-white/78 backdrop-blur-xl border border-white/85 shadow-sm space-y-3">
          {/* 头部操作 */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`px-2.5 py-0.5 rounded-lg text-xs font-bold shrink-0 ${
                  isNovel ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'
                }`}
              >
                {isNovel ? '小说编排器' : '微信编排器'}
              </span>
              <span className="text-xs text-slate-500 font-mono">
                {enabledCount}/{blocks.length}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleResetOrder(activeMode)}
                className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                title="恢复默认排序"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>默认排序</span>
              </button>
              <button
                type="button"
                onClick={() => handleAddCustomBlock(activeMode)}
                className="px-2.5 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>新增指令块</span>
              </button>
            </div>
          </div>

          <div className="text-[11px] text-slate-500">
            长按左侧拖动手柄或条目约 0.3 秒即可拖动排序，也可继续使用右侧上下箭头微调。
          </div>

          {/* 提示词块列表 */}
          <div className="space-y-2">
            {blocks.map((block, idx) => {
              const isBeingDragged = draggingId === block.id;
              return (
              <div
                key={block.id}
                ref={el => {
                  itemRefs.current[block.id] = el;
                }}
                onPointerDown={e => {
                  const t = e.target as HTMLElement | null;
                  if (t && t.closest('button, input, select, textarea')) return;
                  startLongPress(block.id, e.clientX, e.clientY);
                }}
                className={`p-3 rounded-2xl border text-xs space-y-2 transition-all select-none ${
                  isBeingDragged
                    ? 'bg-indigo-50 border-indigo-400 ring-2 ring-indigo-500 shadow-lg scale-[1.02] z-10 relative opacity-95'
                    : block.enabled
                      ? 'bg-white border-slate-200'
                      : 'bg-slate-50/75 border-slate-200/60 opacity-60'
                }`}
              >
                <div className="space-y-2 min-w-0">
                  {/* 第一行：拖动手柄 + 开关 + 完整名称（绝不截断） */}
                  <div className="flex items-start gap-2 min-w-0">
                    <span
                      onPointerDown={e => {
                        e.stopPropagation();
                        startLongPress(block.id, e.clientX, e.clientY);
                      }}
                      className={`p-0.5 -ml-1 mt-0.5 rounded text-slate-400 hover:text-indigo-600 cursor-grab active:cursor-grabbing shrink-0 touch-none ${
                        isBeingDragged ? 'text-indigo-600' : ''
                      }`}
                      title="长按拖动调整顺序"
                    >
                      <GripVertical className="w-4 h-4" />
                    </span>
                    <input
                      type="checkbox"
                      checked={block.enabled}
                      onChange={e => {
                        const next = [...blocks];
                        next[idx] = { ...block, enabled: e.target.checked };
                        updateModeBlocks(activeMode, next, true);
                      }}
                      className="w-4 h-4 mt-0.5 accent-blue-600 cursor-pointer shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      {block.kind === 'custom' ? (
                        <input
                          type="text"
                          value={block.name}
                          onChange={e => {
                            const next = [...blocks];
                            next[idx] = { ...block, name: e.target.value };
                            updateModeBlocks(activeMode, next, false);
                          }}
                          onBlur={() => commitConfig(formData)}
                          placeholder="指令名称"
                          className="w-full px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500"
                        />
                      ) : (
                        <div className="text-[12.5px] font-semibold text-slate-800 leading-snug whitespace-normal break-words">
                          {block.name}
                        </div>
                      )}
                      {BLOCK_HINT_MAP[block.kind] && (
                        <div className="text-[10.5px] text-slate-500 leading-snug mt-0.5 whitespace-normal break-words">
                          {BLOCK_HINT_MAP[block.kind]}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 第二行：角色身份选择 + 上下移动 + 删除 */}
                  <div className="flex items-center justify-between gap-2 pl-6 pt-1 border-t border-slate-100">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[10px] text-slate-400 shrink-0">#{idx + 1}</span>
                      <select
                        value={block.role}
                        onChange={e => {
                          const next = [...blocks];
                          next[idx] = { ...block, role: e.target.value as 'system' | 'user' | 'assistant' };
                          updateModeBlocks(activeMode, next, true);
                        }}
                        className="px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-mono text-slate-700 outline-none"
                      >
                        <option value="system">system</option>
                        <option value="user">user</option>
                        <option value="assistant">assistant</option>
                      </select>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleMoveBlock(activeMode, idx, -1)}
                        disabled={idx === 0}
                        className="px-2 py-1 rounded-lg bg-slate-100/90 hover:bg-slate-200 text-slate-600 disabled:opacity-30 cursor-pointer flex items-center gap-0.5 text-[10px]"
                        title="上移"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveBlock(activeMode, idx, 1)}
                        disabled={idx === blocks.length - 1}
                        className="px-2 py-1 rounded-lg bg-slate-100/90 hover:bg-slate-200 text-slate-600 disabled:opacity-30 cursor-pointer flex items-center gap-0.5 text-[10px]"
                        title="下移"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      {block.kind === 'custom' && (
                        <button
                          type="button"
                          onClick={() => updateModeBlocks(activeMode, blocks.filter((_, i) => i !== idx), true)}
                          className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-500 cursor-pointer"
                          title="删除"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {block.kind === 'custom' && (
                  <ExpandableTextarea
                    modalTitle={block.name || '自定义指令内容'}
                    value={block.content || ''}
                    onChange={e => {
                      const next = [...blocks];
                      next[idx] = { ...block, content: e.target.value };
                      updateModeBlocks(activeMode, next, false);
                    }}
                    onModalSave={val => {
                      const next = [...blocks];
                      next[idx] = { ...block, content: val };
                      updateModeBlocks(activeMode, next, true);
                    }}
                    onBlur={() => commitConfig(formData)}
                    rows={3}
                    placeholder="输入自定义指令内容"
                    className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-800 outline-none focus:border-blue-500"
                  />
                )}
              </div>
              );
            })}
          </div>
        </div>

        {/* 完整提示词组装与 Token 估算 */}
        <div className="rounded-3xl bg-white/78 backdrop-blur-xl border border-white/85 shadow-sm p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <Eye className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>完整提示词组装</span>
            </span>
            <span className="text-xs font-mono font-bold text-indigo-600 flex items-center gap-1">
              <Coins className="w-3.5 h-3.5" />
              ~{activePreview.estimatedTokens} tokens
            </span>
          </div>
          <div className="text-[11px] text-slate-500">
            命中世界书：{activePreview.matchedWorldBookTitles.length} 条 · 上下文上限 {Math.round((activePreview.resolvedPreset.maxContextTokens || 32768) / 1024)}K
          </div>

          <div className="max-h-[320px] overflow-y-auto space-y-2 pr-0.5">
            {activePreview.messagesToSend.map((msg, idx) => (
              <div
                key={idx}
                className="p-2.5 rounded-2xl bg-white border border-slate-200/90 space-y-1 font-mono text-[10.5px]"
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
    </div>
  );
};
