import React from 'react';
import {
  ApiConfig,
  AppState,
  GlobalPresetScope,
  ModeSamplingPreset,
  PromptBlockItem,
  PromptMode,
  QuickReplyItem,
  RegexScriptItem,
} from '../types';
import {
  ArrowLeft, Sliders, CheckCircle2, Plus, Trash2,
  ChevronDown, ChevronUp, Shield, RotateCcw,
  Upload, Download, Zap, Code2, BookmarkPlus, Save, Pencil, Check,
  BookOpen, Search
} from 'lucide-react';
import {
  resolveModePreset,
  resolvePresetJailbreakText,
  resolveRawGlobalPreset,
} from '../utils/ai';
import {
  DEFAULT_WECHAT_CORE_RULES,
  DEFAULT_NOVEL_CORE_RULES,
  DEFAULT_QUICK_REPLIES,
} from '../utils/stDefaults';
import { ExpandableTextarea } from './ExpandableTextarea';
import { resolveThemeBars } from '../utils/themeStyle';
import { saveExportFile } from '../utils/deviceTransfer';
import { parseSillyTavernPresetJson } from '../utils/meowssiah';

interface Props {
  config: ApiConfig;
  state?: AppState;
  onSave: (config: ApiConfig) => void;
  onClose: () => void;
}

function cloneSamplingPresetSnapshot(preset: ModeSamplingPreset): ModeSamplingPreset {
  return {
    ...preset,
    promptBlocks: Array.isArray(preset.promptBlocks)
      ? preset.promptBlocks.map(b => ({ ...b }))
      : undefined,
  };
}

type PresetEditorTab = PromptMode | 'global';

export const SamplingPresetView: React.FC<Props> = ({ config, state, onSave, onClose }) => {
  const bars = resolveThemeBars(state?.theme);

  const hydratePreset = (preset: ModeSamplingPreset): ModeSamplingPreset => ({
    ...preset,
    jailbreakContent:
      typeof preset.jailbreakContent === 'string'
        ? preset.jailbreakContent
        : resolvePresetJailbreakText(preset, config),
  });

  const initialWechat = hydratePreset(resolveModePreset({ ...config, globalPresetScope: 'none' }, 'wechat'));
  const initialNovel = hydratePreset(resolveModePreset({ ...config, globalPresetScope: 'none' }, 'novel'));
  const initialGlobal = hydratePreset(resolveRawGlobalPreset(config));

  const [editingMode, setEditingMode] = React.useState<PresetEditorTab>('wechat');
  const [formData, setFormData] = React.useState<ApiConfig>({
    ...config,
    topP: initialWechat.topP,
    topK: initialWechat.topK,
    repetitionPenalty: initialWechat.repetitionPenalty,
    frequencyPenalty: initialWechat.frequencyPenalty,
    presencePenalty: initialWechat.presencePenalty,
    maxTokens: initialWechat.maxTokens,
    maxContextTokens: initialWechat.maxContextTokens ?? 32768,
    worldBookScanDepth: initialWechat.worldBookScanDepth,
    enableAuthorNote: initialWechat.enableAuthorNote,
    enableJailbreak: initialWechat.enableJailbreak,
    jailbreakPrompt: initialWechat.jailbreakContent || '',
    authorNote: initialWechat.authorNote,
    authorNoteDepth: initialWechat.authorNoteDepth,
    stripThoughtTags: initialWechat.stripThoughtTags,
    wechatPreset: initialWechat,
    novelPreset: initialNovel,
    globalPreset: initialGlobal,
    globalPresetScope: config.globalPresetScope || 'none',
    savedSamplingPresets: Array.isArray(config.savedSamplingPresets) ? config.savedSamplingPresets : [],
    activeSamplingPresetId: config.activeSamplingPresetId || '',
    quickReplies:
      Array.isArray(config.quickReplies) ? config.quickReplies : DEFAULT_QUICK_REPLIES,
    regexScripts: Array.isArray(config.regexScripts) ? config.regexScripts : [],
  });

  const [showQuickReplies, setShowQuickReplies] = React.useState(false);
  const [showRegexScripts, setShowRegexScripts] = React.useState(false);
  const [showPresetEntries, setShowPresetEntries] = React.useState(true);
  const [entryFilter, setEntryFilter] = React.useState<'all' | 'on' | 'off'>('all');
  const [entryQuery, setEntryQuery] = React.useState('');
  const [expandedEntryIds, setExpandedEntryIds] = React.useState<Record<string, boolean>>({});
  const [presetFeedback, setPresetFeedback] = React.useState<string | null>(null);
  const [savedTip, setSavedTip] = React.useState(false);
  const [newSamplingPresetName, setNewSamplingPresetName] = React.useState('');
  const [renamingPresetId, setRenamingPresetId] = React.useState<string | null>(null);
  const [renameDraft, setRenameDraft] = React.useState('');
  const [confirmDeleteCustomId, setConfirmDeleteCustomId] = React.useState<string | null>(null);
  const [customPresetNotice, setCustomPresetNotice] = React.useState<string | null>(null);
  const presetFileInputRef = React.useRef<HTMLInputElement | null>(null);

  const activeModePreset: ModeSamplingPreset =
    editingMode === 'global'
      ? formData.globalPreset || initialGlobal
      : editingMode === 'novel'
        ? formData.novelPreset || initialNovel
        : formData.wechatPreset || initialWechat;

  const updateModePreset = (patch: Partial<ModeSamplingPreset>) => {
    setFormData(prev => {
      const current =
        editingMode === 'global'
          ? prev.globalPreset || initialGlobal
          : editingMode === 'novel'
            ? prev.novelPreset || initialNovel
            : prev.wechatPreset || initialWechat;
      const nextModePreset = { ...current, ...patch };
      const next: ApiConfig = {
        ...prev,
        ...(editingMode === 'global'
          ? { globalPreset: nextModePreset }
          : editingMode === 'novel'
            ? { novelPreset: nextModePreset }
            : { wechatPreset: nextModePreset }),
      };
      if (editingMode === 'wechat') {
        next.temperature = nextModePreset.temperature;
        next.topP = nextModePreset.topP;
        next.topK = nextModePreset.topK;
        next.repetitionPenalty = nextModePreset.repetitionPenalty;
        next.frequencyPenalty = nextModePreset.frequencyPenalty;
        next.presencePenalty = nextModePreset.presencePenalty;
        next.maxTokens = nextModePreset.maxTokens;
        next.maxContextTokens = nextModePreset.maxContextTokens ?? 32768;
        next.worldBookScanDepth = nextModePreset.worldBookScanDepth;
        next.systemPromptOverride = nextModePreset.systemPromptOverride;
        next.enableAuthorNote = nextModePreset.enableAuthorNote;
        next.authorNote = nextModePreset.authorNote;
        next.authorNoteDepth = nextModePreset.authorNoteDepth;
        next.enableJailbreak = nextModePreset.enableJailbreak;
        next.activeJailbreakPresetId = nextModePreset.activeJailbreakPresetId;
        if (nextModePreset.jailbreakContent !== undefined) {
          next.jailbreakPrompt = nextModePreset.jailbreakContent;
        }
        next.stripThoughtTags = nextModePreset.stripThoughtTags;
      }
      return next;
    });
  };

  const handleExportStPreset = () => {
    const jbText = resolvePresetJailbreakText(activeModePreset, formData);
    const currentPromptBlocks = Array.isArray(activeModePreset.promptBlocks)
      ? activeModePreset.promptBlocks
      : [];
    const payload = {
      name: `Weimian_${editingMode}_Preset`,
      temperature: activeModePreset.temperature,
      top_p: activeModePreset.topP,
      top_k: activeModePreset.topK,
      repetition_penalty: activeModePreset.repetitionPenalty,
      frequency_penalty: activeModePreset.frequencyPenalty,
      presence_penalty: activeModePreset.presencePenalty,
      openai_max_tokens: activeModePreset.maxTokens,
      openai_max_context: activeModePreset.maxContextTokens ?? 8192,
      prompts: [
        {
          identifier: 'main',
          name: 'Main Prompt',
          role: 'system',
          content: activeModePreset.systemPromptOverride || '',
          enabled: true,
        },
        {
          identifier: 'jailbreak',
          name: 'Post-History Instructions (Jailbreak)',
          role: 'system',
          content: jbText,
          enabled: activeModePreset.enableJailbreak,
        },
        ...currentPromptBlocks
          .filter(b => b.kind === 'custom')
          .map(b => ({
            identifier: b.id,
            name: b.name,
            role: b.role,
            content: b.content || '',
            enabled: b.enabled,
          })),
      ],
      prompt_order_wechat_rp: currentPromptBlocks,
    };
    void saveExportFile({
      filename: `weimian_${editingMode}_preset.json`,
      content: JSON.stringify(payload, null, 2),
      mimeType: 'application/json',
    }).then(res => {
      if (res.ok) {
        const modeText = editingMode === 'global' ? '全局预设' : editingMode === 'novel' ? '小说模式' : '微信模式';
        setPresetFeedback(`已导出 ${modeText}预设 JSON`);
      } else {
        setPresetFeedback(res.detail);
      }
    });
  };

  const handleImportStPresetFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const json = JSON.parse(String(ev.target?.result || '{}')) as Record<string, unknown>;
        const imported = parseSillyTavernPresetJson(json);
        const patch: Partial<ModeSamplingPreset> = {};
        if (typeof imported.temperature === 'number') patch.temperature = imported.temperature;
        if (typeof imported.topP === 'number') patch.topP = imported.topP;
        if (typeof imported.topK === 'number') patch.topK = imported.topK;
        if (typeof imported.repetitionPenalty === 'number') patch.repetitionPenalty = imported.repetitionPenalty;
        if (typeof imported.frequencyPenalty === 'number') patch.frequencyPenalty = imported.frequencyPenalty;
        if (typeof imported.presencePenalty === 'number') patch.presencePenalty = imported.presencePenalty;
        if (typeof imported.maxTokens === 'number') patch.maxTokens = imported.maxTokens;
        if (typeof imported.maxContextTokens === 'number') patch.maxContextTokens = imported.maxContextTokens;
        if (imported.systemPromptOverride) patch.systemPromptOverride = imported.systemPromptOverride;
        if (typeof imported.enableJailbreak === 'boolean') patch.enableJailbreak = imported.enableJailbreak;
        if (imported.jailbreakContent) patch.jailbreakContent = imported.jailbreakContent;

        if (Array.isArray(imported.promptBlocks)) {
          if (Array.isArray(json.prompt_order_wechat_rp)) {
            patch.promptBlocks = imported.promptBlocks;
          } else {
            const existingBlocks = Array.isArray(activeModePreset.promptBlocks)
              ? activeModePreset.promptBlocks
              : [];
            const existingIds = new Set(existingBlocks.map(b => b.id));
            const merged = [
              ...existingBlocks,
              ...imported.promptBlocks.filter(b => !existingIds.has(b.id)),
            ];
            patch.promptBlocks = merged;
          }
        }

        if (Array.isArray(imported.safeRegexScripts) && imported.safeRegexScripts.length > 0) {
          setFormData(prev => {
            const existing = Array.isArray(prev.regexScripts) ? prev.regexScripts : [];
            const existingIds = new Set(existing.map(r => r.id));
            return {
              ...prev,
              regexScripts: [
                ...existing,
                ...imported.safeRegexScripts!.filter(r => !existingIds.has(r.id)),
              ],
            };
          });
        }

        updateModePreset(patch);
        const parts = [`已导入「${file.name}」`];
        if (imported.importedBlockCount > 0) parts.push(`${imported.importedBlockCount} 条规则`);
        if (imported.skippedPromptCount > 0) parts.push(`已过滤 ${imported.skippedPromptCount} 条不兼容脚本/占位`);
        if (imported.skippedRegexCount > 0) parts.push(`已屏蔽 ${imported.skippedRegexCount} 条网页端HTML正则`);
        setPresetFeedback(`${parts.join('，')}，点击底部保存即可生效`);
      } catch {
        setPresetFeedback('导入失败：JSON 格式无法解析');
      }
    };
    reader.readAsText(file);
  };

  const buildSyncPayload = (nextData: ApiConfig): ApiConfig => {
    const wechatJb = nextData.wechatPreset
      ? resolvePresetJailbreakText(nextData.wechatPreset, nextData)
      : nextData.jailbreakPrompt ?? '';
    return {
      ...nextData,
      jailbreakPrompt: wechatJb,
    };
  };

  const savedCustomPresets = formData.savedSamplingPresets || [];
  const activeCustomPreset = savedCustomPresets.find(p => p.id === formData.activeSamplingPresetId);

  const showCustomNotice = (msg: string) => {
    setCustomPresetNotice(msg);
    window.setTimeout(() => setCustomPresetNotice(null), 2600);
  };

  const handleCreateCustomSamplingPreset = () => {
    const modeLabel = editingMode === 'global' ? '全局' : editingMode === 'novel' ? '小说' : '微信';
    const cleanName =
      newSamplingPresetName.trim() ||
      `${modeLabel}预设 ${savedCustomPresets.length + 1}`;
    const id = 'sp_' + Date.now();
    const snapshot = cloneSamplingPresetSnapshot({
      ...activeModePreset,
      jailbreakContent: resolvePresetJailbreakText(activeModePreset, formData),
    });
    const newItem = {
      id,
      name: cleanName,
      baseMode: editingMode,
      preset: snapshot,
      updatedAt: Date.now(),
    };
    const nextData: ApiConfig = {
      ...formData,
      savedSamplingPresets: [newItem, ...savedCustomPresets],
      activeSamplingPresetId: id,
    };
    setFormData(nextData);
    onSave(buildSyncPayload(nextData));
    setNewSamplingPresetName('');
    showCustomNotice(`已新建并保存预设「${cleanName}」`);
  };

  const handleApplyCustomSamplingPreset = (presetId: string) => {
    const picked = savedCustomPresets.find(p => p.id === presetId);
    if (!picked) return;
    const cloned = hydratePreset(cloneSamplingPresetSnapshot(picked.preset));
    const nextData: ApiConfig = {
      ...formData,
      activeSamplingPresetId: picked.id,
      ...(picked.baseMode === 'global'
        ? { globalPreset: cloned }
        : picked.baseMode === 'novel'
          ? { novelPreset: cloned }
          : {
              wechatPreset: cloned,
              temperature: cloned.temperature,
              topP: cloned.topP,
              topK: cloned.topK,
              repetitionPenalty: cloned.repetitionPenalty,
              frequencyPenalty: cloned.frequencyPenalty,
              presencePenalty: cloned.presencePenalty,
              maxTokens: cloned.maxTokens,
              maxContextTokens: cloned.maxContextTokens ?? 32768,
              worldBookScanDepth: cloned.worldBookScanDepth,
              systemPromptOverride: cloned.systemPromptOverride,
              enableAuthorNote: cloned.enableAuthorNote,
              authorNote: cloned.authorNote,
              authorNoteDepth: cloned.authorNoteDepth,
              enableJailbreak: cloned.enableJailbreak,
              activeJailbreakPresetId: cloned.activeJailbreakPresetId,
              jailbreakPrompt: cloned.jailbreakContent || '',
              stripThoughtTags: cloned.stripThoughtTags,
            }),
    };
    setEditingMode(picked.baseMode);
    setConfirmDeleteCustomId(null);
    setRenamingPresetId(null);
    setFormData(nextData);
    onSave(buildSyncPayload(nextData));
    showCustomNotice(`已切换至预设「${picked.name}」`);
  };

  const handleOverwriteCustomSamplingPreset = () => {
    if (!activeCustomPreset) return;
    const updatedList = savedCustomPresets.map(p =>
      p.id === activeCustomPreset.id
        ? {
            ...p,
            baseMode: editingMode,
            preset: cloneSamplingPresetSnapshot(activeModePreset),
            updatedAt: Date.now(),
          }
        : p
    );
    const nextData: ApiConfig = {
      ...formData,
      savedSamplingPresets: updatedList,
    };
    setFormData(nextData);
    onSave(buildSyncPayload(nextData));
    showCustomNotice(`已更新覆盖预设「${activeCustomPreset.name}」`);
  };

  const handleCommitRenameCustomPreset = (presetId: string) => {
    const clean = renameDraft.trim();
    if (!clean) {
      setRenamingPresetId(null);
      return;
    }
    const nextData: ApiConfig = {
      ...formData,
      savedSamplingPresets: savedCustomPresets.map(p =>
        p.id === presetId ? { ...p, name: clean, updatedAt: Date.now() } : p
      ),
    };
    setFormData(nextData);
    onSave(buildSyncPayload(nextData));
    setRenamingPresetId(null);
    showCustomNotice(`预设已重命名为「${clean}」`);
  };

  const handleDeleteCustomSamplingPreset = (presetId: string) => {
    const target = savedCustomPresets.find(p => p.id === presetId);
    const remaining = savedCustomPresets.filter(p => p.id !== presetId);
    const nextData: ApiConfig = {
      ...formData,
      savedSamplingPresets: remaining,
      activeSamplingPresetId:
        formData.activeSamplingPresetId === presetId ? '' : formData.activeSamplingPresetId,
    };
    setFormData(nextData);
    onSave(buildSyncPayload(nextData));
    setConfirmDeleteCustomId(null);
    if (target) showCustomNotice(`已删除预设「${target.name}」`);
  };

  const handleSave = () => {
    onSave(buildSyncPayload(formData));
    setSavedTip(true);
    setTimeout(() => setSavedTip(false), 2000);
  };

  const cardClass = 'p-4 rounded-3xl bg-white/75 backdrop-blur-xl border border-white/85 shadow-sm space-y-4';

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
          <Sliders className="w-4 h-4 text-blue-600" />
          <h2 className="font-bold text-sm" style={{ color: bars.navTextColor }}>预设和破限</h2>
        </div>
      </div>

      {/* 三等分模式切换栏：微信预设 | 小说预设 | 全局预设 */}
      <div
        className="px-4 py-2.5 shrink-0 transition-all"
        style={bars.subBarStyle}
      >
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl border" style={bars.inputStyle}>
          {([
            { id: 'wechat', label: '微信预设' },
            { id: 'novel', label: '小说预设' },
            { id: 'global', label: '全局预设' },
          ] as const).map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setEditingMode(tab.id)}
              className={`py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                editingMode === tab.id
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'opacity-80 hover:opacity-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {editingMode === 'global' && (
          <div className={cardClass}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700">全局预设生效范围</span>
              <span className="text-[11px] font-semibold text-indigo-600">
                {formData.globalPresetScope === 'wechat'
                  ? '与微信预设叠加'
                  : formData.globalPresetScope === 'novel'
                    ? '与小说预设叠加'
                    : formData.globalPresetScope === 'both'
                      ? '微信与小说同时生效'
                      : '暂未启用'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {([
                { id: 'none', label: '暂不启用' },
                { id: 'wechat', label: '和微信一起用' },
                { id: 'novel', label: '和小说一起用' },
                { id: 'both', label: '微信和小说一起用' },
              ] as { id: GlobalPresetScope; label: string }[]).map(opt => {
                const active = (formData.globalPresetScope || 'none') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFormData(prev => ({ ...prev, globalPresetScope: opt.id }))}
                    className={`py-2 px-2.5 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
                      active
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {/* 我的自建采样预设方案（支持新建命名、随时切换、覆盖更新、重命名、删除） */}
        <div className={cardClass}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <BookmarkPlus className="w-4 h-4 text-blue-600" />
              <span className="text-xs font-bold text-slate-700">
                我的预设方案（含参数·规则·破限 · {savedCustomPresets.length}）
              </span>
            </div>
            {activeCustomPreset && (
              <span className="text-[11px] font-semibold text-blue-700 truncate max-w-[140px]">
                当前：{activeCustomPreset.name}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newSamplingPresetName}
              onChange={e => setNewSamplingPresetName(e.target.value)}
              placeholder="输入新预设名称（如：深夜细腻微信）..."
              className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:border-blue-500"
            />
            <button
              type="button"
              onClick={handleCreateCustomSamplingPreset}
              className="min-h-[40px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1 shrink-0 active:scale-95 transition-all cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>新建并保存</span>
            </button>
          </div>

          {customPresetNotice && (
            <div className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] font-medium text-emerald-700">
              {customPresetNotice}
            </div>
          )}

          {savedCustomPresets.length > 0 ? (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {savedCustomPresets.map(sp => {
                  const isActive = sp.id === formData.activeSamplingPresetId;
                  return (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => handleApplyCustomSamplingPreset(sp.id)}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-all cursor-pointer flex items-center gap-1.5 ${
                        isActive
                          ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span>{sp.name}</span>
                      <span className={`text-[10px] ${isActive ? 'text-blue-100' : 'text-slate-400'}`}>
                        · {sp.baseMode === 'global' ? '全局' : sp.baseMode === 'novel' ? '小说' : '微信'}
                      </span>
                    </button>
                  );
                })}
              </div>

              {activeCustomPreset && (
                <div className="pt-2 border-t border-slate-200/70 space-y-2">
                  {renamingPresetId === activeCustomPreset.id ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={renameDraft}
                        onChange={e => setRenameDraft(e.target.value)}
                        placeholder="输入新名称..."
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border border-blue-300 bg-white text-xs text-slate-800 outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleCommitRenameCustomPreset(activeCustomPreset.id)}
                        className="min-h-[36px] px-3 rounded-xl bg-blue-600 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>确定</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingPresetId(null)}
                        className="min-h-[36px] px-2.5 rounded-xl bg-slate-100 text-slate-600 text-[11px] font-medium cursor-pointer"
                      >
                        取消
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleOverwriteCustomSamplingPreset}
                        className="min-h-[38px] px-3 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>将当前参数覆盖到此预设</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingPresetId(activeCustomPreset.id);
                          setRenameDraft(activeCustomPreset.name);
                          setConfirmDeleteCustomId(null);
                        }}
                        className="min-h-[38px] px-3 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>重命名</span>
                      </button>
                      {confirmDeleteCustomId === activeCustomPreset.id ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomSamplingPreset(activeCustomPreset.id)}
                          className="min-h-[38px] px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>确认删除？</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCustomId(activeCustomPreset.id)}
                          className="min-h-[38px] px-3 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-600 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>删除</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : null}
        </div>

        {/* 采样与生成参数 */}
        <div className={cardClass}>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <span className="text-xs font-bold text-slate-700">
              {editingMode === 'global' ? '全局采样参数' : editingMode === 'novel' ? '小说模式采样参数' : '微信模式采样参数'}
            </span>
            {editingMode === 'wechat' ? (
              <div className="flex items-center gap-1 text-[10px]">
                <button
                  type="button"
                  onClick={() =>
                    updateModePreset({
                      temperature: 0.75,
                      topP: 0.9,
                      topK: 0,
                      repetitionPenalty: 1.05,
                      frequencyPenalty: 0.1,
                      presencePenalty: 0.1,
                      maxTokens: 600,
                    })
                  }
                  className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 cursor-pointer"
                >
                  微信拟真
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateModePreset({
                      temperature: 1.0,
                      topP: 0.95,
                      topK: 40,
                      repetitionPenalty: 1.1,
                      frequencyPenalty: 0.15,
                      presencePenalty: 0.2,
                      maxTokens: 800,
                    })
                  }
                  className="px-2 py-0.5 rounded bg-pink-50 text-pink-700 hover:bg-pink-100 cursor-pointer"
                >
                  高创意细腻
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateModePreset({
                      temperature: 0.55,
                      topP: 0.85,
                      topK: 0,
                      repetitionPenalty: 1.0,
                      frequencyPenalty: 0.05,
                      presencePenalty: 0.05,
                      maxTokens: 500,
                    })
                  }
                  className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                >
                  稳重克制
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1 text-[10px]">
                <button
                  type="button"
                  onClick={() =>
                    updateModePreset({
                      temperature: 0.92,
                      topP: 0.95,
                      topK: 0,
                      repetitionPenalty: 1.06,
                      frequencyPenalty: 0.05,
                      presencePenalty: 0.08,
                      maxTokens: 1800,
                    })
                  }
                  className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 hover:bg-amber-100 cursor-pointer"
                >
                  细腻长文
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateModePreset({
                      temperature: 0.86,
                      topP: 0.92,
                      topK: 40,
                      repetitionPenalty: 1.08,
                      frequencyPenalty: 0.1,
                      presencePenalty: 0.12,
                      maxTokens: 2200,
                    })
                  }
                  className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                >
                  电影叙事
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateModePreset({
                      temperature: 0.72,
                      topP: 0.88,
                      topK: 0,
                      repetitionPenalty: 1.03,
                      frequencyPenalty: 0.05,
                      presencePenalty: 0.05,
                      maxTokens: 1500,
                    })
                  }
                  className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                >
                  严谨贴设定
                </button>
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-slate-600">温度 (Temperature):</span>
              <span className="font-mono font-bold text-blue-600">{activeModePreset.temperature}</span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1.6}
              step={0.05}
              value={activeModePreset.temperature}
              onChange={e => updateModePreset({ temperature: parseFloat(e.target.value) })}
              className="w-full accent-blue-600 cursor-pointer"
            />
            <p className="text-[10px] text-slate-400 mt-0.5">控制表达发散度：越低越稳重逻辑强，越高越富有创造力与感情张力</p>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-slate-600">核采样 (Top P):</span>
              <span className="font-mono font-bold text-blue-600">{activeModePreset.topP}</span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1.0}
              step={0.02}
              value={activeModePreset.topP}
              onChange={e => updateModePreset({ topP: parseFloat(e.target.value) })}
              className="w-full accent-blue-600 cursor-pointer"
            />
            <p className="text-[10px] text-slate-400 mt-0.5">只从累计概率前 P 的候选词中采样，数值越小用词越保守稳定</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="text-slate-600">重复惩罚 (Rep Pen):</span>
                <span className="font-mono font-bold text-blue-600">{activeModePreset.repetitionPenalty}</span>
              </div>
              <input
                type="range"
                min={1.0}
                max={1.5}
                step={0.02}
                value={activeModePreset.repetitionPenalty}
                onChange={e => updateModePreset({ repetitionPenalty: parseFloat(e.target.value) })}
                className="w-full accent-blue-600 cursor-pointer"
              />
              <p className="text-[10px] text-slate-400 mt-0.5">抑制角色连续复读相同句式或口头禅</p>
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1">
                Top K (0 为不限制)
              </label>
              <input
                type="number"
                min={0}
                max={200}
                step={5}
                value={activeModePreset.topK}
                onChange={e => updateModePreset({ topK: Number(e.target.value) })}
                className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-800 outline-none focus:border-blue-500"
              />
              <p className="text-[10px] text-slate-400 mt-0.5">每步仅从概率最高的 K 个词里抽取</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="text-slate-600">频率惩罚:</span>
                <span className="font-mono font-bold text-blue-600">{activeModePreset.frequencyPenalty}</span>
              </div>
              <input
                type="range"
                min={-1}
                max={2}
                step={0.1}
                value={activeModePreset.frequencyPenalty}
                onChange={e => updateModePreset({ frequencyPenalty: parseFloat(e.target.value) })}
                className="w-full accent-blue-600 cursor-pointer"
              />
              <p className="text-[10px] text-slate-400 mt-0.5">出现次数越多的词，惩罚力度越大</p>
            </div>
            <div>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="text-slate-600">存在惩罚:</span>
                <span className="font-mono font-bold text-blue-600">{activeModePreset.presencePenalty}</span>
              </div>
              <input
                type="range"
                min={-1}
                max={2}
                step={0.1}
                value={activeModePreset.presencePenalty}
                onChange={e => updateModePreset({ presencePenalty: parseFloat(e.target.value) })}
                className="w-full accent-blue-600 cursor-pointer"
              />
              <p className="text-[10px] text-slate-400 mt-0.5">提高未出现过的新话题与新词汇概率</p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1">
                最大回复 (Max Tokens)
              </label>
              <input
                type="number"
                min={100}
                max={1000000}
                step={50}
                value={activeModePreset.maxTokens}
                onChange={e => updateModePreset({ maxTokens: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-800 outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1">
                上下文上限 (Context)
              </label>
              <input
                type="number"
                min={1024}
                max={1000000}
                step={1024}
                value={activeModePreset.maxContextTokens ?? (editingMode === 'novel' ? 131072 : 65536)}
                onChange={e => updateModePreset({ maxContextTokens: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-800 outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1">
                世界书深度 (Depth)
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={activeModePreset.worldBookScanDepth}
                onChange={e => updateModePreset({ worldBookScanDepth: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-800 outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-slate-700">正文隐藏思维链与控制标签 (&lt;think&gt; / &lt;type&gt; 等)</div>
            </div>
            <input
              type="checkbox"
              checked={activeModePreset.stripThoughtTags !== false}
              onChange={e => updateModePreset({ stripThoughtTags: e.target.checked })}
              className="w-4 h-4 accent-blue-600 cursor-pointer shrink-0"
            />
          </div>
        </div>

        {/* 角色扮演核心规则 + 预设导入导出 */}
        <div className={cardClass}>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <Shield className="w-4 h-4 text-indigo-600" />
              <span>
                {editingMode === 'global' ? '全局核心规则与破限' : editingMode === 'novel' ? '小说模式核心规则与破限' : '微信模式核心规则与破限'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                ref={presetFileInputRef}
                type="file"
                accept=".json"
                onChange={handleImportStPresetFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => presetFileInputRef.current?.click()}
                className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-[10px] font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
                title="导入预设 JSON"
              >
                <Upload className="w-3 h-3 text-blue-600" />
                <span>导入预设</span>
              </button>
              <button
                type="button"
                onClick={handleExportStPreset}
                className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-[10px] font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
                title="导出预设 JSON"
              >
                <Download className="w-3 h-3 text-emerald-600" />
                <span>导出预设</span>
              </button>
            </div>
          </div>

          {presetFeedback && (
            <div className="px-3 py-1.5 rounded-xl bg-indigo-50 border border-indigo-200 text-[11px] text-indigo-800 flex items-center justify-between">
              <span>{presetFeedback}</span>
              <button type="button" onClick={() => setPresetFeedback(null)} className="text-indigo-500 cursor-pointer ml-2">×</button>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-semibold text-slate-700">
                角色扮演核心规则 (Main Prompt，支持 {'{{char}}'} / {'{{user}}'} / {'{{memeKeywords}}'})
              </label>
              <button
                type="button"
                onClick={() =>
                  updateModePreset({
                    systemPromptOverride:
                      editingMode === 'novel' ? DEFAULT_NOVEL_CORE_RULES : DEFAULT_WECHAT_CORE_RULES,
                  })
                }
                className="text-[10px] text-blue-600 hover:underline flex items-center gap-1 cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                <span>恢复默认核心规则</span>
              </button>
            </div>
            <ExpandableTextarea
              modalTitle="角色扮演核心规则 (Main Prompt)"
              value={activeModePreset.systemPromptOverride || ''}
              onChange={e => updateModePreset({ systemPromptOverride: e.target.value })}
              rows={editingMode === 'global' ? 4 : 6}
              placeholder={editingMode === 'global' ? '填写全局附加核心规则，将按所选生效范围自动叠加...' : '直接在此修改角色扮演的核心底线与格式指令...'}
              className="w-full p-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:border-blue-500 leading-relaxed"
            />
          </div>

          {/* 作者注释（带独立开关） */}
          <div className="p-3 rounded-2xl bg-white/70 border border-slate-200/70 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-800">作者注释 (Author's Note)</div>
              </div>
              <button
                type="button"
                onClick={() => updateModePreset({ enableAuthorNote: !activeModePreset.enableAuthorNote })}
                className={`w-10 h-5.5 rounded-full transition-colors p-0.5 cursor-pointer border shrink-0 ${
                  activeModePreset.enableAuthorNote
                    ? 'bg-blue-600 border-blue-600'
                    : 'bg-slate-200 border-slate-300'
                }`}
                aria-label="开启或关闭作者注释"
              >
                <div
                  className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                    activeModePreset.enableAuthorNote ? 'translate-x-4.5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {activeModePreset.enableAuthorNote && (
              <>
                <div className="flex items-center justify-end gap-1.5 text-[10px] text-slate-600">
                  <span>注入深度 @Depth:</span>
                  <input
                    type="number"
                    min={0}
                    max={15}
                    value={activeModePreset.authorNoteDepth ?? 2}
                    onChange={e => updateModePreset({ authorNoteDepth: Number(e.target.value) })}
                    className="w-12 px-1.5 py-0.5 rounded border border-slate-200 bg-white text-center font-mono text-slate-800"
                  />
                </div>
                <ExpandableTextarea
                  modalTitle="作者注释 (Author's Note)"
                  value={activeModePreset.authorNote || ''}
                  onChange={e => updateModePreset({ authorNote: e.target.value })}
                  rows={2}
                  placeholder={
                    editingMode === 'novel'
                      ? '例如：用第三人称/第二人称细腻心理描写推进这段雨夜重逢...'
                      : '例如：现在外面正在下暴雨，语气稍微温柔宠溺一点...'
                  }
                  className="w-full p-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:border-blue-500"
                />
              </>
            )}
          </div>

          {/* 预设自带破限 / 后置指令 */}
          <div className="p-3 rounded-2xl bg-white/70 border border-slate-200/70 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-800">后置破限 / 风格强化 (Jailbreak)</div>
              </div>
              <button
                type="button"
                onClick={() => updateModePreset({ enableJailbreak: !activeModePreset.enableJailbreak })}
                className={`w-10 h-5.5 rounded-full transition-colors p-0.5 cursor-pointer border shrink-0 ${
                  activeModePreset.enableJailbreak
                    ? 'bg-blue-600 border-blue-600'
                    : 'bg-slate-200 border-slate-300'
                }`}
                aria-label="开启或关闭破限"
              >
                <div
                  className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                    activeModePreset.enableJailbreak ? 'translate-x-4.5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {activeModePreset.enableJailbreak && (
              <ExpandableTextarea
                modalTitle="后置破限 / 风格强化 (Jailbreak)"
                value={resolvePresetJailbreakText(activeModePreset, formData)}
                onChange={e => updateModePreset({ jailbreakContent: e.target.value })}
                rows={4}
                placeholder="在这里编写当前预设的破限 / 后置强指令（支持 {{char}}、{{user}} 宏变量，随预设一起导出/保存）..."
                className="w-full p-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:border-blue-500 leading-relaxed"
              />
            )}
          </div>
        </div>

        {/* 预设条目（像世界书一样逐条开关、编辑、排序） */}
        {(() => {
          const allBlocks: PromptBlockItem[] = Array.isArray(activeModePreset.promptBlocks)
            ? activeModePreset.promptBlocks
            : [];
          const customBlocks = allBlocks.filter(b => b.kind === 'custom');
          const enabledCustomCount = customBlocks.filter(b => b.enabled).length;
          const q = entryQuery.trim().toLowerCase();
          const filteredBlocks = allBlocks.filter(blk => {
            if (entryFilter === 'on' && !blk.enabled) return false;
            if (entryFilter === 'off' && blk.enabled) return false;
            if (q && !`${blk.name || ''} ${blk.content || ''}`.toLowerCase().includes(q)) return false;
            return true;
          });

          const patchBlocks = (updater: (list: PromptBlockItem[]) => PromptBlockItem[]) => {
            updateModePreset({ promptBlocks: updater(allBlocks) });
          };

          const handleMoveBlock = (blockId: string, dir: -1 | 1) => {
            patchBlocks(list => {
              const idx = list.findIndex(b => b.id === blockId);
              const target = idx + dir;
              if (idx < 0 || target < 0 || target >= list.length) return list;
              const next = [...list];
              [next[idx], next[target]] = [next[target], next[idx]];
              return next;
            });
          };

          return (
            <div className={cardClass}>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowPresetEntries(v => !v)}
                  className="flex-1 flex items-center gap-1.5 text-left cursor-pointer min-w-0"
                >
                  <BookOpen className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span className="text-xs font-bold text-slate-700 truncate">
                    预设条目（{enabledCustomCount}/{customBlocks.length} 条自定义启用）
                  </span>
                  {showPresetEntries ? (
                    <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = `custom_${Date.now()}`;
                    const nextItem: PromptBlockItem = {
                      id,
                      name: `新条目 ${customBlocks.length + 1}`,
                      role: 'system',
                      enabled: true,
                      kind: 'custom',
                      content: '',
                    };
                    patchBlocks(list => [...list, nextItem]);
                    setShowPresetEntries(true);
                    setEntryFilter('all');
                    setExpandedEntryIds(prev => ({ ...prev, [id]: true }));
                  }}
                  className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-[11px] font-semibold hover:bg-indigo-100 flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus className="w-3 h-3" />
                  <span>新增条目</span>
                </button>
              </div>

              {showPresetEntries && (
                <div className="space-y-2.5 pt-2 border-t border-slate-200/70">
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1 min-w-0">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={entryQuery}
                        onChange={e => setEntryQuery(e.target.value)}
                        placeholder="搜索条目名称或内容..."
                        className="w-full pl-8 pr-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:border-indigo-400"
                      />
                    </div>
                    <div className="flex items-center gap-0.5 p-0.5 rounded-xl bg-slate-100 shrink-0 text-[10px] font-semibold">
                      {([
                        { id: 'all', label: '全部' },
                        { id: 'on', label: '已开' },
                        { id: 'off', label: '已关' },
                      ] as const).map(f => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setEntryFilter(f.id)}
                          className={`px-2 py-1 rounded-lg cursor-pointer transition-all ${
                            entryFilter === f.id
                              ? 'bg-white text-indigo-700 shadow-xs'
                              : 'text-slate-500 hover:text-slate-700'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {filteredBlocks.length === 0 ? (
                    <div className="text-[11px] text-slate-400 text-center py-3">
                      {allBlocks.length === 0 ? '暂无条目' : '没有匹配的条目'}
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-[380px] overflow-y-auto pr-0.5">
                      {filteredBlocks.map(blk => {
                        const isCustom = blk.kind === 'custom';
                        const isExpanded = Boolean(expandedEntryIds[blk.id]);
                        const realIdx = allBlocks.findIndex(b => b.id === blk.id);
                        return (
                          <div
                            key={blk.id}
                            className={`rounded-2xl border transition-all ${
                              blk.enabled
                                ? 'bg-white/95 border-indigo-200/80'
                                : 'bg-slate-50/80 border-slate-200/80 opacity-75'
                            }`}
                          >
                            <div className="flex items-center gap-2 px-2.5 py-2 min-w-0">
                              <button
                                type="button"
                                onClick={() =>
                                  patchBlocks(list =>
                                    list.map(x => (x.id === blk.id ? { ...x, enabled: !x.enabled } : x))
                                  )
                                }
                                className={`w-9 h-5 rounded-full transition-colors p-0.5 cursor-pointer border shrink-0 ${
                                  blk.enabled
                                    ? 'bg-indigo-600 border-indigo-600'
                                    : 'bg-slate-200 border-slate-300'
                                }`}
                                aria-label={blk.enabled ? '关闭条目' : '开启条目'}
                              >
                                <div
                                  className={`w-3.5 h-3.5 rounded-full bg-white shadow transition-transform ${
                                    blk.enabled ? 'translate-x-4' : 'translate-x-0'
                                  }`}
                                />
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  if (!isCustom) return;
                                  setExpandedEntryIds(prev => ({ ...prev, [blk.id]: !prev[blk.id] }));
                                }}
                                className={`flex-1 min-w-0 flex items-center gap-1.5 text-left ${
                                  isCustom ? 'cursor-pointer' : 'cursor-default'
                                }`}
                              >
                                <span className="text-xs font-semibold text-slate-800 truncate">
                                  {blk.name || '未命名条目'}
                                </span>
                                <span
                                  className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded-md shrink-0 ${
                                    isCustom
                                      ? 'bg-indigo-50 text-indigo-600'
                                      : 'bg-slate-100 text-slate-500'
                                  }`}
                                >
                                  {isCustom
                                    ? blk.role === 'user'
                                      ? 'USR'
                                      : blk.role === 'assistant'
                                        ? 'AST'
                                        : 'SYS'
                                    : '内置'}
                                </span>
                              </button>

                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={realIdx <= 0}
                                  onClick={() => handleMoveBlock(blk.id, -1)}
                                  className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-25 cursor-pointer"
                                  title="上移"
                                >
                                  <ChevronUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={realIdx >= allBlocks.length - 1}
                                  onClick={() => handleMoveBlock(blk.id, 1)}
                                  className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-25 cursor-pointer"
                                  title="下移"
                                >
                                  <ChevronDown className="w-3.5 h-3.5" />
                                </button>
                                {isCustom && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedEntryIds(prev => ({ ...prev, [blk.id]: !prev[blk.id] }))
                                      }
                                      className="p-1 text-indigo-500 hover:text-indigo-700 cursor-pointer"
                                      title="编辑"
                                    >
                                      <Pencil className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => patchBlocks(list => list.filter(x => x.id !== blk.id))}
                                      className="p-1 text-rose-400 hover:text-rose-600 cursor-pointer"
                                      title="删除"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>

                            {isCustom && isExpanded && (
                              <div className="px-2.5 pb-2.5 pt-1.5 border-t border-slate-200/60 space-y-2">
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={blk.name}
                                    onChange={e =>
                                      patchBlocks(list =>
                                        list.map(x => (x.id === blk.id ? { ...x, name: e.target.value } : x))
                                      )
                                    }
                                    placeholder="条目名称"
                                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:border-indigo-400"
                                  />
                                  <select
                                    value={blk.role}
                                    onChange={e =>
                                      patchBlocks(list =>
                                        list.map(x =>
                                          x.id === blk.id
                                            ? { ...x, role: e.target.value as PromptBlockItem['role'] }
                                            : x
                                        )
                                      )
                                    }
                                    className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] text-slate-700 outline-none shrink-0"
                                  >
                                    <option value="system">System</option>
                                    <option value="user">User</option>
                                    <option value="assistant">Assistant</option>
                                  </select>
                                </div>
                                <ExpandableTextarea
                                  modalTitle={blk.name || '编辑预设条目'}
                                  value={blk.content || ''}
                                  onChange={e =>
                                    patchBlocks(list =>
                                      list.map(x => (x.id === blk.id ? { ...x, content: e.target.value } : x))
                                    )
                                  }
                                  rows={3}
                                  placeholder="条目内容..."
                                  className="w-full p-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:border-indigo-400 leading-relaxed"
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* SillyTavern 快捷指令 (Quick Replies) & 正则替换脚本 (Regex) */}
        <div className={cardClass}>
          {/* 快捷指令 */}
          <div>
            <button
              type="button"
              onClick={() => setShowQuickReplies(v => !v)}
              className="w-full flex items-center justify-between text-left cursor-pointer"
            >
              <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-amber-500" />
                <span>快捷指令条 (Quick Replies · {(formData.quickReplies || []).filter(q => q.enabled).length} 条启用)</span>
              </span>
              {showQuickReplies ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-500" />}
            </button>

            {showQuickReplies && (
              <div className="mt-3 space-y-2 pt-2 border-t border-slate-200/70">
                <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500">
                  <span>快捷发送按钮</span>
                  <button
                    type="button"
                    onClick={() => {
                      const nextQr: QuickReplyItem = {
                        id: 'qr_' + Date.now(),
                        label: '新指令',
                        message: '',
                        modeScope: editingMode === 'global' ? 'all' : editingMode,
                        enabled: true,
                      };
                      setFormData(prev => ({
                        ...prev,
                        quickReplies: [...(prev.quickReplies || []), nextQr],
                      }));
                    }}
                    className="px-2 py-1 rounded-lg bg-amber-50 text-amber-700 font-medium hover:bg-amber-100 flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3 h-3" />
                    <span>新增快捷指令</span>
                  </button>
                </div>

                {(formData.quickReplies || []).map(qr => (
                  <div key={qr.id} className="p-2.5 rounded-xl bg-white border border-slate-200 space-y-1.5 overflow-hidden">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={qr.enabled}
                        onChange={e =>
                          setFormData(prev => ({
                            ...prev,
                            quickReplies: (prev.quickReplies || []).map(x =>
                              x.id === qr.id ? { ...x, enabled: e.target.checked } : x
                            ),
                          }))
                        }
                        className="w-3.5 h-3.5 accent-amber-500 cursor-pointer shrink-0"
                      />
                      <input
                        type="text"
                        value={qr.label}
                        onChange={e =>
                          setFormData(prev => ({
                            ...prev,
                            quickReplies: (prev.quickReplies || []).map(x =>
                              x.id === qr.id ? { ...x, label: e.target.value } : x
                            ),
                          }))
                        }
                        placeholder="按钮文字"
                        className="flex-1 min-w-[90px] px-2 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-800 outline-none"
                      />
                      <select
                        value={qr.modeScope || 'all'}
                        onChange={e =>
                          setFormData(prev => ({
                            ...prev,
                            quickReplies: (prev.quickReplies || []).map(x =>
                              x.id === qr.id ? { ...x, modeScope: e.target.value as 'all' | 'wechat' | 'novel' } : x
                            ),
                          }))
                        }
                        className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-[10px] text-slate-700 shrink-0"
                      >
                        <option value="all">通用</option>
                        <option value="wechat">仅微信</option>
                        <option value="novel">仅小说</option>
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setFormData(prev => ({
                            ...prev,
                            quickReplies: (prev.quickReplies || []).filter(x => x.id !== qr.id),
                          }))
                        }
                        className="p-1 text-rose-400 hover:text-rose-600 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={qr.message}
                      onChange={e =>
                        setFormData(prev => ({
                          ...prev,
                          quickReplies: (prev.quickReplies || []).map(x =>
                            x.id === qr.id ? { ...x, message: e.target.value } : x
                          ),
                        }))
                      }
                      placeholder="点击后自动发送的内容（支持 {{char}} / {{user}}）..."
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-700 outline-none"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 正则替换脚本 */}
          <div className="pt-3 border-t border-slate-200/70">
            <button
              type="button"
              onClick={() => setShowRegexScripts(v => !v)}
              className="w-full flex items-center justify-between text-left cursor-pointer"
            >
              <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Code2 className="w-4 h-4 text-emerald-600" />
                <span>正则替换脚本 (Regex Scripts · {(formData.regexScripts || []).filter(r => r.enabled).length} 条启用)</span>
              </span>
              {showRegexScripts ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-500" />}
            </button>

            {showRegexScripts && (
              <div className="mt-3 space-y-2 pt-2 border-t border-slate-200/70">
                <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500">
                  <span className="truncate">自动匹配并替换对话中的指定文本</span>
                  <button
                    type="button"
                    onClick={() => {
                      const nextRx: RegexScriptItem = {
                        id: 'rx_' + Date.now(),
                        name: `正则规则 ${(formData.regexScripts || []).length + 1}`,
                        findRegex: '',
                        replaceString: '',
                        enabled: true,
                        placement: 'ai_output',
                      };
                      setFormData(prev => ({
                        ...prev,
                        regexScripts: [...(prev.regexScripts || []), nextRx],
                      }));
                    }}
                    className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-medium hover:bg-emerald-100 flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3 h-3" />
                    <span>新增正则</span>
                  </button>
                </div>

                {(formData.regexScripts || []).length === 0 && (
                  <div className="text-[11px] text-slate-400 text-center py-2">
                    暂无正则规则
                  </div>
                )}

                {(formData.regexScripts || []).map(rx => (
                  <div key={rx.id} className="p-2.5 rounded-xl bg-white border border-slate-200 space-y-2 overflow-hidden">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={rx.enabled}
                        onChange={e =>
                          setFormData(prev => ({
                            ...prev,
                            regexScripts: (prev.regexScripts || []).map(x =>
                              x.id === rx.id ? { ...x, enabled: e.target.checked } : x
                            ),
                          }))
                        }
                        className="w-3.5 h-3.5 accent-emerald-600 cursor-pointer shrink-0"
                      />
                      <input
                        type="text"
                        value={rx.name}
                        onChange={e =>
                          setFormData(prev => ({
                            ...prev,
                            regexScripts: (prev.regexScripts || []).map(x =>
                              x.id === rx.id ? { ...x, name: e.target.value } : x
                            ),
                          }))
                        }
                        placeholder="规则名称"
                        className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-800 outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setFormData(prev => ({
                            ...prev,
                            regexScripts: (prev.regexScripts || []).filter(x => x.id !== rx.id),
                          }))
                        }
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer shrink-0"
                        title="删除正则规则"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <select
                      value={rx.placement}
                      onChange={e =>
                        setFormData(prev => ({
                          ...prev,
                          regexScripts: (prev.regexScripts || []).map(x =>
                            x.id === rx.id ? { ...x, placement: e.target.value as RegexScriptItem['placement'] } : x
                          ),
                        }))
                      }
                      className="w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-[11px] text-slate-700 outline-none"
                    >
                      <option value="ai_output">AI 输出后替换</option>
                      <option value="user_input">用户输入时替换</option>
                      <option value="display_only">仅展示清理</option>
                    </select>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        value={rx.findRegex}
                        onChange={e =>
                          setFormData(prev => ({
                            ...prev,
                            regexScripts: (prev.regexScripts || []).map(x =>
                              x.id === rx.id ? { ...x, findRegex: e.target.value } : x
                            ),
                          }))
                        }
                        placeholder="查找正则，如 /<ooc>[\s\S]*?<\/ooc>/gi"
                        className="w-full min-w-0 px-2 py-1 rounded-lg border border-slate-200 text-[11px] font-mono text-slate-800 outline-none"
                      />
                      <input
                        type="text"
                        value={rx.replaceString}
                        onChange={e =>
                          setFormData(prev => ({
                            ...prev,
                            regexScripts: (prev.regexScripts || []).map(x =>
                              x.id === rx.id ? { ...x, replaceString: e.target.value } : x
                            ),
                          }))
                        }
                        placeholder="替换为（留空即删除）"
                        className="w-full min-w-0 px-2 py-1 rounded-lg border border-slate-200 text-[11px] font-mono text-slate-800 outline-none"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 底部保存 */}
      <div
        className="p-4 border-t flex items-center justify-between shrink-0 transition-all"
        style={bars.actionBarStyle}
      >
        <div className="text-xs" style={{ color: bars.actionBarTextColor }}>
          {savedTip ? (
            <span className="text-sky-700 font-semibold flex items-center gap-1">
              <CheckCircle2 className="w-4 h-4" /> 已保存
            </span>
          ) : (
            <span>微信 / 小说 / 全局预设</span>
          )}
        </div>
        <button
          type="button"
          onClick={handleSave}
          className="px-6 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs shadow-md active:scale-95 transition-all cursor-pointer"
        >
          保存设置
        </button>
      </div>
    </div>
  );
};
