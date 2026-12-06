import { useEffect, useState } from 'react';

export type Toast = { id: number; msg: string; kind: 'ok' | 'err' };
let toasts: Toast[] = [];
const subs = new Set<(t: Toast[]) => void>();
let seq = 1;

export function toast(msg: string, kind: 'ok' | 'err' = 'ok') {
  const t = { id: seq++, msg, kind };
  toasts = [...toasts, t];
  subs.forEach((s) => s(toasts));
  setTimeout(() => { toasts = toasts.filter((x) => x.id !== t.id); subs.forEach((s) => s(toasts)); }, 4200);
}

export function Toasts() {
  const [list, setList] = useState(toasts);
  useEffect(() => { subs.add(setList); return () => { subs.delete(setList); }; }, []);
  if (!list.length) return null;
  return (
    <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[100] space-y-2 w-[min(92vw,26rem)]">
      {list.map((t) => (
        <div key={t.id} role="status" className={`kf-fade-in flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-sm shadow-lg border ${t.kind === 'err' ? 'bg-red-50 border-red-200 text-red-700' : 'bg-ink-900 border-ink-800 text-white'}`}>
          {t.msg}
        </div>
      ))}
    </div>
  );
}
