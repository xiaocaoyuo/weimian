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

  window.setInterval(() => {
    if (pruneExpiredLogs()) {
      notifyListeners();
    }
  }, 10 * 60 * 1000);

  addLog('info', 'System', '后台运行日志已初始化', '日志仅保留最近 24 小时记录，超期将自动清理；自动捕获接口调用、模型输出、语音合成、生图与未捕获异常。');
}
