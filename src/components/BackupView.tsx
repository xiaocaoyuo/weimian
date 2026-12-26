import React from 'react';
import { AppState, BackupExportSelection, ThemeColors } from '../types';
import { ArrowLeft, Download, Upload, Trash2, HardDrive, CheckCircle, AlertTriangle, Database, MessageSquareOff, CloudUpload, KeyRound, Copy, Link2 } from 'lucide-react';
import {
  DEFAULT_BACKUP_SELECTION,
  exportBackup,
  buildSelectiveBackupPayloadAsync,
  importSelectiveBackupData,
  restoreAllPluginBackupData,
  getStorageMetrics,
  getDefaultState,
  getRealStorageQuota,
  clearAllAppStorage,
  saveAppStateAsync,
} from '../utils/storage';
import { copyTextToClipboard } from '../utils/deviceTransfer';
import { resolveThemeBars } from '../utils/themeStyle';
import { useBackHandler } from '../utils/backNav';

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
  const [selection, setSelection] = React.useState<BackupExportSelection>({ ...DEFAULT_BACKUP_SELECTION });
  const [clearConfirmOpen, setClearConfirmOpen] = React.useState<'none' | 'chats' | 'all'>('none');
  const [clearAllChecked, setClearAllChecked] = React.useState(false);
  useBackHandler(clearConfirmOpen !== 'none', () => {
    setClearConfirmOpen('none');
    setClearAllChecked(false);
  }, 100);
  const [feedbackMsg, setFeedbackMsg] = React.useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [exporting, setExporting] = React.useState(false);
  const [lastExportResult, setLastExportResult] = React.useState<string>('');
  const [relayGenerating, setRelayGenerating] = React.useState(false);
  const [relayRestoring, setRelayRestoring] = React.useState(false);
  const [relayCodeInfo, setRelayCodeInfo] = React.useState<{ code: string; expiresAt: number } | null>(null);
  const [restoreCodeInput, setRestoreCodeInput] = React.useState('');
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const feedbackTimerRef = React.useRef<number | null>(null);
  const bars = resolveThemeBars(theme || state.theme);

  const BACKUP_MODULE_ITEMS: { key: Exclude<keyof BackupExportSelection, 'all'>; label: string }[] = [
    { key: 'charactersAndChats', label: '角色与聊天记录' },
    { key: 'worldBook', label: '世界书' },
    { key: 'presets', label: '采样与破限预设' },
    { key: 'theme', label: '外观美化' },
    { key: 'apiAndVoice', label: '接口与语音配置' },
    { key: 'memories', label: '长期记忆' },
    { key: 'bootSplash', label: '开机动画配置' },
  ];

  const hasAnySelected =
    selection.all || BACKUP_MODULE_ITEMS.some(item => selection[item.key]);

  const toggleAllSelection = (checked: boolean) => {
    setSelection({
      all: checked,
      worldBook: checked,
      presets: checked,
      theme: checked,
      apiAndVoice: checked,
      memories: checked,
      bootSplash: checked,
      charactersAndChats: checked,
    });
  };

  const toggleSingleSelection = (key: Exclude<keyof BackupExportSelection, 'all'>) => {
    setSelection(prev => {
      const next = { ...prev, [key]: !prev[key] };
      const allChecked = BACKUP_MODULE_ITEMS.every(item => next[item.key]);
      return { ...next, all: allChecked };
    });
  };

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
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const { nextState, importedModules } = importSelectiveBackupData(state, parsed);
      const pluginRestored = await restoreAllPluginBackupData(parsed.pluginData);
      onRestoreState(nextState);
      const summary = [...importedModules, ...pluginRestored];
      showFeedback('success', `已导入并还原：${summary.join('、')}`);
    } catch {
      showFeedback('error', '导入失败，请检查备份文件是否为合法的 JSON 格式。');
    }
    e.target.value = '';
  };

  const handleGenerateRelayCode = async () => {
    setRelayGenerating(true);
    try {
      // 6 位转移码始终全量打包所有应用数据 + 库内全部插件数据
      let { filename, payload } = await buildSelectiveBackupPayloadAsync(state, true, {
        includeRingtones: true,
        maxRingtoneBytes: 10 * 1024 * 1024,
      });
      let bodyStr = JSON.stringify({ filename, payload });
      let skippedRingtonesNote = '';
      if (bodyStr.length > 42 * 1024 * 1024) {
        const retry = await buildSelectiveBackupPayloadAsync(state, true, {
          includeRingtones: false,
        });
        filename = retry.filename;
        payload = retry.payload;
        bodyStr = JSON.stringify({ filename, payload });
        skippedRingtonesNote = '（体积较大，已自动略过自定义铃声音频，其余库插件数据均已包含）';
      }
      const res = await fetch('/api/backup/relay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bodyStr,
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        code?: string;
        expiresAt?: number;
        error?: string;
      };
      if (!res.ok || !json.code) {
        throw new Error(json.error || `生成失败 (HTTP ${res.status})`);
      }
      setRelayCodeInfo({ code: json.code, expiresAt: json.expiresAt || Date.now() + 15 * 60 * 1000 });
      showFeedback('success', `已全量生成 6 位转移码：${json.code}（含库内插件数据，15 分钟内有效）${skippedRingtonesNote}`);
    } catch (err) {
      showFeedback('error', err instanceof Error ? err.message : '生成转移码失败');
    } finally {
      setRelayGenerating(false);
    }
  };

  const handleRestoreByRelayCode = async () => {
    const cleanCode = restoreCodeInput.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(cleanCode)) {
      showFeedback('error', '请输入正确的 6 位字母/数字转移码');
      return;
    }
    setRelayRestoring(true);
    try {
      const res = await fetch(`/api/backup/relay/${encodeURIComponent(cleanCode)}`);
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        data?: unknown;
        error?: string;
      };
      if (!res.ok || !json.data) {
        throw new Error(json.error || `还原失败 (HTTP ${res.status})`);
      }
      const rawData = json.data as Record<string, unknown>;
      const { nextState, importedModules } = importSelectiveBackupData(state, rawData);
      const pluginRestored = await restoreAllPluginBackupData(rawData.pluginData);
      onRestoreState(nextState);
      setRestoreCodeInput('');
      const summary = [...importedModules, ...pluginRestored];
      showFeedback('success', `已通过转移码成功还原：${summary.join('、')}`);
    } catch (err) {
      showFeedback('error', err instanceof Error ? err.message : '转移码还原失败');
    } finally {
      setRelayRestoring(false);
    }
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

        {/* 勾选导出备份与导入备份 */}
        <div className="p-4 rounded-3xl bg-white/68 backdrop-blur-xl border border-white/80 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-slate-700">备份与导出（按需勾选导出内容）</h3>
            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-purple-700 cursor-pointer">
              <input
                type="checkbox"
                checked={selection.all}
                onChange={e => toggleAllSelection(e.target.checked)}
                className="w-3.5 h-3.5 accent-purple-600 cursor-pointer"
              />
              <span>全部导出</span>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {BACKUP_MODULE_ITEMS.map(item => (
              <label
                key={item.key}
                className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-xs cursor-pointer transition-colors ${
                  selection[item.key]
                    ? 'bg-purple-50/75 border-purple-200 text-slate-800 font-medium'
                    : 'bg-white/65 border-slate-200/80 text-slate-500'
                }`}
              >
                <input
                  type="checkbox"
                  checked={selection[item.key]}
                  onChange={() => toggleSingleSelection(item.key)}
                  className="w-3.5 h-3.5 accent-purple-600 cursor-pointer shrink-0"
                />
                <span className="truncate">{item.label}</span>
              </label>
            ))}
          </div>

          <p className="text-[11px] text-slate-500">
            勾选「全部导出」时，会自动包含库里全部插件数据（小说阅读器书籍与进度、塔罗牌面与记录、共写故事、浏览器书签/历史、防晕车配置、插件锁状态、工具排序与本地铃声）。
          </p>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              disabled={exporting || !hasAnySelected}
              onClick={async () => {
                setExporting(true);
                try {
                  const res = await exportBackup(state, selection);
                  setLastExportResult(res.detail);
                  showFeedback(res.ok ? 'success' : 'error', res.detail);
                } finally {
                  setExporting(false);
                }
              }}
              className="p-3 rounded-xl border border-slate-200 hover:border-purple-300 hover:bg-purple-50/40 text-left transition-all group cursor-pointer disabled:opacity-50"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 group-hover:text-purple-700">
                <Download className="w-4 h-4 text-purple-600" />
                {exporting ? '正在导出...' : '导出备份'}
              </div>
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
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 group-hover:text-purple-700">
                <Upload className="w-4 h-4 text-purple-600" />
                导入备份
              </div>
            </button>
          </div>

          {lastExportResult && (
            <div className="px-3 py-2 rounded-xl bg-slate-50/90 border border-slate-200/80 text-[11px] text-slate-600 break-all leading-relaxed">
              最近导出：{lastExportResult}
            </div>
          )}
        </div>

        {/* 换包 / 无损迁移救援（6位转移码） */}
        <div className="p-4 rounded-3xl bg-white/68 backdrop-blur-xl border border-white/80 shadow-sm space-y-3">
          <div className="flex items-center gap-1.5">
            <CloudUpload className="w-4 h-4 text-sky-600" />
            <h3 className="text-xs font-semibold text-slate-700">6 位云端转移码（全量含库插件数据）</h3>
          </div>

          <button
            type="button"
            disabled={relayGenerating}
            onClick={handleGenerateRelayCode}
            className="w-full py-2.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 shadow-xs"
          >
            <CloudUpload className="w-4 h-4" />
            <span>{relayGenerating ? '正在全量上传打包中...' : '生成 6 位云端转移码（全量含库插件）'}</span>
          </button>

          {relayCodeInfo && (
            <div className="p-3 rounded-2xl bg-sky-50/90 border border-sky-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] text-sky-700">你的 6 位转移码（15 分钟内有效）</div>
                  <div className="text-xl font-mono font-bold tracking-[0.22em] text-sky-900 mt-0.5 select-all">
                    {relayCodeInfo.code}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void copyTextToClipboard(relayCodeInfo.code, `已复制转移码：${relayCodeInfo.code}`)}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-sky-200 text-sky-700 text-[11px] font-medium flex items-center gap-1 cursor-pointer hover:bg-sky-100/60"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>复制</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const dlUrl = `${window.location.origin}/api/backup/relay/${relayCodeInfo.code}?download=1`;
                      void copyTextToClipboard(dlUrl, '已复制下载直链，粘贴到手机浏览器打开即可下载备份文件');
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-sky-200 text-sky-700 text-[11px] font-medium flex items-center gap-1 cursor-pointer hover:bg-sky-100/60"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>下载链</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <div className="relative flex-1">
              <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                maxLength={6}
                value={restoreCodeInput}
                onChange={e => setRestoreCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder="输入 6 位转移码还原数据"
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono tracking-widest uppercase outline-none focus:border-sky-400"
              />
            </div>
            <button
              type="button"
              disabled={relayRestoring || restoreCodeInput.trim().length !== 6}
              onClick={handleRestoreByRelayCode}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-45 shrink-0"
            >
              {relayRestoring ? '还原中...' : '立即还原'}
            </button>
          </div>
        </div>

        {/* 清理与重置区 */}
        <div className="p-4 rounded-3xl bg-white/68 backdrop-blur-xl border border-white/80 shadow-sm space-y-3">
          <h3 className="text-xs font-semibold text-slate-700">数据清理区</h3>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setClearAllChecked(false);
                setClearConfirmOpen('chats');
              }}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-200/80 text-xs font-medium transition-colors cursor-pointer"
            >
              <MessageSquareOff className="w-3.5 h-3.5" />
              <span>清空聊天记录</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setClearAllChecked(false);
                setClearConfirmOpen('all');
              }}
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
                : '此操作将清除当前浏览器内的所有聊天记录、长期记忆、自定义人设卡、相册、API 设置与世界书，且无法撤销。'}
            </p>
            {clearConfirmOpen === 'all' && (
              <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={clearAllChecked}
                  onChange={e => setClearAllChecked(e.target.checked)}
                  className="w-4 h-4 accent-rose-600 shrink-0 cursor-pointer"
                />
                <span>我已知晓此操作无法恢复，仍要清空全部数据</span>
              </label>
            )}
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setClearConfirmOpen('none');
                  setClearAllChecked(false);
                }}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                disabled={clearConfirmOpen === 'all' && !clearAllChecked}
                onClick={clearConfirmOpen === 'chats' ? handleClearChatsOnly : handleClearAll}
                className={`px-4 py-2 rounded-xl text-white font-medium text-xs shadow-md cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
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
