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
  ArrowLeft, Sliders, CheckCircle2, Eye, X, Plus, Trash2,
  ChevronDown, ChevronUp, Shield, ArrowUp, ArrowDown, RotateCcw,
  Upload, Download, Zap, Code2, Layers, BookmarkPlus, Save, Pencil, Check
} from 'lucide-react';
import {
  buildPromptContext,
  resolveModePreset,
  resolvePresetJailbreakText,
  resolveRawGlobalPreset,
} from '../utils/ai';
import {
  DEFAULT_WECHAT_CORE_RULES,
  DEFAULT_NOVEL_CORE_RULES,
  DEFAULT_WECHAT_PROMPT_BLOCKS,
  DEFAULT_NOVEL_PROMPT_BLOCKS,
  DEFAULT_QUICK_REPLIES,
} from '../utils/stDefaults';
import { resolveThemeBars } from '../utils/themeStyle';
import { saveExportFile } from '../utils/deviceTransfer';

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

  const [showPromptManager, setShowPromptManager] = React.useState(true);
  const [showQuickReplies, setShowQuickReplies] = React.useState(false);
  const [showRegexScripts, setShowRegexScripts] = React.useState(false);
  const [showPromptInspector, setShowPromptInspector] = React.useState(false);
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

  const defaultBlocksForMode = editingMode === 'novel' ? DEFAULT_NOVEL_PROMPT_BLOCKS : DEFAULT_WECHAT_PROMPT_BLOCKS;
  const currentPromptBlocks: PromptBlockItem[] =
    editingMode === 'global'
      ? Array.isArray(activeModePreset.promptBlocks)
        ? activeModePreset.promptBlocks
        : []
      : Array.isArray(activeModePreset.promptBlocks) && activeModePreset.promptBlocks.length > 0
        ? activeModePreset.promptBlocks
        : defaultBlocksForMode.map(b => ({ ...b }));

  const updatePromptBlocks = (blocks: PromptBlockItem[]) => {
    updateModePreset({ promptBlocks: blocks });
  };

  const handleMoveBlock = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= currentPromptBlocks.length) return;
    const next = [...currentPromptBlocks];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    updatePromptBlocks(next);
  };

  const handleAddCustomBlock = () => {
    const next: PromptBlockItem[] = [
      ...currentPromptBlocks,
      {
        id: 'custom_' + Date.now(),
        name: `自定义指令块 ${currentPromptBlocks.filter(b => b.kind === 'custom').length + 1}`,
        role: 'system',
        enabled: true,
        kind: 'custom',
        content: '',
      },
    ];
    updatePromptBlocks(next);
  };

  const handleExportStPreset = () => {
    const jbText = resolvePresetJailbreakText(activeModePreset, formData);
    const payload = {
      name: `WeChatRP_${editingMode}_Preset`,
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
      filename: `sillytavern_${editingMode}_preset.json`,
      content: JSON.stringify(payload, null, 2),
      mimeType: 'application/json',
    }).then(res => {
      if (res.ok) {
        const modeText = editingMode === 'global' ? '全局预设' : editingMode === 'novel' ? '小说模式' : '微信模式';
        setPresetFeedback(`已导出 ${modeText} SillyTavern 预设 JSON`);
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
        const json = JSON.parse(String(ev.target?.result || '{}'));
        const patch: Partial<ModeSamplingPreset> = {};
        if (typeof json.temperature === 'number') patch.temperature = json.temperature;
        if (typeof json.top_p === 'number') patch.topP = json.top_p;
        if (typeof json.top_k === 'number') patch.topK = json.top_k;
        if (typeof json.repetition_penalty === 'number') patch.repetitionPenalty = json.repetition_penalty;
        if (typeof json.frequency_penalty === 'number') patch.frequencyPenalty = json.frequency_penalty;
        if (typeof json.presence_penalty === 'number') patch.presencePenalty = json.presence_penalty;
        if (typeof json.openai_max_tokens === 'number') patch.maxTokens = json.openai_max_tokens;
        if (typeof json.openai_max_context === 'number') patch.maxContextTokens = json.openai_max_context;

        if (Array.isArray(json.prompts)) {
          const promptsList = json.prompts as Array<{
            identifier?: string;
            name?: string;
            role?: string;
            content?: string;
            enabled?: boolean;
            marker?: boolean;
          }>;
          const mainItem = promptsList.find(p => p.identifier === 'main' && p.content?.trim());
          if (mainItem?.content) {
            patch.systemPromptOverride = mainItem.content;
          }
          const jbItem = promptsList.find(
            p => (p.identifier === 'jailbreak' || p.identifier === 'nsfw') && p.content?.trim()
          );
          if (jbItem?.content) {
            patch.enableJailbreak = jbItem.enabled !== false;
            patch.jailbreakContent = jbItem.content;
          }
          const customStPrompts = promptsList.filter(
            p =>
              !p.marker &&
              p.content?.trim() &&
              p.identifier !== 'main' &&
              p.identifier !== 'jailbreak' &&
              p.identifier !== 'nsfw'
          );
          if (customStPrompts.length > 0 && !Array.isArray(json.prompt_order_wechat_rp)) {
            const addedBlocks: PromptBlockItem[] = customStPrompts.map((cp, i) => ({
              id: cp.identifier || `custom_imp_${Date.now()}_${i}`,
              name: cp.name || `导入片段 ${i + 1}`,
              role: cp.role === 'user' || cp.role === 'assistant' ? cp.role : 'system',
              enabled: cp.enabled !== false,
              kind: 'custom',
              content: cp.content || '',
            }));
            patch.promptBlocks = [...currentPromptBlocks, ...addedBlocks];
          }
        }

        if (Array.isArray(json.prompt_order_wechat_rp)) {
          patch.promptBlocks = json.prompt_order_wechat_rp;
        }

        updateModePreset(patch);
        setPresetFeedback(`已成功导入 SillyTavern 预设「${file.name}」，点击底部保存即可生效`);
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

  const previewMode: PromptMode =
    editingMode === 'global'
      ? formData.globalPresetScope === 'novel'
        ? 'novel'
        : 'wechat'
      : editingMode;

  const promptPreview = React.useMemo(() => {
    if (!showPromptInspector || !state) return null;
    const activeChar = state.characters?.find(c => c.id === state.activeCharacterId);
    return buildPromptContext({ ...state, apiConfig: formData }, '(预览当前对话输入)', {
      ignoreProbability: true,
      chatMode: previewMode,
      includeThoughtChain: Boolean(activeChar?.showThoughtChain),
    });
  }, [showPromptInspector, state, formData, previewMode]);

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
          <h2 className="font-bold text-sm" style={{ color: bars.navTextColor }}>对话预设（酒馆预设）</h2>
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
                max={8192}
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
                max={131072}
                step={1024}
                value={activeModePreset.maxContextTokens ?? (editingMode === 'novel' ? 65536 : 32768)}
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

        {/* 角色扮演核心规则 + SillyTavern Prompt Manager 预设导入导出 */}
        <div className={cardClass}>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <Shield className="w-4 h-4 text-indigo-600" />
              <span>
                {editingMode === 'global' ? '全局核心规则、自定义指令块与破限' : editingMode === 'novel' ? '小说模式核心规则、Prompt 编排与破限' : '微信模式核心规则、Prompt 编排与破限'}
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
                title="导入 SillyTavern 预设 JSON"
              >
                <Upload className="w-3 h-3 text-blue-600" />
                <span>导入预设</span>
              </button>
              <button
                type="button"
                onClick={handleExportStPreset}
                className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-[10px] font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
                title="导出 SillyTavern 预设 JSON"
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
            <textarea
              value={activeModePreset.systemPromptOverride || ''}
              onChange={e => updateModePreset({ systemPromptOverride: e.target.value })}
              rows={editingMode === 'global' ? 4 : 6}
              placeholder={editingMode === 'global' ? '填写全局附加核心规则，将按所选生效范围自动叠加...' : '直接在此修改角色扮演的核心底线与格式指令...'}
              className="w-full p-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:border-blue-500 resize-y leading-relaxed"
            />
          </div>

          {/* SillyTavern Prompt Manager 提示词块顺序与开关 */}
          <div className="rounded-2xl bg-white/70 border border-slate-200/70 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowPromptManager(v => !v)}
              className="w-full px-3 py-2.5 flex items-center justify-between text-left cursor-pointer hover:bg-white/60"
            >
              <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-indigo-600" />
                <span>SillyTavern Prompt 编排器 ({currentPromptBlocks.filter(b => b.enabled).length}/{currentPromptBlocks.length} 启用)</span>
              </span>
              {showPromptManager ? <ChevronUp className="w-3.5 h-3.5 text-slate-500" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-500" />}
            </button>

            {showPromptManager && (
              <div className="p-3 pt-1.5 border-t border-slate-200/60 space-y-2">
                <div className="flex items-center justify-between text-[10px] text-slate-500">
                  <span className="text-slate-600">{editingMode === 'global' ? '可添加随全局预设叠加的自定义指令块' : '调整注入顺序与开关'}</span>
                  <div className="flex items-center gap-2">
                    {editingMode !== 'global' && (
                      <button
                        type="button"
                        onClick={() => updatePromptBlocks(defaultBlocksForMode.map(b => ({ ...b })))}
                        className="text-slate-600 hover:text-blue-600 cursor-pointer"
                      >
                        恢复默认排序
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleAddCustomBlock}
                      className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-medium hover:bg-blue-100 cursor-pointer flex items-center gap-0.5"
                    >
                      <Plus className="w-3 h-3" />
                      <span>自定义块</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 max-h-64 overflow-y-auto pr-0.5">
                  {currentPromptBlocks.map((block, idx) => (
                    <div
                      key={block.id}
                      className={`p-2 rounded-xl border text-xs space-y-1.5 ${
                        block.enabled ? 'bg-white border-slate-200' : 'bg-slate-50/70 border-slate-200/60 opacity-65'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={block.enabled}
                          onChange={e => {
                            const next = [...currentPromptBlocks];
                            next[idx] = { ...block, enabled: e.target.checked };
                            updatePromptBlocks(next);
                          }}
                          className="w-3.5 h-3.5 accent-blue-600 cursor-pointer shrink-0"
                        />
                        {block.kind === 'custom' ? (
                          <input
                            type="text"
                            value={block.name}
                            onChange={e => {
                              const next = [...currentPromptBlocks];
                              next[idx] = { ...block, name: e.target.value };
                              updatePromptBlocks(next);
                            }}
                            className="flex-1 min-w-0 px-1.5 py-0.5 rounded border border-slate-200 text-[11px] font-medium text-slate-800 outline-none"
                          />
                        ) : (
                          <span className="flex-1 min-w-0 truncate text-[11px] font-medium text-slate-800">
                            {block.name}
                          </span>
                        )}
                        <select
                          value={block.role}
                          onChange={e => {
                            const next = [...currentPromptBlocks];
                            next[idx] = { ...block, role: e.target.value as 'system' | 'user' | 'assistant' };
                            updatePromptBlocks(next);
                          }}
                          className="px-1.5 py-0.5 rounded border border-slate-200 bg-white text-[10px] font-mono text-slate-700 outline-none"
                        >
                          <option value="system">system</option>
                          <option value="user">user</option>
                          <option value="assistant">assistant</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => handleMoveBlock(idx, -1)}
                          disabled={idx === 0}
                          className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                          title="上移"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveBlock(idx, 1)}
                          disabled={idx === currentPromptBlocks.length - 1}
                          className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                          title="下移"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        {block.kind === 'custom' && (
                          <button
                            type="button"
                            onClick={() => updatePromptBlocks(currentPromptBlocks.filter((_, i) => i !== idx))}
                            className="p-1 text-rose-400 hover:text-rose-600 cursor-pointer"
                            title="删除自定义块"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      {block.kind === 'custom' && (
                        <textarea
                          value={block.content || ''}
                          onChange={e => {
                            const next = [...currentPromptBlocks];
                            next[idx] = { ...block, content: e.target.value };
                            updatePromptBlocks(next);
                          }}
                          rows={2}
                          placeholder="编写该自定义 Prompt 块正文（支持 {{char}} / {{user}} 等宏变量）..."
                          className="w-full p-2 rounded-lg border border-slate-200 bg-slate-50 text-[11px] text-slate-800 outline-none focus:border-blue-500 resize-y"
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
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
                <textarea
                  value={activeModePreset.authorNote || ''}
                  onChange={e => updateModePreset({ authorNote: e.target.value })}
                  rows={2}
                  placeholder={
                    editingMode === 'novel'
                      ? '例如：用第三人称/第二人称细腻心理描写推进这段雨夜重逢...'
                      : '例如：现在外面正在下暴雨，语气稍微温柔宠溺一点...'
                  }
                  className="w-full p-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:border-blue-500 resize-none"
                />
              </>
            )}
          </div>

          {/* 预设自带破限 / 后置指令（与 SillyTavern Preset 统一管理） */}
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
              <textarea
                value={resolvePresetJailbreakText(activeModePreset, formData)}
                onChange={e => updateModePreset({ jailbreakContent: e.target.value })}
                rows={4}
                placeholder="在这里编写当前预设的破限 / 后置强指令（支持 {{char}}、{{user}} 宏变量，随预设一起导出/保存）..."
                className="w-full p-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:border-blue-500 resize-y leading-relaxed"
              />
            )}
          </div>

          {state && (
            <button
              type="button"
              onClick={() => setShowPromptInspector(true)}
              className="w-full py-2 rounded-xl border border-indigo-200 bg-indigo-50/80 hover:bg-indigo-100 text-indigo-700 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>预览{previewMode === 'novel' ? '小说模式' : '微信模式'}完整提示词组装与 Token 估算</span>
            </button>
          )}
        </div>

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

      {/* Prompt 组装预览弹窗 */}
      {showPromptInspector && promptPreview && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowPromptInspector(false)}
        >
          <div
            className="w-full max-w-md max-h-[82vh] bg-white/95 backdrop-blur-xl rounded-3xl p-4 shadow-2xl flex flex-col space-y-3 border border-white"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div>
                <h3 className="font-bold text-sm text-slate-800">
                  Prompt 组装检查器 · {previewMode === 'novel' ? '小说模式' : '微信模式'}
                </h3>
                <div className="text-[11px] text-slate-500">
                  预估消耗: <span className="font-mono font-bold text-indigo-600">~{promptPreview.estimatedTokens}</span> tokens · 命中世界书: {promptPreview.matchedWorldBookTitles.length} 条
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPromptInspector(false)}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 text-[11px] font-mono">
              {promptPreview.messagesToSend.map((m, idx) => (
                <div key={idx} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <div className="text-[10px] font-bold uppercase text-indigo-600">
                    [{m.role}]
                  </div>
                  <div className="whitespace-pre-wrap text-slate-700 leading-relaxed break-words">
                    {m.content}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
