import React from 'react';
import { AppState, ApiConfig, CharacterCard, CallRecord, MusicTrack } from '../types';
import {
  Phone, PhoneOff, Mic, MicOff, Volume2, VolumeX, Video,
  RefreshCw, Loader2, Minimize2, Music, Keyboard, Send, X,
  AlertCircle, Image as ImageIcon
} from 'lucide-react';
import {
  sounds,
  resolveCharacterVoiceConfig,
  resolveCallRingtoneConfig,
  resolveTrackStreamUrl,
  CALL_RINGTONE_LABELS,
  transcribeAudioWithApi,
} from '../utils/audio';
import { ExpandableTextarea } from './ExpandableTextarea';
import {
  generateCallGreeting,
  generateCallVoiceReply,
  detectCallHangupIntent,
  buildLocalVideoCoverPrompt,
  draftVideoCoverPrompt,
  generateImageFromConfig,
  sanitizeCallDialogueText,
} from '../utils/ai';
import { isNaiConfigured, naiDefaultUndesired } from '../utils/nai';
import { useBackHandler } from '../utils/backNav';
import { addLog } from '../utils/logger';
import {
  isSelfEchoTranscript,
  splitCallReplyIntoSentences,
  estimateHangupFallbackMs,
} from '../utils/callDuplex';

export interface CallDialogueTurn {
  speaker: 'user' | 'character';
  text: string;
}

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

interface Props {
  state: AppState;
  character: CharacterCard;
  type: 'voice' | 'video';
  direction: 'incoming' | 'outgoing';
  isMinimized: boolean;
  floatingPos?: { x: number; y: number };
  onToggleMinimize: () => void;
  onFloatingPosChange: (pos: { x: number; y: number }) => void;
  onUpdateCallMusicConfig: (partial: Partial<ApiConfig>) => void;
  onCallConnected?: (callId: string, initialMeta: { type: 'voice' | 'video'; direction: 'incoming' | 'outgoing'; startedAt: number }) => void;
  onCallTurnsUpdate?: (callId: string, turns: CallDialogueTurn[], durationSeconds: number) => void;
  onEndCall: (record: CallRecord, spokenTurns?: CallDialogueTurn[]) => void;
}

function resolvePlaylistStreamUrl(track: MusicTrack | undefined, state: AppState): string {
  return resolveTrackStreamUrl(track, state.kugouAuth);
}

function isAndroidWebViewRuntime(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /; wv\)/i.test(ua) || (/Android/i.test(ua) && /Version\/\d+\.\d+/i.test(ua));
}

function pickSupportedAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  const candidates = [
    'audio/mp4',
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // ignore unsupported check errors
    }
  }
  return undefined;
}

export const CallModal: React.FC<Props> = ({
  state,
  character,
  type,
  direction,
  isMinimized,
  floatingPos,
  onToggleMinimize,
  onFloatingPosChange,
  onUpdateCallMusicConfig,
  onCallConnected,
  onCallTurnsUpdate,
  onEndCall,
}) => {
  const [status, setStatus] = React.useState<'ringing' | 'connected' | 'ended_outcome'>('ringing');
  const [ringEndNotice, setRingEndNotice] = React.useState<string | null>(null);
  const [seconds, setSeconds] = React.useState(0);
  const [isMuted, setIsMuted] = React.useState(false);
  const [isSpeaker, setIsSpeaker] = React.useState(true);
  const [subtitle, setSubtitle] = React.useState('');
  const [callTurns, setCallTurns] = React.useState<CallDialogueTurn[]>([]);
  const [isCharSpeaking, setIsCharSpeaking] = React.useState(false);
  const [isCharThinking, setIsCharThinking] = React.useState(false);

  // 双向语音回复状态
  const [isListening, setIsListening] = React.useState(false);
  const [liveUserSpeech, setLiveUserSpeech] = React.useState('');
  const [textReplyOpen, setTextReplyOpen] = React.useState(false);
  const [textReplyInput, setTextReplyInput] = React.useState('');
  const [speechTip, setSpeechTip] = React.useState<string | null>(null);

  // 视频通话封面状态（优先使用角色卡默认背景图，未设置时由用户自主选择是否生图）
  const [coverImageUrl, setCoverImageUrl] = React.useState<string | null>(() =>
    type === 'video' && character.videoCoverUrl?.trim() ? character.videoCoverUrl.trim() : null
  );
  const [coverLoading, setCoverLoading] = React.useState(false);
  const [coverError, setCoverError] = React.useState<string | null>(null);
  const [videoCoverChoice, setVideoCoverChoice] = React.useState<'pending' | 'skipped'>('pending');
  const [lastCoverPrompt, setLastCoverPrompt] = React.useState<string>('');
  const [lastCoverNegativePrompt, setLastCoverNegativePrompt] = React.useState<string>('');
  const [coverPromptModal, setCoverPromptModal] = React.useState<{
    prompt: string;
    negativePrompt: string;
    isDrafting?: boolean;
    isGenerating?: boolean;
    error?: string | null;
  } | null>(null);
  const coverPromptEditedRef = React.useRef(false);

  // 通话音乐与铃声设置面板
  const [musicSheetOpen, setMusicSheetOpen] = React.useState(false);

  useBackHandler(Boolean(coverPromptModal), () => setCoverPromptModal(null), 102);
  useBackHandler(musicSheetOpen, () => setMusicSheetOpen(false), 95);
  useBackHandler(textReplyOpen, () => setTextReplyOpen(false), 90);

  // 悬浮小窗拖动状态
  const floatRef = React.useRef<HTMLDivElement | null>(null);
  const dragRef = React.useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, origX: 16, origY: 72 });
  const [localFloatPos, setLocalFloatPos] = React.useState<{ x: number; y: number }>(
    floatingPos || { x: 16, y: 76 }
  );
  const localFloatPosRef = React.useRef(localFloatPos);
  localFloatPosRef.current = localFloatPos;
  const [isDraggingFloat, setIsDraggingFloat] = React.useState(false);

  React.useEffect(() => {
    if (floatingPos) {
      setLocalFloatPos(floatingPos);
      localFloatPosRef.current = floatingPos;
    }
  }, [floatingPos]);

  // 语音识别 / 录音 / 自动连麦 VAD refs
  const speechRecRef = React.useRef<SpeechRecognitionInstanceLike | null>(null);
  const speechTranscriptRef = React.useRef('');
  const mediaRecorderRef = React.useRef<MediaRecorder | null>(null);
  const mediaStreamRef = React.useRef<MediaStream | null>(null);
  const audioChunksRef = React.useRef<BlobPart[]>([]);
  const vadCtxRef = React.useRef<AudioContext | null>(null);
  const vadIntervalRef = React.useRef<number | null>(null);
  const silenceTimerRef = React.useRef<number | null>(null);
  const charHangupTimerRef = React.useRef<number | null>(null);
  const vadSpeakingRef = React.useRef(false);
  const vadSpeechStartAtRef = React.useRef(0);
  const vadLastVoiceAtRef = React.useRef(0);
  const vadAboveCountRef = React.useRef(0);
  const vadNoiseFloorRef = React.useRef(0.012);
  const vadTranscribingRef = React.useRef(false);
  const charSpeakStartedAtRef = React.useRef(0);
  const charSpeakEndedAtRef = React.useRef(0);
  const recentCharTextsRef = React.useRef<string[]>([]);
  const speechQueueAbortRef = React.useRef<AbortController | null>(null);
  const speechQueueTokenRef = React.useRef(0);
  const recSessionOffsetRef = React.useRef(0);
  const pendingCharHangupRef = React.useRef(false);
  const isMutedRef = React.useRef(isMuted);
  isMutedRef.current = isMuted;
  const isSpeakerRef = React.useRef(isSpeaker);
  isSpeakerRef.current = isSpeaker;
  const isCharSpeakingRef = React.useRef(isCharSpeaking);
  isCharSpeakingRef.current = isCharSpeaking;
  const isCharThinkingRef = React.useRef(isCharThinking);
  isCharThinkingRef.current = isCharThinking;
  const statusRef = React.useRef(status);
  statusRef.current = status;
  const callIdRef = React.useRef<string>('call_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6));
  const callStartedAtRef = React.useRef<number>(Date.now());
  const secondsRef = React.useRef<number>(0);
  secondsRef.current = seconds;
  const captureBusyRef = React.useRef<boolean>(false);
  const mountedRef = React.useRef<boolean>(true);
  const autoListenActiveRef = React.useRef<boolean>(false);

  const cancelActiveSpeechQueue = React.useCallback(() => {
    speechQueueTokenRef.current += 1;
    if (speechQueueAbortRef.current) {
      try {
        speechQueueAbortRef.current.abort();
      } catch {
        // ignore
      }
      speechQueueAbortRef.current = null;
    }
    sounds.stopSpeaking();
    setIsCharSpeaking(false);
    isCharSpeakingRef.current = false;
  }, []);

  const clearSilenceTimer = React.useCallback(() => {
    if (silenceTimerRef.current) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const teardownVad = React.useCallback(() => {
    if (vadIntervalRef.current) {
      window.clearInterval(vadIntervalRef.current);
      vadIntervalRef.current = null;
    }
    if (vadCtxRef.current) {
      try {
        void vadCtxRef.current.close();
      } catch {
        // ignore
      }
      vadCtxRef.current = null;
    }
    vadSpeakingRef.current = false;
    vadAboveCountRef.current = 0;
  }, []);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      autoListenActiveRef.current = false;
      clearSilenceTimer();
      teardownVad();
      cancelActiveSpeechQueue();
      if (charHangupTimerRef.current) {
        window.clearTimeout(charHangupTimerRef.current);
        charHangupTimerRef.current = null;
      }
      try {
        speechRecRef.current?.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {
        // ignore
      }
      mediaRecorderRef.current = null;
      try {
        mediaStreamRef.current?.getTracks().forEach(t => t.stop());
      } catch {
        // ignore
      }
      mediaStreamRef.current = null;
      sounds.setAudioOutputMode('normal');
    };
  }, [clearSilenceTimer, teardownVad, cancelActiveSpeechQueue]);
  const callTurnsRef = React.useRef(callTurns);
  callTurnsRef.current = callTurns;
  const stateRef = React.useRef(state);
  stateRef.current = state;

  const playlist = state.musicPlaylist || [];

  const resolveDefaultVideoNegativePrompt = React.useCallback(
    (cfg: ApiConfig = stateRef.current.apiConfig) => {
      if (cfg.imageNegativePrompt && cfg.imageNegativePrompt.trim()) {
        return cfg.imageNegativePrompt.trim();
      }
      if (isNaiConfigured(cfg)) {
        return naiDefaultUndesired(cfg.imageModel);
      }
      return '';
    },
    []
  );

  const openRedrawCoverPromptModal = React.useCallback(() => {
    if (type !== 'video' || coverLoading) return;
    const initialPrompt = lastCoverPrompt.trim() || buildLocalVideoCoverPrompt(stateRef.current, character);
    const initialNegativePrompt =
      lastCoverNegativePrompt || resolveDefaultVideoNegativePrompt(stateRef.current.apiConfig);

    coverPromptEditedRef.current = false;
    setCoverPromptModal({
      prompt: initialPrompt,
      negativePrompt: initialNegativePrompt,
      isDrafting: false,
      isGenerating: false,
      error: null,
    });
  }, [type, coverLoading, lastCoverPrompt, lastCoverNegativePrompt, character, resolveDefaultVideoNegativePrompt]);

  const handleRedraftCoverPrompt = async () => {
    if (!coverPromptModal || coverPromptModal.isDrafting || coverPromptModal.isGenerating) return;
    coverPromptEditedRef.current = false;
    setCoverPromptModal(prev => (prev ? { ...prev, isDrafting: true, error: null } : null));
    try {
      const nextPrompt = await draftVideoCoverPrompt(stateRef.current, character);
      setLastCoverPrompt(nextPrompt);
      setCoverPromptModal(prev =>
        prev ? { ...prev, prompt: nextPrompt || prev.prompt, isDrafting: false } : null
      );
    } catch {
      setCoverPromptModal(prev => (prev ? { ...prev, isDrafting: false } : null));
    }
  };

  const handleConfirmRegenerateCover = async () => {
    if (!coverPromptModal || coverPromptModal.isGenerating) return;
    const cleanPrompt = coverPromptModal.prompt.trim();
    if (!cleanPrompt) {
      setCoverPromptModal(prev => (prev ? { ...prev, error: '请先填写视频画面提示词' } : null));
      return;
    }

    setLastCoverPrompt(cleanPrompt);
    setLastCoverNegativePrompt(coverPromptModal.negativePrompt);
    setCoverPromptModal(prev => (prev ? { ...prev, isGenerating: true, error: null } : null));
    setCoverLoading(true);
    setCoverError(null);

    const res = await generateImageFromConfig(cleanPrompt, stateRef.current.apiConfig, {
      negativePrompt: coverPromptModal.negativePrompt,
    });
    setCoverLoading(false);

    if (res.imageUrl) {
      setCoverImageUrl(res.imageUrl);
      setCoverPromptModal(null);
    } else {
      const errMsg = res.error || '生成画面失败，请检查画图接口设置或微调提示词重试';
      setCoverPromptModal(prev =>
        prev ? { ...prev, isGenerating: false, error: errMsg } : null
      );
    }
  };

  const finalizeCharacterHangUp = React.useCallback(() => {
    if (!mountedRef.current) return;
    if (charHangupTimerRef.current) {
      window.clearTimeout(charHangupTimerRef.current);
      charHangupTimerRef.current = null;
    }
    pendingCharHangupRef.current = false;
    autoListenActiveRef.current = false;
    clearSilenceTimer();
    teardownVad();
    try {
      speechRecRef.current?.stop();
    } catch {
      // ignore
    }
    speechRecRef.current = null;
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.onstop = null;
        mediaRecorderRef.current.stop();
      }
    } catch {
      // ignore
    }
    mediaRecorderRef.current = null;
    try {
      mediaStreamRef.current?.getTracks().forEach(t => t.stop());
    } catch {
      // ignore
    }
    mediaStreamRef.current = null;
    sounds.stopRingtone();
    sounds.stopCallBgm();
    cancelActiveSpeechQueue();
    sounds.setAudioOutputMode('normal');
    setIsListening(false);
    setIsCharSpeaking(false);
    setStatus('ended_outcome');
    setRingEndNotice(`${character.name || '对方'}已挂断通话`);
    window.setTimeout(() => {
      if (!mountedRef.current) return;
      const record: CallRecord = {
        id: callIdRef.current,
        type,
        direction,
        durationSeconds: secondsRef.current,
        timestamp: callStartedAtRef.current || Date.now(),
        status: 'completed',
        outcomeReason: 'char_hangup',
      };
      onEndCall(record, callTurnsRef.current);
    }, 900);
  }, [character.name, type, direction, onEndCall, clearSilenceTimer, teardownVad, cancelActiveSpeechQueue]);

  /**
   * GPT-Voice-Mode 风格分句流水线播报：
   * 首句立刻合成开口，同时后台并行预加载下一句，大幅降低首音延迟与句间停顿；
   * 任意时刻被用户打断或挂断，立即取消后续队列与预加载请求。
   */
  const speakForCall = React.useCallback(
    (text: string, onDone?: () => void) => {
      cancelActiveSpeechQueue();
      const myToken = speechQueueTokenRef.current;
      const abortCtrl = new AbortController();
      speechQueueAbortRef.current = abortCtrl;

      const sentences = splitCallReplyIntoSentences(text);
      if (sentences.length === 0) {
        onDone?.();
        return;
      }

      // 记录近期角色台词用于回声自打断过滤（最多保留最近 2 句）
      recentCharTextsRef.current = [text, ...recentCharTextsRef.current].slice(0, 2);

      sounds.setAudioOutputMode(isSpeakerRef.current ? 'speaker' : 'earpiece');
      setIsCharSpeaking(true);
      isCharSpeakingRef.current = true;
      charSpeakStartedAtRef.current = Date.now();

      const charVoiceCfg = resolveCharacterVoiceConfig(stateRef.current.apiConfig, character);
      const canPipeline = (charVoiceCfg.ttsProvider || 'edge') !== 'browser' && sentences.length > 1;

      const finishAll = () => {
        if (speechQueueTokenRef.current !== myToken) return;
        if (speechQueueAbortRef.current === abortCtrl) {
          speechQueueAbortRef.current = null;
        }
        charSpeakEndedAtRef.current = Date.now();
        if (!mountedRef.current) return;
        setIsCharSpeaking(false);
        isCharSpeakingRef.current = false;
        onDone?.();
      };

      const playSingleWithFallback = (chunk: string, preparedPromise?: Promise<{ blob: Blob; rateMult: number; volume: number } | null>) =>
        new Promise<void>(resolve => {
          if (speechQueueTokenRef.current !== myToken || !mountedRef.current) {
            resolve();
            return;
          }
          let doneOnce = false;
          const stepDone = () => {
            if (doneOnce) return;
            doneOnce = true;
            resolve();
          };

          if (preparedPromise) {
            preparedPromise
              .then(prepared => {
                if (speechQueueTokenRef.current !== myToken || !mountedRef.current) {
                  stepDone();
                  return;
                }
                if (prepared) {
                  void sounds.playPreparedSpeechBlob(prepared, stepDone, stepDone).catch(() => stepDone());
                } else {
                  void sounds.speakText(chunk, charVoiceCfg, stepDone, stepDone).catch(() => stepDone());
                }
              })
              .catch(() => {
                if (speechQueueTokenRef.current !== myToken || !mountedRef.current) {
                  stepDone();
                  return;
                }
                void sounds.speakText(chunk, charVoiceCfg, stepDone, stepDone).catch(() => stepDone());
              });
          } else {
            void sounds.speakText(chunk, charVoiceCfg, stepDone, stepDone).catch(() => stepDone());
          }
        });

      void (async () => {
        if (!canPipeline) {
          await playSingleWithFallback(text);
          finishAll();
          return;
        }

        // 流水线：提前发起第 0 句合成，播放第 0 句时并行预取第 1 句，依次推进
        let nextPromise: Promise<{ blob: Blob; rateMult: number; volume: number } | null> | undefined =
          sounds.synthesizeSpeechBlob(sentences[0], charVoiceCfg, abortCtrl.signal);

        for (let i = 0; i < sentences.length; i++) {
          if (speechQueueTokenRef.current !== myToken || !mountedRef.current) return;
          const currentPromise = nextPromise;
          nextPromise =
            i + 1 < sentences.length
              ? sounds.synthesizeSpeechBlob(sentences[i + 1], charVoiceCfg, abortCtrl.signal)
              : undefined;
          await playSingleWithFallback(sentences[i], currentPromise);
        }
        finishAll();
      })();
    },
    [character, cancelActiveSpeechQueue]
  );

  // 初始化等待接听铃声（严格只在接通前响起，支持任意音乐/自定义音频） & 视频封面
  React.useEffect(() => {
    const resolvedRing = resolveCallRingtoneConfig(state.apiConfig, character);
    let ringUrl: string | undefined;
    if (resolvedRing.mode === 'custom_url') {
      ringUrl = resolvedRing.customUrl;
    } else if (resolvedRing.mode === 'track') {
      const ringTrack = resolvedRing.trackId
        ? playlist.find(t => t.id === resolvedRing.trackId) || playlist[0]
        : playlist[0];
      ringUrl = resolvePlaylistStreamUrl(ringTrack, state);
    }
    sounds.startRingtone(resolvedRing.mode, ringUrl, msg => {
      setSpeechTip(msg);
    });

    return () => {
      sounds.stopRingtone();
      sounds.stopCallBgm();
      sounds.stopSpeaking();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    if (status !== 'ringing') {
      sounds.stopRingtone();
    }
  }, [status]);

  // 接通后播放通话 BGM（若已开启）
  const syncCallBgm = React.useCallback(
    (enabled: boolean, trackId?: string, volume = 0.2) => {
      if (!enabled) {
        sounds.stopCallBgm();
        return;
      }
      const list = stateRef.current.musicPlaylist || [];
      const targetTrack = list.find(t => t.id === trackId) || list[0];
      const url = resolvePlaylistStreamUrl(targetTrack, stateRef.current);
      if (url) {
        sounds.startCallBgm(url, volume);
      }
    },
    []
  );

  const persistTurnsRealtime = React.useCallback(
    (nextTurns: CallDialogueTurn[]) => {
      try {
        onCallTurnsUpdate?.(callIdRef.current, nextTurns, secondsRef.current);
      } catch {
        // ignore persistence callback errors
      }
    },
    [onCallTurnsUpdate]
  );

  const startAutoDuplexRef = React.useRef<() => void>(() => {});

  const handleAccept = React.useCallback(async () => {
    sounds.stopRingtone();
    sounds.setAudioOutputMode(isSpeakerRef.current ? 'speaker' : 'earpiece');
    callStartedAtRef.current = Date.now();
    setStatus('connected');
    statusRef.current = 'connected';
    setRingEndNotice(null);
    setSubtitle('正在接通...');
    try {
      onCallConnected?.(callIdRef.current, {
        type,
        direction,
        startedAt: callStartedAtRef.current,
      });
    } catch {
      // ignore
    }
    const latestState = stateRef.current;
    if (latestState.apiConfig.callBgmEnabled) {
      syncCallBgm(true, latestState.apiConfig.callBgmTrackId, latestState.apiConfig.callBgmVolume ?? 0.2);
    }
    const rawGreeting = await generateCallGreeting(latestState, type, character);
    const { shouldHangUp, cleanText } = detectCallHangupIntent(rawGreeting);
    const greeting = sanitizeCallDialogueText(cleanText, `喂，${character.userNickname || '你'}？我在听呢。`);
    if (!mountedRef.current) return;
    setSubtitle(greeting);
    const nextTurns: CallDialogueTurn[] = [...callTurnsRef.current, { speaker: 'character', text: greeting }];
    setCallTurns(nextTurns);
    callTurnsRef.current = nextTurns;
    persistTurnsRealtime(nextTurns);
    if (shouldHangUp) {
      pendingCharHangupRef.current = true;
      const fallbackMs = estimateHangupFallbackMs(greeting);
      charHangupTimerRef.current = window.setTimeout(() => finalizeCharacterHangUp(), fallbackMs);
      speakForCall(greeting, () => {
        if (pendingCharHangupRef.current) {
          window.setTimeout(() => finalizeCharacterHangUp(), 380);
        }
      });
      return;
    }
    // 先播报问候语并登记回声参考文本，短暂避开首声回音后再启动免提全双工监听
    autoListenActiveRef.current = true;
    recentCharTextsRef.current = [greeting];
    speakForCall(greeting, () => {
      if (mountedRef.current && statusRef.current === 'connected' && !isMutedRef.current && !pendingCharHangupRef.current) {
        startAutoDuplexRef.current();
      }
    });
    window.setTimeout(() => {
      if (mountedRef.current && statusRef.current === 'connected' && !isMutedRef.current && !pendingCharHangupRef.current && autoListenActiveRef.current) {
        startAutoDuplexRef.current();
      }
    }, 650);
  }, [type, direction, character, speakForCall, syncCallBgm, onCallConnected, persistTurnsRealtime, finalizeCharacterHangUp]);

  React.useEffect(() => {
    if (direction === 'outgoing' && status === 'ringing') {
      const waitMs = 2600 + Math.round(Math.random() * 5600);
      let finishTimer: number | null = null;
      const ringTimer = window.setTimeout(() => {
        if (statusRef.current !== 'ringing') return;
        const roll = Math.random();
        if (roll < 0.78) {
          handleAccept();
          return;
        }
        sounds.stopRingtone();
        const isRejected = roll >= 0.9;
        const noticeText = isRejected
          ? `${character.name || '对方'}暂时不方便，挂断了通话`
          : `${character.name || '对方'}暂时无人接听`;
        setStatus('ended_outcome');
        setRingEndNotice(noticeText);
        finishTimer = window.setTimeout(() => {
          const record: CallRecord = {
            id: 'call_' + Date.now(),
            type,
            direction,
            durationSeconds: 0,
            timestamp: Date.now(),
            status: isRejected ? 'rejected' : 'missed',
            outcomeReason: isRejected ? 'char_rejected' : 'no_answer',
          };
          onEndCall(record, []);
        }, 1500);
      }, waitMs);
      return () => {
        clearTimeout(ringTimer);
        if (finishTimer) clearTimeout(finishTimer);
      };
    }
  }, [direction, status, handleAccept, character.name, type, onEndCall]);

  React.useEffect(() => {
    let interval: number | null = null;
    if (status === 'connected') {
      interval = window.setInterval(() => {
        setSeconds(s => s + 1);
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [status]);

  // 处理玩家在通话中说的话并触发角色实时回复（每轮立即持久化，支持角色自动挂断）
  const submitSpokenReplyToCharacter = React.useCallback(
    async (spokenText: string) => {
      const clean = spokenText.trim();
      if (!clean || statusRef.current !== 'connected' || pendingCharHangupRef.current) return;
      if (isCharThinkingRef.current) return;
      clearSilenceTimer();
      setSpeechTip(null);
      setLiveUserSpeech('');
      speechTranscriptRef.current = '';
      const nextTurns: CallDialogueTurn[] = [
        ...callTurnsRef.current,
        { speaker: 'user', text: clean },
      ];
      setCallTurns(nextTurns);
      callTurnsRef.current = nextTurns;
      persistTurnsRealtime(nextTurns);
      setSubtitle(`你：${clean}`);
      setIsCharThinking(true);
      isCharThinkingRef.current = true;
      cancelActiveSpeechQueue();

      const rawReply = await generateCallVoiceReply(
        stateRef.current,
        clean,
        type,
        nextTurns,
        character
      );
      if (!mountedRef.current || statusRef.current !== 'connected') {
        isCharThinkingRef.current = false;
        return;
      }
      const { shouldHangUp, cleanText } = detectCallHangupIntent(rawReply);
      const reply = sanitizeCallDialogueText(cleanText, shouldHangUp ? '好，那我先挂啦。' : '嗯，我在认真听着呢，你继续说。');
      setIsCharThinking(false);
      isCharThinkingRef.current = false;
      const withCharTurns: CallDialogueTurn[] = [
        ...callTurnsRef.current,
        { speaker: 'character', text: reply },
      ];
      setCallTurns(withCharTurns);
      callTurnsRef.current = withCharTurns;
      persistTurnsRealtime(withCharTurns);
      setSubtitle(reply);

      if (shouldHangUp) {
        pendingCharHangupRef.current = true;
        autoListenActiveRef.current = false;
        try {
          speechRecRef.current?.stop();
        } catch {
          // ignore
        }
        speechRecRef.current = null;
        teardownVad();
        setIsListening(false);
        const fallbackMs = estimateHangupFallbackMs(reply);
        charHangupTimerRef.current = window.setTimeout(() => finalizeCharacterHangUp(), fallbackMs);
        speakForCall(reply, () => {
          if (pendingCharHangupRef.current) {
            window.setTimeout(() => finalizeCharacterHangUp(), 360);
          }
        });
        return;
      }

      speakForCall(reply, () => {
        if (mountedRef.current && statusRef.current === 'connected' && !isMutedRef.current && !pendingCharHangupRef.current) {
          startAutoDuplexRef.current();
        }
      });
    },
    [type, character, speakForCall, persistTurnsRealtime, clearSilenceTimer, teardownVad, finalizeCharacterHangUp, cancelActiveSpeechQueue]
  );

  // 停止当前语音捕获（可选保留持续流或完全释放）
  const stopVoiceCapture = React.useCallback(
    async (sendResult: boolean, keepAutoLoop = false) => {
      clearSilenceTimer();
      if (!keepAutoLoop) {
        autoListenActiveRef.current = false;
        teardownVad();
      }
      setIsListening(false);
      try {
        speechRecRef.current?.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;

      const transcriptNow = speechTranscriptRef.current.trim();
      speechTranscriptRef.current = '';
      setLiveUserSpeech('');

      const stopStream = () => {
        if (keepAutoLoop) return;
        try {
          mediaStreamRef.current?.getTracks().forEach(t => {
            try {
              t.stop();
            } catch {
              // ignore
            }
          });
        } catch {
          // ignore
        }
        mediaStreamRef.current = null;
      };

      const recorder = mediaRecorderRef.current;
      mediaRecorderRef.current = null;

      if (recorder && recorder.state !== 'inactive') {
        recorder.onstop = async () => {
          try {
            stopStream();
            if (!sendResult || !mountedRef.current) return;
            if (transcriptNow) {
              await submitSpokenReplyToCharacter(transcriptNow);
              return;
            }
            const mime = recorder.mimeType || 'audio/webm';
            const blob = new Blob(audioChunksRef.current, { type: mime });
            audioChunksRef.current = [];
            if (blob.size > 320 && stateRef.current.apiConfig.sttEndpoint?.trim()) {
              vadTranscribingRef.current = true;
              setIsCharThinking(true);
              isCharThinkingRef.current = true;
              const sttRes = await transcribeAudioWithApi(blob, stateRef.current.apiConfig);
              vadTranscribingRef.current = false;
              if (mountedRef.current) {
                setIsCharThinking(false);
                isCharThinkingRef.current = false;
              }
              if (sttRes.text) {
                await submitSpokenReplyToCharacter(sttRes.text);
                return;
              }
              if (mountedRef.current && !keepAutoLoop) {
                setSpeechTip(`语音识别未成功 (${sttRes.error || '返回为空'})`);
              }
              return;
            }
          } catch (err: unknown) {
            vadTranscribingRef.current = false;
            const msg = err instanceof Error ? err.message : String(err);
            addLog('error', 'Call', '通话录音停止处理异常', msg);
            if (mountedRef.current) {
              setIsCharThinking(false);
              isCharThinkingRef.current = false;
            }
          }
        };
        try {
          recorder.stop();
        } catch (stopErr: unknown) {
          addLog('warn', 'Call', '停止 MediaRecorder 异常', stopErr instanceof Error ? stopErr.message : String(stopErr));
          stopStream();
        }
      } else {
        stopStream();
        if (sendResult && transcriptNow) {
          await submitSpokenReplyToCharacter(transcriptNow);
        }
      }
    },
    [submitSpokenReplyToCharacter, clearSilenceTimer, teardownVad]
  );

  // 开启免提自动连麦语音识别（快速实时识别 + 自动断句 + 说话打断）
  const startVoiceCapture = React.useCallback(async (fromAuto = false) => {
    if (
      statusRef.current !== 'connected' ||
      pendingCharHangupRef.current ||
      captureBusyRef.current
    ) {
      return;
    }
    if (fromAuto && isMutedRef.current) {
      return;
    }
    captureBusyRef.current = true;
    try {
      if (!fromAuto && isMutedRef.current) {
        setIsMuted(false);
        isMutedRef.current = false;
      }
      autoListenActiveRef.current = true;
      setSpeechTip(null);

      // 如果只是从静音恢复且流还活着，重新启用轨道
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getAudioTracks().forEach(t => {
          t.enabled = !isMutedRef.current;
        });
      }

      const isAndroidWv = isAndroidWebViewRuntime();
      const sttProvider = stateRef.current.apiConfig.sttProvider || 'browser';
      const hasCustomStt = Boolean(
        stateRef.current.apiConfig.sttEndpoint?.trim() && sttProvider !== 'browser'
      );
      const WinSpeech = window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionInstanceLike;
        webkitSpeechRecognition?: new () => SpeechRecognitionInstanceLike;
      };
      const RecCtor =
        !isAndroidWv && !hasCustomStt
          ? WinSpeech.SpeechRecognition || WinSpeech.webkitSpeechRecognition
          : undefined;
      const canRecord =
        typeof navigator !== 'undefined' &&
        Boolean(navigator.mediaDevices?.getUserMedia) &&
        typeof MediaRecorder !== 'undefined';

      // 优先路径 1：实时流式 SpeechRecognition（与聊天模式同速 + 自动静默断句 + 实时打断角色）
      if (RecCtor) {
        if (speechRecRef.current) {
          setIsListening(true);
          return;
        }
        try {
          const rec = new RecCtor();
          rec.lang =
            character.voiceLanguage && character.voiceLanguage !== 'auto'
              ? character.voiceLanguage
              : stateRef.current.apiConfig.sttLanguage && stateRef.current.apiConfig.sttLanguage !== 'auto'
                ? stateRef.current.apiConfig.sttLanguage
                : 'zh-CN';
          rec.interimResults = true;
          rec.continuous = true;
          recSessionOffsetRef.current = 0;
          rec.onresult = ev => {
            if (isMutedRef.current || pendingCharHangupRef.current || statusRef.current !== 'connected') {
              return;
            }
            if (isCharThinkingRef.current) return;

            // 从当前轮起始偏移量完整拼接，彻底解决 Chrome 推进 resultIndex 导致的丢字漏词问题
            const startIdx = Math.min(recSessionOffsetRef.current, ev.results.length);
            let merged = '';
            let latestFinal = false;
            for (let i = startIdx; i < ev.results.length; i++) {
              const seg = ev.results[i]?.[0]?.transcript || '';
              merged += seg;
              if (ev.results[i]?.isFinal) latestFinal = true;
            }
            const clean = merged.trim();
            if (!clean) return;

            const now = Date.now();
            const recentlySpoke =
              isCharSpeakingRef.current || now - charSpeakEndedAtRef.current < 750;
            // 回声自打断过滤：若识别结果与角色当前/刚说完的句子高度重合，直接跳过
            if (
              recentlySpoke &&
              isSelfEchoTranscript(clean, recentCharTextsRef.current, isCharSpeakingRef.current)
            ) {
              recSessionOffsetRef.current = ev.results.length;
              return;
            }
            // 角色刚开口 380ms 内，且只有 1~2 个短音节时，避免扬声器爆音误打断
            if (
              isCharSpeakingRef.current &&
              now - charSpeakStartedAtRef.current < 380 &&
              clean.length <= 2
            ) {
              return;
            }

            // 确认为真实用户说话且角色正在播放 -> 立即取消后续语音队列实现流畅打断
            if (isCharSpeakingRef.current) {
              cancelActiveSpeechQueue();
            }

            speechTranscriptRef.current = clean;
            setLiveUserSpeech(clean);

            clearSilenceTimer();
            const resultsLenSnapshot = ev.results.length;
            silenceTimerRef.current = window.setTimeout(() => {
              const readyText = speechTranscriptRef.current.trim();
              if (
                readyText &&
                !isMutedRef.current &&
                !isCharThinkingRef.current &&
                !pendingCharHangupRef.current &&
                statusRef.current === 'connected'
              ) {
                speechTranscriptRef.current = '';
                recSessionOffsetRef.current = resultsLenSnapshot;
                setLiveUserSpeech('');
                void submitSpokenReplyToCharacter(readyText);
              }
            }, latestFinal ? 600 : 1050);
          };
          rec.onerror = () => {
            // 忽略单次静默错误，自动保持免提或降级提示
          };
          rec.onend = () => {
            if (speechRecRef.current === rec) {
              speechRecRef.current = null;
            }
            if (
              mountedRef.current &&
              autoListenActiveRef.current &&
              statusRef.current === 'connected' &&
              !isMutedRef.current &&
              !pendingCharHangupRef.current
            ) {
              window.setTimeout(() => {
                if (
                  mountedRef.current &&
                  autoListenActiveRef.current &&
                  statusRef.current === 'connected' &&
                  !isMutedRef.current &&
                  !pendingCharHangupRef.current &&
                  !speechRecRef.current
                ) {
                  void startVoiceCapture(true);
                }
              }, 260);
            }
          };
          rec.start();
          speechRecRef.current = rec;
          setIsListening(true);
          return;
        } catch (recErr: unknown) {
          addLog('warn', 'Call', '启动原生语音识别异常', recErr instanceof Error ? recErr.message : String(recErr));
        }
      }

      // 优先路径 2：Android WebView 或自定义 STT API -> 持续麦克风流 + WebAudio VAD 自动断句与打断
      if (canRecord) {
        let stream = mediaStreamRef.current;
        if (!stream || stream.getAudioTracks().every(t => t.readyState === 'ended')) {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              audio: {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
              },
            });
          } catch {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          }
          if (!mountedRef.current || statusRef.current !== 'connected' || pendingCharHangupRef.current) {
            stream.getTracks().forEach(t => t.stop());
            return;
          }
          mediaStreamRef.current = stream;
        }
        stream.getAudioTracks().forEach(t => {
          t.enabled = !isMutedRef.current;
        });

        if (!vadIntervalRef.current) {
          try {
            const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            const ctx = new AudioCtx();
            const src = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 512;
            src.connect(analyser);
            vadCtxRef.current = ctx;
            const data = new Uint8Array(analyser.fftSize);
            const chosenMime = pickSupportedAudioMimeType();

            const beginSegment = () => {
              if (
                !mediaStreamRef.current ||
                isMutedRef.current ||
                pendingCharHangupRef.current ||
                vadTranscribingRef.current ||
                isCharThinkingRef.current
              ) {
                return;
              }
              if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') return;
              audioChunksRef.current = [];
              const rec = chosenMime
                ? new MediaRecorder(mediaStreamRef.current, { mimeType: chosenMime })
                : new MediaRecorder(mediaStreamRef.current);
              rec.ondataavailable = e => {
                if (e.data && e.data.size > 0) audioChunksRef.current.push(e.data);
              };
              rec.onstop = async () => {
                const durMs = Date.now() - vadSpeechStartAtRef.current;
                const chunks = audioChunksRef.current;
                audioChunksRef.current = [];
                if (mediaRecorderRef.current === rec) {
                  mediaRecorderRef.current = null;
                }
                if (
                  !mountedRef.current ||
                  isMutedRef.current ||
                  pendingCharHangupRef.current ||
                  statusRef.current !== 'connected' ||
                  durMs < 350
                ) {
                  return;
                }
                const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
                if (blob.size <= 320 || !stateRef.current.apiConfig.sttEndpoint?.trim()) {
                  return;
                }
                vadTranscribingRef.current = true;
                setIsCharThinking(true);
                isCharThinkingRef.current = true;
                try {
                  const sttRes = await transcribeAudioWithApi(blob, stateRef.current.apiConfig);
                  if (mountedRef.current) {
                    setIsCharThinking(false);
                    isCharThinkingRef.current = false;
                  }
                  if (sttRes.text && mountedRef.current && !isMutedRef.current) {
                    await submitSpokenReplyToCharacter(sttRes.text);
                  }
                } finally {
                  vadTranscribingRef.current = false;
                }
              };
              vadSpeechStartAtRef.current = Date.now();
              vadLastVoiceAtRef.current = Date.now();
              vadSpeakingRef.current = true;
              mediaRecorderRef.current = rec;
              rec.start();
              setLiveUserSpeech('正在听你说话...');
            };

            vadIntervalRef.current = window.setInterval(() => {
              if (
                !mountedRef.current ||
                statusRef.current !== 'connected' ||
                pendingCharHangupRef.current ||
                isMutedRef.current
              ) {
                return;
              }
              if (ctx.state === 'suspended') {
                void ctx.resume().catch(() => {});
              }
              analyser.getByteTimeDomainData(data);
              let sumSq = 0;
              for (let i = 0; i < data.length; i++) {
                const v = (data[i] - 128) / 128;
                sumSq += v * v;
              }
              const rms = Math.sqrt(sumSq / data.length);
              const now = Date.now();

              // 角色刚开口 450ms 内防止回声误打断
              const inEchoGrace = isCharSpeakingRef.current && now - charSpeakStartedAtRef.current < 450;
              if (!vadSpeakingRef.current) {
                if (!isCharSpeakingRef.current) {
                  vadNoiseFloorRef.current = vadNoiseFloorRef.current * 0.94 + Math.min(rms, 0.06) * 0.06;
                }
                const startThresh = isCharSpeakingRef.current
                  ? Math.max(0.085, vadNoiseFloorRef.current * 4.5)
                  : Math.max(0.032, vadNoiseFloorRef.current * 2.8);
                if (!inEchoGrace && !vadTranscribingRef.current && !isCharThinkingRef.current && rms > startThresh) {
                  vadAboveCountRef.current += 1;
                  if (vadAboveCountRef.current >= 3) {
                    vadAboveCountRef.current = 0;
                    if (isCharSpeakingRef.current) {
                      cancelActiveSpeechQueue();
                    }
                    beginSegment();
                  }
                } else {
                  vadAboveCountRef.current = 0;
                }
              } else {
                const keepThresh = Math.max(0.022, vadNoiseFloorRef.current * 2.0);
                if (rms > keepThresh) {
                  vadLastVoiceAtRef.current = now;
                } else if (now - vadLastVoiceAtRef.current >= 900) {
                  vadSpeakingRef.current = false;
                  setLiveUserSpeech('');
                  if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
                    try {
                      mediaRecorderRef.current.stop();
                    } catch {
                      // ignore
                    }
                  }
                }
              }
            }, 60);
          } catch (vadErr: unknown) {
            addLog('warn', 'Call', '启动通话自动断句监听异常', vadErr instanceof Error ? vadErr.message : String(vadErr));
          }
        }
        setIsListening(true);
        return;
      }

      if (!fromAuto) {
        setSpeechTip('当前环境麦克风不可用');
        setTextReplyOpen(true);
      }
    } catch (outerErr: unknown) {
      addLog('error', 'Call', '启动通话语音捕获异常', outerErr instanceof Error ? outerErr.message : String(outerErr));
      if (!fromAuto) {
        setSpeechTip('麦克风不可用');
        setTextReplyOpen(true);
      }
    } finally {
      captureBusyRef.current = false;
    }
  }, [character.voiceLanguage, clearSilenceTimer, submitSpokenReplyToCharacter, cancelActiveSpeechQueue]);

  React.useEffect(() => {
    startAutoDuplexRef.current = () => {
      if (statusRef.current === 'connected' && !isMutedRef.current && !pendingCharHangupRef.current) {
        void startVoiceCapture(true);
      }
    };
  }, [startVoiceCapture]);

  const handleToggleMute = React.useCallback(() => {
    const nextMuted = !isMutedRef.current;
    setIsMuted(nextMuted);
    isMutedRef.current = nextMuted;
    if (nextMuted) {
      clearSilenceTimer();
      speechTranscriptRef.current = '';
      setLiveUserSpeech('');
      vadSpeakingRef.current = false;
      vadAboveCountRef.current = 0;
      setIsListening(false);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getAudioTracks().forEach(t => {
          t.enabled = false;
        });
      }
      try {
        speechRecRef.current?.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.onstop = null;
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
        mediaRecorderRef.current = null;
      }
    } else {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getAudioTracks().forEach(t => {
          t.enabled = true;
        });
      }
      if (statusRef.current === 'connected' && !pendingCharHangupRef.current) {
        autoListenActiveRef.current = true;
        void startVoiceCapture(true);
      }
    }
  }, [clearSilenceTimer, startVoiceCapture]);

  const handleHangUp = () => {
    autoListenActiveRef.current = false;
    pendingCharHangupRef.current = false;
    if (charHangupTimerRef.current) {
      window.clearTimeout(charHangupTimerRef.current);
      charHangupTimerRef.current = null;
    }
    void stopVoiceCapture(false, false);
    sounds.stopRingtone();
    sounds.stopCallBgm();
    cancelActiveSpeechQueue();
    sounds.setAudioOutputMode('normal');
    const record: CallRecord = {
      id: callIdRef.current,
      type,
      direction,
      durationSeconds: seconds,
      timestamp: callStartedAtRef.current || Date.now(),
      status: status === 'connected' ? 'completed' : 'rejected',
      outcomeReason: status === 'connected' ? undefined : 'user_cancelled',
    };
    onEndCall(record, callTurnsRef.current);
  };

  const formatDuration = (sec: number) => {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  // 悬浮窗全屏稳定拖动逻辑（使用 window 全局监听，快速拖动也不脱手，不与边缘返回冲突）
  React.useEffect(() => {
    if (!isDraggingFloat) return;

    const handleWinMove = (ev: PointerEvent) => {
      if (!dragRef.current.active) return;
      const dx = ev.clientX - dragRef.current.startX;
      const dy = ev.clientY - dragRef.current.startY;
      if (Math.hypot(dx, dy) > 6) {
        dragRef.current.moved = true;
      }
      const shell =
        (floatRef.current?.closest('.wechat-app-shell') as HTMLElement | null) ||
        (floatRef.current?.offsetParent as HTMLElement | null) ||
        floatRef.current?.parentElement;
      const containerW = shell ? shell.clientWidth : window.innerWidth;
      const containerH = shell ? shell.clientHeight : window.innerHeight;
      const elW = floatRef.current?.offsetWidth || (type === 'video' ? 96 : 82);
      const elH = floatRef.current?.offsetHeight || (type === 'video' ? 140 : 108);
      const nx = Math.max(8, Math.min(containerW - elW - 8, dragRef.current.origX + dx));
      const ny = Math.max(8, Math.min(containerH - elH - 8, dragRef.current.origY + dy));
      const nextPos = { x: Math.round(nx), y: Math.round(ny) };
      localFloatPosRef.current = nextPos;
      setLocalFloatPos(nextPos);
    };

    const handleWinUp = () => {
      if (!dragRef.current.active) return;
      const moved = dragRef.current.moved;
      dragRef.current.active = false;
      setIsDraggingFloat(false);
      if (moved) {
        onFloatingPosChange(localFloatPosRef.current);
      } else {
        onToggleMinimize();
      }
    };

    window.addEventListener('pointermove', handleWinMove, { passive: true });
    window.addEventListener('pointerup', handleWinUp);
    window.addEventListener('pointercancel', handleWinUp);
    return () => {
      window.removeEventListener('pointermove', handleWinMove);
      window.removeEventListener('pointerup', handleWinUp);
      window.removeEventListener('pointercancel', handleWinUp);
    };
  }, [isDraggingFloat, type, onFloatingPosChange, onToggleMinimize]);

  const handleFloatPointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origX: localFloatPosRef.current.x,
      origY: localFloatPosRef.current.y,
    };
    setIsDraggingFloat(true);
  };

  // ==================== 缩小化悬浮浮窗态 ====================
  if (isMinimized) {
    return (
      <div
        ref={floatRef}
        onPointerDown={handleFloatPointerDown}
        style={{
          left: `${localFloatPos.x}px`,
          top: `${localFloatPos.y}px`,
          touchAction: 'none',
        }}
        className={`absolute z-40 select-none pointer-events-auto ${isDraggingFloat ? 'cursor-grabbing scale-[1.03]' : 'cursor-grab transition-transform duration-150'}`}
        title="按住拖动位置，轻点还原全屏通话"
      >
        {type === 'video' ? (
          <div className="w-[96px] h-[140px] rounded-2xl overflow-hidden shadow-2xl border border-white/35 bg-slate-900/55 backdrop-blur-2xl relative flex flex-col justify-between">
            {coverImageUrl ? (
              <img
                src={coverImageUrl}
                alt={character.name}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover pointer-events-none"
              />
            ) : character.avatarUrl ? (
              <img
                src={character.avatarUrl}
                alt={character.name}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover pointer-events-none"
              />
            ) : (
              <div
                className="absolute inset-0 flex items-center justify-center text-white text-2xl font-bold"
                style={{ backgroundColor: character.avatarColor || '#5B8DEF' }}
              >
                {character.avatarText || character.name?.[0] || 'TA'}
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-b from-slate-950/35 via-transparent to-slate-950/75 pointer-events-none" />
            <div className="relative z-10 p-1.5 flex items-center justify-between gap-1">
              <span className="w-4 h-4 rounded-full bg-white/20 border border-white/30 backdrop-blur-md flex items-center justify-center shrink-0">
                <Video className="w-2.5 h-2.5 text-white" />
              </span>
              <span className="text-[10px] text-white/95 font-medium truncate max-w-[60px] drop-shadow">
                {character.name}
              </span>
            </div>
            <div className="relative z-10 p-1.5 text-center">
              <div className="text-[11px] font-mono tabular-nums font-semibold text-white drop-shadow">
                {status === 'connected' ? formatDuration(seconds) : '等待接听'}
              </div>
            </div>
          </div>
        ) : (
          <div className="w-[86px] py-2.5 px-2 rounded-2xl shadow-2xl border border-white/30 bg-slate-900/55 backdrop-blur-2xl text-white flex flex-col items-center gap-1.5">
            <div className="relative">
              <div
                className="w-10 h-10 rounded-2xl flex items-center justify-center font-bold text-sm text-white overflow-hidden border border-white/35 bg-white/15"
                style={{ backgroundColor: character.avatarUrl ? undefined : character.avatarColor || '#5B8DEF' }}
              >
                {character.avatarUrl ? (
                  <img
                    src={character.avatarUrl}
                    alt={character.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  character.avatarText || character.name?.[0] || 'TA'
                )}
              </div>
              <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-white/25 backdrop-blur-md border border-white/40 flex items-center justify-center">
                <Phone className="w-2.5 h-2.5 text-white" />
              </span>
            </div>
            <div className="text-[11px] font-mono tabular-nums font-semibold text-white leading-none">
              {status === 'connected' ? formatDuration(seconds) : '呼叫中'}
            </div>
            <div className="text-[10px] text-white/75 truncate max-w-full leading-none">
              {character.name}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==================== 全屏真微信语音 / 视频通话 ====================
  const charAccent = character.avatarColor || '#5B8DEF';
  const resolvedRingInfo = resolveCallRingtoneConfig(state.apiConfig, character);
  const userProfile = state.userProfile;
  const theme = state.theme;
  const hasThemeImage = theme.backgroundMode === 'image' && Boolean(theme.backgroundImage);
  const showPreImageStage = type === 'voice' || !coverImageUrl;

  return (
    <div className="absolute inset-0 z-40 flex flex-col justify-between overflow-hidden select-none text-white pointer-events-auto">
      {/* ========== 背景渲染层：贴合全局壁纸与通透磨砂基调 ========== */}
      {type === 'video' && coverImageUrl ? (
        <>
          <img
            src={coverImageUrl}
            alt="Video call feed"
            referrerPolicy="no-referrer"
            onError={() => setCoverError('画面暂未加载，可点击重绘')}
            className="absolute inset-0 w-full h-full object-cover pointer-events-none transition-opacity duration-500"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-slate-950/48 via-transparent to-slate-950/72 pointer-events-none" />
        </>
      ) : (
        <>
          {/* 复用 APP 当前壁纸/底色，柔和虚化 */}
          <div
            className="absolute inset-0 pointer-events-none scale-110"
            style={{
              background: hasThemeImage
                ? `url(${theme.backgroundImage}) center/cover no-repeat`
                : theme.backgroundColor || 'linear-gradient(160deg, #1e293b 0%, #0f172a 100%)',
              filter: 'blur(24px)',
            }}
          />
          {/* 角色头像柔光底韵（仅作微弱氛围透光） */}
          {character.avatarUrl && (
            <img
              src={character.avatarUrl}
              alt=""
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-22 blur-3xl scale-125 pointer-events-none"
            />
          )}
          {/* 通透烟熏玻璃保护层，确保任何亮/暗壁纸下白字与半透明按钮均具备高对比度 */}
          <div
            className="absolute inset-0 pointer-events-none backdrop-blur-xl"
            style={{
              background: `radial-gradient(circle at 50% 34%, ${charAccent}2e 0%, transparent 58%), linear-gradient(180deg, rgba(15, 23, 42, 0.36) 0%, rgba(15, 23, 42, 0.48) 52%, rgba(15, 23, 42, 0.64) 100%)`,
            }}
          />
        </>
      )}

      {/* ========== 顶部真实微信通话栏 ========== */}
      <div className="relative z-20 px-4 pt-4 flex items-start justify-between gap-2">
        {/* 左上角：缩小悬浮按钮 */}
        <button
          type="button"
          onClick={onToggleMinimize}
          className="w-11 h-11 rounded-full bg-white/14 hover:bg-white/24 backdrop-blur-xl border border-white/25 flex items-center justify-center text-white active:scale-95 transition-all cursor-pointer shrink-0 shadow-sm"
          title="缩小并悬浮在界面上（可继续聊天）"
        >
          <Minimize2 className="w-5 h-5" />
        </button>

        {/* 顶部中间：状态与计时 */}
        <div className="flex flex-col items-center text-center pt-1.5 min-w-0">
          <span className="text-xs font-medium text-white/85 tracking-wide drop-shadow-sm truncate max-w-[168px]">
            {type === 'video'
              ? coverImageUrl
                ? character.name || 'TA'
                : '微信视频通话'
              : '微信语音通话'}
          </span>
          <span className="text-xs font-mono tabular-nums text-white/90 mt-0.5 drop-shadow-sm">
            {status === 'ended_outcome'
              ? ringEndNotice || '通话结束'
              : status === 'ringing'
                ? direction === 'outgoing'
                  ? type === 'video'
                    ? '等待对方接受邀请...'
                    : '等待对方接听...'
                  : type === 'video'
                    ? '邀请你视频通话...'
                    : '邀请你语音通话...'
                : formatDuration(seconds)}
          </span>
        </div>

        {/* 右上角：视频模式为己方玻璃画中画；语音模式为通话音乐按钮 */}
        {type === 'video' ? (
          <div className="w-[74px] h-[104px] rounded-2xl overflow-hidden border border-white/35 shadow-lg bg-white/14 backdrop-blur-xl relative shrink-0 flex flex-col items-center justify-center">
            {userProfile.avatarUrl ? (
              <img
                src={userProfile.avatarUrl}
                alt={userProfile.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <div
                className="w-full h-full flex flex-col items-center justify-center"
                style={{
                  background: `linear-gradient(155deg, ${userProfile.avatarColor || '#60a5fa'}99, rgba(15, 23, 42, 0.45))`,
                }}
              >
                <span className="text-lg font-bold text-white/95">
                  {userProfile.avatarText || userProfile.name?.[0] || '我'}
                </span>
              </div>
            )}
            <div className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded-full bg-slate-950/45 backdrop-blur-md border border-white/20 text-[9px] text-white/90">
              我
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setMusicSheetOpen(true)}
            className="w-11 h-11 rounded-full bg-white/14 hover:bg-white/24 backdrop-blur-xl border border-white/25 flex items-center justify-center text-white active:scale-95 transition-all cursor-pointer shrink-0 shadow-sm"
            title="选择通话铃声与背景音乐"
          >
            <Music className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* 视频模式下的快捷工具条（全透明胶囊按钮） */}
      {type === 'video' && (
        <div className="relative z-20 px-4 mt-1 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={openRedrawCoverPromptModal}
            disabled={coverLoading}
            className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-white/14 hover:bg-white/24 backdrop-blur-xl border border-white/25 text-[11px] text-white/95 flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-all"
          >
            {coverLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-white/90" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>{coverLoading ? '绘制画面中...' : coverImageUrl ? '重绘画面' : '生成画面'}</span>
          </button>

          <button
            type="button"
            onClick={() => setMusicSheetOpen(true)}
            className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-white/14 hover:bg-white/24 backdrop-blur-xl border border-white/25 text-[11px] text-white/95 flex items-center gap-1.5 cursor-pointer transition-all"
          >
            <Music className="w-3.5 h-3.5 text-white/90" />
            <span>通话音乐</span>
          </button>
        </div>
      )}

      {/* ========== 中央视觉与字幕区域 ========== */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-5 text-center">
        {showPreImageStage && (
          <div className="flex flex-col items-center space-y-4 my-auto">
            {/* 玻璃质感肖像卡 + 细线同心呼吸光环 */}
            <div className="relative flex items-center justify-center">
              <div
                className={`absolute ${
                  type === 'video' ? 'w-36 h-36 rounded-[36px]' : 'w-32 h-32 rounded-[32px]'
                } border border-white/20 transition-all duration-700 pointer-events-none ${
                  isCharSpeaking || isListening || status === 'ringing' || coverLoading
                    ? 'scale-110 opacity-75 animate-pulse'
                    : 'scale-100 opacity-35'
                }`}
              />
              <div
                className={`relative ${
                  type === 'video' ? 'w-28 h-28 rounded-[28px]' : 'w-24 h-24 rounded-[26px]'
                } flex items-center justify-center font-bold text-3xl text-white border border-white/35 bg-white/15 backdrop-blur-xl shadow-[0_20px_50px_rgba(15,23,42,0.28)] overflow-hidden`}
                style={{ backgroundColor: character.avatarUrl ? undefined : charAccent }}
              >
                {character.avatarUrl ? (
                  <img
                    src={character.avatarUrl}
                    alt={character.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  character.avatarText || character.name?.[0] || 'TA'
                )}
              </div>
            </div>

            <div className="space-y-1">
              <h2 className="text-xl font-semibold text-white tracking-wide drop-shadow-sm">
                {character.name || 'TA'}
              </h2>
              {character.statusText && (
                <p className="text-xs text-white/70">{character.statusText}</p>
              )}
            </div>

            {/* 视频通话未生成画面前的自主选择操作 */}
            {type === 'video' && !coverImageUrl && (
              <div className="pt-2 flex flex-col items-center gap-2.5">
                {coverLoading ? (
                  <div className="inline-flex items-center gap-1.5 text-xs text-white/85">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-white/90" />
                    <span>正在为 {character.name || 'TA'} 绘制实时视频画面...</span>
                  </div>
                ) : coverError ? (
                  <>
                    <p className="text-xs text-white/75 max-w-[260px] leading-relaxed">
                      {coverError}
                    </p>
                    <button
                      type="button"
                      onClick={openRedrawCoverPromptModal}
                      className="min-h-[40px] px-4 py-1.5 rounded-full bg-white/16 hover:bg-white/26 backdrop-blur-xl border border-white/28 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer transition-all"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>调整提示词重试</span>
                    </button>
                  </>
                ) : videoCoverChoice === 'pending' ? (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={openRedrawCoverPromptModal}
                      className="min-h-[38px] px-4 py-1.5 rounded-full bg-white text-slate-900 hover:bg-white/90 text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-lg transition-all active:scale-95"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>生成视频画面</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setVideoCoverChoice('skipped')}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-white/14 hover:bg-white/22 backdrop-blur-xl border border-white/25 text-xs font-medium text-white/85 cursor-pointer transition-all"
                    >
                      暂不生成
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-white/65">
                    已使用默认通话背景（可随时点左上角“生成画面”）
                  </p>
                )}
              </div>
            )}

            {/* GPT 风格流体呼吸声波光球（随倾听 / 思考 / 说话 / 静音实时变化） */}
            {type === 'voice' && status === 'connected' && (
              <div className="flex flex-col items-center gap-2 pt-1">
                <div className="relative flex items-center justify-center w-14 h-14">
                  <div
                    className={`absolute inset-0 rounded-full transition-all duration-500 ${
                      isMuted
                        ? 'bg-white/10 scale-90'
                        : isCharSpeaking
                          ? 'animate-ping opacity-35'
                          : isCharThinking
                            ? 'animate-spin opacity-55 border border-t-white border-white/15'
                            : isListening
                              ? 'animate-pulse opacity-40'
                              : 'opacity-20'
                    }`}
                    style={
                      isCharThinking || isMuted
                        ? undefined
                        : {
                            background: isCharSpeaking
                              ? `radial-gradient(circle, ${charAccent}cc, rgba(255,255,255,0.45))`
                              : 'radial-gradient(circle, rgba(255,255,255,0.65), transparent 72%)',
                          }
                    }
                  />
                  <div
                    className={`relative rounded-full transition-all duration-300 shadow-lg border border-white/40 ${
                      isMuted
                        ? 'w-7 h-7 bg-slate-400/50'
                        : isCharSpeaking
                          ? 'w-9 h-9 scale-110'
                          : isCharThinking
                            ? 'w-8 h-8 scale-95 opacity-90'
                            : liveUserSpeech
                              ? 'w-9 h-9 scale-105'
                              : 'w-7 h-7 scale-100'
                    }`}
                    style={{
                      background: isMuted
                        ? undefined
                        : isCharSpeaking
                          ? `radial-gradient(circle at 30% 30%, #ffffff, ${charAccent})`
                          : liveUserSpeech
                            ? 'radial-gradient(circle at 30% 30%, #e0f2fe, #38bdf8)'
                            : 'radial-gradient(circle at 30% 30%, #ffffff, rgba(255,255,255,0.55))',
                    }}
                  />
                </div>
                <span className="text-[11px] tracking-wider text-white/80 font-medium">
                  {isMuted
                    ? '麦克风已静音'
                    : isCharThinking
                      ? '正在组织回复...'
                      : isCharSpeaking
                        ? '正在说话 · 可随时打断'
                        : liveUserSpeech
                          ? '正在听你说...'
                          : '免提连麦中 · 请说话'}
                </span>
              </div>
            )}
          </div>
        )}

        {/* 通话实时对话字幕 / 语音状态 */}
        <div className={`w-full max-w-[340px] space-y-2 pb-2 ${showPreImageStage ? '' : 'mt-auto'}`}>
          {ringEndNotice && (
            <div className="px-4 py-2 rounded-2xl bg-white/16 backdrop-blur-xl border border-white/25 text-xs text-white shadow-lg">
              {ringEndNotice}
            </div>
          )}
          {liveUserSpeech && (
            <div className="px-4 py-2 rounded-2xl bg-white/18 backdrop-blur-xl border border-white/28 text-xs text-white shadow-md">
              正在识别你说的话：{liveUserSpeech}
            </div>
          )}
          {isCharThinking && (
            <div className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white/15 backdrop-blur-xl border border-white/25 text-xs text-white/95">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-white/90" />
              <span>{character.name} 正在听你说话...</span>
            </div>
          )}
          {!isCharThinking && status === 'connected' && subtitle && (
            <div className="px-4 py-2.5 rounded-2xl bg-slate-950/38 backdrop-blur-xl border border-white/22 text-xs text-white/95 leading-relaxed shadow-lg">
              {subtitle}
            </div>
          )}
          {speechTip && (
            <div className="inline-block text-[11px] text-white/85 bg-slate-950/40 backdrop-blur-xl border border-white/15 px-3 py-1 rounded-full">
              {speechTip}
            </div>
          )}
        </div>
      </div>

      {/* ========== 底部真实微信通话控制面板 ========== */}
      <div className="relative z-20 px-5 pb-7 pt-2 space-y-4">
        {/* 已接通后的双向说话区 */}
        {status === 'connected' && (
          <div className="space-y-2.5">
            {textReplyOpen && (
              <div className="flex items-center gap-2 bg-white/15 backdrop-blur-xl border border-white/25 px-2 py-1 rounded-full shadow-lg">
                <input
                  type="text"
                  value={textReplyInput}
                  onChange={e => setTextReplyInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && textReplyInput.trim()) {
                      const v = textReplyInput.trim();
                      setTextReplyInput('');
                      submitSpokenReplyToCharacter(v);
                    }
                  }}
                  placeholder={`对 ${character.name || 'TA'} 说点什么...`}
                  className="flex-1 bg-transparent px-3 py-2 text-xs text-white placeholder:text-white/55 outline-none"
                  autoFocus
                />
                <button
                  type="button"
                  disabled={!textReplyInput.trim() || isCharThinking}
                  onClick={() => {
                    const v = textReplyInput.trim();
                    if (!v) return;
                    setTextReplyInput('');
                    submitSpokenReplyToCharacter(v);
                  }}
                  className="w-9 h-9 rounded-full bg-white/22 hover:bg-white/32 backdrop-blur-md border border-white/35 text-white flex items-center justify-center disabled:opacity-45 cursor-pointer shrink-0 transition-all"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="flex items-center justify-center gap-2.5">
              {isMuted ? (
                <button
                  type="button"
                  onClick={handleToggleMute}
                  className="flex-1 min-h-[44px] py-2.5 px-4 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-xl border border-white/25 text-white/85 text-xs font-medium flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition-all"
                >
                  <MicOff className="w-4 h-4" />
                  <span>已静音 · 点击开启麦克风</span>
                </button>
              ) : isListening ? (
                <button
                  type="button"
                  onClick={() => {
                    if (speechTranscriptRef.current.trim()) {
                      void stopVoiceCapture(true, true);
                    } else if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
                      vadSpeakingRef.current = false;
                      mediaRecorderRef.current.stop();
                    }
                  }}
                  className="flex-1 min-h-[44px] py-2.5 px-4 rounded-full bg-white/24 hover:bg-white/34 backdrop-blur-xl border border-white/45 text-white text-xs font-medium flex items-center justify-center gap-2 shadow-lg cursor-pointer active:scale-[0.98] transition-all"
                >
                  <Mic className="w-4 h-4 animate-pulse" />
                  <span>{isCharSpeaking ? '可随时开口打断' : liveUserSpeech ? '识别中 · 松停自动发' : '实时倾听中'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void startVoiceCapture(false)}
                  disabled={isCharThinking}
                  className="flex-1 min-h-[44px] py-2.5 px-4 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-xl border border-white/25 text-white text-xs font-medium flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 active:scale-[0.98] transition-all"
                >
                  <Mic className="w-4 h-4 text-white/90" />
                  <span>开启实时对话</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setTextReplyOpen(!textReplyOpen)}
                className={`w-11 h-11 rounded-full border flex items-center justify-center transition-all cursor-pointer shrink-0 ${
                  textReplyOpen
                    ? 'bg-white text-slate-900 border-white shadow-md'
                    : 'bg-white/15 hover:bg-white/25 text-white border-white/25 backdrop-blur-xl'
                }`}
                title="打字发送对话"
              >
                <Keyboard className="w-5 h-5" />
              </button>
            </div>
          </div>
        )}

        {/* 微信标准三键底栏：静音 / 挂断 / 扬声器 */}
        {status === 'connected' ? (
          <div className="flex items-center justify-around pt-1">
            <button
              type="button"
              onClick={handleToggleMute}
              className="flex flex-col items-center gap-1.5 cursor-pointer"
            >
              <div
                className={`w-14 h-14 rounded-full border flex items-center justify-center transition-all ${
                  isMuted
                    ? 'bg-white text-slate-900 border-white shadow-md'
                    : 'bg-white/15 hover:bg-white/25 backdrop-blur-xl text-white border-white/25'
                }`}
              >
                {isMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
              </div>
              <span className="text-[11px] text-white/85">{isMuted ? '已静音' : '麦克风'}</span>
            </button>

            <button
              type="button"
              onClick={handleHangUp}
              className="flex flex-col items-center gap-1.5 cursor-pointer"
            >
              <div className="w-16 h-16 rounded-full bg-[#fa5151] hover:bg-[#eb4545] flex items-center justify-center shadow-lg shadow-rose-600/30 active:scale-95 transition-all">
                <PhoneOff className="w-7 h-7 text-white" />
              </div>
              <span className="text-[11px] text-white/90">挂断</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const next = !isSpeaker;
                setIsSpeaker(next);
                isSpeakerRef.current = next;
                sounds.setAudioOutputMode(next ? 'speaker' : 'earpiece');
              }}
              className="flex flex-col items-center gap-1.5 cursor-pointer"
            >
              <div
                className={`w-14 h-14 rounded-full border flex items-center justify-center transition-all ${
                  isSpeaker
                    ? 'bg-white text-slate-900 border-white shadow-md'
                    : 'bg-white/15 hover:bg-white/25 backdrop-blur-xl text-white border-white/25'
                }`}
              >
                {isSpeaker ? <Volume2 className="w-6 h-6" /> : <VolumeX className="w-6 h-6" />}
              </div>
              <span className="text-[11px] text-white/85">{isSpeaker ? '扬声器' : '听筒'}</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-around px-4 pt-2">
            {direction === 'incoming' && (
              <button
                type="button"
                onClick={handleAccept}
                className="flex flex-col items-center gap-2 cursor-pointer"
              >
                <div className="w-16 h-16 rounded-full bg-white/22 hover:bg-white/32 backdrop-blur-xl border border-white/45 flex items-center justify-center shadow-lg active:scale-95 transition-all">
                  {type === 'video' ? <Video className="w-7 h-7 text-white" /> : <Phone className="w-7 h-7 text-white" />}
                </div>
                <span className="text-xs text-white/90 font-medium">接听</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleHangUp}
              className="flex flex-col items-center gap-2 cursor-pointer"
            >
              <div className="w-16 h-16 rounded-full bg-[#fa5151] hover:bg-[#eb4545] flex items-center justify-center shadow-lg shadow-rose-600/30 active:scale-95 transition-all">
                <PhoneOff className="w-7 h-7 text-white" />
              </div>
              <span className="text-xs text-white/90 font-medium">挂断</span>
            </button>
          </div>
        )}
      </div>

      {/* ========== 通话背景音乐选择器 ========== */}
      {musicSheetOpen && (
        <div
          onClick={() => setMusicSheetOpen(false)}
          className="absolute inset-0 z-30 bg-slate-950/45 backdrop-blur-sm flex items-end justify-center"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-h-[75%] overflow-y-auto bg-slate-950/78 backdrop-blur-2xl border-t border-white/25 rounded-t-3xl p-5 space-y-4 text-white"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <Music className="w-4 h-4 text-white/85" />
                <span>通话背景轻音乐</span>
              </div>
              <button
                type="button"
                onClick={() => setMusicSheetOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-white/12 flex items-center justify-center text-white/75 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-3.5 py-2.5 rounded-2xl bg-white/10 border border-white/18 text-[11px] text-white/78 leading-relaxed">
              当前铃声：{CALL_RINGTONE_LABELS[resolvedRingInfo.mode]}
              {resolvedRingInfo.customName ? `（${resolvedRingInfo.customName}）` : ''}
            </div>

            {/* 通话背景音乐 BGM */}
            <div className="pt-1 space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-medium text-white">通话背景轻音乐</div>
                  <div className="text-[11px] text-white/55">接通后在通话底噪中播放柔和音乐</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = !state.apiConfig.callBgmEnabled;
                    onUpdateCallMusicConfig({ callBgmEnabled: next });
                    if (status === 'connected') {
                      syncCallBgm(next, state.apiConfig.callBgmTrackId, state.apiConfig.callBgmVolume ?? 0.2);
                    }
                  }}
                  className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer border ${
                    state.apiConfig.callBgmEnabled ? 'bg-white/35 border-white/60' : 'bg-white/15 border-white/25'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-white transition-transform ${
                      state.apiConfig.callBgmEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {state.apiConfig.callBgmEnabled && (
                <>
                  <select
                    value={state.apiConfig.callBgmTrackId || playlist[0]?.id || ''}
                    onChange={e => {
                      const tid = e.target.value;
                      onUpdateCallMusicConfig({ callBgmTrackId: tid });
                      if (status === 'connected') {
                        syncCallBgm(true, tid, state.apiConfig.callBgmVolume ?? 0.2);
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/20 text-xs text-white outline-none"
                  >
                    {playlist.length === 0 ? (
                      <option value="">歌单暂无歌曲，请先在「一起听音乐」搜歌</option>
                    ) : (
                      playlist.map(t => (
                        <option key={t.id} value={t.id} className="text-slate-900">
                          {t.title} - {t.artist}
                        </option>
                      ))
                    )}
                  </select>

                  <div className="flex items-center gap-3 text-xs">
                    <span className="text-white/70 shrink-0">背景音量</span>
                    <input
                      type="range"
                      min={0.05}
                      max={0.55}
                      step={0.05}
                      value={state.apiConfig.callBgmVolume ?? 0.2}
                      onChange={e => {
                        const vol = Number(e.target.value);
                        onUpdateCallMusicConfig({ callBgmVolume: vol });
                        sounds.setCallBgmVolume(vol);
                      }}
                      className="flex-1 accent-sky-400"
                    />
                    <span className="font-mono text-[11px] w-9 text-right">
                      {Math.round((state.apiConfig.callBgmVolume ?? 0.2) * 100)}%
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========== 视频画面重绘提示词确认与修改弹窗 ========== */}
      {coverPromptModal && (
        <div
          onClick={() => {
            if (!coverPromptModal.isGenerating) setCoverPromptModal(null);
          }}
          className="absolute inset-0 z-40 bg-slate-950/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4 animate-fade-in"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-[360px] max-h-[86%] overflow-y-auto bg-slate-950/82 backdrop-blur-2xl rounded-3xl p-5 shadow-2xl border border-white/25 text-white space-y-4 relative"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-white tracking-tight">
                  调整视频画面提示词
                </h3>
                <div className="mt-1 flex items-center gap-1.5 text-xs text-white/65">
                  <span>{character.name || 'TA'} 实时镜头</span>
                  <span aria-hidden="true">·</span>
                  <span>{state.apiConfig.imageProvider || 'pollinations'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{state.apiConfig.imageSize || '768x1024'}</span>
                </div>
              </div>
              <button
                type="button"
                disabled={Boolean(coverPromptModal.isGenerating)}
                onClick={() => setCoverPromptModal(null)}
                className="min-h-[40px] min-w-[40px] -mr-1.5 -mt-1.5 rounded-full text-white/65 hover:text-white hover:bg-white/12 flex items-center justify-center cursor-pointer disabled:opacity-40"
                title="关闭"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-white/85">
                  {isNaiConfigured(state.apiConfig) ? '正向提示词 (NAI Tag)' : '正向提示词 (Prompt)'}
                </label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={Boolean(coverPromptModal.isGenerating)}
                    onClick={() => {
                      coverPromptEditedRef.current = true;
                      setCoverPromptModal(prev => (prev ? { ...prev, prompt: '', error: null } : null));
                    }}
                    className="px-2 py-1 rounded-full text-[11px] font-medium text-white/70 hover:text-white hover:bg-white/12 cursor-pointer disabled:opacity-45"
                  >
                    清空
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(coverPromptModal.isDrafting || coverPromptModal.isGenerating)}
                    onClick={handleRedraftCoverPrompt}
                    className="px-2.5 py-1 rounded-full text-[11px] font-medium text-white/85 hover:text-white hover:bg-white/12 border border-white/15 flex items-center gap-1 cursor-pointer disabled:opacity-45 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`w-3 h-3 ${coverPromptModal.isDrafting ? 'animate-spin' : ''}`} />
                    <span>{coverPromptModal.isDrafting ? '重拟中...' : 'AI拟词'}</span>
                  </button>
                </div>
              </div>
              <ExpandableTextarea
                modalTitle="视频通话画面提示词"
                modalTheme="dark"
                rows={4}
                value={coverPromptModal.prompt}
                disabled={Boolean(coverPromptModal.isGenerating)}
                onChange={e => {
                  coverPromptEditedRef.current = true;
                  setCoverPromptModal(prev =>
                    prev ? { ...prev, prompt: e.target.value, error: null } : null
                  );
                }}
                placeholder="输入希望绘制的视频通话场景与表情动作提示词..."
                className="w-full rounded-2xl border border-white/22 bg-white/10 focus:bg-white/14 focus:border-white/45 px-3.5 py-2.5 text-xs text-white placeholder:text-white/45 leading-relaxed outline-none transition-colors"
              />
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {(isNaiConfigured(state.apiConfig)
                  ? [
                      { label: '+ 微笑直视镜头', suffix: ', looking at viewer, gentle smile' },
                      { label: '+ 夜间暖灯', suffix: ', night, warm indoor lamp, atmospheric' },
                      { label: '+ 咖啡馆', suffix: ', cafe, wooden table, coffee cup, soft daylight' },
                      { label: '+ 凑近镜头', suffix: ', close-up, selfie, front camera, detailed eyes' },
                    ]
                  : [
                      { label: '+ 微笑直视镜头', suffix: ', warm gentle smile looking directly into phone camera' },
                      { label: '+ 夜间暖灯', suffix: ', cozy warm bedside lamp lighting, quiet night room' },
                      { label: '+ 咖啡馆', suffix: ', seated in a sunlit cozy cafe with warm drink' },
                      { label: '+ 凑近镜头', suffix: ', close-up candid front camera framing, natural skin texture' },
                    ]
                ).map(opt => (
                  <button
                    key={opt.label}
                    type="button"
                    disabled={Boolean(coverPromptModal.isGenerating)}
                    onClick={() => {
                      coverPromptEditedRef.current = true;
                      setCoverPromptModal(prev =>
                        prev
                          ? {
                              ...prev,
                              prompt: prev.prompt.trim().replace(/,\s*$/, '') + opt.suffix,
                            }
                          : null
                      );
                    }}
                    className="px-2.5 py-1.5 rounded-full bg-white/12 hover:bg-white/22 border border-white/18 text-[11px] font-medium text-white/90 cursor-pointer whitespace-nowrap shrink-0 transition-colors disabled:opacity-45"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="pt-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-white/85">
                    负面提示词 (Negative Prompt)
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={Boolean(coverPromptModal.isGenerating)}
                      onClick={() =>
                        setCoverPromptModal(prev =>
                          prev ? { ...prev, negativePrompt: resolveDefaultVideoNegativePrompt(stateRef.current.apiConfig) } : null
                        )
                      }
                      className="px-2 py-0.5 rounded-full text-[10px] font-medium text-white/75 hover:text-white hover:bg-white/12 cursor-pointer disabled:opacity-45"
                    >
                      默认
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(coverPromptModal.isGenerating)}
                      onClick={() =>
                        setCoverPromptModal(prev => (prev ? { ...prev, negativePrompt: '' } : null))
                      }
                      className="px-2 py-0.5 rounded-full text-[10px] font-medium text-white/65 hover:text-white hover:bg-white/12 cursor-pointer disabled:opacity-45"
                    >
                      清空
                    </button>
                  </div>
                </div>
                <ExpandableTextarea
                  modalTitle="视频通话负面提示词"
                  modalTheme="dark"
                  rows={2}
                  value={coverPromptModal.negativePrompt}
                  disabled={Boolean(coverPromptModal.isGenerating)}
                  onChange={e =>
                    setCoverPromptModal(prev => (prev ? { ...prev, negativePrompt: e.target.value } : null))
                  }
                  placeholder="填写不希望出现在画面中的元素（留空则使用模型默认负面词）"
                  className="w-full rounded-2xl border border-white/22 bg-white/10 focus:bg-white/14 focus:border-white/45 px-3.5 py-2 text-[11px] font-mono text-white placeholder:text-white/45 leading-relaxed outline-none transition-colors"
                />
              </div>
            </div>

            {coverPromptModal.error && (
              <div className="px-3 py-2 rounded-2xl bg-rose-500/20 border border-rose-300/35 text-xs text-rose-100 flex items-start gap-1.5">
                <AlertCircle className="w-4 h-4 text-rose-200 shrink-0 mt-0.5" />
                <span>{coverPromptModal.error}</span>
              </div>
            )}

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={Boolean(coverPromptModal.isGenerating)}
                onClick={() => setCoverPromptModal(null)}
                className="min-h-[44px] px-4 py-2 rounded-full border border-white/22 bg-white/10 hover:bg-white/18 text-xs font-medium text-white/90 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-45"
              >
                取消
              </button>
              <button
                type="button"
                disabled={Boolean(coverPromptModal.isGenerating || !coverPromptModal.prompt.trim())}
                onClick={handleConfirmRegenerateCover}
                className="flex-1 min-h-[44px] px-4 py-2 rounded-full bg-white text-slate-900 hover:bg-white/90 text-xs font-semibold flex items-center justify-center gap-1.5 shadow-lg cursor-pointer whitespace-nowrap disabled:opacity-50 active:scale-[0.99] transition-all"
              >
                {coverPromptModal.isGenerating ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>正在生成画面...</span>
                  </>
                ) : (
                  <>
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>{coverImageUrl ? '确认重新生成' : '确认生成画面'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
