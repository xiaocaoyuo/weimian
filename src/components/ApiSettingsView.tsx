import React from 'react';
import { ApiConfig, ApiProviderType, AppState, ConnectionProfile, ImageGenProviderType, SttProviderType, TtsProviderType } from '../types';
import {
  ArrowLeft, Cpu, Globe, Key, CheckCircle2, AlertCircle, Loader2,
  Zap, Volume2, Image as ImageIcon, RefreshCw,
  BookmarkPlus, Trash2, Play, Square, Mic, Music, RotateCcw, Pencil, Check, X, MapPin
} from 'lucide-react';
import { testApiConnection, normalizeApiUrl, fetchAvailableModels, generateImageFromConfig, fetchImageModels, getCachedModelsForApi, withCachedModels } from '../utils/ai';
import { COMMON_IMAGE_SIZES, FetchedImageModel, resolveDynamicImageParamSpecs } from '../utils/imageModels';
import { DEFAULT_MINIMAX_VOICE_RULE } from '../utils/stDefaults';
import { getModelCallStats } from '../utils/storage';
import {
  sounds,
  fetchEdgeVoices,
  fetchMinimaxModels,
  fetchMinimaxVoices,
  fetchSttModels,
  fetchCustomMusicModels,
  EdgeVoiceItem,
  MinimaxVoiceItem,
  MinimaxModelItem,
} from '../utils/audio';
import { resolveThemeBars } from '../utils/themeStyle';
import { ExpandableTextarea } from './ExpandableTextarea';
import {
  isNaiConfigured,
  naiSupportsNaturalLanguage,
} from '../utils/nai';
import { addLog } from '../utils/logger';

interface Props {
  config: ApiConfig;
  state?: AppState;
  onSave: (config: ApiConfig) => void;
  onClose: () => void;
}

export const ApiSettingsView: React.FC<Props> = ({ config, state, onSave, onClose }) => {
  const bars = resolveThemeBars(state?.theme);
  const [formData, setFormData] = React.useState<ApiConfig>({
    ...config,
    apiType: config.apiType || 'openai',
    streamOutput: config.streamOutput !== false,
    topP: config.topP ?? 0.9,
    topK: config.topK ?? 0,
    repetitionPenalty: config.repetitionPenalty ?? 1.0,
    frequencyPenalty: config.frequencyPenalty ?? 0,
    presencePenalty: config.presencePenalty ?? 0,
    maxTokens: config.maxTokens ?? 1800,
    worldBookScanDepth: config.worldBookScanDepth ?? 4,
    authorNote: config.authorNote ?? '',
    authorNoteDepth: config.authorNoteDepth ?? 2,
    stripThoughtTags: config.stripThoughtTags ?? true,
    connectionProfiles: Array.isArray(config.connectionProfiles) ? config.connectionProfiles : [],
    cachedModelsByEndpoint:
      config.cachedModelsByEndpoint && typeof config.cachedModelsByEndpoint === 'object'
        ? { ...config.cachedModelsByEndpoint }
        : {},
    ttsProvider: config.ttsProvider || 'edge',
    edgeVoice: config.edgeVoice || 'zh-CN-YunxiNeural',
    edgeRate: config.edgeRate || '+0%',
    edgePitch: config.edgePitch || '+0Hz',
    minimaxApiKey: config.minimaxApiKey || '',
    minimaxGroupId: config.minimaxGroupId || '',
    minimaxEndpoint: config.minimaxEndpoint || 'https://api.minimax.chat/v1/t2a_v2',
    minimaxModel: config.minimaxModel || 'speech-02-hd',
    minimaxVoiceId: config.minimaxVoiceId || 'male-qn-qingse',
    minimaxCustomVoiceId:
      config.minimaxCustomVoiceId ||
      (config.ttsProvider === 'minimax' ? config.ttsCustomVoiceId || '' : ''),
    minimaxCustomVoices: Array.isArray(config.minimaxCustomVoices) ? config.minimaxCustomVoices : [],
    minimaxSpeed: config.minimaxSpeed ?? 1.0,
    minimaxPitch: config.minimaxPitch ?? 0,
    minimaxEmotion: config.minimaxEmotion || 'auto',
    minimaxPromptRule: config.minimaxPromptRule ?? DEFAULT_MINIMAX_VOICE_RULE,
    minimaxSingEnabled: config.minimaxSingEnabled ?? true,
    minimaxMusicModel: config.minimaxMusicModel || 'music-1.5',
    musicProvider: config.musicProvider || 'minimax',
    musicApiEndpoint: config.musicApiEndpoint || '',
    musicApiKey: config.musicApiKey || '',
    musicApiModel: config.musicApiModel || '',
    musicCustomModels: Array.isArray(config.musicCustomModels) ? config.musicCustomModels : [],
    ttsCustomVoiceId: config.ttsCustomVoiceId || '',
    ttsVolume: typeof config.ttsVolume === 'number' ? config.ttsVolume : 1.0,
    sttProvider: config.sttProvider || 'browser',
    sttEndpoint: config.sttEndpoint || '',
    sttModel: config.sttModel || 'whisper-1',
    sttApiKey: config.sttApiKey || '',
    sttLanguage: config.sttLanguage || 'zh',
    imageProvider: config.imageProvider || 'pollinations',
    imageEndpoint: config.imageEndpoint || '',
    imageApiKey: config.imageApiKey || '',
    imageModel: config.imageModel || '',
    imageSize: config.imageSize || '',
    imageArtistPrompt: config.imageArtistPrompt || '',
    imageQualityTags: config.imageQualityTags || '',
    imageNegativePrompt: config.imageNegativePrompt || '',
    imageNaturalLanguage: config.imageNaturalLanguage ?? true,
    imageSampler: config.imageSampler || '',
    imageSteps: config.imageSteps,
    imageScale: config.imageScale,
    imageCfgRescale: config.imageCfgRescale,
    imageNoiseSchedule: config.imageNoiseSchedule || '',
    imageVarietyBoost: Boolean(config.imageVarietyBoost),
    imageSeed: config.imageSeed,
    imageCustomParams: config.imageCustomParams ? { ...config.imageCustomParams } : {},
    enableTestAssistant: Boolean(config.enableTestAssistant),
    enableProactiveMessage: Boolean(config.enableProactiveMessage),
    proactiveIntervalMinutes: config.proactiveIntervalMinutes || 15,
    amapKey: config.amapKey || '',
  });
  const [customMmVoiceLabel, setCustomMmVoiceLabel] = React.useState('');
  const [editingMmVoiceId, setEditingMmVoiceId] = React.useState<string | null>(null);
  const [editingMmVoiceName, setEditingMmVoiceName] = React.useState('');
  const [activeTab, setActiveTab] = React.useState<'chat' | 'voice' | 'vision'>('chat');
  const [testing, setTesting] = React.useState(false);
  const [statsTick, setStatsTick] = React.useState(0);
  const [testingAmap, setTestingAmap] = React.useState(false);
  const [amapTestResult, setAmapTestResult] = React.useState<{ ok: boolean; msg: string } | null>(null);
  const [fetchingModels, setFetchingModels] = React.useState(false);
  const [availableModels, setAvailableModels] = React.useState<string[]>(() =>
    getCachedModelsForApi(config, config.chatEndpoint, config.apiType || 'openai')
  );
  const [modelsError, setModelsError] = React.useState<string | null>(null);
  const [profileNameInput, setProfileNameInput] = React.useState('');
  const [profileSaveMsg, setProfileSaveMsg] = React.useState<string | null>(null);
  const [testResult, setTestResult] = React.useState<{
    success: boolean;
    message: string;
    latencyMs: number;
  } | null>(null);
  const [savedTip, setSavedTip] = React.useState(false);

  const endpointModelStats = React.useMemo(
    () => getModelCallStats(formData.chatEndpoint),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [formData.chatEndpoint, statsTick]
  );

  // TTS 状态
  const [edgeVoices, setEdgeVoices] = React.useState<EdgeVoiceItem[]>([]);
  const [loadingEdgeVoices, setLoadingEdgeVoices] = React.useState(false);
  const [edgeVoiceLocaleFilter, setEdgeVoiceLocaleFilter] = React.useState<'zh' | 'all'>('zh');
  const [edgeVoiceSearch, setEdgeVoiceSearch] = React.useState('');
  const [minimaxModels, setMinimaxModels] = React.useState<MinimaxModelItem[]>([]);
  const [minimaxVoices, setMinimaxVoices] = React.useState<MinimaxVoiceItem[]>([]);
  const [loadingMinimaxModels, setLoadingMinimaxModels] = React.useState(false);
  const [loadingMinimaxVoices, setLoadingMinimaxVoices] = React.useState(false);
  const [ttsStatusMsg, setTtsStatusMsg] = React.useState<string | null>(null);
  const [ttsSampleText, setTtsSampleText] = React.useState('你好呀，今天过得开心吗？一直都在想你。');
  const [isTestingTts, setIsTestingTts] = React.useState(false);
  const [isTestingSing, setIsTestingSing] = React.useState(false);

  // 画图模型拉取、动态参数与测试状态
  const [testingImageGen, setTestingImageGen] = React.useState(false);
  const [testImageResult, setTestImageResult] = React.useState<{ url?: string; error?: string } | null>(null);
  const [fetchingImageModels, setFetchingImageModels] = React.useState(false);
  const [fetchedImageModels, setFetchedImageModels] = React.useState<FetchedImageModel[]>([]);
  const [imageModelsError, setImageModelsError] = React.useState<string | null>(null);
  const [newCustomParamKey, setNewCustomParamKey] = React.useState('');
  const [newCustomParamType, setNewCustomParamType] = React.useState<'string' | 'number' | 'boolean'>('string');
  const [newCustomParamValue, setNewCustomParamValue] = React.useState('');

  // 语音识别（STT）模型拉取状态
  const [fetchingSttModels, setFetchingSttModels] = React.useState(false);
  const [fetchedSttModels, setFetchedSttModels] = React.useState<{ id: string; isAsrLikely?: boolean }[]>([]);
  const [sttModelsError, setSttModelsError] = React.useState<string | null>(null);

  // 自定义音乐/唱歌 API 模型拉取状态
  const [fetchingMusicModels, setFetchingMusicModels] = React.useState(false);
  const [fetchedMusicModels, setFetchedMusicModels] = React.useState<{ id: string; isMusicLikely?: boolean }[]>(() =>
    Array.isArray(config.musicCustomModels) ? config.musicCustomModels.map(id => ({ id })) : []
  );
  const [musicModelsError, setMusicModelsError] = React.useState<string | null>(null);
  const [musicTestMsg, setMusicTestMsg] = React.useState<string | null>(null);

  const handleChange = (field: keyof ApiConfig, value: unknown) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  // 切换连接地址或协议类型时，自动恢复该 API 已缓存的模型列表
  React.useEffect(() => {
    const cached = getCachedModelsForApi(formData, formData.chatEndpoint, formData.apiType || 'openai');
    setAvailableModels(cached);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.chatEndpoint, formData.apiType, formData.cachedModelsByEndpoint]);

  const handleLoadEdgeVoices = React.useCallback(async () => {
    setLoadingEdgeVoices(true);
    setTtsStatusMsg(null);
    try {
      const res = await fetchEdgeVoices();
      setEdgeVoices(res.voices);
      if (res.warning) {
        setTtsStatusMsg(res.warning);
      } else {
        setTtsStatusMsg(`已加载全部 ${res.voices.length} 个 EdgeTTS 神经网络音色（免费直连）`);
      }
    } catch {
      setTtsStatusMsg('加载 EdgeTTS 音色失败，请检查网络或服务状态');
    } finally {
      setLoadingEdgeVoices(false);
    }
  }, []);

  const handleLoadMinimaxModels = React.useCallback(async () => {
    setLoadingMinimaxModels(true);
    setTtsStatusMsg(null);
    try {
      const list = await fetchMinimaxModels();
      setMinimaxModels(list);
      setTtsStatusMsg(`已拉取 ${list.length} 个 MiniMax 官方语音模型`);
    } catch {
      setTtsStatusMsg('拉取 MiniMax 模型列表失败');
    } finally {
      setLoadingMinimaxModels(false);
    }
  }, []);

  const handleLoadMinimaxVoices = React.useCallback(async () => {
    setLoadingMinimaxVoices(true);
    setTtsStatusMsg(null);
    try {
      const res = await fetchMinimaxVoices(
        formData.minimaxApiKey || '',
        formData.minimaxGroupId || '',
        formData.minimaxEndpoint || ''
      );
      setMinimaxVoices(res.voices);
      if (res.warning) {
        setTtsStatusMsg(res.warning);
      } else {
        setTtsStatusMsg(`已加载全部 ${res.voices.length} 个 MiniMax 音色（含系统/复刻/生成音色）`);
      }
    } catch {
      setTtsStatusMsg('拉取 MiniMax 音色失败');
    } finally {
      setLoadingMinimaxVoices(false);
    }
  }, [formData.minimaxApiKey, formData.minimaxGroupId, formData.minimaxEndpoint]);

  // 切换到语音 Tab 时自动加载对应音色与模型
  React.useEffect(() => {
    if (activeTab === 'voice') {
      if (edgeVoices.length === 0) {
        handleLoadEdgeVoices();
      }
      if (minimaxModels.length === 0) {
        handleLoadMinimaxModels();
      }
      if (minimaxVoices.length === 0) {
        handleLoadMinimaxVoices();
      }
    }
  }, [activeTab, edgeVoices.length, minimaxModels.length, minimaxVoices.length, handleLoadEdgeVoices, handleLoadMinimaxModels, handleLoadMinimaxVoices]);

  const filteredEdgeVoices = React.useMemo(() => {
    return edgeVoices.filter(v => {
      if (edgeVoiceLocaleFilter === 'zh' && !v.Locale.toLowerCase().startsWith('zh')) {
        return false;
      }
      if (edgeVoiceSearch.trim()) {
        const q = edgeVoiceSearch.trim().toLowerCase();
        return (
          v.ShortName.toLowerCase().includes(q) ||
          v.FriendlyName.toLowerCase().includes(q) ||
          v.Locale.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [edgeVoices, edgeVoiceLocaleFilter, edgeVoiceSearch]);

  const handleTestTts = async () => {
    if (isTestingTts) {
      sounds.stopSpeaking();
      setIsTestingTts(false);
      return;
    }
    setIsTestingSing(false);
    setIsTestingTts(true);
    setTtsStatusMsg('正在合成试听音频...');
    await sounds.speakText(
      ttsSampleText,
      formData,
      () => setIsTestingTts(false),
      err => {
        setTtsStatusMsg(err);
        setIsTestingTts(false);
      },
      info => {
        setTtsStatusMsg(`正在试听音色：${info.voice}（${info.engine}）`);
      }
    );
  };

  const handleTestMiniMaxSing = async () => {
    if (isTestingSing) {
      sounds.stopSpeaking();
      setIsTestingSing(false);
      return;
    }
    setIsTestingTts(false);
    setIsTestingSing(true);
    setTtsStatusMsg('正在调用 MiniMax 音乐/语音生成试听唱歌片段...');
    await sounds.singWithMiniMax({
      lyrics: '晚风轻轻吹过窗台，月光落进你的眼睛里，不管今天有多累，我都会一直陪着你。',
      stylePrompt: '温柔治愈系吉他民谣女声/男声清唱，暖调浪漫抒情',
      apiConfig: formData,
      onEnd: () => setIsTestingSing(false),
      onError: err => {
        setTtsStatusMsg(`MiniMax 唱歌生成提示：${err}`);
        setIsTestingSing(false);
      },
    });
  };

  const handleSaveConnectionProfile = () => {
    const name = profileNameInput.trim() || `${formData.apiType || 'api'} · ${formData.modelName || '未命名'}`;
    const existingList = formData.connectionProfiles || [];
    const existingIndex = existingList.findIndex(p => p.name === name);
    const cachedForCurrent = getCachedModelsForApi(formData, formData.chatEndpoint, formData.apiType || 'openai');
    const nextProfile: ConnectionProfile = {
      id: existingIndex >= 0 ? existingList[existingIndex].id : 'prof_' + Date.now(),
      name,
      apiType: formData.apiType || 'openai',
      chatEndpoint: formData.chatEndpoint,
      modelName: formData.modelName,
      apiKey: formData.apiKey,
      ...(cachedForCurrent.length > 0 ? { cachedModels: cachedForCurrent } : {}),
    };
    const nextProfiles =
      existingIndex >= 0
        ? [nextProfile, ...existingList.filter((_, idx) => idx !== existingIndex)]
        : [nextProfile, ...existingList];
    const nextFormData: ApiConfig = { ...formData, connectionProfiles: nextProfiles };
    setFormData(nextFormData);
    onSave(nextFormData);
    setProfileNameInput('');
    setProfileSaveMsg(`已永久保存预设「${name}」（共 ${nextProfiles.length} 个）`);
    window.setTimeout(() => setProfileSaveMsg(null), 3200);
  };

  const handleApplyConnectionProfile = (p: ConnectionProfile) => {
    const baseNext: ApiConfig = {
      ...formData,
      mode: 'api',
      apiType: p.apiType,
      chatEndpoint: p.chatEndpoint,
      modelName: p.modelName,
      apiKey: p.apiKey,
    };
    const nextFormData: ApiConfig =
      Array.isArray(p.cachedModels) && p.cachedModels.length > 0
        ? withCachedModels(baseNext, p.chatEndpoint, p.apiType || 'openai', p.cachedModels)
        : baseNext;
    setFormData(nextFormData);
    onSave(nextFormData);
    setAvailableModels(getCachedModelsForApi(nextFormData, p.chatEndpoint, p.apiType || 'openai'));
    setProfileSaveMsg(`已切换并应用预设「${p.name}」`);
    window.setTimeout(() => setProfileSaveMsg(null), 2600);
  };

  const handleDeleteConnectionProfile = (id: string) => {
    const nextProfiles = (formData.connectionProfiles || []).filter(p => p.id !== id);
    const nextFormData: ApiConfig = { ...formData, connectionProfiles: nextProfiles };
    setFormData(nextFormData);
    onSave(nextFormData);
    setProfileSaveMsg(`已删除预设（剩余 ${nextProfiles.length} 个）`);
    window.setTimeout(() => setProfileSaveMsg(null), 2400);
  };

  const handleBlurEndpoint = () => {
    if (formData.chatEndpoint) {
      const normalized = normalizeApiUrl(formData.chatEndpoint, formData.apiType || 'openai');
      if (normalized !== formData.chatEndpoint) {
        handleChange('chatEndpoint', normalized);
      }
    }
  };

  const handleFetchModels = async () => {
    setFetchingModels(true);
    setModelsError(null);
    const res = await fetchAvailableModels(formData.chatEndpoint, formData.apiKey, formData.apiType || 'openai');
    setFetchingModels(false);
    if (res.success) {
      setAvailableModels(res.models);
      setFormData(prev => {
        const nextWithModel: ApiConfig =
          !prev.modelName && res.models.length > 0
            ? { ...prev, modelName: res.models[0] }
            : prev;
        const persisted = withCachedModels(
          nextWithModel,
          nextWithModel.chatEndpoint,
          nextWithModel.apiType || 'openai',
          res.models
        );
        onSave(persisted);
        return persisted;
      });
    } else {
      setModelsError(res.error || '拉取失败');
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    const result = await testApiConnection(
      formData.chatEndpoint,
      formData.modelName,
      formData.apiKey,
      formData.temperature,
      formData.apiType || 'openai'
    );
    setTestResult(result);
    setTesting(false);
    setStatsTick(t => t + 1);
  };

  const handleTestAmap = async () => {
    const key = (formData.amapKey || '').trim();
    if (!key) {
      setAmapTestResult({ ok: false, msg: '请先填写高德地图 Web 服务 Key' });
      return;
    }
    setTestingAmap(true);
    setAmapTestResult(null);
    try {
      const res = await fetch('/api/amap/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, keywords: '西湖', city: '杭州' }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        pois?: Array<{ name: string; address: string }>;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        const errText = json.error || `请求失败 (${res.status})`;
        addLog('error', 'Amap', '高德地图 Key 测试失败', errText);
        throw new Error(errText);
      }
      const first = json.pois?.[0];
      const msg = first
        ? `高德地图连接成功，返回 ${json.pois?.length || 0} 条地点（如：${first.name}）`
        : '高德 Key 验证成功';
      addLog('info', 'Amap', '高德地图 Key 测试成功', msg);
      setAmapTestResult({
        ok: true,
        msg,
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : '高德测试失败';
      addLog('error', 'Amap', '高德地图 Key 测试异常', errMsg);
      setAmapTestResult({
        ok: false,
        msg: errMsg,
      });
    } finally {
      setTestingAmap(false);
    }
  };

  const handleSave = () => {
    onSave(formData);
    setSavedTip(true);
    setTimeout(() => setSavedTip(false), 2000);
  };

  const providerOptions: { id: ApiProviderType; label: string }[] = [
    { id: 'openai', label: 'Chat Completion (OpenAI兼容)' },
    { id: 'claude', label: 'Claude (Anthropic)' },
    { id: 'gemini', label: 'Google Gemini' },
    { id: 'ollama', label: 'Ollama 本地模型' },
    { id: 'custom', label: '自定义反代/中转' },
  ];

  const applyQuickPreset = (preset: { type: ApiProviderType; url: string; model: string }) => {
    setFormData(prev => ({
      ...prev,
      mode: 'api',
      apiType: preset.type,
      chatEndpoint: preset.url,
      modelName: preset.model,
    }));
  };

  const cardClass = 'p-4 rounded-3xl bg-white/68 backdrop-blur-xl border border-white/80 shadow-sm space-y-4';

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
          <Cpu className="w-4 h-4 text-blue-600" />
          <h2 className="font-bold text-sm" style={{ color: bars.navTextColor }}>接口与语音配置</h2>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* 模式选择切换：本地模式 vs 接口模式 */}
        <div className="p-4 rounded-3xl bg-white/68 backdrop-blur-xl border border-white/80 shadow-sm space-y-3">
          <label className="text-xs font-semibold text-slate-700 block">运行模式选择</label>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handleChange('mode', 'local')}
              className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                formData.mode === 'local'
                  ? 'border-sky-500 bg-sky-50/75 ring-2 ring-sky-500/20'
                  : 'border-white/75 bg-white/55 hover:bg-white/80'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-xs text-slate-800">本地模式 (离线)</span>
                {formData.mode === 'local' && <CheckCircle2 className="w-4 h-4 text-sky-600" />}
              </div>
              <p className="text-[11px] text-slate-500 leading-tight">
                不联网，基于内置人设词库与记忆回话。
              </p>
            </button>

            <button
              type="button"
              onClick={() => handleChange('mode', 'api')}
              className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                formData.mode === 'api'
                  ? 'border-blue-500 bg-blue-50/75 ring-2 ring-blue-500/20'
                  : 'border-white/75 bg-white/55 hover:bg-white/80'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-xs text-slate-800">接口模式 (联网)</span>
                {formData.mode === 'api' && <CheckCircle2 className="w-4 h-4 text-blue-600" />}
              </div>
              <p className="text-[11px] text-slate-500 leading-tight">
                直连外部模型 API
              </p>
            </button>
          </div>

          <div className="pt-2 border-t border-white/60 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">功能测试小助手</span>
              <button
                type="button"
                onClick={() => handleChange('enableTestAssistant', !formData.enableTestAssistant)}
                className={`w-10 h-5.5 rounded-full transition-colors p-0.5 cursor-pointer ${
                  formData.enableTestAssistant ? 'bg-sky-500' : 'bg-slate-300'
                }`}
              >
                <div
                  className={`w-4.5 h-4.5 rounded-full bg-white shadow transition-transform ${
                    formData.enableTestAssistant ? 'translate-x-4.5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">不定时主动发消息（24h未回停止）</span>
              <button
                type="button"
                onClick={() => handleChange('enableProactiveMessage', !formData.enableProactiveMessage)}
                className={`w-10 h-5.5 rounded-full transition-colors p-0.5 cursor-pointer ${
                  formData.enableProactiveMessage ? 'bg-emerald-500' : 'bg-slate-300'
                }`}
              >
                <div
                  className={`w-4.5 h-4.5 rounded-full bg-white shadow transition-transform ${
                    formData.enableProactiveMessage ? 'translate-x-4.5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {formData.enableProactiveMessage && (
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                <span className="whitespace-nowrap shrink-0">时间间隔</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    step={1}
                    value={formData.proactiveIntervalMinutes || 15}
                    onChange={e =>
                      handleChange('proactiveIntervalMinutes', Math.max(1, Math.min(1440, Number(e.target.value) || 1)))
                    }
                    className="w-20 px-2.5 py-1 rounded-xl border border-white/85 bg-white/85 text-xs font-mono text-center text-slate-800 outline-none focus:border-emerald-500"
                  />
                  <span className="whitespace-nowrap text-slate-500">分钟</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 子 Tab 切换 */}
        <div
          className="grid grid-cols-3 gap-1 p-1 border rounded-2xl text-[11px] transition-all"
          style={bars.subBarStyle}
        >
          <button
            onClick={() => setActiveTab('chat')}
            className={`py-1.5 font-medium rounded-xl transition-all flex items-center justify-center gap-1 cursor-pointer ${
              activeTab === 'chat' ? 'bg-white text-blue-700 shadow-sm' : 'opacity-80 hover:opacity-100'
            }`}
            style={activeTab === 'chat' ? undefined : { color: bars.navTextColor }}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>连接API</span>
          </button>
          <button
            onClick={() => setActiveTab('voice')}
            className={`py-1.5 font-medium rounded-xl transition-all flex items-center justify-center gap-1 cursor-pointer ${
              activeTab === 'voice' ? 'bg-white text-blue-700 shadow-sm' : 'opacity-80 hover:opacity-100'
            }`}
            style={activeTab === 'voice' ? undefined : { color: bars.navTextColor }}
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>语音设置</span>
          </button>
          <button
            onClick={() => setActiveTab('vision')}
            className={`py-1.5 font-medium rounded-xl transition-all flex items-center justify-center gap-1 cursor-pointer ${
              activeTab === 'vision' ? 'bg-white text-blue-700 shadow-sm' : 'opacity-80 hover:opacity-100'
            }`}
            style={activeTab === 'vision' ? undefined : { color: bars.navTextColor }}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>画图识图</span>
          </button>
        </div>

        {activeTab === 'chat' && (
          <div className={cardClass}>
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                API 来源协议 (Chat Completion Source)
              </label>
              <select
                value={formData.apiType || 'openai'}
                onChange={e => handleChange('apiType', e.target.value as ApiProviderType)}
                className="w-full px-3 py-2 rounded-xl border border-white/80 bg-white/80 text-xs text-slate-800 outline-none focus:border-blue-500"
              >
                {providerOptions.map(opt => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                  <Globe className="w-3.5 h-3.5 text-slate-400" />
                  反代 / 接口地址 (Endpoint URL)
                </label>
              </div>
              <input
                type="text"
                value={formData.chatEndpoint}
                onChange={e => handleChange('chatEndpoint', e.target.value)}
                onBlur={handleBlurEndpoint}
                placeholder="例如: https://api.deepseek.com/v1/chat/completions"
                className="w-full px-3 py-2 rounded-xl border border-white/80 bg-white/80 text-xs font-mono text-slate-800 outline-none focus:border-blue-500"
              />
              <div className="flex flex-wrap gap-1.5 mt-2 text-[10px] text-slate-600">
                <span className="text-slate-500 py-0.5">常用预设:</span>
                <button
                  type="button"
                  onClick={() => applyQuickPreset({ type: 'openai', url: 'https://api.deepseek.com/v1/chat/completions', model: 'deepseek-chat' })}
                  className="px-2 py-0.5 rounded bg-white/75 hover:bg-white border border-white/70 cursor-pointer"
                >
                  DeepSeek
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickPreset({ type: 'openai', url: 'https://api.siliconflow.cn/v1/chat/completions', model: 'deepseek-ai/DeepSeek-V3' })}
                  className="px-2 py-0.5 rounded bg-white/75 hover:bg-white border border-white/70 cursor-pointer"
                >
                  硅基流动
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickPreset({ type: 'openai', url: 'https://openrouter.ai/api/v1/chat/completions', model: 'anthropic/claude-3.5-sonnet' })}
                  className="px-2 py-0.5 rounded bg-white/75 hover:bg-white border border-white/70 cursor-pointer"
                >
                  OpenRouter
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickPreset({ type: 'claude', url: 'https://api.anthropic.com/v1/messages', model: 'claude-3-5-sonnet-20241022' })}
                  className="px-2 py-0.5 rounded bg-white/75 hover:bg-white border border-white/70 cursor-pointer"
                >
                  Claude
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickPreset({ type: 'gemini', url: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.0-flash' })}
                  className="px-2 py-0.5 rounded bg-white/75 hover:bg-white border border-white/70 cursor-pointer"
                >
                  Gemini
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickPreset({ type: 'ollama', url: 'http://localhost:11434/v1/chat/completions', model: 'qwen2.5:7b' })}
                  className="px-2 py-0.5 rounded bg-white/75 hover:bg-white border border-white/70 cursor-pointer"
                >
                  Ollama本地
                </button>
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1 mb-1">
                <Key className="w-3.5 h-3.5 text-slate-400" />
                API Key (钥匙)
              </label>
              <input
                type="password"
                value={formData.apiKey}
                onChange={e => handleChange('apiKey', e.target.value)}
                placeholder="sk-..."
                className="w-full px-3 py-2 rounded-xl border border-white/80 bg-white/80 text-xs font-mono text-slate-800 outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700">模型名 (Model Name)</label>
                <button
                  type="button"
                  onClick={handleFetchModels}
                  disabled={fetchingModels || !formData.chatEndpoint}
                  className="text-[11px] text-blue-600 hover:text-blue-700 font-medium flex items-center gap-1 disabled:opacity-45 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${fetchingModels ? 'animate-spin' : ''}`} />
                  <span>{fetchingModels ? '拉取中...' : '拉取可用模型列表'}</span>
                </button>
              </div>
              <input
                type="text"
                value={formData.modelName}
                onChange={e => handleChange('modelName', e.target.value)}
                placeholder="例如: deepseek-chat, claude-3-5-sonnet, gpt-4o..."
                className="w-full px-3 py-2 rounded-xl border border-white/80 bg-white/80 text-xs font-mono text-slate-800 outline-none focus:border-blue-500"
              />

              {availableModels.length > 0 && (
                <div className="mt-2">
                  <select
                    value={formData.modelName}
                    onChange={e => handleChange('modelName', e.target.value)}
                    className="w-full px-3 py-1.5 rounded-xl border border-blue-200 bg-blue-50/75 text-xs font-mono text-blue-900 outline-none"
                  >
                    <option value="">-- 从拉取到的 {availableModels.length} 个模型中选择 --</option>
                    {availableModels.map(m => {
                      const st = endpointModelStats[m];
                      const rateText =
                        st && st.totalCalls > 0
                          ? ` · 成功率 ${Math.round((st.successCalls / st.totalCalls) * 100)}% (${st.totalCalls}次)`
                          : '';
                      return (
                        <option key={m} value={m}>
                          {m}{rateText}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              {(() => {
                const currentStat = endpointModelStats[formData.modelName?.trim()];
                const recordedList = Object.values(endpointModelStats)
                  .sort((a, b) => b.lastCalledAt - a.lastCalledAt)
                  .slice(0, 6);
                if (!currentStat && recordedList.length === 0) {
                  return null;
                }
                const currentRate = currentStat && currentStat.totalCalls > 0
                  ? Math.round((currentStat.successCalls / currentStat.totalCalls) * 100)
                  : null;
                return (
                  <div className="mt-2 p-2.5 rounded-xl bg-white/75 border border-white/90 space-y-1.5">
                    {currentStat && currentRate !== null && (
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-slate-700 truncate">
                          当前模型本机近期成功率
                        </span>
                        <span
                          className={`font-mono font-bold px-2 py-0.5 rounded-lg shrink-0 ${
                            currentRate >= 85
                              ? 'bg-emerald-50 text-emerald-700'
                              : currentRate >= 50
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {currentRate}% ({currentStat.successCalls}/{currentStat.totalCalls}) · {currentStat.avgLatencyMs}ms
                        </span>
                      </div>
                    )}
                    {currentStat?.lastError && currentRate !== null && currentRate < 100 && (
                      <div className="text-[10px] text-rose-600 truncate">
                        最近异常：{currentStat.lastError}
                      </div>
                    )}
                    {recordedList.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {recordedList.map(st => {
                          const rate = st.totalCalls > 0 ? Math.round((st.successCalls / st.totalCalls) * 100) : 0;
                          const isCur = st.modelName === formData.modelName?.trim();
                          return (
                            <button
                              key={st.modelName}
                              type="button"
                              onClick={() => handleChange('modelName', st.modelName)}
                              className={`px-2 py-0.5 rounded-lg border text-[10px] font-mono cursor-pointer transition-colors ${
                                isCur
                                  ? 'bg-blue-600 text-white border-blue-600'
                                  : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {st.modelName} · {rate}%({st.totalCalls})
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              {modelsError && (
                <div className="mt-1.5 text-[11px] text-rose-600 bg-rose-50/90 px-2.5 py-1.5 rounded-lg">
                  {modelsError}
                </div>
              )}
            </div>

            {/* 流式输出 / 非流式输出 开关 */}
            <div className="pt-1 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-700">输出模式</div>
                <div className="text-[10.5px] text-slate-500">
                  {formData.streamOutput !== false ? '流式输出（实时分段接收）' : '非流式输出（整段完成后返回）'}
                </div>
              </div>
              <div className="flex items-center gap-1 p-0.5 rounded-xl bg-slate-100/90 border border-slate-200/80 shrink-0">
                <button
                  type="button"
                  onClick={() => handleChange('streamOutput', true)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all cursor-pointer ${
                    formData.streamOutput !== false
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  流式
                </button>
                <button
                  type="button"
                  onClick={() => handleChange('streamOutput', false)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all cursor-pointer ${
                    formData.streamOutput === false
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  非流式
                </button>
              </div>
            </div>

            <div className="pt-1">
              <button
                type="button"
                onClick={handleTest}
                disabled={testing || !formData.chatEndpoint}
                className="w-full py-2.5 rounded-xl border border-blue-200/80 bg-blue-50/80 hover:bg-blue-100 text-blue-700 text-xs font-medium flex items-center justify-center gap-2 transition-all active:scale-[0.99] disabled:opacity-50 cursor-pointer"
              >
                {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
                <span>{testing ? '正在测试...' : '测试连接'}</span>
              </button>

              {testResult && (
                <div
                  className={`mt-3 p-3 rounded-xl text-xs leading-relaxed flex items-start gap-2 ${
                    testResult.success
                      ? 'bg-emerald-50/90 text-emerald-900 border border-emerald-200'
                      : 'bg-rose-50/90 text-rose-900 border border-rose-200'
                  }`}
                >
                  {testResult.success ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-semibold">
                      {testResult.success ? `测试通过 (${testResult.latencyMs}ms)` : '连接测试失败'}
                    </div>
                    <div className="text-[11px] mt-0.5 break-all">{testResult.message}</div>
                  </div>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-white/60 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">连接配置预设槽 (已存 {(formData.connectionProfiles || []).length} 个)</span>
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-medium text-slate-600 block">
                  预设名称
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={profileNameInput}
                    onChange={e => setProfileNameInput(e.target.value)}
                    placeholder="请输入预设名称，例如：DeepSeek中转 / Gemini备用"
                    className="flex-1 px-3 py-1.5 rounded-xl border border-white/80 bg-white/85 text-xs text-slate-800 outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={handleSaveConnectionProfile}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-medium flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    <span>存为预设</span>
                  </button>
                </div>
              </div>
              {profileSaveMsg && (
                <div className="text-[11px] text-emerald-700 bg-emerald-50/90 border border-emerald-200 px-2.5 py-1.5 rounded-xl flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{profileSaveMsg}</span>
                </div>
              )}
              {(formData.connectionProfiles || []).length > 0 && (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {(formData.connectionProfiles || []).map(prof => {
                    const isCurrent =
                      prof.chatEndpoint === formData.chatEndpoint &&
                      prof.modelName === formData.modelName &&
                      prof.apiKey === formData.apiKey &&
                      prof.apiType === (formData.apiType || 'openai');
                    return (
                      <div
                        key={prof.id}
                        className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs transition-all ${
                          isCurrent
                            ? 'bg-blue-50/85 border-blue-300'
                            : 'bg-white/75 border-white/80'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleApplyConnectionProfile(prof)}
                          className="flex-1 text-left min-w-0 hover:text-blue-600 cursor-pointer"
                          title="点击载入此连接预设"
                        >
                          <div className="font-semibold text-slate-800 truncate flex items-center gap-1.5">
                            <span>{prof.name}</span>
                            {isCurrent && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-600 text-white font-medium shrink-0">
                                当前使用
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono truncate mt-0.5">
                            {prof.apiType} · {prof.modelName || '未填模型'}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteConnectionProfile(prof.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                          title="删除预设"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 高德地图与导航设置 */}
            <div className="pt-3 border-t border-white/60 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                  高德地图与行程导航
                </label>
              </div>
              <div>
                <div className="text-[11px] font-medium text-slate-600 mb-1">
                  高德 Web 服务 Key
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    value={formData.amapKey || ''}
                    onChange={e => handleChange('amapKey', e.target.value)}
                    placeholder="选填：高德开放平台 Web服务 API Key..."
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-white/80 bg-white/80 text-xs font-mono text-slate-800 outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    disabled={testingAmap || !(formData.amapKey || '').trim()}
                    onClick={handleTestAmap}
                    className="px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-45"
                  >
                    {testingAmap ? '测试中...' : '测试高德'}
                  </button>
                </div>
              </div>
              {amapTestResult && (
                <div
                  className={`px-3 py-2 rounded-xl text-[11px] border ${
                    amapTestResult.ok
                      ? 'bg-emerald-50/90 text-emerald-800 border-emerald-200'
                      : 'bg-rose-50/90 text-rose-700 border-rose-200'
                  }`}
                >
                  {amapTestResult.msg}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'voice' && (
          <div className="space-y-4">
            {/* 语音引擎选择 */}
            <div className={cardClass}>
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700">语音合成引擎 (TTS Provider)</label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'edge' as TtsProviderType, title: 'EdgeTTS (免费推荐)', desc: '已内置配置，支持男女分声线神经音色' },
                  { id: 'minimax' as TtsProviderType, title: 'MiniMax 语音', desc: '超拟人高表现力语音，支持复刻音色' },
                  { id: 'custom' as TtsProviderType, title: '自定义 OpenAI 语音', desc: 'OpenAI Speech / GPT-SoVITS' },
                  { id: 'browser' as TtsProviderType, title: '浏览器原生朗读', desc: '纯离线本地系统语音库' },
                ].map(item => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleChange('ttsProvider', item.id)}
                    className={`p-2.5 rounded-2xl border text-left transition-all cursor-pointer ${
                      (formData.ttsProvider || 'edge') === item.id
                        ? 'border-blue-500 bg-blue-50/80 ring-2 ring-blue-500/20'
                        : 'border-white/80 bg-white/55 hover:bg-white/80'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-800">{item.title}</div>
                    <div className="text-[10px] text-slate-500 mt-0.5 leading-tight">{item.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* EdgeTTS 配置面板 */}
            {(formData.ttsProvider || 'edge') === 'edge' && (
              <div className={cardClass}>
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold text-slate-800">EdgeTTS 音色配置</h3>
                  </div>
                  <button
                    type="button"
                    onClick={handleLoadEdgeVoices}
                    disabled={loadingEdgeVoices}
                    className="px-2.5 py-1.5 rounded-xl bg-blue-50/90 hover:bg-blue-100 text-blue-700 text-[11px] font-semibold flex items-center gap-1 cursor-pointer border border-blue-200/70"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingEdgeVoices ? 'animate-spin' : ''}`} />
                    <span>{loadingEdgeVoices ? '加载中...' : '加载全部音色'}</span>
                  </button>
                </div>

                {/* 语种筛选 + 搜索 */}
                <div className="flex items-center gap-2">
                  <div className="flex p-0.5 rounded-xl bg-white/60 border border-white/80 text-[10px] shrink-0">
                    <button
                      type="button"
                      onClick={() => setEdgeVoiceLocaleFilter('zh')}
                      className={`px-2 py-1 rounded-lg font-medium cursor-pointer ${
                        edgeVoiceLocaleFilter === 'zh' ? 'bg-blue-600 text-white' : 'text-slate-600'
                      }`}
                    >
                      中文音色
                    </button>
                    <button
                      type="button"
                      onClick={() => setEdgeVoiceLocaleFilter('all')}
                      className={`px-2 py-1 rounded-lg font-medium cursor-pointer ${
                        edgeVoiceLocaleFilter === 'all' ? 'bg-blue-600 text-white' : 'text-slate-600'
                      }`}
                    >
                      全部 ({edgeVoices.length})
                    </button>
                  </div>
                  <input
                    type="text"
                    value={edgeVoiceSearch}
                    onChange={e => setEdgeVoiceSearch(e.target.value)}
                    placeholder="搜索音色名 / 地区..."
                    className="flex-1 px-2.5 py-1.5 rounded-xl border border-white/80 bg-white/80 text-xs text-slate-800 outline-none focus:border-blue-500"
                  />
                </div>

                {/* 下拉选择全部加载出的音色 */}
                <div>
                  <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                    选择 EdgeTTS 音色 ({filteredEdgeVoices.length} 个可选)
                  </label>
                  <select
                    value={formData.edgeVoice || 'zh-CN-YunxiNeural'}
                    onChange={e =>
                      setFormData(prev => ({
                        ...prev,
                        edgeVoice: e.target.value,
                        ttsCustomVoiceId: '',
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-white/80 bg-white/85 text-xs text-slate-800 outline-none focus:border-blue-500"
                  >
                    {filteredEdgeVoices.length === 0 ? (
                      <option value={formData.edgeVoice || 'zh-CN-YunxiNeural'}>
                        {formData.edgeVoice || 'zh-CN-YunxiNeural'}
                      </option>
                    ) : (
                      filteredEdgeVoices.map(v => (
                        <option key={v.ShortName} value={v.ShortName}>
                          [{v.Gender === 'Female' ? '女' : '男'} · {v.Locale}] {v.ShortName} — {v.FriendlyName}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                {/* 语速与音调 */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">语速 (Rate)</label>
                    <select
                      value={formData.edgeRate || '+0%'}
                      onChange={e => handleChange('edgeRate', e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-xl border border-white/80 bg-white/85 text-xs font-mono text-slate-800 outline-none"
                    >
                      {['-30%', '-20%', '-10%', '+0%', '+10%', '+20%', '+30%'].map(r => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">音调 (Pitch)</label>
                    <select
                      value={formData.edgePitch || '+0Hz'}
                      onChange={e => handleChange('edgePitch', e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-xl border border-white/80 bg-white/85 text-xs font-mono text-slate-800 outline-none"
                    >
                      {['-20Hz', '-10Hz', '-5Hz', '+0Hz', '+5Hz', '+10Hz', '+20Hz'].map(p => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* MiniMax 语音配置面板 */}
            {formData.ttsProvider === 'minimax' && (
              <div className={cardClass}>
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold text-slate-800">MiniMax 语音接口与音色库</h3>
                  </div>
                  <div className="flex items-center gap-1 text-[10px]">
                    <button
                      type="button"
                      onClick={() => handleChange('minimaxEndpoint', 'https://api.minimax.chat/v1/t2a_v2')}
                      className="px-2 py-0.5 rounded bg-white/80 border border-white text-slate-600 hover:text-blue-600 cursor-pointer"
                    >
                      国内版
                    </button>
                    <button
                      type="button"
                      onClick={() => handleChange('minimaxEndpoint', 'https://api.minimaxi.com/v1/t2a_v2')}
                      className="px-2 py-0.5 rounded bg-white/80 border border-white text-slate-600 hover:text-blue-600 cursor-pointer"
                    >
                      海外版
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-700 block mb-1">MiniMax 接口地址 (t2a_v2)</label>
                  <input
                    type="text"
                    value={formData.minimaxEndpoint || ''}
                    onChange={e => handleChange('minimaxEndpoint', e.target.value)}
                    placeholder="https://api.minimax.chat/v1/t2a_v2"
                    className="w-full px-3 py-2 rounded-xl border border-white/80 bg-white/80 text-xs font-mono text-slate-800 outline-none focus:border-blue-500"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2">
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">MiniMax API Key</label>
                    <input
                      type="password"
                      value={formData.minimaxApiKey || ''}
                      onChange={e => handleChange('minimaxApiKey', e.target.value)}
                      placeholder="输入 MiniMax API Key..."
                      className="w-full px-3 py-2 rounded-xl border border-white/80 bg-white/80 text-xs font-mono text-slate-800 outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">GroupId (选填)</label>
                    <input
                      type="text"
                      value={formData.minimaxGroupId || ''}
                      onChange={e => handleChange('minimaxGroupId', e.target.value)}
                      placeholder="可选"
                      className="w-full px-2.5 py-2 rounded-xl border border-white/80 bg-white/80 text-xs font-mono text-slate-800 outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                {/* 拉取模型 */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-slate-700">语音模型 (Model)</label>
                    <button
                      type="button"
                      onClick={handleLoadMinimaxModels}
                      disabled={loadingMinimaxModels}
                      className="text-[11px] text-blue-600 hover:text-blue-700 font-medium flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${loadingMinimaxModels ? 'animate-spin' : ''}`} />
                      <span>拉取模型</span>
                    </button>
                  </div>
                  <select
                    value={formData.minimaxModel || 'speech-02-hd'}
                    onChange={e => handleChange('minimaxModel', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-white/80 bg-white/85 text-xs font-mono text-slate-800 outline-none focus:border-blue-500"
                  >
                    {(minimaxModels.length > 0
                      ? minimaxModels
                      : [{ id: 'speech-02-hd', name: 'speech-02-hd (高音质旗舰)' }, { id: 'speech-02-turbo', name: 'speech-02-turbo (低延迟极速)' }]
                    ).map(m => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* 拉取全部音色 */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-slate-700">
                      音色列表 ({minimaxVoices.length + (formData.minimaxCustomVoices?.length || 0)} 个可用)
                    </label>
                    <button
                      type="button"
                      onClick={handleLoadMinimaxVoices}
                      disabled={loadingMinimaxVoices}
                      className="text-[11px] text-blue-600 hover:text-blue-700 font-medium flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${loadingMinimaxVoices ? 'animate-spin' : ''}`} />
                      <span>{loadingMinimaxVoices ? '拉取中...' : '拉取全部音色'}</span>
                    </button>
                  </div>
                  <select
                    value={
                      formData.minimaxCustomVoiceId?.trim() &&
                      (formData.minimaxCustomVoices || []).some(
                        cv => cv.voice_id === formData.minimaxCustomVoiceId?.trim()
                      )
                        ? formData.minimaxCustomVoiceId.trim()
                        : formData.minimaxVoiceId || 'male-qn-qingse'
                    }
                    onChange={e =>
                      setFormData(prev => ({
                        ...prev,
                        minimaxVoiceId: e.target.value,
                        minimaxCustomVoiceId: '',
                        ttsCustomVoiceId: prev.ttsProvider === 'minimax' ? '' : prev.ttsCustomVoiceId,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-white/80 bg-white/85 text-xs text-slate-800 outline-none focus:border-blue-500"
                  >
                    {(formData.minimaxCustomVoices || []).map(cv => (
                      <option key={`custom_${cv.voice_id}`} value={cv.voice_id}>
                        [自定义] {cv.voice_name} ({cv.voice_id})
                      </option>
                    ))}
                    {minimaxVoices.map(v => (
                      <option key={v.voice_id} value={v.voice_id}>
                        [{v.category === 'cloning' ? '复刻' : v.category === 'generation' ? '生成' : '系统'}] {v.voice_name} ({v.voice_id})
                      </option>
                    ))}
                  </select>
                </div>

                {/* MiniMax 自定义音色填写与收藏（支持给 ID 命名、改名与对照展示） */}
                <div className="p-3 rounded-2xl bg-white/75 border border-white/90 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-semibold text-slate-700">
                      添加 / 填写自定义音色（填写后优先使用）
                    </label>
                    {formData.minimaxCustomVoiceId?.trim() && (
                      <button
                        type="button"
                        onClick={() =>
                          setFormData(prev => ({
                            ...prev,
                            minimaxCustomVoiceId: '',
                            ttsCustomVoiceId: prev.ttsProvider === 'minimax' ? '' : prev.ttsCustomVoiceId,
                          }))
                        }
                        className="text-[10px] text-rose-500 hover:underline cursor-pointer"
                      >
                        清空并使用上方列表
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] font-medium text-slate-600 block mb-1">
                        音色名称（这个 ID 代表什么声音）
                      </label>
                      <input
                        type="text"
                        value={customMmVoiceLabel}
                        onChange={e => setCustomMmVoiceLabel(e.target.value)}
                        placeholder="例如：温柔学长 / 甜美少女"
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-medium text-slate-600 block mb-1">
                        自定义音色 ID
                      </label>
                      <input
                        type="text"
                        value={formData.minimaxCustomVoiceId || ''}
                        onChange={e => {
                          const val = e.target.value;
                          setFormData(prev => ({
                            ...prev,
                            minimaxCustomVoiceId: val,
                            ttsCustomVoiceId: prev.ttsProvider === 'minimax' ? val : prev.ttsCustomVoiceId,
                          }));
                        }}
                        placeholder="例如：moss_audio_xxx"
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-800 outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={!formData.minimaxCustomVoiceId?.trim()}
                    onClick={() => {
                      const vid = formData.minimaxCustomVoiceId?.trim();
                      if (!vid) return;
                      const existingMatch = (formData.minimaxCustomVoices || []).find(
                        item => item.voice_id === vid
                      );
                      const vname = customMmVoiceLabel.trim() || existingMatch?.voice_name || vid;
                      const existing = formData.minimaxCustomVoices || [];
                      const nextList = [
                        { voice_id: vid, voice_name: vname },
                        ...existing.filter(item => item.voice_id !== vid),
                      ];
                      const nextFormData: ApiConfig = {
                        ...formData,
                        minimaxVoiceId: vid,
                        minimaxCustomVoiceId: vid,
                        ttsCustomVoiceId: formData.ttsProvider === 'minimax' ? vid : formData.ttsCustomVoiceId,
                        minimaxCustomVoices: nextList,
                      };
                      setFormData(nextFormData);
                      onSave(nextFormData);
                      setCustomMmVoiceLabel('');
                      setTtsStatusMsg(`已添加并保存自定义音色「${vname}」(${vid})`);
                    }}
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 transition-colors"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    <span>添加到自定义音色列表</span>
                  </button>

                  {(formData.minimaxCustomVoices?.length || 0) > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <div className="text-[10px] font-medium text-slate-500">
                        已保存自定义音色（名称 ↔ ID 对照，点击即选用，点铅笔可改名）：
                      </div>
                      <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                        {(formData.minimaxCustomVoices || []).map(cv => {
                          const active =
                            (formData.minimaxCustomVoiceId?.trim() || formData.minimaxVoiceId) === cv.voice_id;
                          const isEditing = editingMmVoiceId === cv.voice_id;
                          return (
                            <div
                              key={cv.voice_id}
                              className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border transition-colors ${
                                active
                                  ? 'bg-blue-50/90 border-blue-300'
                                  : 'bg-white/90 border-slate-200 hover:border-slate-300'
                              }`}
                            >
                              {isEditing ? (
                                <div className="flex-1 flex items-center gap-1.5 min-w-0">
                                  <input
                                    type="text"
                                    value={editingMmVoiceName}
                                    onChange={e => setEditingMmVoiceName(e.target.value)}
                                    placeholder="输入音色名称..."
                                    autoFocus
                                    className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-blue-300 bg-white text-xs text-slate-800 outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextName = editingMmVoiceName.trim() || cv.voice_id;
                                      const nextList = (formData.minimaxCustomVoices || []).map(item =>
                                        item.voice_id === cv.voice_id
                                          ? { ...item, voice_name: nextName }
                                          : item
                                      );
                                      const nextFormData: ApiConfig = {
                                        ...formData,
                                        minimaxCustomVoices: nextList,
                                      };
                                      setFormData(nextFormData);
                                      onSave(nextFormData);
                                      setEditingMmVoiceId(null);
                                      setEditingMmVoiceName('');
                                      setTtsStatusMsg(`已将 ${cv.voice_id} 命名为「${nextName}」`);
                                    }}
                                    className="p-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 cursor-pointer shrink-0"
                                    aria-label="保存音色名称"
                                  >
                                    <Check className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingMmVoiceId(null);
                                      setEditingMmVoiceName('');
                                    }}
                                    className="p-1.5 rounded-lg bg-slate-100 text-slate-500 hover:bg-slate-200 cursor-pointer shrink-0"
                                    aria-label="取消改名"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setFormData(prev => ({
                                        ...prev,
                                        minimaxVoiceId: cv.voice_id,
                                        minimaxCustomVoiceId: cv.voice_id,
                                        ttsCustomVoiceId:
                                          prev.ttsProvider === 'minimax' ? cv.voice_id : prev.ttsCustomVoiceId,
                                      }))
                                    }
                                    className="flex-1 min-w-0 text-left cursor-pointer"
                                  >
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span
                                        className={`text-xs font-semibold truncate ${
                                          active ? 'text-blue-700' : 'text-slate-800'
                                        }`}
                                      >
                                        {cv.voice_name}
                                      </span>
                                      {active && (
                                        <span className="text-[10px] text-blue-600 shrink-0">· 使用中</span>
                                      )}
                                    </div>
                                    <div className="text-[10px] font-mono text-slate-500 truncate">
                                      ID: {cv.voice_id}
                                    </div>
                                  </button>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingMmVoiceId(cv.voice_id);
                                        setEditingMmVoiceName(cv.voice_name);
                                      }}
                                      className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-blue-600 cursor-pointer"
                                      title="修改音色名字"
                                      aria-label="修改音色名字"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nextList = (formData.minimaxCustomVoices || []).filter(
                                          item => item.voice_id !== cv.voice_id
                                        );
                                        const nextFormData: ApiConfig = {
                                          ...formData,
                                          minimaxCustomVoices: nextList,
                                        };
                                        setFormData(nextFormData);
                                        onSave(nextFormData);
                                      }}
                                      className="p-1.5 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-500 cursor-pointer"
                                      title="从列表删除"
                                      aria-label="删除自定义音色"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {(() => {
                    const activeId =
                      formData.minimaxCustomVoiceId?.trim() || formData.minimaxVoiceId || 'male-qn-qingse';
                    const matchedCustom = (formData.minimaxCustomVoices || []).find(
                      c => c.voice_id === activeId
                    );
                    const matchedApi = minimaxVoices.find(v => v.voice_id === activeId);
                    const resolvedName = matchedCustom?.voice_name || matchedApi?.voice_name;
                    return (
                      <div className="text-[10px] text-slate-500 pt-0.5">
                        当前实际使用：
                        {resolvedName && resolvedName !== activeId && (
                          <span className="font-semibold text-slate-700 mr-1">{resolvedName}</span>
                        )}
                        <span className="font-mono font-semibold text-blue-700">{activeId}</span>
                      </div>
                    );
                  })()}
                </div>

                {/* 语速、音调与情绪情感 */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-slate-600">语速 (Speed):</span>
                      <span className="font-mono font-bold text-blue-600">{formData.minimaxSpeed ?? 1.0}x</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={2.0}
                      step={0.05}
                      value={formData.minimaxSpeed ?? 1.0}
                      onChange={e => handleChange('minimaxSpeed', parseFloat(e.target.value))}
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-slate-600">音高微调 (Pitch):</span>
                      <span className="font-mono font-bold text-blue-600">{formData.minimaxPitch ?? 0}</span>
                    </div>
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={1}
                      value={formData.minimaxPitch ?? 0}
                      onChange={e => handleChange('minimaxPitch', parseInt(e.target.value, 10))}
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">默认情绪 (Emotion)</label>
                    <select
                      value={formData.minimaxEmotion || 'auto'}
                      onChange={e => handleChange('minimaxEmotion', e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-white/80 bg-white/85 text-xs text-slate-800 outline-none focus:border-blue-500"
                    >
                      {[
                        { id: 'auto', label: '自动识别情绪 (auto)' },
                        { id: 'happy', label: '开心愉悦 (happy)' },
                        { id: 'sad', label: '低落轻柔 (sad)' },
                        { id: 'angry', label: '生气傲娇 (angry)' },
                        { id: 'calm', label: '平静温和 (calm)' },
                        { id: 'fluent', label: '生动流畅 (fluent)' },
                        { id: 'surprised', label: '惊喜雀跃 (surprised)' },
                        { id: 'neutral', label: '自然中性 (neutral)' },
                      ].map(em => (
                        <option key={em.id} value={em.id}>{em.label}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">唱歌音乐模型</label>
                    <select
                      value={formData.minimaxMusicModel || 'music-1.5'}
                      onChange={e => handleChange('minimaxMusicModel', e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-white/80 bg-white/85 text-xs font-mono text-slate-800 outline-none focus:border-blue-500"
                    >
                      <option value="music-1.5">music-1.5 (高音质人声演唱)</option>
                      <option value="music-01">music-01 (经典流行演唱)</option>
                    </select>
                  </div>
                </div>

                {/* MiniMax 唱歌开关与可编辑生成规则 */}
                <div className="p-3 rounded-2xl bg-white/70 border border-white/85 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                        <Music className="w-3.5 h-3.5 text-rose-500" />
                        <span>允许角色用 MiniMax 语音唱歌</span>
                      </div>
                      <div className="text-[10px] text-slate-500">
                        开启后，AI 可输出 [SING:歌名|曲风]歌词[/SING]，点击聊天卡片直接演唱播放
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={formData.minimaxSingEnabled !== false}
                      onChange={e => handleChange('minimaxSingEnabled', e.target.checked)}
                      className="w-4 h-4 accent-blue-600 cursor-pointer shrink-0"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-semibold text-slate-700">
                        MiniMax 语音与唱歌生成提示词 / 规则（可自由编辑）
                      </label>
                      <button
                        type="button"
                        onClick={() => handleChange('minimaxPromptRule', DEFAULT_MINIMAX_VOICE_RULE)}
                        className="text-[10px] text-blue-600 hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>恢复默认规则</span>
                      </button>
                    </div>
                    <ExpandableTextarea
                      modalTitle="MiniMax 语音与唱歌生成提示词 / 规则"
                      value={formData.minimaxPromptRule ?? DEFAULT_MINIMAX_VOICE_RULE}
                      onChange={e => handleChange('minimaxPromptRule', e.target.value)}
                      rows={5}
                      placeholder="在这里自定义告诉 AI 什么时候发语音、怎么断句、什么场景下用 [SING:歌名|曲风]...[/SING] 给你唱歌..."
                      className="w-full p-2.5 rounded-xl border border-white/85 bg-white/85 text-xs text-slate-800 outline-none focus:border-blue-500 leading-relaxed"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleTestMiniMaxSing}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-all ${
                        isTestingSing
                          ? 'bg-rose-500 text-white'
                          : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                      }`}
                    >
                      {isTestingSing ? <Square className="w-3 h-3 fill-current" /> : <Music className="w-3.5 h-3.5" />}
                      <span>{isTestingSing ? '停止试听唱歌' : '试听 MiniMax 唱歌'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* 自定义音色 ID + 通用自定义 TTS 端点 */}
            {formData.ttsProvider === 'custom' && (
              <div className={cardClass}>
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    自定义语音合成 API 地址 (OpenAI Speech / GPT-SoVITS)
                  </label>
                  <input
                    type="text"
                    value={formData.voiceEndpoint || ''}
                    onChange={e => handleChange('voiceEndpoint', e.target.value)}
                    placeholder="例如: https://api.openai.com/v1/audio/speech"
                    className="w-full px-3 py-2 rounded-xl border border-white/80 bg-white/80 text-xs font-mono text-slate-800 outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    语音 API 钥匙 (选填)
                  </label>
                  <input
                    type="password"
                    value={formData.voiceApiKey || ''}
                    onChange={e => handleChange('voiceApiKey', e.target.value)}
                    placeholder="留空则复用主 API Key"
                    className="w-full px-3 py-2 rounded-xl border border-white/80 bg-white/80 text-xs font-mono text-slate-800 outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            )}

            {/* 自定义音色 ID 输入（EdgeTTS / Custom 通用覆盖）+ 音量调节 + 语音试听卡片 */}
            <div className={cardClass}>
              {(formData.ttsProvider || 'edge') !== 'browser' && formData.ttsProvider !== 'minimax' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      自定义音色 ID (Custom Voice ID · 选填覆盖)
                    </label>
                    {formData.ttsCustomVoiceId?.trim() && (
                      <button
                        type="button"
                        onClick={() => handleChange('ttsCustomVoiceId', '')}
                        className="text-[10px] text-rose-500 hover:underline cursor-pointer"
                      >
                        清空使用上方选择
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={formData.ttsCustomVoiceId || ''}
                    onChange={e => handleChange('ttsCustomVoiceId', e.target.value)}
                    placeholder="填入任意自定义/复刻 Voice ID（填写后优先于上方列表）..."
                    className="w-full px-3 py-2 rounded-xl border border-white/80 bg-white/85 text-xs font-mono text-slate-800 outline-none focus:border-blue-500"
                  />
                </div>
              )}

              {/* 语音音量调节 */}
              <div className={(formData.ttsProvider || 'edge') !== 'browser' && formData.ttsProvider !== 'minimax' ? 'pt-2 border-t border-white/60' : ''}>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="font-semibold text-slate-700">语音音量 (Volume)</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-blue-600 tabular-nums">
                      {Math.round((formData.ttsVolume ?? 1.0) * 100)}%
                    </span>
                    {(formData.ttsVolume ?? 1.0) !== 1.0 && (
                      <button
                        type="button"
                        onClick={() => handleChange('ttsVolume', 1.0)}
                        className="text-[10px] text-blue-600 hover:underline cursor-pointer"
                      >
                        恢复100%
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={formData.ttsVolume ?? 1.0}
                  onChange={e => handleChange('ttsVolume', parseFloat(e.target.value))}
                  className="w-full accent-blue-600 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-slate-400 mt-0.5">
                  <span>0% 静音</span>
                  <span>100% 标准</span>
                  <span>200% 放大</span>
                </div>
              </div>

              {/* 语音试听卡片 */}
              <div className="pt-2 border-t border-white/60 space-y-2">
                <label className="text-[11px] font-semibold text-slate-700 block">音色试听测试</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={ttsSampleText}
                      onChange={e => setTtsSampleText(e.target.value)}
                      placeholder="输入试听文本..."
                      className="flex-1 px-3 py-1.5 rounded-xl border border-white/80 bg-white/85 text-xs text-slate-800 outline-none focus:border-blue-500"
                    />
                    <button
                      type="button"
                      onClick={handleTestTts}
                      className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0 shadow-sm"
                    >
                      {isTestingTts ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      <span>{isTestingTts ? '停止' : '试听'}</span>
                    </button>
                  </div>
                  {ttsStatusMsg && (
                    <div className="text-[11px] text-slate-600 bg-white/70 px-3 py-1.5 rounded-xl border border-white/80">
                      {ttsStatusMsg}
                    </div>
                  )}
                </div>
              </div>

            {/* 唱歌音乐 API（预留自定义接口 · 可拉取模型） */}
            <div className={cardClass}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Music className="w-4 h-4 text-rose-500" />
                  <h3 className="text-xs font-bold text-slate-800">唱歌音乐 API</h3>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'minimax' as const, title: 'MiniMax 音乐' },
                  { id: 'custom' as const, title: '自定义音乐 API' },
                ].map(item => {
                  const active = (formData.musicProvider || 'minimax') === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleChange('musicProvider', item.id)}
                      className={`py-2 px-3 rounded-xl border text-xs font-semibold cursor-pointer transition-all ${
                        active
                          ? 'bg-rose-50 border-rose-400 text-rose-700 shadow-sm'
                          : 'bg-white/60 border-white/80 text-slate-700 hover:bg-white/85'
                      }`}
                    >
                      {item.title}
                    </button>
                  );
                })}
              </div>

              {(formData.musicProvider || 'minimax') === 'custom' && (
                <div className="space-y-2.5 pt-1">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                      音乐 API 地址 (Endpoint)
                    </label>
                    <input
                      type="text"
                      value={formData.musicApiEndpoint || ''}
                      onChange={e => handleChange('musicApiEndpoint', e.target.value)}
                      placeholder="https://example.com/v1/music_generation"
                      className="w-full px-3 py-2 rounded-xl border border-white/80 bg-white/85 text-xs font-mono text-slate-800 outline-none focus:border-rose-400"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                      API Key
                    </label>
                    <input
                      type="password"
                      value={formData.musicApiKey || ''}
                      onChange={e => handleChange('musicApiKey', e.target.value)}
                      placeholder="填写音乐 API Key"
                      className="w-full px-3 py-2 rounded-xl border border-white/80 bg-white/85 text-xs font-mono text-slate-800 outline-none focus:border-rose-400"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-semibold text-slate-700">
                        唱歌模型 (Model)
                      </label>
                      <button
                        type="button"
                        disabled={fetchingMusicModels || !(formData.musicApiEndpoint || '').trim()}
                        onClick={async () => {
                          setFetchingMusicModels(true);
                          setMusicModelsError(null);
                          try {
                            const res = await fetchCustomMusicModels(formData);
                            if (res.success && res.models.length > 0) {
                              setFetchedMusicModels(res.models);
                              handleChange('musicCustomModels', res.models.map(m => m.id));
                              if (!(formData.musicApiModel || '').trim()) {
                                const firstPreferred = res.models.find(m => m.isMusicLikely) || res.models[0];
                                if (firstPreferred) handleChange('musicApiModel', firstPreferred.id);
                              }
                            } else {
                              setFetchedMusicModels([]);
                              setMusicModelsError(res.error || '未拉取到可用模型');
                            }
                          } catch (err) {
                            setMusicModelsError(err instanceof Error ? err.message : '拉取音乐模型失败');
                          } finally {
                            setFetchingMusicModels(false);
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-rose-500 hover:bg-rose-600 disabled:opacity-45 text-white text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        {fetchingMusicModels ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3 h-3" />
                        )}
                        <span>拉取模型列表</span>
                      </button>
                    </div>

                    {fetchedMusicModels.length > 0 && (
                      <select
                        value={formData.musicApiModel || ''}
                        onChange={e => handleChange('musicApiModel', e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-rose-200 bg-rose-50/40 text-xs font-mono text-slate-800 outline-none focus:border-rose-400"
                      >
                        <option value="">-- 选择模型 --</option>
                        {fetchedMusicModels.map(m => (
                          <option key={m.id} value={m.id}>
                            {m.isMusicLikely ? `[音乐] ${m.id}` : m.id}
                          </option>
                        ))}
                      </select>
                    )}

                    <input
                      type="text"
                      value={formData.musicApiModel || ''}
                      onChange={e => handleChange('musicApiModel', e.target.value)}
                      placeholder="手动输入或从上方列表选择"
                      className="w-full px-3 py-2 rounded-xl border border-white/80 bg-white/85 text-xs font-mono text-slate-800 outline-none focus:border-rose-400"
                    />

                    {musicModelsError && (
                      <div className="text-[10.5px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                        {musicModelsError}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      disabled={!(formData.musicApiEndpoint || '').trim()}
                      onClick={async () => {
                        if (isTestingSing) {
                          sounds.stopSpeaking();
                          setIsTestingSing(false);
                          return;
                        }
                        setIsTestingSing(true);
                        setMusicTestMsg('正在调用自定义音乐 API...');
                        await sounds.singWithMiniMax({
                          lyrics: '晚风轻轻吹过窗台，月光落进你的眼睛里。',
                          stylePrompt: '温柔治愈清唱',
                          apiConfig: { ...formData, musicProvider: 'custom' },
                          onEnd: () => {
                            setIsTestingSing(false);
                            setMusicTestMsg(null);
                          },
                          onError: err => {
                            setIsTestingSing(false);
                            setMusicTestMsg(err);
                          },
                        });
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45 transition-all ${
                        isTestingSing
                          ? 'bg-rose-500 text-white'
                          : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                      }`}
                    >
                      {isTestingSing ? <Square className="w-3 h-3 fill-current" /> : <Music className="w-3.5 h-3.5" />}
                      <span>{isTestingSing ? '停止试唱' : '试唱测试'}</span>
                    </button>
                  </div>
                  {musicTestMsg && (
                    <div className="text-[11px] text-slate-600 bg-white/70 px-3 py-1.5 rounded-xl border border-white/80">
                      {musicTestMsg}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 语音识别 API (STT · 语音转文字) */}
            <div className={cardClass}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Mic className="w-4 h-4 text-emerald-600" />
                  <h3 className="text-xs font-bold text-slate-800">语音识别 API (Speech-to-Text)</h3>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {[
                  {
                    id: 'browser' as SttProviderType,
                    title: '浏览器原生 + 备用API',
                    desc: '优先本地识别，失败时自动走下方STT接口',
                    endpoint: formData.sttEndpoint || '',
                    model: formData.sttModel || 'whisper-1',
                  },
                  {
                    id: 'openai' as SttProviderType,
                    title: 'OpenAI Whisper',
                    desc: '标准 Whisper-1 精准语音识别',
                    endpoint: 'https://api.openai.com/v1/audio/transcriptions',
                    model: 'whisper-1',
                  },
                  {
                    id: 'groq' as SttProviderType,
                    title: 'Groq Whisper',
                    desc: '超高速免费额度 Whisper-Large-V3',
                    endpoint: 'https://api.groq.com/openai/v1/audio/transcriptions',
                    model: 'whisper-large-v3-turbo',
                  },
                  {
                    id: 'siliconflow' as SttProviderType,
                    title: '硅基流动 SenseVoice',
                    desc: '中文识别极强 · SenseVoiceSmall',
                    endpoint: 'https://api.siliconflow.cn/v1/audio/transcriptions',
                    model: 'FunAudioLLM/SenseVoiceSmall',
                  },
                  {
                    id: 'custom' as SttProviderType,
                    title: '自定义 STT 接口',
                    desc: '任意兼容 OpenAI Audio Transcriptions 的中转',
                    endpoint: formData.sttEndpoint || '',
                    model: formData.sttModel || 'whisper-1',
                  },
                ].map(preset => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      setFormData(prev => ({
                        ...prev,
                        sttProvider: preset.id,
                        sttEndpoint: preset.id === 'browser' || preset.id === 'custom' ? prev.sttEndpoint || '' : preset.endpoint,
                        sttModel: preset.id === 'browser' || preset.id === 'custom' ? prev.sttModel || 'whisper-1' : preset.model,
                      }))
                    }
                    className={`p-2.5 rounded-2xl border text-left transition-all cursor-pointer ${
                      (formData.sttProvider || 'browser') === preset.id
                        ? 'border-indigo-400 bg-white/75 ring-2 ring-indigo-500/20'
                        : 'border-white/80 bg-white/55 hover:bg-white/80'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-800">{preset.title}</div>
                    <div className="text-[10px] text-slate-500 mt-0.5 leading-tight">{preset.desc}</div>
                  </button>
                ))}
              </div>

              <div className="space-y-2.5 pt-1">
                <div>
                  <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                    语音识别 API 地址 (Transcriptions Endpoint)
                  </label>
                  <input
                    type="text"
                    value={formData.sttEndpoint || ''}
                    onChange={e => handleChange('sttEndpoint', e.target.value)}
                    placeholder="例如: https://api.siliconflow.cn/v1/audio/transcriptions"
                    className="w-full px-3 py-2 rounded-xl border border-white/80 bg-white/85 text-xs font-mono text-slate-800 outline-none focus:border-emerald-500"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-semibold text-slate-700">
                      识别模型 (Model，可留空或从接口拉取)
                    </label>
                    <button
                      type="button"
                      disabled={fetchingSttModels || !(formData.sttEndpoint || '').trim()}
                      onClick={async () => {
                        setFetchingSttModels(true);
                        setSttModelsError(null);
                        try {
                          const res = await fetchSttModels(formData);
                          if (res.success && res.models.length > 0) {
                            setFetchedSttModels(res.models);
                            if (!(formData.sttModel || '').trim()) {
                              const firstPreferred = res.models.find(m => m.isAsrLikely) || res.models[0];
                              if (firstPreferred) handleChange('sttModel', firstPreferred.id);
                            }
                          } else {
                            setFetchedSttModels([]);
                            setSttModelsError(res.error || '未拉取到可用模型，请手动填写或留空');
                          }
                        } catch (err) {
                          setSttModelsError(err instanceof Error ? err.message : '拉取 STT 模型失败');
                        } finally {
                          setFetchingSttModels(false);
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      {fetchingSttModels ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3 h-3" />
                      )}
                      <span>拉取模型列表</span>
                    </button>
                  </div>
                  {fetchedSttModels.length > 0 && (
                    <select
                      value={formData.sttModel || ''}
                      onChange={e => handleChange('sttModel', e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50/50 text-xs font-mono text-slate-800 outline-none focus:border-emerald-500"
                    >
                      <option value="">-- 留空（由接口默认处理） --</option>
                      {fetchedSttModels.map(m => (
                        <option key={m.id} value={m.id}>
                          {m.isAsrLikely ? `[推荐识别] ${m.id}` : m.id}
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    type="text"
                    value={formData.sttModel || ''}
                    onChange={e => handleChange('sttModel', e.target.value)}
                    placeholder="可留空，或填 whisper-1 / FunAudioLLM/SenseVoiceSmall"
                    className="w-full px-3 py-2 rounded-xl border border-white/80 bg-white/85 text-xs font-mono text-slate-800 outline-none focus:border-emerald-500"
                  />
                  {sttModelsError && (
                    <div className="text-[10.5px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                      {sttModelsError}
                    </div>
                  )}
                  {fetchedSttModels.length > 0 && !sttModelsError && (
                    <div className="text-[10px] text-emerald-700">
                      已拉取 {fetchedSttModels.length} 个模型，语音识别模型已优先排在前面。
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">识别语言 (Language)</label>
                    <select
                      value={formData.sttLanguage || 'zh'}
                      onChange={e => handleChange('sttLanguage', e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-white/80 bg-white/85 text-xs text-slate-800 outline-none focus:border-emerald-500"
                    >
                      <option value="zh">中文 (zh)</option>
                      <option value="auto">自动检测 (留空)</option>
                      <option value="en">英语 (en)</option>
                      <option value="ja">日语 (ja)</option>
                      <option value="ko">韩语 (ko)</option>
                      <option value="yue">粤语 (yue)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">STT API Key (选填)</label>
                    <input
                      type="password"
                      value={formData.sttApiKey || ''}
                      onChange={e => handleChange('sttApiKey', e.target.value)}
                      placeholder="留空则复用主 API Key"
                      className="w-full px-3 py-2 rounded-xl border border-white/80 bg-white/85 text-xs font-mono text-slate-800 outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'vision' && (() => {
          const isNaiMode = isNaiConfigured({
            imageProvider: formData.imageProvider,
            imageEndpoint: formData.imageEndpoint,
            imageModel: formData.imageModel,
          });
          const activeModelTrimmed = (formData.imageModel || '').trim();
          const matchedFetchedModel = fetchedImageModels.find(m => m.id === activeModelTrimmed);
          const hasRemoteSchema = Boolean(matchedFetchedModel?.params && matchedFetchedModel.params.length > 0);
          const dynamicParamSpecs = resolveDynamicImageParamSpecs({
            provider: formData.imageProvider,
            endpoint: formData.imageEndpoint,
            model: activeModelTrimmed,
            remoteSchema: matchedFetchedModel?.params,
          });
          const specKeySet = new Set(dynamicParamSpecs.map(s => s.key));
          const customParamsObj = formData.imageCustomParams || {};

          const setImageParamValue = (key: string, value: string | number | boolean | undefined) => {
            setFormData(prev => {
              const nextCustom = { ...(prev.imageCustomParams || {}) };
              if (
                value === undefined ||
                value === '' ||
                (typeof value === 'number' && !Number.isFinite(value))
              ) {
                delete nextCustom[key];
              } else {
                nextCustom[key] = value;
              }
              const patch: Partial<ApiConfig> = { imageCustomParams: nextCustom };
              // Sync legacy optional fields cleanly when cleared/updated so no stale NAI defaults leak
              if (key === 'sampler') patch.imageSampler = typeof value === 'string' ? value : '';
              if (key === 'noise_schedule') patch.imageNoiseSchedule = typeof value === 'string' ? value : '';
              if (key === 'steps') patch.imageSteps = typeof value === 'number' ? value : undefined;
              if (key === 'scale') patch.imageScale = typeof value === 'number' ? value : undefined;
              if (key === 'cfg_rescale') patch.imageCfgRescale = typeof value === 'number' ? value : undefined;
              if (key === 'seed') patch.imageSeed = typeof value === 'number' ? value : undefined;
              if (key === 'negative_prompt') patch.imageNegativePrompt = typeof value === 'string' ? value : '';
              return { ...prev, ...patch };
            });
          };

          const getImageParamValue = (key: string): string | number | boolean | undefined => {
            if (customParamsObj[key] !== undefined) return customParamsObj[key];
            if (key === 'sampler') return formData.imageSampler || undefined;
            if (key === 'noise_schedule') return formData.imageNoiseSchedule || undefined;
            if (key === 'steps') return formData.imageSteps;
            if (key === 'scale') return formData.imageScale;
            if (key === 'cfg_rescale') return formData.imageCfgRescale;
            if (key === 'seed') return formData.imageSeed;
            if (key === 'negative_prompt') return formData.imageNegativePrompt || undefined;
            return undefined;
          };

          const extraCustomEntries = Object.entries(customParamsObj).filter(([k]) => !specKeySet.has(k));

          const handleFetchImageModels = async () => {
            setFetchingImageModels(true);
            setImageModelsError(null);
            const res = await fetchImageModels(formData);
            setFetchingImageModels(false);
            if (res.success && res.models.length > 0) {
              setFetchedImageModels(res.models);
            } else {
              setFetchedImageModels([]);
              setImageModelsError(res.error || '未拉取到模型列表，可留空或手动填写');
            }
          };

          const handleAddCustomParam = () => {
            const key = newCustomParamKey.trim();
            if (!key) return;
            let parsedVal: string | number | boolean = newCustomParamValue.trim();
            if (newCustomParamType === 'number') {
              const num = Number(newCustomParamValue);
              if (!Number.isFinite(num)) return;
              parsedVal = num;
            } else if (newCustomParamType === 'boolean') {
              parsedVal = newCustomParamValue === 'true' || newCustomParamValue === '1';
            } else if (!parsedVal) {
              return;
            }
            setImageParamValue(key, parsedVal);
            setNewCustomParamKey('');
            setNewCustomParamValue(newCustomParamType === 'boolean' ? 'true' : '');
          };

          return (
          <div className="space-y-4">
            <div className={cardClass}>
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-800">画图 / 生图 API 预设 (Image Generation)</h3>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {[
                  {
                    id: 'pollinations' as ImageGenProviderType,
                    title: 'Pollinations (免费免Key)',
                    desc: '内置免费直连，模型可拉取列表或留空',
                    endpoint: '',
                  },
                  {
                    id: 'novelai' as ImageGenProviderType,
                    title: 'NovelAI / 兼容反代',
                    desc: '填写反代地址与 Key，模型与参数按需自填',
                    endpoint: '',
                  },
                  {
                    id: 'openai' as ImageGenProviderType,
                    title: 'OpenAI 兼容接口',
                    desc: '支持拉取模型列表，兼容 DALL-E / GPT-Image',
                    endpoint: 'https://api.openai.com/v1/images/generations',
                  },
                  {
                    id: 'siliconflow' as ImageGenProviderType,
                    title: '硅基流动 Images',
                    desc: '国内直连，可拉取模型并按模型加载参数',
                    endpoint: 'https://api.siliconflow.cn/v1/images/generations',
                  },
                  {
                    id: 'custom' as ImageGenProviderType,
                    title: '自定义画图接口',
                    desc: '可留空模型名，按接口返回或自填参数透传',
                    endpoint: formData.imageEndpoint || '',
                    spanFull: true,
                  },
                ].map(preset => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setFetchedImageModels([]);
                      setImageModelsError(null);
                      setFormData(prev => ({
                        ...prev,
                        imageProvider: preset.id,
                        imageEndpoint:
                          preset.id === 'custom'
                            ? prev.imageEndpoint || ''
                            : preset.id === 'novelai'
                              ? prev.imageEndpoint && !/openai\.com|siliconflow\.cn|pollinations\.ai/i.test(prev.imageEndpoint)
                                ? prev.imageEndpoint
                                : ''
                              : preset.endpoint,
                        // Do not force hardcoded model names or NAI parameters when switching providers
                        imageModel: preset.id === 'custom' ? prev.imageModel || '' : '',
                      }));
                    }}
                    className={`p-2.5 rounded-2xl border text-left transition-all cursor-pointer ${
                      'spanFull' in preset && preset.spanFull ? 'col-span-2' : ''
                    } ${
                      (formData.imageProvider || 'pollinations') === preset.id
                        ? 'border-blue-500 bg-blue-50/80 ring-2 ring-blue-500/20'
                        : 'border-white/80 bg-white/55 hover:bg-white/80'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-800">{preset.title}</div>
                    <div className="text-[10px] text-slate-500 mt-0.5 leading-tight">{preset.desc}</div>
                  </button>
                ))}
              </div>

              {(formData.imageProvider || 'pollinations') !== 'pollinations' && (
                <>
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="text-xs font-semibold text-slate-700">
                        {isNaiMode ? '接口地址 (Base URL)' : '画图接口地址 (Image Endpoint)'}
                      </label>
                      {isNaiMode && (
                        <button
                          type="button"
                          onClick={() => handleChange('imageEndpoint', 'https://image.novelai.net')}
                          className="px-2 py-0.5 rounded-lg bg-white/80 hover:bg-white border border-white/80 text-slate-600 text-[10px] font-medium cursor-pointer"
                        >
                          填入官方地址
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={formData.imageEndpoint || ''}
                      onChange={e => handleChange('imageEndpoint', e.target.value)}
                      placeholder={
                        isNaiMode
                          ? '填写反代地址或 https://image.novelai.net'
                          : 'https://api.openai.com/v1/images/generations'
                      }
                      className="w-full px-3 py-2 rounded-xl border border-white/80 bg-white/80 text-xs font-mono text-slate-800 outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1">
                      画图 API 钥匙 (API Key · 选填)
                    </label>
                    <input
                      type="password"
                      value={formData.imageApiKey || ''}
                      onChange={e => handleChange('imageApiKey', e.target.value)}
                      placeholder="留空则复用主 API Key"
                      className="w-full px-3 py-2 rounded-xl border border-white/80 bg-white/80 text-xs font-mono text-slate-800 outline-none focus:border-blue-500"
                    />
                  </div>
                </>
              )}

              {/* 模型选择：可从接口拉取、手动填写，或直接留空 */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold text-slate-700">
                    画图模型 (Model · 可留空)
                  </label>
                  <div className="flex items-center gap-1.5">
                    {activeModelTrimmed && (
                      <button
                        type="button"
                        onClick={() => handleChange('imageModel', '')}
                        className="px-2 py-0.5 rounded-lg bg-white/80 hover:bg-white border border-white/80 text-[10px] text-slate-500 cursor-pointer"
                      >
                        留空
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={fetchingImageModels}
                      onClick={handleFetchImageModels}
                      className="px-2.5 py-1 rounded-lg bg-blue-50/90 hover:bg-blue-100 border border-blue-200/80 text-blue-700 text-[10px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      {fetchingImageModels ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3 h-3" />
                      )}
                      <span>{fetchingImageModels ? '拉取中...' : '拉取模型列表'}</span>
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={formData.imageModel || ''}
                  onChange={e => handleChange('imageModel', e.target.value)}
                  placeholder="留空由接口默认，或拉取/自填模型名"
                  className="w-full px-3 py-2 rounded-xl border border-white/80 bg-white/80 text-xs font-mono text-slate-800 outline-none focus:border-blue-500"
                />

                {imageModelsError && (
                  <div className="text-[10px] text-amber-700 bg-amber-50/85 px-2.5 py-1.5 rounded-lg border border-amber-200/70">
                    {imageModelsError}
                  </div>
                )}

                {fetchedImageModels.length > 0 && (
                  <div className="space-y-1.5">
                    <select
                      value={activeModelTrimmed}
                      onChange={e => handleChange('imageModel', e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-white/80 bg-white/85 text-xs font-mono text-slate-800 outline-none focus:border-blue-500"
                    >
                      <option value="">（留空 · 由接口默认）</option>
                      {fetchedImageModels.map(m => (
                        <option key={m.id} value={m.id}>
                          {m.label && m.label !== m.id ? `${m.label} (${m.id})` : m.id}
                          {m.params && m.params.length > 0 ? ' [含参数Schema]' : ''}
                        </option>
                      ))}
                    </select>
                    <div className="text-[10px] text-slate-500">
                      已拉取 {fetchedImageModels.length} 个模型，切换模型后下方参数会自动更新。
                    </div>
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-[11px] font-semibold text-slate-700">
                    生成尺寸 (Size · 可留空或自填)
                  </label>
                  {formData.imageSize?.trim() && (
                    <button
                      type="button"
                      onClick={() => handleChange('imageSize', '')}
                      className="px-2 py-0.5 rounded-lg bg-white/80 hover:bg-white border border-white/80 text-[10px] text-slate-500 cursor-pointer"
                    >
                      留空
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  list="weimian-common-image-sizes"
                  value={formData.imageSize || ''}
                  onChange={e => handleChange('imageSize', e.target.value)}
                  placeholder="留空由接口默认，或自填如 1024x1024 / 832x1216"
                  className="w-full px-3 py-2 rounded-xl border border-white/80 bg-white/85 text-xs font-mono text-slate-800 outline-none focus:border-blue-500"
                />
                <datalist id="weimian-common-image-sizes">
                  {COMMON_IMAGE_SIZES.map(sz => (
                    <option key={sz} value={sz} />
                  ))}
                </datalist>
              </div>

              {/* 动态模型参数区：按所选模型 Schema 或模型家族动态渲染，留空即不发送，也可自由增删自定义参数 */}
              <div className="p-3 rounded-2xl bg-white/55 border border-white/80 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-800">模型参数（动态加载 · 可自填）</div>
                    <div className="text-[10px] text-slate-500 mt-0.5">
                      {hasRemoteSchema
                        ? `已按接口返回的「${activeModelTrimmed}」参数 Schema 动态生成`
                        : activeModelTrimmed
                          ? `已按「${activeModelTrimmed}」匹配常用参数；留空项不会强制发送`
                          : '当前模型留空，仅显示通用可选参数；你也可在下方自由添加参数'}
                    </div>
                  </div>
                  {Object.keys(customParamsObj).length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setFormData(prev => ({
                          ...prev,
                          imageCustomParams: {},
                          imageSampler: '',
                          imageNoiseSchedule: '',
                          imageSteps: undefined,
                          imageScale: undefined,
                          imageCfgRescale: undefined,
                          imageSeed: undefined,
                          imageNegativePrompt: '',
                        }))
                      }
                      className="px-2 py-0.5 rounded-lg bg-white/80 hover:bg-white border border-white/80 text-[10px] text-slate-500 shrink-0 cursor-pointer"
                    >
                      清空参数
                    </button>
                  )}
                </div>

                {dynamicParamSpecs.length > 0 && (
                  <div className="grid grid-cols-2 gap-2.5">
                    {dynamicParamSpecs.map(spec => {
                      const val = getImageParamValue(spec.key);
                      const isWide = spec.key === 'negative_prompt' || spec.type === 'string' && dynamicParamSpecs.length <= 2;
                      return (
                        <div key={spec.key} className={isWide ? 'col-span-2' : ''}>
                          <label className="text-[11px] font-semibold text-slate-700 block mb-1 truncate" title={spec.label}>
                            {spec.label}
                          </label>
                          {spec.type === 'select' && spec.options ? (
                            <select
                              value={val !== undefined ? String(val) : ''}
                              onChange={e => setImageParamValue(spec.key, e.target.value || undefined)}
                              className="w-full px-2.5 py-1.5 rounded-xl border border-white/80 bg-white/85 text-[11px] font-mono text-slate-800 outline-none focus:border-blue-500"
                            >
                              <option value="">（留空 · 接口默认）</option>
                              {spec.options.map(opt => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          ) : spec.type === 'boolean' ? (
                            <label className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-white/80 bg-white/80 text-[11px] text-slate-700 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={Boolean(val)}
                                onChange={e => setImageParamValue(spec.key, e.target.checked)}
                                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                              />
                              <span>{Boolean(val) ? '启用 (true)' : '关闭 (false)'}</span>
                            </label>
                          ) : spec.type === 'number' ? (
                            <input
                              type="number"
                              min={spec.min}
                              max={spec.max}
                              step={spec.step ?? 'any'}
                              value={val !== undefined ? String(val) : ''}
                              onChange={e => {
                                const raw = e.target.value.trim();
                                setImageParamValue(spec.key, raw === '' ? undefined : Number(raw));
                              }}
                              placeholder={spec.placeholder || '留空由接口默认'}
                              className="w-full px-2.5 py-1.5 rounded-xl border border-white/80 bg-white/85 text-xs font-mono text-slate-800 outline-none focus:border-blue-500"
                            />
                          ) : (
                            <input
                              type="text"
                              value={val !== undefined ? String(val) : ''}
                              onChange={e => setImageParamValue(spec.key, e.target.value)}
                              placeholder={spec.placeholder || '留空由接口默认'}
                              className="w-full px-2.5 py-1.5 rounded-xl border border-white/80 bg-white/85 text-xs font-mono text-slate-800 outline-none focus:border-blue-500"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {isNaiMode && (
                  <div className="pt-2 border-t border-white/70 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-700">提示词拼接（选填）</span>
                      <label className="flex items-center gap-1.5 text-[10px] font-medium text-slate-700 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={formData.imageNaturalLanguage ?? naiSupportsNaturalLanguage(activeModelTrimmed)}
                          onChange={e => handleChange('imageNaturalLanguage', e.target.checked)}
                          className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        <span>生成英文自然语言</span>
                      </label>
                    </div>
                    <input
                      type="text"
                      value={formData.imageArtistPrompt || ''}
                      onChange={e => handleChange('imageArtistPrompt', e.target.value)}
                      placeholder="前置风格 / 画师串（选填，留空不拼）"
                      className="w-full px-2.5 py-1.5 rounded-xl border border-white/80 bg-white/85 text-[11px] font-mono text-slate-800 outline-none focus:border-blue-500"
                    />
                    <input
                      type="text"
                      value={formData.imageQualityTags || ''}
                      onChange={e => handleChange('imageQualityTags', e.target.value)}
                      placeholder="正面质量词（选填，留空不拼）"
                      className="w-full px-2.5 py-1.5 rounded-xl border border-white/80 bg-white/85 text-[11px] font-mono text-slate-800 outline-none focus:border-blue-500"
                    />
                  </div>
                )}

                {/* 自定义键值对参数编辑器 */}
                <div className="pt-2 border-t border-white/70 space-y-2">
                  <div className="text-[11px] font-semibold text-slate-700">自定义参数（键值透传 · 可自己填写）</div>
                  {extraCustomEntries.length > 0 && (
                    <div className="space-y-1.5">
                      {extraCustomEntries.map(([k, v]) => (
                        <div key={k} className="flex items-center gap-1.5 text-[11px]">
                          <span className="px-2 py-1 rounded-lg bg-slate-100 border border-slate-200 font-mono text-slate-700 shrink-0 max-w-[120px] truncate" title={k}>
                            {k}
                          </span>
                          {typeof v === 'boolean' ? (
                            <select
                              value={String(v)}
                              onChange={e => setImageParamValue(k, e.target.value === 'true')}
                              className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-white/80 bg-white/85 font-mono text-slate-800 outline-none"
                            >
                              <option value="true">true</option>
                              <option value="false">false</option>
                            </select>
                          ) : (
                            <input
                              type={typeof v === 'number' ? 'number' : 'text'}
                              step="any"
                              value={String(v)}
                              onChange={e => {
                                const raw = e.target.value;
                                setImageParamValue(k, typeof v === 'number' ? (raw.trim() === '' ? undefined : Number(raw)) : raw);
                              }}
                              className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-white/80 bg-white/85 font-mono text-slate-800 outline-none"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => setImageParamValue(k, undefined)}
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                            title="删除参数"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-12 gap-1.5 items-center">
                    <input
                      type="text"
                      value={newCustomParamKey}
                      onChange={e => setNewCustomParamKey(e.target.value)}
                      placeholder="参数名 (如 cfg)"
                      className="col-span-4 px-2 py-1.5 rounded-lg border border-white/80 bg-white/85 text-[11px] font-mono text-slate-800 outline-none focus:border-blue-500"
                    />
                    <select
                      value={newCustomParamType}
                      onChange={e => {
                        const t = e.target.value as 'string' | 'number' | 'boolean';
                        setNewCustomParamType(t);
                        setNewCustomParamValue(t === 'boolean' ? 'true' : '');
                      }}
                      className="col-span-3 px-1.5 py-1.5 rounded-lg border border-white/80 bg-white/85 text-[10px] text-slate-700 outline-none"
                    >
                      <option value="string">文本</option>
                      <option value="number">数字</option>
                      <option value="boolean">布尔</option>
                    </select>
                    {newCustomParamType === 'boolean' ? (
                      <select
                        value={newCustomParamValue || 'true'}
                        onChange={e => setNewCustomParamValue(e.target.value)}
                        className="col-span-3 px-1.5 py-1.5 rounded-lg border border-white/80 bg-white/85 text-[11px] font-mono text-slate-800 outline-none"
                      >
                        <option value="true">true</option>
                        <option value="false">false</option>
                      </select>
                    ) : (
                      <input
                        type={newCustomParamType === 'number' ? 'number' : 'text'}
                        step="any"
                        value={newCustomParamValue}
                        onChange={e => setNewCustomParamValue(e.target.value)}
                        placeholder="参数值"
                        className="col-span-3 px-2 py-1.5 rounded-lg border border-white/80 bg-white/85 text-[11px] font-mono text-slate-800 outline-none focus:border-blue-500"
                      />
                    )}
                    <button
                      type="button"
                      onClick={handleAddCustomParam}
                      className="col-span-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-semibold cursor-pointer"
                    >
                      添加
                    </button>
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-white/60 space-y-2">
                <button
                  type="button"
                  disabled={testingImageGen}
                  onClick={async () => {
                    setTestingImageGen(true);
                    setTestImageResult(null);
                    const testPrompt = isNaiMode
                      ? '1girl, solo, upper body, black hair, brown eyes, gentle smile, looking at viewer, white knit sweater, cozy room, window light, warm sunlight, depth of field'
                      : 'Vertical portrait of a warm smiling companion in cozy soft window light, aesthetic cinematic illustration';
                    const res = await generateImageFromConfig(testPrompt, formData);
                    setTestingImageGen(false);
                    setTestImageResult({ url: res.imageUrl, error: res.error });
                  }}
                  className="w-full py-2.5 rounded-xl border border-indigo-200/80 bg-indigo-50/85 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {testingImageGen ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImageIcon className="w-4 h-4" />}
                  <span>{testingImageGen ? '正在测试画图接口...' : '测试画图效果'}</span>
                </button>

                {testImageResult?.error && (
                  <div className="text-[11px] text-rose-600 bg-rose-50/90 px-3 py-2 rounded-xl border border-rose-200">
                    生成失败: {testImageResult.error}
                  </div>
                )}
                {testImageResult?.url && (
                  <div className="rounded-2xl overflow-hidden border border-white/80 shadow-sm max-w-[180px] mx-auto bg-slate-900">
                    <img src={testImageResult.url} alt="Generated test preview" className="w-full h-48 object-cover" />
                  </div>
                )}
              </div>
            </div>

          </div>
          );
        })()}
      </div>

      {/* 底部保存 */}
      <div
        className="p-4 border-t flex items-center justify-between transition-all"
        style={bars.actionBarStyle}
      >
        <div className="text-xs" style={{ color: bars.actionBarTextColor }}>
          {savedTip && (
            <span className="text-sky-700 font-semibold flex items-center gap-1">
              <CheckCircle2 className="w-4 h-4" /> 已保存
            </span>
          )}
        </div>
        <button
          onClick={handleSave}
          className="px-6 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs shadow-md active:scale-95 transition-all cursor-pointer"
        >
          保存设置
        </button>
      </div>
    </div>
  );
};
