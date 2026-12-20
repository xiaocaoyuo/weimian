import React from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, X, Check, Copy, Trash2 } from 'lucide-react';

export interface ExpandableTextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  modalTitle?: string;
  containerClassName?: string;
  hideExpandButton?: boolean;
  /** 点击弹窗“完成并保存”时额外触发的回调（传入最新文本），适合需要立即落盘的场景 */
  onModalSave?: (value: string) => void;
  /** 弹窗内是否使用浅色/深色主题（默认浅色白底，确保长文本清晰易读） */
  modalTheme?: 'light' | 'dark';
}

export const ExpandableTextarea = React.forwardRef<HTMLTextAreaElement, ExpandableTextareaProps>(
  (
    {
      modalTitle,
      containerClassName = '',
      hideExpandButton = false,
      onModalSave,
      modalTheme = 'light',
      className = '',
      value,
      defaultValue,
      onChange,
      onBlur,
      disabled,
      readOnly,
      placeholder,
      maxLength,
      ...rest
    },
    ref
  ) => {
    const [open, setOpen] = React.useState(false);
    const [draft, setDraft] = React.useState('');
    const [copied, setCopied] = React.useState(false);
    const modalTextareaRef = React.useRef<HTMLTextAreaElement | null>(null);

    const currentText =
      typeof value === 'string'
        ? value
        : value !== undefined
        ? String(value)
        : typeof defaultValue === 'string'
        ? defaultValue
        : '';

    const resolvedTitle =
      modalTitle ||
      (typeof rest.title === 'string' && rest.title.trim()) ||
      (readOnly ? '查看完整内容' : '编辑完整内容');

    const handleOpen = (e: React.MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setDraft(currentText);
      setCopied(false);
      setOpen(true);
    };

    React.useEffect(() => {
      if (!open) return;
      const timer = window.setTimeout(() => {
        const el = modalTextareaRef.current;
        if (!el) return;
        el.focus();
        const len = el.value.length;
        try {
          el.setSelectionRange(len, len);
        } catch {
          // ignore
        }
      }, 60);
      const onKeyDown = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') {
          ev.stopPropagation();
          setOpen(false);
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => {
        window.clearTimeout(timer);
        window.removeEventListener('keydown', onKeyDown);
      };
    }, [open]);

    const handleSave = () => {
      if (!readOnly && !disabled) {
        const syntheticEvent = {
          target: { value: draft, name: rest.name || '' },
          currentTarget: { value: draft, name: rest.name || '' },
        } as unknown as React.ChangeEvent<HTMLTextAreaElement>;
        onChange?.(syntheticEvent);
        onModalSave?.(draft);
        if (!onModalSave && onBlur) {
          const blurEvent = {
            target: { value: draft, name: rest.name || '' },
            currentTarget: { value: draft, name: rest.name || '' },
          } as unknown as React.FocusEvent<HTMLTextAreaElement>;
          onBlur(blurEvent);
        }
      }
      setOpen(false);
    };

    const handleCopy = async () => {
      try {
        await navigator.clipboard.writeText(draft);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      } catch {
        // ignore clipboard errors
      }
    };

    const isDark = modalTheme === 'dark';
    const hasResizeClass = /\bresize-(y|x|both|none)\b/.test(className);
    const cleanedClassName = className
      .replace(/\bresize-(y|x|both|none)\b/g, '')
      .trim();

    const finalTextareaClass = `${cleanedClassName} resize-none ${
      hideExpandButton ? '' : 'pr-9 pb-7'
    }`.trim();
    void hasResizeClass;

    return (
      <>
        <div className={`relative w-full ${containerClassName}`.trim()}>
          <textarea
            ref={ref}
            value={value}
            defaultValue={defaultValue}
            onChange={onChange}
            onBlur={onBlur}
            disabled={disabled}
            readOnly={readOnly}
            placeholder={placeholder}
            maxLength={maxLength}
            className={finalTextareaClass}
            {...rest}
          />
          {!hideExpandButton && (
            <button
              type="button"
              onClick={handleOpen}
              aria-label={`展开编辑：${resolvedTitle}`}
              title="点击放大全屏观看与编辑"
              className={`absolute bottom-1.5 right-1.5 min-w-[26px] min-h-[26px] p-1 rounded-lg flex items-center justify-center transition-all cursor-pointer active:scale-90 shadow-xs border ${
                isDark
                  ? 'bg-slate-800/80 hover:bg-slate-700 text-white/85 border-white/25'
                  : 'bg-white/90 hover:bg-sky-50 text-slate-500 hover:text-sky-600 border-slate-300/80'
              }`}
            >
              <Maximize2 className="w-3.5 h-3.5 stroke-[2.2]" />
            </button>
          )}
        </div>

        {open &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              className="fixed inset-0 z-[9999] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
              onClick={e => {
                if (e.target === e.currentTarget && draft === currentText) {
                  setOpen(false);
                }
              }}
            >
              <div
                className={`w-full max-w-lg h-[82dvh] max-h-[760px] rounded-3xl shadow-2xl border flex flex-col overflow-hidden animate-fade-in ${
                  isDark
                    ? 'bg-slate-900 border-white/15 text-white'
                    : 'bg-white border-slate-200 text-slate-900'
                }`}
                onClick={e => e.stopPropagation()}
              >
                {/* 顶栏 */}
                <div
                  className={`px-4 py-3 flex items-center justify-between gap-2 border-b shrink-0 ${
                    isDark ? 'border-white/10 bg-slate-900' : 'border-slate-100 bg-slate-50/90'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-bold truncate">{resolvedTitle}</h3>
                    <div
                      className={`text-[11px] font-mono mt-0.5 ${
                        isDark ? 'text-white/55' : 'text-slate-500'
                      }`}
                    >
                      共 {draft.length} 字
                      {maxLength ? ` / ${maxLength}` : ''}
                      {readOnly ? '（只读查看）' : '（放大编辑模式）'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors shrink-0 ${
                      isDark
                        ? 'bg-white/10 hover:bg-white/20 text-white'
                        : 'bg-slate-200/70 hover:bg-slate-200 text-slate-600'
                    }`}
                    aria-label="关闭"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* 编辑区 */}
                <div className="flex-1 min-h-0 p-3.5 flex flex-col">
                  <textarea
                    ref={modalTextareaRef}
                    value={draft}
                    readOnly={readOnly}
                    disabled={disabled}
                    maxLength={maxLength}
                    placeholder={placeholder}
                    onChange={e => setDraft(e.target.value)}
                    className={`flex-1 w-full min-h-0 p-3.5 rounded-2xl border text-[14px] leading-relaxed outline-none resize-none select-text whitespace-pre-wrap break-words ${
                      isDark
                        ? 'bg-slate-800 border-white/15 text-white placeholder:text-white/40 focus:border-sky-400'
                        : 'bg-slate-50/70 focus:bg-white border-slate-200 text-slate-900 placeholder:text-slate-400 focus:border-sky-500'
                    }`}
                  />
                </div>

                {/* 底栏 */}
                <div
                  className={`px-4 py-3 border-t flex items-center justify-between gap-2 shrink-0 ${
                    isDark ? 'border-white/10 bg-slate-900' : 'border-slate-100 bg-slate-50/90'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCopy}
                      className={`px-2.5 py-2 rounded-xl text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors border ${
                        isDark
                          ? 'bg-white/10 hover:bg-white/15 text-white border-white/15'
                          : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{copied ? '已复制' : '复制'}</span>
                    </button>
                    {!readOnly && !disabled && (
                      <button
                        type="button"
                        onClick={() => setDraft('')}
                        disabled={!draft}
                        className={`px-2.5 py-2 rounded-xl text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors border disabled:opacity-40 ${
                          isDark
                            ? 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border-rose-400/25'
                            : 'bg-rose-50 hover:bg-rose-100 text-rose-600 border-rose-200'
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>清空</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer border ${
                        isDark
                          ? 'bg-white/10 hover:bg-white/15 text-white border-white/15'
                          : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {readOnly ? '关闭' : '取消'}
                    </button>
                    {!readOnly && !disabled && (
                      <button
                        type="button"
                        onClick={handleSave}
                        className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold flex items-center gap-1 shadow-sm cursor-pointer active:scale-95 transition-all"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>完成并保存</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>,
            document.body
          )}
      </>
    );
  }
);

ExpandableTextarea.displayName = 'ExpandableTextarea';
