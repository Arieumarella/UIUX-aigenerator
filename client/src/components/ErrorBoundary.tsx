import { Component, type ReactNode } from 'react';

type Props = { children: ReactNode };
type State = { error: Error | null };

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    try {
      navigator.sendBeacon?.('/api/client-error', new Blob([JSON.stringify({
        message: error.message, stack: error.stack, url: location.href,
      })], { type: 'application/json' }));
    } catch { /* logging is best-effort */ }
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-100 p-6">
        <div className="max-w-md w-full bg-white rounded-xl border border-surface-200 p-6 space-y-3">
          <h1 className="font-semibold text-ink-900">Terjadi kesalahan pada halaman</h1>
          <pre className="text-xs text-red-600 bg-red-50 rounded-lg p-3 whitespace-pre-wrap break-words max-h-40 overflow-auto">{this.state.error.message}</pre>
          <button onClick={() => location.reload()} className="w-full rounded-lg bg-primary-600 text-white py-2 text-sm font-medium hover:bg-primary-700">Muat ulang</button>
        </div>
      </div>
    );
  }
}
