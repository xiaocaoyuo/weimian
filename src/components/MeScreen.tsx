import React from 'react';
import { ApiConfig, AppState, UserProfile } from '../types';
import { ChevronRight, CreditCard, Star, BookOpen, Bookmark, Cpu, Database, Palette, Activity, X, Save, Upload, Sliders, Terminal, Bot, BellRing, Layers } from 'lucide-react';
import { compressImageFile, dedupeWorldBookEntries } from '../utils/storage';
import { getLogs, subscribeLogs } from '../utils/logger';
import { resolveComponentStyle } from '../utils/themeStyle';
import { useBackHandler } from '../utils/backNav';
import { ExpandableTextarea } from './ExpandableTextarea';

interface Props {
  state: AppState;
  onUpdateUserProfile: (profile: UserProfile) => void;
  onUpdateApiConfig: (partial: Partial<ApiConfig>) => void;
  onOpenSettingsTab: (tab: 'character' | 'memory' | 'worldbook' | 'api' | 'sampling' | 'prompt_organizer' | 'backup' | 'theme' | 'boot_splash' | 'wallet' | 'favorites' | 'workbench' | 'console') => void;
}

export const MeScreen: React.FC<Props> = ({ state, onUpdateUserProfile, onUpdateApiConfig, onOpenSettingsTab }) => {
  const userProfile = state.userProfile;
  const { walletBalance, memories, worldBook, favorites, theme } = state;

  const [editUserOpen, setEditUserOpen] = React.useState(false);
  const [draftUser, setDraftUser] = React.useState<UserProfile>({ ...userProfile });
  useBackHandler(editUserOpen, () => setEditUserOpen(false), 100);
  const [logStats, setLogStats] = React.useState(() => {
    const all = getLogs();
    return { total: all.length, errors: all.filter(l => l.level === 'error').length };
  });
  const [notifPerm, setNotifPerm] = React.useState<NotificationPermission | 'unsupported'>(() =>
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
  );

  React.useEffect(() => {
    setDraftUser({ ...userProfile });
  }, [userProfile]);

  React.useEffect(() => {
    const sync = () => {
      const all = getLogs();
      setLogStats({ total: all.length, errors: all.filter(l => l.level === 'error').length });
    };
    sync();
    return subscribeLogs(sync);
  }, []);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 512, 0.84);
      setDraftUser(prev => ({ ...prev, avatarUrl: compressed }));
    } catch {
      // ignore
    }
    e.target.value = '';
  };

  const handleSaveUser = () => {
    onUpdateUserProfile({
      ...draftUser,
      name: draftUser.name.trim() || '我',
      avatarText: draftUser.avatarText.trim() || draftUser.name.trim()[0] || '我',
    });
    setEditUserOpen(false);
  };

  const profileHeaderStyle = resolveComponentStyle(theme, 'meProfileHeader');
  const walletItemStyle = resolveComponentStyle(theme, 'meWalletItem');
  const favoritesItemStyle = resolveComponentStyle(theme, 'meFavoritesItem');
  const themeItemStyle = resolveComponentStyle(theme, 'meThemeItem');
  const bootSplashItemStyle = resolveComponentStyle(theme, 'meBootSplashItem');
  const memoryItemStyle = resolveComponentStyle(theme, 'meMemoryItem');
  const worldBookItemStyle = resolveComponentStyle(theme, 'meWorldBookItem');
  const apiVoiceItemStyle = resolveComponentStyle(theme, 'meApiVoiceItem');
  const logsItemStyle = resolveComponentStyle(theme, 'meLogsItem');
  const otherItemStyle = resolveComponentStyle(theme, 'meOtherItem');

  return (
    <div className="flex flex-col h-full bg-transparent select-none overflow-y-auto relative">
      {/* 居中极简个人名片头（独立组件：meProfileHeader） */}
      <div
        data-ui-component="meProfileHeader"
        onClick={() => setEditUserOpen(true)}
        className="mx-4 mt-3 mb-2 flex flex-col items-center text-center cursor-pointer group transition-opacity hover:opacity-90"
        style={profileHeaderStyle.boxStyle}
        title="点击编辑我的个人资料"
      >
        <div
          className="w-[72px] h-[72px] rounded-2xl flex items-center justify-center font-bold text-white text-2xl shadow-md overflow-hidden border-2 border-white/80 transition-transform group-hover:scale-[1.03]"
          style={{ backgroundColor: userProfile.avatarColor || '#60a5fa' }}
        >
          {userProfile.avatarUrl ? (
            <img src={userProfile.avatarUrl} alt={userProfile.name} className="w-full h-full object-cover" />
          ) : (
            userProfile.avatarText || userProfile.name?.[0] || '我'
          )}
        </div>

        <div className="mt-3 font-bold text-[17px] tracking-tight" style={{ color: profileHeaderStyle.textColor }}>
          {userProfile.name || '我'}
        </div>
        <div className="mt-0.5 text-xs font-mono opacity-75" style={{ color: theme.subtitleColor }}>
          未眠号: {userProfile.wechatId || 'wx_dream_user'}
        </div>
        {userProfile.statusText && (
          <div className="mt-1.5 text-[11px] opacity-70" style={{ color: theme.subtitleColor }}>
            {userProfile.statusText}
          </div>
        )}
      </div>

      <div className="px-4 pb-20 space-y-3">
        {/* 钱包条目框（独立组件：meWalletItem） */}
        <button
          type="button"
          data-ui-component="meWalletItem"
          onClick={() => onOpenSettingsTab('wallet')}
          className="w-full min-h-[50px] flex items-center justify-between hover:bg-white/25 transition-colors text-left cursor-pointer"
          style={walletItemStyle.boxStyle}
        >
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 rounded-xl bg-emerald-500/12 text-emerald-600 flex items-center justify-center">
              <CreditCard className="w-4 h-4" />
            </div>
            <span className="text-[13px] font-medium" style={{ color: walletItemStyle.textColor }}>
              服务与钱包
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-mono" style={{ color: theme.subtitleColor }}>
            <span className="font-semibold text-emerald-600 tabular-nums">¥ {walletBalance.toFixed(2)}</span>
            <ChevronRight className="w-4 h-4 opacity-50" />
          </div>
        </button>

        {/* 收藏、外观、开机动画、库 —— 各自独立成框，绝不串台 */}
        <div className="space-y-2">
          <button
            type="button"
            data-ui-component="meFavoritesItem"
            onClick={() => onOpenSettingsTab('favorites')}
            className="w-full min-h-[50px] flex items-center justify-between hover:bg-white/25 transition-colors text-left cursor-pointer"
            style={favoritesItemStyle.boxStyle}
          >
            <div className="flex items-center gap-3">
              <div className="w-7 h-7 rounded-xl bg-amber-500/12 text-amber-600 flex items-center justify-center">
                <Star className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-medium" style={{ color: favoritesItemStyle.textColor }}>
                我的未眠收藏
              </span>
            </div>
            <div className="flex items-center gap-1 text-xs" style={{ color: theme.subtitleColor }}>
              <span className="opacity-75">{favorites.length}</span>
              <ChevronRight className="w-4 h-4 opacity-50" />
            </div>
          </button>

          <button
            type="button"
            data-ui-component="meThemeItem"
            onClick={() => onOpenSettingsTab('theme')}
            className="w-full min-h-[50px] flex items-center justify-between hover:bg-white/25 transition-colors text-left cursor-pointer"
            style={themeItemStyle.boxStyle}
          >
            <div className="flex items-center gap-3">
              <div className="w-7 h-7 rounded-xl bg-pink-500/12 text-pink-600 flex items-center justify-center">
                <Palette className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-medium" style={{ color: themeItemStyle.textColor }}>
                外观与纯透明美化
              </span>
            </div>
            <ChevronRight className="w-4 h-4 opacity-50" style={{ color: theme.subtitleColor }} />
          </button>

          <button
            type="button"
            data-ui-component="meBootSplashItem"
            onClick={() => onOpenSettingsTab('boot_splash')}
            className="w-full min-h-[50px] flex items-center justify-between hover:bg-white/25 transition-colors text-left cursor-pointer"
            style={bootSplashItemStyle.boxStyle}
          >
            <div className="flex items-center gap-3">
              <div className="w-7 h-7 rounded-xl bg-indigo-500/12 text-indigo-600 flex items-center justify-center">
                <Activity className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-medium" style={{ color: bootSplashItemStyle.textColor }}>
                开机动画设置
              </span>
            </div>
            <div className="flex items-center gap-1 text-xs" style={{ color: theme.subtitleColor }}>
              <span className="opacity-75">
                {state.bootSplash?.enabled === false ? '已关闭' : '已开启'}
              </span>
              <ChevronRight className="w-4 h-4 opacity-50" />
            </div>
          </button>
        </div>

        {/* 记忆、世界书、接口与语音、后台日志、采样/备份 —— 各自独立成框 */}
        <div className="space-y-2">
          <button
            type="button"
            data-ui-component="meMemoryItem"
            onClick={() => onOpenSettingsTab('memory')}
            className="w-full min-h-[50px] flex items-center justify-between hover:bg-white/25 transition-colors text-left cursor-pointer"
            style={memoryItemStyle.boxStyle}
          >
            <div className="flex items-center gap-3">
              <div className="w-7 h-7 rounded-xl bg-indigo-500/12 text-indigo-600 flex items-center justify-center">
                <Bookmark className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-medium" style={{ color: memoryItemStyle.textColor }}>
                长期记忆系统
              </span>
            </div>
            <div className="flex items-center gap-1 text-xs" style={{ color: theme.subtitleColor }}>
              <span className="opacity-75">{memories.length} 条</span>
              <ChevronRight className="w-4 h-4 opacity-50" />
            </div>
          </button>

          <button
            type="button"
            data-ui-component="meWorldBookItem"
            onClick={() => onOpenSettingsTab('worldbook')}
            className="w-full min-h-[50px] flex items-center justify-between hover:bg-white/25 transition-colors text-left cursor-pointer"
            style={worldBookItemStyle.boxStyle}
          >
            <div className="flex items-center gap-3">
              <div className="w-7 h-7 rounded-xl bg-amber-500/12 text-amber-600 flex items-center justify-center">
                <BookOpen className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-medium" style={{ color: worldBookItemStyle.textColor }}>
                世界书
              </span>
            </div>
            <div className="flex items-center gap-1 text-xs" style={{ color: theme.subtitleColor }}>
              <span className="opacity-75">{dedupeWorldBookEntries(worldBook).length} 条</span>
              <ChevronRight className="w-4 h-4 opacity-50" />
            </div>
          </button>

          <button
            type="button"
            data-ui-component="meApiVoiceItem"
            onClick={() => onOpenSettingsTab('api')}
            className="w-full min-h-[50px] flex items-center justify-between hover:bg-white/25 transition-colors text-left cursor-pointer"
            style={apiVoiceItemStyle.boxStyle}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-7 h-7 rounded-xl bg-blue-500/12 text-blue-600 flex items-center justify-center shrink-0">
                <Cpu className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-[13px] font-medium block" style={{ color: apiVoiceItemStyle.textColor }}>
                  接口与语音配置
                </span>
                <span className="text-[10px] opacity-70 truncate block" style={{ color: theme.subtitleColor }}>
                  {state.apiConfig.mode === 'api'
                    ? `联网 · ${state.apiConfig.modelName || '未选模型'}`
                    : '本地模式'}
                </span>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 opacity-50 shrink-0" style={{ color: theme.subtitleColor }} />
          </button>

          <button
            type="button"
            data-ui-component="meLogsItem"
            onClick={() => onOpenSettingsTab('console')}
            className="w-full min-h-[50px] flex items-center justify-between hover:bg-white/25 transition-colors text-left cursor-pointer"
            style={logsItemStyle.boxStyle}
          >
            <div className="flex items-center gap-3">
              <div className="w-7 h-7 rounded-xl bg-slate-800/10 text-slate-700 flex items-center justify-center">
                <Terminal className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-medium" style={{ color: logsItemStyle.textColor }}>
                后台运行日志
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-xs shrink-0" style={{ color: theme.subtitleColor }}>
              {logStats.errors > 0 ? (
                <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-semibold">
                  {logStats.errors} 报错
                </span>
              ) : (
                <span className="opacity-70">{logStats.total} 条</span>
              )}
              <ChevronRight className="w-4 h-4 opacity-50" />
            </div>
          </button>

          <button
            type="button"
            data-ui-component="meOtherItem"
            onClick={() => onOpenSettingsTab('sampling')}
            className="w-full min-h-[50px] flex items-center justify-between hover:bg-white/25 transition-colors text-left cursor-pointer"
            style={otherItemStyle.boxStyle}
          >
            <div className="flex items-center gap-3">
              <div className="w-7 h-7 rounded-xl bg-teal-500/12 text-teal-600 flex items-center justify-center">
                <Sliders className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-medium" style={{ color: otherItemStyle.textColor }}>
                预设和破限
              </span>
            </div>
            <ChevronRight className="w-4 h-4 opacity-50" style={{ color: theme.subtitleColor }} />
          </button>

          <button
            type="button"
            data-ui-component="meOtherItem"
            onClick={() => onOpenSettingsTab('prompt_organizer')}
            className="w-full min-h-[50px] flex items-center justify-between hover:bg-white/25 transition-colors text-left cursor-pointer"
            style={otherItemStyle.boxStyle}
          >
            <div className="flex items-center gap-3">
              <div className="w-7 h-7 rounded-xl bg-indigo-500/12 text-indigo-600 flex items-center justify-center">
                <Layers className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-medium" style={{ color: otherItemStyle.textColor }}>
                Prompt 编排器
              </span>
            </div>
            <ChevronRight className="w-4 h-4 opacity-50" style={{ color: theme.subtitleColor }} />
          </button>

          <button
            type="button"
            data-ui-component="meOtherItem"
            onClick={() => onOpenSettingsTab('backup')}
            className="w-full min-h-[50px] flex items-center justify-between hover:bg-white/25 transition-colors text-left cursor-pointer"
            style={otherItemStyle.boxStyle}
          >
            <div className="flex items-center gap-3">
              <div className="w-7 h-7 rounded-xl bg-purple-500/12 text-purple-600 flex items-center justify-center">
                <Database className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-medium" style={{ color: otherItemStyle.textColor }}>
                备份与导出
              </span>
            </div>
            <ChevronRight className="w-4 h-4 opacity-50" style={{ color: theme.subtitleColor }} />
          </button>
        </div>

        {/* 功能开关：功能测试小助手 & 不定时主动发消息 */}
        <div className="space-y-2">
          <div
            data-ui-component="meOtherItem"
            className="min-h-[50px] flex items-center justify-between gap-3"
            style={otherItemStyle.boxStyle}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-7 h-7 rounded-xl bg-sky-500/12 text-sky-600 flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-medium truncate" style={{ color: otherItemStyle.textColor }}>
                功能测试小助手
              </span>
            </div>
            <button
              type="button"
              onClick={() => onUpdateApiConfig({ enableTestAssistant: !state.apiConfig.enableTestAssistant })}
              className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                state.apiConfig.enableTestAssistant ? 'bg-sky-500' : 'bg-slate-300/80'
              }`}
              aria-label="开关功能测试小助手"
            >
              <div
                className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  state.apiConfig.enableTestAssistant ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div
            data-ui-component="meOtherItem"
            className="space-y-2.5"
            style={otherItemStyle.boxStyle}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-7 h-7 rounded-xl bg-emerald-500/12 text-emerald-600 flex items-center justify-center shrink-0">
                  <BellRing className="w-4 h-4" />
                </div>
                <span className="text-[13px] font-medium truncate" style={{ color: otherItemStyle.textColor }}>
                  不定时主动发消息
                </span>
              </div>
              <button
                type="button"
                onClick={() => onUpdateApiConfig({ enableProactiveMessage: !state.apiConfig.enableProactiveMessage })}
                className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                  state.apiConfig.enableProactiveMessage ? 'bg-emerald-500' : 'bg-slate-300/80'
                }`}
                aria-label="开关不定时主动发消息"
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    state.apiConfig.enableProactiveMessage ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
            {state.apiConfig.enableProactiveMessage && (
              <div className="space-y-2 pl-10 text-[11px]" style={{ color: theme.subtitleColor }}>
                <div className="flex items-center justify-between gap-2">
                  <span className="whitespace-nowrap shrink-0">时间间隔</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      type="number"
                      min={1}
                      max={1440}
                      step={1}
                      value={state.apiConfig.proactiveIntervalMinutes || 15}
                      onChange={e =>
                        onUpdateApiConfig({
                          proactiveIntervalMinutes: Math.max(1, Math.min(1440, Number(e.target.value) || 1)),
                        })
                      }
                      className="w-18 px-2 py-1 rounded-xl border border-white/75 bg-white/75 text-xs font-mono text-center text-slate-800 outline-none focus:border-emerald-500"
                    />
                    <span className="whitespace-nowrap">分钟</span>
                  </div>
                </div>
                {notifPerm !== 'unsupported' && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="whitespace-nowrap shrink-0">本机通知栏</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
                          void Notification.requestPermission()
                            .then(res => {
                              setNotifPerm(res);
                              if (res === 'granted') {
                                try {
                                  new Notification('未眠通知已开启', { body: '角色主动发消息时会从这里提醒你' });
                                } catch {
                                  // ignore
                                }
                              }
                            })
                            .catch(() => {});
                        }
                      }}
                      className="px-2.5 py-1 rounded-xl border border-white/75 bg-white/75 text-[11px] font-medium text-slate-700 cursor-pointer hover:bg-white"
                    >
                      {notifPerm === 'granted'
                        ? '已授权'
                        : notifPerm === 'denied'
                          ? '已在系统关闭'
                          : '开启系统通知'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* APP 品牌标识落款 */}
        <div className="pt-2 pb-4 flex items-center justify-center gap-2 opacity-75">
          <img
            src={state.bootSplash?.customLogoUrl || '/app-logo.png'}
            alt="未眠"
            className="w-5 h-5 object-contain"
          />
          <span className="text-[11px] tracking-[0.14em]" style={{ color: theme.subtitleColor }}>
            未眠 · Still Awake
          </span>
        </div>
      </div>

      {/* 编辑唯一的全局用户资料弹窗 */}
      {editUserOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setEditUserOpen(false)}
        >
          <div
            className="w-full max-w-sm bg-white/95 backdrop-blur-xl rounded-3xl p-5 shadow-2xl border border-white space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-800">我的个人资料</h3>
              <button
                onClick={() => setEditUserOpen(false)}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-3">
              <div className="relative group shrink-0">
                <div
                  className="w-16 h-16 rounded-2xl flex items-center justify-center font-bold text-white text-xl shadow-md overflow-hidden"
                  style={{ backgroundColor: draftUser.avatarColor || '#60a5fa' }}
                >
                  {draftUser.avatarUrl ? (
                    <img src={draftUser.avatarUrl} alt="My avatar" className="w-full h-full object-cover" />
                  ) : (
                    draftUser.avatarText || draftUser.name?.[0] || '我'
                  )}
                </div>
                <label className="absolute inset-0 bg-black/45 rounded-2xl flex flex-col items-center justify-center text-white text-[10px] opacity-0 group-hover:opacity-100 cursor-pointer transition-opacity">
                  <Upload className="w-3.5 h-3.5 mb-0.5" />
                  换头像
                  <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
                </label>
              </div>

              <div className="flex-1 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] text-slate-500 block mb-0.5">文字头像</label>
                    <input
                      type="text"
                      maxLength={3}
                      value={draftUser.avatarText}
                      onChange={e => setDraftUser(prev => ({ ...prev, avatarText: e.target.value }))}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-800 outline-none focus:border-sky-500"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500 block mb-0.5">底色</label>
                    <input
                      type="color"
                      value={draftUser.avatarColor}
                      onChange={e => setDraftUser(prev => ({ ...prev, avatarColor: e.target.value }))}
                      className="w-full h-8 rounded-lg border border-slate-200 cursor-pointer p-0.5"
                    />
                  </div>
                </div>
                {draftUser.avatarUrl && (
                  <button
                    onClick={() => setDraftUser(prev => ({ ...prev, avatarUrl: '' }))}
                    className="text-[10px] text-rose-500 hover:underline cursor-pointer"
                  >
                    移除图片头像
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">我的名字 / 昵称</label>
                <input
                  type="text"
                  value={draftUser.name}
                  onChange={e => setDraftUser(prev => ({ ...prev, name: e.target.value }))}
                  placeholder="例如：林夕 / 我"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 outline-none focus:border-sky-500"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">未眠号</label>
                <input
                  type="text"
                  value={draftUser.wechatId}
                  onChange={e => setDraftUser(prev => ({ ...prev, wechatId: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 outline-none focus:border-sky-500"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">个性状态</label>
              <input
                type="text"
                value={draftUser.statusText}
                onChange={e => setDraftUser(prev => ({ ...prev, statusText: e.target.value }))}
                placeholder="例如：在逃星河漫游中"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 outline-none focus:border-sky-500"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">我的个人设定 (User Persona，发给AI)</label>
              <ExpandableTextarea
                modalTitle="我的个人设定 (User Persona)"
                value={draftUser.personaNote || ''}
                onChange={e => setDraftUser(prev => ({ ...prev, personaNote: e.target.value }))}
                rows={3}
                placeholder="可选：简要介绍你的身份、外貌、职业或性格，所有角色都会认识这同一个你..."
                className="w-full p-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 outline-none focus:border-sky-500 leading-relaxed"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                onClick={() => setEditUserOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs text-slate-600 cursor-pointer"
              >
                取消
              </button>
              <button
                onClick={handleSaveUser}
                className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold flex items-center gap-1 shadow-sm cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                保存我的资料
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
