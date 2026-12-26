import { useEffect, useRef, useState } from 'react';
import { X, Save, Sparkles, Loader2, Dna, FileText, Palette, Sliders } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type ProjectFull, type SkillRow } from '../../lib/api';
import { PLATFORMS, STACKS, STYLE_PRESETS } from '../../../../shared/constants';
import type { Platform, ProjectType, TargetStack } from '../../../../shared/types';
import { FONT_PAIRINGS, resolveFontPairing } from '../../../../shared/fonts';
import { toast } from '../../lib/toast';

interface Props {
  project: ProjectFull;
  onLiveTokens?: (tokens: Record<string, string> | null) => void;
  onOpenTokensExport?: () => void;
  onClose: () => void;
}

type ModalTab = 'prd' | 'tokens' | 'skills';

const TOKEN_FIELDS: { key: string; label: string; type: 'color' | 'text'; fallback: string }[] = [
  { key: '--color-primary', label: 'Primary Accent', type: 'color', fallback: '#4f46e5' },
  { key: '--color-bg', label: 'Page Background', type: 'color', fallback: '#ffffff' },
  { key: '--color-surface', label: 'Surface / Card', type: 'color', fallback: '#f8fafc' },
  { key: '--color-text', label: 'Primary Text', type: 'color', fallback: '#0f172a' },
  { key: '--color-muted', label: 'Muted Text', type: 'color', fallback: '#64748b' },
  { key: '--color-border', label: 'Border Line', type: 'color', fallback: '#e2e8f0' },
  { key: '--radius-md', label: 'Border Radius', type: 'text', fallback: '0.75rem' },
];

const PALETTE_PRESETS: { name: string; tokens: Record<string, string> }[] = [
  {
    name: 'Indigo Clean',
    tokens: {
      '--color-primary': '#4f46e5',
      '--color-bg': '#ffffff',
      '--color-surface': '#f8fafc',
      '--color-text': '#0f172a',
      '--color-muted': '#64748b',
      '--color-border': '#e2e8f0',
    },
  },
  {
    name: 'Emerald Fresh',
    tokens: {
      '--color-primary': '#059669',
      '--color-bg': '#ffffff',
      '--color-surface': '#f0fdf4',
      '--color-text': '#064e3b',
      '--color-muted': '#4b5563',
      '--color-border': '#d1fae5',
    },
  },
  {
    name: 'Amber Commerce',
    tokens: {
      '--color-primary': '#d97706',
      '--color-bg': '#fffbeb',
      '--color-surface': '#ffffff',
      '--color-text': '#1c1917',
      '--color-muted': '#78716c',
      '--color-border': '#fde68a',
    },
  },
  {
    name: 'Ocean Sky',
    tokens: {
      '--color-primary': '#0284c7',
      '--color-bg': '#f8fafc',
      '--color-surface': '#ffffff',
      '--color-text': '#0f172a',
      '--color-muted': '#475569',
      '--color-border': '#e2e8f0',
    },
  },
  {
    name: 'Slate Obsidian',
    tokens: {
      '--color-primary': '#6366f1',
      '--color-bg': '#09090b',
      '--color-surface': '#18181b',
      '--color-text': '#fafafa',
      '--color-muted': '#a1a1aa',
      '--color-border': '#27272a',
    },
  },
];

export default function PrdDrawerModal({ project, onLiveTokens, onOpenTokensExport, onClose }: Props) {
  const qc = useQueryClient();
  const initialTokens = (() => {
    try {
      return JSON.parse(project.designTokensJson || '{}') as Record<string, string>;
    } catch {
      return {};
    }
  })();
  const initialDisabled = (() => {
    try {
      return JSON.parse(project.disabledSkillIdsJson || '[]') as string[];
    } catch {
      return [];
    }
  })();

  const [tab, setTab] = useState<ModalTab>('prd');
  const [name, setName] = useState(project.name || '');
  const [description, setDescription] = useState(project.description || '');
  const [projectType, setProjectType] = useState<ProjectType>(project.projectType || 'uiux');
  const [platform, setPlatform] = useState<Platform>((project.platform as Platform) || 'web');
  const [targetStack, setTargetStack] = useState<TargetStack>((project.targetStack as TargetStack) || 'html');
  const [prdMarkdown, setPrdMarkdown] = useState(project.prdMarkdown || '');
  const [stylePreset, setStylePreset] = useState(project.stylePreset || 'clean-saas');
  const [sharedLayout, setSharedLayout] = useState(project.sharedLayout || '');
  const [tokensDraft, setTokensDraft] = useState<Record<string, string>>(initialTokens);
  const [rethemeBusy, setRethemeBusy] = useState(false);
  const [disabledIds, setDisabledIds] = useState<string[]>(initialDisabled);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const { data: allSkills } = useQuery({
    queryKey: ['skills'],
    queryFn: () => api.get<SkillRow[]>('/api/skills'),
    enabled: tab === 'skills',
  });

  const updateTokens = (next: Record<string, string>) => {
    setTokensDraft(next);
    onLiveTokens?.(next);
  };

  const handleClose = () => {
    onLiveTokens?.(null);
    onClose();
  };

  const save = useMutation({
    mutationFn: () =>
      api.put(`/api/projects/${project.id}`, {
        name: name.trim() || project.name,
        description,
        projectType,
        platform,
        targetStack,
        prdMarkdown,
        stylePreset,
        sharedLayout,
        designTokensJson: JSON.stringify(tokensDraft),
        disabledSkillIdsJson: JSON.stringify(disabledIds),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['project', project.id] });
      qc.invalidateQueries({ queryKey: ['projects'] });
      onLiveTokens?.(null);
      toast.success('Pengaturan project, PRD, Tokens & Skills tersimpan');
      onClose();
    },
    onError: (e: Error) => toast.error(e.message || 'Gagal menyimpan perubahan'),
  });

  const reextractDna = useMutation({
    mutationFn: () => api.post<{ ok: boolean; dna: string }>(`/api/projects/${project.id}/dna/reextract`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['project', project.id] });
      toast.success('Project DNA berhasil diekstrak ulang dari screen yang ada');
    },
    onError: (e: Error) => toast.error(e.message || 'Gagal ekstrak DNA'),
  });

  const toggleProjectSkill = (skillId: string) => {
    setDisabledIds((prev) => (prev.includes(skillId) ? prev.filter((id) => id !== skillId) : [...prev, skillId]));
  };

  const globalActiveSkills = (allSkills || []).filter((s) => s.isEnabled === 1);
  const projectActiveSkills = globalActiveSkills.filter((s) => !disabledIds.includes(s.id));
  const estProjectSkillTokens = Math.round(
    projectActiveSkills.reduce((sum, s) => sum + (s.content?.length || 0), 0) / 4,
  );

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={handleClose}>
      <div
        className="kf-panel w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden kf-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-line bg-panel-subtle/40 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h3 className="font-bold text-base text-fg">PRD, Design System & Project Skills</h3>
            <p className="text-xs text-fg-muted mt-0.5">
              Kelola dokumen PRD, live CSS design tokens (0 token), dan aturan skill khusus project ini.
            </p>
          </div>
          <button type="button" className="kf-btn-ghost !p-2" onClick={handleClose}>
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="px-6 pt-3 pb-2 border-b border-line bg-panel shrink-0">
          <div className="kf-seg">
            <button
              type="button"
              onClick={() => setTab('prd')}
              className={`kf-seg-item ${tab === 'prd' ? 'kf-seg-item-active' : ''}`}
            >
              <FileText className="w-3.5 h-3.5" /> PRD & DNA
            </button>
            <button
              type="button"
              onClick={() => setTab('tokens')}
              className={`kf-seg-item ${tab === 'tokens' ? 'kf-seg-item-active' : ''}`}
            >
              <Palette className="w-3.5 h-3.5" /> Design Tokens (Live)
            </button>
            <button
              type="button"
              onClick={() => setTab('skills')}
              className={`kf-seg-item ${tab === 'skills' ? 'kf-seg-item-active' : ''}`}
            >
              <Sliders className="w-3.5 h-3.5" /> Project Skills
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {tab === 'prd' && (
            <>
              <div className="rounded-xl border border-line bg-panel-subtle/40 p-4 space-y-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-fg-subtle">Identitas & Mode Project</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="kf-label">Nama Project</label>
                    <input
                      className="kf-input text-xs"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Nama project"
                    />
                  </div>
                  <div>
                    <label className="kf-label">Mode Project</label>
                    <select
                      className="kf-select text-xs"
                      value={projectType}
                      onChange={(e) => setProjectType(e.target.value as ProjectType)}
                    >
                      <option value="uiux">Hanya UI/UX Prototype</option>
                      <option value="fullstack">Full-Stack Application Builder</option>
                    </select>
                  </div>
                  <div>
                    <label className="kf-label">Platform</label>
                    <select
                      className="kf-select text-xs"
                      value={platform}
                      onChange={(e) => setPlatform(e.target.value as Platform)}
                    >
                      {PLATFORMS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="kf-label">Target Stack UI Kanvas</label>
                    <select
                      className="kf-select text-xs"
                      value={targetStack}
                      onChange={(e) => setTargetStack(e.target.value as TargetStack)}
                    >
                      {STACKS.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="kf-label">Deskripsi Singkat</label>
                  <input
                    className="kf-input text-xs"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Deskripsi tujuan project (opsional)"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="kf-label">Style Preset</label>
                  <select className="kf-select" value={stylePreset} onChange={(e) => setStylePreset(e.target.value)}>
                    {STYLE_PRESETS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="kf-label">Ringkasan Shared Layout</label>
                  <input
                    className="kf-input text-xs"
                    value={sharedLayout}
                    onChange={(e) => setSharedLayout(e.target.value)}
                    placeholder="Contoh: Sidebar kiri tetap + top search bar"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="kf-label !mb-0">Dokumen PRD (Markdown)</label>
                  <span className="text-[11px] font-mono text-fg-subtle tabular-nums">
                    {prdMarkdown.length.toLocaleString('id-ID')} karakter
                  </span>
                </div>
                <textarea
                  className="kf-input font-mono text-xs min-h-56 leading-relaxed"
                  value={prdMarkdown}
                  onChange={(e) => setPrdMarkdown(e.target.value)}
                  placeholder="# Product Requirements Document..."
                />
              </div>

              <div className="rounded-xl border border-line bg-panel-subtle/50 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Dna className="w-4 h-4 text-primary-500" />
                    <span className="text-xs font-bold text-fg">Project DNA (Pattern & Shared Shell Terkumpul)</span>
                  </div>
                  <button
                    type="button"
                    className="kf-btn-outline !py-1 !px-2.5 !text-xs"
                    disabled={reextractDna.isPending}
                    onClick={() => reextractDna.mutate()}
                  >
                    {reextractDna.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    Ekstrak Ulang DNA
                  </button>
                </div>
                <pre className="text-[11px] font-mono text-fg-muted whitespace-pre-wrap max-h-32 overflow-auto">
                  {project.projectDnaHtml || 'Belum ada DNA terekstrak. Desain minimal 1 screen lalu klik Ekstrak Ulang DNA.'}
                </pre>
              </div>
            </>
          )}

          {tab === 'tokens' && (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="flex-1 min-w-0">
                  <p className="kf-label">Preset Palet Cepat (Live Preview di Canvas)</p>
                  <div className="flex flex-wrap gap-2">
                    {PALETTE_PRESETS.map((p) => (
                      <button
                        key={p.name}
                        type="button"
                        onClick={() => updateTokens({ ...tokensDraft, ...p.tokens })}
                        className="kf-btn-outline !py-1.5 !px-3 !text-xs"
                      >
                        <span className="w-3 h-3 rounded-full" style={{ backgroundColor: p.tokens['--color-primary'] }} />
                        {p.name}
                      </button>
                    ))}
                  </div>
                </div>
                {onOpenTokensExport && (
                  <button
                    type="button"
                    onClick={() => {
                      handleClose();
                      onOpenTokensExport();
                    }}
                    className="kf-btn-primary !py-1.5 !px-3 !text-xs shrink-0"
                  >
                    Export Tokens (CSS / Tailwind / JSON)
                  </button>
                )}
              </div>

              <div>
                <label className="kf-label">Pasangan Font (Google Fonts — Live di Canvas)</label>
                <select
                  className="kf-select text-xs"
                  value={resolveFontPairing(tokensDraft).id}
                  onChange={(e) => {
                    const pair = FONT_PAIRINGS.find((fp) => fp.id === e.target.value) || FONT_PAIRINGS[0];
                    updateTokens({
                      ...tokensDraft,
                      '--font-pair': pair.id,
                      '--font-heading': pair.heading,
                      '--font-body': pair.body,
                    });
                  }}
                >
                  {FONT_PAIRINGS.map((fp) => (
                    <option key={fp.id} value={fp.id}>
                      {fp.label} — {fp.vibe}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {TOKEN_FIELDS.map((tf) => {
                  const val = tokensDraft[tf.key] || '';
                  return (
                    <div key={tf.key}>
                      <label className="kf-label">
                        {tf.label} <span className="font-mono normal-case text-fg-subtle">({tf.key})</span>
                      </label>
                      <div className="flex items-center gap-2">
                        {tf.type === 'color' && (
                          <input
                            type="color"
                            value={val.startsWith('#') ? val : tf.fallback}
                            onChange={(e) => updateTokens({ ...tokensDraft, [tf.key]: e.target.value })}
                            className="h-9.5 w-11 rounded-xl border border-line-strong bg-panel p-1 cursor-pointer shrink-0"
                          />
                        )}
                        <input
                          className="kf-input font-mono text-xs"
                          value={val}
                          placeholder={tf.fallback}
                          onChange={(e) => updateTokens({ ...tokensDraft, [tf.key]: e.target.value })}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-line space-y-2">
                <p className="kf-label">Terapkan Tema ke Semua Screen (AI)</p>
                <p className="text-xs text-fg-muted">
                  Token di atas hanya mengubah live preview. Untuk mengubah warna/font/layout HTML asli di SEMUA screen, jalankan re-theme AI.
                </p>
                <button
                  type="button"
                  className="kf-btn-primary !py-2 !text-xs w-full"
                  disabled={rethemeBusy || !tokensDraft || Object.keys(tokensDraft).length === 0}
                  onClick={async () => {
                    setRethemeBusy(true);
                    try {
                      // Save directly without triggering save.onSuccess -> onClose() so the progress poll stays visible.
                      await api.put(`/api/projects/${project.id}`, {
                        name: name.trim() || project.name,
                        description,
                        projectType,
                        platform,
                        targetStack,
                        prdMarkdown,
                        stylePreset,
                        sharedLayout,
                        designTokensJson: JSON.stringify(tokensDraft),
                        disabledSkillIdsJson: JSON.stringify(disabledIds),
                      });
                      qc.invalidateQueries({ queryKey: ['project', project.id] });
                      qc.invalidateQueries({ queryKey: ['projects'] });
                      await api.post(`/api/projects/${project.id}/retheme`, { tokens: tokensDraft });
                      toast.info('Re-theme dimulai — semua screen akan diperbarui bertahap');
                      // Poll until finished (capped + tolerates transient network errors + stops on unmount)
                      let pollErrs = 0;
                      for (let i = 0; i < 120 && mountedRef.current; i++) {
                        await new Promise((r) => setTimeout(r, 3000));
                        if (!mountedRef.current) break;
                        let st: { status: string; completed?: number; total?: number };
                        try {
                          st = await api.get<{ status: string; completed?: number; total?: number }>(
                            `/api/projects/${project.id}/retheme`,
                          );
                          pollErrs = 0;
                        } catch {
                          if (++pollErrs >= 5) {
                            toast.error('Koneksi terputus saat memantau progres re-theme');
                            break;
                          }
                          continue;
                        }
                        if (st.status !== 'running') {
                          if (st.status === 'completed') {
                            qc.invalidateQueries({ queryKey: ['screens', project.id] });
                            toast.success(`Re-theme selesai (${st.completed ?? 0}/${st.total ?? 0} screen)`);
                          } else if (st.status !== 'idle') {
                            toast.error(`Re-theme berakhir: ${st.status}`);
                          }
                          break;
                        }
                      }
                    } catch (e) {
                      toast.error(`Gagal memulai re-theme: ${(e as Error).message}`);
                    } finally {
                      if (mountedRef.current) setRethemeBusy(false);
                    }
                  }}
                >
                  {rethemeBusy ? 'Menerapkan tema…' : 'Terapkan ke Semua Screen (AI)'}
                </button>
              </div>
            </div>
          )}

          {tab === 'skills' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-fg-muted">
                  Nonaktifkan skill tertentu hanya untuk project ini tanpa mengubah pengaturan global di Settings.
                </p>
                {allSkills && (
                  <span
                    className="kf-badge bg-panel-subtle border border-line text-[11px] font-mono text-fg-muted shrink-0"
                    title="Total karakter seluruh skill aktif jika semuanya masuk prompt (~4 karakter/token)"
                  >
                    {projectActiveSkills.length}/{globalActiveSkills.length} aktif · maks ~
                    {estProjectSkillTokens.toLocaleString('id-ID')} token
                  </span>
                )}
              </div>
              {allSkills
                ?.filter((s) => s.isEnabled === 1)
                .map((s) => {
                  const enabledForProject = !disabledIds.includes(s.id);
                  return (
                    <div
                      key={s.id}
                      className="rounded-xl border border-line bg-panel px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-fg truncate">{s.name}</p>
                        <div className="flex flex-wrap gap-1 mt-1">
                          {s.category === 'anti-slop' && (
                            <span className="kf-badge bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25 text-[10px]">
                              Anti-Slop
                            </span>
                          )}
                          {s.category === 'craft' && (
                            <span className="kf-badge bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/25 text-[10px]">
                              Craft
                            </span>
                          )}
                          {s.category === 'specialist' && (
                            <span className="kf-badge bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/25 text-[10px]">
                              Specialist
                            </span>
                          )}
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
                            <span key={sc} className="kf-badge bg-panel-subtle border border-line text-[10px] text-fg-muted">
                              {sc}
                            </span>
                          ))}
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabledForProject}
                        onClick={() => toggleProjectSkill(s.id)}
                        className={`w-10 h-5.5 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                          enabledForProject ? 'bg-primary-600' : 'bg-line-strong'
                        }`}
                      >
                        <span
                          className={`block w-4.5 h-4.5 rounded-full bg-white shadow transition-transform ${
                            enabledForProject ? 'translate-x-4.5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}
              {!allSkills && (
                <div className="py-8 flex justify-center">
                  <Loader2 className="w-5 h-5 animate-spin text-primary-500" />
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-line bg-panel-subtle/40 flex items-center justify-end gap-2 shrink-0">
          <button type="button" className="kf-btn-ghost" onClick={handleClose}>
            Batal
          </button>
          <button type="button" className="kf-btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Simpan Perubahan
          </button>
        </div>
      </div>
    </div>
  );
}
