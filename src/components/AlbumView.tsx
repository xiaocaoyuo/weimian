import React from 'react';
import { Message, CharacterCard, ThemeColors } from '../types';
import { X, Image as ImageIcon, Download, Plus } from 'lucide-react';
import { compressImageFile } from '../utils/storage';
import { resolveThemeBars } from '../utils/themeStyle';
import { saveExportFile } from '../utils/deviceTransfer';

interface Props {
  character: CharacterCard;
  messages: Message[];
  theme?: ThemeColors;
  onUploadPhoto: (base64: string) => void;
  onClose: () => void;
}

export const AlbumView: React.FC<Props> = ({ character, messages, theme, onUploadPhoto, onClose }) => {
  const [selectedImg, setSelectedImg] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const bars = resolveThemeBars(theme);

  const photoMessages = messages.filter(m => m.type === 'image' && m.imageUrl);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 1080, 0.82);
      onUploadPhoto(compressed);
    } catch {
      // ignore invalid file
    }
  };

  return (
    <div className="flex flex-col h-full bg-slate-50 text-slate-800">
      {/* 顶栏 */}
      <div
        className="h-13 px-4 flex items-center justify-between sticky top-0 z-10 transition-colors"
        style={bars.topNavStyle}
      >
        <div className="flex items-center gap-2">
          <ImageIcon className="w-5 h-5 text-indigo-600" />
          <h2 className="font-bold text-base" style={{ color: bars.navTextColor }}>两人相册影集</h2>
          <span className="text-xs opacity-65" style={{ color: bars.navTextColor }}>({photoMessages.length}张照片)</span>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="file"
            ref={fileInputRef}
            accept="image/*"
            onChange={handleFile}
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 transition-colors shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>传照片</span>
          </button>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-slate-100 text-slate-500 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {photoMessages.length === 0 ? (
          <div className="text-center py-16 text-xs text-slate-400 bg-white rounded-2xl border border-dashed border-slate-200 space-y-2">
            <ImageIcon className="w-8 h-8 mx-auto text-slate-300" />
            <p>相册里还没有照片呢。在微信聊天中发张照片，就会自动收录在这里！</p>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {photoMessages.map(msg => (
              <div
                key={msg.id}
                onClick={() => setSelectedImg(msg.imageUrl || null)}
                className="aspect-square rounded-xl overflow-hidden bg-slate-200 cursor-pointer hover:opacity-90 transition-opacity relative group"
              >
                <img src={msg.imageUrl} alt="Memory" className="w-full h-full object-cover" />
                <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/50 text-white text-[9px] backdrop-blur-xs">
                  {msg.sender === 'user' ? '我' : character.name || 'TA'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 放大预览 */}
      {selectedImg && (
        <div
          onClick={() => setSelectedImg(null)}
          className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4 cursor-pointer"
        >
          <img src={selectedImg} alt="Preview" className="max-w-full max-h-[80vh] object-contain rounded-2xl" />
          <div className="mt-4 flex items-center gap-4">
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                void saveExportFile({
                  filename: `weimian_photo_${Date.now()}.png`,
                  dataUrl: selectedImg,
                  mimeType: 'image/png',
                });
              }}
              className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/20 text-white text-xs hover:bg-white/30 backdrop-blur-md cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>保存原图</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
