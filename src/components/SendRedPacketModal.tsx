import React from 'react';
import { CharacterCard } from '../types';
import { X } from 'lucide-react';
import { sounds } from '../utils/audio';

interface Props {
  character: CharacterCard;
  currentBalance: number;
  onSendRedPacket: (amount: number, wish: string) => void;
  onClose: () => void;
}

export const SendRedPacketModal: React.FC<Props> = ({
  character,
  currentBalance,
  onSendRedPacket,
  onClose,
}) => {
  const [amount, setAmount] = React.useState('52.00');
  const [wish, setWish] = React.useState('恭喜发财，大吉大利');
  const [error, setError] = React.useState('');

  const quickWishes = ['恭喜发财，大吉大利', '大吉大利，今晚开心', '想你了，给你买糖吃', '愿所得皆所期', '一生平安喜乐'];

  const handleSend = () => {
    const val = parseFloat(amount);
    if (isNaN(val) || val <= 0) {
      setError('请输入有效的红包金额');
      return;
    }
    if (val > currentBalance) {
      setError(`零钱余额不足 (当前可用: ¥${currentBalance.toFixed(2)})`);
      return;
    }
    sounds.playCoin();
    onSendRedPacket(val, wish.trim() || '恭喜发财，大吉大利');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm select-none">
      <div className="w-full max-w-sm bg-white rounded-3xl p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-slate-800">发微信红包</span>
          <button onClick={onClose} className="p-1 rounded-full text-slate-400 hover:text-slate-600">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 金额输入 */}
        <div className="p-4 rounded-2xl bg-amber-50/50 border border-amber-100 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>红包金额</span>
            <span className="text-slate-400">零钱可用: ¥{currentBalance.toFixed(2)}</span>
          </div>

          <div className="flex items-baseline gap-2">
            <span className="text-xl font-bold font-mono text-slate-800">¥</span>
            <input
              type="number"
              step="0.01"
              value={amount}
              onChange={e => {
                setAmount(e.target.value);
                setError('');
              }}
              className="w-full text-2xl font-bold font-mono text-slate-900 bg-transparent outline-none"
            />
          </div>

          <div className="flex gap-2 pt-1 overflow-x-auto text-xs">
            {['5.20', '13.14', '52.00', '88.88'].map(amt => (
              <button
                key={amt}
                type="button"
                onClick={() => setAmount(amt)}
                className="px-2.5 py-1 rounded-lg bg-white border border-amber-200 text-amber-800 font-medium hover:bg-amber-100 transition-colors"
              >
                ¥{amt}
              </button>
            ))}
          </div>
        </div>

        {/* 祝福语 */}
        <div>
          <label className="text-xs font-medium text-slate-600 block mb-1">祝福语</label>
          <input
            type="text"
            maxLength={25}
            value={wish}
            onChange={e => setWish(e.target.value)}
            placeholder="恭喜发财，大吉大利"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 outline-none focus:border-rose-500"
          />
          <div className="flex flex-wrap gap-1.5 mt-1.5">
            {quickWishes.map(w => (
              <button
                key={w}
                type="button"
                onClick={() => setWish(w)}
                className="px-2 py-0.5 rounded text-[10px] bg-slate-100 hover:bg-slate-200 text-slate-600"
              >
                {w}
              </button>
            ))}
          </div>
        </div>

        {error && <div className="text-xs text-rose-500">{error}</div>}

        <div className="pt-2">
          <button
            onClick={handleSend}
            disabled={!amount || parseFloat(amount) <= 0}
            className="w-full py-3 rounded-2xl bg-[#ea5d43] hover:bg-[#d84a30] text-white font-bold text-sm shadow-md active:scale-98 transition-all flex items-center justify-center gap-1.5"
          >
            <span>塞钱进红包 (¥{parseFloat(amount || '0').toFixed(2)})</span>
          </button>
        </div>
      </div>
    </div>
  );
};
