import { create } from 'zustand';
import type { LintIssue, UserRole } from '../../../shared/types';

export type CanvasMode = 'preview' | 'annotate' | 'direct-edit' | 'inspect' | 'pan';

interface AppState {
  theme: 'light' | 'dark';
  sidebarCollapsed: boolean;
  fastMode: boolean;
  user: { username: string; role: UserRole } | null;
  setTheme: (theme: 'light' | 'dark') => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setFastMode: (fast: boolean) => void;
  setUser: (user: { username: string; role: UserRole } | null) => void;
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
  fitMode: 'width' | 'page';
  deviceChrome: boolean;
  activeStateName: string | null;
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
  setFitMode: (m: 'width' | 'page') => void;
  setDeviceChrome: (v: boolean) => void;
  setActiveStateName: (s: string | null) => void;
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
  } catch {
    // ignore storage errors
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
};

const fastModeFromStorage = (): boolean => {
  try {
    return localStorage.getItem('kf-fast-mode') === '1';
  } catch {
    return false;
  }
};

export const useApp = create<AppState>((set) => ({
  theme: themeFromStorage(),
  sidebarCollapsed: false,
  fastMode: fastModeFromStorage(),
  user: null,
  setTheme: (theme) => {
    set({ theme });
    try {
      localStorage.setItem('kf-theme', theme);
    } catch {
      // ignore storage errors
    }
    document.documentElement.classList.toggle('dark', theme === 'dark');
  },
  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
  setFastMode: (fastMode) => {
    set({ fastMode });
    try {
      localStorage.setItem('kf-fast-mode', fastMode ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  },
  setUser: (user) => set({ user }),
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
  fitMode: 'width',
  deviceChrome: true,
  activeStateName: null,
  highlightUid: null,
  selectedUid: null,
  lintIssues: [],
  activeJobId: null,
  nativeScroll: true,
  setActiveScreen: (id) => set({ activeScreenId: id, selectedUid: null, activeStateName: null }),
  setMode: (mode) => set({ mode, selectedUid: null }),
  setZoom: (zoom) => set({ zoom: Math.min(2.5, Math.max(0.2, zoom)) }),
  setPan: (pan) => set({ pan }),
  setViewport: (viewport) => set({ viewport }),
  setDark: (darkPreview) => set({ darkPreview }),
  setAutoFit: (autoFit) => set({ autoFit }),
  setFitMode: (fitMode) => set({ fitMode, autoFit: true }),
  setDeviceChrome: (deviceChrome) => set({ deviceChrome }),
  setActiveStateName: (activeStateName) => set({ activeStateName }),
  setHighlight: (highlightUid) => set({ highlightUid }),
  select: (selectedUid) => set({ selectedUid }),
  setLintIssues: (lintIssues) => set({ lintIssues }),
  setActiveJob: (activeJobId) => set({ activeJobId }),
  setNativeScroll: (nativeScroll) => set({ nativeScroll }),
}));

export const VIEWPORT_WIDTH = { desktop: 1440, tablet: 768, mobile: 390 } as const;
