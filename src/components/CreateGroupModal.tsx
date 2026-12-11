import React from 'react';
import { CharacterCard, GroupChat, ThemeColors } from '../types';
import { X, Check, Users, AlertCircle } from 'lucide-react';

interface Props {
  characters: CharacterCard[];
  editingGroup?: GroupChat | null;
  theme: ThemeColors;
  onSave: (name: string, memberIds: string[]) => void;
  onClose: () => void;
}

const LANG_SHORT: Record<string, string> = {
  auto: '默认',
  'zh-CN': '普通话',
  'zh-HK': '粤语',
  'zh-TW': '台语',
  'en-US': 'English',
  'ja-JP': '日语',
  'ko-KR': '韩语',
};

export const CreateGroupModal: React.FC<Props> = ({
  characters,
  editingGroup,
  theme,
  onSave,
  onClose,
}) => {
  const [groupName, setGroupName] = React.useState(editingGroup?.name || '');
  const [selectedIds, setSelectedIds] = React.useState<string[]>(() => {
    if (editingGroup?.memberIds?.length) {
      return editingGroup.memberIds.filter(id => characters.some(c => c.id === id));
    }
    return characters.length >= 2 ? [characters[0].id, characters[1].id] : characters.map(c => c.id);
  });
  const [errorMsg, setErrorMsg] = React.useState('');

  const minRequired = editingGroup ? 1 : 2;

  const toggleMember = (id: string) => {
    setErrorMsg('');
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const buildDefaultName = (ids: string[]) => {
    const names = ids
      .map(id => characters.find(c => c.id === id)?.name)
      .filter(Boolean) as string[];
    if (names.length === 0) return '新群聊';
    const joined = names.slice(0, 3).join('、');
    return names.length > 3 ? `${joined} 等(${names.length + 1})` : `${joined}的小群`;
  };

  const handleConfirm = () => {
    if (selectedIds.length < minRequired) {
      setErrorMsg(editingGroup ? '群聊至少需要保留 1 位角色成员' : '至少选择 2 位角色才能发起群聊');
      return;
    }
    const finalName = groupName.trim() || buildDefaultName(selectedIds);
    onSave(finalName, selectedIds);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-end md:items-center justify-center p-3 select-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
        style={{
          backgroundColor: 'rgba(255, 255, 255, 0.92)',
          backdropFilter: 'blur(24px)',
          WebkitBackdropFilter: 'blur(24px)',
          borderColor: 'rgba(255, 255, 255, 0.9)',
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* 顶栏 */}
        <div className="px-4 h-14 border-b border-slate-200/70 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Users className="w-4 h-4 text-sky-600 shrink-0" />
            <h3 className="font-bold text-sm text-slate-800 truncate">
              {editingGroup ? '管理群聊与成员' : '发起微信群聊'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 -mr-2 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-black/5 cursor-pointer"
            title="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 内容 */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-600 block">
              群聊名称（留空将自动按成员名生成）
            </label>
            <input
              type="text"
              maxLength={24}
              value={groupName}
              onChange={e => setGroupName(e.target.value)}
              placeholder={buildDefaultName(selectedIds)}
              className="w-full min-h-[44px] px-3.5 rounded-2xl border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:border-sky-500"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-600">
                选择进群角色（已选 {selectedIds.length} 人）
              </span>
              <span className="text-[11px] text-slate-400">
                {editingGroup ? '可随时增减成员' : '需至少选 2 位角色'}
              </span>
            </div>

            {characters.length === 0 ? (
              <div className="p-6 text-center rounded-2xl border border-dashed border-slate-200 text-xs text-slate-500">
                角色库里还没有角色卡，请先新建至少 2 位角色再来拉群。
              </div>
            ) : (
              <div className="space-y-1.5">
                {characters.map(c => {
                  const checked = selectedIds.includes(c.id);
                  const langStr = LANG_SHORT[c.voiceLanguage || 'zh-CN'] || '默认';
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleMember(c.id)}
                      className={`w-full min-h-[54px] px-3 py-2 rounded-2xl border flex items-center gap-3 text-left transition-all cursor-pointer ${
                        checked
                          ? 'bg-sky-50/90 border-sky-300 shadow-2xs'
                          : 'bg-white/75 border-slate-200/80 hover:bg-white'
                      }`}
                    >
                      <div
                        className="w-10 h-10 rounded-xl flex items-center justify-center font-bold text-white text-sm shrink-0 overflow-hidden border border-white"
                        style={{ backgroundColor: c.avatarColor || '#5B8DEF' }}
                      >
                        {c.avatarUrl ? (
                          <img src={c.avatarUrl} alt={c.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                        ) : (
                          c.avatarText || c.name?.[0] || 'TA'
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold text-slate-800 truncate">
                          {c.name || '未命名角色'}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {langStr} · {c.personality || '点击加入群聊'}
                        </div>
                      </div>

                      <div
                        className={`w-6 h-6 rounded-full flex items-center justify-center border shrink-0 transition-colors ${
                          checked
                            ? 'bg-sky-600 border-sky-600 text-white'
                            : 'bg-white border-slate-300 text-transparent'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="flex items-center gap-1.5 text-xs text-rose-600 bg-rose-50 px-3 py-2 rounded-xl border border-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* 底部按钮 */}
        <div className="p-4 border-t border-slate-200/70 bg-white/65 flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 rounded-2xl border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={characters.length === 0}
            className="flex-1 min-h-[44px] px-5 rounded-2xl text-white text-xs font-semibold shadow-sm active:scale-[0.98] transition-all cursor-pointer disabled:opacity-45 whitespace-nowrap"
            style={{ backgroundColor: theme.userBubbleColor || '#6384f7' }}
          >
            {editingGroup
              ? `保存群设置（${selectedIds.length + 1} 人）`
              : `确定建群（${selectedIds.length + 1} 人）`}
          </button>
        </div>
      </div>
    </div>
  );
};
