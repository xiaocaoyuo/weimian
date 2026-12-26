import React from 'react';
import { createPortal } from 'react-dom';
import { ApiConfig, AppState, Message, MessageQuote, CharacterCard, WorkbenchItem, PromptMode } from '../types';
import {
  Send, Plus, Image as ImageIcon, Phone, Video,
  Smile, Mic, MessageSquarePlus, ChevronLeft, ChevronRight,
  Bookmark, Copy, Trash2, Reply, Star, RefreshCw,
  AlertCircle, Volume2, RotateCcw, CheckCircle2,
  FileText, Square, Play, Loader2, X, Music, Wrench, Paperclip, MoreHorizontal,
  BookOpen, Brain, ChevronDown, ChevronUp, History, Languages,
  MapPin, Navigation, CheckSquare, Check, ExternalLink, Search, CloudSun,
  Download, LocateFixed
} from 'lucide-react';
import { sounds, blobToDataUrl, transcribeAudioWithApi, resolveCharacterVoiceConfig } from '../utils/audio';
import { ExpandableTextarea } from './ExpandableTextarea';
import { WechatVoiceHoldOverlay } from './WechatVoiceHoldOverlay';
import {
  sendChatMessage, detectAutoMemory, applySillyTavernMacros, parseCharacterRichActions,
  stripBracketedDescriptions, isTranslatableForeignText, translateMessageToChinese, assignBubbleTranslations,
  isValidChineseTranslation, resolveDisplayedBubbleTranslation,
  detectUserImageRequest, buildLocalImagePromptFromTopic, draftImagePromptFromChat, generateImageFromConfig,
  sanitizeLeakedPromptTags, searchAmapPlaces, geocodeAmapPlace, resolveAmapRoute, resolveDestinationCandidates, formatAmapDistance, AmapPlaceResult,
  queryWeather, buildAmapMarkerUrl, buildAmapDirectionUrl,
  splitReplyIntoBubbles, openAmapApp, reverseGeocodeAmap, generateMomentPostContent
} from '../utils/ai';
import {
  isCatNoteAllowed,
  isPureLeakedMetaText,
  resolveEnabledExtraFeatures,
} from '../utils/meowssiah';
import { hexToRgba, compressImageFile } from '../utils/storage';
import { isNaiConfigured } from '../utils/nai';
import { extractWorkbenchArtifacts } from '../utils/workbench';
import { selectBrainMemoriesForPrompt } from '../utils/memory';
import { MEME_STICKERS, MemeStickerCard, findMemeSticker } from '../utils/memes';
import {
  colorWithAlpha,
  resolveComponentStyle,
  resolveRedPacketCardStyle,
  resolveTransferCardStyle,
} from '../utils/themeStyle';
import { copyTextToClipboard, saveExportFile, showAppToast } from '../utils/deviceTransfer';
import { useBackHandler } from '../utils/backNav';
import { ChatQuickApiDrawer } from './ChatQuickApiDrawer';
import { ChatSearchModal } from './ChatSearchModal';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructorLike = new () => SpeechRecognitionInstanceLike;

interface CharReplyRequestOptions {
  stateSnapshot?: AppState;
  appendExtraUserPrompt?: boolean;
  localFallbackText?: string;
  imageUrl?: string;
  referencedWorkbenchIds?: string[];
  chatMode?: PromptMode;
  includeThoughtChain?: boolean;
  prefix?: string;
  forceVoicePrefix?: boolean;
  userRequestedMoment?: boolean;
}

interface CharReplyRequestResult {
  cleanText: string;
  rawText: string;
  imageRequest?: { prompt: string; caption?: string };
  pendingMomentImage?: { postId: string; content: string; imagePrompt?: string };
  momentPosted: boolean;
  deleteMomentDone: boolean;
}

interface Props {
  state: AppState;
  isReplyPending?: boolean;
  externalFallbackNotice?: string | null;
  onDismissExternalFallbackNotice?: () => void;
  onRequestCharacterReply?: (
    targetChar: CharacterCard,
    promptText: string,
    options?: CharReplyRequestOptions
  ) => Promise<CharReplyRequestResult | null>;
  onBackToChatList: () => void;
  onUpdateMessages: (updater: Message[] | ((prev: Message[]) => Message[])) => void;
  onUpdateCharacter?: (char: CharacterCard) => void;
  onAddMemory: (content: string, category: AppState['memories'][0]['category']) => void;
  onOpenSettings?: () => void;
  onStartCall: (type: 'voice' | 'video') => void;
  onOpenTransfer: () => void;
  onOpenRedPacket: (msg: Message) => void;
  onSendRedPacketDialog: () => void;
  onAddFavorite: (msg: Message) => void;
  onBatchAddFavorites?: (msgs: Message[]) => void;
  onUpdateCharacterSnippet?: (lastMsg: string, charId?: string) => void;
  onSaveWorkbenchItems?: (items: WorkbenchItem[]) => void;
  onOpenWorkbench?: () => void;
  onOpenMusic?: () => void;
  onAiMusicAction?: (
    action: 'play' | 'next',
    query: { title: string; artist?: string },
    actorName: string,
    target?: { characterId?: string; groupId?: string }
  ) => void;
  onReinforceMemoryIds?: (ids: string[]) => void;
  onAcceptCharacterTransfer?: (msg: Message) => void;
  onRejectCharacterTransfer?: (msg: Message) => void;
  onSwipeMessage?: (msgId: string, dir: -1 | 1) => Promise<void>;
  onPostCharacterMomentFromChat?: (
    character: CharacterCard,
    content: string,
    imagePrompt?: string,
    options?: { deferImageConfirm?: boolean }
  ) => Promise<string | undefined>;
  onAttachMomentImage?: (postId: string, imageUrl: string) => void;
  onDeleteCharacterMomentFromChat?: (character: CharacterCard, query?: string) => boolean;
  onTruncateAfterMessage?: (msgId: string) => void;
  onAddCustomMeme?: (keyword: string, imageUrl: string) => void;
  onDeleteCustomMeme?: (id: string) => void;
  quotedWorkbenchItem?: WorkbenchItem | null;
  onClearQuotedWorkbenchItem?: () => void;
  onUpdateLastUserLocation?: (loc: NonNullable<AppState['lastUserLocation']>) => void;
  onUpdateApiConfig?: (next: ApiConfig | Partial<ApiConfig>) => void;
  onOpenApiSettings?: () => void;
  onLibraryTouchStart?: (e: React.TouchEvent) => void;
  onLibraryTouchMove?: (e: React.TouchEvent) => void;
  onLibraryTouchEnd?: (e: React.TouchEvent) => void;
  onLibraryTouchCancel?: () => void;
}

function formatChatDividerTime(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return `${hh}:${mm}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate();
  if (isYesterday) return `昨天 ${hh}:${mm}`;
  return `${d.getMonth() + 1}月${d.getDate()}日 ${hh}:${mm}`;
}

export const ChatScreen: React.FC<Props> = ({
  state,
  isReplyPending,
  externalFallbackNotice,
  onDismissExternalFallbackNotice,
  onRequestCharacterReply,
  onBackToChatList,
  onUpdateMessages,
  onUpdateCharacter,
  onAddMemory,
  onOpenSettings,
  onStartCall,
  onOpenTransfer,
  onOpenRedPacket,
  onSendRedPacketDialog,
  onAddFavorite,
  onBatchAddFavorites,
  onUpdateCharacterSnippet,
  onSaveWorkbenchItems,
  onOpenWorkbench,
  onOpenMusic,
  onAiMusicAction,
  onReinforceMemoryIds,
  onAcceptCharacterTransfer,
  onRejectCharacterTransfer,
  onSwipeMessage,
  onPostCharacterMomentFromChat,
  onAttachMomentImage,
  onDeleteCharacterMomentFromChat,
  onTruncateAfterMessage,
  onAddCustomMeme,
  onDeleteCustomMeme,
  quotedWorkbenchItem,
  onClearQuotedWorkbenchItem,
  onUpdateLastUserLocation,
  onUpdateApiConfig,
  onOpenApiSettings,
  onLibraryTouchStart,
  onLibraryTouchMove,
  onLibraryTouchEnd,
  onLibraryTouchCancel,
}) => {
  const { characters, activeCharacterId, messages, theme, userProfile } = state;
  const userName = userProfile?.name || '我';
  const userAvatarText = userProfile?.avatarText || userName[0] || '我';
  const userAvatarUrl = userProfile?.avatarUrl;
  const userAvatarColor = userProfile?.avatarColor || '#60a5fa';
  const character: CharacterCard =
    characters?.find(c => c.id === activeCharacterId) ||
    state.character ||
    characters?.[0] || {
      id: '',
      name: '未命名伴侣',
      avatarColor: '#5B8DEF',
      avatarText: 'TA',
      statusText: '在线',
      userNickname: '你',
      personality: '',
      catchphrase: '',
      taboos: '',
      greeting: '在呢',
      additionalNotes: '',
      roleplayStyle: 'action_brackets',
    };

  const isNovelMode = character.chatDisplayMode === 'novel';
  const showThoughtChain = Boolean(character.showThoughtChain);

  const [inputText, setInputText] = React.useState('');
  const [localTyping, setLocalTyping] = React.useState(false);
  const isTyping = isReplyPending !== undefined ? isReplyPending : localTyping;
  const activeCharIdRef = React.useRef(character.id);
  activeCharIdRef.current = character.id;
  const [toolboxOpen, setToolboxOpen] = React.useState(false);
  const [emojiDrawerOpen, setEmojiDrawerOpen] = React.useState(false);
  const [emojiTab, setEmojiTab] = React.useState<'emoji' | 'meme'>('emoji');
  const [newMemeKeyword, setNewMemeKeyword] = React.useState('');
  const [memeUploadTip, setMemeUploadTip] = React.useState<string | null>(null);
  const memeKeywordInputRef = React.useRef<HTMLInputElement | null>(null);
  const [quickApiDrawerOpen, setQuickApiDrawerOpen] = React.useState(false);
  const [quickApiDragX, setQuickApiDragX] = React.useState(0);
  const [quickApiDragging, setQuickApiDragging] = React.useState(false);
  const quickApiSwipeRef = React.useRef<{
    startX: number;
    startY: number;
    lastX: number;
    lastTime: number;
    vx: number;
    active: boolean;
    locked: boolean;
    drawerW: number;
  } | null>(null);
  const [collapsedThoughts, setCollapsedThoughts] = React.useState<Record<string, boolean>>({});
  const [expandedCatNotes, setExpandedCatNotes] = React.useState<Record<string, boolean>>({});
  const [quoteTarget, setQuoteTarget] = React.useState<MessageQuote | null>(null);
  const [menuState, setMenuState] = React.useState<{ msgId: string; x: number; y: number } | null>(null);
  const activeMenuMsgId = menuState?.msgId || null;
  const setActiveMenuMsgId = React.useCallback((id: string | null) => {
    if (!id) setMenuState(null);
  }, []);
  const [multiSelectMode, setMultiSelectMode] = React.useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = React.useState<Set<string>>(() => new Set());
  const [amapLocationModalOpen, setAmapLocationModalOpen] = React.useState(false);
  const [amapQuery, setAmapQuery] = React.useState('');
  const [amapCity, setAmapCity] = React.useState('');
  const [amapCustomNote, setAmapCustomNote] = React.useState('');
  const [amapResults, setAmapResults] = React.useState<AmapPlaceResult[]>([]);
  const [amapSearching, setAmapSearching] = React.useState(false);
  const [amapSearchError, setAmapSearchError] = React.useState<string | null>(null);
  const [amapLiveLoading, setAmapLiveLoading] = React.useState(false);
  const [amapLiveError, setAmapLiveError] = React.useState<string | null>(null);
  const [amapLivePreview, setAmapLivePreview] = React.useState<{
    name: string;
    address: string;
    city: string;
    lng?: number;
    lat?: number;
  } | null>(null);
  const [amapShowSearchMode, setAmapShowSearchMode] = React.useState(false);
  const [weatherModalOpen, setWeatherModalOpen] = React.useState(false);
  const [weatherCityInput, setWeatherCityInput] = React.useState('北京');
  const [weatherLoading, setWeatherLoading] = React.useState(false);
  const [weatherError, setWeatherError] = React.useState<string | null>(null);
  const [weatherPreview, setWeatherPreview] = React.useState<Message['weatherData'] | null>(null);
  const [activeCallLogMsg, setActiveCallLogMsg] = React.useState<Message | null>(null);
  const [selectTextModalContent, setSelectTextModalContent] = React.useState<string | null>(null);
  const selectTextAreaRef = React.useRef<HTMLTextAreaElement | null>(null);
  const [previewImage, setPreviewImage] = React.useState<string | null>(null);
  const [previewImageLoaded, setPreviewImageLoaded] = React.useState(false);
  const [apiFallbackNotice, setApiFallbackNotice] = React.useState<string | null>(null);
  const activeFallbackNotice = externalFallbackNotice || apiFallbackNotice;
  const [playingVoiceId, setPlayingVoiceId] = React.useState<string | null>(null);
  const [playingSingId, setPlayingSingId] = React.useState<string | null>(null);
  const [expandedSingLyrics, setExpandedSingLyrics] = React.useState<Record<string, boolean>>({});
  const [swipingMsgId, setSwipingMsgId] = React.useState<string | null>(null);
  const [pattedAvatarAnim, setPattedAvatarAnim] = React.useState(false);
  const [pendingTransferModalMsg, setPendingTransferModalMsg] = React.useState<Message | null>(null);
  const [visibleMsgLimit, setVisibleMsgLimit] = React.useState(50);
  const [searchModalOpen, setSearchModalOpen] = React.useState(false);
  const [highlightedMsgId, setHighlightedMsgId] = React.useState<string | null>(null);
  const msgNodeRefs = React.useRef<Record<string, HTMLDivElement | null>>({});
  const highlightTimerRef = React.useRef<number | null>(null);
  const [translatingMsgIds, setTranslatingMsgIds] = React.useState<Record<string, boolean>>({});
  const [failedTranslateMsgIds, setFailedTranslateMsgIds] = React.useState<Record<string, boolean>>({});
  const [imagePromptModal, setImagePromptModal] = React.useState<{
    prompt: string;
    negativePrompt: string;
    caption?: string;
    userRequestText: string;
    targetType?: 'chat' | 'moment';
    momentPostId?: string;
    momentContent?: string;
    isDrafting?: boolean;
    isGenerating?: boolean;
    error?: string | null;
  } | null>(null);

  const resolveDefaultNegativePrompt = React.useCallback(
    (cfg: AppState['apiConfig'] = state.apiConfig) => {
      return cfg.imageNegativePrompt?.trim() || '';
    },
    [state.apiConfig]
  );

  // 我方语音录制与 STT 状态
  const [voiceModeOpen, setVoiceModeOpen] = React.useState(false);
  const [isRecording, setIsRecording] = React.useState(false);
  const [recordSeconds, setRecordSeconds] = React.useState(0);
  const [liveTranscript, setLiveTranscript] = React.useState('');
  const [isTranscribing, setIsTranscribing] = React.useState(false);
  const [pendingVoiceDraft, setPendingVoiceDraft] = React.useState<{
    audioUrl?: string;
    voiceSeconds: number;
    draftText: string;
    notice: string;
  } | null>(null);

  useBackHandler(Boolean(previewImage), () => setPreviewImage(null), 105);
  useBackHandler(amapLocationModalOpen, () => setAmapLocationModalOpen(false), 100);
  useBackHandler(weatherModalOpen, () => setWeatherModalOpen(false), 100);
  useBackHandler(Boolean(activeCallLogMsg), () => setActiveCallLogMsg(null), 100);
  useBackHandler(Boolean(selectTextModalContent), () => setSelectTextModalContent(null), 100);
  useBackHandler(Boolean(imagePromptModal), () => setImagePromptModal(null), 100);
  useBackHandler(Boolean(pendingTransferModalMsg), () => setPendingTransferModalMsg(null), 100);
  useBackHandler(Boolean(pendingVoiceDraft), () => setPendingVoiceDraft(null), 95);
  useBackHandler(multiSelectMode, () => {
    setMultiSelectMode(false);
    setSelectedMsgIds(new Set());
  }, 92);
  useBackHandler(voiceModeOpen, () => setVoiceModeOpen(false), 90);
  useBackHandler(Boolean(menuState), () => setMenuState(null), 85);
  useBackHandler(toolboxOpen || emojiDrawerOpen, () => {
    setToolboxOpen(false);
    setEmojiDrawerOpen(false);
  }, 80);

  const scrollRef = React.useRef<HTMLDivElement | null>(null);
  const composerRef = React.useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = React.useRef<HTMLInputElement | null>(null);
  const memeFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const promptEditedByUserRef = React.useRef<boolean>(false);

  React.useEffect(() => {
    if (!inputText && composerRef.current) {
      composerRef.current.style.height = 'auto';
    }
  }, [inputText]);

  React.useEffect(() => {
    setPreviewImageLoaded(false);
  }, [previewImage]);

  // 头像双击防重触控
  const lastAvatarTapRef = React.useRef<number>(0);
  const lastPokeTimeRef = React.useRef<number>(0);

  // 长按消息菜单控制
  const longPressTimerRef = React.useRef<number | null>(null);
  const longPressStartPosRef = React.useRef<{ x: number; y: number } | null>(null);
  const longPressedMsgIdRef = React.useRef<string | null>(null);

  // 语音录制 Refs
  const mediaRecorderRef = React.useRef<MediaRecorder | null>(null);
  const mediaStreamRef = React.useRef<MediaStream | null>(null);
  const audioChunksRef = React.useRef<Blob[]>([]);
  const speechRecRef = React.useRef<SpeechRecognitionInstanceLike | null>(null);
  const liveTranscriptRef = React.useRef<string>('');
  const recordStartTimeRef = React.useRef<number>(0);
  const recordTimerRef = React.useRef<number | null>(null);
  const cancelRecordRef = React.useRef<boolean>(false);
  const voiceHoldActiveRef = React.useRef<boolean>(false);
  const voiceHoldCancelRef = React.useRef<boolean>(false);
  const voiceHoldStartYRef = React.useRef<number>(0);
  const [voiceHoldCancelUI, setVoiceHoldCancelUI] = React.useState(false);
  const [voiceHoldPressingUI, setVoiceHoldPressingUI] = React.useState(false);

  const characterMessages = React.useMemo(
    () => messages.filter(m => !m.groupId && m.characterId === character.id),
    [messages, character.id]
  );

  const displayedMessages = React.useMemo(
    () => characterMessages.slice(-visibleMsgLimit),
    [characterMessages, visibleMsgLimit]
  );
  const hiddenOlderCount = Math.max(0, characterMessages.length - displayedMessages.length);

  React.useEffect(() => {
    setVisibleMsgLimit(50);
    setApiFallbackNotice(null);
    setMenuState(null);
    setMultiSelectMode(false);
    setSelectedMsgIds(new Set());
    setSearchModalOpen(false);
    setHighlightedMsgId(null);
  }, [character.id]);

  const handleJumpToMessage = React.useCallback(
    (msgId: string) => {
      const idx = characterMessages.findIndex(m => m.id === msgId);
      if (idx === -1) return;
      const neededLimit = characterMessages.length - idx + 6;
      if (neededLimit > visibleMsgLimit) {
        setVisibleMsgLimit(neededLimit);
      }
      setSearchModalOpen(false);
      window.setTimeout(() => {
        const el = msgNodeRefs.current[msgId];
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        setHighlightedMsgId(msgId);
        if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
        highlightTimerRef.current = window.setTimeout(() => {
          setHighlightedMsgId(prev => (prev === msgId ? null : prev));
        }, 1800);
      }, 90);
    },
    [characterMessages, visibleMsgLimit]
  );

  // 手机端弹出软键盘时自动收起“+”工具箱与表情抽屉（若当前聚焦就在抽屉内输入框或快捷API面板内，则绝不收起）
  const maxViewportHRef = React.useRef<number>(typeof window !== 'undefined' ? window.innerHeight : 800);
  React.useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    maxViewportHRef.current = Math.max(maxViewportHRef.current, vv.height);
    const handleViewportResize = () => {
      if (vv.height > maxViewportHRef.current) {
        maxViewportHRef.current = vv.height;
      } else if (vv.height < maxViewportHRef.current - 90) {
        const activeEl = document.activeElement as HTMLElement | null;
        const focusInsideDrawer =
          Boolean(activeEl) &&
          (activeEl === memeKeywordInputRef.current ||
            Boolean(activeEl?.closest?.('[data-ui-component="chatToolboxPanel"]')) ||
            Boolean(activeEl?.closest?.('[data-quick-api-drawer]')));
        if (focusInsideDrawer) return;
        setToolboxOpen(false);
        setEmojiDrawerOpen(false);
      }
    };
    vv.addEventListener('resize', handleViewportResize);
    return () => vv.removeEventListener('resize', handleViewportResize);
  }, []);

  const scrollToBottom = (smooth = true) => {
    if (scrollRef.current) {
      scrollRef.current.scrollTo({
        top: scrollRef.current.scrollHeight,
        behavior: smooth ? 'smooth' : 'auto',
      });
    }
  };

  React.useEffect(() => {
    scrollToBottom(false);
  }, [character.id]);

  React.useEffect(() => {
    scrollToBottom(true);
  }, [characterMessages.length, isTyping]);

  // 清理录音资源
  React.useEffect(() => {
    return () => {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
      try {
        speechRecRef.current?.stop();
      } catch {
        // ignore
      }
      mediaStreamRef.current?.getTracks().forEach(t => t.stop());
    };
  }, []);

  const buildCharReplyMessage = React.useCallback(
    (
      rawReply: string,
      prefix = 'msg_r_',
      thoughtContent?: string,
      extra?: { quickOptions?: string[]; catNotes?: { label: string; content: string }[] }
    ): {
      msgs: Message[];
      snippet: string;
      artifacts: WorkbenchItem[];
      moment?: { content: string; imagePrompt?: string };
      deleteMoment?: string;
      imageRequest?: { prompt: string; caption?: string };
      playMusic?: { title: string; artist?: string };
      nextMusic?: { title: string; artist?: string };
    } => {
      const { cleanText: parsedCleanText, isVoice, hasPoke, memeTag, redPacket, transfer, sing, moment, deleteMoment, imageRequest, amapPois, amapRoutes, weatherCities, translation, playMusic, nextMusic } =
        parseCharacterRichActions(rawReply);
      const isNaturalPureChat = !isNovelMode && (character.roleplayStyle || 'natural') === 'natural';
      const cleanText = isNaturalPureChat
        ? stripBracketedDescriptions(parsedCleanText)
        : parsedCleanText;
      const now = Date.now();
      const msgs: Message[] = [];
      let artifacts: WorkbenchItem[] = [];

      if (hasPoke && !isNovelMode) {
        msgs.push({
          id: `${prefix}pk_${now}`,
          characterId: character.id,
          sender: 'character',
          type: 'poke',
          content: `${character.name || 'TA'} 拍了拍你`,
          timestamp: now,
        });
      }

      if (cleanText) {
        if (isVoice && !isNovelMode) {
          const estimatedSec = Math.max(2, Math.min(25, Math.ceil(cleanText.length / 4)));
          msgs.push({
            id: `${prefix}v_${now}`,
            characterId: character.id,
            sender: 'character',
            type: 'voice',
            content: cleanText,
            thoughtContent,
            voiceSeconds: estimatedSec,
            transcriptVisible: false,
            translatedContent: translation || undefined,
            showTranslation: false,
            timestamp: now + msgs.length,
          });
        } else {
          artifacts = extractWorkbenchArtifacts(cleanText, character);
          const segments = !isNovelMode ? splitReplyIntoBubbles(cleanText) : [cleanText];
          const bubbleTranslations = assignBubbleTranslations(segments, translation, character.voiceLanguage);
          segments.forEach((seg, segIdx) => {
            msgs.push({
              id: `${prefix}${now}${segIdx > 0 ? '_' + segIdx : ''}`,
              characterId: character.id,
              sender: 'character',
              type: 'text',
              content: seg,
              thoughtContent: segIdx === 0 ? thoughtContent : undefined,
              translatedContent: bubbleTranslations[segIdx],
              showTranslation: false,
              timestamp: now + msgs.length,
              attachedWorkbenchIds: segIdx === 0 && artifacts.length > 0 ? artifacts.map(a => a.id) : undefined,
            });
          });
        }
      }

      if (memeTag && !isNovelMode) {
        const matchedCustom = findMemeSticker(memeTag, state.customMemes);
        msgs.push({
          id: `${prefix}m_${now + msgs.length + 1}`,
          characterId: character.id,
          sender: 'character',
          type: 'meme',
          content: `[表情包: ${memeTag}]`,
          memeTag,
          memeImageUrl: matchedCustom.imageUrl,
          thoughtContent: msgs.length === 0 ? thoughtContent : undefined,
          timestamp: now + msgs.length + 1,
        });
      }

      if (redPacket) {
        msgs.push({
          id: `${prefix}rp_${now + 2}`,
          characterId: character.id,
          sender: 'character',
          type: 'red_packet',
          content: `[红包] ¥${redPacket.amount.toFixed(2)} - ${redPacket.wish}`,
          redPacketAmount: redPacket.amount,
          redPacketWish: redPacket.wish,
          redPacketStatus: 'unread',
          timestamp: now + 2,
        });
      }

      if (transfer) {
        msgs.push({
          id: `${prefix}tf_${now + 3}`,
          characterId: character.id,
          sender: 'character',
          type: 'transfer',
          content: `[转账] ¥${transfer.amount.toFixed(2)} - ${transfer.remark}`,
          transferAmount: transfer.amount,
          transferRemark: transfer.remark,
          transferStatus: 'pending',
          timestamp: now + 3,
        });
      }

      if (sing) {
        msgs.push({
          id: `${prefix}sing_${now + 4}`,
          characterId: character.id,
          sender: 'character',
          type: 'sing',
          content: sing.lyrics,
          singTitle: sing.title,
          singStyle: sing.style,
          thoughtContent: msgs.length === 0 ? thoughtContent : undefined,
          timestamp: now + 4,
        });
      }

      if (amapPois && amapPois.length > 0) {
        amapPois.forEach((poi, idx) => {
          msgs.push({
            id: `${prefix}loc_${now + 10 + idx}`,
            characterId: character.id,
            sender: 'character',
            type: 'location',
            content: `[定位] ${poi.name}${poi.address ? ` · ${poi.address}` : ''}`,
            locationData: {
              name: poi.name,
              address: poi.address || poi.city,
              city: poi.city,
              note: poi.note,
            },
            timestamp: now + 10 + idx,
          });
        });
      }

      if (amapRoutes && amapRoutes.length > 0) {
        amapRoutes.forEach((route, idx) => {
          msgs.push({
            id: `${prefix}route_${now + 20 + idx}`,
            characterId: character.id,
            sender: 'character',
            type: 'amap_route',
            content: `[导航] ${route.origin} → ${route.destination}`,
            routeData: {
              title: route.title || `${route.origin} → ${route.destination}`,
              origin: route.origin,
              destination: route.destination,
              mode: route.mode,
              note: route.note,
            },
            timestamp: now + 20 + idx,
          });
        });
      }

      if (weatherCities && weatherCities.length > 0) {
        weatherCities.forEach((cityName, idx) => {
          msgs.push({
            id: `${prefix}wth_${now + 30 + idx}`,
            characterId: character.id,
            sender: 'character',
            type: 'weather',
            content: `[天气查询] ${cityName}`,
            weatherData: {
              city: cityName,
              condition: '查询中...',
              tempC: 0,
              queriedAt: now,
            },
            timestamp: now + 30 + idx,
          });
        });
      }

      if (moment && msgs.length === 0) {
        msgs.push({
          id: `${prefix}mom_${now + 5}`,
          characterId: character.id,
          sender: 'character',
          type: 'text',
          content: '刚发好一条新朋友圈，快去看看吧~',
          thoughtContent,
          timestamp: now + 5,
        });
      } else if (deleteMoment && msgs.length === 0) {
        msgs.push({
          id: `${prefix}delmom_${now + 5}`,
          characterId: character.id,
          sender: 'character',
          type: 'text',
          content: '刚把那条朋友圈删掉啦。',
          thoughtContent,
          timestamp: now + 5,
        });
      } else if (imageRequest && msgs.length === 0) {
        msgs.push({
          id: `${prefix}imgprep_${now + 5}`,
          characterId: character.id,
          sender: 'character',
          type: 'text',
          content: imageRequest.caption ? `给你看看「${imageRequest.caption}」~` : '拍好啦，给你看看~',
          thoughtContent,
          timestamp: now + 5,
        });
      } else if (msgs.length === 0) {
        msgs.push({
          id: `${prefix}${now}`,
          characterId: character.id,
          sender: 'character',
          type: 'text',
          content: '嗯哼。',
          thoughtContent,
          timestamp: now,
        });
      }

      const snippet = sing
        ? `[唱歌] 《${sing.title}》`
        : weatherCities && weatherCities.length > 0
          ? `[天气] ${weatherCities[0]}`
          : amapRoutes && amapRoutes.length > 0
            ? `[导航] ${amapRoutes[0].destination}`
            : amapPois && amapPois.length > 0
              ? `[定位] ${amapPois[0].name}`
              : transfer
                ? `[转账] ¥${transfer.amount.toFixed(2)}`
                : redPacket
                  ? `[红包] ${redPacket.wish}`
                  : moment && !cleanText
                    ? `[朋友圈] ${moment.content.slice(0, 24)}`
                    : imageRequest && !cleanText
                      ? `[准备发图] ${imageRequest.caption || '待确认生成'}`
                      : isVoice && !isNovelMode
                        ? `[语音] ${cleanText}`
                        : memeTag && !cleanText
                          ? `[表情包] ${memeTag}`
                          : cleanText || (hasPoke ? `${character.name || 'TA'} 拍了拍你` : '嗯哼。');

      if ((extra?.quickOptions?.length || extra?.catNotes?.length) && msgs.length > 0) {
        const lastIdx = msgs.length - 1;
        msgs[lastIdx] = {
          ...msgs[lastIdx],
          ...(extra.quickOptions?.length ? { quickOptions: extra.quickOptions } : {}),
          ...(extra.catNotes?.length ? { catNotes: extra.catNotes } : {}),
        };
      }

      return { msgs, snippet, artifacts, moment, deleteMoment, imageRequest, playMusic, nextMusic };
    },
    [character, isNovelMode, state.customMemes]
  );

  const applyCharReplyResult = React.useCallback(
    (
      rawText: string,
      prefix = 'msg_r_',
      thoughtContent?: string,
      userRequestText?: string,
      extra?: { quickOptions?: string[]; catNotes?: { label: string; content: string }[] }
    ) => {
      const { msgs, snippet, artifacts, moment, deleteMoment, imageRequest, playMusic, nextMusic } = buildCharReplyMessage(
        rawText,
        prefix,
        thoughtContent,
        extra
      );
      if (artifacts.length > 0) {
        onSaveWorkbenchItems?.(artifacts);
      }
      onUpdateMessages(prev => [...prev, ...msgs]);
      onUpdateCharacterSnippet?.(snippet);
      if (playMusic && onAiMusicAction) {
        onAiMusicAction('play', playMusic, character.name || 'TA', { characterId: character.id });
      }
      if (nextMusic && onAiMusicAction) {
        onAiMusicAction('next', nextMusic, character.name || 'TA', { characterId: character.id });
      }

      // 异步补全坐标/路程与实时天气数据
      const amapKey = state.apiConfig.amapKey?.trim() || '';
      msgs.forEach(m => {
        if (m.type === 'weather' && m.weatherData) {
          void queryWeather(m.weatherData.city, amapKey).then(res => {
            if (!res.ok || !res.weather) return;
            const w = res.weather;
            onUpdateMessages(prev =>
              prev.map(item =>
                item.id === m.id
                  ? {
                      ...item,
                      content: `[实时天气] ${w.city} ${w.condition} ${w.tempC}°C`,
                      weatherData: w,
                    }
                  : item
              )
            );
          });
        } else if (m.type === 'location' && m.locationData && !m.locationData.lng) {
          const refOrigin = state.lastUserLocation
            ? {
                lng: state.lastUserLocation.lng,
                lat: state.lastUserLocation.lat,
                city: state.lastUserLocation.city,
              }
            : undefined;
          void geocodeAmapPlace(amapKey, m.locationData.name, m.locationData.city || refOrigin?.city, refOrigin).then(geo => {
            if (!geo) return;
            onUpdateMessages(prev =>
              prev.map(item =>
                item.id === m.id && item.locationData
                  ? {
                      ...item,
                      locationData: {
                        ...item.locationData,
                        address: geo.formattedAddress || item.locationData.address,
                        lat: geo.lat,
                        lng: geo.lng,
                        city: geo.city || item.locationData.city,
                      },
                    }
                  : item
              )
            );
          });
        } else if (m.type === 'amap_route' && m.routeData && !m.routeData.distanceMeters && !m.routeData.pendingConfirmation) {
          const refOrigin = state.lastUserLocation
            ? {
                lng: state.lastUserLocation.lng,
                lat: state.lastUserLocation.lat,
                city: state.lastUserLocation.city,
              }
            : undefined;
          void resolveDestinationCandidates(amapKey, m.routeData.destination, refOrigin).then(candRes => {
            if (candRes.needsConfirmation && candRes.candidates.length > 0) {
              onUpdateMessages(prev =>
                prev.map(item =>
                  item.id === m.id && item.routeData
                    ? {
                        ...item,
                        routeData: {
                          ...item.routeData,
                          userOriginCoord:
                            refOrigin?.lng !== undefined && refOrigin?.lat !== undefined
                              ? `${refOrigin.lng},${refOrigin.lat}`
                              : item.routeData.userOriginCoord,
                          pendingConfirmation: true,
                          confirmationNote: candRes.confirmationNote,
                          candidates: candRes.candidates.map(p => ({
                            id: p.id,
                            name: p.name,
                            address: p.address,
                            pname: p.pname,
                            cityname: p.cityname,
                            adname: p.adname,
                            lng: p.lng,
                            lat: p.lat,
                            distanceMeters: p.distanceMeters,
                            type: p.type,
                          })),
                        },
                      }
                    : item
                )
              );
              return;
            }
            if (!amapKey) return;
            const single = candRes.candidates[0];
            const confirmedCoord =
              single && single.lng !== undefined && single.lat !== undefined
                ? `${single.lng},${single.lat}`
                : undefined;
            void resolveAmapRoute(
              amapKey,
              m.routeData!.origin,
              single?.name || m.routeData!.destination,
              m.routeData!.mode,
              refOrigin,
              confirmedCoord
            ).then(r => {
              if (!r) return;
              onUpdateMessages(prev =>
                prev.map(item =>
                  item.id === m.id && item.routeData
                    ? {
                        ...item,
                        routeData: {
                          ...item.routeData,
                          destination: single?.name || item.routeData.destination,
                          distanceMeters: r.distanceMeters,
                          durationSeconds: r.durationSeconds,
                          originCoord: r.originCoord,
                          destCoord: r.destCoord,
                          steps: r.steps,
                          pendingConfirmation: false,
                        },
                      }
                    : item
                )
              );
            });
          });
        }
      });

      if (moment && onPostCharacterMomentFromChat) {
        const shouldDeferConfirm = Boolean(userRequestText && /(发|写|发个|发条|发一条|发布|更新).*?(朋友圈|动态)|朋友圈.*?(发|写|更新|测试)/.test(userRequestText) && !/(删除|删掉|移除|撤回|别发|不用发|不要发)/.test(userRequestText));
        void onPostCharacterMomentFromChat(character, moment.content, moment.imagePrompt, {
          deferImageConfirm: shouldDeferConfirm,
        }).then(postId => {
          if (!shouldDeferConfirm || !postId) return;
          const wantsImg =
            Boolean(moment.imagePrompt?.trim()) ||
            Boolean(userRequestText && (/(带图|配图|发图|晒图|晒照|照片|自拍|图片|拍张|发张|画|生图|九宫格)/.test(userRequestText) || detectUserImageRequest(userRequestText)));
          if (!wantsImg) return;
          const localDraft = buildLocalImagePromptFromTopic(
            userRequestText || moment.content,
            character,
            isNovelMode ? 'novel' : 'wechat',
            { apiConfig: state.apiConfig }
          );
          const hasMomentPrompt = Boolean(moment.imagePrompt?.trim());
          const canDraftWithApi =
            !hasMomentPrompt &&
            state.apiConfig.mode === 'api' &&
            Boolean(state.apiConfig.chatEndpoint);
          promptEditedByUserRef.current = false;
          setImagePromptModal({
            prompt: moment.imagePrompt?.trim() || localDraft.prompt,
            negativePrompt: resolveDefaultNegativePrompt(state.apiConfig),
            caption: moment.content.slice(0, 36),
            userRequestText: userRequestText || moment.content,
            targetType: 'moment',
            momentPostId: postId,
            momentContent: moment.content,
            isDrafting: canDraftWithApi,
            isGenerating: false,
            error: null,
          });
          if (canDraftWithApi) {
            void draftImagePromptFromChat(
              state,
              userRequestText || moment.content,
              character,
              moment.content,
              isNovelMode ? 'novel' : 'wechat'
            )
              .then(drafted => {
                setImagePromptModal(prev => {
                  if (!prev || prev.targetType !== 'moment' || prev.momentPostId !== postId) {
                    return prev;
                  }
                  return {
                    ...prev,
                    prompt: promptEditedByUserRef.current ? prev.prompt : drafted.prompt || prev.prompt,
                    caption: drafted.caption || prev.caption,
                    isDrafting: false,
                  };
                });
              })
              .catch(() => {
                setImagePromptModal(prev =>
                  prev && prev.targetType === 'moment' && prev.momentPostId === postId
                    ? { ...prev, isDrafting: false }
                    : prev
                );
              });
          }
        });
      }
      if (deleteMoment && onDeleteCharacterMomentFromChat) {
        onDeleteCharacterMomentFromChat(character, deleteMoment);
      }
      if (imageRequest && !moment) {
        promptEditedByUserRef.current = false;
        setImagePromptModal({
          prompt: imageRequest.prompt,
          negativePrompt: resolveDefaultNegativePrompt(state.apiConfig),
          caption: imageRequest.caption,
          userRequestText: userRequestText || imageRequest.caption || '',
          targetType: 'chat',
          isDrafting: false,
          isGenerating: false,
          error: null,
        });
      }
      return {
        hasMoment: Boolean(moment),
        hasDeleteMoment: Boolean(deleteMoment),
        hasImageRequest: Boolean(imageRequest),
      };
    },
    [buildCharReplyMessage, onSaveWorkbenchItems, onUpdateMessages, onUpdateCharacterSnippet, onPostCharacterMomentFromChat, onDeleteCharacterMomentFromChat, character, isNovelMode, state, resolveDefaultNegativePrompt]
  );

  const openFallbackImagePromptModal = React.useCallback(
    (stateSnapshot: AppState, userText: string, aiReplyCleanText?: string) => {
      const chatMode = isNovelMode ? 'novel' : 'wechat';
      const localDraft = buildLocalImagePromptFromTopic(userText, character, chatMode, {
        apiConfig: stateSnapshot.apiConfig,
      });
      const canDraftWithApi =
        stateSnapshot.apiConfig.mode === 'api' && Boolean(stateSnapshot.apiConfig.chatEndpoint);

      // 生图提示词草拟属于独立任务，不计入单次聊天请求；先展示本地草稿并异步调用接口润色
      promptEditedByUserRef.current = false;
      setImagePromptModal({
        prompt: localDraft.prompt,
        negativePrompt: resolveDefaultNegativePrompt(stateSnapshot.apiConfig),
        caption: localDraft.caption,
        userRequestText: userText,
        targetType: 'chat',
        isDrafting: canDraftWithApi,
        isGenerating: false,
        error: null,
      });

      if (canDraftWithApi) {
        void draftImagePromptFromChat(stateSnapshot, userText, character, aiReplyCleanText, chatMode)
          .then(drafted => {
            setImagePromptModal(prev => {
              if (!prev || prev.targetType !== 'chat' || prev.userRequestText !== userText) {
                return prev;
              }
              return {
                ...prev,
                prompt: promptEditedByUserRef.current ? prev.prompt : drafted.prompt || prev.prompt,
                caption: drafted.caption || prev.caption,
                isDrafting: false,
              };
            });
          })
          .catch(() => {
            setImagePromptModal(prev =>
              prev && prev.targetType === 'chat' && prev.userRequestText === userText
                ? { ...prev, isDrafting: false }
                : prev
            );
          });
      }
    },
    [character, isNovelMode, resolveDefaultNegativePrompt]
  );

  // 发送常规文本
  const handleSendText = async (textToSend?: string) => {
    const rawTyped = (textToSend ?? inputText).trim();
    if (!rawTyped && !quotedWorkbenchItem) return;
    const text = rawTyped || `请看我引用的库材料《${quotedWorkbenchItem?.title}》`;
    const targetChar = character;

    sounds.playSend();
    setInputText('');
    setEmojiDrawerOpen(false);
    setToolboxOpen(false);

    const activeRefIds = quotedWorkbenchItem ? [quotedWorkbenchItem.id] : undefined;
    const memoryDetected = detectAutoMemory(text);
    if (memoryDetected) {
      onAddMemory(memoryDetected, '约定');
    }

    if (state.apiConfig.enableEbbinghausMemory !== false && onReinforceMemoryIds) {
      const charMems = state.memories.filter(
        m => m.characterId === targetChar.id || m.characterId === 'global'
      );
      const { cueActivatedIds } = selectBrainMemoriesForPrompt(
        charMems,
        text,
        state.apiConfig.maxMemoryCount || 30,
        true
      );
      if (cueActivatedIds.length > 0) {
        onReinforceMemoryIds(cueActivatedIds);
      }
    }

    const userMessage: Message = {
      id: 'msg_' + Date.now(),
      characterId: targetChar.id,
      sender: 'user',
      type: 'text',
      content: text,
      timestamp: Date.now(),
      quote: quoteTarget || undefined,
      attachedWorkbenchIds: activeRefIds,
    };

    const appended: Message[] = [userMessage];
    if (memoryDetected) {
      appended.push({
        id: 'sys_' + (Date.now() + 1),
        characterId: targetChar.id,
        sender: 'system',
        type: 'text',
        content: `已将「${memoryDetected}」存入长期记忆`,
        timestamp: Date.now() + 1,
      });
    }

    const newMessagesSnapshot = [...messages, ...appended];
    onUpdateMessages(prev => [...prev, ...appended]);
    onUpdateCharacterSnippet?.(text, targetChar.id);
    setQuoteTarget(null);
    onClearQuotedWorkbenchItem?.();
    setApiFallbackNotice(null);

    const userRequestedMoment =
      /(发|写|发个|发条|发一条|发布|更新).*?(朋友圈|动态)|朋友圈.*?(发|写|更新|测试)/.test(text) &&
      !/(删除|删掉|移除|撤回|别发|不用发|不要发)/.test(text);
    const userRequestedImage = detectUserImageRequest(text);
    const userRequestedMomentWithImage =
      userRequestedMoment &&
      (/(带图|配图|发图|晒图|晒照|照片|自拍|图片|拍张|发张|画|生图|九宫格)/.test(text) || userRequestedImage);
    const stateForAi: AppState = { ...state, messages: newMessagesSnapshot };

    if (onRequestCharacterReply) {
      const res = await onRequestCharacterReply(targetChar, text, {
        stateSnapshot: stateForAi,
        referencedWorkbenchIds: activeRefIds,
        chatMode: isNovelMode ? 'novel' : 'wechat',
        includeThoughtChain: showThoughtChain,
        prefix: 'msg_r_',
        userRequestedMoment,
      });
      if (res && activeCharIdRef.current === targetChar.id) {
        if (
          res.pendingMomentImage &&
          (res.pendingMomentImage.imagePrompt?.trim() || userRequestedMomentWithImage)
        ) {
          const pendingPostId = res.pendingMomentImage.postId;
          const pendingContent = res.pendingMomentImage.content;
          const existingPrompt = res.pendingMomentImage.imagePrompt?.trim() || '';
          const localDraft = buildLocalImagePromptFromTopic(
            text || pendingContent,
            targetChar,
            isNovelMode ? 'novel' : 'wechat',
            { apiConfig: stateForAi.apiConfig }
          );
          const canDraftWithApi =
            !existingPrompt &&
            stateForAi.apiConfig.mode === 'api' &&
            Boolean(stateForAi.apiConfig.chatEndpoint);
          promptEditedByUserRef.current = false;
          setImagePromptModal({
            prompt: existingPrompt || localDraft.prompt,
            negativePrompt: resolveDefaultNegativePrompt(stateForAi.apiConfig),
            caption: pendingContent.slice(0, 36),
            userRequestText: text || pendingContent,
            targetType: 'moment',
            momentPostId: pendingPostId,
            momentContent: pendingContent,
            isDrafting: canDraftWithApi,
            isGenerating: false,
            error: null,
          });
          if (canDraftWithApi) {
            void draftImagePromptFromChat(
              stateForAi,
              text || pendingContent,
              targetChar,
              pendingContent,
              isNovelMode ? 'novel' : 'wechat'
            )
              .then(drafted => {
                setImagePromptModal(prev => {
                  if (!prev || prev.targetType !== 'moment' || prev.momentPostId !== pendingPostId) {
                    return prev;
                  }
                  return {
                    ...prev,
                    prompt: promptEditedByUserRef.current ? prev.prompt : drafted.prompt || prev.prompt,
                    caption: drafted.caption || prev.caption,
                    isDrafting: false,
                  };
                });
              })
              .catch(() => {
                setImagePromptModal(prev =>
                  prev && prev.targetType === 'moment' && prev.momentPostId === pendingPostId
                    ? { ...prev, isDrafting: false }
                    : prev
                );
              });
          }
        } else if (res.imageRequest) {
          promptEditedByUserRef.current = false;
          setImagePromptModal({
            prompt: res.imageRequest.prompt,
            negativePrompt: resolveDefaultNegativePrompt(stateForAi.apiConfig),
            caption: res.imageRequest.caption,
            userRequestText: text || res.imageRequest.caption || '',
            targetType: 'chat',
            isDrafting: false,
            isGenerating: false,
            error: null,
          });
        } else if (userRequestedImage && !userRequestedMoment) {
          openFallbackImagePromptModal(stateForAi, text, res.cleanText);
        }
      }
      return;
    }

    setLocalTyping(true);
    const thinkingDelay = state.apiConfig.mode === 'api' ? 150 : Math.floor(Math.random() * 450) + 650;

    try {
      const replyData = await sendChatMessage(stateForAi, text, {
        referencedWorkbenchIds: activeRefIds,
        chatMode: isNovelMode ? 'novel' : 'wechat',
        includeThoughtChain: showThoughtChain,
      });

      const parsedCheck = parseCharacterRichActions(replyData.text);

      setTimeout(() => {
        setLocalTyping(false);
        sounds.playReceive();

        const applied = applyCharReplyResult(replyData.text, 'msg_r_', replyData.thoughtContent, text, {
          quickOptions: replyData.quickOptions,
          catNotes: replyData.catNotes,
        });

        if (
          userRequestedMoment &&
          !parsedCheck.moment &&
          !parsedCheck.deleteMoment &&
          onPostCharacterMomentFromChat
        ) {
          void generateMomentPostContent(stateForAi, targetChar, { skipImage: true })
            .then(async gen => {
              if (!gen?.text?.trim()) return;
              const postContent = gen.text.trim();
              const postId = await onPostCharacterMomentFromChat(
                targetChar,
                postContent,
                gen.imagePrompt,
                { deferImageConfirm: true }
              );
              if (
                postId &&
                activeCharIdRef.current === targetChar.id &&
                (gen.imagePrompt?.trim() || userRequestedMomentWithImage)
              ) {
                const existingPrompt = gen.imagePrompt?.trim() || '';
                const localDraft = buildLocalImagePromptFromTopic(
                  text || postContent,
                  targetChar,
                  isNovelMode ? 'novel' : 'wechat',
                  { apiConfig: stateForAi.apiConfig }
                );
                const canDraftWithApi =
                  !existingPrompt &&
                  stateForAi.apiConfig.mode === 'api' &&
                  Boolean(stateForAi.apiConfig.chatEndpoint);
                promptEditedByUserRef.current = false;
                setImagePromptModal({
                  prompt: existingPrompt || localDraft.prompt,
                  negativePrompt: resolveDefaultNegativePrompt(stateForAi.apiConfig),
                  caption: postContent.slice(0, 36),
                  userRequestText: text || postContent,
                  targetType: 'moment',
                  momentPostId: postId,
                  momentContent: postContent,
                  isDrafting: canDraftWithApi,
                  isGenerating: false,
                  error: null,
                });
                if (canDraftWithApi) {
                  void draftImagePromptFromChat(
                    stateForAi,
                    text || postContent,
                    targetChar,
                    postContent,
                    isNovelMode ? 'novel' : 'wechat'
                  )
                    .then(drafted => {
                      setImagePromptModal(prev => {
                        if (!prev || prev.targetType !== 'moment' || prev.momentPostId !== postId) {
                          return prev;
                        }
                        return {
                          ...prev,
                          prompt: promptEditedByUserRef.current
                            ? prev.prompt
                            : drafted.prompt || prev.prompt,
                          caption: drafted.caption || prev.caption,
                          isDrafting: false,
                        };
                      });
                    })
                    .catch(() => {
                      setImagePromptModal(prev =>
                        prev && prev.targetType === 'moment' && prev.momentPostId === postId
                          ? { ...prev, isDrafting: false }
                          : prev
                      );
                    });
                }
              }
            })
            .catch(() => {
              // 独立朋友圈生成失败时不阻断聊天
            });
        }

        if (userRequestedImage && !userRequestedMoment && !applied.hasImageRequest) {
          openFallbackImagePromptModal(stateForAi, text, parsedCheck.cleanText);
        }

        if (replyData.source === 'local_fallback' && replyData.errorMessage) {
          setApiFallbackNotice(`已回退本地对话 (${replyData.errorMessage})`);
        }
      }, thinkingDelay);
    } catch {
      setLocalTyping(false);
    }
  };

  // 确认调用画图 API 生成图片（支持发送到聊天，或配图到用户要求发布的朋友圈）
  const handleConfirmGenerateImage = async () => {
    if (!imagePromptModal || imagePromptModal.isGenerating) return;
    const cleanPrompt = imagePromptModal.prompt.trim();
    if (!cleanPrompt) {
      setImagePromptModal(prev => (prev ? { ...prev, error: '请先填写生图提示词' } : null));
      return;
    }

    const targetChar = character;
    const isMomentTarget =
      imagePromptModal.targetType === 'moment' && Boolean(imagePromptModal.momentPostId);
    const momentPostId = imagePromptModal.momentPostId;

    setImagePromptModal(prev => (prev ? { ...prev, isGenerating: true, error: null } : null));
    const res = await generateImageFromConfig(cleanPrompt, state.apiConfig, {
      negativePrompt: imagePromptModal.negativePrompt,
    });
    if (res.imageUrl) {
      sounds.playReceive();
      if (isMomentTarget && momentPostId) {
        onAttachMomentImage?.(momentPostId, res.imageUrl);
        window.dispatchEvent(new CustomEvent('weimian-toast', { detail: '朋友圈配图已生成并附上' }));
      } else {
        const generatedMsg: Message = {
          id: 'msg_genimg_' + Date.now(),
          characterId: targetChar.id,
          sender: 'character',
          type: 'image',
          content: '[图片]',
          imageUrl: res.imageUrl,
          timestamp: Date.now(),
        };
        onUpdateMessages(prev => [...prev, generatedMsg]);
        onUpdateCharacterSnippet?.('[图片]', targetChar.id);
      }
      setImagePromptModal(null);
    } else {
      setImagePromptModal(prev =>
        prev
          ? {
              ...prev,
              isGenerating: false,
              error: res.error || '生成失败，请检查画图 API 设置或更换提示词重试',
            }
          : null
      );
    }
  };

  const handleRedraftImagePrompt = async () => {
    if (!imagePromptModal || imagePromptModal.isDrafting || imagePromptModal.isGenerating) return;
    setImagePromptModal(prev => (prev ? { ...prev, isDrafting: true, error: null } : null));
    try {
      const next = await draftImagePromptFromChat(
        state,
        imagePromptModal.userRequestText || imagePromptModal.caption || imagePromptModal.prompt,
        character,
        undefined,
        isNovelMode ? 'novel' : 'wechat'
      );
      setImagePromptModal(prev =>
        prev
          ? {
              ...prev,
              prompt: next.prompt || prev.prompt,
              caption: next.caption || prev.caption,
              isDrafting: false,
            }
          : null
      );
    } catch {
      setImagePromptModal(prev => (prev ? { ...prev, isDrafting: false } : null));
    }
  };

  // 发送微信表情包（支持内置热梗与用户自定义上传表情包）
  const handleSendMeme = async (tag: string, customImageUrl?: string) => {
    const cleanTag = tag.trim();
    if (!cleanTag) return;
    const targetChar = character;
    sounds.playSend();
    setEmojiDrawerOpen(false);
    setToolboxOpen(false);

    const matchedCustom = customImageUrl ? undefined : findMemeSticker(cleanTag, state.customMemes).imageUrl;
    const memeMsg: Message = {
      id: 'msg_meme_' + Date.now(),
      characterId: targetChar.id,
      sender: 'user',
      type: 'meme',
      content: `[表情包: ${cleanTag}]`,
      memeTag: cleanTag,
      memeImageUrl: customImageUrl || matchedCustom,
      timestamp: Date.now(),
    };
    const nextSnapshot = [...messages, memeMsg];
    onUpdateMessages(prev => [...prev, memeMsg]);
    onUpdateCharacterSnippet?.(`[表情包] ${cleanTag}`, targetChar.id);
    setApiFallbackNotice(null);

    const prompt = `玩家给你发了一个微信表情包「${cleanTag}」。请用符合人设的语气接住这个梗或自然回应，也可以回发一个 [MEME:关键词] 表情包。`;
    if (onRequestCharacterReply) {
      await onRequestCharacterReply(targetChar, prompt, {
        stateSnapshot: { ...state, messages: nextSnapshot },
        appendExtraUserPrompt: true,
        chatMode: isNovelMode ? 'novel' : 'wechat',
        includeThoughtChain: showThoughtChain,
        prefix: 'msg_rm_',
      });
      return;
    }

    setLocalTyping(true);
    try {
      const replyData = await sendChatMessage(
        { ...state, messages: nextSnapshot },
        prompt,
        {
          appendExtraUserPrompt: true,
          chatMode: isNovelMode ? 'novel' : 'wechat',
          includeThoughtChain: showThoughtChain,
        }
      );
      const delay = state.apiConfig.mode === 'api' ? 150 : 750;
      setTimeout(() => {
        setLocalTyping(false);
        sounds.playReceive();
        applyCharReplyResult(replyData.text, 'msg_rm_', replyData.thoughtContent, undefined, {
          quickOptions: replyData.quickOptions,
          catNotes: replyData.catNotes,
        });
      }, delay);
    } catch {
      setLocalTyping(false);
    }
  };

  // 发送图片（联网模式直接调用 API，支持多模态识图并带纯文本自动降级）
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const targetChar = character;

    try {
      const base64 = await compressImageFile(file, 1080, 0.82);
      sounds.playSend();

      const imgMessage: Message = {
        id: 'msg_img_' + Date.now(),
        characterId: targetChar.id,
        sender: 'user',
        type: 'image',
        content: '[图片]',
        imageUrl: base64,
        timestamp: Date.now(),
      };

      const updatedSnapshot = [...messages, imgMessage];
      onUpdateMessages(prev => [...prev, imgMessage]);
      onUpdateCharacterSnippet?.('[图片]', targetChar.id);
      setToolboxOpen(false);
      setApiFallbackNotice(null);

      const localReplies = [
        `（仔细看了一眼你发的照片）拍得真好看。这是你刚刚拍的吗？`,
        `好看！偷偷长按保存到相册里了。`,
        `突然发照片过来，是在想我吗？（笑）`,
        `真有生活气息，好想马上飞过去陪在你身边。`,
      ];
      const localPick = localReplies[Math.floor(Math.random() * localReplies.length)];
      const prompt = '玩家刚刚在微信上给你发来一张照片，请用符合人设的微信语气自然夸奖或回应（15~70字）。';

      if (onRequestCharacterReply) {
        await onRequestCharacterReply(targetChar, prompt, {
          stateSnapshot: { ...state, messages: updatedSnapshot },
          imageUrl: base64,
          appendExtraUserPrompt: true,
          localFallbackText: localPick,
          chatMode: isNovelMode ? 'novel' : 'wechat',
          includeThoughtChain: showThoughtChain,
          prefix: 'msg_r_',
        });
        return;
      }

      setLocalTyping(true);
      try {
        const replyData = await sendChatMessage(
          { ...state, messages: updatedSnapshot },
          prompt,
          {
            imageUrl: base64,
            appendExtraUserPrompt: true,
            localFallbackText: localPick,
            chatMode: isNovelMode ? 'novel' : 'wechat',
            includeThoughtChain: showThoughtChain,
          }
        );
        const delay = state.apiConfig.mode === 'api' ? 150 : 900;
        setTimeout(() => {
          setLocalTyping(false);
          sounds.playReceive();
          applyCharReplyResult(replyData.text, 'msg_r_', replyData.thoughtContent);
          if (replyData.source === 'local_fallback' && replyData.errorMessage) {
            setApiFallbackNotice(`已回退本地对话 (${replyData.errorMessage})`);
          }
        }, delay);
      } catch {
        setLocalTyping(false);
      }
    } catch {
      setLocalTyping(false);
    }
  };

  // 点击两下头像拍一拍（统一 Pointer 事件，保证点击两下只触发一次拍一拍）
  const handlePoke = async () => {
    const targetChar = character;
    sounds.playSend();
    setPattedAvatarAnim(true);
    setTimeout(() => setPattedAvatarAnim(false), 350);

    const pokeMsg: Message = {
      id: 'poke_' + Date.now(),
      characterId: targetChar.id,
      sender: 'user',
      type: 'poke',
      content: `你拍了拍 "${targetChar.name || 'TA'}" 的脑袋`,
      timestamp: Date.now(),
    };

    const updatedSnapshot = [...messages, pokeMsg];
    onUpdateMessages(prev => [...prev, pokeMsg]);
    setApiFallbackNotice(null);

    const localReplies = [
      `（被拍了拍脑袋，转过头看你）干嘛突然拍我？${targetChar.catchphrase ? `${targetChar.catchphrase}，` : ''}想我了就直说嘛。`,
      `（也反手拍了拍你的头像）礼尚往来，抓到你了。`,
      `别闹~ 手痒了是不是？过来让我捏一下脸。`,
    ];
    const localPick = localReplies[Math.floor(Math.random() * localReplies.length)];
    const prompt = `玩家刚刚在微信里点两下你的头像拍了拍你（系统提示：${pokeMsg.content}）。请符合人设自然傲娇或温柔地回应一句话（15~60字）。`;

    if (onRequestCharacterReply) {
      await onRequestCharacterReply(targetChar, prompt, {
        stateSnapshot: { ...state, messages: updatedSnapshot },
        appendExtraUserPrompt: true,
        localFallbackText: localPick,
        chatMode: isNovelMode ? 'novel' : 'wechat',
        includeThoughtChain: showThoughtChain,
        prefix: 'msg_r_',
      });
      return;
    }

    setLocalTyping(true);
    try {
      const replyData = await sendChatMessage(
        { ...state, messages: updatedSnapshot },
        prompt,
        {
          appendExtraUserPrompt: true,
          localFallbackText: localPick,
          chatMode: isNovelMode ? 'novel' : 'wechat',
          includeThoughtChain: showThoughtChain,
        }
      );

      const delay = state.apiConfig.mode === 'api' ? 150 : 800;
      setTimeout(() => {
        setLocalTyping(false);
        sounds.playReceive();
        applyCharReplyResult(replyData.text, 'msg_r_', replyData.thoughtContent);
        if (replyData.source === 'local_fallback' && replyData.errorMessage) {
          setApiFallbackNotice(`已回退本地对话 (${replyData.errorMessage})`);
        }
      }, delay);
    } catch {
      setLocalTyping(false);
    }
  };

  const handleAvatarPointerUp = (e: React.PointerEvent, isUser: boolean) => {
    if (isUser) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();

    const now = Date.now();
    if (now - lastPokeTimeRef.current < 700) {
      lastAvatarTapRef.current = 0;
      return;
    }

    if (lastAvatarTapRef.current > 0 && now - lastAvatarTapRef.current <= 380) {
      lastAvatarTapRef.current = 0;
      lastPokeTimeRef.current = now;
      handlePoke();
    } else {
      lastAvatarTapRef.current = now;
    }
  };

  // 发送用户语音条并让角色识别回复
  const finalizeAndSendUserVoice = async (
    spokenText: string,
    durationSeconds: number,
    audioUrl?: string
  ) => {
    const cleanSpoken = spokenText.trim();
    if (!cleanSpoken) return;
    const targetChar = character;

    sounds.playSend();
    setPendingVoiceDraft(null);
    setVoiceModeOpen(false);
    setLiveTranscript('');

    const memoryDetected = detectAutoMemory(cleanSpoken);
    if (memoryDetected) {
      onAddMemory(memoryDetected, '约定');
    }

    const voiceMsg: Message = {
      id: 'voice_u_' + Date.now(),
      characterId: targetChar.id,
      sender: 'user',
      type: 'voice',
      content: cleanSpoken,
      audioUrl,
      voiceSeconds: Math.max(1, durationSeconds),
      transcriptVisible: false,
      timestamp: Date.now(),
      quote: quoteTarget || undefined,
    };

    const appended: Message[] = [voiceMsg];
    if (memoryDetected) {
      appended.push({
        id: 'sys_' + (Date.now() + 1),
        characterId: targetChar.id,
        sender: 'system',
        type: 'text',
        content: `📌 TA已将约定「${memoryDetected}」存入长期记忆库`,
        timestamp: Date.now() + 1,
      });
    }

    const updatedSnapshot = [...messages, ...appended];
    onUpdateMessages(prev => [...prev, ...appended]);
    onUpdateCharacterSnippet?.(`[语音] ${cleanSpoken}`, targetChar.id);
    setQuoteTarget(null);
    setApiFallbackNotice(null);

    const voiceRequestedImage = detectUserImageRequest(cleanSpoken);
    const stateForVoiceAi: AppState = { ...state, messages: updatedSnapshot };
    const prompt = `玩家发来一条 ${durationSeconds} 秒的微信语音，语音识别转文字内容是：“${cleanSpoken}”。请以「${targetChar.name || 'TA'}」的身份自然回复；如果你想也发一段语音回应，请在最开头加 [VOICE] 标记。`;

    if (onRequestCharacterReply) {
      const res = await onRequestCharacterReply(targetChar, prompt, {
        stateSnapshot: stateForVoiceAi,
        appendExtraUserPrompt: true,
        localFallbackText: `[VOICE] 听见你的声音啦，刚才说"${cleanSpoken}"的时候语气真好听，我一直在听你说呢。`,
        chatMode: isNovelMode ? 'novel' : 'wechat',
        includeThoughtChain: showThoughtChain,
        prefix: 'msg_r_',
      });
      if (res && activeCharIdRef.current === targetChar.id) {
        if (res.imageRequest) {
          promptEditedByUserRef.current = false;
          setImagePromptModal({
            prompt: res.imageRequest.prompt,
            negativePrompt: resolveDefaultNegativePrompt(stateForVoiceAi.apiConfig),
            caption: res.imageRequest.caption,
            userRequestText: cleanSpoken || res.imageRequest.caption || '',
            isDrafting: false,
            isGenerating: false,
            error: null,
          });
        } else if (voiceRequestedImage) {
          openFallbackImagePromptModal(stateForVoiceAi, cleanSpoken, res.cleanText);
        }
      }
      return;
    }

    setLocalTyping(true);
    try {
      const replyData = await sendChatMessage(
        stateForVoiceAi,
        prompt,
        {
          appendExtraUserPrompt: true,
          localFallbackText: `[VOICE] 听见你的声音啦，刚才说"${cleanSpoken}"的时候语气真好听，我一直在听你说呢。`,
          chatMode: isNovelMode ? 'novel' : 'wechat',
          includeThoughtChain: showThoughtChain,
        }
      );

      const delay = state.apiConfig.mode === 'api' ? 150 : 900;
      setTimeout(() => {
        setLocalTyping(false);
        sounds.playReceive();
        const applied = applyCharReplyResult(replyData.text, 'msg_r_', replyData.thoughtContent, cleanSpoken, {
          quickOptions: replyData.quickOptions,
          catNotes: replyData.catNotes,
        });
        if (voiceRequestedImage && !applied.hasImageRequest) {
          openFallbackImagePromptModal(stateForVoiceAi, cleanSpoken, replyData.text);
        }
        if (replyData.source === 'local_fallback' && replyData.errorMessage) {
          setApiFallbackNotice(`已回退本地对话 (${replyData.errorMessage})`);
        }
      }, delay);
    } catch {
      setLocalTyping(false);
    }
  };

  // 开始录制用户语音（实时启用 MediaRecorder + 浏览器 SpeechRecognition）
  const handleStartRecording = async () => {
    setPendingVoiceDraft(null);
    setApiFallbackNotice(null);
    setLiveTranscript('');
    liveTranscriptRef.current = '';
    cancelRecordRef.current = false;
    setRecordSeconds(0);
    recordStartTimeRef.current = Date.now();

    const isAndroidWv =
      typeof navigator !== 'undefined' &&
      (/; wv\)/i.test(navigator.userAgent || '') ||
        (/Android/i.test(navigator.userAgent || '') && /Version\/\d+\.\d+/i.test(navigator.userAgent || '')));
    const hasCustomStt = Boolean(state.apiConfig.sttEndpoint?.trim() && state.apiConfig.sttProvider !== 'browser');

    const SpeechRecCtor =
      !isAndroidWv && !hasCustomStt
        ? (window as unknown as { SpeechRecognition?: SpeechRecognitionConstructorLike; webkitSpeechRecognition?: SpeechRecognitionConstructorLike }).SpeechRecognition ||
          (window as unknown as { webkitSpeechRecognition?: SpeechRecognitionConstructorLike }).webkitSpeechRecognition
        : undefined;

    if (SpeechRecCtor) {
      try {
        const rec = new SpeechRecCtor();
        rec.lang = 'zh-CN';
        rec.interimResults = true;
        rec.continuous = true;
        rec.onresult = (ev: SpeechRecognitionEventLike) => {
          let collected = '';
          for (let i = 0; i < ev.results.length; i++) {
            collected += ev.results[i][0]?.transcript || '';
          }
          liveTranscriptRef.current = collected.trim();
          setLiveTranscript(collected.trim());
        };
        rec.onerror = () => {
          // 忽略浏览器识别报错，停止后会自动回退到 STT API 或手动兜底
        };
        rec.start();
        speechRecRef.current = rec;
      } catch {
        speechRecRef.current = null;
      }
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setPendingVoiceDraft({
        voiceSeconds: 3,
        draftText: '',
        notice: '当前浏览器环境不支持麦克风录音，可直接输入你想发出的语音文字：',
      });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = ev => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        if (recordTimerRef.current) {
          clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        stream.getTracks().forEach(t => t.stop());
        mediaStreamRef.current = null;

        if (cancelRecordRef.current) {
          return;
        }

        const elapsed = Math.max(1, Math.round((Date.now() - recordStartTimeRef.current) / 1000));
        const audioBlob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        let audioUrl: string | undefined;
        if (audioBlob.size > 0) {
          try {
            audioUrl = await blobToDataUrl(audioBlob);
          } catch {
            audioUrl = undefined;
          }
        }

        let recognized = liveTranscriptRef.current.trim();
        if (!recognized && audioBlob.size > 0 && state.apiConfig.sttEndpoint?.trim()) {
          setIsTranscribing(true);
          const sttRes = await transcribeAudioWithApi(audioBlob, state.apiConfig);
          setIsTranscribing(false);
          if (sttRes.text) {
            recognized = sttRes.text;
          } else {
            setPendingVoiceDraft({
              audioUrl,
              voiceSeconds: elapsed,
              draftText: '',
              notice: `语音识别 API 暂未成功 (${sttRes.error || '识别为空'})，你可直接输入语音内容后发送：`,
            });
            return;
          }
        }

        if (recognized) {
          await finalizeAndSendUserVoice(recognized, elapsed, audioUrl);
        } else {
          setPendingVoiceDraft({
            audioUrl,
            voiceSeconds: elapsed,
            draftText: '',
            notice: state.apiConfig.sttEndpoint?.trim()
              ? '未能识别到清晰语音，请手动输入或补充你想说的话：'
              : '浏览器未能识别该语音，且暂未填备用语音识别 (STT) API。可在「我 → 接口与语音预设」填写 STT API，或在此输入文本发送：',
          });
        }
      };

      recorder.start();
      if (!voiceHoldActiveRef.current) {
        // 用户在麦克风权限弹窗或启动瞬间已经松手，立即收尾避免卡在录音状态
        cancelRecordRef.current = voiceHoldCancelRef.current;
        try {
          speechRecRef.current?.stop();
          speechRecRef.current = null;
        } catch {
          // ignore
        }
        try {
          recorder.stop();
        } catch {
          stream.getTracks().forEach(t => t.stop());
          mediaStreamRef.current = null;
        }
        return;
      }
      setIsRecording(true);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds(s => s + 1);
      }, 1000);
    } catch {
      try {
        speechRecRef.current?.stop();
      } catch {
        // ignore
      }
      setPendingVoiceDraft({
        voiceSeconds: 3,
        draftText: '',
        notice: '麦克风权限未开启或被当前浏览器预览拦截，可直接输入要发送的语音台词：',
      });
    }
  };

  const handleStopRecording = (cancel: boolean) => {
    cancelRecordRef.current = cancel;
    setIsRecording(false);
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    try {
      speechRecRef.current?.stop();
      speechRecRef.current = null;
    } catch {
      // ignore
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      mediaStreamRef.current?.getTracks().forEach(t => t.stop());
      mediaStreamRef.current = null;
    }
    if (cancel) {
      setLiveTranscript('');
    }
  };

  // 微信语音条播放 (支持真实录音 audioUrl / EdgeTTS / Minimax / Custom / 浏览器)
  const handlePlayVoice = (msg: Message) => {
    if (playingVoiceId === msg.id) {
      sounds.stopSpeaking();
      setPlayingVoiceId(null);
      return;
    }
    setPlayingVoiceId(msg.id);
    setApiFallbackNotice(null);

    const resolvedVoice = resolveCharacterVoiceConfig(state.apiConfig, character);

    if (msg.audioUrl) {
      sounds.playDataUrl(
        msg.audioUrl,
        () => setPlayingVoiceId(null),
        err => {
          setPlayingVoiceId(null);
          setApiFallbackNotice(err);
        },
        resolvedVoice.ttsVolume ?? 1.0
      );
      return;
    }

    const spokenContent = sanitizeLeakedPromptTags(msg.content, true) || msg.content;
    sounds.speakText(
      spokenContent,
      resolveCharacterVoiceConfig(state.apiConfig, character),
      () => setPlayingVoiceId(null),
      err => {
        setPlayingVoiceId(null);
        setApiFallbackNotice(err);
      }
    );
  };

  // MiniMax 唱歌生成与播放
  const handlePlaySing = async (msg: Message) => {
    if (playingSingId === msg.id) {
      sounds.stopSpeaking();
      setPlayingSingId(null);
      return;
    }
    setPlayingSingId(msg.id);
    setApiFallbackNotice(null);
    const cleanLyrics = sanitizeLeakedPromptTags(msg.content, true) || msg.content;
    await sounds.singWithMiniMax({
      lyrics: cleanLyrics,
      stylePrompt: msg.singStyle,
      apiConfig: state.apiConfig,
      character,
      onEnd: () => setPlayingSingId(null),
      onError: err => {
        setPlayingSingId(null);
        setApiFallbackNotice(err);
      },
    });
  };

  // 切换语音转文字显示
  const handleToggleTranscript = (msgId: string) => {
    onUpdateMessages(prev =>
      prev.map(m => (m.id === msgId ? { ...m, transcriptVisible: !m.transcriptVisible } : m))
    );
    setActiveMenuMsgId(null);
  };

  // 长按翻译非中文文本或外语语音文本
  const handleToggleTranslateMessage = async (msg: Message) => {
    setActiveMenuMsgId(null);
    if (translatingMsgIds[msg.id]) return;
    const cleanSource = sanitizeLeakedPromptTags(msg.content, true) || msg.content;
    const resolvedExisting = resolveDisplayedBubbleTranslation(msg, messages, character.voiceLanguage);
    const hasValidZh = Boolean(resolvedExisting);
    if (hasValidZh) {
      onUpdateMessages(prev =>
        prev.map(m => (m.id === msg.id ? { ...m, showTranslation: !m.showTranslation } : m))
      );
      return;
    }

    const useApiRetry = Boolean(failedTranslateMsgIds[msg.id]);
    const hasUserApi = Boolean(state.apiConfig.mode === 'api' && state.apiConfig.chatEndpoint);
    let activeChannel: 'free' | 'api' = useApiRetry && hasUserApi ? 'api' : 'free';

    setTranslatingMsgIds(prev => ({ ...prev, [msg.id]: true }));
    onUpdateMessages(prev =>
      prev.map(m =>
        m.id === msg.id ? { ...m, translatedContent: undefined, showTranslation: true } : m
      )
    );
    try {
      const translated = await translateMessageToChinese(state, cleanSource, character.voiceLanguage, {
        allowApiFallback: useApiRetry,
        preferApiOnly: useApiRetry,
        onChannel: ch => {
          activeChannel = ch;
        },
      });
      if (translated && isValidChineseTranslation(translated, cleanSource)) {
        setFailedTranslateMsgIds(prev => {
          if (!prev[msg.id]) return prev;
          const next = { ...prev };
          delete next[msg.id];
          return next;
        });
        onUpdateMessages(prev =>
          prev.map(m =>
            m.id === msg.id ? { ...m, translatedContent: translated, showTranslation: true } : m
          )
        );
      } else {
        setFailedTranslateMsgIds(prev => ({ ...prev, [msg.id]: true }));
        onUpdateMessages(prev =>
          prev.map(m => (m.id === msg.id ? { ...m, showTranslation: false } : m))
        );
        if (activeChannel === 'api') {
          showAppToast('API 翻译失败，请检查接口配置后重试');
        } else if (hasUserApi) {
          showAppToast('免费翻译失败，再次点击将使用你的 API 翻译');
        } else {
          showAppToast('翻译失败，请稍后重试');
        }
      }
    } finally {
      setTranslatingMsgIds(prev => {
        const next = { ...prev };
        delete next[msg.id];
        return next;
      });
    }
  };

  // 接收角色发来的转账
  const handleConfirmReceiveTransfer = async (msg: Message) => {
    const targetChar = character;
    sounds.playCoin();
    onAcceptCharacterTransfer?.(msg);
    setPendingTransferModalMsg({ ...msg, transferStatus: 'received' });

    const updatedSnapshot = messages.map(m =>
      m.id === msg.id ? { ...m, transferStatus: 'received' as const } : m
    );
    const localReply = `（笑眯眯收好手机）收下了就拿去买自己喜欢的，不够再和我说。`;
    const prompt = `玩家刚刚确认收下了你发去的转账（金额 ¥${(msg.transferAmount || 0).toFixed(2)}），请用微信口吻回复一句（15~55字）。`;

    if (onRequestCharacterReply) {
      await onRequestCharacterReply(targetChar, prompt, {
        stateSnapshot: { ...state, messages: updatedSnapshot },
        appendExtraUserPrompt: true,
        localFallbackText: localReply,
        chatMode: isNovelMode ? 'novel' : 'wechat',
        includeThoughtChain: showThoughtChain,
        prefix: 'msg_r_',
      });
      return;
    }

    const replyData = await sendChatMessage(
      { ...state, messages: updatedSnapshot },
      prompt,
      {
        appendExtraUserPrompt: true,
        localFallbackText: localReply,
        chatMode: isNovelMode ? 'novel' : 'wechat',
        includeThoughtChain: showThoughtChain,
      }
    );

    setTimeout(() => {
      sounds.playReceive();
      applyCharReplyResult(replyData.text, 'msg_r_', replyData.thoughtContent);
    }, state.apiConfig.mode === 'api' ? 150 : 700);
  };

  // 退回角色发来的转账
  const handleRejectReceiveTransfer = async (msg: Message) => {
    const targetChar = character;
    sounds.playSend();
    onRejectCharacterTransfer?.(msg);
    setPendingTransferModalMsg({ ...msg, transferStatus: 'rejected' });

    const updatedSnapshot = messages.map(m =>
      m.id === msg.id ? { ...m, transferStatus: 'rejected' as const } : m
    );
    const localReply = `怎么还把钱退回来啦？拿给你花就是给你的呀。`;
    const prompt = `玩家刚刚点击退回了你发去的转账（金额 ¥${(msg.transferAmount || 0).toFixed(2)}），请符合性格地回应一句（15~55字）。`;

    if (onRequestCharacterReply) {
      await onRequestCharacterReply(targetChar, prompt, {
        stateSnapshot: { ...state, messages: updatedSnapshot },
        appendExtraUserPrompt: true,
        localFallbackText: localReply,
        chatMode: isNovelMode ? 'novel' : 'wechat',
        includeThoughtChain: showThoughtChain,
        prefix: 'msg_r_',
      });
      return;
    }

    const replyData = await sendChatMessage(
      { ...state, messages: updatedSnapshot },
      prompt,
      {
        appendExtraUserPrompt: true,
        localFallbackText: localReply,
        chatMode: isNovelMode ? 'novel' : 'wechat',
        includeThoughtChain: showThoughtChain,
      }
    );

    setTimeout(() => {
      sounds.playReceive();
      applyCharReplyResult(replyData.text, 'msg_r_', replyData.thoughtContent);
    }, state.apiConfig.mode === 'api' ? 150 : 700);
  };

  // 主动发起话题
  const handlePromptProactive = async (forceVoice = false) => {
    const targetChar = character;
    setToolboxOpen(false);
    setApiFallbackNotice(null);

    const localTextPool = [
      `（看了眼时间）在忙吗？记得活动活动颈椎。`,
      `刚才突然想起你，今天过得开心吗？`,
      `[VOICE] 刚听到一首很温柔的歌，突然很想给你发条语音听听你的动静。`,
      `喂，${targetChar.userNickname || '小宝'}，今天有乖乖按时吃饭吗？`,
    ];
    const localVoicePool = [
      `[VOICE] 喂，${targetChar.userNickname || '你'}在干嘛呢？突然特别想听听你声音，有空记得回我消息。`,
      `[VOICE] 刚忙完一点事情，特意给你发条语音喘口气，今天也要记得照顾好自己呀。`,
    ];
    const localPick = forceVoice
      ? localVoicePool[Math.floor(Math.random() * localVoicePool.length)]
      : localTextPool[Math.floor(Math.random() * localTextPool.length)];

    const prompt = forceVoice
      ? `请完全以「${targetChar.name || 'TA'}」的身份，主动给玩家发一条微信语音消息（15~55字）。回复最开头必须加上 [VOICE] 标记，后面只写纯口语语音台词，不要任何括号动作描写。`
      : isNovelMode
        ? `请完全以「${targetChar.name || 'TA'}」的身份，接着当前氛围以小说正文笔触自然推进一段互动或环境刻画。`
        : `请你现在以「${targetChar.name || 'TA'}」的身份，主动给玩家发一条微信消息开启聊天（可以是关心、分享日常、撒娇、发[VOICE]语音、发表情包[MEME:贴贴]，或偶发一个小红包/转账，15~65字）。`;

    if (onRequestCharacterReply) {
      await onRequestCharacterReply(targetChar, prompt, {
        stateSnapshot: state,
        appendExtraUserPrompt: true,
        localFallbackText: localPick,
        chatMode: isNovelMode ? 'novel' : 'wechat',
        includeThoughtChain: showThoughtChain,
        prefix: 'msg_proactive_',
        forceVoicePrefix: forceVoice,
      });
      return;
    }

    setLocalTyping(true);
    try {
      const replyData = await sendChatMessage(
        state,
        prompt,
        {
          appendExtraUserPrompt: true,
          localFallbackText: localPick,
          chatMode: isNovelMode ? 'novel' : 'wechat',
          includeThoughtChain: showThoughtChain,
        }
      );

      const finalRaw = forceVoice && !/^\[VOICE\]/i.test(replyData.text.trim())
        ? `[VOICE] ${replyData.text.trim()}`
        : replyData.text;

      const delay = state.apiConfig.mode === 'api' ? 150 : 900;
      setTimeout(() => {
        setLocalTyping(false);
        sounds.playReceive();
        applyCharReplyResult(finalRaw, 'msg_proactive_', replyData.thoughtContent);
        if (replyData.source === 'local_fallback' && replyData.errorMessage) {
          setApiFallbackNotice(`已回退本地对话 (${replyData.errorMessage})`);
        }
      }, delay);
    } catch {
      setLocalTyping(false);
    }
  };

  // 重新生成角色消息
  const handleRegenerateMessage = async (targetMsg: Message) => {
    const targetChar = character;
    setActiveMenuMsgId(null);
    const prevUserMsg = [...characterMessages]
      .reverse()
      .find(m => m.sender === 'user' && m.timestamp <= targetMsg.timestamp);
    const promptText = prevUserMsg?.content || '继续刚才的话题';

    const messagesWithoutTarget = messages.filter(m => m.id !== targetMsg.id);
    onUpdateMessages(prev => prev.filter(m => m.id !== targetMsg.id));
    setApiFallbackNotice(null);

    const stateForAi: AppState = { ...state, messages: messagesWithoutTarget };
    if (onRequestCharacterReply) {
      await onRequestCharacterReply(targetChar, promptText, {
        stateSnapshot: stateForAi,
        chatMode: isNovelMode ? 'novel' : 'wechat',
        includeThoughtChain: showThoughtChain,
        prefix: 'msg_r_',
      });
      return;
    }

    setLocalTyping(true);
    try {
      const replyData = await sendChatMessage(stateForAi, promptText, {
        chatMode: isNovelMode ? 'novel' : 'wechat',
        includeThoughtChain: showThoughtChain,
      });
      setLocalTyping(false);
      sounds.playReceive();

      applyCharReplyResult(replyData.text, 'msg_r_', replyData.thoughtContent);

      if (replyData.source === 'local_fallback' && replyData.errorMessage) {
        setApiFallbackNotice(`已回退本地对话 (${replyData.errorMessage})`);
      }
    } catch {
      setLocalTyping(false);
    }
  };

  // 长按或右键弹出视口安全定位菜单（防溢出顶部/侧边）
  const openContextMenuForMsg = (
    msgId: string,
    clientX?: number,
    clientY?: number,
    targetEl?: HTMLElement | null
  ) => {
    const rect = targetEl?.getBoundingClientRect();
    const x = typeof clientX === 'number' && clientX > 0 ? clientX : rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const y = typeof clientY === 'number' && clientY > 0 ? clientY : rect ? rect.top : window.innerHeight / 2;
    setMenuState({ msgId, x, y });
  };

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartPosRef.current = null;
  };

  const handleBubblePointerDown = (msgId: string, e: React.PointerEvent) => {
    if (multiSelectMode) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    clearLongPressTimer();
    longPressedMsgIdRef.current = null;
    const cx = e.clientX;
    const cy = e.clientY;
    longPressStartPosRef.current = { x: cx, y: cy };
    const targetEl = e.currentTarget as HTMLElement;

    longPressTimerRef.current = window.setTimeout(() => {
      longPressedMsgIdRef.current = msgId;
      openContextMenuForMsg(msgId, cx, cy, targetEl);
      longPressTimerRef.current = null;
    }, 450);
  };

  const handleBubblePointerMove = (e: React.PointerEvent) => {
    if (!longPressStartPosRef.current || !longPressTimerRef.current) return;
    const dx = Math.abs(e.clientX - longPressStartPosRef.current.x);
    const dy = Math.abs(e.clientY - longPressStartPosRef.current.y);
    if (dx > 8 || dy > 8) {
      clearLongPressTimer();
    }
  };

  const handleBubblePointerUp = () => {
    clearLongPressTimer();
    if (longPressedMsgIdRef.current) {
      const id = longPressedMsgIdRef.current;
      window.setTimeout(() => {
        if (longPressedMsgIdRef.current === id) {
          longPressedMsgIdRef.current = null;
        }
      }, 220);
    }
  };

  const toggleMultiSelectMsg = (msgId: string) => {
    setSelectedMsgIds(prev => {
      const next = new Set(prev);
      if (next.has(msgId)) next.delete(msgId);
      else next.add(msgId);
      return next;
    });
  };

  const handleEnterMultiSelect = (initialMsgId: string) => {
    setMenuState(null);
    setMultiSelectMode(true);
    setSelectedMsgIds(new Set([initialMsgId]));
    setToolboxOpen(false);
    setEmojiDrawerOpen(false);
  };

  const handleBatchFavoriteSelected = () => {
    const picked = characterMessages.filter(m => selectedMsgIds.has(m.id));
    if (picked.length === 0) return;
    if (onBatchAddFavorites) {
      onBatchAddFavorites(picked);
    } else {
      picked.forEach(m => onAddFavorite(m));
    }
    showAppToast(`已收藏 ${picked.length} 条记录`);
    setMultiSelectMode(false);
    setSelectedMsgIds(new Set());
  };

  const handleBatchDeleteSelected = () => {
    if (selectedMsgIds.size === 0) return;
    const count = selectedMsgIds.size;
    onUpdateMessages(prev => prev.filter(m => !selectedMsgIds.has(m.id)));
    showAppToast(`已删除 ${count} 条记录`);
    setMultiSelectMode(false);
    setSelectedMsgIds(new Set());
  };

  const fetchLiveAmapLocation = () => {
    setAmapLiveError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setAmapLiveLoading(false);
      setAmapLiveError('当前设备不支持浏览器实时定位，请手动编辑或切换搜索地点');
      setAmapLivePreview({
        name: '当前位置',
        address: '',
        city: amapCity || '',
      });
      return;
    }
    setAmapLiveLoading(true);
    navigator.geolocation.getCurrentPosition(
      async pos => {
        const lng = Number(pos.coords.longitude.toFixed(6));
        const lat = Number(pos.coords.latitude.toFixed(6));
        const key = state.apiConfig.amapKey?.trim() || '';
        const geo = await reverseGeocodeAmap(key, lng, lat);
        setAmapLiveLoading(false);
        if (geo) {
          setAmapLivePreview({
            name: geo.name || '我的实时位置',
            address: geo.address || `经度 ${lng}, 纬度 ${lat}`,
            city: geo.city || '',
            lng: geo.lng,
            lat: geo.lat,
          });
          onUpdateLastUserLocation?.({
            name: geo.name || '我的实时位置',
            address: geo.address || `经度 ${lng}, 纬度 ${lat}`,
            city: geo.city || amapCity || '',
            lng: geo.lng,
            lat: geo.lat,
            updatedAt: Date.now(),
          });
        } else {
          setAmapLivePreview({
            name: '我的当前定位',
            address: `经度 ${lng}, 纬度 ${lat}`,
            city: amapCity || '',
            lng,
            lat,
          });
          onUpdateLastUserLocation?.({
            name: '我的当前定位',
            address: `经度 ${lng}, 纬度 ${lat}`,
            city: amapCity || '',
            lng,
            lat,
            updatedAt: Date.now(),
          });
          setAmapLiveError('已读取 GPS 坐标，若地址描述不够详细可直接手动调整后发送');
        }
      },
      err => {
        setAmapLiveLoading(false);
        const reason =
          err.code === 1
            ? '未获得定位权限，请在手机或浏览器设置中允许定位，或手动输入/搜索地点'
            : err.code === 3
              ? '读取实时定位超时，可点击重新定位或手动编辑/搜索地点'
              : '暂无法获取实时位置，可手动填写或切换搜索';
        setAmapLiveError(reason);
        setAmapLivePreview(prev =>
          prev || {
            name: '',
            address: '',
            city: amapCity || '',
          }
        );
      },
      { enableHighAccuracy: true, timeout: 8500, maximumAge: 30_000 }
    );
  };

  const handleOpenLocationModal = () => {
    setToolboxOpen(false);
    setAmapSearchError(null);
    setAmapLiveError(null);
    if (character.enableAmap) {
      setAmapShowSearchMode(false);
      setAmapLocationModalOpen(true);
      fetchLiveAmapLocation();
    } else {
      setAmapShowSearchMode(true);
      setAmapLocationModalOpen(true);
    }
  };

  const handleSearchAmap = async () => {
    const q = amapQuery.trim();
    if (!q) return;
    const key = state.apiConfig.amapKey?.trim() || '';
    const refOrigin = state.lastUserLocation
      ? {
          lng: state.lastUserLocation.lng,
          lat: state.lastUserLocation.lat,
          city: state.lastUserLocation.city,
        }
      : undefined;
    setAmapSearching(true);
    setAmapSearchError(null);
    try {
      const res = await searchAmapPlaces(key, q, amapCity.trim() || refOrigin?.city || undefined, refOrigin);
      if (!res.success) {
        setAmapResults([]);
        setAmapSearchError(res.error || '地点检索失败');
      } else {
        setAmapResults(res.pois);
        if (res.pois.length === 0) {
          setAmapSearchError('未找到匹配的地点，换个关键词或直接下方发送地点名');
        }
      }
    } catch (err) {
      setAmapSearchError(err instanceof Error ? err.message : '地点检索失败');
      setAmapResults([]);
    } finally {
      setAmapSearching(false);
    }
  };

  const handleQueryWeather = async (cityOverride?: string) => {
    const city = (cityOverride ?? weatherCityInput).trim();
    if (!city) return;
    setWeatherLoading(true);
    setWeatherError(null);
    try {
      const res = await queryWeather(city, state.apiConfig.amapKey);
      if (!res.ok || !res.weather) {
        setWeatherPreview(null);
        setWeatherError(res.error || '天气查询失败');
      } else {
        setWeatherPreview(res.weather);
      }
    } catch (err) {
      setWeatherError(err instanceof Error ? err.message : '天气查询失败');
      setWeatherPreview(null);
    } finally {
      setWeatherLoading(false);
    }
  };

  const handleSendWeatherCard = async (weather: NonNullable<Message['weatherData']>) => {
    const targetChar = character;
    sounds.playSend();
    setWeatherModalOpen(false);
    setToolboxOpen(false);
    setApiFallbackNotice(null);

    const wMsg: Message = {
      id: 'msg_wth_' + Date.now(),
      characterId: targetChar.id,
      sender: 'user',
      type: 'weather',
      content: `[实时天气] ${weather.city} ${weather.condition} ${weather.tempC}°C`,
      weatherData: weather,
      timestamp: Date.now(),
    };

    const nextSnapshot = [...messages, wMsg];
    onUpdateMessages(prev => [...prev, wMsg]);
    onUpdateCharacterSnippet?.(`[天气] ${weather.city} ${weather.tempC}°C`, targetChar.id);

    const prompt = `玩家「${userName}」发来了「${weather.city}」的实时天气卡片：${weather.condition}，当前气温 ${weather.tempC}°C${weather.tempMin !== undefined && weather.tempMax !== undefined ? `（${weather.tempMin}~${weather.tempMax}°C）` : ''}。请结合今天天气和人设贴心回复 TA（如提醒穿衣、带伞或安排室内外计划）。`;

    if (onRequestCharacterReply) {
      await onRequestCharacterReply(targetChar, prompt, {
        stateSnapshot: { ...state, messages: nextSnapshot },
        appendExtraUserPrompt: true,
        localFallbackText: `看到「${weather.city}」现在是${weather.condition}、${weather.tempC}°C 呢，出门记得根据温度添减衣服哦。`,
        chatMode: isNovelMode ? 'novel' : 'wechat',
        includeThoughtChain: showThoughtChain,
        prefix: 'msg_rwth_',
      });
      return;
    }

    setLocalTyping(true);
    try {
      const replyData = await sendChatMessage({ ...state, messages: nextSnapshot }, prompt, {
        appendExtraUserPrompt: true,
        localFallbackText: `看到「${weather.city}」现在是${weather.condition}、${weather.tempC}°C 呢，出门记得根据温度添减衣服哦。`,
        chatMode: isNovelMode ? 'novel' : 'wechat',
        includeThoughtChain: showThoughtChain,
      });
      setTimeout(() => {
        setLocalTyping(false);
        sounds.playReceive();
        applyCharReplyResult(replyData.text, 'msg_rwth_', replyData.thoughtContent);
      }, state.apiConfig.mode === 'api' ? 150 : 750);
    } catch {
      setLocalTyping(false);
    }
  };

  const handleSendUserLocation = async (place: {
    name: string;
    address?: string;
    city?: string;
    lat?: number;
    lng?: number;
    note?: string;
  }) => {
    const targetChar = character;
    sounds.playSend();
    setAmapLocationModalOpen(false);
    setToolboxOpen(false);
    setApiFallbackNotice(null);

    const locMsg: Message = {
      id: 'msg_loc_' + Date.now(),
      characterId: targetChar.id,
      sender: 'user',
      type: 'location',
      content: `[定位] ${place.name}${place.address ? ` · ${place.address}` : ''}`,
      locationData: {
        name: place.name,
        address: place.address,
        city: place.city,
        lat: place.lat,
        lng: place.lng,
        note: place.note || amapCustomNote.trim() || undefined,
      },
      timestamp: Date.now(),
    };

    const locSnapshot =
      typeof place.lng === 'number' &&
      Number.isFinite(place.lng) &&
      typeof place.lat === 'number' &&
      Number.isFinite(place.lat)
        ? {
            name: place.name,
            address: place.address,
            city: place.city,
            lng: place.lng,
            lat: place.lat,
            updatedAt: Date.now(),
          }
        : undefined;
    if (locSnapshot) {
      onUpdateLastUserLocation?.(locSnapshot);
    }

    const nextSnapshot = [...messages, locMsg];
    onUpdateMessages(prev => [...prev, locMsg]);
    onUpdateCharacterSnippet?.(`[定位] ${place.name}`, targetChar.id);
    setAmapCustomNote('');

    const coordInfo = place.lng && place.lat ? `（坐标 ${place.lng},${place.lat}）` : '';
    const prompt = `玩家「${userName}」在聊天里给你发送了一个定位：「${place.name}」${place.address ? `（地址：${place.address}）` : ''}${coordInfo}${place.note ? `，附言：${place.note}` : ''}。请结合这个地点和人设自然回应，如果有开启高德地图行程功能也可以顺便给 TA 安排附近游玩路线或发 [AMAP_ROUTE: ...] / [AMAP_POI: ...]。`;

    if (onRequestCharacterReply) {
      await onRequestCharacterReply(targetChar, prompt, {
        stateSnapshot: {
          ...state,
          messages: nextSnapshot,
          ...(locSnapshot ? { lastUserLocation: locSnapshot } : {}),
        },
        appendExtraUserPrompt: true,
        localFallbackText: `收到你的定位啦，「${place.name}」看起来很不错呢，要我一起过去找你吗？`,
        chatMode: isNovelMode ? 'novel' : 'wechat',
        includeThoughtChain: showThoughtChain,
        prefix: 'msg_rloc_',
      });
      return;
    }

    setLocalTyping(true);
    try {
      const replyData = await sendChatMessage({ ...state, messages: nextSnapshot }, prompt, {
        appendExtraUserPrompt: true,
        localFallbackText: `收到你的定位啦，「${place.name}」看起来很不错呢，要我一起过去找你吗？`,
        chatMode: isNovelMode ? 'novel' : 'wechat',
        includeThoughtChain: showThoughtChain,
      });
      setTimeout(() => {
        setLocalTyping(false);
        sounds.playReceive();
        applyCharReplyResult(replyData.text, 'msg_rloc_', replyData.thoughtContent);
      }, state.apiConfig.mode === 'api' ? 150 : 750);
    } catch {
      setLocalTyping(false);
    }
  };

  const quickEmojis = ['🥺', '👉👈', '🤣', '🌹', '🍺', '🫂', '❤️', '👀', '✨', '☕', '🐱', '🌙', '💤', '🎂', '🥳'];

  const bubbleFontSize = theme.bubbleFontSizePx ?? 13;
  const bubbleLineHeight = theme.bubbleLineHeight ?? 1.45;
  const messageGap = theme.messageGapPx ?? 14;
  const titleFontSize = theme.titleFontSizePx ?? 15;
  const subtitleFontSize = theme.subtitleFontSizePx ?? 10;

  const headerStyle = resolveComponentStyle(theme, 'chatHeaderBar');
  const messageAreaStyle = resolveComponentStyle(theme, 'chatMessageArea');
  const userBubbleStyleObj = resolveComponentStyle(theme, 'chatUserBubble');
  const charBubbleStyleObj = resolveComponentStyle(theme, 'chatCharBubble');
  const voiceBarStyle = resolveComponentStyle(theme, 'chatVoiceBar');
  const memeCardStyle = resolveComponentStyle(theme, 'chatMemeCard');
  const locationCardStyle = resolveComponentStyle(theme, 'chatLocationCard');
  const weatherCardStyle = resolveComponentStyle(theme, 'chatWeatherCard');
  const locationModalStyle = resolveComponentStyle(theme, 'chatLocationModal');
  const weatherModalStyle = resolveComponentStyle(theme, 'chatWeatherModal');
  const callLogModalStyle = resolveComponentStyle(theme, 'chatCallLogModal');
  const contextMenuStyle = resolveComponentStyle(theme, 'chatContextMenu');
  const inputBarStyle = resolveComponentStyle(theme, 'chatInputBar');
  const toolboxStyle = resolveComponentStyle(theme, 'chatToolboxPanel');

  const bubbleRadius = charBubbleStyleObj.config.radiusPx ?? theme.bubbleBorderRadius ?? 18;
  const pillRadius = Math.min(32, Math.max(4, bubbleRadius));
  const bubbleOpacity = charBubbleStyleObj.config.bgOpacity;
  const bubbleBlur = charBubbleStyleObj.config.blurPx;
  const userTextColor = userBubbleStyleObj.textColor;
  const charTextColor = charBubbleStyleObj.textColor;
  const charBubbleHex = charBubbleStyleObj.config.bgColor || theme.charBubbleColor || '#ffffff';
  const glassOpacity = charBubbleStyleObj.config.bgOpacity;
  const glassBlur = charBubbleStyleObj.config.blurPx;
  const inputBorderColor = inputBarStyle.boxStyle.borderColor as string;

  const bubbleFilterStyle: React.CSSProperties = bubbleBlur > 0
    ? { backdropFilter: `blur(${bubbleBlur}px) saturate(150%)`, WebkitBackdropFilter: `blur(${bubbleBlur}px) saturate(150%)` }
    : { backdropFilter: 'none', WebkitBackdropFilter: 'none' };

  const userBubbleStyle: React.CSSProperties = {
    ...userBubbleStyleObj.boxStyle,
    color: userTextColor,
    fontSize: `${bubbleFontSize}px`,
    lineHeight: bubbleLineHeight,
  };

  const charBubbleStyle: React.CSSProperties = {
    ...charBubbleStyleObj.boxStyle,
    color: charTextColor,
    fontSize: `${bubbleFontSize}px`,
    lineHeight: bubbleLineHeight,
  };

  const navTextColor = headerStyle.textColor;

  return (
    <div className="flex flex-col h-full relative select-none overflow-hidden">
      {/* 极简顶栏（独立受 chatHeaderBar 控制） */}
      <div
        data-ui-component="chatHeaderBar"
        className="wechat-chat-header min-h-12 flex items-center justify-between z-20 shrink-0 transition-colors"
        style={{
          ...headerStyle.boxStyle,
          borderTopLeftRadius: 0,
          borderTopRightRadius: 0,
        }}
      >
        <div className="flex-1 min-w-0 flex items-center justify-start">
          <button
            type="button"
            onClick={onBackToChatList}
            className="min-h-[36px] flex items-center gap-0.5 hover:opacity-75 transition-opacity px-1.5 -ml-1 active:scale-95 cursor-pointer"
            style={{ color: navTextColor }}
            title="返回所有角色卡列表"
          >
            <ChevronLeft className="w-5 h-5 stroke-[2]" />
            <span className="text-[13px] font-medium">未眠</span>
          </button>
        </div>

        <div className="flex flex-col items-center max-w-[56%] min-w-0 shrink-0 px-1">
          <div
            className="font-semibold leading-tight truncate flex items-center gap-1"
            style={{ color: headerStyle.textColor || theme.titleColor, fontSize: `${titleFontSize}px` }}
          >
            <span className="truncate">{character.name || '未命名伴侣'}</span>
          </div>

          <div
            className="leading-tight flex items-center gap-1 transition-all mt-0.5 opacity-80 truncate max-w-full"
            style={{ color: theme.subtitleColor, fontSize: `${subtitleFontSize}px` }}
          >
            {isTyping ? (
              <span className="font-medium animate-pulse flex items-center gap-1" style={{ color: theme.subtitleColor }}>
                <span>{isNovelMode ? '正在续写段落' : '对方正在输入'}</span>
                <span className="flex gap-0.5">
                  <span className="w-1 h-1 rounded-full bg-current animate-bounce" />
                  <span className="w-1 h-1 rounded-full bg-current animate-bounce delay-100" />
                  <span className="w-1 h-1 rounded-full bg-current animate-bounce delay-200" />
                </span>
              </span>
            ) : (
              <span className="truncate">
                {character.statusText || '在线'}
                {isNovelMode ? ' · 小说模式' : ''}
                {showThoughtChain ? ' · 思考链' : ''}
              </span>
            )}
          </div>
        </div>

        <div className="flex-1 min-w-0 flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => handlePromptProactive(false)}
            className="w-8 h-8 rounded-full transition-all flex items-center justify-center active:scale-95 cursor-pointer hover:opacity-80"
            style={headerStyle.pillButtonStyle}
            title="让 TA 主动发消息"
          >
            <MessageSquarePlus className="w-4 h-4 stroke-[1.8]" />
          </button>
          <button
            type="button"
            onClick={() => onOpenSettings?.()}
            className="w-8 h-8 rounded-full transition-all flex items-center justify-center active:scale-95 cursor-pointer hover:opacity-80"
            style={headerStyle.pillButtonStyle}
            title="打开角色人设卡"
          >
            <MoreHorizontal className="w-4 h-4 stroke-[1.8]" />
          </button>
        </div>
      </div>

      {/* 接口报错回退提示条 */}
      {activeFallbackNotice && (
        <div className="bg-amber-50/90 text-amber-800 border-b border-amber-200 px-3 py-1.5 text-[11px] flex items-center justify-between z-20">
          <div className="flex items-center gap-1.5 truncate">
            <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span className="truncate">{activeFallbackNotice}</span>
          </div>
          <button
            onClick={() => {
              setApiFallbackNotice(null);
              onDismissExternalFallbackNotice?.();
            }}
            className="text-slate-400 hover:text-slate-600 ml-2 cursor-pointer"
          >
            ×
          </button>
        </div>
      )}

      {/* 消息流主体（独立受 chatMessageArea 控制；空白处从右往左滑可拉出快捷 API/模型面板） */}
      <div
        ref={scrollRef}
        data-ui-component="chatMessageArea"
        onClick={() => {
          setActiveMenuMsgId(null);
          setEmojiDrawerOpen(false);
          setToolboxOpen(false);
        }}
        onTouchStart={e => {
          if (quickApiDrawerOpen || multiSelectMode || activeMenuMsgId) return;
          if (e.touches.length !== 1) return;
          const target = e.target as HTMLElement | null;
          if (target?.closest?.('input, textarea, select, button, a, audio, video, pre, [contenteditable="true"], [data-ui-component="chatToolboxPanel"]')) {
            return;
          }
          const t = e.touches[0];
          const drawerW = Math.min(360, Math.round(window.innerWidth * 0.88));
          if (onLibraryTouchStart) {
            onLibraryTouchStart(e);
          }
          quickApiSwipeRef.current = {
            startX: t.clientX,
            startY: t.clientY,
            lastX: t.clientX,
            lastTime: performance.now(),
            vx: 0,
            active: false,
            locked: false,
            drawerW,
          };
        }}
        onTouchMove={e => {
          const st = quickApiSwipeRef.current;
          if (e.touches.length !== 1) return;
          const t = e.touches[0];
          if (!st || st.locked) {
            onLibraryTouchMove?.(e);
            return;
          }
          const dx = t.clientX - st.startX;
          const dy = t.clientY - st.startY;
          if (!st.active) {
            if (Math.abs(dy) > 16 && Math.abs(dy) > Math.abs(dx) * 1.15) {
              st.locked = true;
              onLibraryTouchCancel?.();
              return;
            }
            if (dx > 16 && Math.abs(dx) > Math.abs(dy) * 1.3 && onLibraryTouchMove) {
              st.locked = true;
              if (longPressTimerRef.current) {
                clearTimeout(longPressTimerRef.current);
                longPressTimerRef.current = null;
              }
              onLibraryTouchMove(e);
              return;
            }
            if (onUpdateApiConfig && dx < -16 && Math.abs(dx) > Math.abs(dy) * 1.45) {
              st.active = true;
              onLibraryTouchCancel?.();
              if (longPressTimerRef.current) {
                clearTimeout(longPressTimerRef.current);
                longPressTimerRef.current = null;
              }
              setQuickApiDragging(true);
            } else {
              return;
            }
          }
          const now = performance.now();
          const dt = Math.max(1, now - st.lastTime);
          st.vx = (t.clientX - st.lastX) / dt;
          st.lastX = t.clientX;
          st.lastTime = now;
          const offset = Math.max(0, Math.min(st.drawerW, st.drawerW + dx));
          setQuickApiDragX(offset);
        }}
        onTouchEnd={e => {
          const st = quickApiSwipeRef.current;
          quickApiSwipeRef.current = null;
          if (!st?.active) {
            onLibraryTouchEnd?.(e);
            return;
          }
          onLibraryTouchCancel?.();
          const endX = e.changedTouches[0]?.clientX ?? st.lastX;
          const dx = endX - st.startX;
          setQuickApiDragging(false);
          if (dx < -64 || st.vx < -0.32) {
            setQuickApiDragX(0);
            setEmojiDrawerOpen(false);
            setToolboxOpen(false);
            setQuickApiDrawerOpen(true);
          } else {
            setQuickApiDragX(st.drawerW);
          }
        }}
        onTouchCancel={() => {
          const st = quickApiSwipeRef.current;
          quickApiSwipeRef.current = null;
          onLibraryTouchCancel?.();
          if (!st?.active) return;
          setQuickApiDragging(false);
          setQuickApiDragX(st.drawerW);
        }}
        className="flex-1 overflow-y-auto flex flex-col relative"
        style={{
          ...messageAreaStyle.boxStyle,
          gap: `${isNovelMode ? Math.max(16, messageGap + 4) : messageGap}px`,
        }}
      >
        {hiddenOlderCount > 0 && (
          <div className="flex justify-center pt-1 pb-2">
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                setVisibleMsgLimit(prev => prev + 60);
              }}
              className="px-3 py-1 rounded-full text-[11px] font-medium hover:opacity-85 active:scale-95 transition-all cursor-pointer"
              style={messageAreaStyle.pillButtonStyle}
            >
              查看更早消息（还有 {hiddenOlderCount} 条）
            </button>
          </div>
        )}

        {displayedMessages.map((msg, msgIdx) => {
          const isUser = msg.sender === 'user';
          const isSystem = msg.sender === 'system';
          const prevMsg = msgIdx > 0 ? displayedMessages[msgIdx - 1] : null;
          const prevDate = prevMsg ? new Date(prevMsg.timestamp).toDateString() : '';
          const currDate = new Date(msg.timestamp).toDateString();
          const showTimeDivider =
            !prevMsg ||
            currDate !== prevDate ||
            msg.timestamp - prevMsg.timestamp > 5 * 60 * 1000;

          const timeDividerNode = showTimeDivider ? (
            <div className="flex justify-center pt-1 pb-0.5">
              <span
                className="text-[11px] font-medium tracking-wide opacity-75 px-2.5 py-0.5"
                style={{ color: theme.subtitleColor }}
              >
                {formatChatDividerTime(msg.timestamp)}
              </span>
            </div>
          ) : null;

          if (isSystem) {
            return (
              <React.Fragment key={msg.id}>
                {timeDividerNode}
                <div className="flex justify-center my-1">
                  <span
                    className="text-[11px] px-3 py-1 rounded-full border"
                    style={{
                      color: theme.subtitleColor,
                      backgroundColor: hexToRgba(charBubbleHex, glassOpacity),
                      borderColor: theme.bubbleBorderColor,
                      ...(glassBlur > 0 ? { backdropFilter: `blur(${glassBlur}px)`, WebkitBackdropFilter: `blur(${glassBlur}px)` } : {}),
                    }}
                  >
                    {msg.content}
                  </span>
                </div>
              </React.Fragment>
            );
          }

          if (msg.type === 'poke') {
            return (
              <React.Fragment key={msg.id}>
                {timeDividerNode}
                <div className="flex justify-center my-0.5">
                  <span
                    className="text-[11px] px-2.5 py-0.5 rounded-full opacity-80"
                    style={{ color: theme.subtitleColor }}
                  >
                    {msg.content}
                  </span>
                </div>
              </React.Fragment>
            );
          }

          const isMsgSelected = selectedMsgIds.has(msg.id);
          const strippedMsgContent =
            !isUser && !isSystem
              ? sanitizeLeakedPromptTags(msg.content, true)
              : msg.content;
          if (!isUser && !isSystem && msg.type === 'text' && !strippedMsgContent.trim() && isPureLeakedMetaText(msg.content)) {
            return null;
          }
          const cleanMsgContent =
            !isUser && !isSystem
              ? (isPureLeakedMetaText(msg.content) ? strippedMsgContent : strippedMsgContent || msg.content)
              : msg.content;
          const estimatedTextSec = Math.max(2, Math.min(25, Math.ceil((cleanMsgContent || '').length / 4)));
          const isThoughtOpen = !collapsedThoughts[msg.id];
          const swipeList = msg.swipes && msg.swipes.length > 0 ? msg.swipes : [msg.content];
          const activeSwipeIdx = Math.min(
            swipeList.length - 1,
            Math.max(0, msg.activeSwipeIndex ?? swipeList.length - 1)
          );
          const showSwipeControls =
            !isUser &&
            (msg.type === 'text' || msg.type === 'voice' || msg.type === 'sing') &&
            Boolean(onSwipeMessage) &&
            (msgIdx === displayedMessages.length - 1 || swipeList.length > 1);

          const thoughtNode =
            showThoughtChain && !isUser && msg.thoughtContent ? (
              <div
                onPointerDown={e => e.stopPropagation()}
                onClick={e => {
                  e.stopPropagation();
                  setCollapsedThoughts(prev => ({ ...prev, [msg.id]: !prev[msg.id] }));
                }}
                className="mb-1.5 px-3 py-2 rounded-2xl border text-[11px] leading-relaxed cursor-pointer transition-all max-w-full"
                style={{
                  backgroundColor: hexToRgba(charBubbleHex, Math.min(0.45, Math.max(0.06, bubbleOpacity * 0.45))),
                  borderColor: theme.bubbleBorderColor,
                  color: theme.subtitleColor,
                  ...bubbleFilterStyle,
                }}
              >
                <div className="flex items-center justify-between gap-2 font-semibold text-[10px]">
                  <span className="flex items-center gap-1 opacity-90">
                    <Brain className="w-3 h-3" />
                    <span>{character.name || 'TA'} 的思考链</span>
                  </span>
                  {isThoughtOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </div>
                {isThoughtOpen && (
                  <div className="mt-1.5 whitespace-pre-wrap select-text opacity-85 text-[11px] leading-relaxed">
                    {msg.thoughtContent}
                  </div>
                )}
              </div>
            ) : null;

          const allowedExtraFeatures = resolveEnabledExtraFeatures(
            state.apiConfig,
            isNovelMode ? 'novel' : 'wechat'
          );
          const visibleCatNotes =
            !isUser && msg.catNotes
              ? msg.catNotes.filter(n => isCatNoteAllowed(n.label, allowedExtraFeatures))
              : [];

          const catNotesNode =
            visibleCatNotes.length > 0 ? (
              <div className="mt-1.5 space-y-1 max-w-full" onPointerDown={e => e.stopPropagation()}>
                {visibleCatNotes.map((note, nIdx) => {
                  const noteKey = `${msg.id}_${nIdx}`;
                  const isNoteOpen = Boolean(expandedCatNotes[noteKey]);
                  return (
                    <div
                      key={noteKey}
                      onClick={e => {
                        e.stopPropagation();
                        setExpandedCatNotes(prev => ({ ...prev, [noteKey]: !prev[noteKey] }));
                      }}
                      className="px-2.5 py-1.5 rounded-xl border text-[11px] leading-relaxed cursor-pointer transition-all"
                      style={{
                        backgroundColor: hexToRgba(charBubbleHex, Math.min(0.45, Math.max(0.1, bubbleOpacity * 0.45))),
                        borderColor: theme.bubbleBorderColor,
                        color: theme.subtitleColor,
                        ...bubbleFilterStyle,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px] font-semibold opacity-90">
                        <span>{note.label}</span>
                        {isNoteOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                      </div>
                      {isNoteOpen && (
                        <div className="mt-1 whitespace-pre-wrap select-text opacity-85 text-[11px] leading-relaxed">
                          {note.content}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : null;

          const quickOptionsNode =
            !isUser &&
            allowedExtraFeatures.allowOptions &&
            msg.quickOptions &&
            msg.quickOptions.length > 0 &&
            msgIdx === displayedMessages.length - 1 ? (
              <div
                className="mt-2 flex flex-col gap-1.5 max-w-full"
                onPointerDown={e => e.stopPropagation()}
              >
                {msg.quickOptions.map((opt, oIdx) => (
                  <button
                    key={`${msg.id}_opt_${oIdx}`}
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      handleSendText(opt);
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl border text-[12px] leading-snug active:scale-[0.98] transition-all cursor-pointer"
                    style={{
                      backgroundColor: hexToRgba(charBubbleHex, Math.min(0.65, Math.max(0.22, bubbleOpacity * 0.65))),
                      borderColor: theme.bubbleBorderColor,
                      color: charTextColor,
                      ...bubbleFilterStyle,
                    }}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            ) : null;

          // 小说阅读模式正文排版（纯净书页阅读流，保留长按菜单、Swipe切换与底层语音朗读）
          if (isNovelMode && msg.type === 'text') {
            const formattedText = applySillyTavernMacros(cleanMsgContent, character.name || 'TA', userName);
            return (
              <React.Fragment key={msg.id}>
                {timeDividerNode}
                <div
                  ref={el => {
                    msgNodeRefs.current[msg.id] = el;
                  }}
                  className={`relative w-full transition-all duration-300 ${isUser ? 'pl-6' : ''} ${
                    multiSelectMode ? 'flex items-start gap-2.5 cursor-pointer rounded-2xl px-1.5 py-1' : ''
                  } ${multiSelectMode && isMsgSelected ? 'bg-sky-500/10 ring-1 ring-sky-400/50' : ''} ${
                    highlightedMsgId === msg.id ? 'bg-sky-400/20 ring-2 ring-sky-400/70 rounded-2xl px-1.5 py-1' : ''
                  }`}
                  onClick={e => {
                    e.stopPropagation();
                    if (multiSelectMode) {
                      toggleMultiSelectMsg(msg.id);
                      return;
                    }
                    if (activeMenuMsgId && activeMenuMsgId !== msg.id) {
                      setActiveMenuMsgId(null);
                    }
                  }}
                  onPointerDown={e => handleBubblePointerDown(msg.id, e)}
                  onPointerMove={handleBubblePointerMove}
                  onPointerUp={handleBubblePointerUp}
                  onPointerCancel={handleBubblePointerUp}
                  onContextMenu={e => {
                    if (multiSelectMode) return;
                    e.preventDefault();
                    e.stopPropagation();
                    openContextMenuForMsg(msg.id, e.clientX, e.clientY, e.currentTarget as HTMLElement);
                  }}
                >
                  {multiSelectMode && (
                    <div
                      className={`mt-1 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                        isMsgSelected
                          ? 'bg-sky-500 border-sky-500 text-white'
                          : 'border-slate-300 bg-white/75 text-transparent'
                      }`}
                    >
                      <Check className="w-3 h-3 stroke-[3]" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                  {thoughtNode}

                  {msg.quote && (
                    <div
                      className="mb-1.5 pl-2.5 border-l-2 text-[11px] opacity-80"
                      style={{ borderColor: theme.quoteLineColor, color: theme.quoteTextColor }}
                    >
                      <span className="font-semibold" style={{ color: theme.quoteSenderColor }}>
                        {msg.quote.senderName}：
                      </span>
                      {msg.quote.content}
                    </div>
                  )}

                  {isUser ? (
                    <div
                      className="pl-3 py-1 border-l-2 select-text whitespace-pre-wrap"
                      style={{
                        borderColor: theme.userBubbleColor || theme.quoteLineColor,
                        color: theme.titleColor,
                        fontSize: `${Math.max(13, bubbleFontSize)}px`,
                        lineHeight: Math.max(1.65, bubbleLineHeight),
                      }}
                    >
                      <span className="text-[11px] opacity-65 mr-1.5">{userName}：</span>
                      {formattedText}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <div
                        className="select-text whitespace-pre-wrap tracking-[0.015em]"
                        style={{
                          color: charTextColor,
                          fontSize: `${Math.max(14, bubbleFontSize + 1)}px`,
                          lineHeight: Math.max(1.78, bubbleLineHeight),
                        }}
                      >
                        {formattedText
                          .split(/(（[^）]+）|\([^\)]+\)|\*[^*]+\*)/g)
                          .map((part, pIdx) => {
                            if (/^(（|\(|\*)/.test(part)) {
                              return (
                                <span key={pIdx} className="opacity-75 italic">
                                  {part}
                                </span>
                              );
                            }
                            return part;
                          })}
                      </div>

                      {msg.showTranslation &&
                        (translatingMsgIds[msg.id] ||
                          Boolean(resolveDisplayedBubbleTranslation(msg, messages, character.voiceLanguage))) && (
                        <div
                          className="mt-1 px-2.5 py-1.5 rounded-xl border text-[11px] leading-relaxed select-text"
                          style={{
                            borderColor: theme.bubbleBorderColor || 'rgba(255,255,255,0.45)',
                            backgroundColor: hexToRgba(charBubbleHex, Math.max(0.18, bubbleOpacity * 0.7)),
                            color: theme.subtitleColor,
                            ...bubbleFilterStyle,
                          }}
                        >
                          <div className="flex items-center gap-1 text-[9.5px] font-semibold opacity-75 mb-0.5">
                            <Languages className="w-2.5 h-2.5" />
                            <span>中文翻译</span>
                          </div>
                          <div>
                            {translatingMsgIds[msg.id]
                              ? '正在翻译中...'
                              : resolveDisplayedBubbleTranslation(msg, messages, character.voiceLanguage)}
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-0.5 gap-2">
                        <button
                          type="button"
                          onPointerDown={e => e.stopPropagation()}
                          onClick={e => {
                            e.stopPropagation();
                            handlePlayVoice(msg);
                          }}
                          className={`px-1.5 py-0.5 rounded-lg text-[9.5px] flex items-center gap-1 transition-opacity cursor-pointer ${
                            playingVoiceId === msg.id ? 'opacity-100 font-semibold' : 'opacity-50 hover:opacity-100'
                          }`}
                          style={{ color: theme.subtitleColor }}
                          title="点击朗读此段"
                        >
                          <Volume2 className={`w-2.5 h-2.5 ${playingVoiceId === msg.id ? 'animate-pulse text-sky-500' : ''}`} />
                          <span>{playingVoiceId === msg.id ? '朗读中' : '听正文'}</span>
                        </button>

                        <div className="flex items-center gap-1.5">
                          {showSwipeControls && (
                            <div
                              onPointerDown={e => e.stopPropagation()}
                              className="inline-flex items-center gap-0.5 text-[10px] opacity-65 hover:opacity-100"
                              style={{ color: theme.subtitleColor }}
                            >
                              <button
                                type="button"
                                disabled={activeSwipeIdx === 0 || swipingMsgId === msg.id}
                                onClick={e => {
                                  e.stopPropagation();
                                  onSwipeMessage?.(msg.id, -1);
                                }}
                                className="p-0.5 disabled:opacity-30 cursor-pointer"
                                title="上一版本"
                              >
                                <ChevronLeft className="w-3 h-3" />
                              </button>
                              <span className="font-mono">
                                {swipingMsgId === msg.id ? '...' : `${activeSwipeIdx + 1}/${swipeList.length}`}
                              </span>
                              <button
                                type="button"
                                disabled={swipingMsgId === msg.id}
                                onClick={async e => {
                                  e.stopPropagation();
                                  if (!onSwipeMessage) return;
                                  setSwipingMsgId(msg.id);
                                  try {
                                    await onSwipeMessage(msg.id, 1);
                                  } finally {
                                    setSwipingMsgId(null);
                                  }
                                }}
                                className="p-0.5 disabled:opacity-40 cursor-pointer"
                                title="下一版本 / 生成新候选"
                              >
                                {swipingMsgId === msg.id ? <Loader2 className="w-2.5 h-2.5 animate-spin" /> : <ChevronRight className="w-3 h-3" />}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {catNotesNode}
                  {quickOptionsNode}
                  </div>
                </div>
              </React.Fragment>
            );
          }

          return (
            <React.Fragment key={msg.id}>
              {timeDividerNode}
              <div
                ref={el => {
                  msgNodeRefs.current[msg.id] = el;
                }}
                onClick={() => {
                  if (multiSelectMode) toggleMultiSelectMsg(msg.id);
                }}
                className={`flex items-start gap-2 relative group transition-all duration-300 ${
                  isUser ? 'flex-row-reverse' : 'flex-row'
                } ${multiSelectMode ? 'cursor-pointer rounded-2xl px-1 py-0.5' : ''} ${
                  multiSelectMode && isMsgSelected ? 'bg-sky-500/10 ring-1 ring-sky-400/50' : ''
                } ${
                  highlightedMsgId === msg.id ? 'bg-sky-400/20 ring-2 ring-sky-400/70 rounded-2xl px-1.5 py-1' : ''
                }`}
              >
              {multiSelectMode && (
                <div
                  className={`mt-2 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                    isMsgSelected
                      ? 'bg-sky-500 border-sky-500 text-white'
                      : 'border-slate-300 bg-white/75 text-transparent'
                  }`}
                >
                  <Check className="w-3 h-3 stroke-[3]" />
                </div>
              )}

              {/* 头像（圆角方框 + 点击两下对方头像触发一次拍一拍） */}
              <div
                onClick={e => {
                  if (multiSelectMode) return;
                  e.stopPropagation();
                }}
                onPointerUp={e => {
                  if (multiSelectMode) return;
                  handleAvatarPointerUp(e, isUser);
                }}
                className={`w-9 h-9 rounded-md flex items-center justify-center font-bold text-xs shrink-0 shadow-xs cursor-pointer transition-transform overflow-hidden text-white border ${
                  !isUser && pattedAvatarAnim ? 'scale-110 ring-2 ring-pink-300' : 'hover:scale-105 active:scale-95'
                }`}
                style={{
                  backgroundColor: isUser ? userAvatarColor : character.avatarColor,
                  borderColor: theme.avatarDashedColor || 'rgba(255, 255, 255, 0.5)',
                }}
                title={!isUser ? '点两下头像可拍一拍TA' : userName}
              >
                {isUser ? (
                  userAvatarUrl ? (
                    <img src={userAvatarUrl} alt={userName} className="w-full h-full object-cover" />
                  ) : (
                    userAvatarText
                  )
                ) : character.avatarUrl ? (
                  <img src={character.avatarUrl} alt="Avatar" className="w-full h-full object-cover" />
                ) : (
                  character.avatarText || character.name?.[0] || 'TA'
                )}
              </div>

              {/* 气泡与内容：长按或右键唤起菜单 */}
              <div
                className={`max-w-[82%] flex flex-col ${isUser ? 'items-end' : 'items-start'} relative`}
                onClick={e => {
                  if (multiSelectMode) return;
                  e.stopPropagation();
                  if (activeMenuMsgId && activeMenuMsgId !== msg.id) {
                    setActiveMenuMsgId(null);
                  }
                }}
                onPointerDown={e => handleBubblePointerDown(msg.id, e)}
                onPointerMove={handleBubblePointerMove}
                onPointerUp={handleBubblePointerUp}
                onPointerCancel={handleBubblePointerUp}
                onContextMenu={e => {
                  if (multiSelectMode) return;
                  e.preventDefault();
                  e.stopPropagation();
                  openContextMenuForMsg(msg.id, e.clientX, e.clientY, e.currentTarget as HTMLElement);
                }}
              >
                {/* 当前角色专属思考链（仅当此角色打开思考链时显示） */}
                {thoughtNode}

                {/* 引用展示 */}
                {msg.quote && (
                  <div
                    className="mb-1 px-2.5 py-1.5 text-xs flex items-start gap-1.5 border"
                    style={{
                      borderTopLeftRadius: `${Math.max(8, pillRadius - 4)}px`,
                      borderTopRightRadius: `${Math.max(8, pillRadius - 4)}px`,
                      borderBottomRightRadius: `${Math.max(8, pillRadius - 4)}px`,
                      borderBottomLeftRadius: `${Math.max(8, pillRadius - 4)}px`,
                      backgroundColor: hexToRgba(charBubbleHex, glassOpacity),
                      borderColor: theme.quoteLineColor,
                      ...bubbleFilterStyle,
                    }}
                  >
                    <div
                      className="w-1 self-stretch rounded-full"
                      style={{ backgroundColor: theme.quoteLineColor }}
                    />
                    <div>
                      <div className="font-semibold text-[10px]" style={{ color: theme.quoteSenderColor }}>
                        {msg.quote.senderName}
                      </div>
                      <div className="text-[11px] line-clamp-2" style={{ color: theme.quoteTextColor }}>
                        {msg.quote.content}
                      </div>
                    </div>
                  </div>
                )}

                {/* 细长纯透明玻璃胶囊气泡 */}
                {msg.type === 'text' && (
                  <>
                    <div
                      data-ui-component={isUser ? 'chatUserBubble' : 'chatCharBubble'}
                      className={`min-h-[30px] relative flex items-center ${isUser ? 'wechat-msg-user' : 'wechat-msg-char'}`}
                      style={isUser ? userBubbleStyle : charBubbleStyle}
                    >
                      <span className="whitespace-pre-wrap select-text">
                        {applySillyTavernMacros(cleanMsgContent, character.name || 'TA', userName)
                          .split(/(（[^）]+）|\([^\)]+\)|\*[^*]+\*)/g)
                          .map((part, pIdx) => {
                            if (/^(（|\(|\*)/.test(part)) {
                              return (
                                <span key={pIdx} className="opacity-80 italic tracking-wide" style={{ fontSize: `${Math.max(11, bubbleFontSize - 1)}px` }}>
                                  {part}
                                </span>
                              );
                            }
                            return part;
                          })}
                      </span>
                    </div>

                    {msg.showTranslation &&
                      (translatingMsgIds[msg.id] ||
                        Boolean(resolveDisplayedBubbleTranslation(msg, messages, character.voiceLanguage))) && (
                      <div
                        className="mt-1 px-2.5 py-1.5 rounded-xl border text-[11px] leading-relaxed select-text max-w-full"
                        style={{
                          borderColor: theme.bubbleBorderColor || 'rgba(255,255,255,0.45)',
                          backgroundColor: hexToRgba(charBubbleHex, Math.max(0.22, bubbleOpacity * 0.85)),
                          color: charTextColor,
                          ...bubbleFilterStyle,
                        }}
                      >
                        <div className="flex items-center gap-1 text-[9.5px] font-semibold opacity-70 mb-0.5">
                          <Languages className="w-2.5 h-2.5" />
                          <span>中文翻译</span>
                        </div>
                        <div>
                          {translatingMsgIds[msg.id]
                            ? '正在翻译中...'
                            : resolveDisplayedBubbleTranslation(msg, messages, character.voiceLanguage)}
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* 若该消息附带微信表情包 */}
                {msg.type === 'text' && msg.memeTag && (
                  <div className="mt-1.5" data-ui-component="chatMemeCard">
                    <MemeStickerCard
                      tag={msg.memeTag}
                      imageUrl={msg.memeImageUrl}
                      customMemes={state.customMemes}
                      themeStyle={memeCardStyle}
                      compact
                    />
                  </div>
                )}

                {/* 独立微信表情包消息 */}
                {msg.type === 'meme' && (
                  <div data-ui-component="chatMemeCard">
                    <MemeStickerCard
                      tag={msg.memeTag || msg.content.replace(/^\[表情包:\s*|\]$/g, '')}
                      imageUrl={msg.memeImageUrl}
                      customMemes={state.customMemes}
                      themeStyle={memeCardStyle}
                    />
                  </div>
                )}

                {/* MiniMax 唱歌卡片 */}
                {msg.type === 'sing' && (
                  <div
                    onPointerDown={e => e.stopPropagation()}
                    className="min-w-[205px] max-w-[260px] px-3 py-2.5 rounded-2xl border shadow-sm space-y-2"
                    style={charBubbleStyle}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <div className="w-7 h-7 rounded-xl bg-rose-500/85 text-white flex items-center justify-center shrink-0">
                          <Music className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">
                            《{msg.singTitle || '专属小曲'}》
                          </div>
                          <div className="text-[10px] opacity-75 truncate">
                            {msg.singStyle || 'MiniMax 歌声清唱'}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          handlePlaySing(msg);
                        }}
                        className={`px-2.5 py-1 rounded-full text-[10.5px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer ${
                          playingSingId === msg.id
                            ? 'bg-rose-500 text-white'
                            : 'bg-sky-600 text-white hover:bg-sky-700'
                        }`}
                      >
                        {playingSingId === msg.id ? <Square className="w-2.5 h-2.5 fill-current" /> : <Play className="w-2.5 h-2.5 fill-current" />}
                        <span>{playingSingId === msg.id ? '停止' : '听她/他唱'}</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        setExpandedSingLyrics(prev => ({ ...prev, [msg.id]: !prev[msg.id] }));
                      }}
                      className="text-[10px] opacity-75 hover:opacity-100 underline cursor-pointer"
                    >
                      {expandedSingLyrics[msg.id] ? '收起歌词' : '查看歌词正文'}
                    </button>
                    {expandedSingLyrics[msg.id] && (
                      <div className="text-[11px] leading-relaxed whitespace-pre-wrap pt-1 border-t border-current/15 select-text">
                        {cleanMsgContent}
                      </div>
                    )}
                  </div>
                )}

                {/* 角色文字下方的极简语音条与 Swipe 切换栏 */}
                {!isUser && (msg.type === 'text' || showSwipeControls) && (
                  <div className="mt-1 flex items-center gap-2 flex-wrap">
                    {msg.type === 'text' && (
                      <button
                        type="button"
                        data-ui-component="chatVoiceBar"
                        onPointerDown={e => e.stopPropagation()}
                        onClick={e => {
                          e.stopPropagation();
                          handlePlayVoice(msg);
                        }}
                        className={`text-[10px] flex items-center gap-1 transition-all cursor-pointer ${
                          playingVoiceId === msg.id ? 'font-semibold opacity-100' : 'opacity-85 hover:opacity-100'
                        }`}
                        style={{
                          ...voiceBarStyle.boxStyle,
                          color: playingVoiceId === msg.id ? '#0f172a' : voiceBarStyle.textColor,
                          ...(playingVoiceId === msg.id
                            ? { borderColor: 'rgba(56, 189, 248, 0.7)' }
                            : {}),
                        }}
                      >
                        <Volume2 className={`w-2.5 h-2.5 ${playingVoiceId === msg.id ? 'animate-pulse text-sky-600' : ''}`} />
                        <span className="font-mono">{estimatedTextSec}"</span>
                        <span>{playingVoiceId === msg.id ? '播放中' : '语音'}</span>
                      </button>
                    )}

                    {showSwipeControls && (
                      <div
                        onPointerDown={e => e.stopPropagation()}
                        className="inline-flex items-center gap-0.5 text-[10px] opacity-60 hover:opacity-100"
                        style={{ color: theme.subtitleColor }}
                      >
                        <button
                          type="button"
                          disabled={activeSwipeIdx === 0 || swipingMsgId === msg.id}
                          onClick={e => {
                            e.stopPropagation();
                            onSwipeMessage?.(msg.id, -1);
                          }}
                          className="p-0.5 disabled:opacity-30 cursor-pointer"
                          title="上一版本"
                        >
                          <ChevronLeft className="w-3 h-3" />
                        </button>
                        <span className="font-mono">
                          {swipingMsgId === msg.id ? '...' : `${activeSwipeIdx + 1}/${swipeList.length}`}
                        </span>
                        <button
                          type="button"
                          disabled={swipingMsgId === msg.id}
                          onClick={async e => {
                            e.stopPropagation();
                            if (!onSwipeMessage) return;
                            setSwipingMsgId(msg.id);
                            try {
                              await onSwipeMessage(msg.id, 1);
                            } finally {
                              setSwipingMsgId(null);
                            }
                          }}
                          className="p-0.5 disabled:opacity-40 cursor-pointer"
                          title="下一版本 / 生成新候选"
                        >
                          {swipingMsgId === msg.id ? <Loader2 className="w-2.5 h-2.5 animate-spin" /> : <ChevronRight className="w-3 h-3" />}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {catNotesNode}
                {quickOptionsNode}

                {/* 微信语音/视频通话时长气泡（发在拨出方一侧，不含通话文字内容） */}
                {msg.type === 'call_log' && (
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      if (longPressedMsgIdRef.current === msg.id) {
                        longPressedMsgIdRef.current = null;
                        return;
                      }
                      onStartCall(msg.callType === 'video' ? 'video' : 'voice');
                    }}
                    className={`min-h-[30px] flex items-center gap-2 transition-all cursor-pointer ${
                      isUser ? 'flex-row-reverse' : ''
                    }`}
                    style={isUser ? userBubbleStyle : charBubbleStyle}
                    title="点击再次拨打"
                  >
                    {msg.callType === 'video' ? (
                      <Video className="w-3.5 h-3.5 shrink-0 opacity-90" />
                    ) : (
                      <Phone className="w-3.5 h-3.5 shrink-0 opacity-90" />
                    )}
                    <span className="font-medium whitespace-nowrap">{msg.content}</span>
                  </button>
                )}

                {/* 角色生成的编程/手机美化文件快捷库卡片 */}
                {!isUser && msg.type === 'text' && ((msg.attachedWorkbenchIds && msg.attachedWorkbenchIds.length > 0) || /```[\s\S]*?```/.test(msg.content)) && onOpenWorkbench && (
                  <button
                    type="button"
                    onPointerDown={e => e.stopPropagation()}
                    onClick={e => {
                      e.stopPropagation();
                      onOpenWorkbench();
                    }}
                    className="mt-1.5 px-3 py-2 rounded-2xl bg-white/80 hover:bg-white border border-indigo-200/80 shadow-xs flex items-center gap-2 text-left transition-all cursor-pointer max-w-full"
                    style={{
                      backdropFilter: `blur(${bubbleBlur}px)`,
                      WebkitBackdropFilter: `blur(${bubbleBlur}px)`,
                    }}
                  >
                    <div className="w-7 h-7 rounded-xl bg-gradient-to-br from-indigo-500 to-pink-500 text-white flex items-center justify-center shrink-0">
                      <Wrench className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-slate-800 truncate">
                        已自动收入库 {msg.attachedWorkbenchIds?.length ? `(${msg.attachedWorkbenchIds.length} 份文件)` : ''}
                      </div>
                      <div className="text-[10px] text-indigo-600 font-medium truncate">
                        查看或应用
                      </div>
                    </div>
                  </button>
                )}

                {/* 图片消息 */}
                {msg.type === 'image' && msg.imageUrl && (
                  <div
                    onClick={e => {
                      if (multiSelectMode) return;
                      e.stopPropagation();
                      if (longPressedMsgIdRef.current === msg.id) {
                        longPressedMsgIdRef.current = null;
                        return;
                      }
                      setPreviewImage(msg.imageUrl || null);
                    }}
                    className="overflow-hidden border border-white/75 bg-white/95 shadow-md cursor-pointer hover:opacity-95 transition-opacity w-[204px] max-w-[220px] min-h-[84px]"
                    style={{
                      borderTopLeftRadius: `${bubbleRadius}px`,
                      borderTopRightRadius: `${bubbleRadius}px`,
                      borderBottomRightRadius: `${bubbleRadius}px`,
                      borderBottomLeftRadius: `${bubbleRadius}px`,
                    }}
                  >
                    <img
                      src={msg.imageUrl}
                      alt="Chat photo"
                      decoding="async"
                      className="block w-full h-auto min-h-[84px] max-h-60 object-cover bg-slate-100"
                    />
                  </div>
                )}

                {/* 语音条消息（独立受 chatVoiceBar 控制，长按可“转文字”查看语音内容） */}
                {msg.type === 'voice' && (
                  <div className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                    <div
                      data-ui-component="chatVoiceBar"
                      onClick={e => {
                        e.stopPropagation();
                        if (longPressedMsgIdRef.current === msg.id) {
                          longPressedMsgIdRef.current = null;
                          return;
                        }
                        handlePlayVoice(msg);
                      }}
                      className={`min-h-[30px] flex items-center gap-2.5 cursor-pointer select-none min-w-[128px] text-[12px] ${
                        isUser ? 'flex-row-reverse' : ''
                      }`}
                      style={{
                        ...voiceBarStyle.boxStyle,
                        color: voiceBarStyle.textColor,
                        ...(isUser
                          ? {
                              backgroundColor: colorWithAlpha(
                                userBubbleStyleObj.config.bgColor || theme.userBubbleColor || '#6384f7',
                                voiceBarStyle.config.bgOpacity
                              ),
                            }
                          : {}),
                      }}
                    >
                      <Volume2 className={`w-3.5 h-3.5 shrink-0 ${playingVoiceId === msg.id ? 'animate-bounce text-amber-300' : ''}`} />
                      <div className="flex items-center gap-1.5 font-mono">
                        <span>{msg.voiceSeconds || 3}"</span>
                        {playingVoiceId === msg.id && (
                          <span className="text-[10px] opacity-80">播放中</span>
                        )}
                      </div>
                    </div>

                    {msg.transcriptVisible && (
                      <div
                        className="mt-1.5 px-3 py-2 text-xs leading-relaxed border max-w-full select-text"
                        style={{
                          borderTopLeftRadius: '12px',
                          borderTopRightRadius: '12px',
                          borderBottomRightRadius: '12px',
                          borderBottomLeftRadius: '12px',
                          backgroundColor: hexToRgba(charBubbleHex, bubbleOpacity),
                          borderColor: theme.bubbleBorderColor,
                          color: charTextColor,
                          ...bubbleFilterStyle,
                        }}
                      >
                        <div className="text-[10px] text-slate-600 font-semibold mb-0.5 flex items-center gap-1">
                          <FileText className="w-3 h-3" />
                          <span>语音转文字</span>
                        </div>
                        <div>{applySillyTavernMacros(cleanMsgContent, character.name || 'TA', userName)}</div>
                      </div>
                    )}

                    {msg.showTranslation &&
                      (translatingMsgIds[msg.id] ||
                        Boolean(resolveDisplayedBubbleTranslation(msg, messages, character.voiceLanguage))) && (
                      <div
                        className="mt-1 px-2.5 py-1.5 rounded-xl border text-[11px] leading-relaxed select-text max-w-full"
                        style={{
                          borderColor: theme.bubbleBorderColor || 'rgba(255,255,255,0.45)',
                          backgroundColor: hexToRgba(charBubbleHex, Math.max(0.22, bubbleOpacity * 0.85)),
                          color: charTextColor,
                          ...bubbleFilterStyle,
                        }}
                      >
                        <div className="flex items-center gap-1 text-[9.5px] font-semibold opacity-70 mb-0.5">
                          <Languages className="w-2.5 h-2.5" />
                          <span>中文翻译</span>
                        </div>
                        <div>
                          {translatingMsgIds[msg.id]
                            ? '正在翻译中...'
                            : resolveDisplayedBubbleTranslation(msg, messages, character.voiceLanguage)}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* 微信红包卡片（与外观预览共享 resolveRedPacketCardStyle） */}
                {msg.type === 'red_packet' && (() => {
                  const rpResolved = resolveRedPacketCardStyle(
                    theme,
                    msg.redPacketStatus || 'unread'
                  );

                  return (
                    <div
                      onClick={e => {
                        e.stopPropagation();
                        if (longPressedMsgIdRef.current === msg.id) {
                          longPressedMsgIdRef.current = null;
                          return;
                        }
                        onOpenRedPacket(msg);
                      }}
                      className="w-[56%] min-w-[172px] max-w-[206px] px-3 py-2 cursor-pointer transition-all"
                      style={rpResolved.cardStyle}
                    >
                      <div className="flex items-center gap-2">
                        <div
                          className="w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm shadow-sm shrink-0"
                          style={{ ...rpResolved.iconBoxStyle, color: rpResolved.iconTextColor }}
                        >
                          {msg.redPacketStatus === 'rejected' ? (
                            <RotateCcw className="w-4 h-4" />
                          ) : (
                            '🧧'
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-xs truncate">
                            {msg.redPacketWish || '恭喜发财，大吉大利'}
                          </div>
                          <div className="text-[10px] opacity-85 mt-0.5 flex items-center gap-1">
                            {msg.redPacketStatus === 'opened' ? (
                              <>
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                <span className="truncate">
                                  {isUser ? '已被领取' : '已存入零钱'} · ¥{(msg.redPacketAmount || 0).toFixed(2)}
                                </span>
                              </>
                            ) : msg.redPacketStatus === 'rejected' ? (
                              <span className="truncate">{isUser ? '已拒收 · 已退回零钱' : '你已拒收该红包'}</span>
                            ) : isUser ? (
                              <span className="truncate">待对方领取 · ¥{(msg.redPacketAmount || 0).toFixed(2)}</span>
                            ) : (
                              <span>点击拆开或拒收</span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="mt-1.5 pt-1 border-t border-current/15 flex items-center justify-between text-[10px] opacity-80">
                        <span>微信红包</span>
                        <span>
                          {msg.redPacketStatus === 'opened'
                            ? '已领取'
                            : msg.redPacketStatus === 'rejected'
                            ? '已退回'
                            : '待领取'}
                        </span>
                      </div>
                    </div>
                  );
                })()}

                {/* 微信转账卡片（与外观预览共享 resolveTransferCardStyle） */}
                {msg.type === 'transfer' && (() => {
                  const tfResolved = resolveTransferCardStyle(
                    theme,
                    msg.transferStatus || 'pending'
                  );

                  return (
                    <div
                      onClick={e => {
                        e.stopPropagation();
                        if (longPressedMsgIdRef.current === msg.id) {
                          longPressedMsgIdRef.current = null;
                          return;
                        }
                        setPendingTransferModalMsg(msg);
                      }}
                      className="w-fit min-w-[188px] max-w-[232px] px-3 py-2.5 transition-all cursor-pointer"
                      style={tfResolved.cardStyle}
                    >
                      <div className="flex items-center gap-2.5">
                        <div
                          className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-base shrink-0"
                          style={{ ...tfResolved.iconBoxStyle, color: tfResolved.iconTextColor }}
                        >
                          {msg.transferStatus === 'rejected' ? (
                            <RotateCcw className="w-4 h-4" />
                          ) : msg.transferStatus === 'received' ? (
                            <CheckCircle2 className="w-4 h-4" />
                          ) : (
                            '¥'
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-bold font-mono tabular-nums">
                            ¥ {(msg.transferAmount || 0).toFixed(2)}
                          </div>
                          <div className="text-[10px] opacity-90 truncate">
                            {msg.transferStatus === 'rejected'
                              ? isUser
                                ? '对方已退回 · 已退零钱'
                                : '你已退回该笔转账'
                              : msg.transferStatus === 'received'
                              ? isUser
                                ? '对方已收款'
                                : '已存入你的零钱'
                              : msg.transferRemark || '微信转账'}
                          </div>
                        </div>
                      </div>
                      <div className="mt-2 pt-1.5 border-t border-current/15 flex items-center justify-between text-[10px] opacity-85">
                        <span>微信转账</span>
                        <span>
                          {msg.transferStatus === 'received'
                            ? '已收款'
                            : msg.transferStatus === 'rejected'
                            ? '已退回'
                            : isUser
                            ? '待对方确认'
                            : '点击收款'}
                        </span>
                      </div>
                    </div>
                  );
                })()}

                {/* 高德地图定位卡片 */}
                {msg.type === 'location' && msg.locationData && (() => {
                  const loc = msg.locationData;
                  const amapHref = buildAmapMarkerUrl(loc);
                  const dividerColor = colorWithAlpha(
                    locationCardStyle.config.borderColor || '#cbd5e1',
                    Math.max(0.18, locationCardStyle.config.borderOpacity * 0.65)
                  );
                  const chipBg = colorWithAlpha(
                    locationCardStyle.config.bgColor || '#ffffff',
                    Math.min(0.45, Math.max(0.1, locationCardStyle.config.bgOpacity * 0.4))
                  );
                  return (
                    <div
                      onPointerDown={e => e.stopPropagation()}
                      onClick={e => {
                        if (multiSelectMode) return;
                        e.stopPropagation();
                      }}
                      data-ui-component="chatLocationCard"
                      className="w-[234px] max-w-[258px] overflow-hidden space-y-2"
                      style={{
                        ...locationCardStyle.boxStyle,
                        color: locationCardStyle.textColor,
                      }}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start gap-2">
                          <div className="w-7 h-7 rounded-xl bg-emerald-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                            <MapPin className="w-3.5 h-3.5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold truncate" style={{ color: locationCardStyle.textColor }}>
                              {loc.name}
                            </div>
                            {loc.address && (
                              <div className="text-[10.5px] opacity-75 line-clamp-2 mt-0.5">{loc.address}</div>
                            )}
                          </div>
                        </div>
                        {loc.note && (
                          <div
                            className="text-[10.5px] opacity-90 rounded-lg px-2 py-1"
                            style={{ backgroundColor: chipBg }}
                          >
                            {loc.note}
                          </div>
                        )}
                      </div>
                      <div
                        className="pt-1.5 flex items-center justify-between gap-2 text-[10.5px]"
                        style={{
                          borderTopWidth: '1px',
                          borderTopStyle: 'solid',
                          borderTopColor: dividerColor,
                        }}
                      >
                        <span className="opacity-65 shrink-0">位置卡片</span>
                        {!multiSelectMode && (
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              openAmapApp(amapHref);
                            }}
                            className="text-sky-600 hover:text-sky-700 font-semibold inline-flex items-center gap-0.5 shrink-0 cursor-pointer"
                          >
                            <span>高德地图打开</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* 高德行程路线导航卡片 */}
                {msg.type === 'amap_route' && msg.routeData && (() => {
                  const rd = msg.routeData;
                  const amapNavHref = buildAmapDirectionUrl(rd);
                  const dividerColor = colorWithAlpha(
                    locationCardStyle.config.borderColor || '#cbd5e1',
                    Math.max(0.18, locationCardStyle.config.borderOpacity * 0.65)
                  );
                  const chipBg = colorWithAlpha(
                    locationCardStyle.config.bgColor || '#ffffff',
                    Math.min(0.45, Math.max(0.1, locationCardStyle.config.bgOpacity * 0.4))
                  );
                  const distText =
                    typeof rd.distanceMeters === 'number'
                      ? rd.distanceMeters >= 1000
                        ? `${(rd.distanceMeters / 1000).toFixed(1)} 公里`
                        : `${rd.distanceMeters} 米`
                      : rd.distanceText || null;
                  const durText =
                    typeof rd.durationSeconds === 'number'
                      ? `${Math.max(1, Math.round(rd.durationSeconds / 60))} 分钟`
                      : rd.durationText || null;
                  const noteText = rd.note || rd.summary;
                  const modeLabel = rd.mode === 'walking' ? '步行' : rd.mode === 'transit' ? '公交地铁' : '驾车';
                  return (
                    <div
                      onPointerDown={e => e.stopPropagation()}
                      onClick={e => {
                        if (multiSelectMode) return;
                        e.stopPropagation();
                      }}
                      data-ui-component="chatLocationCard"
                      className="w-[244px] max-w-[266px] overflow-hidden space-y-2"
                      style={{
                        ...locationCardStyle.boxStyle,
                        color: locationCardStyle.textColor,
                      }}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                            <Navigation className="w-3.5 h-3.5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-[10px] font-semibold text-sky-600">{modeLabel}行程规划</div>
                            <div className="text-xs font-bold truncate" style={{ color: locationCardStyle.textColor }}>
                              {rd.origin} → {rd.destination}
                            </div>
                          </div>
                        </div>
                        {(distText || durText) && (
                          <div className="flex items-center gap-2 text-[10.5px] font-mono opacity-80">
                            {distText && <span>全程 {distText}</span>}
                            {durText && <span>约 {durText}</span>}
                          </div>
                        )}
                        {rd.pendingConfirmation && rd.candidates && rd.candidates.length > 0 && (
                          <div className="space-y-1.5 pt-1">
                            <div className="text-[10.5px] font-medium text-amber-700 bg-amber-50/90 border border-amber-200/80 rounded-lg px-2 py-1 leading-snug">
                              {rd.confirmationNote || '检测到多个同名地点，请确认就近终点后再生成路线：'}
                            </div>
                            <div className="space-y-1 max-h-40 overflow-y-auto">
                              {rd.candidates.map(cand => (
                                <button
                                  key={cand.id}
                                  type="button"
                                  onClick={async e => {
                                    e.stopPropagation();
                                    const key = state.apiConfig.amapKey?.trim() || '';
                                    const refOrigin = state.lastUserLocation
                                      ? {
                                          lng: state.lastUserLocation.lng,
                                          lat: state.lastUserLocation.lat,
                                          city: state.lastUserLocation.city,
                                        }
                                      : undefined;
                                    const confirmedCoord =
                                      cand.lng !== undefined && cand.lat !== undefined
                                        ? `${cand.lng},${cand.lat}`
                                        : undefined;
                                    const r = key
                                      ? await resolveAmapRoute(key, rd.origin, cand.name, rd.mode, refOrigin, confirmedCoord)
                                      : null;
                                    onUpdateMessages(prev =>
                                      prev.map(item =>
                                        item.id === msg.id && item.routeData
                                          ? {
                                              ...item,
                                              routeData: {
                                                ...item.routeData,
                                                destination: cand.name,
                                                destCoord: r?.destCoord || confirmedCoord,
                                                originCoord: r?.originCoord || item.routeData.originCoord,
                                                distanceMeters: r?.distanceMeters ?? cand.distanceMeters,
                                                durationSeconds: r?.durationSeconds,
                                                distanceText: r?.distanceText,
                                                durationText: r?.durationText,
                                                steps: r?.steps,
                                                pendingConfirmation: false,
                                                confirmationNote: undefined,
                                              },
                                            }
                                          : item
                                      )
                                    );
                                    showAppToast(`已确认终点：${cand.name}`);
                                  }}
                                  className="w-full text-left px-2.5 py-1.5 rounded-xl bg-white/90 hover:bg-sky-50 border border-sky-200/80 transition-colors cursor-pointer"
                                >
                                  <div className="flex items-center justify-between gap-1.5">
                                    <span className="text-[11px] font-semibold text-slate-800 truncate">{cand.name}</span>
                                    {cand.distanceMeters !== undefined && (
                                      <span className="text-[9.5px] font-mono text-sky-700 shrink-0">
                                        {formatAmapDistance(cand.distanceMeters)}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[9.5px] text-slate-500 truncate mt-0.5">
                                    {cand.cityname ? `${cand.cityname} · ` : ''}{cand.address}
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                        {noteText && (
                          <div
                            className="text-[10.5px] opacity-90 rounded-lg px-2 py-1 leading-relaxed"
                            style={{ backgroundColor: chipBg }}
                          >
                            {noteText}
                          </div>
                        )}
                      </div>
                      <div
                        className="pt-1.5 flex items-center justify-between gap-2 text-[10.5px]"
                        style={{
                          borderTopWidth: '1px',
                          borderTopStyle: 'solid',
                          borderTopColor: dividerColor,
                        }}
                      >
                        <span className="opacity-65 shrink-0">高德行程导航</span>
                        {!multiSelectMode && (
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              openAmapApp(amapNavHref);
                            }}
                            className="text-sky-600 hover:text-sky-700 font-semibold inline-flex items-center gap-0.5 shrink-0 cursor-pointer"
                          >
                            <span>高德导航</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* 实时天气卡片 */}
                {msg.type === 'weather' && msg.weatherData && (() => {
                  const w = msg.weatherData;
                  const dividerColor = colorWithAlpha(
                    weatherCardStyle.config.borderColor || '#cbd5e1',
                    Math.max(0.18, weatherCardStyle.config.borderOpacity * 0.65)
                  );
                  const chipBg = colorWithAlpha(
                    weatherCardStyle.config.bgColor || '#ffffff',
                    Math.min(0.45, Math.max(0.1, weatherCardStyle.config.bgOpacity * 0.4))
                  );
                  return (
                    <div
                      onPointerDown={e => e.stopPropagation()}
                      onClick={e => {
                        if (multiSelectMode) return;
                        e.stopPropagation();
                      }}
                      data-ui-component="chatWeatherCard"
                      className="w-[238px] max-w-[260px] overflow-hidden space-y-2"
                      style={{
                        ...weatherCardStyle.boxStyle,
                        color: weatherCardStyle.textColor,
                      }}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <div className="w-7 h-7 rounded-xl bg-sky-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                              <CloudSun className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold truncate" style={{ color: weatherCardStyle.textColor }}>
                                {w.city}
                              </div>
                              <div className="text-[10.5px] text-sky-600 font-medium">
                                {w.condition}{w.aqi ? ` · 空气${w.aqi}` : ''}
                              </div>
                            </div>
                          </div>
                          <div className="text-2xl font-bold font-mono tabular-nums shrink-0" style={{ color: weatherCardStyle.textColor }}>
                            {w.condition === '查询中...' ? '--' : `${w.tempC}°`}
                          </div>
                        </div>
                        {w.condition !== '查询中...' && (
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] opacity-80">
                            {w.tempMin !== undefined && w.tempMax !== undefined && (
                              <span>{w.tempMin}~{w.tempMax}°C</span>
                            )}
                            {w.feelsLikeC !== undefined && <span>体感 {w.feelsLikeC}°C</span>}
                            {w.humidity !== undefined && <span>湿度 {w.humidity}%</span>}
                            {w.windText ? (
                              <span>{w.windText}</span>
                            ) : (
                              w.windKmh !== undefined && <span>风速 {w.windKmh}km/h</span>
                            )}
                          </div>
                        )}
                        {w.forecast && w.forecast.length > 0 && (
                          <div
                            className="pt-1.5 grid grid-cols-3 gap-1 text-[10px]"
                            style={{
                              borderTopWidth: '1px',
                              borderTopStyle: 'solid',
                              borderTopColor: dividerColor,
                            }}
                          >
                            {w.forecast.slice(0, 3).map(f => (
                              <div
                                key={f.date}
                                className="rounded-lg px-1.5 py-1 text-center"
                                style={{ backgroundColor: chipBg }}
                              >
                                <div className="text-[9.5px] opacity-65">{f.date.slice(5)}</div>
                                <div className="font-medium truncate">{f.condition}</div>
                                <div className="font-mono text-[9.5px] opacity-85">{f.minC}~{f.maxC}°</div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                      <div
                        className="pt-1.5 flex items-center justify-between text-[10px] opacity-65"
                        style={{
                          borderTopWidth: '1px',
                          borderTopStyle: 'solid',
                          borderTopColor: dividerColor,
                        }}
                      >
                        <span>实时天气</span>
                        <span>{w.source || '中国天气'}</span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
            </React.Fragment>
          );
        })}

        {isTyping && (
          <div className="flex items-start gap-2 animate-fade-in">
            {!isNovelMode && (
              <div
                className="w-9 h-9 rounded-md flex items-center justify-center font-bold text-xs text-white shadow-xs shrink-0 overflow-hidden border border-white/50"
                style={{ backgroundColor: character.avatarColor }}
              >
                {character.avatarUrl ? (
                  <img src={character.avatarUrl} alt="Avatar" className="w-full h-full object-cover" />
                ) : (
                  character.avatarText || character.name?.[0] || 'TA'
                )}
              </div>
            )}
            <div
              className="px-3.5 py-2 flex items-center gap-1.5"
              style={{
                borderTopLeftRadius: `${pillRadius}px`,
                borderTopRightRadius: `${pillRadius}px`,
                borderBottomRightRadius: `${pillRadius}px`,
                borderBottomLeftRadius: `${pillRadius}px`,
                backgroundColor: hexToRgba(charBubbleHex, bubbleOpacity),
                border: `1px solid ${theme.bubbleBorderColor || 'rgba(255, 255, 255, 0.55)'}`,
                ...bubbleFilterStyle,
              }}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-current opacity-60 animate-bounce" style={{ color: charTextColor }} />
              <span className="w-1.5 h-1.5 rounded-full bg-current opacity-60 animate-bounce delay-150" style={{ color: charTextColor }} />
              <span className="w-1.5 h-1.5 rounded-full bg-current opacity-60 animate-bounce delay-300" style={{ color: charTextColor }} />
            </div>
          </div>
        )}
      </div>

      {/* 底部极简无框悬浮输入区 / 多选操作栏 */}
      <div className="z-20 relative shrink-0 bg-transparent pb-[58px]">
        {multiSelectMode ? (
          <div className="mx-3 mb-2 px-3 py-2.5 rounded-2xl flex items-center justify-between gap-2 shadow-lg animate-fade-in" style={inputBarStyle.surfaceStyle}>
            <span className="text-xs font-semibold pl-1" style={{ color: inputBarStyle.textColor }}>
              已选 {selectedMsgIds.size} 条
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={selectedMsgIds.size === 0}
                onClick={handleBatchFavoriteSelected}
                className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold flex items-center gap-1 disabled:opacity-45 cursor-pointer"
              >
                <Star className="w-3.5 h-3.5" />
                <span>收藏</span>
              </button>
              <button
                type="button"
                disabled={selectedMsgIds.size === 0}
                onClick={handleBatchDeleteSelected}
                className="px-3 py-1.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-semibold flex items-center gap-1 disabled:opacity-45 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>删除</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMultiSelectMode(false);
                  setSelectedMsgIds(new Set());
                }}
                className="px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
                style={inputBarStyle.pillButtonStyle}
              >
                取消
              </button>
            </div>
          </div>
        ) : (
          <>
        {/* SillyTavern 快捷回复条 (Quick Replies) */}
        {!voiceModeOpen && (() => {
          const enabledQRs = (state.apiConfig.quickReplies || []).filter(
            q =>
              q.enabled &&
              (!q.modeScope || q.modeScope === 'all' || q.modeScope === (isNovelMode ? 'novel' : 'wechat'))
          );
          if (enabledQRs.length === 0) return null;
          return (
            <div className="px-3 pb-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {enabledQRs.map(qr => (
                <button
                  key={qr.id}
                  type="button"
                  onClick={() =>
                    handleSendText(applySillyTavernMacros(qr.message, character.name || 'TA', userName))
                  }
                  className="px-2.5 py-0.5 rounded-full text-[10.5px] font-medium shrink-0 cursor-pointer transition-opacity hover:opacity-85 active:scale-95"
                  style={inputBarStyle.pillButtonStyle}
                  title={qr.message}
                >
                  {qr.label}
                </button>
              ))}
            </div>
          );
        })()}

        {quotedWorkbenchItem && (
          <div className="mx-3 mb-1.5 px-3 py-1 rounded-full flex items-center justify-between text-xs" style={inputBarStyle.surfaceStyle}>
            <div className="flex items-center gap-1.5 truncate" style={{ color: inputBarStyle.textColor }}>
              <Paperclip className="w-3.5 h-3.5 opacity-70 shrink-0" />
              <span className="font-semibold text-[11px] shrink-0">引用材料:</span>
              <span className="truncate opacity-80">{quotedWorkbenchItem.title}</span>
            </div>
            <button
              type="button"
              onClick={() => onClearQuotedWorkbenchItem?.()}
              className="opacity-60 hover:opacity-100 cursor-pointer pl-2"
            >
              ×
            </button>
          </div>
        )}

        {quoteTarget && (
          <div className="mx-3 mb-1.5 px-3 py-1 rounded-full flex items-center justify-between text-xs" style={inputBarStyle.surfaceStyle}>
            <div className="flex items-center gap-1.5 truncate" style={{ color: inputBarStyle.textColor }}>
              <Reply className="w-3.5 h-3.5 opacity-70 shrink-0" />
              <span className="font-semibold text-[11px]">{quoteTarget.senderName}:</span>
              <span className="truncate opacity-80">{quoteTarget.content}</span>
            </div>
            <button onClick={() => setQuoteTarget(null)} className="opacity-60 hover:opacity-100 cursor-pointer">
              ×
            </button>
          </div>
        )}

        {/* 语音文字兜底卡片 */}
        {pendingVoiceDraft && (
          <div
            className="mx-3 mb-2 p-3 rounded-2xl shadow-md space-y-2 animate-fade-in"
            style={toolboxStyle.surfaceStyle}
          >
            <div className="flex items-start justify-between gap-2 text-[11px] text-amber-700">
              <span>{pendingVoiceDraft.notice}</span>
              <button
                type="button"
                onClick={() => setPendingVoiceDraft(null)}
                className="p-0.5 opacity-60 hover:opacity-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={pendingVoiceDraft.draftText}
                onChange={e =>
                  setPendingVoiceDraft(prev => (prev ? { ...prev, draftText: e.target.value } : null))
                }
                onKeyDown={e => {
                  if (e.key === 'Enter' && pendingVoiceDraft.draftText.trim()) {
                    finalizeAndSendUserVoice(
                      pendingVoiceDraft.draftText,
                      pendingVoiceDraft.voiceSeconds,
                      pendingVoiceDraft.audioUrl
                    );
                  }
                }}
                placeholder="输入语音文字后发送..."
                className="weimian-input flex-1 px-3 py-1.5 rounded-full text-xs outline-none"
                style={{ ...inputBarStyle.surfaceStyle, color: inputBarStyle.textColor }}
                autoFocus
              />
              <button
                type="button"
                disabled={!pendingVoiceDraft.draftText.trim()}
                onClick={() =>
                  finalizeAndSendUserVoice(
                    pendingVoiceDraft.draftText,
                    pendingVoiceDraft.voiceSeconds,
                    pendingVoiceDraft.audioUrl
                  )
                }
                className="px-3 py-1.5 rounded-full text-xs font-medium disabled:opacity-45 cursor-pointer shrink-0"
                style={inputBarStyle.pillButtonStyle}
              >
                发送语音
              </button>
            </div>
          </div>
        )}

        {/* 语音录制条 vs 细长无框透明输入条（独立受 chatInputBar 控制） */}
        {voiceModeOpen ? (
          <div data-ui-component="chatInputBar" className="px-3 pb-3 pt-1.5 space-y-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (isRecording) handleStopRecording(true);
                  setVoiceModeOpen(false);
                }}
                className="h-8 px-3 rounded-full text-xs font-medium cursor-pointer shrink-0"
                style={inputBarStyle.pillButtonStyle}
              >
                键盘
              </button>

              {isTranscribing ? (
                <div className="flex-1 h-8 px-4 rounded-full text-xs font-medium flex items-center justify-center gap-2" style={inputBarStyle.pillButtonStyle}>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>正在识别语音...</span>
                </div>
              ) : (
                <button
                  type="button"
                  onContextMenu={e => e.preventDefault()}
                  onPointerDown={e => {
                    e.preventDefault();
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // ignore
                    }
                    try {
                      navigator.vibrate?.(16);
                    } catch {
                      // ignore
                    }
                    voiceHoldActiveRef.current = true;
                    voiceHoldCancelRef.current = false;
                    voiceHoldStartYRef.current = e.clientY;
                    setVoiceHoldCancelUI(false);
                    setVoiceHoldPressingUI(true);
                    void handleStartRecording();
                  }}
                  onPointerMove={e => {
                    if (!voiceHoldActiveRef.current) return;
                    const shouldCancel = voiceHoldStartYRef.current - e.clientY > 52;
                    if (shouldCancel !== voiceHoldCancelRef.current) {
                      voiceHoldCancelRef.current = shouldCancel;
                      setVoiceHoldCancelUI(shouldCancel);
                      try {
                        navigator.vibrate?.(10);
                      } catch {
                        // ignore
                      }
                    }
                  }}
                  onPointerUp={e => {
                    if (!voiceHoldActiveRef.current) return;
                    try {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    } catch {
                      // ignore
                    }
                    const shouldCancel = voiceHoldCancelRef.current;
                    voiceHoldActiveRef.current = false;
                    voiceHoldCancelRef.current = false;
                    setVoiceHoldCancelUI(false);
                    setVoiceHoldPressingUI(false);
                    handleStopRecording(shouldCancel);
                  }}
                  onPointerCancel={() => {
                    if (!voiceHoldActiveRef.current) return;
                    voiceHoldActiveRef.current = false;
                    voiceHoldCancelRef.current = false;
                    setVoiceHoldCancelUI(false);
                    setVoiceHoldPressingUI(false);
                    handleStopRecording(true);
                  }}
                  className={`flex-1 h-8 px-4 rounded-full text-xs flex items-center justify-center gap-2 select-none touch-none transition-all cursor-pointer ${
                    isRecording || voiceHoldPressingUI
                      ? voiceHoldCancelUI
                        ? 'font-semibold !bg-rose-500/85 !text-white'
                        : 'font-semibold scale-[0.99] ring-2 ring-white/60'
                      : 'font-medium active:scale-[0.99]'
                  }`}
                  style={inputBarStyle.pillButtonStyle}
                >
                  {isRecording || voiceHoldPressingUI ? (
                    voiceHoldCancelUI ? (
                      <>
                        <Square className="w-3 h-3 fill-current" />
                        <span>松开取消</span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-3.5 h-3.5 animate-pulse" />
                        <span>松开发送{recordSeconds > 0 ? ` · ${recordSeconds}s` : ''}</span>
                      </>
                    )
                  ) : (
                    <>
                      <Mic className="w-3.5 h-3.5 opacity-80" />
                      <span>按住说话</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {typeof document !== 'undefined' &&
              (voiceHoldPressingUI || isRecording) &&
              createPortal(
                <WechatVoiceHoldOverlay
                  visible={voiceHoldPressingUI || isRecording}
                  isCancel={voiceHoldCancelUI}
                  seconds={recordSeconds}
                  liveTranscript={liveTranscript}
                />,
                document.body
              )}
          </div>
        ) : (
          <div data-ui-component="chatInputBar" className="wechat-input-bar px-3 pb-3 pt-1.5 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setVoiceModeOpen(true);
                setEmojiDrawerOpen(false);
                setToolboxOpen(false);
              }}
              className="w-8 h-8 rounded-full flex items-center justify-center transition-all shrink-0 cursor-pointer active:scale-95 hover:opacity-80"
              style={inputBarStyle.pillButtonStyle}
              title="语音输入"
            >
              <Mic className="w-4 h-4 stroke-[1.8]" />
            </button>

            <textarea
              ref={composerRef}
              rows={1}
              value={inputText}
              onFocus={() => {
                setToolboxOpen(false);
                setEmojiDrawerOpen(false);
              }}
              onChange={e => {
                setInputText(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(112, e.target.scrollHeight)}px`;
                if (toolboxOpen) setToolboxOpen(false);
                if (emojiDrawerOpen) setEmojiDrawerOpen(false);
              }}
              placeholder={isNovelMode ? '续写动作或对话...' : '发消息...'}
              className="weimian-input flex-1 min-h-8 max-h-28 overflow-y-auto resize-none leading-snug text-[13px] outline-none transition-all"
              style={{
                ...inputBarStyle.boxStyle,
                color: inputBarStyle.textColor,
              }}
            />

            <button
              type="button"
              onClick={() => {
                setEmojiDrawerOpen(!emojiDrawerOpen);
                setToolboxOpen(false);
              }}
              className="w-8 h-8 rounded-full flex items-center justify-center transition-all shrink-0 cursor-pointer active:scale-95 hover:opacity-80"
              style={inputBarStyle.pillButtonStyle}
              title="表情与热梗"
            >
              <Smile className="w-4 h-4 stroke-[1.8]" />
            </button>

            {inputText.trim() || quotedWorkbenchItem ? (
              <button
                type="button"
                onClick={() => handleSendText()}
                className="h-8 px-3 rounded-full border font-medium text-xs active:scale-95 transition-all flex items-center gap-1 shrink-0 cursor-pointer"
                style={{
                  backgroundColor: colorWithAlpha(theme.userBubbleColor || '#6384f7', Math.max(0.25, inputBarStyle.config.bgOpacity)),
                  borderColor: inputBorderColor,
                  color: userTextColor,
                  backdropFilter: inputBarStyle.config.blurPx > 0 ? `blur(${inputBarStyle.config.blurPx}px)` : undefined,
                  WebkitBackdropFilter: inputBarStyle.config.blurPx > 0 ? `blur(${inputBarStyle.config.blurPx}px)` : undefined,
                }}
              >
                <span>发送</span>
                <Send className="w-3 h-3" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setToolboxOpen(!toolboxOpen);
                  setEmojiDrawerOpen(false);
                }}
                className="w-8 h-8 rounded-full flex items-center justify-center transition-all shrink-0 cursor-pointer active:scale-95 hover:opacity-80"
                style={inputBarStyle.pillButtonStyle}
                title="更多"
              >
                <Plus className="w-4 h-4 stroke-[1.8]" />
              </button>
            )}
          </div>
        )}

        {emojiDrawerOpen && (
          <div
            data-ui-component="chatToolboxPanel"
            className="mx-3 mb-2.5 shadow-lg space-y-2.5 animate-fade-in"
            style={{
              ...toolboxStyle.boxStyle,
              color: toolboxStyle.textColor,
            }}
          >
            <div className="flex items-center gap-1 border-b border-slate-200/70 pb-1.5 text-[11px] font-medium">
              {([
                { id: 'emoji', label: 'Emoji' },
                { id: 'meme', label: '微信表情包' },
              ] as const).map(t => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setEmojiTab(t.id)}
                  className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                    emojiTab === t.id ? 'bg-slate-900 text-white' : 'hover:opacity-80'
                  }`}
                  style={emojiTab === t.id ? undefined : { color: toolboxStyle.textColor }}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {emojiTab === 'emoji' && (
              <div className="grid grid-cols-5 gap-2 max-h-40 overflow-y-auto">
                {quickEmojis.map(emo => (
                  <button
                    key={emo}
                    type="button"
                    onClick={() => setInputText(prev => prev + emo)}
                    className="p-2 rounded-xl text-lg hover:bg-white/60 active:scale-95 transition-transform cursor-pointer"
                  >
                    {emo}
                  </button>
                ))}
              </div>
            )}

            {emojiTab === 'meme' && (
              <div className="space-y-2.5">
                {onAddCustomMeme && (
                  <div className="flex items-center gap-1.5 bg-slate-50/90 p-1.5 rounded-xl border border-slate-200/70">
                    <input
                      ref={memeKeywordInputRef}
                      type="text"
                      value={newMemeKeyword}
                      onChange={e => setNewMemeKeyword(e.target.value)}
                      onClick={e => e.stopPropagation()}
                      onPointerDown={e => e.stopPropagation()}
                      onTouchStart={e => e.stopPropagation()}
                      onFocus={e => e.stopPropagation()}
                      placeholder="输入表情包名称（如：摸鱼/贴贴）"
                      className="flex-1 min-w-0 select-text px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] text-slate-800 placeholder:text-slate-400 outline-none focus:border-sky-500"
                      style={{ backgroundColor: '#ffffff', color: '#1e293b' }}
                    />
                    <input
                      ref={memeFileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async e => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        try {
                          const base64 = await compressImageFile(file, 360, 0.85);
                          const kw = newMemeKeyword.trim() || file.name.replace(/\.[^.]+$/, '').slice(0, 12) || '自定义表情包';
                          onAddCustomMeme(kw, base64);
                          setNewMemeKeyword('');
                          setMemeUploadTip(`已添加表情包「${kw}」`);
                          setTimeout(() => setMemeUploadTip(null), 2000);
                        } catch {
                          setMemeUploadTip('表情包图片读取失败');
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => memeFileInputRef.current?.click()}
                      className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-medium shrink-0 cursor-pointer"
                    >
                      + 上传表情
                    </button>
                  </div>
                )}
                {memeUploadTip && <div className="text-[10px] text-sky-700 px-1">{memeUploadTip}</div>}

                <div className="grid grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                  {(state.customMemes || []).map(cm => (
                    <div key={cm.id} className="relative flex flex-col items-center group">
                      <MemeStickerCard
                        tag={cm.keyword}
                        imageUrl={cm.imageUrl}
                        themeStyle={memeCardStyle}
                        compact
                        onClick={() => handleSendMeme(cm.keyword, cm.imageUrl)}
                      />
                      <span className="text-[9.5px] truncate max-w-[82px] mt-0.5" style={{ color: toolboxStyle.textColor }}>{cm.keyword}</span>
                      {onDeleteCustomMeme && (
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            onDeleteCustomMeme(cm.id);
                          }}
                          className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                          title="删除该表情包"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}
                  {MEME_STICKERS.map(st => (
                    <div key={st.id} className="flex justify-center">
                      <MemeStickerCard
                        tag={st.tag}
                        themeStyle={memeCardStyle}
                        compact
                        onClick={() => handleSendMeme(st.tag)}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 微信功能工具箱抽屉（独立受 chatToolboxPanel 控制） */}
        {toolboxOpen && (
          <div
            data-ui-component="chatToolboxPanel"
            className="mx-3 mb-2.5 shadow-lg grid grid-cols-4 gap-3.5 animate-fade-in select-none"
            style={{
              ...toolboxStyle.boxStyle,
              color: toolboxStyle.textColor,
            }}
          >
            <label className="flex flex-col items-center gap-1.5 cursor-pointer group">
              <input
                type="file"
                ref={imageInputRef}
                accept="image/*"
                onChange={handleImageUpload}
                className="hidden"
              />
              <div className="w-12 h-12 rounded-2xl flex items-center justify-center transition-all shadow-2xs group-hover:opacity-90" style={toolboxStyle.pillButtonStyle}>
                <ImageIcon className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-medium" style={{ color: toolboxStyle.textColor }}>照片</span>
            </label>

            <button
              type="button"
              onClick={() => handlePromptProactive(true)}
              className="flex flex-col items-center gap-1.5 group cursor-pointer"
            >
              <div className="w-12 h-12 rounded-2xl flex items-center justify-center transition-all shadow-2xs group-hover:opacity-90" style={toolboxStyle.pillButtonStyle}>
                <Volume2 className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-medium" style={{ color: toolboxStyle.textColor }}>要TA发语音</span>
            </button>

            <button type="button" onClick={() => onStartCall('voice')} className="flex flex-col items-center gap-1.5 group cursor-pointer">
              <div className="w-12 h-12 rounded-2xl flex items-center justify-center transition-all shadow-2xs group-hover:opacity-90" style={toolboxStyle.pillButtonStyle}>
                <Phone className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-medium" style={{ color: toolboxStyle.textColor }}>语音通话</span>
            </button>

            <button type="button" onClick={() => onStartCall('video')} className="flex flex-col items-center gap-1.5 group cursor-pointer">
              <div className="w-12 h-12 rounded-2xl flex items-center justify-center transition-all shadow-2xs group-hover:opacity-90" style={toolboxStyle.pillButtonStyle}>
                <Video className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-medium" style={{ color: toolboxStyle.textColor }}>视频通话</span>
            </button>

            <button type="button" onClick={onSendRedPacketDialog} className="flex flex-col items-center gap-1.5 group cursor-pointer">
              <div className="w-12 h-12 rounded-2xl flex items-center justify-center transition-all shadow-2xs group-hover:opacity-90" style={toolboxStyle.pillButtonStyle}>
                <span className="text-xl">🧧</span>
              </div>
              <span className="text-[11px] font-medium" style={{ color: toolboxStyle.textColor }}>红包</span>
            </button>

            <button type="button" onClick={onOpenTransfer} className="flex flex-col items-center gap-1.5 group cursor-pointer">
              <div className="w-12 h-12 rounded-2xl flex items-center justify-center transition-all shadow-2xs group-hover:opacity-90" style={toolboxStyle.pillButtonStyle}>
                <span className="text-lg font-bold font-mono">¥</span>
              </div>
              <span className="text-[11px] font-medium" style={{ color: toolboxStyle.textColor }}>转账</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setToolboxOpen(false);
                onOpenMusic?.();
              }}
              className="flex flex-col items-center gap-1.5 group cursor-pointer"
            >
              <div className="w-12 h-12 rounded-2xl flex items-center justify-center transition-all shadow-2xs group-hover:opacity-90" style={toolboxStyle.pillButtonStyle}>
                <Music className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-medium" style={{ color: toolboxStyle.textColor }}>一起听音乐</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onUpdateCharacter?.({
                  ...character,
                  chatDisplayMode: isNovelMode ? 'wechat' : 'novel',
                });
                setToolboxOpen(false);
              }}
              className="flex flex-col items-center gap-1.5 group cursor-pointer"
            >
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all shadow-2xs ${
                  isNovelMode ? 'bg-slate-900 text-amber-300 border border-slate-800' : 'group-hover:opacity-90'
                }`}
                style={isNovelMode ? undefined : toolboxStyle.pillButtonStyle}
              >
                <BookOpen className="w-5 h-5" />
              </div>
              <span
                className={`text-[11px] font-medium ${isNovelMode ? 'text-amber-600 font-bold' : ''}`}
                style={isNovelMode ? undefined : { color: toolboxStyle.textColor }}
              >
                {isNovelMode ? '小说模式中' : '小说模式'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onUpdateCharacter?.({
                  ...character,
                  showThoughtChain: !showThoughtChain,
                });
                setToolboxOpen(false);
              }}
              className="flex flex-col items-center gap-1.5 group cursor-pointer"
            >
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all shadow-2xs ${
                  showThoughtChain ? 'bg-slate-900 text-cyan-300 border border-slate-800' : 'group-hover:opacity-90'
                }`}
                style={showThoughtChain ? undefined : toolboxStyle.pillButtonStyle}
              >
                <Brain className="w-5 h-5" />
              </div>
              <span
                className={`text-[11px] font-medium ${showThoughtChain ? 'text-cyan-600 font-bold' : ''}`}
                style={showThoughtChain ? undefined : { color: toolboxStyle.textColor }}
              >
                {showThoughtChain ? '思考链已开' : '打开思考链'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleOpenLocationModal}
              className="flex flex-col items-center gap-1.5 group cursor-pointer"
            >
              <div className="w-12 h-12 rounded-2xl flex items-center justify-center transition-all shadow-2xs group-hover:opacity-90" style={toolboxStyle.pillButtonStyle}>
                <MapPin className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-medium" style={{ color: toolboxStyle.textColor }}>发送定位</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setToolboxOpen(false);
                setWeatherError(null);
                setWeatherModalOpen(true);
              }}
              className="flex flex-col items-center gap-1.5 group cursor-pointer"
            >
              <div className="w-12 h-12 rounded-2xl flex items-center justify-center transition-all shadow-2xs group-hover:opacity-90" style={toolboxStyle.pillButtonStyle}>
                <CloudSun className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-medium" style={{ color: toolboxStyle.textColor }}>查天气</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setToolboxOpen(false);
                setSearchModalOpen(true);
              }}
              className="flex flex-col items-center gap-1.5 group cursor-pointer"
            >
              <div className="w-12 h-12 rounded-2xl flex items-center justify-center transition-all shadow-2xs group-hover:opacity-90" style={toolboxStyle.pillButtonStyle}>
                <Search className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-medium" style={{ color: toolboxStyle.textColor }}>查找聊天</span>
            </button>
          </div>
        )}
          </>
        )}
      </div>

      {/* 转账收款 / 退回 / 回执弹窗（自适应尺寸 + 收款后明确关闭按钮） */}
      {pendingTransferModalMsg && (() => {
        const liveMsg = messages.find(m => m.id === pendingTransferModalMsg.id) || pendingTransferModalMsg;
        const isIncoming = liveMsg.sender !== 'user';
        const isReceived = liveMsg.transferStatus === 'received';
        const isRejected = liveMsg.transferStatus === 'rejected';
        const isPending = !isReceived && !isRejected;

        return (
          <div
            onClick={() => setPendingTransferModalMsg(null)}
            className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div
              onClick={e => e.stopPropagation()}
              className="w-fit min-w-[232px] max-w-[280px] bg-white/95 backdrop-blur-xl rounded-3xl p-5 shadow-2xl border border-white text-center space-y-3.5 relative"
            >
              <button
                type="button"
                onClick={() => setPendingTransferModalMsg(null)}
                className="absolute top-3 right-3 w-7 h-7 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                title="关闭"
              >
                <X className="w-4 h-4" />
              </button>

              <div
                className={`w-11 h-11 rounded-2xl text-white font-bold text-lg flex items-center justify-center mx-auto shadow-md ${
                  isReceived ? 'bg-sky-500/80 backdrop-blur-md' : isRejected ? 'bg-rose-400' : 'bg-amber-500'
                }`}
              >
                {isReceived ? <CheckCircle2 className="w-6 h-6" /> : isRejected ? <RotateCcw className="w-5 h-5" /> : '¥'}
              </div>

              <div>
                <div className="text-xs text-slate-500">
                  {isReceived
                    ? isIncoming
                      ? '已确认收款，存入你的零钱'
                      : `${character.name || 'TA'} 已收款`
                    : isRejected
                    ? isIncoming
                      ? '你已退回该笔转账'
                      : `${character.name || 'TA'} 已退回转账`
                    : isIncoming
                    ? `${character.name || 'TA'} 向你发起转账`
                    : `等待 ${character.name || 'TA'} 确认收款`}
                </div>
                <div className="text-2xl font-bold font-mono text-slate-900 mt-1">
                  ¥{(liveMsg.transferAmount || 0).toFixed(2)}
                </div>
                {liveMsg.transferRemark && (
                  <div className="text-xs text-slate-500 mt-1 px-2">
                    {liveMsg.transferRemark}
                  </div>
                )}
              </div>

              {isIncoming && isPending ? (
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleConfirmReceiveTransfer(liveMsg)}
                    className="w-full py-2.5 px-6 rounded-2xl bg-white/40 hover:bg-white/65 backdrop-blur-md border border-slate-300/80 text-slate-800 text-sm font-semibold cursor-pointer shadow-xs"
                  >
                    确认收款
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRejectReceiveTransfer(liveMsg)}
                    className="w-full py-2.5 px-6 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium cursor-pointer"
                  >
                    退回转账
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingTransferModalMsg(null)}
                    className="w-full py-2 px-6 rounded-xl text-slate-400 hover:text-slate-600 text-xs cursor-pointer"
                  >
                    关闭
                  </button>
                </div>
              ) : (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setPendingTransferModalMsg(null)}
                    className="w-full py-2.5 px-6 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer shadow-sm"
                  >
                    关闭
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* 图片提示词确认与微调弹窗（小说模式 & 对话模式通用） */}
      {imagePromptModal && (
        <div
          onClick={() => {
            if (!imagePromptModal.isGenerating) setImagePromptModal(null);
          }}
          className="absolute inset-0 z-50 bg-slate-950/45 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4 animate-fade-in"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-[360px] max-h-[86%] overflow-y-auto bg-white/95 backdrop-blur-2xl rounded-3xl p-5 shadow-2xl border border-white text-slate-900 space-y-4 relative"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-slate-900 tracking-tight">
                  {imagePromptModal.targetType === 'moment' ? '确认朋友圈生图提示词' : '确认生图提示词'}
                </h3>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                  <span>
                    {imagePromptModal.targetType === 'moment'
                      ? `${character.name || 'TA'} · 确认后将自动配图到朋友圈`
                      : `${character.name || 'TA'} 拟好了画面描述`}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{state.apiConfig.imageProvider || 'pollinations'}</span>
                  {state.apiConfig.imageModel?.trim() && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[11px]">{state.apiConfig.imageModel.trim()}</span>
                    </>
                  )}
                  {state.apiConfig.imageSize?.trim() && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{state.apiConfig.imageSize.trim()}</span>
                    </>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={Boolean(imagePromptModal.isGenerating)}
                onClick={() => setImagePromptModal(null)}
                className="min-h-[40px] min-w-[40px] -mr-1.5 -mt-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer disabled:opacity-40"
                title="关闭"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {imagePromptModal.targetType === 'moment' && imagePromptModal.momentContent ? (
              <div className="text-xs text-slate-700 bg-slate-50 rounded-2xl px-3.5 py-2.5 border border-slate-100 space-y-1">
                <div className="text-[11px] font-medium text-slate-500">朋友圈正文</div>
                <div className="leading-relaxed">{imagePromptModal.momentContent}</div>
              </div>
            ) : (
              imagePromptModal.caption && (
                <div className="text-xs text-slate-600 bg-slate-50 rounded-2xl px-3.5 py-2.5 border border-slate-100">
                  画面主题：{imagePromptModal.caption}
                </div>
              )
            )}

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-slate-700">
                  {isNaiConfigured(state.apiConfig) ? '正向提示词 (NAI Tag)' : '正向提示词 (Prompt)'}
                </label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={Boolean(imagePromptModal.isGenerating)}
                    onClick={() => {
                      promptEditedByUserRef.current = true;
                      setImagePromptModal(prev => (prev ? { ...prev, prompt: '', error: null } : null));
                    }}
                    className="px-2 py-1 rounded-lg text-[11px] font-medium text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer disabled:opacity-45"
                  >
                    清空
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(imagePromptModal.isDrafting || imagePromptModal.isGenerating)}
                    onClick={handleRedraftImagePrompt}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-100 flex items-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`w-3 h-3 ${imagePromptModal.isDrafting ? 'animate-spin' : ''}`} />
                    <span>
                      {imagePromptModal.isDrafting
                        ? '重拟中...'
                        : isNaiConfigured(state.apiConfig)
                          ? 'AI重拟Tag'
                          : '重新拟词'}
                    </span>
                  </button>
                </div>
              </div>
              <ExpandableTextarea
                modalTitle="生图画面提示词"
                rows={4}
                value={imagePromptModal.prompt}
                disabled={Boolean(imagePromptModal.isGenerating)}
                onChange={e => {
                  promptEditedByUserRef.current = true;
                  setImagePromptModal(prev => (prev ? { ...prev, prompt: e.target.value, error: null } : null));
                }}
                placeholder="输入希望生成的英文画面提示词..."
                className="w-full rounded-2xl border border-slate-200 bg-slate-50/80 focus:bg-white focus:border-slate-400 px-3.5 py-2.5 text-xs text-slate-900 leading-relaxed outline-none transition-colors"
              />
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {(isNaiConfigured(state.apiConfig)
                  ? [
                      { label: '+ 精致特写', suffix: ', close-up, detailed face, detailed eyes' },
                      { label: '+ 温柔柔光', suffix: ', soft lighting, warm light, bokeh, depth of field' },
                      { label: '+ 自拍视角', suffix: ', selfie, looking at viewer, gentle smile' },
                      { label: '+ 夜景氛围', suffix: ', night, warm indoor lamp, atmospheric' },
                    ]
                  : [
                      { label: '+ 真实摄影', suffix: ', candid smartphone photo, natural skin texture, film grain' },
                      { label: '+ 日系插画', suffix: ', delicate anime illustration aesthetic, soft cel shading' },
                      { label: '+ 电影柔光', suffix: ', cinematic soft bokeh, golden hour atmospheric lighting' },
                      { label: '+ 竖屏 9:16', suffix: ', vertical 9:16 portrait framing' },
                    ]
                ).map(opt => (
                  <button
                    key={opt.label}
                    type="button"
                    disabled={Boolean(imagePromptModal.isGenerating)}
                    onClick={() => {
                      promptEditedByUserRef.current = true;
                      setImagePromptModal(prev =>
                        prev
                          ? {
                              ...prev,
                              prompt: prev.prompt.trim().replace(/,\s*$/, '') + opt.suffix,
                            }
                          : null
                      );
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-[11px] font-medium text-slate-700 cursor-pointer whitespace-nowrap shrink-0 transition-colors disabled:opacity-45"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="pt-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-700">
                    负面提示词 (Negative Prompt)
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={Boolean(imagePromptModal.isGenerating)}
                      onClick={() =>
                        setImagePromptModal(prev =>
                          prev ? { ...prev, negativePrompt: resolveDefaultNegativePrompt(state.apiConfig) } : null
                        )
                      }
                      className="px-2 py-0.5 rounded-lg text-[10px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer disabled:opacity-45"
                    >
                      默认
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(imagePromptModal.isGenerating)}
                      onClick={() =>
                        setImagePromptModal(prev => (prev ? { ...prev, negativePrompt: '' } : null))
                      }
                      className="px-2 py-0.5 rounded-lg text-[10px] font-medium text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer disabled:opacity-45"
                    >
                      清空
                    </button>
                  </div>
                </div>
                <ExpandableTextarea
                  modalTitle="生图负面提示词"
                  rows={2}
                  value={imagePromptModal.negativePrompt}
                  disabled={Boolean(imagePromptModal.isGenerating)}
                  onChange={e =>
                    setImagePromptModal(prev => (prev ? { ...prev, negativePrompt: e.target.value } : null))
                  }
                  placeholder="填写不希望出现在画面中的元素（留空则使用模型默认负面词）"
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50/80 focus:bg-white focus:border-slate-400 px-3.5 py-2 text-[11px] font-mono text-slate-800 leading-relaxed outline-none transition-colors"
                />
              </div>
            </div>

            {imagePromptModal.error && (
              <div className="px-3 py-2 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-1.5">
                <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                <span>{imagePromptModal.error}</span>
              </div>
            )}

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={Boolean(imagePromptModal.isGenerating)}
                onClick={() => setImagePromptModal(null)}
                className="min-h-[44px] px-4 py-2 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-45"
              >
                {imagePromptModal.targetType === 'moment' ? '跳过配图' : '取消'}
              </button>
              <button
                type="button"
                disabled={Boolean(imagePromptModal.isGenerating || !imagePromptModal.prompt.trim())}
                onClick={handleConfirmGenerateImage}
                className="flex-1 min-h-[44px] px-4 py-2 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-md cursor-pointer whitespace-nowrap disabled:opacity-50 active:scale-[0.99] transition-all"
              >
                {imagePromptModal.isGenerating ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>正在调用接口生图...</span>
                  </>
                ) : (
                  <>
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>{imagePromptModal.targetType === 'moment' ? '确认生图并配图' : '确认生成并发送'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 自由选字复制弹窗 */}
      {selectTextModalContent !== null && (
        <div
          onClick={() => setSelectTextModalContent(null)}
          className="fixed inset-0 z-[70] bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-white p-4 shadow-2xl border border-slate-100 space-y-3 select-text"
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-sky-600" />
                <span>自由选字复制</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectTextModalContent(null)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              在下方文本框内长按可拖动选区挑选任意片段，或直接点底部按钮复制。
            </p>
            <textarea
              ref={selectTextAreaRef}
              readOnly
              value={selectTextModalContent}
              rows={7}
              className="w-full p-3 rounded-2xl border border-slate-200 bg-slate-50 text-xs leading-relaxed text-slate-800 select-text outline-none focus:border-sky-400 resize-none"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const ta = selectTextAreaRef.current;
                  let picked = '';
                  if (ta && typeof ta.selectionStart === 'number' && typeof ta.selectionEnd === 'number' && ta.selectionEnd > ta.selectionStart) {
                    picked = selectTextModalContent.slice(ta.selectionStart, ta.selectionEnd);
                  } else {
                    picked = window.getSelection()?.toString() || '';
                  }
                  if (!picked.trim()) {
                    showAppToast('请先在上方长按拖动选中一段文字，或直接点「复制全文」');
                    return;
                  }
                  void copyTextToClipboard(picked, '已复制选中文字');
                }}
                className="flex-1 min-h-[42px] px-3 py-2 rounded-2xl border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-semibold cursor-pointer"
              >
                复制选中部分
              </button>
              <button
                type="button"
                onClick={() => {
                  void copyTextToClipboard(selectTextModalContent, '已复制全部文字');
                  setSelectTextModalContent(null);
                }}
                className="flex-1 min-h-[42px] px-3 py-2 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
              >
                复制全文
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 视口安全定位悬浮长按菜单（支持 chatContextMenu 外观自定义） */}
      {menuState && (() => {
        const menuMsg = displayedMessages.find(m => m.id === menuState.msgId);
        if (!menuMsg) return null;
        const isMenuUser = menuMsg.sender === 'user';
        const isMenuSystem = menuMsg.sender === 'system';
        const cleanMenuText =
          !isMenuUser && !isMenuSystem
            ? sanitizeLeakedPromptTags(menuMsg.content, true) || menuMsg.content
            : menuMsg.content;

        const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
        const vh = typeof window !== 'undefined' ? window.innerHeight : 844;
        const menuWidth = 256;
        const menuHeight = 148;
        const clampedLeft = Math.max(8, Math.min(vw - menuWidth - 8, menuState.x - menuWidth / 2));
        const preferAbove = menuState.y > vh * 0.45;
        const rawTop = preferAbove ? menuState.y - menuHeight - 14 : menuState.y + 18;
        const clampedTop = Math.max(56, Math.min(vh - menuHeight - 72, rawTop));

        return (
          <div
            onClick={() => setMenuState(null)}
            className="fixed inset-0 z-[60]"
          >
            <div
              data-ui-component="chatContextMenu"
              onClick={e => e.stopPropagation()}
              onPointerDown={e => e.stopPropagation()}
              className="fixed w-[256px] p-1.5 shadow-[0_14px_38px_rgba(15,23,42,0.42)] animate-fade-in grid grid-cols-4 gap-0.5"
              style={{
                left: `${clampedLeft}px`,
                top: `${clampedTop}px`,
                ...contextMenuStyle.boxStyle,
                color: contextMenuStyle.textColor,
              }}
            >
              {menuMsg.type === 'call_log' && (
                <button
                  type="button"
                  onClick={e => {
                    e.stopPropagation();
                    setActiveCallLogMsg(menuMsg);
                    setMenuState(null);
                  }}
                  className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl hover:bg-white/12 active:bg-white/20 text-[10.5px] font-medium transition-colors cursor-pointer"
                >
                  {menuMsg.callType === 'video' ? (
                    <Video className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Phone className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                  <span>通话内容</span>
                </button>
              )}

              {menuMsg.type === 'voice' && (
                <button
                  type="button"
                  onClick={e => {
                    e.stopPropagation();
                    handleToggleTranscript(menuMsg.id);
                  }}
                  className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl hover:bg-white/12 active:bg-white/20 text-[10.5px] font-medium transition-colors cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-sky-400" />
                  <span>{menuMsg.transcriptVisible ? '收起文字' : '转文字'}</span>
                </button>
              )}

              {!isMenuSystem &&
                (menuMsg.type === 'text' || menuMsg.type === 'voice') &&
                (Boolean(menuMsg.translatedContent) || isTranslatableForeignText(cleanMenuText, character.voiceLanguage)) && (
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      void handleToggleTranslateMessage(menuMsg);
                    }}
                    className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl hover:bg-white/12 active:bg-white/20 text-[10.5px] font-medium transition-colors cursor-pointer"
                  >
                    <Languages className="w-3.5 h-3.5 text-emerald-400" />
                    <span>
                      {menuMsg.showTranslation &&
                      Boolean(resolveDisplayedBubbleTranslation(menuMsg, messages, character.voiceLanguage))
                        ? '隐藏译文'
                        : failedTranslateMsgIds[menuMsg.id]
                          ? '重试翻译'
                          : '翻译'}
                    </span>
                  </button>
                )}

              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  setQuoteTarget({
                    id: menuMsg.id,
                    senderName: isMenuUser ? userName : character.name || 'TA',
                    content: cleanMenuText,
                  });
                  setMenuState(null);
                }}
                className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl hover:bg-white/12 active:bg-white/20 text-[10.5px] font-medium transition-colors cursor-pointer"
              >
                <Reply className="w-3.5 h-3.5" />
                <span>引用</span>
              </button>

              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  onAddMemory(cleanMenuText, '重要事件');
                  setMenuState(null);
                }}
                className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl hover:bg-white/12 active:bg-white/20 text-[10.5px] font-medium transition-colors cursor-pointer"
              >
                <Bookmark className="w-3.5 h-3.5 text-amber-400" />
                <span>存记忆</span>
              </button>

              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  onAddFavorite(menuMsg);
                  setMenuState(null);
                }}
                className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl hover:bg-white/12 active:bg-white/20 text-[10.5px] font-medium transition-colors cursor-pointer"
              >
                <Star className="w-3.5 h-3.5 text-pink-400" />
                <span>收藏</span>
              </button>

              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  const sel = window.getSelection()?.toString()?.trim();
                  void copyTextToClipboard(sel || cleanMenuText);
                  setMenuState(null);
                }}
                className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl hover:bg-white/12 active:bg-white/20 text-[10.5px] font-medium transition-colors cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>复制</span>
              </button>

              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  setSelectTextModalContent(cleanMenuText);
                  setMenuState(null);
                }}
                className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl hover:bg-white/12 active:bg-white/20 text-[10.5px] font-medium transition-colors cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-cyan-400" />
                <span>选字</span>
              </button>

              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  handleEnterMultiSelect(menuMsg.id);
                }}
                className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl hover:bg-white/12 active:bg-white/20 text-[10.5px] font-medium transition-colors cursor-pointer"
              >
                <CheckSquare className="w-3.5 h-3.5 text-indigo-400" />
                <span>多选</span>
              </button>

              {!isMenuUser && (menuMsg.type === 'text' || menuMsg.type === 'voice') && (
                <button
                  type="button"
                  onClick={e => {
                    e.stopPropagation();
                    handleRegenerateMessage(menuMsg);
                  }}
                  className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl hover:bg-white/12 active:bg-white/20 text-[10.5px] font-medium transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-sky-400" />
                  <span>重说</span>
                </button>
              )}

              {onTruncateAfterMessage && (
                <button
                  type="button"
                  onClick={e => {
                    e.stopPropagation();
                    onTruncateAfterMessage(menuMsg.id);
                    setMenuState(null);
                  }}
                  className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl hover:bg-white/12 active:bg-white/20 text-[10.5px] font-medium transition-colors cursor-pointer"
                >
                  <History className="w-3.5 h-3.5 text-violet-400" />
                  <span>回溯</span>
                </button>
              )}

              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  onUpdateMessages(prev => prev.filter(m => m.id !== menuMsg.id));
                  setMenuState(null);
                }}
                className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl hover:bg-white/12 active:bg-white/20 text-[10.5px] font-medium text-rose-400 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>删除</span>
              </button>
            </div>
          </div>
        );
      })()}

      {/* 发送定位弹窗（高德导航开启时优先读取实时定位预览，关闭或切换时支持关键词搜索；支持 chatLocationModal 自定义美化） */}
      {amapLocationModalOpen && (
        <div
          onClick={() => setAmapLocationModalOpen(false)}
          className="fixed inset-0 z-[70] bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 sm:p-4"
        >
          <div
            data-ui-component="chatLocationModal"
            onClick={e => e.stopPropagation()}
            className="w-full max-w-sm shadow-2xl space-y-3 max-h-[84vh] flex flex-col overflow-hidden"
            style={{
              ...locationModalStyle.boxStyle,
              paddingLeft: `${Math.max(16, locationModalStyle.config.paddingX ?? 18)}px`,
              paddingRight: `${Math.max(16, locationModalStyle.config.paddingX ?? 18)}px`,
              paddingTop: `${Math.max(16, locationModalStyle.config.paddingY ?? 18)}px`,
              paddingBottom: `${Math.max(16, locationModalStyle.config.paddingY ?? 18)}px`,
              color: locationModalStyle.textColor,
            }}
          >
            <div className="flex items-center justify-between gap-2 min-w-0 shrink-0">
              <div className="text-sm font-bold flex items-center gap-1.5 min-w-0">
                <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="truncate">{character.enableAmap && !amapShowSearchMode ? '实时定位' : '发送定位'}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {character.enableAmap && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextSearch = !amapShowSearchMode;
                      setAmapShowSearchMode(nextSearch);
                      if (!nextSearch && !amapLivePreview) {
                        fetchLiveAmapLocation();
                      }
                    }}
                    className="px-2.5 py-1 rounded-full bg-black/5 hover:bg-black/10 text-[11px] font-medium cursor-pointer"
                  >
                    {amapShowSearchMode ? '实时定位' : '改搜地点'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAmapLocationModalOpen(false)}
                  className="p-1.5 rounded-full opacity-60 hover:opacity-100 hover:bg-black/5 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {character.enableAmap && !amapShowSearchMode ? (
              <div className="flex-1 min-w-0 space-y-2.5 overflow-y-auto overflow-x-hidden pr-0.5">
                {amapLiveLoading ? (
                  <div className="py-8 flex flex-col items-center justify-center gap-2 text-xs opacity-75">
                    <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
                    <span>正在定位...</span>
                  </div>
                ) : (
                  <>
                    {amapLiveError && (
                      <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800 leading-relaxed break-words">
                        {amapLiveError}
                      </div>
                    )}

                    <div className="p-3 rounded-2xl bg-black/[0.04] space-y-2.5 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold opacity-75">位置详情</span>
                        <button
                          type="button"
                          onClick={fetchLiveAmapLocation}
                          className="text-[11px] text-emerald-600 hover:text-emerald-700 font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <LocateFixed className="w-3 h-3" />
                          <span>重新定位</span>
                        </button>
                      </div>

                      <div className="min-w-0">
                        <label className="block text-[10.5px] opacity-65 mb-1">地点名称</label>
                        <input
                          type="text"
                          value={amapLivePreview?.name || ''}
                          onChange={e =>
                            setAmapLivePreview(prev => ({
                              name: e.target.value,
                              address: prev?.address || '',
                              city: prev?.city || '',
                              lng: prev?.lng,
                              lat: prev?.lat,
                            }))
                          }
                          placeholder="输入地点名称"
                          className="w-full min-w-0 px-3 py-2 rounded-xl border border-slate-200/80 bg-white/90 text-xs text-slate-800 outline-none focus:border-emerald-400"
                        />
                      </div>

                      <div className="grid grid-cols-3 gap-2 min-w-0">
                        <div className="col-span-1 min-w-0">
                          <label className="block text-[10.5px] opacity-65 mb-1">城市</label>
                          <input
                            type="text"
                            value={amapLivePreview?.city || ''}
                            onChange={e =>
                              setAmapLivePreview(prev => ({
                                name: prev?.name || '',
                                address: prev?.address || '',
                                city: e.target.value,
                                lng: prev?.lng,
                                lat: prev?.lat,
                              }))
                            }
                            placeholder="城市"
                            className="w-full min-w-0 px-2.5 py-2 rounded-xl border border-slate-200/80 bg-white/90 text-xs text-slate-800 outline-none focus:border-emerald-400"
                          />
                        </div>
                        <div className="col-span-2 min-w-0">
                          <label className="block text-[10.5px] opacity-65 mb-1">详细地址</label>
                          <input
                            type="text"
                            value={amapLivePreview?.address || ''}
                            onChange={e =>
                              setAmapLivePreview(prev => ({
                                name: prev?.name || '',
                                address: e.target.value,
                                city: prev?.city || '',
                                lng: prev?.lng,
                                lat: prev?.lat,
                              }))
                            }
                            placeholder="详细地址"
                            className="w-full min-w-0 px-3 py-2 rounded-xl border border-slate-200/80 bg-white/90 text-xs text-slate-800 outline-none focus:border-emerald-400"
                          />
                        </div>
                      </div>

                      {amapLivePreview?.lng !== undefined && amapLivePreview?.lat !== undefined && (
                        <div className="text-[10.5px] font-mono opacity-65 break-all">
                          实时坐标：{amapLivePreview.lng}, {amapLivePreview.lat}
                        </div>
                      )}
                    </div>

                    <input
                      type="text"
                      value={amapCustomNote}
                      onChange={e => setAmapCustomNote(e.target.value)}
                      placeholder="附言"
                      className="w-full min-w-0 px-3 py-2 rounded-xl border border-slate-200/80 bg-white/90 text-xs text-slate-700 outline-none focus:border-emerald-400"
                    />

                    <button
                      type="button"
                      disabled={!amapLivePreview?.name?.trim()}
                      onClick={() => {
                        if (!amapLivePreview?.name?.trim()) return;
                        void handleSendUserLocation({
                          name: amapLivePreview.name.trim(),
                          address: amapLivePreview.address.trim() || undefined,
                          city: amapLivePreview.city.trim() || undefined,
                          lat: amapLivePreview.lat,
                          lng: amapLivePreview.lng,
                        });
                      }}
                      className="w-full py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-45 cursor-pointer"
                    >
                      确认发送定位给 {character.name || 'TA'}
                    </button>
                  </>
                )}
              </div>
            ) : (
              <div className="flex-1 min-w-0 flex flex-col space-y-2.5 overflow-hidden">
                <div className="flex items-center gap-1.5 min-w-0">
                  <input
                    type="text"
                    value={amapCity}
                    onChange={e => setAmapCity(e.target.value)}
                    placeholder="城市"
                    className="w-[68px] shrink-0 px-2.5 py-2 rounded-xl border border-slate-200/80 bg-white/85 text-xs text-slate-800 outline-none focus:border-emerald-400"
                  />
                  <input
                    type="text"
                    value={amapQuery}
                    onChange={e => setAmapQuery(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') void handleSearchAmap();
                    }}
                    placeholder="搜地点或手动输入名称"
                    className="flex-1 min-w-0 px-2.5 py-2 rounded-xl border border-slate-200/80 bg-white/85 text-xs text-slate-800 outline-none focus:border-emerald-400"
                  />
                  <button
                    type="button"
                    disabled={amapSearching || !amapQuery.trim()}
                    onClick={() => void handleSearchAmap()}
                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1 disabled:opacity-45 shrink-0 cursor-pointer"
                  >
                    {amapSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                    <span>搜</span>
                  </button>
                </div>

                <input
                  type="text"
                  value={amapCustomNote}
                  onChange={e => setAmapCustomNote(e.target.value)}
                  placeholder="附言"
                  className="w-full min-w-0 px-3 py-1.5 rounded-xl border border-slate-200/80 bg-white/85 text-[11px] text-slate-700 outline-none focus:border-emerald-400"
                />

                {amapSearchError && (
                  <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800 leading-relaxed break-words">
                    {amapSearchError}
                  </div>
                )}

                <div className="flex-1 overflow-y-auto space-y-1.5 max-h-56">
                  {amapResults.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        void handleSendUserLocation({
                          name: item.name,
                          address: item.address,
                          city: item.cityname,
                          lat: item.lat,
                          lng: item.lng,
                        })
                      }
                      className="w-full text-left px-3 py-2 rounded-2xl border border-slate-200/60 bg-white/70 hover:border-emerald-300 hover:bg-emerald-50/70 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-slate-800 truncate">{item.name}</div>
                        {item.distanceMeters !== undefined && (
                          <span className="text-[10px] font-mono text-emerald-700 shrink-0">
                            {formatAmapDistance(item.distanceMeters)}
                          </span>
                        )}
                      </div>
                      <div className="text-[10.5px] text-slate-500 truncate mt-0.5">
                        {item.cityname ? `${item.cityname} · ` : ''}{item.address || item.type || '点击发送该定位'}
                      </div>
                    </button>
                  ))}
                </div>

                {amapQuery.trim() && (
                  <button
                    type="button"
                    onClick={() =>
                      void handleSendUserLocation({
                        name: amapQuery.trim(),
                        city: amapCity.trim() || undefined,
                      })
                    }
                    className="w-full py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer truncate px-3"
                  >
                    发送「{amapQuery.trim()}」
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 实时查天气弹窗（支持 chatWeatherModal 自定义美化） */}
      {weatherModalOpen && (
        <div
          onClick={() => setWeatherModalOpen(false)}
          className="fixed inset-0 z-[70] bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 sm:p-4"
        >
          <div
            data-ui-component="chatWeatherModal"
            onClick={e => e.stopPropagation()}
            className="w-full max-w-sm shadow-2xl space-y-3 max-h-[84vh] flex flex-col overflow-hidden"
            style={{
              ...weatherModalStyle.boxStyle,
              paddingLeft: `${Math.max(16, weatherModalStyle.config.paddingX ?? 18)}px`,
              paddingRight: `${Math.max(16, weatherModalStyle.config.paddingX ?? 18)}px`,
              paddingTop: `${Math.max(16, weatherModalStyle.config.paddingY ?? 18)}px`,
              paddingBottom: `${Math.max(16, weatherModalStyle.config.paddingY ?? 18)}px`,
              color: weatherModalStyle.textColor,
            }}
          >
            <div className="flex items-center justify-between gap-2 min-w-0 shrink-0">
              <div className="text-sm font-bold flex items-center gap-1.5 min-w-0">
                <CloudSun className="w-4 h-4 text-sky-600 shrink-0" />
                <span className="truncate">实时天气查询</span>
              </div>
              <button
                type="button"
                onClick={() => setWeatherModalOpen(false)}
                className="p-1.5 rounded-full opacity-60 hover:opacity-100 hover:bg-black/5 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden space-y-3 pr-0.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <input
                  type="text"
                  value={weatherCityInput}
                  onChange={e => setWeatherCityInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') void handleQueryWeather();
                  }}
                  placeholder="输入城市名（如 北京、上海）"
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200/80 bg-white/85 text-xs text-slate-800 outline-none focus:border-sky-400"
                />
                <button
                  type="button"
                  disabled={weatherLoading || !weatherCityInput.trim()}
                  onClick={() => void handleQueryWeather()}
                  className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold flex items-center gap-1 disabled:opacity-45 shrink-0 cursor-pointer"
                >
                  {weatherLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                  <span>查询</span>
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {['北京', '上海', '广州', '深圳', '杭州', '成都', '香港'].map(city => (
                  <button
                    key={city}
                    type="button"
                    onClick={() => {
                      setWeatherCityInput(city);
                      void handleQueryWeather(city);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-black/[0.06] hover:bg-sky-500/15 text-[11px] hover:text-sky-700 cursor-pointer"
                  >
                    {city}
                  </button>
                ))}
              </div>

              {weatherError && (
                <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-[11px] text-rose-700 break-words">
                  {weatherError}
                </div>
              )}

              {weatherPreview && (
                <div className="rounded-2xl border border-sky-200/80 bg-gradient-to-br from-sky-50/90 via-blue-50/90 to-indigo-50/90 p-3.5 space-y-2.5 text-slate-900 min-w-0">
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate">{weatherPreview.city}</div>
                      <div className="text-xs text-sky-700 font-medium mt-0.5 truncate">
                        {weatherPreview.condition}{weatherPreview.aqi ? ` · 空气${weatherPreview.aqi}` : ''}
                      </div>
                    </div>
                    <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 shrink-0">
                      {weatherPreview.tempC}°C
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600 break-words">
                    {weatherPreview.tempMin !== undefined && weatherPreview.tempMax !== undefined && (
                      <span>今日 {weatherPreview.tempMin}~{weatherPreview.tempMax}°C</span>
                    )}
                    {weatherPreview.feelsLikeC !== undefined && <span>体感 {weatherPreview.feelsLikeC}°C</span>}
                    {weatherPreview.humidity !== undefined && <span>湿度 {weatherPreview.humidity}%</span>}
                    {weatherPreview.windText ? (
                      <span>{weatherPreview.windText}</span>
                    ) : (
                      weatherPreview.windKmh !== undefined && <span>风速 {weatherPreview.windKmh}km/h</span>
                    )}
                    {weatherPreview.source && <span>来源：{weatherPreview.source}</span>}
                  </div>
                  {weatherPreview.forecast && weatherPreview.forecast.length > 0 && (
                    <div className="grid grid-cols-3 gap-1.5 pt-1">
                      {weatherPreview.forecast.slice(0, 3).map(f => (
                        <div key={f.date} className="bg-white/85 rounded-xl px-2 py-1.5 text-center text-[10.5px] min-w-0">
                          <div className="text-slate-400 text-[10px]">{f.date.slice(5)}</div>
                          <div className="font-medium text-slate-800 truncate">{f.condition}</div>
                          <div className="font-mono text-slate-600">{f.minC}~{f.maxC}°</div>
                        </div>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleSendWeatherCard(weatherPreview)}
                    className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer truncate px-3"
                  >
                    发送天气卡片给 {character.name || 'TA'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 通话内容记录弹窗（支持 chatCallLogModal 自定义美化） */}
      {activeCallLogMsg && (
        <div
          onClick={() => setActiveCallLogMsg(null)}
          className="fixed inset-0 z-[75] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            data-ui-component="chatCallLogModal"
            onClick={e => e.stopPropagation()}
            className="w-full max-w-sm shadow-2xl space-y-3 max-h-[82vh] flex flex-col overflow-hidden"
            style={{
              ...callLogModalStyle.boxStyle,
              paddingLeft: `${Math.max(16, callLogModalStyle.config.paddingX ?? 18)}px`,
              paddingRight: `${Math.max(16, callLogModalStyle.config.paddingX ?? 18)}px`,
              paddingTop: `${Math.max(16, callLogModalStyle.config.paddingY ?? 18)}px`,
              paddingBottom: `${Math.max(16, callLogModalStyle.config.paddingY ?? 18)}px`,
              color: callLogModalStyle.textColor,
            }}
          >
            <div className="flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 flex items-center justify-center shrink-0">
                  {activeCallLogMsg.callType === 'video' ? (
                    <Video className="w-4 h-4" />
                  ) : (
                    <Phone className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold truncate">
                    {activeCallLogMsg.callType === 'video' ? '视频通话内容' : '语音通话内容'}
                  </div>
                  <div className="text-[11px] opacity-70 truncate">
                    {activeCallLogMsg.content} · {new Date(activeCallLogMsg.timestamp).toLocaleString()}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveCallLogMsg(null)}
                className="p-1.5 rounded-full opacity-60 hover:opacity-100 hover:bg-black/5 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden space-y-2.5 pr-1 max-h-[54vh]">
              {activeCallLogMsg.callTranscript && activeCallLogMsg.callTranscript.length > 0 ? (
                activeCallLogMsg.callTranscript.map((turn, tIdx) => {
                  const isTurnUser = turn.speaker === 'user';
                  return (
                    <div
                      key={tIdx}
                      className={`flex flex-col ${isTurnUser ? 'items-end' : 'items-start'}`}
                    >
                      <span className="text-[10px] opacity-65 mb-0.5 px-1">
                        {isTurnUser ? userName : character.name || 'TA'}
                      </span>
                      <div
                        className={`max-w-[88%] px-3 py-2 rounded-2xl text-xs leading-relaxed select-text break-words ${
                          isTurnUser
                            ? 'bg-sky-500/15 border border-sky-400/25'
                            : 'bg-black/[0.06] border border-black/[0.06]'
                        }`}
                      >
                        {turn.text}
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="py-8 text-center text-xs opacity-65">
                  本次通话暂无文字记录
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 pt-1">
              {activeCallLogMsg.callTranscript && activeCallLogMsg.callTranscript.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const text = activeCallLogMsg.callTranscript!
                      .map(t => `${t.speaker === 'user' ? userName : character.name || 'TA'}：${t.text}`)
                      .join('\n');
                    void copyTextToClipboard(text, '已复制通话内容');
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-black/[0.07] hover:bg-black/[0.12] text-xs font-semibold cursor-pointer"
                >
                  复制通话记录
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveCallLogMsg(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
              >
                关闭
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 图片全屏查看器（Portal 至 body，避开容器 transform 裁切，解决首张图片落到左上角半截的问题） */}
      {previewImage &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setPreviewImage(null)}
            className="fixed inset-0 z-[9999] bg-black/92 flex flex-col items-center justify-center p-4 cursor-pointer"
          >
            <div
              onClick={e => e.stopPropagation()}
              className="absolute top-4 right-4 z-10 flex items-center gap-2"
            >
              <button
                type="button"
                onClick={() => {
                  const extMatch = previewImage.match(/^data:image\/([a-zA-Z0-9+]+);/);
                  const ext = extMatch ? (extMatch[1] === 'jpeg' ? 'jpg' : extMatch[1]) : 'png';
                  void saveExportFile({
                    filename: `weimian_image_${Date.now()}.${ext}`,
                    dataUrl: previewImage,
                    mimeType: ext === 'jpg' ? 'image/jpeg' : `image/${ext}`,
                  });
                }}
                className="px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-medium flex items-center gap-1.5 backdrop-blur-md cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>保存图片</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center backdrop-blur-md cursor-pointer"
                title="关闭大图"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewImage}
              alt="Large preview"
              onLoad={() => setPreviewImageLoaded(true)}
              className={`max-w-[94vw] max-h-[82vh] w-auto h-auto object-contain rounded-2xl shadow-2xl transition-opacity duration-200 ${
                previewImageLoaded ? 'opacity-100' : 'opacity-95'
              }`}
            />
          </div>,
          document.body
        )}

      {/* 右->左滑动拉出的快捷 API 与模型切换面板 */}
      {onUpdateApiConfig && (
        <ChatQuickApiDrawer
          open={quickApiDrawerOpen}
          dragOffsetX={quickApiDragX}
          isDraggingOpen={quickApiDragging}
          apiConfig={state.apiConfig}
          theme={theme}
          onUpdateApiConfig={onUpdateApiConfig}
          onClose={() => {
            setQuickApiDrawerOpen(false);
            setQuickApiDragging(false);
          }}
          onOpenApiSettings={onOpenApiSettings}
        />
      )}
      {/* 聊天记录搜索（关键词/日期定位） */}
      <ChatSearchModal
        open={searchModalOpen}
        title={`查找「${character.name}」的聊天记录`}
        messages={characterMessages}
        theme={theme}
        resolveSenderName={m =>
          m.sender === 'user' ? userName : m.sender === 'system' ? '系统' : character.name || 'TA'
        }
        onJumpToMessage={handleJumpToMessage}
        onClose={() => setSearchModalOpen(false)}
      />
    </div>
  );
};
