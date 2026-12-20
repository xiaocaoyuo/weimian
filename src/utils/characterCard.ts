import { CharacterCard, WorldBookEntry } from '../types';
import {
  getSoftware2dContext,
  loadDecodedImageElement,
  renderImageToCanvasSafely,
} from './storage';

const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function writeUint32BE(buf: Uint8Array, offset: number, val: number): void {
  buf[offset] = (val >>> 24) & 0xff;
  buf[offset + 1] = (val >>> 16) & 0xff;
  buf[offset + 2] = (val >>> 8) & 0xff;
  buf[offset + 3] = val & 0xff;
}

function readUint32BE(buf: Uint8Array, offset: number): number {
  return ((buf[offset] << 24) | (buf[offset + 1] << 16) | (buf[offset + 2] << 8) | buf[offset + 3]) >>> 0;
}

function utf8ToBase64(text: string): string {
  const utf8Bytes = new TextEncoder().encode(text);
  const CHUNK = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < utf8Bytes.length; i += CHUNK) {
    parts.push(String.fromCharCode(...utf8Bytes.subarray(i, i + CHUNK)));
  }
  return btoa(parts.join(''));
}

function buildTextChunk(keyword: string, asciiValue: string): Uint8Array {
  const kwBytes = new TextEncoder().encode(keyword);
  const valBytes = new TextEncoder().encode(asciiValue);
  const dataLen = kwBytes.length + 1 + valBytes.length;
  const chunk = new Uint8Array(12 + dataLen);

  writeUint32BE(chunk, 0, dataLen);
  chunk[4] = 116; // 't'
  chunk[5] = 69;  // 'E'
  chunk[6] = 88;  // 'X'
  chunk[7] = 116; // 't'
  chunk.set(kwBytes, 8);
  chunk[8 + kwBytes.length] = 0;
  chunk.set(valBytes, 8 + kwBytes.length + 1);

  const crc = crc32(chunk.subarray(4, 8 + dataLen));
  writeUint32BE(chunk, 8 + dataLen, crc);
  return chunk;
}

export function embedCharaIntoPng(pngBytes: Uint8Array, jsonString: string): Uint8Array {
  if (pngBytes.length < 16) {
    throw new Error('无效的 PNG 数据');
  }
  for (let i = 0; i < 8; i++) {
    if (pngBytes[i] !== PNG_SIGNATURE[i]) {
      throw new Error('PNG 文件头校验失败');
    }
  }

  const charaChunk = buildTextChunk('chara', utf8ToBase64(jsonString));
  const decoder = new TextDecoder('ascii');
  const outChunks: Uint8Array[] = [PNG_SIGNATURE];
  let inserted = false;
  let offset = 8;

  while (offset + 12 <= pngBytes.length) {
    const length = readUint32BE(pngBytes, offset);
    const totalChunkSize = 12 + length;
    if (offset + totalChunkSize > pngBytes.length) break;

    const type = decoder.decode(pngBytes.subarray(offset + 4, offset + 8));

    // 移除已有的 chara / ccv3 元数据块，避免重复
    if (type === 'tEXt') {
      const dataSlice = pngBytes.subarray(offset + 8, offset + 8 + length);
      const nullIdx = dataSlice.indexOf(0);
      if (nullIdx > 0) {
        const kw = decoder.decode(dataSlice.subarray(0, nullIdx)).trim().toLowerCase();
        if (kw === 'chara' || kw === 'ccv3') {
          offset += totalChunkSize;
          continue;
        }
      }
    }

    if (type === 'IEND' && !inserted) {
      outChunks.push(charaChunk);
      inserted = true;
    }

    outChunks.push(pngBytes.subarray(offset, offset + totalChunkSize));
    offset += totalChunkSize;
    if (type === 'IEND') break;
  }

  if (!inserted) {
    outChunks.push(charaChunk);
  }

  const totalLen = outChunks.reduce((sum, part) => sum + part.length, 0);
  const result = new Uint8Array(totalLen);
  let cursor = 0;
  for (const part of outChunks) {
    result.set(part, cursor);
    cursor += part.length;
  }
  return result;
}

export function buildSillyTavernV2Payload(
  char: CharacterCard,
  options?: { omitDataUrlAvatar?: boolean; extraWorldBookEntries?: WorldBookEntry[] }
): Record<string, unknown> {
  // 合并世界书页中的角色专属词条与角色卡内嵌词条（以最新编辑的词条优先，自动去重）
  const mergedMap = new Map<string, WorldBookEntry>();
  const addEntry = (entry: WorldBookEntry) => {
    if (!entry || (!entry.content && !entry.title)) return;
    const key = `${(entry.title || '').trim().toLowerCase()}::${(entry.content || '').trim().replace(/\s+/g, ' ')}`;
    mergedMap.set(key, entry);
  };
  for (const e of char.embeddedWorldBook || []) {
    addEntry(e);
  }
  for (const e of options?.extraWorldBookEntries || []) {
    addEntry(e);
  }
  const mergedEntries = Array.from(mergedMap.values());

  const embeddedEntries = mergedEntries.map((e, idx) => ({
    id: idx,
    keys: e.keywords || [],
    secondary_keys: e.secondaryKeys || [],
    comment: e.title || `条目 ${idx + 1}`,
    content: e.content || '',
    constant: Boolean(e.isConstant),
    enabled: e.enabled !== false,
    insertion_order: e.order ?? 100,
    position: e.position || 'after_char',
    selectiveLogic: e.selectiveLogic,
    case_sensitive: e.caseSensitive,
    match_whole_words: e.matchWholeWords,
    extensions: {
      depth: e.depth ?? 4,
      probability: e.probability ?? 100,
      role: e.injectionRole === 'user' ? 1 : e.injectionRole === 'assistant' ? 2 : 0,
      position: e.position || 'after_char',
      modeScope: e.modeScope || 'all',
      sticky: e.sticky ?? 0,
      cooldown: e.cooldown ?? 0,
      delay: e.delay ?? 0,
      recursive: e.recursive !== false,
      scanDepth: e.scanDepth,
    },
  }));

  const rawAvatar = char.avatarUrl || '';
  const avatarField =
    options?.omitDataUrlAvatar && rawAvatar.startsWith('data:') ? 'none' : rawAvatar || 'none';

  const weimianExt = {
    appearance: char.appearance || '',
    userNickname: char.userNickname || '你',
    catchphrase: char.catchphrase || '',
    taboos: char.taboos || '',
    statusText: char.statusText || '在线',
    gender: char.gender || 'male',
    roleplayStyle: char.roleplayStyle || 'action_brackets',
    voiceLanguage: char.voiceLanguage || 'zh-CN',
    languagePrompt: char.languagePrompt || '',
    ttsProvider: char.ttsProvider || '',
    voiceId: char.voiceId || '',
    customVoiceId: char.customVoiceId || '',
    voiceRate: char.voiceRate || '+0%',
    voicePitch: char.voicePitch || '+0Hz',
    voiceVolume: char.voiceVolume,
    avatarColor: char.avatarColor || '#5B8DEF',
    avatarText: char.avatarText || char.name?.[0] || 'TA',
    additionalNotes: char.additionalNotes || '',
    chatDisplayMode: char.chatDisplayMode || 'wechat',
    showThoughtChain: char.showThoughtChain,
    enableAmap: Boolean(char.enableAmap),
    jailbreakPrompt: char.jailbreakPrompt || '',
  };

  return {
    name: char.name || '未命名角色',
    description: char.personality || '',
    personality: char.personality || '',
    scenario: char.scenario || char.additionalNotes || '',
    first_mes: char.greeting || '',
    mes_example: char.mesExample || '',
    creatorcomment: char.creatorNotes || '',
    avatar: avatarField,
    tags: char.tags || [],
    spec: 'chara_card_v2',
    spec_version: '2.0',
    data: {
      name: char.name || '未命名角色',
      description: char.personality || '',
      personality: char.personality || '',
      scenario: char.scenario || char.additionalNotes || '',
      first_mes: char.greeting || '',
      alternate_greetings: (char.alternateGreetings || []).filter(g => g.trim()),
      mes_example: char.mesExample || '',
      system_prompt: char.systemPromptOverride || '',
      post_history_instructions: char.postHistoryInstructions || '',
      creator_notes: char.creatorNotes || '',
      tags: char.tags || [],
      avatar: avatarField,
      user_nickname: char.userNickname || '你',
      catchphrase: char.catchphrase || '',
      taboos: char.taboos || '',
      character_book:
        embeddedEntries.length > 0
          ? { name: `${char.name || '角色'}专属世界书`, entries: embeddedEntries }
          : undefined,
      extensions: {
        weimian: weimianExt,
      },
    },
  };
}

async function loadAvatarImageElement(src: string): Promise<HTMLImageElement> {
  // 对同源或 data/blob 图片直接用同步解码的 HTMLImageElement，避免 GPU ImageBitmap 首次回读污染
  if (src.startsWith('data:') || src.startsWith('blob:') || src.startsWith('/')) {
    return loadDecodedImageElement(src);
  }
  return loadDecodedImageElement(src);
}

function dataUrlToBlobFallback(dataUrl: string): Blob | null {
  try {
    const parts = dataUrl.split(',');
    if (parts.length < 2) return null;
    const mimeMatch = parts[0].match(/data:([^;]+);/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/png';
    const binary = atob(parts[1]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob && blob.size > 0) {
        resolve(blob);
        return;
      }
      const fallback = dataUrlToBlobFallback(canvas.toDataURL('image/png'));
      if (fallback) resolve(fallback);
      else reject(new Error('PNG 图像生成失败'));
    }, 'image/png');
  });
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export async function renderCharacterCardBaseCanvas(char: CharacterCard): Promise<HTMLCanvasElement> {
  if (char.avatarUrl?.trim()) {
    try {
      const src = char.avatarUrl.trim();
      const img = await loadAvatarImageElement(src);
      const srcW = Math.max(1, img.naturalWidth || img.width);
      const srcH = Math.max(1, img.naturalHeight || img.height);
      const maxEdge = 900;
      const minEdge = 480;
      const longest = Math.max(srcW, srcH);
      let scale = 1;
      if (longest > maxEdge) scale = maxEdge / longest;
      else if (longest < minEdge) scale = minEdge / longest;

      const targetW = Math.max(320, Math.round(srcW * scale));
      const targetH = Math.max(320, Math.round(srcH * scale));
      const rendered = await renderImageToCanvasSafely(img, targetW, targetH, '#ffffff');
      if (rendered.ctx && !rendered.corruptDetected) {
        return rendered.canvas;
      }

      // 兜底：若首次读取仍异常，转为 Blob URL 重新解码绘制到全新软件 Canvas
      if (src.startsWith('data:') || src.startsWith('/')) {
        let objUrl: string | null = null;
        try {
          const resp = await fetch(src);
          const blob = await resp.blob();
          objUrl = URL.createObjectURL(blob);
          const retryImg = await loadDecodedImageElement(objUrl);
          const retryRendered = await renderImageToCanvasSafely(retryImg, targetW, targetH, '#ffffff');
          if (retryRendered.ctx && !retryRendered.corruptDetected) {
            return retryRendered.canvas;
          }
        } finally {
          if (objUrl) URL.revokeObjectURL(objUrl);
        }
      }

      if (rendered.ctx) {
        return rendered.canvas;
      }
    } catch {
      // 若头像外链跨域或加载失败，自动回退绘制精致立绘封面
    }
  }

  // 无自定义头像时，生成标准 540x760 酒馆竖版封面卡片
  const canvas = document.createElement('canvas');
  const W = 540;
  const H = 760;
  canvas.width = W;
  canvas.height = H;
  const ctx = getSoftware2dContext(canvas)!;
  const accent = /^#[0-9a-fA-F]{6}$/.test(char.avatarColor || '') ? char.avatarColor : '#5B8DEF';

  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#0f172a');
  bgGrad.addColorStop(0.5, '#1e293b');
  bgGrad.addColorStop(1, '#0f172a');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // 主色调氛围光晕
  const glow = ctx.createRadialGradient(W * 0.5, H * 0.36, 20, W * 0.5, H * 0.36, 300);
  glow.addColorStop(0, `${accent}70`);
  glow.addColorStop(0.55, `${accent}24`);
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // 精致外框
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  drawRoundedRectPath(ctx, 22, 22, W - 44, H - 44, 28);
  ctx.stroke();

  // 中央圆形头像徽章
  const cx = W / 2;
  const cy = H * 0.37;
  const radius = 104;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 10, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const badgeGrad = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
  badgeGrad.addColorStop(0, accent);
  badgeGrad.addColorStop(1, '#334155');
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = badgeGrad;
  ctx.fill();

  const badgeText = (char.avatarText || char.name?.[0] || 'TA').slice(0, 2);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 68px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, cx, cy + 3);
  ctx.restore();

  // 角色名称
  const displayName = (char.name || '未命名角色').trim();
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(displayName.slice(0, 14), cx, H * 0.63);

  // 个性签名/标签摘要
  const subParts: string[] = [];
  if (char.statusText?.trim()) subParts.push(char.statusText.trim());
  if (char.tags?.length) subParts.push(char.tags.slice(0, 3).join(' · '));
  const subText = subParts.join('  |  ') || 'SillyTavern V2 Character Card';
  ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
  ctx.font = '18px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(subText.slice(0, 32), cx, H * 0.69);

  // 底部开场白预览小框
  const snippet = (char.greeting || char.personality || '').replace(/\s+/g, ' ').trim();
  if (snippet) {
    ctx.save();
    drawRoundedRectPath(ctx, 48, H * 0.74, W - 96, 108, 18);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = 'rgba(241, 245, 249, 0.88)';
    ctx.font = '16px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    const maxW = W - 136;
    const line1Chars: string[] = [];
    const line2Chars: string[] = [];
    let onLine2 = false;
    for (const ch of snippet) {
      if (!onLine2) {
        if (ctx.measureText(line1Chars.join('') + ch).width <= maxW) {
          line1Chars.push(ch);
        } else {
          onLine2 = true;
          line2Chars.push(ch);
        }
      } else if (ctx.measureText(line2Chars.join('') + ch + '…').width <= maxW) {
        line2Chars.push(ch);
      } else {
        line2Chars.push('…');
        break;
      }
    }
    ctx.fillText(line1Chars.join(''), 68, H * 0.74 + 42);
    if (line2Chars.length > 0) {
      ctx.fillText(line2Chars.join(''), 68, H * 0.74 + 72);
    }
    ctx.restore();
  }

  ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
  ctx.font = '13px "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('未眠 · TAVERN CHARACTER CARD', cx, H - 40);

  try {
    ctx.getImageData(0, 0, 2, 2);
  } catch {
    // ignore
  }

  return canvas;
}

export async function exportCharacterCardPngBlob(
  char: CharacterCard,
  extraWorldBookEntries?: WorldBookEntry[]
): Promise<Blob> {
  const canvas = await renderCharacterCardBaseCanvas(char);
  const rawBlob = await canvasToPngBlob(canvas);
  const rawBytes = new Uint8Array(await rawBlob.arrayBuffer());
  const payload = buildSillyTavernV2Payload(char, {
    omitDataUrlAvatar: true,
    extraWorldBookEntries,
  });
  const finalBytes = embedCharaIntoPng(rawBytes, JSON.stringify(payload));
  const copyBuf = new ArrayBuffer(finalBytes.byteLength);
  new Uint8Array(copyBuf).set(finalBytes);
  return new Blob([copyBuf], { type: 'image/png' });
}
