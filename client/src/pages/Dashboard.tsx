import { Suspense, lazy, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { api, type ProjectRow, type RouterConfigRow } from '../lib/api';
import { useApp } from '../lib/store';
import { PLATFORMS, STACKS, STYLE_PRESETS } from '../../../shared/constants';
import { STARTER_TEMPLATES, type StarterTemplate } from '../lib/templates';
import { toast } from '../lib/toast';
import {
  Plus, Trash2, Loader2, LogOut, Settings, Sparkles, Sun, Moon,
  Search, FileText, ArrowRight, Monitor, Smartphone, Laptop, Globe, X, Copy,
  AlertTriangle, LayoutTemplate,
} from 'lucide-react';

const PrdWizard = lazy(() => import('../components/PrdWizard'));

const PRESET_VISUALS: Record<string, { bg: string; accent: string; surface: string; isDark?: boolean }> = {
  'clean-saas': { bg: 'from-indigo-500/10 via-sky-500/5 to-transparent', accent: 'bg-indigo-500', surface: 'bg-white/90 dark:bg-zinc-900/90' },
  'corporate-gov': { bg: 'from-blue-600/10 via-slate-500/5 to-transparent', accent: 'bg-blue-600', surface: 'bg-white/90 dark:bg-slate-900/90' },
  'minimalist-mobile': { bg: 'from-zinc-500/10 via-neutral-400/5 to-transparent', accent: 'bg-zinc-800 dark:bg-zinc-200', surface: 'bg-white/95 dark:bg-zinc-900/95' },
  'dark-dashboard': { bg: 'from-zinc-900 via-slate-900 to-indigo-950/80', accent: 'bg-indigo-400', surface: 'bg-zinc-800/90', isDark: true },
  glassmorphism: { bg: 'from-sky-500/15 via-indigo-500/10 to-teal-400/10', accent: 'bg-sky-500', surface: 'bg-white/75 dark:bg-zinc-900/70' },
  ecommerce: { bg: 'from-amber-500/12 via-orange-500/5 to-transparent', accent: 'bg-amber-500', surface: 'bg-white/90 dark:bg-zinc-900/90' },
};

function PlatformIcon({ platform, className = 'w-3.5 h-3.5' }: { platform: string; className?: string }) {
  if (platform === 'mobile') return <Smartphone className={className} />;
  if (platform === 'desktop') return <Laptop className={className} />;
  if (platform === 'web') return <Monitor className={className} />;
  return <Globe className={className} />;
}

function ProjectCardPreview({ platform, stylePreset }: { platform: string; stylePreset: string }) {
  const vis = PRESET_VISUALS[stylePreset] || PRESET_VISUALS['clean-saas'];
  const isMobile = platform === 'mobile';
  return (
    <div className={`relative h-28 w-full overflow-hidden border-b border-line bg-gradient-to-br ${vis.bg} p-3 flex items-center justify-center`}>
      {isMobile ? (
        <div className={`w-20 h-full rounded-t-xl border ${vis.isDark ? 'border-white/15' : 'border-line-strong'} ${vis.surface} shadow-sm p-2 flex flex-col gap-1.5 translate-y-1.5`}>
          <div className="w-6 h-1 rounded-full bg-fg-subtle/30 mx-auto" />
          <div className={`h-2.5 w-10 rounded ${vis.accent} opacity-90`} />
          <div className="grid grid-cols-2 gap-1 flex-1">
            <div className="rounded bg-fg-subtle/12" />
            <div className="rounded bg-fg-subtle/12" />
          </div>
        </div>
      ) : (
        <div className={`w-full max-w-[230px] h-full rounded-t-xl border ${vis.isDark ? 'border-white/15' : 'border-line-strong'} ${vis.surface} shadow-sm overflow-hidden flex flex-col translate-y-1.5`}>
          <div className={`h-4 px-2 flex items-center gap-1 border-b ${vis.isDark ? 'border-white/10' : 'border-line'}`}>
            <span className="w-1.5 h-1.5 rounded-full bg-rose-400/80" />
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400/80" />
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400/80" />
            <span className="ml-2 h-1.5 w-14 rounded-full bg-fg-subtle/20" />
          </div>
          <div className="flex-1 p-2 flex gap-2">
            <div className="w-8 space-y-1">
              <div className={`h-2 rounded ${vis.accent} opacity-80`} />
              <div className="h-1.5 rounded bg-fg-subtle/20" />
              <div className="h-1.5 rounded bg-fg-subtle/15" />
            </div>
            <div className="flex-1 grid grid-cols-2 gap-1.5">
              <div className="rounded bg-fg-subtle/12" />
              <div className="rounded bg-fg-subtle/12" />
              <div className="col-span-2 rounded bg-fg-subtle/10" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Dashboard() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { theme, setTheme, user } = useApp();
  const isViewer = user?.role === 'viewer';
  const isAdmin = user?.role === 'admin';

  const { data: projects, isLoading } = useQuery({
    queryKey: ['projects'],
    queryFn: () => api.get<ProjectRow[]>('/api/projects'),
  });
  const { data: routerCfg } = useQuery({
    queryKey: ['router-config'],
    queryFn: () => api.get<RouterConfigRow>('/api/settings/router'),
    enabled: isAdmin,
  });

  const [wizardMode, setWizardMode] = useState<'quiz' | 'paste' | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState<StarterTemplate | null>(null);
  const [search, setSearch] = useState('');
  const [platformFilter, setPlatformFilter] = useState<string>('all');

  const routerIncomplete =
    !!routerCfg && (!routerCfg.baseUrl?.trim() || !routerCfg.architectModel?.trim() || !routerCfg.designerModel?.trim());

  const del = useMutation({
    mutationFn: (id: string) => api.del(`/api/projects/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['projects'] });
      toast.success('Project dihapus');
    },
    onError: (e) => toast.error((e as Error).message || 'Gagal menghapus project'),
  });

  const duplicate = useMutation({
    mutationFn: (id: string) => api.post<{ ok: boolean; id: string }>(`/api/projects/${id}/duplicate`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['projects'] });
      toast.success('Project berhasil diduplikasi');
    },
    onError: (e) => toast.error((e as Error).message || 'Gagal menduplikasi project'),
  });

  const filtered = useMemo(() => {
    if (!projects) return [];
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (platformFilter !== 'all' && p.platform !== platformFilter) return false;
      if (q && !p.name.toLowerCase().includes(q) && !(p.description || '').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [projects, search, platformFilter]);

  const logout = async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // redirect anyway so user is never trapped
    } finally {
      window.location.replace('/');
    }
  };

  const openWizard = (mode: 'quiz' | 'paste', tpl: StarterTemplate | null = null) => {
    setSelectedTemplate(tpl);
    setWizardMode(mode);
  };

  return (
    <div className="min-h-full flex flex-col bg-canvas text-fg">
      <header className="kf-glass sticky top-0 z-40 border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-15 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img src="/logo-mark-192.png" alt="Logo Kodingin" className="w-9 h-9 rounded-xl shadow-sm" />
            <div className="flex items-center gap-2">
              <span className="font-bold text-lg tracking-tight">Kodingin</span>
              <span className="hidden sm:inline-flex kf-badge bg-panel-subtle border border-line text-fg-muted text-[11px]">
                Studio
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {user && (
              <span className="hidden sm:inline-flex kf-badge bg-panel-subtle border border-line text-fg-muted capitalize mr-1">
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
            <button type="button" className="kf-btn-ghost !px-3" onClick={() => nav('/settings')}>
              <Settings className="w-4 h-4" />
              <span className="hidden sm:inline">Settings</span>
            </button>
            <button type="button" className="kf-btn-ghost !px-3" onClick={logout}>
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-7 sm:py-9 space-y-6">
        {/* AI Router Onboarding Guard (admin only) */}
        {isAdmin && routerIncomplete && (
          <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 kf-fade-in">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold text-fg">AI Router belum dikonfigurasi lengkap</p>
                <p className="text-xs text-fg-muted mt-0.5">
                  Atur Base URL dan model Architect/Designer terlebih dahulu agar pembuatan PRD dan UI berjalan lancar.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => nav('/settings?tab=router')}
              className="kf-btn-primary !py-2 !px-3.5 !text-xs shrink-0"
            >
              Konfigurasi AI Router <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Workspace Overview Bar */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Projects</h1>
              {!!projects && (
                <span className="kf-badge bg-panel-subtle border border-line text-fg-muted tabular-nums">
                  {projects.length}
                </span>
              )}
            </div>
            <p className="text-sm text-fg-muted mt-1">
              Rancang UI/UX dari PRD, edit langsung di live canvas, dan compile ke React/Vue/Svelte/HTML.
            </p>
          </div>

          {!isViewer && (
            <div className="flex items-center gap-2 shrink-0">
              <button type="button" className="kf-btn-outline" onClick={() => openWizard('paste')}>
                <FileText className="w-4 h-4" /> Paste PRD
              </button>
              <button type="button" className="kf-btn-primary" onClick={() => openWizard('quiz')}>
                <Plus className="w-4 h-4" /> Buat Project Baru
              </button>
            </div>
          )}
        </div>

        {/* Starter Templates Quick Strip */}
        {!isViewer && (
          <section className="space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-fg-muted">
            <LayoutTemplate className="w-3.5 h-3.5 text-primary-500" />
            <span>Mulai Cepat dari Template</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {STARTER_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => openWizard('paste', tpl)}
                className="kf-panel p-3.5 text-left hover:border-primary-500 hover:shadow-md transition cursor-pointer group flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-fg group-hover:text-primary-600 dark:group-hover:text-primary-400 truncate">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: tpl.primaryColor }} />
                      {tpl.name}
                    </span>
                    <PlatformIcon platform={tpl.platform} className="w-3.5 h-3.5 text-fg-subtle shrink-0" />
                  </div>
                  <p className="text-[11px] text-fg-muted line-clamp-2 leading-relaxed">{tpl.tagline}</p>
                </div>
                <div className="flex items-center justify-between text-[10px] font-semibold text-fg-subtle pt-1">
                  <span className="uppercase">{tpl.stack}</span>
                  <span className="text-primary-600 dark:text-primary-400 inline-flex items-center gap-0.5">
                    Pakai <ArrowRight className="w-3 h-3" />
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>
        )}

        {/* Search & Platform Filter Bar */}
        {!!projects?.length && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-fg-subtle absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                className="kf-input !pl-9 !pr-8"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari project..."
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-fg-subtle hover:text-fg"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
              <button
                type="button"
                onClick={() => setPlatformFilter('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer shrink-0 ${
                  platformFilter === 'all'
                    ? 'bg-primary-600 text-white shadow-sm'
                    : 'bg-panel border border-line text-fg-muted hover:text-fg'
                }`}
              >
                Semua
              </button>
              {PLATFORMS.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => setPlatformFilter(pl.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer shrink-0 ${
                    platformFilter === pl.id
                      ? 'bg-primary-600 text-white shadow-sm'
                      : 'bg-panel border border-line text-fg-muted hover:text-fg'
                  }`}
                >
                  <PlatformIcon platform={pl.id} className="w-3.5 h-3.5" />
                  {pl.name.replace(' App', '')}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Content */}
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="kf-panel h-64 animate-pulse bg-panel-subtle/50" />
            ))}
          </div>
        ) : !projects?.length ? (
          <div className="kf-panel p-10 sm:p-14 text-center max-w-2xl mx-auto mt-2">
            <div className="w-16 h-16 rounded-2xl bg-primary-50 border border-primary-200 flex items-center justify-center mx-auto mb-5">
              <Sparkles className="w-8 h-8 text-primary-600 dark:text-primary-400" />
            </div>
            <h2 className="text-xl font-bold mb-2">Belum ada project</h2>
            <p className="text-sm text-fg-muted mb-7 max-w-md mx-auto leading-relaxed">
              {isViewer
                ? 'Belum ada project di workspace ini. Hubungi Editor atau Admin untuk membuat project baru.'
                : 'Mulai dari kuesioner AI, pilih salah satu starter template di atas, atau langsung paste PRD yang sudah ada.'}
            </p>
            {!isViewer && (
              <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
                <button type="button" className="kf-btn-primary w-full sm:w-auto" onClick={() => openWizard('quiz')}>
                  <Sparkles className="w-4 h-4" /> Mulai dengan Kuesioner AI
                </button>
                <button type="button" className="kf-btn-outline w-full sm:w-auto" onClick={() => openWizard('paste')}>
                  <FileText className="w-4 h-4" /> Import / Paste PRD
                </button>
              </div>
            )}
          </div>
        ) : !filtered.length ? (
          <div className="kf-panel p-10 text-center">
            <p className="text-sm font-medium text-fg mb-1">Tidak ada project yang cocok</p>
            <p className="text-xs text-fg-muted mb-4">Coba ubah kata kunci pencarian atau filter platform.</p>
            <button
              type="button"
              className="kf-btn-outline"
              onClick={() => {
                setSearch('');
                setPlatformFilter('all');
              }}
            >
              Reset Filter
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((p) => {
              const platformLabel = PLATFORMS.find((x) => x.id === p.platform)?.name || p.platform;
              const stackLabel = STACKS.find((x) => x.id === p.targetStack)?.name || p.targetStack;
              const styleLabel = STYLE_PRESETS.find((x) => x.id === p.stylePreset)?.name || p.stylePreset;
              let fullstackSummary = p.appStackPreset || stackLabel;
              if (p.projectType === 'fullstack' && p.appConfigJson && p.appConfigJson !== '{}') {
                try {
                  const cfg = JSON.parse(p.appConfigJson) as { backend?: string; database?: string };
                  if (cfg.backend || cfg.database) {
                    const beShort = (cfg.backend || '').split('(')[0].trim();
                    const dbShort = (cfg.database || '').split('(')[0].trim();
                    fullstackSummary = [beShort, dbShort].filter(Boolean).join(' · ');
                  }
                } catch {
                  // fallback
                }
              }

              return (
                <div
                  key={p.id}
                  onClick={() => nav(`/project/${p.id}`)}
                  className="kf-card group overflow-hidden cursor-pointer flex flex-col"
                >
                  <ProjectCardPreview platform={p.platform} stylePreset={p.stylePreset} />

                  <div className="p-5 flex-1 flex flex-col">
                    <div className="flex items-start justify-between gap-2 mb-1.5">
                      <h3 className="font-bold text-base text-fg line-clamp-1 group-hover:text-primary-600 dark:group-hover:text-primary-400 transition-colors">
                        {p.name}
                      </h3>
                      {!isViewer && (
                        <div className="flex items-center gap-0.5 md:opacity-0 md:group-hover:opacity-100 transition shrink-0 -mt-0.5 -mr-1">
                          <button
                            type="button"
                            title="Duplikasi project"
                            aria-label={`Duplikasi ${p.name}`}
                            disabled={duplicate.isPending}
                            className="p-1.5 rounded-lg text-fg-subtle hover:text-primary-600 hover:bg-primary-500/10 transition cursor-pointer"
                            onClick={(e) => {
                              e.stopPropagation();
                              duplicate.mutate(p.id);
                            }}
                          >
                            <Copy className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            title="Hapus project"
                            aria-label={`Hapus ${p.name}`}
                            className="p-1.5 rounded-lg text-fg-subtle hover:text-red-500 hover:bg-red-500/10 transition cursor-pointer"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (confirm(`Hapus project "${p.name}"? Semua screen & asset ikut terhapus.`)) {
                                del.mutate(p.id);
                              }
                            }}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>

                    <p className="text-xs text-fg-muted line-clamp-2 min-h-8 leading-relaxed mb-4">
                      {p.description || 'Belum ada deskripsi project.'}
                    </p>

                    <div className="flex flex-wrap gap-1.5 mt-auto">
                      {p.projectType === 'fullstack' && (
                        <span className="kf-badge bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                          Full-Stack
                        </span>
                      )}
                      <span className="kf-badge bg-primary-50 text-primary-700 dark:text-primary-400 border border-primary-200/70">
                        <PlatformIcon platform={p.platform} className="w-3 h-3" />
                        {platformLabel}
                      </span>
                      <span className="kf-badge bg-panel-subtle text-fg-muted border border-line max-w-44 truncate">
                        {p.projectType === 'fullstack' ? fullstackSummary : stackLabel}
                      </span>
                      <span className="kf-badge bg-panel-subtle text-fg-subtle border border-line">
                        {styleLabel}
                      </span>
                    </div>
                  </div>

                  <div className="px-5 py-3 border-t border-line bg-panel-subtle/40 flex items-center justify-between text-xs text-fg-muted">
                    <span className="tabular-nums">
                      {new Date(p.updatedAt).toLocaleDateString('id-ID', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-primary-600 dark:text-primary-400 group-hover:translate-x-0.5 transition-transform">
                      Buka Canvas <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {wizardMode && (
        <Suspense fallback={null}>
          <PrdWizard
            initialMode={wizardMode}
            initialTemplate={selectedTemplate}
            onClose={() => {
              setWizardMode(null);
              setSelectedTemplate(null);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
