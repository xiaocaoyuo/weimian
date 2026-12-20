import React from 'react';
import {
  X,
  RefreshCw,
  Check,
  Search,
  Loader2,
  BookmarkPlus,
  Trash2,
  ChevronDown,
  ChevronUp,
  Settings,
  Cpu,
  AlertCircle,
} from 'lucide-react';
import { ApiConfig, ApiProviderType, ConnectionProfile, ThemeColors } from '../types';
import {
  fetchAvailableModels,
  getApiModelCacheKey,
  getCachedModelsForApi,
  normalizeApiUrl,
  withCachedModels,
} from '../utils/ai';
import { getModelCallStats } from '../utils/storage';
import { useBackHandler } from '../utils/backNav';
import { colorWithAlpha, resolveComponentStyle } from '../utils/themeStyle';

interface Props {
  open: boolean;
  /** 右->左拖拽打开时的临时位移(0 表示完全展开，>0 表示向右缩回像素) */
  dragOffsetX: number;
  isDraggingOpen: boolean;
  apiConfig: ApiConfig;
  theme?: ThemeColors;
  onUpdateApiConfig: (next: ApiConfig | Partial<ApiConfig>) => void;
  onClose: () => void;
  onOpenApiSettings?: () => void;
}

function getEndpointHost(rawUrl: string): string {
  const s = (rawUrl || '').trim();
  if (!s) return '未填写地址';
  try {
    const withProto = /^https?:\/\//i.test(s) ? s : `https://${s}`;
    return new URL(withProto).host;
  } catch {
    return s.replace(/^https?:\/\//i, '').split('/')[0] || s;
  }
}

export const ChatQuickApiDrawer: React.FC<Props> = ({
  open,
  dragOffsetX,
  isDraggingOpen,
  apiConfig,
  theme,
  onUpdateApiConfig,
  onClose,
  onOpenApiSettings,
}) => {
  const drawerTheme = resolveComponentStyle(theme, 'chatQuickApiDrawer');
  const cardBgBase = drawerTheme.config.bgColor || '#ffffff';
  const cardBorderBase = drawerTheme.config.borderColor || '#e2e8f0';
  const isPureLowAlpha = drawerTheme.config.bgOpacity < 0.35;
  const subCardStyle: React.CSSProperties = {
    backgroundColor: colorWithAlpha(
      cardBgBase,
      Math.min(0.9, isPureLowAlpha ? Math.max(0.08, drawerTheme.config.bgOpacity + 0.06) : Math.min(0.96, drawerTheme.config.bgOpacity + 0.04))
    ),
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: colorWithAlpha(cardBorderBase, Math.max(0.22, drawerTheme.config.borderOpacity * 0.85)),
    color: drawerTheme.textColor,
  };
  const softDividerColor = colorWithAlpha(cardBorderBase, Math.max(0.22, drawerTheme.config.borderOpacity * 0.7));
  const inputSurfaceStyle: React.CSSProperties = {
    backgroundColor: colorWithAlpha(cardBgBase, Math.max(0.18, Math.min(0.92, drawerTheme.config.bgOpacity + 0.08))),
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: colorWithAlpha(cardBorderBase, Math.max(0.28, drawerTheme.config.borderOpacity)),
    color: drawerTheme.textColor,
  };
  const pillBtnStyle: React.CSSProperties = {
    ...drawerTheme.pillButtonStyle,
    color: drawerTheme.textColor,
  };
  const drawerRadius = drawerTheme.config.radiusPx ?? 20;
  const drawerPadX = drawerTheme.config.paddingX ?? 14;
  const drawerPadY = drawerTheme.config.paddingY ?? 12;
  const [modelSearch, setModelSearch] = React.useState('');
  const [fetchingKey, setFetchingKey] = React.useState<string | null>(null);
  const [fetchMsg, setFetchMsg] = React.useState<{ key: string; ok: boolean; text: string } | null>(null);
  const [showEditor, setShowEditor] = React.useState(false);
  const [presetNameInput, setPresetNameInput] = React.useState('');
  const [closingDragX, setClosingDragX] = React.useState(0);
  const closeSwipeRef = React.useRef<{ startX: number; startY: number; active: boolean; locked: boolean } | null>(null);

  useBackHandler(open, onClose, 68);

  React.useEffect(() => {
    if (!open) {
      setClosingDragX(0);
      closeSwipeRef.current = null;
    }
  }, [open]);

  const activeType: ApiProviderType = apiConfig.apiType || 'openai';
  const activeKey = getApiModelCacheKey(apiConfig.chatEndpoint || '', activeType);
  const profiles = Array.isArray(apiConfig.connectionProfiles) ? apiConfig.connectionProfiles : [];

  const activeProfileMatch = profiles.find(
    p =>
      getApiModelCacheKey(p.chatEndpoint, p.apiType || 'openai') === activeKey &&
      (p.apiKey || '') === (apiConfig.apiKey || '')
  );

  const activeModels = React.useMemo(
    () => getCachedModelsForApi(apiConfig, apiConfig.chatEndpoint || '', activeType),
    [apiConfig, activeType]
  );

  const filteredModels = React.useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    if (!q) return activeModels;
    return activeModels.filter(m => m.toLowerCase().includes(q));
  }, [activeModels, modelSearch]);

  const endpointStats = React.useMemo(
    () => getModelCallStats(apiConfig.chatEndpoint || ''),
    [apiConfig.chatEndpoint]
  );

  const handleFetchForTarget = async (endpoint: string, apiKey: string, apiType: ApiProviderType, targetKey: string) => {
    const cleanEndpoint = (endpoint || '').trim();
    if (!cleanEndpoint) {
      setFetchMsg({ key: targetKey, ok: false, text: '请先填写 API 地址' });
      return;
    }
    setFetchingKey(targetKey);
    setFetchMsg(null);
    const res = await fetchAvailableModels(cleanEndpoint, apiKey || '', apiType);
    setFetchingKey(null);
    if (res.success) {
      const updated = withCachedModels(apiConfig, cleanEndpoint, apiType, res.models);
      // 若当前正激活该连接且还没填模型名，自动选中第一个
      const isCurrentTarget = getApiModelCacheKey(cleanEndpoint, apiType) === activeKey;
      const finalCfg: ApiConfig =
        isCurrentTarget && !updated.modelName && res.models.length > 0
          ? { ...updated, modelName: res.models[0] }
          : updated;
      onUpdateApiConfig(finalCfg);
      setFetchMsg({
        key: targetKey,
        ok: true,
        text: `已保存 ${res.models.length} 个模型`,
      });
    } else {
      setFetchMsg({
        key: targetKey,
        ok: false,
        text: res.error || '拉取模型失败',
      });
    }
  };

  const handleSelectProfile = (prof: ConnectionProfile) => {
    const profType = prof.apiType || 'openai';
    const base: ApiConfig = {
      ...apiConfig,
      mode: 'api',
      apiType: profType,
      chatEndpoint: prof.chatEndpoint,
      apiKey: prof.apiKey,
      modelName: prof.modelName,
    };
    const nextCfg: ApiConfig =
      Array.isArray(prof.cachedModels) && prof.cachedModels.length > 0
        ? withCachedModels(base, prof.chatEndpoint, profType, prof.cachedModels)
        : base;
    onUpdateApiConfig(nextCfg);
    setModelSearch('');
    setFetchMsg(null);
  };

  const handleSelectModel = (model: string) => {
    const nextProfiles = profiles.map(p => {
      const sameKey = getApiModelCacheKey(p.chatEndpoint, p.apiType || 'openai') === activeKey;
      const sameAuth = (p.apiKey || '') === (apiConfig.apiKey || '');
      if (sameKey && sameAuth) {
        return { ...p, modelName: model };
      }
      return p;
    });
    onUpdateApiConfig({
      ...apiConfig,
      mode: 'api',
      modelName: model,
      connectionProfiles: nextProfiles,
    });
  };

  const handleSaveCurrentPreset = () => {
    const name =
      presetNameInput.trim() ||
      `${activeType} · ${getEndpointHost(apiConfig.chatEndpoint || '')}`;
    const cached = getCachedModelsForApi(apiConfig, apiConfig.chatEndpoint || '', activeType);
    const existingIdx = profiles.findIndex(p => p.name === name);
    const nextProf: ConnectionProfile = {
      id: existingIdx >= 0 ? profiles[existingIdx].id : `prof_${Date.now()}`,
      name,
      apiType: activeType,
      chatEndpoint: apiConfig.chatEndpoint || '',
      modelName: apiConfig.modelName || '',
      apiKey: apiConfig.apiKey || '',
      ...(cached.length > 0 ? { cachedModels: cached } : {}),
    };
    const nextProfiles =
      existingIdx >= 0
        ? [nextProf, ...profiles.filter((_, i) => i !== existingIdx)]
        : [nextProf, ...profiles];
    onUpdateApiConfig({ ...apiConfig, connectionProfiles: nextProfiles });
    setPresetNameInput('');
    setFetchMsg({ key: '__preset__', ok: true, text: `已保存连接「${name}」` });
  };

  const handleDeleteProfile = (id: string) => {
    onUpdateApiConfig({
      ...apiConfig,
      connectionProfiles: profiles.filter(p => p.id !== id),
    });
  };

  // 左->右滑动关闭抽屉
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    closeSwipeRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      active: false,
      locked: false,
    };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const st = closeSwipeRef.current;
    if (!st || st.locked || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - st.startX;
    const dy = t.clientY - st.startY;
    if (!st.active) {
      if (Math.abs(dy) > 16 && Math.abs(dy) > Math.abs(dx) * 1.2) {
        st.locked = true;
        return;
      }
      if (dx > 12 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        st.active = true;
      } else {
        return;
      }
    }
    setClosingDragX(Math.max(0, dx));
  };

  const handleTouchEnd = () => {
    const st = closeSwipeRef.current;
    closeSwipeRef.current = null;
    if (!st?.active) {
      setClosingDragX(0);
      return;
    }
    if (closingDragX > 72) {
      setClosingDragX(0);
      onClose();
    } else {
      setClosingDragX(0);
    }
  };

  const visible = open || isDraggingOpen;
  if (!visible) return null;

  const translateX = isDraggingOpen
    ? Math.max(0, dragOffsetX)
    : closingDragX > 0
      ? closingDragX
      : 0;
  const backdropOpacity = isDraggingOpen
    ? Math.max(0, Math.min(1, 1 - dragOffsetX / 320))
    : Math.max(0, Math.min(1, 1 - closingDragX / 320));

  return (
    <div
      data-quick-api-drawer="true"
      className="fixed inset-0 z-[75] flex justify-end"
      style={{ pointerEvents: open || isDraggingOpen ? 'auto' : 'none' }}
    >
      {/* 遮罩背景 */}
      <div
        onClick={onClose}
        className="absolute inset-0 bg-slate-900/35 backdrop-blur-[2px]"
        style={{
          opacity: backdropOpacity,
          transition: isDraggingOpen || closingDragX > 0 ? 'none' : 'opacity 220ms ease',
        }}
      />

      {/* 右侧滑出面板（受 chatQuickApiDrawer 自定义美化控制） */}
      <div
        data-ui-component="chatQuickApiDrawer"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        className="relative z-10 h-full w-[88vw] max-w-[360px] shadow-2xl flex flex-col overflow-hidden"
        style={{
          ...drawerTheme.surfaceStyle,
          borderRightWidth: '0px',
          borderTopWidth: '0px',
          borderBottomWidth: '0px',
          borderTopLeftRadius: `${drawerRadius}px`,
          borderBottomLeftRadius: `${drawerRadius}px`,
          borderTopRightRadius: '0px',
          borderBottomRightRadius: '0px',
          color: drawerTheme.textColor,
          transform: `translate3d(${translateX}px, 0, 0)`,
          transition: isDraggingOpen || closingDragX > 0 ? 'none' : 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {/* 顶栏 */}
        <div
          className="flex items-center justify-between shrink-0"
          style={{
            paddingLeft: `${drawerPadX}px`,
            paddingRight: `${drawerPadX}px`,
            paddingTop: `${drawerPadY}px`,
            paddingBottom: `${drawerPadY}px`,
            borderBottom: `1px solid ${softDividerColor}`,
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Cpu className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold leading-tight" style={{ color: drawerTheme.textColor }}>API 与模型</div>
              <div className="text-[10.5px] opacity-70 font-mono truncate">
                {apiConfig.mode === 'api'
                  ? `${activeType} · ${apiConfig.modelName || '未选模型'}`
                  : '本地模式'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer shrink-0 hover:opacity-80"
            style={pillBtnStyle}
            title="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 内容滚动区 */}
        <div
          className="flex-1 overflow-y-auto space-y-4"
          style={{
            paddingLeft: `${drawerPadX}px`,
            paddingRight: `${drawerPadX}px`,
            paddingTop: `${drawerPadY}px`,
            paddingBottom: `${drawerPadY}px`,
          }}
        >
          {/* 模式切换 */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl" style={subCardStyle}>
            <button
              type="button"
              onClick={() => onUpdateApiConfig({ ...apiConfig, mode: 'api' })}
              className={`py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                apiConfig.mode === 'api'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              外部 API
            </button>
            <button
              type="button"
              onClick={() => onUpdateApiConfig({ ...apiConfig, mode: 'local' })}
              className={`py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                apiConfig.mode !== 'api'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              本地模拟
            </button>
          </div>

          {/* 流式 / 非流式输出快捷切换 */}
          <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl" style={subCardStyle}>
            <span className="text-[11px] font-semibold opacity-90 shrink-0">输出模式</span>
            <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg" style={inputSurfaceStyle}>
              <button
                type="button"
                onClick={() => onUpdateApiConfig({ ...apiConfig, streamOutput: true })}
                className={`px-2.5 py-1 rounded-md text-[10.5px] font-medium transition-all cursor-pointer ${
                  apiConfig.streamOutput !== false
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'opacity-70 hover:opacity-100'
                }`}
              >
                流式输出
              </button>
              <button
                type="button"
                onClick={() => onUpdateApiConfig({ ...apiConfig, streamOutput: false })}
                className={`px-2.5 py-1 rounded-md text-[10.5px] font-medium transition-all cursor-pointer ${
                  apiConfig.streamOutput === false
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'opacity-70 hover:opacity-100'
                }`}
              >
                非流式
              </button>
            </div>
          </div>

          {/* 连接切换区 */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold opacity-90">
                已保存连接 ({profiles.length})
              </span>
              <button
                type="button"
                onClick={() => setShowEditor(v => !v)}
                className="text-[11px] text-sky-600 hover:text-sky-500 font-medium flex items-center gap-0.5 cursor-pointer"
              >
                <span>{showEditor ? '收起编辑' : '编辑当前'}</span>
                {showEditor ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>

            {/* 折叠编辑框：直接修改当前 API 地址/Key/模型并存为预设 */}
            {showEditor && (
              <div className="p-2.5 rounded-xl space-y-2" style={subCardStyle}>
                <div className="grid grid-cols-3 gap-1.5">
                  <select
                    value={activeType}
                    onChange={e => onUpdateApiConfig({ ...apiConfig, apiType: e.target.value as ApiProviderType })}
                    className="col-span-1 px-2 py-1.5 rounded-lg text-[11px] outline-none"
                    style={inputSurfaceStyle}
                  >
                    <option value="openai">OpenAI</option>
                    <option value="claude">Claude</option>
                    <option value="gemini">Gemini</option>
                    <option value="ollama">Ollama</option>
                    <option value="custom">Custom</option>
                  </select>
                  <input
                    type="text"
                    value={apiConfig.chatEndpoint || ''}
                    onChange={e => onUpdateApiConfig({ ...apiConfig, chatEndpoint: e.target.value })}
                    onBlur={e => {
                      const val = e.target.value;
                      if (val.trim()) {
                        const norm = normalizeApiUrl(val, activeType);
                        if (norm && norm !== val) {
                          onUpdateApiConfig({ ...apiConfig, chatEndpoint: norm });
                        }
                      }
                    }}
                    placeholder="API 地址 (https://...)"
                    className="col-span-2 min-w-0 select-text px-2 py-1.5 rounded-lg text-[11px] font-mono outline-none"
                    style={inputSurfaceStyle}
                  />
                </div>
                <input
                  type="password"
                  value={apiConfig.apiKey || ''}
                  onChange={e => onUpdateApiConfig({ ...apiConfig, apiKey: e.target.value })}
                  placeholder="API Key (sk-...)"
                  className="w-full min-w-0 select-text px-2.5 py-1.5 rounded-lg text-[11px] font-mono outline-none"
                  style={inputSurfaceStyle}
                />
                <input
                  type="text"
                  value={apiConfig.modelName || ''}
                  onChange={e => onUpdateApiConfig({ ...apiConfig, modelName: e.target.value })}
                  placeholder="手动输入模型名"
                  className="w-full min-w-0 select-text px-2.5 py-1.5 rounded-lg text-[11px] font-mono outline-none"
                  style={inputSurfaceStyle}
                />
                <div className="flex items-center gap-1.5 pt-0.5">
                  <input
                    type="text"
                    value={presetNameInput}
                    onChange={e => setPresetNameInput(e.target.value)}
                    placeholder="预设名称（选填）"
                    className="flex-1 min-w-0 select-text px-2.5 py-1.5 rounded-lg text-[11px] outline-none"
                    style={inputSurfaceStyle}
                  />
                  <button
                    type="button"
                    onClick={handleSaveCurrentPreset}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] font-medium flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <BookmarkPlus className="w-3 h-3" />
                    <span>保存</span>
                  </button>
                </div>
              </div>
            )}

            {/* 若当前连接尚未保存在预设中，也单独显示卡片 */}
            {!activeProfileMatch && apiConfig.chatEndpoint && (
              <div
                className="p-2.5 rounded-xl space-y-1.5"
                style={{
                  ...subCardStyle,
                  borderColor: 'rgba(2, 132, 199, 0.55)',
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold truncate">
                        当前连接
                      </span>
                      <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-sky-600 text-white font-medium shrink-0">
                        当前使用
                      </span>
                    </div>
                    <div className="text-[10.5px] opacity-75 font-mono truncate mt-0.5">
                      {activeType} · {getEndpointHost(apiConfig.chatEndpoint)}
                    </div>
                    <div className="text-[10.5px] opacity-70 truncate mt-0.5">
                      模型：{apiConfig.modelName || '未选择'} · 已存 {activeModels.length} 个
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={fetchingKey === '__current__'}
                    onClick={() =>
                      handleFetchForTarget(apiConfig.chatEndpoint, apiConfig.apiKey, activeType, '__current__')
                    }
                    className="px-2 py-1 rounded-lg text-[10.5px] font-medium flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
                    style={pillBtnStyle}
                  >
                    {fetchingKey === '__current__' ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3 h-3" />
                    )}
                    <span>{activeModels.length > 0 ? '刷新' : '拉取'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* 已保存的连接预设卡片列表 */}
            {profiles.length === 0 ? (
              !apiConfig.chatEndpoint && (
                <div className="p-3 rounded-xl border-dashed text-center text-[11px] opacity-70" style={subCardStyle}>
                  暂无保存的连接预设，可点右上「编辑当前」添加或前往完整设置。
                </div>
              )
            ) : (
              <div className="space-y-1.5">
                {profiles.map(prof => {
                  const profType = prof.apiType || 'openai';
                  const profKey = getApiModelCacheKey(prof.chatEndpoint, profType);
                  const isCurrent =
                    profKey === activeKey && (prof.apiKey || '') === (apiConfig.apiKey || '');
                  const cachedCount = getCachedModelsForApi(apiConfig, prof.chatEndpoint, profType).length;
                  const isFetchingThis = fetchingKey === prof.id;
                  return (
                    <div
                      key={prof.id}
                      className={`p-2.5 rounded-xl transition-all ${isCurrent ? 'shadow-sm' : ''}`}
                      style={{
                        ...subCardStyle,
                        ...(isCurrent ? { borderColor: 'rgba(2, 132, 199, 0.65)' } : {}),
                      }}
                    >
                      <div className="flex items-start gap-2">
                        <button
                          type="button"
                          onClick={() => handleSelectProfile(prof)}
                          className="flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold truncate">
                              {prof.name}
                            </span>
                            {isCurrent && (
                              <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-sky-600 text-white font-medium shrink-0">
                                当前
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] opacity-70 font-mono truncate mt-0.5">
                            {profType} · {getEndpointHost(prof.chatEndpoint)}
                          </div>
                          <div className="text-[10px] opacity-80 truncate mt-0.5">
                            {prof.modelName || '未选模型'} ·{' '}
                            <span className={cachedCount > 0 ? 'text-emerald-600 font-medium' : 'opacity-65'}>
                              {cachedCount > 0 ? `已存 ${cachedCount} 个模型` : '未拉取模型'}
                            </span>
                          </div>
                        </button>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={isFetchingThis}
                            onClick={e => {
                              e.stopPropagation();
                              void handleFetchForTarget(prof.chatEndpoint, prof.apiKey, profType, prof.id);
                            }}
                            className="px-2 py-1 rounded-lg text-[10px] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-50 hover:opacity-85"
                            style={pillBtnStyle}
                          >
                            {isFetchingThis ? (
                              <Loader2 className="w-2.5 h-2.5 animate-spin" />
                            ) : (
                              <RefreshCw className="w-2.5 h-2.5" />
                            )}
                            <span>{cachedCount > 0 ? '刷新' : '拉取'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              handleDeleteProfile(prof.id);
                            }}
                            className="p-1 opacity-55 hover:opacity-100 hover:text-rose-500 cursor-pointer"
                            title="删除连接预设"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {fetchMsg && (
              <div
                className={`px-2.5 py-1.5 rounded-lg text-[11px] flex items-center gap-1.5 ${
                  fetchMsg.ok
                    ? 'bg-emerald-50/90 text-emerald-700 border border-emerald-200'
                    : 'bg-rose-50/90 text-rose-700 border border-rose-200'
                }`}
              >
                {fetchMsg.ok ? (
                  <Check className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="break-all">{fetchMsg.text}</span>
              </div>
            )}
          </div>

          {/* 当前连接已拉取模型列表（持久化显示，切换回来无需重拉） */}
          <div className="space-y-2 pt-2.5" style={{ borderTop: `1px solid ${softDividerColor}` }}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold opacity-90">
                可选模型 ({activeModels.length})
              </span>
              <button
                type="button"
                disabled={fetchingKey === '__active_bar__' || !apiConfig.chatEndpoint}
                onClick={() =>
                  handleFetchForTarget(apiConfig.chatEndpoint, apiConfig.apiKey, activeType, '__active_bar__')
                }
                className="text-[11px] text-sky-600 hover:text-sky-500 font-medium flex items-center gap-1 cursor-pointer disabled:opacity-45"
              >
                {fetchingKey === '__active_bar__' ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <RefreshCw className="w-3 h-3" />
                )}
                <span>{activeModels.length > 0 ? '刷新模型' : '拉取模型'}</span>
              </button>
            </div>

            {activeModels.length > 6 && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 opacity-50 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={modelSearch}
                  onChange={e => setModelSearch(e.target.value)}
                  placeholder="搜索模型名..."
                  className="w-full min-w-0 select-text pl-8 pr-3 py-1.5 rounded-lg text-[11px] font-mono outline-none"
                  style={inputSurfaceStyle}
                />
              </div>
            )}

            {activeModels.length === 0 ? (
              <div className="p-3 rounded-xl text-[11px] opacity-70 text-center" style={subCardStyle}>
                当前 API 尚未拉取模型。点击右上「拉取模型」，拉取后会永久保存在这里。
              </div>
            ) : filteredModels.length === 0 ? (
              <div className="p-3 rounded-xl text-[11px] opacity-70 text-center" style={subCardStyle}>
                没有匹配「{modelSearch}」的模型
              </div>
            ) : (
              <div className="space-y-1">
                {filteredModels.map(m => {
                  const selected = m === apiConfig.modelName && apiConfig.mode === 'api';
                  const st = endpointStats[m];
                  const rate =
                    st && st.totalCalls > 0
                      ? Math.round((st.successCalls / st.totalCalls) * 100)
                      : null;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => handleSelectModel(m)}
                      className={`w-full px-2.5 py-2 rounded-xl text-left flex items-center justify-between gap-2 transition-all cursor-pointer ${
                        selected ? 'bg-slate-900 text-white shadow-sm' : 'hover:opacity-90'
                      }`}
                      style={selected ? undefined : subCardStyle}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-[11.5px] font-mono font-medium truncate">{m}</div>
                        {rate !== null && st && (
                          <div
                            className={`text-[9.5px] mt-0.5 font-mono ${
                              selected
                                ? 'text-slate-300'
                                : rate >= 85
                                  ? 'text-emerald-600'
                                  : rate >= 50
                                    ? 'text-amber-600'
                                    : 'text-rose-600'
                            }`}
                          >
                            成功率 {rate}% ({st.successCalls}/{st.totalCalls}) · {st.avgLatencyMs}ms
                          </div>
                        )}
                      </div>
                      {selected && <Check className="w-3.5 h-3.5 text-white shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* 底栏 */}
        {onOpenApiSettings && (
          <div
            className="shrink-0"
            style={{
              paddingLeft: `${drawerPadX}px`,
              paddingRight: `${drawerPadX}px`,
              paddingTop: `${Math.max(8, drawerPadY - 2)}px`,
              paddingBottom: `${Math.max(10, drawerPadY)}px`,
              borderTop: `1px solid ${softDividerColor}`,
            }}
          >
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenApiSettings();
              }}
              className="w-full py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-85"
              style={pillBtnStyle}
            >
              <Settings className="w-3.5 h-3.5" />
              <span>打开完整 API 设置</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
