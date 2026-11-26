'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/client';
import { Icon } from './Icons';

export function PinLogin() {
  const router = useRouter();
  const [staff, setStaff] = useState<{ id: string; name: string }[] | null>(null);
  const [who, setWho] = useState<{ id: string; name: string } | null>(null);
  const [pin, setPin] = useState(''); const [msg, setMsg] = useState<string | null>(null); const [shake, setShake] = useState(false); const [busy, setBusy] = useState(false);
  const title = useRef<HTMLParagraphElement>(null);

  useEffect(() => { api<{ staff: { id: string; name: string }[] }>('/api/auth/staff').then(r => setStaff(r.ok ? (r.data.staff as never) : [])); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (!who) return; if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') setPin(p => p.slice(0, -1)); else if (e.key === 'Enter') setPin(p => { if (p.length >= 4) submit(p); return p; }); };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { title.current?.focus(); }, [who]);

  function press(d: string) { if (busy) return; setMsg(null); setPin(p => (p.length < 8 ? p + d : p)); }
  async function submit(p: string) {
    if (!who) return; setBusy(true);
    const r = await api('/api/auth/login', { method: 'POST', body: { staffId: who.id, pin: p } });
    if (r.ok) { router.replace('/panel'); router.refresh(); return; }
    setBusy(false); setPin(''); setShake(true); setTimeout(() => setShake(false), 400);
    setMsg(r.status === 423 ? 'Demasiados intentos. Espera unos minutos.' : r.status === 429 ? 'Demasiados intentos seguidos. Espera un momento.' : 'PIN incorrecto.');
  }

  return (
    <main className="login">
      <div className="login-card">
        <div style={{ textAlign: 'center' }} className="stack">
          <p className="brand">Punta Cala</p>
          <p ref={title} tabIndex={-1} className="muted">{who ? `Hola, ${who.name}. Introduce tu PIN` : '¿Quién eres?'}</p>
        </div>
        {!who && (staff === null ? <div className="skeleton" style={{ height: 56 }} aria-busy="true" /> : (
          <div className="pin-names" role="group" aria-label="Personal">
            {staff.map(s => <button key={s.id} type="button" className="btn btn-secondary btn-lg" onClick={() => setWho(s)}>{s.name}</button>)}
            {staff.length === 0 && <p className="muted">No hay personal configurado.</p>}
          </div>
        ))}
        {who && (
          <>
            <div className={`pin-dots${shake ? ' shake' : ''}`} role="img" aria-label={`${pin.length} cifras`}>{Array.from({ length: Math.max(4, pin.length) }, (_, i) => <span key={i} className={i < pin.length ? 'on' : ''} />)}</div>
            {msg && <p className="error-text" role="alert" style={{ justifyContent: 'center' }}><Icon name="alert" />{msg}</p>}
            <div className="pin" role="group" aria-label="Teclado numérico">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(d => <button key={d} type="button" onClick={() => press(d)}>{d}</button>)}
              <button type="button" aria-label="Cambiar de persona" onClick={() => { setWho(null); setPin(''); setMsg(null); }}><Icon name="users" large /></button>
              <button type="button" onClick={() => press('0')}>0</button>
              <button type="button" aria-label="Borrar" onClick={() => setPin(p => p.slice(0, -1))}><Icon name="left" large /></button>
            </div>
            <button type="button" className={`btn btn-primary btn-lg btn-block${busy ? ' is-loading' : ''}`} aria-disabled={pin.length < 4 || busy} onClick={() => pin.length >= 4 && !busy && submit(pin)}>Entrar</button>
          </>
        )}
      </div>
    </main>
  );
}
