import { ApiConfig, CharacterCard, KugouAuthState, MusicTrack } from '../types';
import { addLog } from './logger';
import { getRingtoneObjectUrl } from './ringtoneStore';

interface NativeTtsResult {
  ok: boolean;
  audioBase64?: string;
  error?: string;
}

declare global {
  interface Window {
    WeimianNativeTts?: {
      isAvailable?: () => boolean;
      synthesize?: (reqId: string, text: string, voice: string, rate: string, pitch: string) => void;
    };
    __weimianNativeTtsResolve?: (reqId: string, result: NativeTtsResult) => void;
  }
}

const pendingNativeTtsResolvers = new Map<string, (res: NativeTtsResult) => void>();

if (typeof window !== 'undefined') {
  window.__weimianNativeTtsResolve = (reqId: string, result: NativeTtsResult) => {
    const resolver = pendingNativeTtsResolvers.get(reqId);
    if (resolver) {
      pendingNativeTtsResolvers.delete(reqId);
      resolver(result);
    }
  };
}

function base64ToBlob(base64: string, mime = 'audio/mpeg'): Blob {
  const binStr = atob(base64);
  const len = binStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

async function synthesizeViaNativeAndroid(
  text: string,
  voice: string,
  rate: string,
  pitch: string
): Promise<Blob> {
  const bridge = typeof window !== 'undefined' ? window.WeimianNativeTts : undefined;
  if (!bridge || typeof bridge.synthesize !== 'function') {
    throw new Error('NO_NATIVE_TTS_BRIDGE');
  }
  const reqId = `ntts_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const res = await new Promise<NativeTtsResult>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      pendingNativeTtsResolvers.delete(reqId);
      reject(new Error('手机直连 EdgeTTS 超时'));
    }, 10000);
    pendingNativeTtsResolvers.set(reqId, result => {
      window.clearTimeout(timer);
      resolve(result);
    });
    try {
      bridge.synthesize!(reqId, text, voice, rate, pitch);
    } catch (err) {
      window.clearTimeout(timer);
      pendingNativeTtsResolvers.delete(reqId);
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
  if (!res.ok || !res.audioBase64) {
    throw new Error(res.error || '手机直连 EdgeTTS 未返回音频');
  }
  return base64ToBlob(res.audioBase64, 'audio/mpeg');
}

export interface EdgeVoiceItem {
  Name: string;
  ShortName: string;
  Gender: string;
  Locale: string;
  FriendlyName: string;
}

export interface MinimaxVoiceItem {
  voice_id: string;
  voice_name: string;
  category: string;
}

export interface MinimaxModelItem {
  id: string;
  name: string;
}

export type ResolvedVoiceConfig = ApiConfig & {
  _voiceLanguage?: CharacterCard['voiceLanguage'];
};

const CANTONESE_TEXT_PATTERN =
  /[咗啲咁冇喺嘅嘢乜佢]|唔[系係好得要洗駛知]|點解|邊[度個位]|傾偈|倾偈|做緊咩|做紧咩|有冇|系咪|係咪/;

export function resolveMinimaxLanguageBoost(
  explicitLang?: CharacterCard['voiceLanguage'],
  text?: string
): string {
  switch (explicitLang) {
    case 'zh-HK':
      return 'Chinese,Yue';
    case 'zh-CN':
    case 'zh-TW':
      return 'Chinese';
    case 'en-US':
      return 'English';
    case 'ja-JP':
      return 'Japanese';
    case 'ko-KR':
      return 'Korean';
    case 'de-DE':
      return 'German';
    case 'fr-FR':
      return 'French';
    case 'es-ES':
      return 'Spanish';
    case 'ru-RU':
      return 'Russian';
    default:
      if (text && CANTONESE_TEXT_PATTERN.test(text)) {
        return 'Chinese,Yue';
      }
      return 'auto';
  }
}

/**
 * 合并全局接口配置与单角色专属语音/音色/语种设置
 */
export function resolveCharacterVoiceConfig(
  apiConfig: ApiConfig,
  character?: CharacterCard
): ResolvedVoiceConfig {
  if (!character) return apiConfig;
  const provider = character.ttsProvider || apiConfig.ttsProvider || 'edge';
  const charCustomVoice = character.customVoiceId?.trim() || '';
  const charPickedVoice = character.voiceId?.trim() || '';
  const hasCharVoiceChoice = Boolean(charCustomVoice || charPickedVoice);

  const globalMmCustom =
    apiConfig.minimaxCustomVoiceId?.trim() ||
    (apiConfig.ttsProvider === 'minimax' ? apiConfig.ttsCustomVoiceId?.trim() || '' : '');

  const resolvedCustomVoiceId = charCustomVoice
    ? charCustomVoice
    : hasCharVoiceChoice
      ? ''
      : provider === 'minimax'
        ? globalMmCustom || apiConfig.ttsCustomVoiceId?.trim() || ''
        : apiConfig.ttsCustomVoiceId?.trim() || '';

  const resolvedMinimaxCustomVoice =
    provider === 'minimax'
      ? charCustomVoice
        ? charCustomVoice
        : charPickedVoice
          ? ''
          : globalMmCustom
      : apiConfig.minimaxCustomVoiceId?.trim() || '';

  const langCode = character.voiceLanguage;
  const fallbackEdgeByLang =
    langCode === 'zh-HK'
      ? 'zh-HK-WanLungNeural'
      : langCode === 'zh-TW'
        ? 'zh-TW-YunJheNeural'
        : langCode === 'en-US'
          ? 'en-US-AndrewNeural'
          : langCode === 'de-DE'
            ? 'de-DE-ConradNeural'
            : langCode === 'ja-JP'
              ? 'ja-JP-KeitaNeural'
              : langCode === 'ko-KR'
                ? 'ko-KR-InJoonNeural'
                : langCode === 'fr-FR'
                  ? 'fr-FR-HenriNeural'
                  : langCode === 'es-ES'
                    ? 'es-ES-AlvaroNeural'
                    : langCode === 'ru-RU'
                      ? 'ru-RU-DmitryNeural'
                      : apiConfig.edgeVoice || 'zh-CN-YunxiNeural';

  const edgeLower = (apiConfig.edgeVoice || '').toLowerCase();
  const langMatchPrefix =
    langCode && langCode !== 'auto'
      ? langCode.startsWith('zh-')
        ? langCode.toLowerCase()
        : langCode.toLowerCase().slice(0, 2)
      : '';

  const resolvedEdgeVoice =
    provider === 'edge' && charPickedVoice
      ? charPickedVoice
      : langMatchPrefix && !edgeLower.startsWith(langMatchPrefix)
        ? fallbackEdgeByLang
        : apiConfig.edgeVoice || fallbackEdgeByLang;

  const resolvedMinimaxVoice =
    provider === 'minimax' && charPickedVoice
      ? charPickedVoice
      : apiConfig.minimaxVoiceId || 'male-qn-qingse';

  const resolvedVolume =
    typeof character.voiceVolume === 'number' && Number.isFinite(character.voiceVolume)
      ? Math.min(2.0, Math.max(0, character.voiceVolume))
      : typeof apiConfig.ttsVolume === 'number' && Number.isFinite(apiConfig.ttsVolume)
        ? Math.min(2.0, Math.max(0, apiConfig.ttsVolume))
        : 1.0;

  return {
    ...apiConfig,
    ttsProvider: provider,
    edgeVoice: resolvedEdgeVoice,
    edgeRate: character.voiceRate || apiConfig.edgeRate || '+0%',
    edgePitch: character.voicePitch || apiConfig.edgePitch || '+0Hz',
    minimaxVoiceId: resolvedMinimaxVoice,
    minimaxCustomVoiceId: resolvedMinimaxCustomVoice,
    ttsCustomVoiceId: resolvedCustomVoiceId,
    ttsVolume: resolvedVolume,
    _voiceLanguage: character.voiceLanguage,
  };
}

export type EffectiveRingtoneMode = 'classic' | 'piano' | 'musicbox' | 'chime' | 'track' | 'custom_url';

export const CALL_RINGTONE_LABELS: Record<EffectiveRingtoneMode, string> = {
  piano: '温柔钢琴',
  musicbox: '八音盒',
  chime: '梦幻风铃',
  classic: '经典嘟嘟',
  track: '歌单音乐',
  custom_url: '自选歌曲/音频',
};

export function resolveTrackStreamUrl(track: MusicTrack | undefined, kugouAuth?: KugouAuthState): string {
  if (!track) return '';
  let resolved = track.streamUrl;
  if (
    track.source === 'kugou' &&
    resolved.startsWith('/api/music/stream') &&
    kugouAuth?.token &&
    kugouAuth?.userid
  ) {
    const sep = resolved.includes('?') ? '&' : '?';
    resolved += `${sep}token=${encodeURIComponent(kugouAuth.token)}&userid=${encodeURIComponent(kugouAuth.userid)}`;
    if (kugouAuth.dfid) {
      resolved += `&dfid=${encodeURIComponent(kugouAuth.dfid)}`;
    }
  }
  return resolved;
}

/**
 * 解析当前角色通话时应使用的等待接听铃声（直接按角色卡人设配置，默认温柔钢琴）
 */
export function resolveCallRingtoneConfig(
  _apiConfig: ApiConfig,
  character?: CharacterCard
): {
  mode: EffectiveRingtoneMode;
  trackId?: string;
  customUrl?: string;
  customName?: string;
  isCharCustom: boolean;
} {
  const charMode = character?.callRingtoneMode;
  if (charMode === 'custom_url') {
    return {
      mode: 'custom_url',
      customUrl: character?.callRingtoneUrl,
      customName: character?.callRingtoneName,
      isCharCustom: true,
    };
  }
  if (charMode && charMode !== 'inherit') {
    return {
      mode: charMode,
      trackId: charMode === 'track' ? character?.callRingtoneTrackId : undefined,
      isCharCustom: true,
    };
  }
  return {
    mode: 'piano',
    isCharCustom: false,
  };
}

class SoundEffects {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;
  private ringOscillator: OscillatorNode | null = null;
  private ringInterval: number | null = null;
  private ringTimeouts: number[] = [];
  private ringAudio: HTMLAudioElement | null = null;
  private ringSessionId = 0;
  private ringUnlockCleanup: (() => void) | null = null;
  private bgmAudio: HTMLAudioElement | null = null;
  private currentAudio: HTMLAudioElement | null = null;
  private currentAudioUrl: string | null = null;
  private currentBufferSource: AudioBufferSourceNode | null = null;
  private currentGainNode: GainNode | null = null;
  private currentEarpieceFilter: BiquadFilterNode | null = null;
  private currentBaseVolume = 1.0;
  private outputMode: 'normal' | 'speaker' | 'earpiece' = 'normal';
  private nativeRouteActive = false;
  private speechSessionId = 0;
  private autoUnlockInstalled = false;

  public getAudioOutputMode(): 'normal' | 'speaker' | 'earpiece' {
    return this.outputMode;
  }

  public setAudioOutputMode(mode: 'normal' | 'speaker' | 'earpiece') {
    this.outputMode = mode;
    let nativeHandled = false;
    try {
      const w = window as unknown as {
        WeimianNativeFiles?: {
          setAudioOutputRoute?: (route: string) => boolean;
        };
      };
      if (typeof w.WeimianNativeFiles?.setAudioOutputRoute === 'function') {
        nativeHandled = Boolean(w.WeimianNativeFiles.setAudioOutputRoute(mode));
      }
    } catch {
      nativeHandled = false;
    }
    this.nativeRouteActive = nativeHandled;

    // 实时调整正在播放的声音（原生路由已接管时保持全音量，Web/浏览器兜底时以柔和听筒增益与人声滤波模拟）
    const scale = this.getOutputVolumeScale();
    if (this.currentGainNode) {
      try {
        this.currentGainNode.gain.value = Math.min(2.0, Math.max(0, this.currentBaseVolume * scale));
      } catch {
        // ignore
      }
    }
    if (this.currentEarpieceFilter) {
      try {
        this.currentEarpieceFilter.type = mode === 'earpiece' && !nativeHandled ? 'bandpass' : 'allpass';
        this.currentEarpieceFilter.frequency.value = 1150;
        this.currentEarpieceFilter.Q.value = 0.65;
      } catch {
        // ignore
      }
    }
    if (this.currentAudio) {
      try {
        this.currentAudio.volume = Math.min(1.0, Math.max(0, this.currentBaseVolume * scale));
      } catch {
        // ignore
      }
    }
  }

  private getOutputVolumeScale(): number {
    if (this.outputMode === 'earpiece' && !this.nativeRouteActive) {
      return 0.4;
    }
    return 1.0;
  }

  private getContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public installAutoUnlock() {
    if (this.autoUnlockInstalled || typeof window === 'undefined') return;
    this.autoUnlockInstalled = true;
    const unlockOnGesture = () => {
      this.unlockAudio();
    };
    window.addEventListener('pointerdown', unlockOnGesture, { passive: true, capture: true });
    window.addEventListener('touchstart', unlockOnGesture, { passive: true, capture: true });
    window.addEventListener('keydown', unlockOnGesture, { passive: true, capture: true });
  }

  /**
   * 在用户点击发起通话/试听铃声/播放语音的同步事件循环中调用，提前解锁 WebAudio，避免异步挂载后被浏览器/APK WebView 静音策略拦截
   */
  public unlockAudio() {
    try {
      const ctx = this.getContext();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.01);
    } catch {
      // ignore unlock errors
    }
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    if (muted) {
      this.stopRingtone();
      this.stopCallBgm();
      this.stopSpeaking();
    }
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  // WeChat Message Sent "pop"
  public playSend() {
    if (this.isMuted) return;
    try {
      const ctx = this.getContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(650, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(980, ctx.currentTime + 0.08);

      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.1);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + 0.1);
    } catch {
      // Audio autoplay policy fallback
    }
  }

  // WeChat Message Received "ding-dong"
  public playReceive() {
    if (this.isMuted) return;
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;

      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(1046.5, now);
      gain1.gain.setValueAtTime(0.15, now);
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.18);

      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(1567.98, now + 0.1);
      gain2.gain.setValueAtTime(0.18, now + 0.1);
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(now + 0.1);
      osc2.stop(now + 0.35);
    } catch {
      // Audio autoplay policy fallback
    }
  }

  // Red packet open "cha-ching" gold coin chime
  public playCoin() {
    if (this.isMuted) return;
    try {
      const ctx = this.getContext();
      const notes = [987.77, 1318.51, 1567.98, 2093.0];
      const now = ctx.currentTime;
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.06);
        gain.gain.setValueAtTime(0.14, now + i * 0.06);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.3);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.06);
        osc.stop(now + i * 0.06 + 0.3);
      });
    } catch {
      // Audio policy
    }
  }

  private playMelodyPattern(notes: number[], stepSec: number, durSec: number, wave: OscillatorType = 'sine', peak = 0.12) {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = wave;
        const startAt = now + idx * stepSec;
        osc.frequency.setValueAtTime(freq, startAt);
        gain.gain.setValueAtTime(0.001, startAt);
        gain.gain.linearRampToValueAtTime(peak, startAt + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.001, startAt + durSec);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(startAt);
        osc.stop(startAt + durSec + 0.02);
      });
    } catch {
      // audio policy
    }
  }

  // WeChat Call Ringtone: 支持 经典嘟嘟 / 温柔钢琴 / 八音盒 / 梦幻风铃 / 歌单音乐 / 本地音频 / 任意自定义音频
  public startRingtone(
    mode: EffectiveRingtoneMode = 'piano',
    trackStreamUrl?: string,
    onFeedback?: (msg: string) => void
  ) {
    if (this.isMuted) return;
    this.stopRingtone();
    const session = ++this.ringSessionId;

    const startSynthFallback = (synthMode: EffectiveRingtoneMode, reason?: string) => {
      if (this.ringSessionId !== session) return;
      if (reason) onFeedback?.(reason);
      const playCycle = () => {
        if (this.ringSessionId !== session) return;
        if (synthMode === 'classic') {
          this.playMelodyPattern([425], 0, 0.72, 'sine', 0.18);
        } else if (synthMode === 'musicbox') {
          this.playMelodyPattern([1046.5, 1318.51, 1567.98, 1975.53, 1567.98, 1318.51], 0.16, 0.48, 'triangle', 0.11);
        } else if (synthMode === 'chime') {
          this.playMelodyPattern([587.33, 880, 1174.66, 1318.51, 1760], 0.14, 0.65, 'sine', 0.09);
        } else {
          this.playMelodyPattern([523.25, 659.25, 783.99, 987.77, 783.99, 659.25], 0.19, 0.75, 'triangle', 0.11);
        }
      };
      playCycle();
      this.ringInterval = window.setInterval(playCycle, synthMode === 'classic' ? 2400 : 2800);
    };

    const tryPlayMediaUrl = (urlToPlay: string, isProxyRetry: boolean) => {
      if (this.ringSessionId !== session) return;
      try {
        const audio = new Audio();
        audio.preload = 'auto';
        audio.loop = true;
        audio.volume = 0.68;
        audio.src = urlToPlay;
        this.ringAudio = audio;

        let settled = false;
        const retryViaProxyOrFallback = (reason: string) => {
          if (settled || this.ringSessionId !== session) return;
          settled = true;
          const canProxy =
            !isProxyRetry &&
            /^https?:\/\//i.test(urlToPlay) &&
            !urlToPlay.includes('/api/audio/proxy');
          if (canProxy) {
            addLog('info', 'Audio', '直连自定义铃声失败，自动切换服务端音频代理重试', `${reason} -> ${urlToPlay.slice(0, 80)}`);
            try {
              audio.pause();
              audio.src = '';
            } catch {
              // ignore
            }
            this.ringAudio = null;
            tryPlayMediaUrl(`/api/audio/proxy?url=${encodeURIComponent(urlToPlay)}`, true);
            return;
          }
          addLog('warn', 'Audio', '自定义通话铃声加载失败，已回退默认钢琴铃声', reason);
          this.stopRingtone();
          startSynthFallback('piano', `自定义铃声加载失败（${reason}），已临时切换默认钢琴铃声`);
        };

        audio.onerror = () => {
          const code = audio.error?.code;
          const desc =
            code === 1
              ? '加载被中止'
              : code === 2
                ? '网络错误或音源失效(404/VIP)'
                : code === 3
                  ? '音频解码失败'
                  : code === 4
                    ? '音源受限或格式不支持'
                    : '音频加载错误';
          retryViaProxyOrFallback(desc);
        };

        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch((err: unknown) => {
            if (settled || this.ringSessionId !== session) return;
            const errName = err instanceof DOMException ? err.name : '';
            const errMsg = err instanceof Error ? err.message : String(err);
            if (errName === 'NotAllowedError') {
              // 浏览器自动播放拦截：保留自定义铃声并在下次用户轻触屏幕时立即恢复，不直接判死刑
              addLog('warn', 'Audio', '浏览器拦截自动播放，等待轻触恢复自定义铃声', errMsg);
              onFeedback?.('轻触屏幕任意位置即可听到自定义铃声');
              const resumeOnGesture = () => {
                if (this.ringUnlockCleanup) {
                  this.ringUnlockCleanup();
                  this.ringUnlockCleanup = null;
                }
                if (this.ringSessionId === session && this.ringAudio) {
                  this.unlockAudio();
                  this.ringAudio.play().catch(() => {});
                }
              };
              window.addEventListener('pointerdown', resumeOnGesture, { once: true });
              window.addEventListener('keydown', resumeOnGesture, { once: true });
              this.ringUnlockCleanup = () => {
                window.removeEventListener('pointerdown', resumeOnGesture);
                window.removeEventListener('keydown', resumeOnGesture);
              };
              return;
            }
            retryViaProxyOrFallback(errMsg || '播放受阻');
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        addLog('warn', 'Audio', '创建自定义通话铃声失败', msg);
        startSynthFallback('piano', `铃声初始化失败（${msg}）`);
      }
    };

    if ((mode === 'track' || mode === 'custom_url') && trackStreamUrl) {
      if (trackStreamUrl.startsWith('idb://')) {
        void getRingtoneObjectUrl(trackStreamUrl).then(objUrl => {
          if (this.ringSessionId !== session) return;
          if (!objUrl) {
            addLog('warn', 'Audio', '本地 IndexedDB 铃声文件丢失，已回退钢琴铃声', trackStreamUrl);
            startSynthFallback('piano', '本地铃声缓存已失效，请重新上传音频文件');
            return;
          }
          tryPlayMediaUrl(objUrl, false);
        });
        return;
      }
      tryPlayMediaUrl(trackStreamUrl, false);
      return;
    }

    startSynthFallback(mode);
  }

  public stopRingtone() {
    this.ringSessionId++;
    if (this.ringUnlockCleanup) {
      this.ringUnlockCleanup();
      this.ringUnlockCleanup = null;
    }
    if (this.ringInterval) {
      clearInterval(this.ringInterval);
      this.ringInterval = null;
    }
    for (const id of this.ringTimeouts) {
      clearTimeout(id);
    }
    this.ringTimeouts = [];
    if (this.ringAudio) {
      try {
        this.ringAudio.onerror = null;
        this.ringAudio.pause();
        this.ringAudio.src = '';
      } catch {
        // ignore
      }
      this.ringAudio = null;
    }
    if (this.ringOscillator) {
      try {
        this.ringOscillator.stop();
        this.ringOscillator.disconnect();
      } catch {
        // ignore
      }
      this.ringOscillator = null;
    }
  }

  public startCallBgm(streamUrl: string, volume = 0.2) {
    if (this.isMuted || !streamUrl) return;
    this.stopCallBgm();
    try {
      const audio = new Audio(streamUrl);
      audio.loop = true;
      audio.volume = Math.min(0.8, Math.max(0.03, volume));
      this.bgmAudio = audio;
      audio.play().catch(() => {
        // ignore autoplay block
      });
    } catch {
      // ignore
    }
  }

  public setCallBgmVolume(volume: number) {
    if (this.bgmAudio) {
      this.bgmAudio.volume = Math.min(0.8, Math.max(0.03, volume));
    }
  }

  public stopCallBgm() {
    if (this.bgmAudio) {
      try {
        this.bgmAudio.pause();
        this.bgmAudio.src = '';
      } catch {
        // ignore
      }
      this.bgmAudio = null;
    }
  }

  private async playAudioBlob(
    blob: Blob,
    onEnd?: () => void,
    onError?: (err: string) => void,
    playbackRate = 1.0,
    volume = 1.0
  ) {
    this.stopSpeaking();
    const session = this.speechSessionId;
    if (!blob || blob.size < 64) {
      const errMsg = '语音接口返回空音频数据';
      addLog('error', 'TTS', errMsg);
      onError?.(errMsg);
      onEnd?.();
      return;
    }

    const safeRate = Math.min(2.0, Math.max(0.5, playbackRate));
    const safeVolume = Math.min(2.0, Math.max(0, Number.isFinite(volume) ? volume : 1.0));

    // 优先尝试 WebAudio 解码播放：在 Android APK WebView 中绕过 async fetch 后的手势过期与 blob: 拦截问题
    try {
      const ctx = this.getContext();
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }
      const arrBuf = await blob.arrayBuffer();
      if (this.speechSessionId !== session) return;
      const decoded = await ctx.decodeAudioData(arrBuf.slice(0));
      if (this.speechSessionId !== session) return;
      const source = ctx.createBufferSource();
      const filterNode = ctx.createBiquadFilter();
      filterNode.type = this.outputMode === 'earpiece' && !this.nativeRouteActive ? 'bandpass' : 'allpass';
      filterNode.frequency.value = 1150;
      filterNode.Q.value = 0.65;
      const gainNode = ctx.createGain();
      this.currentBaseVolume = safeVolume;
      gainNode.gain.value = Math.min(2.0, Math.max(0, safeVolume * this.getOutputVolumeScale()));
      source.buffer = decoded;
      source.playbackRate.value = safeRate;
      source.connect(filterNode);
      filterNode.connect(gainNode);
      gainNode.connect(ctx.destination);
      this.currentBufferSource = source;
      this.currentEarpieceFilter = filterNode;
      this.currentGainNode = gainNode;
      source.onended = () => {
        if (this.currentBufferSource === source) {
          this.currentBufferSource = null;
          this.currentEarpieceFilter = null;
          this.currentGainNode = null;
        }
        if (this.speechSessionId === session) {
          onEnd?.();
        }
      };
      source.start(0);
      return;
    } catch (webAudioErr) {
      if (this.speechSessionId !== session) return;
      addLog(
        'warn',
        'TTS',
        'WebAudio 解码播放未命中，改用 Audio 标签播放',
        webAudioErr instanceof Error ? webAudioErr.message : String(webAudioErr)
      );
    }

    // 兜底：使用 DataURL（比 blob: URL 更兼容 Android WebView）播放
    let mediaSrc = '';
    try {
      mediaSrc = await blobToDataUrl(blob);
    } catch {
      const objUrl = URL.createObjectURL(blob);
      this.currentAudioUrl = objUrl;
      mediaSrc = objUrl;
    }
    if (this.speechSessionId !== session) return;

    const audio = new Audio(mediaSrc);
    audio.playbackRate = safeRate;
    this.currentBaseVolume = safeVolume;
    audio.volume = Math.min(1.0, Math.max(0, safeVolume * this.getOutputVolumeScale()));
    this.currentAudio = audio;
    audio.onended = () => {
      if (this.currentAudio === audio) {
        this.currentAudio = null;
      }
      if (this.currentAudioUrl) {
        URL.revokeObjectURL(this.currentAudioUrl);
        this.currentAudioUrl = null;
      }
      onEnd?.();
    };
    audio.onerror = () => {
      if (this.currentAudio === audio) {
        this.currentAudio = null;
      }
      if (this.currentAudioUrl) {
        URL.revokeObjectURL(this.currentAudioUrl);
        this.currentAudioUrl = null;
      }
      const errMsg = '音频播放失败，请检查音量或音频格式';
      addLog('error', 'TTS', errMsg);
      onError?.(errMsg);
      onEnd?.();
    };
    audio.play().catch(err => {
      const errMsg = err instanceof Error ? err.message : '音频播放受阻';
      addLog('error', 'TTS', '音频播放被系统拦截', errMsg);
      onError?.(errMsg);
      onEnd?.();
    });
  }

  private parseEdgeRateMultiplier(rate?: string): number {
    if (!rate) return 1.0;
    const m = rate.match(/([+-]?\d+)/);
    if (!m) return 1.0;
    const pct = parseInt(m[1], 10);
    if (!Number.isFinite(pct)) return 1.0;
    return Math.min(2.0, Math.max(0.5, 1 + pct / 100));
  }

  private waitForBrowserVoices(timeoutMs = 350): Promise<SpeechSynthesisVoice[]> {
    const existing = window.speechSynthesis.getVoices();
    if (existing.length > 0) return Promise.resolve(existing);
    return new Promise(resolve => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        window.speechSynthesis.removeEventListener('voiceschanged', onChanged);
        resolve(window.speechSynthesis.getVoices());
      };
      const onChanged = () => {
        if (window.speechSynthesis.getVoices().length > 0) finish();
      };
      window.speechSynthesis.addEventListener('voiceschanged', onChanged);
      window.setTimeout(finish, timeoutMs);
    });
  }

  private async speakWithBrowser(
    cleanText: string,
    onEnd?: () => void,
    voiceHint?: string,
    explicitLang?: CharacterCard['voiceLanguage'],
    onEngineInfo?: (info: { engine: string; voice: string }) => void,
    onError?: (err: string) => void,
    volume = 1.0,
    rate = 1.0
  ) {
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      const msg = '当前设备或软件内核不支持本地浏览器语音合成，请检查网络后重试云端语音';
      addLog('error', 'TTS', msg);
      onError?.(msg);
      onEnd?.();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(cleanText);
      const hint = (voiceHint || '').toLowerCase();
      const targetLang =
        explicitLang && explicitLang !== 'auto'
          ? explicitLang
          : hint.startsWith('en-')
            ? 'en-US'
            : hint.startsWith('ja-')
              ? 'ja-JP'
              : hint.startsWith('ko-')
                ? 'ko-KR'
                : hint.startsWith('zh-hk')
                  ? 'zh-HK'
                  : hint.startsWith('zh-tw')
                    ? 'zh-TW'
                    : 'zh-CN';
      utterance.lang = targetLang;
      utterance.rate = Math.min(2.0, Math.max(0.5, Number.isFinite(rate) ? rate : 1.0));
      utterance.pitch = 1.0;
      const baseVol = Math.min(1.0, Math.max(0, Number.isFinite(volume) ? volume : 1.0));
      utterance.volume = Math.min(1.0, Math.max(0, baseVol * this.getOutputVolumeScale()));

      const wantsMale =
        /(yunxi|yunjian|yunyang|yunxia|yunfeng|yunhao|yunze|yunjhe|wanlung|andrew|guy|keita|injoon|henri|alvaro|dmitry|conrad|arnold|santa|clever_boy|cute_boy|junlang_nanyou|chunzhen_xuedi|lengdan_xiongzhang|badao_shaoye|presenter_male|audiobook_male|male-|male|man|boy|nan)/i.test(
          hint
        );
      const wantsFemale =
        !wantsMale &&
        /(xiao|hsiao|hiumaan|jenny|aria|nanami|sunhi|denise|elvira|svetlana|katja|female|girl|shaonv|yujie|chengshu|tianmei|tianxin|qiaopi|wumei|diadia|danya|lovely_girl|serene_woman|charming_lady|sweet_girl)/i.test(
          hint
        );

      const voices = await this.waitForBrowserVoices(350);
      let chosenName = voiceHint || '系统默认语音';
      if (voices.length > 0) {
        const exactCandidates = voices.filter(v => v.lang.toLowerCase() === targetLang.toLowerCase());
        const langPrefix = targetLang.split('-')[0];
        const prefixCandidates = voices.filter(v => v.lang.toLowerCase().startsWith(langPrefix));
        const pool = exactCandidates.length > 0 ? exactCandidates : prefixCandidates.length > 0 ? prefixCandidates : voices;
        const matched = pool.find(v => {
          const n = v.name.toLowerCase();
          if (wantsMale) {
            return /(yunxi|yunjian|yunyang|yunxia|yunjhe|wanlung|kangkang|andrew|male|man|guy|daniel|david|alex|george|keita|injoon|henri|conrad|alvaro|dmitry|男)/i.test(
              n
            );
          }
          if (wantsFemale) {
            return /(xiaoxiao|xiaoyi|xiaobei|xiaoni|hiumaan|hsiao|huihui|yaoyao|jenny|aria|nanami|sunhi|female|woman|ting|meijia|女)/i.test(
              n
            );
          }
          return false;
        });
        if (matched) {
          utterance.voice = matched;
          chosenName = matched.name;
        } else if (pool[0]) {
          utterance.voice = pool[0];
          chosenName = pool[0].name;
        }
      }

      onEngineInfo?.({
        engine: '浏览器本地兜底',
        voice: voiceHint || chosenName,
      });
      addLog('info', 'TTS', `已调用系统本地朗读 (${chosenName})`, `可用音色数: ${voices.length}`);

      let settled = false;
      let started = false;
      const doneOnce = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(startGuard);
        onEnd?.();
      };

      const startGuard = window.setTimeout(() => {
        if (!started && !settled) {
          const errMsg = voices.length === 0
            ? '当前手机 App 内置环境无本地离线音色且云端 TTS 未响应'
            : '系统本地朗读无响应，请改用云端语音或 MiniMax';
          addLog('warn', 'TTS', errMsg);
          onError?.(errMsg);
          doneOnce();
        }
      }, 2800);

      utterance.onstart = () => {
        started = true;
        window.clearTimeout(startGuard);
      };
      utterance.onend = doneOnce;
      utterance.onerror = () => {
        addLog('error', 'TTS', '系统本地朗读触发错误');
        onError?.('本地朗读播放失败');
        doneOnce();
      };
      window.speechSynthesis.speak(utterance);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      addLog('error', 'TTS', '系统本地朗读异常', msg);
      onError?.(msg);
      onEnd?.();
    }
  }

  // Unified TTS: EdgeTTS (default, free) / Minimax / Custom OpenAI Speech / Browser fallback
  public async speakText(
    text: string,
    apiConfigOrCallback?: Partial<ResolvedVoiceConfig> | (() => void),
    onEnd?: () => void,
    onError?: (err: string) => void,
    onEngineInfo?: (info: { engine: string; voice: string }) => void
  ) {
    this.unlockAudio();
    const callback = typeof apiConfigOrCallback === 'function' ? apiConfigOrCallback : onEnd;
    const config = typeof apiConfigOrCallback === 'object' ? apiConfigOrCallback : undefined;

    const cleanText = text
      .replace(/\*[^*]+\*/g, '')
      .replace(/（[^）]+）/g, '')
      .replace(/\([^)]+\)/g, '')
      .replace(/\{\{[^}]+\}\}/g, '')
      .trim() || text.trim();

    if (!cleanText) {
      callback?.();
      return;
    }

    const provider = config?.ttsProvider || 'edge';
    const customVoiceId = config?.ttsCustomVoiceId?.trim();
    const targetEdgeVoice = customVoiceId || config?.edgeVoice || 'zh-CN-YunxiNeural';
    const explicitLang = config?._voiceLanguage;
    const targetVolume =
      typeof config?.ttsVolume === 'number' && Number.isFinite(config.ttsVolume)
        ? Math.min(2.0, Math.max(0, config.ttsVolume))
        : 1.0;

    const resolvedBrowserRate =
      provider === 'minimax'
        ? Math.min(2.0, Math.max(0.5, Number(config?.minimaxSpeed ?? 1.0) || 1.0))
        : this.parseEdgeRateMultiplier(config?.edgeRate);

    if (provider === 'browser') {
      void this.speakWithBrowser(cleanText, callback, targetEdgeVoice, explicitLang, onEngineInfo, onError, targetVolume, resolvedBrowserRate);
      return;
    }

    if (provider === 'edge') {
      const targetRate = config?.edgeRate || '+0%';
      const targetPitch = config?.edgePitch || '+0Hz';

      // 优先尝试安卓 APK 原生直连 EdgeTTS（直接走手机网络，彻底绕过 Render 云端 IP 的 403/401 限制）
      if (typeof window !== 'undefined' && window.WeimianNativeTts?.synthesize) {
        try {
          const nativeBlob = await synthesizeViaNativeAndroid(
            cleanText,
            targetEdgeVoice,
            targetRate,
            targetPitch
          );
          onEngineInfo?.({ engine: 'edge-tts-native', voice: targetEdgeVoice });
          addLog('info', 'TTS', `手机直连语音合成成功 (${targetEdgeVoice})`, `引擎: edge-tts-native · 字节: ${nativeBlob.size}`);
          await this.playAudioBlob(nativeBlob, callback, onError, 1.0, targetVolume);
          return;
        } catch (nativeErr: unknown) {
          const nativeMsg = nativeErr instanceof Error ? nativeErr.message : String(nativeErr);
          if (nativeMsg !== 'NO_NATIVE_TTS_BRIDGE') {
            addLog('warn', 'TTS', '手机直连 EdgeTTS 失败，尝试服务器中转', nativeMsg);
          }
        }
      }

      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 18000);
      try {
        const res = await fetch('/api/tts/edge/synthesize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            text: cleanText,
            voice: targetEdgeVoice,
            rate: targetRate,
            pitch: targetPitch,
          }),
        });
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || `HTTP ${res.status}`);
        }
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const fbJson = await res.json().catch(() => ({} as { reason?: string }));
          addLog(
            'warn',
            'TTS',
            `云端 TTS 全部受限，尝试本地朗读 (${targetEdgeVoice})`,
            fbJson.reason || '服务器返回本地兜底标记'
          );
          void this.speakWithBrowser(cleanText, callback, targetEdgeVoice, explicitLang, onEngineInfo, onError, targetVolume, resolvedBrowserRate);
          return;
        }
        const engine = res.headers.get('x-tts-engine') || 'edge-neural-http';
        const usedVoice = res.headers.get('x-tts-voice') || targetEdgeVoice;
        const warningHeader = res.headers.get('x-tts-warning');
        const isFallbackEngine = engine === 'free-fallback' || engine === 'youdao-fallback';
        const rateMult = isFallbackEngine ? this.parseEdgeRateMultiplier(config?.edgeRate) : 1.0;
        const blob = await res.blob();
        onEngineInfo?.({
          engine,
          voice: usedVoice,
        });
        if (warningHeader) {
          addLog(
            'warn',
            'TTS',
            `EdgeTTS 自动切换备用引擎 (${engine})`,
            decodeURIComponent(warningHeader)
          );
        }
        addLog('info', 'TTS', `语音合成成功 (${usedVoice})`, `引擎: ${engine} · 字节: ${blob.size}`);
        await this.playAudioBlob(blob, callback, onError, rateMult, targetVolume);
        return;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        addLog('warn', 'TTS', `EdgeTTS 请求失败，回退本地朗读 (${targetEdgeVoice})`, msg);
        void this.speakWithBrowser(cleanText, callback, targetEdgeVoice, explicitLang, onEngineInfo, onError, targetVolume, resolvedBrowserRate);
        return;
      } finally {
        clearTimeout(timeout);
      }
    }

    if (provider === 'minimax') {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 18000);
      const targetMmVoice =
        config?.minimaxCustomVoiceId?.trim() ||
        customVoiceId ||
        config?.minimaxVoiceId?.trim() ||
        'male-qn-qingse';
      const languageBoost = resolveMinimaxLanguageBoost(explicitLang, cleanText);
      try {
        const res = await fetch('/api/tts/minimax/synthesize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            text: cleanText,
            apiKey: config?.minimaxApiKey || config?.voiceApiKey || config?.apiKey || '',
            groupId: config?.minimaxGroupId || '',
            endpoint: config?.minimaxEndpoint || 'https://api.minimax.chat/v1/t2a_v2',
            model: config?.minimaxModel || 'speech-02-hd',
            voiceId: targetMmVoice,
            speed: config?.minimaxSpeed ?? 1.0,
            pitch: config?.minimaxPitch ?? 0,
            emotion: config?.minimaxEmotion || 'auto',
            languageBoost,
          }),
        });
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || `HTTP ${res.status}`);
        }
        const usedBoost = res.headers.get('x-tts-lang-boost') || languageBoost;
        const blob = await res.blob();
        onEngineInfo?.({ engine: 'minimax-t2a', voice: targetMmVoice });
        addLog(
          'info',
          'TTS',
          `MiniMax 语音合成成功 (${targetMmVoice})`,
          `语种增强: ${usedBoost} · 字节: ${blob.size}`
        );
        await this.playAudioBlob(blob, callback, onError, 1.0, targetVolume);
        return;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        addLog('error', 'TTS', 'MiniMax 语音合成失败', msg);
        onError?.(msg);
        void this.speakWithBrowser(cleanText, callback, targetMmVoice, explicitLang, onEngineInfo, onError, targetVolume, resolvedBrowserRate);
        return;
      } finally {
        clearTimeout(timeout);
      }
    }

    if (provider === 'custom' && config?.voiceEndpoint) {
      const targetCustomVoice = customVoiceId || 'alloy';
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        const key = config.voiceApiKey || config.apiKey;
        if (key) headers.Authorization = `Bearer ${key}`;
        const res = await fetch(config.voiceEndpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: 'tts-1',
            input: cleanText,
            voice: targetCustomVoice,
          }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        onEngineInfo?.({ engine: 'custom-tts', voice: targetCustomVoice });
        addLog('info', 'TTS', '自定义语音接口合成成功', `字节: ${blob.size}`);
        await this.playAudioBlob(blob, callback, onError, 1.0, targetVolume);
        return;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        addLog('error', 'TTS', '自定义语音接口合成失败', msg);
        onError?.(msg);
        void this.speakWithBrowser(cleanText, callback, customVoiceId, explicitLang, onEngineInfo, onError, targetVolume);
        return;
      }
    }

    void this.speakWithBrowser(cleanText, callback, targetEdgeVoice, explicitLang, onEngineInfo, onError, targetVolume);
  }

  /**
   * 仅合成语音音频 Blob（不立即播放），用于通话中分句预加载流水线，大幅降低句间停顿延迟
   */
  public async synthesizeSpeechBlob(
    text: string,
    config?: Partial<ResolvedVoiceConfig>,
    signal?: AbortSignal
  ): Promise<{ blob: Blob; rateMult: number; volume: number } | null> {
    const cleanText =
      text
        .replace(/\*[^*]+\*/g, '')
        .replace(/（[^）]+）/g, '')
        .replace(/\([^)]+\)/g, '')
        .replace(/\{\{[^}]+\}\}/g, '')
        .trim() || text.trim();
    if (!cleanText) return null;

    const provider = config?.ttsProvider || 'edge';
    if (provider === 'browser') return null;

    const customVoiceId = config?.ttsCustomVoiceId?.trim();
    const targetEdgeVoice = customVoiceId || config?.edgeVoice || 'zh-CN-YunxiNeural';
    const explicitLang = config?._voiceLanguage;
    const targetVolume =
      typeof config?.ttsVolume === 'number' && Number.isFinite(config.ttsVolume)
        ? Math.min(2.0, Math.max(0, config.ttsVolume))
        : 1.0;

    if (provider === 'edge') {
      const targetRate = config?.edgeRate || '+0%';
      const targetPitch = config?.edgePitch || '+0Hz';
      if (typeof window !== 'undefined' && window.WeimianNativeTts?.synthesize) {
        try {
          const nativeBlob = await synthesizeViaNativeAndroid(
            cleanText,
            targetEdgeVoice,
            targetRate,
            targetPitch
          );
          if (signal?.aborted) return null;
          if (nativeBlob && nativeBlob.size >= 64) {
            return { blob: nativeBlob, rateMult: 1.0, volume: targetVolume };
          }
        } catch {
          // fallback to HTTP
        }
      }
      try {
        const res = await fetch('/api/tts/edge/synthesize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify({
            text: cleanText,
            voice: targetEdgeVoice,
            rate: targetRate,
            pitch: targetPitch,
          }),
        });
        if (!res.ok) return null;
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) return null;
        const engine = res.headers.get('x-tts-engine') || 'edge-neural-http';
        const isFallback = engine === 'free-fallback' || engine === 'youdao-fallback';
        const rateMult = isFallback ? this.parseEdgeRateMultiplier(config?.edgeRate) : 1.0;
        const blob = await res.blob();
        if (signal?.aborted || blob.size < 64) return null;
        return { blob, rateMult, volume: targetVolume };
      } catch {
        return null;
      }
    }

    if (provider === 'minimax') {
      const targetMmVoice =
        config?.minimaxCustomVoiceId?.trim() ||
        customVoiceId ||
        config?.minimaxVoiceId?.trim() ||
        'male-qn-qingse';
      const languageBoost = resolveMinimaxLanguageBoost(explicitLang, cleanText);
      try {
        const res = await fetch('/api/tts/minimax/synthesize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify({
            text: cleanText,
            apiKey: config?.minimaxApiKey || config?.voiceApiKey || config?.apiKey || '',
            groupId: config?.minimaxGroupId || '',
            endpoint: config?.minimaxEndpoint || 'https://api.minimax.chat/v1/t2a_v2',
            model: config?.minimaxModel || 'speech-02-hd',
            voiceId: targetMmVoice,
            speed: config?.minimaxSpeed ?? 1.0,
            pitch: config?.minimaxPitch ?? 0,
            emotion: config?.minimaxEmotion || 'auto',
            languageBoost,
          }),
        });
        if (!res.ok) return null;
        const blob = await res.blob();
        if (signal?.aborted || blob.size < 64) return null;
        return { blob, rateMult: 1.0, volume: targetVolume };
      } catch {
        return null;
      }
    }

    if (provider === 'custom' && config?.voiceEndpoint) {
      const targetCustomVoice = customVoiceId || 'alloy';
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        const key = config.voiceApiKey || config.apiKey;
        if (key) headers.Authorization = `Bearer ${key}`;
        const res = await fetch(config.voiceEndpoint, {
          method: 'POST',
          headers,
          signal,
          body: JSON.stringify({
            model: 'tts-1',
            input: cleanText,
            voice: targetCustomVoice,
          }),
        });
        if (!res.ok) return null;
        const blob = await res.blob();
        if (signal?.aborted || blob.size < 64) return null;
        return { blob, rateMult: 1.0, volume: targetVolume };
      } catch {
        return null;
      }
    }

    return null;
  }

  public async playPreparedSpeechBlob(
    prepared: { blob: Blob; rateMult: number; volume: number },
    onEnd?: () => void,
    onError?: (err: string) => void
  ): Promise<void> {
    this.unlockAudio();
    await this.playAudioBlob(prepared.blob, onEnd, onError, prepared.rateMult, prepared.volume);
  }

  public async singWithMiniMax(params: {
    lyrics: string;
    stylePrompt?: string;
    apiConfig: ApiConfig;
    character?: CharacterCard;
    onEnd?: () => void;
    onError?: (err: string) => void;
  }) {
    const { lyrics, stylePrompt, apiConfig, character, onEnd, onError } = params;
    const cleanLyrics = lyrics.trim();
    if (!cleanLyrics) {
      onEnd?.();
      return;
    }
    const resolved = resolveCharacterVoiceConfig(apiConfig, character);
    const useCustomMusic =
      resolved.musicProvider === 'custom' && Boolean(resolved.musicApiEndpoint?.trim());
    const languageBoost = resolveMinimaxLanguageBoost(resolved._voiceLanguage, cleanLyrics);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), useCustomMusic ? 150000 : 120000);
    try {
      const res = useCustomMusic
        ? await fetch('/api/music/custom/sing', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              endpoint: resolved.musicApiEndpoint?.trim() || '',
              apiKey: resolved.musicApiKey?.trim() || resolved.apiKey?.trim() || '',
              model: resolved.musicApiModel?.trim() || '',
              lyrics: cleanLyrics,
              stylePrompt: stylePrompt || '温柔真实人声清唱，伴奏轻柔干净',
              voiceId:
                resolved.minimaxCustomVoiceId?.trim() ||
                resolved.ttsCustomVoiceId?.trim() ||
                resolved.minimaxVoiceId?.trim() ||
                '',
            }),
          })
        : await fetch('/api/tts/minimax/sing', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              lyrics: cleanLyrics,
              stylePrompt: stylePrompt || '温柔真实人声清唱，伴奏轻柔干净',
              apiKey: resolved.minimaxApiKey || resolved.voiceApiKey || resolved.apiKey || '',
              groupId: resolved.minimaxGroupId || '',
              endpoint: resolved.minimaxEndpoint || 'https://api.minimax.chat/v1/t2a_v2',
              musicModel: resolved.minimaxMusicModel || 'music-1.5',
              model: resolved.minimaxModel || 'speech-02-hd',
              languageBoost,
              voiceId:
                resolved.minimaxCustomVoiceId?.trim() ||
                resolved.ttsCustomVoiceId?.trim() ||
                resolved.minimaxVoiceId?.trim() ||
                'male-qn-qingse',
            }),
          });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `HTTP ${res.status}`);
      }
      const fbHeader = res.headers.get('x-minimax-sing-fallback');
      if (fbHeader) {
        addLog('warn', 'MiniMax', '未开通独立音乐模型，已回退 MiniMax 语音吟唱', decodeURIComponent(fbHeader));
      } else {
        addLog(
          'info',
          useCustomMusic ? 'MusicAPI' : 'MiniMax',
          useCustomMusic ? '自定义音乐 API 唱歌生成完成' : 'MiniMax 唱歌生成完成',
          cleanLyrics.slice(0, 48)
        );
      }
      const blob = await res.blob();
      const targetVolume =
        typeof resolved.ttsVolume === 'number' && Number.isFinite(resolved.ttsVolume)
          ? Math.min(2.0, Math.max(0, resolved.ttsVolume))
          : 1.0;
      await this.playAudioBlob(blob, onEnd, onError, 1.0, targetVolume);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      addLog('error', useCustomMusic ? 'MusicAPI' : 'MiniMax', '唱歌生成失败', msg);
      onError?.(msg);
      if (!useCustomMusic) {
        // MiniMax 模式最终回退到语音朗读歌词，避免静默失败
        this.speakText(cleanLyrics, resolved, onEnd);
      } else {
        onEnd?.();
      }
    } finally {
      clearTimeout(timeout);
    }
  }

  public playDataUrl(
    dataUrl: string,
    onEnd?: () => void,
    onError?: (err: string) => void,
    volume = 1.0
  ) {
    this.unlockAudio();
    this.stopSpeaking();
    const safeVolume = Math.min(2.0, Math.max(0, Number.isFinite(volume) ? volume : 1.0));
    if (safeVolume > 1.0 && dataUrl.startsWith('data:')) {
      fetch(dataUrl)
        .then(r => r.blob())
        .then(blob => this.playAudioBlob(blob, onEnd, onError, 1.0, safeVolume))
        .catch(() => {
          onError?.('语音播放失败');
          onEnd?.();
        });
      return;
    }
    const audio = new Audio(dataUrl);
    audio.volume = Math.min(1.0, Math.max(0, safeVolume));
    this.currentAudio = audio;
    audio.onended = () => {
      if (this.currentAudio === audio) {
        this.currentAudio = null;
      }
      onEnd?.();
    };
    audio.onerror = () => {
      if (this.currentAudio === audio) {
        this.currentAudio = null;
      }
      onError?.('语音播放失败');
      onEnd?.();
    };
    audio.play().catch(err => {
      onError?.(err instanceof Error ? err.message : '音频播放受阻');
      onEnd?.();
    });
  }

  public setSpeechPlaybackRate(rate: number) {
    const safeRate = Math.min(2.0, Math.max(0.5, Number.isFinite(rate) ? rate : 1.0));
    if (this.currentBufferSource) {
      try {
        this.currentBufferSource.playbackRate.value = safeRate;
      } catch {
        // ignore
      }
    }
    if (this.currentAudio) {
      try {
        this.currentAudio.playbackRate = safeRate;
      } catch {
        // ignore
      }
    }
  }

  public stopSpeaking() {
    this.speechSessionId++;
    if (this.currentBufferSource) {
      try {
        this.currentBufferSource.onended = null;
        this.currentBufferSource.stop();
        this.currentBufferSource.disconnect();
      } catch {
        // ignore
      }
      this.currentBufferSource = null;
      this.currentEarpieceFilter = null;
      this.currentGainNode = null;
    }
    if (this.currentAudio) {
      try {
        this.currentAudio.pause();
        this.currentAudio.src = '';
      } catch {
        // ignore
      }
      this.currentAudio = null;
    }
    if (this.currentAudioUrl) {
      try {
        URL.revokeObjectURL(this.currentAudioUrl);
      } catch {
        // ignore
      }
      this.currentAudioUrl = null;
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
  }
}

export const sounds = new SoundEffects();

export async function fetchEdgeVoices(): Promise<{ voices: EdgeVoiceItem[]; warning?: string }> {
  const res = await fetch('/api/tts/edge/voices');
  const data = await res.json();
  return { voices: data.voices || [], warning: data.warning };
}

export async function fetchMinimaxModels(): Promise<MinimaxModelItem[]> {
  const res = await fetch('/api/tts/minimax/models', { method: 'POST' });
  const data = await res.json();
  return data.models || [];
}

export async function fetchMinimaxVoices(
  apiKey: string,
  groupId?: string,
  endpoint?: string
): Promise<{ voices: MinimaxVoiceItem[]; warning?: string }> {
  const res = await fetch('/api/tts/minimax/voices', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ apiKey, groupId, endpoint }),
  });
  const data = await res.json();
  return { voices: data.voices || [], warning: data.warning };
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('音频编码失败'));
    reader.readAsDataURL(blob);
  });
}

export async function fetchSttModels(apiConfig: Partial<ApiConfig>): Promise<{
  success: boolean;
  models: Array<{ id: string; isAsrLikely: boolean }>;
  endpointUsed?: string;
  error?: string;
}> {
  const endpoint = apiConfig.sttEndpoint?.trim();
  const apiKey = (apiConfig.sttApiKey || apiConfig.apiKey || '').trim();
  if (!endpoint) {
    return { success: false, models: [], error: '请先填写语音识别 API 地址' };
  }
  try {
    const res = await fetch('/api/stt/models', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint, apiKey }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      const errMsg = data.error || `HTTP ${res.status}`;
      addLog('error', 'STT', '拉取语音识别模型列表失败', errMsg);
      return { success: false, models: [], endpointUsed: data.endpointUsed, error: errMsg };
    }
    const models = Array.isArray(data.models) ? data.models : [];
    addLog('info', 'STT', `成功拉取 ${models.length} 个 STT 候选模型`, models.slice(0, 12).map((m: { id: string }) => m.id).join(', '));
    return { success: true, models, endpointUsed: data.endpointUsed };
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    addLog('error', 'STT', '拉取语音识别模型异常', errMsg);
    return { success: false, models: [], error: errMsg };
  }
}

export async function transcribeAudioWithApi(
  audioBlob: Blob,
  apiConfig: Partial<ApiConfig>
): Promise<{ text: string; error?: string }> {
  const endpoint = apiConfig.sttEndpoint?.trim();
  const apiKey = (apiConfig.sttApiKey || apiConfig.apiKey || '').trim();
  if (!endpoint) {
    return { text: '', error: '未配置语音识别 (STT) API 地址' };
  }
  try {
    const audioBase64 = await blobToDataUrl(audioBlob);
    const res = await fetch('/api/stt/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64,
        mimeType: audioBlob.type || 'audio/webm',
        endpoint,
        apiKey,
        model: (apiConfig.sttModel || '').trim(),
        language: (apiConfig.sttLanguage || '').trim(),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.text) {
      const errMsg = data.error || `HTTP ${res.status}`;
      addLog('error', 'STT', '语音转文字接口失败', errMsg);
      return { text: '', error: errMsg };
    }
    const textOut = String(data.text).trim();
    addLog('info', 'STT', '语音转文字成功', textOut);
    return { text: textOut };
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    addLog('error', 'STT', '语音转文字异常', errMsg);
    return { text: '', error: errMsg };
  }
}

export async function fetchCustomMusicModels(apiConfig: Partial<ApiConfig>): Promise<{
  success: boolean;
  models: Array<{ id: string; isMusicLikely: boolean }>;
  endpointUsed?: string;
  error?: string;
}> {
  const endpoint = apiConfig.musicApiEndpoint?.trim();
  const apiKey = (apiConfig.musicApiKey || '').trim();
  if (!endpoint) {
    return { success: false, models: [], error: '请先填写自定义音乐 API 地址' };
  }
  try {
    const res = await fetch('/api/music/custom/models', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint, apiKey }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      const errMsg = data.error || `HTTP ${res.status}`;
      addLog('error', 'MusicAPI', '拉取音乐模型列表失败', errMsg);
      return { success: false, models: [], endpointUsed: data.endpointUsed, error: errMsg };
    }
    const models = Array.isArray(data.models) ? data.models : [];
    addLog('info', 'MusicAPI', `成功拉取 ${models.length} 个候选音乐模型`, models.slice(0, 10).map((m: { id: string }) => m.id).join(', '));
    return { success: true, models, endpointUsed: data.endpointUsed };
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    addLog('error', 'MusicAPI', '拉取音乐模型异常', errMsg);
    return { success: false, models: [], error: errMsg };
  }
}
