import React from 'react';
import { showAppToast } from './deviceTransfer';

interface BackHandlerEntry {
  id: number;
  priority: number;
  seq: number;
  handler: () => boolean;
}

declare global {
  interface Window {
    __weimianHandleBack?: () => 'handled' | 'exit';
  }
}

let nextHandlerId = 1;
let nextSeq = 1;
const handlers = new Map<number, BackHandlerEntry>();
let lastRootBackAt = 0;

export function registerBackHandler(priority: number, handler: () => boolean): () => void {
  const id = nextHandlerId++;
  const seq = nextSeq++;
  handlers.set(id, { id, priority, seq, handler });
  return () => {
    handlers.delete(id);
  };
}

export function useBackHandler(active: boolean, onBack: () => void, priority = 50) {
  const callbackRef = React.useRef(onBack);
  callbackRef.current = onBack;

  React.useEffect(() => {
    if (!active) return;
    return registerBackHandler(priority, () => {
      callbackRef.current();
      return true;
    });
  }, [active, priority]);
}

/**
 * 仅执行应用内部页面/弹窗层级回退，不触发桌面退出提示
 */
export function dispatchBackStepOnly(): boolean {
  const sorted = Array.from(handlers.values()).sort(
    (a, b) => b.priority - a.priority || b.seq - a.seq
  );
  for (const entry of sorted) {
    try {
      if (entry.handler()) {
        return true;
      }
    } catch {
      // ignore individual handler errors
    }
  }
  return false;
}

export function hasActiveBackLayer(): boolean {
  return handlers.size > 0;
}

/**
 * 微信式逐级返回调度器：
 * 1. 先逐级关闭预览大图、弹窗、抽屉、设置页、角色主页、聊天页，再从其他底部标签回到「未眠」首页；
 * 2. 已在「未眠」首页且无任何遮罩层时，首次提示“再按一次返回手机桌面”，2 秒内再按一次返回桌面。
 */
export function dispatchBackStep(): 'handled' | 'exit' {
  if (dispatchBackStepOnly()) {
    lastRootBackAt = 0;
    return 'handled';
  }

  const now = Date.now();
  if (now - lastRootBackAt < 2000) {
    lastRootBackAt = 0;
    return 'exit';
  }

  lastRootBackAt = now;
  showAppToast('再按一次返回手机桌面');
  return 'handled';
}

export function installAppBackBridge(): () => void {
  if (typeof window === 'undefined') return () => {};

  window.__weimianHandleBack = () => dispatchBackStep();

  const ensureSentinel = () => {
    try {
      const st = window.history.state as Record<string, unknown> | null;
      if (!st || st.wmGuard !== true) {
        window.history.pushState({ ...(st && typeof st === 'object' ? st : {}), wmGuard: true }, '');
      }
    } catch {
      // ignore history errors
    }
  };

  ensureSentinel();

  const onUserActivate = () => {
    ensureSentinel();
  };

  let exitingHistory = false;
  const onPopState = () => {
    if (exitingHistory) {
      exitingHistory = false;
      return;
    }
    const res = dispatchBackStep();
    if (res === 'handled') {
      ensureSentinel();
    } else {
      // 允许浏览器或旧版 WebView 真正退出/回退一页
      exitingHistory = false;
    }
  };

  window.addEventListener('pointerdown', onUserActivate, { passive: true });
  window.addEventListener('popstate', onPopState);

  return () => {
    window.removeEventListener('pointerdown', onUserActivate);
    window.removeEventListener('popstate', onPopState);
    if (window.__weimianHandleBack) {
      delete window.__weimianHandleBack;
    }
  };
}
