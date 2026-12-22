import React from 'react';
import { AppState } from '../types';
import {
  ArrowLeft, Plus, Trash2, Edit2, Bookmark, Check,
  Brain, Pin, RotateCw
} from 'lucide-react';
import {
  EBBINGHAUS_BENCHMARKS,
  getMemoryBrainMetric,
  reinforceMemoryEntry,
} from '../utils/memory';
import { resolveThemeBars } from '../utils/themeStyle';
import { ExpandableTextarea } from './ExpandableTextarea';

interface Props {
  state: AppState;
  onUpdateMemories: (memories: AppState['memories']) => void;
  onUpdateConfig: (config: Partial<AppState['apiConfig']>) => void;
  onClose: () => void;
}

export const MemorySettingsView: React.FC<Props> = ({
  state,
  onUpdateMemories,
  onUpdateConfig,
  onClose,
}) => {
  const bars = resolveThemeBars(state.theme);
  const defaultCharId = state.activeCharacterId || state.characters[0]?.id || 'global';
  const [selectedCharId, setSelectedCharId] = React.useState<string>(defaultCharId);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [newContent, setNewContent] = React.useState('');
  const [newCategory, setNewCategory] = React.useState<AppState['memories'][0]['category']>('约定');
  const [newImportance, setNewImportance] = React.useState<AppState['memories'][0]['importance']>('high');
  const [searchQuery, setSearchQuery] = React.useState('');
  const [showCurveScience, setShowCurveScience] = React.useState(false);

  const ebbinghausEnabled = state.apiConfig.enableEbbinghausMemory !== false;
  const categories: AppState['memories'][0]['category'][] = ['约定', '习惯', '重要事件', '秘密', '玩家信息'];

  const selectedCharName =
    selectedCharId === 'global'
      ? '全局共享'
      : state.characters.find(c => c.id === selectedCharId)?.name || '当前角色';

  const charMemories = React.useMemo(() => {
    return state.memories.filter(m => {
      if (selectedCharId === 'global') return m.characterId === 'global';
      return m.characterId === selectedCharId;
    });
  }, [state.memories, selectedCharId]);

  const now = Date.now();
  const memoryMetrics = React.useMemo(() => {
    const map = new Map<string, ReturnType<typeof getMemoryBrainMetric>>();
    charMemories.forEach(m => {
      map.set(m.id, getMemoryBrainMetric(m, now));
    });
    return map;
  }, [charMemories, now]);

  const dormantCount = React.useMemo(
    () =>
      charMemories.filter(m => {
        if (m.isPinned) return false;
        const metric = memoryMetrics.get(m.id);
        return metric ? metric.retentionPct < 20 : false;
      }).length,
    [charMemories, memoryMetrics]
  );

  const handleAddOrUpdate = () => {
    if (!newContent.trim()) return;
    const ts = Date.now();

    if (editingId) {
      const updated = state.memories.map(m =>
        m.id === editingId
          ? {
              ...m,
              characterId: m.characterId || selectedCharId,
              content: newContent.trim(),
              category: newCategory,
              importance: newImportance,
              lastReviewedAt: ts,
            }
          : m
      );
      onUpdateMemories(updated);
      setEditingId(null);
    } else {
      const newEntry: AppState['memories'][0] = {
        id: 'mem_' + ts,
        characterId: selectedCharId,
        content: newContent.trim(),
        category: newCategory,
        importance: newImportance,
        createdAt: ts,
        lastReviewedAt: ts,
        reviewCount: 0,
        stabilityHours: newImportance === 'high' ? 168 : newImportance === 'medium' ? 48 : 24,
        isPinned: false,
      };
      onUpdateMemories([newEntry, ...state.memories]);
    }
    setNewContent('');
  };

  const handleEditClick = (mem: AppState['memories'][0]) => {
    setEditingId(mem.id);
    setNewContent(mem.content);
    setNewCategory(mem.category);
    setNewImportance(mem.importance);
  };

  const handleDelete = (id: string) => {
    onUpdateMemories(state.memories.filter(m => m.id !== id));
    if (editingId === id) {
      setEditingId(null);
      setNewContent('');
    }
  };

  const handleReinforce = (id: string) => {
    onUpdateMemories(
      state.memories.map(m => (m.id === id ? reinforceMemoryEntry(m) : m))
    );
  };

  const handleTogglePin = (id: string) => {
    onUpdateMemories(
      state.memories.map(m => (m.id === id ? { ...m, isPinned: !m.isPinned } : m))
    );
  };

  const handlePruneDormant = () => {
    if (dormantCount === 0) return;
    const dormantIds = new Set(
      charMemories
        .filter(m => !m.isPinned && (memoryMetrics.get(m.id)?.retentionPct ?? 100) < 20)
        .map(m => m.id)
    );
    onUpdateMemories(state.memories.filter(m => !dormantIds.has(m.id)));
  };

  const filteredMemories = charMemories.filter(
    m =>
      m.content.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.category.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="flex flex-col h-full bg-transparent text-slate-800">
      {/* 顶栏 */}
      <div
        className="h-13 px-3 flex items-center justify-between sticky top-0 z-10 transition-all"
        style={{ ...bars.topNavStyle, color: bars.navTextColor }}
      >
        <div className="flex items-center gap-1.5">
          <button
            onClick={onClose}
            className="flex items-center gap-0.5 px-2 py-1.5 -ml-1 rounded-xl hover:bg-white/40 active:scale-95 transition-all cursor-pointer"
            style={{ color: bars.navTextColor }}
          >
            <ArrowLeft className="w-5 h-5 stroke-[2.2]" />
            <span className="text-xs font-semibold">返回</span>
          </button>
          <div className="w-[1px] h-4 bg-slate-400/30 mx-0.5" />
          <Bookmark className="w-4 h-4 text-indigo-600" />
          <h2 className="font-bold text-sm" style={{ color: bars.navTextColor }}>
            {selectedCharName}的记忆 ({charMemories.length})
          </h2>
        </div>

        <button
          type="button"
          onClick={() => setShowCurveScience(v => !v)}
          className="px-2.5 py-1 rounded-xl border text-[10px] font-semibold flex items-center gap-1 cursor-pointer hover:opacity-85 transition-all"
          style={bars.inputStyle}
        >
          <Brain className="w-3 h-3" />
          <span>{showCurveScience ? '收起曲线' : '遗忘曲线'}</span>
        </button>
      </div>

      {/* 按人物分栏选择器 */}
      <div
        className="px-4 py-2.5 flex items-center gap-2 overflow-x-auto hide-scrollbar shrink-0 transition-all"
        style={bars.subBarStyle}
      >
        {state.characters.map(c => {
          const count = state.memories.filter(m => m.characterId === c.id).length;
          const active = selectedCharId === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setSelectedCharId(c.id);
                setEditingId(null);
                setNewContent('');
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-all cursor-pointer border ${
                active
                  ? 'bg-indigo-600 text-white border-indigo-500 shadow-sm'
                  : 'hover:opacity-90'
              }`}
              style={active ? undefined : bars.inputStyle}
            >
              <span
                className="w-4 h-4 rounded-full text-[10px] flex items-center justify-center text-white font-bold overflow-hidden"
                style={{ backgroundColor: c.avatarColor }}
              >
                {c.avatarUrl ? (
                  <img src={c.avatarUrl} alt={c.name} className="w-full h-full object-cover" />
                ) : (
                  c.avatarText || c.name?.[0] || 'T'
                )}
              </span>
              <span>{c.name || '未命名'}</span>
              <span className={`text-[10px] ${active ? 'text-indigo-100' : 'opacity-65'}`}>
                ({count})
              </span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => {
            setSelectedCharId('global');
            setEditingId(null);
            setNewContent('');
          }}
          className={`px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 transition-all cursor-pointer border ${
            selectedCharId === 'global'
              ? 'bg-slate-800 text-white border-slate-700 shadow-sm'
              : 'hover:opacity-90'
          }`}
          style={selectedCharId === 'global' ? undefined : bars.inputStyle}
        >
          全局共享 ({state.memories.filter(m => m.characterId === 'global').length})
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* 人脑记忆 · 艾宾浩斯遗忘曲线科学面板 */}
        <div className="p-4 rounded-3xl bg-white/72 backdrop-blur-xl border border-white/85 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-xl bg-indigo-500/15 text-indigo-600 flex items-center justify-center shrink-0">
                <Brain className="w-4 h-4" />
              </div>
              <div>
                <div className="font-bold text-xs text-slate-800">
                  人脑记忆 · 艾宾浩斯遗忘曲线
                </div>
                <div className="text-[10px] text-slate-500">
                  先快后慢自然衰减 · 线索唤醒舌尖记忆 · 仅限「{selectedCharName}」
                </div>
              </div>
            </div>

            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={ebbinghausEnabled}
                onChange={e => onUpdateConfig({ enableEbbinghausMemory: e.target.checked })}
                className="sr-only peer"
              />
              <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600"></div>
            </label>
          </div>

          {showCurveScience && (
            <>
              {/* SVG 艾宾浩斯遗忘曲线对比图 */}
              <div className="p-3 rounded-2xl bg-indigo-50/65 border border-indigo-100/90 space-y-2">
                <div className="flex items-center justify-between text-[10px] text-indigo-900 font-semibold">
                  <span>记忆留存率演化轨迹（实线：强化复习 / 虚线：未复习自然遗忘）</span>
                </div>
                <svg viewBox="0 0 320 96" className="w-full h-24 overflow-visible">
                  <line x1="22" y1="12" x2="22" y2="78" stroke="#cbd5e1" strokeWidth="1" />
                  <line x1="22" y1="78" x2="306" y2="78" stroke="#cbd5e1" strokeWidth="1" />
                  <text x="2" y="16" fontSize="8" fill="#64748b">100%</text>
                  <text x="6" y="48" fontSize="8" fill="#64748b">50%</text>
                  <text x="6" y="79" fontSize="8" fill="#94a3b8">20%</text>

                  {/* 强化复习曲线 */}
                  <path
                    d="M 24 14 Q 90 18, 165 23 T 302 28"
                    fill="none"
                    stroke="#10b981"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  {/* 经典艾宾浩斯遗忘曲线: 100 -> 58.2 -> 44.2 -> 33.7 -> 25.4 */}
                  <path
                    d="M 24 14 C 55 42, 75 45, 92 47 C 122 51, 140 53, 162 56 C 198 60, 215 62, 234 63 C 260 66, 282 67, 302 68"
                    fill="none"
                    stroke="#6366f1"
                    strokeWidth="2"
                    strokeDasharray="4 3"
                  />

                  {[
                    { x: 24, y: 14, txt: '100%' },
                    { x: 92, y: 47, txt: '58.2%' },
                    { x: 162, y: 56, txt: '44.2%' },
                    { x: 234, y: 63, txt: '33.7%' },
                    { x: 302, y: 68, txt: '25.4%' },
                  ].map((pt, i) => (
                    <g key={i}>
                      <circle cx={pt.x} cy={pt.y} r="3" fill="#4f46e5" />
                      <text x={pt.x - 10} y={pt.y - 6} fontSize="8" fill="#312e81" fontWeight="600">
                        {pt.txt}
                      </text>
                    </g>
                  ))}

                  <text x="20" y="91" fontSize="8" fill="#64748b">刚刚</text>
                  <text x="76" y="91" fontSize="8" fill="#64748b">20分钟</text>
                  <text x="148" y="91" fontSize="8" fill="#64748b">1小时</text>
                  <text x="224" y="91" fontSize="8" fill="#64748b">1天</text>
                  <text x="288" y="91" fontSize="8" fill="#64748b">6天</text>
                </svg>

                <div className="grid grid-cols-5 gap-1 pt-1">
                  {EBBINGHAUS_BENCHMARKS.map(b => (
                    <div key={b.label} className="text-center px-1 py-1 rounded-lg bg-white/75 border border-white text-[9px]">
                      <div className="text-slate-500">{b.label}</div>
                      <div className="font-bold text-indigo-700 font-mono">{b.pct}%</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 四大遗忘机制说明 */}
              <div className="grid grid-cols-2 gap-2 text-[10px] text-slate-600 leading-relaxed">
                <div className="p-2 rounded-xl bg-white/65 border border-white">
                  <span className="font-bold text-slate-800">痕迹衰退说：</span>
                  不复习的记忆随时间先快后慢衰退，点击“强化复习”可成倍延长半衰期。
                </div>
                <div className="p-2 rounded-xl bg-white/65 border border-white">
                  <span className="font-bold text-slate-800">干扰说：</span>
                  自动屏蔽低留存冷门记忆与其它角色设定，防止新旧记忆前摄/倒摄干扰。
                </div>
                <div className="p-2 rounded-xl bg-white/65 border border-white">
                  <span className="font-bold text-slate-800">提取失败说：</span>
                  淡忘的记忆并未消失，只要聊天提及关键词“线索”即刻打破舌尖现象唤醒。
                </div>
                <div className="p-2 rounded-xl bg-white/65 border border-white">
                  <span className="font-bold text-slate-800">突触优化：</span>
                  大脑主动修剪冗余突触，重要约定可点“固化”永久铭记在海马体中。
                </div>
              </div>
            </>
          )}
        </div>

        {/* 记忆控制滑块 */}
        <div className="p-4 rounded-3xl bg-white/68 backdrop-blur-xl border border-white/80 space-y-4 shadow-sm">
          <h3 className="font-semibold text-xs text-slate-700 tracking-wide">上下文与工作记忆微调</h3>

          {(() => {
            const wechatLimit =
              state.apiConfig.wechatPreset?.maxContextTokens ?? state.apiConfig.maxContextTokens ?? 65536;
            const novelLimit =
              state.apiConfig.novelPreset?.maxContextTokens ?? 131072;
            return (
              <div className="p-3 rounded-2xl bg-indigo-50/70 border border-indigo-100 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-indigo-900 whitespace-nowrap shrink-0">上下文 Token 上限</span>
                  <span className="font-mono font-bold text-indigo-600 whitespace-nowrap">
                    微信 {Math.round(wechatLimit / 1024)}K · 小说 {Math.round(novelLimit / 1024)}K
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { label: '32K', val: 32768 },
                    { label: '64K 默认', val: 65536 },
                    { label: '128K 长聊', val: 131072 },
                    { label: '200K 超长', val: 204800 },
                  ].map(opt => {
                    const active = wechatLimit === opt.val;
                    return (
                      <button
                        key={opt.val}
                        type="button"
                        onClick={() =>
                          onUpdateConfig({
                            maxContextTokens: opt.val,
                            ...(state.apiConfig.wechatPreset
                              ? {
                                  wechatPreset: {
                                    ...state.apiConfig.wechatPreset,
                                    maxContextTokens: opt.val,
                                  },
                                }
                              : {}),
                            ...(state.apiConfig.novelPreset
                              ? {
                                  novelPreset: {
                                    ...state.apiConfig.novelPreset,
                                    maxContextTokens: Math.max(opt.val, 131072),
                                  },
                                }
                              : {}),
                          })
                        }
                        className={`py-1.5 px-1 rounded-xl text-[11px] font-semibold border transition-all cursor-pointer ${
                          active
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                            : 'bg-white/85 text-slate-700 border-white hover:border-indigo-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-slate-600">每次对话带上的最近聊天条数:</span>
              <span className="font-mono font-bold text-indigo-600">{state.apiConfig.contextWindowSize} 条</span>
            </div>
            <input
              type="range"
              min={8}
              max={300}
              step={4}
              value={state.apiConfig.contextWindowSize}
              onChange={e => onUpdateConfig({ contextWindowSize: Number(e.target.value) })}
              className="w-full accent-indigo-600 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400 mt-0.5">
              <span>精简 (8条)</span>
              <span>默认推荐 (80条)</span>
              <span>超长上下文 (300条)</span>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-slate-600">长期记忆注入上限:</span>
              <span className="font-mono font-bold text-indigo-600">{state.apiConfig.maxMemoryCount} 条</span>
            </div>
            <input
              type="range"
              min={10}
              max={200}
              step={5}
              value={state.apiConfig.maxMemoryCount}
              onChange={e => onUpdateConfig({ maxMemoryCount: Number(e.target.value) })}
              className="w-full accent-indigo-600 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400 mt-0.5">
              <span>10条</span>
              <span>默认推荐 (60条)</span>
              <span>200条</span>
            </div>
          </div>

          <div className="pt-2 border-t border-white/60 flex items-center justify-between">
            <div>
              <div className="text-xs font-medium text-slate-700">旧长聊自动分块总结</div>
              <div className="text-[11px] text-slate-400">
                每满 {state.apiConfig.contextWindowSize} 条自动总结成 1 条长期记忆
              </div>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={state.apiConfig.enableAutoSummarize}
                onChange={e => onUpdateConfig({ enableAutoSummarize: e.target.checked })}
                className="sr-only peer"
              />
              <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600"></div>
            </label>
          </div>
        </div>

        {/* 新增/编辑记忆输入框 */}
        <div className="p-4 rounded-3xl bg-white/68 backdrop-blur-xl border border-white/80 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-xs text-slate-700">
              {editingId ? `编辑「${selectedCharName}」记忆` : `新建「${selectedCharName}」的专属记忆`}
            </h3>
            {editingId && (
              <button
                onClick={() => {
                  setEditingId(null);
                  setNewContent('');
                }}
                className="text-xs text-slate-500 hover:text-slate-700 cursor-pointer"
              >
                取消修改
              </button>
            )}
          </div>

          <ExpandableTextarea
            modalTitle={`长期记忆 · ${selectedCharName}`}
            value={newContent}
            onChange={e => setNewContent(e.target.value)}
            placeholder={`填写只属于「${selectedCharName}」的长期记忆、约定或习惯...`}
            className="w-full p-3 rounded-xl border border-white/80 bg-white/80 text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 h-20"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-slate-500">分类:</span>
              <select
                value={newCategory}
                onChange={e => setNewCategory(e.target.value as AppState['memories'][0]['category'])}
                className="px-2 py-1 rounded-lg border border-white/80 bg-white/85 text-xs text-slate-700 outline-none"
              >
                {categories.map(c => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <span className="text-[11px] text-slate-500 ml-2">重要度:</span>
              <select
                value={newImportance}
                onChange={e => setNewImportance(e.target.value as AppState['memories'][0]['importance'])}
                className="px-2 py-1 rounded-lg border border-white/80 bg-white/85 text-xs text-slate-700 outline-none"
              >
                <option value="high">核心置顶</option>
                <option value="medium">日常记忆</option>
                <option value="low">琐碎点滴</option>
              </select>
            </div>

            <button
              onClick={handleAddOrUpdate}
              disabled={!newContent.trim()}
              className="flex items-center gap-1 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-50 active:scale-95 transition-all shadow-sm cursor-pointer"
            >
              {editingId ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{editingId ? '保存修改' : '存入海马体'}</span>
            </button>
          </div>
        </div>

        {/* 记忆列表搜索与突触修剪 */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-semibold text-slate-600">
              「{selectedCharName}」的记忆库 ({filteredMemories.length})
            </span>
            <div className="flex items-center gap-2">
              {dormantCount > 0 && (
                <button
                  type="button"
                  onClick={handlePruneDormant}
                  className="px-2.5 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                  title="清理留存率低于 20% 且未固化的休眠记忆"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>修剪休眠 ({dormantCount})</span>
                </button>
              )}
              <input
                type="text"
                placeholder="搜索记忆关键词..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="px-3 py-1 rounded-full border border-white/80 text-xs bg-white/80 text-slate-700 placeholder-slate-400 outline-none focus:border-indigo-500 w-32"
              />
            </div>
          </div>

          {filteredMemories.length === 0 ? (
            <div className="text-center py-8 text-xs text-slate-500 bg-white/55 backdrop-blur-md rounded-2xl border border-dashed border-white/80">
              「{selectedCharName}」暂无专属记忆。在上方添加或聊天时发送“记住……”自动收录。
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredMemories.map(mem => {
                const metric = memoryMetrics.get(mem.id) || getMemoryBrainMetric(mem, now);
                const retentionColor =
                  metric.stage === 'pinned'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : metric.retentionPct >= 55
                    ? 'bg-sky-50 text-sky-700 border-sky-200'
                    : metric.retentionPct >= 34
                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                    : 'bg-rose-50 text-rose-600 border-rose-200';

                return (
                  <div
                    key={mem.id}
                    className="p-3.5 rounded-2xl bg-white/70 backdrop-blur-xl border border-white/85 shadow-sm space-y-2 hover:bg-white/85 transition-all"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-medium text-[10px]">
                          {mem.category}
                        </span>
                        <span className={`px-2 py-0.5 rounded-md border font-semibold text-[10px] font-mono ${retentionColor}`}>
                          {mem.isPinned ? '100% 海马体固化' : `${metric.retentionPct}% ${metric.stageLabel}`}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          强化 {mem.reviewCount ?? 0} 次 · {metric.elapsedLabel}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => handleEditClick(mem)}
                          className="p-1 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                          title="编辑"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDelete(mem.id)}
                          className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          title="删除"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <p className="text-xs text-slate-800 leading-relaxed font-normal">
                      {mem.content}
                    </p>

                    {/* 留存率进度条 + 强化复习 / 固化按钮 */}
                    <div className="flex items-center justify-between gap-3 pt-1">
                      <div className="flex-1 h-1.5 rounded-full bg-slate-200/70 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            mem.isPinned
                              ? 'bg-emerald-500'
                              : metric.retentionPct >= 55
                              ? 'bg-sky-500'
                              : metric.retentionPct >= 34
                              ? 'bg-amber-400'
                              : 'bg-rose-400'
                          }`}
                          style={{ width: `${Math.min(100, Math.max(8, mem.isPinned ? 100 : metric.retentionPct))}%` }}
                        />
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {!mem.isPinned && (
                          <button
                            type="button"
                            onClick={() => handleReinforce(mem.id)}
                            className="px-2 py-0.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[10px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                            title="按间隔重复强化一次记忆痕迹"
                          >
                            <RotateCw className="w-2.5 h-2.5" />
                            <span>强化复习</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleTogglePin(mem.id)}
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold flex items-center gap-1 cursor-pointer transition-colors backdrop-blur-md border ${
                            mem.isPinned
                              ? 'bg-white/45 hover:bg-white/75 border-slate-400/70 text-slate-900'
                              : 'bg-white/65 hover:bg-white text-slate-600 border-slate-200/80'
                          }`}
                          title={mem.isPinned ? '取消永久固化' : '固化到海马体，永不遗忘'}
                        >
                          <Pin className="w-2.5 h-2.5" />
                          <span>{mem.isPinned ? '已固化' : '固化'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
