interface NativeFileResult {
  ok: boolean;
  path?: string;
  error?: string;
}

declare global {
  interface Window {
    WeimianNativeFiles?: {
      isAvailable?: () => boolean;
      copyText?: (text: string) => boolean;
      saveFile?: (reqId: string, filename: string, mimeType: string, base64Data: string) => void;
    };
    __weimianNativeFileResolve?: (reqId: string, result: NativeFileResult) => void;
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

async function saveViaNativeAndroid(filename: string, mimeType: string, base64Data: string): Promise<NativeFileResult> {
  const bridge = typeof window !== 'undefined' ? window.WeimianNativeFiles : undefined;
  if (!bridge || typeof bridge.saveFile !== 'function') {
    throw new Error('NO_NATIVE_FILE_BRIDGE');
  }
  const reqId = `nf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  return new Promise<NativeFileResult>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      pendingNativeFileResolvers.delete(reqId);
      reject(new Error('原生保存文件超时'));
    }, 15000);
    pendingNativeFileResolvers.set(reqId, res => {
      window.clearTimeout(timer);
      resolve(res);
    });
    try {
      bridge.saveFile!(reqId, filename, mimeType, base64Data);
    } catch (err) {
      window.clearTimeout(timer);
      pendingNativeFileResolvers.delete(reqId);
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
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
  let base64Raw = '';
  if (inputBlob) {
    blob = inputBlob;
  } else if (dataUrl) {
    const res = await fetch(dataUrl);
    blob = await res.blob();
  } else {
    blob = new Blob([content ?? ''], { type: `${mimeType};charset=utf-8` });
  }

  // 1. Android APK 原生直存系统 Download 目录
  if (typeof window !== 'undefined' && window.WeimianNativeFiles?.saveFile) {
    try {
      if (!base64Raw) {
        base64Raw = await blobToBase64Raw(blob);
      }
      const res = await saveViaNativeAndroid(filename, blob.type || mimeType, base64Raw);
      if (res.ok) {
        const msg = `已保存到手机「下载」目录：${res.path || filename}`;
        showAppToast(msg);
        return { ok: true, detail: msg };
      }
    } catch {
      // fall through to Web Share / anchor fallback
    }
  }

  // 2. 移动端或无原生桥接时，尝试系统分享面板（可另存为文件/发送到微信等）
  const isCapacitorOrMobileWebView =
    typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  if (isCapacitorOrMobileWebView && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], filename, { type: blob.type || mimeType });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: filename,
        });
        const msg = `已调起系统分享保存：${filename}`;
        showAppToast(msg);
        return { ok: true, detail: msg };
      }
    } catch (shareErr) {
      if (shareErr instanceof Error && shareErr.name === 'AbortError') {
        return { ok: false, detail: '已取消导出' };
      }
    }
  }

  // 3. 标准浏览器 Blob 下载（支持超大 JSON，不会触发 data URI 截断）
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    const msg = `已导出：${filename}`;
    showAppToast(msg);
    return { ok: true, detail: msg };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : '浏览器不支持直接下载';
    showAppToast(`导出失败：${errMsg}`);
    return { ok: false, detail: errMsg };
  }
}
