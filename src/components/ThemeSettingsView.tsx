import React from 'react';
import { ThemeColors } from '../types';
import { ArrowLeft, Palette, Image as ImageIcon, RotateCcw, Sliders, Eye, Maximize2, Type, Droplets } from 'lucide-react';
import { defaultTheme, hexToRgba, compressImageFile } from '../utils/storage';

interface Props {
  theme: ThemeColors;
  onUpdateTheme: (theme: ThemeColors) => void;
  onClose: () => void;
}

function toHexColor(val: string | undefined, fallback: string): string {
  if (!val) return fallback;
  const trimmed = val.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
  const rgbMatch = trimmed.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgbMatch) {
    const r = Math.max(0, Math.min(255, Number(rgbMatch[1]))).toString(16).padStart(2, '0');
    const g = Math.max(0, Math.min(255, Number(rgbMatch[2]))).toString(16).padStart(2, '0');
    const b = Math.max(0, Math.min(255, Number(rgbMatch[3]))).toString(16).padStart(2, '0');
    return `#${r}${g}${b}`;
  }
  return fallback;
}

export const ThemeSettingsView: React.FC<Props> = ({ theme, onUpdateTheme, onClose }) => {
  const [current, setCurrent] = React.useState<ThemeColors>({ ...defaultTheme, ...theme });

  const applyUpdate = (patch: Partial<ThemeColors>) => {
    const next = { ...current, ...patch };
    setCurrent(next);
    onUpdateTheme(next);
  };

  const buildGradient = (start: string, mid: string, end: string, angle: number) =>
    `linear-gradient(${angle}deg, ${start} 0%, ${mid} 48%, ${end} 100%)`;

  const updateGradientPart = (patch: Partial<Pick<ThemeColors, 'gradientStart' | 'gradientMid' | 'gradientEnd' | 'gradientAngle'>>) => {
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

  const handlePureTransparentPreset = () => {
    applyUpdate({
      pureTransparent: true,
      glassOpacity: 0,
      glassBgColor: 'rgba(255, 255, 255, 0)',
      glassBlurPx: 0,
      bubbleGlassOpacity: 0,
      bubbleBlurPx: 0,
      wallpaperOverlayOpacity: 0,
      inputBgOpacity: 0,
      navBgOpacity: 0,
      bubbleBorderColor: 'rgba(255, 255, 255, 0.56)',
      inputBorderColor: 'rgba(255, 255, 255, 0.56)',
      redPacketMode: 'transparent',
      redPacketGlassOpacity: 0,
      redPacketBlurPx: 0,
      redPacketTextColor: current.titleColor || '#1e293b',
    });
  };

  const handleReset = () => {
    setCurrent(defaultTheme);
    onUpdateTheme(defaultTheme);
  };

  const glassOpacity = current.glassOpacity ?? 0;
  const glassBlur = current.glassBlurPx ?? 0;
  const bubbleOpacity = current.bubbleGlassOpacity ?? 0;
  const bubbleBlur = current.bubbleBlurPx ?? 0;
  const inputBgOpacity = current.inputBgOpacity ?? 0;
  const navBgOpacity = current.navBgOpacity ?? 0;
  const charBubbleText = current.charBubbleTextColor || '#1e293b';
  const userBubbleText = current.bubbleTextColor || '#1e293b';
  const previewRadius = `${Math.min(30, Math.max(4, current.bubbleBorderRadius))}px`;
  const titleFontSize = current.titleFontSizePx ?? 15;
  const subtitleFontSize = current.subtitleFontSizePx ?? 11;
  const bubbleFontSize = current.bubbleFontSizePx ?? 13;
  const bubbleLineHeight = current.bubbleLineHeight ?? 1.48;
  const bubblePadX = current.bubblePaddingX ?? 14;
  const bubblePadY = current.bubblePaddingY ?? 7;
  const messageGap = current.messageGapPx ?? 14;

  return (
    <div className="flex flex-col h-full bg-transparent text-slate-800">
      {/* 顶栏 */}
      <div className="h-13 px-3 border-b border-white/45 flex items-center justify-between bg-white/55 backdrop-blur-md sticky top-0 z-10">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-0.5 px-2 py-1.5 -ml-1 rounded-xl text-slate-700 hover:text-sky-600 hover:bg-white/60 active:scale-95 transition-all cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5 stroke-[2.2]" />
            <span className="text-xs font-semibold">返回</span>
          </button>
          <div className="w-[1px] h-4 bg-slate-200 mx-0.5" />
          <Palette className="w-4 h-4 text-sky-600 shrink-0" />
          <h2 className="font-bold text-sm text-slate-800 truncate">外观与纯透明定制</h2>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handlePureTransparentPreset}
            className="px-2 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 text-[11px] font-semibold flex items-center gap-1 cursor-pointer border border-sky-200"
            title="一键切换零底色、零模糊纯透明"
          >
            <Droplets className="w-3 h-3" />
            <span>一键纯透明</span>
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-100 text-xs flex items-center gap-1 cursor-pointer"
            title="恢复默认样式"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* 实时效果预览框 */}
        <div className="p-3.5 rounded-3xl bg-white/75 border border-white/85 shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-sky-500" />
              纯透明气泡与输入框实时预览
            </span>
            <span className="text-[10px] text-slate-500 font-mono">
              底透 {Math.round(bubbleOpacity * 100)}% · 模糊 {bubbleBlur}px
            </span>
          </div>

          <div
            className="rounded-2xl border border-black/10 relative overflow-hidden"
            style={{
              padding: `${Math.min(12, current.appContentPaddingPx ?? 0)}px`,
            }}
          >
            <div
              className="absolute inset-0"
              style={{
                background:
                  current.backgroundMode === 'image' && current.backgroundImage
                    ? `url(${current.backgroundImage}) center/cover`
                    : current.backgroundColor,
                filter: (current.wallpaperBlurPx ?? 0) > 0 ? `blur(${current.wallpaperBlurPx}px)` : undefined,
              }}
            />
            {(current.wallpaperOverlayOpacity ?? 0) > 0 && (
              <div
                className="absolute inset-0"
                style={{ backgroundColor: `rgba(255, 255, 255, ${current.wallpaperOverlayOpacity})` }}
              />
            )}

            {/* 预览顶栏 */}
            <div
              className="relative z-10 px-3 py-2 border-b text-center font-bold flex items-center justify-center gap-1.5"
              style={{
                backgroundColor: `rgba(255, 255, 255, ${navBgOpacity})`,
                backdropFilter: glassBlur > 0 ? `blur(${glassBlur}px)` : undefined,
                borderColor: current.bubbleBorderColor || 'rgba(255,255,255,0.45)',
                color: current.titleColor,
                fontSize: `${titleFontSize}px`,
              }}
            >
              <span>Qiao</span>
              <span style={{ color: current.subtitleColor, fontSize: `${subtitleFontSize}px`, fontWeight: 400 }}>
                · 在线
              </span>
            </div>

            {/* 预览对话气泡 */}
            <div className="relative z-10 p-3 flex flex-col" style={{ gap: `${Math.min(20, messageGap)}px` }}>
              <div className="flex items-center gap-2 max-w-[88%]">
                <div className="w-7 h-7 rounded-md bg-blue-500 text-white flex items-center justify-center font-bold text-[10px] shrink-0">
                  顾
                </div>
                <div
                  className="relative"
                  style={{
                    padding: `${bubblePadY}px ${bubblePadX}px`,
                    fontSize: `${bubbleFontSize}px`,
                    lineHeight: bubbleLineHeight,
                    borderTopLeftRadius: previewRadius,
                    borderTopRightRadius: previewRadius,
                    borderBottomRightRadius: previewRadius,
                    borderBottomLeftRadius: previewRadius,
                    background: hexToRgba(current.charBubbleColor || '#ffffff', bubbleOpacity),
                    color: charBubbleText,
                    backdropFilter: bubbleBlur > 0 ? `blur(${bubbleBlur}px)` : undefined,
                    WebkitBackdropFilter: bubbleBlur > 0 ? `blur(${bubbleBlur}px)` : undefined,
                    border: `1px solid ${current.bubbleBorderColor || 'rgba(255,255,255,0.56)'}`,
                  }}
                >
                  山间清澈的小溪
                </div>
              </div>

              <div className="flex items-center gap-2 justify-end">
                <div
                  className="max-w-[85%]"
                  style={{
                    padding: `${bubblePadY}px ${bubblePadX}px`,
                    fontSize: `${bubbleFontSize}px`,
                    lineHeight: bubbleLineHeight,
                    borderTopLeftRadius: previewRadius,
                    borderTopRightRadius: previewRadius,
                    borderBottomRightRadius: previewRadius,
                    borderBottomLeftRadius: previewRadius,
                    background: hexToRgba(current.userBubbleColor, bubbleOpacity),
                    color: userBubbleText,
                    backdropFilter: bubbleBlur > 0 ? `blur(${bubbleBlur}px)` : undefined,
                    WebkitBackdropFilter: bubbleBlur > 0 ? `blur(${bubbleBlur}px)` : undefined,
                    border: `1px solid ${current.bubbleBorderColor || 'rgba(255,255,255,0.56)'}`,
                  }}
                >
                  完全通透的纯透明质感
                </div>
                <div className="w-7 h-7 rounded-md bg-sky-500 text-white flex items-center justify-center font-bold text-[10px] shrink-0">
                  我
                </div>
              </div>
            </div>

            {/* 预览底部输入框 */}
            <div className="relative z-10 px-3 pb-2.5 pt-1">
              <div
                className="h-8 rounded-full border px-3 flex items-center justify-between text-[11px]"
                style={{
                  backgroundColor: hexToRgba(current.inputBgColor || '#ffffff', inputBgOpacity),
                  borderColor: current.inputBorderColor || current.bubbleBorderColor || 'rgba(255,255,255,0.56)',
                  color: current.inputTextColor || current.titleColor,
                }}
              >
                <span style={{ color: current.placeholderColor }}>输入消息预览效果...</span>
                <span className="text-[10px] opacity-70" style={{ color: current.navTextColor || current.titleColor }}>发送</span>
              </div>
            </div>
          </div>
        </div>

        {/* 1. 纯透明度与虚化调节 (0% ~ 100%) */}
        <div className="p-4 rounded-3xl bg-white/75 border border-white/85 shadow-sm space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-semibold text-xs text-slate-800">
              <Droplets className="w-4 h-4 text-sky-600" />
              <span>纯透明与通透度调节（支持 0% 全透明）</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600">界面卡片填充不透明度:</span>
                <span className="font-mono font-bold text-sky-600">{Math.round(glassOpacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={0.95}
                step={0.02}
                value={glassOpacity}
                onChange={e => {
                  const val = Number(e.target.value);
                  applyUpdate({ glassOpacity: val, glassBgColor: `rgba(255, 255, 255, ${val})`, pureTransparent: val === 0 });
                }}
                className="w-full accent-sky-600 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600">界面背景模糊（0=无）:</span>
                <span className="font-mono font-bold text-sky-600">{glassBlur}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={32}
                step={1}
                value={glassBlur}
                onChange={e => applyUpdate({ glassBlurPx: Number(e.target.value) })}
                className="w-full accent-sky-600 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600">聊天气泡不透明度:</span>
                <span className="font-mono font-bold text-sky-600">{Math.round(bubbleOpacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1.0}
                step={0.02}
                value={bubbleOpacity}
                onChange={e => applyUpdate({ bubbleGlassOpacity: Number(e.target.value) })}
                className="w-full accent-sky-600 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600">气泡背景模糊（0=无）:</span>
                <span className="font-mono font-bold text-sky-600">{bubbleBlur}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={28}
                step={1}
                value={bubbleBlur}
                onChange={e => applyUpdate({ bubbleBlurPx: Number(e.target.value) })}
                className="w-full accent-sky-600 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600">输入框不透明度:</span>
                <span className="font-mono font-bold text-sky-600">{Math.round(inputBgOpacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={0.95}
                step={0.02}
                value={inputBgOpacity}
                onChange={e => applyUpdate({ inputBgOpacity: Number(e.target.value) })}
                className="w-full accent-sky-600 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600">导航栏不透明度:</span>
                <span className="font-mono font-bold text-sky-600">{Math.round(navBgOpacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={0.95}
                step={0.02}
                value={navBgOpacity}
                onChange={e => applyUpdate({ navBgOpacity: Number(e.target.value) })}
                className="w-full accent-sky-600 cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* 2. APP 尺寸、内边距与外观圆角定制 */}
        <div className="p-4 rounded-3xl bg-white/75 border border-white/85 shadow-sm space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-semibold text-xs text-slate-800">
              <Maximize2 className="w-4 h-4 text-indigo-600" />
              <span>APP 尺寸、内边距与外观圆角</span>
            </div>
            <span className="text-[10px] text-slate-500">外边距与边框自适应屏幕</span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600">APP 宽度 (桌面端):</span>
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
                <span className="text-slate-600">APP 高度比例:</span>
                <span className="font-mono font-bold text-indigo-600">{current.appHeightVh ?? 92}vh</span>
              </div>
              <input
                type="range"
                min={65}
                max={100}
                step={1}
                value={current.appHeightVh ?? 92}
                onChange={e => applyUpdate({ appHeightVh: Number(e.target.value) })}
                className="w-full accent-indigo-600 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600">内容内边距:</span>
                <span className="font-mono font-bold text-indigo-600">{current.appContentPaddingPx ?? 0}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={24}
                step={1}
                value={current.appContentPaddingPx ?? 0}
                onChange={e => applyUpdate({ appContentPaddingPx: Number(e.target.value) })}
                className="w-full accent-indigo-600 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600">机身圆角 (桌面端):</span>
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

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
            <span className="text-[11px] text-slate-600">手机外框颜色</span>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={toHexColor(current.appBorderColor, '#1e232e')}
                onChange={e => applyUpdate({ appBorderColor: e.target.value })}
                className="w-10 h-7 rounded-lg border border-slate-200 cursor-pointer p-0.5"
              />
              <span className="text-[11px] font-mono text-slate-500">{current.appBorderColor || '#1e232e'}</span>
            </div>
          </div>
        </div>

        {/* 3. 文字字号、行距与气泡排版调节 */}
        <div className="p-4 rounded-3xl bg-white/75 border border-white/85 shadow-sm space-y-3.5">
          <div className="flex items-center gap-1.5 font-semibold text-xs text-slate-800">
            <Type className="w-4 h-4 text-emerald-600" />
            <span>文字大小、气泡尺寸与间距</span>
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
                <span className="text-slate-600">气泡左右内距:</span>
                <span className="font-mono font-bold text-emerald-600">{bubblePadX}px</span>
              </div>
              <input
                type="range"
                min={6}
                max={26}
                step={1}
                value={bubblePadX}
                onChange={e => applyUpdate({ bubblePaddingX: Number(e.target.value) })}
                className="w-full accent-emerald-600 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600">气泡上下内距:</span>
                <span className="font-mono font-bold text-emerald-600">{bubblePadY}px</span>
              </div>
              <input
                type="range"
                min={3}
                max={16}
                step={1}
                value={bubblePadY}
                onChange={e => applyUpdate({ bubblePaddingY: Number(e.target.value) })}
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

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-600">气泡圆角大小:</span>
                <span className="font-mono font-bold text-emerald-600">{current.bubbleBorderRadius}px</span>
              </div>
              <input
                type="range"
                min={4}
                max={32}
                step={1}
                value={current.bubbleBorderRadius}
                onChange={e => applyUpdate({ bubbleBorderRadius: Number(e.target.value) })}
                className="w-full accent-emerald-600 cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* 4. 背景底色（纯色 / 渐变） */}
        <div className="p-4 rounded-3xl bg-white/75 border border-white/85 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Palette className="w-4 h-4 text-sky-500" />
              背景底色（纯色 / 渐变）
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
                className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                  current.bgColorMode !== 'solid' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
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
                className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                  current.bgColorMode === 'solid' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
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
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="text-[11px] text-slate-500 block mb-1">起始色</label>
                  <input
                    type="color"
                    value={toHexColor(current.gradientStart, '#cde7ff')}
                    onChange={e => updateGradientPart({ gradientStart: e.target.value })}
                    className="w-full h-9 rounded-xl border border-slate-200 cursor-pointer p-0.5"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-500 block mb-1">过渡色</label>
                  <input
                    type="color"
                    value={toHexColor(current.gradientMid, '#f6d5f7')}
                    onChange={e => updateGradientPart({ gradientMid: e.target.value })}
                    className="w-full h-9 rounded-xl border border-slate-200 cursor-pointer p-0.5"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-500 block mb-1">结束色</label>
                  <input
                    type="color"
                    value={toHexColor(current.gradientEnd, '#d2dbff')}
                    onChange={e => updateGradientPart({ gradientEnd: e.target.value })}
                    className="w-full h-9 rounded-xl border border-slate-200 cursor-pointer p-0.5"
                  />
                </div>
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
        </div>

        {/* 5. 全自由配色（文字、气泡、输入框、导航、描边） */}
        <div className="p-4 rounded-3xl bg-white/75 border border-white/85 shadow-sm space-y-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <Sliders className="w-4 h-4 text-sky-600" />
            <span>文字、气泡、输入框与描边色彩</span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-slate-500 block mb-1">我方气泡底色</label>
              <input
                type="color"
                value={toHexColor(current.userBubbleColor, '#6384f7')}
                onChange={e => applyUpdate({ userBubbleColor: e.target.value })}
                className="w-full h-8 rounded-xl border border-slate-200 cursor-pointer p-0.5"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500 block mb-1">我方文字色</label>
              <input
                type="color"
                value={toHexColor(current.bubbleTextColor, '#1e293b')}
                onChange={e => applyUpdate({ bubbleTextColor: e.target.value })}
                className="w-full h-8 rounded-xl border border-slate-200 cursor-pointer p-0.5"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500 block mb-1">对方气泡底色</label>
              <input
                type="color"
                value={toHexColor(current.charBubbleColor, '#ffffff')}
                onChange={e => applyUpdate({ charBubbleColor: e.target.value })}
                className="w-full h-8 rounded-xl border border-slate-200 cursor-pointer p-0.5"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500 block mb-1">对方文字色</label>
              <input
                type="color"
                value={toHexColor(current.charBubbleTextColor, '#1e293b')}
                onChange={e => applyUpdate({ charBubbleTextColor: e.target.value })}
                className="w-full h-8 rounded-xl border border-slate-200 cursor-pointer p-0.5"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-slate-100">
            <div>
              <label className="text-[11px] text-slate-500 block mb-1">气泡描边色</label>
              <input
                type="color"
                value={toHexColor(current.bubbleBorderColor, '#ffffff')}
                onChange={e => applyUpdate({ bubbleBorderColor: hexToRgba(e.target.value, 0.56) })}
                className="w-full h-8 rounded-xl border border-slate-200 cursor-pointer p-0.5"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500 block mb-1">标题文字色</label>
              <input
                type="color"
                value={toHexColor(current.titleColor, '#1e293b')}
                onChange={e => applyUpdate({ titleColor: e.target.value })}
                className="w-full h-8 rounded-xl border border-slate-200 cursor-pointer p-0.5"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500 block mb-1">时间/小字色</label>
              <input
                type="color"
                value={toHexColor(current.subtitleColor, '#475569')}
                onChange={e => applyUpdate({ subtitleColor: e.target.value })}
                className="w-full h-8 rounded-xl border border-slate-200 cursor-pointer p-0.5"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-slate-100">
            <div>
              <label className="text-[11px] text-slate-500 block mb-1">输入框底色</label>
              <input
                type="color"
                value={toHexColor(current.inputBgColor, '#ffffff')}
                onChange={e => applyUpdate({ inputBgColor: e.target.value })}
                className="w-full h-8 rounded-xl border border-slate-200 cursor-pointer p-0.5"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500 block mb-1">输入框文字色</label>
              <input
                type="color"
                value={toHexColor(current.inputTextColor, '#1e293b')}
                onChange={e => applyUpdate({ inputTextColor: e.target.value })}
                className="w-full h-8 rounded-xl border border-slate-200 cursor-pointer p-0.5"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500 block mb-1">输入框边框色</label>
              <input
                type="color"
                value={toHexColor(current.inputBorderColor, '#ffffff')}
                onChange={e => applyUpdate({ inputBorderColor: hexToRgba(e.target.value, 0.56) })}
                className="w-full h-8 rounded-xl border border-slate-200 cursor-pointer p-0.5"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-slate-100">
            <div>
              <label className="text-[11px] text-slate-500 block mb-1">占位提示字色</label>
              <input
                type="color"
                value={toHexColor(current.placeholderColor, '#64748b')}
                onChange={e => applyUpdate({ placeholderColor: hexToRgba(e.target.value, 0.72) })}
                className="w-full h-8 rounded-xl border border-slate-200 cursor-pointer p-0.5"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500 block mb-1">导航栏文字色</label>
              <input
                type="color"
                value={toHexColor(current.navTextColor, '#334155')}
                onChange={e => applyUpdate({ navTextColor: e.target.value })}
                className="w-full h-8 rounded-xl border border-slate-200 cursor-pointer p-0.5"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500 block mb-1">引用竖线色</label>
              <input
                type="color"
                value={toHexColor(current.quoteLineColor, '#94a3b8')}
                onChange={e => applyUpdate({ quoteLineColor: e.target.value })}
                className="w-full h-8 rounded-xl border border-slate-200 cursor-pointer p-0.5"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
            <div>
              <label className="text-[11px] text-slate-500 block mb-1">引用人名色</label>
              <input
                type="color"
                value={toHexColor(current.quoteSenderColor, '#1e293b')}
                onChange={e => applyUpdate({ quoteSenderColor: e.target.value })}
                className="w-full h-8 rounded-xl border border-slate-200 cursor-pointer p-0.5"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500 block mb-1">引用正文色</label>
              <input
                type="color"
                value={toHexColor(current.quoteTextColor, '#334155')}
                onChange={e => applyUpdate({ quoteTextColor: e.target.value })}
                className="w-full h-8 rounded-xl border border-slate-200 cursor-pointer p-0.5"
              />
            </div>
          </div>
        </div>

        {/* 5.5 红包外观定制（经典 / 纯透明 / 自定义配色） */}
        <div className="p-4 rounded-3xl bg-white/75 border border-white/85 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Palette className="w-4 h-4 text-rose-500" />
              红包外观模式与配色
            </span>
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
                            redPacketGlassOpacity: current.redPacketMode === 'transparent' ? current.redPacketGlassOpacity ?? 0 : 0,
                            redPacketTextColor: current.redPacketTextColor === '#ffffff' ? (current.titleColor || '#1e293b') : current.redPacketTextColor,
                          }
                        : opt.id === 'classic'
                        ? {
                            redPacketBgColor: '#fa9d3b',
                            redPacketAccentColor: '#f44b42',
                            redPacketTextColor: '#ffffff',
                            redPacketGlassOpacity: 1,
                          }
                        : {
                            redPacketGlassOpacity: (current.redPacketGlassOpacity ?? 0) < 0.2 ? 0.92 : current.redPacketGlassOpacity,
                          }),
                    })
                  }
                  className={`px-2 py-1 rounded-md font-medium cursor-pointer ${
                    (current.redPacketMode || 'classic') === opt.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="text-[11px] text-slate-500 block mb-1">红包底色</label>
              <input
                type="color"
                value={toHexColor(current.redPacketBgColor, '#fa9d3b')}
                onChange={e =>
                  applyUpdate({
                    redPacketBgColor: e.target.value,
                    redPacketMode: current.redPacketMode === 'transparent' ? 'transparent' : 'custom',
                  })
                }
                className="w-full h-8 rounded-xl border border-slate-200 cursor-pointer p-0.5"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500 block mb-1">封口/点缀色</label>
              <input
                type="color"
                value={toHexColor(current.redPacketAccentColor, '#f44b42')}
                onChange={e =>
                  applyUpdate({
                    redPacketAccentColor: e.target.value,
                    redPacketMode: current.redPacketMode === 'transparent' ? 'transparent' : 'custom',
                  })
                }
                className="w-full h-8 rounded-xl border border-slate-200 cursor-pointer p-0.5"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500 block mb-1">红包文字色</label>
              <input
                type="color"
                value={toHexColor(current.redPacketTextColor, current.redPacketMode === 'transparent' ? (current.titleColor || '#1e293b') : '#ffffff')}
                onChange={e =>
                  applyUpdate({
                    redPacketTextColor: e.target.value,
                    redPacketMode: current.redPacketMode === 'transparent' ? 'transparent' : 'custom',
                  })
                }
                className="w-full h-8 rounded-xl border border-slate-200 cursor-pointer p-0.5"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                <span>红包透明度:</span>
                <span className="font-mono font-bold text-rose-500">
                  {Math.round((current.redPacketGlassOpacity ?? (current.redPacketMode === 'transparent' ? 0 : 1)) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={current.redPacketGlassOpacity ?? (current.redPacketMode === 'transparent' ? 0 : 1)}
                onChange={e => applyUpdate({ redPacketGlassOpacity: Number(e.target.value) })}
                className="w-full accent-rose-500 cursor-pointer"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                <span>红包背景模糊:</span>
                <span className="font-mono font-bold text-rose-500">{current.redPacketBlurPx ?? 0}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={24}
                step={1}
                value={current.redPacketBlurPx ?? 0}
                onChange={e => applyUpdate({ redPacketBlurPx: Number(e.target.value) })}
                className="w-full accent-rose-500 cursor-pointer"
              />
            </div>
          </div>

          {/* 红包卡片样式即时预览 */}
          {(() => {
            const rpMode = current.redPacketMode || 'classic';
            const rpOpacity = rpMode === 'classic' ? 1 : (current.redPacketGlassOpacity ?? (rpMode === 'transparent' ? 0 : 0.92));
            const rpBlur = current.redPacketBlurPx ?? 0;
            const rpBg = rpMode === 'classic' ? '#fa9d3b' : (current.redPacketBgColor || '#fa9d3b');
            const rpAccent = rpMode === 'classic' ? '#f44b42' : (current.redPacketAccentColor || '#f44b42');
            const rpText = rpMode === 'classic' ? '#ffffff' : (current.redPacketTextColor || (rpMode === 'transparent' ? (current.titleColor || '#1e293b') : '#ffffff'));
            return (
              <div
                className="rounded-2xl p-2.5 relative overflow-hidden"
                style={{
                  background:
                    current.backgroundMode === 'image' && current.backgroundImage
                      ? `url(${current.backgroundImage}) center/cover`
                      : current.backgroundColor,
                }}
              >
                <div
                  className="w-[62%] max-w-[206px] mx-auto px-3 py-2 rounded-2xl border shadow-sm"
                  style={{
                    backgroundColor: hexToRgba(rpBg, rpOpacity),
                    color: rpText,
                    borderColor: current.bubbleBorderColor || 'rgba(255,255,255,0.45)',
                    ...(rpBlur > 0 ? { backdropFilter: `blur(${rpBlur}px)`, WebkitBackdropFilter: `blur(${rpBlur}px)` } : {}),
                  }}
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-sm shrink-0"
                      style={{
                        backgroundColor: rpMode === 'transparent' ? hexToRgba(rpAccent, Math.max(0.2, rpOpacity)) : rpAccent,
                      }}
                    >
                      🧧
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-xs truncate">恭喜发财，大吉大利</div>
                      <div className="text-[10px] opacity-80">点击拆开或拒收</div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>

        {/* 6. 上传自定义背景图片壁纸 */}
        <div className="p-4 rounded-3xl bg-white/75 border border-white/85 shadow-sm space-y-3">
          <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
            <ImageIcon className="w-4 h-4 text-slate-500" />
            上传自定义背景图片壁纸
          </label>

          <label className="w-full py-3 rounded-xl border-2 border-dashed border-slate-200 hover:border-sky-400 bg-slate-50 flex flex-col items-center justify-center cursor-pointer transition-colors group">
            <ImageIcon className="w-6 h-6 text-slate-400 group-hover:text-sky-500 transition-colors mb-1" />
            <span className="text-xs font-medium text-slate-600 group-hover:text-sky-600">
              {current.backgroundImage ? '点击更换新背景图片' : '从本地相册选择背景图片'}
            </span>
            <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
          </label>

          {current.backgroundImage && (
            <div className="space-y-3 pt-1">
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
                    <span>壁纸模糊:</span>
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
      </div>
    </div>
  );
};
