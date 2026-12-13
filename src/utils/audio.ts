import { ApiConfig, CharacterCard, KugouAuthState, MusicTrack } from '../types';
import { addLog } from './logger';
import { getRingtoneObjectUrl } from './ringtoneStore';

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

/**
 * 合并全局接口配置与单角色专属语音/音色/语种设置
 */
export function resolveCharacterVoiceConfig(
  apiConfig: ApiConfig,
  character?: CharacterCard
): ResolvedVoiceConfig {
  if (!character) return apiConfig;
  const provider = character.ttsProvider || apiConfig.ttsProvider || 'edge';
  const hasCharVoiceOverride = Boolean(character.voiceId?.trim() || character.customVoiceId?.trim() || character.ttsProvider);

  const resolvedCustomVoiceId = character.customVoiceId?.trim()
    ? character.customVoiceId.trim()
    : hasCharVoiceOverride
      ? ''
      : apiConfig.ttsCustomVoiceId || '';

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
    provider === 'edge' && character.voiceId?.trim()
      ? character.voiceId.trim()
      : langMatchPrefix && !edgeLower.startsWith(langMatchPrefix)
        ? fallbackEdgeByLang
        : apiConfig.edgeVoice || fallbackEdgeByLang;

  const resolvedMinimaxVoice =
    provider === 'minimax' && character.voiceId?.trim()
      ? character.voiceId.trim()
      : apiConfig.minimaxVoiceId || 'male-qn-qingse';

  return {
    ...apiConfig,
    ttsProvider: provider,
    edgeVoice: resolvedEdgeVoice,
    edgeRate: character.voiceRate || apiConfig.edgeRate || '+0%',
    edgePitch: character.voicePitch || apiConfig.edgePitch || '+0Hz',
    minimaxVoiceId: resolvedMinimaxVoice,
    ttsCustomVoiceId: resolvedCustomVoiceId,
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

  private getContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  /**
   * 在用户点击发起通话/试听铃声的同步事件循环中调用，提前解锁 WebAudio，避免异步挂载时被浏览器静音策略拦截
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

  private playAudioBlob(blob: Blob, onEnd?: () => void, onError?: (err: string) => void, playbackRate = 1.0) {
    this.stopSpeaking();
    const url = URL.createObjectURL(blob);
    this.currentAudioUrl = url;
    const audio = new Audio(url);
    audio.playbackRate = Math.min(2.0, Math.max(0.5, playbackRate));
    this.currentAudio = audio;
    audio.onended = () => {
      if (this.currentAudioUrl === url) {
        URL.revokeObjectURL(url);
        this.currentAudioUrl = null;
        this.currentAudio = null;
      }
      onEnd?.();
    };
    audio.onerror = () => {
      if (this.currentAudioUrl === url) {
        URL.revokeObjectURL(url);
        this.currentAudioUrl = null;
        this.currentAudio = null;
      }
      onError?.('音频播放失败');
      onEnd?.();
    };
    audio.play().catch(err => {
      onError?.(err instanceof Error ? err.message : '音频播放受阻');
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
    onEngineInfo?: (info: { engine: string; voice: string }) => void
  ) {
    if (typeof window === 'undefined' || !window.speechSynthesis) {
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
      utterance.rate = 1.0;
      utterance.pitch = 1.0;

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
          if (wantsMale) {
            utterance.pitch = 0.72;
            utterance.rate = 0.95;
          }
        }
      } else if (wantsMale) {
        utterance.pitch = 0.72;
        utterance.rate = 0.95;
      }

      onEngineInfo?.({
        engine: '浏览器本地兜底',
        voice: `${voiceHint || chosenName}${wantsMale && !chosenName.toLowerCase().includes('male') ? ' (已降调适配男声)' : ''}`,
      });
      utterance.onend = () => onEnd?.();
      utterance.onerror = () => onEnd?.();
      window.speechSynthesis.speak(utterance);
    } catch {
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

    if (provider === 'browser') {
      void this.speakWithBrowser(cleanText, callback, targetEdgeVoice, explicitLang, onEngineInfo);
      return;
    }

    if (provider === 'edge') {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 15000);
      try {
        const res = await fetch('/api/tts/edge/synthesize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            text: cleanText,
            voice: targetEdgeVoice,
            rate: config?.edgeRate || '+0%',
            pitch: config?.edgePitch || '+0Hz',
          }),
        });
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || `HTTP ${res.status}`);
        }
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          void this.speakWithBrowser(cleanText, callback, targetEdgeVoice, explicitLang, onEngineInfo);
          return;
        }
        const engine = res.headers.get('x-tts-engine') || 'edge-neural-http';
        const usedVoice = res.headers.get('x-tts-voice') || targetEdgeVoice;
        const rateMult = engine === 'free-fallback' ? this.parseEdgeRateMultiplier(config?.edgeRate) : 1.0;
        const blob = await res.blob();
        onEngineInfo?.({ engine, voice: usedVoice });
        addLog('info', 'TTS', `EdgeTTS 合成完成 (${usedVoice})`, `引擎: ${engine} · 字节: ${blob.size}`);
        this.playAudioBlob(blob, callback, onError, rateMult);
        return;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        addLog('warn', 'TTS', `EdgeTTS 合成失败，回退浏览器朗读 (${targetEdgeVoice})`, msg);
        void this.speakWithBrowser(cleanText, callback, targetEdgeVoice, explicitLang, onEngineInfo);
        return;
      } finally {
        clearTimeout(timeout);
      }
    }

    if (provider === 'minimax') {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 15000);
      const targetMmVoice = customVoiceId || config?.minimaxVoiceId || 'male-qn-qingse';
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
          }),
        });
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || `HTTP ${res.status}`);
        }
        const blob = await res.blob();
        onEngineInfo?.({ engine: 'minimax-t2a', voice: targetMmVoice });
        addLog('info', 'TTS', `MiniMax 语音合成完成 (${targetMmVoice})`, `字节: ${blob.size}`);
        this.playAudioBlob(blob, callback, onError);
        return;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        addLog('error', 'TTS', 'MiniMax 语音合成失败', msg);
        onError?.(msg);
        void this.speakWithBrowser(cleanText, callback, targetMmVoice, explicitLang, onEngineInfo);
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
        addLog('info', 'TTS', '自定义语音接口合成完成', `字节: ${blob.size}`);
        this.playAudioBlob(blob, callback, onError);
        return;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        addLog('error', 'TTS', '自定义语音接口合成失败', msg);
        onError?.(msg);
        void this.speakWithBrowser(cleanText, callback, customVoiceId, explicitLang, onEngineInfo);
        return;
      }
    }

    void this.speakWithBrowser(cleanText, callback, targetEdgeVoice, explicitLang, onEngineInfo);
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
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 38000);
    try {
      const res = await fetch('/api/tts/minimax/sing', {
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
          voiceId: resolved.ttsCustomVoiceId || resolved.minimaxVoiceId || 'male-qn-qingse',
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
        addLog('info', 'MiniMax', 'MiniMax 唱歌生成完成', cleanLyrics.slice(0, 48));
      }
      const blob = await res.blob();
      this.playAudioBlob(blob, onEnd, onError);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      addLog('error', 'MiniMax', 'MiniMax 唱歌生成失败', msg);
      onError?.(msg);
      // 最终回退到语音朗读歌词，避免静默失败
      this.speakText(cleanLyrics, resolved, onEnd);
    } finally {
      clearTimeout(timeout);
    }
  }

  public playDataUrl(dataUrl: string, onEnd?: () => void, onError?: (err: string) => void) {
    this.stopSpeaking();
    const audio = new Audio(dataUrl);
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

  public stopSpeaking() {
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
        model: apiConfig.sttModel || 'whisper-1',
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
