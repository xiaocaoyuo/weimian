import React from 'react';
import { MusicTrack, ThemeColors } from '../types';
import { Play, Pause, SkipBack, SkipForward, ListMusic, X, Disc3, GripVertical } from 'lucide-react';
import { resolveThemeBars } from '../utils/themeStyle';

interface Props {
  track: MusicTrack;
  characterName: string;
  isPlaying: boolean;
  currentLyric?: string;
  theme: ThemeColors;
  position?: { x: number; y: number };
  onPositionChange?: (pos: { x: number; y: number }) => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onOpenPlaylist: () => void;
  onClosePlayer: () => void;
}

/**
 * 悬浮在微信应用内的可长按拖动一起听音乐播放器
 */
export const MusicPlayerBar: React.FC<Props> = ({
  track,
  characterName,
  isPlaying,
  currentLyric,
  theme,
  position,
  onPositionChange,
  onTogglePlay,
  onPrev,
  onNext,
  onOpenPlaylist,
  onClosePlayer,
}) => {
  const BALL_POS_KEY = 'weimian_music_ball_pos_v1';
  const BAR_POS_KEY = 'weimian_music_bar_pos_v1';

  const readSavedPos = (key: string): { x: number; y: number } | null => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { x?: unknown; y?: unknown };
      if (typeof parsed.x === 'number' && Number.isFinite(parsed.x) && typeof parsed.y === 'number' && Number.isFinite(parsed.y)) {
        return { x: parsed.x, y: parsed.y };
      }
    } catch {
      // ignore storage failure
    }
    return null;
  };

  const writeSavedPos = (key: string, pos: { x: number; y: number }) => {
    try {
      localStorage.setItem(key, JSON.stringify(pos));
    } catch {
      // ignore storage failure
    }
  };

  const barRef = React.useRef<HTMLDivElement | null>(null);
  const initialBallPos = React.useMemo(
    () => readSavedPos(BALL_POS_KEY) || position || { x: 10, y: 58 },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const initialBarPos = React.useMemo(
    () => readSavedPos(BAR_POS_KEY) || position || { x: 10, y: 58 },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const [coords, setCoords] = React.useState<{ x: number; y: number }>(initialBarPos);
  const [isDragging, setIsDragging] = React.useState(false);
  const [isBall, setIsBall] = React.useState(false);

  const timerRef = React.useRef<number | null>(null);
  const draggingRef = React.useRef(false);
  const suppressClickRef = React.useRef(false);
  const startPtrRef = React.useRef<{ x: number; y: number; origX: number; origY: number }>({
    x: 0,
    y: 0,
    origX: 10,
    origY: 58,
  });
  const latestCoordsRef = React.useRef(coords);
  const ballCoordsRef = React.useRef<{ x: number; y: number }>(initialBallPos);
  const barCoordsRef = React.useRef<{ x: number; y: number }>(initialBarPos);
  const isBallRef = React.useRef(isBall);
  isBallRef.current = isBall;

  React.useEffect(() => {
    if (position && !draggingRef.current) {
      ballCoordsRef.current = position;
      if (isBallRef.current) {
        setCoords(position);
        latestCoordsRef.current = position;
      }
    }
  }, [position]);

  React.useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const clearTimer = () => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const clampToParent = React.useCallback((nextX: number, nextY: number): { x: number; y: number } => {
    const el = barRef.current;
    const parent = el?.parentElement;
    if (!el || !parent) return { x: Math.max(8, nextX), y: Math.max(8, nextY) };
    const maxX = Math.max(8, parent.clientWidth - el.offsetWidth - 8);
    const maxY = Math.max(8, parent.clientHeight - el.offsetHeight - 8);
    return {
      x: Math.min(maxX, Math.max(8, Math.round(nextX))),
      y: Math.min(maxY, Math.max(8, Math.round(nextY))),
    };
  }, []);

  // 切换条状/悬浮球后分别恢复各自的记忆位置，绝不让展开态钳制覆盖悬浮球位置
  React.useEffect(() => {
    const target = isBall ? ballCoordsRef.current : barCoordsRef.current;
    setCoords(target);
    latestCoordsRef.current = target;
    const raf = window.requestAnimationFrame(() => {
      const clamped = clampToParent(target.x, target.y);
      latestCoordsRef.current = clamped;
      setCoords(clamped);
      if (isBall) {
        ballCoordsRef.current = clamped;
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [isBall, clampToParent]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    startPtrRef.current = {
      x: e.clientX,
      y: e.clientY,
      origX: latestCoordsRef.current.x,
      origY: latestCoordsRef.current.y,
    };
    draggingRef.current = false;
    clearTimer();

    const pointerId = e.pointerId;
    const targetEl = e.currentTarget;

    timerRef.current = window.setTimeout(() => {
      draggingRef.current = true;
      suppressClickRef.current = true;
      setIsDragging(true);
      try {
        targetEl.setPointerCapture(pointerId);
      } catch {
        // ignore pointer capture failure on detached nodes
      }
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(18);
        } catch {
          // ignore
        }
      }
    }, 260);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const dx = e.clientX - startPtrRef.current.x;
    const dy = e.clientY - startPtrRef.current.y;

    if (!draggingRef.current) {
      if (Math.hypot(dx, dy) > 8) {
        clearTimer();
      }
      return;
    }

    e.preventDefault();
    const clamped = clampToParent(
      startPtrRef.current.origX + dx,
      startPtrRef.current.origY + dy
    );
    latestCoordsRef.current = clamped;
    setCoords(clamped);
    if (isBallRef.current) {
      ballCoordsRef.current = clamped;
    } else {
      barCoordsRef.current = clamped;
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    clearTimer();
    const dx = e.clientX - startPtrRef.current.x;
    const dy = e.clientY - startPtrRef.current.y;
    const wasTap = !draggingRef.current && Math.hypot(dx, dy) <= 8 && e.type === 'pointerup';

    if (draggingRef.current) {
      draggingRef.current = false;
      setIsDragging(false);
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
      if (isBallRef.current) {
        ballCoordsRef.current = latestCoordsRef.current;
        writeSavedPos(BALL_POS_KEY, latestCoordsRef.current);
        onPositionChange?.(latestCoordsRef.current);
      } else {
        barCoordsRef.current = latestCoordsRef.current;
        writeSavedPos(BAR_POS_KEY, latestCoordsRef.current);
      }
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 120);
      return;
    }

    // 移动端单击空白区域直接收起成悬浮球（避免拖动后误触）
    if (wasTap && !isBall && e.pointerType !== 'mouse') {
      const target = e.target as HTMLElement | null;
      const inControlBtn = Boolean(target?.closest('[data-music-control="true"]'));
      if (!inControlBtn) {
        suppressClickRef.current = true;
        setIsBall(true);
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 160);
      }
    }
  };

  const handleBarSingleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressClickRef.current) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-music-control="true"]')) return;
    e.preventDefault();
    e.stopPropagation();
    setIsBall(true);
  };

  const runIfNotDragged = (fn: () => void) => (e: React.MouseEvent) => {
    if (suppressClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    fn();
  };

  const bars = resolveThemeBars(theme);

  if (isBall) {
    return (
      <div
        ref={barRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onClick={runIfNotDragged(() => setIsBall(false))}
        aria-label={track.title}
        className={`absolute z-30 w-12 h-12 rounded-full border-2 border-white/90 overflow-hidden bg-slate-900 flex items-center justify-center select-none touch-none ${
          isDragging ? 'shadow-2xl scale-105 cursor-grabbing ring-2 ring-emerald-500/50' : 'shadow-lg cursor-pointer active:scale-95'
        }`}
        style={{
          left: `${coords.x}px`,
          top: `${coords.y}px`,
          transition: isDragging ? 'none' : 'transform 160ms ease, box-shadow 160ms ease',
        }}
      >
        {track.coverUrl ? (
          <img
            src={track.coverUrl}
            alt={track.title}
            draggable={false}
            className={`w-full h-full object-cover pointer-events-none ${isPlaying ? 'animate-spin' : ''}`}
            style={{ animationDuration: '10s' }}
          />
        ) : (
          <Disc3 className={`w-6 h-6 text-white pointer-events-none ${isPlaying ? 'animate-spin' : ''}`} />
        )}
        <span className="absolute w-2.5 h-2.5 rounded-full bg-white/90 border border-slate-700/40 shadow-inner pointer-events-none" />
      </div>
    );
  }

  return (
    <div
      ref={barRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      onClick={handleBarSingleClick}
      className={`absolute z-30 w-[calc(100%-20px)] max-w-[336px] px-2.5 py-1.5 rounded-2xl border flex items-center gap-2 select-none touch-none ${
        isDragging ? 'shadow-2xl scale-[1.02] cursor-grabbing ring-2 ring-emerald-500/45' : 'shadow-md cursor-pointer'
      }`}
      style={{
        left: `${coords.x}px`,
        top: `${coords.y}px`,
        ...bars.toolbarStyle,
        transition: isDragging ? 'none' : 'transform 160ms ease, box-shadow 160ms ease',
      }}
    >
      <div className="opacity-65 shrink-0 -mr-0.5 flex items-center" style={{ color: bars.actionBarTextColor }}>
        <GripVertical className="w-3.5 h-3.5" />
      </div>

      {/* 唱片封面 */}
      <button
        type="button"
        onClick={runIfNotDragged(onOpenPlaylist)}
        className="w-8 h-8 rounded-full overflow-hidden shrink-0 border border-white/90 shadow-xs bg-slate-800 flex items-center justify-center cursor-pointer"
        aria-label="歌单"
      >
        {track.coverUrl ? (
          <img
            src={track.coverUrl}
            alt={track.title}
            draggable={false}
            className={`w-full h-full object-cover ${isPlaying ? 'animate-spin' : ''}`}
            style={{ animationDuration: '10s' }}
          />
        ) : (
          <Disc3 className={`w-4 h-4 text-white ${isPlaying ? 'animate-spin' : ''}`} />
        )}
      </button>

      {/* 歌名 + 一起听状态 / 实时歌词 */}
      <button
        type="button"
        onClick={runIfNotDragged(onOpenPlaylist)}
        className="flex-1 min-w-0 text-left cursor-pointer"
      >
        <div className="flex items-center gap-1 text-[11px] leading-tight">
          <span className="font-semibold truncate" style={{ color: bars.actionBarTextColor }}>{track.title}</span>
          <span className="opacity-50 shrink-0">·</span>
          <span className="text-[10px] text-emerald-600 font-medium shrink-0">
            与{characterName}一起听
          </span>
        </div>
        <div className="text-[10px] opacity-75 truncate mt-0.5" style={{ color: bars.actionBarTextColor }}>
          {currentLyric || track.artist || '未知歌手'}
        </div>
      </button>

      {/* 播放控制 */}
      <div className="flex items-center gap-0.5 shrink-0" data-music-control="true">
        <button
          type="button"
          onClick={runIfNotDragged(onPrev)}
          className="p-1.5 rounded-lg hover:bg-slate-900/5 text-slate-600 cursor-pointer"
          aria-label="上一首"
        >
          <SkipBack className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={runIfNotDragged(onTogglePlay)}
          className="w-7 h-7 rounded-full bg-slate-900 hover:bg-slate-800 text-white flex items-center justify-center shadow-xs cursor-pointer active:scale-95 transition-transform"
          aria-label={isPlaying ? '暂停' : '播放'}
        >
          {isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current ml-0.5" />}
        </button>

        <button
          type="button"
          onClick={runIfNotDragged(onNext)}
          className="p-1.5 rounded-lg hover:bg-slate-900/5 text-slate-600 cursor-pointer"
          aria-label="下一首"
        >
          <SkipForward className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={runIfNotDragged(onOpenPlaylist)}
          className="p-1.5 rounded-lg hover:bg-slate-900/5 text-slate-600 cursor-pointer"
          aria-label="歌单"
        >
          <ListMusic className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={runIfNotDragged(onClosePlayer)}
          className="p-1.5 rounded-lg hover:bg-rose-500/10 text-slate-400 hover:text-rose-600 cursor-pointer"
          aria-label="关闭播放器"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
