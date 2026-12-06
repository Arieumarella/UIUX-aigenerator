import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { api, type ProjectRow } from '../lib/api';
import { useApp } from '../lib/store';
import { PLATFORMS, STACKS } from '../../../shared/constants';
import { Hammer, Plus, FolderOpen, Trash2, Loader2, LogOut, Settings, Sparkles, Sun, Moon, Menu } from 'lucide-react';
import PrdWizard from '../components/PrdWizard';

export default function Dashboard() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { theme, setTheme, sidebarCollapsed, setSidebarCollapsed } = useApp();
  const { data: projects, isLoading } = useQuery({ queryKey: ['projects'], queryFn: () => api.get<ProjectRow[]>('/api/projects') });
  const [wizardOpen, setWizardOpen] = useState(false);
  const del = useMutation({
    mutationFn: (id: string) => api.del(`/api/projects/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['projects'] }),
  });

  const logout = async () => { await api.post('/api/auth/logout'); nav('/'); window.location.reload(); };

  return (
    <div className="min-h-full flex flex-col bg-gradient-to-br from-surface-50 via-surface-50 to-primary-50/30 dark:from-surface-50 dark:via-surface-50 dark:to-surface-100">
      <header className="kf-glass sticky top-0 z-50 border-b border-surface-200/50 dark:border-surface-300/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-primary-600 to-primary-700 flex items-center justify-center shadow-sm">
              <Hammer className="w-5 h-5 text-white" />
            </div>
            <span className="font-bold text-xl tracking-tight">KanvasForge</span>
          </div>
          <div className="flex items-center gap-2">
            <button className="kf-btn-ghost !p-2.5" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')} title="Toggle theme">
              {theme === 'light' ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
            </button>
            <button className="kf-btn-ghost !px-3" onClick={() => nav('/settings')}>
              <Settings className="w-4 h-4" /><span className="hidden sm:inline">Settings</span>
            </button>
            <button className="kf-btn-ghost !px-3" onClick={logout}>
              <LogOut className="w-4 h-4" /><span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <div className="relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-br from-primary-100/20 via-transparent to-transparent dark:from-primary-900/10" />
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 sm:py-24 relative">
            <div className="max-w-3xl">
              <h1 className="text-5xl sm:text-6xl font-bold tracking-tight leading-none mb-4 bg-gradient-to-br from-ink-900 to-ink-600 dark:from-ink-100 dark:to-ink-400 bg-clip-text text-transparent">
                Projects
              </h1>
              <p className="text-xl text-ink-600 dark:text-ink-400 mb-10 max-w-[60ch] leading-relaxed">
                Rancang UI/UX dengan AI — zero-build live canvas untuk web, mobile & desktop
              </p>
              <button className="kf-btn-primary !px-6 !py-3 !text-base shadow-lg hover:shadow-xl" onClick={() => setWizardOpen(true)}>
                <Plus className="w-5 h-5" /> Buat Project Baru
              </button>
            </div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-16">
          {isLoading ? (
            <div className="flex items-center justify-center py-32 text-ink-400"><Loader2 className="w-7 h-7 animate-spin" /></div>
          ) : !projects?.length ? (
            <div className="text-center py-24">
              <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-primary-100 to-primary-200 dark:from-primary-900/40 dark:to-primary-800/40 flex items-center justify-center mx-auto mb-6 shadow-lg">
                <Sparkles className="w-10 h-10 text-primary-600 dark:text-primary-400" />
              </div>
              <h2 className="text-2xl font-bold mb-3">Belum ada project</h2>
              <p className="text-ink-600 dark:text-ink-400 mb-10 max-w-[50ch] mx-auto text-lg">
                Mulai dari PRD yang sudah ada atau jawab kuesioner AI untuk generate project lengkap
              </p>
              <button className="kf-btn-primary !px-6 !py-3" onClick={() => setWizardOpen(true)}>
                <Plus className="w-5 h-5" /> Buat Project Pertama
              </button>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between mb-8">
                <p className="text-sm text-ink-500 dark:text-ink-500 font-medium">{projects.length} project</p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {projects.map((p) => (
                  <div
                    key={p.id}
                    className="kf-glass group relative overflow-hidden cursor-pointer transition-all duration-200 hover:scale-[1.02] active:scale-100"
                    onClick={() => nav(`/project/${p.id}`)}
                  >
                    <div className="p-6">
                      <div className="flex items-start justify-between mb-5">
                        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-primary-500 to-primary-600 dark:from-primary-600 dark:to-primary-700 flex items-center justify-center shadow-md">
                          <FolderOpen className="w-7 h-7 text-white" />
                        </div>
                        <button
                          className="opacity-0 group-hover:opacity-100 kf-btn-ghost !p-2 text-red-600 dark:text-red-400 hover:!bg-red-50 dark:hover:!bg-red-900/20 transition-opacity"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (confirm(`Hapus project "${p.name}"? Semua screen & asset ikut terhapus.`)) del.mutate(p.id);
                          }}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <h3 className="font-bold text-xl mb-2 line-clamp-2 leading-tight">{p.name}</h3>
                      <p className="text-sm text-ink-600 dark:text-ink-400 line-clamp-2 mb-5 min-h-10 leading-relaxed">
                        {p.description || 'Tidak ada deskripsi'}
                      </p>
                      <div className="flex gap-2 flex-wrap">
                        <span className="kf-badge bg-primary-100/80 dark:bg-primary-900/40 text-primary-700 dark:text-primary-300 border border-primary-200/50 dark:border-primary-700/50">
                          {PLATFORMS.find((x) => x.id === p.platform)?.name || p.platform}
                        </span>
                        <span className="kf-badge bg-surface-200/60 dark:bg-surface-200/40 text-ink-700 dark:text-ink-300 border border-surface-300/50 dark:border-surface-300/50">
                          {STACKS.find((x) => x.id === p.targetStack)?.name || p.targetStack}
                        </span>
                      </div>
                    </div>
                    <div className="border-t border-surface-200/50 dark:border-surface-300/50 px-6 py-3.5 bg-surface-100/40 dark:bg-surface-100/20">
                      <p className="text-xs text-ink-500 dark:text-ink-500 tabular-nums font-medium">
                        {new Date(p.updatedAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>

      {wizardOpen && <PrdWizard onClose={() => setWizardOpen(false)} />}
    </div>
  );
}
