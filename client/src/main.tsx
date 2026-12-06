import { StrictMode, Suspense, lazy, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import './styles.css';
import ErrorBoundary from './components/ErrorBoundary';
import AuthPage from './pages/AuthPage';
import { Toasts } from './lib/toast';
import { useApp } from './lib/store';
import { api, type AuthStatus } from './lib/api';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Workspace = lazy(() => import('./pages/Workspace'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const SharePage = lazy(() => import('./pages/SharePage'));

const qc = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 15_000 } },
});

function PageLoader() {
  return (
    <div className="min-h-full flex flex-col items-center justify-center gap-3 bg-canvas text-fg-muted">
      <Loader2 className="w-6 h-6 animate-spin text-primary-600" />
      <span className="text-xs font-medium">Memuat studio…</span>
    </div>
  );
}

function App() {
  const theme = useApp((s) => s.theme);
  const setUser = useApp((s) => s.setUser);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    api
      .get<AuthStatus>('/api/auth/status')
      .then((s) => setUser(s.user))
      .catch(() => {});
  }, [setUser]);

  return (
    <ErrorBoundary>
      <QueryClientProvider client={qc}>
        <BrowserRouter>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/" element={<AuthPage />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/project/:projectId" element={<Workspace />} />
              <Route path="/share/:token" element={<SharePage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </QueryClientProvider>
      <Toasts />
    </ErrorBoundary>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
