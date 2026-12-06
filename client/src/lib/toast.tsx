import { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export type ToastKind = 'ok' | 'err' | 'info';
export type Toast = { id: number; msg: string; kind: ToastKind };

let toasts: Toast[] = [];
const subs = new Set<(t: Toast[]) => void>();
let seq = 1;

function emit() {
  subs.forEach((s) => s(toasts));
}

function dismiss(id: number) {
  toasts = toasts.filter((x) => x.id !== id);
  emit();
}

function push(msg: string, kind: ToastKind = 'ok') {
  const t: Toast = { id: seq++, msg, kind };
  toasts = [...toasts, t];
  emit();
  setTimeout(() => dismiss(t.id), kind === 'err' ? 5200 : 3800);
}

export const toast = Object.assign(
  (msg: string, kind: ToastKind = 'ok') => push(msg, kind),
  {
    success: (msg: string) => push(msg, 'ok'),
    error: (msg: string) => push(msg, 'err'),
    info: (msg: string) => push(msg, 'info'),
  },
);

export function Toasts() {
  const [list, setList] = useState(toasts);
  useEffect(() => {
    subs.add(setList);
    return () => {
      subs.delete(setList);
    };
  }, []);

  if (!list.length) return null;

  return (
    <div className="fixed bottom-5 right-5 max-sm:left-4 max-sm:right-4 z-[100] flex flex-col gap-2 sm:w-96 pointer-events-none">
      {list.map((t) => {
        const isErr = t.kind === 'err';
        const isInfo = t.kind === 'info';
        return (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto kf-fade-in flex items-start gap-2.5 rounded-xl px-3.5 py-2.5 text-sm shadow-lg border backdrop-blur-md ${
              isErr
                ? 'bg-red-50/95 dark:bg-red-950/90 border-red-200 dark:border-red-800/70 text-red-800 dark:text-red-200'
                : isInfo
                  ? 'bg-panel/95 border-line-strong text-fg'
                  : 'bg-panel/95 border-emerald-200 dark:border-emerald-800/60 text-fg'
            }`}
          >
            {isErr ? (
              <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
            ) : isInfo ? (
              <Info className="w-4 h-4 text-primary-500 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            )}
            <span className="flex-1 leading-snug">{t.msg}</span>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Tutup notifikasi"
              className="p-0.5 rounded-md opacity-60 hover:opacity-100 hover:bg-panel-hover transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
