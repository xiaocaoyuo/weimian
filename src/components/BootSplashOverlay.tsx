import React from 'react';

interface Props {
  onComplete?: () => void;
}

export const BootSplashOverlay: React.FC<Props> = ({ onComplete }) => {
  const [fadingOut, setFadingOut] = React.useState(false);
  const [unmounted, setUnmounted] = React.useState(false);
  const doneRef = React.useRef(false);

  const [clockText] = React.useState(() => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  });

  const triggerExit = React.useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    setFadingOut(true);
    window.setTimeout(() => {
      setUnmounted(true);
      onComplete?.();
    }, 520);
  }, [onComplete]);

  React.useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const holdMs = prefersReduced ? 650 : 2400;
    const timer = window.setTimeout(triggerExit, holdMs);
    return () => window.clearTimeout(timer);
  }, [triggerExit]);

  if (unmounted) return null;

  return (
    <div
      onClick={triggerExit}
      role="status"
      aria-label="未眠开机动画"
      className={`fixed inset-0 z-[120] w-screen h-[100dvh] flex flex-col items-center justify-between select-none overflow-hidden transition-all duration-500 ease-out cursor-pointer px-6 sm:px-10 ${
        fadingOut ? 'opacity-0 scale-[1.02] pointer-events-none' : 'opacity-100 scale-100'
      }`}
      style={{
        paddingTop: 'max(28px, env(safe-area-inset-top, 28px))',
        paddingBottom: 'max(28px, env(safe-area-inset-bottom, 28px))',
        background:
          'radial-gradient(ellipse 78% 52% at 50% 42%, rgba(148, 197, 248, 0.13) 0%, rgba(30, 41, 59, 0.2) 48%, transparent 78%), linear-gradient(180deg, #050811 0%, #09101e 52%, #05070e 100%)',
      }}
    >
      {/* 全屏极简星轨几何背景线条（无手机边框，自适应任意屏幕） */}
      <svg
        viewBox="0 0 1000 1000"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full pointer-events-none"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="bootHorizonLine" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="rgba(186,230,253,0)" />
            <stop offset="30%" stopColor="rgba(186,230,253,0.16)" />
            <stop offset="50%" stopColor="rgba(224,242,254,0.28)" />
            <stop offset="70%" stopColor="rgba(186,230,253,0.16)" />
            <stop offset="100%" stopColor="rgba(186,230,253,0)" />
          </linearGradient>
          <linearGradient id="bootVerticalAxis" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(186,230,253,0)" />
            <stop offset="50%" stopColor="rgba(186,230,253,0.14)" />
            <stop offset="100%" stopColor="rgba(186,230,253,0)" />
          </linearGradient>
        </defs>

        {/* 贯穿全屏的细地平线与中轴 */}
        <line x1="60" y1="500" x2="940" y2="500" stroke="url(#bootHorizonLine)" strokeWidth="0.8" />
        <line x1="500" y1="80" x2="500" y2="920" stroke="url(#bootVerticalAxis)" strokeWidth="0.7" />

        {/* 宽幅天体轨道圆弧 */}
        <circle
          cx="500"
          cy="500"
          r="260"
          stroke="rgba(186, 230, 253, 0.08)"
          strokeWidth="0.75"
          strokeDasharray="6 10"
        />
        <circle
          cx="500"
          cy="500"
          r="380"
          stroke="rgba(199, 210, 254, 0.06)"
          strokeWidth="0.75"
        />
        {/* 细斜交星线 */}
        <path
          d="M 140 760 Q 500 320 860 240"
          stroke="rgba(186, 230, 253, 0.09)"
          strokeWidth="0.75"
        />
      </svg>

      {/* 四角极细建筑标尺线（开放式全屏构图，非边框） */}
      <div className="absolute inset-4 sm:inset-8 pointer-events-none animate-boot-corner">
        <div className="absolute top-0 left-0 w-5 h-[1px] bg-sky-200/25" />
        <div className="absolute top-0 left-0 w-[1px] h-5 bg-sky-200/25" />
        <div className="absolute top-0 right-0 w-5 h-[1px] bg-sky-200/25" />
        <div className="absolute top-0 right-0 w-[1px] h-5 bg-sky-200/25" />
        <div className="absolute bottom-0 left-0 w-5 h-[1px] bg-sky-200/25" />
        <div className="absolute bottom-0 left-0 w-[1px] h-5 bg-sky-200/25" />
        <div className="absolute bottom-0 right-0 w-5 h-[1px] bg-sky-200/25" />
        <div className="absolute bottom-0 right-0 w-[1px] h-5 bg-sky-200/25" />
      </div>

      {/* 顶部极简时间与夜序（无胶囊包裹） */}
      <header className="relative z-10 flex flex-col items-center pt-2 animate-weimian-clock">
        <div className="flex items-center gap-2.5 text-[11px] tracking-[0.26em] text-sky-100/60 tabular-nums">
          <span>{clockText}</span>
          <span aria-hidden="true" className="text-sky-200/35">·</span>
          <span
            style={{
              fontFamily: '"Cormorant Garamond", Georgia, serif',
              fontStyle: 'italic',
              letterSpacing: '0.14em',
            }}
          >
            Midnight Nocturne
          </span>
        </div>
        <div className="w-[1px] h-6 bg-gradient-to-b from-sky-200/30 to-transparent mt-3 animate-boot-line-y" />
      </header>

      {/* 中央主视觉焦点：细线条弦月 + 艺术英文花体 + 中文「未眠」 */}
      <main className="relative z-10 flex flex-col items-center justify-center text-center my-auto px-4 max-w-xl w-full">
        <div className="relative flex items-center justify-center mb-2">
          <div
            className="w-48 h-48 sm:w-56 sm:h-56 rounded-full absolute pointer-events-none blur-3xl animate-moon-halo"
            style={{
              background:
                'radial-gradient(circle, rgba(186, 230, 253, 0.22) 0%, rgba(165, 180, 252, 0.08) 56%, transparent 76%)',
            }}
          />

          <svg
            viewBox="0 0 180 120"
            className="w-40 h-28 sm:w-48 sm:h-32 relative z-10 overflow-visible"
            fill="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="weimianMoonStroke" x1="15%" y1="10%" x2="88%" y2="90%">
                <stop offset="0%" stopColor="#f8fafc" />
                <stop offset="55%" stopColor="#bae6fd" />
                <stop offset="100%" stopColor="#c7d2fe" />
              </linearGradient>
              <linearGradient id="weimianInnerHorizon" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="rgba(186,230,253,0)" />
                <stop offset="50%" stopColor="rgba(186,230,253,0.45)" />
                <stop offset="100%" stopColor="rgba(186,230,253,0)" />
              </linearGradient>
            </defs>

            {/* 交叉细线与星轨圆环 */}
            <line
              x1="6"
              y1="60"
              x2="174"
              y2="60"
              stroke="url(#weimianInnerHorizon)"
              strokeWidth="0.75"
              className="animate-boot-line-x"
            />
            <circle
              cx="90"
              cy="60"
              r="46"
              stroke="rgba(186, 230, 253, 0.22)"
              strokeWidth="0.85"
              strokeDasharray="380"
              className="animate-moon-orbit"
            />
            <circle
              cx="90"
              cy="60"
              r="58"
              stroke="rgba(255, 255, 255, 0.08)"
              strokeWidth="0.65"
            />

            {/* 弦月勾勒 */}
            <path
              d="M 98 34 A 26 26 0 1 0 116 72 A 20 20 0 1 1 98 34 Z"
              stroke="url(#weimianMoonStroke)"
              strokeWidth="1.65"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="rgba(224, 242, 254, 0.08)"
              className="animate-moon-draw"
            />

            {/* 细十字星芒 */}
            <path
              d="M 110 41 L 110 51 M 105 46 L 115 46"
              stroke="#fef3c7"
              strokeWidth="1.35"
              strokeLinecap="round"
              className="animate-moon-star"
            />
          </svg>
        </div>

        {/* 艺术英文美化字体 */}
        <p
          className="animate-weimian-script text-sky-100/90 leading-tight"
          style={{
            fontFamily: '"Great Vibes", "Cormorant Garamond", "Snell Roundhand", Georgia, serif',
            fontStyle: 'italic',
            fontSize: 'clamp(2.1rem, 6.5vw, 3.25rem)',
            textShadow: '0 0 24px rgba(186, 230, 253, 0.28)',
          }}
        >
          Still Awake
        </p>

        {/* 细腻扩展分割线 */}
        <div className="flex items-center justify-center gap-3 w-full max-w-[220px] my-3.5 animate-boot-line-x">
          <div className="flex-1 h-[1px] bg-gradient-to-r from-transparent to-sky-200/45" />
          <div className="w-1.5 h-1.5 rotate-45 border border-sky-200/60" />
          <div className="flex-1 h-[1px] bg-gradient-to-l from-transparent to-sky-200/45" />
        </div>

        {/* 中文「未眠」主标题 */}
        <h1
          className="font-semibold text-white tracking-[0.48em] pl-[0.48em] animate-weimian-title"
          style={{
            fontSize: 'clamp(1.95rem, 5.5vw, 2.65rem)',
            fontFamily: '"Songti SC", "Noto Serif SC", "STSong", "PingFang SC", serif',
            textShadow: '0 0 32px rgba(186, 230, 253, 0.34)',
          }}
        >
          未眠
        </h1>

        {/* 双语诗意副标 */}
        <div className="mt-3.5 flex flex-col items-center gap-1.5 animate-weimian-sub">
          <span
            className="text-sky-200/65 text-xs sm:text-sm tracking-[0.22em]"
            style={{
              fontFamily: '"Cormorant Garamond", Georgia, serif',
              fontStyle: 'italic',
            }}
          >
            Always here through the quiet hours
          </span>
          <p className="text-[11px] sm:text-xs tracking-[0.24em] text-slate-300/75">
            夜色再深 · 也有人等你消息
          </p>
        </div>
      </main>

      {/* 底部极简线条与进入提示 */}
      <footer className="relative z-10 flex flex-col items-center gap-2.5 pb-1 animate-weimian-sub">
        <div className="w-[1px] h-5 bg-gradient-to-t from-sky-200/30 to-transparent" />
        <span className="text-[11px] tracking-[0.26em] text-slate-300/60">
          轻触屏幕进入
        </span>
      </footer>
    </div>
  );
};
