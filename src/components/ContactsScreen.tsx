import React from 'react';
import { CharacterCard, CallRecord, GroupChat, MemoryEntry, ThemeColors } from '../types';
import {
  MessageCircle, Phone, Video, PhoneIncoming, PhoneOutgoing,
  Clock, Trash2, Edit3, Plus, AlertTriangle, ChevronLeft,
  Search, ChevronRight, Volume2, User, Users
} from 'lucide-react';
import {
  resolveComponentStyle,
  resolveThemeAccent,
  getContrastTextColor,
  resolveCardSubTextColor,
} from '../utils/themeStyle';
import { useBackHandler } from '../utils/backNav';

interface Props {
  character: CharacterCard;
  characters?: CharacterCard[];
  groups?: GroupChat[];
  callRecords: CallRecord[];
  memories?: MemoryEntry[];
  theme: ThemeColors;
  onStartChat: (charId?: string) => void;
  onSelectGroup?: (groupId: string) => void;
  onCreateGroup?: () => void;
  onStartCall: (type: 'voice' | 'video', char?: CharacterCard) => void;
  onDeleteCharacter: (charId: string) => void;
  onEditCharacter: (char: CharacterCard) => void;
  onAddNewCharacter: () => void;
  onDeleteCallRecord?: (recordId: string) => void;
  onClearCallRecords?: () => void;
}

const LANG_LABEL_MAP: Record<string, string> = {
  auto: '自动匹配',
  'zh-CN': '中文普通话',
  'zh-HK': '粤语',
  'zh-TW': '台湾国语',
  'en-US': 'English',
  'ja-JP': '日语',
  'ko-KR': '韩语',
};

export const ContactsScreen: React.FC<Props> = ({
  character,
  characters,
  groups = [],
  callRecords,
  memories = [],
  theme,
  onStartChat,
  onSelectGroup,
  onCreateGroup,
  onStartCall,
  onDeleteCharacter,
  onEditCharacter,
  onAddNewCharacter,
  onDeleteCallRecord,
  onClearCallRecords,
}) => {
  const [activeTab, setActiveTab] = React.useState<'contacts' | 'calls'>('contacts');
  const [searchQuery, setSearchQuery] = React.useState('');
  const [selectedProfileId, setSelectedProfileId] = React.useState<string | null>(null);
  const [confirmDeleteChar, setConfirmDeleteChar] = React.useState<CharacterCard | null>(null);
  const [confirmClearCalls, setConfirmClearCalls] = React.useState(false);

  useBackHandler(Boolean(confirmDeleteChar), () => setConfirmDeleteChar(null), 100);
  useBackHandler(confirmClearCalls, () => setConfirmClearCalls(false), 100);
  useBackHandler(Boolean(selectedProfileId), () => setSelectedProfileId(null), 30);

  const topBarStyle = resolveComponentStyle(theme, 'contactsTopBar');
  const searchBoxStyle = resolveComponentStyle(theme, 'contactsSearchBox');
  const groupCardStyle = resolveComponentStyle(theme, 'contactsGroupCard');
  const friendCardStyle = resolveComponentStyle(theme, 'contactsFriendCard');
  const accentColor = resolveThemeAccent(theme);
  const accentTextColor = getContrastTextColor(accentColor);
  const groupSubTextColor = resolveCardSubTextColor(theme, groupCardStyle, 'contactsGroupCard');
  const friendSubTextColor = resolveCardSubTextColor(theme, friendCardStyle, 'contactsFriendCard');
  const charList = characters !== undefined ? characters : [character];

  const profileChar = selectedProfileId
    ? charList.find(c => c.id === selectedProfileId) || null
    : null;

  const filteredChars = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return charList;
    return charList.filter(
      c =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.userNickname || '').toLowerCase().includes(q) ||
        (c.personality || '').toLowerCase().includes(q) ||
        (c.appearance || '').toLowerCase().includes(q)
    );
  }, [charList, searchQuery]);

  // ==================== 角色主页视图 (点击角色框跳转) ====================
  if (profileChar) {
    const charAccent = profileChar.avatarColor || '#5B8DEF';
    const genderText =
      profileChar.gender === 'female' ? '女' : profileChar.gender === 'male' ? '男' : '其他';
    const langText = LANG_LABEL_MAP[profileChar.voiceLanguage || 'zh-CN'] || '中文普通话';
    const ttsText =
      profileChar.ttsProvider === 'minimax'
        ? 'MiniMax 语音'
        : profileChar.ttsProvider === 'browser'
          ? '浏览器语音'
          : profileChar.ttsProvider === 'custom'
            ? '自定义语音'
            : 'EdgeTTS';
    const voiceIdDisplay =
      profileChar.customVoiceId?.trim() || profileChar.voiceId?.trim() || '跟随默认配置';
    const charMemoryCount = memories.filter(m => m.characterId === profileChar.id).length;

    return (
      <div className="flex flex-col h-full bg-transparent select-none overflow-hidden relative">
        {/* 极简无框顶栏 */}
        <div
          data-ui-component="contactsTopBar"
          className="min-h-[48px] flex items-center justify-between sticky top-0 z-10 shrink-0"
          style={topBarStyle.boxStyle}
        >
          <button
            type="button"
            onClick={() => setSelectedProfileId(null)}
            className="min-h-[36px] px-1.5 -ml-1 flex items-center gap-0.5 hover:opacity-75 active:scale-95 transition-all cursor-pointer"
            style={{ color: topBarStyle.textColor }}
          >
            <ChevronLeft className="w-5 h-5 stroke-[2]" />
            <span className="text-[13px] font-medium">通讯录</span>
          </button>

          <span className="font-semibold text-[15px] truncate" style={{ color: topBarStyle.textColor }}>
            角色主页
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onEditCharacter(profileChar)}
              className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-all"
              style={topBarStyle.pillButtonStyle}
              title="编辑人设与音色"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteChar(profileChar)}
              className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-all"
              style={{ ...topBarStyle.pillButtonStyle, color: '#e11d48' }}
              title="删除角色"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* 主页内容流 */}
        <div className="flex-1 overflow-y-auto p-3.5 pb-20 space-y-3">
          {/* 顶部个人名片卡片 */}
          <div
            data-ui-component="contactsFriendCard"
            className="relative overflow-hidden"
            style={friendCardStyle.boxStyle}
          >
            <div
              className="absolute -top-12 -right-12 w-36 h-36 rounded-full opacity-20 blur-2xl pointer-events-none"
              style={{ backgroundColor: charAccent }}
            />

            <div className="flex items-center gap-3.5 relative z-10">
              <div
                className="w-20 h-20 rounded-3xl flex items-center justify-center font-bold text-2xl text-white shadow-md border-2 border-white/80 overflow-hidden shrink-0"
                style={{ backgroundColor: charAccent }}
              >
                {profileChar.avatarUrl ? (
                  <img src={profileChar.avatarUrl} alt={profileChar.name} className="w-full h-full object-cover" />
                ) : (
                  profileChar.avatarText || profileChar.name?.[0] || 'TA'
                )}
              </div>

              <div className="flex-1 min-w-0">
                <h2 className="text-lg font-bold truncate" style={{ color: theme.titleColor }}>
                  {profileChar.name || '未命名角色'}
                </h2>
                <div className="text-xs mt-1 opacity-80 truncate" style={{ color: theme.subtitleColor }}>
                  {genderText} · {profileChar.statusText || '在线'} · {langText}
                </div>
                <div className="text-xs mt-1.5 truncate opacity-85" style={{ color: theme.subtitleColor }}>
                  称呼我「{profileChar.userNickname || '你'}」 · {charMemoryCount} 条专属记忆
                </div>
              </div>
            </div>

            {/* 核心沟通按钮：聊天 / 语音 / 视频 */}
            <div className="grid grid-cols-3 gap-2 mt-4 pt-3.5 border-t border-white/35 relative z-10">
              <button
                type="button"
                onClick={() => onStartChat(profileChar.id)}
                className="min-h-[44px] rounded-2xl text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition-all cursor-pointer"
                style={{ backgroundColor: theme.userBubbleColor || '#5B8DEF' }}
              >
                <MessageCircle className="w-4 h-4" />
                <span>发消息</span>
              </button>
              <button
                type="button"
                onClick={() => onStartCall('voice', profileChar)}
                className="min-h-[44px] rounded-2xl text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer"
                style={friendCardStyle.pillButtonStyle}
              >
                <Phone className="w-4 h-4 text-emerald-500" />
                <span>语音通话</span>
              </button>
              <button
                type="button"
                onClick={() => onStartCall('video', profileChar)}
                className="min-h-[44px] rounded-2xl text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer"
                style={friendCardStyle.pillButtonStyle}
              >
                <Video className="w-4 h-4 text-sky-500" />
                <span>视频通话</span>
              </button>
            </div>
          </div>

          {/* 详细档案区块 */}
          <div
            data-ui-component="contactsFriendCard"
            className="space-y-3.5"
            style={friendCardStyle.boxStyle}
          >
            <div>
              <div className="text-[11px] font-semibold mb-1 flex items-center gap-1 opacity-80" style={{ color: theme.subtitleColor }}>
                <User className="w-3.5 h-3.5 text-sky-500" />
                <span>外貌与穿搭特征</span>
              </div>
              <p className="text-xs leading-relaxed" style={{ color: theme.titleColor }}>
                {profileChar.appearance?.trim() || '暂未填写外貌描述'}
              </p>
            </div>

            <div className="pt-2.5 border-t border-white/30">
              <div className="text-[11px] font-semibold mb-1 opacity-80" style={{ color: theme.subtitleColor }}>人物人设</div>
              <p className="text-xs leading-relaxed" style={{ color: theme.titleColor }}>
                {profileChar.personality || profileChar.description || '暂未填写完整人设'}
              </p>
              {profileChar.catchphrase && (
                <p className="text-[11px] mt-1.5 opacity-85" style={{ color: theme.subtitleColor }}>
                  口头禅：{profileChar.catchphrase}
                </p>
              )}
            </div>

            <div className="pt-2.5 border-t border-white/30">
              <div className="text-[11px] font-semibold mb-1 flex items-center gap-1 opacity-80" style={{ color: theme.subtitleColor }}>
                <Volume2 className="w-3.5 h-3.5 text-emerald-500" />
                <span>专属语音与音色设定</span>
              </div>
              <div className="text-xs" style={{ color: theme.titleColor }}>
                {ttsText} · {langText}
              </div>
              <div className="text-[11px] font-mono mt-0.5 truncate opacity-80" style={{ color: theme.subtitleColor }}>
                音色 ID：{voiceIdDisplay}
              </div>
            </div>

            {(profileChar.additionalNotes || profileChar.taboos) && (
              <div className="pt-2.5 border-t border-white/30 space-y-1.5">
                {profileChar.additionalNotes && (
                  <div>
                    <div className="text-[11px] font-semibold mb-0.5 opacity-80" style={{ color: theme.subtitleColor }}>关系与背景</div>
                    <p className="text-xs leading-relaxed" style={{ color: theme.titleColor }}>{profileChar.additionalNotes}</p>
                  </div>
                )}
                {profileChar.taboos && (
                  <div>
                    <div className="text-[11px] font-semibold text-rose-500 mb-0.5">禁忌事项</div>
                    <p className="text-xs leading-relaxed" style={{ color: theme.subtitleColor }}>{profileChar.taboos}</p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 快捷编辑按钮 */}
          <button
            type="button"
            onClick={() => onEditCharacter(profileChar)}
            className="w-full min-h-[44px] rounded-2xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-all"
            style={friendCardStyle.pillButtonStyle}
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>编辑 TA 的资料、人设与专属音色</span>
          </button>
        </div>

        {/* 删除弹窗复用 */}
        {confirmDeleteChar && (
          <div
            className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setConfirmDeleteChar(null)}
          >
            <div
              className="w-full max-w-xs rounded-3xl p-5 shadow-2xl border space-y-4 bg-white/95 backdrop-blur-xl border-white"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex items-center gap-2 text-rose-600 font-bold text-sm">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <span>删除角色「{confirmDeleteChar.name || '未命名'}」？</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                删除后，该人物的设定卡、专属聊天记录和专属记忆都会移除，无法撤销。
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteChar(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs text-slate-600 bg-white cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteCharacter(confirmDeleteChar.id);
                    setConfirmDeleteChar(null);
                    setSelectedProfileId(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                >
                  确认删除
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==================== 通讯录主列表视图 ====================
  return (
    <div className="flex flex-col h-full bg-transparent select-none overflow-hidden relative">
      {/* 顶部标签栏（独立组件：contactsTopBar） */}
      <div
        data-ui-component="contactsTopBar"
        className="min-h-[48px] flex items-center justify-between sticky top-0 z-10 shrink-0"
        style={topBarStyle.boxStyle}
      >
        <div className="flex items-center gap-2">
          <span className="font-semibold text-[16px]" style={{ color: topBarStyle.textColor }}>
            通讯录
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-0.5 p-0.5 rounded-full text-[11px]" style={topBarStyle.pillButtonStyle}>
            <button
              type="button"
              onClick={() => setActiveTab('contacts')}
              className="px-2.5 py-1 rounded-full font-medium transition-colors cursor-pointer"
              style={
                activeTab === 'contacts'
                  ? { backgroundColor: accentColor, color: accentTextColor }
                  : { color: topBarStyle.textColor }
              }
            >
              好友 ({charList.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('calls')}
              className="px-2.5 py-1 rounded-full font-medium transition-colors cursor-pointer"
              style={
                activeTab === 'calls'
                  ? { backgroundColor: accentColor, color: accentTextColor }
                  : { color: topBarStyle.textColor }
              }
            >
              通话 ({callRecords.length})
            </button>
          </div>

          <button
            type="button"
            onClick={onAddNewCharacter}
            className="w-8 h-8 rounded-full flex items-center justify-center active:scale-95 transition-all cursor-pointer"
            style={topBarStyle.pillButtonStyle}
            title="新建人物角色卡"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-20 pt-1 space-y-3">
        {activeTab === 'contacts' ? (
          <>
            {/* 搜索框（独立组件：contactsSearchBox） */}
            <div
              data-ui-component="contactsSearchBox"
              className="min-h-[32px] flex items-center gap-2 text-xs"
              style={searchBoxStyle.boxStyle}
            >
              <Search className="w-3.5 h-3.5 opacity-55 shrink-0" style={{ color: searchBoxStyle.textColor }} />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="搜索联系人"
                className="weimian-input w-full bg-transparent text-xs outline-none"
                style={{ color: searchBoxStyle.textColor }}
              />
            </div>

            {/* 群聊条目框（独立组件：contactsGroupCard） */}
            {(onCreateGroup || groups.length > 0) && !searchQuery.trim() && (
              <div
                data-ui-component="contactsGroupCard"
                className="overflow-hidden"
                style={groupCardStyle.boxStyle}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: groupCardStyle.textColor }}>
                    <Users className="w-4 h-4" style={{ color: accentColor }} />
                    <span>群聊 ({groups.length})</span>
                  </div>
                  {onCreateGroup && (
                    <button
                      type="button"
                      onClick={onCreateGroup}
                      className="min-h-[32px] px-2.5 py-1 rounded-full text-[11px] font-medium flex items-center gap-1 cursor-pointer active:scale-95 transition-all"
                      style={groupCardStyle.pillButtonStyle}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>发起群聊</span>
                    </button>
                  )}
                </div>

                {groups.length > 0 && (
                  <div className="mt-2.5 pt-2 border-t border-black/[0.04] divide-y divide-black/[0.04]">
                    {groups.map(g => {
                      const members = g.memberIds
                        .map(id => charList.find(c => c.id === id))
                        .filter((c): c is CharacterCard => Boolean(c));
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => onSelectGroup?.(g.id)}
                          className="w-full min-h-[50px] py-2 flex items-center gap-3 hover:bg-white/20 transition-colors text-left cursor-pointer"
                        >
                          <div
                            className="w-10 h-10 rounded-xl border p-0.5 grid grid-cols-2 gap-0.5 shrink-0 overflow-hidden"
                            style={{
                              backgroundColor: groupCardStyle.boxStyle.backgroundColor,
                              borderColor: groupCardStyle.config.borderColor || 'rgba(255,255,255,0.5)',
                            }}
                          >
                            {members.slice(0, 4).map(m => (
                              <div
                                key={m.id}
                                className="rounded-[4px] flex items-center justify-center text-[8px] font-bold text-white overflow-hidden"
                                style={{ backgroundColor: m.avatarColor || '#5B8DEF' }}
                              >
                                {m.avatarUrl ? (
                                  <img src={m.avatarUrl} alt={m.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                                ) : (
                                  m.avatarText?.[0] || m.name?.[0] || 'TA'
                                )}
                              </div>
                            ))}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="text-[13px] font-semibold truncate" style={{ color: groupCardStyle.textColor }}>
                              {g.name}
                            </div>
                            <div className="text-[11px] truncate opacity-75" style={{ color: groupSubTextColor }}>
                              {members.length + 1}人 · {members.map(m => m.name).join('、') || '暂无成员'}
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {filteredChars.length === 0 ? (
              <div
                data-ui-component="contactsFriendCard"
                className="text-center py-12 px-4 space-y-3"
                style={{
                  ...friendCardStyle.boxStyle,
                  borderStyle: friendCardStyle.config.borderOpacity > 0.005 ? 'dashed' : 'none',
                }}
              >
                <p className="text-xs" style={{ color: friendSubTextColor }}>
                  {searchQuery ? '没有找到匹配的角色' : '暂无联系人'}
                </p>
                {!searchQuery && (
                  <button
                    type="button"
                    onClick={onAddNewCharacter}
                    className="px-4 py-2 rounded-full text-xs font-medium shadow-sm cursor-pointer"
                    style={{ backgroundColor: accentColor, color: accentTextColor }}
                  >
                    + 新建角色卡
                  </button>
                )}
              </div>
            ) : (
              <div
                data-ui-component="contactsFriendCard"
                className="overflow-hidden divide-y divide-black/[0.04]"
                style={friendCardStyle.boxStyle}
              >
                {filteredChars.map(c => {
                  const genderStr = c.gender === 'female' ? '女' : c.gender === 'male' ? '男' : '';
                  const langStr = LANG_LABEL_MAP[c.voiceLanguage || 'zh-CN'];

                  return (
                    <div
                      key={c.id}
                      onClick={() => setSelectedProfileId(c.id)}
                      className="py-2.5 flex items-center justify-between gap-2.5 hover:bg-white/25 transition-colors cursor-pointer group first:pt-0 last:pb-0"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div
                          className="w-11 h-11 rounded-2xl flex items-center justify-center font-bold text-white text-sm shrink-0 overflow-hidden shadow-2xs border border-white/75"
                          style={{ backgroundColor: c.avatarColor || '#5B8DEF' }}
                        >
                          {c.avatarUrl ? (
                            <img src={c.avatarUrl} alt={c.name} className="w-full h-full object-cover" />
                          ) : (
                            c.avatarText || c.name?.[0] || 'TA'
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-semibold text-[13px] truncate" style={{ color: friendCardStyle.textColor }}>
                              {c.name || '未命名角色'}
                            </span>
                            {genderStr && (
                              <span className="text-[10px] opacity-65 shrink-0" style={{ color: friendSubTextColor }}>
                                · {genderStr}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] mt-0.5 truncate opacity-75" style={{ color: friendSubTextColor }}>
                            {c.statusText || '在线'} · {langStr}
                          </div>
                        </div>
                      </div>

                      {/* 极简圆润操作按钮：聊天 / 语音 / 视频（归属 contactsFriendCard） */}
                      <div
                        onClick={e => e.stopPropagation()}
                        className="flex items-center gap-1.5 shrink-0"
                      >
                        <button
                          type="button"
                          onClick={() => onStartChat(c.id)}
                          className="w-9 h-9 rounded-full flex items-center justify-center text-sky-500 active:scale-95 transition-all cursor-pointer"
                          style={friendCardStyle.pillButtonStyle}
                          title="发消息"
                        >
                          <MessageCircle className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartCall('voice', c)}
                          className="w-9 h-9 rounded-full flex items-center justify-center text-emerald-500 active:scale-95 transition-all cursor-pointer"
                          style={friendCardStyle.pillButtonStyle}
                          title="语音通话"
                        >
                          <Phone className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartCall('video', c)}
                          className="w-9 h-9 rounded-full flex items-center justify-center text-indigo-500 active:scale-95 transition-all cursor-pointer"
                          style={friendCardStyle.pillButtonStyle}
                          title="视频通话"
                        >
                          <Video className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <div className="space-y-2.5">
            {callRecords.length > 0 && (onClearCallRecords || onDeleteCallRecord) && (
              <div className="flex items-center justify-between px-1">
                <span className="text-[11px]" style={{ color: theme.subtitleColor }}>
                  共 {callRecords.length} 条通话记录
                </span>
                {onClearCallRecords && (
                  confirmClearCalls ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmClearCalls(false)}
                        className="px-2.5 py-1 rounded-full text-[11px] border border-white/50 text-slate-600 bg-white/50 cursor-pointer"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onClearCallRecords();
                          setConfirmClearCalls(false);
                        }}
                        className="px-2.5 py-1 rounded-full text-[11px] bg-rose-600 text-white font-medium cursor-pointer"
                      >
                        确认清空
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearCalls(true)}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] text-rose-600 hover:bg-rose-500/10 border border-rose-500/20 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>清空通话记录</span>
                    </button>
                  )
                )}
              </div>
            )}

            {callRecords.length === 0 ? (
              <div
                data-ui-component="contactsFriendCard"
                className="text-center py-12 text-xs"
                style={{
                  ...friendCardStyle.boxStyle,
                  borderStyle: friendCardStyle.config.borderOpacity > 0.005 ? 'dashed' : 'none',
                  color: theme.subtitleColor,
                }}
              >
                暂无通话记录
              </div>
            ) : (
              callRecords.map(call => {
                const isIncoming = call.direction === 'incoming';
                const m = String(Math.floor(call.durationSeconds / 60)).padStart(2, '0');
                const s = String(call.durationSeconds % 60).padStart(2, '0');
                const callTarget = charList.find(ch => ch.id === call.characterId) || character;

                return (
                  <div
                    key={call.id}
                    data-ui-component="contactsFriendCard"
                    onClick={() => callTarget && setSelectedProfileId(callTarget.id)}
                    className="flex items-center justify-between gap-2 cursor-pointer hover:bg-white/25 transition-colors"
                    style={friendCardStyle.boxStyle}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          isIncoming ? 'bg-emerald-500/15 text-emerald-600' : 'bg-sky-500/15 text-sky-600'
                        }`}
                      >
                        {isIncoming ? <PhoneIncoming className="w-4 h-4" /> : <PhoneOutgoing className="w-4 h-4" />}
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-xs truncate" style={{ color: theme.titleColor }}>
                          {callTarget?.name || 'TA'} · {call.type === 'video' ? '视频通话' : '语音通话'}
                        </div>
                        <div className="text-[10px] flex items-center gap-1 mt-0.5 truncate" style={{ color: theme.subtitleColor }}>
                          <Clock className="w-3 h-3 shrink-0" />
                          <span className="truncate">{new Date(call.timestamp).toLocaleString()}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <div className="text-xs font-mono font-bold" style={{ color: theme.titleColor }}>
                          {call.status === 'completed' ? `${m}:${s}` : '未接通'}
                        </div>
                        <div className="text-[10px]" style={{ color: theme.subtitleColor }}>
                          {call.status === 'completed' ? '通话完成' : '已取消'}
                        </div>
                      </div>

                      {onDeleteCallRecord && (
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            onDeleteCallRecord(call.id);
                          }}
                          className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                          title="删除此条通话记录"
                          aria-label="删除通话记录"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* 删除人物确认弹窗 */}
      {confirmDeleteChar && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setConfirmDeleteChar(null)}
        >
          <div
            className="w-full max-w-xs rounded-3xl p-5 shadow-2xl border space-y-4 bg-white/95 backdrop-blur-xl border-white"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 text-rose-600 font-bold text-sm">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>删除角色「{confirmDeleteChar.name || '未命名'}」？</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              删除后，该人物的设定卡、专属聊天记录和专属记忆都会从角色库移除，无法撤销。
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteChar(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs text-slate-600 bg-white cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteCharacter(confirmDeleteChar.id);
                  setConfirmDeleteChar(null);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                确认删除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
