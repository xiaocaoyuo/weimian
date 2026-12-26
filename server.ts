import express from 'express';
import { listVoices } from 'edge-tts-universal';
import { createHash, randomBytes, randomInt } from 'crypto';
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';
import { inflateRawSync } from 'zlib';
import { lookup } from 'dns/promises';
import { isIP } from 'net';

const require = createRequire(import.meta.url);
interface WsClient {
  on(event: 'unexpected-response', cb: (req: unknown, res: { statusCode?: number; headers?: Record<string, string | string[] | undefined> }) => void): void;
  on(event: 'error', cb: (err: unknown) => void): void;
  on(event: 'open' | 'close', cb: () => void): void;
  on(event: 'message', cb: (data: Buffer | ArrayBuffer | Buffer[], isBinary: boolean) => void): void;
  send(data: string): void;
  close(): void;
  terminate(): void;
}
type WsConstructor = new (url: string, options?: { headers?: Record<string, string> }) => WsClient;
// Use ws bundled with edge-tts-universal so WebSocket handshake errors (like 403) reject immediately instead of hanging
const NodeWebSocket = require('ws') as WsConstructor;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const EDGE_TRUSTED_CLIENT_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const EDGE_CHROMIUM_FULL_VERSION = '143.0.3650.75';
const EDGE_SEC_MS_GEC_VERSION = `2-${EDGE_CHROMIUM_FULL_VERSION}`;
let edgeClockSkewSeconds = 0;

const EDGE_SHA256_INITIAL = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
];
const EDGE_SHA256_STATE = [
  0xfd9fbea2, 0x91243ce7, 0xbe499094, 0xcd2e1e0a,
  0x6c006f49, 0x04bd35ab, 0xfeb0a7e4, 0x03effbd2,
];
const EDGE_SHA256_SCHEDULE = [
  0xeb24bf9e, 0x1558691f, 0xa0c09ee2, 0x0cfa32ba,
  0xa622ee8c, 0xd1dd9491, 0xc0dd25a0, 0xf9e70ab6,
  0xf0c31573, 0x7058ce4e, 0x7188e606, 0x00e5ab33,
  0xd258b060, 0x72766564,
];
const EDGE_SHA256_ROUND_CONSTANTS = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
const EDGE_SHA256_ADJUSTMENT = 0xc9dc06a7;
const EDGE_SHA256_BLOCK_CONSTANTS = [
  ...EDGE_SHA256_ROUND_CONSTANTS.slice(0, 14),
  EDGE_SHA256_ADJUSTMENT,
  ...EDGE_SHA256_ROUND_CONSTANTS.slice(15),
];
const EDGE_SHA256_SIGMA0_ADJUSTMENT = 0x059c0b80;
const EDGE_SHA256_SIGMA1_ADJUSTMENT = 0x000b92c0;
const EDGE_CS64_COEFFICIENTS: ReadonlyArray<[number, number]> = [
  [0xe82e91b1, 0xb32700d0], [0x44de24c6, 0x88dff51d], [0x3beb65bc, 0x29514038], [0xc89c5933, 0xb328cbdf],
  [0x8d1ec211, 0xd405b4d5], [0x314ef5d5, 0x26e55f3c], [0xe92491b1, 0x607801c6], [0xf0a5b9d5, 0x82b2c1fb],
  [0x06064cf3, 0xfa51a3da], [0xda79fa60, 0x207cc464], [0xbed20560, 0x3c3c74f3], [0x89f9c9f8, 0xd2d14b61],
  [0x35fa38c6, 0xbb04a2c1], [0xcb49e3c6, 0xc5626167],
];
const EDGE_CS64_FACTOR = 0x82893933;
const EDGE_CS64_ADJUSTMENT0 = 0xf2f90b1a;
const EDGE_CS64_ADJUSTMENT1 = 0x0b1a0000;

const edgeRotr = (v: number, n: number) => ((v >>> n) | (v << (32 - n))) >>> 0;
const edgeRol16 = (v: number) => ((v << 16) | (v >>> 16)) >>> 0;
const edgeSigma0 = (v: number) => ((v >>> 7) ^ (v << 25) ^ (v >>> 18) ^ (v << 14) ^ (v >>> 3)) >>> 0;
const edgeSigma1 = (v: number) => ((v >>> 17) ^ (v << 15) ^ (v >>> 19) ^ (v << 13) ^ (v >>> 10)) >>> 0;

function edgeSha256Rounds(state: number[], words: number[], firstRound = 0): number[] {
  let [a, b, c, d, e, f, g, h] = state;
  const constants = firstRound === 14 ? EDGE_SHA256_BLOCK_CONSTANTS : EDGE_SHA256_ROUND_CONSTANTS;
  for (let i = firstRound; i < 64; i++) {
    const s1 = (edgeRotr(e, 6) ^ edgeRotr(e, 11) ^ edgeRotr(e, 25)) >>> 0;
    const ch = ((e & f) ^ (~e & g)) >>> 0;
    const t1 = (h + s1 + ch + constants[i] + words[i]) >>> 0;
    const s0 = (edgeRotr(a, 2) ^ edgeRotr(a, 13) ^ edgeRotr(a, 22)) >>> 0;
    const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
    const t2 = (s0 + maj) >>> 0;
    h = g;
    g = f;
    f = e;
    e = (d + t1) >>> 0;
    d = c;
    c = b;
    b = a;
    a = (t1 + t2) >>> 0;
  }
  return [a, b, c, d, e, f, g, h];
}

function edgeExpandSha256Schedule(words: number[], firstWord = 16) {
  for (let i = firstWord; i < 64; i++) {
    const s1 = edgeSigma1(words[i - 2]);
    const s0 = edgeSigma0(words[i - 15]);
    words[i] = (s1 + words[i - 7] + s0 + words[i - 16]) >>> 0;
  }
}

function edgeSha256Init(data7: Buffer): number[] {
  const words = new Array<number>(64).fill(0);
  words[14] = ((data7[0] << 16) | (data7[1] << 8) | data7[2]) >>> 0;
  words[15] = ((data7[3] << 24) | (data7[4] << 16) | (data7[5] << 8) | data7[6]) >>> 0;
  for (let i = 16; i < 30; i++) {
    let val = EDGE_SHA256_SCHEDULE[i - 16];
    if (i - 2 >= 14) {
      val = (val + (i === 16 ? (edgeSigma1(words[i - 2]) ^ EDGE_SHA256_SIGMA1_ADJUSTMENT) >>> 0 : edgeSigma1(words[i - 2]))) >>> 0;
    }
    if (i - 7 >= 14) {
      val = (val + words[i - 7]) >>> 0;
    }
    if (i - 15 >= 14) {
      val = (val + (i === 29 ? (edgeSigma0(words[i - 15]) ^ EDGE_SHA256_SIGMA0_ADJUSTMENT) >>> 0 : edgeSigma0(words[i - 15]))) >>> 0;
    }
    words[i] = val >>> 0;
  }
  words[30] =
    (edgeSigma1(words[28]) + words[23] + edgeSigma0(words[15]) + words[14] + EDGE_SHA256_ADJUSTMENT - EDGE_SHA256_ROUND_CONSTANTS[14]) >>> 0;
  edgeExpandSha256Schedule(words, 31);
  const working = edgeSha256Rounds(EDGE_SHA256_STATE, words, 14);
  return EDGE_SHA256_INITIAL.map((x, idx) => (x + working[idx]) >>> 0);
}

function edgeSha256Digest(buf: Buffer): Buffer {
  const totalBits = (57 + buf.length) * 8;
  const rem = buf.subarray(7);
  const padZeroLen = (55 - ((57 + buf.length) % 64) + 64) % 64;
  const padded = Buffer.alloc(rem.length + 1 + padZeroLen + 8);
  rem.copy(padded, 0);
  padded[rem.length] = 0x80;
  padded.writeBigUInt64BE(BigInt(totalBits), padded.length - 8);
  let state = edgeSha256Init(buf.subarray(0, 7));
  for (let off = 0; off < padded.length; off += 64) {
    const words = new Array<number>(64);
    for (let i = 0; i < 16; i++) words[i] = padded.readUInt32BE(off + i * 4);
    edgeExpandSha256Schedule(words, 16);
    const working = edgeSha256Rounds(state, words, 0);
    state = state.map((x, idx) => (x + working[idx]) >>> 0);
  }
  const out = Buffer.alloc(32);
  for (let i = 0; i < 8; i++) out.writeUInt32BE(state[i], i * 4);
  return out;
}

function edgeCs64Digest(data: Buffer, digest: Buffer): string {
  const keyA = (digest.readUInt32LE(0) | 1) >>> 0;
  const keyB = (digest.readUInt32LE(4) | 1) >>> 0;
  const factors = [Math.imul(keyA, EDGE_CS64_FACTOR) >>> 0, Math.imul(keyB, EDGE_CS64_FACTOR) >>> 0];
  const terms = EDGE_CS64_COEFFICIENTS.map(([c], idx) => Math.imul(c, factors[idx % 2]) >>> 0);
  const offsets = EDGE_CS64_COEFFICIENTS.map(([, o]) => o >>> 0);

  const prefixed = Buffer.concat([Buffer.from([0]), data]);
  const pad4 = (4 - (prefixed.length % 4)) % 4;
  const wBuf = pad4 ? Buffer.concat([prefixed, Buffer.alloc(pad4)]) : prefixed;
  const words: number[] = [];
  for (let i = 0; i < wBuf.length; i += 4) words.push(wBuf.readUInt32LE(i));
  if (words.length % 2 === 1) words.push(0);

  for (let idx = 0; idx < words.length; idx++) {
    const w = words[idx];
    let term = Math.imul(w, idx % 2 === 0 ? keyA : keyB) >>> 0;
    let off = Math.imul(edgeRol16(w), idx % 2 === 0 ? 0xef0569fb : 0xc31713db) >>> 0;
    if (idx === 0) {
      term = (term + Math.imul(EDGE_CS64_ADJUSTMENT0, factors[0])) >>> 0;
      off = (off + EDGE_CS64_ADJUSTMENT1) >>> 0;
    }
    terms.push(term);
    offsets.push(off);
  }

  let swapAcc = 0;
  let swapLast = 0;
  let state = 0;
  let acc = 0;
  for (let i = 0; i < terms.length; i += 2) {
    const x = terms[i];
    const y = terms[i + 1];
    let t = edgeRol16((offsets[i] + x) >>> 0);
    let q = Math.imul(t, 0x76f50f34) >>> 0;
    swapAcc = (swapAcc + Math.imul(edgeRol16(q), 0xc3efea97) + q) >>> 0;

    t = edgeRol16((offsets[i + 1] + y) >>> 0);
    q = Math.imul(t, 0x1881ce3c) >>> 0;
    swapLast = (Math.imul(edgeRol16(q), 0x35bd1ec9) + q) >>> 0;
    swapAcc = (swapAcc + swapLast) >>> 0;

    state = (Math.imul(state, keyA) + x) >>> 0;
    state = Math.imul(edgeRol16(state), 0xcf98b111) >>> 0;
    state = Math.imul(edgeRol16(state), 0x87085b9f) >>> 0;
    state = Math.imul(edgeRol16(state), 0x12ceb96d) >>> 0;
    state = Math.imul(edgeRol16(state), 0x257e1d83) >>> 0;
    acc = (acc + state) >>> 0;

    t = (Math.imul(state, keyB) + y) >>> 0;
    t = Math.imul(edgeRol16(t), 0xa27416f5) >>> 0;
    t = Math.imul(edgeRol16(t), 0xd38396ff) >>> 0;
    state = Math.imul(edgeRol16(Math.imul(edgeRol16(t), 0x7c932b89) >>> 0), 0xbfa49f69) >>> 0;
    acc = (acc + state) >>> 0;
  }

  const out = Buffer.alloc(8);
  out.writeUInt32LE((swapLast ^ state) >>> 0, 0);
  out.writeUInt32LE((swapAcc ^ acc) >>> 0, 4);
  return out.toString('hex').toUpperCase();
}

function generateEdgeSecMsGec(clockSkewSeconds = edgeClockSkewSeconds): string {
  const WIN_EPOCH = 11644473600;
  let ticks = Math.floor(Date.now() / 1000 + clockSkewSeconds) + WIN_EPOCH;
  ticks -= ticks % 300;
  const bigTicks = BigInt(ticks) * 10000000n;
  const data = Buffer.from(`${bigTicks.toString()}${EDGE_TRUSTED_CLIENT_TOKEN}`, 'ascii');
  const digest = edgeSha256Digest(data);
  const cs64 = edgeCs64Digest(data, digest);
  return `${cs64}-${digest.toString('hex').toUpperCase()}`;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function synthesizeEdgeTtsBuffer(
  text: string,
  voice: string,
  rate = '+0%',
  pitch = '+0Hz',
  volume = '+0%',
  timeoutMs = 7000
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const connId = randomBytes(16).toString('hex');
    const muid = randomBytes(16).toString('hex').toUpperCase();
    const secMsGec = generateEdgeSecMsGec();
    const wssUrl =
      `wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1` +
      `?TrustedClientToken=${EDGE_TRUSTED_CLIENT_TOKEN}` +
      `&Sec-MS-GEC=${secMsGec}` +
      `&Sec-MS-GEC-Version=${EDGE_SEC_MS_GEC_VERSION}` +
      `&ConnectionId=${connId}`;

    let settled = false;
    const chunks: Buffer[] = [];
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try { ws.terminate(); } catch { /* ignore */ }
        reject(new Error('EdgeTTS 响应超时'));
      }
    }, timeoutMs);

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ws.close(); } catch { /* ignore */ }
      if (err) {
        reject(err);
      } else if (chunks.length === 0) {
        reject(new Error('EdgeTTS 未返回音频数据'));
      } else {
        resolve(Buffer.concat(chunks));
      }
    };

    const ws = new NodeWebSocket(wssUrl, {
      headers: {
        Pragma: 'no-cache',
        'Cache-Control': 'no-cache',
        Origin: 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
        'Accept-Encoding': 'gzip, deflate, br, zstd',
        'Accept-Language': 'en-US,en;q=0.9',
        Cookie: `muid=${muid};`,
      },
    });

    ws.on('unexpected-response', (_req, res) => {
      const serverDateHeader = res.headers?.date || res.headers?.Date;
      const serverDateStr = Array.isArray(serverDateHeader) ? serverDateHeader[0] : serverDateHeader;
      if (serverDateStr) {
        const parsedMs = Date.parse(serverDateStr);
        if (Number.isFinite(parsedMs)) {
          edgeClockSkewSeconds = parsedMs / 1000 - Date.now() / 1000;
        }
      }
      finish(new Error(`EdgeTTS 上游拒绝连接 (HTTP ${res.statusCode || 403})`));
    });

    ws.on('error', err => {
      finish(err instanceof Error ? err : new Error(String(err)));
    });

    ws.on('open', () => {
      const ts = new Date().toUTCString().replace('GMT', 'GMT+0000 (Coordinated Universal Time)');
      ws.send(
        `X-Timestamp:${ts}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n` +
          `{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n`
      );
      const ssml =
        `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'>` +
        `<voice name='${escapeXml(voice)}'>` +
        `<prosody pitch='${escapeXml(pitch)}' rate='${escapeXml(rate)}' volume='${escapeXml(volume)}'>` +
        `${escapeXml(text)}` +
        `</prosody></voice></speak>`;
      const reqId = randomBytes(16).toString('hex');
      ws.send(
        `X-RequestId:${reqId}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${ts}Z\r\nPath:ssml\r\n\r\n${ssml}`
      );
    });

    ws.on('message', (data, isBinary) => {
      if (!isBinary) {
        const textMsg = data.toString();
        if (textMsg.includes('Path:turn.end')) {
          finish();
        }
        return;
      }
      const buf = Buffer.isBuffer(data)
        ? data
        : Array.isArray(data)
          ? Buffer.concat(data)
          : Buffer.from(data);
      if (buf.length < 2) return;
      const headerLen = buf.readUInt16BE(0);
      if (headerLen + 2 <= buf.length) {
        const headerStr = buf.subarray(2, 2 + headerLen).toString('utf-8');
        if (headerStr.includes('Path:audio')) {
          const audioPart = buf.subarray(2 + headerLen);
          if (audioPart.length > 0) chunks.push(audioPart);
        }
      }
    });

    ws.on('close', () => {
      if (!settled) finish();
    });
  });
}

interface CachedVoice {
  Name: string;
  ShortName: string;
  Gender: string;
  Locale: string;
  FriendlyName: string;
  LocalName?: string;
}

const FALLBACK_EDGE_VOICES: CachedVoice[] = [
  { Name: 'Microsoft Server Speech Text to Speech Voice (zh-CN, XiaoxiaoNeural)', ShortName: 'zh-CN-XiaoxiaoNeural', Gender: 'Female', Locale: 'zh-CN', FriendlyName: '晓晓 · 温暖女声 (zh-CN)', LocalName: '晓晓' },
  { Name: 'Microsoft Server Speech Text to Speech Voice (zh-CN, YunxiNeural)', ShortName: 'zh-CN-YunxiNeural', Gender: 'Male', Locale: 'zh-CN', FriendlyName: '云希 · 清朗青年男声 (zh-CN)', LocalName: '云希' },
  { Name: 'Microsoft Server Speech Text to Speech Voice (zh-CN, YunjianNeural)', ShortName: 'zh-CN-YunjianNeural', Gender: 'Male', Locale: 'zh-CN', FriendlyName: '云健 · 沉稳磁性男声 (zh-CN)', LocalName: '云健' },
  { Name: 'Microsoft Server Speech Text to Speech Voice (zh-CN, XiaoyiNeural)', ShortName: 'zh-CN-XiaoyiNeural', Gender: 'Female', Locale: 'zh-CN', FriendlyName: '晓伊 · 甜美灵动女声 (zh-CN)', LocalName: '晓伊' },
  { Name: 'Microsoft Server Speech Text to Speech Voice (zh-CN, YunxiaNeural)', ShortName: 'zh-CN-YunxiaNeural', Gender: 'Male', Locale: 'zh-CN', FriendlyName: '云夏 · 少年感 (zh-CN)', LocalName: '云夏' },
  { Name: 'Microsoft Server Speech Text to Speech Voice (zh-CN, YunyangNeural)', ShortName: 'zh-CN-YunyangNeural', Gender: 'Male', Locale: 'zh-CN', FriendlyName: '云扬 · 成熟播音男声 (zh-CN)', LocalName: '云扬' },
  { Name: 'Microsoft Server Speech Text to Speech Voice (zh-CN-liaoning, XiaobeiNeural)', ShortName: 'zh-CN-liaoning-XiaobeiNeural', Gender: 'Female', Locale: 'zh-CN-liaoning', FriendlyName: '晓北 · 东北俏皮女声 (zh-CN)', LocalName: '晓北' },
  { Name: 'Microsoft Server Speech Text to Speech Voice (zh-CN-shaanxi, XiaoniNeural)', ShortName: 'zh-CN-shaanxi-XiaoniNeural', Gender: 'Female', Locale: 'zh-CN-shaanxi', FriendlyName: '晓妮 · 陕西女声 (zh-CN)', LocalName: '晓妮' },
  { Name: 'Microsoft Server Speech Text to Speech Voice (zh-TW, HsiaoChenNeural)', ShortName: 'zh-TW-HsiaoChenNeural', Gender: 'Female', Locale: 'zh-TW', FriendlyName: '曉臻 · 温柔台湾女声 (zh-TW)', LocalName: '曉臻' },
  { Name: 'Microsoft Server Speech Text to Speech Voice (zh-TW, YunJheNeural)', ShortName: 'zh-TW-YunJheNeural', Gender: 'Male', Locale: 'zh-TW', FriendlyName: '雲哲 · 台湾男声 (zh-TW)', LocalName: '雲哲' },
  { Name: 'Microsoft Server Speech Text to Speech Voice (zh-HK, HiuMaanNeural)', ShortName: 'zh-HK-HiuMaanNeural', Gender: 'Female', Locale: 'zh-HK', FriendlyName: '曉曼 · 粤语女声 (zh-HK)', LocalName: '曉曼' },
  { Name: 'Microsoft Server Speech Text to Speech Voice (zh-HK, WanLungNeural)', ShortName: 'zh-HK-WanLungNeural', Gender: 'Male', Locale: 'zh-HK', FriendlyName: '雲龍 · 粤语男声 (zh-HK)', LocalName: '雲龍' },
  { Name: 'Microsoft Server Speech Text to Speech Voice (en-US, JennyNeural)', ShortName: 'en-US-JennyNeural', Gender: 'Female', Locale: 'en-US', FriendlyName: 'Jenny · Natural Female (en-US)' },
  { Name: 'Microsoft Server Speech Text to Speech Voice (en-US, GuyNeural)', ShortName: 'en-US-GuyNeural', Gender: 'Male', Locale: 'en-US', FriendlyName: 'Guy · Natural Male (en-US)' },
  { Name: 'Microsoft Server Speech Text to Speech Voice (de-DE, KatjaNeural)', ShortName: 'de-DE-KatjaNeural', Gender: 'Female', Locale: 'de-DE', FriendlyName: 'Katja · Deutsch Weiblich (de-DE)' },
  { Name: 'Microsoft Server Speech Text to Speech Voice (de-DE, ConradNeural)', ShortName: 'de-DE-ConradNeural', Gender: 'Male', Locale: 'de-DE', FriendlyName: 'Conrad · Deutsch Männlich (de-DE)' },
  { Name: 'Microsoft Server Speech Text to Speech Voice (ja-JP, NanamiNeural)', ShortName: 'ja-JP-NanamiNeural', Gender: 'Female', Locale: 'ja-JP', FriendlyName: 'Nanami · 日本語女性 (ja-JP)' },
  { Name: 'Microsoft Server Speech Text to Speech Voice (ja-JP, KeitaNeural)', ShortName: 'ja-JP-KeitaNeural', Gender: 'Male', Locale: 'ja-JP', FriendlyName: 'Keita · 日本語男性 (ja-JP)' },
  { Name: 'Microsoft Server Speech Text to Speech Voice (ko-KR, SunHiNeural)', ShortName: 'ko-KR-SunHiNeural', Gender: 'Female', Locale: 'ko-KR', FriendlyName: 'SunHi · 한국어 여성 (ko-KR)' },
  { Name: 'Microsoft Server Speech Text to Speech Voice (ko-KR, InJoonNeural)', ShortName: 'ko-KR-InJoonNeural', Gender: 'Male', Locale: 'ko-KR', FriendlyName: 'InJoon · 한국어 남성 (ko-KR)' },
  { Name: 'Microsoft Server Speech Text to Speech Voice (fr-FR, DeniseNeural)', ShortName: 'fr-FR-DeniseNeural', Gender: 'Female', Locale: 'fr-FR', FriendlyName: 'Denise · Français Femme (fr-FR)' },
  { Name: 'Microsoft Server Speech Text to Speech Voice (fr-FR, HenriNeural)', ShortName: 'fr-FR-HenriNeural', Gender: 'Male', Locale: 'fr-FR', FriendlyName: 'Henri · Français Homme (fr-FR)' },
  { Name: 'Microsoft Server Speech Text to Speech Voice (es-ES, ElviraNeural)', ShortName: 'es-ES-ElviraNeural', Gender: 'Female', Locale: 'es-ES', FriendlyName: 'Elvira · Español Mujer (es-ES)' },
  { Name: 'Microsoft Server Speech Text to Speech Voice (es-ES, AlvaroNeural)', ShortName: 'es-ES-AlvaroNeural', Gender: 'Male', Locale: 'es-ES', FriendlyName: 'Alvaro · Español Hombre (es-ES)' },
  { Name: 'Microsoft Server Speech Text to Speech Voice (ru-RU, SvetlanaNeural)', ShortName: 'ru-RU-SvetlanaNeural', Gender: 'Female', Locale: 'ru-RU', FriendlyName: 'Svetlana · Русский женский (ru-RU)' },
  { Name: 'Microsoft Server Speech Text to Speech Voice (ru-RU, DmitryNeural)', ShortName: 'ru-RU-DmitryNeural', Gender: 'Male', Locale: 'ru-RU', FriendlyName: 'Dmitry · Русский мужской (ru-RU)' },
];

const FALLBACK_MINIMAX_VOICES = [
  { voice_id: 'male-qn-qingse', voice_name: '青涩青年音色', category: 'system' },
  { voice_id: 'male-qn-jingying', voice_name: '精英青年音色', category: 'system' },
  { voice_id: 'male-qn-badao', voice_name: '霸道青年音色', category: 'system' },
  { voice_id: 'male-qn-daxuesheng', voice_name: '青年大学生音色', category: 'system' },
  { voice_id: 'female-shaonv', voice_name: '少女音色', category: 'system' },
  { voice_id: 'female-yujie', voice_name: '御姐音色', category: 'system' },
  { voice_id: 'female-chengshu', voice_name: '成熟女性音色', category: 'system' },
  { voice_id: 'female-tianmei', voice_name: '甜美女性音色', category: 'system' },
  { voice_id: 'presenter_male', voice_name: '男性主持人', category: 'system' },
  { voice_id: 'presenter_female', voice_name: '女性主持人', category: 'system' },
  { voice_id: 'audiobook_male_1', voice_name: '男性有声书1', category: 'system' },
  { voice_id: 'audiobook_male_2', voice_name: '男性有声书2', category: 'system' },
  { voice_id: 'audiobook_female_1', voice_name: '女性有声书1', category: 'system' },
  { voice_id: 'audiobook_female_2', voice_name: '女性有声书2', category: 'system' },
  { voice_id: 'clever_boy', voice_name: '聪明男童', category: 'system' },
  { voice_id: 'cute_boy', voice_name: '可爱男童', category: 'system' },
  { voice_id: 'lovely_girl', voice_name: '萌萌女童', category: 'system' },
  { voice_id: 'junlang_nanyou', voice_name: '俊朗男友', category: 'system' },
  { voice_id: 'chunzhen_xuedi', voice_name: '纯真学弟', category: 'system' },
  { voice_id: 'lengdan_xiongzhang', voice_name: '冷淡学长', category: 'system' },
  { voice_id: 'badao_shaoye', voice_name: '霸道少爷', category: 'system' },
  { voice_id: 'tianxin_xiaomei', voice_name: '甜心小美', category: 'system' },
  { voice_id: 'qiaopi_mengmei', voice_name: '俏皮萌妹', category: 'system' },
  { voice_id: 'wumei_yujie', voice_name: '妩媚御姐', category: 'system' },
  { voice_id: 'diadia_xuemei', voice_name: '嗲嗲学妹', category: 'system' },
  { voice_id: 'danya_xuejie', voice_name: '淡雅学姐', category: 'system' },
  { voice_id: 'Santa_Claus', voice_name: 'Santa Claus', category: 'system' },
  { voice_id: 'Grinch', voice_name: 'Grinch', category: 'system' },
  { voice_id: 'Rudolph', voice_name: 'Rudolph', category: 'system' },
  { voice_id: 'Arnold', voice_name: 'Arnold', category: 'system' },
  { voice_id: 'Charming_Santa', voice_name: 'Charming Santa', category: 'system' },
  { voice_id: 'Charming_Lady', voice_name: 'Charming Lady', category: 'system' },
  { voice_id: 'Sweet_Girl', voice_name: 'Sweet Girl', category: 'system' },
  { voice_id: 'Cute_Elf', voice_name: 'Cute Elf', category: 'system' },
  { voice_id: 'Attractive_Girl', voice_name: 'Attractive Girl', category: 'system' },
  { voice_id: 'Serene_Woman', voice_name: 'Serene Woman', category: 'system' },
];

const MINIMAX_MODELS = [
  { id: 'speech-2.8-hd', name: 'speech-2.8-hd (旗舰高音质)' },
  { id: 'speech-2.8-turbo', name: 'speech-2.8-turbo (旗舰极速)' },
  { id: 'speech-2.6-hd', name: 'speech-2.6-hd (最新高音质)' },
  { id: 'speech-2.6-turbo', name: 'speech-2.6-turbo (最新极速)' },
  { id: 'speech-02-hd', name: 'speech-02-hd (高音质旗舰)' },
  { id: 'speech-02-turbo', name: 'speech-02-turbo (低延迟极速)' },
  { id: 'speech-01-hd', name: 'speech-01-hd (经典高清)' },
  { id: 'speech-01-turbo', name: 'speech-01-turbo (经典极速)' },
  { id: 'speech-01-240228', name: 'speech-01-240228' },
];

let cachedEdgeVoices: CachedVoice[] | null = null;
let cachedEdgeVoicesAt = 0;
let edgeWsBlockedUntil = 0;

function mapVoiceToLangTag(voice: string): string {
  const v = voice.toLowerCase();
  if (v.startsWith('zh-tw')) return 'zh-TW';
  if (v.startsWith('zh-hk')) return 'yue';
  if (v.startsWith('zh-')) return 'zh-CN';
  if (v.startsWith('ja-')) return 'ja';
  if (v.startsWith('ko-')) return 'ko';
  if (v.startsWith('fr-')) return 'fr';
  if (v.startsWith('de-')) return 'de';
  if (v.startsWith('es-')) return 'es';
  if (v.startsWith('ru-')) return 'ru';
  if (v.startsWith('en-')) return 'en';
  return 'zh-CN';
}

function resolveVoiceXmlLocale(voice: string): string {
  const parts = voice.split('-');
  if (parts.length >= 2) {
    return `${parts[0]}-${parts[1]}`;
  }
  return 'zh-CN';
}

function resolveVoiceGender(voice: string): 'Male' | 'Female' {
  const found = (cachedEdgeVoices || FALLBACK_EDGE_VOICES).find(
    v => v.ShortName.toLowerCase() === voice.toLowerCase() || v.Name.toLowerCase() === voice.toLowerCase()
  );
  if (found?.Gender === 'Male') return 'Male';
  if (found?.Gender === 'Female') return 'Female';
  if (/(yunxi|yunjian|yunyang|yunxia|yunfeng|yunhao|yunze|yunjhe|wanlung|keita|guy|andrew|brian|christopher|eric|roger|steffan|ryan|davis|tony|jason|male|man|boy)/i.test(voice)) {
    return 'Male';
  }
  return 'Female';
}

interface BingTranslatorSession {
  origin: string;
  ig: string;
  key: string;
  token: string;
  iid: string;
  cookies: string;
  fetchedAt: number;
}

let cachedBingSession: BingTranslatorSession | null = null;

async function getBingTranslatorSession(forceRefresh = false): Promise<BingTranslatorSession> {
  if (!forceRefresh && cachedBingSession && Date.now() - cachedBingSession.fetchedAt < 1000 * 60 * 20) {
    return cachedBingSession;
  }
  const page = await fetch('https://www.bing.com/translator', {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
      'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    },
  });
  let origin = 'https://www.bing.com';
  try {
    origin = new URL(page.url).origin;
  } catch {
    // keep default
  }
  const html = await page.text();
  const cookies = (page.headers.getSetCookie ? page.headers.getSetCookie() : [])
    .map(c => c.split(';')[0])
    .join('; ');
  const ig = html.match(/IG:"([^"]+)"/)?.[1];
  const rawArr = html.match(/params_AbusePreventionHelper\s*=\s*\[(\d+),"([^"]+)"/);
  const key = rawArr?.[1];
  const token = rawArr?.[2];
  const iid = html.match(/data-iid="([^"]+)"/)?.[1] || 'translator.5023';
  if (!ig || !key || !token) {
    throw new Error('Bing Neural 令牌获取失败');
  }
  cachedBingSession = { origin, ig, key, token, iid, cookies, fetchedAt: Date.now() };
  return cachedBingSession;
}

async function synthesizeBingNeuralMp3(
  text: string,
  voice: string,
  rate = '+0%',
  pitch = '+0Hz'
): Promise<Buffer> {
  const chunks = splitTtsChunks(text, 160);
  if (chunks.length === 0) throw new Error('文本内容为空');

  const locale = resolveVoiceXmlLocale(voice);
  const gender = resolveVoiceGender(voice);
  const safeRate = rate === '+0%' ? '-0.00%' : rate;
  const safePitch = pitch === '+0Hz' ? '0Hz' : pitch;

  let session = await getBingTranslatorSession(false);
  const buffers: Buffer[] = [];

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const ssml =
      `<speak version='1.0' xml:lang='${escapeXml(locale)}'>` +
      `<voice xml:lang='${escapeXml(locale)}' xml:gender='${gender}' name='${escapeXml(voice)}'>` +
      `<prosody rate='${escapeXml(safeRate)}' pitch='${escapeXml(safePitch)}'>${escapeXml(chunk)}</prosody>` +
      `</voice></speak>`;

    const plainSsml =
      `<speak version='1.0' xml:lang='${escapeXml(locale)}'>` +
      `<voice xml:lang='${escapeXml(locale)}' xml:gender='${gender}' name='${escapeXml(voice)}'>` +
      `${escapeXml(chunk)}` +
      `</voice></speak>`;

    const sendReq = async (sess: BingTranslatorSession, ssmlBody: string) => {
      return fetch(`${sess.origin}/tfettts?isVertical=1&&IG=${encodeURIComponent(sess.ig)}&IID=${encodeURIComponent(sess.iid)}.${i + 1}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
          'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
          Referer: `${sess.origin}/translator`,
          Origin: sess.origin,
          ...(sess.cookies ? { Cookie: sess.cookies } : {}),
        },
        body: new URLSearchParams({
          ssml: ssmlBody,
          token: sess.token,
          key: sess.key,
        }).toString(),
      });
    };

    let r = await sendReq(session, ssml);
    let ct = r.headers.get('content-type') || '';
    if (!r.ok || !ct.includes('audio')) {
      session = await getBingTranslatorSession(true);
      r = await sendReq(session, ssml);
      ct = r.headers.get('content-type') || '';
    }
    if (!r.ok || !ct.includes('audio')) {
      r = await sendReq(session, plainSsml);
      ct = r.headers.get('content-type') || '';
    }
    if (!r.ok || !ct.includes('audio')) {
      throw new Error(`Bing Neural 返回异常 (HTTP ${r.status})`);
    }
    const ab = await r.arrayBuffer();
    if (ab.byteLength > 0) {
      buffers.push(Buffer.from(ab));
    }
  }
  if (buffers.length === 0) throw new Error('未获取到音频数据');
  return Buffer.concat(buffers);
}

function splitTtsChunks(text: string, maxLen = 180): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  if (normalized.length <= maxLen) return [normalized];

  const segments = normalized.split(/(?<=[。！？!?；;\n,.，、])\s*/);
  const chunks: string[] = [];
  let current = '';

  for (const seg of segments) {
    if (!seg) continue;
    if (current.length + seg.length <= maxLen) {
      current += seg;
    } else {
      if (current) chunks.push(current.trim());
      if (seg.length <= maxLen) {
        current = seg;
      } else {
        for (let i = 0; i < seg.length; i += maxLen) {
          chunks.push(seg.slice(i, i + maxLen));
        }
        current = '';
      }
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

function mapVoiceToYoudaoLang(voice: string): string {
  const v = voice.toLowerCase();
  if (v.startsWith('ja-')) return 'jap';
  if (v.startsWith('ko-')) return 'ko';
  if (v.startsWith('fr-')) return 'fr';
  if (v.startsWith('de-')) return 'de';
  if (v.startsWith('es-')) return 'es';
  if (v.startsWith('en-')) return 'eng';
  return 'zh';
}

async function synthesizeYoudaoFallbackMp3(text: string, voice: string): Promise<Buffer> {
  const le = mapVoiceToYoudaoLang(voice);
  const chunks = splitTtsChunks(text, 160);
  if (chunks.length === 0) throw new Error('文本内容为空');

  const buffers: Buffer[] = [];
  for (const chunk of chunks) {
    const url = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(chunk)}&le=${encodeURIComponent(le)}&type=2`;
    const r = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36',
      },
    });
    const ct = r.headers.get('content-type') || '';
    if (!r.ok || ct.includes('text/html') || ct.includes('application/json')) {
      throw new Error(`Youdao TTS HTTP ${r.status}`);
    }
    const ab = await r.arrayBuffer();
    if (ab.byteLength > 100) {
      buffers.push(Buffer.from(ab));
    }
  }
  if (buffers.length === 0) throw new Error('Youdao 未获取到音频数据');
  return Buffer.concat(buffers);
}

async function synthesizeFreeFallbackMp3(text: string, voice: string): Promise<Buffer> {
  const tl = mapVoiceToLangTag(voice);
  const chunks = splitTtsChunks(text, 180);
  if (chunks.length === 0) throw new Error('文本内容为空');

  const buffers: Buffer[] = [];
  for (const chunk of chunks) {
    const url =
      `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(chunk)}` +
      `&tl=${encodeURIComponent(tl)}&client=tw-ob`;
    const r = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36',
      },
    });
    if (!r.ok) {
      throw new Error(`Google TTS HTTP ${r.status}`);
    }
    const ab = await r.arrayBuffer();
    if (ab.byteLength > 100) {
      buffers.push(Buffer.from(ab));
    }
  }
  if (buffers.length === 0) throw new Error('Google TTS 未获取到音频数据');
  return Buffer.concat(buffers);
}

function extractMinimaxBaseHost(endpoint?: string): string {
  const raw = (endpoint || '').trim();
  if (!raw) return 'https://api.minimax.chat';
  try {
    const withProto = raw.startsWith('http') ? raw : `https://${raw}`;
    const u = new URL(withProto);
    return `${u.protocol}//${u.host}`;
  } catch {
    return 'https://api.minimax.chat';
  }
}

async function startServer() {
  const app = express();

  app.use('/api', (req, res, next) => {
    if (req.path === '/health') return next();
    const startMs = Date.now();
    res.on('finish', () => {
      const elapsed = Date.now() - startMs;
      console.log(`[API] ${req.method} /api${req.path} -> ${res.statusCode} (${elapsed}ms)`);
    });
    next();
  });

  const BACKUP_RELAY_TTL_MS = 15 * 60 * 1000;
  const BACKUP_RELAY_MAX_ITEMS = 12;
  const BACKUP_CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const backupRelayStore = new Map<
    string,
    { json: string; filename: string; createdAt: number; expiresAt: number }
  >();

  const purgeExpiredBackupRelays = () => {
    const now = Date.now();
    for (const [k, v] of backupRelayStore.entries()) {
      if (v.expiresAt <= now) {
        backupRelayStore.delete(k);
      }
    }
  };

  app.post('/api/backup/relay', express.json({ limit: '45mb' }), (req, res) => {
    try {
      purgeExpiredBackupRelays();
      const body = req.body as { payload?: unknown; filename?: unknown } | undefined;
      const rawPayload = body && typeof body === 'object' && 'payload' in body ? body.payload : req.body;
      if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) {
        return res.status(400).json({ error: '无效的备份数据格式' });
      }
      const record = rawPayload as Record<string, unknown>;
      const hasBackupShape =
        'characters' in record ||
        'messages' in record ||
        'userProfile' in record ||
        'apiConfig' in record ||
        'worldBook' in record ||
        'moments' in record;
      if (!hasBackupShape) {
        return res.status(400).json({ error: '备份内容缺少核心数据结构' });
      }

      const jsonStr = JSON.stringify(rawPayload);
      if (jsonStr.length > 44 * 1024 * 1024) {
        return res.status(413).json({ error: '备份体积过大，建议先清理部分聊天大图后再迁移' });
      }

      if (backupRelayStore.size >= BACKUP_RELAY_MAX_ITEMS) {
        const oldestKey = backupRelayStore.keys().next().value;
        if (oldestKey) backupRelayStore.delete(oldestKey);
      }

      let code = '';
      for (let attempt = 0; attempt < 10; attempt++) {
        let candidate = '';
        for (let i = 0; i < 6; i++) {
          candidate += BACKUP_CODE_CHARS[randomInt(BACKUP_CODE_CHARS.length)];
        }
        if (!backupRelayStore.has(candidate)) {
          code = candidate;
          break;
        }
      }
      if (!code) {
        return res.status(503).json({ error: '生成转移码失败，请稍后重试' });
      }

      const rawName = typeof body?.filename === 'string' ? body.filename.trim() : '';
      const safeFilename = (rawName || `weimian_backup_${Date.now()}.json`).replace(/[\\/:*?"<>|\r\n]/g, '_');
      const now = Date.now();
      const expiresAt = now + BACKUP_RELAY_TTL_MS;
      backupRelayStore.set(code, {
        json: jsonStr,
        filename: safeFilename.endsWith('.json') ? safeFilename : `${safeFilename}.json`,
        createdAt: now,
        expiresAt,
      });

      return res.json({
        ok: true,
        code,
        filename: safeFilename,
        expiresAt,
        sizeBytes: Buffer.byteLength(jsonStr, 'utf8'),
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: `生成转移码失败: ${msg}` });
    }
  });

  app.get('/api/backup/relay/:code', (req, res) => {
    purgeExpiredBackupRelays();
    const code = String(req.params.code || '')
      .trim()
      .toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) {
      return res.status(400).json({ error: '请输入 6 位字母或数字转移码' });
    }
    const entry = backupRelayStore.get(code);
    if (!entry) {
      return res.status(404).json({ error: '转移码不存在或已过期（有效期 15 分钟）' });
    }

    if (req.query.download === '1') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="weimian_backup.json"; filename*=UTF-8''${encodeURIComponent(entry.filename)}`
      );
      res.setHeader('Cache-Control', 'no-store');
      return res.send(entry.json);
    }

    try {
      return res.json({
        ok: true,
        filename: entry.filename,
        expiresAt: entry.expiresAt,
        data: JSON.parse(entry.json),
      });
    } catch {
      return res.status(500).json({ error: '中转备份解析失败' });
    }
  });

  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // 0.5 轻量多语种翻译代理（用于非简体中文消息长按翻译兜底：支持英语/粤语/繁体/德/法/日/韩/西/俄等全语种）
  app.post('/api/translate', async (req, res) => {
    try {
      const { text, sourceLang } = req.body || {};
      const clean = String(text || '').trim();
      if (!clean) {
        return res.status(400).json({ error: '待翻译文本不能为空' });
      }
      let sl = 'auto';
      if (sourceLang === 'zh-HK') sl = 'yue';
      else if (sourceLang === 'zh-TW') sl = 'zh-TW';
      else if (typeof sourceLang === 'string' && sourceLang !== 'auto') {
        sl = sourceLang.split('-')[0] || 'auto';
      }

      const norm = (s: string) => s.replace(/[\s\p{P}\p{S}]+/gu, '').toLowerCase();
      const sourceHasForeign =
        /[A-Za-zÀ-ÖØ-öø-ÿ]{2,}|[\u3040-\u30ff\uac00-\ud7af\u0400-\u04ff\u0600-\u06ff\u0e00-\u0e7f]/.test(
          clean
        );
      const isGoodZh = (candidate: string): boolean => {
        const t = candidate.trim();
        if (!t || /MYMEMORY WARNING/i.test(t)) return false;
        const hanCount = (t.match(/[\u4e00-\u9fff]/g) || []).length;
        if (hanCount === 0) return false;
        if (norm(t) && norm(t) === norm(clean)) return false;
        if (sourceHasForeign) {
          const latinChars = (t.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) || []).length;
          const latinWords = (t.match(/[A-Za-zÀ-ÖØ-öø-ÿ]{2,}/g) || []).length;
          if (latinWords >= 2 && latinChars > hanCount * 2) return false;
        }
        return true;
      };

      const fetchGtx = async (srcLang: string): Promise<string> => {
        const gtxUrl =
          `https://translate.googleapis.com/translate_a/single?client=gtx` +
          `&sl=${encodeURIComponent(srcLang)}&tl=zh-CN&dt=t&q=${encodeURIComponent(clean)}`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 9000);
        try {
          const r = await fetch(gtxUrl, {
            signal: controller.signal,
            headers: { 'User-Agent': 'Mozilla/5.0' },
          });
          if (!r.ok) return '';
          const data = await r.json().catch(() => null);
          const segments = Array.isArray(data?.[0]) ? data[0] : [];
          return segments
            .map((seg: unknown) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
            .join('')
            .trim();
        } finally {
          clearTimeout(timer);
        }
      };

      // 1) 主通道：Google 翻译免 Key 代理（强制目标语言 zh-CN）
      try {
        const primary = await fetchGtx(sl);
        if (isGoodZh(primary)) {
          return res.json({ translatedText: primary });
        }
        if (sl !== 'auto') {
          const autoRetry = await fetchGtx('auto');
          if (isGoodZh(autoRetry)) {
            return res.json({ translatedText: autoRetry });
          }
        }
      } catch {
        // fall through to MyMemory fallback
      }

      // 2) 备选通道：MyMemory 免费多语种翻译（当直连受限或语种为外语时兜底）
      try {
        const detectMmSource = (): string => {
          if (sl === 'yue' || sl === 'zh-TW') return 'zh-TW';
          if (sl !== 'auto' && sl !== 'zh') return sl;
          if (/[\u3040-\u30ff]/.test(clean)) return 'ja';
          if (/[\uac00-\ud7af]/.test(clean)) return 'ko';
          if (/[\u0400-\u04ff]/.test(clean)) return 'ru';
          if (/[\u0600-\u06ff]/.test(clean)) return 'ar';
          if (/[\u0e00-\u0e7f]/.test(clean)) return 'th';
          if (!/[A-Za-zÀ-ÖØ-öø-ÿ]{2,}/.test(clean) && /[\u4e00-\u9fff]/.test(clean)) {
            return 'zh-TW';
          }
          return 'en';
        };
        const mmSource = detectMmSource();
        const mmUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(clean.slice(0, 480))}&langpair=${encodeURIComponent(mmSource)}|zh-CN`;
        const mmRes = await fetch(mmUrl, { headers: { 'User-Agent': 'WeimianCompanion/1.0' } });
        if (mmRes.ok) {
          const mmJson = (await mmRes.json().catch(() => ({}))) as {
            responseData?: { translatedText?: string };
          };
          const mmText = String(mmJson.responseData?.translatedText || '').trim();
          if (isGoodZh(mmText)) {
            return res.json({ translatedText: mmText });
          }
        }
      } catch {
        // ignore fallback failure
      }

      return res.status(502).json({ error: '翻译服务暂时不可用' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: `翻译请求异常: ${msg}` });
    }
  });

  // 1. 获取全部 EdgeTTS 音色（免费，内置默认直接可用）
  app.get('/api/tts/edge/voices', async (_req, res) => {
    try {
      const now = Date.now();
      if (cachedEdgeVoices && now - cachedEdgeVoicesAt < 1000 * 60 * 30) {
        return res.json({ success: true, voices: cachedEdgeVoices, source: 'cache' });
      }
      let voices: Array<{ Name: string; ShortName: string; Gender: string; Locale: string; FriendlyName?: string }> = [];
      try {
        const directRes = await fetch(
          `https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/voices/list?trustedclienttoken=${EDGE_TRUSTED_CLIENT_TOKEN}`,
          {
            headers: {
              Authority: 'speech.platform.bing.com',
              'Sec-CH-UA': '" Not;A Brand";v="99", "Microsoft Edge";v="143", "Chromium";v="143"',
              'Sec-CH-UA-Mobile': '?0',
              Accept: '*/*',
              'Sec-Fetch-Site': 'none',
              'Sec-Fetch-Mode': 'cors',
              'Sec-Fetch-Dest': 'empty',
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
              'Accept-Language': 'en-US,en;q=0.9',
            },
          }
        );
        if (directRes.ok) {
          voices = await directRes.json();
        }
      } catch {
        // fallback to listVoices
      }
      if (!Array.isArray(voices) || voices.length === 0) {
        voices = await listVoices();
      }
      const normalized: CachedVoice[] = voices
        .map(v => ({
          Name: v.Name,
          ShortName: v.ShortName,
          Gender: v.Gender,
          Locale: v.Locale,
          FriendlyName: v.FriendlyName || v.ShortName,
        }))
        .sort((a, b) => {
          const aZh = a.Locale.toLowerCase().startsWith('zh-') ? 0 : 1;
          const bZh = b.Locale.toLowerCase().startsWith('zh-') ? 0 : 1;
          if (aZh !== bZh) return aZh - bZh;
          return a.Locale.localeCompare(b.Locale) || a.ShortName.localeCompare(b.ShortName);
        });

      cachedEdgeVoices = normalized;
      cachedEdgeVoicesAt = now;
      return res.json({ success: true, voices: normalized, source: 'live' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.json({
        success: true,
        voices: FALLBACK_EDGE_VOICES,
        source: 'fallback',
        warning: `实时拉取受限 (${msg})，已提供内置精选音色列表`,
      });
    }
  });

  // 2. EdgeTTS 文本转语音（Edge WS -> edge-tts-universal -> Bing Neural HTTP -> Youdao/Google 云端兜底音频）
  app.post('/api/tts/edge/synthesize', async (req, res) => {
    const { text, voice, rate, pitch, volume } = req.body || {};
    const cleanText = String(text || '').trim();
    if (!cleanText) {
      return res.status(400).json({ error: '文本内容不能为空' });
    }
    const targetVoice = String(voice || 'zh-CN-YunxiNeural').trim();
    const targetRate = String(rate || '+0%');
    const targetPitch = String(pitch || '+0Hz');
    const targetVolume = String(volume || '+0%');
    const targetGender = resolveVoiceGender(targetVoice);
    const errors: string[] = [];

    if (Date.now() > edgeWsBlockedUntil) {
      const prevSkew = edgeClockSkewSeconds;
      try {
        const buf = await synthesizeEdgeTtsBuffer(
          cleanText,
          targetVoice,
          targetRate,
          targetPitch,
          targetVolume,
          4500
        );
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('X-TTS-Engine', 'edge-tts');
        res.setHeader('X-TTS-Voice', targetVoice);
        res.setHeader('X-TTS-Gender', targetGender);
        res.setHeader('Cache-Control', 'no-store');
        return res.send(buf);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`EdgeWS: ${msg}`);
        if (Math.abs(edgeClockSkewSeconds - prevSkew) > 1) {
          try {
            const retryBuf = await synthesizeEdgeTtsBuffer(
              cleanText,
              targetVoice,
              targetRate,
              targetPitch,
              targetVolume,
              4500
            );
            res.setHeader('Content-Type', 'audio/mpeg');
            res.setHeader('X-TTS-Engine', 'edge-tts');
            res.setHeader('X-TTS-Voice', targetVoice);
            res.setHeader('X-TTS-Gender', targetGender);
            res.setHeader('Cache-Control', 'no-store');
            return res.send(retryBuf);
          } catch (err2: unknown) {
            errors.push(`EdgeWSRetry: ${err2 instanceof Error ? err2.message : String(err2)}`);
          }
        }
        if (/403/.test(msg)) {
          edgeWsBlockedUntil = Date.now() + 60 * 1000;
        }
      }
    }

    try {
      const neuralBuf = await synthesizeBingNeuralMp3(cleanText, targetVoice, targetRate, targetPitch);
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('X-TTS-Engine', 'edge-neural-http');
      res.setHeader('X-TTS-Voice', targetVoice);
      res.setHeader('X-TTS-Gender', targetGender);
      res.setHeader('Cache-Control', 'no-store');
      return res.send(neuralBuf);
    } catch (bingErr: unknown) {
      errors.push(`BingHTTP: ${bingErr instanceof Error ? bingErr.message : String(bingErr)}`);
    }

    try {
      const googleBuf = await synthesizeFreeFallbackMp3(cleanText, targetVoice);
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('X-TTS-Engine', 'free-fallback');
      res.setHeader('X-TTS-Voice', targetVoice);
      res.setHeader('X-TTS-Gender', targetGender);
      res.setHeader('X-TTS-Warning', encodeURIComponent(errors.join(' | ')));
      res.setHeader('Cache-Control', 'no-store');
      return res.send(googleBuf);
    } catch (gErr: unknown) {
      errors.push(`GoogleTTS: ${gErr instanceof Error ? gErr.message : String(gErr)}`);
    }

    try {
      const youdaoBuf = await synthesizeYoudaoFallbackMp3(cleanText, targetVoice);
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('X-TTS-Engine', 'youdao-fallback');
      res.setHeader('X-TTS-Voice', targetVoice);
      res.setHeader('X-TTS-Gender', targetGender);
      res.setHeader('X-TTS-Warning', encodeURIComponent(errors.join(' | ')));
      res.setHeader('Cache-Control', 'no-store');
      return res.send(youdaoBuf);
    } catch (yErr: unknown) {
      errors.push(`YoudaoTTS: ${yErr instanceof Error ? yErr.message : String(yErr)}`);
    }

    res.setHeader('X-TTS-Engine', 'browser-fallback');
    res.setHeader('X-TTS-Voice', targetVoice);
    return res.status(200).json({
      fallback: 'browser',
      voice: targetVoice,
      gender: targetGender,
      reason: errors.join(' | '),
    });
  });

  // 3. 拉取 Minimax 语音模型列表
  app.post('/api/tts/minimax/models', async (_req, res) => {
    return res.json({
      success: true,
      models: MINIMAX_MODELS,
    });
  });

  // 4. 拉取 Minimax 全部音色列表（系统音色 + 复刻音色 + 生成音色）
  app.post('/api/tts/minimax/voices', async (req, res) => {
    const { apiKey, groupId, endpoint } = req.body || {};
    if (!apiKey || !String(apiKey).trim()) {
      return res.json({
        success: true,
        voices: FALLBACK_MINIMAX_VOICES,
        source: 'builtin',
        warning: '未填写 API Key，当前展示 Minimax 官方内置系统音色列表；填入 Key 后可同步账号下复刻/自定义音色。',
      });
    }

    try {
      const host = extractMinimaxBaseHost(endpoint);
      const url = groupId
        ? `${host}/v1/get_voice?GroupId=${encodeURIComponent(String(groupId).trim())}`
        : `${host}/v1/get_voice`;

      const apiRes = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${String(apiKey).trim()}`,
        },
        body: JSON.stringify({ voice_type: 'all' }),
      });

      const rawVoiceText = await apiRes.text();
      let data: Record<string, any> = {};
      try {
        data = JSON.parse(rawVoiceText);
      } catch {
        data = {};
      }
      if (!apiRes.ok || (data.base_resp && data.base_resp.status_code !== 0)) {
        const errMsg = data.base_resp?.status_msg || data.error?.message || `HTTP ${apiRes.status}`;
        return res.json({
          success: true,
          voices: FALLBACK_MINIMAX_VOICES,
          source: 'fallback',
          warning: `接口拉取账号音色受限 (${errMsg})，已加载 Minimax 官方内置音色`,
        });
      }

      const collected: { voice_id: string; voice_name: string; category: string }[] = [];
      const pushList = (arr: unknown, category: string) => {
        if (!Array.isArray(arr)) return;
        for (const item of arr) {
          if (item && typeof item === 'object') {
            const rec = item as Record<string, unknown>;
            const id = String(rec.voice_id || '').trim();
            if (id) {
              collected.push({
                voice_id: id,
                voice_name: String(rec.voice_name || rec.name || id),
                category,
              });
            }
          }
        }
      };

      pushList(data.system_voice, 'system');
      pushList(data.voice_cloning, 'cloning');
      pushList(data.voice_generation, 'generation');
      pushList(data.music_generation, 'music');

      // Merge fallback system voices that weren't already present
      const existingIds = new Set(collected.map(v => v.voice_id));
      for (const fb of FALLBACK_MINIMAX_VOICES) {
        if (!existingIds.has(fb.voice_id)) {
          collected.push(fb);
        }
      }

      return res.json({
        success: true,
        voices: collected,
        source: 'live',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.json({
        success: true,
        voices: FALLBACK_MINIMAX_VOICES,
        source: 'fallback',
        warning: `拉取失败 (${msg})，已加载内置系统音色`,
      });
    }
  });

function normalizeMinimaxLanguageBoost(raw?: unknown): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  const lower = val.toLowerCase();
  const aliasMap: Record<string, string> = {
    'zh-hk': 'Chinese,Yue',
    'zh_hk': 'Chinese,Yue',
    yue: 'Chinese,Yue',
    cantonese: 'Chinese,Yue',
    'chinese,yue': 'Chinese,Yue',
    'chinese, yue': 'Chinese,Yue',
    'zh-cn': 'Chinese',
    'zh_cn': 'Chinese',
    'zh-tw': 'Chinese',
    'zh_tw': 'Chinese',
    zh: 'Chinese',
    chinese: 'Chinese',
    'en-us': 'English',
    en: 'English',
    english: 'English',
    'ja-jp': 'Japanese',
    ja: 'Japanese',
    japanese: 'Japanese',
    'ko-kr': 'Korean',
    ko: 'Korean',
    korean: 'Korean',
    'de-de': 'German',
    de: 'German',
    german: 'German',
    'fr-fr': 'French',
    fr: 'French',
    french: 'French',
    'es-es': 'Spanish',
    es: 'Spanish',
    spanish: 'Spanish',
    'ru-ru': 'Russian',
    ru: 'Russian',
    russian: 'Russian',
    auto: 'auto',
  };
  return aliasMap[lower] || val;
}

  // 5. MiniMax 语音合成代理 (t2a_v2)
  app.post('/api/tts/minimax/synthesize', async (req, res) => {
    try {
      const { text, apiKey, groupId, endpoint, model, voiceId, speed, pitch, vol, emotion, languageBoost } = req.body || {};
      const cleanText = String(text || '').trim();
      if (!cleanText) {
        return res.status(400).json({ error: '文本内容不能为空' });
      }
      if (!apiKey || !String(apiKey).trim()) {
        return res.status(400).json({ error: '请先填写 MiniMax API Key' });
      }

      const host = extractMinimaxBaseHost(endpoint);
      let t2aUrl = endpoint && String(endpoint).includes('/t2a')
        ? String(endpoint).trim()
        : `${host}/v1/t2a_v2`;

      if (groupId && !t2aUrl.includes('GroupId=')) {
        t2aUrl += `${t2aUrl.includes('?') ? '&' : '?'}GroupId=${encodeURIComponent(String(groupId).trim())}`;
      }

      let appliedBoost = normalizeMinimaxLanguageBoost(languageBoost);
      const isCantonese = appliedBoost === 'Chinese,Yue';
      const normalizedText = isCantonese
        ? cleanText
            .replace(/…+|\.{3,}/g, '，')
            .replace(/[~～]{2,}/g, '～')
            .replace(/\s{2,}/g, ' ')
            .trim()
        : cleanText;

      const targetVoiceId = String(voiceId || 'male-qn-qingse').trim() || 'male-qn-qingse';
      const voiceSetting: Record<string, unknown> = {
        voice_id: targetVoiceId,
        speed: typeof speed === 'number' ? speed : 1.0,
        vol: typeof vol === 'number' ? vol : 1.0,
        pitch: typeof pitch === 'number' ? pitch : 0,
      };
      const rawEmotion = String(emotion || '').trim();
      if (rawEmotion && rawEmotion !== 'auto') {
        voiceSetting.emotion = rawEmotion;
      } else if (isCantonese) {
        // 粤语下开启“自动情绪”常导致部分字拖音过长，默认收敛为平稳自然语气
        voiceSetting.emotion = 'neutral';
      }

      const payload: Record<string, unknown> = {
        model: String(model || 'speech-02-hd').trim(),
        text: normalizedText || cleanText,
        stream: false,
        voice_setting: voiceSetting,
        audio_setting: {
          sample_rate: 32000,
          bitrate: 128000,
          format: 'mp3',
          channel: 1,
        },
      };
      if (appliedBoost) {
        payload.language_boost = appliedBoost;
      }

      const invokeMinimax = async (reqPayload: Record<string, unknown>) => {
        const apiRes = await fetch(t2aUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${String(apiKey).trim()}`,
          },
          body: JSON.stringify(reqPayload),
        });
        const rawText = await apiRes.text();
        let data: Record<string, any> | null = null;
        try {
          data = JSON.parse(rawText);
        } catch {
          data = null;
        }
        return { apiRes, rawText, data };
      };

      let result = await invokeMinimax(payload);
      if (!result.data) {
        return res.status(result.apiRes.ok ? 502 : result.apiRes.status).json({
          error: `MiniMax 接口返回非 JSON (${result.apiRes.status}): ${result.rawText.slice(0, 120)}`,
        });
      }

      const isFailed = (r: typeof result) =>
        !r.apiRes.ok || Boolean(r.data?.base_resp && r.data.base_resp.status_code !== 0);

      // 若部分模型或中转拒绝 neutral 情绪或 language_boost，自动剥离兼容字段重发一次
      if (isFailed(result) && (voiceSetting.emotion === 'neutral' || payload.language_boost)) {
        const rawErr = String(
          result.data?.base_resp?.status_msg || result.data?.error?.message || ''
        ).toLowerCase();
        if (voiceSetting.emotion === 'neutral' && rawErr.includes('emotion')) {
          const retryNoEmotion = {
            ...payload,
            voice_setting: { ...voiceSetting },
          };
          delete (retryNoEmotion.voice_setting as Record<string, unknown>).emotion;
          const retryRes = await invokeMinimax(retryNoEmotion);
          if (retryRes.data && !isFailed(retryRes)) {
            result = retryRes;
          }
        }
        if (
          isFailed(result) &&
          payload.language_boost &&
          (rawErr.includes('language_boost') ||
            rawErr.includes('language') ||
            rawErr.includes('invalid param') ||
            rawErr.includes('unsupported'))
        ) {
          const fallbackPayload = { ...payload };
          delete fallbackPayload.language_boost;
          const retryResult = await invokeMinimax(fallbackPayload);
          if (retryResult.data && !isFailed(retryResult)) {
            result = retryResult;
            appliedBoost = 'fallback-omitted';
          }
        }
      }

      if (!result.data || isFailed(result)) {
        const errMsg =
          result.data?.base_resp?.status_msg ||
          result.data?.error?.message ||
          `HTTP ${result.apiRes.status}`;
        return res
          .status(result.apiRes.ok ? 400 : result.apiRes.status)
          .json({ error: `MiniMax 语音合成失败: ${errMsg}` });
      }

      const data = result.data;
      const audioVal =
        data.data?.audio ||
        data.data?.audio_file ||
        data.audio_file?.download_url ||
        data.audio_url;

      if (typeof audioVal === 'string' && /^https?:\/\//i.test(audioVal)) {
        const audioFetch = await fetch(audioVal);
        if (!audioFetch.ok) {
          return res.status(500).json({ error: 'MiniMax 音频链接下载失败' });
        }
        const arr = Buffer.from(await audioFetch.arrayBuffer());
        res.setHeader('Content-Type', audioFetch.headers.get('content-type') || 'audio/mpeg');
        res.setHeader('X-TTS-Engine', 'minimax-t2a');
        res.setHeader('X-TTS-Voice', encodeURIComponent(targetVoiceId));
        res.setHeader('X-TTS-Lang-Boost', appliedBoost || 'none');
        res.setHeader('Cache-Control', 'no-store');
        return res.send(arr);
      }

      if (!audioVal || typeof audioVal !== 'string') {
        return res.status(500).json({ error: 'MiniMax 语音未返回有效音频数据' });
      }

      const cleanedAudio = audioVal.replace(/^data:audio\/[a-z0-9.+-]+;base64,/i, '').trim();
      const isHex = cleanedAudio.length % 2 === 0 && /^[0-9a-fA-F]+$/.test(cleanedAudio.slice(0, 128));
      const buf = Buffer.from(cleanedAudio, isHex ? 'hex' : 'base64');
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('X-TTS-Engine', 'minimax-t2a');
      res.setHeader('X-TTS-Voice', encodeURIComponent(targetVoiceId));
      res.setHeader('X-TTS-Lang-Boost', appliedBoost || 'none');
      res.setHeader('Cache-Control', 'no-store');
      return res.send(buf);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: `MiniMax 语音请求异常: ${msg}` });
    }
  });

  // 5.5 MiniMax 音乐/唱歌生成代理 (/v1/music_generation)
  app.post('/api/tts/minimax/sing', async (req, res) => {
    try {
      const { lyrics, stylePrompt, apiKey, groupId, endpoint, musicModel, model, voiceId, languageBoost } = req.body || {};
      const cleanLyrics = String(lyrics || '').trim();
      if (!cleanLyrics) {
        return res.status(400).json({ error: '歌词内容不能为空' });
      }
      if (!apiKey || !String(apiKey).trim()) {
        return res.status(400).json({ error: '请先在设置中填写 MiniMax API Key' });
      }

      const host = extractMinimaxBaseHost(endpoint);
      let singUrl = `${host}/v1/music_generation`;
      if (groupId && !singUrl.includes('GroupId=')) {
        singUrl += `?GroupId=${encodeURIComponent(String(groupId).trim())}`;
      }

      const payload: Record<string, unknown> = {
        model: String(musicModel || 'music-1.5').trim(),
        lyrics: cleanLyrics,
        prompt: String(stylePrompt || '温柔抒情清唱，干净真实人声，伴奏轻柔').trim(),
        audio_setting: {
          sample_rate: 44100,
          bitrate: 128000,
          format: 'mp3',
        },
      };

      const apiRes = await fetch(singUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${String(apiKey).trim()}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await apiRes.json().catch(() => ({}));
      if (!apiRes.ok || (data.base_resp && data.base_resp.status_code !== 0)) {
        const errMsg = data.base_resp?.status_msg || data.error?.message || `HTTP ${apiRes.status}`;
        // 若账号暂未开通 music_generation，回退到 t2a_v2 轻声吟唱朗读，并保留角色语种 (language_boost) 与已选语音模型
        let t2aUrl = endpoint && String(endpoint).includes('/t2a') ? String(endpoint).trim() : `${host}/v1/t2a_v2`;
        if (groupId && !t2aUrl.includes('GroupId=')) {
          t2aUrl += `${t2aUrl.includes('?') ? '&' : '?'}GroupId=${encodeURIComponent(String(groupId).trim())}`;
        }
        const appliedBoost = normalizeMinimaxLanguageBoost(languageBoost);
        const fbVoiceSetting: Record<string, unknown> = {
          voice_id: String(voiceId || 'male-qn-qingse').trim(),
          speed: 0.94,
          vol: 1.0,
          pitch: 0,
        };
        if (appliedBoost === 'Chinese,Yue') {
          fbVoiceSetting.emotion = 'neutral';
        }
        const fbPayload: Record<string, unknown> = {
          model: String(model || 'speech-02-hd').trim(),
          text: cleanLyrics.replace(/\n+/g, '，'),
          stream: false,
          voice_setting: fbVoiceSetting,
          audio_setting: { sample_rate: 32000, bitrate: 128000, format: 'mp3', channel: 1 },
        };
        if (appliedBoost) {
          fbPayload.language_boost = appliedBoost;
        }
        const invokeFb = async (bodyObj: Record<string, unknown>) => {
          const r = await fetch(t2aUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${String(apiKey).trim()}`,
            },
            body: JSON.stringify(bodyObj),
          });
          const j = await r.json().catch(() => ({} as Record<string, any>));
          return { r, j };
        };
        let fb = await invokeFb(fbPayload);
        if ((!fb.r.ok || (fb.j?.base_resp && fb.j.base_resp.status_code !== 0)) && fbPayload.language_boost) {
          const retryObj = { ...fbPayload };
          delete retryObj.language_boost;
          fb = await invokeFb(retryObj);
        }
        const fbAudio = fb.j?.data?.audio || fb.j?.data?.audio_file || fb.j?.audio_file?.download_url || fb.j?.audio_url;
        if (fb.r.ok && typeof fbAudio === 'string' && fbAudio.length > 0) {
          res.setHeader('X-MiniMax-Sing-Fallback', encodeURIComponent(errMsg));
          if (appliedBoost) {
            res.setHeader('X-TTS-Lang-Boost', appliedBoost);
          }
          res.setHeader('Cache-Control', 'no-store');
          if (/^https?:\/\//i.test(fbAudio)) {
            const dl = await fetch(fbAudio);
            if (dl.ok) {
              res.setHeader('Content-Type', dl.headers.get('content-type') || 'audio/mpeg');
              return res.send(Buffer.from(await dl.arrayBuffer()));
            }
          } else {
            const cleaned = fbAudio.replace(/^data:audio\/[a-z0-9.+-]+;base64,/i, '').trim();
            const isHex = cleaned.length % 2 === 0 && /^[0-9a-fA-F]+$/.test(cleaned.slice(0, 128));
            res.setHeader('Content-Type', 'audio/mpeg');
            return res.send(Buffer.from(cleaned, isHex ? 'hex' : 'base64'));
          }
        }
        return res.status(apiRes.ok ? 400 : apiRes.status).json({ error: `MiniMax 唱歌生成失败: ${errMsg}` });
      }

      const audioVal = data.data?.audio || data.audio_file?.download_url || data.audio_url;
      if (typeof audioVal === 'string' && /^https?:\/\//i.test(audioVal)) {
        const audioFetch = await fetch(audioVal);
        if (!audioFetch.ok) {
          return res.status(500).json({ error: 'MiniMax 唱歌音频链接下载失败' });
        }
        const arr = Buffer.from(await audioFetch.arrayBuffer());
        res.setHeader('Content-Type', audioFetch.headers.get('content-type') || 'audio/mpeg');
        res.setHeader('Cache-Control', 'no-store');
        return res.send(arr);
      }

      if (typeof audioVal === 'string' && audioVal.length > 0) {
        const isBase64 = !/^[0-9a-fA-F]+$/.test(audioVal.slice(0, 64));
        const buf = Buffer.from(audioVal, isBase64 ? 'base64' : 'hex');
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'no-store');
        return res.send(buf);
      }

      return res.status(500).json({ error: 'MiniMax 唱歌接口未返回有效音频数据' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: `MiniMax 唱歌请求异常: ${msg}` });
    }
  });

  // 6. 语音识别 STT 代理 (OpenAI Whisper / Groq Whisper / SiliconFlow SenseVoice / 自定义兼容接口)
  app.post('/api/stt/transcribe', async (req, res) => {
    try {
      const { audioBase64, mimeType, endpoint, apiKey, model, language } = req.body || {};
      if (!audioBase64 || typeof audioBase64 !== 'string') {
        return res.status(400).json({ error: '缺少音频数据' });
      }
      const rawEndpoint = String(endpoint || '').trim();
      if (!rawEndpoint) {
        return res.status(400).json({ error: '请先填写语音识别 API 地址' });
      }
      let targetEndpoint: string;
      try {
        targetEndpoint = await validateExternalImageEndpoint(rawEndpoint);
      } catch (valErr: unknown) {
        const msg = valErr instanceof Error ? valErr.message : String(valErr);
        return res.status(400).json({ error: msg.replace(/画图接口/g, '语音识别接口') });
      }

      const rawBase64 = audioBase64.includes(',') ? audioBase64.split(',')[1] : audioBase64;
      const buf = Buffer.from(rawBase64, 'base64');
      const cleanMime = String(mimeType || 'audio/webm');
      const ext = cleanMime.includes('mp4')
        ? 'm4a'
        : cleanMime.includes('ogg')
          ? 'ogg'
          : cleanMime.includes('wav')
            ? 'wav'
            : cleanMime.includes('mpeg') || cleanMime.includes('mp3')
              ? 'mp3'
              : 'webm';

      const form = new FormData();
      const blob = new Blob([buf], { type: cleanMime });
      form.append('file', blob, `voice.${ext}`);
      const cleanModel = String(model || '').trim();
      if (cleanModel) {
        form.append('model', cleanModel);
      }
      const cleanLang = String(language ?? '').trim();
      if (cleanLang && cleanLang.toLowerCase() !== 'auto') {
        form.append('language', cleanLang);
      }

      const headers: Record<string, string> = {};
      if (apiKey && String(apiKey).trim()) {
        headers.Authorization = `Bearer ${String(apiKey).trim()}`;
      }

      const apiRes = await fetch(targetEndpoint, {
        method: 'POST',
        headers,
        body: form,
      });

      const rawText = await apiRes.text();
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        // non-json response
      }

      if (!apiRes.ok) {
        const errMsg =
          (data.error as { message?: string } | undefined)?.message ||
          String(data.message || rawText.slice(0, 180) || `HTTP ${apiRes.status}`);
        console.warn(`[STT] transcribe failed (${apiRes.status}): ${errMsg}`);
        return res.status(apiRes.status).json({ error: `语音识别失败: ${errMsg}` });
      }

      const transcript = String(
        data.text ||
          data.transcript ||
          (typeof data.result === 'string' ? data.result : '') ||
          (rawText && !rawText.trim().startsWith('{') ? rawText : '')
      ).trim();
      if (!transcript) {
        return res.status(500).json({ error: '语音识别返回为空' });
      }
      console.log(`[STT] transcribed (${cleanModel || 'default'}, ${buf.length} bytes): ${transcript.slice(0, 80)}`);
      return res.json({ text: transcript });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[STT] transcribe error: ${msg}`);
      return res.status(500).json({ error: `语音识别请求异常: ${msg}` });
    }
  });

  // 6.5 拉取语音识别 API 可用模型列表 (OpenAI-compatible /v1/models)
  app.post('/api/stt/models', async (req, res) => {
    try {
      const { endpoint, apiKey } = req.body || {};
      const rawEndpoint = String(endpoint || '').trim();
      if (!rawEndpoint) {
        return res.status(400).json({ error: '请先填写语音识别 API 地址' });
      }
      const cleanBase = rawEndpoint.replace(/\/+$/, '');
      let modelsUrl: string;
      if (/\/models$/i.test(cleanBase)) {
        modelsUrl = cleanBase;
      } else if (/\/audio\/transcriptions$/i.test(cleanBase)) {
        modelsUrl = cleanBase.replace(/\/audio\/transcriptions$/i, '/models');
      } else if (/\/audio\/translations$/i.test(cleanBase)) {
        modelsUrl = cleanBase.replace(/\/audio\/translations$/i, '/models');
      } else if (/\/v\d+$/i.test(cleanBase)) {
        modelsUrl = `${cleanBase}/models`;
      } else {
        try {
          const parsed = new URL(cleanBase);
          modelsUrl = `${parsed.origin}/v1/models`;
        } catch {
          modelsUrl = `${cleanBase}/models`;
        }
      }

      let safeModelsUrl: string;
      try {
        safeModelsUrl = await validateExternalImageEndpoint(modelsUrl);
      } catch (valErr: unknown) {
        const msg = valErr instanceof Error ? valErr.message : String(valErr);
        return res.status(400).json({ error: msg.replace(/画图接口/g, '语音识别接口') });
      }

      const headers: Record<string, string> = {};
      if (apiKey && String(apiKey).trim()) {
        headers.Authorization = `Bearer ${String(apiKey).trim()}`;
      }

      const apiRes = await fetch(safeModelsUrl, { method: 'GET', headers });
      const text = await apiRes.text();
      if (!apiRes.ok) {
        return res.status(apiRes.status).json({
          success: false,
          error: `拉取 STT 模型失败 (${apiRes.status}): ${text.slice(0, 180)}`,
          endpointUsed: safeModelsUrl,
        });
      }
      let json: unknown = null;
      try {
        json = JSON.parse(text);
      } catch {
        return res.status(502).json({ success: false, error: '模型列表接口返回非 JSON 数据' });
      }

      const rawArr = Array.isArray(json)
        ? json
        : Array.isArray((json as { data?: unknown }).data)
          ? ((json as { data: unknown[] }).data)
          : Array.isArray((json as { models?: unknown }).models)
            ? ((json as { models: unknown[] }).models)
            : [];

      const asrRegex = /(whisper|sensevoice|paraformer|funasr|asr|stt|speech|transcrib|audio|vox|tele-?speech|qwen.*audio)/i;
      const seen = new Set<string>();
      const models: Array<{ id: string; isAsrLikely: boolean }> = [];
      for (const item of rawArr) {
        const id =
          typeof item === 'string'
            ? item.trim()
            : item && typeof item === 'object'
              ? String((item as Record<string, unknown>).id || (item as Record<string, unknown>).name || '').trim()
              : '';
        if (!id || seen.has(id)) continue;
        seen.add(id);
        models.push({ id, isAsrLikely: asrRegex.test(id) });
      }
      models.sort((a, b) => {
        if (a.isAsrLikely !== b.isAsrLikely) return a.isAsrLikely ? -1 : 1;
        return a.id.localeCompare(b.id);
      });

      console.log(`[STT] models fetched from ${safeModelsUrl}: ${models.length} total`);
      return res.json({ success: true, models, endpointUsed: safeModelsUrl });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(502).json({ success: false, error: `拉取 STT 模型异常: ${msg}` });
    }
  });

  // 6.6 拉取自定义唱歌/音乐 API 可用模型列表 (OpenAI-compatible /v1/models)
  app.post('/api/music/custom/models', async (req, res) => {
    try {
      const { endpoint, apiKey } = req.body || {};
      const rawEndpoint = String(endpoint || '').trim();
      if (!rawEndpoint) {
        return res.status(400).json({ error: '请先填写音乐 API 地址' });
      }
      const cleanBase = rawEndpoint.replace(/\/+$/, '');
      let modelsUrl: string;
      if (/\/models$/i.test(cleanBase)) {
        modelsUrl = cleanBase;
      } else if (/\/(?:music[_-]?generation|music\/generations|audio\/speech|audio\/generations|generate\/music|songs?)$/i.test(cleanBase)) {
        modelsUrl = cleanBase.replace(/\/(?:music[_-]?generation|music\/generations|audio\/speech|audio\/generations|generate\/music|songs?)$/i, '/models');
      } else if (/\/v\d+$/i.test(cleanBase)) {
        modelsUrl = `${cleanBase}/models`;
      } else {
        try {
          const parsed = new URL(cleanBase);
          modelsUrl = `${parsed.origin}/v1/models`;
        } catch {
          modelsUrl = `${cleanBase}/models`;
        }
      }

      let safeModelsUrl: string;
      try {
        safeModelsUrl = await validateExternalImageEndpoint(modelsUrl);
      } catch (valErr: unknown) {
        const msg = valErr instanceof Error ? valErr.message : String(valErr);
        return res.status(400).json({ error: msg.replace(/画图接口/g, '音乐接口') });
      }

      const headers: Record<string, string> = {};
      if (apiKey && String(apiKey).trim()) {
        headers.Authorization = `Bearer ${String(apiKey).trim()}`;
      }

      const apiRes = await fetch(safeModelsUrl, { method: 'GET', headers });
      const text = await apiRes.text();
      if (!apiRes.ok) {
        return res.status(apiRes.status).json({
          success: false,
          error: `拉取音乐模型失败 (${apiRes.status}): ${text.slice(0, 180)}`,
          endpointUsed: safeModelsUrl,
        });
      }
      let json: unknown = null;
      try {
        json = JSON.parse(text);
      } catch {
        return res.status(502).json({ success: false, error: '模型列表接口返回非 JSON 数据' });
      }

      const rawArr = Array.isArray(json)
        ? json
        : Array.isArray((json as { data?: unknown }).data)
          ? ((json as { data: unknown[] }).data)
          : Array.isArray((json as { models?: unknown }).models)
            ? ((json as { models: unknown[] }).models)
            : [];

      const musicRegex = /(music|suno|udio|song|sing|vocal|melody|lyria|acestep|ace-step|minimax.*music|chirp|riffusion|yuE|yue|mureka|bark|heartmula)/i;
      const seen = new Set<string>();
      const models: Array<{ id: string; isMusicLikely: boolean }> = [];
      for (const item of rawArr) {
        const id =
          typeof item === 'string'
            ? item.trim()
            : item && typeof item === 'object'
              ? String((item as Record<string, unknown>).id || (item as Record<string, unknown>).name || '').trim()
              : '';
        if (!id || seen.has(id)) continue;
        seen.add(id);
        models.push({ id, isMusicLikely: musicRegex.test(id) });
      }
      models.sort((a, b) => {
        if (a.isMusicLikely !== b.isMusicLikely) return a.isMusicLikely ? -1 : 1;
        return a.id.localeCompare(b.id);
      });

      console.log(`[MusicAPI] models fetched from ${safeModelsUrl}: ${models.length} total`);
      return res.json({ success: true, models, endpointUsed: safeModelsUrl });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(502).json({ success: false, error: `拉取音乐模型异常: ${msg}` });
    }
  });

  // 6.7 自定义唱歌/音乐 API 生成代理
  app.post('/api/music/custom/sing', async (req, res) => {
    try {
      const { endpoint, apiKey, model, lyrics, stylePrompt, voiceId } = req.body || {};
      const rawEndpoint = String(endpoint || '').trim();
      const cleanLyrics = String(lyrics || '').trim();
      if (!rawEndpoint) {
        return res.status(400).json({ error: '请先填写自定义音乐 API 地址' });
      }
      if (!cleanLyrics) {
        return res.status(400).json({ error: '歌词内容不能为空' });
      }

      let targetUrl = rawEndpoint.replace(/\/+$/, '');
      if (/\/v\d+$/i.test(targetUrl)) {
        targetUrl = `${targetUrl}/music_generation`;
      }

      let safeUrl: string;
      try {
        safeUrl = await validateExternalImageEndpoint(targetUrl);
      } catch (valErr: unknown) {
        const msg = valErr instanceof Error ? valErr.message : String(valErr);
        return res.status(400).json({ error: msg.replace(/画图接口/g, '音乐接口') });
      }

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (apiKey && String(apiKey).trim()) {
        headers.Authorization = `Bearer ${String(apiKey).trim()}`;
      }

      const bodyPayload: Record<string, unknown> = {
        lyrics: cleanLyrics,
        prompt: String(stylePrompt || '温柔真实人声演唱，旋律自然动听').trim(),
      };
      if (model && String(model).trim()) {
        bodyPayload.model = String(model).trim();
      }
      if (voiceId && String(voiceId).trim()) {
        bodyPayload.voice_id = String(voiceId).trim();
      }

      const apiRes = await fetch(safeUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(bodyPayload),
      });

      const contentType = apiRes.headers.get('content-type') || '';
      if (!apiRes.ok) {
        const errText = await apiRes.text().catch(() => '');
        return res.status(apiRes.status).json({
          error: `自定义音乐 API 返回错误 (${apiRes.status}): ${errText.slice(0, 220)}`,
        });
      }

      if (contentType.startsWith('audio/') || contentType.includes('octet-stream')) {
        const buf = Buffer.from(await apiRes.arrayBuffer());
        res.setHeader('Content-Type', contentType.startsWith('audio/') ? contentType : 'audio/mpeg');
        res.setHeader('Cache-Control', 'no-store');
        return res.send(buf);
      }

      const data = await apiRes.json().catch(() => ({} as Record<string, any>));
      const candidateAudio =
        data?.audio_url ||
        data?.url ||
        data?.data?.audio_url ||
        data?.data?.audio ||
        data?.data?.audio_file ||
        data?.audio_file?.download_url ||
        (Array.isArray(data?.data) ? data.data[0]?.audio_url || data.data[0]?.url || data.data[0]?.audio : '') ||
        data?.audio ||
        '';

      if (typeof candidateAudio === 'string' && candidateAudio.trim()) {
        const rawAudio = candidateAudio.trim();
        if (/^https?:\/\//i.test(rawAudio)) {
          const dl = await fetch(rawAudio);
          if (!dl.ok) {
            return res.status(502).json({ error: `下载生成音频失败 (${dl.status})` });
          }
          const buf = Buffer.from(await dl.arrayBuffer());
          res.setHeader('Content-Type', dl.headers.get('content-type') || 'audio/mpeg');
          res.setHeader('Cache-Control', 'no-store');
          return res.send(buf);
        }
        if (/^data:audio\//i.test(rawAudio)) {
          const match = rawAudio.match(/^data:([^;]+);base64,(.+)$/i);
          if (match) {
            res.setHeader('Content-Type', match[1] || 'audio/mpeg');
            res.setHeader('Cache-Control', 'no-store');
            return res.send(Buffer.from(match[2], 'base64'));
          }
        }
        // 兼容 hex 或纯 base64 音频字段
        const isHex = /^[0-9a-f]+$/i.test(rawAudio) && rawAudio.length > 256 && rawAudio.length % 2 === 0;
        const buf = Buffer.from(rawAudio, isHex ? 'hex' : 'base64');
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'no-store');
        return res.send(buf);
      }

      return res.status(502).json({
        error: '音乐 API 返回成功，但未识别到音频地址或音频数据字段',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(502).json({ error: `自定义音乐 API 请求异常: ${msg}` });
    }
  });

  const isPrivateOrReservedIp = (ipRaw: string): boolean => {
    const ip = ipRaw.trim().toLowerCase();
    if (!ip) return true;
    if (ip.startsWith('::ffff:')) {
      return isPrivateOrReservedIp(ip.slice(7));
    }
    if (ip === '::' || ip === '::1' || ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd')) {
      return true;
    }
    const v4 = ip.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
    if (!v4) return false;
    const a = Number(v4[1]);
    const b = Number(v4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  };

  const validateExternalImageEndpoint = async (rawUrl: string): Promise<string> => {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new Error('画图接口地址格式无效，请检查是否以 https:// 开头');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('画图接口仅支持 http 或 https 协议');
    }
    if (parsed.username || parsed.password) {
      throw new Error('画图接口地址不允许包含用户名或密码');
    }
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host === 'localhost.localdomain' ||
      host === 'ip6-localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.localhost')
    ) {
      throw new Error('画图接口地址不允许指向本机或内网域名');
    }
    if (isIP(host) !== 0) {
      if (isPrivateOrReservedIp(host)) {
        throw new Error('画图接口地址不允许指向私有或保留 IP');
      }
      return parsed.toString();
    }
    try {
      const records = await lookup(host, { all: true });
      if (records.some(r => isPrivateOrReservedIp(r.address))) {
        throw new Error('画图接口域名解析指向受限内网地址');
      }
    } catch (dnsErr: unknown) {
      if (dnsErr instanceof Error && dnsErr.message.includes('内网')) {
        throw dnsErr;
      }
    }
    return parsed.toString();
  };

  const detectImageMime = (buf: Buffer): string | null => {
    if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      return 'image/png';
    }
    if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return 'image/jpeg';
    }
    if (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return 'image/webp';
    }
    return null;
  };

  const extractFirstImageFromZipBuffer = (buf: Buffer): string | null => {
    const tryDecodeEntry = (method: number, slice: Buffer): string | null => {
      try {
        const raw = method === 0 ? slice : method === 8 ? inflateRawSync(slice) : null;
        if (!raw || raw.length === 0) return null;
        const mime = detectImageMime(raw) || 'image/png';
        return `data:${mime};base64,${raw.toString('base64')}`;
      } catch {
        return null;
      }
    };

    // 1. Parse via End of Central Directory (handles Data Descriptor entries accurately)
    const searchStart = Math.max(0, buf.length - 65558);
    let eocdPos = -1;
    for (let i = buf.length - 22; i >= searchStart; i--) {
      if (buf[i] === 0x50 && buf[i + 1] === 0x4b && buf[i + 2] === 0x05 && buf[i + 3] === 0x06) {
        eocdPos = i;
        break;
      }
    }
    if (eocdPos >= 0) {
      const cdCount = buf.readUInt16LE(eocdPos + 10);
      const cdOffset = buf.readUInt32LE(eocdPos + 16);
      let cursor = cdOffset;
      let fallbackDataUrl: string | null = null;
      for (let idx = 0; idx < cdCount && cursor + 46 <= buf.length; idx++) {
        if (buf.readUInt32LE(cursor) !== 0x02014b50) break;
        const method = buf.readUInt16LE(cursor + 10);
        const compressedSize = buf.readUInt32LE(cursor + 20);
        const nameLen = buf.readUInt16LE(cursor + 28);
        const extraLen = buf.readUInt16LE(cursor + 30);
        const commentLen = buf.readUInt16LE(cursor + 32);
        const localHeaderOffset = buf.readUInt32LE(cursor + 42);
        const fileName = buf.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
        cursor += 46 + nameLen + extraLen + commentLen;

        if (fileName.endsWith('/') || compressedSize === 0) continue;
        if (localHeaderOffset + 30 > buf.length || buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
          continue;
        }
        const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
        const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
        const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
        if (dataStart + compressedSize > buf.length) continue;
        const dataUrl = tryDecodeEntry(method, buf.subarray(dataStart, dataStart + compressedSize));
        if (dataUrl) {
          if (/\.(png|jpe?g|webp)$/i.test(fileName)) return dataUrl;
          if (!fallbackDataUrl) fallbackDataUrl = dataUrl;
        }
      }
      if (fallbackDataUrl) return fallbackDataUrl;
    }

    // 2. Fallback: walk Local File Headers directly when compressedSize is populated
    let offset = 0;
    while (offset + 30 <= buf.length) {
      if (buf.readUInt32LE(offset) !== 0x04034b50) break;
      const method = buf.readUInt16LE(offset + 8);
      const compressedSize = buf.readUInt32LE(offset + 18);
      const nameLen = buf.readUInt16LE(offset + 26);
      const extraLen = buf.readUInt16LE(offset + 28);
      const fileName = buf.subarray(offset + 30, offset + 30 + nameLen).toString('utf8');
      const dataStart = offset + 30 + nameLen + extraLen;
      if (compressedSize === 0 || dataStart + compressedSize > buf.length) break;
      if (!fileName.endsWith('/')) {
        const dataUrl = tryDecodeEntry(method, buf.subarray(dataStart, dataStart + compressedSize));
        if (dataUrl) return dataUrl;
      }
      offset = dataStart + compressedSize;
    }
    return null;
  };

  const extractImageDataUrlFromBinary = (buf: Buffer): string | null => {
    const directMime = detectImageMime(buf);
    if (directMime) {
      return `data:${directMime};base64,${buf.toString('base64')}`;
    }
    if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b) {
      const fromZip = extractFirstImageFromZipBuffer(buf);
      if (fromZip) return fromZip;
    }
    // Fallback for msgpack/mixed binary stream containing an embedded PNG or JPEG
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const pngStart = buf.indexOf(pngSig);
    if (pngStart >= 0) {
      const iendSig = Buffer.from([0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
      const iendPos = buf.indexOf(iendSig, pngStart + 8);
      if (iendPos > pngStart) {
        const pngBuf = buf.subarray(pngStart, iendPos + 8);
        return `data:image/png;base64,${pngBuf.toString('base64')}`;
      }
    }
    return null;
  };

  const naiDefaultQualityTagsServer = (model: string): string => {
    const m = model.toLowerCase();
    if (m.startsWith('nai-diffusion-5')) return 'very aesthetic, masterpiece, no text';
    if (m === 'nai-diffusion-4-5-curated') return 'location, masterpiece, no text, -0.8::feet::, rating:general';
    if (m.startsWith('nai-diffusion-4-5')) return 'location, very aesthetic, masterpiece, no text';
    if (m.startsWith('nai-diffusion-4')) return 'no text, best quality, very aesthetic, absurdres';
    return 'best quality, amazing quality, very aesthetic, absurdres';
  };

  const naiDefaultUndesiredServer = (model: string): string => {
    const m = model.toLowerCase();
    if (m === 'nai-diffusion-5-full') {
      return 'lowres, artistic error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, dithering, halftone, screentone, multiple views, logo, too many watermarks, negative space, blank page, text, watermark, signature, username, artist name, bad anatomy, bad hands, bad feet, extra digits, fewer digits, extra fingers, fused fingers, extra limbs, missing limbs, long neck, blurry, poorly drawn, unfinished, plastic skin, waxy skin, oversaturated, washed out';
    }
    return 'lowres, artistic error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, dithering, halftone, screentone, multiple views, logo, too many watermarks, negative space, blank page';
  };

  const sanitizeImageCustomParams = (
    raw: unknown
  ): Record<string, string | number | boolean> => {
    const out: Record<string, string | number | boolean> = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    const forbidden = new Set(['__proto__', 'constructor', 'prototype']);
    let count = 0;
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (count >= 32) break;
      const key = k.trim();
      if (!key || forbidden.has(key) || key.length > 64) continue;
      if (typeof v === 'string') {
        if (!v.trim()) continue;
        out[key] = v.trim();
        count++;
      } else if (typeof v === 'number' && Number.isFinite(v)) {
        out[key] = v;
        count++;
      } else if (typeof v === 'boolean') {
        out[key] = v;
        count++;
      }
    }
    return out;
  };

  // 7a. 拉取画图接口模型列表（若接口返回参数 Schema 一并透传）
  app.post('/api/image/models', async (req, res) => {
    try {
      const { provider, endpoint, apiKey } = req.body || {};
      const chosenProvider = String(provider || 'pollinations').trim().toLowerCase();
      const rawEndpoint = String(endpoint || '').trim();
      const cleanKey = String(apiKey || '').trim();

      let modelsUrl = '';
      if (chosenProvider === 'pollinations') {
        modelsUrl = 'https://image.pollinations.ai/models';
      } else {
        let base = rawEndpoint;
        if (!base) {
          if (chosenProvider === 'siliconflow') {
            base = 'https://api.siliconflow.cn/v1/models';
          } else if (chosenProvider === 'openai') {
            base = 'https://api.openai.com/v1/models';
          } else if (chosenProvider === 'novelai') {
            return res.json({
              success: false,
              models: [],
              error: 'NovelAI 未提供标准模型列表接口，可留空或手动填写模型名',
            });
          } else {
            return res.status(400).json({
              success: false,
              models: [],
              error: '请先填写画图接口地址，或将模型留空',
            });
          }
        }
        base = base.replace(/\/+$/, '');
        if (/\/models(?:\?.*)?$/i.test(base)) {
          modelsUrl = base;
        } else {
          base = base
            .replace(/\/images\/generations$/i, '')
            .replace(/\/ai\/generate-image$/i, '')
            .replace(/\/generate-image$/i, '')
            .replace(/\/chat\/completions$/i, '');
          modelsUrl = /\/v\d+(?:beta)?$/i.test(base) ? `${base}/models` : `${base}/v1/models`;
        }
      }

      modelsUrl = await validateExternalImageEndpoint(modelsUrl);
      const headers: Record<string, string> = {};
      if (cleanKey) {
        headers.Authorization = `Bearer ${cleanKey}`;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const apiRes = await fetch(modelsUrl, {
        method: 'GET',
        headers,
        redirect: 'manual',
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (apiRes.status >= 300 && apiRes.status < 400) {
        return res.status(502).json({
          success: false,
          models: [],
          error: '模型列表接口返回重定向，请填写直连地址或手动填写/留空',
        });
      }

      if (!apiRes.ok) {
        return res.json({
          success: false,
          models: [],
          error: `接口未提供可用模型列表 (HTTP ${apiRes.status})，可留空或手动填写模型名`,
        });
      }

      const data = await apiRes.json().catch(() => null);
      const models: Array<{
        id: string;
        label?: string;
        parameters?: unknown;
        input_schema?: unknown;
        schema?: unknown;
      }> = [];

      const pushItem = (rawItem: unknown) => {
        if (typeof rawItem === 'string') {
          const id = rawItem.trim();
          if (id) models.push({ id, label: id });
          return;
        }
        if (rawItem && typeof rawItem === 'object') {
          const obj = rawItem as Record<string, unknown>;
          const id = String(obj.id || obj.model || obj.name || '').trim();
          if (!id) return;
          models.push({
            id,
            label: typeof obj.label === 'string' ? obj.label : typeof obj.name === 'string' ? obj.name : id,
            parameters: obj.parameters,
            input_schema: obj.input_schema,
            schema: obj.schema,
          });
        }
      };

      if (Array.isArray(data)) {
        data.forEach(pushItem);
      } else if (data && typeof data === 'object') {
        const d = data as Record<string, unknown>;
        if (Array.isArray(d.data)) d.data.forEach(pushItem);
        else if (Array.isArray(d.models)) d.models.forEach(pushItem);
      }

      const deduped: typeof models = [];
      const seen = new Set<string>();
      for (const m of models) {
        if (seen.has(m.id)) continue;
        seen.add(m.id);
        deduped.push(m);
      }
      deduped.sort((a, b) => a.id.localeCompare(b.id));

      if (deduped.length === 0) {
        return res.json({
          success: false,
          models: [],
          error: '接口返回模型列表为空，可留空或手动填写模型名',
        });
      }

      return res.json({ success: true, models: deduped, endpointUsed: modelsUrl });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.json({
        success: false,
        models: [],
        error: `拉取画图模型列表失败: ${msg}`,
      });
    }
  });

  // 7. 画图 / 生图代理 (动态按所选模型与自定义参数透传，不写死 NAI 参数)
  app.post('/api/image/generate', async (req, res) => {
    try {
      const {
        provider,
        prompt,
        endpoint,
        apiKey,
        model,
        size,
        artistPrompt,
        qualityTags,
        negativePrompt,
        sampler,
        steps,
        scale,
        cfgRescale,
        noiseSchedule,
        varietyBoost,
        seed: rawSeed,
        customParams: rawCustomParams,
      } = req.body || {};
      const cleanPrompt = String(prompt || '').trim();
      if (!cleanPrompt) {
        return res.status(400).json({ error: '画图提示词不能为空' });
      }

      const chosenProvider = String(provider || 'pollinations').trim().toLowerCase();
      const rawSize = String(size || '').trim();
      const hasValidWH = /^\d+\s*x\s*\d+$/i.test(rawSize);
      const [wStr, hStr] = hasValidWH ? rawSize.toLowerCase().split('x') : ['', ''];
      const width = hasValidWH ? Number(wStr.trim()) : undefined;
      const height = hasValidWH ? Number(hStr.trim()) : undefined;
      const customParams = sanitizeImageCustomParams(rawCustomParams);
      const rawModel = String(model || '').trim();

      if (chosenProvider === 'pollinations') {
        const qp = new URLSearchParams();
        if (width && height) {
          qp.set('width', String(width));
          qp.set('height', String(height));
        }
        if (rawModel) {
          qp.set('model', rawModel);
        }
        const effectiveSeed =
          customParams.seed !== undefined
            ? Number(customParams.seed)
            : Number(rawSeed) > 0
              ? Math.floor(Number(rawSeed))
              : Math.floor(Math.random() * 999999);
        if (Number.isFinite(effectiveSeed) && effectiveSeed > 0) {
          qp.set('seed', String(effectiveSeed));
        }
        if (customParams.nologo === undefined) {
          qp.set('nologo', 'true');
        }
        for (const [k, v] of Object.entries(customParams)) {
          if (k === 'seed' || k === 'width' || k === 'height' || k === 'model') continue;
          qp.set(k, String(v));
        }
        const polUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(cleanPrompt)}?${qp.toString()}`;

        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 25000);
          const imgRes = await fetch(polUrl, {
            signal: controller.signal,
            headers: { 'User-Agent': 'Mozilla/5.0' },
          });
          clearTimeout(timer);

          if (imgRes.ok) {
            const contentType = imgRes.headers.get('content-type') || 'image/jpeg';
            if (contentType.startsWith('image/')) {
              const ab = await imgRes.arrayBuffer();
              const b64 = Buffer.from(ab).toString('base64');
              return res.json({ imageUrl: `data:${contentType};base64,${b64}` });
            }
          }
        } catch {
          // Fall through and return direct URL so browser can attempt loading or show fallback
        }
        return res.json({ imageUrl: polUrl });
      }

      const rawEndpoint = String(endpoint || '').trim();
      const isNaiMode =
        chosenProvider === 'novelai' ||
        ((chosenProvider === 'custom' || !chosenProvider) &&
          (rawModel.toLowerCase().startsWith('nai-diffusion') ||
            /novelai\.net|\/ai\/generate-image|\/generate-image$/i.test(rawEndpoint)));

      if (isNaiMode) {
        let naiUrl = (rawEndpoint || 'https://image.novelai.net').replace(/\/+$/, '');
        if (!naiUrl.endsWith('/ai/generate-image') && !naiUrl.endsWith('/generate-image')) {
          naiUrl = `${naiUrl}/ai/generate-image`;
        }
        naiUrl = await validateExternalImageEndpoint(naiUrl);

        const cleanKey = String(apiKey || '').trim();
        if (!cleanKey) {
          return res.status(400).json({ error: '请填写 NovelAI / 公益站 API Key' });
        }

        const naiModel = rawModel;
        const lowerModel = naiModel.toLowerCase();
        const isNai3 = lowerModel.startsWith('nai-diffusion-3');
        const isNai5 = lowerModel.startsWith('nai-diffusion-5');
        const isNai4Family = lowerModel.startsWith('nai-diffusion-4');

        const snap64 = (n: number) => Math.min(2048, Math.max(256, Math.round(n / 64) * 64));

        const cleanArtist = String(artistPrompt || '').trim().replace(/[,\s]+$/, '');
        const cleanQuality = String(qualityTags || '').trim();
        const positiveParts: string[] = [];
        if (cleanArtist && !cleanPrompt.toLowerCase().includes(cleanArtist.toLowerCase())) {
          positiveParts.push(cleanArtist);
        }
        positiveParts.push(cleanPrompt.replace(/^[,\s]+|[,\s]+$/g, ''));
        if (cleanQuality) {
          const lowerPrompt = cleanPrompt.toLowerCase();
          const missingQ = cleanQuality
            .split(',')
            .map(s => s.trim())
            .filter(t => t && !lowerPrompt.includes(t.toLowerCase()));
          if (missingQ.length > 0) positiveParts.push(missingQ.join(', '));
        }
        const fullPositive = positiveParts.filter(Boolean).join(', ');

        const customNeg =
          String(negativePrompt || '').trim() ||
          (typeof customParams.negative_prompt === 'string' ? customParams.negative_prompt.trim() : '');

        // Build parameters purely from user-provided fields & customParams (no hardcoded NAI presets)
        const parameters: Record<string, unknown> = {
          n_samples: 1,
        };
        if (isNai5) parameters.params_version = 4;
        else if (isNai4Family) parameters.params_version = 3;
        else if (isNai3) parameters.params_version = 1;

        if (width && height) {
          parameters.width = snap64(width);
          parameters.height = snap64(height);
        }
        if (customNeg) {
          parameters.negative_prompt = customNeg;
        }
        const reqSampler = String(sampler || customParams.sampler || '').trim();
        if (reqSampler) {
          parameters.sampler = reqSampler;
        }
        const reqSteps =
          customParams.steps !== undefined ? Number(customParams.steps) : Number(steps);
        if (Number.isFinite(reqSteps) && reqSteps > 0) {
          parameters.steps = Math.round(reqSteps);
        }
        const reqScale =
          customParams.scale !== undefined ? Number(customParams.scale) : Number(scale);
        if (Number.isFinite(reqScale) && reqScale > 0) {
          parameters.scale = reqScale;
        }
        const reqRescale =
          customParams.cfg_rescale !== undefined ? Number(customParams.cfg_rescale) : Number(cfgRescale);
        if (Number.isFinite(reqRescale) && reqRescale >= 0 && (customParams.cfg_rescale !== undefined || cfgRescale !== undefined)) {
          parameters.cfg_rescale = reqRescale;
        }
        const reqSchedule = String(noiseSchedule || customParams.noise_schedule || '').trim();
        if (reqSchedule) {
          parameters.noise_schedule = reqSchedule;
        }
        const effectiveSeed =
          customParams.seed !== undefined
            ? Number(customParams.seed)
            : Number(rawSeed) > 0
              ? Math.floor(Number(rawSeed))
              : undefined;
        if (effectiveSeed !== undefined && Number.isFinite(effectiveSeed) && effectiveSeed >= 0) {
          parameters.seed = Math.floor(effectiveSeed) >>> 0;
        }
        if (varietyBoost && width && height) {
          parameters.skip_cfg_above_sigma =
            Math.round(19 * Math.sqrt((snap64(width) * snap64(height)) / (1024 * 1024)) * 100) / 100;
        }

        // Merge all remaining customParams directly so users can pass any model-specific field
        for (const [k, v] of Object.entries(customParams)) {
          if (k === 'negative_prompt') continue;
          parameters[k] = v;
        }

        if (naiModel && (isNai4Family || isNai5) && !parameters.v4_prompt) {
          parameters.characterPrompts = parameters.characterPrompts ?? [];
          parameters.v4_prompt = {
            caption: { base_caption: fullPositive, char_captions: [] },
            use_coords: false,
            use_order: true,
          };
          parameters.v4_negative_prompt = {
            caption: { base_caption: customNeg, char_captions: [] },
            legacy_uc: false,
          };
        }

        const naiBody: Record<string, unknown> = {
          input: fullPositive,
          action: 'generate',
          parameters,
        };
        if (naiModel) {
          naiBody.model = naiModel;
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 60000);
        const naiRes = await fetch(naiUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${cleanKey}`,
          },
          body: JSON.stringify(naiBody),
          redirect: 'manual',
          signal: controller.signal,
        });
        clearTimeout(timer);

        if (naiRes.status >= 300 && naiRes.status < 400) {
          return res.status(502).json({ error: '画图接口返回重定向，请填写最终直连地址' });
        }

        const rawBuf = Buffer.from(await naiRes.arrayBuffer());
        if (!naiRes.ok) {
          let detail = `HTTP ${naiRes.status}`;
          try {
            const parsedErr = JSON.parse(rawBuf.toString('utf8'));
            detail = parsedErr.message || parsedErr.error?.message || parsedErr.detail || detail;
          } catch {
            const txt = rawBuf.toString('utf8').trim();
            if (txt && txt.length < 220 && !txt.startsWith('<')) detail = txt;
          }
          if (naiRes.status === 401) {
            return res.status(401).json({ error: `NAI 密钥无效或已过期 (401): ${detail}` });
          }
          if (naiRes.status === 402) {
            return res.status(402).json({ error: `NAI 额度不足或需有效订阅 (402): ${detail}` });
          }
          if (naiRes.status === 429) {
            return res.status(429).json({ error: `请求过于频繁，请稍后再试 (429): ${detail}` });
          }
          return res.status(naiRes.status).json({ error: `NAI 生图接口错误: ${detail}` });
        }

        const binaryDataUrl = extractImageDataUrlFromBinary(rawBuf);
        if (binaryDataUrl) {
          return res.json({ imageUrl: binaryDataUrl });
        }

        try {
          const jsonData = JSON.parse(rawBuf.toString('utf8'));
          const item = jsonData.data?.[0] || jsonData.images?.[0] || {};
          const b64 =
            item.b64_json ||
            (typeof item === 'string' ? item : '') ||
            jsonData.image ||
            jsonData.b64_json;
          if (b64) {
            const cleanB64 = String(b64).startsWith('data:image/')
              ? String(b64)
              : `data:image/png;base64,${b64}`;
            return res.json({ imageUrl: cleanB64 });
          }
          if (item.url || jsonData.imageUrl || jsonData.url) {
            return res.json({ imageUrl: item.url || jsonData.imageUrl || jsonData.url });
          }
        } catch {
          // ignore json parse failure
        }
        return res.status(502).json({ error: 'NAI 接口未返回可识别的图片压缩包或图像数据' });
      }

      // OpenAI / SiliconFlow / Custom OpenAI-compatible images/generations
      let targetUrl = rawEndpoint;
      if (!targetUrl) {
        if (chosenProvider === 'siliconflow') {
          targetUrl = 'https://api.siliconflow.cn/v1/images/generations';
        } else {
          targetUrl = 'https://api.openai.com/v1/images/generations';
        }
      }
      if (!targetUrl.includes('/images/generations')) {
        targetUrl = targetUrl.replace(/\/+$/, '');
        if (targetUrl.endsWith('/v1')) {
          targetUrl += '/images/generations';
        } else {
          targetUrl += '/v1/images/generations';
        }
      }
      targetUrl = await validateExternalImageEndpoint(targetUrl);

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (apiKey && String(apiKey).trim()) {
        headers.Authorization = `Bearer ${String(apiKey).trim()}`;
      }

      const isSiliconFlow = chosenProvider === 'siliconflow' || targetUrl.includes('siliconflow');
      const payload: Record<string, unknown> = {
        prompt: cleanPrompt,
        n: 1,
      };
      // Only send model when explicitly filled in (users may leave it blank!)
      if (rawModel) {
        payload.model = rawModel;
      }
      if (rawSize) {
        if (isSiliconFlow) {
          payload.image_size = rawSize;
        } else {
          payload.size = rawSize;
        }
      }
      const cleanNeg = String(negativePrompt || '').trim();
      if (cleanNeg) {
        payload.negative_prompt = cleanNeg;
      }
      // Merge dynamic/custom parameters directly
      for (const [k, v] of Object.entries(customParams)) {
        if (k === 'prompt') continue;
        payload[k] = v;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 60000);
      const apiRes = await fetch(targetUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        redirect: 'manual',
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (apiRes.status >= 300 && apiRes.status < 400) {
        return res.status(502).json({ error: '画图接口返回重定向，请填写完整直连地址' });
      }

      const data = await apiRes.json().catch(() => ({}));
      if (!apiRes.ok) {
        const errMsg = data.error?.message || data.message || `HTTP ${apiRes.status}`;
        return res.status(apiRes.status).json({ error: `画图接口返回错误: ${errMsg}` });
      }

      const item = data.data?.[0] || data.images?.[0] || {};
      const b64Json = item.b64_json;
      const directUrl = item.url;
      if (b64Json) {
        return res.json({ imageUrl: `data:image/png;base64,${b64Json}` });
      }
      if (directUrl) {
        return res.json({ imageUrl: directUrl });
      }
      return res.status(500).json({ error: '画图接口未返回有效图片地址' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: `画图请求异常: ${msg}` });
    }
  });

  // 8. 免费音乐搜索、酷狗扫码/Cookie 登录、播放流与歌词代理（网易云 + 酷狗 + iTunes 兜底）
  const isAllowedMusicHost = (rawUrl: string): boolean => {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
      const host = parsed.hostname.toLowerCase();
      if (
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '::1' ||
        host.startsWith('10.') ||
        host.startsWith('192.168.') ||
        host.startsWith('169.254.') ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
      ) {
        return false;
      }
      return (
        host === 'music.163.com' ||
        host.endsWith('.music.163.com') ||
        host.endsWith('.music.126.net') ||
        host.endsWith('.126.net') ||
        host.endsWith('.mzstatic.com') ||
        host === 'api.injahow.cn' ||
        host === 'kugou.com' ||
        host.endsWith('.kugou.com') ||
        host.endsWith('.kgimg.com')
      );
    } catch {
      return false;
    }
  };

  const kugouMd5 = (str: string): string => createHash('md5').update(str).digest('hex');

  const signatureKugouWeb = (params: Record<string, string | number>, data = ''): string => {
    const salt = 'NVPh5oo715z5DIWAeQlhMDsWXXQV4hwt';
    const sorted = Object.keys(params)
      .map(k => `${k}=${params[k]}`)
      .sort()
      .join('');
    return kugouMd5(`${salt}${sorted}${data}${salt}`);
  };

  const signatureKugouAndroid = (
    params: Record<string, string | number>,
    data = '',
    salt = 'OIlwieks28dk2k092lksi2UIkp'
  ): string => {
    const sorted = Object.keys(params)
      .sort()
      .map(k => `${k}=${params[k]}`)
      .join('');
    return kugouMd5(`${salt}${sorted}${data}${salt}`);
  };

  const makeKugouMid = (seed?: string): string => {
    const hex = kugouMd5(seed || randomBytes(16).toString('hex'));
    return BigInt(`0x${hex}`).toString();
  };

  const parseKugouCookie = (rawCookie: string): { token: string; userid: string; dfid: string } => {
    const out = { token: '', userid: '', dfid: '' };
    if (!rawCookie) return out;
    for (const part of rawCookie.split(';')) {
      const idx = part.indexOf('=');
      if (idx <= 0) continue;
      const k = part.slice(0, idx).trim().toLowerCase();
      const v = part.slice(idx + 1).trim();
      if (k === 'token' || k === 'kugou_token') out.token = v;
      if (k === 'userid' || k === 'kugou_userid') out.userid = v;
      if (k === 'dfid') out.dfid = v;
    }
    return out;
  };

  const formatKugouCover = (url?: string): string => {
    if (!url) return '';
    return url.replace('{size}', '400').replace(/^http:/, 'https:');
  };

  type UnifiedTrackPayload = {
    id: string;
    title: string;
    artist: string;
    album?: string;
    coverUrl?: string;
    durationMs?: number;
    source: 'netease' | 'kugou' | 'itunes';
    kugouHash?: string;
    kugouAlbumId?: string;
    feeHint?: string;
    streamUrl: string;
    lyricUrl?: string;
  };

  const searchKugouTracks = async (q: string): Promise<UnifiedTrackPayload[]> => {
    const r = await fetch(
      `http://mobilecdn.kugou.com/api/v3/search/song?format=json&keyword=${encodeURIComponent(q)}&page=1&pagesize=20`,
      { headers: { 'User-Agent': 'Mozilla/5.0' } }
    );
    if (!r.ok) return [];
    const d = (await r.json()) as {
      data?: {
        info?: Array<{
          hash?: string;
          songname?: string;
          singername?: string;
          album_name?: string;
          album_id?: string | number;
          duration?: number;
          privilege?: number;
          trans_param?: { union_cover?: string };
        }>;
      };
    };
    const list = d.data?.info || [];
    return list
      .filter(s => s.hash)
      .map(s => {
        const hash = String(s.hash);
        const albumId = s.album_id ? String(s.album_id) : '';
        const cover = formatKugouCover(s.trans_param?.union_cover);
        return {
          id: `kg_${hash}`,
          title: s.songname || '未知歌曲',
          artist: s.singername || '未知歌手',
          album: s.album_name || '',
          coverUrl: cover,
          durationMs: s.duration ? Number(s.duration) * 1000 : undefined,
          source: 'kugou' as const,
          kugouHash: hash,
          kugouAlbumId: albumId,
          feeHint: Number(s.privilege || 0) >= 8 ? 'VIP/版权曲目' : undefined,
          streamUrl: `/api/music/stream?source=kugou&hash=${encodeURIComponent(hash)}${albumId ? `&album_id=${encodeURIComponent(albumId)}` : ''}`,
          lyricUrl: `/api/music/lyric?source=kugou&hash=${encodeURIComponent(hash)}`,
        };
      });
  };

  const searchNeteaseTracks = async (q: string): Promise<UnifiedTrackPayload[]> => {
    const apiRes = await fetch(
      `https://music.163.com/api/search/get?s=${encodeURIComponent(q)}&type=1&offset=0&total=true&limit=20`,
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36',
          Referer: 'https://music.163.com/',
          Cookie: 'os=pc; appver=2.9.7',
        },
      }
    );
    if (!apiRes.ok) return [];
    const data = (await apiRes.json()) as {
      result?: {
        songs?: Array<{
          id: number;
          name: string;
          duration?: number;
          artists?: Array<{ name?: string }>;
          album?: { name?: string; picUrl?: string; artist?: { img1v1Url?: string } };
        }>;
      };
    };
    return (data.result?.songs || []).map(s => {
      const songId = String(s.id);
      const artist = (s.artists || []).map(a => a.name).filter(Boolean).join(' / ') || '未知歌手';
      const pic = s.album?.picUrl || s.album?.artist?.img1v1Url || '';
      return {
        id: songId,
        title: s.name || '未知歌曲',
        artist,
        album: s.album?.name || '',
        coverUrl: pic ? pic.replace(/^http:/, 'https:') : '',
        durationMs: s.duration || 0,
        source: 'netease' as const,
        streamUrl: `/api/music/stream?source=netease&id=${encodeURIComponent(songId)}`,
        lyricUrl: `/api/music/lyric?source=netease&id=${encodeURIComponent(songId)}`,
      };
    });
  };

  // 酷狗二维码登录：获取二维码 key 与 Base64 二维码图
  app.get('/api/music/kugou/qr/key', async (_req, res) => {
    try {
      const clienttime = Math.floor(Date.now() / 1000);
      const mid = makeKugouMid();
      const dfid = '-';
      const params: Record<string, string | number> = {
        dfid,
        mid,
        uuid: '-',
        appid: 1001,
        clientver: 20489,
        clienttime,
        type: 1,
        plat: 4,
        srcappid: 2919,
        qrcode_txt: 'https://h5.kugou.com/apps/loginQRCode/html/index.html?appid=1005&',
      };
      params.signature = signatureKugouWeb(params);
      const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
      const r = await fetch(`https://login-user.kugou.com/v2/qrcode?${qs}`, {
        headers: { dfid, mid, clienttime: String(clienttime), 'User-Agent': 'Mozilla/5.0' },
      });
      const json = (await r.json()) as {
        status?: number;
        error_code?: number;
        data?: { qrcode?: string; qrcode_img?: string };
      };
      if (!json.data?.qrcode) {
        return res.status(502).json({ error: '酷狗二维码生成失败，请稍后重试' });
      }
      return res.json({
        key: json.data.qrcode,
        qrImg: json.data.qrcode_img || '',
        mid,
        dfid,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: `酷狗二维码接口异常: ${msg}` });
    }
  });

  // 酷狗二维码扫码状态检测
  app.get('/api/music/kugou/qr/check', async (req, res) => {
    const key = String(req.query.key || '').trim();
    const mid = String(req.query.mid || makeKugouMid()).trim();
    const dfid = String(req.query.dfid || '-').trim();
    if (!key) {
      return res.status(400).json({ error: '缺少二维码 key' });
    }
    try {
      const clienttime = Math.floor(Date.now() / 1000);
      const params: Record<string, string | number> = {
        dfid,
        mid,
        uuid: '-',
        appid: 1005,
        clientver: 20489,
        clienttime,
        plat: 4,
        srcappid: 2919,
        qrcode: key,
      };
      params.signature = signatureKugouWeb(params);
      const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
      const r = await fetch(`https://login-user.kugou.com/v2/get_userinfo_qrcode?${qs}`, {
        headers: { dfid, mid, clienttime: String(clienttime), 'User-Agent': 'Mozilla/5.0' },
      });
      const json = (await r.json()) as {
        data?: {
          status?: number;
          token?: string;
          userid?: string | number;
          username?: string;
          nickname?: string;
          pic?: string;
        };
      };
      const code = Number(json.data?.status ?? 1);
      if (code === 0) return res.json({ status: 'expired', code });
      if (code === 2) {
        return res.json({
          status: 'scanned',
          code,
          nickname: json.data?.nickname || json.data?.username || '',
          avatar: formatKugouCover(json.data?.pic),
        });
      }
      if (code === 4 && json.data?.token) {
        const uid = String(json.data.userid || '');
        const token = String(json.data.token || '');
        const cleanDfid = dfid !== '-' ? dfid : kugouMd5(`${uid}_${Date.now()}`).slice(0, 24);
        const cookieStr = `token=${token}; userid=${uid}; dfid=${cleanDfid}`;
        return res.json({
          status: 'confirmed',
          code,
          auth: {
            userid: uid,
            token,
            cookie: cookieStr,
            dfid: cleanDfid,
            nickname: json.data.nickname || json.data.username || `酷狗用户 ${uid.slice(-4)}`,
            avatar: formatKugouCover(json.data.pic),
            updatedAt: Date.now(),
          },
        });
      }
      return res.json({ status: 'waiting', code });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: `酷狗登录状态查询异常: ${msg}` });
    }
  });

  // 酷狗 Cookie / Token + UserID 手动配置登录
  app.post('/api/music/kugou/login/cookie', async (req, res) => {
    const body = (req.body || {}) as { cookie?: string; token?: string; userid?: string; nickname?: string };
    const parsedFromCookie = parseKugouCookie(String(body.cookie || ''));
    const token = String(body.token || parsedFromCookie.token || '').trim();
    const userid = String(body.userid || parsedFromCookie.userid || '').trim();
    const dfid = parsedFromCookie.dfid || kugouMd5(`${userid || 'kg'}_${Date.now()}`).slice(0, 24);

    if (!token || !userid || !/^\d+$/.test(userid)) {
      return res.status(400).json({ error: '请填写有效的酷狗 UserID（纯数字）与 Token，或粘贴完整 Cookie' });
    }

    const cookieStr = `token=${token}; userid=${userid}; dfid=${dfid}`;
    return res.json({
      ok: true,
      auth: {
        userid,
        token,
        cookie: cookieStr,
        dfid,
        nickname: String(body.nickname || '').trim() || `酷狗账号 ${userid.slice(-4)}`,
        updatedAt: Date.now(),
      },
    });
  });

  app.get('/api/music/hot', async (req, res) => {
    const platform = String(req.query.platform || 'netease').toLowerCase();

    if (platform === 'kugou') {
      try {
        const r = await fetch(
          'http://mobilecdn.kugou.com/api/v3/rank/song?rankid=8888&page=1&pagesize=30&format=json',
          { headers: { 'User-Agent': 'Mozilla/5.0' } }
        );
        if (r.ok) {
          const data = (await r.json()) as {
            data?: {
              info?: Array<{
                hash?: string;
                filename?: string;
                album_id?: string | number;
                duration?: number;
                privilege?: number;
                trans_param?: { union_cover?: string };
              }>;
            };
          };
          const tracks: UnifiedTrackPayload[] = (data.data?.info || [])
            .filter(item => item.hash)
            .map(item => {
              const hash = String(item.hash);
              const rawName = String(item.filename || '未知歌曲');
              const parts = rawName.split(' - ');
              const artist = parts.length > 1 ? parts[0].trim() : '未知歌手';
              const title = parts.length > 1 ? parts.slice(1).join(' - ').trim() : rawName;
              const albumId = item.album_id ? String(item.album_id) : '';
              return {
                id: `kg_${hash}`,
                title,
                artist,
                coverUrl: formatKugouCover(item.trans_param?.union_cover),
                durationMs: item.duration ? Number(item.duration) * 1000 : undefined,
                source: 'kugou' as const,
                kugouHash: hash,
                kugouAlbumId: albumId,
                feeHint: Number(item.privilege || 0) >= 8 ? 'VIP/版权曲目' : undefined,
                streamUrl: `/api/music/stream?source=kugou&hash=${encodeURIComponent(hash)}${albumId ? `&album_id=${encodeURIComponent(albumId)}` : ''}`,
                lyricUrl: `/api/music/lyric?source=kugou&hash=${encodeURIComponent(hash)}`,
              };
            });
          return res.json({ tracks });
        }
      } catch {
        // fall through
      }
      return res.json({ tracks: [] });
    }

    try {
      const r = await fetch('https://api.injahow.cn/meting/?server=netease&type=playlist&id=3778678', {
        headers: { 'User-Agent': 'Mozilla/5.0' },
      });
      if (r.ok) {
        const list = (await r.json()) as Array<{ name?: string; artist?: string; url?: string; pic?: string; lrc?: string }>;
        if (Array.isArray(list) && list.length > 0) {
          const tracks = list.slice(0, 30).map((item, idx) => {
            const idMatch = String(item.url || '').match(/id=(\d+)/);
            const songId = idMatch?.[1] || `hot_${idx}`;
            return {
              id: songId,
              title: item.name || '未知歌曲',
              artist: item.artist || '未知歌手',
              coverUrl: item.pic ? String(item.pic).replace(/^http:/, 'https:') : '',
              source: 'netease',
              streamUrl: `/api/music/stream?source=netease&id=${encodeURIComponent(songId)}`,
              lyricUrl: `/api/music/lyric?source=netease&id=${encodeURIComponent(songId)}`,
            };
          });
          return res.json({ tracks });
        }
      }
    } catch {
      // fall through
    }

    try {
      const fallback = await fetch('https://itunes.apple.com/search?term=%E5%8D%8E%E8%AF%AD%E6%B5%81%E8%A1%8C&media=music&limit=15');
      const data = (await fallback.json()) as { results?: Array<Record<string, unknown>> };
      const tracks = (data.results || [])
        .filter(item => item.previewUrl)
        .map(item => ({
          id: String(item.trackId || Math.random()),
          title: String(item.trackName || '未知歌曲'),
          artist: String(item.artistName || '未知歌手'),
          album: String(item.collectionName || ''),
          coverUrl: String(item.artworkUrl100 || '').replace('100x100', '300x300'),
          durationMs: Number(item.trackTimeMillis || 30000),
          source: 'itunes',
          streamUrl: `/api/music/stream?source=itunes&url=${encodeURIComponent(String(item.previewUrl))}`,
        }));
      return res.json({ tracks });
    } catch {
      return res.json({ tracks: [] });
    }
  });

  app.get('/api/music/search', async (req, res) => {
    const q = String(req.query.q || '').trim();
    const platform = String(req.query.platform || 'all').toLowerCase();
    if (!q) {
      return res.status(400).json({ error: '请输入搜索关键词', tracks: [] });
    }

    const collected: UnifiedTrackPayload[] = [];
    const tasks: Array<Promise<UnifiedTrackPayload[]>> = [];

    if (platform === 'kugou') {
      tasks.push(searchKugouTracks(q).catch(() => []));
    } else if (platform === 'netease') {
      tasks.push(searchNeteaseTracks(q).catch(() => []));
    } else {
      tasks.push(searchNeteaseTracks(q).catch(() => []));
      tasks.push(searchKugouTracks(q).catch(() => []));
    }

    const batches = await Promise.all(tasks);
    if (batches.length === 2) {
      const maxLen = Math.max(batches[0].length, batches[1].length);
      for (let i = 0; i < maxLen; i += 1) {
        if (batches[0][i]) collected.push(batches[0][i]);
        if (batches[1][i]) collected.push(batches[1][i]);
      }
    } else if (batches[0]) {
      collected.push(...batches[0]);
    }

    if (collected.length === 0) {
      try {
        const itunesRes = await fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&limit=15`
        );
        if (itunesRes.ok) {
          const d = (await itunesRes.json()) as { results?: Array<Record<string, unknown>> };
          for (const item of d.results || []) {
            if (!item.previewUrl) continue;
            collected.push({
              id: `it_${item.trackId}`,
              title: String(item.trackName || '未知歌曲'),
              artist: String(item.artistName || '未知歌手'),
              album: String(item.collectionName || ''),
              coverUrl: String(item.artworkUrl100 || '').replace('100x100', '300x300'),
              durationMs: Number(item.trackTimeMillis || 30000),
              source: 'itunes',
              streamUrl: `/api/music/stream?source=itunes&url=${encodeURIComponent(String(item.previewUrl))}`,
            });
          }
        }
      } catch {
        // ignore
      }
    }

    return res.json({ tracks: collected.slice(0, 35) });
  });

  app.get('/api/music/stream', async (req, res) => {
    try {
      const source = String(req.query.source || 'netease');
      const id = String(req.query.id || '').trim();
      const hash = String(req.query.hash || '').trim();
      const albumId = String(req.query.album_id || '0').trim();
      const rawUrl = String(req.query.url || '').trim();

      let targetAudioUrl = '';

      if (source === 'itunes' && rawUrl && isAllowedMusicHost(rawUrl)) {
        targetAudioUrl = rawUrl;
      } else if (source === 'kugou' && /^[a-fA-F0-9]{16,64}$/.test(hash)) {
        const kgToken = String(req.headers['x-kugou-token'] || req.query.token || '').trim();
        const kgUserid = String(req.headers['x-kugou-userid'] || req.query.userid || '').trim();
        const kgDfid = String(req.headers['x-kugou-dfid'] || req.query.dfid || '').trim() || kugouMd5(hash).slice(0, 24);
        const cookieStr =
          kgToken && kgUserid ? `token=${kgToken}; userid=${kgUserid}; dfid=${kgDfid}` : '';

        if (kgToken && kgUserid && /^\d+$/.test(kgUserid)) {
          try {
            const clienttime = Math.floor(Date.now() / 1000);
            const mid = makeKugouMid(kgUserid);
            const appid = 1005;
            const key = kugouMd5(`${hash.toLowerCase()}57ae12eb6890223e355ccfcb74edf70d${appid}${mid}${kgUserid}`);
            const params: Record<string, string | number> = {
              album_id: Number(albumId) || 0,
              area_code: 1,
              hash: hash.toLowerCase(),
              ssa_flag: 'is_fromtrack',
              version: 11430,
              page_id: 151369488,
              quality: 128,
              album_audio_id: 0,
              behavior: 'play',
              pid: 2,
              cmd: 26,
              pidversion: 3001,
              IsFreePart: 0,
              ppage_id: '463467626,350369493,788954147',
              cdnBackup: 1,
              module: '',
              clientver: 11430,
              dfid: kgDfid,
              mid,
              uuid: '-',
              appid,
              clienttime,
              token: kgToken,
              userid: kgUserid,
              key,
            };
            params.signature = signatureKugouAndroid(params);
            const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
            const v5Res = await fetch(`http://trackercdn.kugou.com/v5/url?${qs}`, {
              headers: {
                'User-Agent': 'Android15-1070-11083-46-0-DiscoveryDRADProtocol-wifi',
                dfid: kgDfid,
                mid,
                clienttime: String(clienttime),
              },
            });
            const v5Json = (await v5Res.json().catch(() => ({}))) as { url?: string[]; backupUrl?: string[] };
            const cand = v5Json.url?.[0] || v5Json.backupUrl?.[0] || '';
            if (cand && isAllowedMusicHost(cand)) {
              targetAudioUrl = cand;
            }
          } catch {
            // fallback to m.kugou.com playInfo
          }
        }

        if (!targetAudioUrl) {
          const playRes = await fetch(
            `http://m.kugou.com/app/i/getSongInfo.php?cmd=playInfo&hash=${encodeURIComponent(hash)}`,
            {
              headers: {
                'User-Agent': 'Mozilla/5.0',
                ...(cookieStr ? { Cookie: cookieStr } : {}),
              },
            }
          );
          if (playRes.ok) {
            const info = (await playRes.json().catch(() => ({}))) as {
              url?: string;
              backup_url?: string[];
            };
            const candidate = info.url || (Array.isArray(info.backup_url) ? info.backup_url[0] : '') || '';
            if (candidate && isAllowedMusicHost(candidate)) {
              targetAudioUrl = candidate;
            }
          }
        }
      } else if (id && /^\d+$/.test(id)) {
        const resolveRes = await fetch(
          `https://api.injahow.cn/meting/?server=netease&type=url&id=${encodeURIComponent(id)}`,
          { redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0' } }
        );
        const location = resolveRes.headers.get('location') || '';
        if (location && isAllowedMusicHost(location) && !location.endsWith('/404')) {
          targetAudioUrl = location;
        } else {
          const outerCheck = await fetch(`https://music.163.com/song/media/outer/url?id=${id}.mp3`, {
            method: 'HEAD',
            redirect: 'manual',
            headers: { 'User-Agent': 'Mozilla/5.0' },
          });
          const outerLoc = outerCheck.headers.get('location') || '';
          if (outerLoc && isAllowedMusicHost(outerLoc) && !outerLoc.includes('/404')) {
            targetAudioUrl = outerLoc;
          }
        }
      }

      if (!targetAudioUrl || !isAllowedMusicHost(targetAudioUrl)) {
        return res.status(404).json({ error: '该歌曲版权受限或暂无免费可播音源，可登录酷狗账号或换一首试试' });
      }

      const fetchHeaders: Record<string, string> = {
        'User-Agent': 'Mozilla/5.0',
      };
      if (req.headers.range) {
        fetchHeaders.Range = String(req.headers.range);
      }

      const audioRes = await fetch(targetAudioUrl, { headers: fetchHeaders });
      if (!audioRes.ok && audioRes.status !== 206) {
        return res.status(audioRes.status).json({ error: '音源加载失败' });
      }

      const ct = audioRes.headers.get('content-type') || 'audio/mpeg';
      const cl = audioRes.headers.get('content-length');
      const cr = audioRes.headers.get('content-range');
      res.status(audioRes.status);
      res.setHeader('Content-Type', ct);
      res.setHeader('Accept-Ranges', 'bytes');
      if (cl) res.setHeader('Content-Length', cl);
      if (cr) res.setHeader('Content-Range', cr);

      const ab = await audioRes.arrayBuffer();
      return res.send(Buffer.from(ab));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: `音乐流代理异常: ${msg}` });
    }
  });

  app.get('/api/music/lyric', async (req, res) => {
    const source = String(req.query.source || 'netease');
    const id = String(req.query.id || '').trim();
    const hash = String(req.query.hash || '').trim();

    if (source === 'kugou' && /^[a-fA-F0-9]{16,64}$/.test(hash)) {
      try {
        const sRes = await fetch(
          `http://krcs.kugou.com/search?ver=1&man=yes&client=mobi&keyword=&duration=&hash=${encodeURIComponent(hash)}`,
          { headers: { 'User-Agent': 'Mozilla/5.0' } }
        );
        if (!sRes.ok) return res.json({ lrc: '' });
        const sJson = (await sRes.json()) as { candidates?: Array<{ id?: string; accesskey?: string }> };
        const cand = sJson.candidates?.[0];
        if (!cand?.id || !cand?.accesskey) return res.json({ lrc: '' });

        const dRes = await fetch(
          `http://lyrics.kugou.com/download?ver=1&client=pc&id=${encodeURIComponent(cand.id)}&accesskey=${encodeURIComponent(cand.accesskey)}&fmt=lrc&charset=utf8`,
          { headers: { 'User-Agent': 'Mozilla/5.0' } }
        );
        if (!dRes.ok) return res.json({ lrc: '' });
        const dJson = (await dRes.json()) as { content?: string };
        if (!dJson.content) return res.json({ lrc: '' });
        const decoded = Buffer.from(dJson.content, 'base64').toString('utf8');
        return res.json({ lrc: decoded.slice(0, 14000) });
      } catch {
        return res.json({ lrc: '' });
      }
    }

    if (!id || !/^\d+$/.test(id)) {
      return res.json({ lrc: '' });
    }
    try {
      const r = await fetch(`https://api.injahow.cn/meting/?server=netease&type=lrc&id=${encodeURIComponent(id)}`, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
      });
      if (!r.ok) return res.json({ lrc: '' });
      const lrc = await r.text();
      return res.json({ lrc: lrc.slice(0, 12000) });
    } catch {
      return res.json({ lrc: '' });
    }
  });

  // 通用安全音频代理（解决第三方音频直链 CORS / 防盗链导致的自定义铃声播放受阻）
  app.get('/api/audio/proxy', async (req, res) => {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl) {
      return res.status(400).json({ error: '缺少音频 URL 参数' });
    }
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return res.status(400).json({ error: '无效的音频 URL' });
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return res.status(400).json({ error: '仅支持 HTTP/HTTPS 音频外链' });
    }
    const host = parsed.hostname.toLowerCase();
    const isPrivateOrLocal =
      host === 'localhost' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host);
    if (isPrivateOrLocal) {
      return res.status(403).json({ error: '禁止代理内网或本地地址' });
    }

    try {
      const headers: Record<string, string> = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Referer: `${parsed.origin}/`,
      };
      if (req.headers.range) {
        headers.Range = String(req.headers.range);
      }
      const upstream = await fetch(parsed.toString(), { headers, redirect: 'follow' });
      if (!upstream.ok && upstream.status !== 206) {
        return res.status(upstream.status).json({ error: `上游音频请求失败 (HTTP ${upstream.status})` });
      }
      const ct = upstream.headers.get('content-type') || 'audio/mpeg';
      const cl = upstream.headers.get('content-length');
      const cr = upstream.headers.get('content-range');
      res.status(upstream.status);
      res.setHeader('Content-Type', ct.includes('text/html') ? 'application/octet-stream' : ct);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Access-Control-Allow-Origin', '*');
      if (cl) res.setHeader('Content-Length', cl);
      if (cr) res.setHeader('Content-Range', cr);
      const ab = await upstream.arrayBuffer();
      return res.send(Buffer.from(ab));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(502).json({ error: `音频代理异常: ${msg}` });
    }
  });

  // 8. 中国实时天气查询代理 (高德天气 / 腾讯天气 / 中国气象多源联动)
  app.get('/api/weather', async (req, res) => {
    const rawCity = String(req.query.city || '').trim();
    const amapKey = String(req.query.amapKey || '').trim();
    if (!rawCity) {
      return res.status(400).json({ error: '请输入要查询的城市名' });
    }
    const cleanCityQuery = rawCity.replace(/[市省区县]$/g, '') || rawCity;
    const chinaToday = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);

    try {
      // 1) 如果填写了高德 Key，优先查高德实时天气 + 预报（必要时先解析城市 adcode 提高命中率）
      if (amapKey) {
        try {
          const fetchAmapWeatherByCity = async (cityParam: string) => {
            const [liveRes, allRes] = await Promise.all([
              fetch(
                `https://restapi.amap.com/v3/weather/weatherInfo?key=${encodeURIComponent(amapKey)}&city=${encodeURIComponent(cityParam)}&extensions=base`
              ),
              fetch(
                `https://restapi.amap.com/v3/weather/weatherInfo?key=${encodeURIComponent(amapKey)}&city=${encodeURIComponent(cityParam)}&extensions=all`
              ),
            ]);
            const liveJson = (await liveRes.json().catch(() => ({}))) as {
              status?: string;
              info?: string;
              infocode?: string;
              lives?: Array<{
                city?: string;
                weather?: string;
                temperature?: string;
                humidity?: string;
                winddirection?: string;
                windpower?: string;
              }>;
            };
            const allJson = (await allRes.json().catch(() => ({}))) as {
              status?: string;
              forecasts?: Array<{
                city?: string;
                casts?: Array<{
                  date?: string;
                  dayweather?: string;
                  nightweather?: string;
                  daytemp?: string;
                  nighttemp?: string;
                }>;
              }>;
            };
            return {
              liveJson,
              live: liveJson.status === '1' ? liveJson.lives?.[0] : undefined,
              casts: allJson.status === '1' ? allJson.forecasts?.[0]?.casts || [] : [],
            };
          };

          let weatherRes = await fetchAmapWeatherByCity(rawCity);
          if (!weatherRes.live && weatherRes.liveJson.status === '1') {
            const distRes = await fetch(
              `https://restapi.amap.com/v3/config/district?key=${encodeURIComponent(amapKey)}&keywords=${encodeURIComponent(cleanCityQuery)}&subdistrict=0`
            );
            const distJson = (await distRes.json().catch(() => ({}))) as {
              status?: string;
              districts?: Array<{ adcode?: string; name?: string }>;
            };
            const adcode = distJson.status === '1' ? distJson.districts?.[0]?.adcode : undefined;
            if (adcode) {
              weatherRes = await fetchAmapWeatherByCity(adcode);
            }
          }

          const { live, casts, liveJson } = weatherRes;
          if (live && live.temperature !== undefined) {
            const forecast = casts.slice(0, 3).map(c => ({
              date: String(c.date || ''),
              condition: String(c.dayweather || c.nightweather || live.weather || '晴'),
              minC: Math.round(Number(c.nighttemp ?? live.temperature ?? 0)),
              maxC: Math.round(Number(c.daytemp ?? live.temperature ?? 0)),
            }));
            const windText =
              live.winddirection || live.windpower
                ? `${live.winddirection || ''}风${live.windpower ? ` ${live.windpower}级` : ''}`.replace('风风', '风')
                : undefined;
            return res.json({
              ok: true,
              weather: {
                city: live.city || rawCity,
                condition: live.weather || '晴',
                tempC: Math.round(Number(live.temperature)),
                humidity: Number.isFinite(Number(live.humidity)) ? Math.round(Number(live.humidity)) : undefined,
                windText,
                tempMin: forecast[0]?.minC,
                tempMax: forecast[0]?.maxC,
                source: '高德天气',
                forecast,
                queriedAt: Date.now(),
              },
            });
          }
          console.warn(
            `[Amap] weather fallback for "${rawCity}": status=${liveJson.status || 'unknown'} info=${liveJson.info || 'empty'} infocode=${liveJson.infocode || ''}`
          );
        } catch (err) {
          console.warn(`[Amap] weather request error for "${rawCity}":`, err instanceof Error ? err.message : String(err));
        }
      }

      // 2) 腾讯天气（国内城市与区县精确实况 + 空气质量 + 预报，免 Key）
      try {
        const cityRes = await fetch(
          `https://wis.qq.com/city/like?source=pc&city=${encodeURIComponent(cleanCityQuery)}`,
          { headers: { Referer: 'https://tianqi.qq.com/' } }
        );
        const cityJson = (await cityRes.json().catch(() => ({}))) as {
          status?: number;
          data?: Record<string, string>;
        };
        const entries = Object.values(cityJson.data || {});
        if (cityJson.status === 200 && entries.length > 0) {
          const picked =
            entries.find(v => v.split(',').some(p => p.trim() === cleanCityQuery || p.trim() === rawCity)) ||
            entries[0];
          const [province, city, county] = picked.split(',').map(s => s.trim());
          if (province && city) {
            const qqQs = new URLSearchParams({
              source: 'xw',
              weather_type: 'observe|forecast_24h|air',
              province,
              city,
            });
            if (county) qqQs.set('county', county);
            const qqRes = await fetch(`https://wis.qq.com/weather/common?${qqQs.toString()}`, {
              headers: { Referer: 'https://tianqi.qq.com/' },
            });
            const qqJson = (await qqRes.json().catch(() => ({}))) as {
              status?: number;
              data?: {
                observe?: {
                  degree?: string;
                  weather?: string;
                  humidity?: string;
                  wind_direction_name?: string;
                  wind_power?: string;
                };
                air?: {
                  aqi?: number;
                  aqi_name?: string;
                };
                forecast_24h?: Record<
                  string,
                  {
                    time?: string;
                    day_weather?: string;
                    night_weather?: string;
                    min_degree?: string;
                    max_degree?: string;
                  }
                >;
              };
            };
            const obs = qqJson.data?.observe;
            if (qqJson.status === 200 && obs && obs.degree !== undefined) {
              const allDays = Object.values(qqJson.data?.forecast_24h || {}).filter(d => d && d.time);
              const upcoming = allDays.filter(d => String(d.time) >= chinaToday);
              const fcList = (upcoming.length > 0 ? upcoming : allDays).slice(0, 3);
              const forecast = fcList.map(d => ({
                date: String(d.time || ''),
                condition: String(d.day_weather || d.night_weather || obs.weather || '晴'),
                minC: Math.round(Number(d.min_degree ?? obs.degree ?? 0)),
                maxC: Math.round(Number(d.max_degree ?? obs.degree ?? 0)),
              }));
              const windText =
                obs.wind_direction_name || obs.wind_power
                  ? `${obs.wind_direction_name || ''}${obs.wind_power ? ` ${obs.wind_power}级` : ''}`.trim()
                  : undefined;
              const airInfo = qqJson.data?.air;
              const aqiStr =
                airInfo && airInfo.aqi_name
                  ? `${airInfo.aqi_name}${typeof airInfo.aqi === 'number' ? ` ${airInfo.aqi}` : ''}`
                  : undefined;
              return res.json({
                ok: true,
                weather: {
                  city: county || city || rawCity,
                  condition: String(obs.weather || '晴'),
                  tempC: Math.round(Number(obs.degree)),
                  humidity: Number.isFinite(Number(obs.humidity)) ? Math.round(Number(obs.humidity)) : undefined,
                  windText,
                  aqi: aqiStr,
                  tempMin: forecast[0]?.minC,
                  tempMax: forecast[0]?.maxC,
                  source: '腾讯天气',
                  forecast,
                  queriedAt: Date.now(),
                },
              });
            }
          }
        }
      } catch {
        // fall through to UApiPro China Weather
      }

      // 3) 中国气象聚合接口 (uapis.cn)
      try {
        const uRes = await fetch(
          `https://uapis.cn/api/v1/misc/weather?city=${encodeURIComponent(cleanCityQuery)}&extended=true&forecast=true`
        );
        if (uRes.ok) {
          const uJson = (await uRes.json().catch(() => ({}))) as {
            city?: string;
            weather?: string;
            temperature?: number;
            temp_min?: number;
            temp_max?: number;
            humidity?: number;
            wind_direction?: string;
            wind_power?: string;
            aqi?: number;
            aqi_category?: string;
            forecast?: Array<{
              date?: string;
              weather_day?: string;
              weather_night?: string;
              temp_min?: number;
              temp_max?: number;
            }>;
          };
          if (typeof uJson.temperature === 'number' && uJson.weather) {
            const forecast = (uJson.forecast || []).slice(0, 3).map(d => ({
              date: String(d.date || ''),
              condition: String(d.weather_day || d.weather_night || uJson.weather || '晴'),
              minC: Math.round(Number(d.temp_min ?? uJson.temperature ?? 0)),
              maxC: Math.round(Number(d.temp_max ?? uJson.temperature ?? 0)),
            }));
            const windText =
              uJson.wind_direction || uJson.wind_power
                ? `${uJson.wind_direction || ''}${uJson.wind_power ? ` ${uJson.wind_power}级` : ''}`.trim()
                : undefined;
            const aqiStr = uJson.aqi_category
              ? `${uJson.aqi_category}${typeof uJson.aqi === 'number' ? ` ${uJson.aqi}` : ''}`
              : undefined;
            return res.json({
              ok: true,
              weather: {
                city: uJson.city || rawCity,
                condition: uJson.weather,
                tempC: Math.round(uJson.temperature),
                humidity: typeof uJson.humidity === 'number' ? Math.round(uJson.humidity) : undefined,
                windText,
                aqi: aqiStr,
                tempMin: typeof uJson.temp_min === 'number' ? Math.round(uJson.temp_min) : forecast[0]?.minC,
                tempMax: typeof uJson.temp_max === 'number' ? Math.round(uJson.temp_max) : forecast[0]?.maxC,
                source: '中国气象',
                forecast,
                queriedAt: Date.now(),
              },
            });
          }
        }
      } catch {
        // fall through to international wttr.in fallback
      }

      // 4) 海外城市兜底 (wttr.in 中文)
      const wttrRes = await fetch(`https://wttr.in/${encodeURIComponent(rawCity)}?format=j1&lang=zh`, {
        headers: { 'User-Agent': 'curl/8.0.1' },
      });
      if (wttrRes.ok) {
        const wttr = (await wttrRes.json().catch(() => ({}))) as {
          current_condition?: Array<{
            temp_C?: string;
            FeelsLikeC?: string;
            humidity?: string;
            windspeedKmph?: string;
            lang_zh?: Array<{ value?: string }>;
            weatherDesc?: Array<{ value?: string }>;
          }>;
          weather?: Array<{
            date?: string;
            mintempC?: string;
            maxtempC?: string;
            hourly?: Array<{ lang_zh?: Array<{ value?: string }>; weatherDesc?: Array<{ value?: string }> }>;
          }>;
        };
        const cur = wttr.current_condition?.[0];
        if (cur) {
          const forecast = (wttr.weather || []).slice(0, 3).map(d => ({
            date: String(d.date || ''),
            condition: String(
              d.hourly?.[4]?.lang_zh?.[0]?.value ||
                d.hourly?.[4]?.weatherDesc?.[0]?.value ||
                cur.lang_zh?.[0]?.value ||
                '晴'
            ),
            minC: Math.round(Number(d.mintempC ?? cur.temp_C ?? 0)),
            maxC: Math.round(Number(d.maxtempC ?? cur.temp_C ?? 0)),
          }));
          return res.json({
            ok: true,
            weather: {
              city: rawCity,
              condition: String(cur.lang_zh?.[0]?.value || cur.weatherDesc?.[0]?.value || '晴'),
              tempC: Math.round(Number(cur.temp_C ?? 0)),
              feelsLikeC: Number.isFinite(Number(cur.FeelsLikeC)) ? Math.round(Number(cur.FeelsLikeC)) : undefined,
              humidity: Number.isFinite(Number(cur.humidity)) ? Math.round(Number(cur.humidity)) : undefined,
              windKmh: Number.isFinite(Number(cur.windspeedKmph)) ? Math.round(Number(cur.windspeedKmph)) : undefined,
              tempMin: forecast[0]?.minC,
              tempMax: forecast[0]?.maxC,
              source: '国际气象',
              forecast,
              queriedAt: Date.now(),
            },
          });
        }
      }

      return res.status(404).json({ error: `未查到「${rawCity}」的天气信息` });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(502).json({ error: `天气服务请求失败: ${msg}` });
    }
  });

  const haversineMeters = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const R = 6371000;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
  };

  type NormalizedPoi = {
    id: string;
    name: string;
    address: string;
    pname?: string;
    cityname?: string;
    adname?: string;
    lng?: number;
    lat?: number;
    distanceMeters?: number;
    type?: string;
  };

  const queryAmapNearbyAndText = async (
    amapKey: string,
    kw: string,
    opts: { city?: string; userCity?: string; originLng?: number; originLat?: number }
  ): Promise<{ ok: boolean; pois: NormalizedPoi[]; error?: string }> => {
    const hasOrigin =
      typeof opts.originLng === 'number' &&
      Number.isFinite(opts.originLng) &&
      typeof opts.originLat === 'number' &&
      Number.isFinite(opts.originLat);
    const targetCity = (opts.city || opts.userCity || '').trim();
    const collected = new Map<string, NormalizedPoi>();

    const ingestPois = (
      rawPois: Array<{
        id?: string;
        name?: string;
        address?: string | string[];
        location?: string;
        pname?: string;
        cityname?: string;
        adname?: string;
        distance?: string | number;
        type?: string;
      }>
    ) => {
      for (const p of rawPois) {
        const [lngStr, latStr] = String(p.location || '').split(',');
        const lng = Number(lngStr);
        const lat = Number(latStr);
        const hasCoord = Number.isFinite(lng) && Number.isFinite(lat);
        const rawAddr = Array.isArray(p.address) ? p.address.join('') : String(p.address || '');
        const fullAddr = [p.pname, p.cityname !== p.pname ? p.cityname : '', p.adname, rawAddr]
          .filter(Boolean)
          .join('');
        const distFromApi = Number(p.distance);
        const distanceMeters = hasOrigin && hasCoord
          ? haversineMeters(opts.originLat!, opts.originLng!, lat, lng)
          : Number.isFinite(distFromApi) && distFromApi > 0
            ? Math.round(distFromApi)
            : undefined;
        const itemId = p.id || `${p.name}_${p.location}`;
        const existing = collected.get(itemId);
        if (!existing || (distanceMeters !== undefined && (existing.distanceMeters === undefined || distanceMeters < existing.distanceMeters))) {
          collected.set(itemId, {
            id: itemId,
            name: String(p.name || kw),
            address: fullAddr || rawAddr || '中国',
            pname: p.pname || '',
            cityname: p.cityname || p.pname || '',
            adname: p.adname || '',
            lng: hasCoord ? lng : undefined,
            lat: hasCoord ? lat : undefined,
            distanceMeters,
            type: p.type || '',
          });
        }
      }
    };

    // 1. 有用户坐标时优先用周边搜索（按距离从近到远，radius 50km）
    if (hasOrigin) {
      try {
        const aroundQs = new URLSearchParams({
          key: amapKey,
          location: `${opts.originLng!.toFixed(6)},${opts.originLat!.toFixed(6)}`,
          keywords: kw,
          radius: '50000',
          sortrule: 'distance',
          offset: '12',
          page: '1',
          extensions: 'base',
        });
        const aRes = await fetch(`https://restapi.amap.com/v3/place/around?${aroundQs.toString()}`);
        const aJson = (await aRes.json().catch(() => ({}))) as {
          status?: string;
          info?: string;
          infocode?: string;
          pois?: Array<{
            id?: string;
            name?: string;
            address?: string | string[];
            location?: string;
            pname?: string;
            cityname?: string;
            adname?: string;
            distance?: string | number;
            type?: string;
          }>;
        };
        if (aJson.status === '1' && Array.isArray(aJson.pois)) {
          ingestPois(aJson.pois);
        }
      } catch {
        // continue with text search fallback
      }
    }

    // 2. 补充文本搜索（优先限定用户所在城市）
    const textQs = new URLSearchParams({
      key: amapKey,
      keywords: kw,
      offset: '15',
      page: '1',
      extensions: 'base',
    });
    if (targetCity) {
      textQs.set('city', targetCity);
      textQs.set('citylimit', hasOrigin ? 'true' : 'false');
    }
    const tRes = await fetch(`https://restapi.amap.com/v3/place/text?${textQs.toString()}`);
    const tJson = (await tRes.json().catch(() => ({}))) as {
      status?: string;
      info?: string;
      infocode?: string;
      pois?: Array<{
        id?: string;
        name?: string;
        address?: string | string[];
        location?: string;
        pname?: string;
        cityname?: string;
        adname?: string;
        type?: string;
      }>;
    };
    if (tJson.status === '1' && Array.isArray(tJson.pois)) {
      ingestPois(tJson.pois);
    }

    // 仅在附近/同城完全没搜到时，才放宽做全国文本搜索（并严格按距离排序，供用户确认）
    if (collected.size === 0 && targetCity) {
      const wideQs = new URLSearchParams({
        key: amapKey,
        keywords: kw,
        offset: '12',
        page: '1',
        extensions: 'base',
      });
      const wRes = await fetch(`https://restapi.amap.com/v3/place/text?${wideQs.toString()}`);
      const wJson = (await wRes.json().catch(() => ({}))) as {
        status?: string;
        info?: string;
        infocode?: string;
        pois?: Array<{
          id?: string;
          name?: string;
          address?: string | string[];
          location?: string;
          pname?: string;
          cityname?: string;
          adname?: string;
          type?: string;
        }>;
      };
      if (wJson.status === '1' && Array.isArray(wJson.pois)) {
        ingestPois(wJson.pois);
      } else if (tJson.status !== '1') {
        return {
          ok: false,
          pois: [],
          error: `高德搜索失败 (${wJson.infocode || tJson.infocode || ''}): ${wJson.info || tJson.info || 'Key 无效或请求受限'}`,
        };
      }
    } else if (collected.size === 0 && tJson.status !== '1') {
      return {
        ok: false,
        pois: [],
        error: `高德搜索失败 (${tJson.infocode || ''}): ${tJson.info || 'Key 无效或请求受限'}`,
      };
    }

    const sorted = Array.from(collected.values()).sort((a, b) => {
      if (a.distanceMeters !== undefined && b.distanceMeters !== undefined) {
        return a.distanceMeters - b.distanceMeters;
      }
      if (a.distanceMeters !== undefined) return -1;
      if (b.distanceMeters !== undefined) return 1;
      return 0;
    });

    // 若存在同城/80km 内就近结果，严格剔除远距离外省结果
    const nearby = hasOrigin ? sorted.filter(p => p.distanceMeters !== undefined && p.distanceMeters <= 80000) : [];
    const finalPois = nearby.length > 0 ? nearby : sorted;
    return { ok: true, pois: finalPois };
  };

  // 免费免 Key 地点搜索（OpenStreetMap Nominatim 兜底，配合高德地图使用）
  const searchPlacesFree = async (
    keywords: string,
    city?: string,
    originLng?: number,
    originLat?: number
  ) => {
    const queryStr = [city?.trim(), keywords.trim()].filter(Boolean).join(' ');
    const hasOrigin =
      typeof originLng === 'number' &&
      Number.isFinite(originLng) &&
      typeof originLat === 'number' &&
      Number.isFinite(originLat);
    try {
      const nomQs = new URLSearchParams({
        q: queryStr,
        format: 'json',
        limit: '12',
        'accept-language': 'zh-CN,zh',
        addressdetails: '1',
      });
      if (hasOrigin) {
        const d = 0.6;
        nomQs.set('viewbox', `${originLng - d},${originLat + d},${originLng + d},${originLat - d}`);
      }
      const nomRes = await fetch(`https://nominatim.openstreetmap.org/search?${nomQs.toString()}`, {
        headers: { 'User-Agent': 'WeimianCompanion/1.0' },
      });
      if (nomRes.ok) {
        const list = (await nomRes.json().catch(() => [])) as Array<{
          place_id?: number;
          name?: string;
          display_name?: string;
          lat?: string;
          lon?: string;
          type?: string;
          address?: { state?: string; city?: string; town?: string; district?: string; road?: string };
        }>;
        if (Array.isArray(list) && list.length > 0) {
          const mapped: NormalizedPoi[] = list.map((item, idx) => {
            const lng = Number(item.lon);
            const lat = Number(item.lat);
            const hasCoord = Number.isFinite(lng) && Number.isFinite(lat);
            const addrParts = item.display_name ? item.display_name.split(',').map(s => s.trim()) : [];
            const shortName = item.name || addrParts[0] || keywords;
            const cityLabel = item.address?.city || item.address?.town || item.address?.state || city?.trim() || '';
            return {
              id: `osm_${item.place_id || idx}`,
              name: shortName,
              address: addrParts.slice(0, 4).join(' · ') || cityLabel || '中国',
              pname: item.address?.state || '',
              cityname: cityLabel,
              adname: item.address?.district || '',
              lng: hasCoord ? lng : undefined,
              lat: hasCoord ? lat : undefined,
              distanceMeters: hasOrigin && hasCoord ? haversineMeters(originLat!, originLng!, lat, lng) : undefined,
              type: item.type || '',
            };
          });
          mapped.sort((a, b) => {
            if (a.distanceMeters !== undefined && b.distanceMeters !== undefined) {
              return a.distanceMeters - b.distanceMeters;
            }
            if (a.distanceMeters !== undefined) return -1;
            if (b.distanceMeters !== undefined) return 1;
            return 0;
          });
          return mapped;
        }
      }
    } catch {
      // ignore fallback search failure
    }
    return [];
  };

  app.post('/api/place/search', async (req, res) => {
    try {
      const { key, keywords, city, userCity, originLng, originLat } = req.body || {};
      const amapKey = String(key || '').trim();
      const kw = String(keywords || '').trim();
      const numLng = Number(originLng);
      const numLat = Number(originLat);
      const hasOrigin = Number.isFinite(numLng) && Number.isFinite(numLat);
      if (!kw) {
        return res.status(400).json({ error: '请输入要搜索的地点或关键词' });
      }
      if (amapKey) {
        const result = await queryAmapNearbyAndText(amapKey, kw, {
          city: city ? String(city) : undefined,
          userCity: userCity ? String(userCity) : undefined,
          originLng: hasOrigin ? numLng : undefined,
          originLat: hasOrigin ? numLat : undefined,
        });
        if (result.ok) {
          console.log(`[Amap] place/search "${kw}" -> ${result.pois.length} pois (origin=${hasOrigin ? `${numLng},${numLat}` : 'none'})`);
          return res.json({ ok: true, pois: result.pois, provider: 'amap' });
        }
        console.warn(`[Amap] place/search fallback to free: ${result.error}`);
      }
      const freePois = await searchPlacesFree(
        kw,
        (city || userCity) ? String(city || userCity) : undefined,
        hasOrigin ? numLng : undefined,
        hasOrigin ? numLat : undefined
      );
      console.log(`[Amap] place/search(free) "${kw}" -> ${freePois.length} pois`);
      return res.json({ ok: true, pois: freePois, provider: 'free' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(502).json({ error: `地点搜索异常: ${msg}` });
    }
  });

  // 8.5 逆地理编码：将实时 GPS 经纬度解析为详细中文位置名称与街道地址
  app.post('/api/place/regeo', async (req, res) => {
    try {
      const { key, lng, lat } = req.body || {};
      const numLng = Number(lng);
      const numLat = Number(lat);
      if (!Number.isFinite(numLng) || !Number.isFinite(numLat)) {
        return res.status(400).json({ error: '无效的经纬度坐标' });
      }
      const amapKey = String(key || '').trim();

      if (amapKey) {
        const qs = new URLSearchParams({
          key: amapKey,
          location: `${numLng.toFixed(6)},${numLat.toFixed(6)}`,
          extensions: 'all',
          radius: '1000',
        });
        const apiRes = await fetch(`https://restapi.amap.com/v3/geocode/regeo?${qs.toString()}`);
        const json = (await apiRes.json().catch(() => ({}))) as {
          status?: string;
          regeocode?: {
            formatted_address?: string;
            addressComponent?: {
              province?: string;
              city?: string | string[];
              district?: string;
              township?: string;
              streetNumber?: { street?: string; number?: string };
            };
            pois?: Array<{ name?: string; address?: string }>;
          };
        };
        if (json.status === '1' && json.regeocode) {
          const ac = json.regeocode.addressComponent;
          const cityStr =
            (typeof ac?.city === 'string' && ac.city) ||
            (Array.isArray(ac?.city) ? ac.city[0] : '') ||
            ac?.province ||
            '';
          const topPoi = json.regeocode.pois?.[0];
          const streetPart = ac?.streetNumber?.street
            ? `${ac.streetNumber.street}${ac.streetNumber.number || ''}`
            : '';
          const name =
            topPoi?.name ||
            [ac?.district, ac?.township, streetPart].filter(Boolean).join('') ||
            '我的实时位置';
          const address =
            json.regeocode.formatted_address ||
            [cityStr, ac?.district, topPoi?.address || streetPart].filter(Boolean).join('');
          return res.json({
            ok: true,
            name,
            address,
            city: cityStr,
            lng: numLng,
            lat: numLat,
            provider: 'amap',
          });
        }
      }

      // 免 Key 逆地理编码兜底
      try {
        const nomQs = new URLSearchParams({
          lat: String(numLat),
          lon: String(numLng),
          format: 'json',
          'accept-language': 'zh-CN,zh',
          addressdetails: '1',
        });
        const nomRes = await fetch(`https://nominatim.openstreetmap.org/reverse?${nomQs.toString()}`, {
          headers: { 'User-Agent': 'WeimianCompanion/1.0' },
        });
        if (nomRes.ok) {
          const nomJson = (await nomRes.json().catch(() => ({}))) as {
            name?: string;
            display_name?: string;
            address?: {
              city?: string;
              town?: string;
              state?: string;
              district?: string;
              suburb?: string;
              road?: string;
              house_number?: string;
            };
          };
          const a = nomJson.address || {};
          const cityStr = a.city || a.town || a.state || '';
          const street = [a.road, a.house_number].filter(Boolean).join('');
          const name =
            nomJson.name ||
            street ||
            a.suburb ||
            a.district ||
            cityStr ||
            '我的实时位置';
          const parts = nomJson.display_name
            ? nomJson.display_name.split(',').map(s => s.trim()).slice(0, 4).reverse()
            : [cityStr, a.district || a.suburb, street].filter(Boolean);
          return res.json({
            ok: true,
            name,
            address: parts.join(' ') || `${numLat.toFixed(5)}, ${numLng.toFixed(5)}`,
            city: cityStr,
            lng: numLng,
            lat: numLat,
            provider: 'free',
          });
        }
      } catch {
        // fallback below
      }

      return res.json({
        ok: true,
        name: '我的实时位置',
        address: `经度 ${numLng.toFixed(5)}, 纬度 ${numLat.toFixed(5)}`,
        city: '',
        lng: numLng,
        lat: numLat,
        provider: 'gps',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(502).json({ error: `逆地理编码异常: ${msg}` });
    }
  });

  // 9. 高德地图 Web 服务代理 (POI 搜索 / 地理编码 / 路线规划)
  app.post('/api/amap/search', async (req, res) => {
    try {
      const { key, keywords, city, userCity, originLng, originLat } = req.body || {};
      const amapKey = String(key || '').trim();
      const kw = String(keywords || '').trim();
      const numLng = Number(originLng);
      const numLat = Number(originLat);
      const hasOrigin = Number.isFinite(numLng) && Number.isFinite(numLat);
      if (!kw) {
        return res.status(400).json({ error: '请输入要搜索的地点或关键词' });
      }
      if (!amapKey) {
        const freePois = await searchPlacesFree(
          kw,
          (city || userCity) ? String(city || userCity) : undefined,
          hasOrigin ? numLng : undefined,
          hasOrigin ? numLat : undefined
        );
        return res.json({ ok: true, pois: freePois, provider: 'free' });
      }
      const result = await queryAmapNearbyAndText(amapKey, kw, {
        city: city ? String(city) : undefined,
        userCity: userCity ? String(userCity) : undefined,
        originLng: hasOrigin ? numLng : undefined,
        originLat: hasOrigin ? numLat : undefined,
      });
      if (!result.ok) {
        return res.status(400).json({ error: result.error || '高德搜索失败' });
      }
      console.log(`[Amap] /api/amap/search "${kw}" -> ${result.pois.length} pois`);
      return res.json({ ok: true, pois: result.pois, provider: 'amap' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(502).json({ error: `高德搜索异常: ${msg}` });
    }
  });

  app.post('/api/amap/geocode', async (req, res) => {
    try {
      const { key, address, city, userCity, originLng, originLat } = req.body || {};
      const amapKey = String(key || '').trim();
      const addr = String(address || '').trim();
      const numLng = Number(originLng);
      const numLat = Number(originLat);
      const hasOrigin = Number.isFinite(numLng) && Number.isFinite(numLat);
      if (!amapKey) {
        return res.status(400).json({ error: '请先填写高德地图 Web 服务 Key' });
      }
      if (!addr) {
        return res.status(400).json({ error: '地址不能为空' });
      }
      const targetCity = String(city || userCity || '').trim();
      const qs = new URLSearchParams({ key: amapKey, address: addr });
      if (targetCity) qs.set('city', targetCity);
      const apiRes = await fetch(`https://restapi.amap.com/v3/geocode/geo?${qs.toString()}`);
      const json = (await apiRes.json().catch(() => ({}))) as {
        status?: string;
        info?: string;
        infocode?: string;
        geocodes?: Array<{ formatted_address?: string; location?: string; province?: string; city?: string; district?: string }>;
      };
      if (json.status !== '1') {
        return res.status(400).json({ error: `高德地理编码失败 (${json.infocode || ''}): ${json.info || '未知错误'}` });
      }
      const candidates = (json.geocodes || [])
        .filter(g => Boolean(g.location))
        .map((g, idx) => {
          const [lngStr, latStr] = String(g.location).split(',');
          const lng = Number(lngStr);
          const lat = Number(latStr);
          const distanceMeters = hasOrigin && Number.isFinite(lng) && Number.isFinite(lat)
            ? haversineMeters(numLat, numLng, lat, lng)
            : undefined;
          return {
            id: `geo_${idx}_${g.location}`,
            name: addr,
            address: g.formatted_address || addr,
            pname: g.province || '',
            cityname: typeof g.city === 'string' ? g.city : '',
            adname: g.district || '',
            lng,
            lat,
            distanceMeters,
          };
        })
        .sort((a, b) => {
          if (a.distanceMeters !== undefined && b.distanceMeters !== undefined) {
            return a.distanceMeters - b.distanceMeters;
          }
          if (a.distanceMeters !== undefined) return -1;
          if (b.distanceMeters !== undefined) return 1;
          return 0;
        });

      const first = candidates[0];
      if (!first) {
        return res.json({ ok: true, found: false, candidates: [] });
      }
      console.log(`[Amap] geocode "${addr}" -> ${candidates.length} candidates, nearest=${first.cityname} ${first.distanceMeters ?? '?'}m`);
      return res.json({
        ok: true,
        found: true,
        address: first.address,
        city: first.cityname || '',
        lng: first.lng,
        lat: first.lat,
        distanceMeters: first.distanceMeters,
        candidates,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(502).json({ error: `高德地理编码异常: ${msg}` });
    }
  });

  app.post('/api/amap/direction', async (req, res) => {
    try {
      const { key, origin, destination, mode, userCity, originLng, originLat } = req.body || {};
      const amapKey = String(key || '').trim();
      const numLng = Number(originLng);
      const numLat = Number(originLat);
      const hasOrigin = Number.isFinite(numLng) && Number.isFinite(numLat);
      if (!amapKey) {
        return res.status(400).json({ error: '请先填写高德地图 Web 服务 Key' });
      }
      const resolveLoc = async (input: string): Promise<{ coord: string; name: string; city?: string } | null> => {
        const clean = String(input || '').trim();
        if (!clean) return null;
        if (/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(clean)) {
          return { coord: clean, name: clean };
        }
        const poiRes = await queryAmapNearbyAndText(amapKey, clean, {
          userCity: userCity ? String(userCity) : undefined,
          originLng: hasOrigin ? numLng : undefined,
          originLat: hasOrigin ? numLat : undefined,
        });
        if (poiRes.ok && poiRes.pois[0]?.lng !== undefined && poiRes.pois[0]?.lat !== undefined) {
          const p = poiRes.pois[0];
          return { coord: `${p.lng},${p.lat}`, name: p.name, city: p.cityname };
        }
        const geoQs = new URLSearchParams({ key: amapKey, address: clean });
        if (userCity && String(userCity).trim()) geoQs.set('city', String(userCity).trim());
        const gRes = await fetch(`https://restapi.amap.com/v3/geocode/geo?${geoQs.toString()}`);
        const gJson = (await gRes.json().catch(() => ({}))) as {
          status?: string;
          geocodes?: Array<{ formatted_address?: string; location?: string; city?: string }>;
        };
        const firstGeo = gJson.geocodes?.[0];
        if (gJson.status === '1' && firstGeo?.location) {
          return { coord: firstGeo.location, name: firstGeo.formatted_address || clean, city: firstGeo.city };
        }
        return null;
      };

      const oLoc = await resolveLoc(origin);
      const dLoc = await resolveLoc(destination);
      if (!oLoc || !dLoc) {
        return res.status(400).json({ error: '未能在高德地图定位到起点或终点坐标' });
      }

      const travelMode = mode === 'walking' || mode === 'transit' ? mode : 'driving';
      const endpointPath =
        travelMode === 'walking'
          ? 'https://restapi.amap.com/v3/direction/walking'
          : travelMode === 'transit'
          ? 'https://restapi.amap.com/v3/direction/transit/integrated'
          : 'https://restapi.amap.com/v3/direction/driving';
      const qs = new URLSearchParams({
        key: amapKey,
        origin: oLoc.coord,
        destination: dLoc.coord,
      });
      if (travelMode === 'transit') {
        const transitCity = String(userCity || oLoc.city || dLoc.city || '北京').trim();
        qs.set('city', transitCity);
      }
      const dirRes = await fetch(`${endpointPath}?${qs.toString()}`);
      const dirJson = (await dirRes.json().catch(() => ({}))) as {
        status?: string;
        info?: string;
        route?: {
          paths?: Array<{
            distance?: string;
            duration?: string;
            steps?: Array<{ instruction?: string }>;
          }>;
          transits?: Array<{ duration?: string; walking_distance?: string }>;
        };
      };
      if (dirJson.status !== '1') {
        return res.status(400).json({ error: `高德路径规划失败: ${dirJson.info || '请检查坐标或 Key'}` });
      }
      const path0 = dirJson.route?.paths?.[0];
      const transit0 = dirJson.route?.transits?.[0];
      const distMeters = Number(path0?.distance || transit0?.walking_distance || 0);
      const durSec = Number(path0?.duration || transit0?.duration || 0);
      const distanceText = distMeters >= 1000 ? `${(distMeters / 1000).toFixed(1)} 公里` : distMeters > 0 ? `${distMeters} 米` : '';
      const mins = Math.max(1, Math.round(durSec / 60));
      const durationText = mins >= 60 ? `${Math.floor(mins / 60)} 小时 ${mins % 60} 分钟` : durSec > 0 ? `约 ${mins} 分钟` : '';
      const steps = Array.isArray(path0?.steps)
        ? path0.steps.map(s => String(s.instruction || '').trim()).filter(Boolean).slice(0, 8)
        : undefined;
      console.log(`[Amap] direction (${travelMode}) ${oLoc.coord} -> ${dLoc.coord}: ${distanceText} ${durationText}`);
      return res.json({
        ok: true,
        originCoord: oLoc.coord,
        destCoord: dLoc.coord,
        distanceText,
        durationText,
        distanceMeters: Number.isFinite(distMeters) && distMeters > 0 ? distMeters : undefined,
        durationSeconds: Number.isFinite(durSec) && durSec > 0 ? durSec : undefined,
        steps,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(502).json({ error: `高德路径规划异常: ${msg}` });
    }
  });

  // ── 内置浏览器辅助接口：安全站点探测 & 中转站/公益站可用模型查询 ──
  const validateSafeBrowserUrl = async (rawUrl: string): Promise<string> => {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new Error('网址格式无效，请检查是否以 https:// 或 http:// 开头');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('仅支持 http 或 https 协议');
    }
    if (parsed.username || parsed.password) {
      throw new Error('网址不允许包含用户名或密码');
    }
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      !host ||
      host === 'localhost' ||
      host === 'localhost.localdomain' ||
      host === 'ip6-localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.localhost')
    ) {
      throw new Error('不允许访问本机或内网域名');
    }
    if (isIP(host) !== 0) {
      if (isPrivateOrReservedIp(host)) {
        throw new Error('不允许访问私有或保留 IP 地址');
      }
      return parsed.toString();
    }
    const records = await lookup(host, { all: true });
    if (!records.length) {
      throw new Error('无法解析该域名');
    }
    if (records.some(r => isPrivateOrReservedIp(r.address))) {
      throw new Error('域名解析指向受限内网地址，已阻止访问');
    }
    return parsed.toString();
  };

  const fetchWithSafeRedirects = async (
    initialUrl: string,
    init: RequestInit,
    maxHops = 3
  ): Promise<{ response: Response; finalUrl: string }> => {
    let currentUrl = await validateSafeBrowserUrl(initialUrl);
    for (let hop = 0; hop <= maxHops; hop++) {
      const response = await fetch(currentUrl, {
        ...init,
        redirect: 'manual',
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location || hop === maxHops) {
          return { response, finalUrl: currentUrl };
        }
        const nextUrl = new URL(location, currentUrl).toString();
        currentUrl = await validateSafeBrowserUrl(nextUrl);
        continue;
      }
      return { response, finalUrl: currentUrl };
    }
    throw new Error('重定向次数过多');
  };

  const readLimitedUtf8 = async (response: Response, maxBytes: number): Promise<string> => {
    if (!response.body) {
      const buf = Buffer.from(await response.arrayBuffer());
      return buf.subarray(0, maxBytes).toString('utf-8');
    }
    const reader = response.body.getReader();
    const chunks: Buffer[] = [];
    let total = 0;
    try {
      while (total < maxBytes) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          const remaining = maxBytes - total;
          const piece = Buffer.from(value.subarray(0, remaining));
          chunks.push(piece);
          total += piece.byteLength;
        }
      }
    } finally {
      try {
        await reader.cancel();
      } catch {
        // ignore cancel errors
      }
    }
    return Buffer.concat(chunks).toString('utf-8');
  };

  const decodeBasicEntities = (input: string): string =>
    input
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&#(\d+);/g, (_m, code) => {
        const num = Number(code);
        return Number.isFinite(num) && num > 0 && num < 0x110000 ? String.fromCodePoint(num) : '';
      })
      .replace(/\s+/g, ' ')
      .trim();

  const detectFrameRestriction = (
    headers: Headers
  ): { blocked: boolean; reason?: string } => {
    const xfo = (headers.get('x-frame-options') || '').trim().toUpperCase();
    if (xfo === 'DENY' || xfo.startsWith('DENY')) {
      return { blocked: true, reason: '该网站设置了禁止被其他网页内嵌（X-Frame-Options: DENY）' };
    }
    if (xfo === 'SAMEORIGIN' || xfo.startsWith('SAMEORIGIN')) {
      return { blocked: true, reason: '该网站仅允许同源页面内嵌（X-Frame-Options: SAMEORIGIN）' };
    }
    const csp = headers.get('content-security-policy') || '';
    const faMatch = csp.match(/frame-ancestors\s+([^;]+)/i);
    if (faMatch) {
      const directives = faMatch[1].trim().toLowerCase();
      if (directives.includes("'none'")) {
        return { blocked: true, reason: "该网站的安全策略禁止任何网页内嵌（CSP frame-ancestors 'none'）" };
      }
      if (!directives.includes('*') && !directives.includes('https:')) {
        return { blocked: true, reason: '该网站的安全策略限制了允许内嵌的来源（CSP frame-ancestors）' };
      }
    }
    return { blocked: false };
  };

  app.post('/api/browser/probe', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!rawUrl) {
      return res.status(400).json({ ok: false, error: '缺少目标网址' });
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const { response, finalUrl } = await fetchWithSafeRedirects(
        rawUrl,
        {
          method: 'GET',
          signal: controller.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
          },
        },
        3
      );
      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      const frame = detectFrameRestriction(response.headers);
      let title = '';
      if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
        const htmlHead = await readLimitedUtf8(response, 192 * 1024);
        const titleMatch = htmlHead.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        if (titleMatch?.[1]) {
          title = decodeBasicEntities(titleMatch[1]).slice(0, 120);
        }
      }
      return res.json({
        ok: true,
        reachable: response.status > 0 && response.status < 500,
        statusCode: response.status,
        finalUrl,
        title,
        contentType,
        frameBlocked: frame.blocked,
        frameReason: frame.reason,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const isAbort = err instanceof Error && err.name === 'AbortError';
      return res.json({
        ok: false,
        reachable: false,
        error: isAbort ? '网站响应超时' : msg,
      });
    } finally {
      clearTimeout(timer);
    }
  });

  app.post('/api/browser/probe-models', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    const rawKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
    if (!rawUrl) {
      return res.status(400).json({ ok: false, error: '缺少目标网址' });
    }
    let validatedUrl: string;
    try {
      validatedUrl = await validateSafeBrowserUrl(rawUrl);
    } catch (err: unknown) {
      return res.status(400).json({ ok: false, error: err instanceof Error ? err.message : '网址无效' });
    }

    const parsed = new URL(validatedUrl);
    const origin = parsed.origin;
    const cleanedPath = parsed.pathname.replace(/\/+$/, '').replace(/\/v1(\/models)?$/i, '');
    const apiBase = cleanedPath && cleanedPath !== '/' ? `${origin}${cleanedPath}` : origin;

    let siteName = '';
    const pricingModels = new Set<string>();
    const authModels = new Set<string>();
    const errors: string[] = [];

    const runTimedJsonFetch = async (target: string, headers: Record<string, string>) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const { response } = await fetchWithSafeRedirects(
          target,
          { method: 'GET', signal: controller.signal, headers },
          2
        );
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const text = await readLimitedUtf8(response, 1024 * 1024);
        return JSON.parse(text) as unknown;
      } finally {
        clearTimeout(timer);
      }
    };

    const baseHeaders = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
      Accept: 'application/json',
    };

    await Promise.all([
      (async () => {
        try {
          const data = (await runTimedJsonFetch(`${origin}/api/status`, baseHeaders)) as {
            data?: { system_name?: string };
          };
          const name = data?.data?.system_name;
          if (typeof name === 'string' && name.trim()) {
            siteName = name.trim().slice(0, 80);
          }
        } catch {
          // Optional endpoint
        }
      })(),
      (async () => {
        try {
          const data = (await runTimedJsonFetch(`${origin}/api/pricing`, baseHeaders)) as {
            data?: unknown;
          };
          const list = Array.isArray(data?.data) ? data.data : [];
          for (const item of list) {
            if (item && typeof item === 'object') {
              const name = (item as { model_name?: unknown; id?: unknown }).model_name ?? (item as { id?: unknown }).id;
              if (typeof name === 'string' && name.trim()) {
                pricingModels.add(name.trim());
              }
            }
          }
        } catch (err: unknown) {
          errors.push(`公开模型列表(${err instanceof Error ? err.message : '不可用'})`);
        }
      })(),
      rawKey
        ? (async () => {
            try {
              const data = (await runTimedJsonFetch(`${apiBase}/v1/models`, {
                ...baseHeaders,
                Authorization: `Bearer ${rawKey}`,
              })) as { data?: unknown };
              const list = Array.isArray(data?.data) ? data.data : [];
              for (const item of list) {
                if (item && typeof item === 'object') {
                  const id = (item as { id?: unknown; name?: unknown }).id ?? (item as { name?: unknown }).name;
                  if (typeof id === 'string' && id.trim()) {
                    authModels.add(id.trim());
                  }
                }
              }
            } catch (err: unknown) {
              errors.push(`/v1/models(${err instanceof Error ? err.message : '请求失败'})`);
            }
          })()
        : Promise.resolve(),
    ]);

    const merged = Array.from(new Set([...authModels, ...pricingModels]))
      .sort((a, b) => a.localeCompare(b))
      .slice(0, 500);

    const source =
      authModels.size > 0 && pricingModels.size > 0
        ? 'mixed'
        : authModels.size > 0
          ? 'v1_models'
          : pricingModels.size > 0
            ? 'pricing'
            : 'none';

    return res.json({
      ok: true,
      origin,
      siteName,
      models: merged,
      pricingModelCount: pricingModels.size,
      authenticatedModelCount: authModels.size,
      source,
      errors: errors.length > 0 ? errors : undefined,
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'), err => {
        if (err && !res.headersSent) {
          console.error(`Failed to send ${path.join(distDir, 'index.html')}:`, err);
          res.status(500).send('Frontend build missing. Ensure "npm run build" completed.');
        }
      });
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT} (NODE_ENV=${process.env.NODE_ENV || 'development'})`);
  });
}

startServer().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
