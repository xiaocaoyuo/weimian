import React from 'react';
import { Message, CharacterCard, ThemeColors } from '../types';
import { X, RotateCcw } from 'lucide-react';
import { sounds } from '../utils/audio';
import { hexToRgba } from '../utils/storage';

interface Props {
  message: Message;
  character: CharacterCard;
  theme?: ThemeColors;
  onOpenRedPacket: (messageId: string, amount: number) => void;
  onRejectRedPacket?: (messageId: string, amount: number) => void;
  onClose: () => void;
}

export const RedPacketModal: React.FC<Props> = ({
  message,
  character,
  theme,
  onOpenRedPacket,
  onRejectRedPacket,
  onClose,
}) => {
  const [isOpening, setIsOpening] = React.useState(false);
  const [status, setStatus] = React.useState<'unread' | 'opened' | 'rejected'>(
    message.redPacketStatus || 'unread'
  );

  const handleOpen = () => {
    if (message.sender === 'user') return;
    setIsOpening(true);
    sounds.playCoin();
    setTimeout(() => {
      setIsOpening(false);
      setStatus('opened');
      onOpenRedPacket(message.id, message.redPacketAmount || 88.88);
    }, 700);
  };

  const handleReject = () => {
    if (message.sender === 'user' || !onRejectRedPacket) return;
    sounds.playSend();
    setStatus('rejected');
    onRejectRedPacket(message.id, message.redPacketAmount || 88.88);
  };

  const senderName = message.sender === 'user' ? '我' : character.name || 'TA';
  const amount = message.redPacketAmount || 88.88;

  const rpMode = theme?.redPacketMode || 'classic';
  const isTransparent = rpMode === 'transparent';
  const baseBg = rpMode === 'classic' ? '#f44b42' : theme?.redPacketAccentColor || '#f44b42';
  const archBg = rpMode === 'classic' ? '#e83d34' : theme?.redPacketBgColor || '#fa9d3b';
  const rawGlassOpacity = theme?.redPacketGlassOpacity ?? 0;
  const modalOpacity =
    rpMode === 'classic'
      ? 1
      : isTransparent
      ? status === 'unread'
        ? rawGlassOpacity
        : rawGlassOpacity * 0.65
      : Math.max(0.35, theme?.redPacketGlassOpacity ?? 0.94);
  const modalBlur = theme?.redPacketBlurPx ?? 0;
  const textColor =
    rpMode === 'classic'
      ? '#fef3c7'
      : theme?.redPacketTextColor || (isTransparent ? theme?.titleColor || '#ffffff' : '#ffffff');

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 select-none ${
        isTransparent ? 'bg-black/30' : 'bg-black/55 backdrop-blur-sm'
      }`}
    >
      <div
        className="w-[70vw] min-w-[228px] max-w-[264px] min-h-[364px] rounded-3xl overflow-hidden shadow-2xl relative flex flex-col items-center justify-between pb-5 border"
        style={{
          backgroundColor: hexToRgba(baseBg, modalOpacity),
          color: textColor,
          borderColor: theme?.bubbleBorderColor || 'rgba(255, 255, 255, 0.4)',
          boxShadow: isTransparent
            ? '0 14px 36px rgba(15, 23, 42, 0.18), inset 0 1px 1px rgba(255, 255, 255, 0.35)'
            : undefined,
          ...(isTransparent ? { textShadow: '0 1px 3px rgba(0, 0, 0, 0.22)' } : {}),
          ...(modalBlur > 0
            ? { backdropFilter: `blur(${modalBlur}px)`, WebkitBackdropFilter: `blur(${modalBlur}px)` }
            : {}),
        }}
      >
        <button
          type="button"
          onClick={onClose}
          className={`absolute top-3 left-3 w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer z-10 ${
            isTransparent
              ? 'bg-white/10 hover:bg-white/20 border border-white/30'
              : 'bg-black/15 hover:bg-black/25'
          }`}
          style={{ color: textColor }}
          title="关闭"
        >
          <X className="w-3.5 h-3.5" />
        </button>

        {/* 顶部弧形封口 */}
        <div
          className={`w-full h-24 rounded-b-[52%] flex flex-col items-center justify-center pt-4 px-5 relative ${
            isTransparent ? 'border-b border-white/25' : 'shadow-md'
          }`}
          style={{
            backgroundColor: hexToRgba(archBg, modalOpacity),
          }}
        >
          <div className="flex items-center gap-1.5 mb-1">
            <span className="text-[11px] font-medium opacity-90">{senderName} 的微信红包</span>
          </div>
          <div className="text-xs font-bold text-center line-clamp-2 max-w-[204px]">
            {message.redPacketWish || '恭喜发财，大吉大利'}
          </div>
        </div>

        {/* 状态展示 */}
        {status === 'rejected' ? (
          <div className="flex flex-col items-center my-6 space-y-2 animate-fade-in px-5 text-center">
            <div
              className={`w-11 h-11 rounded-full flex items-center justify-center ${
                isTransparent ? 'bg-white/10 border border-white/35' : 'bg-white/15'
              }`}
            >
              <RotateCcw className="w-5 h-5" />
            </div>
            <span className="text-xs font-semibold">
              {message.sender === 'user' ? `${character.name || 'TA'} 已拒收该红包` : '你已拒收并退回该红包'}
            </span>
            <div className="text-2xl font-extrabold font-mono">
              ¥ {amount.toFixed(2)}
            </div>
            <span className="text-[11px] opacity-80">资金已退回零钱</span>
          </div>
        ) : status === 'opened' ? (
          <div className="flex flex-col items-center my-6 space-y-2 animate-fade-in px-5 text-center">
            <span className="text-xs opacity-90">
              {message.sender === 'user' ? `${character.name || 'TA'} 已领取该红包` : '已存入你的零钱'}
            </span>
            <div className="text-3xl font-extrabold font-mono mt-1">
              ¥ {amount.toFixed(2)}
            </div>
          </div>
        ) : message.sender === 'user' ? (
          <div className="flex flex-col items-center my-6 space-y-2 text-center px-5">
            <span className="text-xs opacity-90">等待 {character.name || 'TA'} 确认领取...</span>
            <div className="text-2xl font-extrabold font-mono">
              ¥ {amount.toFixed(2)}
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center mt-[-30px] mb-4 space-y-3.5 px-5">
            <button
              type="button"
              onClick={handleOpen}
              disabled={isOpening}
              className={`w-[72px] h-[72px] rounded-full shadow-xl flex items-center justify-center font-extrabold text-[24px] cursor-pointer hover:scale-105 active:scale-95 transition-all ${
                isTransparent
                  ? 'bg-amber-300/35 border-2 border-white/65 text-white backdrop-blur-xs'
                  : 'bg-gradient-to-b from-[#ffd369] to-[#f7b731] border-4 border-[#fff1bd] text-slate-900'
              } ${isOpening ? 'animate-spin' : ''}`}
            >
              開
            </button>
            {onRejectRedPacket && (
              <button
                type="button"
                onClick={handleReject}
                className={`px-3.5 py-1.5 rounded-xl text-[11px] transition-colors cursor-pointer ${
                  isTransparent
                    ? 'bg-white/10 hover:bg-white/20 border border-white/30'
                    : 'bg-black/15 hover:bg-black/25'
                }`}
              >
                拒收并退回红包
              </button>
            )}
          </div>
        )}

        {(status === 'opened' || status === 'rejected' || message.sender === 'user') ? (
          <button
            type="button"
            onClick={onClose}
            className={`px-8 py-2 rounded-xl text-xs font-semibold active:scale-95 transition-all cursor-pointer ${
              isTransparent
                ? 'bg-white/10 hover:bg-white/20 border border-white/40'
                : 'bg-white/20 hover:bg-white/30 border border-white/35'
            }`}
          >
            关闭红包
          </button>
        ) : (
          <div className="h-2" />
        )}
      </div>
    </div>
  );
};
