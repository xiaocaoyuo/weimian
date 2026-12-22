import React from 'react';
import { ApiConfig, CharacterCard, KugouAuthState, MusicTrack, ThemeColors, TtsProviderType, WorldBookEntry, WorldBookPosition } from '../types';
import {
  ArrowLeft, X, Save, Upload, Download, CheckCircle2, AlertCircle,
  Trash2, AlertTriangle, Volume2, Play, Square, RefreshCw, Phone, Search, Music, Loader2,
  User, BookmarkPlus, FileJson, Image as ImageIcon, MapPin, Camera
} from 'lucide-react';
import {
  sounds,
  fetchEdgeVoices,
  fetchMinimaxVoices,
  resolveCharacterVoiceConfig,
  resolveTrackStreamUrl,
  EdgeVoiceItem,
  MinimaxVoiceItem,
} from '../utils/audio';
import { compressImageFile } from '../utils/storage';
import { saveExportFile } from '../utils/deviceTransfer';
import { buildSillyTavernV2Payload, exportCharacterCardPngBlob } from '../utils/characterCard';
import { saveRingtoneBlob } from '../utils/ringtoneStore';
import { resolveThemeBars } from '../utils/themeStyle';
import { useBackHandler } from '../utils/backNav';
import { ExpandableTextarea } from './ExpandableTextarea';

interface Props {
  character: CharacterCard;
  apiConfig?: ApiConfig;
  worldBook?: WorldBookEntry[];
  theme?: ThemeColors;
  musicPlaylist?: MusicTrack[];
  kugouAuth?: KugouAuthState;
  isExisting?: boolean;
  onSave: (char: CharacterCard) => void;
  onDelete?: (charId: string) => void;
  onImportWorldBookEntries?: (entries: WorldBookEntry[], charId: string) => void;
  onSaveCustomMinimaxVoice?: (voiceId: string, voiceName: string) => void;
  onClose: () => void;
}

const VOICE_LANG_OPTIONS: {
  id: NonNullable<CharacterCard['voiceLanguage']>;
  label: string;
  sample: string;
  promptPreset: string;
}[] = [
  {
    id: 'auto',
    label: '跟随人设/全部语种',
    sample: '你好呀，今天有没有好好想我？',
    promptPreset: '结合角色人设自由切换表达语种，保持自然流畅的口语交流感。',
  },
  {
    id: 'zh-CN',
    label: '中文普通话',
    sample: '喂，在干嘛呢？我刚有点想听你声音了。',
    promptPreset: '使用自然亲切的现代中文普通话口语回复，句尾可顺手带一点生活感语气词，避免书面腔或翻译腔。',
  },
  {
    id: 'zh-HK',
    label: '粤语 (广东话)',
    sample: '喂，做紧咩呀？今日有冇挂住我？',
    promptPreset: '必须使用地道香港/广府粤语口语（如：咗、啲、咁、咩、唔系、冇、喺度、倾偈、点解），语气自然生活化，不要写成书面普通话。',
  },
  {
    id: 'zh-TW',
    label: '台湾国语',
    sample: '嗨，今天過得還好嗎？我有在想你喔。',
    promptPreset: '使用自然柔和的台湾日常口语与用词习惯（如：喔、啦、耶、蛮、真的假的），用词贴近繁体中文日常对话语境。',
  },
  {
    id: 'en-US',
    label: '英语 (English)',
    sample: 'Hey there, I was just thinking about you. How is your day going?',
    promptPreset: 'Reply strictly in natural, casual spoken English with everyday contractions and affectionate conversational rhythm.',
  },
  {
    id: 'de-DE',
    label: '德语 (Deutsch)',
    sample: 'Hey, ich musste gerade an dich denken. Wie läuft dein Tag bis jetzt?',
    promptPreset: 'Antworte ausschließlich auf natürlichem, umgangssprachlichem Deutsch (du-Form, locker und authentisch wie in einem echten Chat).',
  },
  {
    id: 'ja-JP',
    label: '日语 (日本語)',
    sample: 'もしもし、今何してる？ちょっと声が聞きたくなった。',
    promptPreset: '自然な口語体の日本語で返信してください。タメ口と柔らかい語尾をキャラの性格に合わせて自然に使い分けてください。',
  },
  {
    id: 'ko-KR',
    label: '韩语 (한국어)',
    sample: '여보세요, 지금 뭐 해? 갑자기 네 목소리가 듣고 싶어서.',
    promptPreset: '자연스럽고 다정한 구어체 한국어로 답장해 주세요. 캐릭터 설정에 맞게 반말이나 해요체를 일관되게 유지하세요.',
  },
  {
    id: 'fr-FR',
    label: '法语 (Français)',
    sample: 'Coucou, je pensais justement à toi. Tu passes une bonne journée ?',
    promptPreset: 'Réponds uniquement en français naturel et familier (tutoiement, ton vivant et spontané comme par message).',
  },
  {
    id: 'es-ES',
    label: '西班牙语 (Español)',
    sample: 'Hola, justo estaba pensando en ti. ¿Cómo va tu día?',
    promptPreset: 'Responde únicamente en español natural y cercano, usando expresiones cotidianas y un tono espontáneo de chat.',
  },
  {
    id: 'ru-RU',
    label: '俄语 (Русский)',
    sample: 'Привет, как раз думал о тебе. Как проходит твой день?',
    promptPreset: 'Отвечай только на живом разговорном русском языке на «ты», с естественной интонацией и без книжных штампов.',
  },
];

function mergeLegacyPersona(char: CharacterCard): CharacterCard {
  const desc = (char.description || '').trim();
  const pers = (char.personality || '').trim();
  let combined = pers;
  if (desc && !pers.includes(desc)) {
    combined = pers ? `${desc}\n\n${pers}` : desc;
  }
  return {
    ...char,
    id: char.id || 'char_' + Date.now(),
    personality: combined,
    description: '',
  };
}

export const CharacterCardView: React.FC<Props> = ({
  character,
  apiConfig,
  worldBook = [],
  theme,
  musicPlaylist = [],
  kugouAuth,
  isExisting = true,
  onSave,
  onDelete,
  onImportWorldBookEntries,
  onSaveCustomMinimaxVoice,
  onClose,
}) => {
  const bars = resolveThemeBars(theme);
  const [formData, setFormData] = React.useState<CharacterCard>(() => mergeLegacyPersona(character));
  const [activeTab, setActiveTab] = React.useState<'basic' | 'voice'>('basic');
  const [savedTip, setSavedTip] = React.useState(false);
  const [wbSyncTip, setWbSyncTip] = React.useState<string | null>(null);
  const [exportFeedback, setExportFeedback] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [exportModalOpen, setExportModalOpen] = React.useState(false);
  const [exportingFormat, setExportingFormat] = React.useState<'json' | 'png' | null>(null);
  const [importModalOpen, setImportModalOpen] = React.useState(false);
  const [importText, setImportText] = React.useState('');
  const [importError, setImportError] = React.useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = React.useState(false);

  useBackHandler(exportModalOpen, () => setExportModalOpen(false), 100);
  useBackHandler(importModalOpen, () => setImportModalOpen(false), 100);
  useBackHandler(confirmDeleteOpen, () => setConfirmDeleteOpen(false), 100);
  const [edgeVoices, setEdgeVoices] = React.useState<EdgeVoiceItem[]>([]);
  const [minimaxVoices, setMinimaxVoices] = React.useState<MinimaxVoiceItem[]>([]);
  const [loadingVoices, setLoadingVoices] = React.useState(false);
  const [isTestingVoice, setIsTestingVoice] = React.useState(false);
  const [isPreviewingRingtone, setIsPreviewingRingtone] = React.useState(false);
  const [voiceTestMsg, setVoiceTestMsg] = React.useState<string | null>(null);
  const [ringSearchQuery, setRingSearchQuery] = React.useState('');
  const [ringSearchResults, setRingSearchResults] = React.useState<MusicTrack[]>([]);
  const [ringSearching, setRingSearching] = React.useState(false);
  const [ringTip, setRingTip] = React.useState<string | null>(null);
  const [charCustomMmName, setCharCustomMmName] = React.useState('');
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const ringAudioInputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    setFormData(mergeLegacyPersona(character));
  }, [character]);

  React.useEffect(() => {
    return () => {
      sounds.stopRingtone();
    };
  }, []);

  const effectiveProvider: TtsProviderType = formData.ttsProvider || apiConfig?.ttsProvider || 'edge';

  const handleLoadVoicesForChar = React.useCallback(async (provider: TtsProviderType) => {
    setLoadingVoices(true);
    setVoiceTestMsg(null);
    try {
      if (provider === 'minimax') {
        const res = await fetchMinimaxVoices(
          apiConfig?.minimaxApiKey || '',
          apiConfig?.minimaxGroupId || '',
          apiConfig?.minimaxEndpoint || ''
        );
        setMinimaxVoices(res.voices);
        if (res.warning) setVoiceTestMsg(res.warning);
      } else {
        const res = await fetchEdgeVoices();
        setEdgeVoices(res.voices);
        if (res.warning) setVoiceTestMsg(res.warning);
      }
    } catch {
      setVoiceTestMsg('音色加载失败，请检查网络连接');
    } finally {
      setLoadingVoices(false);
    }
  }, [apiConfig?.minimaxApiKey, apiConfig?.minimaxGroupId, apiConfig?.minimaxEndpoint]);

  React.useEffect(() => {
    if (activeTab !== 'voice') return;
    if (effectiveProvider === 'minimax' && minimaxVoices.length === 0) {
      handleLoadVoicesForChar('minimax');
    } else if (effectiveProvider !== 'minimax' && edgeVoices.length === 0) {
      handleLoadVoicesForChar('edge');
    }
  }, [activeTab, effectiveProvider, edgeVoices.length, minimaxVoices.length, handleLoadVoicesForChar]);

  const filteredEdgeVoices = React.useMemo(() => {
    const lang = formData.voiceLanguage || 'auto';
    if (lang === 'auto') return edgeVoices;
    const exactPrefix = lang.toLowerCase();
    const shortPrefix = exactPrefix.split('-')[0];
    const exact = edgeVoices.filter(v => v.Locale.toLowerCase().startsWith(exactPrefix));
    if (exact.length > 0) return exact;
    const broad = edgeVoices.filter(v => v.Locale.toLowerCase().startsWith(shortPrefix));
    return broad.length > 0 ? broad : edgeVoices;
  }, [edgeVoices, formData.voiceLanguage]);

  const handleTestCharacterVoice = async () => {
    if (isTestingVoice) {
      sounds.stopSpeaking();
      setIsTestingVoice(false);
      return;
    }
    const langObj = VOICE_LANG_OPTIONS.find(l => l.id === (formData.voiceLanguage || 'zh-CN')) || VOICE_LANG_OPTIONS[1];
    const resolvedConfig = resolveCharacterVoiceConfig(
      apiConfig || {
        mode: 'local',
        chatEndpoint: '',
        modelName: '',
        apiKey: '',
        temperature: 0.75,
        contextWindowSize: 10,
        maxMemoryCount: 30,
        enableAutoSummarize: false,
        enableProactiveMessage: false,
        proactiveIntervalMinutes: 15,
      },
      formData
    );
    setIsTestingVoice(true);
    setVoiceTestMsg('正在合成试听音频...');
    await sounds.speakText(
      langObj.sample,
      resolvedConfig,
      () => setIsTestingVoice(false),
      err => {
        setVoiceTestMsg(err);
        setIsTestingVoice(false);
      },
      info => {
        setVoiceTestMsg(`当前试听：${info.voice}（${info.engine}）`);
      }
    );
  };

  const handleChange = (field: keyof CharacterCard, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleSave = () => {
    const toSave: CharacterCard = {
      ...formData,
      description: '',
      id: formData.id || 'char_' + Date.now(),
      avatarText: formData.avatarText || formData.name?.[0] || 'TA',
    };
    onSave(toSave);
    setSavedTip(true);
    setTimeout(() => setSavedTip(false), 2000);
  };

  const currentCharWorldBookEntries = React.useMemo(
    () => (worldBook || []).filter(w => w.characterId === formData.id),
    [worldBook, formData.id]
  );

  // 导出角色卡 JSON (兼容 SillyTavern V2/V3 标准字段与完整角色专属世界书)
  const handleExportJson = async () => {
    setExportingFormat('json');
    try {
      const exportPayload = buildSillyTavernV2Payload(formData, {
        extraWorldBookEntries: currentCharWorldBookEntries,
      });
      const safeName = (formData.name || 'unnamed').replace(/[\\/:*?"<>|\r\n]/g, '_');
      const res = await saveExportFile({
        filename: `character_card_${safeName}.json`,
        content: JSON.stringify(exportPayload, null, 2),
        mimeType: 'application/json',
      });
      setExportFeedback({ ok: res.ok, text: res.detail });
      setExportModalOpen(false);
    } finally {
      setExportingFormat(null);
    }
  };

  // 导出角色卡 PNG (与酒馆 SillyTavern 完全兼容，tEXt chara 块嵌入标准 V2 数据与完整角色专属世界书)
  const handleExportPng = async () => {
    setExportingFormat('png');
    try {
      const pngBlob = await exportCharacterCardPngBlob(formData, currentCharWorldBookEntries);
      const safeName = (formData.name || 'unnamed').replace(/[\\/:*?"<>|\r\n]/g, '_');
      const res = await saveExportFile({
        filename: `character_card_${safeName}.png`,
        blob: pngBlob,
        mimeType: 'image/png',
      });
      setExportFeedback({ ok: res.ok, text: res.detail });
      setExportModalOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '生成 PNG 角色卡失败';
      setExportFeedback({ ok: false, text: msg });
      setExportModalOpen(false);
    } finally {
      setExportingFormat(null);
    }
  };

  // 从 PNG 图片提取 SillyTavern tEXt "chara" 角色卡数据
  const extractPngCharaJson = async (file: File): Promise<string | null> => {
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    if (bytes.length < 8 || bytes[0] !== 137 || bytes[1] !== 80 || bytes[2] !== 78 || bytes[3] !== 71) {
      return null;
    }
    let offset = 8;
    const decoder = new TextDecoder('utf-8');
    while (offset + 8 < bytes.length) {
      const length =
        ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
      const type = String.fromCharCode(
        bytes[offset + 4],
        bytes[offset + 5],
        bytes[offset + 6],
        bytes[offset + 7]
      );
      const dataStart = offset + 8;
      const dataEnd = dataStart + length;
      if (dataEnd > bytes.length) break;

      if (type === 'tEXt') {
        const chunkData = bytes.slice(dataStart, dataEnd);
        const nullIdx = chunkData.indexOf(0);
        if (nullIdx > 0) {
          const keyword = decoder.decode(chunkData.slice(0, nullIdx)).trim().toLowerCase();
          if (keyword === 'chara' || keyword === 'ccv3') {
            const b64 = decoder.decode(chunkData.slice(nullIdx + 1)).replace(/\s+/g, '');
            const binStr = atob(b64);
            const utf8Bytes = new Uint8Array(binStr.length);
            for (let i = 0; i < binStr.length; i++) {
              utf8Bytes[i] = binStr.charCodeAt(i);
            }
            return decoder.decode(utf8Bytes);
          }
        }
      }
      offset = dataEnd + 4; // skip CRC
    }
    return null;
  };

  // 智能解析导入（支持 SillyTavern V2 JSON / PNG 角色卡 / 纯文本描述）
  const parseAndApplyImport = (rawContent: string, pngPreviewBase64?: string) => {
    try {
      setImportError('');
      if (rawContent.trim().startsWith('{')) {
        const json = JSON.parse(rawContent);
        const data = json.data || json;
        const targetCharId = formData.id || 'char_' + Date.now();

        const rawBookEntries = data.character_book?.entries;
        const parsedBookEntries: WorldBookEntry[] = [];
        if (rawBookEntries) {
          const list = Array.isArray(rawBookEntries) ? rawBookEntries : Object.values(rawBookEntries);
          list.forEach((item: any, idx: number) => {
            if (!item || !item.content) return;
            const rawPos = item.position ?? item.extensions?.position;
            let pos: WorldBookPosition = 'after_char';
            if (rawPos === 0 || rawPos === 'before_char') pos = 'before_char';
            else if (rawPos === 2 || rawPos === 'before_example') pos = 'before_example';
            else if (rawPos === 3 || rawPos === 'after_example') pos = 'after_example';
            else if (rawPos === 4 || rawPos === 'at_depth') pos = 'at_depth';

            parsedBookEntries.push({
              id: `wb_char_${targetCharId}_${idx}_${Date.now()}`,
              title: String(item.comment || item.title || item.name || `内嵌设定 ${idx + 1}`),
              keywords: Array.isArray(item.keys)
                ? item.keys.map((k: unknown) => String(k).trim()).filter(Boolean)
                : Array.isArray(item.key)
                ? item.key.map((k: unknown) => String(k).trim()).filter(Boolean)
                : [],
              secondaryKeys: Array.isArray(item.secondary_keys)
                ? item.secondary_keys.map((k: unknown) => String(k).trim()).filter(Boolean)
                : [],
              content: String(item.content),
              isConstant: Boolean(item.constant),
              enabled: item.enabled !== false && !item.disable,
              modeScope:
                item.extensions?.modeScope === 'wechat' || item.extensions?.modeScope === 'novel'
                  ? item.extensions.modeScope
                  : 'all',
              position: pos,
              depth: Number(item.extensions?.depth ?? item.depth ?? 4),
              injectionRole:
                item.extensions?.role === 1
                  ? 'user'
                  : item.extensions?.role === 2
                    ? 'assistant'
                    : 'system',
              order: Number(item.insertion_order ?? item.order ?? 100),
              probability: Number(item.extensions?.probability ?? item.probability ?? 100),
              selectiveLogic: item.selectiveLogic,
              caseSensitive: typeof item.case_sensitive === 'boolean' ? item.case_sensitive : undefined,
              matchWholeWords: typeof item.match_whole_words === 'boolean' ? item.match_whole_words : undefined,
              sticky: typeof item.extensions?.sticky === 'number' ? item.extensions.sticky : undefined,
              cooldown: typeof item.extensions?.cooldown === 'number' ? item.extensions.cooldown : undefined,
              delay: typeof item.extensions?.delay === 'number' ? item.extensions.delay : undefined,
              recursive: typeof item.extensions?.recursive === 'boolean' ? item.extensions.recursive : undefined,
              scanDepth:
                typeof item.extensions?.scanDepth === 'number'
                  ? item.extensions.scanDepth
                  : typeof item.extensions?.scanDepthOverride === 'number'
                    ? item.extensions.scanDepthOverride
                    : undefined,
              characterId: targetCharId,
              updatedAt: Date.now(),
            });
          });
        }

        const wm = (data.extensions?.weimian || {}) as Record<string, unknown>;
        const importedAvatar =
          pngPreviewBase64 ||
          (data.avatar && data.avatar !== 'none' ? data.avatar : '') ||
          (json.avatar && json.avatar !== 'none' ? json.avatar : '') ||
          formData.avatarUrl ||
          '';

        const imported: CharacterCard = {
          ...formData,
          id: targetCharId,
          name: data.name || json.name || formData.name,
          avatarText: String(wm.avatarText || json.avatarText || data.name || json.name || 'TA').slice(0, 2),
          avatarUrl: importedAvatar,
          avatarColor: String(wm.avatarColor || json.avatarColor || formData.avatarColor || '#5B8DEF'),
          userNickname: String(wm.userNickname || data.user_nickname || json.userNickname || formData.userNickname || '你'),
          gender: (wm.gender || json.gender || formData.gender || 'male') as CharacterCard['gender'],
          appearance: String(wm.appearance ?? json.appearance ?? formData.appearance ?? ''),
          description: '',
          personality: (() => {
            const d = String(data.description || json.description || '').trim();
            const p = String(data.personality || json.personality || '').trim();
            if (d && p && !p.includes(d)) return `${d}\n\n${p}`;
            return p || d;
          })(),
          scenario: data.scenario || json.scenario || '',
          catchphrase: String(wm.catchphrase || data.catchphrase || json.catchphrase || ''),
          taboos: String(wm.taboos || data.taboos || json.taboos || ''),
          greeting: data.first_mes || json.greeting || data.greeting || formData.greeting,
          additionalNotes: String(wm.additionalNotes || json.additionalNotes || ''),
          mesExample: data.mes_example || json.mesExample || '',
          systemPromptOverride: data.system_prompt || json.systemPromptOverride || '',
          postHistoryInstructions: data.post_history_instructions || json.postHistoryInstructions || '',
          alternateGreetings: Array.isArray(data.alternate_greetings) ? data.alternate_greetings.map((s: unknown) => String(s)) : undefined,
          creatorNotes: data.creator_notes || json.creatorNotes || '',
          tags: Array.isArray(data.tags) ? data.tags.map((t: unknown) => String(t)) : undefined,
          embeddedWorldBook: parsedBookEntries.length > 0 ? parsedBookEntries : formData.embeddedWorldBook,
          statusText: String(wm.statusText || json.statusText || formData.statusText || '在线'),
          roleplayStyle: (wm.roleplayStyle || json.roleplayStyle || formData.roleplayStyle || 'action_brackets') as CharacterCard['roleplayStyle'],
          voiceLanguage: (wm.voiceLanguage || json.voiceLanguage || formData.voiceLanguage) as CharacterCard['voiceLanguage'],
          languagePrompt: typeof wm.languagePrompt === 'string' ? wm.languagePrompt : typeof json.languagePrompt === 'string' ? json.languagePrompt : formData.languagePrompt,
          ttsProvider: ((wm.ttsProvider || json.ttsProvider || formData.ttsProvider || '') || undefined) as CharacterCard['ttsProvider'],
          voiceId: typeof wm.voiceId === 'string' ? wm.voiceId : typeof json.voiceId === 'string' ? json.voiceId : formData.voiceId,
          customVoiceId: typeof wm.customVoiceId === 'string' ? wm.customVoiceId : typeof json.customVoiceId === 'string' ? json.customVoiceId : formData.customVoiceId,
          voiceRate: typeof wm.voiceRate === 'string' ? wm.voiceRate : typeof json.voiceRate === 'string' ? json.voiceRate : formData.voiceRate,
          voicePitch: typeof wm.voicePitch === 'string' ? wm.voicePitch : typeof json.voicePitch === 'string' ? json.voicePitch : formData.voicePitch,
          voiceVolume: typeof wm.voiceVolume === 'number' ? wm.voiceVolume : typeof json.voiceVolume === 'number' ? json.voiceVolume : formData.voiceVolume,
          chatDisplayMode: (wm.chatDisplayMode || json.chatDisplayMode || formData.chatDisplayMode) as CharacterCard['chatDisplayMode'],
          showThoughtChain: typeof wm.showThoughtChain === 'boolean' ? wm.showThoughtChain : typeof json.showThoughtChain === 'boolean' ? json.showThoughtChain : formData.showThoughtChain,
          enableAmap: typeof wm.enableAmap === 'boolean' ? wm.enableAmap : typeof json.enableAmap === 'boolean' ? json.enableAmap : formData.enableAmap,
          autoPostMoments: typeof wm.autoPostMoments === 'boolean' ? wm.autoPostMoments : typeof json.autoPostMoments === 'boolean' ? json.autoPostMoments : formData.autoPostMoments,
          autoMomentIntervalMinutes: typeof wm.autoMomentIntervalMinutes === 'number' ? wm.autoMomentIntervalMinutes : typeof json.autoMomentIntervalMinutes === 'number' ? json.autoMomentIntervalMinutes : formData.autoMomentIntervalMinutes,
          jailbreakPrompt: typeof wm.jailbreakPrompt === 'string' ? wm.jailbreakPrompt : typeof json.jailbreakPrompt === 'string' ? json.jailbreakPrompt : formData.jailbreakPrompt,
        };

        setFormData(imported);
        if (parsedBookEntries.length > 0 && onImportWorldBookEntries) {
          onImportWorldBookEntries(parsedBookEntries, imported.id);
          setWbSyncTip(`已自动提取并导入 ${parsedBookEntries.length} 条角色专属世界书`);
        }
        setImportModalOpen(false);
        setImportText('');
        return;
      }

      const lines = rawContent.split('\n');
      const parsed: Partial<CharacterCard> = {};

      lines.forEach(line => {
        const colonIdx = line.indexOf('：') !== -1 ? line.indexOf('：') : line.indexOf(':');
        if (colonIdx > 0) {
          const key = line.slice(0, colonIdx).trim();
          const val = line.slice(colonIdx + 1).trim();
          if (/(名字|姓名|角色|称呼)/.test(key) && !parsed.name) parsed.name = val;
          if (/(称呼我|叫我|我的称呼|用户)/.test(key)) parsed.userNickname = val;
          if (/(性格|特点|说话方式|风格)/.test(key)) parsed.personality = (parsed.personality ? parsed.personality + '\n' : '') + val;
          if (/(口头禅|常说|习惯用语)/.test(key)) parsed.catchphrase = val;
          if (/(雷区|禁忌|不说|绝不说)/.test(key)) parsed.taboos = val;
          if (/(开场白|第一句|打招呼)/.test(key)) parsed.greeting = val;
          if (/(背景|经历|关系|备注)/.test(key)) parsed.additionalNotes = (parsed.additionalNotes ? parsed.additionalNotes + '\n' : '') + val;
        }
      });

      if (!parsed.name && !parsed.personality) {
        parsed.personality = rawContent.trim();
      }

      setFormData(prev => ({ ...prev, ...parsed }));
      setImportModalOpen(false);
      setImportText('');
    } catch {
      setImportError('解析失败，请确保格式正确 (SillyTavern JSON 或键值对文本)');
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.name.toLowerCase().endsWith('.png') || file.type === 'image/png') {
      try {
        const extracted = await extractPngCharaJson(file);
        if (!extracted) {
          setImportError('该 PNG 图片中未检测到 SillyTavern 角色卡元数据 (chara)');
          return;
        }
        const reader = new FileReader();
        reader.onload = ev => {
          parseAndApplyImport(extracted, ev.target?.result as string);
        };
        reader.readAsDataURL(file);
      } catch {
        setImportError('读取 PNG 角色卡失败');
      }
      return;
    }

    const reader = new FileReader();
    reader.onload = ev => {
      const content = ev.target?.result as string;
      parseAndApplyImport(content);
    };
    reader.readAsText(file);
  };

  const handleAvatarImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const base64 = await compressImageFile(file, 512, 0.84);
      setFormData(prev => ({ ...prev, avatarUrl: base64 }));
    } catch {
      // ignore invalid image
    }
  };

  const handleVideoCoverImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const base64 = await compressImageFile(file, 1080, 0.86);
      setFormData(prev => ({ ...prev, videoCoverUrl: base64 }));
    } catch {
      // ignore invalid image
    }
  };

  return (
    <div className="flex flex-col h-full bg-transparent text-slate-800">
      {/* 顶栏（带显式微信风格返回按钮） */}
      <div
        className="h-13 px-3 flex items-center justify-between sticky top-0 z-10 transition-all"
        style={{ ...bars.topNavStyle, color: bars.navTextColor }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            onClick={onClose}
            className="flex items-center gap-0.5 px-2 py-1.5 -ml-1 rounded-xl hover:bg-white/40 active:scale-95 transition-all cursor-pointer shrink-0"
            style={{ color: bars.navTextColor }}
            title="返回"
          >
            <ArrowLeft className="w-5 h-5 stroke-[2.2]" />
            <span className="text-xs font-semibold">返回</span>
          </button>
          <div className="w-[1px] h-4 bg-slate-400/30 mx-0.5" />
          <h2 className="font-bold text-sm truncate" style={{ color: bars.navTextColor }}>角色人设卡</h2>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => setImportModalOpen(true)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium hover:opacity-85 transition-all cursor-pointer"
            style={bars.inputStyle}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>导入</span>
          </button>
          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium hover:opacity-85 transition-all cursor-pointer"
            style={bars.inputStyle}
          >
            <Download className="w-3.5 h-3.5" />
            <span>导出</span>
          </button>
          {isExisting && onDelete && (
            <button
              onClick={() => setConfirmDeleteOpen(true)}
              className="p-1.5 rounded-lg border border-rose-200 bg-rose-50/85 text-rose-600 hover:bg-rose-100 transition-colors cursor-pointer"
              title="从角色库删除该人物"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* 分组导航栏 */}
      <div
        className="px-3 py-2 flex items-center gap-1.5 transition-all"
        style={bars.subBarStyle}
      >
        {[
          { id: 'basic' as const, label: '基础与人设', icon: User },
          { id: 'voice' as const, label: '语音与铃声', icon: Volume2 },
        ].map(tab => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex-1 py-1.5 px-2 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                active
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'border hover:opacity-90'
              }`}
              style={active ? undefined : bars.inputStyle}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 表单内容 */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {exportFeedback && (
          <div
            className={`px-3.5 py-2.5 rounded-2xl border text-xs flex items-start justify-between gap-2 leading-relaxed ${
              exportFeedback.ok
                ? 'bg-sky-50/90 border-sky-200 text-sky-900'
                : 'bg-rose-50/90 border-rose-200 text-rose-800'
            }`}
          >
            <span>{exportFeedback.text}</span>
            <button
              type="button"
              onClick={() => setExportFeedback(null)}
              className="text-slate-400 hover:text-slate-600 shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {activeTab === 'basic' && (
          <>
            <div className="p-4 rounded-3xl bg-white/68 backdrop-blur-xl border border-white/80 shadow-sm flex items-center gap-4">
              <div className="relative group">
                <div
                  className="w-16 h-16 rounded-full flex items-center justify-center font-bold text-lg text-white shadow-md overflow-hidden"
                  style={{ backgroundColor: formData.avatarColor }}
                >
                  {formData.avatarUrl ? (
                    <img src={formData.avatarUrl} alt="Avatar" className="w-full h-full object-cover" />
                  ) : (
                    formData.avatarText || formData.name?.[0] || 'TA'
                  )}
                </div>
                <label className="absolute inset-0 bg-black/40 rounded-full flex items-center justify-center text-white text-[10px] font-medium opacity-0 group-hover:opacity-100 cursor-pointer transition-opacity">
                  更换图片
                  <input type="file" accept="image/*" onChange={handleAvatarImageUpload} className="hidden" />
                </label>
              </div>

              <div className="flex-1 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-medium text-slate-500 block mb-0.5">文字头像简称</label>
                    <input
                      type="text"
                      maxLength={4}
                      value={formData.avatarText}
                      onChange={e => handleChange('avatarText', e.target.value)}
                      placeholder="如: 淮 / TA"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-800 outline-none focus:border-sky-500"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-slate-500 block mb-0.5">头像底色</label>
                    <input
                      type="color"
                      value={formData.avatarColor}
                      onChange={e => handleChange('avatarColor', e.target.value)}
                      className="w-full h-8 rounded-lg cursor-pointer border border-slate-200 p-0.5"
                    />
                  </div>
                </div>
                {formData.avatarUrl && (
                  <button
                    onClick={() => setFormData(prev => ({ ...prev, avatarUrl: '' }))}
                    className="text-[10px] text-rose-500 hover:underline cursor-pointer"
                  >
                    移除自定义图片头像，使用文字头像
                  </button>
                )}
              </div>
            </div>

            <div className="p-4 rounded-3xl bg-white/68 backdrop-blur-xl border border-white/80 shadow-sm flex items-center gap-3.5">
              <div className="w-14 h-[74px] rounded-2xl bg-slate-100 border border-slate-200/80 overflow-hidden shrink-0 flex items-center justify-center text-slate-400 relative">
                {formData.videoCoverUrl ? (
                  <img
                    src={formData.videoCoverUrl}
                    alt="默认视频通话背景"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Camera className="w-5 h-5" />
                )}
              </div>
              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">默认视频通话背景图</span>
                  <label className="px-2.5 py-1 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 text-[11px] font-medium cursor-pointer shrink-0 transition-colors">
                    导入图片
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleVideoCoverImageUpload}
                      className="hidden"
                    />
                  </label>
                </div>
                <input
                  type="text"
                  value={formData.videoCoverUrl || ''}
                  onChange={e => handleChange('videoCoverUrl', e.target.value)}
                  placeholder="也可粘贴图片链接（留空则在视频时自选是否生成）"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white/85 text-[11px] text-slate-800 outline-none focus:border-sky-500"
                />
                {formData.videoCoverUrl && (
                  <button
                    type="button"
                    onClick={() => setFormData(prev => ({ ...prev, videoCoverUrl: '' }))}
                    className="text-[10px] text-rose-500 hover:underline cursor-pointer"
                  >
                    移除默认视频通话背景图
                  </button>
                )}
              </div>
            </div>

            <div className="p-4 rounded-3xl bg-white/68 backdrop-blur-xl border border-white/80 shadow-sm space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    角色姓名 <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={e => handleChange('name', e.target.value)}
                    placeholder="输入角色姓名"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    他怎么称呼我（专属爱称）
                  </label>
                  <input
                    type="text"
                    value={formData.userNickname}
                    onChange={e => handleChange('userNickname', e.target.value)}
                    placeholder="对你的称呼"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1.5">角色性别</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'male', label: '男' },
                    { id: 'female', label: '女' },
                    { id: 'other', label: '其他 / 自定义' },
                  ].map(g => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() =>
                        setFormData(prev => ({ ...prev, gender: g.id as CharacterCard['gender'] }))
                      }
                      className={`py-2 rounded-xl border text-xs font-medium transition-all cursor-pointer ${
                        (formData.gender || 'male') === g.id
                          ? 'border-sky-500 bg-sky-50/75 text-sky-900 shadow-2xs'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  <span>外貌、发型与穿搭描述</span>
                </label>
                <ExpandableTextarea
                  modalTitle="外貌、发型与穿搭描述"
                  value={formData.appearance || ''}
                  onChange={e => handleChange('appearance', e.target.value)}
                  placeholder="例如：黑色碎发微乱，眼眸深邃冷淡，常穿宽松深灰羊绒毛衣或白衬衫..."
                  rows={2}
                  className="w-full p-3 rounded-xl border border-slate-200 text-xs text-slate-800 outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  人设 <span className="text-rose-500">*</span>
                </label>
                <ExpandableTextarea
                  modalTitle="人设"
                  value={formData.personality}
                  onChange={e =>
                    setFormData(prev => ({ ...prev, personality: e.target.value, description: '' }))
                  }
                  placeholder="填写人物完整人设：身份背景、性格特点、说话风格、微习惯与心理特征等..."
                  rows={6}
                  className="w-full p-3 rounded-xl border border-slate-200 text-xs text-slate-800 outline-none focus:border-sky-500 leading-relaxed"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  相处背景与世界观场景 (Scenario)
                </label>
                <ExpandableTextarea
                  modalTitle="相处背景与世界观场景 (Scenario)"
                  value={formData.scenario || ''}
                  onChange={e => handleChange('scenario', e.target.value)}
                  placeholder="例如：两人目前合租在市中心公寓；或处于同一个高校社团中..."
                  rows={3}
                  className="w-full p-3 rounded-xl border border-slate-200 text-xs text-slate-800 outline-none focus:border-sky-500 leading-relaxed"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    口头禅 / 标志句
                  </label>
                  <input
                    type="text"
                    value={formData.catchphrase}
                    onChange={e => handleChange('catchphrase', e.target.value)}
                    placeholder="例如：麻烦死了、随你开心..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    当前微信状态小字
                  </label>
                  <input
                    type="text"
                    value={formData.statusText}
                    onChange={e => handleChange('statusText', e.target.value)}
                    placeholder="如: 在线 / 想你中 / 听歌中"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  <span>绝不说的话（雷区与禁忌）</span>
                </label>
                <ExpandableTextarea
                  modalTitle="绝不说的话（雷区与禁忌）"
                  value={formData.taboos}
                  onChange={e => handleChange('taboos', e.target.value)}
                  placeholder="例如：绝不承认自己吃醋；绝不说机械AI套话..."
                  rows={2}
                  className="w-full p-3 rounded-xl border border-slate-200 text-xs text-slate-800 outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  动作描写风格
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'action_brackets', label: '括号微动作', desc: '（揉了揉你的头发）' },
                    { id: 'natural', label: '纯微信纯聊', desc: '纯真人口吻不带描写' },
                    { id: 'novel', label: '小说质感', desc: '细腻氛围叙事' },
                  ].map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setFormData(prev => ({ ...prev, roleplayStyle: opt.id as CharacterCard['roleplayStyle'] }))}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        formData.roleplayStyle === opt.id
                          ? 'border-sky-500 bg-sky-50/50 text-sky-950 font-medium'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      <div className="text-xs">{opt.label}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{opt.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  首条开场白
                </label>
                <ExpandableTextarea
                  modalTitle="首条开场白"
                  value={formData.greeting}
                  onChange={e => handleChange('greeting', e.target.value)}
                  placeholder="例如：在干嘛呢？"
                  rows={2}
                  className="w-full p-3 rounded-xl border border-slate-200 text-xs text-slate-800 outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  关系与背景备注
                </label>
                <ExpandableTextarea
                  modalTitle="关系与背景备注"
                  value={formData.additionalNotes}
                  onChange={e => handleChange('additionalNotes', e.target.value)}
                  placeholder="补充设定、人物关系备忘..."
                  rows={2}
                  className="w-full p-3 rounded-xl border border-slate-200 text-xs text-slate-800 outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  角色标签 (逗号分隔)
                </label>
                <input
                  type="text"
                  value={(formData.tags || []).join(', ')}
                  onChange={e =>
                    setFormData(prev => ({
                      ...prev,
                      tags: e.target.value
                        .split(/[，,]/)
                        .map(s => s.trim())
                        .filter(Boolean),
                    }))
                  }
                  placeholder="例如：高冷, 校园, 青梅竹马"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 outline-none focus:border-sky-500"
                />
              </div>

              {/* 地图行程规划与导航开关 */}
              <div className="p-3 rounded-2xl bg-emerald-50/75 border border-emerald-200/80 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div className="text-xs font-semibold text-slate-800 truncate">地图行程与导航接入</div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setFormData(prev => ({ ...prev, enableAmap: !prev.enableAmap }))
                    }
                    className={`w-10 h-5.5 rounded-full transition-colors p-0.5 cursor-pointer border shrink-0 ${
                      formData.enableAmap
                        ? 'bg-emerald-600 border-emerald-600'
                        : 'bg-slate-200 border-slate-300'
                    }`}
                    aria-label="开关地图行程接入"
                  >
                    <div
                      className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                        formData.enableAmap ? 'translate-x-4.5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* 自动发朋友圈开关 */}
              <div className="p-3 rounded-2xl bg-sky-50/75 border border-sky-200/80 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Camera className="w-4 h-4 text-sky-600 shrink-0" />
                    <div className="text-xs font-semibold text-slate-800 truncate">自动发朋友圈</div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setFormData(prev => ({
                        ...prev,
                        autoPostMoments: !prev.autoPostMoments,
                        autoMomentIntervalMinutes: prev.autoMomentIntervalMinutes || 180,
                      }))
                    }
                    className={`w-10 h-5.5 rounded-full transition-colors p-0.5 cursor-pointer border shrink-0 ${
                      formData.autoPostMoments
                        ? 'bg-sky-600 border-sky-600'
                        : 'bg-slate-200 border-slate-300'
                    }`}
                    aria-label="开关自动发朋友圈"
                  >
                    <div
                      className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                        formData.autoPostMoments ? 'translate-x-4.5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
                {formData.autoPostMoments && (
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-sky-200/60">
                    <span className="text-[11px] text-slate-600">间隔（分钟）</span>
                    <input
                      type="number"
                      min={15}
                      max={1440}
                      value={formData.autoMomentIntervalMinutes ?? 180}
                      onChange={e => {
                        const raw = parseInt(e.target.value, 10);
                        const clamped = Number.isFinite(raw) ? Math.min(1440, Math.max(15, raw)) : 180;
                        setFormData(prev => ({ ...prev, autoMomentIntervalMinutes: clamped }));
                      }}
                      className="w-20 px-2.5 py-1 rounded-lg bg-white border border-sky-200 text-xs text-slate-800 text-center outline-none focus:border-sky-500"
                    />
                  </div>
                )}
              </div>

              {wbSyncTip && <div className="text-[11px] text-emerald-700 font-medium">{wbSyncTip}</div>}
            </div>
          </>
        )}

        {activeTab === 'voice' && (
          <div className="p-4 rounded-3xl bg-white/68 backdrop-blur-xl border border-white/80 shadow-sm space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 pb-1 border-b border-slate-100">
              <Volume2 className="w-4 h-4 text-sky-600" />
              <span>TA 的专属语音、音色与语种</span>
            </div>

            <div className="space-y-3 pt-1">
              {/* 语言选择 */}
              <div>
                <label className="text-[11px] font-medium text-slate-600 block mb-1">
                  角色母语 / 交流语种（回复与语音自动对齐）
                </label>
                <select
                  value={formData.voiceLanguage || 'zh-CN'}
                  onChange={e =>
                    setFormData(prev => ({
                      ...prev,
                      voiceLanguage: e.target.value as CharacterCard['voiceLanguage'],
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:border-sky-500"
                >
                  {VOICE_LANG_OPTIONS.map(opt => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {effectiveProvider === 'minimax' && formData.voiceLanguage === 'zh-HK' && (
                  <p className="mt-1 text-[10px] text-sky-700 leading-snug">
                    已开启 MiniMax 粤语发音增强（Chinese,Yue），复刻音色或自定义音色 ID 也会按粤语读音合成。
                  </p>
                )}
              </div>

              {/* 语言生成提示词与语气规则 */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-medium text-slate-600">
                    语言生成提示词 / 语气与用词规则
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const activeLangOpt =
                        VOICE_LANG_OPTIONS.find(o => o.id === (formData.voiceLanguage || 'zh-CN')) ||
                        VOICE_LANG_OPTIONS[1];
                      handleChange('languagePrompt', activeLangOpt.promptPreset);
                    }}
                    className="text-[10px] text-sky-600 hover:underline cursor-pointer"
                  >
                    填入该语种默认规则
                  </button>
                </div>
                <ExpandableTextarea
                  modalTitle="语言生成提示词 / 语气与用词规则"
                  rows={3}
                  value={formData.languagePrompt || ''}
                  onChange={e => handleChange('languagePrompt', e.target.value)}
                  placeholder={
                    (
                      VOICE_LANG_OPTIONS.find(o => o.id === (formData.voiceLanguage || 'zh-CN')) ||
                      VOICE_LANG_OPTIONS[1]
                    ).promptPreset
                  }
                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:border-sky-500 leading-relaxed"
                />
              </div>

              {/* 语音引擎选择 */}
              <div>
                <label className="text-[11px] font-medium text-slate-600 block mb-1">
                  该角色使用的语音引擎
                </label>
                <div className="grid grid-cols-5 gap-1.5">
                  {[
                    { id: '', label: '跟随全局' },
                    { id: 'edge', label: 'Edge 语音' },
                    { id: 'minimax', label: 'MiniMax 语音' },
                    { id: 'custom', label: '自定义API' },
                    { id: 'browser', label: '浏览器' },
                  ].map(eng => (
                    <button
                      key={eng.id || 'global'}
                      type="button"
                      onClick={() =>
                        setFormData(prev => ({
                          ...prev,
                          ttsProvider: (eng.id || undefined) as TtsProviderType | undefined,
                        }))
                      }
                      className={`py-2 px-1 rounded-xl border text-[11px] font-medium transition-all cursor-pointer truncate ${
                        (formData.ttsProvider || '') === eng.id
                          ? 'border-sky-500 bg-sky-50 text-sky-900'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      {eng.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 音色列表选择 */}
              {effectiveProvider !== 'custom' && effectiveProvider !== 'browser' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-medium text-slate-600">
                      {effectiveProvider === 'minimax'
                        ? `MiniMax 语音音色列表 (${minimaxVoices.length})`
                        : `Edge 语音音色 (${filteredEdgeVoices.length} 个匹配当前语种)`}
                    </label>
                    <button
                      type="button"
                      onClick={() => handleLoadVoicesForChar(effectiveProvider)}
                      disabled={loadingVoices}
                      className="text-[11px] text-sky-600 hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${loadingVoices ? 'animate-spin' : ''}`} />
                      <span>刷新音色</span>
                    </button>
                  </div>

                  {effectiveProvider === 'minimax' ? (
                    <select
                      value={formData.voiceId || ''}
                      onChange={e =>
                        setFormData(prev => ({
                          ...prev,
                          voiceId: e.target.value,
                          customVoiceId: '',
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:border-sky-500"
                    >
                      <option value="">跟随全局 MiniMax 语音默认音色</option>
                      {(apiConfig?.minimaxCustomVoices || []).map(cv => (
                        <option key={`char_custom_${cv.voice_id}`} value={cv.voice_id}>
                          [自定义] {cv.voice_name} ({cv.voice_id})
                        </option>
                      ))}
                      {minimaxVoices.map(v => (
                        <option key={v.voice_id} value={v.voice_id}>
                          {v.voice_name} ({v.category}) - {v.voice_id}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <select
                      value={formData.voiceId || ''}
                      onChange={e =>
                        setFormData(prev => ({
                          ...prev,
                          voiceId: e.target.value,
                          customVoiceId: '',
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:border-sky-500"
                    >
                      <option value="">跟随全局 / 按语种自动匹配</option>
                      {filteredEdgeVoices.map(v => (
                        <option key={v.ShortName} value={v.ShortName}>
                          [{v.Locale} · {v.Gender === 'Female' ? '女' : '男'}] {v.ShortName}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {/* 自定义音色 ID + 语速/音调微调 */}
              <div className="grid grid-cols-1 gap-2.5">
                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    {effectiveProvider === 'minimax'
                      ? '自定义 MiniMax 音色 ID（填写后优先使用）'
                      : '自定义音色 ID'}
                  </label>
                  <input
                    type="text"
                    value={formData.customVoiceId || ''}
                    onChange={e => handleChange('customVoiceId', e.target.value)}
                    placeholder={
                      effectiveProvider === 'minimax'
                        ? '填入 MiniMax 复刻/自定义 Voice ID（如 moss_audio_xxx，填写后优先于上方列表）'
                        : '例如：zh-HK-WanLungNeural / ja-JP-NanamiNeural / 个人复刻音色ID'
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:border-sky-500 font-mono"
                  />

                  {effectiveProvider === 'minimax' && (() => {
                    const activeCharMmId = formData.customVoiceId?.trim() || formData.voiceId?.trim();
                    const matched = (apiConfig?.minimaxCustomVoices || []).find(
                      cv => cv.voice_id === activeCharMmId
                    );
                    return (
                      <div className="mt-2 space-y-1.5">
                        {matched && (
                          <div className="text-[10px] text-sky-700 bg-sky-50/80 border border-sky-200 rounded-lg px-2.5 py-1">
                            当前音色名称：<span className="font-semibold">{matched.voice_name}</span>（ID: <span className="font-mono">{matched.voice_id}</span>）
                          </div>
                        )}
                        {onSaveCustomMinimaxVoice && formData.customVoiceId?.trim() && (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={charCustomMmName}
                              onChange={e => setCharCustomMmName(e.target.value)}
                              placeholder="给这个 ID 起个名字（如：温柔男神）"
                              className="flex-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-[11px] text-slate-800 outline-none focus:border-sky-500"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const vid = formData.customVoiceId?.trim();
                                if (!vid) return;
                                const vname = charCustomMmName.trim() || vid;
                                onSaveCustomMinimaxVoice(vid, vname);
                                setFormData(prev => ({
                                  ...prev,
                                  voiceId: vid,
                                  customVoiceId: '',
                                }));
                                setCharCustomMmName('');
                                setVoiceTestMsg(`已将「${vname}」(${vid}) 保存到自定义音色列表`);
                              }}
                              className="px-2.5 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-[11px] font-medium flex items-center gap-1 cursor-pointer shrink-0"
                            >
                              <BookmarkPlus className="w-3.5 h-3.5" />
                              <span>存到列表</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">语速调节</label>
                    <select
                      value={formData.voiceRate || '+0%'}
                      onChange={e => handleChange('voiceRate', e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 outline-none"
                    >
                      <option value="-20%">慢速 (-20%)</option>
                      <option value="-10%">稍慢 (-10%)</option>
                      <option value="+0%">正常 (+0%)</option>
                      <option value="+10%">稍快 (+10%)</option>
                      <option value="+20%">轻快 (+20%)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">音调高低</label>
                    <select
                      value={formData.voicePitch || '+0Hz'}
                      onChange={e => handleChange('voicePitch', e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 outline-none"
                    >
                      <option value="-15Hz">低沉 (-15Hz)</option>
                      <option value="-6Hz">偏低 (-6Hz)</option>
                      <option value="+0Hz">自然 (+0Hz)</option>
                      <option value="+6Hz">偏亮 (+6Hz)</option>
                      <option value="+15Hz">清亮 (+15Hz)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="font-medium text-slate-600">TA 的语音音量</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-sky-600 tabular-nums">
                        {typeof formData.voiceVolume === 'number'
                          ? `${Math.round(formData.voiceVolume * 100)}%`
                          : `跟随全局 (${Math.round((apiConfig?.ttsVolume ?? 1.0) * 100)}%)`}
                      </span>
                      {typeof formData.voiceVolume === 'number' && (
                        <button
                          type="button"
                          onClick={() =>
                            setFormData(prev => ({
                              ...prev,
                              voiceVolume: undefined,
                            }))
                          }
                          className="text-[10px] text-sky-600 hover:underline cursor-pointer"
                        >
                          跟随全局
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={0.05}
                    value={formData.voiceVolume ?? apiConfig?.ttsVolume ?? 1.0}
                    onChange={e =>
                      setFormData(prev => ({
                        ...prev,
                        voiceVolume: parseFloat(e.target.value),
                      }))
                    }
                    className="w-full accent-sky-600 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400 mt-0.5">
                    <span>0% 静音</span>
                    <span>100% 标准</span>
                    <span>200% 放大</span>
                  </div>
                </div>
              </div>

              {/* 试听角色专属语音 */}
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={handleTestCharacterVoice}
                  className={`px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                    isTestingVoice
                      ? 'bg-rose-500 text-white'
                      : 'bg-sky-600 hover:bg-sky-700 text-white shadow-2xs'
                  }`}
                >
                  {isTestingVoice ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                  <span>{isTestingVoice ? '停止试听' : '试听该角色音色'}</span>
                </button>
                {voiceTestMsg && (
                  <span className="text-[10px] text-amber-700 truncate flex-1">{voiceTestMsg}</span>
                )}
              </div>

              {/* 分角色专属通话等待铃声 */}
              <div className="pt-3 mt-1 border-t border-slate-100 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold text-slate-700 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-sky-600" />
                    <span>TA 的专属通话铃声</span>
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'piano', label: '温柔钢琴' },
                    { id: 'musicbox', label: '八音盒' },
                    { id: 'chime', label: '梦幻风铃' },
                    { id: 'classic', label: '经典嘟嘟' },
                    { id: 'track', label: '歌单音乐' },
                    { id: 'custom_url', label: '任意歌曲/音频' },
                  ].map(opt => {
                    const rawRing = formData.callRingtoneMode;
                    const currentRing = !rawRing || rawRing === 'inherit' ? 'piano' : rawRing;
                    const selected = currentRing === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          const nextMode = opt.id as NonNullable<CharacterCard['callRingtoneMode']>;
                          setFormData(prev => ({
                            ...prev,
                            callRingtoneMode: nextMode,
                          }));
                          if (isPreviewingRingtone) {
                            if (nextMode === 'track') {
                              const tr = musicPlaylist.find(t => t.id === formData.callRingtoneTrackId) || musicPlaylist[0];
                              sounds.startRingtone('track', resolveTrackStreamUrl(tr, kugouAuth));
                            } else if (nextMode === 'custom_url') {
                              sounds.startRingtone('custom_url', formData.callRingtoneUrl);
                            } else if (nextMode !== 'inherit') {
                              sounds.startRingtone(nextMode);
                            }
                          }
                        }}
                        className={`py-2 px-1.5 rounded-xl border text-[11px] font-medium transition-all cursor-pointer truncate ${
                          selected
                            ? 'border-sky-500 bg-sky-50 text-sky-900'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {formData.callRingtoneMode === 'track' && (
                  <select
                    value={formData.callRingtoneTrackId || musicPlaylist[0]?.id || ''}
                    onChange={e => {
                      const tid = e.target.value;
                      setFormData(prev => ({ ...prev, callRingtoneTrackId: tid }));
                      if (isPreviewingRingtone) {
                        const tr = musicPlaylist.find(t => t.id === tid);
                        sounds.startRingtone('track', resolveTrackStreamUrl(tr, kugouAuth));
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:border-sky-500"
                  >
                    {musicPlaylist.length === 0 ? (
                      <option value="">歌单暂无歌曲，也可切到右侧「任意歌曲/音频」直接搜歌或上传</option>
                    ) : (
                      musicPlaylist.map(t => (
                        <option key={t.id} value={t.id}>
                          {t.title} - {t.artist}
                        </option>
                      ))
                    )}
                  </select>
                )}

                {formData.callRingtoneMode === 'custom_url' && (
                  <div className="p-2.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-2.5">
                    {formData.callRingtoneName && (
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-sky-50 border border-sky-200/80 text-[11px] text-sky-900">
                        <span className="flex items-center gap-1.5 truncate font-medium">
                          <Music className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                          <span className="truncate">当前铃声：{formData.callRingtoneName}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setFormData(prev => ({ ...prev, callRingtoneUrl: '', callRingtoneName: '' }))}
                          className="text-sky-600 hover:text-rose-500 text-[10px] shrink-0 cursor-pointer"
                        >
                          清除
                        </button>
                      </div>
                    )}

                    <div className="flex gap-1.5">
                      <div className="relative flex-1">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={ringSearchQuery}
                          onChange={e => setRingSearchQuery(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void (async () => {
                                if (!ringSearchQuery.trim()) return;
                                setRingSearching(true);
                                setRingTip(null);
                                try {
                                  const res = await fetch(`/api/music/search?q=${encodeURIComponent(ringSearchQuery.trim())}&platform=all`);
                                  const data = await res.json();
                                  const list = Array.isArray(data.tracks) ? data.tracks : [];
                                  setRingSearchResults(list.slice(0, 8));
                                  if (list.length === 0) setRingTip('未找到该歌曲，可换个关键词或粘贴音频外链');
                                } catch {
                                  setRingTip('搜歌请求失败，请检查网络连接');
                                } finally {
                                  setRingSearching(false);
                                }
                              })();
                            }
                          }}
                          placeholder="搜索全网任意歌曲设铃声..."
                          className="w-full pl-8 pr-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:border-sky-500"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={ringSearching || !ringSearchQuery.trim()}
                        onClick={async () => {
                          if (!ringSearchQuery.trim()) return;
                          setRingSearching(true);
                          setRingTip(null);
                          try {
                            const res = await fetch(`/api/music/search?q=${encodeURIComponent(ringSearchQuery.trim())}&platform=all`);
                            const data = await res.json();
                            const list = Array.isArray(data.tracks) ? data.tracks : [];
                            setRingSearchResults(list.slice(0, 8));
                            if (list.length === 0) setRingTip('未找到该歌曲，可换个关键词或粘贴音频外链');
                          } catch {
                            setRingTip('搜歌请求失败，请检查网络连接');
                          } finally {
                            setRingSearching(false);
                          }
                        }}
                        className="px-3 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-medium disabled:opacity-50 cursor-pointer flex items-center gap-1 shrink-0"
                      >
                        {ringSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <span>搜歌</span>}
                      </button>
                    </div>

                    {ringSearchResults.length > 0 && (
                      <div className="max-h-36 overflow-y-auto space-y-1 pr-0.5">
                        {ringSearchResults.map(tr => {
                          const url = resolveTrackStreamUrl(tr, kugouAuth);
                          const picked = formData.callRingtoneUrl === url;
                          return (
                            <button
                              key={tr.id}
                              type="button"
                              onClick={() => {
                                sounds.unlockAudio();
                                const name = `${tr.title} - ${tr.artist}`;
                                setFormData(prev => ({
                                  ...prev,
                                  callRingtoneMode: 'custom_url',
                                  callRingtoneUrl: url,
                                  callRingtoneName: name,
                                }));
                                setRingTip(`已选铃声：${name}`);
                                if (isPreviewingRingtone) {
                                  sounds.startRingtone('custom_url', url, tip => setRingTip(tip));
                                }
                              }}
                              className={`w-full text-left px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center justify-between gap-2 cursor-pointer ${
                                picked
                                  ? 'bg-sky-100/80 border-sky-400 text-sky-900'
                                  : 'bg-white border-slate-200/80 text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <span className="truncate font-medium">{tr.title} · {tr.artist}</span>
                              <span className="text-[10px] text-sky-600 shrink-0">{picked ? '已选' : '设为铃声'}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="flex gap-1.5 items-center">
                      <input
                        type="text"
                        value={
                          formData.callRingtoneUrl?.startsWith('data:') || formData.callRingtoneUrl?.startsWith('idb://')
                            ? ''
                            : formData.callRingtoneUrl || ''
                        }
                        onChange={e => {
                          const val = e.target.value.trim();
                          setFormData(prev => ({
                            ...prev,
                            callRingtoneUrl: val,
                            callRingtoneName: val ? '自定义外链音频' : '',
                          }));
                        }}
                        placeholder={
                          formData.callRingtoneUrl?.startsWith('idb://')
                            ? `已导入本地音频：${formData.callRingtoneName || '本地铃声'}`
                            : '或直接粘贴音频直链 (.mp3 / .m4a)'
                        }
                        className="flex-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-[11px] font-mono text-slate-700 outline-none focus:border-sky-500"
                      />
                      <input
                        ref={ringAudioInputRef}
                        type="file"
                        accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac,.flac"
                        className="hidden"
                        onChange={async e => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          if (file.size > 15 * 1024 * 1024) {
                            setRingTip('本地铃声文件请控制在 15MB 以内');
                            return;
                          }
                          sounds.unlockAudio();
                          try {
                            const ringId = `ring_${formData.id || character.id || 'char'}`;
                            const idbUri = await saveRingtoneBlob(ringId, file);
                            setFormData(prev => ({
                              ...prev,
                              callRingtoneMode: 'custom_url',
                              callRingtoneUrl: idbUri,
                              callRingtoneName: file.name,
                            }));
                            setRingTip(`已存入本地铃声库：${file.name}`);
                            if (isPreviewingRingtone) {
                              sounds.startRingtone('custom_url', idbUri, tip => setRingTip(tip));
                            }
                          } catch (err) {
                            setRingTip(`本地音频导入失败：${err instanceof Error ? err.message : '存储异常'}`);
                          }
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => ringAudioInputRef.current?.click()}
                        className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Upload className="w-3 h-3 text-sky-600" />
                        <span>本地音频</span>
                      </button>
                    </div>

                    {ringTip && <div className="text-[10px] text-sky-700">{ringTip}</div>}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    sounds.unlockAudio();
                    if (isPreviewingRingtone) {
                      sounds.stopRingtone();
                      setIsPreviewingRingtone(false);
                      return;
                    }
                    setRingTip(null);
                    const rawMode = formData.callRingtoneMode;
                    const effectiveMode = !rawMode || rawMode === 'inherit' ? 'piano' : rawMode;
                    if (effectiveMode === 'track') {
                      const tr = musicPlaylist.find(t => t.id === formData.callRingtoneTrackId) || musicPlaylist[0];
                      sounds.startRingtone('track', resolveTrackStreamUrl(tr, kugouAuth), tip => setRingTip(tip));
                    } else if (effectiveMode === 'custom_url') {
                      if (!formData.callRingtoneUrl) {
                        setRingTip('请先搜索一首歌曲、粘贴音频外链或导入本地音频文件');
                      }
                      sounds.startRingtone('custom_url', formData.callRingtoneUrl, tip => setRingTip(tip));
                    } else {
                      sounds.startRingtone(effectiveMode, undefined, tip => setRingTip(tip));
                    }
                    setIsPreviewingRingtone(true);
                  }}
                  className={`px-3 py-1.5 rounded-xl border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-all ${
                    isPreviewingRingtone
                      ? 'bg-rose-500 border-rose-500 text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-sky-400'
                  }`}
                >
                  {isPreviewingRingtone ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current text-sky-600" />}
                  <span>{isPreviewingRingtone ? '停止试听铃声' : '试听该角色等待铃声'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 底部保存按钮 */}
      <div
        className="p-4 border-t flex items-center justify-between transition-all"
        style={bars.actionBarStyle}
      >
        <div className="text-xs" style={{ color: bars.actionBarTextColor }}>
          {savedTip && (
            <span className="text-emerald-600 font-medium flex items-center gap-1">
              <CheckCircle2 className="w-4 h-4" /> 人设已保存
            </span>
          )}
        </div>
        <button
          onClick={handleSave}
          className="flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-medium text-xs shadow-md active:scale-95 transition-all cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>保存人设</span>
        </button>
      </div>

      {/* 导入弹窗 */}
      {importModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-800 flex items-center gap-1.5">
                <Upload className="w-4 h-4 text-sky-600" />
                导入已有角色卡 (SillyTavern JSON / 文本)
              </h3>
              <button
                onClick={() => setImportModalOpen(false)}
                className="p-1 rounded-full text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-500">
              支持 SillyTavern PNG / JSON / 人设文本导入
            </p>

            <div>
              <input
                type="file"
                ref={fileInputRef}
                accept=".json,.txt,.png,image/png"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-2.5 rounded-xl border border-dashed border-slate-300 hover:border-sky-500 text-xs text-slate-600 hover:text-sky-600 flex items-center justify-center gap-1.5 bg-slate-50 transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>选择 PNG / JSON / TXT 角色卡上传</span>
              </button>
            </div>

            <div>
              <div className="text-[11px] text-slate-400 mb-1">或直接粘贴内容：</div>
              <ExpandableTextarea
                modalTitle="粘贴角色卡 JSON / 人设文本"
                value={importText}
                onChange={e => setImportText(e.target.value)}
                placeholder="粘贴 SillyTavern JSON 或人设文本"
                rows={6}
                className="w-full p-3 rounded-xl border border-slate-200 text-xs text-slate-800 outline-none focus:border-sky-500 font-mono"
              />
            </div>

            {importError && (
              <div className="flex items-center gap-1.5 text-xs text-rose-500 bg-rose-50 p-2 rounded-lg">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{importError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setImportModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                取消
              </button>
              <button
                onClick={() => parseAndApplyImport(importText)}
                disabled={!importText.trim()}
                className="px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-medium hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
              >
                立即解析并填入
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 删除角色二次确认 */}
      {confirmDeleteOpen && onDelete && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xs bg-white rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center gap-2 text-rose-600 font-bold text-sm">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>确定删除人物「{formData.name || '未命名'}」？</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              该操作会从角色库删除此角色卡，并清空与TA的聊天记录和专属记忆。
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => setConfirmDeleteOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs text-slate-600 cursor-pointer"
              >
                取消
              </button>
              <button
                onClick={() => {
                  setConfirmDeleteOpen(false);
                  onDelete(formData.id);
                  onClose();
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer"
              >
                确认删除
              </button>
            </div>
          </div>
        </div>
      )}
      {/* 导出角色卡格式选择弹窗（.png 酒馆图片卡 / .json 数据卡） */}
      {exportModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !exportingFormat && setExportModalOpen(false)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-3xl p-5 shadow-2xl space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-800 flex items-center gap-1.5">
                <Download className="w-4 h-4 text-sky-600" />
                <span>选择角色卡导出格式</span>
              </h3>
              <button
                type="button"
                disabled={Boolean(exportingFormat)}
                onClick={() => setExportModalOpen(false)}
                className="p-1 rounded-full text-slate-400 hover:text-slate-600 cursor-pointer disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-[11px] text-slate-500 leading-relaxed">
              均遵循 SillyTavern (酒馆) V2 标准格式，含完整人设、对话示例、开场白与角色专属内嵌世界书，可直接导入酒馆或其他兼容端。
            </p>

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={Boolean(exportingFormat)}
                onClick={() => void handleExportPng()}
                className="w-full p-3.5 rounded-2xl border border-sky-200 bg-sky-50/70 hover:bg-sky-100/75 text-left transition-all flex items-center gap-3 cursor-pointer disabled:opacity-60"
              >
                <div className="w-11 h-11 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0 shadow-xs overflow-hidden">
                  {exportingFormat === 'png' ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : formData.avatarUrl ? (
                    <img src={formData.avatarUrl} alt={formData.name} className="w-full h-full object-cover" />
                  ) : (
                    <ImageIcon className="w-5 h-5" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <span>导出 .PNG 角色卡图片</span>
                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-sky-600 text-white">酒馆推荐</span>
                  </div>
                  <p className="text-[10.5px] text-slate-500 mt-0.5 leading-snug">
                    自动将人设写入 PNG 图片 metadata (chara) 块，未设头像时自动生成精美立绘卡面
                  </p>
                </div>
              </button>

              <button
                type="button"
                disabled={Boolean(exportingFormat)}
                onClick={() => void handleExportJson()}
                className="w-full p-3.5 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-left transition-all flex items-center gap-3 cursor-pointer disabled:opacity-60"
              >
                <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                  {exportingFormat === 'json' ? (
                    <Loader2 className="w-5 h-5 animate-spin text-sky-600" />
                  ) : (
                    <FileJson className="w-5 h-5 text-indigo-600" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-slate-800">导出 .JSON 角色卡文件</div>
                  <p className="text-[10.5px] text-slate-500 mt-0.5 leading-snug">
                    SillyTavern V2 纯文本结构化 JSON，方便在文本编辑器查看与备份
                  </p>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
