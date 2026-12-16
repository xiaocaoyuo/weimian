interface NativeFileResult {
  ok: boolean;
  path?: string;
  isPrivateFallback?: boolean;
  error?: string;
}

declare global {
  interface Window {
    WeimianNativeFiles?: {
      isAvailable?: () => boolean;
      copyText?: (text: string) => boolean;
      saveFile?: (reqId: string, filename: string, mimeType: string, base64Data: string) => void;
      beginSaveFile?: (reqId: string, filename: string, mimeType: string) => void;
      appendSaveFileChunk?: (reqId: string, base64Chunk: string) => void;
      finishSaveFile?: (reqId: string) => void;
      abortSaveFile?: (reqId: string) => void;
    };
    __weimianNativeFileResolve?: (reqId: string, result: NativeFileResult) => void;
    Capacitor?: unknown;
  }
}

const pendingNativeFileResolvers = new Map<string, (res: NativeFileResult) => void>();

if (typeof window !== 'undefined') {
  window.__weimianNativeFileResolve = (reqId: string, result: NativeFileResult) => {
    const resolver = pendingNativeFileResolvers.get(reqId);
    if (resolver) {
      pendingNativeFileResolvers.delete(reqId);
      resolver(result);
    }
  };
}

export function showAppToast(message: string) {
  if (typeof window === 'undefined' || !message) return;
  window.dispatchEvent(new CustomEvent('weimian-toast', { detail: message }));
}

function fallbackExecCommandCopy(text: string): boolean {
  if (typeof document === 'undefined') return false;
  let textarea: HTMLTextAreaElement | null = null;
  try {
    textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);

    const selection = document.getSelection();
    const prevRange = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;

    textarea.focus({ preventScroll: true });
    textarea.select();
    textarea.setSelectionRange(0, text.length);

    const ok = document.execCommand('copy');
    if (prevRange && selection) {
      selection.removeAllRanges();
      selection.addRange(prevRange);
    }
    return ok;
  } catch {
    return false;
  } finally {
    if (textarea && textarea.parentNode) {
      textarea.parentNode.removeChild(textarea);
    }
  }
}

export async function copyTextToClipboard(text: string, successTip = '已复制到剪贴板'): Promise<boolean> {
  const safeText = String(text ?? '');
  if (!safeText) return false;

  // 1. Android APK 原生 ClipboardManager 桥接（100% 绕过 WebView 剪贴板权限拦截）
  try {
    if (typeof window !== 'undefined' && window.WeimianNativeFiles?.copyText) {
      const ok = window.WeimianNativeFiles.copyText(safeText);
      if (ok) {
        if (successTip) showAppToast(successTip);
        return true;
      }
    }
  } catch {
    // fallback to Web API
  }

  // 2. 现代浏览器 Clipboard API
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(safeText);
      if (successTip) showAppToast(successTip);
      return true;
    }
  } catch {
    // fallback to execCommand
  }

  // 3. 兼容 WebView / 非 HTTPS 环境 execCommand('copy')
  const ok = fallbackExecCommandCopy(safeText);
  if (ok) {
    if (successTip) showAppToast(successTip);
    return true;
  }

  showAppToast('复制失败，请使用「选字」弹窗手动复制');
  return false;
}

function uint8ToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + CHUNK)));
  }
  return btoa(parts.join(''));
}

async function blobToBase64Raw(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  return uint8ToBase64(new Uint8Array(buf));
}

async function saveViaNativeAndroid(filename: string, mimeType: string, blob: Blob): Promise<NativeFileResult> {
  const bridge = typeof window !== 'undefined' ? window.WeimianNativeFiles : undefined;
  if (!bridge) {
    throw new Error('NO_NATIVE_FILE_BRIDGE');
  }

  const supportsChunked =
    typeof bridge.beginSaveFile === 'function' &&
    typeof bridge.appendSaveFileChunk === 'function' &&
    typeof bridge.finishSaveFile === 'function';

  if (!supportsChunked && typeof bridge.saveFile !== 'function') {
    throw new Error('NO_NATIVE_FILE_BRIDGE');
  }

  const reqId = `nf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  if (supportsChunked) {
    return new Promise<NativeFileResult>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        pendingNativeFileResolvers.delete(reqId);
        try {
          bridge.abortSaveFile?.(reqId);
        } catch {
          // ignore
        }
        reject(new Error('原生保存文件超时'));
      }, 45000);

      pendingNativeFileResolvers.set(reqId, res => {
        window.clearTimeout(timer);
        resolve(res);
      });

      (async () => {
        try {
          bridge.beginSaveFile!(reqId, filename, mimeType);
          // 必须为 3 的倍数（96 KB），既保证 Base64 无中间 "=" 填充，又远低于 Android Binder IPC 单次上限
          const CHUNK_BYTES = 96 * 1024;
          let chunkIdx = 0;
          for (let offset = 0; offset < blob.size; offset += CHUNK_BYTES) {
            const sliceBuf = await blob.slice(offset, Math.min(blob.size, offset + CHUNK_BYTES)).arrayBuffer();
            const chunkB64 = uint8ToBase64(new Uint8Array(sliceBuf));
            bridge.appendSaveFileChunk!(reqId, chunkB64);
            chunkIdx++;
            if (chunkIdx % 4 === 0) {
              await new Promise<void>(r => window.setTimeout(r, 0));
            }
          }
          bridge.finishSaveFile!(reqId);
        } catch (err) {
          window.clearTimeout(timer);
          pendingNativeFileResolvers.delete(reqId);
          try {
            bridge.abortSaveFile?.(reqId);
          } catch {
            // ignore
          }
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      })();
    });
  }

  const base64Data = await blobToBase64Raw(blob);
  return new Promise<NativeFileResult>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      pendingNativeFileResolvers.delete(reqId);
      reject(new Error('原生保存文件超时'));
    }, 20000);
    pendingNativeFileResolvers.set(reqId, res => {
      window.clearTimeout(timer);
      resolve(res);
    });
    try {
      const legacyMime = mimeType.includes('json') ? 'application/octet-stream' : mimeType;
      bridge.saveFile!(reqId, filename, legacyMime, base64Data);
    } catch (err) {
      window.clearTimeout(timer);
      pendingNativeFileResolvers.delete(reqId);
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

async function trySystemShareSave(blob: Blob, filename: string, mimeType: string): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return 'unsupported';
  }
  try {
    const file = new File([blob], filename, { type: blob.type || mimeType });
    if (!navigator.canShare || navigator.canShare({ files: [file] })) {
      await navigator.share({
        files: [file],
        title: filename,
      });
      return 'shared';
    }
    return 'unsupported';
  } catch (shareErr) {
    if (shareErr instanceof Error && shareErr.name === 'AbortError') {
      return 'cancelled';
    }
    return 'unsupported';
  }
}

export async function saveExportFile(options: {
  filename: string;
  content?: string;
  blob?: Blob;
  dataUrl?: string;
  mimeType?: string;
}): Promise<{ ok: boolean; detail: string }> {
  const { filename, content, blob: inputBlob, dataUrl, mimeType = 'application/json' } = options;

  let blob: Blob;
  if (inputBlob) {
    blob = inputBlob;
  } else if (dataUrl) {
    const res = await fetch(dataUrl);
    blob = await res.blob();
  } else {
    blob = new Blob([content ?? ''], { type: `${mimeType};charset=utf-8` });
  }

  const resolvedMime = blob.type || mimeType;
  const hasNativeBridge =
    typeof window !== 'undefined' &&
    Boolean(window.WeimianNativeFiles?.beginSaveFile || window.WeimianNativeFiles?.saveFile);

  // 1. Android APK 原生直存手机 Download/weimian 文件夹
  if (hasNativeBridge) {
    let nativeErrDetail = '';
    try {
      const res = await saveViaNativeAndroid(filename, resolvedMime, blob);
      const savedPath = res.path || filename;
      const isHiddenPrivateDir = Boolean(res.isPrivateFallback) || /\/Android\/data\//i.test(savedPath);

      if (res.ok && !isHiddenPrivateDir) {
        const msg = `已保存到手机「Download/weimian」文件夹：${savedPath}`;
        showAppToast(msg);
        return { ok: true, detail: msg };
      }

      if (res.ok && isHiddenPrivateDir) {
        const shareStatus = await trySystemShareSave(blob, filename, resolvedMime);
        if (shareStatus === 'shared') {
          const msg = `已调起系统保存/分享，并同步存有一份至：${savedPath}`;
          showAppToast(msg);
          return { ok: true, detail: msg };
        }
        const msg = `未能写入公共 Download/weimian（${res.error || '请允许存储权限后重试'}），已暂存在：${savedPath}`;
        showAppToast(msg);
        return { ok: false, detail: msg };
      }

      nativeErrDetail = res.error || '原生写入未返回成功状态';
    } catch (err) {
      nativeErrDetail = err instanceof Error ? err.message : String(err);
    }

    const shareStatus = await trySystemShareSave(blob, filename, resolvedMime);
    if (shareStatus === 'shared') {
      const msg = `已调起系统保存：${filename}`;
      showAppToast(msg);
      return { ok: true, detail: msg };
    }
    if (shareStatus === 'cancelled') {
      return { ok: false, detail: '已取消导出' };
    }

    const failMsg = `手机端保存失败：${nativeErrDetail || '存储写入异常'}`;
    showAppToast(failMsg);
    return { ok: false, detail: failMsg };
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  const isAndroidWebView =
    isAndroid && (/;\s*wv\b/i.test(ua) || Boolean(typeof window !== 'undefined' && window.Capacitor));

  // 2. iOS 或无原生文件桥接的旧版 Android APK：优先调起系统“存储到文件 / 分享”
  if (isIOS || isAndroidWebView) {
    const shareStatus = await trySystemShareSave(blob, filename, resolvedMime);
    if (shareStatus === 'shared') {
      const msg = `已调起系统保存：${filename}`;
      showAppToast(msg);
      return { ok: true, detail: msg };
    }
    if (shareStatus === 'cancelled') {
      return { ok: false, detail: '已取消导出' };
    }
    if (isAndroidWebView) {
      const msg =
        '你手机当前安装的还是旧版 APP 安装包（未内置文件直存通道），请用新版 APK 覆盖安装即可直接在 APP 内导出到 Download/weimian；若暂时不换包，全量备份可用下方「6 位转移码」迁移。';
      showAppToast(msg);
      return { ok: false, detail: msg };
    }
  }

  // 3. 标准手机/桌面浏览器 Blob 下载（Android 浏览器会直接落入手机 Download 目录）
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    const msg = isAndroid
      ? `已通过浏览器下载到手机「Download」目录：${filename}`
      : `已导出：${filename}`;
    showAppToast(msg);
    return { ok: true, detail: msg };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : '浏览器不支持直接下载';
    showAppToast(`导出失败：${errMsg}`);
    return { ok: false, detail: errMsg };
  }
}
