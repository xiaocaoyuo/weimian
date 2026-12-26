import React from 'react';

export type MotionCueTheme = 'classic' | 'mist' | 'amber' | 'sky';

export interface MotionCuesConfig {
  enabled: boolean;
  dotSize: number; // px (6 - 14)
  dotPairs: number; // 4 | 6 | 8
  opacity: number; // 0.3 - 1
  sensitivity: number; // 0.4 - 2.0
  theme: MotionCueTheme;
  demoMode: boolean;
  locked: boolean;
}

export const MOTION_CUES_STORAGE_KEY = 'weimian_motion_cues_v1';

export const DEFAULT_MOTION_CUES_CONFIG: MotionCuesConfig = {
  enabled: false,
  dotSize: 9,
  dotPairs: 6,
  opacity: 0.78,
  sensitivity: 1.0,
  theme: 'classic',
  demoMode: false,
  locked: false,
};

export function loadMotionCuesConfig(): MotionCuesConfig {
  try {
    const raw = localStorage.getItem(MOTION_CUES_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_MOTION_CUES_CONFIG };
    const parsed = JSON.parse(raw) as Partial<MotionCuesConfig>;
    const dotSize =
      typeof parsed.dotSize === 'number' && Number.isFinite(parsed.dotSize)
        ? Math.min(14, Math.max(6, Math.round(parsed.dotSize)))
        : DEFAULT_MOTION_CUES_CONFIG.dotSize;
    const dotPairs = parsed.dotPairs === 4 || parsed.dotPairs === 6 || parsed.dotPairs === 8 ? parsed.dotPairs : 6;
    const opacity =
      typeof parsed.opacity === 'number' && Number.isFinite(parsed.opacity)
        ? Math.min(1, Math.max(0.3, parsed.opacity))
        : DEFAULT_MOTION_CUES_CONFIG.opacity;
    const sensitivity =
      typeof parsed.sensitivity === 'number' && Number.isFinite(parsed.sensitivity)
        ? Math.min(2.0, Math.max(0.4, parsed.sensitivity))
        : DEFAULT_MOTION_CUES_CONFIG.sensitivity;
    const theme: MotionCueTheme =
      parsed.theme === 'classic' || parsed.theme === 'mist' || parsed.theme === 'amber' || parsed.theme === 'sky'
        ? parsed.theme
        : 'classic';
    return {
      enabled: Boolean(parsed.enabled),
      dotSize,
      dotPairs,
      opacity,
      sensitivity,
      theme,
      demoMode: Boolean(parsed.demoMode),
      locked: Boolean(parsed.locked),
    };
  } catch {
    return { ...DEFAULT_MOTION_CUES_CONFIG };
  }
}

export function saveMotionCuesConfig(cfg: MotionCuesConfig): void {
  try {
    localStorage.setItem(MOTION_CUES_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage error
  }
}

type MotionShellBridgeWindow = Window & {
  AndroidBridge?: {
    startMotionCuesOverlay?: (cfgJson: string) => void;
    stopMotionCuesOverlay?: () => void;
  };
  WeimianNativeFiles?: {
    setMotionCuesOverlay?: (enabled: boolean, cfgJson: string) => void;
    updateMotionCuesOverlay?: (cfgJson: string) => void;
    isMotionCuesOverlaySupported?: () => boolean;
    hasMotionCuesOverlayPermission?: () => boolean;
    isMotionCuesOverlayRunning?: () => boolean;
  };
  __weimianNativeMotionOverlayChanged?: (active: boolean) => void;
  documentPictureInPicture?: {
    requestWindow: (opts?: { width?: number; height?: number }) => Promise<Window>;
  };
};

export function isNativeMotionOverlayActive(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as MotionShellBridgeWindow;
  try {
    if (typeof w.WeimianNativeFiles?.isMotionCuesOverlayRunning === 'function') {
      return Boolean(w.WeimianNativeFiles.isMotionCuesOverlayRunning());
    }
  } catch {
    // ignore
  }
  return false;
}

export function trySyncNativeMotionOverlay(cfg: MotionCuesConfig, requestPerm = false): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as MotionShellBridgeWindow;
  const payload = JSON.stringify(cfg);
  try {
    const nf = w.WeimianNativeFiles;
    if (nf && (typeof nf.setMotionCuesOverlay === 'function' || typeof nf.updateMotionCuesOverlay === 'function')) {
      if (!cfg.enabled) {
        if (typeof nf.setMotionCuesOverlay === 'function' && (requestPerm || isNativeMotionOverlayActive())) {
          nf.setMotionCuesOverlay(false, payload);
        }
        return true;
      }
      if (!requestPerm) {
        const hasPerm =
          typeof nf.hasMotionCuesOverlayPermission === 'function'
            ? Boolean(nf.hasMotionCuesOverlayPermission())
            : true;
        if (!hasPerm) return false;
        if (typeof nf.updateMotionCuesOverlay === 'function') {
          nf.updateMotionCuesOverlay(payload);
          return true;
        }
      }
      if (typeof nf.setMotionCuesOverlay === 'function') {
        nf.setMotionCuesOverlay(true, payload);
        return true;
      }
    }
    if (cfg.enabled && typeof w.AndroidBridge?.startMotionCuesOverlay === 'function') {
      w.AndroidBridge.startMotionCuesOverlay(payload);
      return true;
    }
    if (!cfg.enabled && typeof w.AndroidBridge?.stopMotionCuesOverlay === 'function') {
      w.AndroidBridge.stopMotionCuesOverlay();
      return true;
    }
  } catch {
    // ignore native bridge error
  }
  return false;
}

export function getMotionCueColors(theme: MotionCueTheme): { fill: string; border: string; glow: string } {
  switch (theme) {
    case 'mist':
      return {
        fill: 'rgba(148, 163, 184, 0.92)',
        border: 'rgba(255, 255, 255, 0.9)',
        glow: 'rgba(15, 23, 42, 0.18)',
      };
    case 'amber':
      return {
        fill: 'rgba(245, 158, 11, 0.92)',
        border: 'rgba(255, 251, 235, 0.95)',
        glow: 'rgba(180, 83, 9, 0.25)',
      };
    case 'sky':
      return {
        fill: 'rgba(14, 165, 233, 0.92)',
        border: 'rgba(240, 249, 255, 0.95)',
        glow: 'rgba(3, 105, 161, 0.24)',
      };
    case 'classic':
    default:
      return {
        fill: 'rgba(17, 24, 39, 0.9)',
        border: 'rgba(255, 255, 255, 0.95)',
        glow: 'rgba(0, 0, 0, 0.22)',
      };
  }
}

interface Props {
  config: MotionCuesConfig;
}

/**
 * 全局防晕车视觉提示圆点浮层（模拟车辆加减速与转弯方向，不阻挡任何点击交互）
 */
export const MotionCuesOverlay: React.FC<Props> = ({ config }) => {
  const dotRefs = React.useRef<Array<HTMLDivElement | null>>([]);
  const cfgRef = React.useRef(config);
  cfgRef.current = config;
  const [nativeActive, setNativeActive] = React.useState<boolean>(() => isNativeMotionOverlayActive());

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const w = window as MotionShellBridgeWindow;
    const prev = w.__weimianNativeMotionOverlayChanged;
    w.__weimianNativeMotionOverlayChanged = (active: boolean) => {
      setNativeActive(Boolean(active));
      if (typeof prev === 'function') prev(active);
    };
    setNativeActive(isNativeMotionOverlayActive());
    return () => {
      w.__weimianNativeMotionOverlayChanged = prev;
    };
  }, []);

  React.useEffect(() => {
    if (!config.enabled || nativeActive) return;

    let rafId = 0;
    let motionX = 0;
    let motionY = 0;
    let orientX = 0;
    let orientY = 0;
    let curX = 0;
    let curY = 0;

    let gravX = 0;
    let gravY = 0;
    let gravInit = false;

    let baseBeta = 0;
    let baseGamma = 0;
    let orientInit = false;
    let lastOrientAt = 0;
    let lastMotionAt = 0;

    const onMotion = (e: DeviceMotionEvent) => {
      const cfg = cfgRef.current;
      const lin = e.acceleration;
      const inc = e.accelerationIncludingGravity;
      let ax = 0;
      let ay = 0;
      const hasLin =
        lin &&
        typeof lin.x === 'number' &&
        typeof lin.y === 'number' &&
        Number.isFinite(lin.x) &&
        Number.isFinite(lin.y) &&
        (Math.abs(lin.x) > 0.01 || Math.abs(lin.y) > 0.01);

      if (hasLin && lin) {
        ax = lin.x as number;
        ay = lin.y as number;
      } else if (
        inc &&
        typeof inc.x === 'number' &&
        typeof inc.y === 'number' &&
        Number.isFinite(inc.x) &&
        Number.isFinite(inc.y)
      ) {
        if (!gravInit) {
          gravX = inc.x;
          gravY = inc.y;
          gravInit = true;
        }
        // 高通滤波剥离静态重力，仅提取手机摆动/加减速
        gravX = gravX * 0.88 + inc.x * 0.12;
        gravY = gravY * 0.88 + inc.y * 0.12;
        ax = inc.x - gravX;
        ay = inc.y - gravY;
      } else {
        return;
      }

      lastMotionAt = performance.now();
      // 过滤极微小传感器底噪，避免静置时抖动
      const cleanAx = Math.abs(ax) < 0.06 ? 0 : ax;
      const cleanAy = Math.abs(ay) < 0.06 ? 0 : ay;
      const gain = cfg.sensitivity * 18;
      // 反向响应手机摆动/加速度，贴合惯性视觉
      motionX = Math.max(-34, Math.min(34, -cleanAx * gain));
      motionY = Math.max(-52, Math.min(52, cleanAy * gain));
    };

    const onOrientation = (e: DeviceOrientationEvent) => {
      if (typeof e.beta !== 'number' || typeof e.gamma !== 'number') return;
      if (!Number.isFinite(e.beta) || !Number.isFinite(e.gamma)) return;
      const cfg = cfgRef.current;

      if (!orientInit) {
        baseBeta = e.beta;
        baseGamma = e.gamma;
        orientInit = true;
      }

      // 慢速自适应基准角度，手持角度改变后自然归中，摆动时产生即时位移
      const dGamma = e.gamma - baseGamma;
      const dBeta = e.beta - baseBeta;
      baseGamma += dGamma * 0.06;
      baseBeta += dBeta * 0.06;

      lastOrientAt = performance.now();
      const deadGamma = Math.abs(dGamma) < 0.35 ? 0 : dGamma;
      const deadBeta = Math.abs(dBeta) < 0.35 ? 0 : dBeta;
      const tiltGain = cfg.sensitivity * 2.4;
      orientX = Math.max(-34, Math.min(34, -deadGamma * tiltGain));
      orientY = Math.max(-52, Math.min(52, deadBeta * tiltGain));
    };

    const tick = (now: number) => {
      const cfg = cfgRef.current;

      // 无新事件时自然阻尼归零，静置时不自行摆动
      const motionFresh = now - lastMotionAt < 500;
      const orientFresh = now - lastOrientAt < 500;

      if (!motionFresh) {
        motionX *= 0.86;
        motionY *= 0.86;
      } else {
        motionX *= 0.92;
        motionY *= 0.92;
      }

      if (!orientFresh) {
        orientX *= 0.86;
        orientY *= 0.86;
      } else {
        orientX *= 0.92;
        orientY *= 0.92;
      }

      const targetX = Math.max(-36, Math.min(36, motionX + orientX * 0.85));
      const targetY = Math.max(-54, Math.min(54, motionY + orientY * 0.85));

      curX += (targetX - curX) * 0.24;
      curY += (targetY - curY) * 0.24;
      if (Math.abs(curX) < 0.05) curX = 0;
      if (Math.abs(curY) < 0.05) curY = 0;

      const count = cfg.dotPairs * 2;
      for (let i = 0; i < count; i += 1) {
        const el = dotRefs.current[i];
        if (!el) continue;
        const row = Math.floor(i / 2);
        const phaseScale = 0.88 + (row % 3) * 0.12;
        const dx = curX * phaseScale;
        const dy = curY * phaseScale;
        el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener('devicemotion', onMotion, { passive: true });
    window.addEventListener('deviceorientation', onOrientation, { passive: true });
    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.removeEventListener('devicemotion', onMotion);
      window.removeEventListener('deviceorientation', onOrientation);
      window.cancelAnimationFrame(rafId);
    };
  }, [config.enabled, nativeActive]);

  if (!config.enabled || nativeActive) return null;

  const palette = getMotionCueColors(config.theme);
  const rows = Array.from({ length: config.dotPairs }, (_, i) => i);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-[9990] overflow-hidden"
      style={{ opacity: config.opacity }}
    >
      {rows.map(row => {
        const topPct = 14 + (rows.length > 1 ? (row * 72) / (rows.length - 1) : 36);
        const leftIdx = row * 2;
        const rightIdx = row * 2 + 1;
        const dotStyle: React.CSSProperties = {
          width: `${config.dotSize}px`,
          height: `${config.dotSize}px`,
          backgroundColor: palette.fill,
          border: `1.5px solid ${palette.border}`,
          boxShadow: `0 1px 6px ${palette.glow}`,
          borderRadius: '9999px',
          willChange: 'transform',
        };
        return (
          <React.Fragment key={row}>
            <div
              ref={el => {
                dotRefs.current[leftIdx] = el;
              }}
              className="absolute left-2.5"
              style={{ ...dotStyle, top: `${topPct}%`, marginTop: `${-config.dotSize / 2}px` }}
            />
            <div
              ref={el => {
                dotRefs.current[rightIdx] = el;
              }}
              className="absolute right-2.5"
              style={{ ...dotStyle, top: `${topPct}%`, marginTop: `${-config.dotSize / 2}px` }}
            />
          </React.Fragment>
        );
      })}
    </div>
  );
};
