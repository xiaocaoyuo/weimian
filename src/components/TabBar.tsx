import React from 'react';
import { MessageCircle, Users, Compass, User } from 'lucide-react';
import { ThemeColors } from '../types';

interface Props {
  activeTab: 'chat' | 'contacts' | 'discover' | 'me';
  onTabChange: (tab: 'chat' | 'contacts' | 'discover' | 'me') => void;
  unreadCount?: number;
  momentsHasNew?: boolean;
  theme: ThemeColors;
}

export const TabBar: React.FC<Props> = ({
  activeTab,
  onTabChange,
  unreadCount = 0,
  momentsHasNew = false,
  theme,
}) => {
  const tabs = [
    { id: 'chat' as const, label: '微信', icon: MessageCircle, badge: unreadCount },
    { id: 'contacts' as const, label: '通讯录', icon: Users, badge: 0 },
    { id: 'discover' as const, label: '发现', icon: Compass, redDot: momentsHasNew },
    { id: 'me' as const, label: '我', icon: User, badge: 0 },
  ];

  const accentColor = theme.userBubbleColor || '#5B8DEF';
  const navOpacity = theme.navBgOpacity ?? theme.glassOpacity ?? 0;
  const glassBlur = theme.glassBlurPx ?? 0;
  const navTextColor = theme.navTextColor || theme.titleColor || '#334155';

  return (
    <div className="px-5 pb-2.5 pt-0.5 shrink-0 z-30 select-none pointer-events-none bg-transparent">
      <div
        className="pointer-events-auto h-11 rounded-full grid grid-cols-4 items-center px-2 border transition-all"
        style={{
          backgroundColor: `rgba(255, 255, 255, ${navOpacity})`,
          backdropFilter: glassBlur > 0 ? `blur(${glassBlur}px) saturate(160%)` : undefined,
          WebkitBackdropFilter: glassBlur > 0 ? `blur(${glassBlur}px) saturate(160%)` : undefined,
          borderColor: theme.bubbleBorderColor || 'rgba(255, 255, 255, 0.54)',
          boxShadow: navOpacity > 0.05 ? '0 2px 12px rgba(15, 23, 42, 0.04)' : 'none',
        }}
      >
        {tabs.map(tab => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              aria-label={tab.label}
              title={tab.label}
              className="flex flex-col items-center justify-center h-full relative group cursor-pointer active:scale-95 transition-transform"
              style={{
                color: isActive ? accentColor : navTextColor,
              }}
            >
              <div className="relative flex flex-col items-center justify-center px-3 py-0.5">
                <Icon
                  className={`w-[17px] h-[17px] transition-transform duration-200 ${
                    isActive ? 'stroke-[2.2] scale-105' : 'stroke-[1.7] opacity-70 group-hover:opacity-95'
                  }`}
                />
                <span
                  className={`text-[9px] leading-none mt-0.5 tracking-tight ${
                    isActive ? 'font-semibold opacity-100' : 'font-medium opacity-65'
                  }`}
                >
                  {tab.label}
                </span>

                {tab.badge && tab.badge > 0 ? (
                  <span className="absolute -top-0.5 right-0.5 bg-rose-500 text-white text-[8px] font-bold px-1 py-[0.5px] rounded-full min-w-[14px] text-center shadow-xs">
                    {tab.badge > 99 ? '99+' : tab.badge}
                  </span>
                ) : null}

                {tab.redDot && !isActive && (
                  <span className="absolute top-0 right-1.5 w-1.5 h-1.5 bg-rose-500 rounded-full ring-1 ring-white/85" />
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
