import React from 'react';
import { AppState, ThemeColors } from '../types';
import { ArrowLeft, Download, Upload, Trash2, HardDrive, CheckCircle, AlertTriangle, Database, MessageSquareOff } from 'lucide-react';
import {
  exportBackup,
  importBackupFromFile,
  getStorageMetrics,
  getDefaultState,
  getRealStorageQuota,
  clearAllAppStorage,
  saveAppStateAsync,
} from '../utils/storage';
import { resolveThemeBars } from '../utils/themeStyle';

function formatCapacity(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '10+ GB';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

interface Props {
  state: AppState;
  theme?: ThemeColors;
  onRestoreState: (state: AppState) => void;
  onClose: () => void;
}

export const BackupView: React.FC<Props> = ({ state, theme, onRestoreState, onClose }) => {
  const [metrics, setMetrics] = React.useState(getStorageMetrics(state));
  const [quotaInfo, setQuotaInfo] = React.useState<{
    usageBytes: number;
    quotaBytes: number;
    persisted: boolean;
    engine: 'indexeddb' | 'localstorage';
  } | null>(null);
  const [includeApiConfig, setIncludeApiConfig] = React.useState(true);
  const [clearConfirmOpen, setClearConfirmOpen] = React.useState<'none' | 'chats' | 'all'>('none');
  const [feedbackMsg, setFeedbackMsg] = React.useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [exporting, setExporting] = React.useState(false);
  const [lastExportResult, setLastExportResult] = React.useState<string>('');
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const feedbackTimerRef = React.useRef<number | null>(null);
  const bars = resolveThemeBars(theme || state.theme);

  React.useEffect(() => {
    setMetrics(getStorageMetrics(state));
    void getRealStorageQuota().then(setQuotaInfo);
  }, [state]);

  React.useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const showFeedback = (type: 'success' | 'error', text: string) => {
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    setFeedbackMsg({ type, text });
    feedbackTimerRef.current = window.setTimeout(() => setFeedbackMsg(null), 8000);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const restored = await importBackupFromFile(file);
      onRestoreState(restored);
      showFeedback('success', '备份数据已全部成功还原！');
    } catch {
      showFeedback('error', '导入失败，请检查备份文件是否为合法的 JSON 格式。');
    }
    e.target.value = '';
  };

  const handleClearChatsOnly = () => {
    const cleared: AppState = {
      ...state,
      messages: [],
      characters: (state.characters || []).map(c => ({
        ...c,
        lastMessage: '',
        lastMessageTime: undefined,
      })),
      groups: (state.groups || []).map(g => ({
        ...g,
        lastMessage: '',
        lastMessageTime: undefined,
      })),
    };
    onRestoreState(cleared);
    setClearConfirmOpen('none');
    showFeedback('success', '已清空所有角色和群聊的聊天记录，人设卡、记忆与配置均完整保留。');
  };

  const handleClearAll = async () => {
    const fresh = getDefaultState();
    await clearAllAppStorage();
    await saveAppStateAsync(fresh);
    onRestoreState(fresh);
    setClearConfirmOpen('none');
    showFeedback('success', '已成功清空本设备中的所有数据，已恢复默认状态。');
  };

  return (
    <div className="flex flex-col h-full bg-transparent text-slate-800">
      {/* 顶栏 */}
      <div
        className="h-13 px-3 flex items-center justify-between sticky top-0 z-10 transition-colors"
        style={bars.topNavStyle}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-0.5 px-2 py-1.5 -ml-1 rounded-xl hover:bg-white/40 active:scale-95 transition-all cursor-pointer"
            style={{ color: bars.navTextColor }}
          >
            <ArrowLeft className="w-5 h-5 stroke-[2.2]" />
            <span className="text-xs font-semibold">返回</span>
          </button>
          <div className="w-[1px] h-4 bg-slate-200 mx-0.5" />
          <Database className="w-4 h-4 text-purple-600" />
          <h2 className="font-bold text-sm" style={{ color: bars.navTextColor }}>数据与系统备份</h2>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {feedbackMsg && (
          <div
            className={`p-3 rounded-xl text-xs flex items-center gap-2 border ${
              feedbackMsg.type === 'success'
                ? 'bg-sky-50 text-sky-800 border-sky-200'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            }`}
          >
            <CheckCircle className="w-4 h-4 shrink-0" />
            <span>{feedbackMsg.text}</span>
          </div>
        )}

        {/* 存储容量看板 */}
        <div className="p-4 rounded-3xl bg-white/68 backdrop-blur-xl border border-white/80 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <HardDrive className="w-4 h-4 text-purple-600" />
              当前本地存储占用
            </span>
            <span className="text-xs font-mono font-bold text-purple-600">
              {metrics.formattedSize}
              {quotaInfo && quotaInfo.quotaBytes > 0 ? ` / ${formatCapacity(quotaInfo.quotaBytes)}` : ''}
            </span>
          </div>

          <div className="px-3 py-2 rounded-2xl bg-purple-50/75 border border-purple-200/60 text-[11px] text-purple-900 flex items-center justify-between gap-2">
            <span>
              存储引擎：{quotaInfo?.engine === 'indexeddb' ? '手机本地大容量库 (IndexedDB)' : '本地存储'}
              {quotaInfo?.persisted ? ' · 已开启防清理保护' : ''}
            </span>
            <span className="font-mono font-semibold shrink-0">
              可用 {quotaInfo && quotaInfo.quotaBytes > 0 ? formatCapacity(Math.max(0, quotaInfo.quotaBytes - quotaInfo.usageBytes)) : '10+ GB'}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-2 pt-1 text-center">
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-base font-bold text-slate-800 font-mono">{metrics.messageCount}</div>
              <div className="text-[10px] text-slate-400 mt-0.5">条聊天消息</div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-base font-bold text-slate-800 font-mono">{metrics.memoryCount}</div>
              <div className="text-[10px] text-slate-400 mt-0.5">条长期记忆</div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-base font-bold text-slate-800 font-mono">{metrics.worldBookCount}</div>
              <div className="text-[10px] text-slate-400 mt-0.5">个世界设定</div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-base font-bold text-slate-800 font-mono">{metrics.imageCount}</div>
              <div className="text-[10px] text-slate-400 mt-0.5">张本地照片</div>
            </div>
          </div>
        </div>

        {/* 导入与导出 JSON */}
        <div className="p-4 rounded-3xl bg-white/68 backdrop-blur-xl border border-white/80 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-700">全量 JSON 备份与恢复</h3>
          </div>

          <label className="flex items-center gap-2.5 px-3 py-2.5 rounded-2xl bg-white/75 border border-slate-200/80 cursor-pointer">
            <input
              type="checkbox"
              checked={includeApiConfig}
              onChange={e => setIncludeApiConfig(e.target.checked)}
              className="w-4 h-4 accent-purple-600 cursor-pointer shrink-0"
            />
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-800">导出时包含 API、语音与全部采样预设配置</div>
            </div>
          </label>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={exporting}
              onClick={async () => {
                setExporting(true);
                try {
                  const res = await exportBackup(state, includeApiConfig);
                  setLastExportResult(res.detail);
                  showFeedback(res.ok ? 'success' : 'error', res.detail);
                } finally {
                  setExporting(false);
                }
              }}
              className="p-3 rounded-xl border border-slate-200 hover:border-purple-300 hover:bg-purple-50/40 text-left transition-all group cursor-pointer disabled:opacity-60"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 mb-1 group-hover:text-purple-700">
                <Download className="w-4 h-4 text-purple-600" />
                {exporting ? '正在导出...' : '导出全量备份 JSON'}
              </div>
              <p className="text-[10px] text-slate-500 leading-relaxed">
                {includeApiConfig
                  ? '导出聊天、朋友圈、API、世界书、预设、人设与外观等全部数据至 Download/weimian'
                  : '导出聊天、朋友圈、人设、记忆、钱包与世界书等数据（不含 API 密钥）'}
              </p>
            </button>

            <input
              type="file"
              ref={fileInputRef}
              accept=".json"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="p-3 rounded-xl border border-slate-200 hover:border-purple-300 hover:bg-purple-50/40 text-left transition-all group cursor-pointer"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 mb-1 group-hover:text-purple-700">
                <Upload className="w-4 h-4 text-purple-600" />
                导入备份 JSON
              </div>
              <p className="text-[10px] text-slate-500 leading-relaxed">选择历史备份文件，一键还原所有聊天、配置与预设</p>
            </button>
          </div>

          {lastExportResult && (
            <div className="px-3 py-2 rounded-xl bg-slate-50/90 border border-slate-200/80 text-[11px] text-slate-600 break-all leading-relaxed">
              最近导出：{lastExportResult}
            </div>
          )}
        </div>

        {/* 清理与重置区 */}
        <div className="p-4 rounded-3xl bg-white/68 backdrop-blur-xl border border-white/80 shadow-sm space-y-3">
          <h3 className="text-xs font-semibold text-slate-700">数据清理区</h3>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setClearConfirmOpen('chats')}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-200/80 text-xs font-medium transition-colors cursor-pointer"
            >
              <MessageSquareOff className="w-3.5 h-3.5" />
              <span>清空聊天记录</span>
            </button>

            <button
              type="button"
              onClick={() => setClearConfirmOpen('all')}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-rose-50 text-rose-600 hover:bg-rose-100 border border-rose-200/80 text-xs font-medium transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>清空全部数据</span>
            </button>
          </div>
        </div>
      </div>

      {/* 清空二次确认弹窗 */}
      {clearConfirmOpen !== 'none' && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl p-5 shadow-2xl space-y-4">
            <div className={`flex items-center gap-2 font-bold text-sm ${clearConfirmOpen === 'chats' ? 'text-amber-600' : 'text-rose-600'}`}>
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>
                {clearConfirmOpen === 'chats' ? '确定要清空所有角色聊天记录吗？' : '确定要清空全部数据吗？'}
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {clearConfirmOpen === 'chats'
                ? '此操作将只清除所有角色私聊和群聊的对话记录，你的人设卡、长期记忆、世界书、主题和 API 设置都将保留。'
                : '此操作将清除当前浏览器内的所有聊天记录、长期记忆、自定义人设卡、相册、API 设置与世界书。'}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setClearConfirmOpen('none')}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={clearConfirmOpen === 'chats' ? handleClearChatsOnly : handleClearAll}
                className={`px-4 py-2 rounded-xl text-white font-medium text-xs shadow-md cursor-pointer ${
                  clearConfirmOpen === 'chats' ? 'bg-amber-600 hover:bg-amber-700' : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {clearConfirmOpen === 'chats' ? '确认清空聊天记录' : '确认彻底清空'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
