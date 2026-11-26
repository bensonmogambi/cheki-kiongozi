// Admin data explorer: choose a dataset, filter it, count it, download it (CSV or JSON).
(() => {
  'use strict';
  const root = document.getElementById('dataExplorer'); if (!root) return;
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const LABEL = c => c.replace(/([A-Z])/g, ' $1').replace(/^./, x => x.toUpperCase());
  let filters = {}, last = null, timer = null;
  // Only text categories make useful filters (county, status, office); not amounts or links.
  const categorical = values => !values.every(v => /^-?[\d.,]+$/.test(v)) && !values.some(v => /^https?:\/\//.test(v));

  function params(extra = {}) {
    const p = new URLSearchParams({ dataset: $('dxSet').value });
    for (const [k, v] of Object.entries(filters)) if (v) p.set('f_' + k, v);
    for (const [id, k] of [['dxQ', 'q'], ['dxFrom', 'from'], ['dxTo', 'to'], ['dxGroup', 'groupBy']]) if ($(id).value) p.set(k, $(id).value);
    for (const [k, v] of Object.entries(extra)) p.set(k, v);
    return p;
  }

  async function run() {
    let d; try { const r = await fetch('/api/admin/data?' + params(), { credentials: 'same-origin' }); d = await r.json(); if (!r.ok) throw new Error(d.error); } catch (e) { $('dxInfo').textContent = e.message || 'Could not load.'; return; }
    if ($('dxSet').options.length === 0 || $('dxSet').dataset.filled !== '1') {
      $('dxSet').replaceChildren(...Object.entries(d.datasets).map(([k, v]) => new Option(v.label, k))); $('dxSet').value = d.dataset; $('dxSet').dataset.filled = '1';
    }
    const dsChanged = !last || last.dataset !== d.dataset; last = d;
    $('dxInfo').textContent = `${d.label}: collected from ${d.from}. ${d.note}`;
    if (dsChanged) {
      // Filter dropdowns for columns with a short list of values; group-by for any of them.
      const box = $('dxFilters'); box.replaceChildren();
      for (const [col, values] of Object.entries(d.options)) {
        if (['date', 'id', 'description', 'details', 'note', 'place', 'subject', 'time', 'name'].includes(col) || !categorical(values)) continue;
        const l = el('label', '', LABEL(col)); const s = el('select'); s.dataset.col = col; s.append(new Option('Any', ''));
        for (const v of values) s.append(new Option(v, v)); s.value = filters[col] || '';
        s.addEventListener('change', () => { filters[col] = s.value; run(); }); l.append(s); box.append(l);
      }
      const g = $('dxGroup'); const cur = g.value; g.replaceChildren(new Option('Don’t group', ''), ...Object.keys(d.options).filter(c => !['id', 'description', 'details', 'note', 'subject', 'place', 'time'].includes(c) && categorical(d.options[c])).map(c => new Option(LABEL(c), c)));
      g.value = Object.keys(d.options).includes(cur) ? cur : '';
    }
    $('dxCount').textContent = `${d.total.toLocaleString()} row${d.total === 1 ? '' : 's'}${d.total > d.rows.length ? ` · showing the first ${d.rows.length}; downloads include all` : ''}`;
    $('dxCsv').href = '/api/admin/data.csv?' + params(); $('dxJson').href = '/api/admin/data.json?' + params();
    // Groups.
    const gb = $('dxGroups'); gb.replaceChildren();
    if (d.groups) {
      const max = Math.max(...d.groups.map(x => x.count), 1);
      for (const x of d.groups.slice(0, 30)) { const r = el('div', 'dx-bar'); const b = el('i'); b.style.width = `${x.count / max * 100}%`; r.append(el('span', '', x.value), b, el('b', '', String(x.count))); gb.append(r); }
    }
    // Table.
    const t = $('dxTable'); t.replaceChildren();
    const head = el('tr'); for (const c of d.columns) head.append(el('th', '', LABEL(c)));
    const thead = el('thead'); thead.append(head); const tbody = el('tbody');
    for (const r of d.rows) { const tr = el('tr'); for (const c of d.columns) tr.append(el('td', typeof r[c] === 'number' ? 'num' : '', String(r[c] ?? ''))); tbody.append(tr); }
    if (!d.rows.length) { const tr = el('tr'); const td = el('td', 'subtle', 'No rows match.'); td.colSpan = d.columns.length; tr.append(td); tbody.append(tr); }
    t.append(thead, tbody);
  }

  $('dxSet').addEventListener('change', () => { filters = {}; $('dxGroup').value = ''; run(); });
  for (const id of ['dxFrom', 'dxTo', 'dxGroup']) $(id).addEventListener('change', run);
  $('dxQ').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 300); });
  $('dxReset').addEventListener('click', () => { filters = {}; for (const id of ['dxQ', 'dxFrom', 'dxTo', 'dxGroup']) $(id).value = ''; last = null; run(); });

  // Sample data switch.
  const sw = $('dxSamples');
  fetch('/api/admin/samples', { credentials: 'same-origin' }).then(r => r.json()).then(d => { sw.checked = d.show; });
  sw.addEventListener('change', async () => {
    const r = await fetch('/api/admin/samples', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ show: sw.checked }) });
    $('dxSamplesMsg').textContent = r.ok ? (sw.checked ? 'Sample data is shown on the public site.' : 'Sample data is hidden. The public site shows only real records.') : 'Could not save.';
  });
  run();
})();
