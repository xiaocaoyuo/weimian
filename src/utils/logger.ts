export type LogLevel = 'info' | 'warn' | 'error';

export interface AppLogEntry {
  id: string;
  timestamp: number;
  level: LogLevel;
  module: string;
  title: string;
  detail?: string;
}

const MAX_LOGS = 250;
export const LOG_TTL_MS = 24 * 60 * 60 * 1000;
let logs: AppLogEntry[] = [];
const listeners = new Set<() => void>();
let hooksInstalled = false;

function pruneExpiredLogs(): boolean {
  const cutoff = Date.now() - LOG_TTL_MS;
  const next = logs.filter(item => item.timestamp >= cutoff);
  if (next.length !== logs.length) {
    logs = next;
    return true;
  }
  return false;
}

function sanitizeDetail(raw?: unknown): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  let str: string;
  if (typeof raw === 'string') {
    str = raw;
  } else if (raw instanceof Error) {
    str = `${raw.name}: ${raw.message}${raw.stack ? `\n${raw.stack}` : ''}`;
  } else {
    try {
      str = JSON.stringify(raw, null, 2);
    } catch {
      str = String(raw);
    }
  }
  // 截断超长 base64 data URI 防止占用过多内存
  str = str.replace(/data:[^;]+;base64,[A-Za-z0-9+/=]{120,}/g, (m) => `${m.slice(0, 48)}...[base64 truncated]`);
  if (str.length > 4000) {
    return `${str.slice(0, 4000)}\n... [truncated ${str.length - 4000} chars]`;
  }
  return str;
}

function notifyListeners() {
  queueMicrotask(() => {
    listeners.forEach(cb => {
      try {
        cb();
      } catch {
        // ignore listener failure
      }
    });
  });
}

export function addLog(level: LogLevel, module: string, title: string, detail?: unknown): AppLogEntry {
  pruneExpiredLogs();
  const entry: AppLogEntry = {
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
    level,
    module,
    title,
    detail: sanitizeDetail(detail),
  };
  logs = [entry, ...logs].slice(0, MAX_LOGS);
  notifyListeners();
  return entry;
}

export function getLogs(): AppLogEntry[] {
  if (pruneExpiredLogs()) {
    notifyListeners();
  }
  return logs;
}

export function clearLogs(): void {
  logs = [];
  notifyListeners();
}

export function subscribeLogs(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

let fetchHookInstalled = false;

function resolveApiLogModule(pathname: string): string {
  if (pathname.startsWith('/api/amap') || pathname.startsWith('/api/place')) return 'Amap';
  if (pathname.startsWith('/api/weather')) return 'Weather';
  if (pathname.startsWith('/api/stt')) return 'STT';
  if (pathname.startsWith('/api/tts')) return 'TTS';
  if (pathname.startsWith('/api/image')) return 'ImageAPI';
  if (pathname.startsWith('/api/music') || pathname.startsWith('/api/audio')) return 'Music';
  if (pathname.startsWith('/api/translate')) return 'Translate';
  if (pathname.startsWith('/api/backup')) return 'Backup';
  return 'API';
}

function installApiFetchLogger(): void {
  if (fetchHookInstalled || typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  fetchHookInstalled = true;
  const nativeFetch = window.fetch.bind(window);

  const wrappedFetch: typeof window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    let pathname = '';
    try {
      const parsed = new URL(rawUrl, window.location.origin);
      if (parsed.origin === window.location.origin && parsed.pathname.startsWith('/api/')) {
        pathname = parsed.pathname;
      }
    } catch {
      // ignore unparseable URL
    }

    if (!pathname || pathname === '/api/health') {
      return nativeFetch(input, init);
    }

    const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const mod = resolveApiLogModule(pathname);
    const startMs = performance.now();

    let reqSummary = '';
    if (typeof init?.body === 'string' && init.body.length > 0 && init.body.length < 20000) {
      try {
        const parsedBody = JSON.parse(init.body) as Record<string, unknown>;
        const safeCopy: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(parsedBody)) {
          if (/key|token|secret|cookie|authorization/i.test(k)) {
            safeCopy[k] = v ? '***' : '';
          } else if (typeof v === 'string' && v.length > 180) {
            safeCopy[k] = `${v.slice(0, 180)}...(${v.length} chars)`;
          } else {
            safeCopy[k] = v;
          }
        }
        reqSummary = JSON.stringify(safeCopy);
      } catch {
        reqSummary = init.body.slice(0, 240);
      }
    }

    try {
      const res = await nativeFetch(input, init);
      const elapsed = Math.round(performance.now() - startMs);
      const contentType = res.headers.get('content-type') || '';

      if (!res.ok) {
        let errText = '';
        if (contentType.includes('json')) {
          const data = await res.clone().json().catch(() => null);
          if (data && typeof data === 'object') {
            errText = String((data as Record<string, unknown>).error || JSON.stringify(data));
          }
        } else {
          errText = await res.clone().text().catch(() => '');
        }
        addLog(
          'error',
          mod,
          `${method} ${pathname} → ${res.status} (${elapsed}ms)`,
          [reqSummary ? `请求: ${reqSummary}` : '', errText ? `响应: ${errText.slice(0, 500)}` : '']
            .filter(Boolean)
            .join('\n')
        );
      } else {
        let okHint = '';
        if (contentType.includes('json')) {
          const data = await res.clone().json().catch(() => null);
          if (data && typeof data === 'object') {
            const obj = data as Record<string, unknown>;
            if (Array.isArray(obj.pois)) okHint = `返回 ${obj.pois.length} 个地点 (${obj.provider || 'api'})`;
            else if (Array.isArray(obj.models)) okHint = `返回 ${obj.models.length} 个模型`;
            else if (Array.isArray(obj.candidates)) okHint = `候选点位 ${obj.candidates.length} 个`;
            else if (typeof obj.distanceText === 'string' || typeof obj.durationText === 'string') {
              okHint = `${obj.distanceText || ''} ${obj.durationText || ''}`.trim();
            } else if (typeof obj.text === 'string') {
              okHint = obj.text.slice(0, 120);
            } else if (typeof obj.provider === 'string') {
              okHint = `provider=${obj.provider}`;
            }
          }
        } else if (contentType.includes('audio')) {
          okHint = `音频响应 (${res.headers.get('content-length') || '?'} bytes)`;
        }
        addLog(
          'info',
          mod,
          `${method} ${pathname} → ${res.status} (${elapsed}ms)`,
          [reqSummary ? `请求: ${reqSummary}` : '', okHint ? `结果: ${okHint}` : '']
            .filter(Boolean)
            .join('\n') || undefined
        );
      }
      return res;
    } catch (err: unknown) {
      const elapsed = Math.round(performance.now() - startMs);
      const errMsg = err instanceof Error ? err.message : String(err);
      addLog(
        'error',
        mod,
        `${method} ${pathname} 网络异常 (${elapsed}ms)`,
        [reqSummary ? `请求: ${reqSummary}` : '', `错误: ${errMsg}`].filter(Boolean).join('\n')
      );
      throw err;
    }
  };

  try {
    const desc = Object.getOwnPropertyDescriptor(window, 'fetch');
    if (!desc) {
      Object.defineProperty(window, 'fetch', {
        configurable: true,
        writable: true,
        value: wrappedFetch,
      });
    } else if (desc.writable) {
      window.fetch = wrappedFetch;
    } else if (desc.configurable) {
      Object.defineProperty(window, 'fetch', {
        configurable: true,
        writable: true,
        value: wrappedFetch,
      });
    }
  } catch {
    // 某些运行环境（如只读 getter 的 iframe 沙箱）禁止覆写 window.fetch；各模块仍保留显式 addLog 与服务端 /api 请求日志
  }
}

export function installGlobalErrorHooks(): void {
  if (hooksInstalled || typeof window === 'undefined') return;
  hooksInstalled = true;

  window.addEventListener('error', (event) => {
    const msg = event.message || '未捕获脚本错误';
    if (msg.includes('ResizeObserver')) return;
    addLog('error', 'Runtime', msg, event.error || `${event.filename || ''}:${event.lineno || 0}:${event.colno || 0}`);
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const msg = reason instanceof Error ? reason.message : String(reason || 'Unhandled Promise Rejection');
    addLog('error', 'Promise', msg, reason);
  });

  installApiFetchLogger();

  window.setInterval(() => {
    if (pruneExpiredLogs()) {
      notifyListeners();
    }
  }, 10 * 60 * 1000);

  addLog('info', 'System', '后台运行日志已初始化', '日志仅保留最近 24 小时记录，超期将自动清理；自动捕获所有 API 调用（含高德地图、天气、语音识别、语音合成、大模型、生图、音乐等）与未捕获异常。');
}
