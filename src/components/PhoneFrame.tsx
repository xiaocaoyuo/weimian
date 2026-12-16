import React from 'react';
import { ThemeColors, WorkbenchItem } from '../types';
import { Volume2, VolumeX, Smartphone, Maximize2, Minimize2, ChevronDown, ChevronUp, X } from 'lucide-react';
import { sounds } from '../utils/audio';
import { EdgeSwipeBack } from './EdgeSwipeBack';
import { sanitizeWorkbenchCss, wrapWorkbenchWidgetHtml } from '../utils/workbench';
import { resolveThemeBars } from '../utils/themeStyle';

interface Props {
  children: React.ReactNode;
  theme: ThemeColors;
  isBezelMode: boolean;
  onToggleBezel: () => void;
  onSwipeBack?: () => void;
  canSwipeBack?: boolean;
  appliedWorkbenchCss?: string;
  topOverlayNode?: React.ReactNode;
  callOverlayNode?: React.ReactNode;
  pinnedWidget?: WorkbenchItem;
  onUnpinWidget?: () => void;
}

export const PhoneFrame: React.FC<Props> = ({
  children,
  theme,
  isBezelMode,
  onToggleBezel,
  onSwipeBack,
  canSwipeBack = false,
  appliedWorkbenchCss,
  topOverlayNode,
  callOverlayNode,
  pinnedWidget,
  onUnpinWidget,
}) => {
  const [isMuted, setIsMuted] = React.useState(sounds.getMuted());
  const [widgetCollapsed, setWidgetCollapsed] = React.useState(false);
  const [widgetExpanded, setWidgetExpanded] = React.useState(false);
  const [isDesktop, setIsDesktop] = React.useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true
  );

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    sounds.setMuted(nextMuted);
    setIsMuted(nextMuted);
  };

  const bars = resolveThemeBars(theme);
  const wallpaperBlur = theme.wallpaperBlurPx ?? 0;
  const wallpaperOverlay = theme.wallpaperOverlayOpacity ?? 0;
  const appWidthPx = theme.appWidthPx ?? 420;
  const appHeightVh = theme.appHeightVh ?? 92;
  const appContentPaddingPx = theme.appContentPaddingPx ?? 5;
  const appRadiusPx = theme.appRadiusPx ?? 40;
  const appBorderColor = theme.appBorderColor || '#1e232e';
  const adaptiveBezelWidth = isDesktop && isBezelMode ? 6 : 0;

  return (
    <div
      className="min-h-screen w-full flex flex-col items-center justify-center relative select-none overflow-hidden font-sans"
      style={{
        padding: isDesktop ? 'clamp(10px, 2.2vh, 22px)' : '0px',
        background:
          'radial-gradient(circle at 20% 20%, rgba(186, 218, 255, 0.24), transparent 45%), radial-gradient(circle at 80% 80%, rgba(244, 194, 240, 0.2), transparent 45%), #0f172a',
      }}
    >
      {/* 桌面端外围快捷浮动工具条 */}
      <aside
        aria-label="快捷工具栏"
        className="hidden md:flex items-center gap-3 mb-3 z-40 px-4 py-1.5 rounded-full text-xs border shadow-lg transition-all"
        style={{
          ...bars.toolbarStyle,
          color: bars.toolbarOpacity > 0.45 ? bars.actionBarTextColor : '#f1f5f9',
          borderColor: bars.actionBarBorderColor || 'rgba(255,255,255,0.25)',
        }}
      >
        <div className="flex items-center gap-1.5 font-medium">
          <Smartphone className="w-4 h-4 text-sky-400" />
          <span>未眠</span>
        </div>
        <div className="w-[1px] h-3 bg-white/20" />
        <button
          type="button"
          onClick={onToggleBezel}
          className="flex items-center gap-1 hover:text-sky-200 transition-colors cursor-pointer"
          title="切换机身外壳模式"
        >
          {isBezelMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          <span>{isBezelMode ? '无边框满屏' : '拟真手机外壳'}</span>
        </button>
        <div className="w-[1px] h-3 bg-white/20" />
        <button
          type="button"
          onClick={handleToggleMute}
          className="flex items-center gap-1 hover:text-sky-200 transition-colors cursor-pointer"
          title="音效开关"
        >
          {isMuted ? <VolumeX className="w-3.5 h-3.5 text-rose-300" /> : <Volume2 className="w-3.5 h-3.5 text-sky-300" />}
          <span>{isMuted ? '已静音' : '音效开'}</span>
        </button>
      </aside>

      {/* 自适应手机外壳容器 */}
      <div
        className="w-full flex flex-col relative overflow-hidden"
        style={{
          maxWidth: isDesktop
            ? `min(96vw, ${isBezelMode ? appWidthPx : Math.max(448, appWidthPx)}px)`
            : '100%',
          height: isDesktop
            ? isBezelMode
              ? `min(calc(100dvh - 84px), ${appHeightVh}vh)`
              : `min(calc(100dvh - 48px), ${Math.min(98, appHeightVh + 3)}vh)`
            : '100dvh',
          borderRadius: isDesktop ? `${appRadiusPx}px` : '0px',
          borderWidth: `${adaptiveBezelWidth}px`,
          borderStyle: adaptiveBezelWidth > 0 ? 'solid' : 'none',
          borderColor: appBorderColor,
          boxShadow: isDesktop
            ? isBezelMode
              ? '0 25px 80px rgba(15,23,42,0.65), 0 0 0 1px rgba(255,255,255,0.28)'
              : '0 20px 60px rgba(15,23,42,0.5), 0 0 0 1px rgba(255,255,255,0.22)'
            : 'none',
        }}
      >
        {/* 内部屏幕内容与底层壁纸共处同一堆叠容器，确保 Android WebView 的 backdrop-filter 稳定采样底层壁纸 */}
        {appliedWorkbenchCss ? (
          <style>{sanitizeWorkbenchCss(appliedWorkbenchCss)}</style>
        ) : null}
        <div
          className="flex-1 min-h-0 flex flex-col relative overflow-hidden wechat-app-shell"
          style={{
            ['--app-title-color' as string]: theme.titleColor,
            ['--app-subtitle-color' as string]: theme.subtitleColor,
            ['--app-user-bubble' as string]: theme.userBubbleColor,
            ['--app-char-bubble' as string]: theme.charBubbleColor,
            ['--app-placeholder-color' as string]: theme.placeholderColor || 'rgba(100, 116, 139, 0.72)',
            ['--app-nav-text-color' as string]: theme.navTextColor || theme.titleColor || '#334155',
          }}
        >
          {/* 底层壁纸 / 渐变 / 纯色渲染层 (独立层 z-0) */}
          <div
            data-ui-component="backgroundLayer"
            className="absolute inset-0 z-0 pointer-events-none"
            style={{
              background:
                theme.backgroundMode === 'image' && theme.backgroundImage
                  ? `url(${theme.backgroundImage}) center/cover no-repeat`
                  : theme.backgroundColor,
              filter: wallpaperBlur > 0 ? `blur(${wallpaperBlur}px)` : undefined,
              transform: wallpaperBlur > 0 ? 'scale(1.06)' : undefined,
            }}
          />

          {/* 壁纸遮罩调节层（仅在显式调节 > 0 时渲染，0% 时绝对通透） */}
          {wallpaperOverlay > 0 && (
            <div
              className="absolute inset-0 z-0 pointer-events-none"
              style={{ backgroundColor: `rgba(255, 255, 255, ${wallpaperOverlay})` }}
            />
          )}

          <div
            className="relative z-10 flex-1 min-h-0 flex flex-col"
            style={{
              padding: appContentPaddingPx > 0 ? `${appContentPaddingPx}px` : undefined,
            }}
          >
            {topOverlayNode}

            {pinnedWidget && (
              <div
                className="mx-2.5 mt-1.5 rounded-2xl border overflow-hidden shrink-0 z-20 shadow-xs"
                style={bars.glassCardStyle}
              >
                <div className="px-3 py-1 flex items-center justify-between text-[11px]" style={bars.subBarStyle}>
                  <span className="font-medium truncate" style={{ color: bars.navTextColor }}>{pinnedWidget.title}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    {!widgetCollapsed && (
                      <button
                        type="button"
                        onClick={() => setWidgetExpanded(!widgetExpanded)}
                        className="p-1 rounded-md hover:bg-slate-900/5 text-slate-500 cursor-pointer"
                        title={widgetExpanded ? '缩小视图' : '放大视图'}
                      >
                        {widgetExpanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setWidgetCollapsed(!widgetCollapsed)}
                      className="p-1 rounded-md hover:bg-slate-900/5 text-slate-500 cursor-pointer"
                      title={widgetCollapsed ? '展开组件' : '收起组件'}
                    >
                      {widgetCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                    </button>
                    {onUnpinWidget && (
                      <button
                        type="button"
                        onClick={onUnpinWidget}
                        className="p-1 rounded-md hover:bg-rose-500/10 text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="取消固定"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                {!widgetCollapsed && (
                  <iframe
                    title={pinnedWidget.title}
                    sandbox="allow-scripts allow-forms allow-modals"
                    srcDoc={wrapWorkbenchWidgetHtml(pinnedWidget)}
                    className={`w-full border-0 bg-transparent block ${widgetExpanded ? 'h-[320px]' : 'h-[196px]'}`}
                  />
                )}
              </div>
            )}

            <EdgeSwipeBack
              enabled={Boolean(canSwipeBack && onSwipeBack)}
              onBack={() => onSwipeBack?.()}
            >
              {children}
            </EdgeSwipeBack>

            {callOverlayNode}
          </div>
        </div>
      </div>
    </div>
  );
};
