import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface Props {
  enabled: boolean;
  onBack: () => void;
  children: React.ReactNode;
  className?: string;
}

/**
 * 仿安卓全面屏“侧边栏返回”手势包裹容器：
 * 支持从屏幕左边缘向右滑、也支持从右边缘向左滑返回上一级，
 * 滑动时在对应侧边实时浮现弧形黑底半圆气泡与返回箭头。
 */
export const EdgeSwipeBack: React.FC<Props> = ({
  enabled,
  onBack,
  children,
  className = '',
}) => {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const swipeStateRef = React.useRef<{
    active: boolean;
    side: 'left' | 'right';
    startX: number;
    startY: number;
    currentY: number;
    decided: boolean;
    ready: boolean;
  } | null>(null);

  const [indicator, setIndicator] = React.useState<{
    side: 'left' | 'right';
    progress: number; // 0 ~ 1
    y: number;
    ready: boolean;
  } | null>(null);

  const resetSwipe = React.useCallback(() => {
    swipeStateRef.current = null;
    setIndicator(null);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!enabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;

    const edgeThreshold = 34;
    let side: 'left' | 'right' | null = null;
    if (localX <= edgeThreshold) side = 'left';
    else if (rect.width - localX <= edgeThreshold) side = 'right';

    if (!side) return;

    swipeStateRef.current = {
      active: true,
      side,
      startX: e.clientX,
      startY: e.clientY,
      currentY: localY,
      decided: false,
      ready: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = swipeStateRef.current;
    if (!enabled || !st || !st.active) return;

    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    const inwardDx = st.side === 'left' ? dx : -dx;

    if (!st.decided) {
      if (Math.abs(dy) > 16 && Math.abs(dy) > Math.abs(inwardDx)) {
        resetSwipe();
        return;
      }
      if (inwardDx > 8 && inwardDx > Math.abs(dy) * 1.15) {
        st.decided = true;
      } else {
        return;
      }
    }

    if (inwardDx <= 0) {
      st.ready = false;
      setIndicator(null);
      return;
    }

    const el = containerRef.current;
    const rect = el?.getBoundingClientRect();
    const clampedY = rect
      ? Math.max(64, Math.min(rect.height - 64, e.clientY - rect.top))
      : st.currentY;

    const triggerDist = 56;
    const progress = Math.min(1.25, inwardDx / triggerDist);
    const ready = inwardDx >= triggerDist;
    st.ready = ready;
    setIndicator({
      side: st.side,
      progress,
      y: clampedY,
      ready,
    });
  };

  const handlePointerUp = () => {
    const st = swipeStateRef.current;
    const shouldTrigger = Boolean(st?.decided && st?.ready);
    resetSwipe();
    if (shouldTrigger) {
      onBack();
    }
  };

  const bulgeWidth = indicator ? Math.round(18 + Math.min(1.15, indicator.progress) * 20) : 0;

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={resetSwipe}
      className={`relative flex-1 min-h-0 flex flex-col overflow-hidden ${className}`}
      style={{ touchAction: 'pan-y' }}
    >
      {children}

      {/* 左侧边栏 & 右侧边栏滑动返回指示器（黑底弧形半圆侧耳 + 白色方向箭头） */}
      {enabled && indicator && (
        <div
          className={`pointer-events-none absolute z-50 flex items-center justify-center transition-transform duration-75 ${
            indicator.side === 'left' ? 'left-0' : 'right-0'
          }`}
          style={{
            top: `${indicator.y - 44}px`,
            width: `${bulgeWidth}px`,
            height: '88px',
          }}
        >
          <svg
            viewBox="0 0 40 120"
            className={`w-full h-full drop-shadow-lg ${
              indicator.side === 'right' ? 'scale-x-[-1]' : ''
            }`}
            preserveAspectRatio="none"
          >
            <path
              d="M 0 0 C 2 28, 38 36, 38 60 C 38 84, 2 92, 0 120 Z"
              fill={indicator.ready ? 'rgba(15, 23, 42, 0.92)' : 'rgba(15, 23, 42, 0.72)'}
            />
          </svg>
          <div
            className={`absolute flex items-center justify-center text-white transition-transform ${
              indicator.ready ? 'scale-110' : 'scale-95 opacity-85'
            } ${indicator.side === 'left' ? 'left-1.5' : 'right-1.5'}`}
          >
            {indicator.side === 'left' ? (
              <ChevronLeft className="w-4 h-4 stroke-[2.6]" />
            ) : (
              <ChevronRight className="w-4 h-4 stroke-[2.6]" />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
