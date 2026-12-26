import React from 'react';
import { createPortal } from 'react-dom';
import {
  AppState, Message, MessageQuote, CharacterCard, GroupChat, WorkbenchItem, ApiConfig
} from '../types';
import {
  Send, Plus, Image as ImageIcon, Smile, Mic, MessageSquarePlus,
  Users, ChevronLeft, Bookmark, Copy, Trash2, Reply, Star, RefreshCw,
  AlertCircle, Volume2, RotateCcw, CheckCircle2, FileText, Square,
  Loader2, X, Music, Wrench, Paperclip, Brain, ChevronDown, ChevronUp, Play, History, Languages, BookOpen,
  MapPin, Navigation, CheckSquare, Check, ExternalLink, Search, CloudSun, Download, Phone, Video
} from 'lucide-react';
import { sounds, blobToDataUrl, transcribeAudioWithApi, resolveCharacterVoiceConfig } from '../utils/audio';
import { WechatVoiceHoldOverlay } from './WechatVoiceHoldOverlay';
import {
  detectAutoMemory, applySillyTavernMacros, parseCharacterRichActions,
  pickGroupResponders, generateGroupMemberReply, sendChatMessage, stripBracketedDescriptions,
  isTranslatableForeignText, translateMessageToChinese, sanitizeLeakedPromptTags, assignBubbleTranslations,
  isValidChineseTranslation, resolveDisplayedBubbleTranslation,
  searchAmapPlaces, geocodeAmapPlace, resolveAmapRoute, resolveDestinationCandidates, formatAmapDistance, AmapPlaceResult,
  queryWeather, buildAmapMarkerUrl, buildAmapDirectionUrl,
  splitReplyIntoBubbles, openAmapApp
} from '../utils/ai';
import {
  isCatNoteAllowed,
  isPureLeakedMetaText,
  resolveEnabledExtraFeatures,
} from '../utils/meowssiah';
import { hexToRgba, compressImageFile } from '../utils/storage';
import { extractWorkbenchArtifacts } from '../utils/workbench';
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
import { GroupCallModal } from './GroupCallModal';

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

interface Props {
  state: AppState;
  group: GroupChat;
  onBackToChatList: () => void;
  onEditGroup: (group: GroupChat) => void;
  onUpdateGroup?: (group: GroupChat) => void;
  onUpdateMessages: (updater: Message[] | ((prev: Message[]) => Message[])) => void;
  onUpdateGroupSnippet: (groupId: string, lastMsg: string) => void;
  onAddMemoryForChar: (charId: string, content: string, category: AppState['memories'][0]['category']) => void;
  onOpenRedPacket: (msg: Message) => void;
  onSendGroupRedPacketDialog: () => void;
  onAddFavorite: (msg: Message) => void;
  onBatchAddFavorites?: (msgs: Message[]) => void;
  onSaveWorkbenchItems?: (items: WorkbenchItem[]) => void;
  onOpenWorkbench?: () => void;
  onOpenMusic?: () => void;
  onAiMusicAction?: (
    action: 'play' | 'next',
    query: { title: string; artist?: string },
    actorName: string,
    target?: { characterId?: string; groupId?: string }
  ) => void;
  onAcceptCharacterTransfer?: (msg: Message) => void;
  onRejectCharacterTransfer?: (msg: Message) => void;
  quotedWorkbenchItem?: WorkbenchItem | null;
  onClearQuotedWorkbenchItem?: () => void;
  onTruncateAfterMessage?: (msgId: string) => void;
  onAddCustomMeme?: (keyword: string, imageUrl: string) => void;
  onDeleteCustomMeme?: (id: string) => void;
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

export const GroupChatScreen: React.FC<Props> = ({
  state,
  group,
  onBackToChatList,
  onEditGroup,
  onUpdateGroup,
  onUpdateMessages,
  onUpdateGroupSnippet,
  onAddMemoryForChar,
  onOpenRedPacket,
  onSendGroupRedPacketDialog,
  onAddFavorite,
  onBatchAddFavorites,
  onSaveWorkbenchItems,
  onOpenWorkbench,
  onOpenMusic,
  onAiMusicAction,
  onAcceptCharacterTransfer,
  onRejectCharacterTransfer,
  quotedWorkbenchItem,
  onClearQuotedWorkbenchItem,
  onTruncateAfterMessage,
  onAddCustomMeme,
  onDeleteCustomMeme,
  onUpdateLastUserLocation,
  onUpdateApiConfig,
  onOpenApiSettings,
  onLibraryTouchStart,
  onLibraryTouchMove,
  onLibraryTouchEnd,
  onLibraryTouchCancel,
}) => {
  const { characters, messages, theme, userProfile } = state;
  const userName = userProfile?.name || '我';
  const userAvatarText = userProfile?.avatarText || userName[0] || '我';
  const userAvatarUrl = userProfile?.avatarUrl;
  const userAvatarColor = userProfile?.avatarColor || '#60a5fa';
  const isNovelMode = group.chatDisplayMode === 'novel';

  const members: CharacterCard[] = React.useMemo(
    () =>
      group.memberIds
        .map(id => characters.find(c => c.id === id))
        .filter((c): c is CharacterCard => Boolean(c)),
    [group.memberIds, characters]
  );

  const groupMessages = React.useMemo(
    () => messages.filter(m => m.groupId === group.id),
    [messages, group.id]
  );
  const [visibleMsgLimit, setVisibleMsgLimit] = React.useState(50);
  const [searchModalOpen, setSearchModalOpen] = React.useState(false);
  const [highlightedMsgId, setHighlightedMsgId] = React.useState<string | null>(null);
  const msgNodeRefs = React.useRef<Record<string, HTMLDivElement | null>>({});
  const highlightTimerRef = React.useRef<number | null>(null);
  const [groupCallState, setGroupCallState] = React.useState<{ type: 'voice' | 'video' } | null>(null);
  const displayedMessages = React.useMemo(
    () => groupMessages.slice(-visibleMsgLimit),
    [groupMessages, visibleMsgLimit]
  );
  const hiddenOlderCount = Math.max(0, groupMessages.length - displayedMessages.length);

  const handleJumpToMessage = React.useCallback(
    (msgId: string) => {
      const idx = groupMessages.findIndex(m => m.id === msgId);
      if (idx === -1) return;
      const neededLimit = groupMessages.length - idx + 6;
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
    [groupMessages, visibleMsgLimit]
  );

  const [inputText, setInputText] = React.useState('');
  const [typingMember, setTypingMember] = React.useState<CharacterCard | null>(null);
  const [toolboxOpen, setToolboxOpen] = React.useState(false);
  const [emojiDrawerOpen, setEmojiDrawerOpen] = React.useState(false);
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
  const [emojiTab, setEmojiTab] = React.useState<'emoji' | 'meme'>('emoji');
  const memeKeywordInputRef = React.useRef<HTMLInputElement | null>(null);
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
  const [weatherModalOpen, setWeatherModalOpen] = React.useState(false);
  const [weatherCityInput, setWeatherCityInput] = React.useState('北京');
  const [weatherLoading, setWeatherLoading] = React.useState(false);
  const [weatherError, setWeatherError] = React.useState<string | null>(null);
  const [weatherPreview, setWeatherPreview] = React.useState<Message['weatherData'] | null>(null);
  const [selectTextModalContent, setSelectTextModalContent] = React.useState<string | null>(null);
  const selectTextAreaRef = React.useRef<HTMLTextAreaElement | null>(null);
  const [previewImage, setPreviewImage] = React.useState<string | null>(null);
  const [previewImageLoaded, setPreviewImageLoaded] = React.useState(false);
  const [apiFallbackNotice, setApiFallbackNotice] = React.useState<string | null>(null);
  const [playingVoiceId, setPlayingVoiceId] = React.useState<string | null>(null);
  const [playingSingId, setPlayingSingId] = React.useState<string | null>(null);
  const [expandedSingLyrics, setExpandedSingLyrics] = React.useState<Record<string, boolean>>({});
  const [pattedCharId, setPattedCharId] = React.useState<string | null>(null);
  const [pendingTransferModalMsg, setPendingTransferModalMsg] = React.useState<Message | null>(null);
  const [newMemeKeyword, setNewMemeKeyword] = React.useState('');
  const [memeUploadTip, setMemeUploadTip] = React.useState<string | null>(null);
  const [translatingMsgIds, setTranslatingMsgIds] = React.useState<Record<string, boolean>>({});
  const [failedTranslateMsgIds, setFailedTranslateMsgIds] = React.useState<Record<string, boolean>>({});

  // 语音录制状态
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
  useBackHandler(Boolean(selectTextModalContent), () => setSelectTextModalContent(null), 100);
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
  const imageInputRef = React.useRef<HTMLInputElement | null>(null);
  const memeFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const inputRef = React.useRef<HTMLTextAreaElement | null>(null);

  React.useEffect(() => {
    setPreviewImageLoaded(false);
  }, [previewImage]);

  React.useEffect(() => {
    if (inputText === '' && inputRef.current) {
      inputRef.current.style.height = 'auto';
    }
  }, [inputText]);

  // 双击头像拍一拍
  const lastAvatarTapRef = React.useRef<{ id: string; ts: number }>({ id: '', ts: 0 });
  const lastPokeTimeRef = React.useRef<number>(0);

  // 长按菜单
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

  const mountedRef = React.useRef(true);
  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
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

  // 手机端弹出软键盘时自动收起“+”工具箱与表情抽屉（若当前聚焦就在抽屉内输入框，则绝不收起）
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
    setVisibleMsgLimit(50);
    setMenuState(null);
    setMultiSelectMode(false);
    setSelectedMsgIds(new Set());
    scrollToBottom(false);
  }, [group.id]);

  React.useEffect(() => {
    scrollToBottom(true);
  }, [groupMessages.length, typingMember?.id]);

  const buildMemberMessages = React.useCallback(
    (
      member: CharacterCard,
      rawReply: string,
      prefix = 'gmsg_',
      thoughtContent?: string,
      extra?: { quickOptions?: string[]; catNotes?: { label: string; content: string }[] }
    ): {
      msgs: Message[];
      snippet: string;
      artifacts: WorkbenchItem[];
      playMusic?: { title: string; artist?: string };
      nextMusic?: { title: string; artist?: string };
    } => {
      const { cleanText: parsedCleanText, isVoice, hasPoke, redPacket, transfer, memeTag, sing, amapPois, amapRoutes, weatherCities, translation, playMusic, nextMusic } = parseCharacterRichActions(rawReply);
      const cleanText =
        !isNovelMode && (member.roleplayStyle || 'natural') === 'natural'
          ? stripBracketedDescriptions(parsedCleanText) || parsedCleanText
          : parsedCleanText;
      const now = Date.now();
      const msgs: Message[] = [];
      let artifacts: WorkbenchItem[] = [];
      const matchedMeme = memeTag ? findMemeSticker(memeTag, state.customMemes) : undefined;

      const senderMeta = {
        groupId: group.id,
        characterId: member.id,
        senderCharacterId: member.id,
        senderName: member.name || '群友',
        senderAvatarText: member.avatarText || member.name?.[0] || 'TA',
        senderAvatarUrl: member.avatarUrl,
        senderAvatarColor: member.avatarColor || '#5B8DEF',
      };

      if (hasPoke) {
        msgs.push({
          id: `${prefix}pk_${now}_${Math.random().toString(36).slice(2, 6)}`,
          ...senderMeta,
          sender: 'character',
          type: 'poke',
          content: `${member.name || '群友'} 拍了拍你`,
          timestamp: now,
        });
      }

      if (cleanText) {
        if (isVoice) {
          const estimatedSec = Math.max(2, Math.min(25, Math.ceil(cleanText.length / 4)));
          msgs.push({
            id: `${prefix}v_${now}_${Math.random().toString(36).slice(2, 6)}`,
            ...senderMeta,
            sender: 'character',
            type: 'voice',
            content: cleanText,
            thoughtContent,
            voiceSeconds: estimatedSec,
            transcriptVisible: false,
            translatedContent: translation || undefined,
            showTranslation: false,
            timestamp: now,
          });
        } else {
          artifacts = extractWorkbenchArtifacts(cleanText, member);
          const segments = !isNovelMode ? splitReplyIntoBubbles(cleanText) : [cleanText];
          const bubbleTranslations = assignBubbleTranslations(segments, translation, member.voiceLanguage);
          segments.forEach((seg, segIdx) => {
            msgs.push({
              id: `${prefix}${now}_${segIdx}_${Math.random().toString(36).slice(2, 6)}`,
              ...senderMeta,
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

      if (sing) {
        msgs.push({
          id: `${prefix}sing_${now + (msgs.length > 0 ? 1 : 0)}_${Math.random().toString(36).slice(2, 5)}`,
          ...senderMeta,
          sender: 'character',
          type: 'sing',
          content: sing.lyrics,
          singTitle: sing.title,
          singStyle: sing.style,
          thoughtContent: msgs.length === 0 ? thoughtContent : undefined,
          timestamp: now + (msgs.length > 0 ? 1 : 0),
        });
      }

      if (memeTag) {
        msgs.push({
          id: `${prefix}m_${now + (msgs.length > 0 ? 1 : 0)}_${Math.random().toString(36).slice(2, 5)}`,
          ...senderMeta,
          sender: 'character',
          type: 'meme',
          content: `[表情包: ${memeTag}]`,
          memeTag,
          memeImageUrl: matchedMeme?.imageUrl,
          thoughtContent: msgs.length === 0 ? thoughtContent : undefined,
          timestamp: now + (msgs.length > 0 ? 1 : 0),
        });
      }

      if (redPacket) {
        msgs.push({
          id: `${prefix}rp_${now + 2}`,
          ...senderMeta,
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
          ...senderMeta,
          sender: 'character',
          type: 'transfer',
          content: `[转账] ¥${transfer.amount.toFixed(2)} - ${transfer.remark}`,
          transferAmount: transfer.amount,
          transferRemark: transfer.remark,
          transferStatus: 'pending',
          timestamp: now + 3,
        });
      }

      if (amapPois && amapPois.length > 0) {
        amapPois.forEach((poi, idx) => {
          msgs.push({
            id: `${prefix}loc_${now + 10 + idx}_${Math.random().toString(36).slice(2, 5)}`,
            ...senderMeta,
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
            id: `${prefix}route_${now + 20 + idx}_${Math.random().toString(36).slice(2, 5)}`,
            ...senderMeta,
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
            id: `${prefix}wth_${now + 30 + idx}_${Math.random().toString(36).slice(2, 5)}`,
            ...senderMeta,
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

      if (msgs.length === 0) {
        msgs.push({
          id: `${prefix}${now}`,
          ...senderMeta,
          sender: 'character',
          type: 'text',
          content: rawReply.trim() || '嗯嗯。',
          thoughtContent,
          timestamp: now,
        });
      }

      const rawSnip = weatherCities && weatherCities.length > 0
        ? `[天气] ${weatherCities[0]}`
        : amapRoutes && amapRoutes.length > 0
          ? `[导航] ${amapRoutes[0].destination}`
          : amapPois && amapPois.length > 0
            ? `[定位] ${amapPois[0].name}`
            : transfer
              ? `[转账] ¥${transfer.amount.toFixed(2)}`
              : redPacket
                ? `[红包] ${redPacket.wish}`
                : sing
                  ? `[唱歌] 《${sing.title}》`
                  : isVoice
                    ? `[语音] ${cleanText}`
                    : memeTag && !cleanText
                      ? `[表情包] ${memeTag}`
                      : cleanText || rawReply;

      if ((extra?.quickOptions?.length || extra?.catNotes?.length) && msgs.length > 0) {
        const lastIdx = msgs.length - 1;
        msgs[lastIdx] = {
          ...msgs[lastIdx],
          ...(extra.quickOptions?.length ? { quickOptions: extra.quickOptions } : {}),
          ...(extra.catNotes?.length ? { catNotes: extra.catNotes } : {}),
        };
      }

      return {
        msgs,
        snippet: `${member.name || '群友'}: ${rawSnip}`,
        artifacts,
        playMusic,
        nextMusic,
      };
    },
    [group.id, isNovelMode, state.customMemes]
  );

  // 多角色顺序接力回复
  const runGroupRelayReplies = React.useCallback(
    async (
      responders: CharacterCard[],
      initialGroupMessages: Message[],
      buildTriggerForMember: (member: CharacterCard, idx: number, prevResponders: CharacterCard[]) => string,
      forceVoiceFirst = false,
      imageUrl?: string
    ) => {
      if (responders.length === 0) return;
      let rollingGroupMsgs = [...initialGroupMessages];
      const spokenMembers: CharacterCard[] = [];

      for (let idx = 0; idx < responders.length; idx++) {
        if (!mountedRef.current) break;
        const member = responders[idx];
        setTypingMember(member);

        if (state.apiConfig.mode !== 'api') {
          await new Promise(r => setTimeout(r, 550 + idx * 350));
        } else if (idx > 0) {
          await new Promise(r => setTimeout(r, 320));
        }

        if (!mountedRef.current) break;

        const trigger = buildTriggerForMember(member, idx, spokenMembers);
        const res = await generateGroupMemberReply(
          state,
          group,
          member,
          rollingGroupMsgs,
          trigger,
          imageUrl
        );

        if (!mountedRef.current) break;
        setTypingMember(null);
        if (res.skipped || !res.text.trim()) {
          continue;
        }
        sounds.playReceive();

        const rawText =
          forceVoiceFirst && idx === 0 && !/^\[VOICE\]/i.test(res.text.trim())
            ? `[VOICE] ${res.text.trim()}`
            : res.text;

        const { msgs, snippet, artifacts, playMusic, nextMusic } = buildMemberMessages(
          member,
          rawText,
          `gmsg_${idx}_`,
          res.thoughtContent,
          { quickOptions: res.quickOptions, catNotes: res.catNotes }
        );
        if (artifacts.length > 0) {
          onSaveWorkbenchItems?.(artifacts);
        }

        rollingGroupMsgs = [...rollingGroupMsgs, ...msgs];
        spokenMembers.push(member);

        onUpdateMessages(prev => [...prev, ...msgs]);
        onUpdateGroupSnippet(group.id, snippet);
        if (playMusic && onAiMusicAction) {
          onAiMusicAction('play', playMusic, member.name || '群友', { groupId: group.id });
        }
        if (nextMusic && onAiMusicAction) {
          onAiMusicAction('next', nextMusic, member.name || '群友', { groupId: group.id });
        }

        const amapKey = state.apiConfig.amapKey?.trim() || '';
        msgs.forEach(m => {
          if (m.type === 'weather' && m.weatherData) {
            void queryWeather(m.weatherData.city, amapKey).then(wRes => {
              if (!wRes.ok || !wRes.weather || !mountedRef.current) return;
              const w = wRes.weather;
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
              if (!geo || !mountedRef.current) return;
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
              if (!mountedRef.current) return;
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
                if (!r || !mountedRef.current) return;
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

        if (res.source === 'local_fallback' && res.errorMessage) {
          setApiFallbackNotice(`已回退本地群聊 (${res.errorMessage})`);
        }
      }
      if (mountedRef.current) {
        setTypingMember(null);
      }
    },
    [state, group, buildMemberMessages, onSaveWorkbenchItems, onUpdateMessages, onUpdateGroupSnippet]
  );

  // 发送文字消息
  const handleSendText = async (textToSend?: string) => {
    const rawTyped = (textToSend ?? inputText).trim();
    if (!rawTyped && !quotedWorkbenchItem) return;
    const text = rawTyped || `请大家看我引用的库材料《${quotedWorkbenchItem?.title}》`;

    sounds.playSend();
    setInputText('');
    setEmojiDrawerOpen(false);
    setToolboxOpen(false);

    const activeRefIds = quotedWorkbenchItem ? [quotedWorkbenchItem.id] : undefined;
    const userMessage: Message = {
      id: 'g_u_' + Date.now(),
      groupId: group.id,
      sender: 'user',
      senderName: userName,
      type: 'text',
      content: text,
      timestamp: Date.now(),
      quote: quoteTarget || undefined,
      attachedWorkbenchIds: activeRefIds,
    };

    const nextGroupSnapshot = [...groupMessages, userMessage];
    onUpdateMessages(prev => [...prev, userMessage]);
    onUpdateGroupSnippet(group.id, `${userName}: ${text}`);
    setQuoteTarget(null);
    onClearQuotedWorkbenchItem?.();
    setApiFallbackNotice(null);

    const responders = pickGroupResponders(group, characters, nextGroupSnapshot, text);
    await runGroupRelayReplies(
      responders,
      nextGroupSnapshot,
      (member, idx, prev) =>
        idx === 0
          ? `玩家「${userName}」刚刚在群里发送了消息："${text}"。请以「${member.name}」的性格自由选择回应或潜水。`
          : `玩家「${userName}」在群里说了"${text}"，刚才「${prev[prev.length - 1]?.name || '群友'}」也冒泡发言了。你可以自由选择：接「${prev[prev.length - 1]?.name || '群友'}」的话、无视前面只回玩家、或者输出 [SKIP] 潜水不说话。`
    );
  };

  // 发送微信表情包进群
  const handleSendMeme = async (tag: string, customImageUrl?: string) => {
    const cleanTag = tag.trim();
    if (!cleanTag) return;
    sounds.playSend();
    setEmojiDrawerOpen(false);
    setToolboxOpen(false);
    const resolvedImageUrl = customImageUrl || findMemeSticker(cleanTag, state.customMemes).imageUrl;

    const memeMsg: Message = {
      id: 'g_meme_' + Date.now(),
      groupId: group.id,
      sender: 'user',
      senderName: userName,
      type: 'meme',
      content: `[表情包: ${cleanTag}]`,
      memeTag: cleanTag,
      memeImageUrl: resolvedImageUrl,
      timestamp: Date.now(),
    };
    const nextGroupSnapshot = [...groupMessages, memeMsg];
    onUpdateMessages(prev => [...prev, memeMsg]);
    onUpdateGroupSnippet(group.id, `${userName}: [表情包] ${cleanTag}`);
    setApiFallbackNotice(null);

    const responders = pickGroupResponders(group, characters, nextGroupSnapshot, cleanTag);
    await runGroupRelayReplies(
      responders,
      nextGroupSnapshot,
      (member, idx, prev) =>
        idx === 0
          ? `玩家「${userName}」在群里发了一个表情包「${cleanTag}」。请以「${member.name}」的性格自然接梗、吐槽或回发一个 [MEME:关键词] 表情包。`
          : `玩家「${userName}」发了表情包「${cleanTag}」，刚才「${prev[prev.length - 1]?.name || '群友'}」接了话，你可以顺着接一句、发表情包或输出 [SKIP] 潜水。`
    );
  };

  // 发送照片进群
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const base64 = await compressImageFile(file, 1080, 0.82);
      sounds.playSend();

      const imgMessage: Message = {
        id: 'g_img_' + Date.now(),
        groupId: group.id,
        sender: 'user',
        senderName: userName,
        type: 'image',
        content: '[图片]',
        imageUrl: base64,
        timestamp: Date.now(),
      };

      const nextGroupSnapshot = [...groupMessages, imgMessage];
      onUpdateMessages(prev => [...prev, imgMessage]);
      onUpdateGroupSnippet(group.id, `${userName}: [图片]`);
      setToolboxOpen(false);
      setApiFallbackNotice(null);

      const responders = pickGroupResponders(group, characters, nextGroupSnapshot, '');
      await runGroupRelayReplies(
        responders.slice(0, 2),
        nextGroupSnapshot,
        (member, idx) =>
          idx === 0
            ? `玩家「${userName}」刚刚在群里分享了一张照片，请以「${member.name}」的性格自然夸赞或调侃互动一句。`
            : `玩家「${userName}」发了一张照片到群里，你也跟着附和一句。`,
        false,
        base64
      );
    } catch {
      setTypingMember(null);
    }
  };

  // 双击某位群成员头像拍一拍
  const handlePokeMember = async (targetChar: CharacterCard) => {
    sounds.playSend();
    setPattedCharId(targetChar.id);
    setTimeout(() => setPattedCharId(null), 380);

    const pokeMsg: Message = {
      id: 'g_poke_' + Date.now(),
      groupId: group.id,
      characterId: targetChar.id,
      senderCharacterId: targetChar.id,
      sender: 'user',
      type: 'poke',
      content: `你拍了拍 "${targetChar.name || '群友'}"`,
      timestamp: Date.now(),
    };

    const nextGroupSnapshot = [...groupMessages, pokeMsg];
    onUpdateMessages(prev => [...prev, pokeMsg]);

    await runGroupRelayReplies([targetChar], nextGroupSnapshot, member =>
      `玩家「${userName}」在群里点两下你的头像拍了拍你（${pokeMsg.content}），请以「${member.name}」的语气在群里回应一句。`
    );
  };

  const handleAvatarPointerUp = (e: React.PointerEvent, isUser: boolean, targetChar?: CharacterCard) => {
    if (isUser || !targetChar) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();

    const now = Date.now();
    if (now - lastPokeTimeRef.current < 700) {
      lastAvatarTapRef.current = { id: '', ts: 0 };
      return;
    }

    if (
      lastAvatarTapRef.current.id === targetChar.id &&
      now - lastAvatarTapRef.current.ts <= 380
    ) {
      lastAvatarTapRef.current = { id: '', ts: 0 };
      lastPokeTimeRef.current = now;
      handlePokeMember(targetChar);
    } else {
      lastAvatarTapRef.current = { id: targetChar.id, ts: now };
    }
  };

  // 群聊语音输入发送
  const finalizeAndSendUserVoice = async (
    spokenText: string,
    durationSeconds: number,
    audioUrl?: string
  ) => {
    const cleanSpoken = spokenText.trim();
    if (!cleanSpoken) return;

    sounds.playSend();
    setPendingVoiceDraft(null);
    setVoiceModeOpen(false);
    setLiveTranscript('');

    const voiceMsg: Message = {
      id: 'g_vu_' + Date.now(),
      groupId: group.id,
      sender: 'user',
      senderName: userName,
      type: 'voice',
      content: cleanSpoken,
      audioUrl,
      voiceSeconds: Math.max(1, durationSeconds),
      transcriptVisible: false,
      timestamp: Date.now(),
      quote: quoteTarget || undefined,
    };

    const nextGroupSnapshot = [...groupMessages, voiceMsg];
    onUpdateMessages(prev => [...prev, voiceMsg]);
    onUpdateGroupSnippet(group.id, `${userName}: [语音] ${cleanSpoken}`);
    setQuoteTarget(null);
    setApiFallbackNotice(null);

    const responders = pickGroupResponders(group, characters, nextGroupSnapshot, cleanSpoken);
    await runGroupRelayReplies(responders, nextGroupSnapshot, (member, idx) =>
      idx === 0
        ? `玩家「${userName}」在群里发了一条 ${durationSeconds} 秒的语音，识别内容为：“${cleanSpoken}”。你可以文字或带 [VOICE] 语音自然回应。`
        : `玩家「${userName}」在群里发语音说了“${cleanSpoken}”，请顺着前面的群聊继续插话回应。`
    );
  };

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
        rec.onerror = () => {};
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

        if (cancelRecordRef.current) return;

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
              ? '未能识别到清晰语音，请手动输入你想说的话：'
              : '浏览器未能识别该语音，且暂未填写 STT 接口，请在此输入文本发送：',
          });
        }
      };

      recorder.start();
      if (!voiceHoldActiveRef.current) {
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
        notice: '麦克风权限未开启，可直接输入要发送的语音台词：',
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

  // 按消息发送者专属音色播放语音
  const handlePlayVoice = (msg: Message, senderChar?: CharacterCard) => {
    if (playingVoiceId === msg.id) {
      sounds.stopSpeaking();
      setPlayingVoiceId(null);
      return;
    }
    setPlayingVoiceId(msg.id);
    setApiFallbackNotice(null);

    const resolvedVoice = resolveCharacterVoiceConfig(state.apiConfig, senderChar || members[0]);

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
      resolveCharacterVoiceConfig(state.apiConfig, senderChar || members[0]),
      () => setPlayingVoiceId(null),
      err => {
        setPlayingVoiceId(null);
        setApiFallbackNotice(err);
      }
    );
  };

  // MiniMax 群成员唱歌播放
  const handlePlaySing = async (msg: Message, senderChar?: CharacterCard) => {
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
      character: senderChar || members[0],
      onEnd: () => setPlayingSingId(null),
      onError: err => {
        setPlayingSingId(null);
        setApiFallbackNotice(err);
      },
    });
  };

  const handleToggleTranscript = (msgId: string) => {
    onUpdateMessages(prev =>
      prev.map(m => (m.id === msgId ? { ...m, transcriptVisible: !m.transcriptVisible } : m))
    );
    setActiveMenuMsgId(null);
  };

  // 长按翻译非中文文本或外语语音文本
  const handleToggleTranslateMessage = async (
    msg: Message,
    charLang?: CharacterCard['voiceLanguage']
  ) => {
    setActiveMenuMsgId(null);
    if (translatingMsgIds[msg.id]) return;
    const cleanSource = sanitizeLeakedPromptTags(msg.content, true) || msg.content;
    const resolvedExisting = resolveDisplayedBubbleTranslation(msg, groupMessages, charLang);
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
      const translated = await translateMessageToChinese(state, cleanSource, charLang, {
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

  // 主动让群聊热闹一下（或让某位群友发语音）
  const handlePromptGroupChatter = async (forceVoice = false) => {
    setToolboxOpen(false);
    setApiFallbackNotice(null);
    const responders = pickGroupResponders(group, characters, groupMessages, '');
    await runGroupRelayReplies(
      forceVoice ? responders.slice(0, 1) : responders,
      groupMessages,
      (member, idx) =>
        forceVoice
          ? `请在群里主动发一条 [VOICE] 语音给大家打个招呼或聊件趣事（开头必须带 [VOICE]）。`
          : idx === 0
            ? `群里有点安静，请以「${member.name}」的身份在群里主动开启一个小话题或分享此刻在做的事。`
            : `看到群友刚才发的消息，你也自然凑上来接一句。`,
      forceVoice
    );
  };

  // 重新生成某条群员消息
  const handleRegenerateMemberMessage = async (targetMsg: Message) => {
    setActiveMenuMsgId(null);
    const senderChar =
      members.find(m => m.id === (targetMsg.senderCharacterId || targetMsg.characterId)) || members[0];
    if (!senderChar) return;

    const withoutTarget = groupMessages.filter(m => m.id !== targetMsg.id);
    onUpdateMessages(prev => prev.filter(m => m.id !== targetMsg.id));

    await runGroupRelayReplies([senderChar], withoutTarget, member =>
      `请重新换个自然有趣的角度，以「${member.name}」的身份在群里接上面大家的对话说一句。`
    );
  };

  // 接收 / 退回群成员个人转账
  const handleConfirmReceiveTransfer = async (msg: Message, senderChar?: CharacterCard) => {
    sounds.playCoin();
    onAcceptCharacterTransfer?.(msg);
    setPendingTransferModalMsg({ ...msg, transferStatus: 'received' });

    if (senderChar) {
      const updatedSnapshot = groupMessages.map(m =>
        m.id === msg.id ? { ...m, transferStatus: 'received' as const } : m
      );
      const reply = await sendChatMessage(
        { ...state, messages: updatedSnapshot },
        `在群聊「${group.name}」中，玩家「${userName}」收下了你发的转账 ¥${(msg.transferAmount || 0).toFixed(2)}，请简单回应一句（12~40字）。`,
        {
          overrideChar: senderChar,
          appendExtraUserPrompt: true,
          chatMode: isNovelMode ? 'novel' : 'wechat',
          localFallbackText: '收下就好，客气什么~',
        }
      );
      const { msgs, snippet } = buildMemberMessages(senderChar, reply.text, 'g_tfacc_', reply.thoughtContent);
      onUpdateMessages(prev => [...prev, ...msgs]);
      onUpdateGroupSnippet(group.id, snippet);
    }
  };

  const handleRejectReceiveTransfer = async (msg: Message, senderChar?: CharacterCard) => {
    sounds.playSend();
    onRejectCharacterTransfer?.(msg);
    setPendingTransferModalMsg({ ...msg, transferStatus: 'rejected' });

    if (senderChar) {
      const updatedSnapshot = groupMessages.map(m =>
        m.id === msg.id ? { ...m, transferStatus: 'rejected' as const } : m
      );
      const reply = await sendChatMessage(
        { ...state, messages: updatedSnapshot },
        `在群聊「${group.name}」中，玩家「${userName}」退回了你发的转账 ¥${(msg.transferAmount || 0).toFixed(2)}，请回应一句（12~40字）。`,
        {
          overrideChar: senderChar,
          appendExtraUserPrompt: true,
          chatMode: isNovelMode ? 'novel' : 'wechat',
          localFallbackText: '怎么还退回来了呀？',
        }
      );
      const { msgs, snippet } = buildMemberMessages(senderChar, reply.text, 'g_tfrej_', reply.thoughtContent);
      onUpdateMessages(prev => [...prev, ...msgs]);
      onUpdateGroupSnippet(group.id, snippet);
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
    if (dx > 8 || dy > 8) clearLongPressTimer();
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
    const picked = groupMessages.filter(m => selectedMsgIds.has(m.id));
    if (picked.length === 0) return;
    if (onBatchAddFavorites) {
      onBatchAddFavorites(picked);
    } else {
      picked.forEach(m => onAddFavorite(m));
    }
    showAppToast(`已收藏 ${picked.length} 条群聊记录`);
    setMultiSelectMode(false);
    setSelectedMsgIds(new Set());
  };

  const handleBatchDeleteSelected = () => {
    if (selectedMsgIds.size === 0) return;
    const count = selectedMsgIds.size;
    onUpdateMessages(prev => prev.filter(m => !selectedMsgIds.has(m.id)));
    showAppToast(`已删除 ${count} 条群聊记录`);
    setMultiSelectMode(false);
    setSelectedMsgIds(new Set());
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
    sounds.playSend();
    setWeatherModalOpen(false);
    setToolboxOpen(false);
    setApiFallbackNotice(null);

    const wMsg: Message = {
      id: 'g_wth_' + Date.now(),
      groupId: group.id,
      sender: 'user',
      senderName: userName,
      type: 'weather',
      content: `[实时天气] ${weather.city} ${weather.condition} ${weather.tempC}°C`,
      weatherData: weather,
      timestamp: Date.now(),
    };

    const nextGroupSnapshot = [...groupMessages, wMsg];
    onUpdateMessages(prev => [...prev, wMsg]);
    onUpdateGroupSnippet(group.id, `${userName}: [天气] ${weather.city} ${weather.tempC}°C`);

    const responders = pickGroupResponders(group, characters, nextGroupSnapshot, weather.city);
    await runGroupRelayReplies(responders.slice(0, 2), nextGroupSnapshot, (member, idx) =>
      idx === 0
        ? `玩家「${userName}」在群里分享了「${weather.city}」的实时天气：${weather.condition}，气温 ${weather.tempC}°C。请以「${member.name}」的性格自然接话关心天气或讨论行程。`
        : `玩家「${userName}」发了「${weather.city}」天气（${weather.condition} ${weather.tempC}°C），你也自然在群里接一句。`
    );
  };

  const handleSendUserLocation = async (place: {
    name: string;
    address?: string;
    city?: string;
    lat?: number;
    lng?: number;
    note?: string;
  }) => {
    sounds.playSend();
    setAmapLocationModalOpen(false);
    setToolboxOpen(false);
    setApiFallbackNotice(null);

    const locMsg: Message = {
      id: 'g_loc_' + Date.now(),
      groupId: group.id,
      sender: 'user',
      senderName: userName,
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

    if (
      typeof place.lng === 'number' &&
      Number.isFinite(place.lng) &&
      typeof place.lat === 'number' &&
      Number.isFinite(place.lat)
    ) {
      onUpdateLastUserLocation?.({
        name: place.name,
        address: place.address,
        city: place.city,
        lng: place.lng,
        lat: place.lat,
        updatedAt: Date.now(),
      });
    }

    const nextGroupSnapshot = [...groupMessages, locMsg];
    onUpdateMessages(prev => [...prev, locMsg]);
    onUpdateGroupSnippet(group.id, `${userName}: [定位] ${place.name}`);
    setAmapCustomNote('');

    const responders = pickGroupResponders(group, characters, nextGroupSnapshot, place.name);
    await runGroupRelayReplies(responders.slice(0, 2), nextGroupSnapshot, (member, idx) =>
      idx === 0
        ? `玩家「${userName}」在群里分享了定位：「${place.name}」${place.address ? `（${place.address}）` : ''}。请以「${member.name}」的性格自然接话或讨论去那里玩的路线。`
        : `玩家「${userName}」发了定位「${place.name}」，你也自然在群里接一句。`
    );
  };

  const handleMentionMember = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    const suffix = inputText && !inputText.endsWith(' ') ? ' ' : '';
    setInputText(prev => `${prev}${suffix}@${clean} `);
    setVoiceModeOpen(false);
    inputRef.current?.focus();
  };

  const quickEmojis = ['🥺', '🤣', '🌹', '🍺', '🫂', '❤️', '👀', '☕', '🌙', '🎂', '🥳', '👏', '🤝', '🙌', '🧧'];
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
  const contextMenuStyle = resolveComponentStyle(theme, 'chatContextMenu');
  const locationModalStyle = resolveComponentStyle(theme, 'chatLocationModal');
  const weatherModalStyle = resolveComponentStyle(theme, 'chatWeatherModal');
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
            title="返回聊天列表"
          >
            <ChevronLeft className="w-5 h-5 stroke-[2]" />
            <span className="text-[13px] font-medium">未眠</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => onEditGroup(group)}
          className="flex flex-col items-center cursor-pointer max-w-[54%] min-w-0 shrink-0 px-1"
        >
          <div
            className="font-semibold leading-tight truncate"
            style={{ color: headerStyle.textColor || theme.titleColor, fontSize: `${titleFontSize}px` }}
          >
            {group.name} ({members.length + 1})
          </div>
          <div
            className="leading-tight truncate mt-0.5 max-w-full opacity-75"
            style={{ color: theme.subtitleColor, fontSize: `${subtitleFontSize}px` }}
          >
            {typingMember
              ? `${typingMember.name} ${isNovelMode ? '正在续写段落...' : '正在输入...'}`
              : `${members.map(m => m.name).join(' · ') || '暂无成员'}${isNovelMode ? ' · 小说模式' : ''}`}
          </div>
        </button>

        <div className="flex-1 min-w-0 flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => handlePromptGroupChatter(false)}
            disabled={Boolean(typingMember) || members.length === 0}
            className="w-8 h-8 rounded-full transition-all flex items-center justify-center active:scale-95 cursor-pointer disabled:opacity-45 hover:opacity-80"
            style={headerStyle.pillButtonStyle}
            title="让群友主动聊两句"
          >
            <MessageSquarePlus className="w-4 h-4 stroke-[1.8]" />
          </button>
          <button
            type="button"
            onClick={() => onEditGroup(group)}
            className="w-8 h-8 rounded-full transition-all flex items-center justify-center active:scale-95 cursor-pointer hover:opacity-80"
            style={headerStyle.pillButtonStyle}
            title="管理群成员与群名"
          >
            <Users className="w-4 h-4 stroke-[1.8]" />
          </button>
        </div>
      </div>

      {/* 回退提示 */}
      {apiFallbackNotice && (
        <div className="bg-amber-50/90 text-amber-800 border-b border-amber-200 px-3 py-1.5 text-[11px] flex items-center justify-between z-20">
          <div className="flex items-center gap-1.5 truncate">
            <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span className="truncate">{apiFallbackNotice}</span>
          </div>
          <button type="button" onClick={() => setApiFallbackNotice(null)} className="text-slate-400 hover:text-slate-600 ml-2 cursor-pointer">
            ×
          </button>
        </div>
      )}

      {/* 消息流主体（独立受 chatMessageArea 控制） */}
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
        {groupMessages.length === 0 && (
          <div className="text-center py-8 text-xs">
            <div
              className="inline-block px-3.5 py-2 rounded-2xl border"
              style={{
                color: theme.subtitleColor,
                backgroundColor: colorWithAlpha(charBubbleHex, glassOpacity),
                borderColor: theme.bubbleBorderColor,
                ...(glassBlur > 0 ? { backdropFilter: `blur(${glassBlur}px)`, WebkitBackdropFilter: `blur(${glassBlur}px)` } : {}),
              }}
            >
              暂无消息
            </div>
          </div>
        )}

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
              查看更早群聊消息（还有 {hiddenOlderCount} 条）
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
                className="text-[11px] font-medium tracking-wide opacity-75 px-2.5 py-0.5 rounded-full"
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
                <div className="flex justify-center my-1.5">
                  <span
                    className="text-[11px] px-3 py-1 rounded-full border text-center max-w-[90%]"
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
                <div className="flex justify-center my-1">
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

          const senderChar = !isUser
            ? characters.find(c => c.id === (msg.senderCharacterId || msg.characterId))
            : undefined;
          const displayName = isUser ? userName : senderChar?.name || msg.senderName || '群友';
          const avatarBg = isUser ? userAvatarColor : senderChar?.avatarColor || msg.senderAvatarColor || '#5B8DEF';
          const avatarImg = isUser ? userAvatarUrl : senderChar?.avatarUrl || msg.senderAvatarUrl;
          const avatarCharText = isUser
            ? userAvatarText
            : senderChar?.avatarText || msg.senderAvatarText || displayName[0] || 'TA';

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

          const groupThoughtNode =
            !isUser && senderChar?.showThoughtChain && msg.thoughtContent ? (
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
                    <span>{displayName} 的思考链</span>
                  </span>
                  {!collapsedThoughts[msg.id] ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </div>
                {!collapsedThoughts[msg.id] && (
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
          const visibleGroupCatNotes =
            !isUser && msg.catNotes
              ? msg.catNotes.filter(n => isCatNoteAllowed(n.label, allowedExtraFeatures))
              : [];

          const groupCatNotesNode =
            visibleGroupCatNotes.length > 0 ? (
              <div className="mt-1.5 space-y-1 max-w-full" onPointerDown={e => e.stopPropagation()}>
                {visibleGroupCatNotes.map((note, nIdx) => {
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

          const groupQuickOptionsNode =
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

          // 群聊小说阅读模式正文排版（保留多角色名头、思考链、长按菜单、翻译与语音朗读）
          if (isNovelMode && msg.type === 'text') {
            const formattedText = applySillyTavernMacros(cleanMsgContent, displayName, userName);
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
                  {groupThoughtNode}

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
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <div
                          onClick={e => e.stopPropagation()}
                          onPointerUp={e => handleAvatarPointerUp(e, isUser, senderChar)}
                          className={`w-5 h-5 rounded-md flex items-center justify-center font-bold text-[10px] shrink-0 overflow-hidden text-white border border-white/50 cursor-pointer ${
                            senderChar && pattedCharId === senderChar.id ? 'scale-110 ring-2 ring-pink-300' : ''
                          }`}
                          style={{ backgroundColor: avatarBg }}
                          title={senderChar ? `点两下头像拍一拍 ${displayName}` : displayName}
                        >
                          {avatarImg ? (
                            <img src={avatarImg} alt={displayName} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                          ) : (
                            avatarCharText
                          )}
                        </div>
                        <span className="text-[11px] font-semibold opacity-80" style={{ color: theme.subtitleColor }}>
                          {displayName}
                        </span>
                      </div>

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

                      {msg.memeTag && (
                        <div className="pt-1" data-ui-component="chatMemeCard">
                          <MemeStickerCard
                            tag={msg.memeTag}
                            imageUrl={msg.memeImageUrl}
                            customMemes={state.customMemes}
                            themeStyle={memeCardStyle}
                            compact
                          />
                        </div>
                      )}

                      {msg.showTranslation &&
                        (translatingMsgIds[msg.id] ||
                          Boolean(resolveDisplayedBubbleTranslation(msg, groupMessages, senderChar?.voiceLanguage))) && (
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
                              : resolveDisplayedBubbleTranslation(msg, groupMessages, senderChar?.voiceLanguage)}
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-0.5 gap-2">
                        <button
                          type="button"
                          onPointerDown={e => e.stopPropagation()}
                          onClick={e => {
                            e.stopPropagation();
                            handlePlayVoice(msg, senderChar);
                          }}
                          className={`px-1.5 py-0.5 rounded-lg text-[9.5px] flex items-center gap-1 transition-opacity cursor-pointer ${
                            playingVoiceId === msg.id ? 'opacity-100 font-semibold' : 'opacity-50 hover:opacity-100'
                          }`}
                          style={{ color: theme.subtitleColor }}
                          title={`用 ${displayName} 的音色朗读此段`}
                        >
                          <Volume2 className={`w-2.5 h-2.5 ${playingVoiceId === msg.id ? 'animate-pulse text-sky-500' : ''}`} />
                          <span>{playingVoiceId === msg.id ? '朗读中' : '听正文'}</span>
                        </button>
                      </div>
                      {groupCatNotesNode}
                      {groupQuickOptionsNode}
                    </div>
                  )}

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

                {/* 头像 */}
                <div
                  onClick={e => {
                    if (multiSelectMode) return;
                    e.stopPropagation();
                  }}
                  onPointerUp={e => {
                    if (multiSelectMode) return;
                    handleAvatarPointerUp(e, isUser, senderChar);
                  }}
                  className={`w-9 h-9 rounded-md flex items-center justify-center font-bold text-xs shrink-0 shadow-xs cursor-pointer transition-transform overflow-hidden text-white border border-white/50 ${
                    !isUser && senderChar && pattedCharId === senderChar.id
                      ? 'scale-110 ring-2 ring-pink-300'
                      : 'hover:scale-105 active:scale-95'
                  }`}
                  style={{ backgroundColor: avatarBg }}
                  title={!isUser && senderChar ? `点两下头像拍一拍 ${displayName}` : userName}
                >
                  {avatarImg ? (
                    <img src={avatarImg} alt={displayName} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  ) : (
                    avatarCharText
                  )}
                </div>

                {/* 昵称 + 气泡 */}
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
                {/* 群成员昵称 */}
                {!isUser && (
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-[11px] font-medium px-0.5" style={{ color: theme.subtitleColor }}>
                      {displayName}
                    </span>
                  </div>
                )}

                {/* 该成员开启思考链时展示专属思考链 */}
                {!isUser && senderChar?.showThoughtChain && msg.thoughtContent && (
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
                        <span>{displayName} 的思考链</span>
                      </span>
                      {!collapsedThoughts[msg.id] ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    </div>
                    {!collapsedThoughts[msg.id] && (
                      <div className="mt-1.5 whitespace-pre-wrap select-text opacity-85 text-[11px] leading-relaxed">
                        {msg.thoughtContent}
                      </div>
                    )}
                  </div>
                )}

                {/* 引用 */}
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
                    <div className="w-1 self-stretch rounded-full" style={{ backgroundColor: theme.quoteLineColor }} />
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
                        {applySillyTavernMacros(cleanMsgContent, displayName, userName)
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
                        Boolean(resolveDisplayedBubbleTranslation(msg, groupMessages, senderChar?.voiceLanguage))) && (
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
                            : resolveDisplayedBubbleTranslation(msg, groupMessages, senderChar?.voiceLanguage)}
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* 若文字附带微信表情包 */}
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
                          handlePlaySing(msg, senderChar);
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

                {/* 角色文字下方的极简小巧语音条（独立受 chatVoiceBar 控制） */}
                {!isUser && msg.type === 'text' && (
                  <button
                    type="button"
                    data-ui-component="chatVoiceBar"
                    onPointerDown={e => e.stopPropagation()}
                    onClick={e => {
                      e.stopPropagation();
                      handlePlayVoice(msg, senderChar);
                    }}
                    className={`mt-1 text-[10px] flex items-center gap-1 transition-all cursor-pointer ${
                      playingVoiceId === msg.id ? 'font-semibold opacity-100' : 'opacity-85 hover:opacity-100'
                    }`}
                    style={{
                      ...voiceBarStyle.boxStyle,
                      color: playingVoiceId === msg.id ? '#0f172a' : voiceBarStyle.textColor,
                      ...(playingVoiceId === msg.id
                        ? { borderColor: 'rgba(56, 189, 248, 0.7)' }
                        : {}),
                    }}
                    title={`用 ${displayName} 的音色朗读`}
                  >
                    <Volume2 className={`w-2.5 h-2.5 ${playingVoiceId === msg.id ? 'animate-pulse text-sky-600' : ''}`} />
                    <span className="font-mono">{estimatedTextSec}"</span>
                    <span>{playingVoiceId === msg.id ? '播放中' : '语音'}</span>
                  </button>
                )}

                {groupCatNotesNode}
                {groupQuickOptionsNode}

                {/* 库快捷卡片 */}
                {!isUser && msg.type === 'text' && ((msg.attachedWorkbenchIds && msg.attachedWorkbenchIds.length > 0) || /```[\s\S]*?```/.test(msg.content)) && onOpenWorkbench && (
                  <button
                    type="button"
                    onPointerDown={e => e.stopPropagation()}
                    onClick={e => {
                      e.stopPropagation();
                      onOpenWorkbench();
                    }}
                    className="mt-1.5 px-3 py-2 rounded-2xl bg-white/80 hover:bg-white border border-indigo-200/80 shadow-xs flex items-center gap-2 text-left transition-all cursor-pointer max-w-full"
                  >
                    <div className="w-7 h-7 rounded-xl bg-gradient-to-br from-indigo-500 to-pink-500 text-white flex items-center justify-center shrink-0">
                      <Wrench className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-slate-800 truncate">
                        已自动收入库
                      </div>
                      <div className="text-[10px] text-indigo-600 font-medium truncate">
                        查看或应用
                      </div>
                    </div>
                  </button>
                )}

                {/* 图片 */}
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
                      alt="Group photo"
                      className="block w-full h-auto min-h-[84px] max-h-60 object-cover bg-white"
                    />
                  </div>
                )}

                {/* 语音气泡（独立受 chatVoiceBar 控制） */}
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
                        handlePlayVoice(msg, senderChar);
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
                        {playingVoiceId === msg.id && <span className="text-[10px] opacity-80">播放中</span>}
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
                          color: charTextColor,
                          borderColor: theme.bubbleBorderColor,
                          backgroundColor: hexToRgba(charBubbleHex, Math.max(0.25, bubbleOpacity)),
                          ...bubbleFilterStyle,
                        }}
                      >
                        <div className="text-[10px] opacity-75 font-semibold mb-0.5 flex items-center gap-1">
                          <FileText className="w-3 h-3" />
                          <span>语音转文字</span>
                        </div>
                        <div>{applySillyTavernMacros(cleanMsgContent, displayName, userName)}</div>
                      </div>
                    )}

                    {msg.showTranslation &&
                      (translatingMsgIds[msg.id] ||
                        Boolean(resolveDisplayedBubbleTranslation(msg, groupMessages, senderChar?.voiceLanguage))) && (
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
                            : resolveDisplayedBubbleTranslation(msg, groupMessages, senderChar?.voiceLanguage)}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* 群红包卡片 */}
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
                          {msg.redPacketStatus === 'rejected' ? <RotateCcw className="w-4 h-4" /> : '🧧'}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-xs truncate">
                            {msg.redPacketWish || '恭喜发财，大吉大利'}
                          </div>
                          <div className="text-[10px] opacity-85 mt-0.5 truncate">
                            {msg.redPacketStatus === 'opened'
                              ? isUser
                                ? `已被群友抢完 · ¥${(msg.redPacketAmount || 0).toFixed(2)}`
                                : `已存入零钱 · ¥${(msg.redPacketAmount || 0).toFixed(2)}`
                              : msg.redPacketStatus === 'rejected'
                                ? '已拒收退回'
                                : isUser
                                  ? `拼手气群红包 · ¥${(msg.redPacketAmount || 0).toFixed(2)}`
                                  : '点击拆开或拒收'}
                          </div>
                        </div>
                      </div>
                      <div className="mt-1.5 pt-1 border-t border-current/15 flex items-center justify-between text-[10px] opacity-80">
                        <span>微信群红包</span>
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

                {/* 个人转账卡片（如有群员在群里单独转账给你） */}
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
                            {msg.transferStatus === 'received'
                              ? '已收款'
                              : msg.transferStatus === 'rejected'
                                ? '已退回'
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

        {typingMember && (
          <div className="flex items-start gap-2 animate-fade-in">
            <div
              className="w-9 h-9 rounded-md flex items-center justify-center font-bold text-xs text-white shadow-xs shrink-0 overflow-hidden border border-white/50"
              style={{ backgroundColor: typingMember.avatarColor || '#5B8DEF' }}
            >
              {typingMember.avatarUrl ? (
                <img src={typingMember.avatarUrl} alt={typingMember.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
              ) : (
                typingMember.avatarText || typingMember.name?.[0] || 'TA'
              )}
            </div>
            <div>
              <div className="text-[11px] font-medium mb-1" style={{ color: theme.subtitleColor }}>
                {typingMember.name} {isNovelMode ? '正在续写段落...' : '正在输入...'}
              </div>
              <div
                className="flex items-center gap-1.5"
                style={charBubbleStyle}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-current opacity-60 animate-bounce" style={{ color: charTextColor }} />
                <span className="w-1.5 h-1.5 rounded-full bg-current opacity-60 animate-bounce delay-150" style={{ color: charTextColor }} />
                <span className="w-1.5 h-1.5 rounded-full bg-current opacity-60 animate-bounce delay-300" style={{ color: charTextColor }} />
              </div>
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
                    handleSendText(applySillyTavernMacros(qr.message, members[0]?.name || group.name, userName))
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

        {/* @群成员快捷提及条 */}
        {members.length > 0 && !voiceModeOpen && (
          <div className="px-3 pb-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {members.map(m => (
              <button
                key={m.id}
                type="button"
                onClick={() => handleMentionMember(m.name)}
                className="px-2 py-0.5 rounded-full text-[10.5px] font-medium shrink-0 cursor-pointer transition-opacity hover:opacity-80"
                style={inputBarStyle.pillButtonStyle}
              >
                @{m.name}
              </button>
            ))}
          </div>
        )}

        {quotedWorkbenchItem && (
          <div
            className="mx-3 mb-1.5 px-3 py-1 rounded-full flex items-center justify-between text-xs"
            style={inputBarStyle.surfaceStyle}
          >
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
          <div
            className="mx-3 mb-1.5 px-3 py-1 rounded-full flex items-center justify-between text-xs"
            style={inputBarStyle.surfaceStyle}
          >
            <div className="flex items-center gap-1.5 truncate" style={{ color: inputBarStyle.textColor }}>
              <Reply className="w-3.5 h-3.5 opacity-70 shrink-0" />
              <span className="font-semibold text-[11px]">{quoteTarget.senderName}:</span>
              <span className="truncate opacity-80">{quoteTarget.content}</span>
            </div>
            <button type="button" onClick={() => setQuoteTarget(null)} className="opacity-60 hover:opacity-100 cursor-pointer">
              ×
            </button>
          </div>
        )}

        {pendingVoiceDraft && (
          <div
            className="mx-3 mb-2 p-3 rounded-2xl shadow-md space-y-2"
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
          <div data-ui-component="chatInputBar" className="wechat-input-bar px-3 pb-3 pt-1 flex items-center gap-2">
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
              ref={inputRef}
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
              placeholder={
                isNovelMode
                  ? `在「${group.name}」续写群像剧情或对话，可 @成员...`
                  : `在「${group.name}」发消息，可 @成员...`
              }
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
              title="Emoji 与微信表情包"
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

        {toolboxOpen && (
          <div
            data-ui-component="chatToolboxPanel"
            className="mx-3 mb-2.5 shadow-lg grid grid-cols-4 gap-4 select-none"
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
              onClick={() => handlePromptGroupChatter(true)}
              className="flex flex-col items-center gap-1.5 group cursor-pointer"
            >
              <div className="w-12 h-12 rounded-2xl flex items-center justify-center transition-all shadow-2xs group-hover:opacity-90" style={toolboxStyle.pillButtonStyle}>
                <Volume2 className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-medium" style={{ color: toolboxStyle.textColor }}>群友发语音</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setToolboxOpen(false);
                onSendGroupRedPacketDialog();
              }}
              className="flex flex-col items-center gap-1.5 group cursor-pointer"
            >
              <div className="w-12 h-12 rounded-2xl flex items-center justify-center transition-all shadow-2xs group-hover:opacity-90" style={toolboxStyle.pillButtonStyle}>
                <span className="text-xl">🧧</span>
              </div>
              <span className="text-[11px] font-medium" style={{ color: toolboxStyle.textColor }}>群红包</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setToolboxOpen(false);
                if (members.length === 0) return;
                setGroupCallState({ type: 'voice' });
              }}
              className="flex flex-col items-center gap-1.5 group cursor-pointer"
            >
              <div className="w-12 h-12 rounded-2xl flex items-center justify-center transition-all shadow-2xs group-hover:opacity-90" style={toolboxStyle.pillButtonStyle}>
                <Phone className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-medium" style={{ color: toolboxStyle.textColor }}>语音通话</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setToolboxOpen(false);
                if (members.length === 0) return;
                setGroupCallState({ type: 'video' });
              }}
              className="flex flex-col items-center gap-1.5 group cursor-pointer"
            >
              <div className="w-12 h-12 rounded-2xl flex items-center justify-center transition-all shadow-2xs group-hover:opacity-90" style={toolboxStyle.pillButtonStyle}>
                <Video className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-medium" style={{ color: toolboxStyle.textColor }}>视频通话</span>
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
                onUpdateGroup?.({
                  ...group,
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
                setToolboxOpen(false);
                onEditGroup(group);
              }}
              className="flex flex-col items-center gap-1.5 group cursor-pointer"
            >
              <div className="w-12 h-12 rounded-2xl flex items-center justify-center transition-all shadow-2xs group-hover:opacity-90" style={toolboxStyle.pillButtonStyle}>
                <Users className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-medium" style={{ color: toolboxStyle.textColor }}>群成员管理</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setToolboxOpen(false);
                setAmapSearchError(null);
                setAmapLocationModalOpen(true);
              }}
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

      {/* 群内转账回执弹窗 */}
      {pendingTransferModalMsg && (() => {
        const liveMsg = messages.find(m => m.id === pendingTransferModalMsg.id) || pendingTransferModalMsg;
        const senderChar = characters.find(
          c => c.id === (liveMsg.senderCharacterId || liveMsg.characterId)
        );
        const senderLabel = senderChar?.name || liveMsg.senderName || 'TA';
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
                className="absolute top-3 right-3 w-8 h-8 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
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
                    ? '已确认收款'
                    : isRejected
                      ? '已退回转账'
                      : `${senderLabel} 发来转账`}
                </div>
                <div className="text-2xl font-bold font-mono text-slate-900 mt-1">
                  ¥{(liveMsg.transferAmount || 0).toFixed(2)}
                </div>
                {liveMsg.transferRemark && (
                  <div className="text-xs text-slate-500 mt-1 px-2">{liveMsg.transferRemark}</div>
                )}
              </div>

              {isIncoming && isPending ? (
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleConfirmReceiveTransfer(liveMsg, senderChar)}
                    className="w-full py-2.5 px-6 rounded-2xl bg-white/40 hover:bg-white/65 backdrop-blur-md border border-slate-300/80 text-slate-800 text-sm font-semibold cursor-pointer shadow-xs"
                  >
                    确认收款
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRejectReceiveTransfer(liveMsg, senderChar)}
                    className="w-full py-2.5 px-6 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium cursor-pointer"
                  >
                    退回转账
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setPendingTransferModalMsg(null)}
                  className="w-full py-2.5 px-6 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer shadow-sm"
                >
                  关闭
                </button>
              )}
            </div>
          </div>
        );
      })()}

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
        const senderChar = !isMenuUser
          ? characters.find(c => c.id === (menuMsg.senderCharacterId || menuMsg.characterId))
          : undefined;
        const displayName = isMenuUser ? userName : senderChar?.name || menuMsg.senderName || '群友';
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
          <div onClick={() => setMenuState(null)} className="fixed inset-0 z-[60]">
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
                (Boolean(menuMsg.translatedContent) || isTranslatableForeignText(cleanMenuText, senderChar?.voiceLanguage)) && (
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      void handleToggleTranslateMessage(menuMsg, senderChar?.voiceLanguage);
                    }}
                    className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl hover:bg-white/12 active:bg-white/20 text-[10.5px] font-medium transition-colors cursor-pointer"
                  >
                    <Languages className="w-3.5 h-3.5 text-emerald-400" />
                    <span>
                      {menuMsg.showTranslation &&
                      Boolean(resolveDisplayedBubbleTranslation(menuMsg, groupMessages, senderChar?.voiceLanguage))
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
                    senderName: displayName,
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
                  const targetCharId = senderChar?.id || members[0]?.id;
                  if (targetCharId) {
                    onAddMemoryForChar(targetCharId, `[群聊·${group.name}] ${cleanMenuText}`, '重要事件');
                  }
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
                    handleRegenerateMemberMessage(menuMsg);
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

      {/* 群聊发送定位弹窗（支持 chatLocationModal 自定义美化） */}
      {amapLocationModalOpen && (
        <div
          onClick={() => setAmapLocationModalOpen(false)}
          className="fixed inset-0 z-[70] bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 sm:p-4"
        >
          <div
            data-ui-component="chatLocationModal"
            onClick={e => e.stopPropagation()}
            className="w-full max-w-sm shadow-2xl space-y-3 max-h-[82vh] flex flex-col overflow-hidden"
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
                <span className="truncate">发送定位到群聊</span>
              </div>
              <button
                type="button"
                onClick={() => setAmapLocationModalOpen(false)}
                className="p-1.5 rounded-full opacity-60 hover:opacity-100 hover:bg-black/5 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-w-0 flex flex-col space-y-2.5 overflow-hidden">
              <div className="flex items-center gap-1.5 min-w-0">
                <input
                  type="text"
                  value={amapCity}
                  onChange={e => setAmapCity(e.target.value)}
                  placeholder="城市"
                  className="w-[68px] shrink-0 px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-800 outline-none focus:border-emerald-400"
                />
                <input
                  type="text"
                  value={amapQuery}
                  onChange={e => setAmapQuery(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') void handleSearchAmap();
                  }}
                  placeholder="搜地点或手动输入名称"
                  className="flex-1 min-w-0 px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-800 outline-none focus:border-emerald-400"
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
                className="w-full min-w-0 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-[11px] text-slate-700 outline-none focus:border-emerald-400"
              />

              {amapSearchError && (
                <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800 leading-relaxed break-words">
                  {amapSearchError}
                </div>
              )}

              <div className="flex-1 overflow-y-auto overflow-x-hidden space-y-1.5 max-h-56">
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
                    className="w-full text-left px-3 py-2 rounded-2xl border border-slate-100 hover:border-emerald-200 hover:bg-emerald-50/50 transition-colors cursor-pointer"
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
                      {item.cityname ? `${item.cityname} · ` : ''}{item.address || item.type || '选择该定位'}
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
          </div>
        </div>
      )}

      {/* 群聊实时查天气弹窗（支持 chatWeatherModal 自定义美化） */}
      {weatherModalOpen && (
        <div
          onClick={() => setWeatherModalOpen(false)}
          className="fixed inset-0 z-[70] bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 sm:p-4"
        >
          <div
            data-ui-component="chatWeatherModal"
            onClick={e => e.stopPropagation()}
            className="w-full max-w-sm shadow-2xl space-y-3 max-h-[82vh] flex flex-col overflow-hidden"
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
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-800 outline-none focus:border-sky-400"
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
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-sky-50 text-[11px] text-slate-700 hover:text-sky-700 cursor-pointer"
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
                <div className="rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50 via-blue-50 to-indigo-50 p-3.5 space-y-2.5 min-w-0">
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
                    发送天气卡片到群聊
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 大图预览（Portal 至 body，避免被父级 transform 裁切至左上角） */}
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
                    filename: `weimian_group_image_${Date.now()}.${ext}`,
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

      {/* 群聊右->左滑动拉出的快捷 API 与模型切换面板 */}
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
      {/* 群聊记录搜索（关键词/日期定位） */}
      <ChatSearchModal
        open={searchModalOpen}
        title={`查找「${group.name}」的聊天记录`}
        messages={groupMessages}
        theme={theme}
        resolveSenderName={m => {
          if (m.sender === 'user') return userName;
          if (m.sender === 'system') return '系统';
          const c = characters.find(x => x.id === (m.senderCharacterId || m.characterId));
          return c?.name || m.senderName || '群友';
        }}
        onJumpToMessage={handleJumpToMessage}
        onClose={() => setSearchModalOpen(false)}
      />

      {/* 群聊语音/视频通话（视频背景直接用成员头像，不生图） */}
      {groupCallState && (
        <GroupCallModal
          open={Boolean(groupCallState)}
          type={groupCallState.type}
          state={state}
          group={group}
          members={members}
          groupMessages={groupMessages}
          onHangUp={(durationSeconds, transcript) => {
            const label = groupCallState.type === 'video' ? '群视频通话' : '群语音通话';
            const mm = String(Math.floor(durationSeconds / 60)).padStart(2, '0');
            const ss = String(durationSeconds % 60).padStart(2, '0');
            const summary = `${label}已结束 ${mm}:${ss}`;
            const logMsg: Message = {
              id: `gcall_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              groupId: group.id,
              characterId: members[0]?.id || group.id,
              sender: 'system',
              type: 'call_log',
              content: summary,
              timestamp: Date.now(),
              callType: groupCallState.type,
              callDurationSeconds: durationSeconds,
              callTranscript: transcript,
            };
            onUpdateMessages(prev => [...prev, logMsg]);
            onUpdateGroupSnippet(group.id, `[${label}]`);
          }}
          onClose={() => setGroupCallState(null)}
        />
      )}
    </div>
  );
};
