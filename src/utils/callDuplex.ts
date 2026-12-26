/**
 * 通话全双工智能辅助：回声自打断过滤、分句流式合成切分、自动挂断兜底时长估算
 */

export function normalizeCallCompareText(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/[\s\u3000,.!?;:'"`~·…—\-_()（）\[\]【】{}《》<>，。！？；：、‘’“”]/g, '')
    .trim();
}

function buildBigrams(s: string): Set<string> {
  const out = new Set<string>();
  if (s.length <= 1) {
    if (s.length === 1) out.add(s);
    return out;
  }
  for (let i = 0; i < s.length - 1; i++) {
    out.add(s.slice(i, i + 2));
  }
  return out;
}

/**
 * 判断语音识别结果是否高度疑似角色刚播放的扬声器回声，避免自打断与“自己回自己”
 */
export function isSelfEchoTranscript(
  candidateRaw: string,
  recentCharTexts: string[],
  isCurrentlySpeaking: boolean
): boolean {
  const cand = normalizeCallCompareText(candidateRaw);
  if (!cand) return true;
  if (recentCharTexts.length === 0) return false;

  const candBigrams = buildBigrams(cand);

  for (const refRaw of recentCharTexts) {
    const ref = normalizeCallCompareText(refRaw);
    if (!ref) continue;

    // 1. 短句/子串精确命中（扬声器常只被麦拾取到半句）
    if (cand.length >= 2 && ref.includes(cand)) {
      return true;
    }
    if (ref.length >= 4 && cand.includes(ref)) {
      return true;
    }

    // 2. 二元字符重合率检测（容忍语音识别 1~2 字同音误差）
    if (candBigrams.size >= 2) {
      const refBigrams = buildBigrams(ref);
      let overlap = 0;
      for (const bg of candBigrams) {
        if (refBigrams.has(bg)) overlap += 1;
      }
      const ratio = overlap / candBigrams.size;
      if (isCurrentlySpeaking && ratio >= 0.48) return true;
      if (!isCurrentlySpeaking && ratio >= 0.62) return true;
    }
  }
  return false;
}

/**
 * 将角色回复拆分为均衡的自然短句数组，实现首句秒开播 + 后续句并行预加载（类似 GPT Voice Mode 流式开口）
 */
export function splitCallReplyIntoSentences(text: string): string[] {
  const clean = (text || '').trim();
  if (!clean) return [];
  if (clean.length <= 22) return [clean];

  const rawParts = clean
    .split(/([。！？!?；;\n]+)/)
    .reduce<string[]>((acc, chunk) => {
      if (!chunk) return acc;
      if (/^[。！？!?；;\n]+$/.test(chunk)) {
        if (acc.length > 0) acc[acc.length - 1] += chunk.replace(/\n+/g, ' ');
      } else {
        const trimmed = chunk.trim();
        if (trimmed) acc.push(trimmed);
      }
      return acc;
    }, []);

  if (rawParts.length <= 1) return [clean];

  // 合并过短碎句（< 8 字），避免碎裂的 HTTP TTS 往返
  const merged: string[] = [];
  for (const part of rawParts) {
    const p = part.trim();
    if (!p) continue;
    if (merged.length > 0 && merged[merged.length - 1].length < 8) {
      merged[merged.length - 1] += p;
    } else if (p.length < 6 && merged.length > 0) {
      merged[merged.length - 1] += p;
    } else {
      merged.push(p);
    }
  }
  // 最多切 4 段即可保证极低首音延迟与连贯语气
  if (merged.length <= 4) return merged;
  return [...merged.slice(0, 3), merged.slice(3).join('')];
}

/**
 * 基于文本长度估算角色最后一句说完的兜底挂断时间（防止 TTS 被拦截时卡死 7 秒或截断长句）
 */
export function estimateHangupFallbackMs(text: string): number {
  const len = normalizeCallCompareText(text).length;
  return Math.max(2200, Math.min(12000, len * 290 + 1800));
}
