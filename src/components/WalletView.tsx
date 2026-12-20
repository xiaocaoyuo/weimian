import React from 'react';
import { LingqiantongState, ThemeColors, WalletTransaction } from '../types';
import {
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  X,
  Trash2,
  RotateCcw,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  CheckCircle2,
  ReceiptText,
} from 'lucide-react';
import { sounds } from '../utils/audio';
import { createDefaultLingqiantongState } from '../utils/storage';
import { resolveComponentStyle, resolveThemeBars, parseColorAndAlpha, colorWithAlpha } from '../utils/themeStyle';
import { useBackHandler } from '../utils/backNav';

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

type WalletPage = 'overview' | 'lingqian' | 'lingqiantong' | 'bills';
type BillFilter = 'all' | 'income' | 'expense' | 'internal';

function isLightHexColor(hex: string): boolean {
  const m = hex.replace('#', '').match(/^([0-9a-fA-F]{6})$/);
  if (!m) return true;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62;
}

/** 识别是否属于零钱与零钱通之间的内部划转（账单中不加不减） */
function isInternalTransferTx(tx: WalletTransaction): boolean {
  if (tx.type === 'lingqiantong_in' || tx.type === 'lingqiantong_out') return true;
  if (
    tx.title === '转入零钱通' ||
    tx.title === '转出到零钱' ||
    tx.title === '零钱通转出至零钱'
  ) {
    return true;
  }
  return false;
}

/** 零钱明细专用：只返回真正引起“零钱”余额增减的条目，以及对应零钱变动额 */
function resolveLingqianDelta(tx: WalletTransaction): number | null {
  if (tx.type === 'lingqiantong_yield') return null;
  if (tx.type === 'lingqiantong_in' || tx.title === '转入零钱通') {
    return -Math.abs(tx.amount);
  }
  if (
    tx.type === 'lingqiantong_out' ||
    tx.title === '转出到零钱' ||
    tx.title === '零钱通转出至零钱'
  ) {
    return Math.abs(tx.amount);
  }
  if (tx.paymentSource === 'lingqiantong') return null;
  if (tx.paymentSource === 'mixed' && typeof tx.paidFromWallet === 'number') {
    if (tx.paidFromWallet <= 0) return null;
    return tx.amount < 0 ? -Math.abs(tx.paidFromWallet) : Math.abs(tx.paidFromWallet);
  }
  // 兼容旧数据：标题明确注明纯零钱通支付或退回零钱通时，不影响零钱
  if (!tx.paymentSource && tx.title.includes('（零钱通）')) return null;
  if (!tx.paymentSource && tx.title.includes('退回零钱通') && !tx.title.includes('零钱¥')) return null;
  return tx.amount;
}

/** 原创完整图标：零钱（完整双环星币徽章） */
const LingqianEmblem: React.FC<{ className?: string; bgColor?: string; iconColor?: string }> = ({
  className = 'w-11 h-11',
  bgColor = '#475569',
  iconColor = '#ffffff',
}) => (
  <div
    className={`${className} rounded-full flex items-center justify-center shrink-0 shadow-sm border border-white/50`}
    style={{ backgroundColor: bgColor, color: iconColor }}
  >
    <svg viewBox="0 0 40 40" className="w-[62%] h-[62%]" fill="none">
      <circle cx="20" cy="20" r="16" stroke="currentColor" strokeWidth="2.1" opacity="0.9" />
      <circle cx="20" cy="20" r="12.2" stroke="currentColor" strokeWidth="1.2" opacity="0.45" />
      <path
        d="M14.2 12.8L20 20.6L25.8 12.8M14 21.8H26M14 25.8H26M20 20.6V29.4"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  </div>
);

/** 原创完整图标：零钱通（完整几何棱晶与流转环徽章） */
const LingqiantongEmblem: React.FC<{ className?: string; bgColor?: string; iconColor?: string }> = ({
  className = 'w-11 h-11',
  bgColor = '#64748b',
  iconColor = '#ffffff',
}) => (
  <div
    className={`${className} rounded-full flex items-center justify-center shrink-0 shadow-sm border border-white/50`}
    style={{ backgroundColor: bgColor, color: iconColor }}
  >
    <svg viewBox="0 0 40 40" className="w-[64%] h-[64%]" fill="none">
      <rect
        x="11"
        y="11"
        width="18"
        height="18"
        rx="4"
        transform="rotate(45 20 20)"
        stroke="currentColor"
        strokeWidth="2.1"
      />
      <path
        d="M20 11.5L25.5 20L20 28.5L14.5 20L20 11.5Z"
        fill="currentColor"
        opacity="0.28"
      />
      <circle cx="20" cy="20" r="3" fill="currentColor" />
      <path
        d="M8.5 20C8.5 13.65 13.65 8.5 20 8.5M31.5 20C31.5 26.35 26.35 31.5 20 31.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.7"
      />
    </svg>
  </div>
);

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
  const [page, setPage] = React.useState<WalletPage>('overview');
  const [billFilter, setBillFilter] = React.useState<BillFilter>('all');

  const [rechargeModalOpen, setRechargeModalOpen] = React.useState(false);
  const [walletAmountInput, setWalletAmountInput] = React.useState('');
  const [walletTxOpen, setWalletTxOpen] = React.useState(false);
  const [confirmClearTx, setConfirmClearTx] = React.useState(false);

  const [lqtActionModal, setLqtActionModal] = React.useState<'deposit' | 'withdraw' | null>(null);
  const [lqtAmountInput, setLqtAmountInput] = React.useState('');
  const [lqtTxOpen, setLqtTxOpen] = React.useState(false);
  const [lqtYieldOpen, setLqtYieldOpen] = React.useState(false);
  const [lqtRateModalOpen, setLqtRateModalOpen] = React.useState(false);

  const lqtState = lingqiantong || createDefaultLingqiantongState();
  const [rateDraft, setRateDraft] = React.useState(() => lqtState.annualYieldPct.toFixed(4));
  const [toast, setToast] = React.useState<string | null>(null);

  React.useEffect(() => {
    setRateDraft(lqtState.annualYieldPct.toFixed(4));
  }, [lqtState.annualYieldPct]);

  // 侧边栏滑动返回 / 系统返回键：逐层返回上一界面
  const hasOverlayOpen =
    rechargeModalOpen ||
    walletTxOpen ||
    Boolean(lqtActionModal) ||
    lqtTxOpen ||
    lqtYieldOpen ||
    lqtRateModalOpen;

  useBackHandler(hasOverlayOpen || page !== 'overview', () => {
    if (rechargeModalOpen) {
      setRechargeModalOpen(false);
      return;
    }
    if (walletTxOpen) {
      setWalletTxOpen(false);
      return;
    }
    if (lqtActionModal) {
      setLqtActionModal(null);
      return;
    }
    if (lqtTxOpen) {
      setLqtTxOpen(false);
      return;
    }
    if (lqtYieldOpen) {
      setLqtYieldOpen(false);
      return;
    }
    if (lqtRateModalOpen) {
      setLqtRateModalOpen(false);
      return;
    }
    if (page !== 'overview') {
      setPage('overview');
    }
  }, 75);

  const bars = resolveThemeBars(theme);
  const overviewCardStyle = resolveComponentStyle(theme, 'walletOverviewCard');
  const lingqianPageStyle = resolveComponentStyle(theme, 'walletLingqianPage');
  const lqtHeaderStyle = resolveComponentStyle(theme, 'walletLqtHeader');
  const lqtCardStyle = resolveComponentStyle(theme, 'walletLqtCard');

  // 按钮配色跟随当前背景/主题（绝不使用黄色和绿色）
  const rawAccent = parseColorAndAlpha(theme?.userBubbleColor, '#475569', 1).hex;
  const accentIsLight = isLightHexColor(rawAccent);
  const isDefaultYellowOrGreen = (hex: string) => {
    const h = hex.toLowerCase();
    const m = h.match(/^#([0-9a-f]{6})$/);
    if (!m) return false;
    const n = parseInt(m[1], 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    // 排除黄绿高亮区
    if (r > 180 && g > 140 && b < 90) return true;
    if (g > 165 && r < 110 && b < 130) return true;
    return false;
  };
  const safeAccentHex = isDefaultYellowOrGreen(rawAccent) ? '#475569' : rawAccent;
  const primaryBtnText = isLightHexColor(safeAccentHex) ? '#0f172a' : '#ffffff';
  const primaryBtnStyle: React.CSSProperties = {
    backgroundColor: colorWithAlpha(safeAccentHex, accentIsLight ? 0.88 : 0.84),
    color: primaryBtnText,
    border: `1px solid ${colorWithAlpha('#ffffff', 0.45)}`,
    backdropFilter: 'blur(20px)',
    WebkitBackdropFilter: 'blur(20px)',
  };
  const secondaryBtnStyle: React.CSSProperties = {
    backgroundColor: colorWithAlpha('#ffffff', 0.34),
    color: lqtCardStyle.textColor || '#1e293b',
    border: `1px solid ${colorWithAlpha('#ffffff', 0.58)}`,
    backdropFilter: 'blur(20px)',
    WebkitBackdropFilter: 'blur(20px)',
  };
  const emblemBg = colorWithAlpha(safeAccentHex, 0.86);
  const emblemIcon = primaryBtnText;

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  };

  // 零钱明细（仅零钱加减）
  const lingqianOnlyRecords = React.useMemo(() => {
    const out: { tx: WalletTransaction; delta: number }[] = [];
    for (const tx of transactions) {
      const delta = resolveLingqianDelta(tx);
      if (delta === null || delta === 0) continue;
      out.push({ tx, delta });
    }
    return out;
  }, [transactions]);

  // 零钱通每日收益明细（累计收益只记录每天的利润）
  const dailyYieldRecords = React.useMemo(
    () => lqtState.transactions.filter(item => item.type === 'yield'),
    [lqtState.transactions]
  );

  // 统一账单统计（零钱 + 零钱通，内部划转不加不减）
  const billStats = React.useMemo(() => {
    let totalIncome = 0;
    let totalExpense = 0;
    let internalCount = 0;
    for (const tx of transactions) {
      if (isInternalTransferTx(tx)) {
        internalCount += 1;
      } else if (tx.amount > 0) {
        totalIncome += tx.amount;
      } else if (tx.amount < 0) {
        totalExpense += Math.abs(tx.amount);
      }
    }
    return {
      totalIncome: Math.round(totalIncome * 100) / 100,
      totalExpense: Math.round(totalExpense * 100) / 100,
      internalCount,
    };
  }, [transactions]);

  const filteredBills = React.useMemo(() => {
    if (billFilter === 'all') return transactions;
    if (billFilter === 'internal') return transactions.filter(isInternalTransferTx);
    if (billFilter === 'income') {
      return transactions.filter(tx => !isInternalTransferTx(tx) && tx.amount > 0);
    }
    return transactions.filter(tx => !isInternalTransferTx(tx) && tx.amount < 0);
  }, [transactions, billFilter]);

  const handleBack = () => {
    if (page !== 'overview') {
      setPage('overview');
    } else {
      onClose();
    }
  };

  const handleRecharge = (amount: number) => {
    const clean = Math.round(amount * 100) / 100;
    if (clean <= 0) return;
    sounds.playCoin();
    const newTx: WalletTransaction = {
      id: 'tx_' + Date.now(),
      title: '零钱充值',
      amount: clean,
      timestamp: Date.now(),
      type: 'recharge',
      paymentSource: 'wallet',
      paidFromWallet: clean,
      paidFromLqt: 0,
    };
    onUpdateBalance(Math.round((balance + clean) * 100) / 100, newTx);
    setRechargeModalOpen(false);
    setWalletAmountInput('');
    showToast(`已成功充值 ¥${clean.toFixed(2)}`);
  };

  const handleCommitRate = (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleanRate = Math.max(0, Math.min(50, Math.round((Number(rateDraft) || 0) * 10000) / 10000));
    setRateDraft(cleanRate.toFixed(4));
    onUpdateLingqiantongConfig?.({ annualYieldPct: cleanRate });
    setLqtRateModalOpen(false);
    showToast(`7日年化收益率已更新为 ${cleanRate.toFixed(4)}%`);
  };

  const handleSubmitLqtTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.round((parseFloat(lqtAmountInput) || 0) * 100) / 100;
    if (amt <= 0) return;
    if (lqtActionModal === 'deposit') {
      if (amt > balance) {
        showToast('可用零钱余额不足，请调整金额或先充值');
        return;
      }
      sounds.playCoin();
      onDepositLingqiantong?.(amt, lqtState.selectedProductId, lqtState.annualYieldPct);
      setLqtAmountInput('');
      setLqtActionModal(null);
      showToast(`已转入零钱通 ¥${amt.toFixed(2)}（账单不加不减）`);
    } else if (lqtActionModal === 'withdraw') {
      if (amt > lqtState.balance) {
        showToast('零钱通可用余额不足');
        return;
      }
      sounds.playCoin();
      onWithdrawLingqiantong?.(amt);
      setLqtAmountInput('');
      setLqtActionModal(null);
      showToast(`已转出到零钱 ¥${amt.toFixed(2)}（账单不加不减）`);
    }
  };

  return (
    <div className="flex flex-col h-full bg-transparent text-slate-800 relative overflow-hidden">
      {/* ========== 1. 服务钱包总览页（零钱 / 零钱通 / 账单） ========== */}
      {page === 'overview' && (
        <>
          <div
            className="h-13 px-3 flex items-center justify-between sticky top-0 z-10 transition-colors shrink-0"
            style={bars.topNavStyle}
          >
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleBack}
                className="flex items-center gap-0.5 px-2 py-1.5 -ml-1 rounded-xl hover:bg-white/30 active:scale-95 transition-all cursor-pointer"
                style={{ color: bars.navTextColor }}
              >
                <ChevronLeft className="w-5 h-5 stroke-[2.2]" />
                <span className="text-xs font-semibold">返回</span>
              </button>
              <div className="w-[1px] h-4 bg-current opacity-20 mx-0.5" style={{ color: bars.navTextColor }} />
              <h2 className="font-bold text-sm" style={{ color: bars.navTextColor }}>
                服务钱包
              </h2>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {/* 条目框 1：零钱 */}
            <button
              type="button"
              data-ui-component="walletOverviewCard"
              onClick={() => setPage('lingqian')}
              className="w-full flex items-center justify-between gap-3 text-left transition-all active:scale-[0.98] cursor-pointer shadow-sm"
              style={{
                ...overviewCardStyle.boxStyle,
                color: overviewCardStyle.textColor,
              }}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <LingqianEmblem bgColor={emblemBg} iconColor={emblemIcon} />
                <div className="min-w-0">
                  <div className="text-[15px] font-bold leading-tight">零钱</div>
                  <div className="text-[11px] opacity-65 mt-0.5">可用余额</div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[17px] font-extrabold font-mono tabular-nums">
                  ¥ {balance.toFixed(2)}
                </span>
                <ChevronRight className="w-4 h-4 opacity-50" />
              </div>
            </button>

            {/* 条目框 2：零钱通 */}
            <button
              type="button"
              data-ui-component="walletOverviewCard"
              onClick={() => setPage('lingqiantong')}
              className="w-full flex items-center justify-between gap-3 text-left transition-all active:scale-[0.98] cursor-pointer shadow-sm"
              style={{
                ...overviewCardStyle.boxStyle,
                color: overviewCardStyle.textColor,
              }}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <LingqiantongEmblem bgColor={colorWithAlpha(safeAccentHex, 0.72)} iconColor={emblemIcon} />
                <div className="min-w-0">
                  <div className="text-[15px] font-bold leading-tight">零钱通</div>
                  <div className="text-[11px] opacity-65 mt-0.5 tabular-nums">
                    七日年化 {lqtState.annualYieldPct.toFixed(4)}%
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[17px] font-extrabold font-mono tabular-nums">
                  ¥ {lqtState.balance.toFixed(2)}
                </span>
                <ChevronRight className="w-4 h-4 opacity-50" />
              </div>
            </button>

            {/* 条目框 3：账单（统一统计零钱 + 零钱通） */}
            <button
              type="button"
              data-ui-component="walletOverviewCard"
              onClick={() => setPage('bills')}
              className="w-full flex items-center justify-between gap-3 text-left transition-all active:scale-[0.98] cursor-pointer shadow-sm"
              style={{
                ...overviewCardStyle.boxStyle,
                color: overviewCardStyle.textColor,
              }}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div
                  className="w-11 h-11 rounded-full flex items-center justify-center shrink-0 shadow-sm border border-white/50"
                  style={{
                    backgroundColor: colorWithAlpha(safeAccentHex, 0.56),
                    color: emblemIcon,
                  }}
                >
                  <ReceiptText className="w-5 h-5 stroke-[2]" />
                </div>
                <div className="min-w-0">
                  <div className="text-[15px] font-bold leading-tight">账单</div>
                  <div className="text-[11px] opacity-65 mt-0.5">
                    汇总零钱与零钱通全部资金往来
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-xs font-semibold opacity-75 font-mono">
                  {transactions.length} 笔
                </span>
                <ChevronRight className="w-4 h-4 opacity-50" />
              </div>
            </button>
          </div>
        </>
      )}

      {/* ========== 2. 零钱详情页（仅充值，无提现，零钱明细只记录零钱增减） ========== */}
      {page === 'lingqian' && (
        <div
          data-ui-component="walletLingqianPage"
          className="flex flex-col flex-1 min-h-0 transition-all"
          style={{
            ...lingqianPageStyle.surfaceStyle,
            borderRadius: lingqianPageStyle.config.radiusPx
              ? `${lingqianPageStyle.config.radiusPx}px`
              : undefined,
            color: lingqianPageStyle.textColor,
          }}
        >
          {/* 顶栏 */}
          <div className="h-13 px-3 flex items-center justify-between shrink-0">
            <button
              type="button"
              onClick={handleBack}
              className="p-2 -ml-1 rounded-xl hover:bg-black/5 active:scale-95 transition-all cursor-pointer"
              aria-label="返回上一页"
            >
              <ChevronLeft className="w-6 h-6 stroke-[1.9]" />
            </button>
            <button
              type="button"
              onClick={() => setWalletTxOpen(true)}
              className="px-2.5 py-1.5 rounded-xl text-[13.5px] font-semibold hover:bg-black/5 active:scale-95 transition-all cursor-pointer"
            >
              零钱明细
            </button>
          </div>

          {/* 主体居中 */}
          <div className="flex-1 flex flex-col items-center justify-between px-6 pt-12 pb-16 min-h-0 overflow-y-auto">
            <div className="flex flex-col items-center text-center">
              <LingqianEmblem
                className="w-16 h-16"
                bgColor={emblemBg}
                iconColor={emblemIcon}
              />
              <div className="mt-7 text-[15px] font-semibold opacity-85">我的零钱</div>
              <div className="mt-2.5 text-[42px] font-bold tracking-tight tabular-nums leading-none flex items-baseline gap-1">
                <span className="text-[28px] font-bold">¥</span>
                <span>{balance.toFixed(2)}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPage('lingqiantong');
                  setLqtAmountInput('');
                  setLqtActionModal('deposit');
                }}
                className="mt-5 text-[13.5px] font-semibold opacity-80 hover:opacity-100 active:scale-95 transition-all flex items-center gap-0.5 cursor-pointer"
              >
                <span>转入零钱通，能赚又能花</span>
                <ChevronRight className="w-4 h-4 stroke-[2]" />
              </button>
            </div>

            {/* 底部单按钮：仅充值（已去掉提现） */}
            <div className="w-full max-w-[200px] mt-12">
              <button
                type="button"
                onClick={() => {
                  setWalletAmountInput('');
                  setRechargeModalOpen(true);
                }}
                className="w-full h-11 rounded-2xl text-[15px] font-semibold transition-all active:scale-[0.98] shadow-sm cursor-pointer"
                style={primaryBtnStyle}
              >
                充值
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========== 3. 零钱通详情页（无更多产品、无定时转入、无右上角三点） ========== */}
      {page === 'lingqiantong' && (
        <div
          data-ui-component="walletLqtHeader"
          className="flex flex-col flex-1 min-h-0 overflow-y-auto transition-all"
          style={{
            ...lqtHeaderStyle.surfaceStyle,
            color: lqtHeaderStyle.textColor,
          }}
        >
          {/* 顶栏：仅返回 */}
          <div className="h-13 px-3 flex items-center justify-between shrink-0">
            <button
              type="button"
              onClick={handleBack}
              className="p-2 -ml-1 rounded-xl hover:bg-black/5 active:scale-95 transition-all cursor-pointer"
              aria-label="返回上一页"
            >
              <ChevronLeft className="w-6 h-6 stroke-[2]" />
            </button>
          </div>

          {/* 顶部图标与标题 */}
          <div className="flex flex-col items-center pt-2 pb-6 text-center shrink-0">
            <LingqiantongEmblem
              className="w-15 h-15"
              bgColor={colorWithAlpha(safeAccentHex, 0.8)}
              iconColor={emblemIcon}
            />
            <div className="text-[19px] font-bold mt-3 tracking-wide">零钱通</div>
            <div className="mt-1.5 text-[12px] opacity-70 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>资金安全保障中</span>
            </div>
          </div>

          {/* 余额主卡片 */}
          <div className="px-4 pb-8 flex-1">
            <div
              data-ui-component="walletLqtCard"
              className="shadow-md transition-all space-y-6"
              style={{
                ...lqtCardStyle.boxStyle,
                color: lqtCardStyle.textColor,
              }}
            >
              <div className="text-center space-y-1.5 pt-1">
                <div className="text-[13px] opacity-70 font-medium">账户余额</div>
                <div className="text-[38px] font-bold tracking-tight tabular-nums leading-none flex items-baseline justify-center gap-1">
                  <span className="text-[22px] font-bold">¥</span>
                  <span>{lqtState.balance.toFixed(2)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setLqtTxOpen(true)}
                  className="inline-block pt-1 text-[13px] font-semibold opacity-75 hover:opacity-100 underline underline-offset-4 decoration-current/30 cursor-pointer"
                >
                  资金明细
                </button>
              </div>

              {/* 双列指标：左 7日年化收益率（点击直接填利率）/ 右 累计收益（仅每天利润） */}
              <div className="grid grid-cols-2 divide-x divide-current/12 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setRateDraft(lqtState.annualYieldPct.toFixed(4));
                    setLqtRateModalOpen(true);
                  }}
                  className="flex flex-col items-center text-center pr-2 space-y-1.5 cursor-pointer hover:opacity-80 active:scale-[0.98] transition-all"
                >
                  <div className="text-[12px] opacity-65 flex items-center gap-0.5">
                    <span>7日年化收益率</span>
                    <ChevronRight className="w-3 h-3" />
                  </div>
                  <div className="text-[20px] font-bold tabular-nums leading-tight">
                    {lqtState.annualYieldPct.toFixed(4)}%
                  </div>
                  <div className="text-[10.5px] opacity-55">点击修改利率</div>
                </button>

                <button
                  type="button"
                  onClick={() => setLqtYieldOpen(true)}
                  className="flex flex-col items-center text-center pl-2 space-y-1.5 cursor-pointer hover:opacity-80 active:scale-[0.98] transition-all"
                >
                  <div className="text-[12px] opacity-65 flex items-center gap-0.5">
                    <span>累计收益</span>
                    <ChevronRight className="w-3 h-3" />
                  </div>
                  <div className="text-[20px] font-bold tabular-nums leading-tight">
                    ¥ {lqtState.totalEarnings.toFixed(2)}
                  </div>
                  <div className="text-[10.5px] opacity-60 tabular-nums">
                    昨日 ¥ {lqtState.yesterdayEarnings.toFixed(2)}
                  </div>
                </button>
              </div>

              {/* 转出 / 转入按钮（自适应背景配色，无黄色和绿色） */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setLqtAmountInput('');
                    setLqtActionModal('withdraw');
                  }}
                  className="h-11 rounded-2xl text-[15px] font-bold transition-all active:scale-[0.98] cursor-pointer"
                  style={secondaryBtnStyle}
                >
                  转出
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLqtAmountInput('');
                    setLqtActionModal('deposit');
                  }}
                  className="h-11 rounded-2xl text-[15px] font-bold transition-all active:scale-[0.98] shadow-sm cursor-pointer"
                  style={primaryBtnStyle}
                >
                  转入
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========== 4. 统一账单页面（完全统计零钱 + 零钱通，内部划转不加不减） ========== */}
      {page === 'bills' && (
        <div
          data-ui-component="walletLingqianPage"
          className="flex flex-col flex-1 min-h-0 transition-all"
          style={{
            ...lingqianPageStyle.surfaceStyle,
            color: lingqianPageStyle.textColor,
          }}
        >
          {/* 顶栏 */}
          <div className="h-13 px-3 flex items-center justify-between shrink-0 border-b border-current/10">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleBack}
                className="flex items-center gap-0.5 px-2 py-1.5 -ml-1 rounded-xl hover:bg-black/5 active:scale-95 transition-all cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5 stroke-[2]" />
                <span className="text-xs font-semibold">返回</span>
              </button>
              <div className="w-[1px] h-4 bg-current opacity-20 mx-0.5" />
              <h2 className="font-bold text-sm">账单</h2>
            </div>

            {transactions.length > 0 && onClearTransactions && (
              confirmClearTx ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      onClearTransactions();
                      setConfirmClearTx(false);
                      showToast('已清空账单');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-medium cursor-pointer"
                  >
                    确认清空
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearTx(false)}
                    className="px-2 py-1 rounded-lg bg-black/10 text-[11px] cursor-pointer"
                  >
                    取消
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearTx(true)}
                  className="px-2.5 py-1 rounded-xl text-xs font-medium text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                >
                  清空
                </button>
              )
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
            {/* 汇总统计卡 */}
            <div
              data-ui-component="walletLqtCard"
              className="shadow-sm space-y-3"
              style={{
                ...lqtCardStyle.boxStyle,
                padding: '14px 16px',
                color: lqtCardStyle.textColor,
              }}
            >
              <div className="grid grid-cols-2 divide-x divide-current/12 text-center">
                <div>
                  <div className="text-[11px] opacity-65">总支出</div>
                  <div className="text-[20px] font-extrabold font-mono tabular-nums mt-0.5">
                    ¥ {billStats.totalExpense.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] opacity-65">总收入</div>
                  <div className="text-[20px] font-extrabold font-mono tabular-nums mt-0.5">
                    ¥ {billStats.totalIncome.toFixed(2)}
                  </div>
                </div>
              </div>
              <div className="text-[10.5px] opacity-60 text-center">
                已包含零钱与零钱通的全部收支 · 零钱与零钱通互转 {billStats.internalCount} 笔（不加不减）
              </div>
            </div>

            {/* 筛选标签 */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {([
                { id: 'all' as const, label: '全部' },
                { id: 'income' as const, label: '收入' },
                { id: 'expense' as const, label: '支出' },
                { id: 'internal' as const, label: '内部划转' },
              ]).map(f => {
                const active = billFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setBillFilter(f.id)}
                    className="px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 cursor-pointer transition-all"
                    style={active ? primaryBtnStyle : secondaryBtnStyle}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>

            {/* 账单列表 */}
            <div
              data-ui-component="walletLqtCard"
              className="shadow-sm divide-y divide-current/10"
              style={{
                ...lqtCardStyle.boxStyle,
                padding: '6px 14px',
                color: lqtCardStyle.textColor,
              }}
            >
              {filteredBills.length === 0 ? (
                <div className="text-center py-10 text-xs opacity-55">暂无账单记录</div>
              ) : (
                filteredBills.map(tx => {
                  const isInternal = isInternalTransferTx(tx);
                  const isIncome = !isInternal && tx.amount > 0;
                  const isRefund = tx.title.includes('退回');
                  return (
                    <div key={tx.id} className="py-3 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 border border-white/40"
                          style={{
                            backgroundColor: colorWithAlpha('#ffffff', 0.35),
                          }}
                        >
                          {isInternal ? (
                            <ArrowLeftRight className="w-3.5 h-3.5 opacity-75" />
                          ) : isRefund ? (
                            <RotateCcw className="w-3.5 h-3.5 opacity-80" />
                          ) : isIncome ? (
                            <ArrowDownLeft className="w-3.5 h-3.5 opacity-85" />
                          ) : (
                            <ArrowUpRight className="w-3.5 h-3.5 opacity-85" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{tx.title}</div>
                          <div className="text-[10px] opacity-55 mt-0.5 flex items-center gap-1.5 flex-wrap">
                            <span>{new Date(tx.timestamp).toLocaleString()}</span>
                            {isInternal && <span>· 内部划转（不加不减）</span>}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`font-mono font-bold tabular-nums ${
                            isInternal ? 'opacity-65' : ''
                          }`}
                        >
                          {isInternal
                            ? `¥${Math.abs(tx.amount).toFixed(2)}`
                            : isIncome
                            ? `+¥${tx.amount.toFixed(2)}`
                            : `-¥${Math.abs(tx.amount).toFixed(2)}`}
                        </span>
                        {onDeleteTransaction && (
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteTransaction(tx.id);
                              showToast('已删除该条账单');
                            }}
                            className="p-1 rounded-lg opacity-50 hover:opacity-100 hover:text-rose-500 cursor-pointer"
                            aria-label="删除账单"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========== 弹框：零钱充值 ========== */}
      {rechargeModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-3"
          onClick={() => setRechargeModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white/90 backdrop-blur-2xl border border-white/80 p-5 shadow-2xl space-y-4 animate-fade-in text-slate-800"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">零钱充值</h3>
              <button
                type="button"
                onClick={() => setRechargeModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-slate-500">
              当前零钱余额：<span className="font-mono font-bold text-slate-800">¥ {balance.toFixed(2)}</span>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {[52, 100, 520, 1314].map(amt => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => handleRecharge(amt)}
                  className="py-2 rounded-xl border border-slate-200/80 bg-white/75 hover:bg-slate-100 text-slate-800 font-bold text-xs transition-colors cursor-pointer font-mono"
                >
                  +¥{amt}
                </button>
              ))}
            </div>

            <input
              type="number"
              min={0.01}
              step={0.01}
              placeholder="输入充值金额..."
              value={walletAmountInput}
              onChange={e => setWalletAmountInput(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 font-mono outline-none focus:border-slate-500"
            />

            <button
              type="button"
              onClick={() => handleRecharge(parseFloat(walletAmountInput) || 0)}
              disabled={!walletAmountInput || parseFloat(walletAmountInput) <= 0}
              className="w-full py-2.5 rounded-2xl font-bold text-sm disabled:opacity-45 cursor-pointer transition-all"
              style={primaryBtnStyle}
            >
              确认充值
            </button>
          </div>
        </div>
      )}

      {/* ========== 弹框：零钱明细（只记录零钱的加和减） ========== */}
      {walletTxOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-3"
          onClick={() => setWalletTxOpen(false)}
        >
          <div
            className="w-full max-w-sm max-h-[76dvh] rounded-3xl bg-white/92 backdrop-blur-2xl border border-white/80 p-4 shadow-2xl flex flex-col space-y-3 text-slate-800"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200/70 pb-2.5 shrink-0">
              <div>
                <h3 className="text-sm font-bold">零钱明细</h3>
                <div className="text-[10.5px] text-slate-500">仅记录零钱本身的加减变动</div>
              </div>
              <button
                type="button"
                onClick={() => setWalletTxOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto min-h-0">
              {lingqianOnlyRecords.length === 0 ? (
                <div className="text-center py-10 text-xs text-slate-400">暂无零钱变动记录</div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {lingqianOnlyRecords.map(({ tx, delta }) => {
                    const isAdd = delta > 0;
                    return (
                      <div key={tx.id} className="py-2.5 flex items-center justify-between text-xs">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800 truncate">{tx.title}</div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {new Date(tx.timestamp).toLocaleString()}
                          </div>
                        </div>
                        <span className="font-mono font-bold tabular-nums shrink-0 ml-2 text-slate-800">
                          {isAdd ? `+¥${delta.toFixed(2)}` : `-¥${Math.abs(delta).toFixed(2)}`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========== 弹框：零钱通转入 / 转出 ========== */}
      {lqtActionModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-3"
          onClick={() => setLqtActionModal(null)}
        >
          <form
            onSubmit={handleSubmitLqtTransfer}
            className="w-full max-w-sm rounded-3xl bg-white/90 backdrop-blur-2xl border border-white/80 p-5 shadow-2xl space-y-4 animate-fade-in text-slate-800"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {lqtActionModal === 'deposit' ? '转入零钱通' : '转出到零钱'}
              </h3>
              <button
                type="button"
                onClick={() => setLqtActionModal(null)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>
                {lqtActionModal === 'deposit'
                  ? `可用零钱：¥${balance.toFixed(2)}`
                  : `零钱通余额：¥${lqtState.balance.toFixed(2)}`}
              </span>
              <button
                type="button"
                onClick={() =>
                  setLqtAmountInput(
                    (lqtActionModal === 'deposit' ? balance : lqtState.balance).toFixed(2)
                  )
                }
                className="font-semibold text-slate-700 hover:underline cursor-pointer"
              >
                全部{lqtActionModal === 'deposit' ? '转入' : '转出'}
              </button>
            </div>

            <input
              type="number"
              min={0.01}
              step={0.01}
              value={lqtAmountInput}
              onChange={e => setLqtAmountInput(e.target.value)}
              placeholder={lqtActionModal === 'deposit' ? '输入转入金额（元）' : '输入转出金额（元）'}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-mono text-slate-900 outline-none focus:border-slate-500"
            />

            {lqtActionModal === 'deposit' && (
              <div className="grid grid-cols-4 gap-2">
                {[100, 500, 1000, 5000].map(amt => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setLqtAmountInput(String(amt))}
                    className="py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-mono font-semibold text-slate-700 cursor-pointer"
                  >
                    ¥{amt}
                  </button>
                ))}
              </div>
            )}

            <div className="text-[10.5px] text-slate-500">
              零钱与零钱通之间划转仅记录于各自明细，账单中不加不减。
            </div>

            <button
              type="submit"
              disabled={!lqtAmountInput || parseFloat(lqtAmountInput) <= 0}
              className="w-full py-2.5 rounded-2xl font-bold text-sm disabled:opacity-45 cursor-pointer transition-all"
              style={primaryBtnStyle}
            >
              {lqtActionModal === 'deposit' ? '确认转入' : '确认转出'}
            </button>
          </form>
        </div>
      )}

      {/* ========== 弹框：零钱通资金明细（仅零钱通加减） ========== */}
      {lqtTxOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-3"
          onClick={() => setLqtTxOpen(false)}
        >
          <div
            className="w-full max-w-sm max-h-[76dvh] rounded-3xl bg-white/92 backdrop-blur-2xl border border-white/80 p-4 shadow-2xl flex flex-col space-y-3 text-slate-800"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200/70 pb-2.5 shrink-0">
              <div>
                <h3 className="text-sm font-bold">资金明细</h3>
                <div className="text-[10.5px] text-slate-500">仅记录零钱通自身的资金加减</div>
              </div>
              <button
                type="button"
                onClick={() => setLqtTxOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto min-h-0">
              {lqtState.transactions.length === 0 ? (
                <div className="text-center py-10 text-xs text-slate-400">暂无零钱通资金变动</div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {lqtState.transactions.map(item => (
                    <div key={item.id} className="py-2.5 flex items-center justify-between text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 truncate">{item.title}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {new Date(item.timestamp).toLocaleString()}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 ml-2">
                        <span className="font-mono font-bold tabular-nums text-slate-800">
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
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========== 弹框：累计收益（仅记录零钱通每天利润） ========== */}
      {lqtYieldOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-3"
          onClick={() => setLqtYieldOpen(false)}
        >
          <div
            className="w-full max-w-sm max-h-[76dvh] rounded-3xl bg-white/92 backdrop-blur-2xl border border-white/80 p-4 shadow-2xl flex flex-col space-y-3 text-slate-800"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200/70 pb-2.5 shrink-0">
              <div>
                <h3 className="text-sm font-bold">累计收益</h3>
                <div className="text-[10.5px] text-slate-500">
                  仅记录每日收益 · 累计 ¥{lqtState.totalEarnings.toFixed(2)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLqtYieldOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto min-h-0">
              {dailyYieldRecords.length === 0 ? (
                <div className="text-center py-10 text-xs text-slate-400">暂无每日收益记录</div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {dailyYieldRecords.map(item => (
                    <div key={item.id} className="py-2.5 flex items-center justify-between text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 truncate">{item.title}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {new Date(item.timestamp).toLocaleDateString()}
                        </div>
                      </div>
                      <span className="font-mono font-bold tabular-nums shrink-0 ml-2 text-slate-800">
                        +¥{item.amount.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========== 弹框：修改七日年化收益率（仅填利率） ========== */}
      {lqtRateModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-3"
          onClick={() => setLqtRateModalOpen(false)}
        >
          <form
            onSubmit={handleCommitRate}
            className="w-full max-w-sm rounded-3xl bg-white/90 backdrop-blur-2xl border border-white/80 p-5 shadow-2xl space-y-4 animate-fade-in text-slate-800"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">修改7日年化收益率</h3>
              <button
                type="button"
                onClick={() => setLqtRateModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white">
              <input
                type="number"
                min={0}
                max={50}
                step={0.0001}
                autoFocus
                value={rateDraft}
                onChange={e => setRateDraft(e.target.value)}
                className="flex-1 text-base font-mono font-bold text-slate-900 bg-transparent outline-none"
                placeholder="输入年化收益率"
              />
              <span className="text-sm font-mono font-semibold text-slate-500">%</span>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-2xl font-bold text-sm cursor-pointer transition-all"
              style={primaryBtnStyle}
            >
              保存利率
            </button>
          </form>
        </div>
      )}

      {/* 轻提示 */}
      {toast && (
        <div className="fixed bottom-12 left-1/2 -translate-x-1/2 z-[60] px-4 py-2 rounded-full bg-slate-900/90 text-white text-xs font-medium shadow-lg flex items-center gap-1.5 whitespace-nowrap max-w-[90vw] truncate">
          <CheckCircle2 className="w-3.5 h-3.5 text-white shrink-0" />
          <span className="truncate">{toast}</span>
        </div>
      )}
    </div>
  );
};
