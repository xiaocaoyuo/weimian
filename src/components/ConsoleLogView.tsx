import React from 'react';
import {
  ArrowLeft, Trash2, Copy, Check, Search, ChevronDown, ChevronRight,
  Terminal, AlertCircle, AlertTriangle, Info, Cpu
} from 'lucide-react';
import { AppLogEntry, LogLevel, clearLogs, getLogs, subscribeLogs } from '../utils/logger';

interface Props {
  onClose: () => void;
}

export const ConsoleLogView: React.FC<Props> = ({ onClose }) => {
  const [logs, setLogs] = React.useState<AppLogEntry[]>(() => getLogs());
  const [levelFilter, setLevelFilter] = React.useState<'all' | LogLevel>('all');
  const [searchQuery, setSearchQuery] = React.useState('');
  const [expandedIds, setExpandedIds] = React.useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [copiedAll, setCopiedAll] = React.useState(false);

  React.useEffect(() => {
    setLogs(getLogs());
    return subscribeLogs(() => {
      setLogs(getLogs());
    });
  }, []);

  const filtered = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter(item => {
      if (levelFilter !== 'all' && item.level !== levelFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.module.toLowerCase().includes(q) ||
        (item.detail || '').toLowerCase().includes(q)
      );
    });
  }, [logs, levelFilter, searchQuery]);

  const counts = React.useMemo(() => {
    let error = 0;
    let warn = 0;
    let info = 0;
    for (const l of logs) {
      if (l.level === 'error') error++;
      else if (l.level === 'warn') warn++;
      else info++;
    }
    return { all: logs.length, info, warn, error };
  }, [logs]);

  const toggleExpand = (id: string) => {
    setExpandedIds(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const formatTime = (ts: number) => {
    const d = new Date(ts);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  };

  const handleCopyEntry = async (entry: AppLogEntry, e: React.MouseEvent) => {
    e.stopPropagation();
    const text = `[${formatTime(entry.timestamp)}] [${entry.level.toUpperCase()}] [${entry.module}] ${entry.title}${entry.detail ? `\n${entry.detail}` : ''}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(entry.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCopyAll = async () => {
    const text = filtered
      .map(
        entry =>
          `[${formatTime(entry.timestamp)}] [${entry.level.toUpperCase()}] [${entry.module}] ${entry.title}${entry.detail ? `\n${entry.detail}` : ''}`
      )
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(text || '（暂无日志）');
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="flex flex-col h-full text-slate-100 select-none"
      style={{
        backgroundColor: '#070d18',
        backgroundImage:
          'radial-gradient(rgba(34, 211, 238, 0.08) 1px, transparent 1px), linear-gradient(180deg, rgba(8, 17, 34, 0.96) 0%, rgba(4, 8, 18, 1) 100%)',
        backgroundSize: '20px 20px, 100% 100%',
      }}
    >
      {/* 科技感顶部控制台 */}
      <div className="px-3.5 py-3 border-b border-cyan-500/20 flex items-center justify-between bg-[#0a1324]/90 backdrop-blur-md shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 -ml-1 rounded-xl border border-cyan-500/20 bg-cyan-500/5 hover:bg-cyan-500/15 flex items-center justify-center active:scale-95 transition-all cursor-pointer text-cyan-300"
            aria-label="返回"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-cyan-500/15 border border-cyan-400/35 text-cyan-300 flex items-center justify-center shrink-0 shadow-[0_0_16px_rgba(34,211,238,0.18)]">
              <Terminal className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="text-[14px] font-bold tracking-wide text-slate-100 truncate">
                  后台运行日志
                </h2>
                <span className="text-[10px] font-mono text-cyan-400/80 uppercase tracking-wider">
                  CONSOLE
                </span>
              </div>
              <p className="text-[10px] text-slate-400 truncate">
                仅保留最近 24 小时 · 超期自动清理释放内存
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCopyAll}
            className="px-2.5 py-1.5 rounded-lg bg-[#0d182d] border border-cyan-500/25 text-[11px] font-mono text-cyan-200 hover:bg-cyan-500/15 flex items-center gap-1 cursor-pointer transition-colors"
          >
            {copiedAll ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedAll ? 'COPIED' : '复制'}</span>
          </button>
          <button
            type="button"
            onClick={() => clearLogs()}
            className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-[11px] font-mono text-rose-300 hover:bg-rose-500/20 flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>清空</span>
          </button>
        </div>
      </div>

      {/* 遥测计数矩阵 + 过滤检索 */}
      <div className="px-3.5 py-2.5 border-b border-cyan-500/15 bg-[#091120]/80 space-y-2.5 shrink-0">
        <div className="grid grid-cols-4 gap-1.5">
          {[
            { id: 'all' as const, label: 'ALL', sub: '全部', count: counts.all, activeClass: 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.16)]' },
            { id: 'info' as const, label: 'OUT', sub: '输出', count: counts.info, activeClass: 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.16)]' },
            { id: 'warn' as const, label: 'WARN', sub: '警告', count: counts.warn, activeClass: 'border-amber-400/60 bg-amber-500/15 text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.16)]' },
            { id: 'error' as const, label: 'ERR', sub: '报错', count: counts.error, activeClass: 'border-rose-400/60 bg-rose-500/15 text-rose-200 shadow-[0_0_12px_rgba(244,63,94,0.18)]' },
          ].map(t => {
            const active = levelFilter === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setLevelFilter(t.id)}
                className={`py-1.5 px-2 rounded-xl border text-left transition-all cursor-pointer ${
                  active
                    ? t.activeClass
                    : 'border-slate-800 bg-[#0c1629]/80 text-slate-400 hover:border-cyan-500/30 hover:text-slate-200'
                }`}
              >
                <div className="flex items-center justify-between text-[9px] font-mono tracking-wider opacity-80">
                  <span>{t.label}</span>
                  <span>{t.sub}</span>
                </div>
                <div className="text-sm font-mono font-bold tabular-nums mt-0.5">
                  {t.count}
                </div>
              </button>
            );
          })}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-cyan-400/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="过滤模块名、模型 ID 或报错堆栈..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#040812] border border-cyan-500/20 text-xs font-mono text-cyan-100 placeholder:text-slate-500 outline-none focus:border-cyan-400/60"
          />
        </div>
      </div>

      {/* 终端日志流 */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {filtered.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 py-12 text-slate-500">
            <div className="w-12 h-12 rounded-2xl border border-cyan-500/20 bg-cyan-500/5 flex items-center justify-center mb-3 text-cyan-400/50">
              <Cpu className="w-6 h-6" />
            </div>
            <div className="text-xs font-mono text-slate-300">NO LOG RECORDS MATCHED</div>
          </div>
        ) : (
          filtered.map(entry => {
            const expanded = Boolean(expandedIds[entry.id]);
            const levelConfig =
              entry.level === 'error'
                ? {
                    card: 'border-rose-500/35 bg-[#160b14]/90 hover:border-rose-400/55',
                    stripe: 'bg-rose-500',
                    tag: 'text-rose-300 border-rose-500/30 bg-rose-500/10',
                    icon: <AlertCircle className="w-3.5 h-3.5 text-rose-400" />,
                  }
                : entry.level === 'warn'
                  ? {
                      card: 'border-amber-500/35 bg-[#151109]/90 hover:border-amber-400/55',
                      stripe: 'bg-amber-400',
                      tag: 'text-amber-300 border-amber-500/30 bg-amber-500/10',
                      icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />,
                    }
                  : {
                      card: 'border-cyan-500/20 bg-[#0b1426]/90 hover:border-cyan-400/45',
                      stripe: 'bg-cyan-400',
                      tag: 'text-cyan-300 border-cyan-500/25 bg-cyan-500/10',
                      icon: <Info className="w-3.5 h-3.5 text-cyan-400" />,
                    };

            return (
              <div
                key={entry.id}
                onClick={() => entry.detail && toggleExpand(entry.id)}
                className={`rounded-xl border p-2.5 pl-3 relative overflow-hidden transition-colors ${levelConfig.card} ${
                  entry.detail ? 'cursor-pointer' : ''
                }`}
              >
                <div className={`absolute left-0 top-0 bottom-0 w-[2px] ${levelConfig.stripe}`} />

                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    <div className="mt-0.5 shrink-0">{levelConfig.icon}</div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap font-mono text-[10px]">
                        <span className="text-slate-400 tabular-nums">
                          {formatTime(entry.timestamp)}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold uppercase tracking-wide ${levelConfig.tag}`}>
                          {entry.module}
                        </span>
                      </div>
                      <div className="text-xs font-medium text-slate-100 mt-1 break-words leading-snug">
                        {entry.title}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={e => handleCopyEntry(entry, e)}
                      className="p-1.5 rounded-lg hover:bg-cyan-500/15 text-slate-400 hover:text-cyan-300 cursor-pointer transition-colors"
                      title="复制此条日志"
                    >
                      {copiedId === entry.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                    {entry.detail && (
                      <span className="text-slate-400 p-0.5">
                        {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                      </span>
                    )}
                  </div>
                </div>

                {entry.detail && !expanded && (
                  <div className="mt-1.5 pl-5.5 text-[11px] font-mono text-slate-400 truncate">
                    {entry.detail}
                  </div>
                )}

                {entry.detail && expanded && (
                  <pre className="mt-2 p-2.5 rounded-lg bg-[#030712] border border-cyan-500/20 text-cyan-100/90 text-[11px] font-mono whitespace-pre-wrap break-all overflow-x-auto max-h-60 overflow-y-auto select-text leading-relaxed">
                    {entry.detail}
                  </pre>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
