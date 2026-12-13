import React from 'react';
import { CharacterCard, GroupChat, ThemeColors } from '../types';
import {
  Plus, Search, Pin, MoreVertical, Trash2,
  MessageSquareOff, UserPlus, X, AlertTriangle, Users
} from 'lucide-react';
import { resolveThemeBars } from '../utils/themeStyle';

interface Props {
  characters: CharacterCard[];
  groups?: GroupChat[];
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

export const CharacterListView: React.FC<Props> = ({
  characters,
  groups = [],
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

  const bars = resolveThemeBars(theme);
  const glassOpacity = bars.glassOpacity;
  const glassBlur = bars.glassBlur;
  const navTextColor = bars.navTextColor;
  const inputTextColor = bars.inputTextColor;

  const sortedItems = React.useMemo<UnifiedChatItem[]>(() => {
    const combined: UnifiedChatItem[] = [
      ...groups.map(g => ({ kind: 'group' as const, data: g })),
      ...characters.map(c => ({ kind: 'char' as const, data: c })),
    ];
    return combined.sort((a, b) => {
      if (a.data.isPinned && !b.data.isPinned) return -1;
      if (!a.data.isPinned && b.data.isPinned) return 1;
      const timeA = a.data.lastMessageTime || (a.kind === 'group' ? a.data.createdAt : 0);
      const timeB = b.data.lastMessageTime || (b.kind === 'group' ? b.data.createdAt : 0);
      return timeB - timeA;
    });
  }, [characters, groups]);

  const filteredItems = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sortedItems;
    return sortedItems.filter(item => {
      if (item.kind === 'char') {
        const c = item.data;
        return (
          (c.name || '').toLowerCase().includes(q) ||
          (c.personality || '').toLowerCase().includes(q) ||
          (c.lastMessage || '').toLowerCase().includes(q)
        );
      }
      const g = item.data;
      const memberNames = g.memberIds
        .map(id => characters.find(c => c.id === id)?.name || '')
        .join(' ')
        .toLowerCase();
      return (
        (g.name || '').toLowerCase().includes(q) ||
        memberNames.includes(q) ||
        (g.lastMessage || '').toLowerCase().includes(q)
      );
    });
  }, [sortedItems, searchQuery, characters]);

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
          backgroundColor: `rgba(255, 255, 255, ${glassOpacity})`,
          borderColor: theme.bubbleBorderColor || 'rgba(255, 255, 255, 0.75)',
        }}
      >
        {members.length === 0 ? (
          <div className="col-span-2 row-span-2 flex items-center justify-center text-sky-600">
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
      {/* 极简顶栏（严格同步导航栏透明度、模糊度与导航文字色） */}
      <div
        className="h-12 px-4 flex items-center justify-between z-20 shrink-0 transition-colors"
        style={bars.topNavStyle}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-semibold text-[16px] tracking-tight whitespace-nowrap" style={{ color: navTextColor }}>
            未眠
          </span>
          <span className="text-[11px] font-medium tabular-nums opacity-70" style={{ color: navTextColor }}>
            ({characters.length + groups.length})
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
              className="h-8 flex items-center gap-1 px-2.5 rounded-full text-xs font-medium active:scale-95 transition-all cursor-pointer border whitespace-nowrap hover:opacity-85"
              style={bars.inputStyle}
              title="发起多角色群聊"
            >
              <Users className="w-3.5 h-3.5 text-sky-600" />
              <span>群聊</span>
            </button>
          )}
          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              onAddNewCharacter();
            }}
            className="h-8 flex items-center gap-1 px-3 rounded-full text-white font-medium text-xs shadow-sm active:scale-95 transition-all cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: theme.userBubbleColor || '#6384f7',
            }}
            title="新建角色卡"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.2]" />
            <span>新建</span>
          </button>
        </div>
      </div>

      {/* 细长悬浮搜索条（遵循输入框通透度、模糊度与纯透明设置） */}
      <div className="px-3.5 pb-2 pt-1 shrink-0 bg-transparent">
        <div
          className="h-8 flex items-center gap-2 px-3 rounded-full border text-xs"
          style={bars.inputStyle}
        >
          <Search className="w-3.5 h-3.5 opacity-55 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="搜索角色、群聊或聊天记录"
            className="weimian-input w-full bg-transparent outline-none text-xs"
            style={{ color: inputTextColor }}
          />
        </div>
      </div>

      {/* 会话列表区域（透明毛玻璃透出底层背景） */}
      <div className="flex-1 overflow-y-auto px-2.5 py-1.5 space-y-1.5">
        {filteredItems.length === 0 ? (
          <div
            className="flex flex-col items-center justify-center py-16 px-6 text-center space-y-4 rounded-3xl border mt-4 mx-1"
            style={{
              backgroundColor: `rgba(255, 255, 255, ${Math.min(0.6, glassOpacity)})`,
              backdropFilter: glassBlur > 0 ? `blur(${glassBlur}px)` : undefined,
              WebkitBackdropFilter: glassBlur > 0 ? `blur(${glassBlur}px)` : undefined,
              borderColor: theme.bubbleBorderColor,
            }}
          >
            <div className="w-16 h-16 rounded-full bg-white/60 text-sky-500 flex items-center justify-center shadow-inner border border-white/70">
              <UserPlus className="w-8 h-8" />
            </div>
            <div>
              <div className="text-sm font-bold" style={{ color: theme.titleColor }}>
                {characters.length === 0 ? '暂无角色卡' : '未找到匹配的会话'}
              </div>
            </div>
            <button
              type="button"
              onClick={onAddNewCharacter}
              className="px-5 py-2.5 rounded-xl text-white text-xs font-semibold shadow-md active:scale-95 transition-all cursor-pointer"
              style={{ backgroundColor: theme.userBubbleColor || '#6384f7' }}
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
                  className="flex items-center gap-3 px-3.5 py-3 rounded-2xl transition-all cursor-pointer relative group border active:scale-[0.985]"
                  style={{
                    backgroundColor: `rgba(255, 255, 255, ${glassOpacity})`,
                    backdropFilter: glassBlur > 0 ? `blur(${glassBlur}px)` : undefined,
                    WebkitBackdropFilter: glassBlur > 0 ? `blur(${glassBlur}px)` : undefined,
                    borderColor: isSelected
                      ? theme.userBubbleColor || theme.bubbleBorderColor
                      : theme.bubbleBorderColor || 'rgba(255, 255, 255, 0.48)',
                    boxShadow: glassOpacity > 0.05
                      ? '0 2px 10px rgba(15, 23, 42, 0.03), inset 0 1px 1px rgba(255, 255, 255, 0.55)'
                      : 'none',
                  }}
                >
                  {renderGroupMosaic(group)}

                  <div className="flex-1 min-w-0 pr-1">
                    <div className="flex items-center justify-between mb-0.5">
                      <div className="flex items-center gap-1.5 truncate">
                        <span className="font-bold text-sm truncate" style={{ color: theme.titleColor }}>
                          {group.name}
                        </span>
                        <span className="text-[11px] shrink-0 opacity-75 tabular-nums" style={{ color: theme.subtitleColor }}>
                          · {memberCount}人
                        </span>
                        {group.isPinned && (
                          <Pin className="w-3 h-3 text-sky-500 rotate-45 shrink-0" />
                        )}
                      </div>
                      <span className="text-[10px] shrink-0 font-mono tabular-nums opacity-75" style={{ color: theme.subtitleColor }}>
                        {formatTime(group.lastMessageTime || group.createdAt)}
                      </span>
                    </div>

                    <p className="text-xs truncate leading-relaxed opacity-85" style={{ color: theme.subtitleColor }}>
                      {group.lastMessage || '点击进入群聊一起聊天...'}
                    </p>
                  </div>

                  <button
                    type="button"
                    onMouseDown={e => e.stopPropagation()}
                    onTouchStart={e => e.stopPropagation()}
                    onClick={e => {
                      e.stopPropagation();
                      const rowEl = (e.currentTarget.parentElement as HTMLElement) || e.currentTarget;
                      openAnchoredPopover(item, rowEl);
                    }}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl opacity-55 hover:opacity-100 hover:bg-white/40 transition-all cursor-pointer"
                    style={{ color: theme.titleColor }}
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>
                </div>
              );
            }

            const char = item.data;
            const isSelected = activeView !== 'group' && char.id === activeCharacterId;
            const isReplying = Boolean(pendingRepliesByCharId[char.id]);

            return (
              <div
                key={char.id}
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
                className="flex items-center gap-3 px-3.5 py-3 rounded-2xl transition-all cursor-pointer relative group border active:scale-[0.985]"
                style={{
                  backgroundColor: `rgba(255, 255, 255, ${glassOpacity})`,
                  backdropFilter: glassBlur > 0 ? `blur(${glassBlur}px)` : undefined,
                  WebkitBackdropFilter: glassBlur > 0 ? `blur(${glassBlur}px)` : undefined,
                  borderColor: isSelected
                    ? theme.userBubbleColor || theme.bubbleBorderColor
                    : theme.bubbleBorderColor || 'rgba(255, 255, 255, 0.48)',
                  boxShadow: glassOpacity > 0.05
                    ? '0 2px 10px rgba(15, 23, 42, 0.03), inset 0 1px 1px rgba(255, 255, 255, 0.55)'
                    : 'none',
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
                      <span className="font-bold text-sm truncate" style={{ color: theme.titleColor }}>
                        {char.name || '未命名角色'}
                      </span>
                      {char.statusText && (
                        <span className="text-[11px] truncate opacity-75" style={{ color: theme.subtitleColor }}>
                          · {char.statusText}
                        </span>
                      )}
                      {char.isPinned && (
                        <Pin className="w-3 h-3 text-sky-500 rotate-45 shrink-0" />
                      )}
                    </div>
                    <span className="text-[10px] shrink-0 font-mono tabular-nums opacity-75" style={{ color: theme.subtitleColor }}>
                      {formatTime(char.lastMessageTime)}
                    </span>
                  </div>

                  {isReplying ? (
                    <p
                      className="text-xs truncate leading-relaxed font-medium animate-pulse"
                      style={{ color: theme.userBubbleColor || '#6384f7' }}
                    >
                      {char.chatDisplayMode === 'novel' ? '正在续写中...' : '对方正在输入...'}
                    </p>
                  ) : (
                    <p className="text-xs truncate leading-relaxed opacity-85" style={{ color: theme.subtitleColor }}>
                      {char.lastMessage || char.greeting || '点击进入聊天...'}
                    </p>
                  )}
                </div>

                {/* 更多快捷按钮 */}
                <button
                  type="button"
                  onMouseDown={e => e.stopPropagation()}
                  onTouchStart={e => e.stopPropagation()}
                  onClick={e => {
                    e.stopPropagation();
                    const rowEl = (e.currentTarget.parentElement as HTMLElement) || e.currentTarget;
                    openAnchoredPopover(item, rowEl);
                  }}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl opacity-55 hover:opacity-100 hover:bg-white/40 transition-all cursor-pointer"
                  style={{ color: theme.titleColor }}
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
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
            className="absolute z-50 w-[238px] rounded-2xl p-2 shadow-2xl border space-y-1.5 animate-fade-in"
            style={{
              top: popoverPos.top,
              bottom: popoverPos.bottom,
              right: popoverPos.right,
              backgroundColor: 'rgba(255, 255, 255, 0.94)',
              backdropFilter: 'blur(24px)',
              WebkitBackdropFilter: 'blur(24px)',
              borderColor: 'rgba(255, 255, 255, 0.92)',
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
                <span className="font-bold text-xs text-slate-800 truncate">
                  {actionSheetItem.data.name || '未命名'}
                </span>
              </div>
              <button
                type="button"
                onClick={closeSheet}
                className="w-7 h-7 rounded-full hover:bg-black/5 text-slate-400 hover:text-slate-600 flex items-center justify-center cursor-pointer shrink-0"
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
                    className="w-full min-h-[42px] px-3 rounded-xl hover:bg-slate-100/90 text-slate-800 text-xs font-medium flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <Pin className={`w-4 h-4 ${actionSheetItem.data.isPinned ? 'text-amber-500' : 'text-sky-500'}`} />
                    <span>{actionSheetItem.data.isPinned ? '取消置顶群聊' : '置顶群聊'}</span>
                  </button>

                  {onEditGroup && (
                    <button
                      type="button"
                      onClick={() => {
                        onEditGroup(actionSheetItem.data);
                        closeSheet();
                      }}
                      className="w-full min-h-[42px] px-3 rounded-xl hover:bg-slate-100/90 text-slate-700 text-xs font-medium flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <Users className="w-4 h-4 text-sky-600" />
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
                    className="w-full min-h-[42px] px-3 rounded-xl hover:bg-slate-100/90 text-slate-800 text-xs font-medium flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <Pin className={`w-4 h-4 ${actionSheetItem.data.isPinned ? 'text-amber-500' : 'text-sky-500'}`} />
                    <span>{actionSheetItem.data.isPinned ? '取消置顶聊天' : '置顶聊天'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setConfirmMode('clear_history')}
                    className="w-full min-h-[42px] px-3 rounded-xl hover:bg-amber-50 text-amber-700 text-xs font-medium flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <MessageSquareOff className="w-4 h-4" />
                    <span>删除聊天记录</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setConfirmMode('delete_target')}
                    className="w-full min-h-[42px] px-3 rounded-xl hover:bg-rose-50 text-rose-600 text-xs font-medium flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>从角色库删除该人物</span>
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
                        : `彻底删除「${actionSheetItem.data.name || 'TA'}」及其聊天记录和记忆？`}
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
                        } else {
                          onDeleteCharacter(actionSheetItem.data.id);
                        }
                      }
                      closeSheet();
                    }}
                    className="min-h-[36px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-xs cursor-pointer"
                  >
                    {confirmMode === 'clear_history' ? '确认清空' : '确认删除'}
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

