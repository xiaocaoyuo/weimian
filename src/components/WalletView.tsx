import React from 'react';
import { ThemeColors, WalletTransaction } from '../types';
import { ArrowLeft, CreditCard, ArrowDownLeft, ArrowUpRight, PlusCircle, RotateCcw } from 'lucide-react';
import { sounds } from '../utils/audio';
import { resolveThemeBars } from '../utils/themeStyle';

interface Props {
  balance: number;
  transactions: WalletTransaction[];
  theme?: ThemeColors;
  onUpdateBalance: (newBalance: number, newTx: WalletTransaction) => void;
  onClose: () => void;
}

export const WalletView: React.FC<Props> = ({ balance, transactions, theme, onUpdateBalance, onClose }) => {
  const [rechargeModal, setRechargeModal] = React.useState(false);
  const [customAmount, setCustomAmount] = React.useState('');
  const bars = resolveThemeBars(theme);

  const handleRecharge = (amount: number) => {
    if (amount <= 0) return;
    sounds.playCoin();
    const newTx: WalletTransaction = {
      id: 'tx_' + Date.now(),
      title: '零钱充值',
      amount,
      timestamp: Date.now(),
      type: 'recharge',
    };
    onUpdateBalance(balance + amount, newTx);
    setRechargeModal(false);
    setCustomAmount('');
  };

  return (
    <div className="flex flex-col h-full bg-transparent text-slate-800">
      {/* 梦幻毛玻璃顶栏 */}
      <div
        className="h-13 px-3 flex items-center justify-between sticky top-0 z-10 transition-colors"
        style={bars.topNavStyle}
      >
        <div className="flex items-center gap-1.5">
          <button
            onClick={onClose}
            className="flex items-center gap-0.5 px-2 py-1.5 -ml-1 rounded-xl hover:bg-white/40 active:scale-95 transition-all cursor-pointer"
            style={{ color: bars.navTextColor }}
          >
            <ArrowLeft className="w-5 h-5 stroke-[2.2]" />
            <span className="text-xs font-semibold">返回</span>
          </button>
          <div className="w-[1px] h-4 bg-white/60 mx-0.5" />
          <CreditCard className="w-4 h-4" style={{ color: bars.navTextColor }} />
          <h2 className="font-bold text-sm" style={{ color: bars.navTextColor }}>微信服务与钱包</h2>
        </div>
        <span className="text-[10px] font-medium px-2 py-0.5 rounded-full border" style={bars.inputStyle}>
          零钱通
        </span>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* 透亮磨砂玻璃钱包主卡 */}
        <div className="p-6 rounded-3xl bg-white/35 backdrop-blur-2xl text-slate-800 shadow-lg border border-white/65 space-y-4 relative overflow-hidden">
          <div className="flex items-center justify-between relative z-10">
            <span className="text-xs font-semibold tracking-wide text-slate-700 flex items-center gap-1.5">
              我的零钱
            </span>
          </div>

          <div className="relative z-10">
            <div className="text-[11px] text-slate-500">当前可用余额</div>
            <div className="text-3xl font-extrabold tracking-tight font-mono tabular-nums mt-1 text-slate-900">
              ¥ {balance.toFixed(2)}
            </div>
          </div>

          <div className="pt-1 flex items-center gap-2.5 relative z-10">
            <button
              onClick={() => setRechargeModal(!rechargeModal)}
              className="flex-1 py-2.5 rounded-2xl bg-white/45 hover:bg-white/75 backdrop-blur-md text-slate-800 font-bold text-xs shadow-xs active:scale-95 transition-all flex items-center justify-center gap-1.5 cursor-pointer border border-white/80"
            >
              <PlusCircle className="w-4 h-4 text-slate-700" />
              <span>充值零钱</span>
            </button>
          </div>
        </div>

        {/* 快捷充值玻璃面板 */}
        {rechargeModal && (
          <div className="p-4 rounded-2xl bg-white/70 backdrop-blur-xl border border-white/80 shadow-lg space-y-3 animate-fade-in">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-800">快捷充值</h3>
              <button
                onClick={() => setRechargeModal(false)}
                className="text-slate-500 hover:text-slate-700 text-xs cursor-pointer"
              >
                收起
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {[52, 100, 520, 1314].map(amt => (
                <button
                  key={amt}
                  onClick={() => handleRecharge(amt)}
                  className="py-2 rounded-xl border border-white/80 bg-white/45 hover:bg-white/75 backdrop-blur-md text-slate-800 font-bold text-xs transition-colors cursor-pointer font-mono"
                >
                  +¥{amt}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 pt-1">
              <input
                type="number"
                placeholder="自定义充值金额..."
                value={customAmount}
                onChange={e => setCustomAmount(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl border border-white/80 bg-white/75 text-xs text-slate-800 outline-none focus:border-slate-400 font-mono"
              />
              <button
                onClick={() => handleRecharge(parseFloat(customAmount) || 0)}
                disabled={!customAmount || parseFloat(customAmount) <= 0}
                className="px-4 py-2 rounded-xl bg-white/45 hover:bg-white/75 backdrop-blur-md border border-slate-300/80 text-slate-800 font-semibold text-xs disabled:opacity-50 cursor-pointer shadow-xs"
              >
                充值
              </button>
            </div>
          </div>
        )}

        {/* 账单交易记录（透明毛玻璃卡片） */}
        <div className="p-4 rounded-3xl bg-white/65 backdrop-blur-xl border border-white/75 shadow-sm space-y-3">
          <div className="flex items-center justify-between pb-1 border-b border-white/60">
            <span className="text-xs font-bold text-slate-700">账单与收支明细</span>
            <span className="text-[10px] text-slate-500 font-mono">共 {transactions.length} 笔</span>
          </div>

          {transactions.length === 0 ? (
            <div className="text-center py-8 text-xs text-slate-500">暂无账单明细</div>
          ) : (
            <div className="divide-y divide-white/50">
              {transactions.map(tx => {
                const isIncome = tx.amount > 0;
                const isRefund = tx.title.includes('退回');
                return (
                  <div key={tx.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border border-white/70 ${
                          isRefund
                            ? 'bg-sky-100/80 text-sky-600'
                            : isIncome
                            ? 'bg-emerald-100/80 text-emerald-600'
                            : 'bg-amber-100/80 text-amber-600'
                        }`}
                      >
                        {isRefund ? (
                          <RotateCcw className="w-3.5 h-3.5" />
                        ) : isIncome ? (
                          <ArrowDownLeft className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 truncate">{tx.title}</div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          {new Date(tx.timestamp).toLocaleString()}
                        </div>
                      </div>
                    </div>

                    <div
                      className={`font-mono font-bold tabular-nums shrink-0 ml-2 ${
                        isIncome ? 'text-emerald-600' : 'text-slate-800'
                      }`}
                    >
                      {isIncome ? `+¥${tx.amount.toFixed(2)}` : `-¥${Math.abs(tx.amount).toFixed(2)}`}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
