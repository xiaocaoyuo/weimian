import React from 'react';
import { Scissors, Shuffle, Layers, Check, RotateCcw } from 'lucide-react';
import { TarotCard } from '../data/lithaTarotDeck';

export type RitualViewStage = 'idle' | 'shuffling' | 'cutting' | 'fan';
type PokerShuffleMode = 'riffle' | 'overhand' | 'wash';

const VISUAL_RIFFLE_CARDS = 24;
const VISUAL_WASH_CARDS = 34;

const WASH_W = 42;
const WASH_H = 63;

interface FlyingCard {
  id: number;
  side: 'left' | 'right';
  slotOrder: number;
  delayMs: number;
  jitterX: number;
  jitterRot: number;
}

interface VisualWashState {
  x: number;
  y: number;
  rot: number;
  z: number;
}

interface HeldCardEntry {
  idx: number;
  offX: number;
  offY: number;
  /** 掌心核心跟手紧，边缘牌略带迟滞滑移 */
  follow: number;
}

const SHUFFLE_MODES: Array<{ id: PokerShuffleMode; label: string }> = [
  { id: 'wash', label: '搓牌洗牌' },
  { id: 'riffle', label: '交叉洗牌' },
  { id: 'overhand', label: '切插洗牌' },
];

const CardBackVisual: React.FC<{
  cardBackUrl?: string;
  compact?: boolean;
}> = ({ cardBackUrl, compact = false }) => {
  if (cardBackUrl) {
    return (
      <div className="w-full h-full rounded-[7px] overflow-hidden border border-[#d8bd84]/75 bg-[#1b2234] pointer-events-none select-none shadow-[0_2px_5px_rgba(0,0,0,0.34)]">
        <img
          src={cardBackUrl}
          alt="牌背"
          className="w-full h-full object-cover pointer-events-none"
          draggable={false}
        />
      </div>
    );
  }
  return (
    <div
      className="relative w-full h-full rounded-[7px] overflow-hidden flex items-center justify-center border border-[#d8bd84]/65 pointer-events-none select-none shadow-[0_2px_5px_rgba(0,0,0,0.34)]"
      style={{
        background: 'linear-gradient(155deg, #1b2234 0%, #2b2440 52%, #171c29 100%)',
        color: '#e8cf95',
      }}
    >
      <div
        className={`absolute ${compact ? 'inset-[2px] rounded-[5px]' : 'inset-[3px] rounded-[5px]'} border border-[#d8bd84]/35`}
      />
      <span className={compact ? 'text-[9px]' : 'text-[12px]'}>✦</span>
    </div>
  );
};

function buildRifflePlan(): FlyingCard[] {
  const half = VISUAL_RIFFLE_CARDS / 2;
  const plan: FlyingCard[] = [];
  for (let i = 0; i < half; i++) {
    const leftFirst = i % 2 === 0 ? true : Math.random() > 0.25;
    const firstSide = leftFirst ? 'left' : 'right';
    const secondSide = leftFirst ? 'right' : 'left';
    const slotA = i * 2;
    const slotB = i * 2 + 1;
    plan.push({
      id: slotA,
      side: firstSide,
      slotOrder: slotA,
      delayMs: i * 48 + Math.floor(Math.random() * 14),
      jitterX: (Math.random() - 0.5) * 3.5,
      jitterRot: (Math.random() - 0.5) * 2.8,
    });
    plan.push({
      id: slotB,
      side: secondSide,
      slotOrder: slotB,
      delayMs: i * 48 + 24 + Math.floor(Math.random() * 14),
      jitterX: (Math.random() - 0.5) * 3.5,
      jitterRot: (Math.random() - 0.5) * 2.8,
    });
  }
  return plan;
}

interface Props {
  cardBackUrl?: string;
  fanPool: TarotCard[];
  drawnCount: number;
  spreadCardCount: number;
  nextSlotName?: string;
  stage: RitualViewStage;
  cutOrder: [number, number, number];
  onMixStep: () => void;
  onRequestCut: () => void;
  onRequestReshuffle: () => void;
  onEnterFanDirectly: () => void;
  onCutComplete: () => void;
  onPickCard: (card: TarotCard) => void;
  onAutoDeal: () => void;
}

export const TarotRitualStage: React.FC<Props> = ({
  cardBackUrl,
  fanPool,
  drawnCount,
  spreadCardCount,
  nextSlotName,
  stage,
  cutOrder,
  onMixStep,
  onRequestCut,
  onRequestReshuffle,
  onEnterFanDirectly,
  onCutComplete,
  onPickCard,
  onAutoDeal,
}) => {
  const [shuffleMode, setShuffleMode] = React.useState<PokerShuffleMode>('wash');
  const [completedModes, setCompletedModes] = React.useState<PokerShuffleMode[]>([]);
  const [shufflePhase, setShufflePhase] = React.useState<'rest' | 'split' | 'interleave' | 'square'>('rest');
  const [overhandStep, setOverhandStep] = React.useState<number>(0);
  const [rifflePlan, setRifflePlan] = React.useState<FlyingCard[]>(() => buildRifflePlan());
  const [isAnimatingShuffle, setIsAnimatingShuffle] = React.useState<boolean>(false);
  const [washStrokes, setWashStrokes] = React.useState<number>(0);

  const timersRef = React.useRef<number[]>([]);
  const swipeStartRef = React.useRef<{ x: number; y: number } | null>(null);

  // ===== 真实“掌压抓牌 + 滑行穿插”搓牌引擎 =====
  const washMatRef = React.useRef<HTMLDivElement | null>(null);
  const washCardRefs = React.useRef<Array<HTMLDivElement | null>>([]);
  const washStatesRef = React.useRef<VisualWashState[]>([]);
  const washPtrRef = React.useRef<{
    active: boolean;
    x: number;
    y: number;
    held: HeldCardEntry[];
    dist: number;
    weaveDist: number;
    zTop: number;
  }>({
    active: false,
    x: 0,
    y: 0,
    held: [],
    dist: 0,
    weaveDist: 0,
    zTop: VISUAL_WASH_CARDS + 6,
  });

  const clearTimers = React.useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  }, []);

  React.useEffect(() => () => clearTimers(), [clearTimers]);

  const markModeDone = React.useCallback((mode: PokerShuffleMode) => {
    setCompletedModes(prev => (prev.includes(mode) ? prev : [...prev, mode]));
  }, []);

  const getWashBounds = React.useCallback(() => {
    const mat = washMatRef.current;
    if (!mat) return { maxX: 90, maxY: 64, width: 280, height: 224 };
    const rect = mat.getBoundingClientRect();
    const reach = Math.hypot(WASH_W / 2, WASH_H / 2) * 0.85;
    return {
      maxX: Math.max(24, rect.width / 2 - reach - 8),
      maxY: Math.max(20, rect.height / 2 - reach - 12),
      width: rect.width,
      height: rect.height,
    };
  }, []);

  const applyWashTransform = React.useCallback((idx: number) => {
    const el = washCardRefs.current[idx];
    const st = washStatesRef.current[idx];
    if (!el || !st) return;
    el.style.transform = `translate3d(${st.x.toFixed(1)}px, ${st.y.toFixed(1)}px, 0) rotate(${st.rot.toFixed(1)}deg)`;
    el.style.zIndex = String(st.z);
  }, []);

  const clampWashState = (st: VisualWashState, maxX: number, maxY: number) => {
    if (st.x > maxX) st.x = maxX;
    if (st.x < -maxX) st.x = -maxX;
    if (st.y > maxY) st.y = maxY;
    if (st.y < -maxY) st.y = -maxY;
  };

  // 初始化成自然铺开的松散牌堆，让用户第一下就能摁住不同位置的牌
  const resetWashSpread = React.useCallback((animated = true) => {
    const { maxX, maxY } = getWashBounds();
    const next: VisualWashState[] = [];
    for (let i = 0; i < VISUAL_WASH_CARDS; i++) {
      const angle = Math.random() * Math.PI * 2;
      const r = Math.pow(Math.random(), 0.72);
      next.push({
        x: Math.cos(angle) * maxX * 0.62 * r,
        y: Math.sin(angle) * maxY * 0.62 * r,
        rot: (Math.random() - 0.5) * 65,
        z: i + 1,
      });
    }
    washStatesRef.current = next;
    washPtrRef.current.held = [];
    washPtrRef.current.zTop = VISUAL_WASH_CARDS + 6;
    for (let i = 0; i < VISUAL_WASH_CARDS; i++) {
      const el = washCardRefs.current[i];
      if (!el) continue;
      el.style.transition = animated ? 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
      applyWashTransform(i);
    }
  }, [applyWashTransform, getWashBounds]);

  const normalizeZIndices = React.useCallback(() => {
    const states = washStatesRef.current;
    const order = states.map((_, i) => i).sort((a, b) => states[a].z - states[b].z);
    order.forEach((cardIdx, pos) => {
      states[cardIdx].z = pos + 1;
      applyWashTransform(cardIdx);
    });
    washPtrRef.current.zTop = VISUAL_WASH_CARDS + 6;
  }, [applyWashTransform]);

  // 按下手掌：精确抓取手底下的牌（最多约 6-8 张最上层/最靠近手指的牌）
  const handleWashPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const mat = washMatRef.current;
    if (!mat) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const rect = mat.getBoundingClientRect();
    const cx = e.clientX - rect.left - rect.width / 2;
    const cy = e.clientY - rect.top - rect.height / 2;

    const states = washStatesRef.current;
    const grabRadius = 56;
    const candidates: Array<{ idx: number; dist: number; score: number }> = [];
    for (let i = 0; i < states.length; i++) {
      const st = states[i];
      const dist = Math.hypot(st.x - cx, st.y - cy);
      if (dist <= grabRadius) {
        // 越靠近手指中心且叠层越靠上的牌，越容易被手掌摁住一起带走
        const score = (1 - dist / grabRadius) * 1.4 + (st.z / Math.max(1, washPtrRef.current.zTop)) * 0.6;
        candidates.push({ idx: i, dist, score });
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    const picked = candidates.slice(0, 8).map(c => {
      const st = states[c.idx];
      // 按住的牌略微抬到掌心层，但保留彼此相对高低
      const follow = c.dist < 22 ? 1 : Math.max(0.68, 1 - (c.dist - 22) / 95);
      return {
        idx: c.idx,
        offX: st.x - cx,
        offY: st.y - cy,
        follow,
      };
    });

    washPtrRef.current.active = true;
    washPtrRef.current.x = cx;
    washPtrRef.current.y = cy;
    washPtrRef.current.held = picked;
    washPtrRef.current.weaveDist = 0;
  };

  // 手指滑动：手底下的牌跟着手跑，途中遇到其他牌会推擦并随机穿插到下一张牌里！
  const handleWashPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ptr = washPtrRef.current;
    if (!ptr.active) return;
    e.stopPropagation();
    const mat = washMatRef.current;
    if (!mat) return;

    const rect = mat.getBoundingClientRect();
    const { maxX, maxY } = getWashBounds();
    const cx = e.clientX - rect.left - rect.width / 2;
    const cy = e.clientY - rect.top - rect.height / 2;
    const dx = cx - ptr.x;
    const dy = cy - ptr.y;
    const speed = Math.hypot(dx, dy);
    if (speed < 0.5) return;

    ptr.x = cx;
    ptr.y = cy;

    const states = washStatesRef.current;
    const heldSet = new Set(ptr.held.map(h => h.idx));

    // 1) 让被摁住的牌跟着手移动
    const toRelease: number[] = [];
    for (const h of ptr.held) {
      const st = states[h.idx];
      if (h.follow >= 0.96) {
        st.x = cx + h.offX;
        st.y = cy + h.offY;
      } else {
        st.x += dx * h.follow;
        st.y += dy * h.follow;
        // 同步更新偏移，避免脱节过远
        h.offX = st.x - cx;
        h.offY = st.y - cy;
      }
      // 绕手指产生自然微旋（离中心越远旋转力臂越明显）
      const torque = (h.offX * dy - h.offY * dx) * 0.0022;
      st.rot += torque * 18 + (Math.random() - 0.5) * 1.4;
      clampWashState(st, maxX, maxY);

      const el = washCardRefs.current[h.idx];
      if (el) el.style.transition = 'none';
      applyWashTransform(h.idx);

      // 离掌心漂太远时，边缘那张牌自然脱落留在原地
      if (Math.hypot(st.x - cx, st.y - cy) > 74 && ptr.held.length > 2) {
        toRelease.push(h.idx);
      }
    }
    if (toRelease.length > 0) {
      ptr.held = ptr.held.filter(h => !toRelease.includes(h.idx));
      toRelease.forEach(id => heldSet.delete(id));
    }

    // 2) 检测滑动途中与静止牌的重叠：轻推边缘 + 真实随机穿插到下一张牌里！
    ptr.weaveDist += speed;
    const shouldWeave = ptr.weaveDist >= 16;
    if (shouldWeave) ptr.weaveDist = 0;

    if (ptr.held.length > 0) {
      const lead = states[ptr.held[0].idx];
      for (let i = 0; i < states.length; i++) {
        if (heldSet.has(i)) continue;
        const other = states[i];
        const ox = other.x - lead.x;
        const oy = other.y - lead.y;
        const d = Math.hypot(ox, oy);
        if (d < 46) {
          // 轻微带动擦过的牌发生偏移/旋转
          const touch = 1 - d / 46;
          other.x += dx * touch * 0.22 + (ox / Math.max(8, d)) * touch * 1.4;
          other.y += dy * touch * 0.22 + (oy / Math.max(8, d)) * touch * 1.4;
          other.rot += (Math.random() - 0.5) * touch * 5;
          clampWashState(other, maxX, maxY);

          // 关键：在手滑动的过程中，有些牌自己穿插到另一张牌的下面/上面去！
          if (shouldWeave) {
            const swapTarget = ptr.held[Math.floor(Math.random() * ptr.held.length)];
            const heldState = states[swapTarget.idx];
            const roll = Math.random();
            if (roll < 0.42) {
              // 正在拖动的牌钻到了静止牌的下面
              const minZ = Math.min(heldState.z, other.z);
              const maxZ = Math.max(heldState.z, other.z);
              heldState.z = Math.max(1, minZ - 1);
              other.z = maxZ + 1;
              applyWashTransform(swapTarget.idx);
            } else if (roll < 0.72) {
              // 或者被擦到的静止牌被顺手卷起来，互换上下层
              const tmp = heldState.z;
              heldState.z = other.z;
              other.z = tmp;
              applyWashTransform(swapTarget.idx);
            }
          }

          const el = washCardRefs.current[i];
          if (el) el.style.transition = 'none';
          applyWashTransform(i);
        }
      }
    }

    if (ptr.zTop > 400) normalizeZIndices();

    ptr.dist += speed;
    if (ptr.dist >= 115) {
      ptr.dist = 0;
      setWashStrokes(c => {
        const next = c + 1;
        if (next >= 1) markModeDone('wash');
        return next;
      });
      onMixStep();
    }
  };

  // 松开手指：当前抓着的牌留在原地，下次按到别的牌上就带着另一批牌跑
  const handleWashPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    washPtrRef.current.active = false;
    washPtrRef.current.held = [];
  };

  // ===== 交叉洗牌 & 切插洗牌 =====
  const runAnimatedShuffle = React.useCallback((mode: 'riffle' | 'overhand') => {
    if (isAnimatingShuffle) return;
    clearTimers();
    setIsAnimatingShuffle(true);
    setShuffleMode(mode);

    if (mode === 'riffle') {
      setRifflePlan(buildRifflePlan());
      setShufflePhase('split');
      timersRef.current.push(
        window.setTimeout(() => setShufflePhase('interleave'), 320),
        window.setTimeout(() => {
          setShufflePhase('square');
          onMixStep();
          markModeDone('riffle');
        }, 1020),
        window.setTimeout(() => {
          setShufflePhase('rest');
          setIsAnimatingShuffle(false);
        }, 1300)
      );
    } else {
      setOverhandStep(1);
      timersRef.current.push(
        window.setTimeout(() => setOverhandStep(2), 230),
        window.setTimeout(() => setOverhandStep(3), 460),
        window.setTimeout(() => setOverhandStep(4), 690),
        window.setTimeout(() => {
          setOverhandStep(0);
          onMixStep();
          markModeDone('overhand');
          setIsAnimatingShuffle(false);
        }, 960)
      );
    }
  }, [clearTimers, isAnimatingShuffle, markModeDone, onMixStep]);

  const selectShuffleMode = (mode: PokerShuffleMode) => {
    clearTimers();
    setIsAnimatingShuffle(false);
    setShufflePhase('rest');
    setOverhandStep(0);
    setShuffleMode(mode);
    if (mode === 'wash') {
      setWashStrokes(0);
      washPtrRef.current.dist = 0;
      window.setTimeout(() => resetWashSpread(false), 0);
    } else {
      window.setTimeout(() => runAnimatedShuffle(mode), 50);
    }
  };

  React.useEffect(() => {
    if (stage !== 'shuffling') {
      clearTimers();
      setIsAnimatingShuffle(false);
      setShufflePhase('rest');
      setOverhandStep(0);
      return;
    }
    setCompletedModes([]);
    setWashStrokes(0);
    setShuffleMode('wash');
    washPtrRef.current.dist = 0;
    const t = window.setTimeout(() => resetWashSpread(false), 0);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  const handlePokerMatPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    swipeStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePokerMatPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start) return;
    const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    if (dist < 10) {
      if (shuffleMode !== 'wash') runAnimatedShuffle(shuffleMode);
      return;
    }
    if (Math.abs(e.clientX - start.x) >= Math.abs(e.clientY - start.y)) {
      runAnimatedShuffle('riffle');
    } else {
      runAnimatedShuffle('overhand');
    }
  };

  // ===== 三堆切牌动画 =====
  const [cutPhase, setCutPhase] = React.useState<'gather' | 'split' | 'swap' | 'merge'>('gather');

  React.useEffect(() => {
    if (stage !== 'cutting') return;
    setCutPhase('gather');
    const t1 = window.setTimeout(() => setCutPhase('split'), 240);
    const t2 = window.setTimeout(() => setCutPhase('swap'), 780);
    const t3 = window.setTimeout(() => setCutPhase('merge'), 1460);
    const t4 = window.setTimeout(() => onCutComplete(), 2100);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
    };
  }, [stage, cutOrder, onCutComplete]);

  if (stage === 'idle') return null;

  if (stage === 'shuffling') {
    const doneCount = completedModes.length;
    const readyToCut = doneCount >= 2;
    const nextHintMode = SHUFFLE_MODES.find(m => !completedModes.includes(m.id));

    return (
      <div
        data-no-lib-swipe="true"
        className="rounded-2xl bg-[#fbf8f2] border border-black/8 p-3 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-semibold text-[#3a3025]">
            洗牌（任选 2 种后再切牌）
          </span>
          <span
            className={`text-[11px] font-medium tabular-nums px-2 py-0.5 rounded-full whitespace-nowrap ${
              readyToCut
                ? 'bg-[#e4f0e5] text-[#285d35]'
                : 'bg-[#f1e6d2] text-[#7a5a24]'
            }`}
          >
            已完成 {Math.min(doneCount, 3)}/2 种
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1 bg-black/6 p-1 rounded-xl">
          {SHUFFLE_MODES.map(m => {
            const active = shuffleMode === m.id;
            const done = completedModes.includes(m.id);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => selectShuffleMode(m.id)}
                className={`flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11.5px] font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#261f18] text-[#f3dca2]'
                    : 'text-[#4d4133]'
                }`}
              >
                {done && <Check className="w-3 h-3 shrink-0" />}
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>

        {shuffleMode === 'wash' ? (
          <div
            ref={washMatRef}
            data-no-lib-swipe="true"
            onPointerDown={handleWashPointerDown}
            onPointerMove={handleWashPointerMove}
            onPointerUp={handleWashPointerUp}
            onPointerCancel={handleWashPointerUp}
            onTouchStart={e => e.stopPropagation()}
            onTouchMove={e => e.stopPropagation()}
            className="relative w-full h-[230px] rounded-2xl overflow-hidden border border-[#8e7448]/45 touch-none select-none flex items-center justify-center cursor-grab active:cursor-grabbing"
            style={{
              background: 'radial-gradient(circle at 50% 45%, #46372a 0%, #2b2119 72%, #201812 100%)',
            }}
          >
            <div className="absolute inset-2 rounded-xl border border-[#d8bd84]/22 pointer-events-none" />
            {Array.from({ length: VISUAL_WASH_CARDS }).map((_, i) => (
              <div
                key={i}
                ref={el => {
                  washCardRefs.current[i] = el;
                }}
                className="absolute will-change-transform pointer-events-none"
                style={{
                  width: WASH_W,
                  height: WASH_H,
                  left: '50%',
                  top: '50%',
                  marginLeft: -WASH_W / 2,
                  marginTop: -WASH_H / 2,
                }}
              >
                <CardBackVisual cardBackUrl={cardBackUrl} compact />
              </div>
            ))}
            <div className="absolute bottom-2 inset-x-0 text-center text-[10.5px] text-[#e8cf95]/78 pointer-events-none px-2">
              {washStrokes === 0
                ? '摁住哪一叠牌，就带着它跑 · 途中会穿插进别的牌里'
                : `已搓洗 ${washStrokes} 轮 · 松手换别处继续摁着搓`}
            </div>
          </div>
        ) : (
          <div
            data-no-lib-swipe="true"
            onPointerDown={handlePokerMatPointerDown}
            onPointerUp={handlePokerMatPointerUp}
            onTouchStart={e => e.stopPropagation()}
            onTouchMove={e => e.stopPropagation()}
            className="relative w-full h-[230px] rounded-2xl overflow-hidden border border-[#8e7448]/45 touch-none select-none flex items-center justify-center cursor-pointer"
            style={{
              background: 'radial-gradient(circle at 50% 45%, #46372a 0%, #2b2119 72%, #201812 100%)',
            }}
          >
            <div className="absolute inset-2 rounded-xl border border-[#d8bd84]/22 pointer-events-none" />

            {shuffleMode === 'riffle' ? (
              <div className="relative w-full h-full flex items-center justify-center">
                {rifflePlan.map(card => {
                  const isLeft = card.side === 'left';
                  const stackOffset = Math.floor(card.slotOrder / 2) * 0.55;
                  let transform = `translate3d(0px, ${-stackOffset - 6}px, 0) rotate(0deg)`;
                  let transition = 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)';
                  let zIndex = card.slotOrder + 1;

                  if (shufflePhase === 'split') {
                    const tx = isLeft ? -56 : 56;
                    const ty = -stackOffset - 4;
                    const rot = isLeft ? -6 : 6;
                    transform = `translate3d(${tx}px, ${ty}px, 0) rotate(${rot}deg)`;
                    transition = 'transform 290ms cubic-bezier(0.22, 1, 0.36, 1)';
                    zIndex = (isLeft ? 20 : 40) + Math.floor(card.slotOrder / 2);
                  } else if (shufflePhase === 'interleave') {
                    transform = `translate3d(${card.jitterX}px, ${-card.slotOrder * 0.45 - 6}px, 0) rotate(${card.jitterRot}deg)`;
                    transition = `transform 260ms cubic-bezier(0.2, 0.85, 0.25, 1) ${card.delayMs}ms`;
                    zIndex = card.slotOrder + 10;
                  } else if (shufflePhase === 'square') {
                    transform = `translate3d(0px, ${-card.slotOrder * 0.3 - 6}px, 0) rotate(0deg) scale(1.01)`;
                    transition = 'transform 210ms cubic-bezier(0.22, 1, 0.36, 1)';
                    zIndex = card.slotOrder + 10;
                  }

                  return (
                    <div
                      key={card.id}
                      className="absolute w-[54px] h-[81px] will-change-transform pointer-events-none"
                      style={{ transform, transition, zIndex }}
                    >
                      <CardBackVisual cardBackUrl={cardBackUrl} compact />
                    </div>
                  );
                })}
                {shufflePhase === 'split' && (
                  <>
                    <span className="absolute bottom-9 left-1/2 -translate-x-[72px] text-[10px] text-[#f2dba2]/75 pointer-events-none">
                      左叠
                    </span>
                    <span className="absolute bottom-9 left-1/2 translate-x-[44px] text-[10px] text-[#f2dba2]/75 pointer-events-none">
                      右叠
                    </span>
                  </>
                )}
              </div>
            ) : (
              <div className="relative w-full h-full flex items-center justify-center">
                {[0, 1, 2, 3, 4].map(pkt => {
                  const active = overhandStep > 0 && pkt === overhandStep - 1;
                  const moved = overhandStep > 0 && pkt < overhandStep;
                  let x = 0;
                  let y = -pkt * 2 - 4;
                  let rot = (pkt - 2) * 0.5;
                  let z = 10 + pkt * 4;

                  if (active) {
                    x = pkt % 2 === 0 ? -54 : 54;
                    y = -24;
                    rot = pkt % 2 === 0 ? -8 : 8;
                    z = 60;
                  } else if (moved) {
                    x = 0;
                    y = pkt * 1.2 - 4;
                    rot = (pkt - 2) * -0.7;
                    z = pkt % 2 === 0 ? 45 + pkt : 4 + pkt;
                  }

                  return (
                    <div
                      key={pkt}
                      className="absolute w-[56px] h-[84px] transition-all duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] pointer-events-none"
                      style={{
                        transform: `translate3d(${x}px, ${y}px, 0) rotate(${rot}deg)`,
                        zIndex: z,
                      }}
                    >
                      <div className="absolute inset-0 translate-y-[2.5px] translate-x-[1.5px] opacity-80">
                        <CardBackVisual cardBackUrl={cardBackUrl} compact />
                      </div>
                      <div className="relative w-full h-full">
                        <CardBackVisual cardBackUrl={cardBackUrl} compact />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="absolute bottom-2 inset-x-0 text-center text-[10.5px] text-[#e8cf95]/72 pointer-events-none">
              {shuffleMode === 'riffle'
                ? '左右交叉叠合 · 轻点或横滑再洗一次'
                : '叠插换序洗牌 · 轻点或竖滑再洗一次'}
            </div>
          </div>
        )}

        <div className="flex items-center gap-2">
          {shuffleMode === 'wash' ? (
            <button
              type="button"
              onClick={() => resetWashSpread(true)}
              className="flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-[#f2ece1] text-[#3a3025] border border-black/8 text-[12px] font-medium whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>重铺</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => runAnimatedShuffle(shuffleMode)}
              disabled={isAnimatingShuffle}
              className={`flex items-center justify-center gap-1 px-3 py-2 rounded-xl border text-[12px] font-medium whitespace-nowrap shrink-0 ${
                isAnimatingShuffle
                  ? 'bg-[#efe4ce] text-[#8a7554] border-black/6'
                  : 'bg-[#f2ece1] text-[#3a3025] border-black/8 active:scale-[0.98]'
              }`}
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>再洗一次</span>
            </button>
          )}

          {readyToCut ? (
            <button
              type="button"
              onClick={onRequestCut}
              className="flex-1 flex items-center justify-center gap-1 py-2 rounded-xl bg-[#261f18] text-[#f3dca2] text-[12.5px] font-semibold whitespace-nowrap active:scale-[0.98]"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>洗好了 · 去切牌</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => nextHintMode && selectShuffleMode(nextHintMode.id)}
              className="flex-1 flex items-center justify-center gap-1 py-2 rounded-xl bg-[#efe3cb] text-[#5e4419] border border-[#c5a468]/60 text-[12px] font-semibold whitespace-nowrap active:scale-[0.98]"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>再洗「{nextHintMode?.label || '下一种'}」</span>
            </button>
          )}

          <button
            type="button"
            onClick={readyToCut ? onEnterFanDirectly : onRequestCut}
            className="px-2.5 py-2 rounded-xl bg-white text-[#574938] border border-black/10 text-[11.5px] whitespace-nowrap shrink-0"
          >
            {readyToCut ? '直接抽牌' : '去切牌'}
          </button>
        </div>
      </div>
    );
  }

  if (stage === 'cutting') {
    const pileLabels = ['左堆', '中堆', '右堆'];
    const splitX = [-78, 0, 78];
    const splitRot = [-4, 0, 4];

    const getPileTransform = (origIdx: number) => {
      if (cutPhase === 'gather') {
        return { x: 0, y: origIdx * -2.5 - 4, rot: 0, z: 10 + origIdx };
      }
      if (cutPhase === 'split') {
        return { x: splitX[origIdx], y: -4, rot: splitRot[origIdx], z: 10 + origIdx };
      }
      if (cutPhase === 'swap') {
        const rank = cutOrder.indexOf(origIdx);
        const targetX = splitX[rank];
        const arcY = rank === 0 ? -28 : rank === 1 ? -4 : 20;
        return {
          x: targetX,
          y: arcY,
          rot: rank === 0 ? 3.5 : rank === 2 ? -3.5 : 0,
          z: 30 - rank * 6,
        };
      }
      const rank = cutOrder.indexOf(origIdx);
      return {
        x: 0,
        y: (2 - rank) * -4,
        rot: (rank - 1) * 0.7,
        z: 30 - rank * 5,
      };
    };

    const statusLabel =
      cutPhase === 'gather'
        ? '收拢牌堆…'
        : cutPhase === 'split'
        ? '1. 分成三堆'
        : cutPhase === 'swap'
        ? `2. 交错换序（${pileLabels[cutOrder[0]]} → ${pileLabels[cutOrder[1]]} → ${pileLabels[cutOrder[2]]}）`
        : '3. 合并成叠，准备展开选牌…';

    return (
      <div
        data-no-lib-swipe="true"
        className="rounded-2xl bg-[#fbf8f2] border border-black/8 p-3 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-semibold text-[#3a3025]">三堆切牌动画</span>
          <span className="text-[11px] text-[#7b5d2b] font-medium whitespace-nowrap">
            {statusLabel}
          </span>
        </div>

        <div
          className="relative w-full h-[210px] rounded-2xl overflow-hidden border border-[#8e7448]/45 flex items-center justify-center select-none"
          style={{
            background: 'radial-gradient(circle at 50% 45%, #46372a 0%, #2b2119 72%, #201812 100%)',
          }}
        >
          <div className="absolute inset-2 rounded-xl border border-[#d8bd84]/22 pointer-events-none" />

          {[0, 1, 2].map(origIdx => {
            const tf = getPileTransform(origIdx);
            return (
              <div
                key={origIdx}
                className="absolute flex flex-col items-center transition-all duration-[520ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{
                  transform: `translate3d(${tf.x}px, ${tf.y}px, 0) rotate(${tf.rot}deg)`,
                  zIndex: tf.z,
                }}
              >
                <div className="relative w-[52px] h-[78px]">
                  <div className="absolute inset-0 translate-y-[3px] translate-x-[1.5px] opacity-80">
                    <CardBackVisual cardBackUrl={cardBackUrl} compact />
                  </div>
                  <div className="absolute inset-0 translate-y-[1.5px] translate-x-[0.8px] opacity-90">
                    <CardBackVisual cardBackUrl={cardBackUrl} compact />
                  </div>
                  <div className="relative w-full h-full">
                    <CardBackVisual cardBackUrl={cardBackUrl} compact />
                  </div>
                </div>
                <span
                  className={`mt-1.5 px-2 py-0.5 rounded-full text-[9.5px] font-medium transition-opacity duration-300 ${
                    cutPhase === 'split' || cutPhase === 'swap'
                      ? 'bg-black/55 text-[#f2dba2] opacity-100'
                      : 'opacity-0'
                  }`}
                >
                  {pileLabels[origIdx]}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      data-no-lib-swipe="true"
      className="rounded-2xl bg-[#fbf8f2] border border-black/8 p-3 space-y-2"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-semibold text-[#3a3025]">
          滑动浏览全部 {fanPool.length} 张牌
        </span>
        <span className="text-[11px] text-[#7b5d2b] font-medium tabular-nums whitespace-nowrap">
          抽第 {drawnCount + 1}/{spreadCardCount} 张（{nextSlotName}）
        </span>
      </div>

      <div
        data-no-lib-swipe="true"
        onTouchStart={e => e.stopPropagation()}
        onTouchMove={e => e.stopPropagation()}
        onTouchEnd={e => e.stopPropagation()}
        className="flex items-end overflow-x-auto pb-3 pt-4 px-3 rounded-xl bg-[#f1e9da] border border-[#c7b494]/35 overscroll-x-contain"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        {fanPool.map((card, idx) => {
          const mid = (fanPool.length - 1) / 2;
          const rel = mid > 0 ? (idx - mid) / mid : 0;
          const angle = Math.max(-7, Math.min(7, rel * 6));
          const lift = Math.abs(rel) * 6;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => onPickCard(card)}
              style={{
                transform: `translateY(${lift}px) rotate(${angle}deg)`,
                marginLeft: idx === 0 ? 0 : -22,
              }}
              className="relative w-[48px] h-[72px] shrink-0 transition-transform active:-translate-y-3 focus:outline-none"
              title={`抽取第 ${idx + 1} 张牌`}
            >
              <CardBackVisual cardBackUrl={cardBackUrl} compact />
              {(idx === 0 || idx === fanPool.length - 1 || (idx + 1) % 10 === 0) && (
                <span className="absolute -bottom-3.5 left-1/2 -translate-x-1/2 text-[9px] text-[#7a6953] tabular-nums pointer-events-none">
                  {idx + 1}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 pt-0.5">
        <button
          type="button"
          onClick={onRequestReshuffle}
          className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-black/6 text-[#463b2f] text-[11px] font-medium whitespace-nowrap"
        >
          <Shuffle className="w-3 h-3" />
          <span>再洗一次</span>
        </button>
        <span className="text-[10.5px] text-[#84735e]">点任意一张牌背落入当前牌位</span>
        <button
          type="button"
          onClick={onAutoDeal}
          className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#261f18] text-[#f3dca2] text-[11px] font-medium whitespace-nowrap"
        >
          <Layers className="w-3 h-3" />
          <span>一键补齐</span>
        </button>
      </div>
    </div>
  );
};
