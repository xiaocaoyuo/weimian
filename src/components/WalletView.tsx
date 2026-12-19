import React from 'react';
import { LingqiantongState, ThemeColors, WalletTransaction } from '../types';
import {
  ArrowLeft,
  CreditCard,
  ArrowDownLeft,
  ArrowUpRight,
  PlusCircle,
  RotateCcw,
  TrendingUp,
  ArrowRightLeft,
  Sparkles,
  CheckCircle2,
  Percent,
  Trash2,
} from 'lucide-react';
import { sounds } from '../utils/audio';
import { createDefaultLingqiantongState } from '../utils/storage';
import { resolveThemeBars } from '../utils/themeStyle';

interface Props {
  balance: number;
  transactions: WalletTransaction[];
  lingqiantong?: LingqiantongState;
  theme?: ThemeColors;
  onUpdateBalance: (newBalance: number, newTx: WalletTransaction) => void;
  onDepositLingqiantong?: (amount: number, productId?: string, annualYieldPct?: number) => void;
  onWithdrawLingqiantong?: (amount: number) => void;
  onUpdateLingqiantongConfig?: (patch: Partial<Pick<LingqiantongState, 'annualYieldPct' | 'selectedProductId'>>) => void;
  onDeleteTransaction?: (id: string) => void;
  onDeleteLqtTransaction?: (id: string) => void;
  onClearTransactions?: () => void;
  onClose: () => void;
}

const WEALTH_PRODUCTS = [
  { id: 'lqt_yuebao_a', name: '稳健日日盈 A', tag: '货币基金 · 灵活申赎', defaultRate: 2.18 },
  { id: 'lqt_yuebao_b', name: '添利现金宝', tag: '低波理财 · T+1 起息', defaultRate: 2.56 },
  { id: 'lqt_yuebao_c', name: '月华优选活期', tag: '收益增强 · 次日入账', defaultRate: 3.12 },
];

export const WalletView: React.FC<Props> = ({
  balance,
  transactions,
  lingqiantong,
  theme,
  onUpdateBalance,
  onDepositLingqiantong,
  onWithdrawLingqiantong,
  onUpdateLingqiantongConfig,
  onDeleteTransaction,
  onDeleteLqtTransaction,
  onClearTransactions,
  onClose,
}) => {
  const [rechargeModal, setRechargeModal] = React.useState(false);
  const [customAmount, setCustomAmount] = React.useState('');
  const [lqtOpen, setLqtOpen] = React.useState(false);
  const [lqtAction, setLqtAction] = React.useState<'deposit' | 'withdraw'>('deposit');
  const [lqtAmountInput, setLqtAmountInput] = React.useState('');
  const lqtState = lingqiantong || createDefaultLingqiantongState();
  const [rateDraft, setRateDraft] = React.useState(() => lqtState.annualYieldPct.toFixed(2));
  const [lqtTip, setLqtTip] = React.useState<string | null>(null);
  const [confirmClearTx, setConfirmClearTx] = React.useState(false);
  const lqtSectionRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    setRateDraft(lqtState.annualYieldPct.toFixed(2));
  }, [lqtState.annualYieldPct]);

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

  const selectedProduct =
    WEALTH_PRODUCTS.find(p => p.id === lqtState.selectedProductId) || WEALTH_PRODUCTS[0];
  const parsedRate = Number.isFinite(Number(rateDraft))
    ? Math.max(0, Math.min(50, Number(rateDraft)))
    : lqtState.annualYieldPct;
  const estDailyYield = Math.floor(lqtState.balance * (parsedRate / 100 / 365) * 100) / 100;

  const showToast = (msg: string) => {
    setLqtTip(msg);
    window.setTimeout(() => setLqtTip(null), 2600);
  };

  const handleCommitRate = () => {
    const cleanRate = Math.max(0, Math.min(50, Math.round((Number(rateDraft) || 0) * 100) / 100));
    setRateDraft(cleanRate.toFixed(2));
    onUpdateLingqiantongConfig?.({ annualYieldPct: cleanRate });
    showToast(`七日年化收益率已更新为 ${cleanRate.toFixed(2)}%，次日按此利率自动结算`);
  };

  const handleSubmitLqtTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.round((parseFloat(lqtAmountInput) || 0) * 100) / 100;
    if (amt <= 0) return;
    if (lqtAction === 'deposit') {
      if (amt > balance) {
        showToast('可用零钱余额不足，请调整转入金额或先充值');
        return;
      }
      sounds.playCoin();
      onDepositLingqiantong?.(amt, selectedProduct.id, parsedRate);
      setLqtAmountInput('');
      showToast(`已成功转入 ¥${amt.toFixed(2)} 至「${selectedProduct.name}」，明日开始计息入账`);
    } else {
      if (amt > lqtState.balance) {
        showToast('零钱通可用份额不足');
        return;
      }
      sounds.playCoin();
      onWithdrawLingqiantong?.(amt);
      setLqtAmountInput('');
      showToast(`已从零钱通转出 ¥${amt.toFixed(2)} 至零钱余额`);
    }
  };

  return (
    <div className="flex flex-col h-full bg-transparent text-slate-800">
      {/* 顶部栏 */}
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
          <h2 className="font-bold text-sm" style={{ color: bars.navTextColor }}>服务与钱包</h2>
        </div>
        <button
          type="button"
          onClick={() => {
            setLqtOpen(true);
            window.setTimeout(() => {
              lqtSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 40);
          }}
          className="text-[10.5px] font-semibold px-2.5 py-1 rounded-full border cursor-pointer hover:opacity-85 transition-opacity flex items-center gap-1"
          style={bars.inputStyle}
        >
          <TrendingUp className="w-3 h-3 text-emerald-600" />
          <span>零钱通</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* 我的零钱主卡 */}
        <div className="p-6 rounded-3xl bg-white/35 backdrop-blur-2xl text-slate-800 shadow-lg border border-white/65 space-y-4 relative overflow-hidden">
          <div className="flex items-center justify-between relative z-10">
            <span className="text-xs font-semibold tracking-wide text-slate-700 flex items-center gap-1.5">
              我的零钱
            </span>
          </div>

          <div className="relative z-10">
            <div className="text-[11px] text-slate-500">当前可用零钱（无收益）</div>
            <div className="text-3xl font-extrabold tracking-tight font-mono tabular-nums mt-1 text-slate-900">
              ¥ {balance.toFixed(2)}
            </div>
            <div className="text-[10.5px] text-slate-500 mt-1 font-mono">
              总可消费（零钱 + 零钱通）：¥{(balance + lqtState.balance).toFixed(2)}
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
            <button
              type="button"
              onClick={() => {
                setLqtOpen(v => !v);
                setLqtAction('deposit');
              }}
              className="flex-1 py-2.5 rounded-2xl bg-emerald-500/85 hover:bg-emerald-600 text-white font-bold text-xs shadow-xs active:scale-95 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <TrendingUp className="w-4 h-4" />
              <span>{lqtOpen ? '收起零钱通' : '进入零钱通'}</span>
            </button>
          </div>
        </div>

        {/* 快捷充值面板 */}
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

        {/* 零钱通总览与可点开理财交互面板 */}
        <div
          ref={lqtSectionRef}
          className="p-4 rounded-3xl bg-white/72 backdrop-blur-xl border border-white/85 shadow-sm space-y-3"
        >
          <button
            type="button"
            onClick={() => setLqtOpen(v => !v)}
            className="w-full flex items-center justify-between text-left cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 flex items-center justify-center shrink-0">
                <TrendingUp className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <span>零钱通</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-mono">
                    七日年化 {lqtState.annualYieldPct.toFixed(2)}%
                  </span>
                </div>
                <div className="text-[10.5px] text-slate-500 truncate mt-0.5">
                  活期存款 · 有收益 · 可直接发红包/转账消费
                </div>
              </div>
            </div>
            <div className="text-right shrink-0 ml-2">
              <div className="text-sm font-extrabold font-mono text-slate-900 tabular-nums">
                ¥ {lqtState.balance.toFixed(2)}
              </div>
              <div className="text-[10px] text-emerald-600 font-mono">
                {lqtOpen ? '点击收起 ▲' : '点击管理 ▼'}
              </div>
            </div>
          </button>

          {/* 核心收益数据条 */}
          <div className="grid grid-cols-3 gap-2 pt-1">
            <div className="p-2.5 rounded-2xl bg-white/75 border border-white text-center">
              <div className="text-[10px] text-slate-500">昨日收益</div>
              <div className="text-xs font-bold font-mono text-emerald-600 mt-0.5">
                +{lqtState.yesterdayEarnings.toFixed(2)}
              </div>
            </div>
            <div className="p-2.5 rounded-2xl bg-white/75 border border-white text-center">
              <div className="text-[10px] text-slate-500">累计收益</div>
              <div className="text-xs font-bold font-mono text-emerald-600 mt-0.5">
                +{lqtState.totalEarnings.toFixed(2)}
              </div>
            </div>
            <div className="p-2.5 rounded-2xl bg-white/75 border border-white text-center">
              <div className="text-[10px] text-slate-500">预计日收益</div>
              <div className="text-xs font-bold font-mono text-amber-600 mt-0.5">
                +{estDailyYield.toFixed(2)}
              </div>
            </div>
          </div>

          {lqtOpen && (
            <div className="pt-2 border-t border-slate-200/70 space-y-3 animate-fade-in">
              {/* 选择理财产品 */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-700 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  <span>选择理财产品</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {WEALTH_PRODUCTS.map(prod => {
                    const active = selectedProduct.id === prod.id;
                    return (
                      <button
                        key={prod.id}
                        type="button"
                        onClick={() => {
                          setRateDraft(prod.defaultRate.toFixed(2));
                          onUpdateLingqiantongConfig?.({
                            selectedProductId: prod.id,
                            annualYieldPct: prod.defaultRate,
                          });
                        }}
                        className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                          active
                            ? 'bg-emerald-50/90 border-emerald-400 shadow-2xs'
                            : 'bg-white/70 border-white hover:bg-white'
                        }`}
                      >
                        <div className="text-[11px] font-bold text-slate-800 truncate">{prod.name}</div>
                        <div className="text-[10px] font-mono font-semibold text-emerald-600 mt-0.5">
                          {prod.defaultRate.toFixed(2)}%
                        </div>
                        <div className="text-[9px] text-slate-400 truncate mt-0.5">{prod.tag}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 自定义七日年化收益率 */}
              <div className="p-3 rounded-2xl bg-white/80 border border-white space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold text-slate-700 flex items-center gap-1 whitespace-nowrap">
                    <Percent className="w-3.5 h-3.5 text-emerald-600" />
                    <span>自定义七日年化收益率</span>
                  </label>
                  <span className="text-[10px] text-slate-500 font-mono">
                    按日计息 · 次日入账
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-white">
                    <input
                      type="number"
                      min={0}
                      max={50}
                      step={0.01}
                      value={rateDraft}
                      onChange={e => setRateDraft(e.target.value)}
                      className="w-full text-xs font-mono font-bold text-slate-800 outline-none bg-transparent"
                    />
                    <span className="text-xs font-mono text-slate-500">%</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCommitRate}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer shrink-0"
                  >
                    应用利率
                  </button>
                </div>
              </div>

              {/* 转入 / 转出 */}
              <form onSubmit={handleSubmitLqtTransfer} className="p-3 rounded-2xl bg-white/80 border border-white space-y-2.5">
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setLqtAction('deposit')}
                    className={`py-1.5 rounded-lg cursor-pointer transition-all ${
                      lqtAction === 'deposit' ? 'bg-emerald-600 text-white shadow-2xs' : 'text-slate-600'
                    }`}
                  >
                    转入零钱通（申购）
                  </button>
                  <button
                    type="button"
                    onClick={() => setLqtAction('withdraw')}
                    className={`py-1.5 rounded-lg cursor-pointer transition-all ${
                      lqtAction === 'withdraw' ? 'bg-slate-800 text-white shadow-2xs' : 'text-slate-600'
                    }`}
                  >
                    转出至零钱
                  </button>
                </div>

                <div className="flex items-center justify-between text-[10.5px] text-slate-500">
                  <span>
                    {lqtAction === 'deposit'
                      ? `可转入零钱：¥${balance.toFixed(2)}`
                      : `可转出份额：¥${lqtState.balance.toFixed(2)}`}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setLqtAmountInput(
                        (lqtAction === 'deposit' ? balance : lqtState.balance).toFixed(2)
                      )
                    }
                    className="text-emerald-600 font-semibold hover:underline cursor-pointer"
                  >
                    全部{lqtAction === 'deposit' ? '转入' : '转出'}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0.01}
                    step={0.01}
                    value={lqtAmountInput}
                    onChange={e => setLqtAmountInput(e.target.value)}
                    placeholder={lqtAction === 'deposit' ? '输入存入金额（元）' : '输入转出金额（元）'}
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-800 outline-none focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    <span>{lqtAction === 'deposit' ? '确认转入' : '确认转出'}</span>
                  </button>
                </div>

                {lqtAction === 'deposit' && (
                  <div className="flex flex-wrap gap-1.5">
                    {[100, 500, 1000, 5000].map(amt => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setLqtAmountInput(String(amt))}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-mono text-slate-700 cursor-pointer"
                      >
                        ¥{amt}
                      </button>
                    ))}
                  </div>
                )}
              </form>

              {lqtTip && (
                <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-700 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{lqtTip}</span>
                </div>
              )}

              {/* 零钱通收益及交易流水 */}
              {lqtState.transactions.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-600">
                    零钱通收益与变动明细
                  </div>
                  <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 rounded-2xl bg-white/75 border border-white px-3">
                    {lqtState.transactions.slice(0, 20).map(item => (
                      <div key={item.id} className="py-2 flex items-center justify-between text-[11px]">
                        <div className="min-w-0">
                          <div className="font-medium text-slate-800 truncate">{item.title}</div>
                          <div className="text-[9.5px] text-slate-400">
                            {new Date(item.timestamp).toLocaleString()}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 ml-2">
                          <span
                            className={`font-mono font-bold ${
                              item.type === 'withdraw' ? 'text-slate-700' : 'text-emerald-600'
                            }`}
                          >
                            {item.type === 'withdraw'
                              ? `-¥${Math.abs(item.amount).toFixed(2)}`
                              : `+¥${item.amount.toFixed(2)}`}
                          </span>
                          {onDeleteLqtTransaction && (
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteLqtTransaction(item.id);
                                showToast('已删除该条明细');
                              }}
                              className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                              aria-label="删除明细"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 账单交易记录 */}
        <div className="p-4 rounded-3xl bg-white/65 backdrop-blur-xl border border-white/75 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2 pb-1 border-b border-white/60">
            <span className="text-xs font-bold text-slate-700">账单与收支明细</span>
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-slate-500 font-mono">共 {transactions.length} 笔</span>
              {transactions.length > 0 && onClearTransactions && (
                confirmClearTx ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        onClearTransactions();
                        setConfirmClearTx(false);
                        showToast('已清空账单明细');
                      }}
                      className="px-2 py-0.5 rounded-lg bg-rose-600 text-white text-[10px] font-medium cursor-pointer"
                    >
                      确认清空
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearTx(false)}
                      className="px-2 py-0.5 rounded-lg bg-slate-200 text-slate-600 text-[10px] cursor-pointer"
                    >
                      取消
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearTx(true)}
                    className="text-[10px] text-rose-500 hover:text-rose-600 font-medium cursor-pointer"
                  >
                    清空
                  </button>
                )
              )}
            </div>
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

                    <div className="flex items-center gap-1.5 shrink-0 ml-2">
                      <div
                        className={`font-mono font-bold tabular-nums ${
                          isIncome ? 'text-emerald-600' : 'text-slate-800'
                        }`}
                      >
                        {isIncome ? `+¥${tx.amount.toFixed(2)}` : `-¥${Math.abs(tx.amount).toFixed(2)}`}
                      </div>
                      {onDeleteTransaction && (
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteTransaction(tx.id);
                            showToast('已删除该条账单');
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          aria-label="删除账单"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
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
