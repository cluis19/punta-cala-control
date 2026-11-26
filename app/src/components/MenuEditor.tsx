'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { Icon } from './Icons';
import { useToast } from './Toast';
import es from '../messages/es.json';
import { ALLERGENS_LIST, DIETARY_LIST, euro, type L10nT } from '@/lib/menu-shared';
import type { MenuCategory, MenuItem } from '@/lib/features';

const D = es as Record<string, string>;
const LANGS: [string, string][] = [['en', 'Inglés'], ['fr', 'Francés'], ['de', 'Alemán']];
type Draft = { id?: string; categoryId: string; name: L10nT; description: L10nT; price: string; allergens: string[]; dietary: string[]; is_available: boolean };
const blank = (categoryId: string): Draft => ({ categoryId, name: {}, description: {}, price: '', allergens: [], dietary: [], is_available: true });

export function MenuEditor({ canEdit, canToggle }: { canEdit: boolean; canToggle: boolean }) {
  const [cats, setCats] = useState<MenuCategory[] | null>(null); const [slug, setSlug] = useState(''); const [err, setErr] = useState(false); const [toast, show] = useToast();
  const [draft, setDraft] = useState<Draft | null>(null); const [catForm, setCatForm] = useState<{ id?: string; name: L10nT } | null>(null); const [qrLang, setQrLang] = useState('es'); const [formErr, setFormErr] = useState<string | null>(null);
  const load = useCallback(async () => { const r = await api<{ categories: MenuCategory[]; slug: string }>('/api/staff/menu'); if (!r.ok) { setErr(true); return; } setErr(false); setCats(r.data.categories as MenuCategory[]); setSlug(r.data.slug as string); }, []);
  useEffect(() => { load(); }, [load]);

  const fail = (code?: string) => show({ text: code === 'forbidden' ? 'Tu usuario no puede cambiar la carta.' : code === 'price' ? 'El precio no es válido.' : code === 'name' ? 'Escribe el nombre en español.' : 'No se ha podido guardar.', tone: 'error' });
  async function saveCat(e: React.FormEvent) {
    e.preventDefault(); if (!catForm) return;
    const r = catForm.id ? await api(`/api/staff/menu/categories/${catForm.id}`, { method: 'PATCH', body: { name: catForm.name } }) : await api('/api/staff/menu/categories', { method: 'POST', body: { name: catForm.name } });
    if (r.ok) { setCatForm(null); show({ text: 'Categoría guardada' }); load(); } else fail(r.data.error);
  }
  async function saveItem(e: React.FormEvent) {
    e.preventDefault(); if (!draft) return; setFormErr(null);
    const body = { categoryId: draft.categoryId, name: draft.name, description: draft.description, price: draft.price, allergens: draft.allergens, dietary: draft.dietary, is_available: draft.is_available };
    const r = draft.id ? await api(`/api/staff/menu/items/${draft.id}`, { method: 'PATCH', body }) : await api('/api/staff/menu/items', { method: 'POST', body });
    if (r.ok) { setDraft(null); show({ text: 'Plato guardado' }); load(); } else { setFormErr(r.data.error === 'price' ? 'El precio no es válido (por ejemplo 12,50).' : r.data.error === 'name' ? 'Escribe el nombre en español.' : 'No se ha podido guardar.'); }
  }
  async function move(kind: 'categories' | 'items', id: string, dir: 'up' | 'down') { const r = await api(`/api/staff/menu/${kind}/${id}`, { method: 'PATCH', body: { move: dir } }); if (r.ok) load(); }
  async function toggle(it: MenuItem) { const r = await api(`/api/staff/menu/items/${it.id}`, { method: 'PATCH', body: { is_available: !it.is_available } }); if (r.ok) { show({ text: it.is_available ? 'Marcado como agotado' : 'Vuelve a estar disponible' }); load(); } else fail(r.data.error); }
  async function remove(kind: 'categories' | 'items', id: string, what: string) { if (!window.confirm(`¿Eliminar ${what}? No se puede deshacer.`)) return; const r = await api(`/api/staff/menu/${kind}/${id}`, { method: 'DELETE' }); if (r.ok) { show({ text: 'Eliminado' }); load(); } else fail(r.data.error); }
  const edit = (it: MenuItem) => setDraft({ id: it.id, categoryId: it.category_id, name: it.name, description: it.description, price: String((it.price_cents / 100).toFixed(2)).replace('.', ','), allergens: it.allergens, dietary: it.dietary, is_available: it.is_available });
  const toggleIn = (list: string[], v: string) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v]);

  return (
    <>
      <div className="page-title"><h1>Carta digital</h1>{slug && <a className="btn btn-secondary link-btn" href={`/r/${slug}/carta`} target="_blank" rel="noopener">Ver como la ven los clientes</a>}</div>
      <p className="muted">Lo que escribas aquí se ve en la web de reservas y en el código QR de las mesas, en español y, si lo rellenas, en inglés, francés y alemán. Los alérgenos son obligatorios por ley: revísalos plato a plato.</p>
      {err && <div className="banner banner-danger" role="alert"><Icon name="alert" large /><div>No se ha podido cargar la carta.</div><button className="btn btn-secondary" onClick={load}>Reintentar</button></div>}
      {!cats && !err && <div className="skeleton" style={{ height: 96 }} aria-busy="true" />}

      {cats && (
        <section className="card stack" aria-label="Código QR de la carta">
          <h2 className="h-sec">Código QR</h2>
          <div className="row-wrap" style={{ alignItems: 'flex-start' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="qr" src={`/api/staff/menu/qr?lang=${qrLang}`} alt={`Código QR que abre la carta en ${qrLang === 'es' ? 'español' : qrLang === 'en' ? 'inglés' : qrLang === 'fr' ? 'francés' : 'alemán'}`} width={220} height={220} />
            <div className="stack no-print">
              <div className="field"><label htmlFor="qr-l">Idioma al abrir</label><select id="qr-l" className="select" value={qrLang} onChange={e => setQrLang(e.target.value)}><option value="es">Español</option><option value="en">Inglés</option><option value="fr">Francés</option><option value="de">Alemán</option></select></div>
              <p className="hint">Sin elegir idioma fijo, la carta se abre en el idioma del móvil del cliente: usa el QR en español para las mesas.</p>
              <div className="row-wrap"><a className="btn btn-secondary link-btn" href={`/api/staff/menu/qr?lang=${qrLang}`} download={`carta-qr-${qrLang}.svg`}>Descargar (SVG)</a><button type="button" className="btn btn-secondary" onClick={() => window.print()}>Imprimir</button></div>
            </div>
          </div>
        </section>)}

      {cats && canEdit && !catForm && <div><button type="button" className="btn btn-primary" onClick={() => setCatForm({ name: {} })}><Icon name="plus" />Añadir categoría</button></div>}
      {catForm && (
        <form className="card stack" onSubmit={saveCat} aria-label="Categoría">
          <NameFields label="Nombre de la categoría" value={catForm.name} onChange={n => setCatForm({ ...catForm, name: n })} idp="cat" />
          <div className="row-wrap"><button className="btn btn-primary" type="submit">Guardar</button><button className="btn btn-ghost" type="button" onClick={() => setCatForm(null)}>Cancelar</button></div>
        </form>)}

      {cats && cats.length === 0 && !catForm && <div className="empty"><Icon name="book" large /><h3>La carta está vacía</h3><p className="muted">{canEdit ? 'Empieza por una categoría (por ejemplo «Entrantes») y añade platos.' : 'Pide a un encargado que cargue la carta.'}</p></div>}

      <div className="stack">
        {cats?.map((c, ci) => (
          <section key={c.id} className="card stack" aria-labelledby={`c-${c.id}`}>
            <div className="row spread"><h2 id={`c-${c.id}`} className="h-sec">{c.name.es}</h2>
              {canEdit && <div className="row-wrap">
                <button type="button" className="btn btn-ghost btn-sm" aria-label={`Subir la categoría ${c.name.es}`} disabled={ci === 0} onClick={() => move('categories', c.id, 'up')}>↑</button>
                <button type="button" className="btn btn-ghost btn-sm" aria-label={`Bajar la categoría ${c.name.es}`} disabled={ci === cats.length - 1} onClick={() => move('categories', c.id, 'down')}>↓</button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCatForm({ id: c.id, name: c.name })}>Renombrar</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove('categories', c.id, `la categoría «${c.name.es}» y sus ${c.items.length} platos`)}>Eliminar</button></div>}
            </div>
            {c.items.length === 0 && <p className="muted">Sin platos todavía.</p>}
            {c.items.map((it, ii) => (
              <div key={it.id} className={`menu-item${it.is_available ? '' : ' is-out'}`}>
                <div className="menu-head"><strong className="menu-name">{it.name.es}</strong><span className="menu-price">{euro(it.price_cents)}</span></div>
                {it.description.es && <span className="muted">{it.description.es}</span>}
                <ul className="tags" aria-label="Alérgenos y etiquetas">
                  {it.allergens.map(a => <li key={a}>{D[`allergen.${a}`]}</li>)}{it.dietary.map(a => <li key={a} className="diet">{D[`dietary.${a}`]}</li>)}
                  {it.allergens.length === 0 && <li className="muted">Sin alérgenos marcados</li>}</ul>
                <div className="row-wrap">
                  {canToggle && <button type="button" className="btn btn-secondary btn-sm" aria-pressed={!it.is_available} onClick={() => toggle(it)}>{it.is_available ? 'Marcar agotado' : 'Disponible otra vez'}</button>}
                  {canEdit && <>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => edit(it)}>Editar</button>
                    <button type="button" className="btn btn-ghost btn-sm" aria-label={`Subir ${it.name.es}`} disabled={ii === 0} onClick={() => move('items', it.id, 'up')}>↑</button>
                    <button type="button" className="btn btn-ghost btn-sm" aria-label={`Bajar ${it.name.es}`} disabled={ii === c.items.length - 1} onClick={() => move('items', it.id, 'down')}>↓</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove('items', it.id, `«${it.name.es}»`)}>Eliminar</button></>}
                </div>
              </div>))}
            {canEdit && draft?.categoryId === c.id && (
              <form className="card stack" onSubmit={saveItem} aria-label={draft.id ? 'Editar plato' : 'Nuevo plato'}>
                {formErr && <div className="banner banner-danger" role="alert"><Icon name="alert" large /><div>{formErr}</div><span /></div>}
                <NameFields label="Nombre del plato" value={draft.name} onChange={n => setDraft({ ...draft, name: n })} idp="it" />
                <NameFields label="Descripción" value={draft.description} onChange={n => setDraft({ ...draft, description: n })} idp="ds" optional multiline />
                <div className="field"><label htmlFor="it-price">Precio (€)</label><input id="it-price" className="input" inputMode="decimal" value={draft.price} onChange={e => setDraft({ ...draft, price: e.target.value })} placeholder="12,50" required style={{ maxWidth: 160 }} /></div>
                <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}><legend className="label">Alérgenos que contiene</legend>
                  <div className="check-grid">{ALLERGENS_LIST.map(a => <label key={a} className="check"><input type="checkbox" checked={draft.allergens.includes(a)} onChange={() => setDraft({ ...draft, allergens: toggleIn(draft.allergens, a) })} /><span>{D[`allergen.${a}`]}</span></label>)}</div></fieldset>
                <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}><legend className="label">Etiquetas <span className="optional">(opcional)</span></legend>
                  <div className="check-grid">{DIETARY_LIST.map(a => <label key={a} className="check"><input type="checkbox" checked={draft.dietary.includes(a)} onChange={() => setDraft({ ...draft, dietary: toggleIn(draft.dietary, a) })} /><span>{D[`dietary.${a}`]}</span></label>)}</div></fieldset>
                <label className="check"><input type="checkbox" checked={draft.is_available} onChange={e => setDraft({ ...draft, is_available: e.target.checked })} /><span>Disponible</span></label>
                <div className="row-wrap"><button className="btn btn-primary" type="submit">Guardar plato</button><button className="btn btn-ghost" type="button" onClick={() => setDraft(null)}>Cancelar</button></div>
              </form>)}
            {canEdit && draft?.categoryId !== c.id && <div><button type="button" className="btn btn-secondary" onClick={() => { setFormErr(null); setDraft(blank(c.id)); }}><Icon name="plus" />Añadir plato a «{c.name.es}»</button></div>}
          </section>))}
      </div>
      {toast}
    </>
  );
}

function NameFields({ label, value, onChange, idp, optional, multiline }: { label: string; value: L10nT; onChange: (v: L10nT) => void; idp: string; optional?: boolean; multiline?: boolean }) {
  const set = (l: string, v: string) => onChange({ ...value, [l]: v });
  const field = (l: string, name: string, req: boolean) => {
    const id = `${idp}-${l}`; const lab = `${label} · ${name}`;
    return (<div className="field" key={l}><label htmlFor={id}>{lab}{!req && <> <span className="optional">(opcional)</span></>}</label>
      {multiline ? <textarea id={id} className="textarea" rows={2} maxLength={300} value={value[l] ?? ''} onChange={e => set(l, e.target.value)} /> : <input id={id} className="input" maxLength={90} value={value[l] ?? ''} onChange={e => set(l, e.target.value)} required={req} />}</div>);
  };
  return (<div className="stack">{field('es', 'Español', !optional)}<details><summary>Otros idiomas (si se deja vacío se ve en español)</summary><div className="stack" style={{ marginTop: 8 }}>{LANGS.map(([l, n]) => field(l, n, false))}</div></details></div>);
}
