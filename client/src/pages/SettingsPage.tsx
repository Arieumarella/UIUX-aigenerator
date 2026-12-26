import { useEffect, useState, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  api,
  type AuthStatus,
  type SkillRow,
  type TeamUserRow,
  type UsageAnalyticsResponse,
} from '../lib/api';
import { useApp } from '../lib/store';
import { toast } from '../lib/toast';
import { SKILL_CONTEXT_TAGS } from '../../../shared/constants';
import type { UserRole } from '../../../shared/types';
import {
  ArrowLeft, Check, Copy, Loader2, Sun, Moon, Eye, EyeOff, Palette, Cpu, Sparkles, Shield,
  Plus, Trash2, ChevronDown, ChevronUp, Save, Activity, X, Database, Download, Upload,
  Users, BarChart3, KeyRound, FileCode2, RefreshCw, Terminal,
} from 'lucide-react';

interface RouterConfig {
  baseUrl: string;
  apiKey: string;
  architectModel: string;
  designerModel: string;
  patcherModel: string;
  compilerModel: string;
  fallbackModel: string;
  visionModel?: string;
  maxTokens: number;
  temperature: number;
}
interface DbMaintenanceStats {
  dbBytes: number;
  walBytes: number;
  exportZipCount: number;
  exportBytes: number;
  totalJobs: number;
  prunableJobs: number;
  expiredSessions: number;
  projectsCount: number;
  screensCount: number;
  snapshotsCount: number;
}

function formatBytesShort(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

type SettingsTab = 'appearance' | 'router' | 'skills' | 'analytics' | 'users' | 'backup' | 'security';

const EMPTY: RouterConfig = {
  baseUrl: '',
  apiKey: '',
  architectModel: '',
  designerModel: '',
  patcherModel: '',
  compilerModel: '',
  fallbackModel: '',
  visionModel: '',
  maxTokens: 8192,
  temperature: 0.4,
};

const SKILL_SCOPES = ['generate', 'patch', 'autofix', 'compile', 'spec', 'db', 'api', 'client', 'infra'] as const;

function skillCategoryStyle(category: string, isSystem: number): { label: string; cls: string } {
  if (category === 'anti-slop') {
    return { label: 'Anti-Slop', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25' };
  }
  if (category === 'craft') {
    return { label: 'Craft', cls: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/25' };
  }
  if (category === 'specialist') {
    return { label: 'Specialist', cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/25' };
  }
  if (category === 'backend') {
    return { label: 'Backend', cls: 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/25' };
  }
  if (category === 'stack') {
    return { label: 'Stack', cls: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/25' };
  }
  if (category === 'universal') {
    return { label: 'Universal', cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25' };
  }
  if (!isSystem) {
    return { label: 'Custom', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25' };
  }
  return { label: 'Core', cls: 'bg-panel-subtle border-line text-fg-subtle' };
}

function toggleTag(list: string[], tag: string, fallback: string[]): string[] {
  const next = list.includes(tag) ? list.filter((x) => x !== tag) : [...list, tag];
  return next.length ? next : fallback;
}

export default function SettingsPage() {
  const nav = useNavigate();
  const [searchParams] = useSearchParams();
  const qc = useQueryClient();
  const { theme, setTheme, user, setUser } = useApp();

  const initialTab = (() => {
    const t = searchParams.get('tab');
    if (
      t === 'appearance' ||
      t === 'router' ||
      t === 'skills' ||
      t === 'analytics' ||
      t === 'users' ||
      t === 'backup' ||
      t === 'security'
    ) {
      return t;
    }
    return 'appearance';
  })();
  const [section, setSection] = useState<SettingsTab>(initialTab);
  const [exportBusy, setExportBusy] = useState(false);
  const [includeSecrets, setIncludeSecrets] = useState(false);
  const [restoreResult, setRestoreResult] = useState<{ projects: number; screens: number; assets: number } | null>(null);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  // Router state
  const [cfg, setCfg] = useState<RouterConfig>(EMPTY);
  const [hasKey, setHasKey] = useState(false);
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [test, setTest] = useState<{ state: 'idle' | 'busy' | 'ok' | 'err'; msg?: string }>({ state: 'idle' });
  const [saved, setSaved] = useState(false);
  const set = (patch: Partial<RouterConfig>) => setCfg((c) => ({ ...c, ...patch }));

  // Pricing state
  const [inRate, setInRate] = useState('0.5');
  const [outRate, setOutRate] = useState('1.5');

  // Password state
  const [pwForm, setPwForm] = useState({ current: '', new: '', confirm: '' });
  const [showPw, setShowPw] = useState({ current: false, new: false, confirm: false });

  // Skills state
  const [expandedSkill, setExpandedSkill] = useState<string | null>(null);
  const [skillDrafts, setSkillDrafts] = useState<
    Record<string, { name: string; content: string; taskScopes: string[]; contextTags: string[] }>
  >({});
  const [newSkillOpen, setNewSkillOpen] = useState(false);
  const [newSkill, setNewSkill] = useState({
    name: '',
    content: '',
    taskScopes: ['generate'] as string[],
    contextTags: ['always'] as string[],
  });
  const [importOpen, setImportOpen] = useState(false);
  const [importMode, setImportMode] = useState<'paste' | 'url'>('paste');
  const [importForm, setImportForm] = useState({
    name: '',
    url: '',
    markdown: '',
    taskScopes: ['generate'] as string[],
    contextTags: ['always'] as string[],
  });
  const importFileRef = useRef<HTMLInputElement>(null);

  // Users state
  const [newMember, setNewMember] = useState({ username: '', password: '', role: 'editor' as UserRole });
  const [resetTarget, setResetTarget] = useState<{ id: string; username: string } | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [revealedMcpToken, setRevealedMcpToken] = useState('');

  useEffect(() => {
    api.get<AuthStatus>('/api/auth/status').then((s) => {
      if (!s.user) {
        nav('/', { replace: true });
        return;
      }
      setUser(s.user);
      if (s.user.role !== 'admin' && ['router', 'skills', 'analytics', 'users', 'backup'].includes(section)) {
        setSection('appearance');
      }
    });
    api
      .get<RouterConfig & { hasApiKey?: boolean }>('/api/settings/router')
      .then((r) => {
        setCfg({ ...EMPTY, ...r, apiKey: '' });
        setHasKey(!!r.hasApiKey);
      })
      .catch(() => {});
  }, [nav]);

  const isAdmin = user?.role === 'admin';

  const { data: usage } = useQuery({
    queryKey: ['router-usage'],
    queryFn: () => api.get<UsageAnalyticsResponse>('/api/settings/usage'),
    enabled: isAdmin && (section === 'router' || section === 'analytics'),
  });

  useEffect(() => {
    if (usage?.pricing?.default) {
      setInRate(String(usage.pricing.default.inputPer1M));
      setOutRate(String(usage.pricing.default.outputPer1M));
    }
  }, [usage?.pricing]);

  const { data: skills, isLoading: skillsLoading } = useQuery({
    queryKey: ['skills'],
    queryFn: () => api.get<SkillRow[]>('/api/skills'),
    enabled: isAdmin && section === 'skills',
  });

  const { data: teamUsers, isLoading: usersLoading } = useQuery({
    queryKey: ['team-users'],
    queryFn: () => api.get<TeamUserRow[]>('/api/users'),
    enabled: isAdmin && section === 'users',
  });

  const { data: dbStats, refetch: refetchDbStats } = useQuery({
    queryKey: ['db-maintenance'],
    queryFn: () => api.get<DbMaintenanceStats>('/api/settings/maintenance'),
    enabled: isAdmin && section === 'backup',
  });

  const pruneDb = useMutation({
    mutationFn: (opts: { keepDays: number; vacuum: boolean; clearAllExports: boolean }) =>
      api.post<{
        ok: boolean;
        deletedJobs: number;
        deletedSessions: number;
        walCheckpointed: boolean;
        vacuumed: boolean;
      }>('/api/settings/maintenance/prune', opts),
    onSuccess: (res) => {
      refetchDbStats();
      toast.success(
        `Maintenance selesai: ${res.deletedJobs} job & ${res.deletedSessions} sesi dibersihkan` +
          (res.vacuumed ? ' + VACUUM' : ''),
      );
    },
    onError: (e: Error) => toast.error(e.message || 'Maintenance database gagal'),
  });

  const { data: mcpTokenInfo, refetch: refetchMcpToken } = useQuery({
    queryKey: ['mcp-token'],
    queryFn: () =>
      api.get<{ hasToken: boolean; maskedToken: string; source: 'env' | 'db' | 'none' }>('/api/settings/mcp-token'),
    enabled: isAdmin && section === 'security',
  });

  const rotateMcpTokenMut = useMutation({
    mutationFn: () => api.post<{ ok: boolean; token: string }>('/api/settings/mcp-token'),
    onSuccess: (res) => {
      setRevealedMcpToken(res.token);
      refetchMcpToken();
      toast.success('Token MCP baru dibuat — siap digunakan di Hermes Agent');
    },
    onError: (e: Error) => toast.error(e.message || 'Gagal membuat token MCP'),
  });

  const revokeMcpTokenMut = useMutation({
    mutationFn: () => api.del('/api/settings/mcp-token'),
    onSuccess: () => {
      setRevealedMcpToken('');
      refetchMcpToken();
      toast.success('Token MCP database dicabut');
    },
    onError: (e: Error) => toast.error(e.message || 'Gagal mencabut token MCP'),
  });

  const revealMcpToken = async () => {
    try {
      const res = await api.get<{ token?: string }>('/api/settings/mcp-token?reveal=1');
      if (res.token) {
        setRevealedMcpToken(res.token);
        navigator.clipboard?.writeText(res.token);
        toast.success('Token MCP disalin ke clipboard');
      }
    } catch (e) {
      toast.error((e as Error).message || 'Gagal mengambil token');
    }
  };

  const saveRouter = async (withTest: boolean) => {
    setSaved(false);
    if (withTest) setTest({ state: 'busy' });
    try {
      await api.put('/api/settings/router', cfg);
      setSaved(true);
      if (cfg.apiKey) setHasKey(true);
      if (!withTest) {
        toast.success('Konfigurasi AI Router tersimpan (API key terenkripsi)');
        return;
      }
      const t = await api.post<{ ok: boolean; error?: string; modelUsed?: string; models?: string[] }>(
        '/api/settings/router/test',
        {},
      );
      if (t.models?.length) setAvailableModels(t.models);
      if (t.ok) {
        setTest({ state: 'ok', msg: `Terhubung · ${t.modelUsed}` });
        toast.success(`Koneksi berhasil (${t.modelUsed})`);
      } else {
        setTest({ state: 'err', msg: t.error });
        toast.error(t.error || 'Tes koneksi gagal');
      }
    } catch (e) {
      const msg = String((e as Error).message).slice(0, 140);
      setTest({ state: 'err', msg });
      toast.error(msg);
    }
  };

  const savePricing = useMutation({
    mutationFn: () =>
      api.put('/api/settings/pricing', {
        default: {
          inputPer1M: Math.max(0, Number(inRate) || 0),
          outputPer1M: Math.max(0, Number(outRate) || 0),
        },
        models: usage?.pricing?.models || {},
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['router-usage'] });
      toast.success('Tarif estimasi biaya disimpan');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const changePw = useMutation({
    mutationFn: async () => {
      if (pwForm.new !== pwForm.confirm) throw new Error('Password baru tidak cocok');
      if (pwForm.new.length < 8) throw new Error('Password minimal 8 karakter');
      await api.post('/api/auth/change-password', { currentPassword: pwForm.current, newPassword: pwForm.new });
    },
    onSuccess: () => {
      toast.success('Password berhasil diubah');
      setPwForm({ current: '', new: '', confirm: '' });
    },
    onError: (err: Error) => toast.error(err.message || 'Gagal ubah password'),
  });

  const toggleSkill = useMutation({
    mutationFn: (id: string) => api.put(`/api/skills/${id}/toggle`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['skills'] });
      toast.success('Status skill diperbarui');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateSkill = useMutation({
    mutationFn: (p: { id: string; name: string; content: string; taskScopes: string[]; contextTags: string[] }) =>
      api.put(`/api/skills/${p.id}`, {
        name: p.name,
        content: p.content,
        taskScopes: p.taskScopes,
        contextTags: p.contextTags,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['skills'] });
      toast.success('Skill tersimpan');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const createSkill = useMutation({
    mutationFn: () => api.post('/api/skills', newSkill),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['skills'] });
      setNewSkill({ name: '', content: '', taskScopes: ['generate'], contextTags: ['always'] });
      setNewSkillOpen(false);
      toast.success('Skill kustom ditambahkan');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const importSkill = useMutation({
    mutationFn: () =>
      api.post<{ ok: boolean; name: string }>('/api/skills/import', {
        name: importForm.name.trim() || undefined,
        url: importMode === 'url' ? importForm.url.trim() : undefined,
        markdown: importMode === 'paste' ? importForm.markdown : undefined,
        taskScopes: importForm.taskScopes,
        contextTags: importForm.contextTags,
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['skills'] });
      setImportForm({ name: '', url: '', markdown: '', taskScopes: ['generate'], contextTags: ['always'] });
      setImportOpen(false);
      toast.success(`Skill "${res.name}" berhasil diimpor`);
    },
    onError: (e: Error) => toast.error(e.message || 'Gagal mengimpor SKILL.md'),
  });

  const deleteSkill = useMutation({
    mutationFn: (id: string) => api.del(`/api/skills/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['skills'] });
      toast.success('Skill dihapus');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const createUser = useMutation({
    mutationFn: () => api.post('/api/users', newMember),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['team-users'] });
      setNewMember({ username: '', password: '', role: 'editor' });
      toast.success('Anggota tim ditambahkan');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const changeUserRole = useMutation({
    mutationFn: (p: { id: string; role: UserRole }) => api.put(`/api/users/${p.id}/role`, { role: p.role }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['team-users'] });
      toast.success('Role anggota diperbarui');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const submitResetPassword = useMutation({
    mutationFn: () => api.post(`/api/users/${resetTarget!.id}/reset-password`, { newPassword: resetPassword }),
    onSuccess: () => {
      setResetTarget(null);
      setResetPassword('');
      toast.success('Password anggota direset');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteUser = useMutation({
    mutationFn: (id: string) => api.del(`/api/users/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['team-users'] });
      toast.success('Anggota tim dihapus');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const allNavItems: { id: SettingsTab; label: string; desc: string; icon: typeof Palette; adminOnly?: boolean }[] = [
    { id: 'appearance', label: 'Tampilan', desc: 'Theme & preferensi visual', icon: Palette },
    { id: 'router', label: 'AI Router', desc: 'Endpoint & model roles', icon: Cpu, adminOnly: true },
    { id: 'skills', label: 'Design Skills', desc: 'Aturan prompt & anti-slop', icon: Sparkles, adminOnly: true },
    { id: 'analytics', label: 'Analitik & Biaya', desc: 'Token & estimasi biaya', icon: BarChart3, adminOnly: true },
    { id: 'users', label: 'Tim & Users', desc: 'Kelola role admin/editor/viewer', icon: Users, adminOnly: true },
    { id: 'backup', label: 'Backup & Restore', desc: 'Export ZIP & pulihkan data', icon: Database, adminOnly: true },
    { id: 'security', label: 'Keamanan', desc: 'Ubah password akun', icon: Shield },
  ];

  const navItems = allNavItems.filter((item) => !item.adminOnly || isAdmin);

  const exportBackup = async () => {
    setExportBusy(true);
    try {
      const res = await fetch(`/api/share/admin/backup/export${includeSecrets ? '?includeSecrets=1' : ''}`);
      if (!res.ok) throw new Error('Gagal mengunduh backup');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Kodingin-backup-${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success('File backup ZIP berhasil diunduh');
    } catch (e) {
      toast.error((e as Error).message || 'Export backup gagal');
    } finally {
      setExportBusy(false);
    }
  };

  const restoreBackup = useMutation({
    mutationFn: async (file: File) => {
      const form = new FormData();
      form.append('file', file);
      return api.upload<{ ok: boolean; projects: number; screens: number; assets: number }>(
        '/api/share/admin/backup/restore',
        form,
      );
    },
    onSuccess: (res) => {
      setRestoreResult({ projects: res.projects, screens: res.screens, assets: res.assets });
      qc.invalidateQueries();
      toast.success(`Backup dipulihkan: ${res.projects} project, ${res.screens} screen`);
    },
    onError: (e: Error) => toast.error(e.message || 'Restore backup gagal'),
  });

  const openSkillEditor = (s: SkillRow) => {
    if (expandedSkill === s.id) {
      setExpandedSkill(null);
      return;
    }
    setSkillDrafts((d) => ({
      ...d,
      [s.id]: {
        name: s.name,
        content: s.content,
        taskScopes: s.taskScopes,
        contextTags: s.contextTags?.length ? s.contextTags : ['always'],
      },
    }));
    setExpandedSkill(s.id);
  };

  return (
    <div className="min-h-full bg-canvas text-fg flex flex-col">
      <header className="kf-glass sticky top-0 z-40 border-b">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-15 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button type="button" className="kf-btn-ghost !px-2.5" onClick={() => nav('/dashboard')}>
              <ArrowLeft className="w-4 h-4" />
              <span>Dashboard</span>
            </button>
            <span className="h-4 w-px bg-line hidden sm:block" />
            <span className="font-bold text-base hidden sm:inline">Settings</span>
          </div>

          <div className="flex items-center gap-2">
            {user && (
              <span className="kf-badge bg-panel-subtle border border-line text-fg-muted capitalize">
                {user.username} · {user.role}
              </span>
            )}
            <button
              type="button"
              className="kf-btn-ghost !p-2"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              title={theme === 'light' ? 'Mode Gelap' : 'Mode Terang'}
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-7 sm:py-10">
        <div className="mb-6">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Settings</h1>
          <p className="text-sm text-fg-muted mt-1">
            Kelola tampilan studio, AI Router, Design Skills, analitik biaya, anggota tim, dan keamanan akun.
          </p>
        </div>

        <div className="flex flex-col md:flex-row gap-6 items-start">
          {/* Left Rail / Mobile Tabs */}
          <aside className="w-full md:w-64 shrink-0">
            <nav className="flex md:flex-col gap-1.5 overflow-x-auto pb-1 md:pb-0">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.id)}
                    className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-left transition cursor-pointer shrink-0 ${
                      active
                        ? 'bg-panel border border-line-strong shadow-sm text-fg'
                        : 'text-fg-muted hover:text-fg hover:bg-panel-hover border border-transparent'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        active ? 'bg-primary-600 text-white' : 'bg-panel-subtle text-fg-muted'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold leading-tight">{item.label}</div>
                      <div className="text-[11px] text-fg-subtle hidden md:block truncate mt-0.5">{item.desc}</div>
                    </div>
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* Right Content */}
          <div className="flex-1 w-full min-w-0 space-y-6">
            {/* APPEARANCE */}
            {section === 'appearance' && (
              <div className="kf-panel overflow-hidden kf-fade-in">
                <div className="px-6 py-4 border-b border-line bg-panel-subtle/40">
                  <h2 className="font-bold text-base">Tampilan Studio</h2>
                  <p className="text-xs text-fg-muted mt-0.5">Pilih mode terang atau gelap untuk antarmuka Kodingin.</p>
                </div>
                <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <button
                    type="button"
                    onClick={() => setTheme('light')}
                    className={`rounded-2xl border p-4 text-left transition cursor-pointer ${
                      theme === 'light'
                        ? 'border-primary-500 ring-2 ring-primary-500/25 bg-primary-50/40'
                        : 'border-line hover:border-line-strong bg-panel'
                    }`}
                  >
                    <div className="h-28 rounded-xl border border-slate-200 bg-[#f7f8fb] p-3 mb-3 flex flex-col gap-2 overflow-hidden">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" />
                          <span className="h-2 w-14 rounded bg-slate-300" />
                        </div>
                        <span className="h-2 w-6 rounded bg-slate-200" />
                      </div>
                      <div className="flex-1 grid grid-cols-3 gap-2">
                        <div className="rounded-lg bg-white border border-slate-200 p-1.5 space-y-1">
                          <div className="h-1.5 w-6 rounded bg-indigo-500" />
                          <div className="h-1.5 w-8 rounded bg-slate-200" />
                        </div>
                        <div className="col-span-2 rounded-lg bg-white border border-slate-200 p-2 space-y-1.5">
                          <div className="h-2 w-16 rounded bg-slate-300" />
                          <div className="h-1.5 w-full rounded bg-slate-100" />
                          <div className="h-1.5 w-2/3 rounded bg-slate-100" />
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Sun className="w-4 h-4 text-amber-500" />
                        <span className="font-semibold text-sm">Light Mode</span>
                      </div>
                      {theme === 'light' && <span className="kf-badge bg-primary-600 text-white">Aktif</span>}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTheme('dark')}
                    className={`rounded-2xl border p-4 text-left transition cursor-pointer ${
                      theme === 'dark'
                        ? 'border-primary-500 ring-2 ring-primary-500/25 bg-primary-50/40'
                        : 'border-line hover:border-line-strong bg-panel'
                    }`}
                  >
                    <div className="h-28 rounded-xl border border-zinc-800 bg-[#09090d] p-3 mb-3 flex flex-col gap-2 overflow-hidden">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
                          <span className="h-2 w-14 rounded bg-zinc-700" />
                        </div>
                        <span className="h-2 w-6 rounded bg-zinc-800" />
                      </div>
                      <div className="flex-1 grid grid-cols-3 gap-2">
                        <div className="rounded-lg bg-[#14141b] border border-zinc-800 p-1.5 space-y-1">
                          <div className="h-1.5 w-6 rounded bg-indigo-400" />
                          <div className="h-1.5 w-8 rounded bg-zinc-700" />
                        </div>
                        <div className="col-span-2 rounded-lg bg-[#14141b] border border-zinc-800 p-2 space-y-1.5">
                          <div className="h-2 w-16 rounded bg-zinc-600" />
                          <div className="h-1.5 w-full rounded bg-zinc-800" />
                          <div className="h-1.5 w-2/3 rounded bg-zinc-800" />
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Moon className="w-4 h-4 text-indigo-400" />
                        <span className="font-semibold text-sm">Dark Mode</span>
                      </div>
                      {theme === 'dark' && <span className="kf-badge bg-primary-600 text-white">Aktif</span>}
                    </div>
                  </button>
                </div>
              </div>
            )}

            {/* AI ROUTER */}
            {section === 'router' && isAdmin && (
              <div className="space-y-6 kf-fade-in">
                <div className="kf-panel overflow-hidden">
                  <div className="px-6 py-4 border-b border-line bg-panel-subtle/40 flex items-center justify-between gap-3">
                    <div>
                      <h2 className="font-bold text-base">Konfigurasi AI Router</h2>
                      <p className="text-xs text-fg-muted mt-0.5">
                        Endpoint OpenAI-compatible. API Key dienkripsi AES-256-GCM saat disimpan.
                      </p>
                    </div>
                    {test.state === 'ok' && (
                      <span className="kf-badge bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                        ✓ {test.msg}
                      </span>
                    )}
                    {test.state === 'err' && (
                      <span
                        className="kf-badge bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/25 max-w-60 truncate"
                        title={test.msg}
                      >
                        ✗ {test.msg}
                      </span>
                    )}
                  </div>

                  <div className="p-6 space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="kf-label">Base URL</label>
                        <input
                          className="kf-input font-mono text-xs"
                          value={cfg.baseUrl}
                          placeholder="https://9router.example.com/v1"
                          onChange={(e) => set({ baseUrl: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="kf-label">
                          API Key{' '}
                          {hasKey && (
                            <span className="text-emerald-600 dark:text-emerald-400 font-normal normal-case tracking-normal">
                              (terenkripsi & tersimpan)
                            </span>
                          )}
                        </label>
                        <input
                          className="kf-input font-mono text-xs"
                          type="password"
                          value={cfg.apiKey}
                          placeholder={hasKey ? 'Kosongkan agar tidak berubah' : 'sk-...'}
                          onChange={(e) => set({ apiKey: e.target.value })}
                        />
                      </div>
                    </div>

                    <datalist id="kf-router-models">
                      {availableModels.map((m) => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>

                    <div className="pt-2 border-t border-line">
                      <div className="flex items-center justify-between mb-3">
                        <p className="text-sm font-bold text-fg">Role Model Agents</p>
                        {availableModels.length > 0 && (
                          <span className="text-[11px] text-fg-muted">{availableModels.length} model tersedia dari Test Koneksi</span>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {[
                          ['architectModel', 'Architect', 'PRD & sitemap planner'],
                          ['designerModel', 'Designer', 'Generate UI HTML/Tailwind'],
                          ['patcherModel', 'Patcher', 'Surgical patch & auto-fix'],
                          ['compilerModel', 'Compiler', 'Compile ke React/Vue/Svelte'],
                          ['fallbackModel', 'Fallback', 'Cadangan saat role gagal'],
                          ['visionModel', 'Vision (Opsional)', 'Screenshot-to-UI (fallback: Designer)'],
                        ].map(([field, label, desc]) => (
                          <div key={field}>
                            <label className="block text-xs font-semibold text-fg mb-1">
                              {label} <span className="font-normal text-fg-muted">— {desc}</span>
                            </label>
                            <input
                              list="kf-router-models"
                              className="kf-input font-mono text-xs"
                              value={(cfg[field as keyof RouterConfig] as string) || ''}
                              placeholder={field === 'visionModel' ? 'Contoh: gpt-4o / gemini-2.5-pro' : undefined}
                              onChange={(e) => set({ [field]: e.target.value } as Partial<RouterConfig>)}
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4 pt-2 border-t border-line">
                      <div>
                        <label className="kf-label">Max Tokens</label>
                        <input
                          className="kf-input font-mono"
                          type="number"
                          min={256}
                          max={65536}
                          value={cfg.maxTokens}
                          onChange={(e) => set({ maxTokens: Number(e.target.value) })}
                        />
                      </div>
                      <div>
                        <label className="kf-label">Temperature (0–2)</label>
                        <input
                          className="kf-input font-mono"
                          type="number"
                          min={0}
                          max={2}
                          step={0.1}
                          value={cfg.temperature}
                          onChange={(e) => set({ temperature: Number(e.target.value) })}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="px-6 py-4 border-t border-line bg-panel-subtle/40 flex items-center gap-2.5 flex-wrap">
                    <button type="button" className="kf-btn-primary" onClick={() => saveRouter(false)}>
                      <Save className="w-4 h-4" /> Simpan Konfigurasi
                    </button>
                    <button
                      type="button"
                      className="kf-btn-outline"
                      onClick={() => saveRouter(true)}
                      disabled={test.state === 'busy'}
                    >
                      {test.state === 'busy' && <Loader2 className="w-4 h-4 animate-spin" />}
                      Simpan & Test Koneksi
                    </button>
                    {saved && (
                      <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1 ml-1">
                        <Check className="w-4 h-4" /> Tersimpan
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* DESIGN SKILLS */}
            {section === 'skills' && isAdmin && (
              <div className="space-y-4 kf-fade-in">
                <div className="kf-panel p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="font-bold text-base">Design Skills Engine</h2>
                      {skills && (
                        <>
                          <span className="kf-badge bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 text-[11px]">
                            {skills.filter((sk) => sk.isEnabled === 1).length} aktif / {skills.length} skill
                          </span>
                          <span
                            className="kf-badge bg-panel-subtle border border-line text-[11px] font-mono text-fg-muted"
                            title="Estimasi token skill bertag 'always' yang selalu ikut di prompt (skill stack:* hanya disuntikkan saat relevan)"
                          >
                            ~
                            {Math.round(
                              skills
                                .filter((sk) => sk.isEnabled === 1 && (!sk.contextTags?.length || sk.contextTags.includes('always')))
                                .reduce((acc, sk) => acc + (sk.content?.length || 0), 0) / 4,
                            ).toLocaleString('id-ID')}{' '}
                            token always
                          </span>
                        </>
                      )}
                    </div>
                    <p className="text-xs text-fg-muted mt-0.5">
                      Instruksi sistem (termasuk paket Anti-Slop) yang otomatis disuntikkan ke prompt AI sesuai scope job.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      className="kf-btn-outline"
                      onClick={() => {
                        setImportOpen((v) => !v);
                        setNewSkillOpen(false);
                      }}
                    >
                      {importOpen ? <X className="w-4 h-4" /> : <FileCode2 className="w-4 h-4" />}
                      {importOpen ? 'Tutup Import' : 'Import SKILL.md'}
                    </button>
                    <button
                      type="button"
                      className="kf-btn-primary"
                      onClick={() => {
                        setNewSkillOpen((v) => !v);
                        setImportOpen(false);
                      }}
                    >
                      {newSkillOpen ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                      {newSkillOpen ? 'Batal' : 'Skill Kustom'}
                    </button>
                  </div>
                </div>

                {importOpen && (
                  <div className="kf-panel p-5 space-y-4 border-primary-400 kf-fade-in">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <h3 className="font-bold text-sm">Import Agent SKILL.md (GitHub / File Lokal)</h3>
                        <p className="text-[11px] text-fg-muted mt-0.5">
                          Mendukung file `.md` standar `SKILL.md` (otomatis parsing frontmatter YAML) atau URL GitHub publik.
                        </p>
                      </div>
                      <div className="kf-seg">
                        <button
                          type="button"
                          onClick={() => setImportMode('paste')}
                          className={`kf-seg-item !text-xs ${importMode === 'paste' ? 'kf-seg-item-active' : ''}`}
                        >
                          Upload / Paste .md
                        </button>
                        <button
                          type="button"
                          onClick={() => setImportMode('url')}
                          className={`kf-seg-item !text-xs ${importMode === 'url' ? 'kf-seg-item-active' : ''}`}
                        >
                          URL GitHub
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="kf-label">Nama Skill (Opsional — otomatis dari YAML/Heading jika kosong)</label>
                      <input
                        className="kf-input text-xs"
                        value={importForm.name}
                        onChange={(e) => setImportForm((f) => ({ ...f, name: e.target.value }))}
                        placeholder="Biarkan kosong untuk deteksi otomatis"
                      />
                    </div>

                    {importMode === 'url' ? (
                      <div>
                        <label className="kf-label">URL GitHub SKILL.md</label>
                        <input
                          className="kf-input font-mono text-xs"
                          value={importForm.url}
                          onChange={(e) => setImportForm((f) => ({ ...f, url: e.target.value }))}
                          placeholder="https://github.com/owner/repo/blob/main/SKILL.md"
                        />
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <input
                          ref={importFileRef}
                          type="file"
                          accept=".md,.markdown,.txt"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (f) {
                              try {
                                const txt = await f.text();
                                setImportForm((prev) => ({ ...prev, markdown: txt }));
                              } catch (err) {
                                toast.error(`Gagal membaca file: ${(err as Error).message}`);
                              }
                            }
                            e.target.value = '';
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => importFileRef.current?.click()}
                          className="kf-btn-outline !py-1.5 !text-xs"
                        >
                          <Upload className="w-3.5 h-3.5" /> Pilih File SKILL.md Lokal
                        </button>
                        <textarea
                          className="kf-input font-mono text-xs min-h-32"
                          value={importForm.markdown}
                          onChange={(e) => setImportForm((f) => ({ ...f, markdown: e.target.value }))}
                          placeholder="Paste isi SKILL.md di sini..."
                        />
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="kf-label">Task Scopes</label>
                        <div className="flex flex-wrap gap-1.5">
                          {SKILL_SCOPES.map((sc) => {
                            const active = importForm.taskScopes.includes(sc);
                            return (
                              <button
                                key={sc}
                                type="button"
                                onClick={() =>
                                  setImportForm((f) => ({ ...f, taskScopes: toggleTag(f.taskScopes, sc, ['generate']) }))
                                }
                                className={`kf-badge border cursor-pointer ${
                                  active
                                    ? 'bg-primary-600 text-white border-primary-600'
                                    : 'bg-panel-subtle text-fg-muted border-line'
                                }`}
                              >
                                {sc}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div>
                        <label className="kf-label">Auto-Routing Konteks Layar</label>
                        <div className="flex flex-wrap gap-1.5">
                          {SKILL_CONTEXT_TAGS.map((tg) => {
                            const active = importForm.contextTags.includes(tg);
                            return (
                              <button
                                key={tg}
                                type="button"
                                onClick={() =>
                                  setImportForm((f) => ({ ...f, contextTags: toggleTag(f.contextTags, tg, ['always']) }))
                                }
                                className={`kf-badge border cursor-pointer ${
                                  active ? 'bg-sky-600 text-white border-sky-600' : 'bg-panel-subtle text-fg-muted border-line'
                                }`}
                              >
                                {tg}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="kf-btn-primary"
                      disabled={
                        importSkill.isPending ||
                        (importMode === 'url' ? !importForm.url.trim() : importForm.markdown.trim().length < 20)
                      }
                      onClick={() => importSkill.mutate()}
                    >
                      {importSkill.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                      Impor ke Design Skills Engine
                    </button>
                  </div>
                )}

                {newSkillOpen && (
                  <div className="kf-panel p-5 space-y-4 border-primary-400 kf-fade-in">
                    <h3 className="font-bold text-sm">Tambah Design Skill Kustom</h3>
                    <div>
                      <label className="kf-label">Nama Skill</label>
                      <input
                        className="kf-input"
                        value={newSkill.name}
                        onChange={(e) => setNewSkill((s) => ({ ...s, name: e.target.value }))}
                        placeholder="Contoh: Bahasa Indonesia Copywriting"
                      />
                    </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="kf-label">Task Scopes</label>
                        <div className="flex flex-wrap gap-1.5">
                          {SKILL_SCOPES.map((sc) => {
                            const active = newSkill.taskScopes.includes(sc);
                            return (
                              <button
                                key={sc}
                                type="button"
                                onClick={() =>
                                  setNewSkill((s) => ({
                                    ...s,
                                    taskScopes: toggleTag(s.taskScopes, sc, ['generate']),
                                  }))
                                }
                                className={`kf-badge border cursor-pointer ${
                                  active
                                    ? 'bg-primary-600 text-white border-primary-600'
                                    : 'bg-panel-subtle text-fg-muted border-line'
                                }`}
                              >
                                {sc}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div>
                        <label className="kf-label">Auto-Routing Konteks Layar</label>
                        <div className="flex flex-wrap gap-1.5">
                          {SKILL_CONTEXT_TAGS.map((tg) => {
                            const active = newSkill.contextTags.includes(tg);
                            return (
                              <button
                                key={tg}
                                type="button"
                                onClick={() =>
                                  setNewSkill((s) => ({
                                    ...s,
                                    contextTags: toggleTag(s.contextTags, tg, ['always']),
                                  }))
                                }
                                className={`kf-badge border cursor-pointer ${
                                  active ? 'bg-sky-600 text-white border-sky-600' : 'bg-panel-subtle text-fg-muted border-line'
                                }`}
                              >
                                {tg}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                    <div>
                      <label className="kf-label">Konten Prompt Skill (minimal 20 karakter)</label>
                      <textarea
                        className="kf-input font-mono text-xs min-h-32"
                        value={newSkill.content}
                        onChange={(e) => setNewSkill((s) => ({ ...s, content: e.target.value }))}
                        placeholder="# SKILL: Custom Rule&#10;1. Gunakan format mata uang Rupiah (Rp)..."
                      />
                    </div>
                    <button
                      type="button"
                      className="kf-btn-primary"
                      disabled={createSkill.isPending || !newSkill.name.trim() || newSkill.content.trim().length < 20}
                      onClick={() => createSkill.mutate()}
                    >
                      {createSkill.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                      Simpan Skill Kustom
                    </button>
                  </div>
                )}

                {skillsLoading ? (
                  <div className="kf-panel p-10 flex items-center justify-center">
                    <Loader2 className="w-5 h-5 animate-spin text-primary-500" />
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {skills?.map((s) => {
                      const open = expandedSkill === s.id;
                      const draft = skillDrafts[s.id] || {
                        name: s.name,
                        content: s.content,
                        taskScopes: s.taskScopes,
                        contextTags: s.contextTags?.length ? s.contextTags : ['always'],
                      };
                      const catStyle = skillCategoryStyle(s.category, s.isSystem);
                      return (
                        <div key={s.id} className="kf-panel overflow-hidden">
                          <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-semibold text-sm text-fg">{s.name}</span>
                                <span className={`kf-badge border text-[10px] ${catStyle.cls}`}>{catStyle.label}</span>
                                {(s.contextTags || [])
                                  .filter((t) => t !== 'always')
                                  .map((t) => (
                                    <span
                                      key={t}
                                      className="kf-badge bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/20 text-[10px]"
                                    >
                                      Auto: {t}
                                    </span>
                                  ))}
                                {s.taskScopes.map((sc) => (
                                  <span
                                    key={sc}
                                    className="kf-badge bg-primary-50 text-primary-700 dark:text-primary-400 text-[10px]"
                                  >
                                    {sc}
                                  </span>
                                ))}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                role="switch"
                                aria-checked={!!s.isEnabled}
                                onClick={() => toggleSkill.mutate(s.id)}
                                className={`w-10 h-5.5 rounded-full transition-colors p-0.5 cursor-pointer ${
                                  s.isEnabled ? 'bg-primary-600' : 'bg-line-strong'
                                }`}
                              >
                                <span
                                  className={`block w-4.5 h-4.5 rounded-full bg-white shadow transition-transform ${
                                    s.isEnabled ? 'translate-x-4.5' : 'translate-x-0'
                                  }`}
                                />
                              </button>

                              <button type="button" className="kf-btn-ghost !p-1.5" onClick={() => openSkillEditor(s)}>
                                {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                              </button>

                              {!s.isSystem && (
                                <button
                                  type="button"
                                  className="kf-btn-ghost !p-1.5 text-red-500 hover:bg-red-500/10"
                                  onClick={() => {
                                    if (confirm(`Hapus skill "${s.name}"?`)) deleteSkill.mutate(s.id);
                                  }}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>

                          {open && (
                            <div className="px-4 pb-4 pt-3 border-t border-line bg-panel-subtle/30 space-y-3">
                              <div>
                                <label className="kf-label">Nama Skill</label>
                                <input
                                  className="kf-input"
                                  value={draft.name}
                                  onChange={(e) =>
                                    setSkillDrafts((d) => ({ ...d, [s.id]: { ...draft, name: e.target.value } }))
                                  }
                                />
                              </div>
                              <div>
                                <label className="kf-label">Auto-Routing Konteks Layar</label>
                                <div className="flex flex-wrap gap-1.5">
                                  {SKILL_CONTEXT_TAGS.map((tg) => {
                                    const active = draft.contextTags.includes(tg);
                                    return (
                                      <button
                                        key={tg}
                                        type="button"
                                        onClick={() =>
                                          setSkillDrafts((d) => ({
                                            ...d,
                                            [s.id]: {
                                              ...draft,
                                              contextTags: toggleTag(draft.contextTags, tg, ['always']),
                                            },
                                          }))
                                        }
                                        className={`kf-badge border cursor-pointer ${
                                          active
                                            ? 'bg-sky-600 text-white border-sky-600'
                                            : 'bg-panel-subtle text-fg-muted border-line'
                                        }`}
                                      >
                                        {tg}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                              <div>
                                <label className="kf-label">Isi Instruksi Skill</label>
                                <textarea
                                  className="kf-input font-mono text-xs min-h-44 leading-relaxed"
                                  value={draft.content}
                                  onChange={(e) =>
                                    setSkillDrafts((d) => ({ ...d, [s.id]: { ...draft, content: e.target.value } }))
                                  }
                                />
                              </div>
                              <div className="flex justify-end">
                                <button
                                  type="button"
                                  className="kf-btn-primary"
                                  disabled={updateSkill.isPending || draft.content.trim().length < 20}
                                  onClick={() => updateSkill.mutate({ id: s.id, ...draft })}
                                >
                                  <Save className="w-4 h-4" /> Simpan Perubahan
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ANALYTICS & COST */}
            {section === 'analytics' && isAdmin && (
              <div className="space-y-6 kf-fade-in">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="kf-panel p-5">
                    <p className="text-xs font-semibold text-fg-muted">Total AI Jobs Selesai</p>
                    <p className="text-2xl font-bold mt-1 tabular-nums">{usage?.totals.jobs ?? 0}</p>
                  </div>
                  <div className="kf-panel p-5">
                    <p className="text-xs font-semibold text-fg-muted">Total Token Terpakai</p>
                    <p className="text-2xl font-bold mt-1 tabular-nums">
                      {((usage?.totals.promptTokens ?? 0) + (usage?.totals.completionTokens ?? 0)).toLocaleString('id-ID')}
                    </p>
                    <p className="text-[11px] text-fg-subtle mt-0.5 tabular-nums">
                      {(usage?.totals.promptTokens ?? 0).toLocaleString('id-ID')} in ·{' '}
                      {(usage?.totals.completionTokens ?? 0).toLocaleString('id-ID')} out
                    </p>
                  </div>
                  <div className="kf-panel p-5">
                    <p className="text-xs font-semibold text-fg-muted">Estimasi Biaya Total</p>
                    <p className="text-2xl font-bold mt-1 tabular-nums text-primary-600 dark:text-primary-400">
                      ${(usage?.totals.estimatedCostUsd ?? 0).toFixed(4)}
                    </p>
                  </div>
                </div>

                {/* Pricing rates */}
                <div className="kf-panel overflow-hidden">
                  <div className="px-6 py-4 border-b border-line bg-panel-subtle/40">
                    <h2 className="font-bold text-sm">Tarif Estimasi Token (USD / 1M Token)</h2>
                  </div>
                  <div className="p-5 flex flex-col sm:flex-row items-end gap-3">
                    <div className="flex-1 w-full">
                      <label className="kf-label">Input ($ / 1M tok)</label>
                      <input
                        className="kf-input font-mono text-xs"
                        type="number"
                        step="0.01"
                        min="0"
                        value={inRate}
                        onChange={(e) => setInRate(e.target.value)}
                      />
                    </div>
                    <div className="flex-1 w-full">
                      <label className="kf-label">Output ($ / 1M tok)</label>
                      <input
                        className="kf-input font-mono text-xs"
                        type="number"
                        step="0.01"
                        min="0"
                        value={outRate}
                        onChange={(e) => setOutRate(e.target.value)}
                      />
                    </div>
                    <button
                      type="button"
                      className="kf-btn-primary shrink-0"
                      disabled={savePricing.isPending}
                      onClick={() => savePricing.mutate()}
                    >
                      <Save className="w-4 h-4" /> Simpan Tarif
                    </button>
                  </div>
                </div>

                {/* Usage by Model */}
                <div className="kf-panel overflow-hidden">
                  <div className="px-6 py-4 border-b border-line bg-panel-subtle/40 flex items-center gap-2">
                    <Activity className="w-4 h-4 text-primary-500" />
                    <h3 className="font-bold text-sm">Pemakaian per Model</h3>
                  </div>
                  <div className="p-5 overflow-x-auto">
                    {!usage?.byModel.length ? (
                      <p className="text-xs text-fg-muted">Belum ada job AI yang selesai.</p>
                    ) : (
                      <table className="w-full text-xs text-left">
                        <thead>
                          <tr className="border-b border-line text-fg-muted">
                            <th className="pb-2 font-semibold">Model</th>
                            <th className="pb-2 font-semibold text-right">Jobs</th>
                            <th className="pb-2 font-semibold text-right">Prompt Tok</th>
                            <th className="pb-2 font-semibold text-right">Output Tok</th>
                            <th className="pb-2 font-semibold text-right">Est. Biaya</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {usage.byModel.map((u, idx) => (
                            <tr key={idx}>
                              <td className="py-2.5 font-mono text-fg">{u.model || 'unknown'}</td>
                              <td className="py-2.5 text-right tabular-nums">{u.jobs}</td>
                              <td className="py-2.5 text-right tabular-nums text-fg-muted">
                                {u.promptTokens.toLocaleString('id-ID')}
                              </td>
                              <td className="py-2.5 text-right tabular-nums text-fg-muted">
                                {u.completionTokens.toLocaleString('id-ID')}
                              </td>
                              <td className="py-2.5 text-right tabular-nums font-semibold">${u.estimatedCostUsd.toFixed(4)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>

                {/* Usage by Project */}
                <div className="kf-panel overflow-hidden">
                  <div className="px-6 py-4 border-b border-line bg-panel-subtle/40">
                    <h3 className="font-bold text-sm">Pemakaian per Project</h3>
                  </div>
                  <div className="p-5 overflow-x-auto">
                    {!usage?.byProject.length ? (
                      <p className="text-xs text-fg-muted">Belum ada penggunaan token tercatat pada project.</p>
                    ) : (
                      <table className="w-full text-xs text-left">
                        <thead>
                          <tr className="border-b border-line text-fg-muted">
                            <th className="pb-2 font-semibold">Project</th>
                            <th className="pb-2 font-semibold text-right">Jobs</th>
                            <th className="pb-2 font-semibold text-right">Total Token</th>
                            <th className="pb-2 font-semibold text-right">Est. Biaya</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {usage.byProject.map((p) => (
                            <tr key={p.projectId}>
                              <td className="py-2.5 font-semibold text-fg">{p.projectName}</td>
                              <td className="py-2.5 text-right tabular-nums">{p.jobs}</td>
                              <td className="py-2.5 text-right tabular-nums text-fg-muted">
                                {(p.promptTokens + p.completionTokens).toLocaleString('id-ID')}
                              </td>
                              <td className="py-2.5 text-right tabular-nums font-semibold">${p.estimatedCostUsd.toFixed(4)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TEAM USERS */}
            {section === 'users' && isAdmin && (
              <div className="space-y-6 kf-fade-in">
                <div className="kf-panel overflow-hidden">
                  <div className="px-6 py-4 border-b border-line bg-panel-subtle/40">
                    <h2 className="font-bold text-base">Tambah Anggota Tim (Shared Workspace)</h2>
                    <p className="text-xs text-fg-muted mt-0.5">
                      <b>Admin</b> mengelola sistem & router, <b>Editor</b> mendesain & mengedit project, <b>Viewer</b> hanya meninjau & memberi komentar pin.
                    </p>
                  </div>
                  <div className="p-6 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                    <div>
                      <label className="kf-label">Username</label>
                      <input
                        className="kf-input text-xs"
                        value={newMember.username}
                        onChange={(e) => setNewMember((m) => ({ ...m, username: e.target.value }))}
                        placeholder="min 3 karakter"
                      />
                    </div>
                    <div>
                      <label className="kf-label">Password</label>
                      <input
                        className="kf-input text-xs"
                        type="password"
                        value={newMember.password}
                        onChange={(e) => setNewMember((m) => ({ ...m, password: e.target.value }))}
                        placeholder="min 8 karakter"
                      />
                    </div>
                    <div className="flex gap-2">
                      <select
                        className="kf-select text-xs flex-1"
                        value={newMember.role}
                        onChange={(e) => setNewMember((m) => ({ ...m, role: e.target.value as UserRole }))}
                      >
                        <option value="editor">Editor</option>
                        <option value="viewer">Viewer</option>
                        <option value="admin">Admin</option>
                      </select>
                      <button
                        type="button"
                        className="kf-btn-primary shrink-0"
                        disabled={createUser.isPending || newMember.username.trim().length < 3 || newMember.password.length < 8}
                        onClick={() => createUser.mutate()}
                      >
                        <Plus className="w-4 h-4" /> Tambah
                      </button>
                    </div>
                  </div>
                </div>

                <div className="kf-panel overflow-hidden">
                  <div className="px-6 py-4 border-b border-line bg-panel-subtle/40">
                    <h3 className="font-bold text-sm">Daftar Anggota ({teamUsers?.length || 0})</h3>
                  </div>
                  <div className="divide-y divide-line">
                    {usersLoading && (
                      <div className="p-8 flex justify-center">
                        <Loader2 className="w-5 h-5 animate-spin text-primary-500" />
                      </div>
                    )}
                    {teamUsers?.map((u) => (
                      <div key={u.id} className="px-6 py-3.5 flex items-center justify-between gap-3 flex-wrap">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-fg">{u.username}</span>
                            {u.username === user?.username && (
                              <span className="kf-badge bg-primary-50 text-primary-700 dark:text-primary-400 text-[10px]">
                                Anda
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-fg-subtle">
                            Bergabung {new Date(u.createdAt).toLocaleDateString('id-ID')}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <select
                            className="kf-select !py-1.5 !w-28 text-xs"
                            value={u.role}
                            onChange={(e) => changeUserRole.mutate({ id: u.id, role: e.target.value as UserRole })}
                          >
                            <option value="admin">Admin</option>
                            <option value="editor">Editor</option>
                            <option value="viewer">Viewer</option>
                          </select>

                          <button
                            type="button"
                            title="Reset password anggota"
                            onClick={() => {
                              setResetTarget({ id: u.id, username: u.username });
                              setResetPassword('');
                            }}
                            className="kf-btn-outline !p-2"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                          </button>

                          {u.username !== user?.username && (
                            <button
                              type="button"
                              title="Hapus anggota"
                              onClick={() => {
                                if (confirm(`Hapus akun "${u.username}"?`)) deleteUser.mutate(u.id);
                              }}
                              className="kf-btn-ghost !p-2 text-red-500 hover:bg-red-500/10"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {resetTarget && (
                  <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setResetTarget(null)}>
                    <div className="kf-panel w-full max-w-sm p-5 space-y-4 kf-scale-in" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-between">
                        <h3 className="font-bold text-sm">Reset Password — {resetTarget.username}</h3>
                        <button type="button" className="kf-btn-ghost !p-1" onClick={() => setResetTarget(null)}>
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      <input
                        type="password"
                        className="kf-input text-xs"
                        placeholder="Password baru minimal 8 karakter"
                        value={resetPassword}
                        onChange={(e) => setResetPassword(e.target.value)}
                        autoFocus
                      />
                      <button
                        type="button"
                        className="kf-btn-primary w-full"
                        disabled={resetPassword.length < 8 || submitResetPassword.isPending}
                        onClick={() => submitResetPassword.mutate()}
                      >
                        Simpan Password Baru
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* BACKUP & RESTORE */}
            {section === 'backup' && isAdmin && (
              <div className="space-y-6 kf-fade-in">
                <div className="kf-panel overflow-hidden">
                  <div className="px-6 py-4 border-b border-line bg-panel-subtle/40">
                    <h2 className="font-bold text-base">Export Backup Lengkap</h2>
                    <p className="text-xs text-fg-muted mt-0.5">
                      Unduh arsip ZIP berisi semua project, screen, snapshot, komponen, design skills, settings, dan file aset.
                    </p>
                  </div>
                  <div className="p-6 space-y-4">
                    <label className="flex items-center gap-2.5 text-xs text-fg-muted cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeSecrets}
                        onChange={(e) => setIncludeSecrets(e.target.checked)}
                      />
                      <span>Sertakan API Key AI Router dalam file backup (nonaktifkan bila file akan dibagikan)</span>
                    </label>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <p className="text-xs text-fg-muted leading-relaxed max-w-md">
                        Gunakan backup secara berkala sebelum pindah server atau melakukan perubahan besar.
                      </p>
                      <button type="button" className="kf-btn-primary shrink-0" disabled={exportBusy} onClick={exportBackup}>
                        {exportBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                        {exportBusy ? 'Menyiapkan ZIP…' : 'Download Backup ZIP'}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="kf-panel overflow-hidden">
                  <div className="px-6 py-4 border-b border-line bg-panel-subtle/40">
                    <h2 className="font-bold text-base">Restore dari File Backup</h2>
                    <p className="text-xs text-fg-muted mt-0.5">
                      Unggah file ZIP hasil export Kodingin untuk memulihkan database dan file aset.
                    </p>
                  </div>
                  <div className="p-6 space-y-4">
                    <input
                      ref={restoreInputRef}
                      type="file"
                      accept=".zip,application/zip"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (!f) return;
                        if (
                          confirm(
                            'Restore akan menggabungkan/memperbarui project, screen, skill, settings, dan aset dari file backup. Lanjutkan?',
                          )
                        ) {
                          restoreBackup.mutate(f);
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => restoreInputRef.current?.click()}
                      disabled={restoreBackup.isPending}
                      className="w-full rounded-2xl border border-dashed border-line-strong bg-panel-subtle/40 hover:bg-panel-subtle hover:border-primary-500 py-8 px-4 flex flex-col items-center justify-center gap-2 transition cursor-pointer"
                    >
                      {restoreBackup.isPending ? (
                        <Loader2 className="w-6 h-6 animate-spin text-primary-500" />
                      ) : (
                        <Upload className="w-6 h-6 text-primary-500" />
                      )}
                      <span className="text-sm font-semibold text-fg">
                        {restoreBackup.isPending ? 'Memulihkan data…' : 'Pilih File Backup (.zip)'}
                      </span>
                      <span className="text-xs text-fg-subtle">Hanya mendukung file ZIP yang berisi kanvasforge-dump.json</span>
                    </button>

                    {restoreResult && (
                      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-700 dark:text-emerald-300">
                        Berhasil memulihkan <b>{restoreResult.projects}</b> project, <b>{restoreResult.screens}</b> screen, dan{' '}
                        <b>{restoreResult.assets}</b> file aset.
                      </div>
                    )}
                  </div>
                </div>

                <div className="kf-panel overflow-hidden">
                  <div className="px-6 py-4 border-b border-line bg-panel-subtle/40 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-bold text-base">Maintenance Database (STB / Hemat RAM & Storage)</h2>
                      <p className="text-xs text-fg-muted mt-0.5">
                        Bersihkan riwayat AI job lama, cache ZIP export, dan rapikan SQLite WAL. Build aplikasi terakhir per project tetap dijaga.
                      </p>
                    </div>
                  </div>
                  <div className="p-6 space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="rounded-xl border border-line bg-panel-subtle/40 p-3">
                        <p className="text-[11px] text-fg-subtle">Ukuran DB + WAL</p>
                        <p className="text-sm font-bold font-mono text-fg mt-0.5">
                          {dbStats ? `${formatBytesShort(dbStats.dbBytes)} + ${formatBytesShort(dbStats.walBytes)}` : '—'}
                        </p>
                      </div>
                      <div className="rounded-xl border border-line bg-panel-subtle/40 p-3">
                        <p className="text-[11px] text-fg-subtle">Total AI Jobs</p>
                        <p className="text-sm font-bold font-mono text-fg mt-0.5">
                          {dbStats ? `${dbStats.totalJobs} (${dbStats.prunableJobs} >30h)` : '—'}
                        </p>
                      </div>
                      <div className="rounded-xl border border-line bg-panel-subtle/40 p-3">
                        <p className="text-[11px] text-fg-subtle">Cache Export ZIP</p>
                        <p className="text-sm font-bold font-mono text-fg mt-0.5">
                          {dbStats ? `${dbStats.exportZipCount} file (${formatBytesShort(dbStats.exportBytes)})` : '—'}
                        </p>
                      </div>
                      <div className="rounded-xl border border-line bg-panel-subtle/40 p-3">
                        <p className="text-[11px] text-fg-subtle">Project / Screen</p>
                        <p className="text-sm font-bold font-mono text-fg mt-0.5">
                          {dbStats ? `${dbStats.projectsCount}p · ${dbStats.screensCount}s · ${dbStats.snapshotsCount}v` : '—'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        className="kf-btn-outline"
                        disabled={pruneDb.isPending}
                        onClick={() => pruneDb.mutate({ keepDays: 30, vacuum: false, clearAllExports: false })}
                      >
                        {pruneDb.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                        Bersihkan Job &gt;30 Hari + WAL
                      </button>
                      <button
                        type="button"
                        className="kf-btn-primary"
                        disabled={pruneDb.isPending}
                        onClick={() => {
                          if (
                            confirm(
                              'Deep Clean akan menghapus semua riwayat job selesai/gagal lama, semua cache ZIP export sementara, dan menjalankan VACUUM SQLite. Build aplikasi terakhir setiap project tetap aman. Lanjutkan?',
                            )
                          ) {
                            pruneDb.mutate({ keepDays: 0, vacuum: true, clearAllExports: true });
                          }
                        }}
                      >
                        {pruneDb.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Database className="w-4 h-4" />}
                        Deep Clean + VACUUM
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* SECURITY */}
            {section === 'security' && (
              <div className="space-y-6 kf-fade-in">
                <div className="kf-panel overflow-hidden">
                  <div className="px-6 py-4 border-b border-line bg-panel-subtle/40">
                    <h2 className="font-bold text-base">Ubah Password Akun</h2>
                    <p className="text-xs text-fg-muted mt-0.5">Gunakan password minimal 8 karakter untuk menjaga keamanan akun.</p>
                  </div>
                  <div className="p-6 space-y-4 max-w-lg">
                    {(
                      [
                        ['current', 'Password Saat Ini'],
                        ['new', 'Password Baru'],
                        ['confirm', 'Konfirmasi Password Baru'],
                      ] as const
                    ).map(([field, label]) => (
                      <div key={field}>
                        <label className="kf-label">{label}</label>
                        <div className="relative">
                          <input
                            className="kf-input !pr-10"
                            type={showPw[field] ? 'text' : 'password'}
                            value={pwForm[field]}
                            onChange={(e) => setPwForm((p) => ({ ...p, [field]: e.target.value }))}
                          />
                          <button
                            type="button"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-fg-subtle hover:text-fg cursor-pointer"
                            onClick={() => setShowPw((s) => ({ ...s, [field]: !s[field] }))}
                          >
                            {showPw[field] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="px-6 py-4 border-t border-line bg-panel-subtle/40">
                    <button
                      type="button"
                      className="kf-btn-primary"
                      onClick={() => changePw.mutate()}
                      disabled={!pwForm.current || !pwForm.new || !pwForm.confirm || changePw.isPending}
                    >
                      {changePw.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                      Ubah Password
                    </button>
                  </div>
                </div>

                {isAdmin && (
                  <div className="kf-panel overflow-hidden">
                    <div className="px-6 py-4 border-b border-line bg-panel-subtle/40 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="font-bold text-base flex items-center gap-2">
                          <Terminal className="w-4 h-4 text-primary-500" />
                          MCP Server (Integrasi Hermes Agent)
                        </h2>
                        <p className="text-xs text-fg-muted mt-0.5">
                          Hubungkan Hermes Agent ke Kodingin menggunakan alur Wizard, pemilihan stack per layer, Kanvas UI, dan App Builder yang identik.
                        </p>
                      </div>
                      <span
                        className={`kf-badge border text-[11px] ${
                          mcpTokenInfo?.hasToken
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25'
                        }`}
                      >
                        {mcpTokenInfo?.hasToken ? `Aktif (${mcpTokenInfo.source})` : 'Token belum dibuat'}
                      </span>
                    </div>

                    <div className="p-6 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-panel-subtle/40 px-4 py-3">
                        <div className="min-w-0">
                          <p className="text-[11px] text-fg-subtle uppercase tracking-wider font-bold">MCP Token</p>
                          <p className="text-xs font-mono text-fg mt-0.5 break-all">
                            {revealedMcpToken || mcpTokenInfo?.maskedToken || 'Belum ada token — klik Buat Token MCP'}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {mcpTokenInfo?.hasToken && (
                            <button type="button" className="kf-btn-outline !py-1.5 !px-3 !text-xs" onClick={revealMcpToken}>
                              <Copy className="w-3.5 h-3.5" /> Salin Token
                            </button>
                          )}
                          <button
                            type="button"
                            className="kf-btn-primary !py-1.5 !px-3 !text-xs"
                            disabled={rotateMcpTokenMut.isPending}
                            onClick={() => rotateMcpTokenMut.mutate()}
                          >
                            {rotateMcpTokenMut.isPending ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <RefreshCw className="w-3.5 h-3.5" />
                            )}
                            {mcpTokenInfo?.hasToken ? 'Putar Token' : 'Buat Token MCP'}
                          </button>
                          {mcpTokenInfo?.source === 'db' && (
                            <button
                              type="button"
                              className="kf-btn-ghost !py-1.5 !px-2.5 !text-xs text-red-500"
                              disabled={revokeMcpTokenMut.isPending}
                              onClick={() => revokeMcpTokenMut.mutate()}
                            >
                              Cabut
                            </button>
                          )}
                        </div>
                      </div>

                      {(() => {
                        const origin = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:3000';
                        const displayTok = revealedMcpToken || '<KF_MCP_TOKEN>';
                        const httpCfg = JSON.stringify(
                          {
                            mcpServers: {
                              Kodingin: {
                                url: `${origin}/mcp`,
                                headers: {
                                  Authorization: `Bearer ${displayTok}`,
                                },
                              },
                            },
                          },
                          null,
                          2,
                        );
                        const stdioCfg = JSON.stringify(
                          {
                            mcpServers: {
                              Kodingin: {
                                command: 'node',
                                args: ['dist-server/server/mcp/stdio.js'],
                                env: {
                                  KF_URL: origin,
                                  KF_MCP_TOKEN: displayTok,
                                },
                              },
                            },
                          },
                          null,
                          2,
                        );
                        return (
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            <div className="rounded-xl border border-line bg-panel-subtle/30 p-3.5 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-fg">Opsi A · Remote HTTP MCP (Direkomendasikan)</span>
                                <button
                                  type="button"
                                  className="kf-btn-outline !py-1 !px-2 !text-[11px]"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(httpCfg);
                                    toast.success('Config HTTP MCP disalin');
                                  }}
                                >
                                  <Copy className="w-3 h-3" /> Salin
                                </button>
                              </div>
                              <pre className="text-[11px] font-mono text-fg-muted bg-canvas rounded-lg p-3 overflow-x-auto border border-line">
                                {httpCfg}
                              </pre>
                            </div>

                            <div className="rounded-xl border border-line bg-panel-subtle/30 p-3.5 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-fg">Opsi B · Local Stdio MCP</span>
                                <button
                                  type="button"
                                  className="kf-btn-outline !py-1 !px-2 !text-[11px]"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(stdioCfg);
                                    toast.success('Config Stdio MCP disalin');
                                  }}
                                >
                                  <Copy className="w-3 h-3" /> Salin
                                </button>
                              </div>
                              <pre className="text-[11px] font-mono text-fg-muted bg-canvas rounded-lg p-3 overflow-x-auto border border-line">
                                {stdioCfg}
                              </pre>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
