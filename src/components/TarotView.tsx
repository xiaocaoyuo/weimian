import React from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft, Sparkles, Shuffle, RotateCcw, BookOpen, History,
  Upload, Download, Search, Trash2, Check, Copy, X, Image as ImageIcon,
  Loader2, Layers, Eye, Lock, Unlock
} from 'lucide-react';
import { AppState } from '../types';
import {
  ARCANA_TABS,
  BUILT_IN_TAROT_SPREADS,
  DEFAULT_LITHA_DECK,
  DEFAULT_TAROT_SETTINGS,
  DrawnTarotCard,
  TarotArcana,
  TarotCard,
  TarotReadingRecord,
  TarotSettingsMeta,
  TarotSpread,
} from '../data/lithaTarotDeck';
import {
  buildTarotAiPrompt,
  deleteTarotReading,
  drawTarotCards,
  exportTarotDeckJson,
  loadTarotDeck,
  loadTarotHistory,
  loadTarotSettings,
  parseGuidebookPlainText,
  parseTarotDocxImport,
  parseTarotJsonImport,
  saveTarotCard,
  saveTarotCardsBatch,
  saveTarotReading,
  saveTarotSettings,
} from '../utils/tarotStorage';
import { performLlmRequest } from '../utils/ai';
import { compressImageFile } from '../utils/storage';
import { resolveComponentStyle } from '../utils/themeStyle';
import { copyTextToClipboard, saveExportFile } from '../utils/deviceTransfer';
import { useBackHandler } from '../utils/backNav';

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
  wands: '🜂',
  cups: '🜄',
  swords: '🜁',
  pentacles: '🜃',
  bonus: '✧',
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

/** 轻量无模糊塔罗牌背（避免 Android WebView GPU 瓦片卡顿） */
const TarotCardBack: React.FC<{
  slotIndex: number;
  tiny?: boolean;
}> = ({ slotIndex, tiny = false }) => (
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
    <span className={tiny ? 'text-[10px] leading-none' : 'text-lg leading-none'}>✦</span>
    {!tiny && (
      <span className="text-[10px] mt-1 tracking-[0.16em] text-[#e8cf95]/85 tabular-nums">
        {slotIndex}
      </span>
    )}
  </div>
);

/** 轻量无模糊塔罗牌面 */
const TarotCardFace: React.FC<{
  card: {
    nameCn: string;
    nameEn: string;
    arcana: TarotArcana;
    suitLabel: string;
    isReversed?: boolean;
    imageUrl?: string;
  };
  compact?: boolean;
  tiny?: boolean;
}> = ({ card, compact = false, tiny = false }) => {
  const reversed = Boolean(card.isReversed);
  if (card.imageUrl) {
    return (
      <div className="relative w-full h-full rounded-[10px] overflow-hidden bg-[#161922] border border-[#d8bd84]/55">
        <img
          src={card.imageUrl}
          alt={card.nameCn}
          className={`w-full h-full object-cover ${reversed ? 'rotate-180' : ''}`}
          draggable={false}
        />
        {!tiny && (
          <div
            className={`absolute bottom-1 right-1 px-1.5 py-0.5 rounded text-[9px] font-semibold ${
              reversed
                ? 'bg-rose-900/90 text-rose-100'
                : 'bg-emerald-900/90 text-emerald-100'
            }`}
          >
            {reversed ? '逆' : '正'}
          </div>
        )}
      </div>
    );
  }

  if (tiny) {
    return (
      <div
        className="relative w-full h-full rounded-[10px] overflow-hidden flex flex-col items-center justify-center text-center border border-[#d8bd84]/65 px-0.5"
        style={{
          background: reversed
            ? 'linear-gradient(158deg, #311d29 0%, #24192a 100%)'
            : 'linear-gradient(158deg, #1b2838 0%, #212438 100%)',
          color: '#f5e7c6',
        }}
      >
        <div className={`text-[9px] leading-tight font-semibold line-clamp-2 ${reversed ? 'text-rose-200' : 'text-[#f5e7c6]'}`}>
          {card.nameCn}
        </div>
        <div className={`text-[8px] mt-0.5 ${reversed ? 'text-rose-300' : 'text-emerald-300'}`}>
          {reversed ? '逆' : '正'}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative w-full h-full rounded-[10px] overflow-hidden flex flex-col items-center justify-between text-center border border-[#d8bd84]/55 ${
        compact ? 'p-1.5' : 'p-3'
      }`}
      style={{
        background: 'linear-gradient(158deg, #1a2130 0%, #26223a 52%, #171e26 100%)',
        color: '#f2e4c2',
      }}
    >
      <div className="absolute inset-[4px] rounded-[7px] border border-[#d8bd84]/25 pointer-events-none" />
      <div className={`${compact ? 'text-[8px]' : 'text-[10px]'} tracking-[0.14em] text-[#d8bd84]/85 z-10`}>
        {card.suitLabel}
      </div>
      <div className={`z-10 flex flex-col items-center gap-0.5 ${reversed ? 'rotate-180' : ''}`}>
        <div className={compact ? 'text-base text-[#e8cf95]' : 'text-2xl text-[#e8cf95]'}>
          {SUIT_GLYPH[card.arcana]}
        </div>
        <div
          className={compact ? 'text-[11px] font-semibold leading-tight' : 'text-[13px] font-semibold leading-tight'}
          style={{ fontFamily: '"Songti SC", "Noto Serif SC", "STSong", serif' }}
        >
          {card.nameCn}
        </div>
        {!compact && (
          <div className="text-[9px] text-[#e8cf95]/70 tracking-wide leading-tight line-clamp-2">
            {card.nameEn}
          </div>
        )}
      </div>
      <div
        className={`z-10 px-1.5 py-0.5 rounded-full ${compact ? 'text-[8px]' : 'text-[9px]'} font-medium ${
          reversed
            ? 'bg-rose-500/25 text-rose-200 border border-rose-300/35'
            : 'bg-emerald-500/25 text-emerald-200 border border-emerald-300/35'
        }`}
      >
        {reversed ? '逆位' : '正位'}
      </div>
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
  const [tab, setTab] = React.useState<TarotTab>('draw');
  const [deck, setDeck] = React.useState<TarotCard[]>(DEFAULT_LITHA_DECK);
  const [settings, setSettings] = React.useState<TarotSettingsMeta>(DEFAULT_TAROT_SETTINGS);
  const [history, setHistory] = React.useState<TarotReadingRecord[]>([]);
  const [loaded, setLoaded] = React.useState(false);

  // 抽牌状态
  const [selectedSpreadId, setSelectedSpreadId] = React.useState<string>('three_card');
  const [question, setQuestion] = React.useState('');
  const [background, setBackground] = React.useState('');
  const [focus, setFocus] = React.useState('');
  const [isShuffling, setIsShuffling] = React.useState(false);
  const [drawnCards, setDrawnCards] = React.useState<DrawnTarotCard[]>([]);
  const [flippedSlots, setFlippedSlots] = React.useState<Record<number, boolean>>({});
  const [aiReading, setAiReading] = React.useState('');
  const [isGenerating, setIsGenerating] = React.useState(false);
  const [peekCard, setPeekCard] = React.useState<DrawnTarotCard | null>(null);
  const [copiedReading, setCopiedReading] = React.useState(false);

  // 牌库状态
  const [deckArcanaFilter, setDeckArcanaFilter] = React.useState<'all' | TarotArcana>('all');
  const [deckSearch, setDeckSearch] = React.useState('');
  const [editingCard, setEditingCard] = React.useState<TarotCard | null>(null);
  const [isImporting, setIsImporting] = React.useState(false);
  const importInputRef = React.useRef<HTMLInputElement>(null);
  const cardImgInputRef = React.useRef<HTMLInputElement>(null);

  // 历史状态
  const [historySearch, setHistorySearch] = React.useState('');
  const [selectedRecord, setSelectedRecord] = React.useState<TarotReadingRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null);

  const [toast, setToast] = React.useState<string | null>(null);
  const showToast = React.useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  }, []);

  React.useEffect(() => {
    let alive = true;
    (async () => {
      const [loadedDeck, loadedSettings, loadedHistory] = await Promise.all([
        loadTarotDeck(),
        loadTarotSettings(),
        loadTarotHistory(),
      ]);
      if (!alive) return;
      setDeck(loadedDeck);
      setSettings(loadedSettings);
      setSelectedSpreadId(loadedSettings.lastSpreadId || 'three_card');
      setHistory(loadedHistory);
      setLoaded(true);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const handleBack = React.useCallback(() => {
    if (locked && onExitDrawer) {
      onExitDrawer();
    } else {
      onClose();
    }
  }, [locked, onExitDrawer, onClose]);

  useBackHandler(isActive && Boolean(editingCard), () => setEditingCard(null), 90);
  useBackHandler(isActive && Boolean(peekCard), () => setPeekCard(null), 89);
  useBackHandler(isActive && Boolean(selectedRecord), () => setSelectedRecord(null), 88);
  useBackHandler(isActive && !editingCard && !peekCard && !selectedRecord, handleBack, 70);

  const activePool = React.useMemo(
    () => deck.filter(c => settings.includeBonusCards || !c.isBonus),
    [deck, settings.includeBonusCards]
  );

  const deckImageMap = React.useMemo(() => {
    const m = new Map<string, string>();
    for (const c of deck) {
      if (c.imageUrl) m.set(c.id, c.imageUrl);
    }
    return m;
  }, [deck]);

  const currentSpread: TarotSpread = React.useMemo(
    () => BUILT_IN_TAROT_SPREADS.find(s => s.id === selectedSpreadId) || BUILT_IN_TAROT_SPREADS[0],
    [selectedSpreadId]
  );

  const guidebookFilledCount = React.useMemo(
    () => activePool.filter(c => Boolean(c.guidebookText.trim())).length,
    [activePool]
  );

  const flippedCount = React.useMemo(
    () => drawnCards.filter(c => flippedSlots[c.slotIndex]).length,
    [drawnCards, flippedSlots]
  );
  const allFlipped = drawnCards.length > 0 && flippedCount === drawnCards.length;

  const updateSettings = async (patch: Partial<TarotSettingsMeta>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    await saveTarotSettings(next);
  };

  const handleSelectSpread = async (id: string) => {
    setSelectedSpreadId(id);
    setDrawnCards([]);
    setFlippedSlots({});
    setAiReading('');
    await updateSettings({ lastSpreadId: id });
  };

  const handleShuffleAndDraw = () => {
    if (isShuffling) return;
    setIsShuffling(true);
    setAiReading('');
    window.setTimeout(() => {
      const drawn = drawTarotCards(activePool, currentSpread, settings.allowReversed);
      setDrawnCards(drawn);
      setFlippedSlots({});
      setIsShuffling(false);
    }, 380);
  };

  const handleCardTap = (dc: DrawnTarotCard) => {
    if (!flippedSlots[dc.slotIndex]) {
      setFlippedSlots(prev => ({ ...prev, [dc.slotIndex]: true }));
    } else {
      setPeekCard(dc);
    }
  };

  const handleFlipAll = (nextState: boolean) => {
    if (!nextState) {
      setFlippedSlots({});
      return;
    }
    const next: Record<number, boolean> = {};
    for (const dc of drawnCards) next[dc.slotIndex] = true;
    setFlippedSlots(next);
  };

  const handleGenerateAiReading = async () => {
    if (drawnCards.length === 0 || isGenerating) return;
    if (!allFlipped) {
      showToast('请先翻开所有牌面');
      return;
    }
    if (state.apiConfig.mode !== 'api' || !state.apiConfig.chatEndpoint) {
      showToast('请先在设置中配置可用 API');
      return;
    }
    setIsGenerating(true);
    try {
      const { system, user } = buildTarotAiPrompt({
        spread: currentSpread,
        drawnCards,
        question,
        background,
        focus,
      });
      const text = await performLlmRequest(
        state.apiConfig.chatEndpoint,
        state.apiConfig.apiType || 'openai',
        state.apiConfig.modelName || 'gpt-4o-mini',
        state.apiConfig.apiKey || '',
        [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        {
          temperature: 0.72,
          topP: 0.92,
          maxTokens: 3200,
          stripThoughtTags: true,
        },
        120000
      );
      const clean = (text || '').trim();
      if (!clean) {
        showToast('模型返回内容为空，请重试');
        return;
      }
      setAiReading(clean);
      const record: TarotReadingRecord = {
        id: `tarot_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        createdAt: Date.now(),
        spreadId: currentSpread.id,
        spreadName: currentSpread.name,
        question: question.trim() || '未填写具体问题',
        background: background.trim(),
        focus: focus.trim(),
        allowReversed: settings.allowReversed,
        drawnCards,
        aiReading: clean,
        modelUsed: state.apiConfig.modelName || undefined,
      };
      await saveTarotReading(record);
      setHistory(prev => [record, ...prev]);
      showToast('解读完成并已存入历史');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '请求失败';
      showToast(`解读失败：${msg.slice(0, 60)}`);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsImporting(true);
    try {
      const lower = file.name.toLowerCase();
      let res;
      if (lower.endsWith('.docx')) {
        res = await parseTarotDocxImport(file, deck);
      } else if (lower.endsWith('.json')) {
        const text = await file.text();
        res = parseTarotJsonImport(text, deck);
      } else {
        const text = await file.text();
        res = parseGuidebookPlainText(text, deck);
      }
      if (res.matchedCount === 0) {
        showToast('未匹配到牌名，请检查文档格式');
        return;
      }
      setDeck(res.updatedCards);
      await saveTarotCardsBatch(res.updatedCards);
      showToast(`已导入并匹配 ${res.matchedCount} 张牌义`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '解析失败';
      showToast(`导入失败：${msg.slice(0, 50)}`);
    } finally {
      setIsImporting(false);
    }
  };

  const handleExportJson = async () => {
    const content = exportTarotDeckJson(deck);
    const res = await saveExportFile({
      filename: 'children-of-litha-tarot-deck.json',
      content,
      mimeType: 'application/json',
    });
    showToast(res.detail);
  };

  const handleUploadCardImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editingCard) return;
    try {
      const dataUrl = await compressImageFile(file, 720, 0.82);
      setEditingCard(prev => (prev ? { ...prev, imageUrl: dataUrl } : prev));
    } catch {
      showToast('图片读取失败');
    }
  };

  const handleSaveCardEdit = async () => {
    if (!editingCard) return;
    const nextDeck = deck.map(c => (c.id === editingCard.id ? editingCard : c));
    setDeck(nextDeck);
    await saveTarotCard(editingCard);
    setEditingCard(null);
    showToast(`已保存「${editingCard.nameCn}」`);
  };

  const handleDeleteRecord = async (id: string) => {
    await deleteTarotReading(id);
    setHistory(prev => prev.filter(r => r.id !== id));
    if (selectedRecord?.id === id) setSelectedRecord(null);
    setConfirmDeleteId(null);
    showToast('已删除记录');
  };

  const filteredDeck = React.useMemo(() => {
    const q = deckSearch.trim().toLowerCase();
    return deck.filter(c => {
      if (deckArcanaFilter !== 'all' && c.arcana !== deckArcanaFilter) return false;
      if (!q) return true;
      return (
        c.nameCn.toLowerCase().includes(q) ||
        c.nameEn.toLowerCase().includes(q) ||
        c.upright.toLowerCase().includes(q) ||
        c.guidebookText.toLowerCase().includes(q)
      );
    });
  }, [deck, deckArcanaFilter, deckSearch]);

  const filteredHistory = React.useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return history;
    return history.filter(r => {
      if (r.question.toLowerCase().includes(q)) return true;
      if (r.spreadName.toLowerCase().includes(q)) return true;
      if (r.aiReading.toLowerCase().includes(q)) return true;
      return r.drawnCards.some(
        c => c.nameCn.toLowerCase().includes(q) || c.nameEn.toLowerCase().includes(q)
      );
    });
  }, [history, historySearch]);

  const drawerStyle = resolveComponentStyle(state.theme, 'homeLibraryDrawer');
  const drawerRadius = drawerStyle.config.radiusPx ?? 24;
  const readingSections = React.useMemo(() => renderReadingSections(aiReading), [aiReading]);

  const drawnBySlot = React.useMemo(() => {
    const m = new Map<number, DrawnTarotCard>();
    for (const c of drawnCards) m.set(c.slotIndex, c);
    return m;
  }, [drawnCards]);

  const renderCrossSlot = (slotIdx: number, tiny = true) => {
    const dc = drawnBySlot.get(slotIdx);
    if (!dc) return null;
    const isFlipped = Boolean(flippedSlots[slotIdx]);
    return (
      <button
        type="button"
        onClick={() => handleCardTap(dc)}
        aria-label={`${slotIdx} ${dc.slotName}`}
        className="w-full h-full cursor-pointer active:scale-95 transition-transform"
      >
        {isFlipped ? (
          <TarotCardFace
            tiny={tiny}
            card={{
              nameCn: dc.nameCn,
              nameEn: dc.nameEn,
              arcana: dc.arcana,
              suitLabel: dc.suitLabel,
              isReversed: dc.isReversed,
              imageUrl: deckImageMap.get(dc.cardId),
            }}
          />
        ) : (
          <TarotCardBack slotIndex={slotIdx} tiny={tiny} />
        )}
      </button>
    );
  };

  return (
    <div
      data-ui-component="homeLibraryDrawer"
      className="flex flex-col h-full w-full m-0 relative overflow-hidden"
      style={{
        // 抽屉内使用清爽半透明底色，不再叠多层 backdrop-blur，彻底消除 Android WebView 灰块与卡顿
        background: 'linear-gradient(180deg, rgba(247,246,251,0.96) 0%, rgba(240,242,249,0.97) 100%)',
        borderTopLeftRadius: '0px',
        borderBottomLeftRadius: '0px',
        borderTopRightRadius: `${drawerRadius}px`,
        borderBottomRightRadius: `${drawerRadius}px`,
        color: '#1e293b',
      }}
    >
      {/* 顶栏 */}
      <header className="px-3 py-2.5 flex items-center justify-between shrink-0 border-b border-slate-200/80 bg-white/80">
        <button
          type="button"
          onClick={handleBack}
          className="flex-1 min-w-[44px] min-h-[38px] -ml-1 px-1.5 flex items-center gap-0.5 text-slate-800 hover:opacity-75 cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
          <span className="text-sm font-medium whitespace-nowrap">返回</span>
        </button>

        <div
          className="text-[15px] font-semibold tracking-wide text-slate-900 shrink-0"
          style={{ fontFamily: '"Songti SC", "Noto Serif SC", "STSong", sans-serif' }}
        >
          仲夏之子
        </div>

        <div className="flex-1 flex items-center justify-end gap-1.5">
          {onToggleLock && (
            <button
              type="button"
              onClick={onToggleLock}
              aria-label={locked ? '取消锁定塔罗界面' : '锁定塔罗界面'}
              className={`min-w-[32px] h-8 px-2 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                locked
                  ? 'bg-slate-900 text-[#f3e5c5]'
                  : 'bg-slate-900/8 text-slate-600 hover:bg-slate-900/15'
              }`}
            >
              {locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            </button>
          )}
          <span className="text-[10px] font-medium px-2 py-1 rounded-lg bg-slate-900/8 text-slate-700 whitespace-nowrap tabular-nums">
            {activePool.length}张
          </span>
        </div>
      </header>

      {/* 分栏标签 */}
      <div className="px-3 py-2 shrink-0 border-b border-slate-200/70 bg-white/55">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-900/[0.06]">
          {([
            { id: 'draw', label: '抽牌解读', icon: Sparkles },
            { id: 'deck', label: `牌库 (${guidebookFilledCount}/${activePool.length})`, icon: BookOpen },
            { id: 'history', label: `历史 (${history.length})`, icon: History },
          ] as const).map(item => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`py-1.5 px-1 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer ${
                  active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {toast && (
        <div className="mx-3 mt-2 px-3 py-2 rounded-xl bg-slate-900 text-white text-xs text-center shadow-sm shrink-0">
          {toast}
        </div>
      )}

      {!loaded ? (
        <div className="flex-1 flex items-center justify-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin" />
        </div>
      ) : tab === 'draw' ? (
        <div className="flex-1 overflow-y-auto overscroll-contain px-3 py-3 space-y-3">
          {/* 牌阵选择 */}
          <div className="grid grid-cols-2 gap-2">
            {BUILT_IN_TAROT_SPREADS.map(sp => {
              const selected = sp.id === currentSpread.id;
              return (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() => handleSelectSpread(sp.id)}
                  className={`p-2.5 rounded-2xl text-left border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#1f2433] text-[#f3e5c5] border-[#d8bd84]/60'
                      : 'bg-white text-slate-800 border-slate-200/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[13px] font-semibold whitespace-nowrap">{sp.name}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded-md whitespace-nowrap tabular-nums ${
                        selected ? 'bg-[#d8bd84]/20 text-[#f0dba6]' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {sp.cardCount}张
                    </span>
                  </div>
                  <div className={`text-[10px] mt-1 truncate ${selected ? 'text-[#f3e5c5]/70' : 'text-slate-500'}`}>
                    {sp.subtitle}
                  </div>
                </button>
              );
            })}
          </div>

          {/* 问题输入区 */}
          <div className="rounded-2xl p-3 space-y-2 border border-slate-200/80 bg-white">
            <input
              type="text"
              value={question}
              onChange={e => setQuestion(e.target.value)}
              placeholder="输入你想问的问题"
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/70 outline-none focus:border-slate-400"
            />
            <textarea
              rows={2}
              value={background}
              onChange={e => setBackground(e.target.value)}
              placeholder="问题背景（可选）"
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/70 outline-none focus:border-slate-400 resize-none"
            />
            <div className="flex items-center gap-1.5 flex-wrap">
              {FOCUS_PRESETS.map(tag => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setFocus(prev => (prev === tag ? '' : tag))}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                    focus === tag
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {tag}
                </button>
              ))}
              <input
                type="text"
                value={focus}
                onChange={e => setFocus(e.target.value)}
                placeholder="其他方向"
                className="flex-1 min-w-[80px] px-2.5 py-1 text-[11px] rounded-lg border border-slate-200 bg-slate-50/70 outline-none"
              />
            </div>
          </div>

          {/* 控制条 */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => updateSettings({ allowReversed: !settings.allowReversed })}
              className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-white border border-slate-200/80 text-xs text-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span
                className={`w-7 h-4 rounded-full relative transition-colors flex items-center shrink-0 ${
                  settings.allowReversed ? 'bg-slate-900' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`w-3 h-3 rounded-full bg-white shadow-xs transform transition-transform ${
                    settings.allowReversed ? 'translate-x-3.5' : 'translate-x-0.5'
                  }`}
                />
              </span>
              <span>逆位</span>
            </button>

            <button
              type="button"
              onClick={handleShuffleAndDraw}
              disabled={isShuffling}
              className="flex-1 py-2.5 px-3 rounded-2xl bg-[#1f2433] active:bg-[#2a3145] disabled:opacity-60 text-[#f5e7c6] text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              {isShuffling ? (
                <>
                  <Shuffle className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>洗牌中</span>
                </>
              ) : drawnCards.length > 0 ? (
                <>
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>重新抽牌</span>
                </>
              ) : (
                <>
                  <Layers className="w-3.5 h-3.5 shrink-0" />
                  <span>洗牌并抽牌</span>
                </>
              )}
            </button>
          </div>

          {/* 空间牌阵展示区（全部先盖牌，点击单张翻面或一键全部翻面） */}
          {drawnCards.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-[11px] font-medium text-slate-600 tabular-nums">
                  已翻开 {flippedCount} / {drawnCards.length}
                </span>
                <button
                  type="button"
                  onClick={() => handleFlipAll(!allFlipped)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-medium text-slate-800 whitespace-nowrap cursor-pointer"
                >
                  {allFlipped ? '全部盖回' : '全部翻面'}
                </button>
              </div>

              {currentSpread.id === 'three_card' ? (
                /* 三牌阵：标准 左 - 中 - 右 */
                <div className="rounded-2xl p-3 bg-[#141824] border border-[#d8bd84]/35">
                  <div className="grid grid-cols-3 gap-2.5 items-start">
                    {drawnCards.map(dc => {
                      const isFlipped = Boolean(flippedSlots[dc.slotIndex]);
                      return (
                        <button
                          key={dc.slotIndex}
                          type="button"
                          onClick={() => handleCardTap(dc)}
                          className="flex flex-col items-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
                        >
                          <div className="text-[10px] font-medium text-[#e8cf95] whitespace-nowrap">
                            {dc.slotIndex} · {dc.slotName}
                          </div>
                          <div className="w-full aspect-[2/3.2]">
                            {isFlipped ? (
                              <TarotCardFace
                                compact
                                card={{
                                  nameCn: dc.nameCn,
                                  nameEn: dc.nameEn,
                                  arcana: dc.arcana,
                                  suitLabel: dc.suitLabel,
                                  isReversed: dc.isReversed,
                                  imageUrl: deckImageMap.get(dc.cardId),
                                }}
                              />
                            ) : (
                              <TarotCardBack slotIndex={dc.slotIndex} />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                /* 凯尔特十字：经典十字 + 右侧竖排权杖 */
                <div className="space-y-2">
                  <div className="rounded-2xl p-2.5 bg-[#141824] border border-[#d8bd84]/35">
                    <div className="flex items-center gap-2">
                      {/* 左侧十字（5在上 / 4在左 / 1+2交叉在中 / 6在右 / 3在下） */}
                      <div className="flex-1 relative aspect-[3/3.45] grid grid-cols-3 grid-rows-3 gap-1.5 items-center justify-items-center">
                        <div />
                        <div className="w-full h-full p-0.5">{renderCrossSlot(5, true)}</div>
                        <div />

                        <div className="w-full h-full p-0.5">{renderCrossSlot(4, true)}</div>
                        <div className="relative w-full h-full p-0.5 flex items-center justify-center">
                          {/* 1 现状核心 */}
                          <div className="w-full h-full">{renderCrossSlot(1, true)}</div>
                          {/* 2 横跨阻碍（横置盖在中间） */}
                          <div
                            className="absolute w-[112%] h-[58%] z-10 shadow-lg"
                            style={{ transform: 'rotate(90deg)' }}
                          >
                            {renderCrossSlot(2, true)}
                          </div>
                        </div>
                        <div className="w-full h-full p-0.5">{renderCrossSlot(6, true)}</div>

                        <div />
                        <div className="w-full h-full p-0.5">{renderCrossSlot(3, true)}</div>
                        <div />
                      </div>

                      {/* 右侧权杖柱（自上而下 10 -> 9 -> 8 -> 7） */}
                      <div className="w-[54px] shrink-0 flex flex-col gap-1.5">
                        {[10, 9, 8, 7].map(idx => (
                          <div key={idx} className="w-full aspect-[2/2.8]">
                            {renderCrossSlot(idx, true)}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* 凯尔特十字快捷牌位列表（方便直接点击 1/2 及各牌位翻面或看详情） */}
                  <div className="grid grid-cols-2 gap-1.5">
                    {drawnCards.map(dc => {
                      const isFlipped = Boolean(flippedSlots[dc.slotIndex]);
                      return (
                        <button
                          key={dc.slotIndex}
                          type="button"
                          onClick={() => handleCardTap(dc)}
                          className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-200/80 flex items-center justify-between gap-1 text-left cursor-pointer"
                        >
                          <span className="text-[11px] font-medium text-slate-800 truncate">
                            {dc.slotIndex}.{dc.slotName}
                          </span>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded whitespace-nowrap shrink-0 ${
                              !isFlipped
                                ? 'bg-slate-100 text-slate-500'
                                : dc.isReversed
                                ? 'bg-rose-500/12 text-rose-700'
                                : 'bg-emerald-500/12 text-emerald-700'
                            }`}
                          >
                            {!isFlipped ? '翻面' : `${dc.nameCn}·${dc.isReversed ? '逆' : '正'}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={handleGenerateAiReading}
                disabled={isGenerating}
                className="w-full py-3 rounded-2xl bg-slate-900 active:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>正在生成七段结构解析...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-[#e8cf95]" />
                    <span>{allFlipped ? 'AI 生成解读' : `AI 生成解读（剩 ${drawnCards.length - flippedCount} 张未翻）`}</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* AI 解读展示 */}
          {aiReading && (
            <div className="space-y-2 pb-4">
              <div className="flex items-center justify-between px-0.5">
                <div className="text-xs font-semibold text-slate-900">AI 解读结果</div>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyTextToClipboard(aiReading, '已复制解读');
                    if (ok) {
                      setCopiedReading(true);
                      setTimeout(() => setCopiedReading(false), 1600);
                    }
                  }}
                  className="text-[11px] flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 whitespace-nowrap cursor-pointer"
                >
                  {copiedReading ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedReading ? '已复制' : '复制'}</span>
                </button>
              </div>
              {readingSections.map((sec, idx) => (
                <div
                  key={`${sec.title}_${idx}`}
                  className="rounded-2xl p-3 bg-white border border-slate-200/80 space-y-1"
                >
                  <div
                    className="text-[13px] font-semibold text-slate-900"
                    style={{ fontFamily: '"Songti SC", "Noto Serif SC", "STSong", serif' }}
                  >
                    {sec.title}
                  </div>
                  <div className="text-[12px] leading-relaxed whitespace-pre-wrap text-slate-700">
                    {sec.body}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : tab === 'deck' ? (
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* 牌库顶部工具条（单行防折行排版） */}
          <div className="px-3 py-2.5 space-y-2 shrink-0 border-b border-slate-200/70 bg-white/75">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => updateSettings({ includeBonusCards: !settings.includeBonusCards })}
                className="flex-1 min-w-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-800 cursor-pointer"
              >
                <span
                  className={`w-7 h-4 rounded-full relative transition-colors flex items-center shrink-0 ${
                    settings.includeBonusCards ? 'bg-slate-900' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`w-3 h-3 rounded-full bg-white shadow-xs transform transition-transform ${
                      settings.includeBonusCards ? 'translate-x-3.5' : 'translate-x-0.5'
                    }`}
                  />
                </span>
                <span className="truncate">万物 / 虚空</span>
              </button>

              <input
                ref={importInputRef}
                type="file"
                accept=".json,.docx,.txt,.md"
                className="hidden"
                onChange={handleImportFile}
              />
              <button
                type="button"
                disabled={isImporting}
                onClick={() => importInputRef.current?.click()}
                className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                {isImporting ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                <span>导入</span>
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="px-3 py-1.5 rounded-xl bg-white text-slate-800 text-[11px] font-medium flex items-center gap-1 border border-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3 h-3" />
                <span>导出</span>
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={deckSearch}
                onChange={e => setDeckSearch(e.target.value)}
                placeholder="搜索牌名或关键词"
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl bg-slate-50 border border-slate-200 outline-none text-slate-800"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto pb-0.5 no-scrollbar">
              {ARCANA_TABS.map(at => (
                <button
                  key={at.id}
                  type="button"
                  onClick={() => setDeckArcanaFilter(at.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    deckArcanaFilter === at.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {at.label}
                </button>
              ))}
            </div>
          </div>

          {/* 轻量纯白卡片列表（无 backdrop-filter，60fps 丝滑无灰块） */}
          <div className="flex-1 overflow-y-auto overscroll-contain px-3 py-2.5 space-y-2">
            {filteredDeck.map(card => (
              <button
                key={card.id}
                type="button"
                onClick={() => setEditingCard({ ...card })}
                className="w-full rounded-2xl p-2.5 bg-white border border-slate-200/80 flex items-center gap-3 text-left cursor-pointer active:bg-slate-50"
              >
                <div className="w-10 h-14 rounded-lg overflow-hidden shrink-0 border border-[#d8bd84]/45 bg-[#1a2130] flex items-center justify-center text-[#e8cf95]">
                  {card.imageUrl ? (
                    <img
                      src={card.imageUrl}
                      alt={card.nameCn}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-base">{SUIT_GLYPH[card.arcana]}</span>
                  )}
                </div>
                <div className="min-w-0 flex-1 text-slate-900">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[13px] font-semibold truncate">{card.nameCn}</span>
                    <span className="text-[10px] text-slate-400 truncate">{card.nameEn}</span>
                  </div>
                  <div className="text-[10px] text-slate-500 truncate mt-0.5">
                    {card.suitLabel}
                    {card.isBonus && !settings.includeBonusCards ? ' · 未启用' : ''}
                    {card.guidebookText.trim() ? ' · 已录原文' : ' · 待录原文'}
                  </div>
                  <div className="text-[11px] text-slate-600 truncate mt-0.5">{card.upright}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="px-3 py-2.5 shrink-0 border-b border-slate-200/70 bg-white/75">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={historySearch}
                onChange={e => setHistorySearch(e.target.value)}
                placeholder="搜索问题、牌名或解读"
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl bg-slate-50 border border-slate-200 outline-none text-slate-800"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain px-3 py-2.5 space-y-2">
            {filteredHistory.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">暂无历史记录</div>
            ) : (
              filteredHistory.map(rec => (
                <div
                  key={rec.id}
                  className="rounded-2xl p-3 bg-white border border-slate-200/80 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedRecord(rec)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="text-[13px] font-semibold text-slate-900 line-clamp-2">{rec.question}</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        {formatDateTime(rec.createdAt)} · {rec.spreadName}
                      </div>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setSelectedRecord(rec)}
                        className="p-1.5 rounded-lg bg-slate-100 text-slate-700 cursor-pointer"
                        aria-label="查看解读"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteId === rec.id ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteRecord(rec.id)}
                          className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-medium whitespace-nowrap cursor-pointer"
                        >
                          确认
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(rec.id)}
                          className="p-1.5 rounded-lg text-rose-500 bg-rose-50 cursor-pointer"
                          aria-label="删除"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {rec.drawnCards.map(dc => (
                      <span
                        key={`${rec.id}_${dc.slotIndex}`}
                        className={`text-[10px] px-1.5 py-0.5 rounded-md ${
                          dc.isReversed
                            ? 'bg-rose-500/12 text-rose-700'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {dc.nameCn}·{dc.isReversed ? '逆' : '正'}
                      </span>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 抽牌详情浮层（Portal 到 body，彻底摆脱抽屉 transform 裁剪） */}
      {peekCard && createPortal(
        <div
          className="fixed inset-0 z-[140] bg-black/60 flex items-center justify-center p-4"
          onClick={() => setPeekCard(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[#1b2030] text-[#f3e5c5] border border-[#d8bd84]/45 p-4 space-y-3 max-h-[85dvh] overflow-y-auto overscroll-contain shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] text-[#d8bd84]">
                  牌位 {peekCard.slotIndex} · {peekCard.slotName}
                </div>
                <div className="text-base font-semibold mt-0.5">
                  {peekCard.nameCn}{' '}
                  <span className="text-xs font-normal opacity-70">{peekCard.nameEn}</span>
                </div>
                <div className="text-[11px] opacity-75 mt-0.5">{peekCard.slotMeaning}</div>
              </div>
              <button
                type="button"
                onClick={() => setPeekCard(null)}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="w-28 aspect-[2/3.2] mx-auto">
              <TarotCardFace
                card={{
                  nameCn: peekCard.nameCn,
                  nameEn: peekCard.nameEn,
                  arcana: peekCard.arcana,
                  suitLabel: peekCard.suitLabel,
                  isReversed: peekCard.isReversed,
                  imageUrl: deckImageMap.get(peekCard.cardId),
                }}
              />
            </div>
            <div className="space-y-2 text-xs leading-relaxed">
              <div className="rounded-xl p-2.5 bg-white/6">
                <div className="text-[10px] text-[#d8bd84] mb-0.5">
                  {peekCard.isReversed ? '逆位解释' : '正位解释'}
                </div>
                <div className="whitespace-pre-wrap">
                  {peekCard.isReversed ? peekCard.reversed : peekCard.upright}
                </div>
              </div>
              <div className="rounded-xl p-2.5 bg-white/6">
                <div className="text-[10px] text-[#d8bd84] mb-0.5">卡牌原文（牌意）</div>
                <div className="whitespace-pre-wrap">
                  {peekCard.guidebookText.trim() || '说明书资料不足'}
                </div>
              </div>
              {peekCard.authorNote.trim() && (
                <div className="rounded-xl p-2.5 bg-white/6">
                  <div className="text-[10px] text-[#d8bd84] mb-0.5">作者解读</div>
                  <div className="whitespace-pre-wrap">{peekCard.authorNote}</div>
                </div>
              )}
              {peekCard.meditation.trim() && (
                <div className="rounded-xl p-2.5 bg-white/6 italic opacity-90">
                  “{peekCard.meditation}”
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* 牌义编辑浮层（Portal 到 body，彻底摆脱抽屉 transform 裁剪与键盘遮挡） */}
      {editingCard && createPortal(
        <div
          className="fixed inset-0 z-[140] bg-black/60 flex items-center justify-center p-4"
          onClick={() => setEditingCard(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white text-slate-900 shadow-2xl flex flex-col max-h-[86dvh] overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div className="text-sm font-semibold truncate">
                编辑 · {editingCard.nameCn} ({editingCard.nameEn})
              </div>
              <button
                type="button"
                onClick={() => setEditingCard(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-3 text-xs">
              <div className="flex items-center gap-3">
                <div className="w-16 h-24 rounded-xl overflow-hidden bg-[#1a2130] border border-slate-200 shrink-0 flex items-center justify-center text-[#e8cf95]">
                  {editingCard.imageUrl ? (
                    <img
                      src={editingCard.imageUrl}
                      alt={editingCard.nameCn}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="w-5 h-5 opacity-60" />
                  )}
                </div>
                <div className="flex flex-col gap-1.5">
                  <input
                    ref={cardImgInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleUploadCardImage}
                  />
                  <button
                    type="button"
                    onClick={() => cardImgInputRef.current?.click()}
                    className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-medium whitespace-nowrap cursor-pointer"
                  >
                    上传牌面图
                  </button>
                  {editingCard.imageUrl && (
                    <button
                      type="button"
                      onClick={() => setEditingCard(prev => (prev ? { ...prev, imageUrl: undefined } : prev))}
                      className="px-3 py-1 rounded-xl bg-slate-100 text-slate-600 text-[11px] whitespace-nowrap cursor-pointer"
                    >
                      移除图片
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-500">中文牌名</span>
                  <input
                    type="text"
                    value={editingCard.nameCn}
                    onChange={e => setEditingCard(prev => (prev ? { ...prev, nameCn: e.target.value } : prev))}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-500">英文牌名</span>
                  <input
                    type="text"
                    value={editingCard.nameEn}
                    onChange={e => setEditingCard(prev => (prev ? { ...prev, nameEn: e.target.value } : prev))}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 outline-none"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] text-slate-500">正位解释</span>
                <textarea
                  rows={3}
                  value={editingCard.upright}
                  onChange={e => setEditingCard(prev => (prev ? { ...prev, upright: e.target.value } : prev))}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 outline-none resize-y"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] text-slate-500">逆位解释</span>
                <textarea
                  rows={3}
                  value={editingCard.reversed}
                  onChange={e => setEditingCard(prev => (prev ? { ...prev, reversed: e.target.value } : prev))}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 outline-none resize-y"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] text-slate-500">卡牌原文（牌意）</span>
                <textarea
                  rows={4}
                  value={editingCard.guidebookText}
                  onChange={e =>
                    setEditingCard(prev => (prev ? { ...prev, guidebookText: e.target.value } : prev))
                  }
                  className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 outline-none resize-y"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] text-slate-500">作者解读</span>
                <textarea
                  rows={3}
                  value={editingCard.authorNote}
                  onChange={e =>
                    setEditingCard(prev => (prev ? { ...prev, authorNote: e.target.value } : prev))
                  }
                  className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 outline-none resize-y"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] text-slate-500">冥想短句</span>
                <input
                  type="text"
                  value={editingCard.meditation}
                  onChange={e =>
                    setEditingCard(prev => (prev ? { ...prev, meditation: e.target.value } : prev))
                  }
                  className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 outline-none"
                />
              </label>
            </div>
            <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-end gap-2 shrink-0 bg-white">
              <button
                type="button"
                onClick={() => setEditingCard(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-600 text-xs whitespace-nowrap cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleSaveCardEdit}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-medium whitespace-nowrap cursor-pointer"
              >
                保存
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* 历史详情浮层（Portal 到 body） */}
      {selectedRecord && createPortal(
        <div
          className="fixed inset-0 z-[140] bg-black/60 flex items-center justify-center p-4"
          onClick={() => setSelectedRecord(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white text-slate-900 shadow-2xl flex flex-col max-h-[86dvh] overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">{selectedRecord.spreadName}</div>
                <div className="text-[10px] text-slate-500">{formatDateTime(selectedRecord.createdAt)}</div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-3 text-xs">
              <div className="rounded-xl p-3 bg-slate-50 space-y-1">
                <div className="font-semibold text-slate-900">{selectedRecord.question}</div>
                {selectedRecord.background && (
                  <div className="text-slate-600">背景：{selectedRecord.background}</div>
                )}
                {selectedRecord.focus && (
                  <div className="text-slate-600">方向：{selectedRecord.focus}</div>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {selectedRecord.drawnCards.map(dc => (
                  <span
                    key={`${selectedRecord.id}_d_${dc.slotIndex}`}
                    className={`px-2 py-1 rounded-lg text-[11px] font-medium ${
                      dc.isReversed
                        ? 'bg-rose-500/12 text-rose-700'
                        : 'bg-emerald-500/12 text-emerald-700'
                    }`}
                  >
                    {dc.slotIndex}.{dc.slotName}：{dc.nameCn}（{dc.isReversed ? '逆' : '正'}）
                  </span>
                ))}
              </div>
              <div className="space-y-2">
                {renderReadingSections(selectedRecord.aiReading).map((sec, idx) => (
                  <div key={`${sec.title}_${idx}`} className="rounded-xl p-3 bg-slate-50 space-y-1">
                    <div className="font-semibold text-slate-900">{sec.title}</div>
                    <div className="text-slate-700 leading-relaxed whitespace-pre-wrap">{sec.body}</div>
                  </div>
                ))}
              </div>
            </div>
            <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between gap-2 shrink-0 bg-white">
              <button
                type="button"
                onClick={() => handleDeleteRecord(selectedRecord.id)}
                className="px-3.5 py-2 rounded-xl bg-rose-50 text-rose-600 text-xs font-medium whitespace-nowrap cursor-pointer"
              >
                删除
              </button>
              <button
                type="button"
                onClick={() => copyTextToClipboard(selectedRecord.aiReading, '已复制解读')}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-medium flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" /> 复制解读
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
