import React from 'react';
import { Message, ThemeColors } from '../types';
import { Search, X, Calendar, ChevronRight } from 'lucide-react';
import { useBackHandler } from '../utils/backNav';
import { resolveComponentStyle } from '../utils/themeStyle';

interface Props {
  open: boolean;
  title?: string;
  messages: Message[];
  theme?: Partial<ThemeColors>;
  resolveSenderName: (msg: Message) => string;
  onJumpToMessage: (msgId: string) => void;
  onClose: () => void;
}

function formatDateKey(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDisplayTime(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hh}:${mm}`;
}

function getSearchableText(m: Message): string {
  if (m.type === 'location' && m.locationData) {
    return `${m.locationData.name} ${m.locationData.address || ''} ${m.content || ''}`;
  }
  if (m.type === 'amap_route' && m.routeData) {
    return `${m.routeData.title} ${m.routeData.origin} ${m.routeData.destination} ${m.content || ''}`;
  }
  if (m.type === 'weather' && m.weatherData) {
    return `${m.weatherData.city} ${m.weatherData.condition} ${m.content || ''}`;
  }
  if (m.type === 'sing') {
    return `${m.singTitle || ''} ${m.content || ''}`;
  }
  if (m.type === 'call_log' && m.callTranscript?.length) {
    return `${m.content || ''} ${m.callTranscript.map(t => t.text).join(' ')}`;
  }
  return m.content || '';
}

export const ChatSearchModal: React.FC<Props> = ({
  open,
  title = '查找聊天记录',
  messages,
  theme,
  resolveSenderName,
  onJumpToMessage,
  onClose,
}) => {
  const [keyword, setKeyword] = React.useState('');
  const [dateFilter, setDateFilter] = React.useState('');
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  useBackHandler(open, onClose, 108);

  React.useEffect(() => {
    if (!open) return;
    window.setTimeout(() => inputRef.current?.focus(), 80);
  }, [open]);

  const recentDates = React.useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (let i = messages.length - 1; i >= 0; i--) {
      const k = formatDateKey(messages[i].timestamp);
      if (!seen.has(k)) {
        seen.add(k);
        list.push(k);
        if (list.length >= 6) break;
      }
    }
    return list;
  }, [messages]);

  const results = React.useMemo(() => {
    const q = keyword.trim().toLowerCase();
    if (!q && !dateFilter) return [];
    const matched: Array<{ msg: Message; text: string }> = [];
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (dateFilter && formatDateKey(m.timestamp) !== dateFilter) continue;
      const text = getSearchableText(m).trim();
      if (q && !text.toLowerCase().includes(q)) continue;
      matched.push({ msg: m, text: text || `[${m.type}]` });
      if (matched.length >= 120) break;
    }
    return matched;
  }, [messages, keyword, dateFilter]);

  if (!open) return null;

  const renderHighlighted = (text: string) => {
    const q = keyword.trim();
    const compact = text.replace(/\s+/g, ' ');
    if (!q) return compact.slice(0, 110);
    const idx = compact.toLowerCase().indexOf(q.toLowerCase());
    if (idx === -1) return compact.slice(0, 110);
    const start = Math.max(0, idx - 24);
    const end = Math.min(compact.length, idx + q.length + 52);
    const slice = compact.slice(start, end);
    const relIdx = idx - start;
    return (
      <>
        {start > 0 ? '…' : ''}
        {slice.slice(0, relIdx)}
        <mark className="bg-amber-200/90 text-slate-900 rounded px-0.5">{slice.slice(relIdx, relIdx + q.length)}</mark>
        {slice.slice(relIdx + q.length)}
        {end < compact.length ? '…' : ''}
      </>
    );
  };

  const searchStyle = resolveComponentStyle(theme, 'chatSearchModal');
  const radiusPx = searchStyle.config.radiusPx ?? 26;
  const textColor = searchStyle.textColor || '#1e293b';

  return (
    <div
      className="fixed inset-0 z-[120] bg-slate-900/30 flex flex-col justify-end sm:justify-center items-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        className="w-full max-w-[420px] h-[82dvh] sm:h-[76vh] shadow-2xl flex flex-col overflow-hidden"
        style={{
          ...searchStyle.boxStyle,
          borderRadius: undefined,
          borderTopLeftRadius: `${radiusPx}px`,
          borderTopRightRadius: `${radiusPx}px`,
          borderBottomLeftRadius: `${radiusPx}px`,
          borderBottomRightRadius: `${radiusPx}px`,
          padding: 0,
          color: textColor,
        }}
      >
        {/* 顶栏 */}
        <div
          className="px-4 py-3 border-b border-white/25 flex items-center justify-between shrink-0"
          style={{ color: textColor }}
        >
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Search className="w-4 h-4 text-sky-600" />
            <span>{title}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-black/5 flex items-center justify-center opacity-70 hover:opacity-100 cursor-pointer"
            style={{ color: textColor }}
            aria-label="关闭搜索"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 搜索条件 */}
        <div className="p-3.5 space-y-2.5 border-b border-white/25 shrink-0 bg-white/15">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-slate-500/80 absolute left-3 pointer-events-none" />
            <input
              ref={inputRef}
              type="text"
              value={keyword}
              onChange={e => setKeyword(e.target.value)}
              placeholder="输入关键词查找消息…"
              className="w-full pl-9 pr-8 py-2 rounded-2xl border border-white/45 bg-white/45 text-xs outline-none focus:border-sky-500 placeholder:opacity-60"
              style={{ color: textColor }}
            />
            {keyword && (
              <button
                type="button"
                onClick={() => setKeyword('')}
                className="absolute right-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label="清空关键词"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 flex items-center">
              <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                type="date"
                value={dateFilter}
                onChange={e => setDateFilter(e.target.value)}
                className="w-full pl-8 pr-2 py-1.5 rounded-xl border border-white/45 bg-white/45 text-xs outline-none focus:border-sky-500"
                style={{ color: textColor }}
              />
            </div>
            {(dateFilter || keyword) && (
              <button
                type="button"
                onClick={() => {
                  setDateFilter('');
                  setKeyword('');
                }}
                className="px-2.5 py-1.5 rounded-xl bg-white/45 hover:bg-white/60 border border-white/40 text-[11px] font-medium cursor-pointer shrink-0"
                style={{ color: textColor }}
              >
                重置
              </button>
            )}
          </div>

          {recentDates.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto hide-scrollbar pb-0.5">
              {recentDates.map(dk => {
                const active = dateFilter === dk;
                return (
                  <button
                    key={dk}
                    type="button"
                    onClick={() => setDateFilter(active ? '' : dk)}
                    className={`px-2.5 py-1 rounded-full text-[10px] font-medium shrink-0 cursor-pointer transition-colors border ${
                      active
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-white/40 border-white/45 hover:border-sky-300'
                    }`}
                    style={active ? undefined : { color: textColor }}
                  >
                    {dk.slice(5)}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 结果列表 */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {!keyword.trim() && !dateFilter ? (
            <div className="py-16 text-center text-xs opacity-60" style={{ color: textColor }}>
              输入关键词或选择日期查找聊天记录
            </div>
          ) : results.length === 0 ? (
            <div className="py-16 text-center text-xs opacity-60" style={{ color: textColor }}>
              没有找到匹配的消息
            </div>
          ) : (
            <>
              <div className="px-1 text-[10px] opacity-65" style={{ color: textColor }}>
                共找到 {results.length} 条{results.length >= 120 ? '（仅显示最近 120 条）' : ''}
              </div>
              {results.map(({ msg, text }) => (
                <button
                  key={msg.id}
                  type="button"
                  onClick={() => {
                    onJumpToMessage(msg.id);
                    onClose();
                  }}
                  className="w-full p-3 rounded-2xl bg-white/35 hover:bg-white/55 border border-white/45 text-left flex items-center gap-2.5 transition-colors cursor-pointer"
                  style={{ color: textColor }}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="font-semibold truncate opacity-90">
                        {resolveSenderName(msg)}
                      </span>
                      <span className="opacity-60 font-mono shrink-0">
                        {formatDisplayTime(msg.timestamp)}
                      </span>
                    </div>
                    <div className="text-xs opacity-85 leading-relaxed line-clamp-2 break-words">
                      {renderHighlighted(text)}
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 opacity-45 shrink-0" />
                </button>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
