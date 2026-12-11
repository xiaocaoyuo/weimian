import React from 'react';
import { RefreshCw, ArrowLeft, AlertTriangle } from 'lucide-react';
import { addLog } from '../utils/logger';

interface Props {
  children: React.ReactNode;
  resetKey?: string | number;
  onReset?: () => void;
  title?: string;
  compact?: boolean;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: unknown): State {
    const message =
      error instanceof Error
        ? error.message || error.name
        : typeof error === 'string'
        ? error
        : '未知界面渲染异常';
    return {
      hasError: true,
      errorMessage: message,
    };
  }

  componentDidCatch(error: unknown, errorInfo: React.ErrorInfo): void {
    addLog(
      'error',
      'RenderBoundary',
      error instanceof Error ? error.message : '界面渲染异常',
      {
        error: error instanceof Error ? `${error.name}: ${error.message}\n${error.stack || ''}` : String(error),
        componentStack: errorInfo?.componentStack,
      }
    );
  }

  componentDidUpdate(prevProps: Props): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  private handleRecover = () => {
    this.setState({ hasError: false, errorMessage: '' });
    if (this.props.onReset) {
      this.props.onReset();
    }
  };

  private handleReload = () => {
    try {
      window.location.reload();
    } catch {
      this.handleRecover();
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { onReset, title = '界面遇到一点小问题', compact = false } = this.props;

    return (
      <div
        className={`${
          compact ? 'flex-1 min-h-0 h-full' : 'min-h-screen'
        } w-full flex items-center justify-center p-5 bg-slate-100/95 backdrop-blur-md z-50`}
      >
        <div className="w-full max-w-sm rounded-3xl bg-white/95 border border-slate-200/80 shadow-xl p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200/70 flex items-center justify-center mx-auto text-amber-500">
            <AlertTriangle className="w-6 h-6" />
          </div>

          <div className="space-y-1.5">
            <h2 className="text-base font-semibold text-slate-900">{title}</h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              已拦截此次异常，避免黑屏退出。你可以返回列表或刷新恢复。
            </p>
          </div>

          {this.state.errorMessage && (
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2 text-left text-[11px] text-slate-600 break-all max-h-28 overflow-y-auto select-text">
              {this.state.errorMessage}
            </div>
          )}

          <div className="flex flex-col gap-2 pt-1">
            {onReset && (
              <button
                type="button"
                onClick={this.handleRecover}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-900 text-white text-sm font-medium flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>返回会话列表</span>
              </button>
            )}
            <button
              type="button"
              onClick={this.handleReload}
              className={`w-full py-2.5 px-4 rounded-xl text-sm font-medium flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer ${
                onReset
                  ? 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
                  : 'bg-slate-900 text-white'
              }`}
            >
              <RefreshCw className="w-4 h-4" />
              <span>刷新网页恢复</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
