import {
  ChevronLeft, PanelLeft, PanelRight, Monitor, Tablet, Smartphone, Sun, Moon,
  Frame, FileText, Loader2, X, ZoomIn, ZoomOut, Code2, Undo2, Redo2,
  SplitSquareHorizontal, Workflow, Columns2, LayoutGrid, Play, Rocket,
} from 'lucide-react';
import { useApp, useCanvas } from '../../lib/store';
import type { ProjectFull, ScreenRow } from '../../lib/api';

export type WorkspaceViewMode = 'canvas' | 'compare' | 'flow';

interface Props {
  project: ProjectFull;
  screens: ScreenRow[];
  activeScreen?: ScreenRow;
  leftOpen: boolean;
  rightOpen: boolean;
  activeJob: string | null;
  viewMode: WorkspaceViewMode;
  canEdit: boolean;
  canUndo: boolean;
  canRedo: boolean;
  canCompare: boolean;
  canPresent: boolean;
  onChangeViewMode: (m: WorkspaceViewMode) => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenCompare: () => void;
  onOpenPresent: () => void;
  onBack: () => void;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  onOpenPrd: () => void;
  onOpenCode: () => void;
  onOpenApp: () => void;
  onCancelJob: () => void;
}

export default function WorkspaceHeader({
  project,
  screens,
  activeScreen,
  leftOpen,
  rightOpen,
  activeJob,
  viewMode,
  canEdit,
  canUndo,
  canRedo,
  canCompare,
  canPresent,
  onChangeViewMode,
  onUndo,
  onRedo,
  onOpenCompare,
  onOpenPresent,
  onBack,
  onToggleLeft,
  onToggleRight,
  onOpenPrd,
  onOpenCode,
  onOpenApp,
  onCancelJob,
}: Props) {
  const { theme, setTheme } = useApp();
  const canvas = useCanvas();

  const handleZoomPreset = (val: string) => {
    if (val === 'fit-width') {
      canvas.setFitMode('width');
      canvas.setAutoFit(true);
    } else if (val === 'fit-page') {
      canvas.setFitMode('page');
      canvas.setAutoFit(true);
    } else {
      const num = Number(val);
      if (!Number.isNaN(num)) {
        canvas.setAutoFit(false);
        canvas.setZoom(num);
      }
    }
  };

  return (
    <header className="h-14 kf-glass border-b px-2.5 sm:px-3.5 flex items-center justify-between gap-2 shrink-0 relative z-30">
      {/* Left: Back, Sidebar Toggle, Project + Screen Quick Switcher */}
      <div className="flex items-center gap-1.5 min-w-0">
        <button type="button" className="kf-btn-ghost !p-2" onClick={onBack} title="Kembali ke Dashboard">
          <ChevronLeft className="w-4 h-4" />
        </button>

        <button
          type="button"
          className={`kf-btn-ghost !p-2 ${leftOpen ? 'bg-panel-subtle text-fg' : ''}`}
          onClick={onToggleLeft}
          title="Toggle daftar screen & layer"
        >
          <PanelLeft className="w-4 h-4" />
        </button>

        <div className="min-w-0 hidden sm:flex items-center gap-2 pl-1">
          <span className="font-bold text-sm text-fg truncate max-w-36">{project.name}</span>
          {screens.length > 0 && (
            <>
              <span className="text-fg-subtle">/</span>
              <select
                aria-label="Pilih screen"
                value={activeScreen?.id || ''}
                onChange={(e) => canvas.setActiveScreen(e.target.value)}
                className="bg-panel-subtle border border-line rounded-lg px-2 py-1 text-xs font-semibold text-fg max-w-36 truncate focus:outline-none focus:ring-2 focus:ring-primary-500/30 cursor-pointer"
              >
                {screens.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
      </div>

      {/* Center: View Mode (Canvas / Compare / Flow) + Viewport + Zoom */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        <div className="kf-seg">
          {([
            ['canvas', LayoutGrid, 'Canvas Editor'],
            ['compare', Columns2, 'Side-by-Side Desktop & Mobile'],
            ['flow', Workflow, 'All-Screens Flow Map'],
          ] as const).map(([m, Icon, tip]) => (
            <button
              key={m}
              type="button"
              title={tip}
              onClick={() => onChangeViewMode(m)}
              className={`kf-seg-item !px-2 !py-1 ${viewMode === m ? 'kf-seg-item-active' : ''}`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="hidden xl:inline capitalize">{m}</span>
            </button>
          ))}
        </div>

        {viewMode === 'canvas' && (
          <>
            <div className="kf-seg">
              {([
                ['desktop', Monitor, 'Desktop (1440px) [1]'],
                ['tablet', Tablet, 'Tablet (768px) [2]'],
                ['mobile', Smartphone, 'Mobile (390px) [3]'],
              ] as const).map(([v, Icon, tip]) => (
                <button
                  key={v}
                  type="button"
                  title={tip}
                  onClick={() => canvas.setViewport(v)}
                  className={`kf-seg-item !px-2 !py-1 ${canvas.viewport === v ? 'kf-seg-item-active' : ''}`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              ))}
            </div>

            <div className="hidden lg:flex items-center bg-panel-subtle border border-line rounded-xl p-1 gap-0.5">
              <button
                type="button"
                title="Perkecil zoom"
                className="kf-seg-item !px-1.5 !py-1"
                onClick={() => {
                  canvas.setAutoFit(false);
                  canvas.setZoom(canvas.zoom - 0.1);
                }}
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>

              <select
                aria-label="Preset zoom"
                value={canvas.autoFit ? (canvas.fitMode === 'width' ? 'fit-width' : 'fit-page') : 'custom'}
                onChange={(e) => handleZoomPreset(e.target.value)}
                className="bg-transparent text-xs font-mono font-semibold text-fg px-1 py-0.5 focus:outline-none cursor-pointer tabular-nums"
              >
                <option value="custom" hidden>
                  {Math.round(canvas.zoom * 100)}%
                </option>
                <option value="fit-width">Fit Lebar ({Math.round(canvas.zoom * 100)}%)</option>
                <option value="fit-page">Fit Halaman</option>
                <option value="0.5">50%</option>
                <option value="0.75">75%</option>
                <option value="1">100%</option>
                <option value="1.25">125%</option>
              </select>

              <button
                type="button"
                title="Perbesar zoom"
                className="kf-seg-item !px-1.5 !py-1"
                onClick={() => {
                  canvas.setAutoFit(false);
                  canvas.setZoom(canvas.zoom + 0.1);
                }}
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        )}

        <div className="hidden md:flex items-center gap-1 bg-panel-subtle border border-line rounded-xl p-1">
          <button
            type="button"
            title={canvas.darkPreview ? 'Preview Desain: Dark' : 'Preview Desain: Light'}
            onClick={() => canvas.setDark(!canvas.darkPreview)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
              canvas.darkPreview ? 'bg-zinc-800 text-white shadow-sm' : 'text-fg-muted hover:text-fg'
            }`}
          >
            {canvas.darkPreview ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
          </button>

          {viewMode === 'canvas' && (
            <button
              type="button"
              title={canvas.deviceChrome ? 'Sembunyikan frame perangkat' : 'Tampilkan frame perangkat'}
              onClick={() => canvas.setDeviceChrome(!canvas.deviceChrome)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                canvas.deviceChrome ? 'bg-panel text-fg shadow-sm ring-1 ring-line' : 'text-fg-muted hover:text-fg'
              }`}
            >
              <Frame className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Right: Undo/Redo, Compare, Job status, Code, PRD, Theme, Inspector */}
      <div className="flex items-center gap-1 shrink-0">
        {!!activeJob && (
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary-700 dark:text-primary-400 bg-primary-50 border border-primary-200 rounded-xl px-2.5 py-1 mr-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span className="hidden xl:inline">AI bekerja</span>
            <button
              type="button"
              onClick={onCancelJob}
              title="Batalkan job AI"
              className="p-0.5 rounded hover:bg-primary-200/60 transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {canEdit && (
          <div className="hidden sm:flex items-center gap-0.5 mr-0.5">
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              title="Undo (Ctrl+Z)"
              className="kf-btn-ghost !p-1.5"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              title="Redo (Ctrl+Shift+Z)"
              className="kf-btn-ghost !p-1.5"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>
        )}

        {canCompare && (
          <button
            type="button"
            className="kf-btn-outline !px-2 !py-1.5 !text-xs hidden md:inline-flex"
            onClick={onOpenCompare}
            title="Bandingkan Before / After dengan snapshot terakhir"
          >
            <SplitSquareHorizontal className="w-3.5 h-3.5" />
          </button>
        )}

        {canPresent && (
          <button
            type="button"
            className="kf-btn-primary !px-2.5 !py-1.5 !text-xs"
            onClick={onOpenPresent}
            title="Putar Clickable Prototype Fullscreen (P)"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span className="hidden lg:inline">Present</span>
          </button>
        )}

        {canEdit && activeScreen && (
          <button
            type="button"
            className="kf-btn-outline !px-2.5 !py-1.5 !text-xs"
            onClick={onOpenCode}
            title="Edit HTML langsung (0 token)"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Kode</span>
          </button>
        )}

        {canEdit && (
          <button
            type="button"
            className="kf-btn-outline !px-2.5 !py-1.5 !text-xs"
            onClick={onOpenApp}
            title="Build Aplikasi Full-Stack (frontend + backend + database + deploy)"
          >
            <Rocket className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Build App</span>
          </button>
        )}

        {canEdit && (
          <button
            type="button"
            className="kf-btn-outline !px-2.5 !py-1.5 !text-xs"
            onClick={onOpenPrd}
            title="PRD, Design Tokens & Skills"
          >
            <FileText className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">PRD</span>
          </button>
        )}

        <button
          type="button"
          className="kf-btn-ghost !p-2"
          onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
          title={theme === 'light' ? 'Tema Studio: Terang' : 'Tema Studio: Gelap'}
        >
          {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
        </button>

        <button
          type="button"
          className={`kf-btn-ghost !p-2 ${rightOpen ? 'bg-panel-subtle text-fg' : ''}`}
          onClick={onToggleRight}
          title="Toggle panel inspector"
        >
          <PanelRight className="w-4 h-4" />
        </button>
      </div>

      {!!activeJob && (
        <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary-100 overflow-hidden">
          <div className="kf-indeterminate h-full w-1/3 bg-primary-500" />
        </div>
      )}
    </header>
  );
}
