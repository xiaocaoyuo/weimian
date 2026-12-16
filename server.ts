import express from 'express';
import { createServer as createViteServer } from 'vite';
import { listVoices } from 'edge-tts-universal';
import { createHash, randomBytes, randomInt } from 'crypto';
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';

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

  // 0.5 轻量多语种翻译代理（用于非中文消息长按翻译兜底）
  app.post('/api/translate', async (req, res) => {
    try {
      const { text, sourceLang } = req.body || {};
      const clean = String(text || '').trim();
      if (!clean) {
        return res.status(400).json({ error: '待翻译文本不能为空' });
      }
      let sl = 'auto';
      if (sourceLang === 'zh-HK') sl = 'yue';
      else if (typeof sourceLang === 'string' && sourceLang !== 'auto') {
        sl = sourceLang.split('-')[0] || 'auto';
      }
      const gtxUrl =
        `https://translate.googleapis.com/translate_a/single?client=gtx` +
        `&sl=${encodeURIComponent(sl)}&tl=zh-CN&dt=t&q=${encodeURIComponent(clean)}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const r = await fetch(gtxUrl, {
        signal: controller.signal,
        headers: { 'User-Agent': 'Mozilla/5.0' },
      });
      clearTimeout(timer);
      if (!r.ok) {
        return res.status(r.status).json({ error: `翻译服务返回 HTTP ${r.status}` });
      }
      const data = await r.json();
      const segments = Array.isArray(data?.[0]) ? data[0] : [];
      const translatedText = segments
        .map((seg: unknown) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
        .join('')
        .trim();
      if (!translatedText) {
        return res.status(500).json({ error: '翻译结果为空' });
      }
      return res.json({ translatedText });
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

      const targetVoiceId = String(voiceId || 'male-qn-qingse').trim() || 'male-qn-qingse';
      const voiceSetting: Record<string, unknown> = {
        voice_id: targetVoiceId,
        speed: typeof speed === 'number' ? speed : 1.0,
        vol: typeof vol === 'number' ? vol : 1.0,
        pitch: typeof pitch === 'number' ? pitch : 0,
      };
      if (emotion && String(emotion).trim() && String(emotion).trim() !== 'auto') {
        voiceSetting.emotion = String(emotion).trim();
      }

      const payload: Record<string, unknown> = {
        model: String(model || 'speech-02-hd').trim(),
        text: cleanText,
        stream: false,
        voice_setting: voiceSetting,
        audio_setting: {
          sample_rate: 32000,
          bitrate: 128000,
          format: 'mp3',
          channel: 1,
        },
      };
      let appliedBoost = normalizeMinimaxLanguageBoost(languageBoost);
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

      // 若部分老旧模型或第三方中转不支持 language_boost，自动去掉该字段重发一次避免整条语音失败
      if (isFailed(result) && payload.language_boost) {
        const rawErr = String(
          result.data?.base_resp?.status_msg || result.data?.error?.message || ''
        ).toLowerCase();
        if (
          rawErr.includes('language_boost') ||
          rawErr.includes('language') ||
          rawErr.includes('invalid param') ||
          rawErr.includes('unsupported')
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
      const { lyrics, stylePrompt, apiKey, groupId, endpoint, musicModel, voiceId } = req.body || {};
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
        // 若账号暂未开通 music_generation，回退到 t2a_v2 轻声吟唱朗读并标注原因 header
        let t2aUrl = endpoint && String(endpoint).includes('/t2a') ? String(endpoint).trim() : `${host}/v1/t2a_v2`;
        if (groupId && !t2aUrl.includes('GroupId=')) {
          t2aUrl += `${t2aUrl.includes('?') ? '&' : '?'}GroupId=${encodeURIComponent(String(groupId).trim())}`;
        }
        const fallbackRes = await fetch(t2aUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${String(apiKey).trim()}`,
          },
          body: JSON.stringify({
            model: 'speech-02-hd',
            text: cleanLyrics.replace(/\n+/g, '，'),
            stream: false,
            voice_setting: {
              voice_id: String(voiceId || 'male-qn-qingse').trim(),
              speed: 0.9,
              vol: 1.0,
              pitch: 0,
              emotion: 'happy',
            },
            audio_setting: { sample_rate: 32000, bitrate: 128000, format: 'mp3', channel: 1 },
          }),
        });
        const fbData = await fallbackRes.json().catch(() => ({}));
        if (fallbackRes.ok && fbData.data?.audio && typeof fbData.data.audio === 'string') {
          res.setHeader('Content-Type', 'audio/mpeg');
          res.setHeader('X-MiniMax-Sing-Fallback', encodeURIComponent(errMsg));
          res.setHeader('Cache-Control', 'no-store');
          return res.send(Buffer.from(fbData.data.audio, 'hex'));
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
      const { audioBase64, mimeType, endpoint, apiKey, model } = req.body || {};
      if (!audioBase64 || typeof audioBase64 !== 'string') {
        return res.status(400).json({ error: '缺少音频数据' });
      }
      const targetEndpoint = String(endpoint || '').trim();
      if (!targetEndpoint) {
        return res.status(400).json({ error: '请先填写语音识别 API 地址' });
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
      form.append('model', String(model || 'whisper-1').trim());
      form.append('language', 'zh');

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
        return res.status(apiRes.status).json({ error: `语音识别失败: ${errMsg}` });
      }

      const transcript = String(data.text || rawText || '').trim();
      if (!transcript) {
        return res.status(500).json({ error: '语音识别返回为空' });
      }
      return res.json({ text: transcript });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: `语音识别请求异常: ${msg}` });
    }
  });

  // 7. 画图 / 生图代理 (Pollinations 免费 / OpenAI DALL-E / 硅基流动 FLUX / 自定义兼容接口)
  app.post('/api/image/generate', async (req, res) => {
    try {
      const { provider, prompt, endpoint, apiKey, model, size } = req.body || {};
      const cleanPrompt = String(prompt || '').trim();
      if (!cleanPrompt) {
        return res.status(400).json({ error: '画图提示词不能为空' });
      }

      const chosenProvider = String(provider || 'pollinations');
      const cleanSize = String(size || '768x1024');
      const [wStr, hStr] = cleanSize.split('x');
      const width = Number(wStr) || 768;
      const height = Number(hStr) || 1024;

      if (chosenProvider === 'pollinations') {
        const seed = Math.floor(Math.random() * 999999);
        const polModel = encodeURIComponent(String(model || 'flux').trim());
        const polUrl =
          `https://image.pollinations.ai/prompt/${encodeURIComponent(cleanPrompt)}` +
          `?width=${width}&height=${height}&model=${polModel}&seed=${seed}&nologo=true`;

        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 16000);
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

      // OpenAI / SiliconFlow / Custom OpenAI-compatible images/generations
      let targetUrl = String(endpoint || '').trim();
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

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (apiKey && String(apiKey).trim()) {
        headers.Authorization = `Bearer ${String(apiKey).trim()}`;
      }

      const isSiliconFlow = chosenProvider === 'siliconflow' || targetUrl.includes('siliconflow');
      const targetModel = String(
        model || (isSiliconFlow ? 'black-forest-labs/FLUX.1-schnell' : 'dall-e-3')
      ).trim();

      const payload: Record<string, unknown> = {
        model: targetModel,
        prompt: cleanPrompt,
        n: 1,
      };
      if (isSiliconFlow) {
        payload.image_size = cleanSize;
      } else {
        payload.size = cleanSize === '768x1024' ? '1024x1792' : cleanSize;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30000);
      const apiRes = await fetch(targetUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timer);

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

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
