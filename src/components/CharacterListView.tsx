import React from 'react';
import { CharacterCard, GroupChat, ThemeColors } from '../types';
import {
  Plus, Search, Pin, MoreVertical, Trash2,
  MessageSquareOff, UserPlus, X, AlertTriangle, Users
} from 'lucide-react';

interface Props {
  characters: CharacterCard[];
  groups?: GroupChat[];
  activeCharacterId: string;
  activeGroupId?: string;
  activeView?: 'list' | 'chat' | 'group';
  theme: ThemeColors;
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

export const CharacterListView: React.FC<Props> = ({
  characters,
  groups = [],
  activeCharacterId,
  activeGroupId,
  activeView,
  theme,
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

  const pressTimerRef = React.useRef<number | null>(null);
  const longPressTriggeredRef = React.useRef(false);

  const glassOpacity = theme.glassOpacity ?? 0.34;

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

  const handlePressStart = (item: UnifiedChatItem) => {
    clearPressTimer();
    longPressTriggeredRef.current = false;
    pressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      setActionSheetItem(item);
      setConfirmMode(null);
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
        className={`${sizeClass} bg-white/60 border border-white/75 p-0.5 grid grid-cols-2 gap-0.5 overflow-hidden shrink-0 shadow-sm`}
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
    <div className="flex flex-col h-full select-none overflow-hidden relative bg-transparent">
      {/* 极简无框顶栏 */}
      <div className="h-12 px-4 flex items-center justify-between z-20 shrink-0 bg-transparent">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-semibold text-[16px] tracking-tight whitespace-nowrap" style={{ color: theme.titleColor }}>
            微信
          </span>
          <span className="text-[11px] font-medium tabular-nums opacity-70" style={{ color: theme.subtitleColor }}>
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
              className="h-8 flex items-center gap-1 px-2.5 rounded-full bg-white/25 hover:bg-white/45 backdrop-blur-md text-xs font-medium active:scale-95 transition-all cursor-pointer border border-white/55 whitespace-nowrap"
              style={{ color: theme.titleColor }}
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

      {/* 细长悬浮搜索条（无外层框） */}
      <div className="px-3.5 pb-2 shrink-0 bg-transparent">
        <div
          className="h-8 flex items-center gap-2 px-3 rounded-full border text-xs"
          style={{
            backgroundColor: 'rgba(255, 255, 255, 0.28)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            borderColor: 'rgba(255, 255, 255, 0.55)',
            color: theme.titleColor,
          }}
        >
          <Search className="w-3.5 h-3.5 opacity-55 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="搜索角色、群聊或聊天记录"
            className="w-full bg-transparent outline-none text-xs placeholder:opacity-60"
            style={{ color: theme.titleColor }}
          />
        </div>
      </div>

      {/* 会话列表区域（透明毛玻璃透出底层梦幻背景） */}
      <div className="flex-1 overflow-y-auto divide-y divide-white/25 px-2.5 py-2 space-y-1.5">
        {filteredItems.length === 0 ? (
          <div
            className="flex flex-col items-center justify-center py-16 px-6 text-center space-y-4 rounded-3xl border mt-4 mx-1"
            style={{
              backgroundColor: `rgba(255, 255, 255, ${Math.min(0.6, glassOpacity + 0.1)})`,
              backdropFilter: `blur(${theme.glassBlurPx}px)`,
              WebkitBackdropFilter: `blur(${theme.glassBlurPx}px)`,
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
                  onMouseDown={() => handlePressStart(item)}
                  onMouseUp={handlePressEnd}
                  onMouseLeave={handlePressEnd}
                  onTouchStart={() => handlePressStart(item)}
                  onTouchEnd={handlePressEnd}
                  onTouchMove={handlePressEnd}
                  onContextMenu={e => {
                    e.preventDefault();
                    clearPressTimer();
                    setActionSheetItem(item);
                    setConfirmMode(null);
                  }}
                  onClick={() => handleRowClick(item)}
                  className="flex items-center gap-3 px-3.5 py-3 rounded-2xl transition-all cursor-pointer relative group border active:scale-[0.985]"
                  style={{
                    backgroundColor: group.isPinned
                      ? `rgba(255, 255, 255, ${Math.min(0.72, glassOpacity + (glassOpacity > 0 ? 0.08 : 0.04))})`
                      : `rgba(255, 255, 255, ${glassOpacity})`,
                    backdropFilter: (theme.glassBlurPx ?? 0) > 0 ? `blur(${theme.glassBlurPx}px)` : undefined,
                    WebkitBackdropFilter: (theme.glassBlurPx ?? 0) > 0 ? `blur(${theme.glassBlurPx}px)` : undefined,
                    borderColor: isSelected ? theme.bubbleBorderColor : 'rgba(255, 255, 255, 0.48)',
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
                      setActionSheetItem(item);
                      setConfirmMode(null);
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

            return (
              <div
                key={char.id}
                onMouseDown={() => handlePressStart(item)}
                onMouseUp={handlePressEnd}
                onMouseLeave={handlePressEnd}
                onTouchStart={() => handlePressStart(item)}
                onTouchEnd={handlePressEnd}
                onTouchMove={handlePressEnd}
                onContextMenu={e => {
                  e.preventDefault();
                  clearPressTimer();
                  setActionSheetItem(item);
                  setConfirmMode(null);
                }}
                onClick={() => handleRowClick(item)}
                className="flex items-center gap-3 px-3.5 py-3 rounded-2xl transition-all cursor-pointer relative group border active:scale-[0.985]"
                style={{
                  backgroundColor: char.isPinned
                    ? `rgba(255, 255, 255, ${Math.min(0.72, glassOpacity + (glassOpacity > 0 ? 0.08 : 0.04))})`
                    : `rgba(255, 255, 255, ${glassOpacity})`,
                  backdropFilter: (theme.glassBlurPx ?? 0) > 0 ? `blur(${theme.glassBlurPx}px)` : undefined,
                  WebkitBackdropFilter: (theme.glassBlurPx ?? 0) > 0 ? `blur(${theme.glassBlurPx}px)` : undefined,
                  borderColor: isSelected ? theme.bubbleBorderColor : 'rgba(255, 255, 255, 0.48)',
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

                  <p className="text-xs truncate leading-relaxed opacity-85" style={{ color: theme.subtitleColor }}>
                    {char.lastMessage || char.greeting || '点击进入聊天...'}
                  </p>
                </div>

                {/* 更多快捷按钮 */}
                <button
                  type="button"
                  onMouseDown={e => e.stopPropagation()}
                  onTouchStart={e => e.stopPropagation()}
                  onClick={e => {
                    e.stopPropagation();
                    setActionSheetItem(item);
                    setConfirmMode(null);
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

      {/* 长按 / 右键 聊天框操作弹窗 */}
      {actionSheetItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-sm flex items-end md:items-center justify-center p-3 animate-fade-in"
          onClick={closeSheet}
        >
          <div
            className="w-full max-w-sm rounded-3xl p-4 shadow-2xl border space-y-3"
            style={{
              backgroundColor: 'rgba(255, 255, 255, 0.84)',
              backdropFilter: 'blur(26px)',
              WebkitBackdropFilter: 'blur(26px)',
              borderColor: 'rgba(255, 255, 255, 0.88)',
            }}
            onClick={e => e.stopPropagation()}
          >
            {/* 头部 */}
            <div className="flex items-center justify-between pb-2 border-b border-slate-200/60">
              <div className="flex items-center gap-2.5 min-w-0">
                {actionSheetItem.kind === 'group' ? (
                  renderGroupMosaic(actionSheetItem.data, 'w-10 h-10 rounded-xl')
                ) : (
                  <div
                    className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-white text-sm shrink-0 overflow-hidden shadow-xs"
                    style={{ backgroundColor: actionSheetItem.data.avatarColor || '#5B8DEF' }}
                  >
                    {actionSheetItem.data.avatarUrl ? (
                      <img src={actionSheetItem.data.avatarUrl} alt={actionSheetItem.data.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                    ) : (
                      actionSheetItem.data.avatarText || actionSheetItem.data.name?.[0] || 'TA'
                    )}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="font-bold text-sm text-slate-800 truncate">
                    {actionSheetItem.data.name || '未命名'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {actionSheetItem.data.isPinned ? '当前已置顶' : actionSheetItem.kind === 'group' ? '群聊管理选项' : '聊天管理选项'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={closeSheet}
                className="w-10 h-10 rounded-full hover:bg-black/5 text-slate-400 hover:text-slate-600 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {confirmMode === null ? (
              actionSheetItem.kind === 'group' ? (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onToggleGroupPin?.(actionSheetItem.data.id);
                      closeSheet();
                    }}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/75 hover:bg-white text-slate-800 text-xs font-semibold flex items-center gap-3 transition-all shadow-2xs cursor-pointer"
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
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/75 hover:bg-white text-slate-700 text-xs font-semibold flex items-center gap-3 transition-all shadow-2xs cursor-pointer"
                    >
                      <Users className="w-4 h-4 text-sky-600" />
                      <span>管理群成员与群名</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setConfirmMode('clear_history')}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/75 hover:bg-amber-50 text-amber-700 text-xs font-semibold flex items-center gap-3 transition-all shadow-2xs cursor-pointer"
                  >
                    <MessageSquareOff className="w-4 h-4" />
                    <span>清空群聊天记录</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setConfirmMode('delete_target')}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/75 hover:bg-rose-50 text-rose-600 text-xs font-semibold flex items-center gap-3 transition-all shadow-2xs cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>解散并删除群聊</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onTogglePin(actionSheetItem.data.id);
                      closeSheet();
                    }}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/75 hover:bg-white text-slate-800 text-xs font-semibold flex items-center gap-3 transition-all shadow-2xs cursor-pointer"
                  >
                    <Pin className={`w-4 h-4 ${actionSheetItem.data.isPinned ? 'text-amber-500' : 'text-sky-500'}`} />
                    <span>{actionSheetItem.data.isPinned ? '删除置顶（取消置顶）' : '置顶聊天'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setConfirmMode('clear_history')}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/75 hover:bg-amber-50 text-amber-700 text-xs font-semibold flex items-center gap-3 transition-all shadow-2xs cursor-pointer"
                  >
                    <MessageSquareOff className="w-4 h-4" />
                    <span>删除聊天记录</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setConfirmMode('delete_target')}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/75 hover:bg-rose-50 text-rose-600 text-xs font-semibold flex items-center gap-3 transition-all shadow-2xs cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>从角色库删除该人物</span>
                  </button>
                </div>
              )
            ) : (
              <div className="p-3 rounded-2xl bg-rose-50/80 border border-rose-200/80 space-y-3">
                <div className="flex items-start gap-2 text-rose-700 text-xs leading-relaxed">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {actionSheetItem.kind === 'group'
                      ? confirmMode === 'clear_history'
                        ? `确定清空群聊「${actionSheetItem.data.name}」的所有聊天记录吗？群成员保留。`
                        : `确定要解散并删除群聊「${actionSheetItem.data.name}」吗？该群消息会一并清除（角色卡不受影响）。`
                      : confirmMode === 'clear_history'
                        ? `确定清空与「${actionSheetItem.data.name || '该角色'}」的所有聊天记录吗？角色人设卡和长期记忆会保留。`
                        : `确定要彻底删除人物「${actionSheetItem.data.name || '该角色'}」吗？该角色的聊天记录和专属记忆也会一并移除。`}
                  </span>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmMode(null)}
                    className="px-3.5 py-2 rounded-xl bg-white text-slate-600 text-xs font-medium border border-slate-200 cursor-pointer"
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
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-sm cursor-pointer"
                  >
                    {confirmMode === 'clear_history'
                      ? '确认清空记录'
                      : actionSheetItem.kind === 'group'
                        ? '确认解散群聊'
                        : '确认删除人物'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

