import React from 'react';
import {
  ApiConfig, AppState, BootSplashConfig, Message, CharacterCard, GroupChat, MemoryEntry, WalletTransaction,
  CallRecord, MomentPost, WorkbenchItem, MusicTrack, WorldBookEntry, PromptMode, CustomMemeSticker, ThemeColors,
  LingqiantongState, LingqiantongTransaction
} from './types';
import {
  loadAppState,
  hydrateAppStateFromIdb,
  saveAppStateAsync,
  requestPersistentStorage,
  defaultCharacterCard,
  defaultTheme,
  syncBootSplashFastCache,
  syncThemeFastCache,
  TEST_ASSISTANT_ID,
  testAssistantCharacter,
  createDefaultLingqiantongState,
  settleLingqiantongYield,
} from './utils/storage';
import { materializeThemeComponents } from './utils/themeStyle';
import { reinforceMemoryEntry } from './utils/memory';
import {
  autoSummarizeConversationMemory,
  decideTransferOrRedPacket,
  generateGroupMemberReply,
  generateImageFromConfig,
  generateMomentPostContent,
  generateMutualMomentInteractions,
  geocodeAmapPlace,
  parseCharacterRichActions,
  pickGroupResponders,
  queryWeather,
  resolveAmapRoute,
  resolveDestinationCandidates,
  sendChatMessage,
  splitReplyIntoBubbles,
  stripBracketedDescriptions,
  assignBubbleTranslations,
} from './utils/ai';
import { extractWorkbenchArtifacts } from './utils/workbench';
import { isNaiConfigured } from './utils/nai';
import { installGlobalErrorHooks } from './utils/logger';
import { PhoneFrame } from './components/PhoneFrame';
import { TabBar } from './components/TabBar';
import { CharacterListView } from './components/CharacterListView';
import { ChatScreen } from './components/ChatScreen';
import { GroupChatScreen } from './components/GroupChatScreen';
import { CreateGroupModal } from './components/CreateGroupModal';
import { ContactsScreen } from './components/ContactsScreen';
import { MomentsScreen } from './components/MomentsScreen';
import { MeScreen } from './components/MeScreen';
import { SettingsModal, SettingsTab } from './components/SettingsModal';
import { CallModal, CallDialogueTurn } from './components/CallModal';
import { RedPacketModal } from './components/RedPacketModal';
import { SendRedPacketModal } from './components/SendRedPacketModal';
import { TransferModal } from './components/TransferModal';
import { MusicModal } from './components/MusicModal';
import { MusicPlayerBar } from './components/MusicPlayerBar';
import { sounds } from './utils/audio';
import { findMemeSticker } from './utils/memes';
import { BootSplashOverlay } from './components/BootSplashOverlay';
import { WorkbenchView } from './components/WorkbenchView';
import {
  MotionCuesConfig,
  MotionCuesOverlay,
  loadMotionCuesConfig,
  saveMotionCuesConfig,
  trySyncNativeMotionOverlay,
} from './components/MotionCuesOverlay';
import { dispatchBackStepOnly, installAppBackBridge, useBackHandler } from './utils/backNav';

export default function App() {
  const [state, setState] = React.useState<AppState>(() => loadAppState());
  const stateRef = React.useRef<AppState>(state);
  stateRef.current = state;

  const [wechatTab, setWechatTab] = React.useState<'chat' | 'contacts' | 'discover' | 'me'>('chat');
  const [activeChatView, setActiveChatView] = React.useState<'list' | 'chat' | 'group'>('list');
  const [activeSettingsTab, setActiveSettingsTab] = React.useState<SettingsTab | null>(null);
  const [characterToEdit, setCharacterToEdit] = React.useState<CharacterCard | null>(null);
  const [createGroupModalOpen, setCreateGroupModalOpen] = React.useState(false);
  const [editingGroup, setEditingGroup] = React.useState<GroupChat | null>(null);
  const [activeCall, setActiveCall] = React.useState<{
    type: 'voice' | 'video';
    direction: 'incoming' | 'outgoing';
    targetChar?: CharacterCard;
    isMinimized: boolean;
  } | null>(null);
  const [viewingRedPacketMsg, setViewingRedPacketMsg] = React.useState<Message | null>(null);
  const [sendRedPacketModalOpen, setSendRedPacketModalOpen] = React.useState(false);
  const [groupSendRedPacketOpen, setGroupSendRedPacketOpen] = React.useState(false);
  const [transferModalOpen, setTransferModalOpen] = React.useState(false);
  const [isBezelMode, setIsBezelMode] = React.useState(true);
  const [homeLibraryOpen, setHomeLibraryOpen] = React.useState(false);
  const [novelReaderLocked, setNovelReaderLocked] = React.useState<boolean>(() => {
    try {
      return localStorage.getItem('weimian_novel_reader_locked') === '1';
    } catch {
      return false;
    }
  });
  const [novelReaderOpen, setNovelReaderOpen] = React.useState<boolean>(() => {
    try {
      return localStorage.getItem('weimian_novel_reader_locked') === '1';
    } catch {
      return false;
    }
  });
  const [coWriteLocked, setCoWriteLocked] = React.useState<boolean>(() => {
    try {
      return localStorage.getItem('weimian_cowrite_locked') === '1';
    } catch {
      return false;
    }
  });
  const [coWriteOpen, setCoWriteOpen] = React.useState<boolean>(() => {
    try {
      return localStorage.getItem('weimian_cowrite_locked') === '1';
    } catch {
      return false;
    }
  });
  const [tarotLocked, setTarotLocked] = React.useState<boolean>(() => {
    try {
      return localStorage.getItem('weimian_tarot_locked') === '1';
    } catch {
      return false;
    }
  });
  const [tarotOpen, setTarotOpen] = React.useState<boolean>(() => {
    try {
      return localStorage.getItem('weimian_tarot_locked') === '1';
    } catch {
      return false;
    }
  });
  const [browserLocked, setBrowserLocked] = React.useState<boolean>(() => {
    try {
      return localStorage.getItem('weimian_browser_locked') === '1';
    } catch {
      return false;
    }
  });
  const [browserOpen, setBrowserOpen] = React.useState<boolean>(() => {
    try {
      return localStorage.getItem('weimian_browser_locked') === '1';
    } catch {
      return false;
    }
  });
  const [motionCuesConfig, setMotionCuesConfig] = React.useState<MotionCuesConfig>(() => loadMotionCuesConfig());
  const motionCuesConfigRef = React.useRef<MotionCuesConfig>(motionCuesConfig);
  motionCuesConfigRef.current = motionCuesConfig;
  const handleChangeMotionCuesConfig = React.useCallback((next: MotionCuesConfig) => {
    const wasEnabled = motionCuesConfigRef.current.enabled;
    motionCuesConfigRef.current = next;
    setMotionCuesConfig(next);
    saveMotionCuesConfig(next);
    const requestPerm = !wasEnabled && next.enabled;
    trySyncNativeMotionOverlay(next, requestPerm);
  }, []);
  React.useEffect(() => {
    if (motionCuesConfigRef.current.enabled) {
      trySyncNativeMotionOverlay(motionCuesConfigRef.current, false);
    }
    const onMotionCuesUpdated = () => {
      const latest = loadMotionCuesConfig();
      motionCuesConfigRef.current = latest;
      setMotionCuesConfig(latest);
      trySyncNativeMotionOverlay(latest, false);
    };
    window.addEventListener('weimian:motion-cues-updated', onMotionCuesUpdated);
    return () => window.removeEventListener('weimian:motion-cues-updated', onMotionCuesUpdated);
  }, []);
  const toggleNovelReaderLocked = React.useCallback(() => {
    setNovelReaderLocked(prev => {
      const next = !prev;
      try {
        if (next) {
          localStorage.setItem('weimian_novel_reader_locked', '1');
          localStorage.removeItem('weimian_cowrite_locked');
          localStorage.removeItem('weimian_tarot_locked');
          localStorage.removeItem('weimian_browser_locked');
          setCoWriteLocked(false);
          setTarotLocked(false);
          setBrowserLocked(false);
        } else {
          localStorage.removeItem('weimian_novel_reader_locked');
        }
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);
  const toggleCoWriteLocked = React.useCallback(() => {
    setCoWriteLocked(prev => {
      const next = !prev;
      try {
        if (next) {
          localStorage.setItem('weimian_cowrite_locked', '1');
          localStorage.removeItem('weimian_novel_reader_locked');
          localStorage.removeItem('weimian_tarot_locked');
          localStorage.removeItem('weimian_browser_locked');
          setNovelReaderLocked(false);
          setTarotLocked(false);
          setBrowserLocked(false);
        } else {
          localStorage.removeItem('weimian_cowrite_locked');
        }
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);
  const toggleTarotLocked = React.useCallback(() => {
    setTarotLocked(prev => {
      const next = !prev;
      try {
        if (next) {
          localStorage.setItem('weimian_tarot_locked', '1');
          localStorage.removeItem('weimian_novel_reader_locked');
          localStorage.removeItem('weimian_cowrite_locked');
          localStorage.removeItem('weimian_browser_locked');
          setNovelReaderLocked(false);
          setCoWriteLocked(false);
          setBrowserLocked(false);
        } else {
          localStorage.removeItem('weimian_tarot_locked');
        }
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);
  const toggleBrowserLocked = React.useCallback(() => {
    setBrowserLocked(prev => {
      const next = !prev;
      try {
        if (next) {
          localStorage.setItem('weimian_browser_locked', '1');
          localStorage.removeItem('weimian_novel_reader_locked');
          localStorage.removeItem('weimian_cowrite_locked');
          localStorage.removeItem('weimian_tarot_locked');
          setNovelReaderLocked(false);
          setCoWriteLocked(false);
          setTarotLocked(false);
        } else {
          localStorage.removeItem('weimian_browser_locked');
        }
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);
  const closeHomeLibrary = React.useCallback(() => {
    setHomeLibraryOpen(false);
    if (!novelReaderLocked) {
      setNovelReaderOpen(false);
    }
    if (!coWriteLocked) {
      setCoWriteOpen(false);
    }
    if (!tarotLocked) {
      setTarotOpen(false);
    }
    if (!browserLocked) {
      setBrowserOpen(false);
    }
  }, [novelReaderLocked, coWriteLocked, tarotLocked, browserLocked]);
  const [homeLibraryDragProgress, setHomeLibraryDragProgress] = React.useState<number | null>(null);
  const homeLibrarySwipeRef = React.useRef<{
    startX: number;
    startY: number;
    mode: 'open' | 'close';
    decided: 'none' | 'horizontal' | 'vertical';
    startTime: number;
    width: number;
  } | null>(null);
  const [quotedWorkbenchItem, setQuotedWorkbenchItem] = React.useState<WorkbenchItem | null>(null);
  const [storageWarning, setStorageWarning] = React.useState(false);
  const [appToast, setAppToast] = React.useState<string | null>(null);
  const idbHydratedRef = React.useRef(false);
  const [pendingReplyCounts, setPendingReplyCounts] = React.useState<Record<string, number>>({});
  const pendingReplyCountsRef = React.useRef(pendingReplyCounts);
  pendingReplyCountsRef.current = pendingReplyCounts;
  const [apiFallbackNoticeByCharId, setApiFallbackNoticeByCharId] = React.useState<Record<string, string | null>>({});
  const [previewBootSplash, setPreviewBootSplash] = React.useState<{
    cfg: BootSplashConfig;
    nonce: number;
  } | null>(null);

  // 一起听音乐播放器状态
  const [musicModalOpen, setMusicModalOpen] = React.useState(false);
  const [currentTrack, setCurrentTrack] = React.useState<MusicTrack | null>(null);
  const [isMusicPlaying, setIsMusicPlaying] = React.useState(false);
  const currentTrackRef = React.useRef<MusicTrack | null>(null);
  currentTrackRef.current = currentTrack;
  const isMusicPlayingRef = React.useRef(false);
  isMusicPlayingRef.current = isMusicPlaying;
  const [lyricLines, setLyricLines] = React.useState<{ timeSec: number; text: string }[]>([]);
  const [currentLyricLine, setCurrentLyricLine] = React.useState('');
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const hotChartTracksRef = React.useRef<MusicTrack[]>([]);
  const hotChartPromiseRef = React.useRef<Promise<MusicTrack[]> | null>(null);
  const handleHotTracksLoaded = React.useCallback((tracks: MusicTrack[]) => {
    if (Array.isArray(tracks) && tracks.length > 0) {
      hotChartTracksRef.current = tracks;
    }
  }, []);

  const activeCallRef = React.useRef(activeCall);
  activeCallRef.current = activeCall;
  const proactiveInFlightRef = React.useRef(false);
  const autoSummaryInFlightRef = React.useRef<Set<string>>(new Set());
  const prevProactiveCfgRef = React.useRef<{ enabled: boolean; interval: number } | null>(null);

  const openCharacterChatById = React.useCallback((charId: string) => {
    if (!charId) return;
    setState(prev => ({
      ...prev,
      activeCharacterId: charId,
      characters: prev.characters.map(c =>
        c.id === charId ? { ...c, hiddenOnHome: false } : c
      ),
    }));
    setActiveSettingsTab(null);
    setWechatTab('chat');
    setActiveChatView('chat');
  }, []);

  React.useEffect(() => {
    installGlobalErrorHooks();
    sounds.installAutoUnlock();
    const cleanupBack = installAppBackBridge();

    // 注册轻量 Service Worker，支持手机端点击系统通知栏跳转回对应角色对话
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
      const onSwMsg = (ev: MessageEvent) => {
        if (ev.data?.type === 'OPEN_CHAR_CHAT' && ev.data?.charId) {
          openCharacterChatById(String(ev.data.charId));
        }
      };
      navigator.serviceWorker.addEventListener('message', onSwMsg);

      // 冷启动时读取 ?openChar= 参数
      try {
        const params = new URLSearchParams(window.location.search);
        const targetCharId = params.get('openChar');
        if (targetCharId) {
          openCharacterChatById(targetCharId);
          params.delete('openChar');
          const nextSearch = params.toString();
          window.history.replaceState({}, '', `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`);
        }
      } catch {
        // ignore URL parse error
      }

      return () => {
        cleanupBack();
        navigator.serviceWorker.removeEventListener('message', onSwMsg);
      };
    }

    return cleanupBack;
  }, [openCharacterChatById]);

  // 全局 Toast 事件监听（复制/导出成功与失败反馈）
  React.useEffect(() => {
    let timer: number | undefined;
    const onToast = (ev: Event) => {
      const msg = (ev as CustomEvent<string>).detail;
      if (!msg) return;
      setAppToast(msg);
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => setAppToast(null), 2600);
    };
    window.addEventListener('weimian-toast', onToast as EventListener);
    return () => {
      window.removeEventListener('weimian-toast', onToast as EventListener);
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  // 从大容量 IndexedDB 异步恢复完整记录（支持 10GB+），并向系统申请持久化存储防自动清理
  React.useEffect(() => {
    let active = true;
    (async () => {
      const hydrated = await hydrateAppStateFromIdb();
      if (!active) return;
      if (hydrated) {
        const settled = settleLingqiantongYield(hydrated.lingqiantong);
        const merged = settled.daysSettled > 0 ? { ...hydrated, lingqiantong: settled.next } : hydrated;
        stateRef.current = merged;
        setState(merged);
      }
      idbHydratedRef.current = true;
      void requestPersistentStorage();
    })();
    return () => {
      active = false;
    };
  }, []);

  // 零钱通每日次日收益自动入账检查（跨日或唤醒窗口时自动结算）
  React.useEffect(() => {
    const checkSettle = () => {
      if (!idbHydratedRef.current) return;
      setState(prev => {
        const res = settleLingqiantongYield(prev.lingqiantong);
        if (res.daysSettled <= 0) return prev;
        const yieldWalletTxs: WalletTransaction[] = res.creditedAmount > 0
          ? res.next.transactions
              .filter(t => t.type === 'yield' && !prev.walletTransactions.some(wt => wt.id === `tx_${t.id}`))
              .slice(0, res.daysSettled)
              .map(t => ({
                id: `tx_${t.id}`,
                title: `零钱通收益入账`,
                amount: t.amount,
                timestamp: t.timestamp,
                type: 'lingqiantong_yield' as const,
                paymentSource: 'lingqiantong' as const,
                paidFromWallet: 0,
                paidFromLqt: t.amount,
              }))
          : [];
        return {
          ...prev,
          lingqiantong: res.next,
          walletTransactions:
            yieldWalletTxs.length > 0
              ? [...yieldWalletTxs, ...prev.walletTransactions]
              : prev.walletTransactions,
        };
      });
    };
    const timer = window.setInterval(checkSettle, 60_000);
    window.addEventListener('focus', checkSettle);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', checkSettle);
    };
  }, []);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!idbHydratedRef.current) return;
      void saveAppStateAsync(stateRef.current).then(ok => {
        setStorageWarning(!ok);
      });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [state]);

  React.useEffect(() => {
    const flushSave = () => {
      if (!idbHydratedRef.current) return;
      void saveAppStateAsync(stateRef.current);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushSave();
      }
    };
    window.addEventListener('beforeunload', flushSave);
    window.addEventListener('pagehide', flushSave);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('beforeunload', flushSave);
      window.removeEventListener('pagehide', flushSave);
      document.removeEventListener('visibilitychange', onVisibility);
      flushSave();
    };
  }, []);

  const visibleCharacters = React.useMemo(
    () =>
      state.apiConfig.enableTestAssistant
        ? state.characters || []
        : (state.characters || []).filter(c => c.id !== TEST_ASSISTANT_ID),
    [state.characters, state.apiConfig.enableTestAssistant]
  );

  const resolveNextQueuedTrack = React.useCallback(
    (cur: MusicTrack | null, playlist: MusicTrack[], hotList: MusicTrack[]): MusicTrack | undefined => {
      if (playlist.length > 0) {
        if (!cur) return playlist[0];
        const idx = playlist.findIndex(t => t.id === cur.id);
        if (idx !== -1 && playlist.length > 1) {
          return playlist[(idx + 1) % playlist.length];
        }
        if (idx === -1) return playlist[0];
      }
      if (hotList.length > 0) {
        if (!cur) return hotList[0];
        const hotIdx = hotList.findIndex(t => t.id === cur.id);
        return hotIdx === -1 ? hotList[0] : hotList[(hotIdx + 1) % hotList.length];
      }
      return undefined;
    },
    []
  );

  const visibleState = React.useMemo<AppState>(
    () => ({
      ...state,
      characters: visibleCharacters,
      moments: state.apiConfig.enableTestAssistant
        ? state.moments
        : state.moments.filter(m => m.characterId !== TEST_ASSISTANT_ID),
      activeMusicSession: currentTrack
        ? {
            currentTrack,
            nextTrack: resolveNextQueuedTrack(
              currentTrack,
              state.musicPlaylist || [],
              hotChartTracksRef.current
            ),
            isPlaying: isMusicPlaying,
          }
        : undefined,
    }),
    [state, visibleCharacters, currentTrack, isMusicPlaying, resolveNextQueuedTrack]
  );

  const activeChar: CharacterCard =
    visibleCharacters.find(c => c.id === state.activeCharacterId) ||
    visibleCharacters[0] || {
      ...defaultCharacterCard,
      id: '',
      name: '未命名伴侣',
    };

  const activeGroup: GroupChat | undefined =
    (state.groups || []).find(g => g.id === state.activeGroupId) || state.groups?.[0];

  const pendingRepliesByCharId = React.useMemo(() => {
    const out: Record<string, boolean> = {};
    for (const [id, count] of Object.entries(pendingReplyCounts)) {
      if (count > 0) out[id] = true;
    }
    return out;
  }, [pendingReplyCounts]);

  // 不定时主动发信息调度器（持久化到期时间戳 + 10秒轮询 + 切回页面唤醒；若用户超过24小时未回复该角色则停止主动发消息）
  React.useEffect(() => {
    const PROACTIVE_DUE_KEY = 'weimian_proactive_next_due';
    const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;
    const isEnabled = Boolean(state.apiConfig.enableProactiveMessage);
    const intervalMinutes = Math.max(1, state.apiConfig.proactiveIntervalMinutes || 15);
    const prevCfg = prevProactiveCfgRef.current;
    prevProactiveCfgRef.current = { enabled: isEnabled, interval: intervalMinutes };

    if (!isEnabled || visibleCharacters.length === 0) {
      if (!isEnabled) {
        try {
          localStorage.removeItem(PROACTIVE_DUE_KEY);
        } catch {
          // ignore
        }
      }
      return;
    }

    const computeNextDelayMs = (mins: number, quickStart: boolean) => {
      if (quickStart) {
        return Math.min(40_000, Math.max(15_000, Math.round(mins * 12_000)));
      }
      const jitterFactor = 0.5 + Math.random() * 1.0;
      return Math.max(35_000, Math.round(mins * 60_000 * jitterFactor));
    };

    const readDueTs = (): number => {
      try {
        return Number(localStorage.getItem(PROACTIVE_DUE_KEY) || '0') || 0;
      } catch {
        return 0;
      }
    };

    const writeDueTs = (ts: number) => {
      try {
        localStorage.setItem(PROACTIVE_DUE_KEY, String(ts));
      } catch {
        // ignore
      }
    };

    const justToggledOn = Boolean(prevCfg && !prevCfg.enabled && isEnabled);
    const intervalChanged = Boolean(prevCfg && prevCfg.interval !== intervalMinutes);
    const existingDue = readDueTs();

    if (justToggledOn || intervalChanged || existingDue <= 0) {
      writeDueTs(Date.now() + computeNextDelayMs(intervalMinutes, justToggledOn || existingDue <= 0));
    }

    let cancelled = false;

    const checkAndFireProactive = async () => {
      if (cancelled || proactiveInFlightRef.current) return;
      const latest = stateRef.current;
      if (!latest.apiConfig.enableProactiveMessage || activeCallRef.current) return;

      const dueTs = readDueTs();
      const now = Date.now();
      if (!dueTs) {
        writeDueTs(now + computeNextDelayMs(Math.max(1, latest.apiConfig.proactiveIntervalMinutes || 15), false));
        return;
      }
      if (now < dueTs) return;

      const pool = latest.apiConfig.enableTestAssistant
        ? latest.characters || []
        : (latest.characters || []).filter(c => c.id !== TEST_ASSISTANT_ID);
      if (pool.length === 0) return;

      const latestMins = Math.max(1, latest.apiConfig.proactiveIntervalMinutes || 15);
      const eligible = pool.filter(c => {
        if ((pendingReplyCountsRef.current[c.id] || 0) > 0) return false;
        const charMsgs = latest.messages.filter(m => !m.groupId && m.characterId === c.id);
        const lastMsg = charMsgs[charMsgs.length - 1];
        if (lastMsg && now - lastMsg.timestamp < 90_000) {
          return false;
        }
        const userMsgs = charMsgs.filter(m => m.sender === 'user');
        const lastUserMsg = userMsgs[userMsgs.length - 1];
        const charOnlyMsgs = charMsgs.filter(m => m.sender === 'character');
        const lastCharMsg = charOnlyMsgs[charOnlyMsgs.length - 1];

        if (lastUserMsg) {
          // 用户超过 24 小时未回复，停止主动发消息
          if (now - lastUserMsg.timestamp >= TWENTY_FOUR_HOURS) {
            return false;
          }
          const lastUserIdx = charMsgs.lastIndexOf(lastUserMsg);
          const unansweredAutoCount = charMsgs
            .slice(lastUserIdx + 1)
            .filter(m => m.sender === 'character' && m.id.startsWith('msg_auto_')).length;
          return unansweredAutoCount < 3;
        }

        const anchorTime = lastCharMsg?.timestamp || c.lastMessageTime || now;
        if (now - anchorTime >= TWENTY_FOUR_HOURS) {
          return false;
        }
        const totalAutoCount = charMsgs.filter(
          m => m.sender === 'character' && m.id.startsWith('msg_auto_')
        ).length;
        return totalAutoCount < 2;
      });

      if (eligible.length === 0) {
        writeDueTs(now + 45_000);
        return;
      }

      // 立即推进下一次到期时间戳，避免重复触发
      writeDueTs(now + computeNextDelayMs(latestMins, false));
      proactiveInFlightRef.current = true;

      try {
        const targetChar = eligible[Math.floor(Math.random() * eligible.length)];
        const proactives = [
          '在忙吗？记得起来走动走动，喝口温水。',
          '刚才突然想起你，今天过得开心吗？',
          '刚听到一首很适合现在的歌，突然就很想发给你听。',
        ];
        const localPick = proactives[Math.floor(Math.random() * proactives.length)];

        const useNaiProactiveImg = isNaiConfigured(latest.apiConfig);
        const res = await sendChatMessage(
          latest,
          `距离上一条消息已经过了一会儿，请以「${targetChar.name}」的身份自然地主动发一条日常关心或分享近况的消息给玩家（15~60字）。如想顺便分享一张图片或自拍，可在回复末尾附带 [IMAGE:${useNaiProactiveImg ? '英文Danbooru标签序列' : '英文画面描述'}|简短主题]。`,
          {
            overrideChar: targetChar,
            appendExtraUserPrompt: true,
            localFallbackText: localPick,
          }
        );

        if (cancelled) return;
        sounds.playReceive();
        const parsed = parseCharacterRichActions(res.text);
        const isNovelMode = targetChar.chatDisplayMode === 'novel';
        const isNaturalPureChat =
          (targetChar.roleplayStyle || 'natural') === 'natural' && !isNovelMode;
        const safeCleanText = isNaturalPureChat
          ? stripBracketedDescriptions(parsed.cleanText)
          : parsed.cleanText;
        const msgNow = Date.now();
        let newMsgs: Message[] = [];
        let snippet = safeCleanText;

        const matchedMeme = parsed.memeTag
          ? findMemeSticker(parsed.memeTag, stateRef.current.customMemes)
          : undefined;

        if (parsed.redPacket) {
          newMsgs = [{
            id: 'msg_auto_rp_' + msgNow,
            characterId: targetChar.id,
            sender: 'character',
            type: 'red_packet',
            content: '[红包]',
            redPacketAmount: parsed.redPacket.amount,
            redPacketWish: parsed.redPacket.wish,
            redPacketStatus: 'unread',
            timestamp: msgNow,
          }];
          snippet = '[红包]';
        } else if (parsed.transfer) {
          newMsgs = [{
            id: 'msg_auto_tr_' + msgNow,
            characterId: targetChar.id,
            sender: 'character',
            type: 'transfer',
            content: `[转账] ¥${parsed.transfer.amount.toFixed(2)}`,
            transferAmount: parsed.transfer.amount,
            transferRemark: parsed.transfer.remark,
            transferStatus: 'pending',
            timestamp: msgNow,
          }];
          snippet = `[转账] ¥${parsed.transfer.amount.toFixed(2)}`;
        } else if (parsed.sing) {
          newMsgs = [{
            id: 'msg_auto_sing_' + msgNow,
            characterId: targetChar.id,
            sender: 'character',
            type: 'sing',
            content: parsed.sing.lyrics,
            singTitle: parsed.sing.title,
            singStyle: parsed.sing.style,
            thoughtContent: res.thoughtContent,
            timestamp: msgNow,
          }];
          snippet = `[唱歌] 《${parsed.sing.title}》`;
        } else if (parsed.isVoice && safeCleanText) {
          newMsgs = [{
            id: 'msg_auto_v_' + msgNow,
            characterId: targetChar.id,
            sender: 'character',
            type: 'voice',
            content: safeCleanText,
            voiceSeconds: Math.max(2, Math.min(25, Math.ceil(safeCleanText.length / 4))),
            transcriptVisible: false,
            timestamp: msgNow,
          }];
          snippet = `[语音] ${safeCleanText}`;
        } else if (!safeCleanText && parsed.memeTag) {
          newMsgs = [{
            id: 'msg_auto_meme_' + msgNow,
            characterId: targetChar.id,
            sender: 'character',
            type: 'meme',
            content: `[表情包: ${parsed.memeTag}]`,
            memeTag: parsed.memeTag,
            memeImageUrl: matchedMeme?.imageUrl,
            thoughtContent: res.thoughtContent,
            timestamp: msgNow,
          }];
          snippet = `[表情包] ${parsed.memeTag}`;
        } else if (parsed.imageRequest && !safeCleanText) {
          const genImg = await generateImageFromConfig(parsed.imageRequest.prompt, stateRef.current.apiConfig);
          if (genImg.imageUrl) {
            newMsgs = [{
              id: 'msg_auto_img_' + msgNow,
              characterId: targetChar.id,
              sender: 'character',
              type: 'image',
              content: '[图片]',
              imageUrl: genImg.imageUrl,
              thoughtContent: res.thoughtContent,
              timestamp: msgNow,
            }];
            snippet = '[图片]';
          } else {
            newMsgs = [{
              id: 'msg_auto_' + msgNow,
              characterId: targetChar.id,
              sender: 'character',
              type: 'text',
              content: localPick,
              thoughtContent: res.thoughtContent,
              timestamp: msgNow,
            }];
            snippet = localPick;
          }
        } else {
          const fallbackFinal = safeCleanText || (parsed.hasPoke ? `${targetChar.name} 拍了拍你` : localPick);
          if (parsed.hasPoke && !safeCleanText) {
            newMsgs = [{
              id: 'msg_auto_pk_' + msgNow,
              characterId: targetChar.id,
              sender: 'character',
              type: 'poke',
              content: fallbackFinal,
              memeTag: parsed.memeTag,
              memeImageUrl: matchedMeme?.imageUrl,
              thoughtContent: res.thoughtContent,
              timestamp: msgNow,
            }];
            snippet = fallbackFinal;
          } else {
            const segments = !isNovelMode ? splitReplyIntoBubbles(fallbackFinal) : [fallbackFinal];
            newMsgs = segments.map((seg, idx) => ({
              id: `msg_auto_${msgNow}${idx > 0 ? '_' + idx : ''}`,
              characterId: targetChar.id,
              sender: 'character' as const,
              type: 'text' as const,
              content: seg,
              memeTag: idx === segments.length - 1 ? parsed.memeTag : undefined,
              memeImageUrl: idx === segments.length - 1 ? matchedMeme?.imageUrl : undefined,
              thoughtContent: idx === 0 ? res.thoughtContent : undefined,
              quickOptions: idx === segments.length - 1 ? res.quickOptions : undefined,
              catNotes: idx === segments.length - 1 ? res.catNotes : undefined,
              timestamp: msgNow + idx,
            }));
            snippet = segments[segments.length - 1] || fallbackFinal;
          }

          if (parsed.imageRequest) {
            const genImg = await generateImageFromConfig(parsed.imageRequest.prompt, stateRef.current.apiConfig);
            if (genImg.imageUrl) {
              newMsgs.push({
                id: `msg_auto_img_${msgNow + newMsgs.length}`,
                characterId: targetChar.id,
                sender: 'character',
                type: 'image',
                content: '[图片]',
                imageUrl: genImg.imageUrl,
                timestamp: msgNow + newMsgs.length,
              });
              snippet = '[图片]';
            }
          }
        }

        setState(prev => ({
          ...prev,
          messages: [...prev.messages, ...newMsgs],
          characters: prev.characters.map(c =>
            c.id === targetChar.id
              ? { ...c, hiddenOnHome: false, lastMessage: snippet, lastMessageTime: msgNow }
              : c
          ),
        }));

        const charDisplay = targetChar.name || 'TA';
        const notifTitle = `${charDisplay}给你发来一条消息`;
        let systemNotifShown = false;

        // 1) 若打包的 APK 原生壳注入了系统通知桥接，优先调起本机系统通知栏
        try {
          const w = window as unknown as {
            AndroidBridge?: { showNotification?: (t: string, b: string, id?: string) => void };
            WeimianNative?: { notify?: (t: string, b: string, id?: string) => void };
          };
          if (typeof w.AndroidBridge?.showNotification === 'function') {
            w.AndroidBridge.showNotification(notifTitle, snippet, targetChar.id);
            systemNotifShown = true;
          } else if (typeof w.WeimianNative?.notify === 'function') {
            w.WeimianNative.notify(notifTitle, snippet, targetChar.id);
            systemNotifShown = true;
          }
        } catch {
          // ignore native bridge failure
        }

        // 2) 使用浏览器/WebView 的系统 Notification API（不再重复弹应用内顶栏）
        if (!systemNotifShown) {
          try {
            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              const notifOptions: NotificationOptions = {
                body: snippet,
                tag: `weimian_proactive_${targetChar.id}`,
                icon: targetChar.avatarUrl || '/app-logo.png',
                data: { charId: targetChar.id },
              };
              const showViaSw =
                typeof navigator !== 'undefined' &&
                'serviceWorker' in navigator &&
                Boolean(navigator.serviceWorker.controller);
              if (showViaSw) {
                await navigator.serviceWorker.ready
                  .then(reg => reg.showNotification(notifTitle, notifOptions))
                  .then(() => {
                    systemNotifShown = true;
                  })
                  .catch(() => {
                    const n = new Notification(notifTitle, notifOptions);
                    n.onclick = () => {
                      window.focus();
                      openCharacterChatById(targetChar.id);
                      n.close();
                    };
                    systemNotifShown = true;
                  });
              } else {
                const n = new Notification(notifTitle, notifOptions);
                n.onclick = () => {
                  window.focus();
                  openCharacterChatById(targetChar.id);
                  n.close();
                };
                systemNotifShown = true;
              }
            }
          } catch {
            // ignore notification failure
          }
        }

        if (parsed.moment) {
          void handleCharacterPostMomentFromChat(targetChar, parsed.moment.content, parsed.moment.imagePrompt);
        }
        if (parsed.deleteMoment) {
          handleDeleteCharacterMomentFromChat(targetChar, parsed.deleteMoment);
        }
      } catch {
        // ignore transient proactive failure
      } finally {
        proactiveInFlightRef.current = false;
      }
    };

    const initialTimerId = window.setTimeout(() => {
      void checkAndFireProactive();
    }, 1500);
    const pollTimerId = window.setInterval(() => {
      void checkAndFireProactive();
    }, 10_000);
    const handleWakeUp = () => {
      if (document.visibilityState === 'visible') {
        void checkAndFireProactive();
      }
    };
    const handleWindowFocus = () => {
      void checkAndFireProactive();
    };
    document.addEventListener('visibilitychange', handleWakeUp);
    window.addEventListener('focus', handleWindowFocus);

    return () => {
      cancelled = true;
      window.clearTimeout(initialTimerId);
      window.clearInterval(pollTimerId);
      document.removeEventListener('visibilitychange', handleWakeUp);
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, [state.apiConfig.enableProactiveMessage, state.apiConfig.proactiveIntervalMinutes, visibleCharacters.length]);

  const buildCharReplyMessages = React.useCallback(
    (
      targetChar: CharacterCard,
      rawReply: string,
      prefix = 'msg_r_',
      thoughtContent?: string,
      customMemes?: CustomMemeSticker[]
    ): {
      msgs: Message[];
      snippet: string;
      artifacts: WorkbenchItem[];
      moment?: { content: string; imagePrompt?: string };
      deleteMoment?: string;
      imageRequest?: { prompt: string; caption?: string };
      location?: Message['locationData'];
      route?: Message['routeData'];
      cleanText: string;
      playMusic?: { title: string; artist?: string };
      nextMusic?: { title: string; artist?: string };
    } => {
      const isNovelMode = targetChar.chatDisplayMode === 'novel';
      const {
        cleanText: parsedCleanText,
        isVoice,
        hasPoke,
        memeTag,
        redPacket,
        transfer,
        sing,
        moment,
        deleteMoment,
        imageRequest,
        location,
        route,
        weatherCities,
        translation,
        playMusic,
        nextMusic,
      } = parseCharacterRichActions(rawReply);
      const isNaturalPureChat = !isNovelMode && (targetChar.roleplayStyle || 'natural') === 'natural';
      const cleanText = isNaturalPureChat
        ? stripBracketedDescriptions(parsedCleanText)
        : parsedCleanText;
      const now = Date.now();
      const msgs: Message[] = [];
      let artifacts: WorkbenchItem[] = [];

      if (hasPoke && !isNovelMode) {
        msgs.push({
          id: `${prefix}pk_${now}`,
          characterId: targetChar.id,
          sender: 'character',
          type: 'poke',
          content: `${targetChar.name || 'TA'} 拍了拍你`,
          timestamp: now,
        });
      }

      if (cleanText) {
        if (isVoice && !isNovelMode) {
          const estimatedSec = Math.max(2, Math.min(25, Math.ceil(cleanText.length / 4)));
          msgs.push({
            id: `${prefix}v_${now}`,
            characterId: targetChar.id,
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
          artifacts = extractWorkbenchArtifacts(cleanText, targetChar);
          const segments = !isNovelMode ? splitReplyIntoBubbles(cleanText) : [cleanText];
          const bubbleTranslations = assignBubbleTranslations(segments, translation, targetChar.voiceLanguage);
          segments.forEach((seg, segIdx) => {
            msgs.push({
              id: `${prefix}${now}${segIdx > 0 ? '_' + segIdx : ''}`,
              characterId: targetChar.id,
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
        const matchedCustom = findMemeSticker(memeTag, customMemes);
        msgs.push({
          id: `${prefix}m_${now + msgs.length + 1}`,
          characterId: targetChar.id,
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
          characterId: targetChar.id,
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
          characterId: targetChar.id,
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
          characterId: targetChar.id,
          sender: 'character',
          type: 'sing',
          content: sing.lyrics,
          singTitle: sing.title,
          singStyle: sing.style,
          thoughtContent: msgs.length === 0 ? thoughtContent : undefined,
          timestamp: now + 4,
        });
      }

      if (location && !isNovelMode) {
        msgs.push({
          id: `${prefix}loc_${now + 5}`,
          characterId: targetChar.id,
          sender: 'character',
          type: 'location',
          content: `[定位] ${location.name}${location.address ? ` · ${location.address}` : ''}`,
          locationData: location,
          thoughtContent: msgs.length === 0 ? thoughtContent : undefined,
          timestamp: now + 5,
        });
      }

      if (route && !isNovelMode) {
        msgs.push({
          id: `${prefix}rt_${now + 6}`,
          characterId: targetChar.id,
          sender: 'character',
          type: 'amap_route',
          content: `[行程导航] ${route.title}: ${route.origin} → ${route.destination}`,
          routeData: route,
          thoughtContent: msgs.length === 0 ? thoughtContent : undefined,
          timestamp: now + 6,
        });
      }

      if (weatherCities && weatherCities.length > 0 && !isNovelMode) {
        weatherCities.forEach((cityName, idx) => {
          msgs.push({
            id: `${prefix}wth_${now + 30 + idx}`,
            characterId: targetChar.id,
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
          characterId: targetChar.id,
          sender: 'character',
          type: 'text',
          content: '刚发好一条新朋友圈，快去看看吧~',
          thoughtContent,
          timestamp: now + 5,
        });
      } else if (deleteMoment && msgs.length === 0) {
        msgs.push({
          id: `${prefix}delmom_${now + 5}`,
          characterId: targetChar.id,
          sender: 'character',
          type: 'text',
          content: '刚把那条朋友圈删掉啦。',
          thoughtContent,
          timestamp: now + 5,
        });
      } else if (imageRequest && msgs.length === 0) {
        msgs.push({
          id: `${prefix}imgprep_${now + 5}`,
          characterId: targetChar.id,
          sender: 'character',
          type: 'text',
          content: imageRequest.caption ? `给你看看「${imageRequest.caption}」~` : '拍好啦，给你看看~',
          thoughtContent,
          timestamp: now + 5,
        });
      } else if (msgs.length === 0) {
        msgs.push({
          id: `${prefix}${now}`,
          characterId: targetChar.id,
          sender: 'character',
          type: 'text',
          content: '嗯哼。',
          thoughtContent,
          timestamp: now,
        });
      }

      const snippet = sing
        ? `[唱歌] 《${sing.title}》`
        : weatherCities && weatherCities.length > 0 && !isNovelMode
          ? `[天气] ${weatherCities[0]}`
          : route
            ? `[行程导航] ${route.title}`
            : location
              ? `[位置] ${location.name}`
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
                          : cleanText || (hasPoke ? `${targetChar.name || 'TA'} 拍了拍你` : '嗯哼。');

      return { msgs, snippet, artifacts, moment, deleteMoment, imageRequest, location, route, cleanText, playMusic, nextMusic };
    },
    []
  );

  // 并发安全的 1v1 角色回复调度器（严格按 targetChar.id 绑定异步响应，等 A 回复时切换给 B 聊天互不干扰）
  const handleRequestCharacterReply = async (
    targetChar: CharacterCard,
    promptText: string,
    options?: {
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
  ): Promise<{
    cleanText: string;
    rawText: string;
    imageRequest?: { prompt: string; caption?: string };
    pendingMomentImage?: { postId: string; content: string; imagePrompt?: string };
    momentPosted: boolean;
    deleteMomentDone: boolean;
  } | null> => {
    const targetId = targetChar.id;
    if (!targetId) return null;

    setPendingReplyCounts(prev => ({ ...prev, [targetId]: (prev[targetId] || 0) + 1 }));
    setApiFallbackNoticeByCharId(prev => ({ ...prev, [targetId]: null }));

    const rawSnapshot = options?.stateSnapshot || stateRef.current;
    const activeCurTrack = currentTrackRef.current;
    const baseSnapshot: AppState = activeCurTrack
      ? {
          ...rawSnapshot,
          activeMusicSession: {
            currentTrack: activeCurTrack,
            nextTrack: resolveNextQueuedTrack(
              activeCurTrack,
              rawSnapshot.musicPlaylist || [],
              hotChartTracksRef.current
            ),
            isPlaying: isMusicPlayingRef.current,
          },
        }
      : rawSnapshot;
    const chatMode = options?.chatMode || (targetChar.chatDisplayMode === 'novel' ? 'novel' : 'wechat');
    const includeThoughtChain = options?.includeThoughtChain ?? Boolean(targetChar.showThoughtChain);

    try {
      const replyData = await sendChatMessage(baseSnapshot, promptText, {
        overrideChar: targetChar,
        appendExtraUserPrompt: options?.appendExtraUserPrompt,
        localFallbackText: options?.localFallbackText,
        imageUrl: options?.imageUrl,
        referencedWorkbenchIds: options?.referencedWorkbenchIds,
        chatMode,
        includeThoughtChain,
      });

      const finalRaw =
        options?.forceVoicePrefix && !/^\[VOICE\]/i.test(replyData.text.trim())
          ? `[VOICE] ${replyData.text.trim()}`
          : replyData.text;

      if (baseSnapshot.apiConfig.mode !== 'api') {
        await new Promise(resolve => window.setTimeout(resolve, 680));
      }

      const { msgs, snippet, artifacts, moment, deleteMoment, imageRequest, location, route, cleanText, playMusic, nextMusic } = buildCharReplyMessages(
        targetChar,
        finalRaw,
        options?.prefix || 'msg_r_',
        replyData.thoughtContent,
        stateRef.current.customMemes
      );

      if (playMusic) {
        void handleAiMusicAction('play', playMusic, targetChar.name || 'TA', { characterId: targetId });
      }
      if (nextMusic) {
        void handleAiMusicAction('next', nextMusic, targetChar.name || 'TA', { characterId: targetId });
      }

      sounds.playReceive();

      setState(prev => ({
        ...prev,
        messages: [...prev.messages, ...msgs],
        workbenchItems: artifacts.length > 0 ? [...artifacts, ...(prev.workbenchItems || [])] : prev.workbenchItems,
        characters: prev.characters.map(c =>
          c.id === targetId
            ? { ...c, hiddenOnHome: false, lastMessage: snippet, lastMessageTime: Date.now() }
            : c
        ),
      }));

      // 异步补全天气数据与地理坐标/路程信息
      msgs.forEach(m => {
        if (m.type === 'weather' && m.weatherData) {
          void queryWeather(m.weatherData.city, stateRef.current.apiConfig.amapKey).then(wRes => {
            if (!wRes.ok || !wRes.weather) return;
            const w = wRes.weather;
            setState(prev => ({
              ...prev,
              messages: prev.messages.map(msgItem =>
                msgItem.id === m.id
                  ? {
                      ...msgItem,
                      content: `[实时天气] ${w.city} ${w.condition} ${w.tempC}°C`,
                      weatherData: w,
                    }
                  : msgItem
              ),
            }));
          });
        }
      });

      const amapKey = stateRef.current.apiConfig.amapKey?.trim() || '';
      const lastLoc = stateRef.current.lastUserLocation;
      const refOrigin = lastLoc
        ? { lng: lastLoc.lng, lat: lastLoc.lat, city: lastLoc.city }
        : undefined;
      if (location) {
        const locMsgId = msgs.find(m => m.type === 'location')?.id;
        if (locMsgId) {
          void geocodeAmapPlace(
            amapKey,
            location.address ? `${location.address} ${location.name}` : location.name,
            location.city || refOrigin?.city,
            refOrigin
          ).then(geo => {
            if (!geo) return;
            setState(prev => ({
              ...prev,
              messages: prev.messages.map(m =>
                m.id === locMsgId && m.locationData
                  ? {
                      ...m,
                      locationData: {
                        ...m.locationData,
                        lng: geo.lng ?? m.locationData.lng,
                        lat: geo.lat ?? m.locationData.lat,
                        address: m.locationData.address || geo.formattedAddress,
                        city: m.locationData.city || geo.city,
                      },
                    }
                  : m
              ),
            }));
          });
        }
      }
      if (route) {
        const rtMsgId = msgs.find(m => m.type === 'amap_route')?.id;
        if (rtMsgId) {
          void resolveDestinationCandidates(amapKey, route.destination, refOrigin).then(candRes => {
            if (candRes.needsConfirmation && candRes.candidates.length > 0) {
              setState(prev => ({
                ...prev,
                messages: prev.messages.map(m =>
                  m.id === rtMsgId && m.routeData
                    ? {
                        ...m,
                        routeData: {
                          ...m.routeData,
                          userOriginCoord:
                            refOrigin?.lng !== undefined && refOrigin?.lat !== undefined
                              ? `${refOrigin.lng},${refOrigin.lat}`
                              : m.routeData.userOriginCoord,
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
                    : m
                ),
              }));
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
              route.origin,
              single?.name || route.destination,
              route.mode || 'driving',
              refOrigin,
              confirmedCoord
            ).then(rtInfo => {
              if (!rtInfo) return;
              setState(prev => ({
                ...prev,
                messages: prev.messages.map(m =>
                  m.id === rtMsgId && m.routeData
                    ? {
                        ...m,
                        routeData: {
                          ...m.routeData,
                          destination: single?.name || m.routeData.destination,
                          userOriginCoord:
                            refOrigin?.lng !== undefined && refOrigin?.lat !== undefined
                              ? `${refOrigin.lng},${refOrigin.lat}`
                              : m.routeData.userOriginCoord,
                          originCoord: rtInfo.originCoord ?? m.routeData.originCoord,
                          destCoord: rtInfo.destCoord ?? m.routeData.destCoord,
                          distanceMeters: rtInfo.distanceMeters ?? m.routeData.distanceMeters,
                          durationSeconds: rtInfo.durationSeconds ?? m.routeData.durationSeconds,
                          distanceText: rtInfo.distanceText ?? m.routeData.distanceText,
                          durationText: rtInfo.durationText ?? m.routeData.durationText,
                          steps: rtInfo.steps ?? m.routeData.steps,
                          pendingConfirmation: false,
                        },
                      }
                    : m
                ),
              }));
            });
          });
        }
      }

      // 上下文溢出自动总结存入长期记忆
      if (stateRef.current.apiConfig.enableAutoSummarize !== false && !autoSummaryInFlightRef.current.has(targetId)) {
        autoSummaryInFlightRef.current.add(targetId);
        void autoSummarizeConversationMemory(stateRef.current, targetId)
          .then(sumRes => {
            if (!sumRes) return;
            setState(prev => ({
              ...prev,
              memories: [sumRes.memory, ...prev.memories],
              characters: prev.characters.map(c =>
                c.id === targetId
                  ? {
                      ...c,
                      autoSummaryLastMsgTs: sumRes.newLastMsgTs,
                      autoSummaryChunkCount: sumRes.newSummarizedCount,
                    }
                  : c
              ),
            }));
          })
          .finally(() => {
            autoSummaryInFlightRef.current.delete(targetId);
          });
      }

      let autoMomentFallback:
        | { text: string; imagePrompt?: string }
        | null = null;
      if (options?.userRequestedMoment && !moment && !deleteMoment) {
        try {
          const gen = await generateMomentPostContent(baseSnapshot, targetChar, { skipImage: true });
          if (gen?.text?.trim()) {
            autoMomentFallback = {
              text: gen.text.trim(),
              imagePrompt: gen.imagePrompt,
            };
          }
        } catch {
          // 独立朋友圈生成失败时不阻断聊天回复
        }
      }

      const effectiveMoment = moment
        ? { content: moment.content, imagePrompt: moment.imagePrompt }
        : autoMomentFallback
          ? { content: autoMomentFallback.text, imagePrompt: autoMomentFallback.imagePrompt }
          : null;

      let pendingMomentImage: { postId: string; content: string; imagePrompt?: string } | undefined;
      if (effectiveMoment) {
        const shouldDeferConfirm = Boolean(options?.userRequestedMoment);
        const createdPostId = await handleCharacterPostMomentFromChat(
          targetChar,
          effectiveMoment.content,
          effectiveMoment.imagePrompt,
          { deferImageConfirm: shouldDeferConfirm }
        );
        if (shouldDeferConfirm && createdPostId) {
          pendingMomentImage = {
            postId: createdPostId,
            content: effectiveMoment.content,
            imagePrompt: effectiveMoment.imagePrompt,
          };
        }
      }

      if (deleteMoment) {
        handleDeleteCharacterMomentFromChat(targetChar, deleteMoment);
      }

      if (replyData.source === 'local_fallback' && replyData.errorMessage) {
        setApiFallbackNoticeByCharId(prev => ({
          ...prev,
          [targetId]: `已回退本地对话 (${replyData.errorMessage})`,
        }));
      }

      return {
        cleanText,
        rawText: finalRaw,
        imageRequest,
        pendingMomentImage,
        momentPosted: Boolean(effectiveMoment),
        deleteMomentDone: Boolean(deleteMoment),
      };
    } catch {
      return null;
    } finally {
      setPendingReplyCounts(prev => {
        const cur = prev[targetId] || 0;
        if (cur <= 1) {
          const next = { ...prev };
          delete next[targetId];
          return next;
        }
        return { ...prev, [targetId]: cur - 1 };
      });
    }
  };

  const handleUpdateMessages = (updater: Message[] | ((prev: Message[]) => Message[])) => {
    setState(prev => ({
      ...prev,
      messages: typeof updater === 'function' ? updater(prev.messages) : updater,
    }));
  };

  const handleUpdateMoments = (updater: MomentPost[] | ((prev: MomentPost[]) => MomentPost[])) => {
    setState(prev => ({
      ...prev,
      moments: typeof updater === 'function' ? updater(prev.moments) : updater,
    }));
  };

  const handleUpdateCharacterSnippet = (lastMsg: string, charId?: string) => {
    setState(prev => {
      const targetId = charId || prev.activeCharacterId;
      return {
        ...prev,
        characters: prev.characters.map(c =>
          c.id === targetId
            ? { ...c, hiddenOnHome: false, lastMessage: lastMsg, lastMessageTime: Date.now() }
            : c
        ),
      };
    });
  };

  const handleAddMemoryForChar = (
    charId: string,
    content: string,
    category: MemoryEntry['category'] = '约定'
  ) => {
    const now = Date.now();
    const newMem: MemoryEntry = {
      id: 'mem_' + now,
      characterId: charId,
      content,
      category,
      importance: 'high',
      createdAt: now,
      lastReviewedAt: now,
      reviewCount: 0,
      stabilityHours: 168,
    };
    setState(prev => ({
      ...prev,
      memories: [newMem, ...prev.memories],
    }));
  };

  const handleAddMemory = (content: string, category: MemoryEntry['category'] = '约定') => {
    handleAddMemoryForChar(activeChar.id, content, category);
  };

  const handleReinforceMemories = (ids: string[]) => {
    if (!ids.length) return;
    const idSet = new Set(ids);
    setState(prev => ({
      ...prev,
      memories: prev.memories.map(m => (idSet.has(m.id) ? reinforceMemoryEntry(m) : m)),
    }));
  };

  const handleSaveWorkbenchItems = (items: WorkbenchItem[]) => {
    if (!items.length) return;
    setState(prev => ({
      ...prev,
      workbenchItems: [...items, ...(prev.workbenchItems || [])],
    }));
  };

  const handleAddCustomMeme = (keyword: string, imageUrl: string) => {
    const cleanKw = keyword.trim() || '自定义表情包';
    setState(prev => ({
      ...prev,
      customMemes: [
        {
          id: 'cmeme_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
          keyword: cleanKw,
          imageUrl,
          createdAt: Date.now(),
        },
        ...(prev.customMemes || []),
      ],
    }));
  };

  const handleDeleteCustomMeme = (id: string) => {
    setState(prev => ({
      ...prev,
      customMemes: (prev.customMemes || []).filter(m => m.id !== id),
    }));
  };

  const handleImportWorldBookEntries = (entries: WorldBookEntry[], charId: string) => {
    if (!entries.length) return;
    setState(prev => {
      const existing = prev.worldBook || [];
      const existingTitlesForChar = new Set(
        existing.filter(w => w.characterId === charId).map(w => (w.title || '').trim().toLowerCase())
      );
      const existingContentsForChar = new Set(
        existing
          .filter(w => w.characterId === charId)
          .map(w => (w.content || '').trim().replace(/\s+/g, ' '))
          .filter(Boolean)
      );
      const existingIds = new Set(existing.map(w => w.id));
      const toAdd: WorldBookEntry[] = [];
      for (const e of entries) {
        const tKey = (e.title || '').trim().toLowerCase();
        const cKey = (e.content || '').trim().replace(/\s+/g, ' ');
        if (existingIds.has(e.id)) continue;
        if (tKey && existingTitlesForChar.has(tKey) && (!cKey || existingContentsForChar.has(cKey))) continue;
        if (cKey && cKey.length >= 12 && existingContentsForChar.has(cKey)) continue;
        existingIds.add(e.id);
        if (tKey) existingTitlesForChar.add(tKey);
        if (cKey) existingContentsForChar.add(cKey);
        toAdd.push({ ...e, characterId: charId });
      }
      if (toAdd.length === 0) return prev;
      return {
        ...prev,
        worldBook: [...existing, ...toAdd],
      };
    });
  };

  const handleTruncateMessagesAfter = (msgId: string) => {
    setState(prev => {
      const idx = prev.messages.findIndex(m => m.id === msgId);
      if (idx === -1) return prev;
      const target = prev.messages[idx];
      if (target.groupId) {
        const nextMsgs = prev.messages.filter((m, i) => m.groupId !== target.groupId || i <= idx);
        return {
          ...prev,
          messages: nextMsgs,
          groups: (prev.groups || []).map(g =>
            g.id === target.groupId ? { ...g, lastMessage: target.content, lastMessageTime: target.timestamp } : g
          ),
        };
      }
      const targetCharId = target.characterId || prev.activeCharacterId;
      const belongsToChar = (m: Message) => !m.groupId && m.characterId === targetCharId;
      const nextMsgs = prev.messages.filter((m, i) => !belongsToChar(m) || i <= idx);
      return {
        ...prev,
        messages: nextMsgs,
        characters: prev.characters.map(c =>
          c.id === targetCharId ? { ...c, lastMessage: target.content, lastMessageTime: target.timestamp } : c
        ),
      };
    });
  };

  const handleSwipeMessage = async (msgId: string, dir: -1 | 1) => {
    const latest = stateRef.current;
    const msgIdx = latest.messages.findIndex(m => m.id === msgId);
    if (msgIdx === -1) return;
    const targetMsg = latest.messages[msgIdx];
    if (targetMsg.groupId || targetMsg.sender !== 'character') return;
    const targetCharId = targetMsg.characterId || latest.activeCharacterId;
    const char = latest.characters.find(c => c.id === targetCharId);
    if (!char) return;

    const existingSwipes =
      targetMsg.swipes && targetMsg.swipes.length > 0 ? targetMsg.swipes : [targetMsg.content];
    const existingThoughts =
      targetMsg.swipeThoughts && targetMsg.swipeThoughts.length === existingSwipes.length
        ? targetMsg.swipeThoughts
        : existingSwipes.map((_, i) => (i === 0 ? targetMsg.thoughtContent || '' : ''));
    const curIdx = Math.min(existingSwipes.length - 1, Math.max(0, targetMsg.activeSwipeIndex ?? 0));

    const belongsToChar = (m: Message) => !m.groupId && m.characterId === targetCharId;
    const charMsgs = latest.messages.filter(belongsToChar);
    const isLastCharMsg = charMsgs[charMsgs.length - 1]?.id === msgId;

    if (dir === -1) {
      if (curIdx <= 0) return;
      const nextIdx = curIdx - 1;
      const nextText = existingSwipes[nextIdx];
      const nextThought = existingThoughts[nextIdx] || undefined;
      setState(prev => ({
        ...prev,
        messages: prev.messages.map(m =>
          m.id === msgId
            ? {
                ...m,
                swipes: existingSwipes,
                swipeThoughts: existingThoughts,
                activeSwipeIndex: nextIdx,
                content: nextText,
                thoughtContent: nextThought,
              }
            : m
        ),
        characters: isLastCharMsg
          ? prev.characters.map(c => (c.id === targetCharId ? { ...c, lastMessage: nextText } : c))
          : prev.characters,
      }));
      return;
    }

    if (curIdx < existingSwipes.length - 1) {
      const nextIdx = curIdx + 1;
      const nextText = existingSwipes[nextIdx];
      const nextThought = existingThoughts[nextIdx] || undefined;
      setState(prev => ({
        ...prev,
        messages: prev.messages.map(m =>
          m.id === msgId
            ? {
                ...m,
                swipes: existingSwipes,
                swipeThoughts: existingThoughts,
                activeSwipeIndex: nextIdx,
                content: nextText,
                thoughtContent: nextThought,
              }
            : m
        ),
        characters: isLastCharMsg
          ? prev.characters.map(c => (c.id === targetCharId ? { ...c, lastMessage: nextText } : c))
          : prev.characters,
      }));
      return;
    }

    const historyBefore = latest.messages.slice(0, msgIdx);
    const prevUserMsg = [...historyBefore].reverse().find(m => belongsToChar(m) && m.sender === 'user');
    const promptText =
      prevUserMsg?.content || `请换一个不同的角度和语气继续回应，保持「${char.name}」的性格设定。`;

    const res = await sendChatMessage(
      { ...latest, messages: historyBefore },
      promptText,
      {
        overrideChar: char,
        chatMode: char.chatDisplayMode === 'novel' ? 'novel' : 'wechat',
        includeThoughtChain: Boolean(char.showThoughtChain),
      }
    );
    sounds.playReceive();

    const parsed = parseCharacterRichActions(res.text);
    const rawCandidate =
      parsed.sing?.lyrics ||
      parsed.cleanText ||
      (parsed.moment ? '刚发好一条新朋友圈，快去看看吧~' : '嗯哼。');
    const nextCandidate =
      (char.roleplayStyle || 'natural') === 'natural' && char.chatDisplayMode !== 'novel'
        ? stripBracketedDescriptions(rawCandidate) || rawCandidate
        : rawCandidate;
    if (!nextCandidate) return;

    setState(prev => {
      const liveMsg = prev.messages.find(m => m.id === msgId);
      if (!liveMsg) return prev;
      const curSwipes = liveMsg.swipes && liveMsg.swipes.length > 0 ? liveMsg.swipes : [liveMsg.content];
      const curThoughts =
        liveMsg.swipeThoughts && liveMsg.swipeThoughts.length === curSwipes.length
          ? liveMsg.swipeThoughts
          : curSwipes.map((_, i) => (i === 0 ? liveMsg.thoughtContent || '' : ''));
      const nextSwipes = [...curSwipes, nextCandidate];
      const nextThoughts = [...curThoughts, res.thoughtContent || ''];
      const nextIdx = nextSwipes.length - 1;
      return {
        ...prev,
        messages: prev.messages.map(m =>
          m.id === msgId
            ? {
                ...m,
                swipes: nextSwipes,
                swipeThoughts: nextThoughts,
                activeSwipeIndex: nextIdx,
                content: nextCandidate,
                thoughtContent: res.thoughtContent || undefined,
              }
            : m
        ),
        characters: isLastCharMsg
          ? prev.characters.map(c =>
              c.id === targetCharId ? { ...c, lastMessage: nextCandidate, lastMessageTime: Date.now() } : c
            )
          : prev.characters,
      };
    });
  };

  const parseLrc = (rawLrc: string): { timeSec: number; text: string }[] => {
    const out: { timeSec: number; text: string }[] = [];
    for (const line of rawLrc.split('\n')) {
      const m = line.match(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\](.*)/);
      if (!m) continue;
      const min = parseInt(m[1], 10);
      const sec = parseInt(m[2], 10);
      const text = m[4].trim();
      if (text) {
        out.push({ timeSec: min * 60 + sec, text });
      }
    }
    return out.sort((a, b) => a.timeSec - b.timeSec);
  };

  const handlePlayTrack = async (
    track: MusicTrack,
    announceInChat = false,
    options?: { autoAdvance?: boolean; switchSource?: 'auto' | 'manual' }
  ) => {
    const switchSource = options?.switchSource || (options?.autoAdvance ? 'auto' : undefined);
    if (!switchSource && currentTrackRef.current?.id === track.id && audioRef.current) {
      if (audioRef.current.paused) {
        audioRef.current.play().then(() => setIsMusicPlaying(true)).catch(() => setIsMusicPlaying(false));
      } else {
        audioRef.current.pause();
        setIsMusicPlaying(false);
      }
      return;
    }

    setCurrentTrack(track);
    setLyricLines([]);
    setCurrentLyricLine('');

    if (audioRef.current) {
      let resolvedUrl = track.streamUrl;
      const kAuth = stateRef.current.kugouAuth;
      if (
        track.source === 'kugou' &&
        resolvedUrl.startsWith('/api/music/stream') &&
        kAuth?.token &&
        kAuth?.userid
      ) {
        const sep = resolvedUrl.includes('?') ? '&' : '?';
        resolvedUrl += `${sep}token=${encodeURIComponent(kAuth.token)}&userid=${encodeURIComponent(kAuth.userid)}`;
        if (kAuth.dfid) {
          resolvedUrl += `&dfid=${encodeURIComponent(kAuth.dfid)}`;
        }
      }
      audioRef.current.src = resolvedUrl;
      audioRef.current.play().then(() => setIsMusicPlaying(true)).catch(() => setIsMusicPlaying(false));
    }

    if (track.lyricUrl) {
      fetch(track.lyricUrl)
        .then(r => r.json())
        .then(data => {
          if (data?.lrc) {
            setLyricLines(parseLrc(String(data.lrc)));
          }
        })
        .catch(() => {
          // ignore lyric fetch failure
        });
    }

    if (announceInChat || switchSource) {
      const msgContent =
        switchSource === 'auto'
          ? `🎵 歌曲已自动切换为《${track.title}》- ${track.artist}`
          : switchSource === 'manual'
            ? `🎵 你切换了歌曲《${track.title}》- ${track.artist}`
            : activeChatView === 'group' && activeGroup
              ? `🎵 你在群里分享了一起听《${track.title}》- ${track.artist}`
              : `🎵 你邀请 ${activeChar.name || 'TA'} 一起听《${track.title}》- ${track.artist}`;
      if (activeChatView === 'group' && activeGroup) {
        const sysMsg: Message = {
          id: `sys_gmusic_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          groupId: activeGroup.id,
          sender: 'system',
          type: 'text',
          content: msgContent,
          timestamp: Date.now(),
        };
        setState(prev => ({
          ...prev,
          messages: [...prev.messages, sysMsg],
        }));
      } else {
        const targetChar = activeChar;
        const sysMsg: Message = {
          id: `sys_music_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          characterId: targetChar.id,
          sender: 'system',
          type: 'text',
          content: msgContent,
          timestamp: Date.now(),
        };
        setState(prev => ({
          ...prev,
          messages: [...prev.messages, sysMsg],
        }));
      }
    }
  };

  const handleAiMusicAction = async (
    action: 'play' | 'next',
    query: { title: string; artist?: string },
    actorName: string,
    target?: { characterId?: string; groupId?: string }
  ) => {
    const keyword = [query.title, query.artist].filter(Boolean).join(' ').trim();
    if (!keyword) return;
    try {
      const searchOnce = async (platform: 'netease' | 'all') => {
        const res = await fetch(`/api/music/search?q=${encodeURIComponent(keyword)}&platform=${platform}`);
        if (!res.ok) return [] as MusicTrack[];
        const data = (await res.json().catch(() => ({}))) as { tracks?: MusicTrack[] };
        return Array.isArray(data.tracks) ? data.tracks : [];
      };
      let tracks = await searchOnce('netease');
      if (tracks.length === 0) {
        tracks = await searchOnce('all');
      }
      if (tracks.length === 0) return;

      const normTitle = query.title.trim().toLowerCase();
      const matched =
        tracks.find(t => t.title.toLowerCase().includes(normTitle)) ||
        tracks[0];

      const pushSysMsg = (content: string) => {
        const sysMsg: Message = {
          id: `sys_aimusic_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          characterId: target?.groupId ? undefined : target?.characterId || activeChar.id,
          groupId: target?.groupId,
          sender: 'system',
          type: 'text',
          content,
          timestamp: Date.now(),
        };
        setState(prev => ({
          ...prev,
          messages: [...prev.messages, sysMsg],
        }));
      };

      if (action === 'play') {
        setState(prev => {
          const list = prev.musicPlaylist || [];
          const exists = list.some(t => t.id === matched.id);
          return exists
            ? prev
            : { ...prev, musicPlaylist: [matched, ...list] };
        });
        await handlePlayTrack(matched, false);
        pushSysMsg(`🎵 ${actorName} 点播了《${matched.title}》- ${matched.artist}`);
      } else {
        // 替换当前播放歌曲的下一首（若当前不在歌单中，则插到歌单最前面，并把当前歌放到它前面以便连播）
        setState(prev => {
          const cur = currentTrackRef.current;
          const base = (prev.musicPlaylist || []).filter(t => t.id !== matched.id);
          let nextPlaylist: MusicTrack[];
          if (cur) {
            const curIdx = base.findIndex(t => t.id === cur.id);
            if (curIdx !== -1) {
              const copy = [...base];
              if (copy.length > curIdx + 1) {
                copy[curIdx + 1] = matched;
              } else {
                copy.push(matched);
              }
              nextPlaylist = copy;
            } else {
              nextPlaylist = [cur, matched, ...base];
            }
          } else {
            nextPlaylist = base.length > 0 ? [matched, ...base.slice(1)] : [matched];
          }
          return {
            ...prev,
            musicPlaylist: nextPlaylist,
          };
        });
        pushSysMsg(`🎵 ${actorName} 将下一首替换为《${matched.title}》- ${matched.artist}`);
      }
    } catch {
      // ignore music lookup error
    }
  };

  const handleToggleMusicPlay = () => {
    if (!audioRef.current || !currentTrack) return;
    if (audioRef.current.paused) {
      audioRef.current.play().then(() => setIsMusicPlaying(true)).catch(() => setIsMusicPlaying(false));
    } else {
      audioRef.current.pause();
      setIsMusicPlaying(false);
    }
  };

  const ensureHotChartTracks = async (): Promise<MusicTrack[]> => {
    if (hotChartTracksRef.current.length > 0) {
      return hotChartTracksRef.current;
    }
    if (!hotChartPromiseRef.current) {
      hotChartPromiseRef.current = fetch('/api/music/hot?platform=netease')
        .then(r => r.json())
        .then(data => {
          const tracks = Array.isArray(data?.tracks) ? (data.tracks as MusicTrack[]) : [];
          if (tracks.length > 0) hotChartTracksRef.current = tracks;
          return tracks;
        })
        .catch(() => [])
        .finally(() => {
          hotChartPromiseRef.current = null;
        });
    }
    return hotChartPromiseRef.current;
  };

  const handleStepMusic = (dir: -1 | 1, autoAdvance = false) => {
    const playlist = stateRef.current.musicPlaylist || [];
    const cur = currentTrackRef.current;
    const inPlaylistIdx = cur ? playlist.findIndex(t => t.id === cur.id) : -1;
    const switchSource: 'auto' | 'manual' = autoAdvance ? 'auto' : 'manual';

    // 当前曲目在歌单中时，按歌单轮播
    if (inPlaylistIdx !== -1 && playlist.length > 0) {
      const nextIdx = (inPlaylistIdx + dir + playlist.length) % playlist.length;
      void handlePlayTrack(playlist[nextIdx], false, { autoAdvance, switchSource });
      return;
    }

    // 播放的不是歌单曲目时，自动轮播热歌榜的下一首/上一首
    const stepFromHotList = (hotList: MusicTrack[]) => {
      if (hotList.length === 0) return;
      const hotIdx = cur ? hotList.findIndex(t => t.id === cur.id) : -1;
      const nextIdx = hotIdx === -1 ? 0 : (hotIdx + dir + hotList.length) % hotList.length;
      void handlePlayTrack(hotList[nextIdx], false, { autoAdvance, switchSource });
    };

    if (hotChartTracksRef.current.length > 0) {
      stepFromHotList(hotChartTracksRef.current);
      return;
    }

    void ensureHotChartTracks().then(stepFromHotList);
  };

  const handleCloseMusicPlayer = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
    }
    setIsMusicPlaying(false);
    setCurrentTrack(null);
    setLyricLines([]);
    setCurrentLyricLine('');
  };

  const handleUpdateCharacterInline = (updatedChar: CharacterCard) => {
    setState(prev => ({
      ...prev,
      characters: prev.characters.map(c => (c.id === updatedChar.id ? updatedChar : c)),
      character: prev.character?.id === updatedChar.id ? updatedChar : prev.character,
    }));
  };

  const handleSaveCharacter = (char: CharacterCard) => {
    const isCreating = !stateRef.current.characters.some(c => c.id === char.id);
    setState(prev => {
      const exists = prev.characters.some(c => c.id === char.id);
      const updatedChars = exists
        ? prev.characters.map(c => (c.id === char.id ? char : c))
        : [char, ...prev.characters];
      return {
        ...prev,
        characters: updatedChars,
        activeCharacterId: char.id,
        character: char,
      };
    });
    setWechatTab('chat');
    setActiveChatView('chat');
    if (isCreating) {
      setActiveSettingsTab(null);
      setCharacterToEdit(null);
    }
  };

  const handleUpdateApiConfig = (nextCfgOrPartial: ApiConfig | Partial<ApiConfig>) => {
    const prevWasOn = Boolean(stateRef.current.apiConfig.enableTestAssistant);
    const prevProactiveOn = Boolean(stateRef.current.apiConfig.enableProactiveMessage);
    const mergedCfg: ApiConfig = { ...stateRef.current.apiConfig, ...nextCfgOrPartial };
    const nextIsOn = Boolean(mergedCfg.enableTestAssistant);
    const nextProactiveOn = Boolean(mergedCfg.enableProactiveMessage);

    if (!prevProactiveOn && nextProactiveOn) {
      try {
        if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
          void Notification.requestPermission().catch(() => {});
        }
      } catch {
        // ignore notification permission error
      }
    }

    setState(prev => {
      let nextChars = prev.characters || [];
      let nextActiveId = prev.activeCharacterId;

      if (nextIsOn && !nextChars.some(c => c.id === TEST_ASSISTANT_ID)) {
        nextChars = [testAssistantCharacter, ...nextChars];
      }

      if (nextIsOn && !nextActiveId) {
        nextActiveId = TEST_ASSISTANT_ID;
      } else if (!nextIsOn && nextActiveId === TEST_ASSISTANT_ID) {
        const firstVisible = nextChars.find(c => c.id !== TEST_ASSISTANT_ID);
        nextActiveId = firstVisible?.id || '';
      }

      return {
        ...prev,
        apiConfig: { ...prev.apiConfig, ...nextCfgOrPartial },
        characters: nextChars,
        activeCharacterId: nextActiveId,
        character: nextChars.find(c => c.id === nextActiveId),
      };
    });

    if (prevWasOn && !nextIsOn && stateRef.current.activeCharacterId === TEST_ASSISTANT_ID) {
      setActiveChatView('list');
    }
  };

  // 仅从“未眠”首页隐藏该角色，保留角色本体、全部历史聊天记录与记忆；通讯录仍可进入并恢复显示
  const handleHideCharacter = (charId: string) => {
    setState(prev => ({
      ...prev,
      characters: prev.characters.map(c =>
        c.id === charId ? { ...c, hiddenOnHome: true } : c
      ),
    }));
    if (stateRef.current.activeCharacterId === charId && activeChatView === 'chat') {
      setActiveChatView('list');
    }
  };

  // 仅从“未眠”首页隐藏该群聊，保留群本体与聊天记录；通讯录仍可进入并自动恢复显示
  const handleHideGroup = (groupId: string) => {
    setState(prev => ({
      ...prev,
      groups: (prev.groups || []).map(g =>
        g.id === groupId ? { ...g, hiddenOnHome: true } : g
      ),
    }));
    if (stateRef.current.activeGroupId === groupId && activeChatView === 'group') {
      setActiveChatView('list');
    }
  };

  const handleDepositLingqiantong = (amount: number, productId?: string, annualYieldPct?: number) => {
    const cleanAmt = Math.round(amount * 100) / 100;
    if (cleanAmt <= 0) return;
    const now = Date.now();
    setState(prev => {
      if (prev.walletBalance < cleanAmt) return prev;
      const baseLqt = prev.lingqiantong || createDefaultLingqiantongState(now);
      const lqtTx: LingqiantongTransaction = {
        id: 'lqt_in_' + now,
        title: '零钱转入',
        amount: cleanAmt,
        timestamp: now,
        type: 'deposit',
      };
      const walletTx: WalletTransaction = {
        id: 'tx_lqt_in_' + now,
        title: '转入零钱通',
        amount: cleanAmt,
        timestamp: now,
        type: 'lingqiantong_in',
        paymentSource: 'wallet',
        paidFromWallet: cleanAmt,
        paidFromLqt: 0,
      };
      return {
        ...prev,
        walletBalance: Math.round((prev.walletBalance - cleanAmt) * 100) / 100,
        walletTransactions: [walletTx, ...prev.walletTransactions],
        lingqiantong: {
          ...baseLqt,
          balance: Math.round((baseLqt.balance + cleanAmt) * 100) / 100,
          selectedProductId: productId || baseLqt.selectedProductId,
          annualYieldPct: typeof annualYieldPct === 'number' ? annualYieldPct : baseLqt.annualYieldPct,
          transactions: [lqtTx, ...(baseLqt.transactions || [])].slice(0, 200),
        },
      };
    });
  };

  const handleWithdrawLingqiantong = (amount: number) => {
    const cleanAmt = Math.round(amount * 100) / 100;
    if (cleanAmt <= 0) return;
    const now = Date.now();
    setState(prev => {
      const baseLqt = prev.lingqiantong || createDefaultLingqiantongState(now);
      const actualAmt = Math.min(cleanAmt, baseLqt.balance);
      if (actualAmt <= 0) return prev;
      const lqtTx: LingqiantongTransaction = {
        id: 'lqt_out_' + now,
        title: '转出到零钱',
        amount: -actualAmt,
        timestamp: now,
        type: 'withdraw',
      };
      const walletTx: WalletTransaction = {
        id: 'tx_lqt_out_' + now,
        title: '转出到零钱',
        amount: actualAmt,
        timestamp: now,
        type: 'lingqiantong_out',
        paymentSource: 'lingqiantong',
        paidFromWallet: actualAmt,
        paidFromLqt: actualAmt,
      };
      return {
        ...prev,
        walletBalance: Math.round((prev.walletBalance + actualAmt) * 100) / 100,
        walletTransactions: [walletTx, ...prev.walletTransactions],
        lingqiantong: {
          ...baseLqt,
          balance: Math.round((baseLqt.balance - actualAmt) * 100) / 100,
          transactions: [lqtTx, ...(baseLqt.transactions || [])].slice(0, 200),
        },
      };
    });
  };

  const handleUpdateLingqiantongConfig = (
    patch: Partial<Pick<LingqiantongState, 'annualYieldPct' | 'selectedProductId'>>
  ) => {
    setState(prev => {
      const baseLqt = prev.lingqiantong || createDefaultLingqiantongState();
      return {
        ...prev,
        lingqiantong: {
          ...baseLqt,
          ...patch,
        },
      };
    });
  };

  const handleDeleteCharacter = (charId: string) => {
    setState(prev => {
      const updated = prev.characters.filter(c => c.id !== charId);
      const visibleRemaining = prev.apiConfig.enableTestAssistant
        ? updated
        : updated.filter(c => c.id !== TEST_ASSISTANT_ID);
      const nextActiveId =
        prev.activeCharacterId === charId ? (visibleRemaining[0]?.id || '') : prev.activeCharacterId;
      const updatedGroups = (prev.groups || [])
        .map(g => ({ ...g, memberIds: g.memberIds.filter(id => id !== charId) }))
        .filter(g => g.memberIds.length > 0);
      return {
        ...prev,
        characters: updated,
        groups: updatedGroups,
        activeCharacterId: nextActiveId,
        character: updated.find(c => c.id === nextActiveId) || visibleRemaining[0],
        messages: prev.messages.filter(m => m.groupId || m.characterId !== charId),
        memories: prev.memories.filter(m => m.characterId !== charId),
        worldBook: (prev.worldBook || []).filter(w => w.characterId !== charId),
      };
    });
    if (state.activeCharacterId === charId) {
      setActiveChatView('list');
    }
  };

  const handleClearChatHistory = (charId: string) => {
    setState(prev => ({
      ...prev,
      messages: prev.messages.filter(m => m.groupId || m.characterId !== charId),
      characters: prev.characters.map(c =>
        c.id === charId ? { ...c, lastMessage: undefined, lastMessageTime: undefined } : c
      ),
    }));
  };

  const handleTogglePin = (charId: string) => {
    setState(prev => ({
      ...prev,
      characters: prev.characters.map(c =>
        c.id === charId ? { ...c, isPinned: !c.isPinned } : c
      ),
    }));
  };

  // ==================== 群聊创建、编辑与管理 ====================
  const handleSaveGroup = (name: string, memberIds: string[]) => {
    const now = Date.now();
    if (editingGroup) {
      const memberNames = memberIds
        .map(id => state.characters.find(c => c.id === id)?.name)
        .filter(Boolean)
        .join('、');
      const sysMsg: Message = {
        id: 'sys_g_edit_' + now,
        groupId: editingGroup.id,
        sender: 'system',
        type: 'text',
        content: `群资料已更新 · 当前群成员：${state.userProfile?.name || '我'}、${memberNames}`,
        timestamp: now,
      };
      setState(prev => ({
        ...prev,
        groups: (prev.groups || []).map(g =>
          g.id === editingGroup.id ? { ...g, name, memberIds } : g
        ),
        activeGroupId: editingGroup.id,
        messages: [...prev.messages, sysMsg],
      }));
      setEditingGroup(null);
      setCreateGroupModalOpen(false);
      setWechatTab('chat');
      setActiveChatView('group');
      return;
    }

    const newGroupId = 'grp_' + now;
    const memberNames = memberIds
      .map(id => state.characters.find(c => c.id === id)?.name)
      .filter(Boolean)
      .join('、');
    const welcomeMsg: Message = {
      id: 'sys_g_new_' + now,
      groupId: newGroupId,
      sender: 'system',
      type: 'text',
      content: `你邀请了 ${memberNames} 加入了群聊「${name}」`,
      timestamp: now,
    };
    const newGroup: GroupChat = {
      id: newGroupId,
      name,
      memberIds,
      isPinned: false,
      lastMessage: `${memberNames} 加入了群聊`,
      lastMessageTime: now,
      createdAt: now,
    };
    setState(prev => ({
      ...prev,
      groups: [newGroup, ...(prev.groups || [])],
      activeGroupId: newGroupId,
      messages: [...prev.messages, welcomeMsg],
    }));
    setCreateGroupModalOpen(false);
    setWechatTab('chat');
    setActiveChatView('group');
  };

  const handleDeleteGroup = (groupId: string) => {
    setState(prev => ({
      ...prev,
      groups: (prev.groups || []).filter(g => g.id !== groupId),
      activeGroupId: prev.activeGroupId === groupId ? '' : prev.activeGroupId,
      messages: prev.messages.filter(m => m.groupId !== groupId),
    }));
    if (state.activeGroupId === groupId) {
      setActiveChatView('list');
    }
  };

  const handleClearGroupHistory = (groupId: string) => {
    setState(prev => ({
      ...prev,
      messages: prev.messages.filter(m => m.groupId !== groupId),
      groups: (prev.groups || []).map(g =>
        g.id === groupId ? { ...g, lastMessage: undefined, lastMessageTime: g.createdAt } : g
      ),
    }));
  };

  const handleToggleGroupPin = (groupId: string) => {
    setState(prev => ({
      ...prev,
      groups: (prev.groups || []).map(g =>
        g.id === groupId ? { ...g, isPinned: !g.isPinned } : g
      ),
    }));
  };

  const handleUpdateGroupSnippet = (groupId: string, lastMsg: string) => {
    setState(prev => ({
      ...prev,
      groups: (prev.groups || []).map(g =>
        g.id === groupId ? { ...g, hiddenOnHome: false, lastMessage: lastMsg, lastMessageTime: Date.now() } : g
      ),
    }));
  };

  const handleOpenAddNewCharacter = () => {
    const draft: CharacterCard = {
      id: 'char_' + Date.now(),
      name: '',
      avatarText: 'TA',
      avatarUrl: '',
      avatarColor: '#5B8DEF',
      userNickname: state.userProfile?.name || '你',
      personality: '',
      catchphrase: '',
      taboos: '',
      greeting: '在呢，今天想和我聊些什么？',
      additionalNotes: '',
      statusText: '在线',
      roleplayStyle: 'action_brackets',
      isPinned: false,
    };
    setCharacterToEdit(draft);
    setActiveSettingsTab('character');
  };

  const handleTabChange = (tab: 'chat' | 'contacts' | 'discover' | 'me') => {
    if (tab === 'chat' && wechatTab === 'chat' && activeChatView !== 'list') {
      setActiveChatView('list');
    }
    setWechatTab(tab);
  };

  const roundCurrency = (n: number) => Math.round(n * 100) / 100;

  // 零钱通属于活期存款，可与零钱一样直接用于发红包、发群红包、转账
  const deductSpendableFunds = (
    prev: AppState,
    amount: number,
    source: 'auto' | 'wallet' | 'lingqiantong',
    title: string,
    txType: WalletTransaction['type']
  ): {
    walletBalance: number;
    lingqiantong: LingqiantongState;
    walletTransactions: WalletTransaction[];
    paidFromWallet: number;
    paidFromLqt: number;
    paymentSource: 'wallet' | 'lingqiantong' | 'mixed';
  } | null => {
    const settleRes = settleLingqiantongYield(
      prev.lingqiantong || createDefaultLingqiantongState()
    );
    const settledLqt = settleRes.next;
    const settledYieldWalletTxs: WalletTransaction[] =
      settleRes.daysSettled > 0 && settleRes.creditedAmount > 0
        ? settledLqt.transactions
            .filter(t => t.type === 'yield' && !prev.walletTransactions.some(wt => wt.id === `tx_${t.id}`))
            .slice(0, settleRes.daysSettled)
            .map(t => ({
              id: `tx_${t.id}`,
              title: '零钱通收益入账',
              amount: t.amount,
              timestamp: t.timestamp,
              type: 'lingqiantong_yield' as const,
              paymentSource: 'lingqiantong' as const,
              paidFromWallet: 0,
              paidFromLqt: t.amount,
            }))
        : [];
    const availWallet = Math.max(0, roundCurrency(prev.walletBalance || 0));
    const availLqt = Math.max(0, roundCurrency(settledLqt.balance || 0));
    const need = roundCurrency(amount);
    if (need <= 0) return null;

    let paidFromWallet = 0;
    let paidFromLqt = 0;

    if (source === 'wallet') {
      if (availWallet < need) return null;
      paidFromWallet = need;
    } else if (source === 'lingqiantong') {
      if (availLqt < need) return null;
      paidFromLqt = need;
    } else {
      if (roundCurrency(availWallet + availLqt) < need) return null;
      paidFromWallet = roundCurrency(Math.min(availWallet, need));
      paidFromLqt = roundCurrency(need - paidFromWallet);
    }

    const now = Date.now();
    const paymentSource: 'wallet' | 'lingqiantong' | 'mixed' =
      paidFromWallet > 0 && paidFromLqt > 0
        ? 'mixed'
        : paidFromLqt > 0
          ? 'lingqiantong'
          : 'wallet';
    const sourceSuffix =
      paymentSource === 'mixed'
        ? `（零钱¥${paidFromWallet.toFixed(2)} + 零钱通¥${paidFromLqt.toFixed(2)}）`
        : paymentSource === 'lingqiantong'
          ? '（零钱通）'
          : '';

    const walletTx: WalletTransaction = {
      id: 'tx_' + now,
      title: `${title}${sourceSuffix}`,
      amount: -need,
      timestamp: now,
      type: txType,
      paymentSource,
      paidFromWallet,
      paidFromLqt,
    };

    const nextLqtTxs: LingqiantongTransaction[] =
      paidFromLqt > 0
        ? [
            {
              id: 'lqt_spend_' + now,
              title: `${title}（零钱通直付）`,
              amount: -paidFromLqt,
              timestamp: now,
              type: 'withdraw' as const,
            },
            ...settledLqt.transactions,
          ].slice(0, 120)
        : settledLqt.transactions;

    return {
      walletBalance: roundCurrency(availWallet - paidFromWallet),
      lingqiantong: {
        ...settledLqt,
        balance: roundCurrency(availLqt - paidFromLqt),
        transactions: nextLqtTxs,
      },
      walletTransactions: [walletTx, ...settledYieldWalletTxs, ...prev.walletTransactions],
      paidFromWallet,
      paidFromLqt,
      paymentSource,
    };
  };

  const refundSpendableFunds = (
    prev: AppState,
    paidFromWallet: number,
    paidFromLqt: number,
    title: string,
    txType: WalletTransaction['type']
  ): Pick<AppState, 'walletBalance' | 'lingqiantong' | 'walletTransactions'> => {
    const now = Date.now();
    const total = roundCurrency(paidFromWallet + paidFromLqt);
    const lqtCur = prev.lingqiantong || createDefaultLingqiantongState();
    const refundSource: 'wallet' | 'lingqiantong' | 'mixed' =
      paidFromWallet > 0 && paidFromLqt > 0
        ? 'mixed'
        : paidFromLqt > 0
          ? 'lingqiantong'
          : 'wallet';
    const refundWalletTx: WalletTransaction = {
      id: 'tx_ref_' + now,
      title,
      amount: total,
      timestamp: now,
      type: txType,
      paymentSource: refundSource,
      paidFromWallet,
      paidFromLqt,
    };
    const nextLqtTxs: LingqiantongTransaction[] =
      paidFromLqt > 0
        ? [
            {
              id: 'lqt_ref_' + now,
              title: `${title}（退回零钱通）`,
              amount: paidFromLqt,
              timestamp: now,
              type: 'deposit' as const,
            },
            ...lqtCur.transactions,
          ].slice(0, 120)
        : lqtCur.transactions;

    return {
      walletBalance: roundCurrency((prev.walletBalance || 0) + paidFromWallet),
      lingqiantong: {
        ...lqtCur,
        balance: roundCurrency((lqtCur.balance || 0) + paidFromLqt),
        transactions: nextLqtTxs,
      },
      walletTransactions: [refundWalletTx, ...prev.walletTransactions],
    };
  };

  // 发红包（支持零钱 / 零钱通直付，拒收时按原支付比例退回）
  const handleSendRedPacket = async (
    amount: number,
    wish: string,
    paymentSource: 'auto' | 'wallet' | 'lingqiantong' = 'auto'
  ) => {
    const targetChar = activeChar;
    const probe = deductSpendableFunds(
      stateRef.current,
      amount,
      paymentSource,
      `发红包给 ${targetChar.name}`,
      'red_packet_out'
    );
    if (!probe) return;
    const { paidFromWallet, paidFromLqt, paymentSource: actualSource } = probe;
    const redMsgId = 'msg_red_' + Date.now();
    const redMsg: Message = {
      id: redMsgId,
      characterId: targetChar.id,
      sender: 'user',
      type: 'red_packet',
      content: '[微信红包]',
      redPacketAmount: amount,
      redPacketWish: wish,
      redPacketStatus: 'unread',
      paymentSource: actualSource,
      paymentFromWallet: paidFromWallet,
      paymentFromLqt: paidFromLqt,
      timestamp: Date.now(),
    };
    setState(prev => {
      const deducted = deductSpendableFunds(
        prev,
        amount,
        paymentSource,
        `发红包给 ${targetChar.name}`,
        'red_packet_out'
      );
      if (!deducted) return prev;
      return {
        ...prev,
        walletBalance: deducted.walletBalance,
        lingqiantong: deducted.lingqiantong,
        walletTransactions: deducted.walletTransactions,
        messages: [...prev.messages, redMsg],
      };
    });
    handleUpdateCharacterSnippet('[微信红包]', targetChar.id);

    const decisionDelay = stateRef.current.apiConfig.mode === 'api' ? 0 : 1400;
    const decision = await decideTransferOrRedPacket(
      { ...stateRef.current, messages: [...stateRef.current.messages, redMsg] },
      'red_packet',
      amount,
      wish,
      targetChar
    );

    const refundLabel =
      actualSource === 'mixed'
        ? `已退回零钱¥${paidFromWallet.toFixed(2)}与零钱通¥${paidFromLqt.toFixed(2)}`
        : actualSource === 'lingqiantong'
          ? '已退回零钱通'
          : '已退回零钱';

    setTimeout(() => {
      sounds.playReceive();
      const now = Date.now();
      const statusNotice: Message = {
        id: 'sys_red_' + now,
        characterId: targetChar.id,
        sender: 'system',
        type: 'text',
        content: decision.accepted
          ? `🧧 ${targetChar.name || 'TA'} 领取了你的红包`
          : `🧧 ${targetChar.name || 'TA'} 拒收了你的红包，¥${amount.toFixed(2)} ${refundLabel}`,
        timestamp: now,
      };
      const parsedReply = parseCharacterRichActions(decision.replyText);
      const isNovel = targetChar.chatDisplayMode === 'novel';
      const safeReplyText =
        (targetChar.roleplayStyle || 'natural') === 'natural' && !isNovel
          ? stripBracketedDescriptions(parsedReply.cleanText || decision.replyText) || parsedReply.cleanText || decision.replyText
          : parsedReply.cleanText || decision.replyText;
      const segs = !isNovel ? splitReplyIntoBubbles(safeReplyText) : [safeReplyText];
      const charReplyMsgs: Message[] = segs.map((seg, idx) => ({
        id: `msg_r_${now + 1}${idx > 0 ? '_' + idx : ''}`,
        characterId: targetChar.id,
        sender: 'character' as const,
        type: 'text' as const,
        content: seg,
        timestamp: now + 1 + idx,
      }));

      setState(prev => {
        const walletPatch = decision.accepted
          ? {}
          : refundSpendableFunds(
              prev,
              paidFromWallet,
              paidFromLqt,
              `${targetChar.name || 'TA'} 拒收退回红包`,
              'red_packet_in'
            );
        return {
          ...prev,
          ...walletPatch,
          messages: prev.messages
            .map(m =>
              m.id === redMsgId
                ? { ...m, redPacketStatus: decision.accepted ? ('opened' as const) : ('rejected' as const) }
                : m
            )
            .concat(statusNotice, ...charReplyMsgs),
        };
      });
      handleUpdateCharacterSnippet(charReplyMsgs[charReplyMsgs.length - 1]?.content || safeReplyText, targetChar.id);
    }, decisionDelay);
  };

  // 发转账（支持零钱 / 零钱通直付，拒收时按原支付比例退回）
  const handleSendTransfer = async (
    amount: number,
    remark: string,
    paymentSource: 'auto' | 'wallet' | 'lingqiantong' = 'auto'
  ) => {
    const targetChar = activeChar;
    const probe = deductSpendableFunds(
      stateRef.current,
      amount,
      paymentSource,
      `转账给 ${targetChar.name}`,
      'transfer_out'
    );
    if (!probe) return;
    const { paidFromWallet, paidFromLqt, paymentSource: actualSource } = probe;
    const transferMsgId = 'msg_tr_' + Date.now();
    const transferMsg: Message = {
      id: transferMsgId,
      characterId: targetChar.id,
      sender: 'user',
      type: 'transfer',
      content: `[微信转账] ¥${amount.toFixed(2)}`,
      transferAmount: amount,
      transferRemark: remark,
      transferStatus: 'pending',
      paymentSource: actualSource,
      paymentFromWallet: paidFromWallet,
      paymentFromLqt: paidFromLqt,
      timestamp: Date.now(),
    };
    setState(prev => {
      const deducted = deductSpendableFunds(
        prev,
        amount,
        paymentSource,
        `转账给 ${targetChar.name}`,
        'transfer_out'
      );
      if (!deducted) return prev;
      return {
        ...prev,
        walletBalance: deducted.walletBalance,
        lingqiantong: deducted.lingqiantong,
        walletTransactions: deducted.walletTransactions,
        messages: [...prev.messages, transferMsg],
      };
    });
    handleUpdateCharacterSnippet(`[微信转账] ¥${amount.toFixed(2)}`, targetChar.id);

    const decisionDelay = stateRef.current.apiConfig.mode === 'api' ? 0 : 1500;
    const decision = await decideTransferOrRedPacket(
      { ...stateRef.current, messages: [...stateRef.current.messages, transferMsg] },
      'transfer',
      amount,
      remark,
      targetChar
    );

    const refundLabel =
      actualSource === 'mixed'
        ? `已退回零钱¥${paidFromWallet.toFixed(2)}与零钱通¥${paidFromLqt.toFixed(2)}`
        : actualSource === 'lingqiantong'
          ? '已退回零钱通'
          : '已退回零钱';

    setTimeout(() => {
      sounds.playReceive();
      const now = Date.now();
      const statusNotice: Message = {
        id: 'sys_tr_' + now,
        characterId: targetChar.id,
        sender: 'system',
        type: 'text',
        content: decision.accepted
          ? `💸 ${targetChar.name || 'TA'} 已确认收款 ¥${amount.toFixed(2)}`
          : `💸 ${targetChar.name || 'TA'} 拒收了你的转账，¥${amount.toFixed(2)} ${refundLabel}`,
        timestamp: now,
      };
      const parsedReply = parseCharacterRichActions(decision.replyText);
      const isNovel = targetChar.chatDisplayMode === 'novel';
      const safeReplyText =
        (targetChar.roleplayStyle || 'natural') === 'natural' && !isNovel
          ? stripBracketedDescriptions(parsedReply.cleanText || decision.replyText) || parsedReply.cleanText || decision.replyText
          : parsedReply.cleanText || decision.replyText;
      const segs = !isNovel ? splitReplyIntoBubbles(safeReplyText) : [safeReplyText];
      const charReplyMsgs: Message[] = segs.map((seg, idx) => ({
        id: `msg_r_${now + 1}${idx > 0 ? '_' + idx : ''}`,
        characterId: targetChar.id,
        sender: 'character' as const,
        type: 'text' as const,
        content: seg,
        timestamp: now + 1 + idx,
      }));

      setState(prev => {
        const walletPatch = decision.accepted
          ? {}
          : refundSpendableFunds(
              prev,
              paidFromWallet,
              paidFromLqt,
              `${targetChar.name || 'TA'} 拒收退回转账`,
              'transfer_in'
            );
        return {
          ...prev,
          ...walletPatch,
          messages: prev.messages
            .map(m =>
              m.id === transferMsgId
                ? { ...m, transferStatus: decision.accepted ? ('received' as const) : ('rejected' as const) }
                : m
            )
            .concat(statusNotice, ...charReplyMsgs),
        };
      });
      handleUpdateCharacterSnippet(charReplyMsgs[charReplyMsgs.length - 1]?.content || safeReplyText, targetChar.id);
    }, decisionDelay);
  };

  // 发群拼手气红包（支持零钱 / 零钱通直付）
  const handleSendGroupRedPacket = async (
    amount: number,
    wish: string,
    paymentSource: 'auto' | 'wallet' | 'lingqiantong' = 'auto'
  ) => {
    if (!activeGroup) return;
    const probe = deductSpendableFunds(
      stateRef.current,
      amount,
      paymentSource,
      `发群红包 · ${activeGroup.name}`,
      'red_packet_out'
    );
    if (!probe) return;
    const { paidFromWallet, paidFromLqt, paymentSource: actualSource } = probe;

    const now = Date.now();
    const redMsgId = 'msg_grp_red_' + now;
    const redMsg: Message = {
      id: redMsgId,
      groupId: activeGroup.id,
      sender: 'user',
      senderName: stateRef.current.userProfile?.name || '我',
      type: 'red_packet',
      content: '[微信群红包]',
      redPacketAmount: amount,
      redPacketWish: wish,
      redPacketStatus: 'unread',
      paymentSource: actualSource,
      paymentFromWallet: paidFromWallet,
      paymentFromLqt: paidFromLqt,
      timestamp: now,
    };

    setState(prev => {
      const deducted = deductSpendableFunds(
        prev,
        amount,
        paymentSource,
        `发群红包 · ${activeGroup.name}`,
        'red_packet_out'
      );
      if (!deducted) return prev;
      return {
        ...prev,
        walletBalance: deducted.walletBalance,
        lingqiantong: deducted.lingqiantong,
        walletTransactions: deducted.walletTransactions,
        messages: [...prev.messages, redMsg],
      };
    });
    handleUpdateGroupSnippet(activeGroup.id, `${stateRef.current.userProfile?.name || '我'}: [群红包] ${wish}`);

    const groupMsgsSnapshot = [
      ...stateRef.current.messages.filter(m => m.groupId === activeGroup.id),
      redMsg,
    ];
    const grabbers = pickGroupResponders(activeGroup, stateRef.current.characters, groupMsgsSnapshot, '').slice(0, 3);
    if (grabbers.length === 0) return;

    // 按人头拆分随机金额
    let remainingCents = Math.max(grabbers.length, Math.round(amount * 100));
    const claims: { characterId: string; name: string; amount: number }[] = [];
    for (let i = 0; i < grabbers.length; i++) {
      const m = grabbers[i];
      if (i === grabbers.length - 1) {
        claims.push({ characterId: m.id, name: m.name || '群友', amount: remainingCents / 100 });
      } else {
        const maxTake = Math.max(1, remainingCents - (grabbers.length - i - 1));
        const take = Math.max(1, Math.min(maxTake, Math.floor(Math.random() * maxTake * 0.75) + 1));
        remainingCents -= take;
        claims.push({ characterId: m.id, name: m.name || '群友', amount: take / 100 });
      }
    }

    const claimNotice: Message = {
      id: 'sys_grp_claim_' + Date.now(),
      groupId: activeGroup.id,
      sender: 'system',
      type: 'text',
      content: `🧧 ${claims.map(c => `${c.name} 抢到 ¥${c.amount.toFixed(2)}`).join('、')}`,
      timestamp: Date.now() + 1,
    };

    setState(prev => ({
      ...prev,
      messages: prev.messages
        .map(m =>
          m.id === redMsgId
            ? { ...m, redPacketStatus: 'opened' as const, redPacketClaims: claims }
            : m
        )
        .concat(claimNotice),
    }));

    // 选手气王和另外一名群友发言感谢
    let rolling = [...groupMsgsSnapshot, claimNotice];
    for (let i = 0; i < Math.min(2, grabbers.length); i++) {
      const gChar = grabbers[i];
      const grabbedAmt = claims[i]?.amount || amount / grabbers.length;
      const reply = await generateGroupMemberReply(
        stateRef.current,
        activeGroup,
        gChar,
        rolling,
        `玩家「${stateRef.current.userProfile?.name || '我'}」刚刚在群里发了一个「${wish}」的红包，你抢到了 ¥${grabbedAmt.toFixed(2)}！请开心感谢或调侃一句（12~50字）。`
      );
      sounds.playReceive();
      const parsed = parseCharacterRichActions(reply.text);
      const safeGrpText =
        activeGroup.chatDisplayMode !== 'novel' && (gChar.roleplayStyle || 'natural') === 'natural'
          ? stripBracketedDescriptions(parsed.cleanText)
          : parsed.cleanText;
      const replyMsg: Message = {
        id: `g_rp_reply_${Date.now()}_${i}`,
        groupId: activeGroup.id,
        characterId: gChar.id,
        senderCharacterId: gChar.id,
        senderName: gChar.name || '群友',
        senderAvatarText: gChar.avatarText || gChar.name?.[0] || 'TA',
        senderAvatarUrl: gChar.avatarUrl,
        senderAvatarColor: gChar.avatarColor || '#5B8DEF',
        sender: 'character',
        type: parsed.isVoice ? 'voice' : !safeGrpText && parsed.memeTag ? 'meme' : 'text',
        content: safeGrpText || (parsed.memeTag ? `[表情包: ${parsed.memeTag}]` : '谢谢老板！'),
        memeTag: parsed.memeTag,
        thoughtContent: reply.thoughtContent,
        voiceSeconds: parsed.isVoice ? Math.max(2, Math.min(20, Math.ceil((safeGrpText || reply.text).length / 4))) : undefined,
        transcriptVisible: false,
        timestamp: Date.now() + 10 + i,
      };
      rolling = [...rolling, replyMsg];
      setState(prev => ({
        ...prev,
        messages: [...prev.messages, replyMsg],
      }));
      handleUpdateGroupSnippet(activeGroup.id, `${gChar.name}: ${replyMsg.content}`);
    }
  };

  // 收红包（用户开启对方发来的红包，兼容单聊与群聊）
  const handleOpenRedPacket = (msgId: string, amount: number) => {
    const clickedMsg = stateRef.current.messages.find(m => m.id === msgId);
    const ownerId = clickedMsg?.senderCharacterId || clickedMsg?.characterId;
    const targetChar = stateRef.current.characters.find(c => c.id === ownerId) || activeChar;
    const tx: WalletTransaction = {
      id: 'tx_' + Date.now(),
      title: `收到 ${targetChar.name || 'TA'} 的微信红包`,
      amount: amount,
      timestamp: Date.now(),
      type: 'red_packet_in',
    };
    const noticeMsg: Message = {
      id: 'sys_open_' + Date.now(),
      characterId: targetChar.id,
      groupId: clickedMsg?.groupId,
      sender: 'system',
      type: 'text',
      content: `🧧 你领取了 ${targetChar.name || 'TA'} 的红包 (¥${amount.toFixed(2)})`,
      timestamp: Date.now(),
    };
    setState(prev => ({
      ...prev,
      walletBalance: prev.walletBalance + amount,
      walletTransactions: [tx, ...prev.walletTransactions],
      messages: prev.messages
        .map(m => (m.id === msgId ? { ...m, redPacketStatus: 'opened' as const } : m))
        .concat(noticeMsg),
    }));
  };

  // 拒收对方发来的红包（兼容单聊与群聊）
  const handleRejectRedPacket = async (msgId: string, amount: number) => {
    const clickedMsg = stateRef.current.messages.find(m => m.id === msgId);
    const ownerId = clickedMsg?.senderCharacterId || clickedMsg?.characterId;
    const targetChar = stateRef.current.characters.find(c => c.id === ownerId) || activeChar;
    const isGroupRp = Boolean(clickedMsg?.groupId);
    const groupObj = isGroupRp ? (stateRef.current.groups || []).find(g => g.id === clickedMsg?.groupId) : undefined;

    const noticeMsg: Message = {
      id: 'sys_rej_' + Date.now(),
      characterId: targetChar.id,
      groupId: clickedMsg?.groupId,
      sender: 'system',
      type: 'text',
      content: `🧧 你拒收了 ${targetChar.name || 'TA'} 的红包 (¥${amount.toFixed(2)} 已退回)`,
      timestamp: Date.now(),
    };
    setState(prev => ({
      ...prev,
      messages: prev.messages
        .map(m => (m.id === msgId ? { ...m, redPacketStatus: 'rejected' as const } : m))
        .concat(noticeMsg),
    }));
    setViewingRedPacketMsg(null);

    let replyText = `怎么把红包退回来啦？给你拿着自己买点喜欢吃的嘛。`;
    if (groupObj) {
      const gMsgs = stateRef.current.messages.filter(m => m.groupId === groupObj.id);
      const res = await generateGroupMemberReply(
        stateRef.current,
        groupObj,
        targetChar,
        gMsgs,
        `玩家在群里拒收并退回了你发来的红包（¥${amount.toFixed(2)}），请自然回应一句（15~55字）。`
      );
      replyText = res.text;
    } else {
      const res = await sendChatMessage(
        stateRef.current,
        `玩家刚刚拒收并退回了你发来的微信红包（¥${amount.toFixed(2)}）。请以「${targetChar.name}」的身份自然回应一句话（15~60字）。`,
        {
          overrideChar: targetChar,
          appendExtraUserPrompt: true,
          localFallbackText: replyText,
        }
      );
      replyText = res.text;
    }

    sounds.playReceive();
    const parsedRej = parseCharacterRichActions(replyText);
    const safeRejText =
      (targetChar.roleplayStyle || 'natural') === 'natural' &&
      (groupObj ? groupObj.chatDisplayMode !== 'novel' : targetChar.chatDisplayMode !== 'novel')
        ? stripBracketedDescriptions(parsedRej.cleanText || replyText) || parsedRej.cleanText || replyText
        : parsedRej.cleanText || replyText;
    const replyMsg: Message = {
      id: 'msg_r_' + Date.now(),
      characterId: targetChar.id,
      groupId: clickedMsg?.groupId,
      senderCharacterId: isGroupRp ? targetChar.id : undefined,
      senderName: isGroupRp ? targetChar.name : undefined,
      senderAvatarText: isGroupRp ? targetChar.avatarText || targetChar.name?.[0] : undefined,
      senderAvatarUrl: isGroupRp ? targetChar.avatarUrl : undefined,
      senderAvatarColor: isGroupRp ? targetChar.avatarColor : undefined,
      sender: 'character',
      type: 'text',
      content: safeRejText,
      timestamp: Date.now(),
    };
    setState(prev => ({
      ...prev,
      messages: [...prev.messages, replyMsg],
    }));
    if (groupObj) {
      handleUpdateGroupSnippet(groupObj.id, `${targetChar.name}: ${replyMsg.content}`);
    } else {
      handleUpdateCharacterSnippet(replyMsg.content, targetChar.id);
    }
  };

  // 确认收款（用户接收对方发来的转账）
  const handleAcceptCharacterTransfer = (msg: Message) => {
    if (msg.transferStatus !== 'pending') return;
    const targetChar = stateRef.current.characters.find(c => c.id === msg.characterId) || activeChar;
    const amount = msg.transferAmount || 0;
    sounds.playCoin();
    const now = Date.now();
    const tx: WalletTransaction = {
      id: 'tx_tr_in_' + now,
      title: `收到 ${targetChar.name || 'TA'} 的转账`,
      amount,
      timestamp: now,
      type: 'transfer_in',
    };
    const noticeMsg: Message = {
      id: 'sys_tr_acc_' + now,
      characterId: targetChar.id,
      sender: 'system',
      type: 'text',
      content: `💸 你已确认收款 ${targetChar.name || 'TA'} 的转账 (¥${amount.toFixed(2)})`,
      timestamp: now,
    };
    setState(prev => ({
      ...prev,
      walletBalance: prev.walletBalance + amount,
      walletTransactions: [tx, ...prev.walletTransactions],
      messages: prev.messages
        .map(m => (m.id === msg.id ? { ...m, transferStatus: 'received' as const } : m))
        .concat(noticeMsg),
    }));
  };

  // 退回转账（用户拒收对方发来的转账）
  const handleRejectCharacterTransfer = async (msg: Message) => {
    if (msg.transferStatus !== 'pending') return;
    const targetChar = stateRef.current.characters.find(c => c.id === msg.characterId) || activeChar;
    const amount = msg.transferAmount || 0;
    sounds.playSend();
    const now = Date.now();
    const noticeMsg: Message = {
      id: 'sys_tr_rej_' + now,
      characterId: targetChar.id,
      sender: 'system',
      type: 'text',
      content: `💸 你已退回 ${targetChar.name || 'TA'} 的转账 (¥${amount.toFixed(2)})`,
      timestamp: now,
    };
    setState(prev => ({
      ...prev,
      messages: prev.messages
        .map(m => (m.id === msg.id ? { ...m, transferStatus: 'rejected' as const } : m))
        .concat(noticeMsg),
    }));

    const res = await sendChatMessage(
      stateRef.current,
      `玩家刚刚退回了你发来的微信转账（¥${amount.toFixed(2)}）。请以「${targetChar.name}」的身份自然回应一句话（15~60字）。`,
      {
        overrideChar: targetChar,
        appendExtraUserPrompt: true,
        localFallbackText: '怎么把转账退回来啦？留着买点自己喜欢的吧。',
      }
    );
    sounds.playReceive();
    const parsed = parseCharacterRichActions(res.text);
    const safeTrClean =
      (targetChar.roleplayStyle || 'natural') === 'natural' && targetChar.chatDisplayMode !== 'novel'
        ? stripBracketedDescriptions(parsed.cleanText)
        : parsed.cleanText;
    const replyMsg: Message = parsed.isVoice && safeTrClean
      ? {
          id: 'msg_r_v_' + Date.now(),
          characterId: targetChar.id,
          sender: 'character',
          type: 'voice',
          content: safeTrClean,
          thoughtContent: res.thoughtContent,
          voiceSeconds: Math.max(2, Math.min(25, Math.ceil(safeTrClean.length / 4))),
          transcriptVisible: false,
          timestamp: Date.now(),
        }
      : {
          id: 'msg_r_' + Date.now(),
          characterId: targetChar.id,
          sender: 'character',
          type: !safeTrClean && parsed.memeTag ? 'meme' : 'text',
          content: safeTrClean || (parsed.memeTag ? `[表情包: ${parsed.memeTag}]` : '嗯好。'),
          memeTag: parsed.memeTag,
          thoughtContent: res.thoughtContent,
          timestamp: Date.now(),
        };
    setState(prev => ({
      ...prev,
      messages: [...prev.messages, replyMsg],
    }));
    handleUpdateCharacterSnippet(
      replyMsg.type === 'voice' ? `[语音] ${replyMsg.content}` : replyMsg.content,
      targetChar.id
    );
  };

  // 固定/取消固定工作台小组件到屏幕
  const handleTogglePinWidget = (id: string) => {
    setState(prev => {
      const nextPinnedId = prev.pinnedWidgetId === id ? undefined : id;
      return {
        ...prev,
        pinnedWidgetId: nextPinnedId,
        workbenchItems: (prev.workbenchItems || []).map(it =>
          it.id === id ? { ...it, pinned: nextPinnedId === id } : { ...it, pinned: false }
        ),
      };
    });
  };

  // 让随机角色自发发朋友圈，并触发其他角色互相点赞/互评/回复
  const handleCharacterPostMoment = async (): Promise<{ errorMessage?: string } | void> => {
    const allChars = stateRef.current.characters || [];
    const chars = stateRef.current.apiConfig.enableTestAssistant
      ? allChars
      : allChars.filter(c => c.id !== TEST_ASSISTANT_ID);
    if (chars.length === 0) {
      return { errorMessage: '暂无角色，请先创建角色卡' };
    }
    const targetChar = chars[Math.floor(Math.random() * chars.length)];
    const res = await generateMomentPostContent(stateRef.current, targetChar);
    sounds.playReceive();
    const newPost: MomentPost = {
      id: 'post_' + Date.now(),
      characterId: targetChar.id,
      author: 'character',
      authorName: targetChar.name || 'TA',
      authorAvatarText: targetChar.avatarText || targetChar.name?.[0] || 'TA',
      authorAvatarUrl: targetChar.avatarUrl,
      content: res.text,
      images: res.imageUrl ? [res.imageUrl] : undefined,
      timestamp: Date.now(),
      likes: [],
      comments: [],
    };
    setState(prev => ({
      ...prev,
      moments: [newPost, ...prev.moments],
    }));

    // 异步触发其他角色自发点赞与评论互动（不阻塞主发帖返回）
    generateMutualMomentInteractions(stateRef.current, newPost, [newPost, ...stateRef.current.moments])
      .then(mutual => {
        if (mutual.likedByNames.length === 0 && mutual.newComments.length === 0) return;
        sounds.playReceive();
        setState(prev => ({
          ...prev,
          moments: prev.moments.map(m => {
            if (m.id !== newPost.id) return m;
            const mergedLikes = Array.from(new Set([...m.likes, ...mutual.likedByNames]));
            return { ...m, likes: mergedLikes, comments: [...m.comments, ...mutual.newComments] };
          }),
        }));
      })
      .catch(() => {
        // ignore mutual interaction error
      });

    if (res.source === 'local_fallback' && res.errorMessage) {
      return { errorMessage: res.errorMessage };
    }
  };

  // 角色在聊天中主动或按用户请求发布朋友圈；用户主动要求发带图朋友圈时可传 deferImageConfirm 跳过自动生图，改为前端弹窗确认/改提示词
  const handleCharacterPostMomentFromChat = async (
    targetChar: CharacterCard,
    content: string,
    imagePrompt?: string,
    options?: { deferImageConfirm?: boolean }
  ): Promise<string | undefined> => {
    const cleanContent = content.trim();
    if (!cleanContent) return undefined;

    const newPostId = 'post_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5);
    const newPost: MomentPost = {
      id: newPostId,
      characterId: targetChar.id,
      author: 'character',
      authorName: targetChar.name || 'TA',
      authorAvatarText: targetChar.avatarText || targetChar.name?.[0] || 'TA',
      authorAvatarUrl: targetChar.avatarUrl,
      content: cleanContent,
      images: undefined,
      timestamp: Date.now(),
      likes: [],
      comments: [],
    };

    sounds.playReceive();
    setState(prev => ({
      ...prev,
      moments: [newPost, ...prev.moments],
    }));

    // 自发发朋友圈免确认直接后台生图；用户要求发朋友圈时由弹窗确认/改提示词后再触发生图
    if (!options?.deferImageConfirm && imagePrompt && imagePrompt.trim()) {
      generateImageFromConfig(imagePrompt.trim(), stateRef.current.apiConfig)
        .then(imgRes => {
          if (!imgRes.imageUrl) return;
          setState(prev => ({
            ...prev,
            moments: prev.moments.map(m =>
              m.id === newPostId ? { ...m, images: [imgRes.imageUrl!] } : m
            ),
          }));
        })
        .catch(() => {
          // ignore background image error
        });
    }

    generateMutualMomentInteractions(stateRef.current, newPost, [newPost, ...stateRef.current.moments])
      .then(mutual => {
        if (mutual.likedByNames.length === 0 && mutual.newComments.length === 0) return;
        sounds.playReceive();
        setState(prev => ({
          ...prev,
          moments: prev.moments.map(m => {
            if (m.id !== newPostId) return m;
            const mergedLikes = Array.from(new Set([...m.likes, ...mutual.likedByNames]));
            return { ...m, likes: mergedLikes, comments: [...m.comments, ...mutual.newComments] };
          }),
        }));
      })
      .catch(() => {
        // ignore mutual interaction error
      });

    return newPostId;
  };

  // 自动发朋友圈后台调度：每个开启了「自动发朋友圈」的角色按自己的生活节奏独立发动态
  const autoMomentInFlightRef = React.useRef(false);
  const handleCharacterPostMomentRef = React.useRef(handleCharacterPostMomentFromChat);
  handleCharacterPostMomentRef.current = handleCharacterPostMomentFromChat;

  React.useEffect(() => {
    const STORAGE_KEY = 'weimian_auto_moment_due_v1';
    const loadDueMap = (): Record<string, number> => {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : {};
      } catch {
        return {};
      }
    };
    const saveDueMap = (map: Record<string, number>) => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
      } catch {
        // ignore storage errors
      }
    };
    const pickNextDue = (intervalMin: number, fromTs: number) => {
      const baseMs = Math.min(1440, Math.max(15, intervalMin || 180)) * 60 * 1000;
      const factor = 0.65 + Math.random() * 0.7; // 65% ~ 135% 随机波动
      return fromTs + Math.round(baseMs * factor);
    };

    const tickAutoMoments = async () => {
      if (autoMomentInFlightRef.current) return;
      const snapshot = stateRef.current;
      const eligible = (snapshot.characters || []).filter(c => Boolean(c.autoPostMoments));
      if (eligible.length === 0) return;

      const now = Date.now();
      const dueMap = loadDueMap();
      let dirty = false;
      let target: CharacterCard | null = null;

      for (const c of eligible) {
        if (!dueMap[c.id]) {
          // 首次开启：安排一个较近的随机起点或正常间隔，避免一打开瞬间全部刷屏
          const baseMin = Math.min(1440, Math.max(15, c.autoMomentIntervalMinutes || 180));
          const initialDelayMs = Math.max(
            2 * 60 * 1000,
            Math.round(baseMin * 60 * 1000 * (0.25 + Math.random() * 0.45))
          );
          dueMap[c.id] = now + initialDelayMs;
          dirty = true;
          continue;
        }
        if (now >= dueMap[c.id] && !target) {
          target = c;
        }
      }

      if (dirty) saveDueMap(dueMap);
      if (!target) return;

      autoMomentInFlightRef.current = true;
      // 先推进下一次排期，防止并发或接口失败引发高频重试
      dueMap[target.id] = pickNextDue(target.autoMomentIntervalMinutes || 180, now);
      saveDueMap(dueMap);

      try {
        const res = await generateMomentPostContent(stateRef.current, target, { skipImage: true });
        if (res.text && res.text.trim()) {
          await handleCharacterPostMomentRef.current(
            target,
            res.text.trim(),
            res.imagePrompt || undefined
          );
          setState(prev => ({
            ...prev,
            characters: prev.characters.map(c =>
              c.id === target!.id ? { ...c, autoMomentLastAt: Date.now() } : c
            ),
          }));
        }
      } catch {
        // ignore transient auto moment error
      } finally {
        autoMomentInFlightRef.current = false;
      }
    };

    const timerId = window.setInterval(() => {
      void tickAutoMoments();
    }, 30_000);
    const warmupId = window.setTimeout(() => {
      void tickAutoMoments();
    }, 8_000);

    return () => {
      window.clearInterval(timerId);
      window.clearTimeout(warmupId);
    };
  }, [state.characters.filter(c => c.autoPostMoments).map(c => `${c.id}:${c.autoMomentIntervalMinutes || 180}`).join(',')]);

  const handleAttachMomentImage = (postId: string, imageUrl: string) => {
    if (!postId || !imageUrl) return;
    setState(prev => ({
      ...prev,
      moments: prev.moments.map(m =>
        m.id === postId ? { ...m, images: [imageUrl] } : m
      ),
    }));
  };

  // 角色在聊天中删除自己发过的朋友圈
  const handleDeleteCharacterMomentFromChat = (
    targetChar: CharacterCard,
    query?: string
  ): boolean => {
    const ownedPosts = stateRef.current.moments
      .filter(
        m =>
          m.author === 'character' &&
          (m.characterId === targetChar.id || (!m.characterId && m.authorName === targetChar.name))
      )
      .sort((a, b) => b.timestamp - a.timestamp);

    if (ownedPosts.length === 0) return false;
    const cleanQ = (query || '').trim().toLowerCase();
    const isLatest = !cleanQ || /^(最新|latest|刚发的|刚才|那条|all)$/.test(cleanQ);
    const targetPost = isLatest
      ? ownedPosts[0]
      : ownedPosts.find(p => p.content.toLowerCase().includes(cleanQ)) || ownedPosts[0];

    setState(prev => ({
      ...prev,
      moments: prev.moments.filter(m => m.id !== targetPost.id),
    }));
    return true;
  };

  const handleUpdateLastUserLocation = React.useCallback(
    (loc: NonNullable<AppState['lastUserLocation']>) => {
      setState(prev => ({
        ...prev,
        lastUserLocation: loc,
      }));
    },
    []
  );

  // 通话接通时立即写入记录，防止异常闪退或切后台被杀导致通话记录/语音条丢失
  const handleCallConnected = React.useCallback(
    (
      callId: string,
      initialMeta: { type: 'voice' | 'video'; direction: 'incoming' | 'outgoing'; startedAt: number }
    ) => {
      const targetChar = activeCall?.targetChar || activeChar;
      const logMsgId = `call_log_${callId}`;
      const label = initialMeta.type === 'video' ? '视频通话进行中' : '语音通话进行中';
      setState(prev => {
        const existsRecord = prev.callRecords.some(r => r.id === callId);
        const nextRecords: CallRecord[] = existsRecord
          ? prev.callRecords
          : [
              {
                id: callId,
                characterId: targetChar.id,
                type: initialMeta.type,
                direction: initialMeta.direction,
                durationSeconds: 0,
                status: 'completed',
                timestamp: initialMeta.startedAt,
                transcript: [],
              },
              ...prev.callRecords,
            ];
        const existsMsg = prev.messages.some(m => m.id === logMsgId);
        const nextMessages: Message[] = existsMsg
          ? prev.messages
          : [
              ...prev.messages,
              {
                id: logMsgId,
                characterId: targetChar.id,
                sender: initialMeta.direction === 'outgoing' ? 'user' : 'character',
                type: 'call_log',
                callType: initialMeta.type,
                callDurationSeconds: 0,
                callStatus: 'completed',
                callTranscript: [],
                content: label,
                timestamp: initialMeta.startedAt,
              },
            ];
        return {
          ...prev,
          callRecords: nextRecords,
          messages: nextMessages,
        };
      });
    },
    [activeCall?.targetChar, activeChar]
  );

  // 每一轮语音对话产生后立即增量落盘，确保闪退重启后依然保留语音条
  const handleCallTurnsUpdate = React.useCallback(
    (callId: string, turns: CallDialogueTurn[], durationSeconds: number) => {
      const targetChar = activeCall?.targetChar || activeChar;
      const logMsgId = `call_log_${callId}`;
      const dur = Math.max(0, durationSeconds);
      const m = String(Math.floor(dur / 60)).padStart(2, '0');
      const s = String(dur % 60).padStart(2, '0');
      const callType = activeCall?.type || 'voice';
      const direction = activeCall?.direction || 'outgoing';
      const content = `${callType === 'video' ? '视频通话时长' : '通话时长'} ${m}:${s}`;
      setState(prev => {
        const hasRec = prev.callRecords.some(r => r.id === callId);
        const nextRecords: CallRecord[] = hasRec
          ? prev.callRecords.map(r =>
              r.id === callId ? { ...r, durationSeconds: dur, transcript: turns, status: 'completed' } : r
            )
          : [
              {
                id: callId,
                characterId: targetChar.id,
                type: callType,
                direction,
                durationSeconds: dur,
                status: 'completed',
                timestamp: Date.now(),
                transcript: turns,
              },
              ...prev.callRecords,
            ];
        const hasMsg = prev.messages.some(msg => msg.id === logMsgId);
        const nextMessages: Message[] = hasMsg
          ? prev.messages.map(msg =>
              msg.id === logMsgId
                ? {
                    ...msg,
                    callDurationSeconds: dur,
                    callTranscript: turns,
                    content,
                  }
                : msg
            )
          : [
              ...prev.messages,
              {
                id: logMsgId,
                characterId: targetChar.id,
                sender: direction === 'outgoing' ? 'user' : 'character',
                type: 'call_log',
                callType,
                callDurationSeconds: dur,
                callStatus: 'completed',
                callTranscript: turns,
                content,
                timestamp: Date.now(),
              },
            ];
        return {
          ...prev,
          callRecords: nextRecords,
          messages: nextMessages,
        };
      });
    },
    [activeCall, activeChar]
  );

  // 结束通话记录（复用同一 callId，更新已有通话气泡与记录而不是重复插入）
  const handleEndCall = (record: CallRecord, spokenTurns?: CallDialogueTurn[]) => {
    const targetChar = activeCall?.targetChar || activeChar;
    setActiveCall(null);
    const m = String(Math.floor(record.durationSeconds / 60)).padStart(2, '0');
    const s = String(record.durationSeconds % 60).padStart(2, '0');
    const transcript = spokenTurns && spokenTurns.length > 0 ? spokenTurns : undefined;
    const logMsgId = `call_log_${record.id}`;

    const logMsg: Message = {
      id: logMsgId,
      characterId: targetChar.id,
      sender: record.direction === 'outgoing' ? 'user' : 'character',
      type: 'call_log',
      callType: record.type,
      callDurationSeconds: record.durationSeconds,
      callStatus: record.status,
      callTranscript: transcript,
      content:
        record.status === 'completed'
          ? `${record.type === 'video' ? '视频通话时长' : '通话时长'} ${m}:${s}`
          : record.direction === 'outgoing'
            ? record.outcomeReason === 'char_rejected'
              ? '对方已拒接'
              : record.outcomeReason === 'no_answer'
                ? '对方未接听'
                : '已取消'
            : '未接听',
      timestamp: record.timestamp || Date.now(),
    };

    setState(prev => {
      const hasRec = prev.callRecords.some(r => r.id === record.id);
      const nextRecords = hasRec
        ? prev.callRecords.map(r =>
            r.id === record.id
              ? {
                  ...record,
                  characterId: targetChar.id,
                  transcript: transcript ?? r.transcript,
                }
              : r
          )
        : [{ ...record, characterId: targetChar.id, transcript }, ...prev.callRecords];

      const hasMsg = prev.messages.some(msg => msg.id === logMsgId);
      const nextMessages = hasMsg
        ? prev.messages.map(msg =>
            msg.id === logMsgId
              ? {
                  ...msg,
                  callType: logMsg.callType,
                  callDurationSeconds: logMsg.callDurationSeconds,
                  callStatus: logMsg.callStatus,
                  callTranscript: transcript ?? msg.callTranscript,
                  content: logMsg.content,
                }
              : msg
          )
        : [...prev.messages, logMsg];

      return {
        ...prev,
        callRecords: nextRecords,
        messages: nextMessages,
      };
    });
    handleUpdateCharacterSnippet(logMsg.content, targetChar.id);
  };

  const handleDeleteCallRecord = (recordId: string) => {
    setState(prev => ({
      ...prev,
      callRecords: prev.callRecords.filter(r => r.id !== recordId),
    }));
  };

  const handleClearCallRecords = () => {
    setState(prev => ({
      ...prev,
      callRecords: [],
    }));
  };

  // 微信式逐级返回栈注册（按层级从高到低关闭：弹窗预览 -> 通话最小化 -> 设置子页 -> 聊天页返回列表 -> 其他标签回未眠首页）
  useBackHandler(Boolean(previewBootSplash), () => setPreviewBootSplash(null), 115);
  useBackHandler(musicModalOpen, () => setMusicModalOpen(false), 65);
  useBackHandler(transferModalOpen, () => setTransferModalOpen(false), 65);
  useBackHandler(sendRedPacketModalOpen, () => setSendRedPacketModalOpen(false), 65);
  useBackHandler(groupSendRedPacketOpen, () => setGroupSendRedPacketOpen(false), 65);
  useBackHandler(Boolean(viewingRedPacketMsg), () => setViewingRedPacketMsg(null), 65);
  useBackHandler(createGroupModalOpen, () => {
    setCreateGroupModalOpen(false);
    setEditingGroup(null);
  }, 65);
  useBackHandler(Boolean(activeCall && !activeCall.isMinimized), () => {
    setActiveCall(prev => (prev ? { ...prev, isMinimized: true } : null));
  }, 60);
  useBackHandler(homeLibraryOpen, closeHomeLibrary, 55);
  useBackHandler(Boolean(activeSettingsTab), () => {
    setActiveSettingsTab(null);
    setCharacterToEdit(null);
  }, 40);
  useBackHandler(wechatTab === 'chat' && activeChatView !== 'list', () => {
    setActiveChatView('list');
  }, 20);
  useBackHandler(wechatTab !== 'chat', () => {
    setWechatTab('chat');
  }, 10);

  const canPhoneSwipeBack =
    homeLibraryOpen ||
    (wechatTab === 'chat' && activeChatView !== 'list') ||
    wechatTab !== 'chat' ||
    Boolean(
      activeSettingsTab ||
      musicModalOpen ||
      createGroupModalOpen ||
      transferModalOpen ||
      sendRedPacketModalOpen ||
      groupSendRedPacketOpen ||
      viewingRedPacketMsg ||
      (activeCall && !activeCall.isMinimized)
    );

  const handleHomeLibraryTouchStart = (e: React.TouchEvent, mode: 'open' | 'close') => {
    if (e.touches.length !== 1) return;
    const target = e.target as HTMLElement | null;
    if (target && target.closest('input, textarea, select, [data-no-lib-swipe]')) return;
    const touch = e.touches[0];
    const width = Math.min(window.innerWidth || 390, 420);
    homeLibrarySwipeRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      mode,
      decided: 'none',
      startTime: Date.now(),
      width,
    };
  };

  const handleHomeLibraryTouchMove = (e: React.TouchEvent) => {
    const s = homeLibrarySwipeRef.current;
    if (!s || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - s.startX;
    const dy = touch.clientY - s.startY;
    if (s.decided === 'none') {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dy) > Math.abs(dx) * 1.1) {
        s.decided = 'vertical';
        return;
      }
      if ((s.mode === 'open' && dx <= 0) || (s.mode === 'close' && dx >= 0)) {
        s.decided = 'vertical';
        return;
      }
      s.decided = 'horizontal';
    }
    if (s.decided !== 'horizontal') return;
    if (s.mode === 'open') {
      const progress = Math.max(0, Math.min(1, dx / Math.max(240, s.width * 0.9)));
      setHomeLibraryDragProgress(progress);
    } else {
      const progress = Math.max(0, Math.min(1, 1 + dx / Math.max(240, s.width * 0.9)));
      setHomeLibraryDragProgress(progress);
    }
  };

  const handleHomeLibraryTouchEnd = (e: React.TouchEvent) => {
    const s = homeLibrarySwipeRef.current;
    homeLibrarySwipeRef.current = null;
    if (!s || s.decided !== 'horizontal') {
      setHomeLibraryDragProgress(null);
      return;
    }
    const touch = e.changedTouches[0];
    const dx = touch ? touch.clientX - s.startX : 0;
    const elapsed = Math.max(1, Date.now() - s.startTime);
    const velocity = dx / elapsed;
    setHomeLibraryDragProgress(null);
    if (s.mode === 'open') {
      if (dx > 68 || velocity > 0.35) {
        setHomeLibraryOpen(true);
      }
    } else {
      if (dx < -68 || velocity < -0.35) {
        closeHomeLibrary();
      }
    }
  };

  const handlePhoneSwipeBack = () => {
    if (dispatchBackStepOnly()) return;
    if (wechatTab === 'chat' && activeChatView !== 'list') {
      setActiveChatView('list');
    } else if (wechatTab !== 'chat') {
      setWechatTab('chat');
    }
  };

  const pinnedWidget = state.pinnedWidgetId
    ? (state.workbenchItems || []).find(w => w.id === state.pinnedWidgetId)
    : undefined;

  return (
    <>
    <PhoneFrame
      theme={state.theme}
      isBezelMode={isBezelMode}
      onToggleBezel={() => setIsBezelMode(!isBezelMode)}
      canSwipeBack={canPhoneSwipeBack}
      onSwipeBack={handlePhoneSwipeBack}
      appliedWorkbenchCss={state.appliedWorkbenchCss}
      pinnedWidget={pinnedWidget}
      onUnpinWidget={() =>
        setState(prev => ({
          ...prev,
          pinnedWidgetId: undefined,
          workbenchItems: (prev.workbenchItems || []).map(it => ({ ...it, pinned: false })),
        }))
      }
      topOverlayNode={
        currentTrack ? (
          <MusicPlayerBar
            track={currentTrack}
            characterName={
              activeChatView === 'group' && activeGroup
                ? activeGroup.name
                : activeChar.name || 'TA'
            }
            isPlaying={isMusicPlaying}
            currentLyric={currentLyricLine}
            theme={state.theme}
            position={state.musicPlayerPos}
            onPositionChange={pos => setState(prev => ({ ...prev, musicPlayerPos: pos }))}
            onTogglePlay={handleToggleMusicPlay}
            onPrev={() => handleStepMusic(-1)}
            onNext={() => handleStepMusic(1)}
            onOpenPlaylist={() => setMusicModalOpen(true)}
            onClosePlayer={handleCloseMusicPlayer}
          />
        ) : undefined
      }
      callOverlayNode={
        activeCall ? (
          <CallModal
            state={state}
            character={activeCall.targetChar || activeChar}
            type={activeCall.type}
            direction={activeCall.direction}
            isMinimized={activeCall.isMinimized}
            floatingPos={state.callFloatingPos}
            onToggleMinimize={() =>
              setActiveCall(prev => (prev ? { ...prev, isMinimized: !prev.isMinimized } : null))
            }
            onFloatingPosChange={pos =>
              setState(prev => ({ ...prev, callFloatingPos: pos }))
            }
            onUpdateCallMusicConfig={partial =>
              setState(prev => ({
                ...prev,
                apiConfig: { ...prev.apiConfig, ...partial },
              }))
            }
            onCallConnected={handleCallConnected}
            onCallTurnsUpdate={handleCallTurnsUpdate}
            onEndCall={handleEndCall}
          />
        ) : undefined
      }
    >
      <audio
        ref={audioRef}
        className="hidden"
        onEnded={() => handleStepMusic(1, true)}
        onTimeUpdate={() => {
          if (!audioRef.current || lyricLines.length === 0) return;
          const t = audioRef.current.currentTime;
          let matched = '';
          for (const item of lyricLines) {
            if (item.timeSec <= t + 0.3) matched = item.text;
            else break;
          }
          if (matched !== currentLyricLine) {
            setCurrentLyricLine(matched);
          }
        }}
      />
      <div className="flex-1 flex flex-col h-full overflow-hidden relative">
        {storageWarning && (
          <div className="bg-amber-50/95 text-amber-800 border-b border-amber-200 px-3 py-1.5 text-[11px] flex items-center justify-between shrink-0 z-30">
            <span className="truncate">手机可用存储空间不足或写入受限，建议在设置中导出备份</span>
            <button
              type="button"
              onClick={() => setStorageWarning(false)}
              className="text-slate-500 hover:text-slate-700 ml-2 shrink-0 cursor-pointer"
            >
              ×
            </button>
          </div>
        )}
        <div
          key={`${wechatTab}-${wechatTab === 'chat' ? activeChatView : 'tab'}`}
          className="flex-1 flex flex-col overflow-hidden"
        >
          {wechatTab === 'chat' && (
            activeChatView === 'list' ? (
              <div
                className="flex-1 flex flex-col overflow-hidden h-full"
                onTouchStart={e => handleHomeLibraryTouchStart(e, 'open')}
                onTouchMove={handleHomeLibraryTouchMove}
                onTouchEnd={handleHomeLibraryTouchEnd}
                onTouchCancel={() => {
                  homeLibrarySwipeRef.current = null;
                  setHomeLibraryDragProgress(null);
                }}
              >
                <CharacterListView
                  characters={visibleCharacters}
                  groups={state.groups || []}
                  messages={state.messages || []}
                  activeCharacterId={state.activeCharacterId}
                  activeGroupId={state.activeGroupId}
                  activeView={activeChatView}
                  theme={state.theme}
                  pendingRepliesByCharId={pendingRepliesByCharId}
                  onSelectCharacter={id => {
                    setState(prev => ({
                      ...prev,
                      activeCharacterId: id,
                      characters: prev.characters.map(c =>
                        c.id === id ? { ...c, hiddenOnHome: false } : c
                      ),
                    }));
                    setActiveChatView('chat');
                  }}
                  onSelectGroup={groupId => {
                    setState(prev => ({
                      ...prev,
                      activeGroupId: groupId,
                      groups: (prev.groups || []).map(g =>
                        g.id === groupId ? { ...g, hiddenOnHome: false } : g
                      ),
                    }));
                    setActiveChatView('group');
                  }}
                  onAddNewCharacter={handleOpenAddNewCharacter}
                  onCreateGroup={() => {
                    setEditingGroup(null);
                    setCreateGroupModalOpen(true);
                  }}
                  onEditCharacter={char => {
                    setCharacterToEdit(char);
                    setActiveSettingsTab('character');
                  }}
                  onEditGroup={grp => {
                    setEditingGroup(grp);
                    setCreateGroupModalOpen(true);
                  }}
                  onHideCharacter={handleHideCharacter}
                  onHideGroup={handleHideGroup}
                  onDeleteCharacter={handleDeleteCharacter}
                  onDeleteGroup={handleDeleteGroup}
                  onClearChatHistory={handleClearChatHistory}
                  onClearGroupHistory={handleClearGroupHistory}
                  onTogglePin={handleTogglePin}
                  onToggleGroupPin={handleToggleGroupPin}
                />
              </div>
            ) : activeChatView === 'group' && activeGroup ? (
              <GroupChatScreen
                state={visibleState}
                group={activeGroup}
                onBackToChatList={() => setActiveChatView('list')}
                onEditGroup={grp => {
                  setEditingGroup(grp);
                  setCreateGroupModalOpen(true);
                }}
                onUpdateGroup={updatedGroup => {
                  setState(prev => ({
                    ...prev,
                    groups: (prev.groups || []).map(g => (g.id === updatedGroup.id ? updatedGroup : g)),
                  }));
                }}
                onUpdateMessages={handleUpdateMessages}
                onUpdateGroupSnippet={handleUpdateGroupSnippet}
                onAddMemoryForChar={handleAddMemoryForChar}
                onOpenRedPacket={msg => setViewingRedPacketMsg(msg)}
                onSendGroupRedPacketDialog={() => setGroupSendRedPacketOpen(true)}
                onAddFavorite={msg => {
                  sounds.playCoin();
                  setState(prev => ({
                    ...prev,
                    favorites: prev.favorites.some(f => f.id === msg.id) ? prev.favorites : [msg, ...prev.favorites],
                  }));
                }}
                onBatchAddFavorites={msgsToAdd => {
                  if (!msgsToAdd.length) return;
                  sounds.playCoin();
                  setState(prev => {
                    const existing = new Set(prev.favorites.map(f => f.id));
                    const fresh = msgsToAdd.filter(m => !existing.has(m.id));
                    return fresh.length ? { ...prev, favorites: [...fresh, ...prev.favorites] } : prev;
                  });
                }}
                onSaveWorkbenchItems={handleSaveWorkbenchItems}
                onOpenWorkbench={() => setHomeLibraryOpen(true)}
                onOpenMusic={() => setMusicModalOpen(true)}
                onAiMusicAction={handleAiMusicAction}
                onAcceptCharacterTransfer={handleAcceptCharacterTransfer}
                onRejectCharacterTransfer={handleRejectCharacterTransfer}
                quotedWorkbenchItem={quotedWorkbenchItem}
                onClearQuotedWorkbenchItem={() => setQuotedWorkbenchItem(null)}
                onTruncateAfterMessage={handleTruncateMessagesAfter}
                onAddCustomMeme={handleAddCustomMeme}
                onDeleteCustomMeme={handleDeleteCustomMeme}
                onUpdateLastUserLocation={handleUpdateLastUserLocation}
                onUpdateApiConfig={handleUpdateApiConfig}
                onOpenApiSettings={() => setActiveSettingsTab('api')}
                onLibraryTouchStart={e => handleHomeLibraryTouchStart(e, 'open')}
                onLibraryTouchMove={handleHomeLibraryTouchMove}
                onLibraryTouchEnd={handleHomeLibraryTouchEnd}
                onLibraryTouchCancel={() => {
                  homeLibrarySwipeRef.current = null;
                  setHomeLibraryDragProgress(null);
                }}
              />
            ) : (
              <ChatScreen
                state={visibleState}
                isReplyPending={Boolean(pendingRepliesByCharId[activeChar.id])}
                externalFallbackNotice={apiFallbackNoticeByCharId[activeChar.id] || null}
                onDismissExternalFallbackNotice={() =>
                  setApiFallbackNoticeByCharId(prev => ({ ...prev, [activeChar.id]: null }))
                }
                onRequestCharacterReply={handleRequestCharacterReply}
                onBackToChatList={() => setActiveChatView('list')}
                onUpdateMessages={handleUpdateMessages}
                onUpdateCharacter={handleUpdateCharacterInline}
                onAddMemory={handleAddMemory}
                onOpenSettings={() => {
                  setCharacterToEdit(activeChar);
                  setActiveSettingsTab('character');
                }}
                onStartCall={type => {
                  sounds.unlockAudio();
                  setActiveCall({
                    type,
                    direction: 'outgoing',
                    targetChar: activeChar,
                    isMinimized: false,
                  });
                }}
                onOpenTransfer={() => setTransferModalOpen(true)}
                onOpenRedPacket={msg => setViewingRedPacketMsg(msg)}
                onSendRedPacketDialog={() => setSendRedPacketModalOpen(true)}
                onAddFavorite={msg => {
                  sounds.playCoin();
                  setState(prev => ({
                    ...prev,
                    favorites: prev.favorites.some(f => f.id === msg.id) ? prev.favorites : [msg, ...prev.favorites],
                  }));
                }}
                onBatchAddFavorites={msgsToAdd => {
                  if (!msgsToAdd.length) return;
                  sounds.playCoin();
                  setState(prev => {
                    const existing = new Set(prev.favorites.map(f => f.id));
                    const fresh = msgsToAdd.filter(m => !existing.has(m.id));
                    return fresh.length ? { ...prev, favorites: [...fresh, ...prev.favorites] } : prev;
                  });
                }}
                onUpdateCharacterSnippet={(lastMsg, charId) => handleUpdateCharacterSnippet(lastMsg, charId || activeChar.id)}
                onSaveWorkbenchItems={handleSaveWorkbenchItems}
                onOpenWorkbench={() => setHomeLibraryOpen(true)}
                onOpenMusic={() => setMusicModalOpen(true)}
                onAiMusicAction={handleAiMusicAction}
                onReinforceMemoryIds={handleReinforceMemories}
                onAcceptCharacterTransfer={handleAcceptCharacterTransfer}
                onRejectCharacterTransfer={handleRejectCharacterTransfer}
                quotedWorkbenchItem={quotedWorkbenchItem}
                onClearQuotedWorkbenchItem={() => setQuotedWorkbenchItem(null)}
                onSwipeMessage={handleSwipeMessage}
                onPostCharacterMomentFromChat={handleCharacterPostMomentFromChat}
                onAttachMomentImage={handleAttachMomentImage}
                onDeleteCharacterMomentFromChat={handleDeleteCharacterMomentFromChat}
                onTruncateAfterMessage={handleTruncateMessagesAfter}
                onAddCustomMeme={handleAddCustomMeme}
                onDeleteCustomMeme={handleDeleteCustomMeme}
                onUpdateLastUserLocation={handleUpdateLastUserLocation}
                onUpdateApiConfig={handleUpdateApiConfig}
                onOpenApiSettings={() => setActiveSettingsTab('api')}
                onLibraryTouchStart={e => handleHomeLibraryTouchStart(e, 'open')}
                onLibraryTouchMove={handleHomeLibraryTouchMove}
                onLibraryTouchEnd={handleHomeLibraryTouchEnd}
                onLibraryTouchCancel={() => {
                  homeLibrarySwipeRef.current = null;
                  setHomeLibraryDragProgress(null);
                }}
              />
            )
          )}

          {wechatTab === 'contacts' && (
            <ContactsScreen
              character={activeChar}
              characters={visibleCharacters}
              groups={state.groups || []}
              callRecords={state.callRecords}
              memories={state.memories}
              theme={state.theme}
              onStartChat={charId => {
                if (charId) {
                  setState(prev => ({
                    ...prev,
                    activeCharacterId: charId,
                    characters: prev.characters.map(c =>
                      c.id === charId ? { ...c, hiddenOnHome: false } : c
                    ),
                  }));
                }
                setWechatTab('chat');
                setActiveChatView('chat');
              }}
              onSelectGroup={groupId => {
                setState(prev => ({
                  ...prev,
                  activeGroupId: groupId,
                  groups: (prev.groups || []).map(g =>
                    g.id === groupId ? { ...g, hiddenOnHome: false } : g
                  ),
                }));
                setWechatTab('chat');
                setActiveChatView('group');
              }}
              onCreateGroup={() => {
                setEditingGroup(null);
                setCreateGroupModalOpen(true);
              }}
              onStartCall={(type, char) => {
                sounds.unlockAudio();
                setActiveCall({
                  type,
                  direction: 'outgoing',
                  targetChar: char || activeChar,
                  isMinimized: false,
                });
              }}
              onDeleteCharacter={handleDeleteCharacter}
              onEditCharacter={char => {
                setCharacterToEdit(char);
                setActiveSettingsTab('character');
              }}
              onAddNewCharacter={handleOpenAddNewCharacter}
              onDeleteCallRecord={handleDeleteCallRecord}
              onClearCallRecords={handleClearCallRecords}
            />
          )}

          {wechatTab === 'discover' && (
            <MomentsScreen
              state={visibleState}
              onUpdateMoments={handleUpdateMoments}
              onCharacterPostMoment={handleCharacterPostMoment}
              onUpdateMomentsCover={imageUrl =>
                setState(prev => ({ ...prev, momentsCoverImage: imageUrl }))
              }
            />
          )}

          {wechatTab === 'me' && (
            <MeScreen
              state={visibleState}
              onUpdateUserProfile={userProfile => setState(prev => ({ ...prev, userProfile }))}
              onUpdateApiConfig={partial => handleUpdateApiConfig(partial)}
              onOpenSettingsTab={tab => {
                if (tab === 'character') {
                  if (visibleCharacters.length > 0) {
                    setCharacterToEdit(activeChar);
                  } else {
                    handleOpenAddNewCharacter();
                    return;
                  }
                }
                setActiveSettingsTab(tab);
              }}
            />
          )}
        </div>

        <TabBar
          activeTab={wechatTab}
          onTabChange={handleTabChange}
          unreadCount={0}
          momentsHasNew={false}
          theme={state.theme}
        />
      </div>

      {activeSettingsTab && (
        <SettingsModal
          tab={activeSettingsTab}
          state={visibleState}
          characterToEdit={characterToEdit || activeChar}
          onClose={() => {
            setActiveSettingsTab(null);
            setCharacterToEdit(null);
          }}
          onUpdateCharacter={handleSaveCharacter}
          onDeleteCharacter={handleDeleteCharacter}
          onUpdateMemories={mems => setState(prev => ({ ...prev, memories: mems }))}
          onUpdateWorldBook={entries => setState(prev => ({ ...prev, worldBook: entries }))}
          onImportWorldBookEntries={handleImportWorldBookEntries}
          onUpdateApiConfig={cfg => handleUpdateApiConfig(cfg)}
          onUpdateTheme={th => {
            const stamped: ThemeColors = {
              ...materializeThemeComponents(th),
              updatedAt: Date.now(),
            };
            syncThemeFastCache(stamped);
            setState(prev => {
              const next = { ...prev, theme: stamped };
              stateRef.current = next;
              void saveAppStateAsync(next);
              return next;
            });
          }}
          onUpdateBootSplash={bootSplash => {
            const stamped: BootSplashConfig = {
              ...bootSplash,
              logoTransparentMigrated: true,
              updatedAt: Date.now(),
            };
            syncBootSplashFastCache(stamped);
            setState(prev => {
              const next = { ...prev, bootSplash: stamped };
              stateRef.current = next;
              void saveAppStateAsync(next);
              return next;
            });
          }}
          onPreviewBootSplash={cfg => setPreviewBootSplash({ cfg, nonce: Date.now() })}
          onRestoreState={restored => {
            const normalizedTheme = materializeThemeComponents(restored.theme);
            const next = { ...restored, theme: normalizedTheme };
            syncBootSplashFastCache(next.bootSplash);
            syncThemeFastCache(normalizedTheme);
            stateRef.current = next;
            void saveAppStateAsync(next);
            setState(next);
          }}
          onUpdateWallet={(walletBalance, tx) =>
            setState(prev => ({
              ...prev,
              walletBalance,
              walletTransactions: [tx, ...prev.walletTransactions],
            }))
          }
          onDepositLingqiantong={handleDepositLingqiantong}
          onWithdrawLingqiantong={handleWithdrawLingqiantong}
          onUpdateLingqiantongConfig={handleUpdateLingqiantongConfig}
          onDeleteWalletTransaction={id =>
            setState(prev => ({
              ...prev,
              walletTransactions: prev.walletTransactions.filter(tx => tx.id !== id),
            }))
          }
          onDeleteLqtTransaction={id =>
            setState(prev =>
              prev.lingqiantong
                ? {
                    ...prev,
                    lingqiantong: {
                      ...prev.lingqiantong,
                      transactions: prev.lingqiantong.transactions.filter(tx => tx.id !== id),
                    },
                  }
                : prev
            )
          }
          onClearWalletTransactions={() =>
            setState(prev => ({
              ...prev,
              walletTransactions: [],
            }))
          }
          onRemoveFavorite={id =>
            setState(prev => ({
              ...prev,
              favorites: prev.favorites.filter(f => f.id !== id),
            }))
          }
          onApplyCustomCss={css =>
            setState(prev => ({ ...prev, appliedWorkbenchCss: css }))
          }
          onResetThemeAndCss={() => {
            const stamped: ThemeColors = {
              ...materializeThemeComponents(defaultTheme),
              updatedAt: Date.now(),
            };
            syncThemeFastCache(stamped);
            setState(prev => {
              const next = { ...prev, theme: stamped, appliedWorkbenchCss: '' };
              stateRef.current = next;
              void saveAppStateAsync(next);
              return next;
            });
          }}
          onAddWorkbenchItem={item =>
            setState(prev => ({
              ...prev,
              workbenchItems: [item, ...(prev.workbenchItems || [])],
            }))
          }
          onRenameWorkbenchItem={(id, nextTitle) =>
            setState(prev => ({
              ...prev,
              workbenchItems: (prev.workbenchItems || []).map(it =>
                it.id === id ? { ...it, title: nextTitle } : it
              ),
            }))
          }
          onToggleWorkbenchApplied={(id, applied) =>
            setState(prev => ({
              ...prev,
              workbenchItems: (prev.workbenchItems || []).map(it =>
                it.id === id ? { ...it, applied } : it
              ),
            }))
          }
          onDeleteWorkbenchItem={id =>
            setState(prev => ({
              ...prev,
              pinnedWidgetId: prev.pinnedWidgetId === id ? undefined : prev.pinnedWidgetId,
              workbenchItems: (prev.workbenchItems || []).filter(it => it.id !== id),
            }))
          }
          onTogglePinWidget={handleTogglePinWidget}
          onReferenceWorkbenchToChat={item => {
            setQuotedWorkbenchItem(item);
            setActiveSettingsTab(null);
            setWechatTab('chat');
            setActiveChatView('chat');
          }}
        />
      )}

      {/* 未眠首页 / 聊天页左向右滑出的「库」抽屉（锁定时保持挂载在屏外，避免重开白屏闪烁） */}
      {(homeLibraryOpen || homeLibraryDragProgress !== null || (novelReaderLocked && novelReaderOpen) || (coWriteLocked && coWriteOpen) || (tarotLocked && tarotOpen) || (browserLocked && browserOpen)) && (() => {
        const isLibVisible = homeLibraryOpen || homeLibraryDragProgress !== null;
        const progress = homeLibraryDragProgress !== null ? homeLibraryDragProgress : homeLibraryOpen ? 1 : 0;
        const isDragging = homeLibraryDragProgress !== null;
        const libDrawerRadius = state.theme.components?.homeLibraryDrawer?.radiusPx ?? 24;
        return (
          <div
            className={`fixed inset-0 z-[75] flex justify-start overflow-hidden ${
              isLibVisible ? '' : 'pointer-events-none'
            }`}
            aria-hidden={!isLibVisible}
          >
            {/* 右侧半透遮罩，点击收起 */}
            <div
              className={`absolute inset-0 bg-slate-900/35 ${
                isLibVisible ? 'backdrop-blur-[2px]' : 'pointer-events-none'
              }`}
              style={{
                opacity: progress,
                transition: isDragging ? 'none' : 'opacity 220ms ease',
              }}
              onClick={closeHomeLibrary}
            />
            {/* 左侧延伸滑出的库面板（左/上/下边缘完全零缝隙） */}
            <div
              className={`relative z-10 h-full w-[88vw] max-w-[360px] m-0 p-0 shadow-2xl overflow-hidden flex flex-col ${
                isLibVisible ? '' : 'pointer-events-none'
              }`}
              style={{
                top: 0,
                left: 0,
                bottom: 0,
                borderTopLeftRadius: '0px',
                borderBottomLeftRadius: '0px',
                borderTopRightRadius: `${libDrawerRadius}px`,
                borderBottomRightRadius: `${libDrawerRadius}px`,
                transform:
                  isDragging || progress !== 1
                    ? `translate3d(${(progress - 1) * 100}%, 0, 0)`
                    : 'none',
                willChange: isDragging || progress !== 1 ? 'transform' : 'auto',
                transition: isDragging ? 'none' : 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
              onTouchStart={e => handleHomeLibraryTouchStart(e, 'close')}
              onTouchMove={handleHomeLibraryTouchMove}
              onTouchEnd={handleHomeLibraryTouchEnd}
              onTouchCancel={() => {
                homeLibrarySwipeRef.current = null;
                setHomeLibraryDragProgress(null);
              }}
            >
              <WorkbenchView
                state={state}
                isDrawerOpen={homeLibraryOpen}
                onApplyTheme={th => {
                  const stamped: ThemeColors = {
                    ...materializeThemeComponents(th),
                    updatedAt: Date.now(),
                  };
                  syncThemeFastCache(stamped);
                  setState(prev => {
                    const next = { ...prev, theme: stamped };
                    stateRef.current = next;
                    void saveAppStateAsync(next);
                    return next;
                  });
                }}
                onApplyCustomCss={css =>
                  setState(prev => ({ ...prev, appliedWorkbenchCss: css }))
                }
                onResetThemeAndCss={() => {
                  const stamped: ThemeColors = {
                    ...materializeThemeComponents(defaultTheme),
                    updatedAt: Date.now(),
                  };
                  syncThemeFastCache(stamped);
                  setState(prev => {
                    const next = { ...prev, theme: stamped, appliedWorkbenchCss: '' };
                    stateRef.current = next;
                    void saveAppStateAsync(next);
                    return next;
                  });
                }}
                onAddItem={item =>
                  setState(prev => ({
                    ...prev,
                    workbenchItems: [item, ...(prev.workbenchItems || [])],
                  }))
                }
                onRenameItem={(id, nextTitle) =>
                  setState(prev => ({
                    ...prev,
                    workbenchItems: (prev.workbenchItems || []).map(it =>
                      it.id === id ? { ...it, title: nextTitle } : it
                    ),
                  }))
                }
                onToggleItemApplied={(id, applied) =>
                  setState(prev => ({
                    ...prev,
                    workbenchItems: (prev.workbenchItems || []).map(it =>
                      it.id === id ? { ...it, applied } : it
                    ),
                  }))
                }
                onDeleteItem={id =>
                  setState(prev => ({
                    ...prev,
                    pinnedWidgetId: prev.pinnedWidgetId === id ? undefined : prev.pinnedWidgetId,
                    workbenchItems: (prev.workbenchItems || []).filter(it => it.id !== id),
                  }))
                }
                onTogglePinWidget={handleTogglePinWidget}
                onReferenceToChat={item => {
                  setQuotedWorkbenchItem(item);
                  setHomeLibraryOpen(false);
                  setWechatTab('chat');
                  setActiveChatView('chat');
                }}
                onClose={closeHomeLibrary}
                novelReaderOpen={novelReaderOpen}
                onSetNovelReaderOpen={setNovelReaderOpen}
                novelReaderLocked={novelReaderLocked}
                onToggleNovelReaderLocked={toggleNovelReaderLocked}
                coWriteOpen={coWriteOpen}
                onSetCoWriteOpen={setCoWriteOpen}
                coWriteLocked={coWriteLocked}
                onToggleCoWriteLocked={toggleCoWriteLocked}
                tarotOpen={tarotOpen}
                onSetTarotOpen={setTarotOpen}
                tarotLocked={tarotLocked}
                onToggleTarotLocked={toggleTarotLocked}
                browserOpen={browserOpen}
                onSetBrowserOpen={setBrowserOpen}
                browserLocked={browserLocked}
                onToggleBrowserLocked={toggleBrowserLocked}
                motionCuesConfig={motionCuesConfig}
                onChangeMotionCuesConfig={handleChangeMotionCuesConfig}
              />
            </div>
          </div>
        );
      })()}

      {viewingRedPacketMsg && (() => {
        const rpOwnerId = viewingRedPacketMsg.senderCharacterId || viewingRedPacketMsg.characterId;
        const rpOwnerChar = (rpOwnerId ? state.characters.find(c => c.id === rpOwnerId) : undefined) || activeChar;
        return (
          <RedPacketModal
            message={viewingRedPacketMsg}
            character={rpOwnerChar}
            theme={state.theme}
            onOpenRedPacket={handleOpenRedPacket}
            onRejectRedPacket={handleRejectRedPacket}
            onClose={() => setViewingRedPacketMsg(null)}
          />
        );
      })()}

      {sendRedPacketModalOpen && (
        <SendRedPacketModal
          character={activeChar}
          currentBalance={state.walletBalance}
          lingqiantongBalance={state.lingqiantong?.balance || 0}
          onSendRedPacket={handleSendRedPacket}
          onClose={() => setSendRedPacketModalOpen(false)}
        />
      )}

      {groupSendRedPacketOpen && activeGroup && (
        <SendRedPacketModal
          character={{ ...activeChar, name: activeGroup.name }}
          currentBalance={state.walletBalance}
          lingqiantongBalance={state.lingqiantong?.balance || 0}
          onSendRedPacket={handleSendGroupRedPacket}
          onClose={() => setGroupSendRedPacketOpen(false)}
        />
      )}

      {transferModalOpen && (
        <TransferModal
          character={activeChar}
          currentBalance={state.walletBalance}
          lingqiantongBalance={state.lingqiantong?.balance || 0}
          onSendTransfer={handleSendTransfer}
          onClose={() => setTransferModalOpen(false)}
        />
      )}

      {createGroupModalOpen && (
        <CreateGroupModal
          characters={visibleCharacters}
          editingGroup={editingGroup}
          theme={state.theme}
          onSave={handleSaveGroup}
          onClose={() => {
            setCreateGroupModalOpen(false);
            setEditingGroup(null);
          }}
        />
      )}

      {musicModalOpen && (
        <MusicModal
          characterName={
            activeChatView === 'group' && activeGroup
              ? activeGroup.name
              : activeChar.name || 'TA'
          }
          playlist={state.musicPlaylist || []}
          currentTrack={currentTrack}
          isPlaying={isMusicPlaying}
          kugouAuth={state.kugouAuth}
          theme={state.theme}
          onUpdateKugouAuth={kugouAuth => setState(prev => ({ ...prev, kugouAuth }))}
          onPlayTrack={(track, announce) => handlePlayTrack(track, announce)}
          onAddToPlaylist={track =>
            setState(prev => ({
              ...prev,
              musicPlaylist: (prev.musicPlaylist || []).some(t => t.id === track.id)
                ? prev.musicPlaylist
                : [track, ...(prev.musicPlaylist || [])],
            }))
          }
          onRemoveFromPlaylist={trackId =>
            setState(prev => ({
              ...prev,
              musicPlaylist: (prev.musicPlaylist || []).filter(t => t.id !== trackId),
            }))
          }
          onHotTracksLoaded={handleHotTracksLoaded}
          onClose={() => setMusicModalOpen(false)}
        />
      )}
    </PhoneFrame>
    {appToast && (
      <div className="pointer-events-none fixed top-14 left-1/2 -translate-x-1/2 z-[200] max-w-[88vw] sm:max-w-[380px] px-3.5 py-2 rounded-2xl bg-slate-900/90 text-white text-[12px] font-medium shadow-lg backdrop-blur-md text-center animate-pop-in">
        {appToast}
      </div>
    )}
    <BootSplashOverlay config={state.bootSplash} />
    {previewBootSplash && (
      <BootSplashOverlay
        key={previewBootSplash.nonce}
        config={previewBootSplash.cfg}
        forceShow
        onComplete={() => setPreviewBootSplash(null)}
      />
    )}
    <MotionCuesOverlay config={motionCuesConfig} />
    </>
  );
}
