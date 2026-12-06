import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, type AuthStatus } from '../lib/api';
import { Hammer, Loader2 } from 'lucide-react';

export default function AuthPage() {
  const nav = useNavigate();
  const [mode, setMode] = useState<'setup' | 'login' | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get<AuthStatus>('/api/auth/status')
      .then((s) => { if (s.user) nav('/dashboard', { replace: true }); else setMode(s.initialized ? 'login' : 'setup'); })
      .catch(() => setMode('login'));
  }, [nav]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (mode === 'setup' && password !== confirm) { setError('Konfirmasi password tidak sama'); return; }
    setBusy(true);
    try {
      await api.post(`/api/auth/${mode === 'setup' ? 'setup' : 'login'}`, { username, password });
      nav('/', { replace: true });
      window.location.reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!mode) {
    return (
      <div className="min-h-full flex items-center justify-center bg-surface-200 p-4">
        <Loader2 className="w-6 h-6 animate-spin text-primary-600" />
      </div>
    );
  }

  return (
    <div className="min-h-full flex items-center justify-center bg-surface-50 p-4">
      <form onSubmit={submit} className="kf-panel w-full max-w-md p-8 kf-fade-in">
        <div className="text-center mb-8">
          <div className="w-14 h-14 rounded-2xl bg-primary-600 flex items-center justify-center mx-auto mb-4">
            <Hammer className="w-7 h-7 text-white" />
          </div>
          <h1 className="text-2xl font-bold mb-1 tracking-tight">KanvasForge</h1>
          <p className="text-sm text-ink-600">{mode === 'setup' ? 'Buat akun admin pertama' : 'Masuk ke workspace Anda'}</p>
        </div>
        <div className="space-y-5">
          <div>
            <label className="kf-label">Username</label>
            <input className="kf-input !py-2.5" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required minLength={3} placeholder="Masukkan username" />
          </div>
          <div>
            <label className="kf-label">Password</label>
            <input className="kf-input !py-2.5" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'setup' ? 'new-password' : 'current-password'} required minLength={8} placeholder="Masukkan password" />
            {mode === 'setup' && <p className="text-xs text-ink-500 mt-1.5">Minimal 8 karakter</p>}
          </div>
          {mode === 'setup' && (
            <div>
              <label className="kf-label">Konfirmasi Password</label>
              <input className="kf-input !py-2.5" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required placeholder="Ketik ulang password" />
            </div>
          )}
          {error && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">{error}</div>}
          <button className="kf-btn-primary w-full justify-center !py-2.5 !text-base" disabled={busy}>
            {busy && <Loader2 className="w-5 h-5 animate-spin" />}
            {mode === 'setup' ? 'Buat Akun & Mulai' : 'Masuk'}
          </button>
        </div>
      </form>
    </div>
  );
}
