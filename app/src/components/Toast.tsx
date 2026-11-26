'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './Icons';

export type ToastMsg = { text: string; tone?: 'ok' | 'error'; action?: { label: string; run: () => void } };

export function useToast(): [React.ReactNode, (m: ToastMsg) => void] {
  const [m, setM] = useState<ToastMsg | null>(null); const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((msg: ToastMsg) => { setM(msg); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => setM(null), 6000); }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const node = (
    <div className="toast-host" aria-live="polite">
      {m && (
        <div className="toast" role={m.tone === 'error' ? 'alert' : 'status'}>
          <Icon name={m.tone === 'error' ? 'alert' : 'check'} /><span>{m.text}</span>
          {m.action && <button type="button" onClick={() => { m.action!.run(); setM(null); }}>{m.action.label}</button>}
        </div>
      )}
    </div>
  );
  return [node, show];
}
