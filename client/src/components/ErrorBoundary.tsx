import { Component, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

type Props = { children: ReactNode };
type State = { error: Error | null };

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    try {
      navigator.sendBeacon?.(
        '/api/client-error',
        new Blob(
          [
            JSON.stringify({
              message: error.message,
              stack: error.stack,
              url: location.href,
            }),
          ],
          { type: 'application/json' },
        ),
      );
    } catch {
      /* logging is best-effort */
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas text-fg p-6">
        <div className="max-w-md w-full kf-panel p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-500/10 text-red-500 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-bold text-base text-fg">Terjadi kesalahan pada halaman</h1>
              <p className="text-xs text-fg-muted">Aplikasi mengalami error render yang tidak terduga.</p>
            </div>
          </div>
          <pre className="text-xs text-red-600 dark:text-red-300 bg-red-500/10 border border-red-500/20 rounded-xl p-3 whitespace-pre-wrap break-words max-h-40 overflow-auto font-mono">
            {this.state.error.message}
          </pre>
          <button onClick={() => location.reload()} className="kf-btn-primary w-full">
            <RotateCcw className="w-4 h-4" /> Muat ulang halaman
          </button>
        </div>
      </div>
    );
  }
}
