import React from 'react';
import { KugouAuthState, MusicTrack, ThemeColors } from '../types';
import {
  X, Search, Music, Play, Pause, Plus, Trash2,
  Loader2, Disc3, Flame, Link as LinkIcon, QrCode, KeyRound, LogOut, CheckCircle2
} from 'lucide-react';
import { resolveComponentStyle } from '../utils/themeStyle';
import { ExpandableTextarea } from './ExpandableTextarea';

interface Props {
  characterName: string;
  playlist: MusicTrack[];
  currentTrack: MusicTrack | null;
  isPlaying: boolean;
  kugouAuth?: KugouAuthState;
  theme?: ThemeColors;
  onUpdateKugouAuth: (auth?: KugouAuthState) => void;
  onPlayTrack: (track: MusicTrack, announceInChat?: boolean) => void;
  onAddToPlaylist: (track: MusicTrack) => void;
  onRemoveFromPlaylist: (trackId: string) => void;
  onHotTracksLoaded?: (tracks: MusicTrack[]) => void;
  onClose: () => void;
}

export const MusicModal: React.FC<Props> = ({
  characterName,
  playlist,
  currentTrack,
  isPlaying,
  kugouAuth,
  theme,
  onUpdateKugouAuth,
  onPlayTrack,
  onAddToPlaylist,
  onRemoveFromPlaylist,
  onHotTracksLoaded,
  onClose,
}) => {
  const modalTheme = resolveComponentStyle(theme, 'chatMusicModal');
  const [tab, setTab] = React.useState<'hot' | 'search' | 'playlist' | 'kugou' | 'custom'>('hot');
  const [platform, setPlatform] = React.useState<'all' | 'netease' | 'kugou'>('all');
  const [query, setQuery] = React.useState('');
  const [searching, setSearching] = React.useState(false);
  const [searchResults, setSearchResults] = React.useState<MusicTrack[]>([]);
  const [hotTracks, setHotTracks] = React.useState<MusicTrack[]>([]);
  const [loadingHot, setLoadingHot] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  // 酷狗扫码 / Cookie 登录状态
  const [qrState, setQrState] = React.useState<{
    key: string;
    qrImg: string;
    mid: string;
    dfid: string;
    status: 'idle' | 'loading' | 'waiting' | 'scanned' | 'confirmed' | 'expired';
    hint?: string;
  }>({ key: '', qrImg: '', mid: '', dfid: '', status: 'idle' });

  const [cookieInput, setCookieInput] = React.useState('');
  const [useridInput, setUseridInput] = React.useState('');
  const [tokenInput, setTokenInput] = React.useState('');
  const [loginBusy, setLoginBusy] = React.useState(false);
  const [loginMsg, setLoginMsg] = React.useState<string | null>(null);

  const [customTitle, setCustomTitle] = React.useState('');
  const [customArtist, setCustomArtist] = React.useState('');
  const [customUrl, setCustomUrl] = React.useState('');

  React.useEffect(() => {
    let cancelled = false;
    const loadHot = async () => {
      setLoadingHot(true);
      setErrorMsg(null);
      try {
        const hotPlatform = platform === 'kugou' ? 'kugou' : 'netease';
        const res = await fetch(`/api/music/hot?platform=${hotPlatform}`);
        const data = await res.json();
        if (!cancelled) {
          const tracks = Array.isArray(data.tracks) ? data.tracks : [];
          setHotTracks(tracks);
          if (hotPlatform === 'netease' && tracks.length > 0) {
            onHotTracksLoaded?.(tracks);
          }
        }
      } catch {
        if (!cancelled) {
          setErrorMsg('热歌加载失败，请直接输入歌名搜索');
        }
      } finally {
        if (!cancelled) setLoadingHot(false);
      }
    };
    loadHot();
    return () => {
      cancelled = true;
    };
  }, [platform, onHotTracksLoaded]);

  // 酷狗扫码轮询
  React.useEffect(() => {
    if (
      tab !== 'kugou' ||
      !qrState.key ||
      (qrState.status !== 'waiting' && qrState.status !== 'scanned')
    ) {
      return;
    }

    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(
          `/api/music/kugou/qr/check?key=${encodeURIComponent(qrState.key)}&mid=${encodeURIComponent(qrState.mid)}&dfid=${encodeURIComponent(qrState.dfid)}`
        );
        const data = await res.json();
        if (data.status === 'expired') {
          setQrState(prev => ({ ...prev, status: 'expired', hint: '二维码已过期，请刷新重新扫码' }));
        } else if (data.status === 'scanned') {
          setQrState(prev => ({
            ...prev,
            status: 'scanned',
            hint: data.nickname ? `${data.nickname} 已扫码，请在手机酷狗点击确认` : '已扫码，请在酷狗 App 确认登录',
          }));
        } else if (data.status === 'confirmed' && data.auth) {
          setQrState(prev => ({ ...prev, status: 'confirmed', hint: '酷狗账号登录成功' }));
          onUpdateKugouAuth(data.auth);
        }
      } catch {
        // ignore transient poll failures
      }
    }, 2200);

    return () => window.clearInterval(timer);
  }, [tab, qrState.key, qrState.mid, qrState.dfid, qrState.status, onUpdateKugouAuth]);

  const handleStartQrLogin = async () => {
    setQrState({ key: '', qrImg: '', mid: '', dfid: '', status: 'loading', hint: '正在获取酷狗二维码...' });
    setLoginMsg(null);
    try {
      const res = await fetch('/api/music/kugou/qr/key');
      const data = await res.json();
      if (!res.ok || !data.key) {
        setQrState({ key: '', qrImg: '', mid: '', dfid: '', status: 'idle', hint: '' });
        setLoginMsg(data.error || '二维码获取失败');
        return;
      }
      setQrState({
        key: data.key,
        qrImg: data.qrImg,
        mid: data.mid || '',
        dfid: data.dfid || '-',
        status: 'waiting',
        hint: '请打开酷狗音乐 App 扫一扫',
      });
    } catch {
      setQrState({ key: '', qrImg: '', mid: '', dfid: '', status: 'idle' });
      setLoginMsg('网络异常，无法获取酷狗二维码');
    }
  };

  const handleManualCookieLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginBusy(true);
    setLoginMsg(null);
    try {
      const res = await fetch('/api/music/kugou/login/cookie', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cookie: cookieInput.trim(),
          userid: useridInput.trim(),
          token: tokenInput.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.auth) {
        setLoginMsg(data.error || '登录配置验证失败');
      } else {
        onUpdateKugouAuth(data.auth);
        setCookieInput('');
        setUseridInput('');
        setTokenInput('');
        setLoginMsg('酷狗账号凭据已保存并生效');
      }
    } catch {
      setLoginMsg('配置请求失败');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setTab('search');
    setSearching(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/music/search?q=${encodeURIComponent(query.trim())}&platform=${platform}`
      );
      const data = await res.json();
      const tracks = Array.isArray(data.tracks) ? data.tracks : [];
      setSearchResults(tracks);
      if (tracks.length === 0) {
        setErrorMsg('未找到可播歌曲，请换个关键词试试');
      }
    } catch {
      setErrorMsg('搜索请求失败，请检查网络连接');
    } finally {
      setSearching(false);
    }
  };

  const handleAddCustomTrack = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customUrl.trim()) return;
    const track: MusicTrack = {
      id: `custom_${Date.now()}`,
      title: customTitle.trim() || '自定义音乐',
      artist: customArtist.trim() || '网络音源',
      source: 'custom',
      streamUrl: customUrl.trim(),
    };
    onAddToPlaylist(track);
    onPlayTrack(track, true);
    setCustomTitle('');
    setCustomArtist('');
    setCustomUrl('');
    setTab('playlist');
  };

  const sourceLabel = (src: MusicTrack['source']) => {
    if (src === 'kugou') return '酷狗';
    if (src === 'netease') return '网易云';
    if (src === 'itunes') return 'iTunes';
    return '外链';
  };

  const renderTrackList = (list: MusicTrack[], allowRemove = false) => {
    if (list.length === 0) {
      return (
        <div className="py-12 text-center text-xs text-slate-400">
          {tab === 'playlist' ? '歌单暂无曲目，搜一首和 TA 一起听' : '暂无可显示曲目'}
        </div>
      );
    }

    return (
      <div className="divide-y divide-slate-100">
        {list.map(track => {
          const active = currentTrack?.id === track.id;
          const inPlaylist = playlist.some(t => t.id === track.id);
          return (
            <div
              key={`${track.source}_${track.id}`}
              className={`px-3.5 py-2.5 flex items-center gap-3 transition-colors ${
                active ? 'bg-slate-900/[0.04]' : 'hover:bg-slate-50/80'
              }`}
            >
              <button
                type="button"
                onClick={() => onPlayTrack(track, true)}
                className="w-11 h-11 rounded-xl overflow-hidden bg-slate-200 shrink-0 relative cursor-pointer group"
              >
                {track.coverUrl ? (
                  <img src={track.coverUrl} alt={track.title} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-slate-700 text-white">
                    <Music className="w-4 h-4" />
                  </div>
                )}
                <div className="absolute inset-0 bg-black/25 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                  {active && isPlaying ? (
                    <Pause className="w-4 h-4 text-white fill-current" />
                  ) : (
                    <Play className="w-4 h-4 text-white fill-current" />
                  )}
                </div>
              </button>

              <button
                type="button"
                onClick={() => onPlayTrack(track, true)}
                className="flex-1 min-w-0 text-left cursor-pointer"
              >
                <div className="text-[13px] font-semibold truncate text-slate-900">
                  {track.title}
                </div>
                <div className="text-[11px] text-slate-500 truncate mt-0.5">
                  {track.artist} · {sourceLabel(track.source)}
                  {track.feeHint ? ` · ${track.feeHint}` : ''}
                </div>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onPlayTrack(track, true)}
                  className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl cursor-pointer transition-colors ${
                    active && isPlaying
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                  title={active && isPlaying ? '暂停' : '播放'}
                >
                  {active && isPlaying ? (
                    <Pause className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  )}
                </button>

                {allowRemove ? (
                  <button
                    type="button"
                    onClick={() => onRemoveFromPlaylist(track.id)}
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-50 cursor-pointer"
                    title="移除"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onAddToPlaylist(track)}
                    disabled={inPlaylist}
                    className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl transition-colors ${
                      inPlaylist
                        ? 'text-slate-700 bg-slate-900/10 border border-slate-300/60 cursor-default'
                        : 'text-slate-600 bg-slate-100 hover:bg-slate-200 cursor-pointer'
                    }`}
                    title={inPlaylist ? '已在歌单' : '加入歌单'}
                  >
                    {inPlaylist ? <CheckCircle2 className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm select-none">
      <div
        className="w-full max-w-md shadow-2xl overflow-hidden flex flex-col max-h-[86vh]"
        style={{
          ...modalTheme.surfaceStyle,
          color: modalTheme.textColor,
        }}
      >
        {/* 头部 */}
        <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-900 flex items-center justify-center text-white shrink-0">
              <Disc3 className={`w-4 h-4 ${isPlaying ? 'animate-spin' : ''}`} />
            </div>
            <div className="min-w-0">
              <h3 className="text-[15px] font-semibold text-slate-900 truncate">
                与 {characterName} 一起听
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {kugouAuth?.token
                  ? `酷狗已登录 · ${kugouAuth.nickname || kugouAuth.userid}`
                  : '支持网易云、酷狗曲库与实时歌词'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 平台切换 + 搜索框 */}
        <div className="px-4 pt-3 pb-2 border-b border-slate-100 space-y-2.5 shrink-0">
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl text-[12px] font-medium">
            {([
              { id: 'all', label: '全网曲库' },
              { id: 'netease', label: '网易云' },
              { id: 'kugou', label: '酷狗音乐' },
            ] as const).map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setPlatform(p.id);
                  if (p.id === 'netease' && tab === 'kugou') {
                    setTab('hot');
                  }
                }}
                className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                  platform === p.id
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSearch} className="flex items-center gap-2 min-w-0">
            <div className="flex-1 min-w-0 flex items-center gap-2 px-3 py-2 bg-slate-100 rounded-xl border border-transparent focus-within:border-slate-300 focus-within:bg-white transition-all">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="输入歌名或歌手"
                className="flex-1 min-w-0 bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-400"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer shrink-0 disabled:opacity-50"
            >
              {searching ? '搜索中' : '搜索'}
            </button>
          </form>
        </div>

        {/* 功能分段 Tab */}
        <div
          className={`grid ${
            platform === 'netease' ? 'grid-cols-4' : 'grid-cols-5'
          } border-b border-slate-100 text-[11px] font-medium shrink-0`}
        >
          {([
            { id: 'hot', label: '热歌榜' },
            { id: 'search', label: '结果' },
            { id: 'playlist', label: `歌单(${playlist.length})` },
            ...(platform !== 'netease' ? [{ id: 'kugou' as const, label: '酷狗配置' }] : []),
            { id: 'custom', label: '直链' },
          ] as const).map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`py-2.5 text-center border-b-2 transition-colors cursor-pointer ${
                tab === t.id
                  ? 'border-slate-900 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* 主列表 / 配置体 */}
        <div className="flex-1 overflow-y-auto">
          {errorMsg && (tab === 'hot' || tab === 'search') && (
            <div className="mx-3.5 mt-3 p-2.5 bg-amber-50 border border-amber-200/80 rounded-xl text-[11px] text-amber-800">
              {errorMsg}
            </div>
          )}

          {tab === 'hot' && (
            loadingHot ? (
              <div className="py-16 flex flex-col items-center justify-center text-slate-400 gap-2 text-xs">
                <Loader2 className="w-5 h-5 animate-spin text-slate-700" />
                正在加载曲库榜单...
              </div>
            ) : (
              <div>
                <div className="px-3.5 pt-2.5 pb-1 flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                  <Flame className="w-3.5 h-3.5 text-rose-500" />
                  {platform === 'kugou' ? '酷狗 TOP 榜单' : '网易云热门榜单'}
                </div>
                {renderTrackList(hotTracks)}
              </div>
            )
          )}

          {tab === 'search' && (
            searching ? (
              <div className="py-16 flex flex-col items-center justify-center text-slate-400 gap-2 text-xs">
                <Loader2 className="w-5 h-5 animate-spin text-slate-700" />
                正在检索曲库...
              </div>
            ) : (
              renderTrackList(searchResults)
            )
          )}

          {tab === 'playlist' && renderTrackList(playlist, true)}

          {tab === 'kugou' && platform !== 'netease' && (
            <div className="p-4 space-y-4">
              {kugouAuth?.token ? (
                <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {kugouAuth.avatar ? (
                      <img src={kugouAuth.avatar} alt="酷狗头像" className="w-10 h-10 rounded-full object-cover border border-white shadow-xs" />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-blue-600 text-white font-semibold text-sm flex items-center justify-center">
                        酷
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {kugouAuth.nickname || `酷狗账号 ${kugouAuth.userid}`}
                      </div>
                      <div className="text-[11px] text-emerald-700">
                        UserID: {kugouAuth.userid} · 已连接
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpdateKugouAuth(undefined)}
                    className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-[11px] text-slate-700 hover:text-rose-600 cursor-pointer flex items-center gap-1 shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" /> 退出
                  </button>
                </div>
              ) : null}

              {/* 酷狗扫码登录 */}
              <div className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                    <QrCode className="w-4 h-4 text-blue-600" />
                    酷狗音乐扫码登录
                  </div>
                  <button
                    type="button"
                    onClick={handleStartQrLogin}
                    className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-medium cursor-pointer"
                  >
                    {qrState.status === 'idle' || qrState.status === 'expired' ? '生成二维码' : '刷新二维码'}
                  </button>
                </div>

                {qrState.status === 'loading' && (
                  <div className="py-6 flex items-center justify-center text-xs text-slate-500 gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" /> 获取中...
                  </div>
                )}

                {qrState.qrImg && (
                  <div className="flex flex-col items-center gap-2 py-2">
                    <img
                      src={qrState.qrImg}
                      alt="酷狗登录二维码"
                      className="w-40 h-40 rounded-2xl border border-slate-200 bg-white p-2 shadow-xs"
                    />
                    <div className="text-[11px] text-slate-600 text-center">
                      {qrState.hint}
                    </div>
                  </div>
                )}
              </div>

              {/* 手动 Token / Cookie 配置 */}
              <form onSubmit={handleManualCookieLogin} className="p-3.5 rounded-2xl border border-slate-200 bg-white space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                  <KeyRound className="w-4 h-4 text-slate-600" />
                  Token / Cookie 配置
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={useridInput}
                    onChange={e => setUseridInput(e.target.value)}
                    placeholder="UserID (数字)"
                    className="px-3 py-2 text-xs rounded-xl border border-slate-200 outline-none focus:border-slate-400"
                  />
                  <input
                    type="password"
                    value={tokenInput}
                    onChange={e => setTokenInput(e.target.value)}
                    placeholder="Token"
                    className="px-3 py-2 text-xs rounded-xl border border-slate-200 outline-none focus:border-slate-400"
                  />
                </div>

                <ExpandableTextarea
                  modalTitle="粘贴酷狗 Cookie"
                  rows={2}
                  value={cookieInput}
                  onChange={e => setCookieInput(e.target.value)}
                  placeholder="或者直接粘贴包含 token= 与 userid= 的 Cookie"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 outline-none focus:border-slate-400 font-mono"
                />

                {loginMsg && (
                  <div className="text-[11px] text-slate-700 bg-slate-100 rounded-lg px-2.5 py-1.5">
                    {loginMsg}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loginBusy}
                  className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  {loginBusy ? '验证中...' : '保存并登录酷狗'}
                </button>
              </form>
            </div>
          )}

          {tab === 'custom' && (
            <form onSubmit={handleAddCustomTrack} className="p-4 space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">歌曲名</label>
                <input
                  type="text"
                  value={customTitle}
                  onChange={e => setCustomTitle(e.target.value)}
                  placeholder="例如：夜曲"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-slate-400 outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">歌手</label>
                <input
                  type="text"
                  value={customArtist}
                  onChange={e => setCustomArtist(e.target.value)}
                  placeholder="例如：周杰伦"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-slate-400 outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">音频链接</label>
                <input
                  type="url"
                  required
                  value={customUrl}
                  onChange={e => setCustomUrl(e.target.value)}
                  placeholder="https://example.com/song.mp3"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-slate-400 outline-none font-mono"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LinkIcon className="w-3.5 h-3.5" /> 加入歌单并播放
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
