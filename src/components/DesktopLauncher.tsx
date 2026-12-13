import React from 'react';
import { CharacterCard, ThemeColors } from '../types';
import { MessageSquare, Phone, Image as ImageIcon, Settings, Compass, Sun } from 'lucide-react';
import { resolveThemeBars } from '../utils/themeStyle';

interface Props {
  character: CharacterCard;
  unreadCount: number;
  theme: ThemeColors;
  onOpenApp: (app: 'wechat' | 'calls' | 'photos' | 'settings') => void;
}

export const DesktopLauncher: React.FC<Props> = ({
  character,
  unreadCount,
  theme,
  onOpenApp,
}) => {
  const [timeStr, setTimeStr] = React.useState('12:00');
  const [dateStr, setDateStr] = React.useState('11月6日 星期四');

  React.useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const h = String(now.getHours()).padStart(2, '0');
      const m = String(now.getMinutes()).padStart(2, '0');
      setTimeStr(`${h}:${m}`);

      const days = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
      const month = now.getMonth() + 1;
      const date = now.getDate();
      setDateStr(`${month}月${date}日 ${days[now.getDay()]}`);
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  const bars = resolveThemeBars(theme);

  return (
    <div className="flex flex-col h-full justify-between p-6 select-none relative overflow-hidden text-slate-800">
      {/* 顶部时钟与天气小组件 */}
      <div className="pt-10 flex flex-col items-center text-center space-y-1">
        <div className="text-5xl font-extralight tracking-tight drop-shadow-sm font-sans" style={{ color: theme.titleColor }}>
          {timeStr}
        </div>
        <div className="text-xs font-medium flex items-center gap-1.5 drop-shadow-2xs opacity-85" style={{ color: theme.subtitleColor }}>
          <span>{dateStr}</span>
          <span>·</span>
          <span className="flex items-center gap-0.5">
            <Sun className="w-3.5 h-3.5 text-amber-500 inline" /> 22°C 晴
          </span>
        </div>

        {/* 角色便签小卡片 */}
        <div
          className="mt-6 w-full max-w-[280px] p-3.5 rounded-2xl border shadow-sm flex items-center gap-3"
          style={bars.glassCardStyle}
        >
          <div
            className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-white text-xs shrink-0 shadow-xs"
            style={{ backgroundColor: character.avatarColor }}
          >
            {character.avatarUrl ? (
              <img src={character.avatarUrl} alt="Avatar" className="w-full h-full object-cover rounded-full" />
            ) : (
              character.avatarText || character.name?.[0] || 'TA'
            )}
          </div>
          <div className="flex-1 text-left">
            <div className="text-xs font-bold text-slate-800 flex items-center justify-between">
              <span>{character.name || 'TA'} 的便签</span>
              <span className="text-[10px] text-emerald-600 font-normal">在线中</span>
            </div>
            <div className="text-[11px] text-slate-500 truncate mt-0.5">
              {character.greeting ? character.greeting : '（等待你点击微信开启聊天...）'}
            </div>
          </div>
        </div>
      </div>

      {/* 桌面应用图标网格 */}
      <div className="grid grid-cols-4 gap-y-6 gap-x-4 my-auto px-2">
        {/* 微信 */}
        <button
          onClick={() => onOpenApp('wechat')}
          className="flex flex-col items-center gap-1.5 group cursor-pointer active:scale-90 transition-transform"
        >
          <div className="relative">
            <div className="w-14 h-14 rounded-2xl bg-white/30 group-hover:bg-white/45 backdrop-blur-xl shadow-lg flex items-center justify-center text-slate-800 border border-white/60 transition-all">
              <MessageSquare className="w-7 h-7" />
            </div>
            {unreadCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 bg-rose-500 text-white font-bold text-[10px] min-w-5 h-5 rounded-full flex items-center justify-center border-2 border-white shadow-xs">
                {unreadCount}
              </span>
            )}
          </div>
          <span className="text-xs font-medium text-slate-800 drop-shadow-2xs">微信</span>
        </button>

        {/* 电话 */}
        <button
          onClick={() => onOpenApp('calls')}
          className="flex flex-col items-center gap-1.5 group cursor-pointer active:scale-90 transition-transform"
        >
          <div className="w-14 h-14 rounded-2xl bg-white/30 group-hover:bg-white/45 backdrop-blur-xl shadow-lg flex items-center justify-center text-slate-800 border border-white/60 transition-all">
            <Phone className="w-7 h-7" />
          </div>
          <span className="text-xs font-medium text-slate-800 drop-shadow-2xs">电话</span>
        </button>

        {/* 相册 */}
        <button
          onClick={() => onOpenApp('photos')}
          className="flex flex-col items-center gap-1.5 group cursor-pointer active:scale-90 transition-transform"
        >
          <div className="w-14 h-14 rounded-2xl bg-white/30 group-hover:bg-white/45 backdrop-blur-xl shadow-lg flex items-center justify-center text-slate-800 border border-white/60 transition-all">
            <ImageIcon className="w-7 h-7" />
          </div>
          <span className="text-xs font-medium text-slate-800 drop-shadow-2xs">相册</span>
        </button>

        {/* 设置 */}
        <button
          onClick={() => onOpenApp('settings')}
          className="flex flex-col items-center gap-1.5 group cursor-pointer active:scale-90 transition-transform"
        >
          <div className="w-14 h-14 rounded-2xl bg-white/30 group-hover:bg-white/45 backdrop-blur-xl shadow-lg flex items-center justify-center text-slate-800 border border-white/60 transition-all">
            <Settings className="w-7 h-7" />
          </div>
          <span className="text-xs font-medium text-slate-800 drop-shadow-2xs">设置</span>
        </button>
      </div>

      {/* 底部 Dock 栏 */}
      <div
        className="p-3 rounded-[28px] border shadow-lg flex items-center justify-around mb-2 transition-all"
        style={bars.actionBarStyle}
      >
        <button
          onClick={() => onOpenApp('calls')}
          className="w-12 h-12 rounded-xl bg-white/35 hover:bg-white/55 backdrop-blur-md border border-white/60 flex items-center justify-center text-slate-800 shadow-xs active:scale-90 transition-all cursor-pointer"
        >
          <Phone className="w-5 h-5" />
        </button>

        <button
          onClick={() => onOpenApp('wechat')}
          className="w-12 h-12 rounded-xl bg-white/35 hover:bg-white/55 backdrop-blur-md border border-white/60 flex items-center justify-center text-slate-800 shadow-xs active:scale-90 transition-all relative cursor-pointer"
        >
          <MessageSquare className="w-5 h-5" />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 w-3 h-3 bg-rose-500 rounded-full border border-white" />
          )}
        </button>

        <button
          onClick={() => onOpenApp('photos')}
          className="w-12 h-12 rounded-xl bg-gradient-to-tr from-sky-400 to-blue-600 flex items-center justify-center text-white shadow active:scale-90 transition-transform"
        >
          <Compass className="w-6 h-6" />
        </button>

        <button
          onClick={() => onOpenApp('settings')}
          className="w-12 h-12 rounded-xl bg-gradient-to-tr from-slate-500 to-slate-700 flex items-center justify-center text-white shadow active:scale-90 transition-transform"
        >
          <Settings className="w-6 h-6" />
        </button>
      </div>
    </div>
  );
};
