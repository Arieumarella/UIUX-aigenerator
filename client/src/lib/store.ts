import { create } from 'zustand';
import type { LintIssue } from '../../../shared/types';

export type CanvasMode = 'preview' | 'annotate' | 'direct-edit';

interface AppState {
  theme: 'light' | 'dark';
  sidebarCollapsed: boolean;
  setTheme: (theme: 'light' | 'dark') => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
}

interface CanvasState {
  projectId: string | null;
  activeScreenId: string | null;
  mode: CanvasMode;
  zoom: number;
  pan: { x: number; y: number };
  viewport: 'desktop' | 'tablet' | 'mobile';
  darkPreview: boolean;
  autoFit: boolean;
  highlightUid: string | null;
  selectedUid: string | null;
  lintIssues: LintIssue[];
  activeJobId: string | null;
  nativeScroll: boolean;
  setActiveScreen: (id: string | null) => void;
  setMode: (m: CanvasMode) => void;
  setZoom: (z: number) => void;
  setPan: (p: { x: number; y: number }) => void;
  setViewport: (v: CanvasState['viewport']) => void;
  setDark: (d: boolean) => void;
  setAutoFit: (v: boolean) => void;
  setHighlight: (uid: string | null) => void;
  select: (uid: string | null) => void;
  setLintIssues: (i: LintIssue[]) => void;
  setActiveJob: (id: string | null) => void;
  setNativeScroll: (native: boolean) => void;
}

const themeFromStorage = (): 'light' | 'dark' => {
  try {
    const stored = localStorage.getItem('kf-theme');
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {}
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
};

export const useApp = create<AppState>((set) => ({
  theme: themeFromStorage(),
  sidebarCollapsed: false,
  setTheme: (theme) => {
    set({ theme });
    try { localStorage.setItem('kf-theme', theme); } catch {}
    document.documentElement.classList.toggle('dark', theme === 'dark');
  },
  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
}));

export const useCanvas = create<CanvasState>((set) => ({
  projectId: null,
  activeScreenId: null,
  mode: 'preview',
  zoom: 0.75,
  pan: { x: 0, y: 0 },
  viewport: 'desktop',
  darkPreview: false,
  autoFit: true,
  highlightUid: null,
  selectedUid: null,
  lintIssues: [],
  activeJobId: null,
  nativeScroll: true,
  setActiveScreen: (id) => set({ activeScreenId: id, selectedUid: null }),
  setMode: (mode) => set({ mode, selectedUid: null }),
  setZoom: (zoom) => set({ zoom: Math.min(2, Math.max(0.25, zoom)) }),
  setPan: (pan) => set({ pan }),
  setViewport: (viewport) => set({ viewport }),
  setDark: (darkPreview) => set({ darkPreview }),
  setAutoFit: (autoFit) => set({ autoFit }),
  setHighlight: (highlightUid) => set({ highlightUid }),
  select: (selectedUid) => set({ selectedUid }),
  setLintIssues: (lintIssues) => set({ lintIssues }),
  setActiveJob: (activeJobId) => set({ activeJobId }),
  setNativeScroll: (nativeScroll) => set({ nativeScroll }),
}));

export const VIEWPORT_WIDTH = { desktop: 1440, tablet: 768, mobile: 390 } as const;
