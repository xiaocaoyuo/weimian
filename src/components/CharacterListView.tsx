import React from 'react';
import { CharacterCard, GroupChat, Message, ThemeColors } from '../types';
import {
  Plus, Search, Pin, Trash2, EyeOff,
  MessageSquareOff, UserPlus, X, AlertTriangle, Users
} from 'lucide-react';
import {
  resolveComponentStyle,
  resolveThemeAccent,
  getContrastTextColor,
  resolveCardSubTextColor,
} from '../utils/themeStyle';

interface Props {
  characters: CharacterCard[];
  groups?: GroupChat[];
  messages?: Message[];
  activeCharacterId: string;
  activeGroupId?: string;
  activeView?: 'list' | 'chat' | 'group';
  theme: ThemeColors;
  pendingRepliesByCharId?: Record<string, boolean>;
  onSelectCharacter: (id: string) => void;
  onSelectGroup?: (id: string) => void;
  onAddNewCharacter: () => void;
  onCreateGroup?: () => void;
  onEditCharacter?: (char: CharacterCard) => void;
  onEditGroup?: (group: GroupChat) => void;
  onDeleteCharacter: (id: string) => void;
  onHideCharacter?: (id: string) => void;
  onHideGroup?: (id: string) => void;
  onDeleteGroup?: (id: string) => void;
  onClearChatHistory: (id: string) => void;
  onClearGroupHistory?: (id: string) => void;
  onTogglePin: (id: string) => void;
  onToggleGroupPin?: (id: string) => void;
}

type UnifiedChatItem =
  | { kind: 'char'; data: CharacterCard }
  | { kind: 'group'; data: GroupChat };

interface PopoverAnchorPos {
  top?: number;
  bottom?: number;
  right: number;
}

function formatMessagePreview(msg: Message): string {
  switch (msg.type) {
    case 'image':
      return '[图片]';
    case 'voice':
      return msg.content?.trim() ? `[语音] ${msg.content.trim()}` : '[语音]';
    case 'red_packet':
      return `[红包] ${msg.redPacketWish || msg.content || '恭喜发财，大吉大利'}`;
    case 'transfer':
      return `[转账] ¥${Number(msg.transferAmount || 0).toFixed(2)}`;
    case 'location':
      return `[位置] ${msg.locationData?.name || msg.content || '共享位置'}`;
    case 'amap_route':
      return `[路线] ${msg.routeData?.summary || msg.routeData?.destination || msg.content || '导航路线'}`;
    case 'weather':
      return `[天气] ${msg.weatherData?.city || msg.content || ''}`.trim();
    case 'call_log':
      return `[通话] ${msg.content || (msg.callType === 'video' ? '视频通话' : '语音通话')}`;
    case 'sing':
      return `[唱歌] ${msg.singTitle || msg.content || ''}`.trim();
    case 'meme':
      return msg.memeTag ? `[表情包] ${msg.memeTag}` : '[表情包]';
    default: {
      const cleaned = String(msg.content || '')
        .replace(/<[^>]+>/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      return cleaned || '';
    }
  }
}

export const CharacterListView: React.FC<Props> = ({
  characters,
  groups = [],
  messages = [],
  activeCharacterId,
  activeGroupId,
  activeView,
  theme,
  pendingRepliesByCharId = {},
  onSelectCharacter,
  onSelectGroup,
  onAddNewCharacter,
  onCreateGroup,
  onEditGroup,
  onDeleteCharacter,
  onHideCharacter,
  onHideGroup,
  onDeleteGroup,
  onClearChatHistory,
  onClearGroupHistory,
  onTogglePin,
  onToggleGroupPin,
}) => {
  const [searchQuery, setSearchQuery] = React.useState('');
  const [actionSheetItem, setActionSheetItem] = React.useState<UnifiedChatItem | null>(null);
  const [confirmMode, setConfirmMode] = React.useState<'clear_history' | 'delete_target' | null>(null);
  const [popoverPos, setPopoverPos] = React.useState<PopoverAnchorPos>({ top: 72, right: 12 });

  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const pressTimerRef = React.useRef<number | null>(null);
  const longPressTriggeredRef = React.useRef(false);

  const topBarStyle = resolveComponentStyle(theme, 'homeTopBar');
  const searchBoxStyle = resolveComponentStyle(theme, 'homeSearchBox');
  const sessionCardStyle = resolveComponentStyle(theme, 'homeSessionCard');
  const longPressMenuStyle = resolveComponentStyle(theme, 'homeLongPressMenu');
  const accentColor = resolveThemeAccent(theme);
  const accentTextColor = getContrastTextColor(accentColor);
  const sessionSubTextColor = resolveCardSubTextColor(theme, sessionCardStyle, 'homeSessionCard');

  const homeVisibleCharacters = React.useMemo(
    () => characters.filter(c => !c.hiddenOnHome),
    [characters]
  );

  const homeVisibleGroups = React.useMemo(
    () => groups.filter(g => !g.hiddenOnHome),
    [groups]
  );

  const lastDialogByKey = React.useMemo(() => {
    const map = new Map<string, { text: string; timestamp: number }>();
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (!m || m.sender === 'system') continue;
      const key = m.groupId ? `group:${m.groupId}` : m.characterId ? `char:${m.characterId}` : '';
      if (!key || map.has(key)) continue;
      const text = formatMessagePreview(m);
      if (!text) continue;
      map.set(key, { text, timestamp: m.timestamp || 0 });
    }
    return map;
  }, [messages]);

  const sortedItems = React.useMemo<UnifiedChatItem[]>(() => {
    const combined: UnifiedChatItem[] = [
      ...homeVisibleGroups.map(g => ({ kind: 'group' as const, data: g })),
      ...homeVisibleCharacters.map(c => ({ kind: 'char' as const, data: c })),
    ];
    return combined.sort((a, b) => {
      if (a.data.isPinned && !b.data.isPinned) return -1;
      if (!a.data.isPinned && b.data.isPinned) return 1;
      const keyA = a.kind === 'group' ? `group:${a.data.id}` : `char:${a.data.id}`;
      const keyB = b.kind === 'group' ? `group:${b.data.id}` : `char:${b.data.id}`;
      const timeA =
        lastDialogByKey.get(keyA)?.timestamp ||
        a.data.lastMessageTime ||
        (a.kind === 'group' ? a.data.createdAt : 0);
      const timeB =
        lastDialogByKey.get(keyB)?.timestamp ||
        b.data.lastMessageTime ||
        (b.kind === 'group' ? b.data.createdAt : 0);
      return timeB - timeA;
    });
  }, [homeVisibleCharacters, homeVisibleGroups, lastDialogByKey]);

  const filteredItems = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sortedItems;
    return sortedItems.filter(item => {
      if (item.kind === 'char') {
        const c = item.data;
        const preview = lastDialogByKey.get(`char:${c.id}`)?.text || c.lastMessage || '';
        return (
          (c.name || '').toLowerCase().includes(q) ||
          (c.personality || '').toLowerCase().includes(q) ||
          preview.toLowerCase().includes(q)
        );
      }
      const g = item.data;
      const preview = lastDialogByKey.get(`group:${g.id}`)?.text || g.lastMessage || '';
      const memberNames = g.memberIds
        .map(id => characters.find(c => c.id === id)?.name || '')
        .join(' ')
        .toLowerCase();
      return (
        (g.name || '').toLowerCase().includes(q) ||
        memberNames.includes(q) ||
        preview.toLowerCase().includes(q)
      );
    });
  }, [sortedItems, searchQuery, characters, lastDialogByKey]);

  const formatTime = (ts?: number) => {
    if (!ts) return '';
    const now = new Date();
    const date = new Date(ts);
    if (now.toDateString() === date.toDateString()) {
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return `${date.getMonth() + 1}/${date.getDate()}`;
  };

  const clearPressTimer = () => {
    if (pressTimerRef.current !== null) {
      window.clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
  };

  const openAnchoredPopover = (item: UnifiedChatItem, anchorEl: HTMLElement | null) => {
    const containerEl = containerRef.current;
    if (containerEl && anchorEl) {
      const cRect = containerEl.getBoundingClientRect();
      const rRect = anchorEl.getBoundingClientRect();
      const relTop = rRect.top - cRect.top;
      const relBottom = rRect.bottom - cRect.top;
      const containerH = cRect.height;
      const estimatedMenuH = 246;

      if (relBottom + estimatedMenuH <= containerH - 10) {
        setPopoverPos({
          top: Math.max(8, relBottom + 4),
          right: 12,
        });
      } else if (relTop >= estimatedMenuH + 8) {
        setPopoverPos({
          bottom: Math.max(8, containerH - relTop + 4),
          right: 12,
        });
      } else {
        setPopoverPos({
          bottom: 10,
          right: 12,
        });
      }
    } else {
      setPopoverPos({ top: 76, right: 12 });
    }
    setActionSheetItem(item);
    setConfirmMode(null);
  };

  const handlePressStart = (item: UnifiedChatItem, anchorEl: HTMLElement) => {
    clearPressTimer();
    longPressTriggeredRef.current = false;
    pressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      openAnchoredPopover(item, anchorEl);
      if (navigator.vibrate) {
        navigator.vibrate(25);
      }
    }, 450);
  };

  const handlePressEnd = () => {
    clearPressTimer();
  };

  const handleRowClick = (item: UnifiedChatItem) => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    if (item.kind === 'group') {
      onSelectGroup?.(item.data.id);
    } else {
      onSelectCharacter(item.data.id);
    }
  };

  const closeSheet = () => {
    setActionSheetItem(null);
    setConfirmMode(null);
  };

  const renderGroupMosaic = (group: GroupChat, sizeClass = 'w-12 h-12 rounded-2xl') => {
    const members = group.memberIds
      .map(id => characters.find(c => c.id === id))
      .filter((c): c is CharacterCard => Boolean(c))
      .slice(0, 4);

    return (
      <div
        className={`${sizeClass} border p-0.5 grid grid-cols-2 gap-0.5 overflow-hidden shrink-0`}
        style={{
          backgroundColor: sessionCardStyle.boxStyle.backgroundColor,
          borderColor: sessionCardStyle.config.borderColor || 'rgba(255, 255, 255, 0.75)',
        }}
      >
        {members.length === 0 ? (
          <div className="col-span-2 row-span-2 flex items-center justify-center" style={{ color: accentColor }}>
            <Users className="w-5 h-5" />
          </div>
        ) : (
          members.map(m => (
            <div
              key={m.id}
              className="rounded-md overflow-hidden flex items-center justify-center text-[9px] font-bold text-white"
              style={{ backgroundColor: m.avatarColor || '#5B8DEF' }}
            >
              {m.avatarUrl ? (
                <img src={m.avatarUrl} alt={m.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
              ) : (
                m.avatarText?.[0] || m.name?.[0] || 'TA'
              )}
            </div>
          ))
        )}
      </div>
    );
  };

  return (
    <div ref={containerRef} className="flex flex-col h-full select-none overflow-hidden relative bg-transparent">
      {/* 极简顶栏（独立组件：homeTopBar） */}
      <div
        data-ui-component="homeTopBar"
        className="min-h-[48px] flex items-center justify-between z-20 shrink-0 transition-colors"
        style={topBarStyle.boxStyle}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-semibold text-[16px] tracking-tight whitespace-nowrap" style={{ color: topBarStyle.textColor }}>
            未眠
          </span>
          <span className="text-[11px] font-medium tabular-nums opacity-70" style={{ color: topBarStyle.textColor }}>
            ({homeVisibleCharacters.length + groups.length})
          </span>
        </div>

        {/* 右上角：发起群聊 + 新建角色卡 */}
        <div className="flex items-center gap-1.5 shrink-0">
          {onCreateGroup && (
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                onCreateGroup();
              }}
              className="h-8 flex items-center gap-1 px-2.5 rounded-full text-xs font-medium active:scale-95 transition-all cursor-pointer whitespace-nowrap hover:opacity-85"
              style={topBarStyle.pillButtonStyle}
              title="发起多角色群聊"
            >
              <Users className="w-3.5 h-3.5" style={{ color: accentColor }} />
              <span>群聊</span>
            </button>
          )}
          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              onAddNewCharacter();
            }}
            className="h-8 flex items-center gap-1 px-3 rounded-full font-medium text-xs shadow-sm active:scale-95 transition-all cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: accentColor,
              color: accentTextColor,
            }}
            title="新建角色卡"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.2]" />
            <span>新建</span>
          </button>
        </div>
      </div>

      {/* 细长悬浮搜索框（独立组件：homeSearchBox） */}
      <div className="px-3.5 pb-2 pt-1 shrink-0 bg-transparent">
        <div
          data-ui-component="homeSearchBox"
          className="min-h-[32px] flex items-center gap-2 text-xs"
          style={searchBoxStyle.boxStyle}
        >
          <Search className="w-3.5 h-3.5 opacity-55 shrink-0" style={{ color: searchBoxStyle.textColor }} />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="搜索角色、群聊或聊天记录"
            className="weimian-input w-full bg-transparent outline-none text-xs"
            style={{ color: searchBoxStyle.textColor }}
          />
        </div>
      </div>

      {/* 会话列表区域（独立组件：homeSessionCard） */}
      <div className="flex-1 overflow-y-auto px-2.5 pt-1.5 pb-20 space-y-1.5">
        {filteredItems.length === 0 ? (
          <div
            data-ui-component="homeSessionCard"
            className="flex flex-col items-center justify-center py-16 px-6 text-center space-y-4 mt-4 mx-1"
            style={sessionCardStyle.boxStyle}
          >
            <div
              className="w-16 h-16 rounded-full bg-white/60 flex items-center justify-center shadow-inner border border-white/70"
              style={{ color: accentColor }}
            >
              <UserPlus className="w-8 h-8" />
            </div>
            <div>
              <div className="text-sm font-bold" style={{ color: sessionCardStyle.textColor }}>
                {characters.length === 0 ? '暂无角色卡' : '未找到匹配的会话'}
              </div>
            </div>
            <button
              type="button"
              onClick={onAddNewCharacter}
              className="px-5 py-2.5 rounded-xl text-xs font-semibold shadow-md active:scale-95 transition-all cursor-pointer"
              style={{ backgroundColor: accentColor, color: accentTextColor }}
            >
              新建角色卡
            </button>
          </div>
        ) : (
          filteredItems.map(item => {
            if (item.kind === 'group') {
              const group = item.data;
              const isSelected = activeView === 'group' && group.id === activeGroupId;
              const memberCount = group.memberIds.filter(id => characters.some(c => c.id === id)).length + 1;

              return (
                <div
                  key={group.id}
                  data-ui-component="homeSessionCard"
                  onMouseDown={e => handlePressStart(item, e.currentTarget)}
                  onMouseUp={handlePressEnd}
                  onMouseLeave={handlePressEnd}
                  onTouchStart={e => handlePressStart(item, e.currentTarget)}
                  onTouchEnd={handlePressEnd}
                  onTouchMove={handlePressEnd}
                  onContextMenu={e => {
                    e.preventDefault();
                    clearPressTimer();
                    openAnchoredPopover(item, e.currentTarget);
                  }}
                  onClick={() => handleRowClick(item)}
                  className="flex items-center gap-3 transition-all cursor-pointer relative group active:scale-[0.985]"
                  style={{
                    ...sessionCardStyle.boxStyle,
                    ...(isSelected ? { borderColor: accentColor } : {}),
                  }}
                >
                  {renderGroupMosaic(group)}

                  <div className="flex-1 min-w-0 pr-1">
                    <div className="flex items-center justify-between mb-0.5">
                      <div className="flex items-center gap-1.5 truncate">
                        <span className="font-bold text-sm truncate" style={{ color: sessionCardStyle.textColor }}>
                          {group.name}
                        </span>
                        <span className="text-[11px] shrink-0 opacity-75 tabular-nums" style={{ color: sessionSubTextColor }}>
                          · {memberCount}人{group.chatDisplayMode === 'novel' ? ' · 小说模式' : ''}
                        </span>
                        {group.isPinned && (
                          <Pin className="w-3 h-3 rotate-45 shrink-0" style={{ color: accentColor }} />
                        )}
                      </div>
                      <span className="text-[10px] shrink-0 font-mono tabular-nums opacity-75" style={{ color: sessionSubTextColor }}>
                        {formatTime(lastDialogByKey.get(`group:${group.id}`)?.timestamp || group.lastMessageTime || group.createdAt)}
                      </span>
                    </div>

                    <p className="text-xs truncate leading-relaxed opacity-85" style={{ color: sessionSubTextColor }}>
                      {lastDialogByKey.get(`group:${group.id}`)?.text || group.lastMessage || '点击进入群聊一起聊天...'}
                    </p>
                  </div>
                </div>
              );
            }

            const char = item.data;
            const isSelected = activeView !== 'group' && char.id === activeCharacterId;
            const isReplying = Boolean(pendingRepliesByCharId[char.id]);

            return (
              <div
                key={char.id}
                data-ui-component="homeSessionCard"
                onMouseDown={e => handlePressStart(item, e.currentTarget)}
                onMouseUp={handlePressEnd}
                onMouseLeave={handlePressEnd}
                onTouchStart={e => handlePressStart(item, e.currentTarget)}
                onTouchEnd={handlePressEnd}
                onTouchMove={handlePressEnd}
                onContextMenu={e => {
                  e.preventDefault();
                  clearPressTimer();
                  openAnchoredPopover(item, e.currentTarget);
                }}
                onClick={() => handleRowClick(item)}
                className="flex items-center gap-3 transition-all cursor-pointer relative group active:scale-[0.985]"
                style={{
                  ...sessionCardStyle.boxStyle,
                  ...(isSelected ? { borderColor: accentColor } : {}),
                }}
              >
                {/* 头像 */}
                <div className="relative shrink-0">
                  <div
                    className="w-12 h-12 rounded-full flex items-center justify-center font-bold text-white text-base shadow-sm overflow-hidden border border-white/60"
                    style={{ backgroundColor: char.avatarColor || '#5B8DEF' }}
                  >
                    {char.avatarUrl ? (
                      <img src={char.avatarUrl} alt={char.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                    ) : (
                      char.avatarText || char.name?.[0] || 'TA'
                    )}
                  </div>
                </div>

                {/* 角色信息与最新消息 */}
                <div className="flex-1 min-w-0 pr-1">
                  <div className="flex items-center justify-between mb-0.5">
                    <div className="flex items-center gap-1.5 truncate">
                      <span className="font-bold text-sm truncate" style={{ color: sessionCardStyle.textColor }}>
                        {char.name || '未命名角色'}
                      </span>
                      {char.statusText && (
                        <span className="text-[11px] truncate opacity-75" style={{ color: sessionSubTextColor }}>
                          · {char.statusText}
                        </span>
                      )}
                      {char.isPinned && (
                        <Pin className="w-3 h-3 rotate-45 shrink-0" style={{ color: accentColor }} />
                      )}
                    </div>
                    <span className="text-[10px] shrink-0 font-mono tabular-nums opacity-75" style={{ color: sessionSubTextColor }}>
                      {formatTime(lastDialogByKey.get(`char:${char.id}`)?.timestamp || char.lastMessageTime)}
                    </span>
                  </div>

                  {isReplying ? (
                    <p
                      className="text-xs truncate leading-relaxed font-medium animate-pulse"
                      style={{ color: accentColor }}
                    >
                      {char.chatDisplayMode === 'novel' ? '正在续写中...' : '对方正在输入...'}
                    </p>
                  ) : (
                    <p className="text-xs truncate leading-relaxed opacity-85" style={{ color: sessionSubTextColor }}>
                      {lastDialogByKey.get(`char:${char.id}`)?.text || char.lastMessage || char.greeting || '点击进入聊天...'}
                    </p>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* 微信风格：就近弹出紧凑浮层小框（自动上下翻转，绝不被底部导航栏挡住） */}
      {actionSheetItem && (
        <>
          <div
            className="absolute inset-0 z-40 bg-slate-900/20 backdrop-blur-[1px]"
            onClick={closeSheet}
          />
          <div
            className="absolute z-50 w-[238px] shadow-2xl space-y-1.5 animate-fade-in"
            style={{
              top: popoverPos.top,
              bottom: popoverPos.bottom,
              right: popoverPos.right,
              ...longPressMenuStyle.boxStyle,
              color: longPressMenuStyle.textColor,
            }}
            onClick={e => e.stopPropagation()}
          >
            {/* 小框顶部名称 */}
            <div className="flex items-center justify-between px-2 py-1 border-b border-slate-200/70">
              <div className="flex items-center gap-2 min-w-0">
                {actionSheetItem.kind === 'group' ? (
                  renderGroupMosaic(actionSheetItem.data, 'w-6 h-6 rounded-lg')
                ) : (
                  <div
                    className="w-6 h-6 rounded-full flex items-center justify-center font-bold text-white text-[10px] shrink-0 overflow-hidden"
                    style={{ backgroundColor: actionSheetItem.data.avatarColor || '#5B8DEF' }}
                  >
                    {actionSheetItem.data.avatarUrl ? (
                      <img src={actionSheetItem.data.avatarUrl} alt={actionSheetItem.data.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                    ) : (
                      actionSheetItem.data.avatarText || actionSheetItem.data.name?.[0] || 'TA'
                    )}
                  </div>
                )}
                <span className="font-bold text-xs truncate" style={{ color: longPressMenuStyle.textColor }}>
                  {actionSheetItem.data.name || '未命名'}
                </span>
              </div>
              <button
                type="button"
                onClick={closeSheet}
                className="w-7 h-7 rounded-full hover:bg-black/5 opacity-60 hover:opacity-100 flex items-center justify-center cursor-pointer shrink-0"
                style={{ color: longPressMenuStyle.textColor }}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {confirmMode === null ? (
              actionSheetItem.kind === 'group' ? (
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      onToggleGroupPin?.(actionSheetItem.data.id);
                      closeSheet();
                    }}
                    className="w-full min-h-[42px] px-3 rounded-xl hover:bg-black/5 text-xs font-medium flex items-center gap-2.5 transition-colors cursor-pointer"
                    style={{ color: longPressMenuStyle.textColor }}
                  >
                    <Pin className="w-4 h-4" style={{ color: actionSheetItem.data.isPinned ? '#f59e0b' : accentColor }} />
                    <span>{actionSheetItem.data.isPinned ? '取消置顶群聊' : '置顶群聊'}</span>
                  </button>

                  {onEditGroup && (
                    <button
                      type="button"
                      onClick={() => {
                        onEditGroup(actionSheetItem.data);
                        closeSheet();
                      }}
                      className="w-full min-h-[42px] px-3 rounded-xl hover:bg-black/5 text-xs font-medium flex items-center gap-2.5 transition-colors cursor-pointer"
                      style={{ color: longPressMenuStyle.textColor }}
                    >
                      <Users className="w-4 h-4" style={{ color: accentColor }} />
                      <span>管理群成员与群名</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setConfirmMode('clear_history')}
                    className="w-full min-h-[42px] px-3 rounded-xl hover:bg-amber-50 text-amber-700 text-xs font-medium flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <MessageSquareOff className="w-4 h-4" />
                    <span>清空群聊天记录</span>
                  </button>

                  {onHideGroup && (
                    <button
                      type="button"
                      onClick={() => {
                        onHideGroup(actionSheetItem.data.id);
                        closeSheet();
                      }}
                      className="w-full min-h-[42px] px-3 rounded-xl hover:bg-black/5 text-xs font-medium flex items-center gap-2.5 transition-colors cursor-pointer"
                      style={{ color: longPressMenuStyle.textColor }}
                    >
                      <EyeOff className="w-4 h-4 opacity-75" />
                      <span>不显示该群聊</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setConfirmMode('delete_target')}
                    className="w-full min-h-[42px] px-3 rounded-xl hover:bg-rose-50 text-rose-600 text-xs font-medium flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>解散并删除群聊</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      onTogglePin(actionSheetItem.data.id);
                      closeSheet();
                    }}
                    className="w-full min-h-[42px] px-3 rounded-xl hover:bg-black/5 text-xs font-medium flex items-center gap-2.5 transition-colors cursor-pointer"
                    style={{ color: longPressMenuStyle.textColor }}
                  >
                    <Pin className="w-4 h-4" style={{ color: actionSheetItem.data.isPinned ? '#f59e0b' : accentColor }} />
                    <span>{actionSheetItem.data.isPinned ? '取消置顶聊天' : '置顶聊天'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setConfirmMode('clear_history')}
                    className="w-full min-h-[42px] px-3 rounded-xl hover:bg-amber-50/70 text-amber-700 text-xs font-medium flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <MessageSquareOff className="w-4 h-4" />
                    <span>删除聊天记录</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (onHideCharacter) {
                        onHideCharacter(actionSheetItem.data.id);
                        closeSheet();
                      } else {
                        setConfirmMode('delete_target');
                      }
                    }}
                    className="w-full min-h-[42px] px-3 rounded-xl hover:bg-black/5 text-xs font-medium flex items-center gap-2.5 transition-colors cursor-pointer"
                    style={{ color: longPressMenuStyle.textColor }}
                  >
                    <EyeOff className="w-4 h-4 opacity-75" />
                    <span>不显示该角色</span>
                  </button>
                </div>
              )
            ) : (
              <div className="p-2 rounded-xl bg-rose-50/90 border border-rose-200/80 space-y-2.5">
                <div className="flex items-start gap-1.5 text-rose-700 text-[11px] leading-relaxed">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    {actionSheetItem.kind === 'group'
                      ? confirmMode === 'clear_history'
                        ? `清空群「${actionSheetItem.data.name}」的聊天记录？`
                        : `解散并删除群「${actionSheetItem.data.name}」？`
                      : confirmMode === 'clear_history'
                        ? `清空与「${actionSheetItem.data.name || 'TA'}」的聊天记录？人设与记忆保留。`
                        : `仅在未眠首页隐藏「${actionSheetItem.data.name || 'TA'}」？仍可从通讯录继续聊天。`}
                  </span>
                </div>
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmMode(null)}
                    className="min-h-[36px] px-3 rounded-xl bg-white text-slate-600 text-xs font-medium border border-slate-200 cursor-pointer"
                  >
                    返回
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (actionSheetItem.kind === 'group') {
                        if (confirmMode === 'clear_history') {
                          onClearGroupHistory?.(actionSheetItem.data.id);
                        } else {
                          onDeleteGroup?.(actionSheetItem.data.id);
                        }
                      } else {
                        if (confirmMode === 'clear_history') {
                          onClearChatHistory(actionSheetItem.data.id);
                        } else if (onHideCharacter) {
                          onHideCharacter(actionSheetItem.data.id);
                        } else {
                          onDeleteCharacter(actionSheetItem.data.id);
                        }
                      }
                      closeSheet();
                    }}
                    className="min-h-[36px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-xs cursor-pointer"
                  >
                    {confirmMode === 'clear_history' ? '确认清空' : actionSheetItem.kind === 'char' ? '确认隐藏' : '确认删除'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

