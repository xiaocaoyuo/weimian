import { MemoryEntry } from '../types';

export type MemoryBrainStage = 'pinned' | 'clear' | 'fading' | 'tip_of_tongue' | 'pruned';

export interface MemoryBrainMetric {
  retentionPct: number;
  stage: MemoryBrainStage;
  stageLabel: string;
  cueMatched: boolean;
  effectiveStabilityHours: number;
  elapsedLabel: string;
}

export const EBBINGHAUS_BENCHMARKS = [
  { label: '刚刚记住', elapsedHours: 0, pct: 100 },
  { label: '20分钟后', elapsedHours: 1 / 3, pct: 58.2 },
  { label: '1小时后', elapsedHours: 1, pct: 44.2 },
  { label: '1天后', elapsedHours: 24, pct: 33.7 },
  { label: '6天后', elapsedHours: 144, pct: 25.4 },
];

/**
 * 计算艾宾浩斯遗忘曲线留存率（结合复习强化次数的动态半衰期模型）
 * - 未经复习的基线遵循艾宾浩斯实验拐点：20分钟≈58.2% → 1小时≈44.2% → 1天≈33.7% → 6天≈25.4%
 * - 重要度高、被多次提取或强化复习后，稳定性 S 呈指数提升，遗忘显著减缓
 */
export function computeEbbinghausRetention(mem: MemoryEntry, now: number = Date.now()): {
  retentionPct: number;
  effectiveStabilityHours: number;
  elapsedHours: number;
} {
  if (mem.isPinned) {
    return { retentionPct: 100, effectiveStabilityHours: 99999, elapsedHours: 0 };
  }

  const baseAnchor = mem.lastReviewedAt || mem.createdAt || now;
  const elapsedHours = Math.max(0, (now - baseAnchor) / 3600000);

  const importanceMultiplier =
    mem.importance === 'high' ? 8.5 : mem.importance === 'medium' ? 2.2 : 1.0;
  const reviewCount = Math.max(0, mem.reviewCount ?? 0);
  const customStability = mem.stabilityHours
    ? Math.max(1, mem.stabilityHours / (mem.importance === 'high' ? 24 : 12))
    : 1;

  // 复习强化倍数 (Spaced Repetition Multiplier)
  const repetitionBoost = Math.pow(2.4, Math.min(reviewCount, 8)) * Math.max(1, customStability * 0.4);
  const strengthFactor = importanceMultiplier * repetitionBoost;

  // 对基准时间按记忆强度缩放，贴合艾宾浩斯先快后慢特征
  const scaledMinutes = Math.max(0, (elapsedHours * 60) / strengthFactor);

  // 分段平滑拟合经典艾宾浩斯实测节点: (0,100) -> (20m,58.2) -> (60m,44.2) -> (1440m,33.7) -> (8640m,25.4)
  let pct = 100;
  if (scaledMinutes <= 0.5) {
    pct = 100;
  } else if (scaledMinutes <= 20) {
    pct = 100 - (100 - 58.2) * Math.pow(scaledMinutes / 20, 0.55);
  } else if (scaledMinutes <= 60) {
    const t = (scaledMinutes - 20) / 40;
    pct = 58.2 - (58.2 - 44.2) * t;
  } else if (scaledMinutes <= 1440) {
    const t = Math.log10(scaledMinutes / 60) / Math.log10(1440 / 60);
    pct = 44.2 - (44.2 - 33.7) * Math.min(1, Math.max(0, t));
  } else {
    const t = Math.log10(scaledMinutes / 1440) / Math.log10(8640 / 1440);
    pct = Math.max(8, 33.7 - (33.7 - 25.4) * Math.min(2.1, Math.max(0, t)));
  }

  return {
    retentionPct: Math.round(Math.min(100, Math.max(6, pct)) * 10) / 10,
    effectiveStabilityHours: Math.round(strengthFactor * 24 * 10) / 10,
    elapsedHours,
  };
}

/**
 * 线索提取匹配（克服“舌尖现象 / 提取失败说”）
 */
export function hasMemoryRetrievalCue(mem: MemoryEntry, scanText: string): boolean {
  const source = scanText.trim().toLowerCase();
  if (!source || !mem.content) return false;

  // 提取记忆中的中文 2~4 字核心词片或英文词进行线索碰撞
  const cleaned = mem.content
    .replace(/[，。！？、；：“”"'（）()【】\[\]\s]+/g, ' ')
    .trim()
    .toLowerCase();

  const words = cleaned.split(/\s+/).filter(w => w.length >= 2);
  for (const w of words) {
    if (/^[a-z0-9_]+$/.test(w)) {
      if (w.length >= 3 && source.includes(w)) return true;
    } else if (w.length >= 2) {
      // 滑动提取 2 字或 3 字片段作为自然语义线索
      for (let i = 0; i <= w.length - 2; i++) {
        const gram = w.slice(i, i + 2);
        if (/(我们|喜欢|一起|事情|时候|今天|每天|一直|因为|所以|不要|没有|可以|对方|约定)/.test(gram)) {
          continue;
        }
        if (source.includes(gram)) return true;
      }
    }
  }
  return false;
}

export function formatElapsedTime(elapsedHours: number): string {
  const mins = Math.round(elapsedHours * 60);
  if (mins < 2) return '刚刚';
  if (mins < 60) return `${mins}分钟前`;
  if (elapsedHours < 24) return `${Math.floor(elapsedHours)}小时前`;
  const days = Math.floor(elapsedHours / 24);
  return `${days}天前`;
}

export function getMemoryBrainMetric(
  mem: MemoryEntry,
  now: number = Date.now(),
  scanText: string = ''
): MemoryBrainMetric {
  const { retentionPct, effectiveStabilityHours, elapsedHours } = computeEbbinghausRetention(mem, now);
  const cueMatched = hasMemoryRetrievalCue(mem, scanText);

  let stage: MemoryBrainStage = 'clear';
  let stageLabel = '记忆清晰';

  if (mem.isPinned) {
    stage = 'pinned';
    stageLabel = '海马体固化';
  } else if (cueMatched && retentionPct < 35) {
    stage = 'clear';
    stageLabel = '线索唤醒';
  } else if (retentionPct >= 55) {
    stage = 'clear';
    stageLabel = '印象深刻';
  } else if (retentionPct >= 34) {
    stage = 'fading';
    stageLabel = '痕迹衰退中';
  } else if (retentionPct >= 20) {
    stage = 'tip_of_tongue';
    stageLabel = '舌尖模糊期';
  } else {
    stage = 'pruned';
    stageLabel = '待修剪休眠';
  }

  return {
    retentionPct,
    stage,
    stageLabel,
    cueMatched,
    effectiveStabilityHours,
    elapsedLabel: formatElapsedTime(elapsedHours),
  };
}

/**
 * 按人脑艾宾浩斯遗忘曲线挑选当前对话应进入工作记忆的条目：
 * 1. 海马体固化（永久）与高留存记忆优先进入
 * 2. 即使留存率已低（处于休眠/舌尖现象），只要聊天文本命中“提取线索”立即唤醒提取
 * 3. 低留存且无线索的记忆暂不注入，减少前摄/倒摄干扰
 */
export function selectBrainMemoriesForPrompt(
  charMemories: MemoryEntry[],
  scanText: string,
  maxCount: number,
  enableEbbinghaus: boolean = true
): {
  activeMemories: (MemoryEntry & { _retentionPct: number; _cueActivated: boolean })[];
  fadingHintMemories: MemoryEntry[];
  cueActivatedIds: string[];
} {
  if (!enableEbbinghaus) {
    return {
      activeMemories: charMemories.slice(0, maxCount).map(m => ({
        ...m,
        _retentionPct: 100,
        _cueActivated: false,
      })),
      fadingHintMemories: [],
      cueActivatedIds: [],
    };
  }

  const now = Date.now();
  const scored = charMemories.map(m => {
    const metric = getMemoryBrainMetric(m, now, scanText);
    const priorityScore =
      (m.isPinned ? 1000 : 0) +
      (metric.cueMatched ? 400 : 0) +
      metric.retentionPct +
      (m.importance === 'high' ? 30 : m.importance === 'medium' ? 10 : 0);
    return { mem: m, metric, priorityScore };
  });

  scored.sort((a, b) => b.priorityScore - a.priorityScore);

  const active: (MemoryEntry & { _retentionPct: number; _cueActivated: boolean })[] = [];
  const fadingHints: MemoryEntry[] = [];
  const cueActivatedIds: string[] = [];

  for (const item of scored) {
    if (active.length >= maxCount) break;
    if (item.mem.isPinned || item.metric.cueMatched || item.metric.retentionPct >= 26) {
      active.push({
        ...item.mem,
        _retentionPct: item.metric.retentionPct,
        _cueActivated: item.metric.cueMatched && item.metric.retentionPct < 36,
      });
      if (item.metric.cueMatched) {
        cueActivatedIds.push(item.mem.id);
      }
    } else if (item.metric.retentionPct >= 15) {
      fadingHints.push(item.mem);
    }
  }

  return { activeMemories: active, fadingHintMemories: fadingHints.slice(0, 3), cueActivatedIds };
}

export function reinforceMemoryEntry(mem: MemoryEntry): MemoryEntry {
  const nextCount = (mem.reviewCount ?? 0) + 1;
  const currentStability = mem.stabilityHours ?? (mem.importance === 'high' ? 168 : 24);
  return {
    ...mem,
    lastReviewedAt: Date.now(),
    reviewCount: nextCount,
    stabilityHours: Math.min(24 * 365, Math.round(currentStability * 2)),
  };
}
