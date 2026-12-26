import React from 'react';
import { ChevronLeft, Lock, Navigation2, PictureInPicture2, Power, Unlock } from 'lucide-react';
import { useBackHandler } from '../utils/backNav';
import {
  MotionCuesConfig,
  MotionCueTheme,
  getMotionCueColors,
  trySyncNativeMotionOverlay,
} from './MotionCuesOverlay';

interface Props {
  config: MotionCuesConfig;
  onChangeConfig: (next: MotionCuesConfig) => void;
  onClose: () => void;
  isActive?: boolean;
}

type MotionPermissionConstructor = typeof DeviceMotionEvent & {
  requestPermission?: () => Promise<'granted' | 'denied'>;
};

type OrientationPermissionConstructor = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<'granted' | 'denied'>;
};

type DocumentPiPWindow = Window & {
  documentPictureInPicture?: {
    requestWindow: (opts?: { width?: number; height?: number }) => Promise<Window>;
  };
};

const THEME_OPTIONS: Array<{ id: MotionCueTheme; label: string; dotClass: string }> = [
  { id: 'classic', label: '经典黑', dotClass: 'bg-slate-900 border-white' },
  { id: 'mist', label: '柔灰', dotClass: 'bg-slate-400 border-white' },
  { id: 'amber', label: '暖金', dotClass: 'bg-amber-500 border-amber-50' },
  { id: 'sky', label: '晴蓝', dotClass: 'bg-sky-500 border-sky-50' },
];

export const MotionCuesView: React.FC<Props> = ({
  config,
  onChangeConfig,
  onClose,
  isActive = true,
}) => {
  const [notice, setNotice] = React.useState<string | null>(null);
  const pipWindowRef = React.useRef<Window | null>(null);
  const pipRafRef = React.useRef<number>(0);

  useBackHandler(isActive, onClose, 94);

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice(prev => (prev === msg ? null : prev));
    }, 3200);
  };

  React.useEffect(() => {
    return () => {
      if (pipRafRef.current) window.cancelAnimationFrame(pipRafRef.current);
      if (pipWindowRef.current && !pipWindowRef.current.closed) {
        try {
          pipWindowRef.current.close();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const update = (partial: Partial<MotionCuesConfig>) => {
    if (config.locked && !('locked' in partial)) return;
    const next = { ...config, ...partial };
    onChangeConfig(next);
  };

  const handleToggleLock = () => {
    update({ locked: !config.locked });
  };

  const handleToggleEnabled = async () => {
    if (config.locked) return;
    const nextEnabled = !config.enabled;
    if (nextEnabled) {
      if (typeof DeviceMotionEvent !== 'undefined') {
        const motionCtor = DeviceMotionEvent as MotionPermissionConstructor;
        if (typeof motionCtor.requestPermission === 'function') {
          try {
            await motionCtor.requestPermission();
          } catch {
            // continue cleanly
          }
        }
      }
      if (typeof DeviceOrientationEvent !== 'undefined') {
        const orientCtor = DeviceOrientationEvent as OrientationPermissionConstructor;
        if (typeof orientCtor.requestPermission === 'function') {
          try {
            await orientCtor.requestPermission();
          } catch {
            // continue cleanly
          }
        }
      }
    }
    update({ enabled: nextEnabled, demoMode: false });
  };

  const handleTryCrossAppOverlay = async () => {
    if (config.locked) return;
    const nextCfg = config.enabled ? config : { ...config, enabled: true };
    if (!config.enabled) {
      onChangeConfig(nextCfg);
    }

    if (trySyncNativeMotionOverlay(nextCfg, true)) {
      return;
    }

    const pip = typeof window !== 'undefined' ? (window as DocumentPiPWindow).documentPictureInPicture : undefined;
    if (pip && typeof pip.requestWindow === 'function') {
      try {
        if (pipWindowRef.current && !pipWindowRef.current.closed) {
          pipWindowRef.current.focus();
          return;
        }
        const win = await pip.requestWindow({ width: 150, height: 220 });
        pipWindowRef.current = win;
        const doc = win.document;
        doc.body.style.margin = '0';
        doc.body.style.background = 'rgba(15, 23, 42, 0.88)';
        doc.body.style.overflow = 'hidden';
        doc.body.style.position = 'relative';
        doc.body.style.width = '100vw';
        doc.body.style.height = '100vh';

        const palette = getMotionCueColors(nextCfg.theme);
        const dots: HTMLDivElement[] = [];
        const pairs = Math.min(4, nextCfg.dotPairs);
        for (let i = 0; i < pairs; i += 1) {
          const topPct = 18 + (pairs > 1 ? (i * 64) / (pairs - 1) : 32);
          for (const side of ['left', 'right'] as const) {
            const dot = doc.createElement('div');
            dot.style.position = 'absolute';
            dot.style[side] = '12px';
            dot.style.top = `${topPct}%`;
            dot.style.width = `${nextCfg.dotSize}px`;
            dot.style.height = `${nextCfg.dotSize}px`;
            dot.style.borderRadius = '9999px';
            dot.style.backgroundColor = palette.fill;
            dot.style.border = `1.5px solid ${palette.border}`;
            dot.style.opacity = String(nextCfg.opacity);
            doc.body.appendChild(dot);
            dots.push(dot);
          }
        }

        let pipX = 0;
        let pipY = 0;
        let tX = 0;
        let tY = 0;
        const onPipMotion = (e: DeviceMotionEvent) => {
          const a = e.acceleration;
          if (!a || typeof a.x !== 'number' || typeof a.y !== 'number') return;
          tX = Math.max(-18, Math.min(18, -a.x * 8 * nextCfg.sensitivity));
          tY = Math.max(-24, Math.min(24, a.y * 8 * nextCfg.sensitivity));
        };
        window.addEventListener('devicemotion', onPipMotion, { passive: true });
        win.addEventListener('pagehide', () => window.removeEventListener('devicemotion', onPipMotion));

        const animatePip = () => {
          if (win.closed) return;
          tX *= 0.9;
          tY *= 0.9;
          pipX += (tX - pipX) * 0.24;
          pipY += (tY - pipY) * 0.24;
          for (const dot of dots) {
            dot.style.transform = `translate3d(${pipX.toFixed(1)}px, ${pipY.toFixed(1)}px, 0)`;
          }
          pipRafRef.current = window.requestAnimationFrame(animatePip);
        };
        pipRafRef.current = window.requestAnimationFrame(animatePip);
        return;
      } catch {
        // ignore
      }
    }

    showNotice('未接入原生悬浮窗');
  };

  return (
    <div
      className="flex flex-col h-full bg-white/20 backdrop-blur-3xl text-slate-900 relative"
      style={{ WebkitBackdropFilter: 'blur(64px)', backdropFilter: 'blur(64px)' }}
    >
      <header className="px-3 py-3 border-b border-white/30 flex items-center justify-between shrink-0 bg-white/10">
        <button
          type="button"
          onClick={onClose}
          className="min-w-[44px] min-h-[38px] -ml-1 px-2 flex items-center gap-1 text-slate-700 hover:opacity-80 cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
          <span className="text-sm font-medium">返回</span>
        </button>
        <div className="text-[15px] font-semibold flex items-center gap-1.5">
          <Navigation2 className="w-4 h-4 text-sky-600" />
          <span>防晕车</span>
        </div>
        <button
          type="button"
          onClick={handleToggleLock}
          className={`min-h-[34px] px-2.5 rounded-xl text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors shrink-0 ${
            config.locked
              ? 'bg-amber-500 text-white hover:bg-amber-600'
              : 'bg-white/45 text-slate-800 border border-white/55 hover:bg-white/65'
          }`}
          aria-label={config.locked ? '解锁' : '锁定'}
        >
          {config.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
          <span>{config.locked ? '已锁' : '锁定'}</span>
        </button>
      </header>

      {notice && (
        <div className="mx-4 mt-2.5 px-3 py-2 rounded-xl bg-slate-900 text-white text-xs text-center shadow-md">
          {notice}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        <div className={`rounded-3xl bg-white/35 backdrop-blur-md border border-white/45 p-4 flex items-center justify-between gap-3 transition-opacity ${config.locked ? 'opacity-60' : ''}`}>
          <div className="text-sm font-semibold text-slate-900">
            {config.enabled ? '已开启' : '已关闭'}
          </div>
          <button
            type="button"
            disabled={config.locked}
            onClick={() => void handleToggleEnabled()}
            className={`min-h-[40px] px-4 rounded-2xl text-xs font-medium flex items-center gap-1.5 transition-colors shrink-0 ${
              config.locked ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
            } ${
              config.enabled ? 'bg-sky-600 text-white hover:bg-sky-700' : 'bg-slate-900 text-white hover:bg-slate-800'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            <span>{config.enabled ? '关闭' : '开启'}</span>
          </button>
        </div>

        <button
          type="button"
          disabled={config.locked}
          onClick={() => void handleTryCrossAppOverlay()}
          className={`w-full rounded-2xl bg-white/35 backdrop-blur-md border border-white/45 px-4 py-3 flex items-center justify-center gap-2 text-xs font-semibold text-slate-900 transition-all ${
            config.locked ? 'opacity-55 cursor-not-allowed' : 'hover:bg-white/50 cursor-pointer'
          }`}
        >
          <PictureInPicture2 className="w-4 h-4 text-sky-600" />
          <span>跨应用置顶</span>
        </button>

        <div className={`rounded-3xl bg-white/35 backdrop-blur-md border border-white/45 p-4 space-y-4 transition-opacity ${config.locked ? 'opacity-55 pointer-events-none select-none' : ''}`}>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-800">
              <span>圆点大小</span>
              <span className="tabular-nums text-slate-600">{config.dotSize}px</span>
            </div>
            <input
              type="range"
              min={6}
              max={14}
              step={1}
              value={config.dotSize}
              onChange={e => update({ dotSize: Number(e.target.value) })}
              className="w-full accent-slate-900"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-800">
              <span>透明度</span>
              <span className="tabular-nums text-slate-600">{Math.round(config.opacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.3}
              max={1}
              step={0.05}
              value={config.opacity}
              onChange={e => update({ opacity: Number(e.target.value) })}
              className="w-full accent-slate-900"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-800">
              <span>灵敏度</span>
              <span className="tabular-nums text-slate-600">{config.sensitivity.toFixed(1)}x</span>
            </div>
            <input
              type="range"
              min={0.4}
              max={2.0}
              step={0.1}
              value={config.sensitivity}
              onChange={e => update({ sensitivity: Number(e.target.value) })}
              className="w-full accent-slate-900"
            />
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-800">圆点数量</div>
            <div className="grid grid-cols-3 gap-2">
              {([4, 6, 8] as const).map(n => (
                <button
                  key={n}
                  type="button"
                  onClick={() => update({ dotPairs: n })}
                  className={`py-2 rounded-xl text-xs font-medium cursor-pointer transition-colors ${
                    config.dotPairs === n
                      ? 'bg-slate-900 text-white'
                      : 'bg-white/45 text-slate-700 border border-white/50 hover:bg-white/65'
                  }`}
                >
                  {n} 对
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-800">颜色</div>
            <div className="grid grid-cols-4 gap-2">
              {THEME_OPTIONS.map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => update({ theme: opt.id })}
                  className={`py-2 px-1 rounded-xl text-[11px] font-medium flex flex-col items-center gap-1 cursor-pointer transition-colors ${
                    config.theme === opt.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-white/45 text-slate-700 border border-white/50 hover:bg-white/65'
                  }`}
                >
                  <span className={`w-3.5 h-3.5 rounded-full border ${opt.dotClass}`} />
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

        </div>
      </div>
    </div>
  );
};
