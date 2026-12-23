import React from 'react';
import { BootSplashConfig } from '../types';
import { sounds } from '../utils/audio';
import {
  defaultBootSplashConfig,
  hexToRgba,
  normalizeBootSplashConfig,
  readBootSplashFastCache,
  resolveBootSplashBgCss,
} from '../utils/storage';
import { useBackHandler } from '../utils/backNav';

interface Props {
  config?: BootSplashConfig;
  forceShow?: boolean;
  onComplete?: () => void;
}

export const BootSplashOverlay: React.FC<Props> = ({ config, forceShow = false, onComplete }) => {
  const cfg = React.useMemo<BootSplashConfig>(() => {
    if (forceShow) return normalizeBootSplashConfig(config);
    const normalized = normalizeBootSplashConfig(config);
    const fast = readBootSplashFastCache();
    if (fast && (fast.updatedAt || 0) > (normalized.updatedAt || 0)) {
      return fast;
    }
    return normalized;
  }, [config, forceShow]);

  const [fadingOut, setFadingOut] = React.useState(false);
  const [unmounted, setUnmounted] = React.useState(() => {
    if (forceShow) return false;
    return cfg.enabled === false;
  });
  const [logoLoadError, setLogoLoadError] = React.useState(false);
  const doneRef = React.useRef(false);

  React.useEffect(() => {
    if (!forceShow && cfg.enabled === false && !fadingOut) {
      setUnmounted(true);
    }
  }, [forceShow, cfg.enabled, fadingOut]);

  React.useEffect(() => {
    if (unmounted) {
      try {
        const pre = document.getElementById('wm-preboot-bg');
        if (pre) pre.remove();
        document.documentElement.style.background = '';
        document.documentElement.style.backgroundImage = '';
        document.documentElement.style.backgroundColor = '';
        document.documentElement.style.backgroundSize = '';
        document.documentElement.style.backgroundPosition = '';
        document.documentElement.style.backgroundRepeat = '';
        document.documentElement.style.backgroundAttachment = '';
        document.documentElement.removeAttribute('data-boot-disabled');
        if (document.body) {
          document.body.style.backgroundImage = '';
          document.body.style.backgroundColor = '';
        }
      } catch {
        // ignore
      }
    }
  }, [unmounted]);

  const [clockText] = React.useState(() => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  });

  const fadeInMs = Math.max(200, Math.min(3500, cfg.fadeInMs || 900));
  // 旧默认 520ms 配合 expo 曲线会在前 100ms 瞬间消失，改为柔和舒缓的渐隐时长与正弦缓动曲线
  const rawFadeOut = cfg.fadeOutMs || 960;
  const fadeOutMs = Math.max(400, Math.min(2600, rawFadeOut === 520 ? 960 : rawFadeOut));
  const holdMs = Math.max(400, Math.min(8000, cfg.holdMs || 2400));

  const unmountTimerRef = React.useRef<number | null>(null);

  const finalizeExit = React.useCallback(() => {
    if (unmountTimerRef.current) {
      window.clearTimeout(unmountTimerRef.current);
      unmountTimerRef.current = null;
    }
    setUnmounted(true);
    onComplete?.();
  }, [onComplete]);

  const triggerExit = React.useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    sounds.unlockAudio();
    window.requestAnimationFrame(() => {
      setFadingOut(true);
    });
    unmountTimerRef.current = window.setTimeout(() => {
      finalizeExit();
    }, fadeOutMs + 90);
  }, [fadeOutMs, finalizeExit]);

  React.useEffect(() => {
    return () => {
      if (unmountTimerRef.current) {
        window.clearTimeout(unmountTimerRef.current);
      }
    };
  }, []);

  React.useEffect(() => {
    if (unmounted || !cfg.autoDismiss) return;
    const totalWait = fadeInMs + holdMs;
    const timer = window.setTimeout(() => {
      triggerExit();
    }, totalWait);
    return () => window.clearTimeout(timer);
  }, [unmounted, cfg.autoDismiss, fadeInMs, holdMs, triggerExit]);

  const handleKeyDown = React.useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        triggerExit();
      }
    },
    [triggerExit]
  );

  useBackHandler(!unmounted, triggerExit, 120);

  if (unmounted) return null;

  const accent = cfg.accentColor || '#5b7cfa';
  const titleColor = cfg.titleColor || '#1e293b';
  const subtitleColor = cfg.subtitleColor || '#64748b';
  const bgCss = resolveBootSplashBgCss(cfg);
  const hasBgImage = cfg.backgroundMode === 'image' && Boolean(cfg.bgImageUrl);
  const logoSrc = cfg.customLogoUrl || '/app-logo.png';
  const logoSize = Math.max(72, Math.min(200, cfg.logoSizePx || 128));

  const cssVars = {
    '--boot-fade-in-ms': `${fadeInMs}ms`,
    '--boot-ease': cfg.easeCurve || 'cubic-bezier(0.16, 1, 0.3, 1)',
  } as React.CSSProperties;

  return (
    <div
      onClick={triggerExit}
      onKeyDown={handleKeyDown}
      onTransitionEnd={e => {
        if (fadingOut && e.target === e.currentTarget && e.propertyName === 'opacity') {
          finalizeExit();
        }
      }}
      role="button"
      tabIndex={0}
      aria-label={`${cfg.brandTitle || '未眠'}开机动画，点击进入`}
      className={`fixed inset-0 z-[120] w-screen h-[100dvh] flex flex-col items-center justify-between select-none overflow-hidden transition-opacity cursor-pointer px-6 sm:px-10 outline-none ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        ...cssVars,
        willChange: 'opacity',
        transitionProperty: 'opacity',
        transitionDuration: `${fadeOutMs}ms`,
        transitionTimingFunction: 'cubic-bezier(0.37, 0, 0.63, 1)',
        paddingTop: 'max(28px, env(safe-area-inset-top, 28px))',
        paddingBottom: 'max(28px, env(safe-area-inset-bottom, 28px))',
        background: hasBgImage ? `url(${cfg.bgImageUrl}) center/cover no-repeat` : bgCss,
      }}
    >
      {/* 自定义背景图片时的柔光/暗色遮罩 */}
      {hasBgImage && (cfg.bgOverlayOpacity ?? 0) > 0 && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{ backgroundColor: `rgba(10, 15, 28, ${cfg.bgOverlayOpacity})` }}
        />
      )}

      {/* 与波形月牙 Logo 呼应的细线背景轨 */}
      <svg
        viewBox="0 0 1000 1000"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full pointer-events-none"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="bootHorizonLine" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={hexToRgba(accent, 0)} />
            <stop offset="32%" stopColor={hexToRgba(accent, 0.16)} />
            <stop offset="50%" stopColor={hexToRgba(accent, 0.32)} />
            <stop offset="68%" stopColor={hexToRgba(accent, 0.16)} />
            <stop offset="100%" stopColor={hexToRgba(accent, 0)} />
          </linearGradient>
          <linearGradient id="bootVerticalAxis" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={hexToRgba(accent, 0)} />
            <stop offset="50%" stopColor={hexToRgba(accent, 0.14)} />
            <stop offset="100%" stopColor={hexToRgba(accent, 0)} />
          </linearGradient>
        </defs>

        <line x1="60" y1="500" x2="940" y2="500" stroke="url(#bootHorizonLine)" strokeWidth="0.9" />
        <line x1="500" y1="80" x2="500" y2="920" stroke="url(#bootVerticalAxis)" strokeWidth="0.7" />
        <circle
          cx="500"
          cy="500"
          r="250"
          stroke={hexToRgba(accent, 0.12)}
          strokeWidth="0.8"
          strokeDasharray="6 10"
        />
        <circle
          cx="500"
          cy="500"
          r="370"
          stroke={hexToRgba(accent, 0.08)}
          strokeWidth="0.75"
        />
      </svg>

      {/* 四角极细标尺线 */}
      <div className="absolute inset-4 sm:inset-8 pointer-events-none animate-boot-corner">
        <div className="absolute top-0 left-0 w-5 h-[1px]" style={{ backgroundColor: hexToRgba(accent, 0.35) }} />
        <div className="absolute top-0 left-0 w-[1px] h-5" style={{ backgroundColor: hexToRgba(accent, 0.35) }} />
        <div className="absolute top-0 right-0 w-5 h-[1px]" style={{ backgroundColor: hexToRgba(accent, 0.35) }} />
        <div className="absolute top-0 right-0 w-[1px] h-5" style={{ backgroundColor: hexToRgba(accent, 0.35) }} />
        <div className="absolute bottom-0 left-0 w-5 h-[1px]" style={{ backgroundColor: hexToRgba(accent, 0.35) }} />
        <div className="absolute bottom-0 left-0 w-[1px] h-5" style={{ backgroundColor: hexToRgba(accent, 0.35) }} />
        <div className="absolute bottom-0 right-0 w-5 h-[1px]" style={{ backgroundColor: hexToRgba(accent, 0.35) }} />
        <div className="absolute bottom-0 right-0 w-[1px] h-5" style={{ backgroundColor: hexToRgba(accent, 0.35) }} />
      </div>

      {/* 顶部极简时间 */}
      <header className="relative z-10 flex flex-col items-center pt-2 animate-weimian-clock">
        <div
          className="flex items-center gap-2.5 text-[11px] tracking-[0.26em] tabular-nums"
          style={{ color: subtitleColor }}
        >
          <span>{clockText}</span>
          <span aria-hidden="true" style={{ opacity: 0.45 }}>·</span>
          <span
            style={{
              fontFamily: '"Cormorant Garamond", Georgia, serif',
              fontStyle: 'italic',
              letterSpacing: '0.14em',
            }}
          >
            Midnight Pulse
          </span>
        </div>
        <div
          className="w-[1px] h-6 mt-3 animate-boot-line-y"
          style={{ background: `linear-gradient(to bottom, ${hexToRgba(accent, 0.45)}, transparent)` }}
        />
      </header>

      {/* 中央主视觉焦点（适配用户波形月牙 Logo 与字体定制） */}
      <main className="relative z-10 flex flex-col items-center justify-center text-center my-auto px-4 max-w-xl w-full">
        {cfg.showLogo && !logoLoadError && (
          <div className="relative flex items-center justify-center mb-5 animate-boot-logo-in">
            <div
              className="rounded-full absolute pointer-events-none blur-3xl animate-moon-halo"
              style={{
                width: `${logoSize * 1.55}px`,
                height: `${logoSize * 1.55}px`,
                background: `radial-gradient(circle, ${hexToRgba(accent, 0.28)} 0%, ${hexToRgba(accent, 0.08)} 56%, transparent 78%)`,
              }}
            />

            {cfg.logoStyle === 'card' ? (
              <div
                className="relative z-10 rounded-[28px] bg-white/15 backdrop-blur-md border border-white/30 p-2.5 flex items-center justify-center overflow-hidden"
                style={{
                  width: `${logoSize}px`,
                  height: `${logoSize}px`,
                  boxShadow: `0 18px 44px ${hexToRgba(accent, 0.22)}, inset 0 1px 0 rgba(255,255,255,0.45)`,
                }}
              >
                <img
                  src={logoSrc}
                  alt={cfg.brandTitle || '未眠 Logo'}
                  referrerPolicy="no-referrer"
                  onError={() => setLogoLoadError(true)}
                  className="w-full h-full object-contain"
                />
              </div>
            ) : cfg.logoStyle === 'soft_glow' ? (
              <div
                className="relative z-10 flex items-center justify-center"
                style={{
                  width: `${logoSize}px`,
                  height: `${logoSize}px`,
                }}
              >
                <img
                  src={logoSrc}
                  alt={cfg.brandTitle || '未眠 Logo'}
                  referrerPolicy="no-referrer"
                  onError={() => setLogoLoadError(true)}
                  className="w-full h-full object-contain"
                  style={{
                    filter: `drop-shadow(0 0 18px ${hexToRgba(accent, 0.45)})`,
                  }}
                />
              </div>
            ) : (
              <img
                src={logoSrc}
                alt={cfg.brandTitle || '未眠 Logo'}
                referrerPolicy="no-referrer"
                onError={() => setLogoLoadError(true)}
                className="relative z-10 object-contain"
                style={{
                  width: `${logoSize}px`,
                  height: `${logoSize}px`,
                  filter: `drop-shadow(0 8px 22px ${hexToRgba(accent, 0.24)})`,
                }}
              />
            )}
          </div>
        )}

        {(cfg.brandScript || '').trim() && (
          <p
            className="animate-weimian-script leading-tight"
            style={{
              color: accent,
              fontFamily: '"Great Vibes", "Cormorant Garamond", "Snell Roundhand", Georgia, serif',
              fontStyle: 'italic',
              fontSize: 'clamp(2.05rem, 6.2vw, 3.1rem)',
              textShadow: `0 0 24px ${hexToRgba(accent, 0.26)}`,
            }}
          >
            {cfg.brandScript}
          </p>
        )}

        <div className="flex items-center justify-center gap-3 w-full max-w-[220px] my-3 animate-boot-line-x">
          <div
            className="flex-1 h-[1px]"
            style={{ background: `linear-gradient(to right, transparent, ${hexToRgba(accent, 0.52)})` }}
          />
          <div className="w-1.5 h-1.5 rotate-45 border" style={{ borderColor: hexToRgba(accent, 0.7) }} />
          <div
            className="flex-1 h-[1px]"
            style={{ background: `linear-gradient(to left, transparent, ${hexToRgba(accent, 0.52)})` }}
          />
        </div>

        {(cfg.brandTitle || '').trim() && (
          <h1
            className="font-semibold tracking-[0.46em] pl-[0.46em] animate-weimian-title"
            style={{
              color: titleColor,
              fontSize: 'clamp(1.9rem, 5.2vw, 2.55rem)',
              fontFamily: '"Songti SC", "Noto Serif SC", "STSong", "PingFang SC", serif',
              textShadow: `0 0 28px ${hexToRgba(accent, 0.22)}`,
            }}
          >
            {cfg.brandTitle}
          </h1>
        )}

        {(cfg.brandSubtitle || '').trim() && (
          <p
            className="mt-3 text-[11px] sm:text-xs tracking-[0.22em] animate-weimian-sub"
            style={{ color: subtitleColor }}
          >
            {cfg.brandSubtitle}
          </p>
        )}
      </main>

      {/* 底部收尾与轻触提示 */}
      <footer className="relative z-10 flex flex-col items-center gap-2 pb-1 animate-weimian-sub">
        <span className="text-[10px] tracking-[0.2em] opacity-60" style={{ color: subtitleColor }}>
          {cfg.autoDismiss ? '轻触屏幕跳过' : '轻触任意处进入'}
        </span>
        <div
          className="w-[1px] h-5"
          style={{ background: `linear-gradient(to top, ${hexToRgba(accent, 0.42)}, transparent)` }}
        />
      </footer>
    </div>
  );
};
