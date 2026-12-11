import React from 'react';
import { CharacterCard } from '../types';
import { X, ArrowRight, ShieldCheck } from 'lucide-react';
import { sounds } from '../utils/audio';

interface Props {
  character: CharacterCard;
  currentBalance: number;
  onSendTransfer: (amount: number, remark: string) => void;
  onClose: () => void;
}

export const TransferModal: React.FC<Props> = ({
  character,
  currentBalance,
  onSendTransfer,
  onClose,
}) => {
  const [amount, setAmount] = React.useState('');
  const [remark, setRemark] = React.useState('');
  const [error, setError] = React.useState('');

  const handleSend = () => {
    const val = parseFloat(amount);
    if (isNaN(val) || val <= 0) {
      setError('请输入有效的转账金额');
      return;
    }
    if (val > currentBalance) {
      setError(`零钱余额不足 (当前可用: ¥${currentBalance.toFixed(2)})`);
      return;
    }
    sounds.playSend();
    onSendTransfer(val, remark.trim() || '转账给朋友');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm select-none">
      <div className="w-full max-w-sm bg-white rounded-3xl p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-slate-800">转账给朋友</span>
          <button onClick={onClose} className="p-1 rounded-full text-slate-400 hover:text-slate-600">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 对方名片 */}
        <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-2xl border border-slate-100">
          <div
            className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-white text-xs shrink-0 overflow-hidden"
            style={{ backgroundColor: character.avatarColor }}
          >
            {character.avatarUrl ? (
              <img src={character.avatarUrl} alt="Avatar" className="w-full h-full object-cover" />
            ) : (
              character.avatarText || character.name?.[0] || 'TA'
            )}
          </div>
          <div>
            <div className="font-bold text-xs text-slate-800">{character.name || 'TA'}</div>
            <div className="text-[10px] text-slate-400">微信号: {character.name ? `wx_${character.name}` : 'wx_ai_companion'}</div>
          </div>
        </div>

        {/* 金额输入 */}
        <div className="space-y-1">
          <label className="text-xs font-medium text-slate-500">转账金额</label>
          <div className="flex items-baseline gap-2 border-b-2 border-slate-300 focus-within:border-slate-600 pb-2">
            <span className="text-2xl font-bold text-slate-800 font-mono">¥</span>
            <input
              type="number"
              step="0.01"
              value={amount}
              onChange={e => {
                setAmount(e.target.value);
                setError('');
              }}
              placeholder="0.00"
              autoFocus
              className="w-full text-3xl font-bold font-mono text-slate-900 outline-none placeholder-slate-300"
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
            <span>零钱余额: ¥{currentBalance.toFixed(2)}</span>
            <button
              onClick={() => setAmount(String(currentBalance))}
              className="text-slate-700 font-medium hover:underline cursor-pointer"
            >
              全部转出
            </button>
          </div>
        </div>

        {/* 转账说明 */}
        <div>
          <label className="text-xs font-medium text-slate-500 block mb-1">添加转账说明 (可选)</label>
          <input
            type="text"
            maxLength={30}
            value={remark}
            onChange={e => setRemark(e.target.value)}
            placeholder="例如: 给你买奶茶、今天的零花钱..."
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 outline-none focus:border-slate-400"
          />
        </div>

        {error && <div className="text-xs text-rose-500">{error}</div>}

        <div className="pt-2">
          <button
            onClick={handleSend}
            disabled={!amount || parseFloat(amount) <= 0}
            className="w-full py-3 rounded-2xl bg-slate-900/10 hover:bg-slate-900/18 backdrop-blur-md border border-slate-300/80 active:scale-98 text-slate-800 font-bold text-sm shadow-xs disabled:opacity-50 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <span>确定转账</span>
            <ArrowRight className="w-4 h-4" />
          </button>
          <div className="flex items-center justify-center gap-1 text-[10px] text-slate-400 mt-2">
            <ShieldCheck className="w-3 h-3 text-slate-500" />
            <span>实时到账，对方可直接在微信聊天中接收</span>
          </div>
        </div>
      </div>
    </div>
  );
};
