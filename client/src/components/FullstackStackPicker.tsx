import { Check, Database, FolderTree, Layers, Server, ShieldCheck } from 'lucide-react';
import {
  APP_PRESETS,
  FULLSTACK_ARCHITECTURE_OPTIONS,
  FULLSTACK_AUTH_OPTIONS,
  FULLSTACK_BACKEND_OPTIONS,
  FULLSTACK_DB_OPTIONS,
  FULLSTACK_FEATURE_OPTIONS,
  FULLSTACK_FRONTEND_OPTIONS,
  FULLSTACK_ORM_OPTIONS,
  POLYGLOT_QUICK_SHORTCUTS,
  presetToFullstackConfig,
  resolveBestPresetId,
  resolveStackProfile,
} from '../../../shared/appPresets';
import type { AppArchitecture, FullstackStackConfig } from '../../../shared/types';

const CUSTOM_VAL = '__custom__';

interface GroupedOption {
  group: string;
  label: string;
}

interface SelectOrCustomProps {
  label: string;
  icon?: React.ReactNode;
  value: string;
  options: readonly GroupedOption[];
  placeholder: string;
  disabled?: boolean;
  onChange: (next: string) => void;
}

function SelectOrCustom({ label, icon, value, options, placeholder, disabled, onChange }: SelectOrCustomProps) {
  const isKnown = options.some((o) => o.label === value);
  const selectVal = isKnown ? value : CUSTOM_VAL;

  const groups: { name: string; items: string[] }[] = [];
  for (const opt of options) {
    let g = groups.find((x) => x.name === opt.group);
    if (!g) {
      g = { name: opt.group, items: [] };
      groups.push(g);
    }
    g.items.push(opt.label);
  }

  return (
    <div className="space-y-1.5">
      <label className="kf-label flex items-center gap-1">
        {icon}
        {label}
      </label>
      <select
        className="kf-select text-xs"
        disabled={disabled}
        value={selectVal}
        onChange={(e) => {
          const picked = e.target.value;
          if (picked === CUSTOM_VAL) {
            if (isKnown) onChange('');
          } else {
            onChange(picked);
          }
        }}
      >
        {groups.map((g) => (
          <optgroup key={g.name} label={g.name}>
            {g.items.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </optgroup>
        ))}
        <option value={CUSTOM_VAL}>+ Kustom (ketik sendiri)…</option>
      </select>
      {selectVal === CUSTOM_VAL && (
        <input
          className="kf-input !py-1.5 text-xs"
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
        />
      )}
    </div>
  );
}

interface Props {
  value: FullstackStackConfig;
  disabled?: boolean;
  onChange: (next: FullstackStackConfig) => void;
}

export default function FullstackStackPicker({ value, disabled, onChange }: Props) {
  const profile = resolveStackProfile(value);

  const update = (patch: Partial<FullstackStackConfig>) => {
    const merged: FullstackStackConfig = {
      ...value,
      mode: 'custom',
      ...patch,
    };
    merged.presetId = resolveBestPresetId(merged);
    onChange(merged);
  };

  const applyShortcutConfig = (cfg: FullstackStackConfig) => {
    onChange({
      ...cfg,
      features: cfg.features.length ? cfg.features : value.features,
    });
  };

  const toggleFeature = (feat: string) => {
    const next = value.features.includes(feat)
      ? value.features.filter((f) => f !== feat)
      : [...value.features, feat];
    update({ features: next });
  };

  const feOptions = FULLSTACK_FRONTEND_OPTIONS.map((o) => ({ group: o.group, label: o.label }));
  const beOptions = FULLSTACK_BACKEND_OPTIONS.map((o) => ({ group: o.group, label: o.label }));
  const dbOptions = FULLSTACK_DB_OPTIONS.map((o) => ({ group: o.group, label: o.database }));
  const ormOptions = FULLSTACK_ORM_OPTIONS.map((o) => ({ group: o.group, label: o.label }));
  const authOptions = FULLSTACK_AUTH_OPTIONS.map((o) => ({ group: 'Strategi Autentikasi', label: o.label }));

  const shortcuts: { id: string; label: string; config: FullstackStackConfig }[] = [
    ...APP_PRESETS.filter((p) => p.id !== 'next-hono-pg' && p.id !== 'react-hono-sqlite').map((p) => ({
      id: p.id,
      label: p.name,
      config: presetToFullstackConfig(p.id),
    })),
    ...POLYGLOT_QUICK_SHORTCUTS,
  ];

  const selectedArch: AppArchitecture = value.architecture || profile.architecture;

  return (
    <div className="rounded-xl border border-primary-500/25 bg-panel-subtle/45 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Server className="w-4 h-4 text-primary-500" />
          <span className="text-xs font-bold text-fg">Konfigurasi Stack Full-Stack (Bebas Pilih Per Layer)</span>
        </div>
        <span className="kf-badge bg-primary-50 text-primary-700 dark:text-primary-400 border border-primary-200/70 text-[10px] uppercase">
          {profile.ecosystem}
        </span>
      </div>

      {/* Optional 1-click starter shortcuts across Node, PHP, Go, Rust, Python */}
      <div className="space-y-1.5">
        <span className="text-[11px] font-semibold text-fg-muted block">
          Template Kombinasi Cepat (Opsional — bebas ubah tiap layer di bawah)
        </span>
        <div className="flex flex-wrap gap-1.5">
          {shortcuts.map((sc) => {
            const active =
              value.frontend === sc.config.frontend &&
              value.backend === sc.config.backend &&
              value.database === sc.config.database;
            return (
              <button
                key={sc.id}
                type="button"
                disabled={disabled}
                onClick={() => applyShortcutConfig(sc.config)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer disabled:opacity-60 ${
                  active
                    ? 'bg-primary-600 text-white border-primary-600'
                    : 'bg-panel border-line text-fg-muted hover:text-fg hover:border-primary-400'
                }`}
              >
                {sc.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Architecture */}
      <div className="space-y-1.5">
        <label className="kf-label flex items-center gap-1">
          <Layers className="w-3 h-3 text-primary-500" /> Pola Arsitektur
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {FULLSTACK_ARCHITECTURE_OPTIONS.map((arch) => {
            const active = selectedArch === arch.id;
            return (
              <button
                key={arch.id}
                type="button"
                disabled={disabled}
                onClick={() => update({ architecture: arch.id })}
                className={`rounded-xl border p-2.5 text-left transition cursor-pointer disabled:opacity-60 ${
                  active
                    ? 'border-primary-500 bg-primary-50/80 dark:bg-primary-500/10 ring-1 ring-primary-500/30'
                    : 'border-line bg-panel hover:border-line-strong'
                }`}
              >
                <div className="text-[11px] font-bold text-fg">{arch.label}</div>
                <div className="text-[10px] text-fg-muted mt-0.5 leading-snug">{arch.desc}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Per-layer pickers */}
      <div className="grid sm:grid-cols-2 gap-3">
        <SelectOrCustom
          label="Frontend / View Layer"
          value={value.frontend}
          options={feOptions}
          disabled={disabled}
          placeholder="Contoh: Angular, HTMX + Alpine, Inertia React…"
          onChange={(frontend) => update({ frontend })}
        />

        <SelectOrCustom
          label="Backend / API Framework"
          value={value.backend}
          options={beOptions}
          disabled={disabled}
          placeholder="Contoh: Golang Fiber, Rust Axum, Laravel 11, CI3…"
          onChange={(backend) => {
            const lower = backend.toLowerCase();
            const patch: Partial<FullstackStackConfig> = { backend };
            if (lower.includes('laravel') || lower.includes('codeigniter') || lower.includes('django')) {
              patch.architecture = 'monolith-mvc';
            } else if (lower.includes('supabase')) {
              patch.architecture = 'baas';
              patch.database = 'PostgreSQL (Supabase + RLS)';
              patch.authStrategy = 'supabase';
              patch.authLabel = 'Supabase Auth (email + password + RLS)';
            }
            update(patch);
          }}
        />

        <SelectOrCustom
          label="Database Engine"
          icon={<Database className="w-3 h-3 text-primary-500" />}
          value={value.database}
          options={dbOptions}
          disabled={disabled}
          placeholder="Contoh: MariaDB 11, MongoDB 7, SQLite, CockroachDB…"
          onChange={(database) => update({ database })}
        />

        <SelectOrCustom
          label="ORM / Query Layer"
          value={value.orm}
          options={ormOptions}
          disabled={disabled}
          placeholder="Contoh: Eloquent, GORM, SQLx, Mongoose, Query Builder…"
          onChange={(orm) => update({ orm })}
        />

        <SelectOrCustom
          label="Strategi Autentikasi"
          icon={<ShieldCheck className="w-3 h-3 text-primary-500" />}
          value={value.authLabel}
          options={authOptions}
          disabled={disabled}
          placeholder="Contoh: Laravel Sanctum, JWT + Redis, CI3 Session…"
          onChange={(authLabel) => {
            const matched = FULLSTACK_AUTH_OPTIONS.find((a) => a.label === authLabel);
            const lower = authLabel.toLowerCase();
            const authStrategy: FullstackStackConfig['authStrategy'] = matched
              ? matched.strategy
              : lower.includes('supabase')
                ? 'supabase'
                : lower.includes('jwt')
                  ? 'jwt'
                  : lower.includes('session') || lower.includes('cookie')
                    ? 'session'
                    : 'custom';
            update({ authLabel, authStrategy });
          }}
        />

        <div className="space-y-1.5">
          <label className="kf-label">Fitur & Standar Kode</label>
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {FULLSTACK_FEATURE_OPTIONS.map((feat) => {
              const active = value.features.includes(feat);
              return (
                <button
                  key={feat}
                  type="button"
                  disabled={disabled}
                  onClick={() => toggleFeature(feat)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-semibold border transition cursor-pointer inline-flex items-center gap-1 disabled:opacity-60 ${
                    active
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35'
                      : 'bg-panel border-line text-fg-subtle hover:text-fg'
                  }`}
                >
                  {active && <Check className="w-2.5 h-2.5" />}
                  {feat}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Live resolved repo layout preview */}
      <div className="rounded-xl border border-line bg-panel/70 px-3 py-2 text-[11px] text-fg-muted space-y-1">
        <div className="flex items-center gap-1.5 font-semibold text-fg">
          <FolderTree className="w-3.5 h-3.5 text-primary-500 shrink-0" />
          <span>Struktur Folder Target ({profile.ecosystem})</span>
        </div>
        <div className="font-mono text-[10px] text-fg-subtle leading-relaxed">
          DB: {profile.ownership.db.join(', ')} · API: {profile.ownership.api.join(', ')} · Client:{' '}
          {profile.ownership.client.join(', ')}
        </div>
      </div>
    </div>
  );
}
