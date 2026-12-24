import React from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft, Sparkles, Shuffle, RotateCcw, BookOpen, History,
  Download, Search, Trash2, Check, Copy, X, Image as ImageIcon,
  Loader2, Eye, Lock, Unlock, Scissors, Layers
} from 'lucide-react';
import { AppState } from '../types';
import {
  ACE_FILTER_OPTIONS,
  ARCANA_TABS,
  BUILT_IN_TAROT_SPREADS,
  DEFAULT_LITHA_DECK,
  DEFAULT_TAROT_SETTINGS,
  DrawnTarotCard,
  LITHA_DECK_VERSION,
  LITHA_SUIT_INFO,
  TarotArcana,
  TarotCard,
  TarotReadingRecord,
  TarotSettingsMeta,
  TarotSpread,
} from '../data/lithaTarotDeck';
import {
  buildTarotAiPrompt,
  createDrawnCard,
  cutDeckThreePilesWithOrder,
  deleteTarotReading,
  drawTarotCards,
  exportTarotDeckJson,
  isDeckVersionOutdated,
  loadTarotDeck,
  loadTarotHistory,
  loadTarotSettings,
  saveTarotCard,
  saveTarotReading,
  saveTarotSettings,
  shuffleCardsSecure,
} from '../utils/tarotStorage';
import { performLlmRequest } from '../utils/ai';
import { compressImageFile } from '../utils/storage';
import { copyTextToClipboard, saveExportFile } from '../utils/deviceTransfer';
import { useBackHandler } from '../utils/backNav';
import { RitualViewStage, TarotRitualStage } from './TarotRitualStage';

interface Props {
  state: AppState;
  isActive?: boolean;
  locked?: boolean;
  onToggleLock?: () => void;
  onExitDrawer?: () => void;
  onClose: () => void;
}

type TarotTab = 'draw' | 'deck' | 'history';

const FOCUS_PRESETS = ['感情', '事业', '人际', '成长', '财运', '抉择'];

const SUIT_GLYPH: Record<TarotArcana, string> = {
  major: '✦',
  cups: '🜄',
  pentacles: '🜃',
  swords: '🜁',
  wands: '🜂',
};

function formatDateTime(ts: number): string {
  const d = new Date(ts);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day} ${hh}:${mm}`;
}

function renderReadingSections(text: string): Array<{ title: string; body: string }> {
  const cleaned = text.trim();
  if (!cleaned) return [];
  const parts = cleaned.split(/\n(?=##\s+)/);
  const sections: Array<{ title: string; body: string }> = [];
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const match = trimmed.match(/^##\s+([^\n]+)\n?([\s\S]*)$/);
    if (match) {
      sections.push({ title: match[1].trim(), body: match[2].trim() });
    } else {
      sections.push({ title: '解读正文', body: trimmed });
    }
  }
  return sections;
}

/** 轻量无模糊塔罗牌背（优先使用整套共享上传的背面图） */
const TarotCardBack: React.FC<{
  slotIndex?: number;
  cardBackUrl?: string;
  tiny?: boolean;
}> = ({ slotIndex, cardBackUrl, tiny = false }) => {
  if (cardBackUrl) {
    return (
      <div className="relative w-full h-full rounded-[10px] overflow-hidden border border-[#d8bd84]/65 bg-[#1b2234] select-none">
        <img
          src={cardBackUrl}
          alt="卡牌背面"
          className="w-full h-full object-cover"
          loading="lazy"
        />
        {typeof slotIndex === 'number' && !tiny && (
          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/55 text-[#f6e3b4] text-[9px] font-semibold tabular-nums leading-none">
            {slotIndex}
          </span>
        )}
      </div>
    );
  }
  return (
    <div
      className="relative w-full h-full rounded-[10px] overflow-hidden flex flex-col items-center justify-center border border-[#d8bd84]/60 select-none"
      style={{
        background: 'linear-gradient(155deg, #1b2234 0%, #2b2440 52%, #171c29 100%)',
        color: '#e8cf95',
      }}
    >
      <div
        className={`absolute ${tiny ? 'inset-[2px] rounded-[7px]' : 'inset-[4px] rounded-[8px]'} border border-[#d8bd84]/35 pointer-events-none`}
      />
      <span className={tiny ? 'text-[10px] leading-none' : 'text-base leading-none'}>✦</span>
      {typeof slotIndex === 'number' && !tiny && (
        <span className="text-[10px] mt-1 tracking-[0.14em] text-[#e8cf95]/85 tabular-nums">
          {slotIndex}
        </span>
      )}
    </div>
  );
};

/** 轻量无模糊塔罗牌面 */
const TarotCardFace: React.FC<{
  card: {
    nameCn: string;
    nameEn: string;
    arcana: TarotArcana;
    isReversed?: boolean;
  };
  imageUrl?: string;
  compact?: boolean;
}> = ({ card, imageUrl, compact = false }) => {
  const isRev = Boolean(card.isReversed);
  return (
    <div
      className="relative w-full h-full rounded-[10px] overflow-hidden border border-[#b99b62]/65 bg-[#faf6ee] text-[#2b2620] flex flex-col items-center justify-center select-none"
    >
      {imageUrl ? (
        <img
          src={imageUrl}
          alt={card.nameCn}
          className={`w-full h-full object-cover ${isRev ? 'rotate-180' : ''}`}
          loading="lazy"
        />
      ) : (
        <div
          className={`w-full h-full flex flex-col items-center justify-center text-center px-1 ${
            isRev ? 'rotate-180' : ''
          }`}
          style={{
            background: 'linear-gradient(165deg, #fbf7ef 0%, #f1e6d2 100%)',
          }}
        >
          <span className={compact ? 'text-xs text-[#8f6c31]' : 'text-base text-[#8f6c31]'}>
            {SUIT_GLYPH[card.arcana]}
          </span>
          <span
            className={`font-semibold text-[#2e261c] leading-tight mt-0.5 line-clamp-2 ${
              compact ? 'text-[9.5px]' : 'text-[11px]'
            }`}
          >
            {card.nameCn}
          </span>
          {!compact && (
            <span className="text-[8px] text-[#786a56] leading-tight mt-0.5 line-clamp-1 px-0.5">
              {card.nameEn}
            </span>
          )}
        </div>
      )}
      {isRev && (
        <span className="absolute top-1 right-1 px-1 py-0.5 rounded bg-[#8c3d32]/90 text-white text-[8px] font-semibold leading-none">
          逆
        </span>
      )}
    </div>
  );
};

export const TarotView: React.FC<Props> = ({
  state,
  isActive = true,
  locked = false,
  onToggleLock,
  onExitDrawer,
  onClose,
}) => {
  const [activeTab, setActiveTab] = React.useState<TarotTab>('draw');
  const [deck, setDeck] = React.useState<TarotCard[]>(() => DEFAULT_LITHA_DECK);
  const [settings, setSettings] = React.useState<TarotSettingsMeta>(DEFAULT_TAROT_SETTINGS);
  const [history, setHistory] = React.useState<TarotReadingRecord[]>([]);
  const [loading, setLoading] = React.useState(true);

  // 抽牌状态
  const [spreadId, setSpreadId] = React.useState<string>(DEFAULT_TAROT_SETTINGS.lastSpreadId);
  const [significatorId, setSignificatorId] = React.useState<string>('');
  const [question, setQuestion] = React.useState('');
  const [background, setBackground] = React.useState('');
  const [focus, setFocus] = React.useState('');
  const [showBgFields, setShowBgFields] = React.useState(false);

  // 仪式阶段：待机 -> 手滑搓牌洗牌 -> 三堆切牌动画 -> 全量扇形抽牌
  const [ritualStage, setRitualStage] = React.useState<RitualViewStage>('idle');
  const [cutOrder, setCutOrder] = React.useState<[number, number, number]>([0, 1, 2]);
  const [fanPool, setFanPool] = React.useState<TarotCard[]>([]);
  const [drawnCards, setDrawnCards] = React.useState<DrawnTarotCard[]>([]);
  const [flippedSlots, setFlippedSlots] = React.useState<Record<number, boolean>>({});
  const [peekCard, setPeekCard] = React.useState<DrawnTarotCard | null>(null);

  // AI 解读状态
  const [aiReading, setAiReading] = React.useState('');
  const [aiLoading, setAiLoading] = React.useState(false);
  const [aiError, setAiError] = React.useState('');
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // 牌库状态
  const [arcanaFilter, setArcanaFilter] = React.useState<'all' | TarotArcana>('all');
  const [deckSearch, setDeckSearch] = React.useState('');
  const [editingCard, setEditingCard] = React.useState<TarotCard | null>(null);
  const [editDraft, setEditDraft] = React.useState<TarotCard | null>(null);

  // 历史状态
  const [selectedRecord, setSelectedRecord] = React.useState<TarotReadingRecord | null>(null);

  const cardFaceInputRef = React.useRef<HTMLInputElement | null>(null);
  const cardBackInputRef = React.useRef<HTMLInputElement | null>(null);
  const toastTimerRef = React.useRef<number | null>(null);

  const showNotice = React.useCallback((type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setNotice(null), 2600);
  }, []);

  React.useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const loadedSettings = await loadTarotSettings();
        const needsRefresh = isDeckVersionOutdated(loadedSettings);
        const [loadedDeck, loadedHistory] = await Promise.all([
          loadTarotDeck(needsRefresh),
          loadTarotHistory(),
        ]);
        if (!mounted) return;
        let nextSettings = loadedSettings;
        if (needsRefresh) {
          nextSettings = { ...loadedSettings, deckVersion: LITHA_DECK_VERSION };
          await saveTarotSettings(nextSettings);
        }
        const validSpreadId = BUILT_IN_TAROT_SPREADS.some(s => s.id === nextSettings.lastSpreadId)
          ? nextSettings.lastSpreadId
          : BUILT_IN_TAROT_SPREADS[0].id;
        setDeck(loadedDeck);
        setSettings({ ...nextSettings, lastSpreadId: validSpreadId });
        setSpreadId(validSpreadId);
        setHistory(loadedHistory);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const currentSpread: TarotSpread = React.useMemo(() => {
    return BUILT_IN_TAROT_SPREADS.find(s => s.id === spreadId) || BUILT_IN_TAROT_SPREADS[0];
  }, [spreadId]);

  const deckById = React.useMemo(() => {
    const m = new Map<string, TarotCard>();
    for (const c of deck) m.set(c.id, c);
    return m;
  }, [deck]);

  const significatorCard = React.useMemo(
    () => (significatorId ? deckById.get(significatorId) || null : null),
    [significatorId, deckById]
  );

  const drawPool = React.useMemo(() => {
    if (!significatorId) return deck;
    return deck.filter(c => c.id !== significatorId);
  }, [deck, significatorId]);

  const flippedCount = React.useMemo(
    () => drawnCards.filter(c => flippedSlots[c.slotIndex]).length,
    [drawnCards, flippedSlots]
  );

  const allSpreadDealt = drawnCards.length === currentSpread.cardCount && currentSpread.cardCount > 0;
  const allFlipped = allSpreadDealt && flippedCount === drawnCards.length;

  const suitStats = React.useMemo(() => {
    const counts: Record<TarotArcana, number> = {
      major: 0, cups: 0, pentacles: 0, swords: 0, wands: 0,
    };
    for (const c of drawnCards) counts[c.arcana] += 1;
    return counts;
  }, [drawnCards]);

  // 硬件返回键与侧边栏返回支持（高于库抽屉优先级 55，未锁定时逐级回到库列表）
  useBackHandler(isActive, () => {
    if (peekCard) { setPeekCard(null); return; }
    if (editingCard) { setEditingCard(null); setEditDraft(null); return; }
    if (selectedRecord) { setSelectedRecord(null); return; }
    if (locked && onExitDrawer) { onExitDrawer(); return; }
    onClose();
  }, 94);

  const updateSettings = React.useCallback(async (patch: Partial<TarotSettingsMeta>) => {
    setSettings(prev => {
      const next = { ...prev, ...patch };
      void saveTarotSettings(next);
      return next;
    });
  }, []);

  const resetCurrentSpread = React.useCallback(() => {
    setDrawnCards([]);
    setFlippedSlots({});
    setAiReading('');
    setAiError('');
    setPeekCard(null);
  }, []);

  const handleSpreadChange = (id: string) => {
    setSpreadId(id);
    resetCurrentSpread();
    setRitualStage('idle');
    setFanPool([]);
    void updateSettings({ lastSpreadId: id });
  };

  const handleSignificatorChange = (id: string) => {
    setSignificatorId(id);
    resetCurrentSpread();
    setRitualStage('idle');
    setFanPool([]);
  };

  const handleShuffle = () => {
    const shuffled = shuffleCardsSecure(drawPool);
    setFanPool(shuffled);
    resetCurrentSpread();
    setRitualStage('shuffling');
  };

  const handleMixStep = React.useCallback(() => {
    setFanPool(prev => {
      const source = prev.length > 0 ? prev : drawPool;
      return shuffleCardsSecure(source);
    });
  }, [drawPool]);

  const handleCutDeck = () => {
    const base = fanPool.length > 0 ? fanPool : shuffleCardsSecure(drawPool);
    const { cards: cut, order } = cutDeckThreePilesWithOrder(base);
    setCutOrder(order);
    setFanPool(cut);
    resetCurrentSpread();
    setRitualStage('cutting');
  };

  const handleCutComplete = React.useCallback(() => {
    setRitualStage('fan');
    showNotice('ok', '切牌合并完成，左右滑动浏览全部牌并点牌背抽牌');
  }, [showNotice]);

  const handlePickFromFan = (card: TarotCard) => {
    if (drawnCards.length >= currentSpread.cardCount) return;
    const slot = currentSpread.slots[drawnCards.length];
    const picked = createDrawnCard(card, slot, true);
    setDrawnCards(prev => [...prev, picked]);
    setFanPool(prev => prev.filter(c => c.id !== card.id));
    setAiReading('');
    setAiError('');
  };

  const handleAutoDeal = () => {
    const remainingSlots = currentSpread.slots.slice(drawnCards.length);
    if (drawnCards.length > 0 && remainingSlots.length > 0 && fanPool.length >= remainingSlots.length) {
      // 补齐剩余牌位（逆位默认开启）
      const extra = remainingSlots.map((slot, idx) =>
        createDrawnCard(fanPool[idx], slot, true)
      );
      setDrawnCards(prev => [...prev, ...extra]);
      const usedIds = new Set(extra.map(e => e.cardId));
      setFanPool(prev => prev.filter(c => !usedIds.has(c.id)));
      return;
    }
    const drawn = drawTarotCards(drawPool, currentSpread, true);
    setDrawnCards(drawn);
    setFlippedSlots({});
    setAiReading('');
    setAiError('');
    setFanPool([]);
    setRitualStage('idle');
    showNotice('ok', `已铺开「${currentSpread.name}」，点击牌背逐张翻面`);
  };

  const handleCardSlotClick = (card: DrawnTarotCard) => {
    if (!flippedSlots[card.slotIndex]) {
      setFlippedSlots(prev => ({ ...prev, [card.slotIndex]: true }));
      return;
    }
    setPeekCard(card);
  };

  const handleFlipAll = () => {
    const next: Record<number, boolean> = {};
    for (const c of drawnCards) next[c.slotIndex] = true;
    setFlippedSlots(next);
  };

  const handleCoverAll = () => {
    setFlippedSlots({});
  };

  const handleCopyText = async (key: string, text: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(k => (k === key ? null : k)), 1800);
    }
  };

  const handleGenerateAi = async () => {
    if (!allFlipped) {
      showNotice('err', '请先将牌阵上的所有牌翻面后再解析');
      return;
    }
    if (!state.apiConfig?.chatEndpoint || !state.apiConfig?.apiKey || !state.apiConfig?.modelName) {
      setAiError('请先在主界面 API 设置中配置接口地址、密钥与模型。');
      return;
    }
    setAiLoading(true);
    setAiError('');
    setAiReading('');
    try {
      const { system, user } = buildTarotAiPrompt({
        spread: currentSpread,
        drawnCards,
        question,
        background,
        focus,
        significatorCard,
      });
      const result = await performLlmRequest(
        state.apiConfig.chatEndpoint,
        state.apiConfig.apiType || 'openai',
        state.apiConfig.modelName,
        state.apiConfig.apiKey,
        [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        { temperature: 0.65, maxTokens: 2800, stripThoughtTags: true },
        120000
      );
      const cleaned = (result || '').trim();
      if (!cleaned) {
        setAiError('AI 未返回解读内容，请稍后重试。');
        return;
      }
      setAiReading(cleaned);
      const record: TarotReadingRecord = {
        id: `tarot_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        createdAt: Date.now(),
        spreadId: currentSpread.id,
        spreadName: currentSpread.name,
        question: question.trim(),
        background: background.trim(),
        focus: focus.trim(),
        allowReversed: true,
        significatorCardId: significatorCard?.id,
        significatorLabel: significatorCard ? `${significatorCard.nameCn}（${significatorCard.nameEn}）` : undefined,
        drawnCards,
        aiReading: cleaned,
        modelUsed: state.apiConfig.modelName,
      };
      await saveTarotReading(record);
      setHistory(prev => [record, ...prev]);
      showNotice('ok', '解读已生成并存入历史');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : '解读请求失败，请检查网络或 API 设置。');
    } finally {
      setAiLoading(false);
    }
  };

  const handleUploadCardBack = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 720, 0.84);
      await updateSettings({ cardBackUrl: dataUrl });
      showNotice('ok', '已更新整套卡牌背面图');
    } catch {
      showNotice('err', '背面图片处理失败，请换一张图片重试');
    }
  };

  const handleUploadCardFace = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editDraft) return;
    try {
      const dataUrl = await compressImageFile(file, 720, 0.84);
      setEditDraft(prev => (prev ? { ...prev, imageUrl: dataUrl } : prev));
    } catch {
      showNotice('err', '牌面图片处理失败');
    }
  };

  const handleSaveCardEdit = async () => {
    if (!editDraft) return;
    await saveTarotCard(editDraft);
    setDeck(prev => prev.map(c => (c.id === editDraft.id ? editDraft : c)));
    setEditingCard(null);
    setEditDraft(null);
    showNotice('ok', `已保存「${editDraft.nameCn}」`);
  };

  const handleExportDeck = async () => {
    const content = exportTarotDeckJson(deck);
    await saveExportFile({
      filename: `litha-tarot-78-${new Date().toISOString().slice(0, 10)}.json`,
      content,
      mimeType: 'application/json',
    });
    showNotice('ok', '已导出 78 张牌库 JSON');
  };

  const handleDeleteRecord = async (id: string) => {
    await deleteTarotReading(id);
    setHistory(prev => prev.filter(r => r.id !== id));
    if (selectedRecord?.id === id) setSelectedRecord(null);
    showNotice('ok', '已删除记录');
  };

  const filteredDeck = React.useMemo(() => {
    const q = deckSearch.trim().toLowerCase();
    return deck.filter(card => {
      if (arcanaFilter !== 'all' && card.arcana !== arcanaFilter) return false;
      if (!q) return true;
      return (
        card.nameCn.toLowerCase().includes(q) ||
        card.nameEn.toLowerCase().includes(q) ||
        card.upright.toLowerCase().includes(q) ||
        card.reversed.toLowerCase().includes(q)
      );
    });
  }, [deck, arcanaFilter, deckSearch]);

  const drawnBySlot = React.useMemo(() => {
    const m = new Map<number, DrawnTarotCard>();
    for (const c of drawnCards) m.set(c.slotIndex, c);
    return m;
  }, [drawnCards]);

  // 渲染单个牌位（空位虚线框 / 牌背 / 已翻面）
  const renderSpreadSlot = (slotIdx: number, compact = false) => {
    const slot = currentSpread.slots.find(s => s.index === slotIdx);
    if (!slot) return null;
    const drawn = drawnBySlot.get(slotIdx);
    const isFlipped = Boolean(drawn && flippedSlots[slotIdx]);
    const widthClass = compact
      ? 'w-[58px]'
      : currentSpread.cardCount === 3
      ? 'w-[74px]'
      : 'w-[66px]';
    const aspectClass = 'aspect-[2/3]';
    return (
      <div key={slotIdx} className="flex flex-col items-center shrink-0 min-w-0">
        <button
          type="button"
          onClick={() => drawn && handleCardSlotClick(drawn)}
          disabled={!drawn}
          className={`${widthClass} ${aspectClass} rounded-[10px] transition-transform active:scale-95 focus:outline-none`}
          title={slot.meaning}
        >
          {!drawn ? (
            <div className="w-full h-full rounded-[10px] border border-dashed border-[#8a7a62]/45 bg-white/35 flex flex-col items-center justify-center text-[#6e604b]">
              <span className="text-xs font-semibold tabular-nums">{slot.index}</span>
            </div>
          ) : isFlipped ? (
            <TarotCardFace
              card={drawn}
              imageUrl={deckById.get(drawn.cardId)?.imageUrl}
              compact={compact || currentSpread.cardCount >= 5}
            />
          ) : (
            <TarotCardBack slotIndex={slot.index} cardBackUrl={settings.cardBackUrl} />
          )}
        </button>
        <span
          className={`mt-1 text-center text-[#2f2820] leading-tight truncate ${
            compact ? 'text-[9.5px] max-w-[66px]' : 'text-[10.5px] max-w-[76px]'
          } font-medium`}
        >
          {slot.index}.{slot.name}
        </span>
      </div>
    );
  };

  // 严格对照《仲夏之子》说明书的 8 种牌阵排布
  const renderSpreadDiagram = () => {
    const id = currentSpread.id;
    if (id.startsWith('three_card_')) {
      return (
        <div className="w-full overflow-hidden flex items-start justify-center gap-2.5 px-1 py-2">
          {renderSpreadSlot(1)}
          {renderSpreadSlot(2)}
          {renderSpreadSlot(3)}
        </div>
      );
    }
    if (id === 'five_cross') {
      return (
        <div className="flex flex-col items-center gap-2 py-2 overflow-hidden">
          <div className="flex justify-center">{renderSpreadSlot(5, true)}</div>
          <div className="flex items-start justify-center gap-3">
            {renderSpreadSlot(2, true)}
            {renderSpreadSlot(1, true)}
            {renderSpreadSlot(3, true)}
          </div>
          <div className="flex justify-center">{renderSpreadSlot(4, true)}</div>
        </div>
      );
    }
    if (id === 'lovers_spread') {
      return (
        <div className="flex flex-col items-center gap-2 py-2 overflow-hidden">
          <div className="flex items-start justify-center gap-3">
            {renderSpreadSlot(1, true)}
            {renderSpreadSlot(2, true)}
          </div>
          <div className="flex items-start justify-center gap-2.5">
            {renderSpreadSlot(3, true)}
            {renderSpreadSlot(4, true)}
            {renderSpreadSlot(5, true)}
          </div>
          <div className="flex justify-center">{renderSpreadSlot(6, true)}</div>
        </div>
      );
    }
    if (id === 'litha_finance') {
      return (
        <div className="flex flex-col items-center gap-2 py-2 overflow-hidden">
          <div className="flex justify-center">{renderSpreadSlot(6, true)}</div>
          <div className="flex items-start justify-center gap-3">
            {renderSpreadSlot(4, true)}
            {renderSpreadSlot(5, true)}
          </div>
          <div className="flex items-start justify-center gap-2.5">
            {renderSpreadSlot(1, true)}
            {renderSpreadSlot(2, true)}
            {renderSpreadSlot(3, true)}
          </div>
        </div>
      );
    }
    if (id === 'litha_anxiety') {
      // 严格对照原图三列错落布局：左列(2, 4)｜中列(1, 7, 6)｜右列(3, 5)
      return (
        <div className="flex items-start justify-center gap-3 py-2 overflow-hidden">
          <div className="flex flex-col items-center gap-8 pt-10">
            {renderSpreadSlot(2, true)}
            {renderSpreadSlot(4, true)}
          </div>
          <div className="flex flex-col items-center gap-2.5">
            {renderSpreadSlot(1, true)}
            {renderSpreadSlot(7, true)}
            {renderSpreadSlot(6, true)}
          </div>
          <div className="flex flex-col items-center gap-8 pt-10">
            {renderSpreadSlot(3, true)}
            {renderSpreadSlot(5, true)}
          </div>
        </div>
      );
    }
    // litha_wheel（9 牌）：严格对照原图三列环形错落布局
    // 左列(4, 3, 2)｜中列(5, 9, 1，顶略高底略低)｜右列(6, 7, 8)
    return (
      <div className="flex items-center justify-center gap-3 py-2 overflow-hidden">
        <div className="flex flex-col items-center gap-2.5">
          {renderSpreadSlot(4, true)}
          {renderSpreadSlot(3, true)}
          {renderSpreadSlot(2, true)}
        </div>
        <div className="flex flex-col items-center gap-7">
          {renderSpreadSlot(5, true)}
          {renderSpreadSlot(9, true)}
          {renderSpreadSlot(1, true)}
        </div>
        <div className="flex flex-col items-center gap-2.5">
          {renderSpreadSlot(6, true)}
          {renderSpreadSlot(7, true)}
          {renderSpreadSlot(8, true)}
        </div>
      </div>
    );
  };

  return (
    <div
      className="flex flex-col h-full w-full text-[#1f2430] overflow-hidden"
      style={{
        background: 'linear-gradient(180deg, rgba(246,241,232,0.92) 0%, rgba(235,229,220,0.94) 100%)',
      }}
    >
      {/* 顶部栏 */}
      <div className="shrink-0 flex items-center justify-between px-3 py-2.5 border-b border-black/10 bg-[#f6f1e8]/95">
        <button
          type="button"
          onClick={() => {
            if (locked && onExitDrawer) onExitDrawer();
            else onClose();
          }}
          className="flex items-center gap-0.5 text-[14px] font-medium text-[#2c251c] active:opacity-60 whitespace-nowrap shrink-0"
        >
          <ChevronLeft className="w-4.5 h-4.5" />
          <span>返回</span>
        </button>
        <div className="text-[15px] font-semibold tracking-wide text-[#241d15] whitespace-nowrap">
          仲夏之子
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {onToggleLock && (
            <button
              type="button"
              onClick={onToggleLock}
              title={locked ? '已锁定在侧边栏' : '锁定当前页'}
              className={`p-1.5 rounded-full transition-colors ${
                locked ? 'bg-[#2a231c] text-[#f3dca2]' : 'bg-black/6 text-[#4a4136]'
              }`}
            >
              {locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            </button>
          )}
          <span className="px-2 py-0.5 rounded-full bg-black/8 text-[#3e352a] text-[11px] font-medium tabular-nums whitespace-nowrap">
            78 张
          </span>
        </div>
      </div>

      {/* 轻提示条 */}
      {notice && (
        <div
          className={`shrink-0 mx-3 mt-2 px-3 py-1.5 rounded-xl text-[12px] font-medium text-center ${
            notice.type === 'ok'
              ? 'bg-[#24322b] text-[#e8f5ec]'
              : 'bg-[#5c2520] text-[#ffeae6]'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* 三栏导航 */}
      <div className="shrink-0 px-3 pt-2.5 pb-1.5">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-black/8">
          {(
            [
              { id: 'draw', label: '抽牌解读', Icon: Sparkles },
              { id: 'deck', label: '牌库 (78)', Icon: BookOpen },
              { id: 'history', label: `历史 (${history.length})`, Icon: History },
            ] as Array<{ id: TarotTab; label: string; Icon: React.ComponentType<{ className?: string }> }>
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`flex items-center justify-center gap-1 py-1.5 rounded-xl text-[12px] font-medium whitespace-nowrap transition-colors ${
                activeTab === id
                  ? 'bg-white text-[#231d16] shadow-xs'
                  : 'text-[#5b5042]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 主体滚动区：加 data-no-lib-swipe 防止选牌/选牌阵/洗牌时误触右向左滑关闭整个库 */}
      <div
        data-no-lib-swipe="true"
        className="flex-1 overflow-y-auto px-3 pb-6 space-y-3 overscroll-contain"
      >
        {loading ? (
          <div className="flex items-center justify-center py-16 text-[#6b5e4c] text-sm gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>正在载入 78 张牌库…</span>
          </div>
        ) : activeTab === 'draw' ? (
          <>
            {/* 牌阵选择（仅《仲夏之子》8 个牌阵） */}
            <div className="rounded-2xl bg-[#fbf8f2] border border-black/8 p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold text-[#3c3226]">选择牌阵（8）</span>
                <span className="text-[11px] text-[#7a6b57]">{currentSpread.subtitle}</span>
              </div>
              <div
                data-no-lib-swipe="true"
                onTouchStart={e => e.stopPropagation()}
                onTouchMove={e => e.stopPropagation()}
                className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar overscroll-x-contain"
              >
                {BUILT_IN_TAROT_SPREADS.map(sp => {
                  const active = sp.id === spreadId;
                  return (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => handleSpreadChange(sp.id)}
                      className={`px-2.5 py-1.5 rounded-xl text-[11.5px] font-medium whitespace-nowrap shrink-0 border transition-colors ${
                        active
                          ? 'bg-[#261f18] text-[#f4dfa8] border-[#261f18]'
                          : 'bg-[#f2ece1] text-[#3c3328] border-black/6'
                      }`}
                    >
                      {sp.name}
                    </button>
                  );
                })}
              </div>

              {/* 可选：王牌根源牌过滤器 */}
              <div className="pt-1 border-t border-black/6">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-medium text-[#5f5242]">
                    根源牌（Ace 过滤器 · 可选）
                  </span>
                  {significatorCard && (
                    <span className="text-[10.5px] text-[#87642b] font-medium">
                      已置旁 · 余 {drawPool.length} 张抽牌
                    </span>
                  )}
                </div>
                <div
                  data-no-lib-swipe="true"
                  onTouchStart={e => e.stopPropagation()}
                  onTouchMove={e => e.stopPropagation()}
                  className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar overscroll-x-contain"
                >
                  {ACE_FILTER_OPTIONS.map(opt => {
                    const active = significatorId === opt.id;
                    return (
                      <button
                        key={opt.id || 'none'}
                        type="button"
                        onClick={() => handleSignificatorChange(opt.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] whitespace-nowrap shrink-0 border ${
                          active
                            ? 'bg-[#7d5e2b] text-white border-[#7d5e2b]'
                            : 'bg-white text-[#4b4032] border-black/8'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 问题输入 */}
            <div className="rounded-2xl bg-[#fbf8f2] border border-black/8 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold text-[#3c3226]">问题与背景</span>
                <button
                  type="button"
                  onClick={() => setShowBgFields(v => !v)}
                  className="text-[11px] text-[#7c6131] font-medium whitespace-nowrap"
                >
                  {showBgFields ? '收起背景' : '补充背景 / 方向'}
                </button>
              </div>
              <textarea
                value={question}
                onChange={e => setQuestion(e.target.value)}
                rows={2}
                placeholder="默念你的问题，写下想向《仲夏之子》询问的事…"
                className="w-full rounded-xl bg-white border border-black/10 px-3 py-2 text-[13px] text-[#241e17] placeholder:text-[#9c8f7d] focus:outline-none focus:border-[#8f6e34] resize-none"
              />
              {showBgFields && (
                <div className="space-y-2 pt-0.5">
                  <textarea
                    value={background}
                    onChange={e => setBackground(e.target.value)}
                    rows={2}
                    placeholder="问题背景（可选）"
                    className="w-full rounded-xl bg-white border border-black/10 px-3 py-2 text-[12.5px] text-[#241e17] placeholder:text-[#9c8f7d] focus:outline-none resize-none"
                  />
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {FOCUS_PRESETS.map(tag => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setFocus(prev => (prev === tag ? '' : tag))}
                        className={`px-2 py-0.5 rounded-lg text-[11px] border whitespace-nowrap ${
                          focus === tag
                            ? 'bg-[#2b231b] text-[#f2dba2] border-[#2b231b]'
                            : 'bg-white text-[#5a4e3f] border-black/8'
                        }`}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 说明书仪式按钮区（逆位默认常开，无需开关）：洗牌 + 三堆切牌 + 铺阵/重抽 */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleShuffle}
                className={`flex-1 flex items-center justify-center gap-1 py-2.5 rounded-xl border text-[12.5px] font-medium whitespace-nowrap active:scale-[0.98] ${
                  ritualStage === 'shuffling'
                    ? 'bg-[#efe4ce] border-[#b89657] text-[#3a2a12]'
                    : 'bg-[#fbf8f2] border-black/10 text-[#2b231b]'
                }`}
              >
                <Shuffle className="w-3.5 h-3.5 shrink-0" />
                <span>1. 洗牌</span>
              </button>
              <button
                type="button"
                onClick={handleCutDeck}
                disabled={ritualStage === 'cutting'}
                className={`flex-1 flex items-center justify-center gap-1 py-2.5 rounded-xl border text-[12.5px] font-medium whitespace-nowrap active:scale-[0.98] ${
                  ritualStage === 'cutting'
                    ? 'bg-[#efe4ce] border-[#b89657] text-[#3a2a12]'
                    : 'bg-[#fbf8f2] border-black/10 text-[#2b231b]'
                }`}
              >
                <Scissors className="w-3.5 h-3.5 shrink-0" />
                <span>2. 切牌</span>
              </button>
              <button
                type="button"
                onClick={handleAutoDeal}
                className="flex-1 flex items-center justify-center gap-1 py-2.5 rounded-xl bg-[#261f18] text-[#f3dca2] text-[12.5px] font-semibold whitespace-nowrap active:scale-[0.98]"
              >
                <Layers className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {drawnCards.length > 0 && !allSpreadDealt
                    ? '补齐'
                    : allSpreadDealt
                    ? '重抽'
                    : '直接铺阵'}
                </span>
              </button>
            </div>

            {/* 交互式洗牌桌面 / 三堆切牌动画 / 全量扇形抽牌 */}
            {drawnCards.length < currentSpread.cardCount && (
              <TarotRitualStage
                cardBackUrl={settings.cardBackUrl}
                fanPool={fanPool}
                drawnCount={drawnCards.length}
                spreadCardCount={currentSpread.cardCount}
                nextSlotName={currentSpread.slots[drawnCards.length]?.name}
                stage={ritualStage}
                cutOrder={cutOrder}
                onMixStep={handleMixStep}
                onRequestCut={handleCutDeck}
                onRequestReshuffle={handleShuffle}
                onEnterFanDirectly={() => {
                  if (fanPool.length === 0) setFanPool(shuffleCardsSecure(drawPool));
                  setRitualStage('fan');
                }}
                onCutComplete={handleCutComplete}
                onPickCard={handlePickFromFan}
                onAutoDeal={handleAutoDeal}
              />
            )}

            {/* 牌阵空间排布区 */}
            <div className="rounded-2xl bg-[#f4ede0] border border-[#c7b494]/45 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[#3c3124]">
                  {currentSpread.name}
                  {allSpreadDealt && (
                    <span className="ml-1.5 text-[11px] font-normal text-[#726350] tabular-nums">
                      已翻开 {flippedCount}/{drawnCards.length}
                    </span>
                  )}
                </span>
                {drawnCards.length > 0 && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleFlipAll}
                      className="px-2 py-0.5 rounded-lg bg-[#261f18] text-[#f3dca2] text-[11px] font-medium whitespace-nowrap"
                    >
                      全部翻面
                    </button>
                    <button
                      type="button"
                      onClick={handleCoverAll}
                      className="px-2 py-0.5 rounded-lg bg-white/80 text-[#4a3f32] border border-black/10 text-[11px] whitespace-nowrap"
                    >
                      全部盖回
                    </button>
                  </div>
                )}
              </div>

              {/* 若设置了根源牌，正面朝上置于一旁 */}
              {significatorCard && (
                <div className="flex items-center gap-2.5 p-2 rounded-xl bg-white/65 border border-[#b99b62]/40">
                  <div className="w-[38px] h-[57px] shrink-0">
                    <TarotCardFace
                      card={significatorCard}
                      imageUrl={significatorCard.imageUrl}
                      compact
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-semibold text-[#6e501f]">
                      根源牌（正面朝上置旁）· {significatorCard.nameCn}
                    </div>
                    <div className="text-[10.5px] text-[#5e5243] truncate">
                      {significatorCard.upright}
                    </div>
                  </div>
                </div>
              )}

              {renderSpreadDiagram()}

              {/* 全部翻面后显示元素 / 季节 / 时间跨度分布 */}
              {allFlipped && (
                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#c7b494]/35">
                  {suitStats.major > 0 && (
                    <span className="px-2 py-0.5 rounded-lg bg-[#2b231b] text-[#f3dca2] text-[10.5px] font-medium">
                      大阿卡纳 ×{suitStats.major} · 重大课题
                    </span>
                  )}
                  {(['cups', 'pentacles', 'swords', 'wands'] as const).map(suit => {
                    const n = suitStats[suit];
                    if (n <= 0) return null;
                    const info = LITHA_SUIT_INFO[suit];
                    return (
                      <span
                        key={suit}
                        className="px-2 py-0.5 rounded-lg bg-white/85 border border-black/8 text-[#3e3429] text-[10.5px]"
                      >
                        {info.labelCn} ×{n} · {info.element}/{info.season}/{info.timeUnit}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 逐张速览列表（仅显示已翻开的牌） */}
            {flippedCount > 0 && (
              <div className="rounded-2xl bg-[#fbf8f2] border border-black/8 p-3 space-y-2">
                <div className="text-[12px] font-semibold text-[#3c3226]">已翻开牌面（点卡片查看全文）</div>
                <div className="space-y-1.5">
                  {drawnCards
                    .filter(c => flippedSlots[c.slotIndex])
                    .map(c => (
                      <button
                        key={c.slotIndex}
                        type="button"
                        onClick={() => setPeekCard(c)}
                        className="w-full flex items-center gap-2.5 p-2 rounded-xl bg-white border border-black/6 text-left active:bg-[#f6f1e8]"
                      >
                        <div className="w-[34px] h-[51px] shrink-0">
                          <TarotCardFace
                            card={c}
                            imageUrl={deckById.get(c.cardId)?.imageUrl}
                            compact
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] text-[#7a6443] font-medium shrink-0">
                              {c.slotIndex}.{c.slotName}
                            </span>
                            <span className="text-[12.5px] font-semibold text-[#231d16] truncate">
                              {c.nameCn}
                            </span>
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-medium shrink-0 ${
                                c.isReversed
                                  ? 'bg-[#f5e1de] text-[#8a3126]'
                                  : 'bg-[#e6f0e6] text-[#285e35]'
                              }`}
                            >
                              {c.isReversed ? '逆位' : '正位'}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#685b4a] line-clamp-1 mt-0.5">
                            {c.isReversed ? c.reversed : c.upright}
                          </div>
                        </div>
                        <Eye className="w-3.5 h-3.5 text-[#8a7c68] shrink-0" />
                      </button>
                    ))}
                </div>
              </div>
            )}

            {/* AI 解读按钮 */}
            <button
              type="button"
              onClick={handleGenerateAi}
              disabled={aiLoading || !allFlipped}
              className={`w-full py-2.5 rounded-2xl flex items-center justify-center gap-2 text-[13.5px] font-semibold transition-all ${
                allFlipped && !aiLoading
                  ? 'bg-[#261f18] text-[#f4dfa8] active:scale-[0.99]'
                  : 'bg-black/10 text-[#6e6456] cursor-not-allowed'
              }`}
            >
              {aiLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>正在依据说明书解析…</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {allFlipped
                      ? '开始 AI 深度解析'
                      : allSpreadDealt
                      ? `翻开全部 ${drawnCards.length} 张牌后可解析`
                      : '抽完牌阵并全部翻面后可解析'}
                  </span>
                </>
              )}
            </button>

            {aiError && (
              <div className="rounded-xl bg-[#fceae7] border border-[#e3b4ad] px-3 py-2 text-[12px] text-[#832d22]">
                {aiError}
              </div>
            )}

            {aiReading && (
              <div className="rounded-2xl bg-[#fbf8f2] border border-[#c7b494]/50 p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-[#2a2219]">AI 七段解读</span>
                  <button
                    type="button"
                    onClick={() => handleCopyText('ai_now', aiReading)}
                    className="flex items-center gap-1 px-2 py-1 rounded-lg bg-black/6 text-[11px] text-[#3f3528] whitespace-nowrap"
                  >
                    {copiedKey === 'ai_now' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedKey === 'ai_now' ? '已复制' : '复制'}</span>
                  </button>
                </div>
                {renderReadingSections(aiReading).map((sec, idx) => (
                  <div key={idx} className="space-y-1">
                    <h4 className="text-[12.5px] font-semibold text-[#7a5a24]">{sec.title}</h4>
                    <div className="text-[12.5px] leading-relaxed text-[#2d261e] whitespace-pre-wrap">
                      {sec.body}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : activeTab === 'deck' ? (
          <>
            {/* 统一卡牌背面上传卡片 */}
            <div className="rounded-2xl bg-[#fbf8f2] border border-black/8 p-3 flex items-center gap-3">
              <div className="w-[46px] h-[69px] shrink-0">
                <TarotCardBack cardBackUrl={settings.cardBackUrl} tiny />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold text-[#241d15]">卡牌背面（整套通用）</div>
                <div className="text-[11px] text-[#746552] mt-0.5">
                  {settings.cardBackUrl
                    ? '已使用你上传的背面图，翻面前全部展示此图'
                    : '未上传，当前使用默认星月牌背'}
                </div>
                <div className="flex items-center gap-2 mt-2">
                  <button
                    type="button"
                    onClick={() => cardBackInputRef.current?.click()}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#261f18] text-[#f3dca2] text-[11.5px] font-medium whitespace-nowrap shrink-0"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>{settings.cardBackUrl ? '更换背面' : '上传背面'}</span>
                  </button>
                  {settings.cardBackUrl && (
                    <button
                      type="button"
                      onClick={() => updateSettings({ cardBackUrl: undefined })}
                      className="flex items-center gap-1 px-2 py-1 rounded-lg bg-black/8 text-[#4b4032] text-[11px] whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>恢复默认</span>
                    </button>
                  )}
                </div>
              </div>
              <input
                ref={cardBackInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleUploadCardBack}
              />
            </div>

            {/* 搜索与导出（已内置 78 张全文，无需再导入说明书） */}
            <div className="flex items-center gap-2">
              <div className="flex-1 flex items-center gap-1.5 rounded-xl bg-[#fbf8f2] border border-black/10 px-2.5 py-1.5">
                <Search className="w-3.5 h-3.5 text-[#877863] shrink-0" />
                <input
                  value={deckSearch}
                  onChange={e => setDeckSearch(e.target.value)}
                  placeholder="搜索牌名或正逆位关键词…"
                  className="w-full bg-transparent text-[12.5px] text-[#241e17] placeholder:text-[#9c8f7d] focus:outline-none"
                />
                {deckSearch && (
                  <button type="button" onClick={() => setDeckSearch('')}>
                    <X className="w-3.5 h-3.5 text-[#877863]" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={handleExportDeck}
                className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#fbf8f2] border border-black/10 text-[#2e261c] text-[12px] font-medium whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>导出</span>
              </button>
            </div>

            {/* 分类筛选 */}
            <div
              data-no-lib-swipe="true"
              onTouchStart={e => e.stopPropagation()}
              onTouchMove={e => e.stopPropagation()}
              className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar overscroll-x-contain"
            >
              {ARCANA_TABS.map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setArcanaFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-xl text-[11.5px] font-medium whitespace-nowrap shrink-0 border ${
                    arcanaFilter === tab.id
                      ? 'bg-[#261f18] text-[#f3dca2] border-[#261f18]'
                      : 'bg-[#fbf8f2] text-[#4b4032] border-black/8'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* 78 张卡牌列表（实色卡片无模糊，顺滑不卡顿） */}
            <div className="space-y-1.5">
              {filteredDeck.map(card => (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => {
                    setEditingCard(card);
                    setEditDraft({ ...card });
                  }}
                  className="w-full flex items-center gap-2.5 p-2 rounded-2xl bg-[#fbf8f2] border border-black/8 text-left active:bg-[#f1e9dc]"
                >
                  <div className="w-[40px] h-[60px] shrink-0">
                    {card.imageUrl ? (
                      <TarotCardFace card={card} imageUrl={card.imageUrl} compact />
                    ) : (
                      <TarotCardBack cardBackUrl={settings.cardBackUrl} tiny />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[13px] font-semibold text-[#231d16] truncate">
                        {card.nameCn}
                      </span>
                      <span className="text-[11px] text-[#7a6b57] truncate">
                        {card.nameEn}
                      </span>
                    </div>
                    <div className="text-[10.5px] text-[#7c5d27] mt-0.5">
                      {card.suitLabel}
                      {card.arcana !== 'major'
                        ? ` · ${LITHA_SUIT_INFO[card.arcana].element} / ${LITHA_SUIT_INFO[card.arcana].timeUnit}`
                        : ' · 已内置原文'}
                    </div>
                    <div className="text-[11px] text-[#5e5243] line-clamp-1 mt-0.5">
                      {card.upright}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </>
        ) : (
          /* 历史记录 */
          <div className="space-y-2">
            {history.length === 0 ? (
              <div className="text-center py-14 text-[13px] text-[#7a6b57]">
                暂无解读记录，完成一次抽牌与 AI 解析后会自动保存在这里。
              </div>
            ) : (
              history.map(rec => (
                <div
                  key={rec.id}
                  className="rounded-2xl bg-[#fbf8f2] border border-black/8 p-3 space-y-2"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedRecord(rec)}
                    className="w-full text-left space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12.5px] font-semibold text-[#231d16]">
                        {rec.spreadName}
                      </span>
                      <span className="text-[10.5px] text-[#7e6f5c] tabular-nums shrink-0">
                        {formatDateTime(rec.createdAt)}
                      </span>
                    </div>
                    {rec.question && (
                      <div className="text-[12px] text-[#3d3328] line-clamp-2">{rec.question}</div>
                    )}
                    {rec.significatorLabel && (
                      <div className="text-[10.5px] text-[#836026]">
                        根源牌：{rec.significatorLabel}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1">
                      {rec.drawnCards.map(c => (
                        <span
                          key={c.slotIndex}
                          className="px-1.5 py-0.5 rounded bg-black/5 text-[10.5px] text-[#42382c]"
                        >
                          {c.nameCn}
                          {c.isReversed ? '↓' : ''}
                        </span>
                      ))}
                    </div>
                  </button>
                  <div className="flex justify-end pt-1 border-t border-black/6">
                    <button
                      type="button"
                      onClick={() => handleDeleteRecord(rec.id)}
                      className="flex items-center gap-1 text-[11px] text-[#8b3a2f]"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>删除</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Portal 弹窗 1：已翻开单张牌详情 */}
      {peekCard &&
        createPortal(
          <div
            className="fixed inset-0 z-[140] bg-black/50 flex items-center justify-center p-4"
            onClick={() => setPeekCard(null)}
          >
            <div
              className="w-full max-w-[380px] max-h-[84vh] rounded-3xl bg-[#fbf8f2] text-[#241d15] flex flex-col overflow-hidden shadow-2xl"
              onClick={e => e.stopPropagation()}
            >
              <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-black/8">
                <div className="min-w-0">
                  <div className="text-[14.5px] font-semibold truncate">
                    {peekCard.nameCn} · {peekCard.isReversed ? '逆位' : '正位'}
                  </div>
                  <div className="text-[11px] text-[#786854] truncate">
                    牌位 {peekCard.slotIndex}【{peekCard.slotName}】 · {peekCard.nameEn}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPeekCard(null)}
                  className="p-1.5 rounded-full bg-black/6"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-3 text-[12.5px] leading-relaxed">
                <div className="flex justify-center">
                  <div className="w-[104px] h-[156px]">
                    <TarotCardFace
                      card={peekCard}
                      imageUrl={deckById.get(peekCard.cardId)?.imageUrl}
                    />
                  </div>
                </div>
                {peekCard.meditation && (
                  <div className="rounded-xl bg-[#f3ebdc] px-3 py-2.5 text-[#5b4628] italic whitespace-pre-wrap text-center text-[12px]">
                    {peekCard.meditation}
                  </div>
                )}
                <div>
                  <div className="text-[11.5px] font-semibold text-[#7b5c26] mb-0.5">
                    {peekCard.isReversed ? '逆位解释' : '正位解释'}
                  </div>
                  <div className="text-[#2c241b]">
                    {peekCard.isReversed ? peekCard.reversed : peekCard.upright}
                  </div>
                </div>
                <div>
                  <div className="text-[11.5px] font-semibold text-[#7b5c26] mb-0.5">
                    卡牌原文（牌意）
                  </div>
                  <div className="text-[#2c241b] whitespace-pre-wrap">{peekCard.guidebookText}</div>
                </div>
                {peekCard.authorNote && (
                  <div>
                    <div className="text-[11.5px] font-semibold text-[#7b5c26] mb-0.5">
                      补充笔记
                    </div>
                    <div className="text-[#2c241b] whitespace-pre-wrap">{peekCard.authorNote}</div>
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Portal 弹窗 2：编辑单张牌（上传牌面图 + 修订说明书文本） */}
      {editingCard &&
        editDraft &&
        createPortal(
          <div
            className="fixed inset-0 z-[140] bg-black/50 flex items-center justify-center p-4"
            onClick={() => {
              setEditingCard(null);
              setEditDraft(null);
            }}
          >
            <div
              className="w-full max-w-[400px] max-h-[86vh] rounded-3xl bg-[#fbf8f2] text-[#241d15] flex flex-col overflow-hidden shadow-2xl"
              onClick={e => e.stopPropagation()}
            >
              <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-black/8">
                <div className="text-[14px] font-semibold truncate">
                  编辑 · {editDraft.nameCn} ({editDraft.nameEn})
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingCard(null);
                    setEditDraft(null);
                  }}
                  className="p-1.5 rounded-full bg-black/6"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-3 text-[12.5px]">
                <div className="flex items-center gap-3">
                  <div className="w-[62px] h-[93px] shrink-0">
                    {editDraft.imageUrl ? (
                      <TarotCardFace card={editDraft} imageUrl={editDraft.imageUrl} compact />
                    ) : (
                      <TarotCardBack cardBackUrl={settings.cardBackUrl} tiny />
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => cardFaceInputRef.current?.click()}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#261f18] text-[#f3dca2] text-[12px] font-medium whitespace-nowrap"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>{editDraft.imageUrl ? '更换牌面图' : '上传牌面图'}</span>
                    </button>
                    {editDraft.imageUrl && (
                      <button
                        type="button"
                        onClick={() => setEditDraft(prev => (prev ? { ...prev, imageUrl: undefined } : prev))}
                        className="text-[11px] text-[#8a3a2f] block"
                      >
                        移除牌面图
                      </button>
                    )}
                    <input
                      ref={cardFaceInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleUploadCardFace}
                    />
                  </div>
                </div>

                <label className="block space-y-1">
                  <span className="text-[11.5px] font-semibold text-[#6b5530]">正位解释</span>
                  <textarea
                    value={editDraft.upright}
                    onChange={e => setEditDraft({ ...editDraft, upright: e.target.value })}
                    rows={2}
                    className="w-full rounded-xl bg-white border border-black/10 px-2.5 py-2 text-[12.5px] resize-none focus:outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11.5px] font-semibold text-[#6b5530]">逆位解释</span>
                  <textarea
                    value={editDraft.reversed}
                    onChange={e => setEditDraft({ ...editDraft, reversed: e.target.value })}
                    rows={2}
                    className="w-full rounded-xl bg-white border border-black/10 px-2.5 py-2 text-[12.5px] resize-none focus:outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11.5px] font-semibold text-[#6b5530]">卡牌原文（牌意）</span>
                  <textarea
                    value={editDraft.guidebookText}
                    onChange={e => setEditDraft({ ...editDraft, guidebookText: e.target.value })}
                    rows={5}
                    className="w-full rounded-xl bg-white border border-black/10 px-2.5 py-2 text-[12.5px] resize-none focus:outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11.5px] font-semibold text-[#6b5530]">冥想诗句</span>
                  <textarea
                    value={editDraft.meditation}
                    onChange={e => setEditDraft({ ...editDraft, meditation: e.target.value })}
                    rows={3}
                    className="w-full rounded-xl bg-white border border-black/10 px-2.5 py-2 text-[12.5px] resize-none focus:outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11.5px] font-semibold text-[#6b5530]">个人补充笔记</span>
                  <textarea
                    value={editDraft.authorNote}
                    onChange={e => setEditDraft({ ...editDraft, authorNote: e.target.value })}
                    rows={2}
                    placeholder="可选填你的直觉笔记…"
                    className="w-full rounded-xl bg-white border border-black/10 px-2.5 py-2 text-[12.5px] resize-none focus:outline-none"
                  />
                </label>
              </div>
              <div className="shrink-0 px-4 py-3 border-t border-black/8 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingCard(null);
                    setEditDraft(null);
                  }}
                  className="flex-1 py-2 rounded-xl bg-black/8 text-[#3e352a] text-[13px] font-medium"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleSaveCardEdit}
                  className="flex-1 py-2 rounded-xl bg-[#261f18] text-[#f3dca2] text-[13px] font-semibold"
                >
                  保存修改
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Portal 弹窗 3：查看历史解读 */}
      {selectedRecord &&
        createPortal(
          <div
            className="fixed inset-0 z-[140] bg-black/50 flex items-center justify-center p-4"
            onClick={() => setSelectedRecord(null)}
          >
            <div
              className="w-full max-w-[400px] max-h-[86vh] rounded-3xl bg-[#fbf8f2] text-[#241d15] flex flex-col overflow-hidden shadow-2xl"
              onClick={e => e.stopPropagation()}
            >
              <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-black/8">
                <div className="min-w-0">
                  <div className="text-[14px] font-semibold truncate">{selectedRecord.spreadName}</div>
                  <div className="text-[11px] text-[#7a6b57]">{formatDateTime(selectedRecord.createdAt)}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedRecord(null)}
                  className="p-1.5 rounded-full bg-black/6"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-3 text-[12.5px] leading-relaxed">
                {selectedRecord.question && (
                  <div className="rounded-xl bg-[#f3ebdc] px-3 py-2 text-[#2d251b]">
                    <span className="font-semibold">问题：</span>
                    {selectedRecord.question}
                  </div>
                )}
                {selectedRecord.significatorLabel && (
                  <div className="text-[11.5px] text-[#7b5c26]">
                    根源牌：{selectedRecord.significatorLabel}
                  </div>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {selectedRecord.drawnCards.map(c => (
                    <span
                      key={c.slotIndex}
                      className="px-2 py-0.5 rounded-lg bg-white border border-black/8 text-[11px]"
                    >
                      {c.slotIndex}.{c.slotName}：{c.nameCn}（{c.isReversed ? '逆' : '正'}）
                    </span>
                  ))}
                </div>
                {renderReadingSections(selectedRecord.aiReading).map((sec, idx) => (
                  <div key={idx} className="space-y-1">
                    <h4 className="text-[12.5px] font-semibold text-[#7a5a24]">{sec.title}</h4>
                    <div className="whitespace-pre-wrap text-[#2b231b]">{sec.body}</div>
                  </div>
                ))}
              </div>
              <div className="shrink-0 px-4 py-3 border-t border-black/8 flex justify-end">
                <button
                  type="button"
                  onClick={() => handleCopyText(selectedRecord.id, selectedRecord.aiReading)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#261f18] text-[#f3dca2] text-[12px] font-medium"
                >
                  {copiedKey === selectedRecord.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === selectedRecord.id ? '已复制全文' : '复制解读'}</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
