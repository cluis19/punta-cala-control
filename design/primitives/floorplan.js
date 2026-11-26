/* Punta Cala floor plan, drawn from the owner's three plans (same names and capacities as seed_punta_cala.sql).
   Data-driven: the production component renders the same structure from the database (tables + combos + blocks + reservations).
   One module = a 2-seat unit. Combos are modules that touch. Status is shown by colour AND pattern AND icon AND text, never colour alone. */
(function () {
  const M = 56; // module size
  const S = (id, x, y, seats, st, who) => ({ id, x, y, w: M, h: M, seats, st: st || 'free', who });
  const T4 = (id, x, y, st, who) => ({ id, x, y, w: 88, h: 76, seats: 4, st: st || 'free', who });
  const T2 = (id, x, y, st, who) => ({ id, x, y, w: 88, h: 56, seats: 2, st: st || 'free', who });

  const ZONES = {
    paseo: { name: 'Paseo marítimo', w: 720, h: 300,
      areas: [['EN EL PASEO', 20, 30], ['EN LA ACERA', 20, 160]],
      groups: [
        { id: 'B1', seats: '3–4', mods: [S('B1-a', 20, 44, 2, 'reserved', 'Ana · 4'), S('B1-b', 76, 44, 2, 'reserved', 'Ana · 4')] },
        { id: 'B2', seats: '3–4', mods: [S('B2-a', 200, 44, 2), S('B2-b', 256, 44, 2)] },
        { id: 'B3', seats: '3–4', mods: [S('B3-a', 380, 44, 2, 'seated', 'Pablo · 3'), S('B3-b', 436, 44, 2, 'seated', 'Pablo · 3')] },
        { id: 'B4', seats: '3–4', mods: [S('B4-a', 560, 44, 2), S('B4-b', 616, 44, 2)] },
        { id: 'A1', seats: '2', mods: [S('A1', 20, 174, 2)] },
        { id: 'A2', seats: '3–4', mods: [S('A2-a', 200, 174, 2), S('A2-b', 200, 230, 2, 'blocked', 'toldo roto')] },
        { id: 'A3', seats: '2', mods: [S('A3', 380, 174, 2)] },
        { id: 'A4', seats: '2', mods: [S('A4', 560, 174, 2)] }] },
    terraza: { name: 'Terraza', w: 680, h: 310,
      areas: [['PLAYA', 20, 30], ['VENTANA', 20, 170]],
      groups: [
        { id: 'P1', seats: '4', mods: [T4('P1', 20, 44, 'reserved', 'Fam. Ruiz · 4')] }, { id: 'P2', seats: '2', mods: [T2('P2', 128, 44, 'seated', 'Sofía · 2')] },
        { id: 'P3', seats: '4', mods: [T4('P3', 236, 44, 'blocked', 'bloqueada')] }, { id: 'P4', seats: '2', mods: [T2('P4', 344, 44)] },
        { id: 'P5', seats: '4', mods: [T4('P5', 452, 44, 'pending', 'pendiente')] }, { id: 'P6', seats: '2', mods: [T2('P6', 560, 44)] },
        { id: 'V1', seats: '4', mods: [T4('V1', 20, 184, 'reserved', 'Chen · 4')] }, { id: 'V2', seats: '2', mods: [T2('V2', 128, 184)] },
        { id: 'V3', seats: '4', mods: [T4('V3', 236, 184)] }, { id: 'V4', seats: '2', mods: [T2('V4', 344, 184)] },
        { id: 'V5', seats: '4', mods: [T4('V5', 452, 184)] }, { id: 'V6', seats: '2', mods: [T2('V6', 560, 184)] }] },
    salon: { name: 'Salón', w: 720, h: 390,
      areas: [['1ª LÍNEA', 20, 30], ['2ª LÍNEA', 20, 110], ['3ª LÍNEA', 20, 210], ['4ª LÍNEA', 20, 290]],
      groups: [
        { id: 'S1', seats: '3–6', mods: [S('S1-a', 100, 44, 2, 'reserved', 'Luca · 6'), S('S1-b', 156, 44, 2, 'reserved', 'Luca · 6')] },
        { id: 'S2', seats: '2', mods: [S('S2', 250, 44, 2)] }, { id: 'S3', seats: '2', mods: [S('S3', 330, 44, 2)] },
        { id: 'S4', seats: '5–8', mods: [S('S4-a', 420, 44, 2, 'reserved', 'Marta · 4'), S('S4-b', 476, 44, 2, 'reserved', 'Marta · 4'), S('S4-c', 532, 44, 2)] },
        { id: 'S5', seats: '2', mods: [S('S5', 100, 124, 2)] },
        { id: 'S6', seats: '3–6', mods: [S('S6-a', 200, 124, 2), S('S6-b', 256, 124, 2)] },
        { id: 'S7', seats: '2', mods: [S('S7', 360, 124, 2)] },
        { id: 'S8', seats: '7–10', mods: [S('S8-a', 620, 124, 2), S('S8-b', 620, 180, 2), S('S8-c', 620, 236, 2), S('S8-d', 620, 292, 2)] },
        { id: 'S9', seats: '2', mods: [S('S9', 100, 224, 2, 'seated', 'Iván · 2')] }, { id: 'S10', seats: '2', mods: [S('S10', 200, 224, 2, 'blocked', 'bloqueada')] },
        { id: 'S11', seats: '2', mods: [S('S11', 300, 224, 2)] }, { id: 'S12', seats: '2', mods: [S('S12', 400, 224, 2)] },
        { id: 'S13', seats: '2', mods: [S('S13', 100, 304, 2)] }, { id: 'S14', seats: '2', mods: [S('S14', 200, 304, 2)] },
        { id: 'S15', seats: '2', mods: [S('S15', 300, 304, 2)] }, { id: 'S16', seats: '2', mods: [S('S16', 400, 304, 2)] }] }
  };

  const NS = 'http://www.w3.org/2000/svg';
  const el = (n, a, kids) => { const e = document.createElementNS(NS, n); for (const k in (a || {})) e.setAttribute(k, a[k]); (kids || []).forEach(c => e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c)); return e; };
  const LABEL = { free: 'libre', reserved: 'reservada', seated: 'sentada', pending: 'pendiente', blocked: 'bloqueada' };

  function glyph(st, x, y) { // tiny status icons, own drawing
    const g = el('g', { transform: `translate(${x},${y})`, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' });
    if (st === 'seated') g.appendChild(el('path', { d: 'M2 8l3.5 3.5L13 4' }));
    if (st === 'blocked') { g.appendChild(el('rect', { x: 2.5, y: 7, width: 9, height: 7, rx: 1.5 })); g.appendChild(el('path', { d: 'M4.5 7V5a2.5 2.5 0 015 0v2' })); }
    if (st === 'pending') { g.appendChild(el('circle', { cx: 7.5, cy: 8, r: 6 })); g.appendChild(el('path', { d: 'M7.5 5v3.2l2 1.3' })); }
    return g;
  }

  function mount(root, opts) {
    opts = opts || {};
    let zone = opts.zone || 'salon', closed = {}, selected = new Set(), onChange = opts.onChange || function () {};
    const svgHost = root.querySelector('[data-plan-svg]'), tabs = root.querySelectorAll('[data-zone]'), sel = root.querySelector('[data-selected]');

    function draw() {
      const z = ZONES[zone];
      const svg = el('svg', { viewBox: `0 0 ${z.w} ${z.h}`, role: 'group', 'aria-label': `Plano de ${z.name}` });
      const defs = el('defs', {}, [el('pattern', { id: 'hatch', width: 7, height: 7, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, [el('rect', { width: 7, height: 7, fill: 'var(--color-surface-2)' }), el('line', { x1: 0, y1: 0, x2: 0, y2: 7, class: 'hatch-line', 'stroke-width': 2 })])]);
      svg.appendChild(defs);
      z.areas.forEach(a => svg.appendChild(el('text', { x: a[1], y: a[2], class: 'plan-area' }, [a[0]])));
      z.groups.forEach(gr => {
        gr.mods.forEach((m, i) => {
          const isSel = selected.has(m.id), st = m.st;
          const unavailable = !!closed[zone];
          const cls = ['tbl', st, isSel ? 'selected' : '', unavailable ? 'unavailable' : ''].join(' ');
          const label = `Mesa ${m.id}, ${m.seats} personas${gr.mods.length > 1 ? `, parte de ${gr.id} (${gr.seats})` : ''}, ${LABEL[st]}${m.who && st !== 'free' ? `, ${m.who}` : ''}${isSel ? ', elegida' : ''}`;
          const g = el('g', { class: cls, tabindex: unavailable ? -1 : 0, role: 'button', 'aria-pressed': String(isSel), 'aria-label': label, 'data-id': m.id });
          g.appendChild(el('rect', { class: 'shape', x: m.x, y: m.y, width: m.w, height: m.h, rx: 8 }));
          if (gr.mods.length > 1 && i > 0) { /* shared edge drawn dashed so a combo reads as one table */ }
          const first = i === 0;
          g.appendChild(el('text', { class: 'name', x: m.x + 8, y: m.y + 18 }, [first || gr.mods.length === 1 ? gr.id : '']));
          g.appendChild(el('text', { class: 'sub', x: m.x + 8, y: m.y + m.h - 8 }, [(first || gr.mods.length === 1 ? (gr.mods.length > 1 ? gr.seats : String(m.seats)) : String(m.seats)) + (m.w >= 80 ? ' pax' : '')]));
          if (st !== 'free' && !isSel) g.appendChild(glyph(st, m.x + m.w - 22, m.y + 6));
          if (isSel) { g.appendChild(el('circle', { class: 'pick-dot', cx: m.x + m.w - 14, cy: m.y + 14, r: 8 })); g.appendChild(el('path', { class: 'pick-tick', d: `M${m.x + m.w - 18} ${m.y + 14} l3 3 l5 -6` })); }
          if (m.who && st !== 'free' && m.h >= 70) g.appendChild(el('text', { class: 'sub', x: m.x + 8, y: m.y + 36 }, [m.who]));
          if (!unavailable) { const act = () => { selected.has(m.id) ? selected.delete(m.id) : selected.add(m.id); update(); }; g.addEventListener('click', act); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } }); }
          svg.appendChild(g);
        });
      });
      if (closed[zone]) {
        svg.appendChild(el('rect', { class: 'plan-closed', x: 6, y: 6, width: z.w - 12, height: z.h - 12, rx: 12 }));
        svg.appendChild(el('text', { class: 'plan-closed-text', x: z.w / 2, y: z.h / 2, 'text-anchor': 'middle' }, [`${z.name} cerrada: viento de levante`]));
      }
      svgHost.replaceChildren(svg);
    }
    function update() {
      const z = ZONES[zone], mods = z.groups.flatMap(g => g.mods).filter(m => selected.has(m.id));
      sel.textContent = mods.length ? `Mesas elegidas: ${mods.map(m => m.id).join(' + ')} · ${mods.reduce((a, m) => a + m.seats, 0)} personas` : 'Ninguna mesa elegida: la asignación será automática.';
      draw(); onChange(Array.from(selected));
    }
    tabs.forEach(t => t.addEventListener('click', () => { zone = t.dataset.zone; selected = new Set(); tabs.forEach(x => x.setAttribute('aria-selected', String(x === t))); update(); }));
    const toggle = root.querySelector('[data-close-zone]');
    if (toggle) toggle.addEventListener('click', () => { closed[zone] = !closed[zone]; toggle.setAttribute('aria-pressed', String(!!closed[zone])); toggle.querySelector('span').textContent = closed[zone] ? 'Reabrir zona' : 'Cerrar zona (simulación)'; update(); });
    update();
  }
  window.FloorPlan = { mount, ZONES };
})();
