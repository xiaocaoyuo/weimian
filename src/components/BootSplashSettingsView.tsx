import React from 'react';
import { BootSplashConfig, BootSplashPresetId, ThemeColors } from '../types';
import {
  ArrowLeft,
  Check,
  Image as ImageIcon,
  Layers,
  Play,
  RotateCcw,
  Sliders,
  Type,
  Upload,
} from 'lucide-react';
import {
  BOOT_SPLASH_PRESETS,
  compressImageFile,
  defaultBootSplashConfig,
  hexToRgba,
  resolveBootSplashBgCss,
} from '../utils/storage';
import { resolveThemeBars } from '../utils/themeStyle';

interface Props {
  config?: BootSplashConfig;
  theme: ThemeColors;
  onUpdateConfig: (cfg: BootSplashConfig) => void;
  onPreviewFullScreen: (cfg: BootSplashConfig) => void;
  onClose: () => void;
}

const EASE_OPTIONS: { label: string; value: BootSplashConfig['easeCurve']; hint: string }[] = [
  { label: '柔和渐出', value: 'cubic-bezier(0.16, 1, 0.3, 1)', hint: '丝滑舒缓，推荐' },
  { label: '轻快灵动', value: 'cubic-bezier(0.22, 1, 0.36, 1)', hint: '敏捷有弹性' },
  { label: '自然缓出', value: 'ease-out', hint: '标准平滑' },
];

function normalizeHexCandidate(raw: string): string | null {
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

const BootHexInput: React.FC<{
  value: string;
  onChange: (hex: string) => void;
  style?: React.CSSProperties;
  className?: string;
}> = ({ value, onChange, style, className = 'w-full min-w-0 bg-transparent text-[10px] font-mono outline-none' }) => {
  const [draft, setDraft] = React.useState(value);
  React.useEffect(() => {
    setDraft(value);
  }, [value]);
  return (
    <input
      type="text"
      maxLength={7}
      value={draft}
      onChange={e => {
        const next = e.target.value;
        setDraft(next);
        const parsed = normalizeHexCandidate(next);
        if (parsed && next.replace('#', '').length === 6) {
          onChange(parsed);
        }
      }}
      onBlur={() => {
        const parsed = normalizeHexCandidate(draft);
        if (parsed) {
          setDraft(parsed);
          onChange(parsed);
        } else {
          setDraft(value);
        }
      }}
      placeholder="#000000"
      spellCheck={false}
      style={style}
      className={className}
    />
  );
};

export const BootSplashSettingsView: React.FC<Props> = ({
  config,
  theme,
  onUpdateConfig,
  onPreviewFullScreen,
  onClose,
}) => {
  const committed = React.useMemo<BootSplashConfig>(
    () => ({ ...defaultBootSplashConfig, ...(config || {}) }),
    [config]
  );
  const [current, setCurrent] = React.useState<BootSplashConfig>(committed);
  const [replayKey, setReplayKey] = React.useState(0);
  const [applyToast, setApplyToast] = React.useState(false);

  React.useEffect(() => {
    setCurrent({ ...defaultBootSplashConfig, ...(config || {}) });
  }, [config]);

  const isDirty = React.useMemo(
    () => JSON.stringify(current) !== JSON.stringify(committed),
    [current, committed]
  );

  const patchConfig = (patch: Partial<BootSplashConfig>) => {
    setCurrent(prev => ({ ...prev, ...patch }));
  };

  const handleSelectPreset = (presetId: BootSplashPresetId) => {
    const p = BOOT_SPLASH_PRESETS[presetId];
    if (!p) return;
    patchConfig({
      backgroundMode: 'preset',
      presetId,
      bgGradientStart: p.bgGradientStart,
      bgGradientMid: p.bgGradientMid,
      bgGradientEnd: p.bgGradientEnd,
      bgGradientAngle: p.bgGradientAngle,
      bgSolidColor: p.bgSolidColor,
      titleColor: p.titleColor,
      subtitleColor: p.subtitleColor,
      accentColor: p.accentColor,
      logoStyle: p.logoStyle,
    });
    setReplayKey(k => k + 1);
  };

  const handleBgImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const base64 = await compressImageFile(file, 1280, 0.84);
      patchConfig({ backgroundMode: 'image', bgImageUrl: base64 });
    } catch {
      // ignore invalid image
    }
    e.target.value = '';
  };

  const handleCustomLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const base64 = await compressImageFile(file, 512, 0.9);
      patchConfig({ showLogo: true, customLogoUrl: base64 });
      setReplayKey(k => k + 1);
    } catch {
      // ignore invalid image
    }
    e.target.value = '';
  };

  const handleConfirmApply = () => {
    onUpdateConfig(current);
    setApplyToast(true);
    window.setTimeout(() => setApplyToast(false), 2000);
  };

  const handleReset = () => {
    setCurrent({ ...defaultBootSplashConfig });
    setReplayKey(k => k + 1);
  };

  const bars = resolveThemeBars(theme);
  const accent = current.accentColor || '#5b7cfa';
  const titleColor = current.titleColor || '#1e293b';
  const subtitleColor = current.subtitleColor || '#64748b';
  const bgCss = resolveBootSplashBgCss(current);
  const hasBgImage = current.backgroundMode === 'image' && Boolean(current.bgImageUrl);
  const logoSrc = current.customLogoUrl || '/app-logo.png';
  const previewLogoPx = Math.round(Math.max(44, Math.min(96, (current.logoSizePx || 128) * 0.56)));
  const fadeInMs = Math.max(200, Math.min(3500, current.fadeInMs || 900));

  const confirmAccentHex = theme.userBubbleColor?.startsWith('#') ? theme.userBubbleColor : '#0284c7';
  const confirmBtnTextColor = '#ffffff';

  return (
    <div className="flex flex-col h-full bg-transparent select-none overflow-hidden">
      {/* 顶部栏 */}
      <div
        className="px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0"
        style={bars.topNavStyle}
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] -ml-1.5 rounded-full flex items-center justify-center hover:bg-white/30 transition-colors cursor-pointer"
            style={{ color: bars.navTextColor }}
            aria-label="返回"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold truncate" style={{ color: bars.navTextColor }}>
              开机动画设置
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onPreviewFullScreen(current)}
            className="min-h-[36px] px-3 rounded-xl border text-xs font-medium flex items-center gap-1.5 hover:bg-white/40 transition-colors cursor-pointer"
            style={{
              ...bars.inputStyle,
              color: bars.navTextColor,
              borderColor: bars.inputBorderColor,
            }}
          >
            <Play className="w-3.5 h-3.5" />
            <span>全屏预览</span>
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center hover:bg-white/30 transition-colors cursor-pointer"
            style={{ color: bars.navTextColor }}
            title="恢复默认开机动画"
            aria-label="恢复默认开机动画"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 主滚动配置区 */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {/* 实时动态预览卡片 */}
        <section className="rounded-3xl border shadow-2xs p-3.5 space-y-3" style={bars.glassCardStyle}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold" style={{ color: theme.titleColor }}>
              实时动效预览
            </span>
            <button
              type="button"
              onClick={() => setReplayKey(k => k + 1)}
              className="min-h-[32px] px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1 hover:bg-white/45 transition-colors cursor-pointer"
              style={{ color: theme.subtitleColor }}
            >
              <Play className="w-3 h-3" />
              <span>重播缓入 ({fadeInMs}ms)</span>
            </button>
          </div>

          <div
            key={replayKey}
            className="relative w-full h-[250px] rounded-2xl overflow-hidden border border-white/60 flex flex-col items-center justify-between py-4 px-4 shadow-inner"
            style={
              {
                '--boot-fade-in-ms': `${fadeInMs}ms`,
                '--boot-ease': current.easeCurve || 'cubic-bezier(0.16, 1, 0.3, 1)',
                background: hasBgImage ? `url(${current.bgImageUrl}) center/cover no-repeat` : bgCss,
              } as React.CSSProperties
            }
          >
            {hasBgImage && (current.bgOverlayOpacity ?? 0) > 0 && (
              <div
                className="absolute inset-0 pointer-events-none"
                style={{ backgroundColor: `rgba(10, 15, 28, ${current.bgOverlayOpacity})` }}
              />
            )}

            <div
              className="relative z-10 text-[9px] tracking-[0.22em] animate-weimian-clock"
              style={{ color: subtitleColor }}
            >
              23:58 · Midnight Pulse
            </div>

            <div className="relative z-10 flex flex-col items-center text-center my-auto">
              {current.showLogo && (
                <div className="mb-2.5 animate-boot-logo-in">
                  {current.logoStyle === 'card' ? (
                    <div
                      className="rounded-2xl bg-white/15 backdrop-blur-md border border-white/30 p-1.5 flex items-center justify-center overflow-hidden"
                      style={{
                        width: `${previewLogoPx}px`,
                        height: `${previewLogoPx}px`,
                        boxShadow: `0 10px 24px ${hexToRgba(accent, 0.22)}`,
                      }}
                    >
                      <img src={logoSrc} alt="Logo 预览" className="w-full h-full object-contain" />
                    </div>
                  ) : current.logoStyle === 'soft_glow' ? (
                    <div
                      className="flex items-center justify-center"
                      style={{
                        width: `${previewLogoPx}px`,
                        height: `${previewLogoPx}px`,
                      }}
                    >
                      <img
                        src={logoSrc}
                        alt="Logo 预览"
                        className="w-full h-full object-contain"
                        style={{
                          filter: `drop-shadow(0 0 14px ${hexToRgba(accent, 0.45)})`,
                        }}
                      />
                    </div>
                  ) : (
                    <img
                      src={logoSrc}
                      alt="Logo 预览"
                      className="object-contain"
                      style={{
                        width: `${previewLogoPx}px`,
                        height: `${previewLogoPx}px`,
                        filter: `drop-shadow(0 6px 16px ${hexToRgba(accent, 0.24)})`,
                      }}
                    />
                  )}
                </div>
              )}

              {(current.brandScript || '').trim() && (
                <div
                  className="animate-weimian-script text-xl leading-tight"
                  style={{
                    color: accent,
                    fontFamily: '"Great Vibes", "Cormorant Garamond", Georgia, serif',
                    fontStyle: 'italic',
                  }}
                >
                  {current.brandScript}
                </div>
              )}

              <div className="flex items-center justify-center gap-2 w-28 my-1.5 animate-boot-line-x">
                <div
                  className="flex-1 h-[1px]"
                  style={{ background: `linear-gradient(to right, transparent, ${hexToRgba(accent, 0.55)})` }}
                />
                <div className="w-1 h-1 rotate-45 border" style={{ borderColor: hexToRgba(accent, 0.7) }} />
                <div
                  className="flex-1 h-[1px]"
                  style={{ background: `linear-gradient(to left, transparent, ${hexToRgba(accent, 0.55)})` }}
                />
              </div>

              {(current.brandTitle || '').trim() && (
                <div
                  className="text-lg font-semibold tracking-[0.38em] pl-[0.38em] animate-weimian-title"
                  style={{
                    color: titleColor,
                    fontFamily: '"Songti SC", "Noto Serif SC", serif',
                  }}
                >
                  {current.brandTitle}
                </div>
              )}

              {(current.brandSubtitle || '').trim() && (
                <div
                  className="mt-1 text-[9px] tracking-[0.18em] animate-weimian-sub"
                  style={{ color: subtitleColor }}
                >
                  {current.brandSubtitle}
                </div>
              )}
            </div>

            <div
              className="relative z-10 text-[9px] tracking-[0.16em] opacity-65 animate-weimian-sub"
              style={{ color: subtitleColor }}
            >
              {current.autoDismiss ? '轻触屏幕跳过' : '轻触任意处进入'}
            </div>
          </div>

          {!current.enabled && (
            <p className="text-[11px] text-amber-600 font-medium">
              当前已关闭“开机显示动画”，启动时将直接进入主界面。
            </p>
          )}
        </section>

        {/* 开关与文案 */}
        <section className="rounded-3xl border shadow-2xs overflow-hidden divide-y divide-black/[0.04]" style={bars.glassCardStyle}>
          <div className="min-h-[52px] px-4 py-3 flex items-center justify-between gap-3">
            <div>
              <div className="text-[13px] font-medium" style={{ color: theme.titleColor }}>
                开机显示动画
              </div>
              <div className="text-[11px] opacity-70" style={{ color: theme.subtitleColor }}>
                关闭后打开 APP 将直接进入对话列表
              </div>
            </div>
            <button
              type="button"
              onClick={() => patchConfig({ enabled: !current.enabled })}
              className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                current.enabled ? 'bg-sky-500' : 'bg-slate-300/80'
              }`}
              aria-label="开关开机显示动画"
            >
              <div
                className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  current.enabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="px-4 py-3 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[13px] font-medium" style={{ color: theme.titleColor }}>
                  自动淡出进入
                </div>
                <div className="text-[11px] opacity-70" style={{ color: theme.subtitleColor }}>
                  {current.autoDismiss ? '动画结束后自动进入主界面' : '停留在开机画面直到轻触屏幕'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => patchConfig({ autoDismiss: !current.autoDismiss })}
                className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                  current.autoDismiss ? 'bg-sky-500' : 'bg-slate-300/80'
                }`}
                aria-label="开关自动淡出进入"
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    current.autoDismiss ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {current.autoDismiss && (
              <div className="pt-1">
                <div className="flex justify-between text-[11px] mb-1" style={{ color: theme.subtitleColor }}>
                  <span>停留时长</span>
                  <span className="font-mono tabular-nums">{current.holdMs} ms</span>
                </div>
                <input
                  type="range"
                  min={400}
                  max={6000}
                  step={100}
                  value={current.holdMs}
                  onChange={e => patchConfig({ holdMs: Number(e.target.value) })}
                  className="w-full accent-sky-600 cursor-pointer"
                />
              </div>
            )}
          </div>

          <div className="px-4 py-3 space-y-2.5">
            <div className="text-xs font-semibold flex items-center gap-1.5" style={{ color: theme.titleColor }}>
              <Type className="w-3.5 h-3.5 opacity-75" />
              <span>开屏文案内容</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] block mb-1" style={{ color: theme.subtitleColor }}>
                  主标题
                </label>
                <input
                  type="text"
                  maxLength={16}
                  value={current.brandTitle}
                  onChange={e => patchConfig({ brandTitle: e.target.value })}
                  placeholder="未眠"
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border text-xs outline-none"
                  style={{
                    ...bars.inputStyle,
                    color: bars.inputTextColor,
                    borderColor: bars.inputBorderColor,
                  }}
                />
              </div>
              <div>
                <label className="text-[11px] block mb-1" style={{ color: theme.subtitleColor }}>
                  英文花体标语
                </label>
                <input
                  type="text"
                  maxLength={28}
                  value={current.brandScript}
                  onChange={e => patchConfig({ brandScript: e.target.value })}
                  placeholder="Still Awake"
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border text-xs outline-none"
                  style={{
                    ...bars.inputStyle,
                    color: bars.inputTextColor,
                    borderColor: bars.inputBorderColor,
                  }}
                />
              </div>
            </div>
            <div>
              <label className="text-[11px] block mb-1" style={{ color: theme.subtitleColor }}>
                底部副标语（留空则隐藏）
              </label>
              <input
                type="text"
                maxLength={40}
                value={current.brandSubtitle}
                onChange={e => patchConfig({ brandSubtitle: e.target.value })}
                placeholder="夜色再深 · 也有人等你消息"
                className="w-full min-h-[40px] px-3 py-2 rounded-xl border text-xs outline-none"
                style={{
                  ...bars.inputStyle,
                  color: bars.inputTextColor,
                  borderColor: bars.inputBorderColor,
                }}
              />
            </div>
          </div>
        </section>

        {/* 推荐风格预设 */}
        <section className="rounded-3xl border shadow-2xs p-4 space-y-3" style={bars.glassCardStyle}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold flex items-center gap-1.5" style={{ color: theme.titleColor }}>
              <Layers className="w-3.5 h-3.5 opacity-75" />
              <span>开屏预设主题（一键适配新 Logo）</span>
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {(Object.keys(BOOT_SPLASH_PRESETS) as BootSplashPresetId[]).map(pid => {
              const p = BOOT_SPLASH_PRESETS[pid];
              const active = current.backgroundMode === 'preset' && current.presetId === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => handleSelectPreset(pid)}
                  className={`min-h-[68px] p-2.5 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                    active ? 'ring-2 ring-sky-500 border-sky-400' : 'border-white/60 hover:bg-white/40'
                  }`}
                  style={{
                    background: `linear-gradient(${p.bgGradientAngle}deg, ${p.bgGradientStart} 0%, ${p.bgGradientMid} 50%, ${p.bgGradientEnd} 100%)`,
                  }}
                >
                  <div className="flex items-center justify-between w-full">
                    <span className="text-xs font-semibold" style={{ color: p.titleColor }}>
                      {p.label}
                    </span>
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-white/80 shrink-0"
                      style={{ backgroundColor: p.accentColor }}
                    />
                  </div>
                  <span className="text-[10px] leading-snug opacity-80 mt-1" style={{ color: p.subtitleColor }}>
                    {p.desc}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Logo 适配与融合 */}
        <section className="rounded-3xl border shadow-2xs p-4 space-y-3" style={bars.glassCardStyle}>
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold" style={{ color: theme.titleColor }}>
              Logo 显示与融合样式
            </span>
            <button
              type="button"
              onClick={() => patchConfig({ showLogo: !current.showLogo })}
              className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                current.showLogo ? 'bg-sky-500' : 'bg-slate-300/80'
              }`}
              aria-label="开关显示 Logo"
            >
              <div
                className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  current.showLogo ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {current.showLogo && (
            <>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'blend' as const, label: '纯享无底' },
                  { id: 'soft_glow' as const, label: '柔光光晕' },
                  { id: 'card' as const, label: '磨砂徽章' },
                ].map(item => {
                  const active = current.logoStyle === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => patchConfig({ logoStyle: item.id })}
                      className={`min-h-[42px] px-2 py-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                        active ? 'bg-sky-500 text-white border-sky-500' : 'hover:bg-white/40'
                      }`}
                      style={
                        active
                          ? undefined
                          : {
                              ...bars.inputStyle,
                              color: bars.inputTextColor,
                              borderColor: bars.inputBorderColor,
                            }
                      }
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1" style={{ color: theme.subtitleColor }}>
                  <span>Logo 大小</span>
                  <span className="font-mono tabular-nums">{current.logoSizePx} px</span>
                </div>
                <input
                  type="range"
                  min={72}
                  max={200}
                  step={4}
                  value={current.logoSizePx}
                  onChange={e => patchConfig({ logoSizePx: Number(e.target.value) })}
                  className="w-full accent-sky-600 cursor-pointer"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <label
                  className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer hover:bg-white/45 transition-colors"
                  style={{
                    ...bars.inputStyle,
                    color: bars.inputTextColor,
                    borderColor: bars.inputBorderColor,
                  }}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>上传自定义开屏图</span>
                  <input type="file" accept="image/*" onChange={handleCustomLogoUpload} className="hidden" />
                </label>
                {current.customLogoUrl && (
                  <button
                    type="button"
                    onClick={() => patchConfig({ customLogoUrl: '' })}
                    className="min-h-[42px] px-3 py-2 rounded-xl border text-xs text-rose-600 border-rose-200 bg-rose-50/70 hover:bg-rose-100/80 cursor-pointer"
                  >
                    恢复新 Logo
                  </button>
                )}
              </div>
            </>
          )}
        </section>

        {/* 背景颜色与图片定制 */}
        <section className="rounded-3xl border shadow-2xs p-4 space-y-3" style={bars.glassCardStyle}>
          <div className="text-xs font-semibold flex items-center gap-1.5" style={{ color: theme.titleColor }}>
            <ImageIcon className="w-3.5 h-3.5 opacity-75" />
            <span>开机动画背景</span>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {[
              { id: 'preset' as const, label: '预设' },
              { id: 'gradient' as const, label: '渐变' },
              { id: 'solid' as const, label: '纯色' },
              { id: 'image' as const, label: '图片' },
            ].map(mode => {
              const active = current.backgroundMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => patchConfig({ backgroundMode: mode.id })}
                  className={`min-h-[40px] rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                    active ? 'bg-sky-500 text-white border-sky-500' : 'hover:bg-white/40'
                  }`}
                  style={
                    active
                      ? undefined
                      : {
                          ...bars.inputStyle,
                          color: bars.inputTextColor,
                          borderColor: bars.inputBorderColor,
                        }
                  }
                >
                  {mode.label}
                </button>
              );
            })}
          </div>

          {current.backgroundMode === 'gradient' && (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-3 gap-2">
                {[
                  { key: 'bgGradientStart' as const, label: '起始色' },
                  { key: 'bgGradientMid' as const, label: '过渡色' },
                  { key: 'bgGradientEnd' as const, label: '收尾色' },
                ].map(item => (
                  <div key={item.key} className="space-y-1">
                    <span className="text-[11px] block" style={{ color: theme.subtitleColor }}>
                      {item.label}
                    </span>
                    <div
                      className="min-h-[42px] px-2 rounded-xl border flex items-center gap-1.5"
                      style={{ ...bars.inputStyle, borderColor: bars.inputBorderColor }}
                    >
                      <input
                        type="color"
                        value={current[item.key]}
                        onChange={e => patchConfig({ [item.key]: e.target.value })}
                        className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0 shrink-0"
                      />
                      <BootHexInput
                        value={current[item.key]}
                        onChange={hex => patchConfig({ [item.key]: hex })}
                        style={{ color: bars.inputTextColor }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div>
                <div className="flex justify-between text-[11px] mb-1" style={{ color: theme.subtitleColor }}>
                  <span>渐变角度</span>
                  <span className="font-mono tabular-nums">{current.bgGradientAngle}°</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={360}
                  step={5}
                  value={current.bgGradientAngle}
                  onChange={e => patchConfig({ bgGradientAngle: Number(e.target.value) })}
                  className="w-full accent-sky-600 cursor-pointer"
                />
              </div>
            </div>
          )}

          {current.backgroundMode === 'solid' && (
            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="text-xs" style={{ color: theme.subtitleColor }}>
                选择或输入十六进制颜色
              </span>
              <div
                className="min-h-[42px] px-3 rounded-xl border flex items-center gap-2 w-40"
                style={{ ...bars.inputStyle, borderColor: bars.inputBorderColor }}
              >
                <input
                  type="color"
                  value={current.bgSolidColor}
                  onChange={e => patchConfig({ bgSolidColor: e.target.value })}
                  className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent p-0 shrink-0"
                />
                <BootHexInput
                  value={current.bgSolidColor}
                  onChange={hex => patchConfig({ bgSolidColor: hex })}
                  style={{ color: bars.inputTextColor }}
                  className="w-full min-w-0 bg-transparent text-xs font-mono outline-none"
                />
              </div>
            </div>
          )}

          {current.backgroundMode === 'image' && (
            <div className="space-y-3 pt-1">
              <div className="flex items-center gap-2">
                <label
                  className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer hover:bg-white/45 transition-colors"
                  style={{
                    ...bars.inputStyle,
                    color: bars.inputTextColor,
                    borderColor: bars.inputBorderColor,
                  }}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{current.bgImageUrl ? '更换背景图' : '选择背景图片'}</span>
                  <input type="file" accept="image/*" onChange={handleBgImageUpload} className="hidden" />
                </label>
                {current.bgImageUrl && (
                  <button
                    type="button"
                    onClick={() => patchConfig({ bgImageUrl: '', backgroundMode: 'preset' })}
                    className="min-h-[42px] px-3 py-2 rounded-xl border text-xs text-rose-600 border-rose-200 bg-rose-50/70 cursor-pointer"
                  >
                    清除图片
                  </button>
                )}
              </div>
              <div>
                <div className="flex justify-between text-[11px] mb-1" style={{ color: theme.subtitleColor }}>
                  <span>深色遮罩（提升文字可读性）</span>
                  <span className="font-mono tabular-nums">{Math.round((current.bgOverlayOpacity || 0) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.8}
                  step={0.05}
                  value={current.bgOverlayOpacity}
                  onChange={e => patchConfig({ bgOverlayOpacity: Number(e.target.value) })}
                  className="w-full accent-sky-600 cursor-pointer"
                />
              </div>
            </div>
          )}
        </section>

        {/* 字体颜色与点缀光效 */}
        <section className="rounded-3xl border shadow-2xs p-4 space-y-3" style={bars.glassCardStyle}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold flex items-center gap-1.5" style={{ color: theme.titleColor }}>
              <Type className="w-3.5 h-3.5 opacity-75" />
              <span>字体颜色与点缀光效</span>
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  patchConfig({
                    titleColor: '#1e293b',
                    subtitleColor: '#64748b',
                    accentColor: '#5b7cfa',
                  })
                }
                className="min-h-[30px] px-2.5 rounded-lg border text-[11px] hover:bg-white/50 cursor-pointer"
                style={{ ...bars.inputStyle, color: bars.inputTextColor, borderColor: bars.inputBorderColor }}
              >
                浅底深字
              </button>
              <button
                type="button"
                onClick={() =>
                  patchConfig({
                    titleColor: '#f8fafc',
                    subtitleColor: '#cbd5e1',
                    accentColor: '#93c5fd',
                  })
                }
                className="min-h-[30px] px-2.5 rounded-lg border text-[11px] hover:bg-white/50 cursor-pointer"
                style={{ ...bars.inputStyle, color: bars.inputTextColor, borderColor: bars.inputBorderColor }}
              >
                深底浅字
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {[
              { key: 'titleColor' as const, label: '主标题颜色' },
              { key: 'subtitleColor' as const, label: '副标题颜色' },
              { key: 'accentColor' as const, label: '花体与光晕' },
            ].map(item => (
              <div key={item.key} className="space-y-1">
                <span className="text-[11px] block truncate" style={{ color: theme.subtitleColor }}>
                  {item.label}
                </span>
                <div
                  className="min-h-[42px] px-2 rounded-xl border flex items-center gap-1.5"
                  style={{ ...bars.inputStyle, borderColor: bars.inputBorderColor }}
                >
                  <input
                    type="color"
                    value={current[item.key]}
                    onChange={e => patchConfig({ [item.key]: e.target.value })}
                    className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0 shrink-0"
                  />
                  <BootHexInput
                    value={current[item.key]}
                    onChange={hex => patchConfig({ [item.key]: hex })}
                    style={{ color: bars.inputTextColor }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 缓入时间与动画曲线 */}
        <section className="rounded-3xl border shadow-2xs p-4 space-y-3" style={bars.glassCardStyle}>
          <div className="text-xs font-semibold flex items-center gap-1.5" style={{ color: theme.titleColor }}>
            <Sliders className="w-3.5 h-3.5 opacity-75" />
            <span>缓入时间与动效节奏</span>
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1" style={{ color: theme.subtitleColor }}>
              <span>缓入动画时长</span>
              <span className="font-mono tabular-nums">{current.fadeInMs} ms</span>
            </div>
            <input
              type="range"
              min={200}
              max={3000}
              step={50}
              value={current.fadeInMs}
              onChange={e => patchConfig({ fadeInMs: Number(e.target.value) })}
              className="w-full accent-sky-600 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1" style={{ color: theme.subtitleColor }}>
              <span>退场淡出时长（柔和渐隐）</span>
              <span className="font-mono tabular-nums">{current.fadeOutMs} ms</span>
            </div>
            <input
              type="range"
              min={400}
              max={2400}
              step={40}
              value={current.fadeOutMs}
              onChange={e => patchConfig({ fadeOutMs: Number(e.target.value) })}
              className="w-full accent-sky-600 cursor-pointer"
            />
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] block" style={{ color: theme.subtitleColor }}>
              缓动曲线
            </span>
            <div className="grid grid-cols-3 gap-2">
              {EASE_OPTIONS.map(opt => {
                const active = current.easeCurve === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      patchConfig({ easeCurve: opt.value });
                      setReplayKey(k => k + 1);
                    }}
                    className={`min-h-[48px] px-2 py-2 rounded-xl border text-center transition-colors cursor-pointer flex flex-col items-center justify-center ${
                      active ? 'bg-sky-500 text-white border-sky-500' : 'hover:bg-white/40'
                    }`}
                    style={
                      active
                        ? undefined
                        : {
                            ...bars.inputStyle,
                            color: bars.inputTextColor,
                            borderColor: bars.inputBorderColor,
                          }
                    }
                  >
                    <span className="text-xs font-medium">{opt.label}</span>
                    <span className={`text-[10px] ${active ? 'text-white/85' : 'opacity-65'}`}>
                      {opt.hint}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* 底部确认应用操作栏 */}
      <div
        className="sticky bottom-0 z-20 px-4 py-3 border-t flex items-center justify-between gap-2.5 shrink-0 transition-all"
        style={bars.actionBarStyle}
      >
        <div className="min-w-0">
          {applyToast ? (
            <span className="text-xs font-semibold text-emerald-600 flex items-center gap-1">
              <Check className="w-3.5 h-3.5" />
              <span>开机动画已保存</span>
            </span>
          ) : isDirty ? (
            <span className="text-xs font-medium" style={{ color: bars.actionBarTextColor }}>
              有未保存的动画修改
            </span>
          ) : (
            <span className="text-xs opacity-85" style={{ color: bars.actionBarTextColor }}>
              调节后点击确认保存
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isDirty && (
            <button
              type="button"
              onClick={() => setCurrent(committed)}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-all hover:opacity-85"
              style={{
                ...bars.inputStyle,
                color: bars.actionBarTextColor,
                borderColor: bars.actionBarBorderColor,
              }}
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
