import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, type AuthStatus } from '../lib/api';
import { useApp } from '../lib/store';
import { Hammer, Loader2, Sun, Moon, Eye, EyeOff, Sparkles, Pin, Code2 } from 'lucide-react';

export default function AuthPage() {
  const nav = useNavigate();
  const { theme, setTheme } = useApp();
  const [mode, setMode] = useState<'setup' | 'login' | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .get<AuthStatus>('/api/auth/status')
      .then((s) => {
        if (s.user) nav('/dashboard', { replace: true });
        else setMode(s.initialized ? 'login' : 'setup');
      })
      .catch(() => setMode('login'));
  }, [nav]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (mode === 'setup' && password !== confirm) {
      setError('Konfirmasi password tidak sama');
      return;
    }
    setBusy(true);
    try {
      await api.post(`/api/auth/${mode === 'setup' ? 'setup' : 'login'}`, { username, password });
      window.location.replace('/dashboard');
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  if (!mode) {
    return (
      <div className="min-h-full flex items-center justify-center bg-canvas p-4">
        <Loader2 className="w-6 h-6 animate-spin text-primary-600" />
      </div>
    );
  }

  return (
    <div className="min-h-full relative flex items-center justify-center bg-canvas p-4 overflow-hidden">
      {/* Subtle studio dot backdrop with radial spotlight */}
      <div
        className="pointer-events-none absolute inset-0 kf-dot-grid opacity-60"
        style={{
          maskImage: 'radial-gradient(ellipse 75% 65% at 50% 45%, black 20%, transparent 100%)',
          WebkitMaskImage: 'radial-gradient(ellipse 75% 65% at 50% 45%, black 20%, transparent 100%)',
        }}
      />
      <div className="pointer-events-none absolute top-[-180px] left-1/2 -translate-x-1/2 w-[560px] h-[360px] rounded-full bg-primary-500/12 blur-3xl" />

      {/* Theme toggle */}
      <button
        type="button"
        onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
        title={theme === 'light' ? 'Mode Gelap' : 'Mode Terang'}
        className="kf-btn-outline !p-2.5 fixed top-4 right-4 z-20"
      >
        {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
      </button>

      <div className="relative z-10 w-full max-w-md kf-fade-in">
        <form onSubmit={submit} className="kf-glass rounded-3xl border p-7 sm:p-8">
          <div className="text-center mb-6">
            <div className="w-13 h-13 rounded-2xl bg-primary-600 flex items-center justify-center mx-auto mb-4 shadow-md shadow-primary-600/25">
              <Hammer className="w-6 h-6 text-white" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-fg">KanvasForge</h1>
            <p className="text-sm text-fg-muted mt-1">
              {mode === 'setup' ? 'Buat akun admin pertama untuk mulai mendesain' : 'Masuk ke studio desain AI Anda'}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-1.5 mb-6">
            <span className="kf-badge bg-panel-subtle border border-line text-fg-muted text-[11px]">
              <Sparkles className="w-3 h-3 text-primary-500" /> Live Canvas
            </span>
            <span className="kf-badge bg-panel-subtle border border-line text-fg-muted text-[11px]">
              <Pin className="w-3 h-3 text-primary-500" /> Click-to-Pin AI
            </span>
            <span className="kf-badge bg-panel-subtle border border-line text-fg-muted text-[11px]">
              <Code2 className="w-3 h-3 text-primary-500" /> Multi-Framework
            </span>
          </div>

          <div className="space-y-4">
            <div>
              <label className="kf-label">Username</label>
              <input
                className="kf-input"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                required
                minLength={3}
                placeholder="Masukkan username"
              />
            </div>

            <div>
              <label className="kf-label">Password</label>
              <div className="relative">
                <input
                  className="kf-input !pr-10"
                  type={showPw ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={mode === 'setup' ? 'new-password' : 'current-password'}
                  required
                  minLength={8}
                  placeholder="Minimal 8 karakter"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? 'Sembunyikan password' : 'Lihat password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-fg-subtle hover:text-fg transition-colors cursor-pointer"
                >
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {mode === 'setup' && (
              <div>
                <label className="kf-label">Konfirmasi Password</label>
                <div className="relative">
                  <input
                    className="kf-input !pr-10"
                    type={showConfirm ? 'text' : 'password'}
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    autoComplete="new-password"
                    required
                    placeholder="Ketik ulang password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((v) => !v)}
                    aria-label={showConfirm ? 'Sembunyikan konfirmasi' : 'Lihat konfirmasi'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-fg-subtle hover:text-fg transition-colors cursor-pointer"
                  >
                    {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {error && (
              <div className="text-sm text-red-700 dark:text-red-300 bg-red-500/10 border border-red-500/25 rounded-xl px-3.5 py-2.5">
                {error}
              </div>
            )}

            <button type="submit" className="kf-btn-primary w-full !py-2.5 !text-sm mt-1" disabled={busy}>
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              {mode === 'setup' ? 'Buat Akun & Mulai' : 'Masuk ke Studio'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
