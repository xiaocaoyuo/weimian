import React from 'react';
import { Message, ThemeColors } from '../types';
import { ArrowLeft, Star, Trash2, Copy, Check, Image as ImageIcon, MessageSquareHeart } from 'lucide-react';
import { resolveThemeBars } from '../utils/themeStyle';
import { copyTextToClipboard } from '../utils/deviceTransfer';

interface Props {
  favorites: Message[];
  theme?: ThemeColors;
  onRemoveFavorite: (id: string) => void;
  onClose: () => void;
}

export const FavoritesView: React.FC<Props> = ({ favorites, theme, onRemoveFavorite, onClose }) => {
  const [filterType, setFilterType] = React.useState<'all' | 'text' | 'image'>('all');
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [previewImg, setPreviewImg] = React.useState<string | null>(null);
  const bars = resolveThemeBars(theme);

  const filtered = favorites.filter(f => {
    if (filterType === 'text') return f.type !== 'image';
    if (filterType === 'image') return f.type === 'image';
    return true;
  });

  const handleCopy = async (fav: Message) => {
    const ok = await copyTextToClipboard(fav.content);
    if (ok) {
      setCopiedId(fav.id);
      setTimeout(() => setCopiedId(null), 1500);
    }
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
          <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
          <h2 className="font-bold text-sm" style={{ color: bars.navTextColor }}>
            我的微信收藏 ({favorites.length})
          </h2>
        </div>
      </div>

      {/* 分类筛选栏 */}
      <div className="px-4 py-2.5 flex items-center gap-2 transition-colors" style={bars.subBarStyle}>
        {[
          { id: 'all' as const, label: '全部收藏', icon: Star },
          { id: 'text' as const, label: '心动文字', icon: MessageSquareHeart },
          { id: 'image' as const, label: '照片回忆', icon: ImageIcon },
        ].map(tab => {
          const Icon = tab.icon;
          const active = filterType === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setFilterType(tab.id)}
              className={`px-3 py-1.5 rounded-full text-[11px] font-semibold flex items-center gap-1 transition-all cursor-pointer border ${
                active
                  ? 'bg-white/85 text-amber-700 border-white shadow-xs'
                  : 'hover:opacity-90'
              }`}
              style={active ? undefined : bars.inputStyle}
            >
              <Icon className="w-3 h-3" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {filtered.length === 0 ? (
          <div className="text-center py-12 px-5 text-xs text-slate-500 bg-white/55 backdrop-blur-xl rounded-3xl border border-dashed border-white/80 shadow-xs space-y-2">
            <Star className="w-7 h-7 text-amber-400/80 mx-auto" />
            <p className="leading-relaxed">暂无收藏内容</p>
          </div>
        ) : (
          filtered.map(fav => (
            <div
              key={fav.id}
              className="p-4 rounded-3xl bg-white/68 backdrop-blur-xl border border-white/80 shadow-sm space-y-2.5 group hover:bg-white/80 transition-all"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                      fav.sender === 'user'
                        ? 'bg-sky-50/80 text-sky-700 border-sky-200/70'
                        : 'bg-pink-50/80 text-pink-700 border-pink-200/70'
                    }`}
                  >
                    {fav.sender === 'user' ? '我' : 'TA'}
                  </span>
                  <span className="text-[10px] text-slate-500">
                    {new Date(fav.timestamp).toLocaleString()}
                  </span>
                </div>

                <div className="flex items-center gap-1">
                  {fav.type !== 'image' && (
                    <button
                      onClick={() => handleCopy(fav)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-sky-600 hover:bg-white/70 transition-colors cursor-pointer"
                      title="复制内容"
                    >
                      {copiedId === fav.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                  <button
                    onClick={() => onRemoveFavorite(fav.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50/70 transition-colors cursor-pointer"
                    title="移除收藏"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {fav.type === 'image' && fav.imageUrl ? (
                <img
                  src={fav.imageUrl}
                  alt="Saved memory"
                  onClick={() => setPreviewImg(fav.imageUrl || null)}
                  className="w-full max-h-52 object-cover rounded-2xl border border-white/80 shadow-xs cursor-pointer hover:opacity-95 transition-opacity"
                />
              ) : (
                <p className="text-xs text-slate-800 leading-relaxed font-normal whitespace-pre-wrap">
                  {fav.content}
                </p>
              )}
            </div>
          ))
        )}
      </div>

      {/* 图片大图预览 */}
      {previewImg && (
        <div
          onClick={() => setPreviewImg(null)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 cursor-pointer"
        >
          <img src={previewImg} alt="Preview" className="max-w-full max-h-[85vh] object-contain rounded-2xl shadow-2xl" />
        </div>
      )}
    </div>
  );
};
