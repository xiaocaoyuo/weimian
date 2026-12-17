import React from 'react';
import { CustomMemeSticker } from '../types';
import { ResolvedComponentStyle } from './themeStyle';

export interface MemeStickerDef {
  id: string;
  tag: string;
  aliases: string[];
  caption: string;
  bgColor: string;
  accentColor: string;
  expression:
    | 'question'
    | 'peek'
    | 'speechless'
    | 'cuddle'
    | 'cheer'
    | 'emo'
    | 'burn'
    | 'muyu'
    | 'sweat'
    | 'respect'
    | 'heart'
    | 'sleepy'
    | 'pat'
    | 'shock'
    | 'lie'
    | 'cry'
    | 'laugh'
    | 'roger';
}

export const MEME_STICKERS: MemeStickerDef[] = [
  {
    id: 'meme_zundu',
    tag: '尊嘟假嘟',
    aliases: ['真的吗', '尊嘟', '假嘟', '怀疑'],
    caption: '尊嘟假嘟 o.O',
    bgColor: '#fff7ed',
    accentColor: '#f97316',
    expression: 'question',
  },
  {
    id: 'meme_peek',
    tag: '暗中观察',
    aliases: ['偷看', '观察', '探头', '在吗'],
    caption: '暗中观察…',
    bgColor: '#f0fdf4',
    accentColor: '#16a34a',
    expression: 'peek',
  },
  {
    id: 'meme_tietie',
    tag: '贴贴',
    aliases: ['蹭蹭', '贴', '抱抱', '黏人'],
    caption: '贴贴~',
    bgColor: '#fdf2f8',
    accentColor: '#ec4899',
    expression: 'cuddle',
  },
  {
    id: 'meme_haoye',
    tag: '好耶',
    aliases: ['耶', '开心', '太好了', '撒花'],
    caption: '好耶！！',
    bgColor: '#fefce8',
    accentColor: '#ca8a04',
    expression: 'cheer',
  },
  {
    id: 'meme_emo',
    tag: 'emo了',
    aliases: ['emo', '难过', '委屈', '想哭', '郁闷'],
    caption: '已经 emo 了…',
    bgColor: '#eff6ff',
    accentColor: '#3b82f6',
    expression: 'emo',
  },
  {
    id: 'meme_cpu',
    tag: 'CPU干烧了',
    aliases: ['烧了', '大脑过载', '思考', '懵了'],
    caption: 'CPU 干烧了',
    bgColor: '#fef2f2',
    accentColor: '#ef4444',
    expression: 'burn',
  },
  {
    id: 'meme_muyu',
    tag: '电子木鱼',
    aliases: ['功德', '木鱼', '冷静', '敲木鱼'],
    caption: '功德 +1',
    bgColor: '#faf5ff',
    accentColor: '#8b5cf6',
    expression: 'muyu',
  },
  {
    id: 'meme_sweat',
    tag: '汗流浃背了',
    aliases: ['汗流浃背', '慌了', '紧张', '尴尬'],
    caption: '汗流浃背了兄弟',
    bgColor: '#f0f9ff',
    accentColor: '#0284c7',
    expression: 'sweat',
  },
  {
    id: 'meme_respect',
    tag: '瑞思拜',
    aliases: ['respect', '佩服', '厉害', '大佬'],
    caption: '瑞思拜 Respect',
    bgColor: '#f8fafc',
    accentColor: '#475569',
    expression: 'respect',
  },
  {
    id: 'meme_heart',
    tag: '给你比心',
    aliases: ['比心', '爱你', '喜欢', '心心'],
    caption: '给你比心♥',
    bgColor: '#fff1f2',
    accentColor: '#e11d48',
    expression: 'heart',
  },
  {
    id: 'meme_sleepy',
    tag: '晚安困困',
    aliases: ['晚安', '困了', '睡觉', '睡大觉'],
    caption: '困到模糊 zZ',
    bgColor: '#eef2ff',
    accentColor: '#4f46e5',
    expression: 'sleepy',
  },
  {
    id: 'meme_speechless',
    tag: '大无语',
    aliases: ['无语', '服了', '我真服了', '沉默'],
    caption: '一时竟不知该说啥',
    bgColor: '#f1f5f9',
    accentColor: '#64748b',
    expression: 'speechless',
  },
  {
    id: 'meme_pat',
    tag: '摸摸头',
    aliases: ['摸头', '安抚', '乖', '别怕'],
    caption: '摸摸头，乖~',
    bgColor: '#fffbeb',
    accentColor: '#d97706',
    expression: 'pat',
  },
  {
    id: 'meme_shock',
    tag: '瞳孔地震',
    aliases: ['震惊', '离谱', '不会吧', '惊呆'],
    caption: '瞳孔地震！！',
    bgColor: '#fef2f2',
    accentColor: '#dc2626',
    expression: 'shock',
  },
  {
    id: 'meme_lie',
    tag: '躺平了',
    aliases: ['躺平', '摆烂', '不想动', '累了'],
    caption: '彻底躺平…',
    bgColor: '#ecfdf5',
    accentColor: '#059669',
    expression: 'lie',
  },
  {
    id: 'meme_cry',
    tag: '委屈巴巴',
    aliases: ['委屈', '呜呜', '求哄', '可怜'],
    caption: '委屈巴巴 QAQ',
    bgColor: '#eff6ff',
    accentColor: '#2563eb',
    expression: 'cry',
  },
  {
    id: 'meme_laugh',
    tag: '笑不活了',
    aliases: ['哈哈', '笑死', '绝了', '爆笑'],
    caption: '笑不活了哈哈哈',
    bgColor: '#fef9c3',
    accentColor: '#eab308',
    expression: 'laugh',
  },
  {
    id: 'meme_roger',
    tag: '收到收到',
    aliases: ['收到', 'ok', '好的', '明白'],
    caption: '收到收到！',
    bgColor: '#ecfeff',
    accentColor: '#0891b2',
    expression: 'roger',
  },
];

export const KAOMOJI_GROUPS: { label: string; items: string[] }[] = [
  {
    label: '开心撒娇',
    items: [
      '(｡･ω･｡)',
      '(*/ω＼*)',
      '(๑•̀ㅂ•́)و✧',
      '(ﾉ>ω<)ﾉ',
      'ヾ(≧▽≦*)o',
      '(づ｡◕‿‿◕｡)づ',
      '(♡˙︶˙♡)',
      '(*^▽^*)',
    ],
  },
  {
    label: '委屈求哄',
    items: [
      '(つд⊂)',
      '(╥﹏╥)',
      '(｡•́︿•̀｡)',
      '(っ˘̩╭╮˘̩)っ',
      '(´･_･`)',
      '(;´༎ຶД༎ຶ`)',
      '(´；ω；`)',
      '(｡í _ ì｡)',
    ],
  },
  {
    label: '震惊无语',
    items: [
      '(╯°□°)╯︵ ┻━┻',
      '(⊙_⊙;)',
      'Σ( ° △ °|||)',
      '╮(╯▽╰)╭',
      '(¬_¬)',
      '(・_・;)',
      '(-_-メ)',
      '┌(。Д。)┐',
    ],
  },
  {
    label: '日常晚安',
    items: [
      '(¦3[▓▓]',
      '(=^-ω-^=)',
      '( ˘ω˘ )ｽﾔｧ',
      '(￣▽￣)~*',
      '٩(๑òωó๑)۶',
      '(´-ω-`)',
      '(＾－＾)V',
      '( っ`-´c)',
    ],
  },
];

export function findMemeSticker(
  keyword: string,
  customMemes?: CustomMemeSticker[]
): MemeStickerDef & { imageUrl?: string } {
  const clean = (keyword || '').trim().toLowerCase();
  if (customMemes && customMemes.length > 0 && clean) {
    const customMatch =
      customMemes.find(cm => cm.keyword.trim().toLowerCase() === clean) ||
      customMemes.find(
        cm =>
          cm.keyword.trim().toLowerCase().includes(clean) ||
          clean.includes(cm.keyword.trim().toLowerCase())
      );
    if (customMatch) {
      return {
        id: customMatch.id,
        tag: customMatch.keyword,
        aliases: [],
        caption: customMatch.keyword,
        bgColor: 'transparent',
        accentColor: '#334155',
        expression: 'peek',
        imageUrl: customMatch.imageUrl,
      };
    }
  }

  const exact = MEME_STICKERS.find(
    m =>
      m.tag.toLowerCase() === clean ||
      m.aliases.some(a => a.toLowerCase() === clean)
  );
  if (exact) return exact;

  const partial = MEME_STICKERS.find(
    m =>
      m.tag.toLowerCase().includes(clean) ||
      clean.includes(m.tag.toLowerCase()) ||
      m.aliases.some(a => clean.includes(a.toLowerCase()) || a.toLowerCase().includes(clean))
  );
  if (partial) return partial;

  return {
    id: `custom_${clean}`,
    tag: keyword.trim() || '表情包',
    aliases: [],
    caption: keyword.trim() || '表情包',
    bgColor: '#ffffff',
    accentColor: '#475569',
    expression: 'peek',
  };
}

function renderExpressionSvg(expression: MemeStickerDef['expression'], accent: string) {
  switch (expression) {
    case 'question':
      return (
        <g>
          <circle cx="42" cy="44" r="24" fill="#fff" stroke={accent} strokeWidth="2.5" />
          <circle cx="33" cy="40" r="3.2" fill="#1e293b" />
          <circle cx="51" cy="40" r="4.8" fill="#1e293b" />
          <circle cx="52.5" cy="38.5" r="1.4" fill="#fff" />
          <path d="M36 53 Q42 50 47 54" fill="none" stroke="#1e293b" strokeWidth="2.2" strokeLinecap="round" />
          <text x="64" y="25" fontSize="16" fontWeight="bold" fill={accent}>?</text>
        </g>
      );
    case 'peek':
      return (
        <g>
          <path d="M18 68 L18 32 Q42 18 66 32 L66 68" fill="#fff" stroke={accent} strokeWidth="2.5" />
          <circle cx="33" cy="44" r="3.5" fill="#1e293b" />
          <circle cx="51" cy="44" r="3.5" fill="#1e293b" />
          <path d="M12 52 L24 52 M60 52 L72 52" stroke={accent} strokeWidth="3" strokeLinecap="round" />
          <line x1="12" y1="68" x2="72" y2="68" stroke="#94a3b8" strokeWidth="2.5" strokeLinecap="round" />
        </g>
      );
    case 'cuddle':
      return (
        <g>
          <circle cx="32" cy="45" r="17" fill="#fff" stroke={accent} strokeWidth="2.2" />
          <circle cx="54" cy="45" r="17" fill="#fff" stroke={accent} strokeWidth="2.2" />
          <path d="M26 43 Q29 40 32 43 M36 43 Q39 40 42 43" fill="none" stroke="#1e293b" strokeWidth="2" strokeLinecap="round" />
          <path d="M47 43 Q50 40 53 43 M57 43 Q60 40 63 43" fill="none" stroke="#1e293b" strokeWidth="2" strokeLinecap="round" />
          <path d="M42 22 C42 18 48 18 48 22 C48 18 54 18 54 22 C54 27 48 31 48 31 C48 31 42 27 42 22 Z" fill={accent} />
        </g>
      );
    case 'cheer':
      return (
        <g>
          <circle cx="42" cy="45" r="22" fill="#fff" stroke={accent} strokeWidth="2.5" />
          <path d="M31 41 L37 44 L31 47 M53 41 L47 44 L53 47" fill="none" stroke="#1e293b" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M35 53 Q42 61 49 53 Z" fill={accent} />
          <path d="M16 24 L23 30 M68 24 L61 30 M42 11 L42 18" stroke={accent} strokeWidth="2.5" strokeLinecap="round" />
        </g>
      );
    case 'emo':
      return (
        <g>
          <circle cx="42" cy="46" r="22" fill="#fff" stroke={accent} strokeWidth="2.4" />
          <path d="M31 44 Q35 47 38 44 M46 44 Q49 47 53 44" fill="none" stroke="#1e293b" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M36 56 Q42 51 48 56" fill="none" stroke="#1e293b" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M24 22 Q29 14 37 19 Q44 12 52 19 Q59 17 60 23 Q54 27 28 27 Z" fill={accent} opacity="0.25" />
          <line x1="32" y1="28" x2="30" y2="35" stroke={accent} strokeWidth="2" strokeLinecap="round" />
          <line x1="52" y1="28" x2="50" y2="35" stroke={accent} strokeWidth="2" strokeLinecap="round" />
        </g>
      );
    case 'burn':
      return (
        <g>
          <circle cx="42" cy="47" r="21" fill="#fff" stroke={accent} strokeWidth="2.4" />
          <path d="M32 42 L38 48 M38 42 L32 48 M46 42 L52 48 M52 42 L46 48" stroke="#1e293b" strokeWidth="2" strokeLinecap="round" />
          <path d="M35 56 Q42 52 49 56" fill="none" stroke="#1e293b" strokeWidth="2" strokeLinecap="round" />
          <path d="M35 23 C33 14 40 12 42 18 C45 10 52 15 48 24 Z" fill={accent} />
        </g>
      );
    case 'muyu':
      return (
        <g>
          <ellipse cx="42" cy="49" rx="22" ry="15" fill="#fff" stroke={accent} strokeWidth="2.5" />
          <path d="M23 49 Q42 54 61 49" fill="none" stroke={accent} strokeWidth="2.2" />
          <line x1="53" y1="22" x2="43" y2="36" stroke="#1e293b" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="42" cy="36" r="4" fill={accent} />
          <text x="16" y="24" fontSize="10" fontWeight="bold" fill={accent}>+1</text>
        </g>
      );
    case 'sweat':
      return (
        <g>
          <circle cx="42" cy="45" r="22" fill="#fff" stroke={accent} strokeWidth="2.4" />
          <circle cx="34" cy="42" r="2.8" fill="#1e293b" />
          <circle cx="50" cy="42" r="2.8" fill="#1e293b" />
          <line x1="35" y1="54" x2="49" y2="54" stroke="#1e293b" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M62 28 C66 34 65 40 61 40 C57 40 56 34 62 28 Z" fill={accent} />
        </g>
      );
    case 'respect':
      return (
        <g>
          <circle cx="42" cy="44" r="22" fill="#fff" stroke={accent} strokeWidth="2.4" />
          <rect x="25" y="37" width="14" height="8" rx="2" fill="#0f172a" />
          <rect x="45" y="37" width="14" height="8" rx="2" fill="#0f172a" />
          <line x1="39" y1="40" x2="45" y2="40" stroke="#0f172a" strokeWidth="2" />
          <path d="M36 54 Q42 58 49 53" fill="none" stroke="#1e293b" strokeWidth="2.2" strokeLinecap="round" />
        </g>
      );
    case 'heart':
      return (
        <g>
          <circle cx="42" cy="46" r="21" fill="#fff" stroke={accent} strokeWidth="2.4" />
          <path d="M31 43 Q35 39 39 43 M45 43 Q49 39 53 43" fill="none" stroke="#1e293b" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M37 52 Q42 57 47 52" fill="none" stroke="#1e293b" strokeWidth="2" strokeLinecap="round" />
          <path d="M58 21 C58 17 63 17 63 21 C63 17 68 17 68 21 C68 26 63 30 63 30 C63 30 58 26 58 21 Z" fill={accent} />
        </g>
      );
    case 'sleepy':
      return (
        <g>
          <circle cx="42" cy="46" r="21" fill="#fff" stroke={accent} strokeWidth="2.4" />
          <path d="M30 44 Q35 47 39 44 M45 44 Q50 47 54 44" fill="none" stroke="#1e293b" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="42" cy="54" r="3" fill={accent} opacity="0.7" />
          <text x="58" y="25" fontSize="12" fontWeight="bold" fill={accent}>Z</text>
          <text x="66" y="18" fontSize="9" fontWeight="bold" fill={accent}>z</text>
        </g>
      );
    case 'speechless':
      return (
        <g>
          <circle cx="42" cy="44" r="22" fill="#fff" stroke={accent} strokeWidth="2.4" />
          <line x1="30" y1="41" x2="38" y2="41" stroke="#1e293b" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="46" y1="41" x2="54" y2="41" stroke="#1e293b" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="36" y1="53" x2="48" y2="53" stroke="#1e293b" strokeWidth="2" strokeLinecap="round" />
          <text x="61" y="28" fontSize="12" fontWeight="bold" fill={accent}>...</text>
        </g>
      );
    case 'pat':
      return (
        <g>
          <circle cx="42" cy="48" r="20" fill="#fff" stroke={accent} strokeWidth="2.4" />
          <path d="M32 45 Q35 42 38 45 M46 45 Q49 42 52 45" fill="none" stroke="#1e293b" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M37 54 Q42 58 47 54" fill="none" stroke="#1e293b" strokeWidth="2" strokeLinecap="round" />
          <path d="M29 24 Q42 18 55 24 Q55 30 42 30 Q29 30 29 24 Z" fill={accent} opacity="0.85" />
        </g>
      );
    case 'shock':
      return (
        <g>
          <circle cx="42" cy="45" r="22" fill="#fff" stroke={accent} strokeWidth="2.5" />
          <circle cx="34" cy="41" r="5" fill="#fff" stroke="#1e293b" strokeWidth="2" />
          <circle cx="34" cy="41" r="1.8" fill="#1e293b" />
          <circle cx="50" cy="41" r="5" fill="#fff" stroke="#1e293b" strokeWidth="2" />
          <circle cx="50" cy="41" r="1.8" fill="#1e293b" />
          <ellipse cx="42" cy="54" rx="4" ry="5.5" fill={accent} />
        </g>
      );
    case 'lie':
      return (
        <g>
          <ellipse cx="43" cy="50" rx="25" ry="13" fill="#fff" stroke={accent} strokeWidth="2.4" />
          <line x1="29" y1="47" x2="36" y2="47" stroke="#1e293b" strokeWidth="2" strokeLinecap="round" />
          <line x1="48" y1="47" x2="55" y2="47" stroke="#1e293b" strokeWidth="2" strokeLinecap="round" />
          <path d="M38 54 Q42 56 46 54" fill="none" stroke="#1e293b" strokeWidth="2" strokeLinecap="round" />
        </g>
      );
    case 'cry':
      return (
        <g>
          <circle cx="42" cy="45" r="21" fill="#fff" stroke={accent} strokeWidth="2.4" />
          <path d="M30 41 Q35 45 39 41 M45 41 Q49 45 54 41" fill="none" stroke="#1e293b" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="33" y1="46" x2="33" y2="57" stroke={accent} strokeWidth="2.5" strokeLinecap="round" />
          <line x1="51" y1="46" x2="51" y2="57" stroke={accent} strokeWidth="2.5" strokeLinecap="round" />
          <path d="M37 54 Q42 50 47 54" fill="none" stroke="#1e293b" strokeWidth="2" strokeLinecap="round" />
        </g>
      );
    case 'laugh':
      return (
        <g>
          <circle cx="42" cy="45" r="22" fill="#fff" stroke={accent} strokeWidth="2.4" />
          <path d="M30 40 L38 43 L30 46 M54 40 L46 43 L54 46" fill="none" stroke="#1e293b" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M33 50 Q42 62 51 50 Z" fill={accent} />
        </g>
      );
    case 'roger':
    default:
      return (
        <g>
          <circle cx="42" cy="45" r="21" fill="#fff" stroke={accent} strokeWidth="2.4" />
          <circle cx="34" cy="41" r="2.8" fill="#1e293b" />
          <circle cx="50" cy="41" r="2.8" fill="#1e293b" />
          <path d="M36 51 Q42 57 48 51" fill="none" stroke="#1e293b" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M58 29 L62 34 L70 23" fill="none" stroke={accent} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );
  }
}

export const MemeStickerCard: React.FC<{
  tag: string;
  imageUrl?: string;
  customMemes?: CustomMemeSticker[];
  compact?: boolean;
  onClick?: () => void;
  themeStyle?: ResolvedComponentStyle;
}> = ({ tag, imageUrl, customMemes, compact = false, onClick, themeStyle }) => {
  const def = findMemeSticker(tag, customMemes);
  const resolvedImageUrl = imageUrl || def.imageUrl;
  const radiusPx = themeStyle?.config.radiusPx ?? 16;

  if (resolvedImageUrl) {
    return (
      <div
        data-ui-component="chatMemeCard"
        onClick={onClick}
        className={`inline-flex flex-col items-center justify-center overflow-hidden select-none transition-transform active:scale-95 ${
          compact ? 'w-[84px] h-[84px]' : 'w-[120px] h-[120px]'
        } ${onClick ? 'cursor-pointer' : ''}`}
        style={
          themeStyle
            ? themeStyle.surfaceStyle
            : { borderRadius: `${radiusPx}px` }
        }
      >
        <img
          src={resolvedImageUrl}
          alt={tag || '微信表情包'}
          className="w-full h-full object-contain"
          style={{ borderRadius: `${radiusPx}px` }}
        />
      </div>
    );
  }

  return (
    <div
      data-ui-component="chatMemeCard"
      onClick={onClick}
      className={`inline-flex flex-col items-center justify-center select-none transition-transform active:scale-95 ${
        compact ? 'w-[88px]' : 'w-[114px]'
      } ${onClick ? 'cursor-pointer' : ''}`}
      style={
        themeStyle
          ? themeStyle.boxStyle
          : {
              backgroundColor: 'rgba(255, 255, 255, 0.86)',
              border: '1px solid rgba(255, 255, 255, 0.9)',
              borderRadius: '16px',
              padding: compact ? '6px 8px' : '8px 12px',
              boxShadow: '0 2px 10px rgba(15, 23, 42, 0.06)',
            }
      }
    >
      <svg
        viewBox="0 0 84 74"
        className={compact ? 'w-12 h-10' : 'w-[76px] h-[64px]'}
        aria-label={def.caption}
      >
        {renderExpressionSvg(def.expression, def.accentColor)}
      </svg>
      <span
        className={`mt-0.5 font-semibold text-center leading-tight line-clamp-1 ${
          compact ? 'text-[10px]' : 'text-[11px]'
        }`}
        style={{ color: themeStyle?.config.textColor || def.accentColor }}
      >
        {def.caption}
      </span>
    </div>
  );
};
