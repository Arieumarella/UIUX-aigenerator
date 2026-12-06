import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useApp } from '../lib/store';
import { toast } from '../lib/toast';
import { ArrowLeft, Check, Loader2, Sun, Moon, Eye, EyeOff } from 'lucide-react';

interface RouterConfig {
  baseUrl: string; apiKey: string;
  architectModel: string; designerModel: string; patcherModel: string;
  compilerModel: string; fallbackModel: string;
  maxTokens: number; temperature: number;
}
interface Status { initialized: boolean; user: { username: string } | null }

const EMPTY: RouterConfig = {
  baseUrl: '', apiKey: '', architectModel: '', designerModel: '',
  patcherModel: '', compilerModel: '', fallbackModel: '',
  maxTokens: 8192, temperature: 0.4,
};

export default function SettingsPage() {
  const nav = useNavigate();
  const { theme, setTheme } = useApp();
  const [cfg, setCfg] = useState<RouterConfig>(EMPTY);
  const [hasKey, setHasKey] = useState(false);
  const [test, setTest] = useState<{ state: 'idle' | 'busy' | 'ok' | 'err'; msg?: string }>({ state: 'idle' });
  const [saved, setSaved] = useState(false);
  const set = (patch: Partial<RouterConfig>) => setCfg((c) => ({ ...c, ...patch }));

  const [pwForm, setPwForm] = useState({ current: '', new: '', confirm: '' });
  const [showPw, setShowPw] = useState({ current: false, new: false, confirm: false });

  useEffect(() => {
    api.get<Status>('/api/auth/status').then((s) => { if (!s.user) nav('/', { replace: true }); });
    api.get<RouterConfig & { hasApiKey?: boolean }>('/api/settings/router')
      .then((r) => { setCfg({ ...EMPTY, ...r, apiKey: '' }); setHasKey(!!r.hasApiKey); })
      .catch(() => {});
  }, [nav]);

  const save = async (withTest: boolean) => {
    setSaved(false);
    if (withTest) setTest({ state: 'busy' });
    try {
      await api.put('/api/settings/router', cfg);
      setSaved(true); setHasKey(true);
      if (!withTest) { toast.success('Config tersimpan'); return; }
      const t = await api.post<{ ok: boolean; error?: string; modelUsed?: string }>('/api/settings/router/test', {});
      setTest(t.ok ? { state: 'ok', msg: `Model: ${t.modelUsed}` } : { state: 'err', msg: t.error });
    } catch (e) {
      const msg = String((e as Error).message).slice(0, 120);
      setTest({ state: 'err', msg });
      toast.error(msg);
    }
  };

  const changePw = useMutation({
    mutationFn: async () => {
      if (pwForm.new !== pwForm.confirm) throw new Error('Password baru tidak cocok');
      if (pwForm.new.length < 8) throw new Error('Password min 8 karakter');
      await api.post('/api/auth/change-password', { currentPassword: pwForm.current, newPassword: pwForm.new });
    },
    onSuccess: () => {
      toast.success('Password berhasil diubah');
      setPwForm({ current: '', new: '', confirm: '' });
    },
    onError: (err: any) => toast.error(err.message || 'Gagal ubah password'),
  });

  return (
    <div className="min-h-full bg-gradient-to-br from-surface-50 via-surface-50 to-primary-50/20 dark:from-surface-50 dark:via-surface-50 dark:to-surface-100">
      <header className="kf-glass border-b border-surface-200/50 dark:border-surface-300/50">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center">
          <button className="kf-btn-ghost !px-3" onClick={() => nav('/dashboard')}>
            <ArrowLeft className="w-4 h-4" /> Dashboard
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
        <div>
          <h1 className="text-4xl font-bold tracking-tight mb-2">Settings</h1>
          <p className="text-ink-600 dark:text-ink-400">Konfigurasi AI router, theme & keamanan akun</p>
        </div>

        {/* Theme */}
        <div className="kf-panel overflow-hidden">
          <div className="border-b border-surface-200 dark:border-surface-300 px-6 py-4 bg-surface-50/50 dark:bg-surface-100/50">
            <h2 className="font-semibold text-lg">Appearance</h2>
            <p className="text-sm text-ink-600 dark:text-ink-400 mt-0.5">Theme & tampilan aplikasi</p>
          </div>
          <div className="p-6">
            <label className="kf-label">Theme</label>
            <div className="flex gap-3">
              <button
                className={'flex-1 kf-btn-outline !justify-start gap-3 ' + (theme === 'light' ? '!border-primary-500 !bg-primary-50 dark:!bg-primary-900/20' : '')}
                onClick={() => setTheme('light')}
              >
                <Sun className="w-5 h-5" />
                <span>Light</span>
              </button>
              <button
                className={'flex-1 kf-btn-outline !justify-start gap-3 ' + (theme === 'dark' ? '!border-primary-500 !bg-primary-50 dark:!bg-primary-900/20' : '')}
                onClick={() => setTheme('dark')}
              >
                <Moon className="w-5 h-5" />
                <span>Dark</span>
              </button>
            </div>
          </div>
        </div>

        {/* AI Router */}
        <div className="kf-panel overflow-hidden">
          <div className="border-b border-surface-200 dark:border-surface-300 px-6 py-4 bg-surface-50/50 dark:bg-surface-100/50">
            <h2 className="font-semibold text-lg">AI Router</h2>
            <p className="text-sm text-ink-600 dark:text-ink-400 mt-0.5">Endpoint OpenAI-compatible (9Router atau provider lain)</p>
          </div>
          <div className="p-6 space-y-6">
            <div>
              <label className="kf-label">Base URL</label>
              <input className="kf-input" value={cfg.baseUrl} placeholder="https://9router.example.com/v1"
                onChange={(e) => set({ baseUrl: e.target.value })} />
            </div>
            <div>
              <label className="kf-label">
                API Key {hasKey && <span className="text-emerald-600 dark:text-emerald-400 font-normal">(tersimpan — kosongkan agar tidak berubah)</span>}
              </label>
              <input className="kf-input" type="password" value={cfg.apiKey} placeholder={hasKey ? '••••••••' : 'sk-...'}
                onChange={(e) => set({ apiKey: e.target.value })} />
              <p className="text-xs text-ink-500 dark:text-ink-500 mt-1.5">Key disimpan aman, tidak pernah dikirim ke client</p>
            </div>

            <div>
              <p className="kf-label mb-3">Model Roles</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-sm font-medium text-ink-700 dark:text-ink-300 mb-1.5 block">
                    Architect <span className="text-ink-500 dark:text-ink-500 font-normal">— PRD & rencana</span>
                  </label>
                  <input className="kf-input" value={cfg.architectModel} onChange={(e) => set({ architectModel: e.target.value })} />
                </div>
                <div>
                  <label className="text-sm font-medium text-ink-700 dark:text-ink-300 mb-1.5 block">
                    Designer <span className="text-ink-500 dark:text-ink-500 font-normal">— generate UI</span>
                  </label>
                  <input className="kf-input" value={cfg.designerModel} onChange={(e) => set({ designerModel: e.target.value })} />
                </div>
                <div>
                  <label className="text-sm font-medium text-ink-700 dark:text-ink-300 mb-1.5 block">
                    Patcher <span className="text-ink-500 dark:text-ink-500 font-normal">— patch per elemen</span>
                  </label>
                  <input className="kf-input" value={cfg.patcherModel} onChange={(e) => set({ patcherModel: e.target.value })} />
                </div>
                <div>
                  <label className="text-sm font-medium text-ink-700 dark:text-ink-300 mb-1.5 block">
                    Compiler <span className="text-ink-500 dark:text-ink-500 font-normal">— gabung HTML final</span>
                  </label>
                  <input className="kf-input" value={cfg.compilerModel} onChange={(e) => set({ compilerModel: e.target.value })} />
                </div>
                <div>
                  <label className="text-sm font-medium text-ink-700 dark:text-ink-300 mb-1.5 block">
                    Fallback <span className="text-ink-500 dark:text-ink-500 font-normal">— jika role gagal</span>
                  </label>
                  <input className="kf-input" value={cfg.fallbackModel} onChange={(e) => set({ fallbackModel: e.target.value })} />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="kf-label">Max Tokens</label>
                <input className="kf-input" type="number" min={256} max={65536} value={cfg.maxTokens}
                  onChange={(e) => set({ maxTokens: Number(e.target.value) })} />
              </div>
              <div>
                <label className="kf-label">Temperature</label>
                <input className="kf-input" type="number" min={0} max={2} step={0.1} value={cfg.temperature}
                  onChange={(e) => set({ temperature: Number(e.target.value) })} />
              </div>
            </div>
          </div>

          <div className="border-t border-surface-200 dark:border-surface-300 px-6 py-4 bg-surface-50/50 dark:bg-surface-100/50 flex items-center gap-3 flex-wrap">
            <button className="kf-btn-primary !px-5" onClick={() => save(false)}>Simpan Konfigurasi</button>
            <button className="kf-btn-outline" onClick={() => save(true)} disabled={test.state === 'busy'}>
              {test.state === 'busy' ? <Loader2 className="w-4 h-4 animate-spin" /> : null} Test Koneksi
            </button>
            {saved && <span className="text-sm text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5"><Check className="w-4 h-4" /> Tersimpan</span>}
            {test.state === 'ok' && <span className="text-sm text-emerald-700 dark:text-emerald-400">✓ {test.msg}</span>}
            {test.state === 'err' && <span className="text-sm text-red-700 dark:text-red-400" title={test.msg}>✗ {test.msg}</span>}
          </div>
        </div>

        {/* Password */}
        <div className="kf-panel overflow-hidden">
          <div className="border-b border-surface-200 dark:border-surface-300 px-6 py-4 bg-surface-50/50 dark:bg-surface-100/50">
            <h2 className="font-semibold text-lg">Ubah Password</h2>
            <p className="text-sm text-ink-600 dark:text-ink-400 mt-0.5">Password minimal 8 karakter</p>
          </div>
          <div className="p-6 space-y-5">
            <div>
              <label className="kf-label">Password Saat Ini</label>
              <div className="relative">
                <input
                  className="kf-input !pr-11"
                  type={showPw.current ? 'text' : 'password'}
                  value={pwForm.current}
                  onChange={(e) => setPwForm((p) => ({ ...p, current: e.target.value }))}
                />
                <button
                  type="button"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-400 hover:text-ink-600 dark:hover:text-ink-300"
                  onClick={() => setShowPw((s) => ({ ...s, current: !s.current }))}
                >
                  {showPw.current ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>
            <div>
              <label className="kf-label">Password Baru</label>
              <div className="relative">
                <input
                  className="kf-input !pr-11"
                  type={showPw.new ? 'text' : 'password'}
                  value={pwForm.new}
                  onChange={(e) => setPwForm((p) => ({ ...p, new: e.target.value }))}
                />
                <button
                  type="button"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-400 hover:text-ink-600 dark:hover:text-ink-300"
                  onClick={() => setShowPw((s) => ({ ...s, new: !s.new }))}
                >
                  {showPw.new ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>
            <div>
              <label className="kf-label">Konfirmasi Password Baru</label>
              <div className="relative">
                <input
                  className="kf-input !pr-11"
                  type={showPw.confirm ? 'text' : 'password'}
                  value={pwForm.confirm}
                  onChange={(e) => setPwForm((p) => ({ ...p, confirm: e.target.value }))}
                />
                <button
                  type="button"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-400 hover:text-ink-600 dark:hover:text-ink-300"
                  onClick={() => setShowPw((s) => ({ ...s, confirm: !s.confirm }))}
                >
                  {showPw.confirm ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>
          </div>
          <div className="border-t border-surface-200 dark:border-surface-300 px-6 py-4 bg-surface-50/50 dark:bg-surface-100/50">
            <button
              className="kf-btn-primary !px-5"
              onClick={() => changePw.mutate()}
              disabled={!pwForm.current || !pwForm.new || !pwForm.confirm || changePw.isPending}
            >
              {changePw.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              Ubah Password
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
