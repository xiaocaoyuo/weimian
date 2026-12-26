import React from 'react';
import { Mic, X } from 'lucide-react';

interface Props {
  visible: boolean;
  isCancel: boolean;
  seconds: number;
  liveTranscript?: string;
}

const WAVE_BARS = [
  { h: 14, d: '0ms' },
  { h: 22, d: '120ms' },
  { h: 30, d: '240ms' },
  { h: 20, d: '80ms' },
  { h: 34, d: '180ms' },
  { h: 26, d: '300ms' },
  { h: 16, d: '60ms' },
  { h: 28, d: '220ms' },
  { h: 20, d: '140ms' },
  { h: 32, d: '260ms' },
  { h: 18, d: '100ms' },
  { h: 24, d: '200ms' },
  { h: 14, d: '40ms' },
];

/**
 * 微信风格长按说话悬浮指示浮层（pointer-events-none，不干扰手指按住与上滑松开手势）
 */
export const WechatVoiceHoldOverlay: React.FC<Props> = ({
  visible,
  isCancel,
  seconds,
  liveTranscript,
}) => {
  if (!visible) return null;

  const formattedTime = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  const cleanTranscript = (liveTranscript || '').trim();

  return (
    <div
      className="fixed inset-0 z-[75] pointer-events-none flex flex-col justify-end select-none animate-fade-in"
      aria-live="polite"
    >
      {/* 柔和暗幕遮罩，让说话气泡与底部操作状态一目了然 */}
      <div
        className="absolute inset-0 transition-colors duration-150"
        style={{
          background:
            'linear-gradient(180deg, rgba(0, 0, 0, 0.2) 0%, rgba(0, 0, 0, 0.45) 62%, rgba(0, 0, 0, 0.68) 100%)',
        }}
      />

      {/* 中央语音气泡（按住 25% 透明 + 80% 模糊毛玻璃 / 上滑取消半透珊瑚红） */}
      <div className="relative z-10 flex flex-col items-center justify-center px-6 mb-10">
        <div
          className={`relative w-[228px] max-w-[78vw] rounded-2xl px-5 py-4 text-white border transition-all duration-150 ${
            isCancel ? 'scale-[0.98] border-rose-300/45' : 'scale-100 border-white/30'
          }`}
          style={{
            backgroundColor: isCancel
              ? 'rgba(250, 81, 81, 0.55)'
              : 'rgba(255, 255, 255, 0.25)',
            backdropFilter: 'blur(26px) saturate(160%)',
            WebkitBackdropFilter: 'blur(26px) saturate(160%)',
            boxShadow: isCancel
              ? '0 16px 40px rgba(250, 81, 81, 0.30)'
              : '0 16px 40px rgba(15, 23, 42, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.35)',
          }}
        >
          {/* 实时波形与时长 */}
          <div className="flex items-center justify-center gap-1 h-9">
            {isCancel ? (
              <div className="flex items-center gap-2 font-semibold text-sm drop-shadow-sm">
                <X className="w-5 h-5 stroke-[2.5]" />
                <span>松开取消发送</span>
              </div>
            ) : (
              WAVE_BARS.map((bar, idx) => (
                <span
                  key={idx}
                  className="w-[3px] rounded-full bg-white/95 animate-wechat-voice-bar"
                  style={{
                    height: `${bar.h}px`,
                    animationDelay: bar.d,
                    boxShadow: '0 1px 4px rgba(15, 23, 42, 0.2)',
                  }}
                />
              ))
            )}
          </div>

          {/* 实时识别文字或状态提示 */}
          <div
            className="mt-2.5 text-center text-xs leading-snug max-h-[54px] overflow-hidden text-white font-medium"
            style={{ textShadow: '0 1px 4px rgba(15, 23, 42, 0.35)' }}
          >
            {isCancel
              ? '已滑入取消区域'
              : cleanTranscript
                ? cleanTranscript
                : `正在倾听 · ${formattedTime}`}
          </div>

          {/* 气泡底部尖角（使用 CSS 边框三角形避免与主体半透明重叠出现接缝） */}
          <div
            className="absolute left-1/2 -bottom-[8px] -translate-x-1/2 w-0 h-0 transition-colors duration-150"
            style={{
              borderLeft: '8px solid transparent',
              borderRight: '8px solid transparent',
              borderTopWidth: '8px',
              borderTopStyle: 'solid',
              borderTopColor: isCancel
                ? 'rgba(250, 81, 81, 0.55)'
                : 'rgba(255, 255, 255, 0.25)',
            }}
          />
        </div>

        {/* 上方取消圆标提示 */}
        <div className="mt-8 flex flex-col items-center gap-2">
          <div
            className={`w-14 h-14 rounded-full flex items-center justify-center transition-all duration-150 ${
              isCancel
                ? 'bg-white text-[#fa5151] scale-110 shadow-xl'
                : 'bg-white/20 text-white border border-white/30 backdrop-blur-xl scale-100'
            }`}
          >
            {isCancel ? <X className="w-6 h-6 stroke-[2.5]" /> : <Mic className="w-5 h-5" />}
          </div>
          <span
            className={`text-xs font-medium tracking-wide transition-colors duration-150 ${
              isCancel ? 'text-rose-200' : 'text-white/90'
            }`}
            style={{ textShadow: '0 1px 4px rgba(15, 23, 42, 0.35)' }}
          >
            {isCancel ? '松开手指，取消发送' : '松开发送，上滑取消'}
          </span>
        </div>
      </div>

      {/* 底部弧形毛玻璃底座（25% 透明 + 80% 模糊） */}
      <div className="relative z-10 h-[84px] w-full overflow-hidden">
        <div
          className={`absolute -bottom-[110px] left-1/2 -translate-x-1/2 w-[145%] h-[196px] rounded-[100%] border-t transition-all duration-150 ${
            isCancel ? 'border-rose-300/35' : 'border-white/35'
          }`}
          style={{
            backgroundColor: isCancel
              ? 'rgba(42, 42, 46, 0.55)'
              : 'rgba(255, 255, 255, 0.25)',
            backdropFilter: 'blur(26px) saturate(160%)',
            WebkitBackdropFilter: 'blur(26px) saturate(160%)',
            boxShadow: isCancel
              ? '0 -8px 28px rgba(0, 0, 0, 0.28)'
              : '0 -10px 30px rgba(15, 23, 42, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.32)',
          }}
        />
        <div className="relative z-10 h-full flex items-center justify-center pt-3">
          <span
            className={`text-xs font-semibold tracking-wider ${
              isCancel ? 'text-white/85' : 'text-white'
            }`}
            style={{ textShadow: '0 1px 4px rgba(15, 23, 42, 0.35)' }}
          >
            {isCancel ? '松开取消' : `正在说话 · ${formattedTime}`}
          </span>
        </div>
      </div>
    </div>
  );
};
