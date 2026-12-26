import React from 'react';
import { ComponentBoxStyle, ThemeColors, ThemeComponentId } from '../types';
import {
  ArrowLeft, Palette, Image as ImageIcon, RotateCcw, Sliders, Eye,
  Maximize2, Type, Droplets, Check, MessageCircle, Users, Compass, User, Heart,
  Search, Camera, Phone, Video, MoreVertical, Mic, Smile, Plus, Volume2,
  MessageSquarePlus, MoreHorizontal, ChevronLeft, ChevronRight, CreditCard, Star,
  BookOpen, Brain, Music, Activity, Terminal, Feather, Copy, Layers, CheckCircle2,
  MapPin, CloudSun, ReceiptText, Bookmark
} from 'lucide-react';
import { defaultTheme, compressImageFile } from '../utils/storage';
import {
  THEME_COMPONENT_GROUPS,
  THEME_COMPONENT_META,
  THEME_COMPONENT_META_MAP,
  ThemeComponentGroup,
  applyPresetToAllComponents,
  colorWithAlpha,
  getComponentSeed,
  getContrastTextColor,
  materializeThemeComponents,
  resolveCardSubTextColor,
  resolveComponentStyle,
  resolveRedPacketCardStyle,
  resolveThemeAccent,
  resolveTransferCardStyle,
  updateSingleComponentStyle,
} from '../utils/themeStyle';
import { MemeStickerCard } from '../utils/memes';

interface Props {
  theme: ThemeColors;
  onUpdateTheme: (theme: ThemeColors) => void;
  onClose: () => void;
}

type PreviewScreenTab = 'list' | 'contacts' | 'moments_empty' | 'moments' | 'me' | 'chat' | 'chat_panels' | 'wallet';

const PREVIEW_TABS: { id: PreviewScreenTab; label: string }[] = [
  { id: 'list', label: '1.未眠首页' },
  { id: 'contacts', label: '2.通讯录' },
  { id: 'moments_empty', label: '3.发现(空)' },
  { id: 'moments', label: '4.发现(动态)' },
  { id: 'me', label: '5.我的页面' },
  { id: 'chat', label: '6.聊天详情' },
  { id: 'chat_panels', label: '7.功能面板与弹框' },
  { id: 'wallet', label: '8.服务钱包' },
];

const ME_ITEM_IDS: ThemeComponentId[] = [
  'meWalletItem',
  'meFavoritesItem',
  'meThemeItem',
  'meBootSplashItem',
  'meMemoryItem',
  'meWorldBookItem',
  'meApiVoiceItem',
  'meLogsItem',
  'meOtherItem',
];

function isLightHex(hex: string): boolean {
  const m = hex.replace('#', '').match(/^([0-9a-fA-F]{6})$/);
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.65;
}

function toHexColor(val: string | undefined, fallback: string): string {
  if (!val) return fallback;
  const trimmed = val.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
  }
  const rgbMatch = trimmed.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgbMatch) {
    const r = Math.max(0, Math.min(255, Number(rgbMatch[1]))).toString(16).padStart(2, '0');
    const g = Math.max(0, Math.min(255, Number(rgbMatch[2]))).toString(16).padStart(2, '0');
    const b = Math.max(0, Math.min(255, Number(rgbMatch[3]))).toString(16).padStart(2, '0');
    return `#${r}${g}${b}`;
  }
  return fallback;
}

function parseHexCandidate(raw: string): string | null {
  const s = raw.trim();
  const body = s.startsWith('#') ? s.slice(1) : s;
  if (/^[0-9a-fA-F]{6}$/.test(body)) {
    return `#${body.toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(body)) {
    return `#${body[0]}${body[0]}${body[1]}${body[1]}${body[2]}${body[2]}`.toLowerCase();
  }
  return null;
}

const ColorWithHexField: React.FC<{
  label: string;
  hexValue: string;
  onChangeHex: (hex: string) => void;
}> = ({ label, hexValue, onChangeHex }) => {
  const [draft, setDraft] = React.useState(hexValue);
  React.useEffect(() => {
    setDraft(hexValue);
  }, [hexValue]);

  return (
    <div>
      <label className="text-[10.5px] text-slate-500 block mb-1 truncate">{label}</label>
      <div className="flex items-center gap-1.5 h-9 px-1.5 rounded-xl border border-slate-200 bg-white">
        <input
          type="color"
          value={hexValue}
          onChange={e => onChangeHex(e.target.value)}
          className="w-6 h-6 rounded-lg border-0 bg-transparent cursor-pointer p-0 shrink-0"
        />
        <input
          type="text"
          maxLength={7}
          value={draft}
          onChange={e => {
            const next = e.target.value;
            setDraft(next);
            const parsed = parseHexCandidate(next);
            if (parsed && next.replace('#', '').length === 6) {
              onChangeHex(parsed);
            }
          }}
          onBlur={() => {
            const parsed = parseHexCandidate(draft);
            if (parsed) {
              setDraft(parsed);
              onChangeHex(parsed);
            } else {
              setDraft(hexValue);
            }
          }}
          placeholder="#000000"
          spellCheck={false}
          className="w-full min-w-0 bg-transparent text-[11px] font-mono text-slate-800 outline-none"
        />
      </div>
    </div>
  );
};

function isThemeDraftDirty(a: ThemeColors, b: ThemeColors): boolean {
  if (a === b) return false;
  if ((a.backgroundImage || '') !== (b.backgroundImage || '')) return true;
  const keysA = Object.keys(a) as (keyof ThemeColors)[];
  const keysB = Object.keys(b) as (keyof ThemeColors)[];
  for (const k of new Set([...keysA, ...keysB])) {
    if (k === 'backgroundImage' || k === 'components' || k === 'updatedAt') continue;
    if (a[k] !== b[k]) return true;
  }
  const compA = a.components || {};
  const compB = b.components || {};
  const compKeys = new Set([
    ...Object.keys(compA),
    ...Object.keys(compB),
  ]) as Set<ThemeComponentId>;
  for (const cid of compKeys) {
    const ca = compA[cid];
    const cb = compB[cid];
    if (ca === cb) continue;
    if (!ca || !cb) return true;
    if (
      ca.bgColor !== cb.bgColor ||
      ca.bgOpacity !== cb.bgOpacity ||
      ca.blurPx !== cb.blurPx ||
      ca.borderColor !== cb.borderColor ||
      ca.borderOpacity !== cb.borderOpacity ||
      ca.radiusPx !== cb.radiusPx ||
      ca.paddingX !== cb.paddingX ||
      ca.paddingY !== cb.paddingY ||
      ca.textColor !== cb.textColor
    ) {
      return true;
    }
  }
  return false;
}

export const ThemeSettingsView: React.FC<Props> = ({ theme, onUpdateTheme, onClose }) => {
  const committed = React.useMemo(
    () => materializeThemeComponents({ ...defaultTheme, ...theme }),
    [theme]
  );
  const [current, setCurrent] = React.useState<ThemeColors>(committed);
  const lastCommittedUpdatedAtRef = React.useRef<number | undefined>(committed.updatedAt);

  const [previewTab, setPreviewTab] = React.useState<PreviewScreenTab>('list');
  const [homePreviewSubTab, setHomePreviewSubTab] = React.useState<'home' | 'library'>('home');
  const [activeGroup, setActiveGroup] = React.useState<ThemeComponentGroup>('home');
  const [selectedId, setSelectedId] = React.useState<ThemeComponentId>('homeSessionCard');
  const [specialCardTab, setSpecialCardTab] = React.useState<'red_packet' | 'transfer'>('red_packet');
  const [specialPreviewStatus, setSpecialPreviewStatus] = React.useState<'pending' | 'done' | 'rejected'>('pending');
  const [walletPreviewSubTab, setWalletPreviewSubTab] = React.useState<'overview' | 'lingqian' | 'lingqiantong'>('overview');
  const [applyToast, setApplyToast] = React.useState(false);
  const [copyToast, setCopyToast] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (committed.updatedAt !== lastCommittedUpdatedAtRef.current) {
      lastCommittedUpdatedAtRef.current = committed.updatedAt;
      setCurrent(committed);
    }
  }, [committed]);

  const isDirty = React.useMemo(
    () => isThemeDraftDirty(current, committed),
    [current, committed]
  );

  const selectComponent = (id: ThemeComponentId, switchPreview?: PreviewScreenTab) => {
    const meta = THEME_COMPONENT_META_MAP[id];
    setSelectedId(id);
    if (id === 'homeLibraryDrawer' || id === 'homeLibraryCard') setHomePreviewSubTab('library');
    else if (id === 'homeTopBar' || id === 'homeSearchBox' || id === 'homeSessionCard' || id === 'homeLongPressMenu') setHomePreviewSubTab('home');
    if (id === 'walletOverviewCard') setWalletPreviewSubTab('overview');
    else if (id === 'walletLingqianPage') setWalletPreviewSubTab('lingqian');
    else if (id === 'walletLqtHeader' || id === 'walletLqtCard') setWalletPreviewSubTab('lingqiantong');
    if (meta) {
      setActiveGroup(meta.group);
      const targetTab =
        switchPreview ||
        (id === 'momentsEmptyBox'
          ? 'moments_empty'
          : THEME_COMPONENT_GROUPS.find(g => g.id === meta.group)?.previewTab);
      if (targetTab) {
        setPreviewTab(targetTab);
      }
    } else if (switchPreview) {
      setPreviewTab(switchPreview);
    }
  };

  const applyUpdate = (patch: Partial<ThemeColors>) => {
    setCurrent(prev => ({ ...prev, ...patch }));
  };

  const updateComponent = (id: ThemeComponentId, patch: Partial<ComponentBoxStyle>) => {
    setCurrent(prev => updateSingleComponentStyle(prev, id, patch));
  };

  const handleResetSingleComponent = (id: ThemeComponentId) => {
    const seed = getComponentSeed(defaultTheme, id);
    updateComponent(id, seed);
  };

  const handleCopyMeRowStyleToAllMeItems = () => {
    const src = resolveComponentStyle(current, selectedId).config;
    setCurrent(prev => {
      let next = prev;
      for (const id of ME_ITEM_IDS) {
        if (id === selectedId) continue;
        next = updateSingleComponentStyle(next, id, {
          bgColor: src.bgColor,
          bgOpacity: src.bgOpacity,
          blurPx: src.blurPx,
          borderColor: src.borderColor,
          borderOpacity: src.borderOpacity,
          radiusPx: src.radiusPx,
          paddingX: src.paddingX,
          paddingY: src.paddingY,
          textColor: src.textColor,
        });
      }
      return next;
    });
    setCopyToast('已复制到「我的」页其余条目');
    window.setTimeout(() => setCopyToast(null), 2200);
  };

  const handleConfirmApply = () => {
    const stamped = materializeThemeComponents({
      ...current,
      updatedAt: Date.now(),
    });
    lastCommittedUpdatedAtRef.current = stamped.updatedAt;
    setCurrent(stamped);
    onUpdateTheme(stamped);
    setApplyToast(true);
    window.setTimeout(() => setApplyToast(false), 2000);
  };

  const handleDiscardDraft = () => {
    setCurrent(committed);
  };

  const handlePureTransparentPreset = () => {
    setCurrent(prev => applyPresetToAllComponents(prev, 'pure_transparent'));
  };

  const handleFrostedPreset = (level: 'light' | 'soft') => {
    setCurrent(prev =>
      applyPresetToAllComponents(prev, level === 'light' ? 'frosted_light' : 'frosted_soft')
    );
  };

  const handleResetAll = () => {
    setCurrent(materializeThemeComponents({ ...defaultTheme }));
  };

  const buildGradient = (start: string, mid: string, end: string, angle: number) =>
    `linear-gradient(${angle}deg, ${start} 0%, ${mid} 48%, ${end} 100%)`;

  const updateGradientPart = (
    patch: Partial<Pick<ThemeColors, 'gradientStart' | 'gradientMid' | 'gradientEnd' | 'gradientAngle'>>
  ) => {
    const start = patch.gradientStart ?? current.gradientStart ?? '#cde7ff';
    const mid = patch.gradientMid ?? current.gradientMid ?? '#f6d5f7';
    const end = patch.gradientEnd ?? current.gradientEnd ?? '#d2dbff';
    const angle = patch.gradientAngle ?? current.gradientAngle ?? 135;
    applyUpdate({
      ...patch,
      bgColorMode: 'gradient',
      backgroundMode: 'color',
      backgroundColor: buildGradient(start, mid, end, angle),
    });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const base64 = await compressImageFile(file, 1280, 0.82);
      applyUpdate({
        backgroundMode: 'image',
        backgroundImage: base64,
      });
    } catch {
      // ignore invalid image
    }
    e.target.value = '';
  };

  // 使用与真实页面完全一致的 resolveComponentStyle
  const bottomNavStyle = resolveComponentStyle(current, 'bottomNav');
  const homeTopStyle = resolveComponentStyle(current, 'homeTopBar');
  const homeSearchStyle = resolveComponentStyle(current, 'homeSearchBox');
  const homeSessionStyle = resolveComponentStyle(current, 'homeSessionCard');
  const homeLibraryDrawerStyle = resolveComponentStyle(current, 'homeLibraryDrawer');
  const homeLibraryCardStyle = resolveComponentStyle(current, 'homeLibraryCard');

  const contactsTopStyle = resolveComponentStyle(current, 'contactsTopBar');
  const contactsSearchStyle = resolveComponentStyle(current, 'contactsSearchBox');
  const contactsGroupStyle = resolveComponentStyle(current, 'contactsGroupCard');
  const contactsFriendStyle = resolveComponentStyle(current, 'contactsFriendCard');

  const momentsCoverStyle = resolveComponentStyle(current, 'momentsCoverArea');
  const momentsEmptyStyle = resolveComponentStyle(current, 'momentsEmptyBox');
  const momentsPostStyle = resolveComponentStyle(current, 'momentsPostCard');
  const momentsImgStyle = resolveComponentStyle(current, 'momentsImageFrame');
  const momentsCommentStyle = resolveComponentStyle(current, 'momentsCommentBox');

  const meProfileStyle = resolveComponentStyle(current, 'meProfileHeader');
  const meWalletStyle = resolveComponentStyle(current, 'meWalletItem');
  const meFavoritesStyle = resolveComponentStyle(current, 'meFavoritesItem');
  const meThemeStyle = resolveComponentStyle(current, 'meThemeItem');
  const meBootSplashStyle = resolveComponentStyle(current, 'meBootSplashItem');
  const meMemoryStyle = resolveComponentStyle(current, 'meMemoryItem');
  const meWorldBookStyle = resolveComponentStyle(current, 'meWorldBookItem');
  const meApiVoiceStyle = resolveComponentStyle(current, 'meApiVoiceItem');
  const meLogsStyle = resolveComponentStyle(current, 'meLogsItem');
  const meOtherStyle = resolveComponentStyle(current, 'meOtherItem');

  const chatHeaderStyle = resolveComponentStyle(current, 'chatHeaderBar');
  const chatMsgAreaStyle = resolveComponentStyle(current, 'chatMessageArea');
  const chatUserStyle = resolveComponentStyle(current, 'chatUserBubble');
  const chatCharStyle = resolveComponentStyle(current, 'chatCharBubble');
  const chatVoiceStyle = resolveComponentStyle(current, 'chatVoiceBar');
  const chatMemeStyle = resolveComponentStyle(current, 'chatMemeCard');
  const chatLocationStyle = resolveComponentStyle(current, 'chatLocationCard');
  const chatWeatherStyle = resolveComponentStyle(current, 'chatWeatherCard');
  const chatInputStyle = resolveComponentStyle(current, 'chatInputBar');
  const chatToolboxStyle = resolveComponentStyle(current, 'chatToolboxPanel');
  const chatContextMenuStyle = resolveComponentStyle(current, 'chatContextMenu');
  const homeLongPressStyle = resolveComponentStyle(current, 'homeLongPressMenu');
  const chatLocationModalStyle = resolveComponentStyle(current, 'chatLocationModal');
  const chatWeatherModalStyle = resolveComponentStyle(current, 'chatWeatherModal');
  const chatMusicModalStyle = resolveComponentStyle(current, 'chatMusicModal');
  const chatCallLogModalStyle = resolveComponentStyle(current, 'chatCallLogModal');
  const chatSearchModalStyle = resolveComponentStyle(current, 'chatSearchModal');
  const chatQuickApiStyle = resolveComponentStyle(current, 'chatQuickApiDrawer');
  const walletOverviewStyle = resolveComponentStyle(current, 'walletOverviewCard');
  const walletLingqianStyle = resolveComponentStyle(current, 'walletLingqianPage');
  const walletLqtHeaderStyle = resolveComponentStyle(current, 'walletLqtHeader');
  const walletLqtCardStyle = resolveComponentStyle(current, 'walletLqtCard');
  const chatPreviewRedPacket = resolveRedPacketCardStyle(
    current,
    specialPreviewStatus === 'done' ? 'opened' : specialPreviewStatus === 'rejected' ? 'rejected' : 'unread'
  );
  const chatPreviewTransfer = resolveTransferCardStyle(
    current,
    specialPreviewStatus === 'done' ? 'received' : specialPreviewStatus === 'rejected' ? 'rejected' : 'pending'
  );

  const selectedMeta = THEME_COMPONENT_META_MAP[selectedId];
  const selectedResolved = resolveComponentStyle(current, selectedId);
  const selectedCfg = selectedResolved.config;
  const groupComponents = THEME_COMPONENT_META.filter(m => m.group === activeGroup && m.id !== 'momentsTopBar');

  const titleFontSize = current.titleFontSizePx ?? 15;
  const subtitleFontSize = current.subtitleFontSizePx ?? 11;
  const bubbleFontSize = current.bubbleFontSizePx ?? 13;
  const bubbleLineHeight = current.bubbleLineHeight ?? 1.48;
  const messageGap = current.messageGapPx ?? 14;
  const previewAccentColor = resolveThemeAccent(current);
  const previewAccentText = getContrastTextColor(previewAccentColor);
  const previewHomeSubColor = resolveCardSubTextColor(current, homeSessionStyle, 'homeSessionCard');
  const previewFriendSubColor = resolveCardSubTextColor(current, contactsFriendStyle, 'contactsFriendCard');
  const confirmAccentHex = toHexColor(previewAccentColor, '#0284c7');
  const confirmBtnTextColor = isLightHex(confirmAccentHex) ? '#0f172a' : '#ffffff';

  // 钱包预览配色：跟随当前背景/主题且禁用黄绿高亮色
  const isYellowOrGreenHex = (hex: string) => {
    const m = hex.toLowerCase().match(/^#([0-9a-f]{6})$/);
    if (!m) return false;
    const n = parseInt(m[1], 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    if (r > 180 && g > 140 && b < 90) return true;
    if (g > 165 && r < 110 && b < 130) return true;
    return false;
  };
  const walletSafeAccentHex = isYellowOrGreenHex(confirmAccentHex) ? '#475569' : confirmAccentHex;
  const walletAccentText = isLightHex(walletSafeAccentHex) ? '#0f172a' : '#ffffff';
  const walletEmblemBg = colorWithAlpha(walletSafeAccentHex, 0.86);
  const walletPrimaryBtnStyle: React.CSSProperties = {
    backgroundColor: colorWithAlpha(walletSafeAccentHex, isLightHex(walletSafeAccentHex) ? 0.88 : 0.84),
    color: walletAccentText,
    border: `1px solid ${colorWithAlpha('#ffffff', 0.45)}`,
  };
  const walletSecondaryBtnStyle: React.CSSProperties = {
    backgroundColor: colorWithAlpha('#ffffff', 0.34),
    color: walletLqtCardStyle.textColor || '#1e293b',
    border: `1px solid ${colorWithAlpha('#ffffff', 0.58)}`,
  };

  const selectRing = (id: ThemeComponentId) =>
    selectedId === id ? 'ring-2 ring-sky-500 ring-offset-1 ring-offset-transparent' : '';

  const previewPillStyle = (st: React.CSSProperties): React.CSSProperties => ({
    ...st,
    backdropFilter: undefined,
    WebkitBackdropFilter: undefined,
  });

  const renderPreviewBottomNav = (active: 'list' | 'contacts' | 'moments' | 'me') => (
    <div
      onClick={e => {
        e.stopPropagation();
        selectComponent('bottomNav');
      }}
      className={`w-[calc(100%-24px)] max-w-[290px] mx-auto mb-2 mt-1 min-h-[42px] grid grid-cols-4 items-center cursor-pointer transition-all relative z-10 ${selectRing('bottomNav')}`}
      style={bottomNavStyle.boxStyle}
    >
      {[
        { id: 'list' as const, label: '未眠', icon: MessageCircle },
        { id: 'contacts' as const, label: '通讯录', icon: Users },
        { id: 'moments' as const, label: '发现', icon: Compass },
        { id: 'me' as const, label: '我', icon: User },
      ].map(item => {
        const Icon = item.icon;
        const isOn = active === item.id;
        return (
          <div
            key={item.id}
            className="flex flex-col items-center justify-center text-[9px] leading-tight"
            style={{ color: isOn ? previewAccentColor : bottomNavStyle.textColor }}
          >
            <Icon className="w-3.5 h-3.5 mb-0.5" />
            <span className={isOn ? 'font-bold' : 'opacity-80'}>{item.label}</span>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="flex flex-col h-full bg-transparent text-slate-800 relative overflow-hidden">
      {/* 与主屏幕完全一致的背景层结构：z-0 壁纸底层 + z-10 前景容器 */}
      <div
        className="absolute inset-0 pointer-events-none z-0"
        style={{
          background:
            current.backgroundMode === 'image' && current.backgroundImage
              ? `url(${current.backgroundImage}) center/cover no-repeat`
              : current.backgroundColor,
          filter: (current.wallpaperBlurPx ?? 0) > 0 ? `blur(${current.wallpaperBlurPx}px)` : undefined,
          transform: (current.wallpaperBlurPx ?? 0) > 0 ? 'scale(1.06)' : undefined,
        }}
      />
      {(current.wallpaperOverlayOpacity ?? 0) > 0 && (
        <div
          className="absolute inset-0 pointer-events-none z-0"
          style={{ backgroundColor: `rgba(255, 255, 255, ${current.wallpaperOverlayOpacity})` }}
        />
      )}

      {/* 顶部控制栏 */}
      <div
        className="min-h-12 px-3 py-2 flex items-center justify-between sticky top-0 z-20 shrink-0 transition-colors"
        style={{
          ...chatHeaderStyle.surfaceStyle,
          borderRadius: 0,
        }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-0.5 px-2 py-1.5 -ml-1 rounded-xl hover:opacity-80 active:scale-95 transition-all cursor-pointer shrink-0"
            style={{ color: chatHeaderStyle.textColor }}
          >
            <ArrowLeft className="w-5 h-5 stroke-[2.2]" />
            <span className="text-xs font-semibold">返回</span>
          </button>
          <div className="w-[1px] h-4 bg-current opacity-20 mx-0.5" style={{ color: chatHeaderStyle.textColor }} />
          <Palette className="w-4 h-4 text-sky-600 shrink-0" />
          <h2 className="font-bold text-sm truncate" style={{ color: chatHeaderStyle.textColor }}>
            外观与分框独立美化
          </h2>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handlePureTransparentPreset}
            className="px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
            style={chatHeaderStyle.pillButtonStyle}
            title="一键切换全部框体零底色零模糊"
          >
            <Droplets className="w-3 h-3 text-sky-600" />
            <span>一键纯透明</span>
          </button>
          <button
            type="button"
            onClick={handleResetAll}
            className="p-1.5 rounded-lg hover:opacity-75 text-xs flex items-center gap-1 cursor-pointer"
            style={{ color: chatHeaderStyle.textColor }}
            title="恢复全部默认样式"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 主滚动区域 */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-4 pb-6 relative z-10">
        {/* 0. 实景组件预览区 */}
        <div className="p-3 rounded-3xl bg-white/82 border border-white/90 shadow-sm space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-sky-600" />
              <span>界面实景预览</span>
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-100 text-sky-700 font-semibold truncate max-w-[160px]">
              {selectedMeta.label}
            </span>
          </div>

          {/* 7屏切换胶囊 */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
            {PREVIEW_TABS.map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPreviewTab(tab.id)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium shrink-0 cursor-pointer transition-all ${
                  previewTab === tab.id
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* 未眠首页 / 库 切换胶囊（放在预览框外，确保库预览左/上/下完全贴边无缝隙） */}
          {previewTab === 'list' && (
            <div className="flex items-center justify-center gap-1.5">
              {([
                { id: 'home' as const, label: '未眠首页' },
                { id: 'library' as const, label: '库（左向右滑）' },
              ]).map(sub => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => {
                    setHomePreviewSubTab(sub.id);
                    if (sub.id === 'home') selectComponent('homeSessionCard', 'list');
                    else selectComponent('homeLibraryDrawer', 'list');
                  }}
                  className={`px-2.5 py-1 rounded-full text-[10.5px] font-semibold cursor-pointer transition-all border ${
                    homePreviewSubTab === sub.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>
          )}

          {/* 真实壁纸预览画布 */}
          <div
            className="rounded-2xl border border-black/15 relative overflow-hidden min-h-[240px] flex flex-col"
            style={{ isolation: 'isolate', backgroundColor: '#e2e8f0' }}
          >
            <div
              className="absolute inset-0 z-0 pointer-events-none"
              style={{
                background:
                  current.backgroundMode === 'image' && current.backgroundImage
                    ? `url(${current.backgroundImage}) center/cover no-repeat`
                    : current.backgroundColor,
                filter: (current.wallpaperBlurPx ?? 0) > 0 ? `blur(${current.wallpaperBlurPx}px)` : undefined,
                transform: (current.wallpaperBlurPx ?? 0) > 0 ? 'scale(1.04)' : undefined,
              }}
            />
            {(current.wallpaperOverlayOpacity ?? 0) > 0 && (
              <div
                className="absolute inset-0 z-0 pointer-events-none"
                style={{ backgroundColor: `rgba(255, 255, 255, ${current.wallpaperOverlayOpacity})` }}
              />
            )}

            {/* 第1张：未眠首页 / 左向右滑出的库 */}
            {previewTab === 'list' && (
              <div className="relative z-10 flex-1 flex flex-col min-h-[240px]">
                {homePreviewSubTab === 'home' ? (
                  <>
                    <div
                      onClick={() => selectComponent('homeTopBar')}
                      className={`flex items-center justify-between cursor-pointer ${selectRing('homeTopBar')}`}
                      style={{ ...homeTopStyle.boxStyle, borderTopLeftRadius: 0, borderTopRightRadius: 0 }}
                    >
                      <span className="font-bold text-sm" style={{ color: homeTopStyle.textColor }}>
                        未眠 <span className="text-[11px] font-normal opacity-75">(2)</span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold" style={homeTopStyle.pillButtonStyle}>
                          群聊
                        </span>
                        <span
                          className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold"
                          style={{ backgroundColor: previewAccentColor, color: previewAccentText }}
                        >
                          + 新建
                        </span>
                      </div>
                    </div>

                    <div className="px-3 pt-2 pb-1">
                      <div
                        onClick={() => selectComponent('homeSearchBox')}
                        className={`flex items-center gap-1.5 text-[11px] cursor-pointer ${selectRing('homeSearchBox')}`}
                        style={homeSearchStyle.boxStyle}
                      >
                        <Search className="w-3.5 h-3.5 opacity-60" style={{ color: homeSearchStyle.textColor }} />
                        <span className="opacity-70" style={{ color: current.placeholderColor || homeSearchStyle.textColor }}>
                          搜索角色、群聊或聊天记录
                        </span>
                      </div>
                    </div>

                    <div className="px-3 py-1.5 space-y-2">
                      {[
                        { name: '顾晴舟', msg: '点击进入聊天...', color: '#4f46e5' },
                        { name: '黎栖庭', msg: '点击进入聊天...', color: '#0ea5e9' },
                      ].map(row => (
                        <div
                          key={row.name}
                          onClick={() => selectComponent('homeSessionCard')}
                          className={`flex items-center gap-2.5 cursor-pointer ${selectRing('homeSessionCard')}`}
                          style={homeSessionStyle.boxStyle}
                        >
                          <div
                            className="w-9 h-9 rounded-full text-white font-bold text-xs flex items-center justify-center shrink-0"
                            style={{ backgroundColor: row.color }}
                          >
                            {row.name[0]}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="font-bold text-xs truncate" style={{ color: homeSessionStyle.textColor }}>
                              {row.name}
                            </div>
                            <div className="text-[10.5px] truncate opacity-85" style={{ color: previewHomeSubColor }}>
                              {row.msg}
                            </div>
                          </div>
                        </div>
                      ))}
                      {/* 首页长按弹窗预览 homeLongPressMenu */}
                      <div className="flex justify-end pr-1 pt-0.5">
                        <div
                          onClick={() => selectComponent('homeLongPressMenu')}
                          className={`inline-flex items-center gap-2 text-[9.5px] font-medium cursor-pointer shadow-md ${selectRing('homeLongPressMenu')}`}
                          style={{
                            ...homeLongPressStyle.boxStyle,
                            color: homeLongPressStyle.textColor,
                          }}
                          title="点击调节未眠首页长按弹出框样式"
                        >
                          <span>置顶聊天</span>
                          <span className="opacity-30">|</span>
                          <span>不显示该角色</span>
                        </div>
                      </div>
                    </div>

                    {renderPreviewBottomNav('list')}
                  </>
                ) : (
                  <div className="relative flex-1 flex justify-start overflow-hidden">
                    <div className="absolute inset-0 bg-slate-900/25 pointer-events-none" />
                    <div
                      onClick={() => selectComponent('homeLibraryDrawer', 'list')}
                      className={`relative z-10 w-[86%] self-stretch shrink-0 overflow-hidden shadow-2xl flex flex-col cursor-pointer transition-all ${selectRing('homeLibraryDrawer')}`}
                      style={{
                        ...homeLibraryDrawerStyle.surfaceStyle,
                        borderLeft: 'none',
                        borderTop: 'none',
                        borderBottom: 'none',
                        borderTopLeftRadius: '0px',
                        borderBottomLeftRadius: '0px',
                        borderTopRightRadius: `${homeLibraryDrawerStyle.config.radiusPx ?? 24}px`,
                        borderBottomRightRadius: `${homeLibraryDrawerStyle.config.radiusPx ?? 24}px`,
                        color: homeLibraryDrawerStyle.textColor,
                      }}
                    >
                      <div className="px-3 py-2 flex items-center justify-between border-b border-white/30 text-[10.5px] font-semibold">
                        <span className="opacity-75">‹ 返回</span>
                        <span>库</span>
                        <span className="px-2 py-0.5 rounded-lg bg-slate-900/80 text-white text-[9.5px]">+ 新建</span>
                      </div>
                      <div className="px-3 py-1.5 flex items-center justify-between gap-1 border-b border-white/25 text-[9px]">
                        <div className="flex items-center gap-1">
                          <span className="px-1.5 py-0.5 rounded bg-white/80 text-slate-900 font-semibold">全部</span>
                          <span className="opacity-70">样式</span>
                          <span className="opacity-70">组件</span>
                        </div>
                        <span className="px-2 py-0.5 rounded-lg bg-rose-500 text-white font-medium flex items-center gap-0.5">
                          <Bookmark className="w-2.5 h-2.5" />
                          <span>保存当前美化</span>
                        </span>
                      </div>
                      <div className="p-2.5 space-y-2">
                        <div
                          onClick={e => {
                            e.stopPropagation();
                            selectComponent('homeLibraryCard', 'list');
                          }}
                          className={`flex items-center justify-between gap-2 cursor-pointer shadow-xs ${selectRing('homeLibraryCard')}`}
                          style={{
                            ...homeLibraryCardStyle.boxStyle,
                            color: homeLibraryCardStyle.textColor,
                          }}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <BookOpen className="w-4 h-4 shrink-0 opacity-80" />
                            <div className="min-w-0">
                              <div className="text-[10.5px] font-semibold truncate">TXT 小说阅读器</div>
                              <div className="text-[8.5px] opacity-65 truncate">导入TXT · 书签 · 听书</div>
                            </div>
                          </div>
                          <span className="px-2 py-0.5 rounded-lg bg-slate-900/80 text-white text-[9px] shrink-0">打开</span>
                        </div>
                        <div
                          onClick={e => {
                            e.stopPropagation();
                            selectComponent('homeLibraryCard', 'list');
                          }}
                          className={`space-y-1 cursor-pointer shadow-xs ${selectRing('homeLibraryCard')}`}
                          style={{
                            ...homeLibraryCardStyle.boxStyle,
                            color: homeLibraryCardStyle.textColor,
                          }}
                        >
                          <div className="flex items-center justify-between text-[10.5px] font-semibold">
                            <span>磨砂半透方案</span>
                            <span className="text-[8.5px] opacity-65">THEME</span>
                          </div>
                          <div className="text-[8.5px] opacity-65">应用到应用 · 引用到聊天</div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 第2张：通讯录页 */}
            {previewTab === 'contacts' && (
              <div className="relative z-10 flex flex-col">
                <div
                  onClick={() => selectComponent('contactsTopBar')}
                  className={`flex items-center justify-between cursor-pointer ${selectRing('contactsTopBar')}`}
                  style={{ ...contactsTopStyle.boxStyle, borderTopLeftRadius: 0, borderTopRightRadius: 0 }}
                >
                  <span className="font-bold text-sm" style={{ color: contactsTopStyle.textColor }}>通讯录</span>
                  <div className="flex items-center gap-1.5">
                    <div className="flex items-center p-0.5 rounded-full text-[10px]" style={contactsTopStyle.pillButtonStyle}>
                      <span
                        className="px-2 py-0.5 rounded-full font-semibold"
                        style={{ backgroundColor: previewAccentColor, color: previewAccentText }}
                      >
                        好友 (2)
                      </span>
                      <span className="px-2 py-0.5 opacity-80">通话 (0)</span>
                    </div>
                    <span className="w-6 h-6 rounded-full flex items-center justify-center text-xs" style={contactsTopStyle.pillButtonStyle}>
                      +
                    </span>
                  </div>
                </div>

                <div className="px-3 pt-2 pb-1">
                  <div
                    onClick={() => selectComponent('contactsSearchBox')}
                    className={`flex items-center gap-1.5 text-[11px] cursor-pointer ${selectRing('contactsSearchBox')}`}
                    style={contactsSearchStyle.boxStyle}
                  >
                    <Search className="w-3.5 h-3.5 opacity-60" style={{ color: contactsSearchStyle.textColor }} />
                    <span className="opacity-70" style={{ color: current.placeholderColor || contactsSearchStyle.textColor }}>
                      搜索联系人
                    </span>
                  </div>
                </div>

                <div className="px-3 py-1.5 space-y-2">
                  <div
                    onClick={() => selectComponent('contactsGroupCard')}
                    className={`flex items-center justify-between cursor-pointer ${selectRing('contactsGroupCard')}`}
                    style={contactsGroupStyle.boxStyle}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold" style={{ color: contactsGroupStyle.textColor }}>
                      <Users className="w-3.5 h-3.5" style={{ color: previewAccentColor }} />
                      <span>群聊 (0)</span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold" style={contactsGroupStyle.pillButtonStyle}>
                      + 发起群聊
                    </span>
                  </div>

                  <div
                    onClick={() => selectComponent('contactsFriendCard')}
                    className={`space-y-2.5 cursor-pointer ${selectRing('contactsFriendCard')}`}
                    style={contactsFriendStyle.boxStyle}
                  >
                    {[
                      { name: '顾晴舟', sub: '粤语', color: '#4f46e5' },
                      { name: '黎栖庭', sub: '在线 · 中文普通话', color: '#0ea5e9' },
                    ].map(f => (
                      <div key={f.name} className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className="w-8 h-8 rounded-full text-white text-xs font-bold flex items-center justify-center shrink-0"
                            style={{ backgroundColor: f.color }}
                          >
                            {f.name[0]}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate" style={{ color: contactsFriendStyle.textColor }}>
                              {f.name} <span className="text-[10px] opacity-70" style={{ color: previewFriendSubColor }}>· 男</span>
                            </div>
                            <div className="text-[10px] opacity-80 truncate" style={{ color: previewFriendSubColor }}>
                              {f.sub}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="w-6 h-6 rounded-full flex items-center justify-center" style={contactsFriendStyle.pillButtonStyle}>
                            <MessageCircle className="w-3 h-3" />
                          </span>
                          <span className="w-6 h-6 rounded-full flex items-center justify-center" style={contactsFriendStyle.pillButtonStyle}>
                            <Phone className="w-3 h-3" />
                          </span>
                          <span className="w-6 h-6 rounded-full flex items-center justify-center" style={contactsFriendStyle.pillButtonStyle}>
                            <Video className="w-3 h-3" />
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {renderPreviewBottomNav('contacts')}
              </div>
            )}

            {/* 第3张 & 第4张：发现页（无顶栏，封面贴顶 + 右上角悬浮胶囊） */}
            {(previewTab === 'moments_empty' || previewTab === 'moments') && (
              <div className="relative z-10 flex flex-col">
                {/* 封面区域（第3、4张共用组件 momentsCoverArea） */}
                <div
                  onClick={() => selectComponent('momentsCoverArea')}
                  className={`relative h-28 overflow-hidden cursor-pointer flex items-end justify-between p-2.5 ${selectRing('momentsCoverArea')}`}
                  style={momentsCoverStyle.boxStyle}
                >
                  {/* 悬浮右上角动作胶囊：清空 / TA发动态 / 相机 */}
                  <div className="absolute right-2.5 top-2.5 z-10 flex items-center gap-1">
                    {previewTab === 'moments' && (
                      <span className="px-2 py-0.5 rounded-full bg-black/40 text-rose-200 border border-white/25 text-[9.5px]">
                        清空
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-full bg-black/40 text-white border border-white/25 text-[9.5px] flex items-center gap-1 font-medium">
                      <Feather className="w-2.5 h-2.5 text-sky-300" />
                      TA 发动态
                    </span>
                    <span className="w-5.5 h-5.5 rounded-full bg-black/40 text-white border border-white/25 flex items-center justify-center">
                      <Camera className="w-2.5 h-2.5" />
                    </span>
                  </div>

                  <span className="px-2 py-0.5 rounded-full bg-black/35 text-white text-[9.5px] flex items-center gap-1">
                    <Camera className="w-2.5 h-2.5" />
                    更换封面
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-xs text-white drop-shadow">椿</span>
                    <div className="w-10 h-10 rounded-xl bg-rose-400 text-white font-bold text-xs flex items-center justify-center border-2 border-white/85">
                      椿
                    </div>
                  </div>
                </div>

                {previewTab === 'moments_empty' ? (
                  <div className="p-3">
                    <div
                      onClick={() => selectComponent('momentsEmptyBox')}
                      className={`text-center text-xs cursor-pointer ${selectRing('momentsEmptyBox')}`}
                      style={{
                        ...momentsEmptyStyle.boxStyle,
                        borderStyle: momentsEmptyStyle.config.borderOpacity > 0.005 ? 'dashed' : 'none',
                        color: current.subtitleColor,
                      }}
                    >
                      暂无动态
                    </div>
                  </div>
                ) : (
                  <div className="p-2.5 space-y-2">
                    <div
                      onClick={() => selectComponent('momentsPostCard')}
                      className={`flex items-start gap-2.5 cursor-pointer ${selectRing('momentsPostCard')}`}
                      style={momentsPostStyle.boxStyle}
                    >
                      <div className="w-8 h-8 rounded-lg bg-sky-500 text-white font-bold text-xs flex items-center justify-center shrink-0">
                        黎
                      </div>
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="font-bold text-xs" style={{ color: current.userBubbleColor || current.titleColor }}>
                          黎栖庭
                        </div>
                        <div className="text-[11px]" style={{ color: current.titleColor }}>
                          买了杯热饮慢慢喝着……
                        </div>
                        {/* 配图框 momentsImageFrame */}
                        <div
                          onClick={e => {
                            e.stopPropagation();
                            selectComponent('momentsImageFrame');
                          }}
                          className={`overflow-hidden w-28 cursor-pointer ${selectRing('momentsImageFrame')}`}
                          style={momentsImgStyle.boxStyle}
                        >
                          <div className="h-14 rounded-lg bg-gradient-to-br from-amber-200/80 via-orange-100/80 to-sky-200/80 flex items-center justify-center text-[10px] text-slate-700">
                            热饮配图框
                          </div>
                        </div>
                        <div className="flex items-center justify-between text-[10px]" style={{ color: current.subtitleColor }}>
                          <span>17:17</span>
                          <span className="px-1.5 py-0.5 rounded bg-black/5">··</span>
                        </div>
                        {/* 评论条框 momentsCommentBox */}
                        <div
                          onClick={e => {
                            e.stopPropagation();
                            selectComponent('momentsCommentBox');
                          }}
                          className={`text-[10.5px] space-y-0.5 cursor-pointer ${selectRing('momentsCommentBox')}`}
                          style={momentsCommentStyle.boxStyle}
                        >
                          <div className="flex items-center gap-1 pb-0.5 border-b border-black/10" style={{ color: current.userBubbleColor || current.titleColor }}>
                            <Heart className="w-2.5 h-2.5 fill-rose-500 text-rose-500" />
                            <span>椿</span>
                          </div>
                          <div style={{ color: current.titleColor }}>
                            <span className="font-semibold" style={{ color: current.userBubbleColor || current.titleColor }}>黎栖庭：</span>
                            记得趁热喝，别吹着夜风了
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {renderPreviewBottomNav('moments')}
              </div>
            )}

            {/* 第5张：我的页面（每条框完全独立） */}
            {previewTab === 'me' && (
              <div className="relative z-10 flex flex-col p-2.5 space-y-1.5">
                <div
                  onClick={() => selectComponent('meProfileHeader')}
                  className={`flex flex-col items-center cursor-pointer ${selectRing('meProfileHeader')}`}
                  style={meProfileStyle.boxStyle}
                >
                  <div className="w-11 h-11 rounded-2xl bg-rose-400 text-white font-bold text-sm flex items-center justify-center border-2 border-white/85">
                    椿
                  </div>
                  <div className="mt-1 font-bold text-xs" style={{ color: current.titleColor }}>椿</div>
                  <div className="text-[10px] opacity-80" style={{ color: current.subtitleColor }}>未眠号: wx_dream_user ♥</div>
                </div>

                {[
                  { id: 'meWalletItem' as const, label: '服务与未眠钱包', sub: '¥9999.00', styleObj: meWalletStyle, Icon: CreditCard, iconColor: 'text-emerald-600' },
                  { id: 'meFavoritesItem' as const, label: '我的未眠收藏', sub: '3条', styleObj: meFavoritesStyle, Icon: Star, iconColor: 'text-amber-500' },
                  { id: 'meThemeItem' as const, label: '外观与纯透明美化', sub: '自定义', styleObj: meThemeStyle, Icon: Palette, iconColor: 'text-sky-600' },
                  { id: 'meBootSplashItem' as const, label: '开机动画设置', sub: '定制动画', styleObj: meBootSplashStyle, Icon: Layers, iconColor: 'text-fuchsia-600' },
                  { id: 'meMemoryItem' as const, label: '长期记忆系统', sub: '5条', styleObj: meMemoryStyle, Icon: Brain, iconColor: 'text-indigo-600' },
                  { id: 'meWorldBookItem' as const, label: '世界书', sub: '2条', styleObj: meWorldBookStyle, Icon: BookOpen, iconColor: 'text-cyan-600' },
                  { id: 'meApiVoiceItem' as const, label: '接口与语音配置', sub: 'MiniMax · gemini', styleObj: meApiVoiceStyle, Icon: Activity, iconColor: 'text-blue-600' },
                  { id: 'meLogsItem' as const, label: '后台运行日志', sub: '正常', styleObj: meLogsStyle, Icon: Terminal, iconColor: 'text-slate-600' },
                  { id: 'meOtherItem' as const, label: '采样预设、备份与快捷开关', sub: '', styleObj: meOtherStyle, Icon: Sliders, iconColor: 'text-emerald-700' },
                ].map(item => {
                  const Icon = item.Icon;
                  return (
                    <div
                      key={item.id}
                      onClick={() => selectComponent(item.id)}
                      className={`flex items-center justify-between cursor-pointer ${selectRing(item.id)}`}
                      style={item.styleObj.boxStyle}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Icon className={`w-3.5 h-3.5 shrink-0 ${item.iconColor}`} />
                        <span className="text-[11px] font-medium truncate" style={{ color: current.titleColor }}>
                          {item.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0 text-[10px]" style={{ color: current.subtitleColor }}>
                        {item.sub && <span className="opacity-80">{item.sub}</span>}
                        <ChevronRight className="w-3 h-3 opacity-60" />
                      </div>
                    </div>
                  );
                })}

                {renderPreviewBottomNav('me')}
              </div>
            )}

            {/* 第6张：聊天详情页（精简稳定层级，防止软件端 WebView 渲染白屏） */}
            {previewTab === 'chat' && (
              <div className="relative z-10 flex flex-col">
                {/* chatHeaderBar */}
                <div
                  onClick={() => selectComponent('chatHeaderBar')}
                  className={`flex items-center justify-between cursor-pointer ${selectRing('chatHeaderBar')}`}
                  style={{ ...chatHeaderStyle.boxStyle, borderTopLeftRadius: 0, borderTopRightRadius: 0 }}
                >
                  <span className="text-[11px] flex items-center gap-0.5 font-medium" style={{ color: chatHeaderStyle.textColor }}>
                    <ChevronLeft className="w-3.5 h-3.5" />
                    未眠
                  </span>
                  <div className="text-center">
                    <div className="font-semibold leading-tight" style={{ color: chatHeaderStyle.textColor, fontSize: `${Math.min(16, titleFontSize)}px` }}>
                      黎栖庭
                    </div>
                    <div className="opacity-75" style={{ color: current.subtitleColor, fontSize: `${Math.min(11, subtitleFontSize)}px` }}>
                      在线
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="w-6 h-6 rounded-full flex items-center justify-center" style={previewPillStyle(chatHeaderStyle.pillButtonStyle)}>
                      <MessageSquarePlus className="w-3 h-3" />
                    </span>
                    <span className="w-6 h-6 rounded-full flex items-center justify-center" style={previewPillStyle(chatHeaderStyle.pillButtonStyle)}>
                      <MoreHorizontal className="w-3 h-3" />
                    </span>
                  </div>
                </div>

                {/* chatMessageArea */}
                <div
                  onClick={() => selectComponent('chatMessageArea')}
                  className={`flex flex-col cursor-pointer ${selectRing('chatMessageArea')}`}
                  style={{
                    ...chatMsgAreaStyle.boxStyle,
                    backdropFilter: undefined,
                    WebkitBackdropFilter: undefined,
                    gap: `${Math.min(16, messageGap)}px`,
                  }}
                >
                  {/* 我方消息气泡 chatUserBubble */}
                  <div className="flex items-end gap-2 justify-end">
                    <div
                      onClick={e => {
                        e.stopPropagation();
                        selectComponent('chatUserBubble');
                      }}
                      className={`cursor-pointer ${selectRing('chatUserBubble')}`}
                      style={{
                        ...chatUserStyle.boxStyle,
                        color: chatUserStyle.textColor,
                        fontSize: `${bubbleFontSize}px`,
                        lineHeight: bubbleLineHeight,
                      }}
                    >
                      你好
                    </div>
                    <div className="w-7 h-7 rounded-md bg-rose-400 text-white font-bold text-[10px] flex items-center justify-center shrink-0">
                      椿
                    </div>
                  </div>

                  {/* 对方文字气泡 + 语音条 + 表情状态卡 + 定位/天气卡 */}
                  <div className="flex items-start gap-2 max-w-[90%]">
                    <div className="w-7 h-7 rounded-md bg-sky-500 text-white font-bold text-[10px] flex items-center justify-center shrink-0">
                      黎
                    </div>
                    <div className="flex flex-col items-start gap-1.5">
                      <div
                        onClick={e => {
                          e.stopPropagation();
                          selectComponent('chatCharBubble');
                        }}
                        className={`cursor-pointer ${selectRing('chatCharBubble')}`}
                        style={{
                          ...chatCharStyle.boxStyle,
                          color: chatCharStyle.textColor,
                          fontSize: `${bubbleFontSize}px`,
                          lineHeight: bubbleLineHeight,
                        }}
                      >
                        随你开心就好……
                      </div>

                      {/* 语音消息条 chatVoiceBar */}
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          selectComponent('chatVoiceBar');
                        }}
                        className={`text-[10px] flex items-center gap-1 cursor-pointer ${selectRing('chatVoiceBar')}`}
                        style={{
                          ...chatVoiceStyle.boxStyle,
                          color: chatVoiceStyle.textColor,
                        }}
                      >
                        <Volume2 className="w-2.5 h-2.5" />
                        <span className="font-mono">7"</span>
                        <span>语音</span>
                      </button>

                      {/* 表情/状态卡片 chatMemeCard */}
                      <div
                        onClick={e => {
                          e.stopPropagation();
                          selectComponent('chatMemeCard');
                        }}
                        className={`cursor-pointer ${selectRing('chatMemeCard')}`}
                      >
                        <MemeStickerCard tag="彻底躺平" themeStyle={chatMemeStyle} compact />
                      </div>

                      {/* 定位卡片预览 chatLocationCard */}
                      <div
                        onClick={e => {
                          e.stopPropagation();
                          selectComponent('chatLocationCard');
                        }}
                        className={`w-[186px] cursor-pointer transition-all space-y-1.5 ${selectRing('chatLocationCard')}`}
                        style={{
                          ...chatLocationStyle.boxStyle,
                          color: chatLocationStyle.textColor,
                        }}
                      >
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-lg bg-emerald-500 text-white flex items-center justify-center shrink-0">
                            <MapPin className="w-3 h-3" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-[10.5px] font-bold truncate">外滩观景台</div>
                            <div className="text-[9px] opacity-70 truncate">上海市黄浦区中山东一路</div>
                          </div>
                        </div>
                        <div
                          className="pt-1 flex items-center justify-between text-[9px] opacity-75"
                          style={{
                            borderTopWidth: '1px',
                            borderTopStyle: 'solid',
                            borderTopColor: colorWithAlpha(
                              chatLocationStyle.config.borderColor || '#cbd5e1',
                              Math.max(0.18, chatLocationStyle.config.borderOpacity * 0.6)
                            ),
                          }}
                        >
                          <span>位置卡片</span>
                          <span className="font-semibold text-sky-600">高德打开</span>
                        </div>
                      </div>

                      {/* 天气卡片预览 chatWeatherCard */}
                      <div
                        onClick={e => {
                          e.stopPropagation();
                          selectComponent('chatWeatherCard');
                        }}
                        className={`w-[186px] cursor-pointer transition-all space-y-1.5 ${selectRing('chatWeatherCard')}`}
                        style={{
                          ...chatWeatherStyle.boxStyle,
                          color: chatWeatherStyle.textColor,
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <div className="w-6 h-6 rounded-lg bg-sky-500 text-white flex items-center justify-center shrink-0">
                              <CloudSun className="w-3.5 h-3.5" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-[10.5px] font-bold truncate">北京</div>
                              <div className="text-[9px] opacity-75">晴 · 优 28</div>
                            </div>
                          </div>
                          <div className="text-base font-bold font-mono">12°</div>
                        </div>
                        <div
                          className="pt-1 flex items-center justify-between text-[9px] opacity-75"
                          style={{
                            borderTopWidth: '1px',
                            borderTopStyle: 'solid',
                            borderTopColor: colorWithAlpha(
                              chatWeatherStyle.config.borderColor || '#cbd5e1',
                              Math.max(0.18, chatWeatherStyle.config.borderOpacity * 0.6)
                            ),
                          }}
                        >
                          <span>实时天气</span>
                          <span>中国天气</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* chatInputBar */}
                <div
                  onClick={() => selectComponent('chatInputBar')}
                  className={`px-2.5 pb-2.5 pt-1 flex items-center gap-1.5 cursor-pointer ${selectRing('chatInputBar')}`}
                >
                  <span className="w-7 h-7 rounded-full flex items-center justify-center shrink-0" style={previewPillStyle(chatInputStyle.pillButtonStyle)}>
                    <Mic className="w-3.5 h-3.5" />
                  </span>
                  <div
                    className="flex-1 min-h-7 flex items-center text-[11px]"
                    style={{
                      ...chatInputStyle.boxStyle,
                      color: current.placeholderColor || chatInputStyle.textColor,
                    }}
                  >
                    发消息...
                  </div>
                  <span className="w-7 h-7 rounded-full flex items-center justify-center shrink-0" style={previewPillStyle(chatInputStyle.pillButtonStyle)}>
                    <Smile className="w-3.5 h-3.5" />
                  </span>
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      selectComponent('chatToolboxPanel', 'chat_panels');
                    }}
                    className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 cursor-pointer"
                    style={previewPillStyle(chatInputStyle.pillButtonStyle)}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* 第7张：展开功能面板与弹框独立调节预览 */}
            {previewTab === 'chat_panels' && (
              <div className="relative z-10 p-3 flex flex-col gap-3">
                {/* 长按操作菜单 chatContextMenu */}
                <div className="flex justify-center">
                  <div
                    onClick={e => {
                      e.stopPropagation();
                      selectComponent('chatContextMenu', 'chat_panels');
                    }}
                    className={`inline-flex items-center gap-2 text-[10px] font-medium cursor-pointer shadow-lg ${selectRing('chatContextMenu')}`}
                    style={{
                      ...chatContextMenuStyle.boxStyle,
                      color: chatContextMenuStyle.textColor,
                    }}
                  >
                    <span>回复</span>
                    <span className="opacity-30">|</span>
                    <span>复制</span>
                    <span className="opacity-30">|</span>
                    <span>多选</span>
                    <span className="opacity-30">|</span>
                    <span>收藏</span>
                    <span className="opacity-30">|</span>
                    <span className="text-rose-300">删除</span>
                  </div>
                </div>

                {/* 四大弹窗实景缩略卡片 */}
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'chatLocationModal' as const, title: '定位与导航', sub: '北京 · 实时定位', st: chatLocationModalStyle },
                    { id: 'chatWeatherModal' as const, title: '天气查询', sub: '北京 晴 12°C', st: chatWeatherModalStyle },
                    { id: 'chatMusicModal' as const, title: '一起听音乐', sub: '夜曲 · 实时歌词', st: chatMusicModalStyle },
                    { id: 'chatCallLogModal' as const, title: '通话内容记录', sub: '通话 03:20 · 记录', st: chatCallLogModalStyle },
                    { id: 'chatSearchModal' as const, title: '查找聊天记录', sub: '关键词 · 按日期筛选', st: chatSearchModalStyle },
                  ].map(m => (
                    <div
                      key={m.id}
                      onClick={e => {
                        e.stopPropagation();
                        selectComponent(m.id, 'chat_panels');
                      }}
                      className={`cursor-pointer space-y-1 transition-all ${m.id === 'chatSearchModal' ? 'col-span-2' : ''} ${selectRing(m.id)}`}
                      style={{
                        ...m.st.boxStyle,
                        paddingLeft: `${Math.max(10, Math.min(18, m.st.config.paddingX ?? 14))}px`,
                        paddingRight: `${Math.max(10, Math.min(18, m.st.config.paddingX ?? 14))}px`,
                        paddingTop: `${Math.max(8, Math.min(16, m.st.config.paddingY ?? 12))}px`,
                        paddingBottom: `${Math.max(8, Math.min(16, m.st.config.paddingY ?? 12))}px`,
                        color: m.st.textColor,
                      }}
                    >
                      <div className="text-[10.5px] font-bold truncate">{m.title}</div>
                      <div className="text-[9px] opacity-75 truncate">{m.sub}</div>
                    </div>
                  ))}
                </div>

                {/* API 与模型快捷抽屉 chatQuickApiDrawer 实时缩略预览 */}
                <div className="flex justify-end">
                  <div
                    onClick={e => {
                      e.stopPropagation();
                      selectComponent('chatQuickApiDrawer', 'chat_panels');
                    }}
                    className={`w-[82%] cursor-pointer space-y-2 transition-all shadow-lg ${selectRing('chatQuickApiDrawer')}`}
                    style={{
                      ...chatQuickApiStyle.surfaceStyle,
                      borderTopLeftRadius: `${chatQuickApiStyle.config.radiusPx ?? 20}px`,
                      borderBottomLeftRadius: `${chatQuickApiStyle.config.radiusPx ?? 20}px`,
                      borderTopRightRadius: '10px',
                      borderBottomRightRadius: '10px',
                      paddingLeft: `${Math.max(8, Math.min(20, chatQuickApiStyle.config.paddingX ?? 14))}px`,
                      paddingRight: `${Math.max(8, Math.min(20, chatQuickApiStyle.config.paddingX ?? 14))}px`,
                      paddingTop: `${Math.max(8, Math.min(18, chatQuickApiStyle.config.paddingY ?? 12))}px`,
                      paddingBottom: `${Math.max(8, Math.min(18, chatQuickApiStyle.config.paddingY ?? 12))}px`,
                      color: chatQuickApiStyle.textColor,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold leading-tight truncate">API 与模型（快捷页）</div>
                        <div className="text-[9px] opacity-70 font-mono truncate">openai · 已存 24 个模型</div>
                      </div>
                      <span
                        className="px-1.5 py-0.5 rounded-md text-[9px] font-medium shrink-0"
                        style={previewPillStyle(chatQuickApiStyle.pillButtonStyle)}
                      >
                        刷新
                      </span>
                    </div>
                    <div
                      className="px-2 py-1.5 rounded-xl flex items-center justify-between gap-2"
                      style={previewPillStyle(chatQuickApiStyle.pillButtonStyle)}
                    >
                      <div className="min-w-0">
                        <div className="text-[9.5px] font-semibold truncate">主连接预设 · 当前</div>
                        <div className="text-[8.5px] opacity-70 font-mono truncate">gpt-4o / claude-3-5</div>
                      </div>
                      <span className="text-[8.5px] px-1.5 py-0.5 rounded bg-sky-600 text-white shrink-0">切换</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className="flex-1 px-2 py-1 rounded-lg text-[9px] font-mono truncate"
                        style={previewPillStyle(chatQuickApiStyle.pillButtonStyle)}
                      >
                        deepseek-chat
                      </span>
                      <span className="flex-1 px-2 py-1 rounded-lg text-[9px] font-mono truncate bg-slate-900/90 text-white">
                        ✓ gpt-4o
                      </span>
                    </div>
                  </div>
                </div>

                {/* 展开功能面板 chatToolboxPanel */}
                <div
                  onClick={() => selectComponent('chatToolboxPanel', 'chat_panels')}
                  className={`grid grid-cols-5 gap-2 cursor-pointer ${selectRing('chatToolboxPanel')}`}
                  style={{
                    ...chatToolboxStyle.boxStyle,
                    color: chatToolboxStyle.textColor,
                  }}
                >
                  {[
                    { label: '照片', Icon: ImageIcon },
                    { label: '要TA发语音', Icon: Volume2 },
                    { label: '语音通话', Icon: Phone },
                    { label: '视频通话', Icon: Video },
                    { label: '红包', text: '🧧' },
                    { label: '转账', text: '¥' },
                    { label: '一起听音乐', Icon: Music },
                    { label: '小说模式', Icon: BookOpen },
                    { label: '打开思考链', Icon: Brain },
                  ].map(btn => {
                    const Icon = btn.Icon;
                    return (
                      <div key={btn.label} className="flex flex-col items-center gap-1 min-w-0">
                        <div
                          className="w-8 h-8 rounded-xl flex items-center justify-center text-xs font-bold"
                          style={previewPillStyle(chatToolboxStyle.pillButtonStyle)}
                        >
                          {Icon ? <Icon className="w-3.5 h-3.5" /> : btn.text}
                        </div>
                        <span className="text-[9px] text-center leading-tight truncate max-w-full" style={{ color: chatToolboxStyle.textColor }}>
                          {btn.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {previewTab === 'wallet' && (
              <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
                {/* 预览子页切换：总览 / 零钱 / 零钱通 */}
                <div className="px-3 pt-2 pb-1 flex items-center justify-center gap-1.5 shrink-0 relative z-20">
                  {([
                    { id: 'overview' as const, label: '总览' },
                    { id: 'lingqian' as const, label: '零钱' },
                    { id: 'lingqiantong' as const, label: '零钱通' },
                  ]).map(sub => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        setWalletPreviewSubTab(sub.id);
                        if (sub.id === 'overview') selectComponent('walletOverviewCard', 'wallet');
                        else if (sub.id === 'lingqian') selectComponent('walletLingqianPage', 'wallet');
                        else selectComponent('walletLqtCard', 'wallet');
                      }}
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer transition-all border ${
                        walletPreviewSubTab === sub.id
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white/70 text-slate-700 border-white/80'
                      }`}
                    >
                      {sub.label}
                    </button>
                  ))}
                </div>

                {walletPreviewSubTab === 'overview' && (
                  <div className="flex-1 p-3 space-y-2 flex flex-col justify-center">
                    <div
                      onClick={() => selectComponent('walletOverviewCard', 'wallet')}
                      className={`flex items-center justify-between gap-2 cursor-pointer transition-all shadow-sm ${selectRing('walletOverviewCard')}`}
                      style={{
                        ...walletOverviewStyle.boxStyle,
                        color: walletOverviewStyle.textColor,
                      }}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 border border-white/50"
                          style={{ backgroundColor: walletEmblemBg, color: walletAccentText }}
                        >
                          <svg viewBox="0 0 40 40" className="w-[62%] h-[62%]" fill="none">
                            <circle cx="20" cy="20" r="16" stroke="currentColor" strokeWidth="2.1" opacity="0.9" />
                            <circle cx="20" cy="20" r="12.2" stroke="currentColor" strokeWidth="1.2" opacity="0.45" />
                            <path
                              d="M14.2 12.8L20 20.6L25.8 12.8M14 21.8H26M14 25.8H26M20 20.6V29.4"
                              stroke="currentColor"
                              strokeWidth="2.2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold leading-tight">零钱</div>
                          <div className="text-[8.5px] opacity-65">可用余额</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <span className="text-[12px] font-extrabold font-mono">¥ 888.88</span>
                        <ChevronRight className="w-3 h-3 opacity-50" />
                      </div>
                    </div>

                    <div
                      onClick={() => selectComponent('walletOverviewCard', 'wallet')}
                      className={`flex items-center justify-between gap-2 cursor-pointer transition-all shadow-sm ${selectRing('walletOverviewCard')}`}
                      style={{
                        ...walletOverviewStyle.boxStyle,
                        color: walletOverviewStyle.textColor,
                      }}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 border border-white/50"
                          style={{ backgroundColor: walletEmblemBg, color: walletAccentText }}
                        >
                          <svg viewBox="0 0 40 40" className="w-[64%] h-[64%]" fill="none">
                            <rect
                              x="11"
                              y="11"
                              width="18"
                              height="18"
                              rx="4"
                              transform="rotate(45 20 20)"
                              stroke="currentColor"
                              strokeWidth="2.1"
                            />
                            <path
                              d="M20 11.5L25.5 20L20 28.5L14.5 20L20 11.5Z"
                              fill="currentColor"
                              opacity="0.28"
                            />
                            <circle cx="20" cy="20" r="3" fill="currentColor" />
                            <path
                              d="M8.5 20C8.5 13.65 13.65 8.5 20 8.5M31.5 20C31.5 26.35 26.35 31.5 20 31.5"
                              stroke="currentColor"
                              strokeWidth="1.6"
                              strokeLinecap="round"
                              opacity="0.7"
                            />
                          </svg>
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold leading-tight">零钱通</div>
                          <div className="text-[8.5px] opacity-70">七日年化 0.8770%</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <span className="text-[12px] font-extrabold font-mono">¥ 1280.50</span>
                        <ChevronRight className="w-3 h-3 opacity-50" />
                      </div>
                    </div>

                    <div
                      onClick={() => selectComponent('walletOverviewCard', 'wallet')}
                      className={`flex items-center justify-between gap-2 cursor-pointer transition-all shadow-sm ${selectRing('walletOverviewCard')}`}
                      style={{
                        ...walletOverviewStyle.boxStyle,
                        color: walletOverviewStyle.textColor,
                      }}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 border border-white/50"
                          style={{ backgroundColor: colorWithAlpha('#ffffff', 0.36), color: walletOverviewStyle.textColor }}
                        >
                          <ReceiptText className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold leading-tight">账单</div>
                        </div>
                      </div>
                      <ChevronRight className="w-3 h-3 opacity-50 shrink-0" />
                    </div>
                  </div>
                )}

                {walletPreviewSubTab === 'lingqian' && (
                  <div
                    onClick={() => selectComponent('walletLingqianPage', 'wallet')}
                    className={`flex-1 m-2 mt-1 flex flex-col items-center justify-between cursor-pointer transition-all overflow-hidden ${selectRing('walletLingqianPage')}`}
                    style={{
                      ...walletLingqianStyle.surfaceStyle,
                      borderRadius: `${walletLingqianStyle.config.radiusPx ?? 24}px`,
                      padding: '10px 14px 14px',
                      color: walletLingqianStyle.textColor,
                    }}
                  >
                    <div className="w-full flex items-center justify-between text-[10px]">
                      <ChevronLeft className="w-4 h-4 opacity-70" />
                      <span className="font-semibold">零钱明细</span>
                    </div>
                    <div className="flex flex-col items-center text-center my-2">
                      <div
                        className="w-10 h-10 rounded-full flex items-center justify-center shadow-xs border border-white/50"
                        style={{ backgroundColor: walletEmblemBg, color: walletAccentText }}
                      >
                        <svg viewBox="0 0 40 40" className="w-[62%] h-[62%]" fill="none">
                          <circle cx="20" cy="20" r="16" stroke="currentColor" strokeWidth="2.1" opacity="0.9" />
                          <circle cx="20" cy="20" r="12.2" stroke="currentColor" strokeWidth="1.2" opacity="0.45" />
                          <path
                            d="M14.2 12.8L20 20.6L25.8 12.8M14 21.8H26M14 25.8H26M20 20.6V29.4"
                            stroke="currentColor"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </div>
                      <div className="text-[10px] font-semibold mt-2 opacity-80">我的零钱</div>
                      <div className="text-[22px] font-bold tabular-nums leading-tight mt-0.5">¥ 888.88</div>
                      <div className="text-[9px] opacity-75 font-semibold mt-1">转入零钱通，能赚又能花 ›</div>
                    </div>
                    <div className="w-full max-w-[140px]">
                      <div
                        className="h-7 rounded-xl text-[10.5px] font-semibold flex items-center justify-center"
                        style={walletPrimaryBtnStyle}
                      >
                        充值
                      </div>
                    </div>
                  </div>
                )}

                {walletPreviewSubTab === 'lingqiantong' && (
                  <div className="flex-1 flex flex-col min-h-0 m-2 mt-1 rounded-2xl overflow-hidden relative">
                    <div
                      onClick={() => selectComponent('walletLqtHeader', 'wallet')}
                      className={`relative z-10 pb-8 pt-2 px-3 text-center cursor-pointer transition-all ${selectRing('walletLqtHeader')}`}
                      style={{
                        ...walletLqtHeaderStyle.surfaceStyle,
                        borderRadius: '16px 16px 0 0',
                        color: walletLqtHeaderStyle.textColor || '#1e293b',
                      }}
                    >
                      <div className="flex items-center justify-between text-[10px]">
                        <ChevronLeft className="w-4 h-4 opacity-80" />
                        <span className="w-4" />
                      </div>
                      <div className="text-[13px] font-bold mt-0.5">零钱通</div>
                      <div className="text-[8.5px] opacity-75 mt-0.5">资金安全保障中</div>
                    </div>
                    <div className="relative z-10 px-2.5 pb-2.5 -mt-5 flex-1 flex items-start">
                      <div
                        onClick={e => {
                          e.stopPropagation();
                          selectComponent('walletLqtCard', 'wallet');
                        }}
                        className={`w-full cursor-pointer shadow-sm space-y-2.5 transition-all ${selectRing('walletLqtCard')}`}
                        style={{
                          ...walletLqtCardStyle.boxStyle,
                          padding: '12px',
                          color: walletLqtCardStyle.textColor,
                        }}
                      >
                        <div className="text-center">
                          <div className="text-[8.5px] opacity-70">账户余额</div>
                          <div className="text-[18px] font-bold tabular-nums leading-tight">¥ 1280.50</div>
                          <div className="text-[8.5px] opacity-75 font-semibold mt-0.5">资金明细 ›</div>
                        </div>
                        <div className="grid grid-cols-2 divide-x divide-white/40 text-center text-[9px]">
                          <div>
                            <div className="opacity-65">7日年化收益率</div>
                            <div className="font-bold mt-0.5">0.8770%</div>
                          </div>
                          <div>
                            <div className="opacity-65">累计收益</div>
                            <div className="font-bold mt-0.5">¥ 12.64</div>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 text-[10px] font-bold text-center">
                          <div className="py-1.5 rounded-xl" style={walletSecondaryBtnStyle}>转出</div>
                          <div className="py-1.5 rounded-xl" style={walletPrimaryBtnStyle}>转入</div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 1. 按框体独立精调面板 */}
        <div className="p-3.5 rounded-3xl bg-white/82 border border-white/90 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-bold text-xs text-slate-800">
              <Sliders className="w-4 h-4 text-sky-600" />
              <span>组件独立精调</span>
            </div>
            <button
              type="button"
              onClick={() => handleResetSingleComponent(selectedId)}
              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[10px] font-medium cursor-pointer"
            >
              重置当前框
            </button>
          </div>

          {/* 所属页面分组 */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
            {THEME_COMPONENT_GROUPS.map(g => (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  setActiveGroup(g.id);
                  setPreviewTab(g.previewTab);
                  const first = THEME_COMPONENT_META.find(m => m.group === g.id && m.id !== 'momentsTopBar');
                  if (first) setSelectedId(first.id);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 cursor-pointer transition-colors ${
                  activeGroup === g.id
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>

          {/* 组内独立组件列表 */}
          <div className="flex flex-wrap gap-1.5">
            {groupComponents.map(m => (
              <button
                key={m.id}
                type="button"
                onClick={() => selectComponent(m.id)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer transition-all ${
                  selectedId === m.id
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-sky-300'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* 当前组件说明 + 同步小工具 */}
          <div className="p-2.5 rounded-2xl bg-sky-50/75 border border-sky-100 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-800">{selectedMeta.label}</div>
              <span className="text-[10px] font-mono text-sky-700">
                透{Math.round(selectedCfg.bgOpacity * 100)}% · 糊{selectedCfg.blurPx}px · 框{Math.round(selectedCfg.borderOpacity * 100)}%
              </span>
            </div>
            <div className="text-[11px] text-slate-600">{selectedMeta.desc}</div>
            {ME_ITEM_IDS.includes(selectedId) && (
              <div className="pt-1 flex items-center justify-between gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handleCopyMeRowStyleToAllMeItems}
                  className="px-2.5 py-1 rounded-lg bg-white border border-sky-200 hover:bg-sky-100 text-sky-700 text-[10.5px] font-medium flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  <span>一键复制到「我」页其余条目</span>
                </button>
                {copyToast && <span className="text-[10px] text-emerald-700 font-medium">{copyToast}</span>}
              </div>
            )}
          </div>

          {/* 独立组件参数滑块 */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600">背景不透明度:</span>
                <span className="font-mono font-bold text-sky-600">{Math.round(selectedCfg.bgOpacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={selectedCfg.bgOpacity}
                onChange={e => updateComponent(selectedId, { bgOpacity: Number(e.target.value) })}
                className="w-full accent-sky-600 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600">背景模糊程度:</span>
                <span className="font-mono font-bold text-sky-600">{selectedCfg.blurPx}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={32}
                step={1}
                value={selectedCfg.blurPx}
                onChange={e => updateComponent(selectedId, { blurPx: Number(e.target.value) })}
                className="w-full accent-sky-600 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600">边框不透明度:</span>
                <span className="font-mono font-bold text-sky-600">{Math.round(selectedCfg.borderOpacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={selectedCfg.borderOpacity}
                onChange={e => updateComponent(selectedId, { borderOpacity: Number(e.target.value) })}
                className="w-full accent-sky-600 cursor-pointer"
              />
            </div>

            {selectedMeta.supportsRadius && (
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-600">圆角大小:</span>
                  <span className="font-mono font-bold text-sky-600">{selectedCfg.radiusPx ?? 16}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={selectedMeta.maxRadius}
                  step={1}
                  value={selectedCfg.radiusPx ?? 16}
                  onChange={e => updateComponent(selectedId, { radiusPx: Number(e.target.value) })}
                  className="w-full accent-sky-600 cursor-pointer"
                />
              </div>
            )}

            {selectedMeta.supportsPadding && (
              <>
                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-600">左右内边距:</span>
                    <span className="font-mono font-bold text-sky-600">{selectedCfg.paddingX ?? 12}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={selectedMeta.maxPaddingX}
                    step={1}
                    value={selectedCfg.paddingX ?? 12}
                    onChange={e => updateComponent(selectedId, { paddingX: Number(e.target.value) })}
                    className="w-full accent-sky-600 cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-600">上下内边距:</span>
                    <span className="font-mono font-bold text-sky-600">{selectedCfg.paddingY ?? 8}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={selectedMeta.maxPaddingY}
                    step={1}
                    value={selectedCfg.paddingY ?? 8}
                    onChange={e => updateComponent(selectedId, { paddingY: Number(e.target.value) })}
                    className="w-full accent-sky-600 cursor-pointer"
                  />
                </div>
              </>
            )}
          </div>

          {/* 当前组件专属色彩 */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100">
            <ColorWithHexField
              label="当前框底色"
              hexValue={toHexColor(selectedCfg.bgColor, selectedMeta.defaultBgColor)}
              onChangeHex={hex => updateComponent(selectedId, { bgColor: hex })}
            />
            <ColorWithHexField
              label="当前框边框色"
              hexValue={toHexColor(selectedCfg.borderColor, selectedMeta.defaultBorderColor)}
              onChangeHex={hex => updateComponent(selectedId, { borderColor: hex })}
            />
            <ColorWithHexField
              label="当前框文字色"
              hexValue={toHexColor(selectedCfg.textColor || selectedResolved.textColor, '#1e293b')}
              onChangeHex={hex => updateComponent(selectedId, { textColor: hex })}
            />
          </div>
        </div>

        {/* 2. 一键全组件预设 */}
        <div className="p-3.5 rounded-3xl bg-white/80 border border-white/90 shadow-sm flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 font-semibold text-xs text-slate-800">
            <Droplets className="w-4 h-4 text-sky-600" />
            <span>全局快速预设</span>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={handlePureTransparentPreset}
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer"
            >
              全透明 0%
            </button>
            <button
              type="button"
              onClick={() => handleFrostedPreset('light')}
              className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 text-[11px] font-semibold cursor-pointer"
            >
              清透磨砂
            </button>
            <button
              type="button"
              onClick={() => handleFrostedPreset('soft')}
              className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-semibold cursor-pointer"
            >
              柔雾玻璃
            </button>
          </div>
        </div>

        {/* 3. 背景层设置 */}
        <div className="p-4 rounded-3xl bg-white/80 border border-white/90 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
              <ImageIcon className="w-4 h-4 text-sky-600" />
              背景层设置
            </span>
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg text-[11px]">
              <button
                type="button"
                onClick={() =>
                  updateGradientPart({
                    gradientStart: current.gradientStart || '#cde7ff',
                    gradientMid: current.gradientMid || '#f6d5f7',
                    gradientEnd: current.gradientEnd || '#d2dbff',
                    gradientAngle: current.gradientAngle ?? 135,
                  })
                }
                className={`px-2 py-1 rounded-md font-medium cursor-pointer ${
                  current.backgroundMode !== 'image' && current.bgColorMode !== 'solid'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500'
                }`}
              >
                多色渐变
              </button>
              <button
                type="button"
                onClick={() => {
                  const solid = current.solidBgColor || '#dbeafe';
                  applyUpdate({
                    bgColorMode: 'solid',
                    backgroundMode: 'color',
                    solidBgColor: solid,
                    backgroundColor: solid,
                  });
                }}
                className={`px-2 py-1 rounded-md font-medium cursor-pointer ${
                  current.backgroundMode !== 'image' && current.bgColorMode === 'solid'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500'
                }`}
              >
                纯色
              </button>
            </div>
          </div>

          {current.bgColorMode === 'solid' ? (
            <div className="flex items-center gap-3">
              <input
                type="color"
                value={toHexColor(current.solidBgColor, '#dbeafe')}
                onChange={e =>
                  applyUpdate({
                    bgColorMode: 'solid',
                    backgroundMode: 'color',
                    solidBgColor: e.target.value,
                    backgroundColor: e.target.value,
                  })
                }
                className="w-12 h-9 rounded-xl border border-slate-200 cursor-pointer p-0.5"
              />
              <input
                type="text"
                value={current.solidBgColor || '#dbeafe'}
                onChange={e =>
                  applyUpdate({
                    bgColorMode: 'solid',
                    backgroundMode: 'color',
                    solidBgColor: e.target.value,
                    backgroundColor: e.target.value,
                  })
                }
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 outline-none"
                placeholder="#dbeafe"
              />
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <ColorWithHexField
                  label="起始色"
                  hexValue={toHexColor(current.gradientStart, '#cde7ff')}
                  onChangeHex={hex => updateGradientPart({ gradientStart: hex })}
                />
                <ColorWithHexField
                  label="过渡色"
                  hexValue={toHexColor(current.gradientMid, '#f6d5f7')}
                  onChangeHex={hex => updateGradientPart({ gradientMid: hex })}
                />
                <ColorWithHexField
                  label="结束色"
                  hexValue={toHexColor(current.gradientEnd, '#d2dbff')}
                  onChangeHex={hex => updateGradientPart({ gradientEnd: hex })}
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                  <span>渐变角度:</span>
                  <span className="font-mono font-bold text-sky-600">{current.gradientAngle ?? 135}°</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={360}
                  step={5}
                  value={current.gradientAngle ?? 135}
                  onChange={e => updateGradientPart({ gradientAngle: Number(e.target.value) })}
                  className="w-full accent-sky-600 cursor-pointer"
                />
              </div>
            </div>
          )}

          <label className="w-full py-2.5 rounded-xl border-2 border-dashed border-slate-200 hover:border-sky-400 bg-slate-50 flex items-center justify-center gap-2 cursor-pointer transition-colors">
            <ImageIcon className="w-4 h-4 text-slate-500" />
            <span className="text-xs font-medium text-slate-600">
              {current.backgroundImage ? '更换自定义背景壁纸图片' : '从相册上传背景壁纸图片'}
            </span>
            <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
          </label>

          {current.backgroundImage && (
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-xs text-sky-700 font-medium">已启用图片壁纸</span>
                <button
                  type="button"
                  onClick={() => applyUpdate({ backgroundImage: '', backgroundMode: 'color' })}
                  className="text-xs text-rose-500 hover:underline cursor-pointer"
                >
                  移除壁纸，切回底色
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                    <span>壁纸自身模糊:</span>
                    <span className="font-mono">{current.wallpaperBlurPx ?? 0}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={20}
                    step={1}
                    value={current.wallpaperBlurPx ?? 0}
                    onChange={e => applyUpdate({ wallpaperBlurPx: Number(e.target.value) })}
                    className="w-full accent-sky-600 cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                    <span>背景柔白遮罩:</span>
                    <span className="font-mono">{Math.round((current.wallpaperOverlayOpacity ?? 0) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.6}
                    step={0.02}
                    value={current.wallpaperOverlayOpacity ?? 0}
                    onChange={e => applyUpdate({ wallpaperOverlayOpacity: Number(e.target.value) })}
                    className="w-full accent-sky-600 cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 4. 全局文字字号、行距、消息间距与引用色彩 */}
        <div className="p-4 rounded-3xl bg-white/80 border border-white/90 shadow-sm space-y-3">
          <div className="flex items-center gap-1.5 font-semibold text-xs text-slate-800">
            <Type className="w-4 h-4 text-emerald-600" />
            <span>全局文字字号、间距与通用配色</span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600">标题字号:</span>
                <span className="font-mono font-bold text-emerald-600">{titleFontSize}px</span>
              </div>
              <input
                type="range"
                min={12}
                max={22}
                step={1}
                value={titleFontSize}
                onChange={e => applyUpdate({ titleFontSizePx: Number(e.target.value) })}
                className="w-full accent-emerald-600 cursor-pointer"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600">时间/小字字号:</span>
                <span className="font-mono font-bold text-emerald-600">{subtitleFontSize}px</span>
              </div>
              <input
                type="range"
                min={9}
                max={15}
                step={0.5}
                value={subtitleFontSize}
                onChange={e => applyUpdate({ subtitleFontSizePx: Number(e.target.value) })}
                className="w-full accent-emerald-600 cursor-pointer"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600">聊天正文字号:</span>
                <span className="font-mono font-bold text-emerald-600">{bubbleFontSize}px</span>
              </div>
              <input
                type="range"
                min={11}
                max={19}
                step={0.5}
                value={bubbleFontSize}
                onChange={e => applyUpdate({ bubbleFontSizePx: Number(e.target.value) })}
                className="w-full accent-emerald-600 cursor-pointer"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600">正文行高:</span>
                <span className="font-mono font-bold text-emerald-600">{bubbleLineHeight.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={1.2}
                max={2.0}
                step={0.05}
                value={bubbleLineHeight}
                onChange={e => applyUpdate({ bubbleLineHeight: Number(e.target.value) })}
                className="w-full accent-emerald-600 cursor-pointer"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600">消息条间隔:</span>
                <span className="font-mono font-bold text-emerald-600">{messageGap}px</span>
              </div>
              <input
                type="range"
                min={4}
                max={28}
                step={1}
                value={messageGap}
                onChange={e => applyUpdate({ messageGapPx: Number(e.target.value) })}
                className="w-full accent-emerald-600 cursor-pointer"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100">
            <ColorWithHexField
              label="全局主文字色"
              hexValue={toHexColor(current.titleColor, '#1e293b')}
              onChangeHex={hex => applyUpdate({ titleColor: hex })}
            />
            <ColorWithHexField
              label="副标题/时间色"
              hexValue={toHexColor(current.subtitleColor, '#475569')}
              onChangeHex={hex => applyUpdate({ subtitleColor: hex })}
            />
            <ColorWithHexField
              label="占位提示字色"
              hexValue={toHexColor(current.placeholderColor, '#64748b')}
              onChangeHex={hex => applyUpdate({ placeholderColor: colorWithAlpha(hex, 0.72) })}
            />
            <ColorWithHexField
              label="全局强调色/按钮"
              hexValue={toHexColor(previewAccentColor, '#6384f7')}
              onChangeHex={hex => applyUpdate({ accentColor: hex })}
            />
          </div>
          <p className="text-[10.5px] text-slate-500 leading-relaxed">
            「全局强调色/按钮」控制「+ 新建」、顶部「好友/通话」选中标签、底部导航高亮图标文字、置顶与群聊图标颜色；单个列表框的文字色（含名字、性别、状态与消息预览）可在上方选中「首页 · 会话卡片」或「通讯录 · 好友条目框」后改「当前框文字色」。
          </p>
        </div>

        {/* 5. 红包与转账卡片专属美化 */}
        <div className="p-4 rounded-3xl bg-white/82 border border-white/90 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <Palette className="w-4 h-4 text-rose-500" />
              红包与转账卡片美化
            </span>
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg text-[10.5px]">
              {([
                { id: 'pending', label: '待领取' },
                { id: 'done', label: '已领取' },
                { id: 'rejected', label: '已退回' },
              ] as const).map(st => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setSpecialPreviewStatus(st.id)}
                  className={`px-2 py-0.5 rounded-md font-medium cursor-pointer ${
                    specialPreviewStatus === st.id ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          {/* 实时壁纸实景双预览（点击卡片即可切换调节对象） */}
          <div className="rounded-2xl border border-black/15 relative overflow-hidden p-3 space-y-2.5">
            <div
              className="absolute inset-0 z-0 pointer-events-none"
              style={{
                background:
                  current.backgroundMode === 'image' && current.backgroundImage
                    ? `url(${current.backgroundImage}) center/cover no-repeat`
                    : current.backgroundColor,
                filter: (current.wallpaperBlurPx ?? 0) > 0 ? `blur(${current.wallpaperBlurPx}px)` : undefined,
                transform: (current.wallpaperBlurPx ?? 0) > 0 ? 'scale(1.06)' : undefined,
              }}
            />
            {(current.wallpaperOverlayOpacity ?? 0) > 0 && (
              <div
                className="absolute inset-0 z-0 pointer-events-none"
                style={{ backgroundColor: `rgba(255, 255, 255, ${current.wallpaperOverlayOpacity})` }}
              />
            )}

            <div className="relative z-10 flex flex-col gap-2.5">
              {/* 红包实景预览 */}
              <div className="flex items-start gap-2">
                <div className="w-7 h-7 rounded-md bg-sky-500 text-white font-bold text-[10px] flex items-center justify-center shrink-0">
                  黎
                </div>
                <div
                  onClick={() => setSpecialCardTab('red_packet')}
                  className={`w-[78%] max-w-[216px] px-3 py-2 cursor-pointer transition-all ${
                    specialCardTab === 'red_packet' ? 'ring-2 ring-rose-400 ring-offset-1 ring-offset-transparent' : 'opacity-95'
                  }`}
                  style={chatPreviewRedPacket.cardStyle}
                >
                  <div className="flex items-center gap-2">
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm shrink-0"
                      style={{ ...chatPreviewRedPacket.iconBoxStyle, color: chatPreviewRedPacket.iconTextColor }}
                    >
                      {specialPreviewStatus === 'rejected' ? <RotateCcw className="w-4 h-4" /> : '🧧'}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-xs truncate">恭喜发财，大吉大利</div>
                      <div className="text-[10px] opacity-85 mt-0.5 truncate">
                        {specialPreviewStatus === 'done'
                          ? '已存入零钱 · ¥88.00'
                          : specialPreviewStatus === 'rejected'
                          ? '你已拒收该红包'
                          : '点击拆开或拒收'}
                      </div>
                    </div>
                  </div>
                  <div className="mt-1.5 pt-1 border-t border-current/15 flex items-center justify-between text-[10px] opacity-80">
                    <span>微信红包</span>
                    <span>
                      {specialPreviewStatus === 'done' ? '已领取' : specialPreviewStatus === 'rejected' ? '已退回' : '待领取'}
                    </span>
                  </div>
                </div>
              </div>

              {/* 转账实景预览 */}
              <div className="flex items-end gap-2 justify-end">
                <div
                  onClick={() => setSpecialCardTab('transfer')}
                  className={`w-[78%] max-w-[216px] px-3 py-2.5 cursor-pointer transition-all ${
                    specialCardTab === 'transfer' ? 'ring-2 ring-amber-400 ring-offset-1 ring-offset-transparent' : 'opacity-95'
                  }`}
                  style={chatPreviewTransfer.cardStyle}
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-base shrink-0"
                      style={{ ...chatPreviewTransfer.iconBoxStyle, color: chatPreviewTransfer.iconTextColor }}
                    >
                      {specialPreviewStatus === 'rejected' ? (
                        <RotateCcw className="w-4 h-4" />
                      ) : specialPreviewStatus === 'done' ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : (
                        '¥'
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-bold font-mono tabular-nums">¥ 520.00</div>
                      <div className="text-[10px] opacity-90 truncate">
                        {specialPreviewStatus === 'done'
                          ? '对方已收款'
                          : specialPreviewStatus === 'rejected'
                          ? '对方已退回 · 已退零钱'
                          : '给你买杯热饮'}
                      </div>
                    </div>
                  </div>
                  <div className="mt-2 pt-1.5 border-t border-current/15 flex items-center justify-between text-[10px] opacity-85">
                    <span>微信转账</span>
                    <span>
                      {specialPreviewStatus === 'done' ? '已收款' : specialPreviewStatus === 'rejected' ? '已退回' : '待对方确认'}
                    </span>
                  </div>
                </div>
                <div className="w-7 h-7 rounded-md bg-rose-400 text-white font-bold text-[10px] flex items-center justify-center shrink-0">
                  椿
                </div>
              </div>
            </div>
          </div>

          {/* 切换编辑 红包 / 转账 */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-xl text-xs">
              <button
                type="button"
                onClick={() => setSpecialCardTab('red_packet')}
                className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition-all ${
                  specialCardTab === 'red_packet' ? 'bg-rose-500 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                🧧 红包样式
              </button>
              <button
                type="button"
                onClick={() => setSpecialCardTab('transfer')}
                className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition-all ${
                  specialCardTab === 'transfer' ? 'bg-amber-500 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ¥ 转账样式
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                if (specialCardTab === 'red_packet') {
                  applyUpdate({
                    transferMode: current.redPacketMode || 'classic',
                    transferBgColor: current.redPacketBgColor || '#fa9d3b',
                    transferAccentColor: current.redPacketAccentColor || '#f44b42',
                    transferTextColor: current.redPacketTextColor || '#ffffff',
                    transferBorderColor: current.redPacketBorderColor || '#ffffff',
                    transferBorderOpacity: current.redPacketBorderOpacity ?? 0.35,
                    transferGlassOpacity: current.redPacketGlassOpacity ?? (current.redPacketMode === 'transparent' ? 0 : 1),
                    transferBlurPx: current.redPacketBlurPx ?? 0,
                    transferRadiusPx: current.redPacketRadiusPx ?? current.bubbleBorderRadius ?? 20,
                  });
                } else {
                  applyUpdate({
                    redPacketMode: current.transferMode || 'classic',
                    redPacketBgColor: current.transferBgColor || '#fa9d3b',
                    redPacketAccentColor: current.transferAccentColor || '#f59e0b',
                    redPacketTextColor: current.transferTextColor || '#ffffff',
                    redPacketBorderColor: current.transferBorderColor || '#ffffff',
                    redPacketBorderOpacity: current.transferBorderOpacity ?? 0.35,
                    redPacketGlassOpacity: current.transferGlassOpacity ?? (current.transferMode === 'transparent' ? 0 : 1),
                    redPacketBlurPx: current.transferBlurPx ?? 0,
                    redPacketRadiusPx: current.transferRadiusPx ?? current.bubbleBorderRadius ?? 20,
                  });
                }
                setCopyToast(
                  specialCardTab === 'red_packet' ? '已将红包配色与透明度复制到转账卡片' : '已将转账配色与透明度复制到红包卡片'
                );
                window.setTimeout(() => setCopyToast(null), 2400);
              }}
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10.5px] font-medium flex items-center gap-1 cursor-pointer"
            >
              <Copy className="w-3 h-3" />
              <span>{specialCardTab === 'red_packet' ? '复制给转账' : '复制给红包'}</span>
            </button>
          </div>
          {copyToast && (
            <div className="text-[11px] text-emerald-700 font-medium px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200/80">
              {copyToast}
            </div>
          )}

          {specialCardTab === 'red_packet' ? (() => {
            const rpMode = current.redPacketMode || 'classic';
            const rpOpacity = current.redPacketGlassOpacity ?? (rpMode === 'transparent' ? 0 : 1);
            const rpBlur = current.redPacketBlurPx ?? 0;
            const rpBorderOpacity = current.redPacketBorderOpacity ?? (rpMode === 'transparent' ? 0.52 : 0.35);
            const rpRadius = current.redPacketRadiusPx ?? current.bubbleBorderRadius ?? 20;
            return (
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-600">红包显示风格</span>
                  <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg text-[11px]">
                    {([
                      { id: 'classic', label: '经典微信' },
                      { id: 'transparent', label: '纯透明' },
                      { id: 'custom', label: '自定义' },
                    ] as const).map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          applyUpdate({
                            redPacketMode: opt.id,
                            ...(opt.id === 'transparent'
                              ? {
                                  redPacketGlassOpacity: 0,
                                  redPacketTextColor: current.titleColor || '#1e293b',
                                  redPacketBorderOpacity: 0.52,
                                }
                              : opt.id === 'classic'
                              ? {
                                  redPacketBgColor: '#fa9d3b',
                                  redPacketAccentColor: '#f44b42',
                                  redPacketTextColor: '#ffffff',
                                  redPacketBorderColor: '#ffffff',
                                  redPacketBorderOpacity: 0.35,
                                  redPacketGlassOpacity: 1,
                                }
                              : {
                                  redPacketGlassOpacity: current.redPacketGlassOpacity ?? 0.92,
                                }),
                          })
                        }
                        className={`px-2 py-1 rounded-md font-medium cursor-pointer ${
                          rpMode === opt.id ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-slate-600">红包不透明度:</span>
                      <span className="font-mono font-bold text-rose-500">{Math.round(rpOpacity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={rpOpacity}
                      onChange={e => applyUpdate({ redPacketGlassOpacity: Number(e.target.value) })}
                      className="w-full accent-rose-500 cursor-pointer"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-slate-600">红包模糊度:</span>
                      <span className="font-mono font-bold text-rose-500">{rpBlur}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={24}
                      step={1}
                      value={rpBlur}
                      onChange={e => applyUpdate({ redPacketBlurPx: Number(e.target.value) })}
                      className="w-full accent-rose-500 cursor-pointer"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-slate-600">边框不透明度:</span>
                      <span className="font-mono font-bold text-rose-500">{Math.round(rpBorderOpacity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={rpBorderOpacity}
                      onChange={e => applyUpdate({ redPacketBorderOpacity: Number(e.target.value) })}
                      className="w-full accent-rose-500 cursor-pointer"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-slate-600">红包圆角:</span>
                      <span className="font-mono font-bold text-rose-500">{rpRadius}px</span>
                    </div>
                    <input
                      type="range"
                      min={4}
                      max={36}
                      step={1}
                      value={rpRadius}
                      onChange={e => applyUpdate({ redPacketRadiusPx: Number(e.target.value) })}
                      className="w-full accent-rose-500 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
                  <ColorWithHexField
                    label="红包底色"
                    hexValue={toHexColor(current.redPacketBgColor, '#fa9d3b')}
                    onChangeHex={hex =>
                      applyUpdate({
                        redPacketBgColor: hex,
                        redPacketMode: rpMode === 'classic' ? 'custom' : rpMode,
                      })
                    }
                  />
                  <ColorWithHexField
                    label="图标底色"
                    hexValue={toHexColor(current.redPacketAccentColor, '#f44b42')}
                    onChangeHex={hex =>
                      applyUpdate({
                        redPacketAccentColor: hex,
                        redPacketMode: rpMode === 'classic' ? 'custom' : rpMode,
                      })
                    }
                  />
                  <ColorWithHexField
                    label="文字颜色"
                    hexValue={toHexColor(chatPreviewRedPacket.textColor, '#ffffff')}
                    onChangeHex={hex =>
                      applyUpdate({
                        redPacketTextColor: hex,
                        redPacketMode: rpMode === 'classic' ? 'custom' : rpMode,
                      })
                    }
                  />
                  <ColorWithHexField
                    label="边框颜色"
                    hexValue={toHexColor(current.redPacketBorderColor || current.bubbleBorderColor, '#ffffff')}
                    onChangeHex={hex => applyUpdate({ redPacketBorderColor: hex })}
                  />
                </div>
              </div>
            );
          })() : (() => {
            const tfMode = current.transferMode || 'classic';
            const tfOpacity = current.transferGlassOpacity ?? (tfMode === 'transparent' ? 0 : 1);
            const tfBlur = current.transferBlurPx ?? 0;
            const tfBorderOpacity = current.transferBorderOpacity ?? (tfMode === 'transparent' ? 0.52 : 0.35);
            const tfRadius = current.transferRadiusPx ?? current.bubbleBorderRadius ?? 20;
            return (
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-600">转账显示风格</span>
                  <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg text-[11px]">
                    {([
                      { id: 'classic', label: '经典微信' },
                      { id: 'transparent', label: '纯透明' },
                      { id: 'custom', label: '自定义' },
                    ] as const).map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          applyUpdate({
                            transferMode: opt.id,
                            ...(opt.id === 'transparent'
                              ? {
                                  transferGlassOpacity: 0,
                                  transferTextColor: current.titleColor || '#1e293b',
                                  transferBorderOpacity: 0.52,
                                }
                              : opt.id === 'classic'
                              ? {
                                  transferBgColor: '#fa9d3b',
                                  transferAccentColor: '#f59e0b',
                                  transferTextColor: '#ffffff',
                                  transferBorderColor: '#ffffff',
                                  transferBorderOpacity: 0.35,
                                  transferGlassOpacity: 1,
                                }
                              : {
                                  transferGlassOpacity: current.transferGlassOpacity ?? 0.92,
                                }),
                          })
                        }
                        className={`px-2 py-1 rounded-md font-medium cursor-pointer ${
                          tfMode === opt.id ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-slate-600">转账不透明度:</span>
                      <span className="font-mono font-bold text-amber-600">{Math.round(tfOpacity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={tfOpacity}
                      onChange={e => applyUpdate({ transferGlassOpacity: Number(e.target.value) })}
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-slate-600">转账模糊度:</span>
                      <span className="font-mono font-bold text-amber-600">{tfBlur}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={24}
                      step={1}
                      value={tfBlur}
                      onChange={e => applyUpdate({ transferBlurPx: Number(e.target.value) })}
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-slate-600">边框不透明度:</span>
                      <span className="font-mono font-bold text-amber-600">{Math.round(tfBorderOpacity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={tfBorderOpacity}
                      onChange={e => applyUpdate({ transferBorderOpacity: Number(e.target.value) })}
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-slate-600">转账圆角:</span>
                      <span className="font-mono font-bold text-amber-600">{tfRadius}px</span>
                    </div>
                    <input
                      type="range"
                      min={4}
                      max={36}
                      step={1}
                      value={tfRadius}
                      onChange={e => applyUpdate({ transferRadiusPx: Number(e.target.value) })}
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
                  <ColorWithHexField
                    label="转账底色"
                    hexValue={toHexColor(current.transferBgColor, '#fa9d3b')}
                    onChangeHex={hex =>
                      applyUpdate({
                        transferBgColor: hex,
                        transferMode: tfMode === 'classic' ? 'custom' : tfMode,
                      })
                    }
                  />
                  <ColorWithHexField
                    label="图标圆圈色"
                    hexValue={toHexColor(current.transferAccentColor, '#f59e0b')}
                    onChangeHex={hex =>
                      applyUpdate({
                        transferAccentColor: hex,
                        transferMode: tfMode === 'classic' ? 'custom' : tfMode,
                      })
                    }
                  />
                  <ColorWithHexField
                    label="文字颜色"
                    hexValue={toHexColor(chatPreviewTransfer.textColor, '#ffffff')}
                    onChangeHex={hex =>
                      applyUpdate({
                        transferTextColor: hex,
                        transferMode: tfMode === 'classic' ? 'custom' : tfMode,
                      })
                    }
                  />
                  <ColorWithHexField
                    label="边框颜色"
                    hexValue={toHexColor(current.transferBorderColor || current.bubbleBorderColor, '#ffffff')}
                    onChangeHex={hex => applyUpdate({ transferBorderColor: hex })}
                  />
                </div>
              </div>
            );
          })()}

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600 flex items-center gap-1"><Maximize2 className="w-3 h-3" />桌面端宽度:</span>
                <span className="font-mono font-bold text-indigo-600">{current.appWidthPx ?? 420}px</span>
              </div>
              <input
                type="range"
                min={320}
                max={520}
                step={4}
                value={current.appWidthPx ?? 420}
                onChange={e => applyUpdate({ appWidthPx: Number(e.target.value) })}
                className="w-full accent-indigo-600 cursor-pointer"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600">桌面机身圆角:</span>
                <span className="font-mono font-bold text-indigo-600">{current.appRadiusPx ?? 40}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={54}
                step={2}
                value={current.appRadiusPx ?? 40}
                onChange={e => applyUpdate({ appRadiusPx: Number(e.target.value) })}
                className="w-full accent-indigo-600 cursor-pointer"
              />
            </div>
          </div>
        </div>
      </div>

      {/* 底部确认应用栏（独立系统栏，不与 bottomNav 胶囊联动） */}
      <div className="sticky bottom-0 z-20 px-4 py-3 border-t border-slate-200/80 bg-white/92 backdrop-blur-xl flex items-center justify-between gap-2.5 shrink-0 transition-all">
        <div className="min-w-0">
          {applyToast ? (
            <span className="text-xs font-semibold text-slate-700 flex items-center gap-1">
              <Check className="w-3.5 h-3.5" />
              <span>已应用到全部页面</span>
            </span>
          ) : isDirty ? (
            <span className="text-xs font-medium text-slate-700">
              有未应用修改
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isDirty && (
            <button
              type="button"
              onClick={handleDiscardDraft}
              className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer transition-all"
            >
              放弃修改
            </button>
          )}
          <button
            type="button"
            onClick={handleConfirmApply}
            className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-sm active:scale-95 transition-all cursor-pointer"
            style={{
              backgroundColor: confirmAccentHex,
              color: confirmBtnTextColor,
            }}
          >
            <Check className="w-3.5 h-3.5" />
            <span>确认应用</span>
          </button>
        </div>
      </div>
    </div>
  );
};
