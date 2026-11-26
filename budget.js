// National budget page: big picture, speech promises, sectors, money moved, audit, year on year.
(async () => {
  'use strict';
  const $ = id => document.getElementById(id);
  if (!$('budKpis')) return;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const ksh = v => v == null ? '–' : Math.abs(v) >= 1e12 ? `KSh ${(v / 1e12).toFixed(2)} trillion` : Math.abs(v) >= 1e9 ? `KSh ${(v / 1e9).toFixed(Math.abs(v) >= 1e11 ? 0 : 1)}B` : Math.abs(v) >= 1e6 ? `KSh ${(v / 1e6).toFixed(1)}M` : `KSh ${Math.round(v).toLocaleString()}`;
  const pct = v => v == null ? '–' : `${v}%`;
  const clean = s => String(s || '').replace(/^DEMO\s*(—|-)?\s*/i, '');
  // Validated categorical order (light surface): debt, salaries, running costs, development.
  const SPLIT_ORDER = ['debt', 'salaries', 'operations', 'development'];
  const STATUS = { delivered: ['good', '✓'], partly: ['warning', '◐'], not_delivered: ['serious', '!'], unclear: ['info', '?'] };
  const srcLinks = (list, prefix = 'Source') => {
    const span = el('span', 'bud-src-links');
    for (const s of list || []) { const a = el('a', '', `${prefix}: ${clean(s.label)}${s.locator ? ` · ${s.locator}` : ''} ↗`); a.href = s.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; span.append(a); }
    return span;
  };

  let data;
  try { const r = await fetch('/api/national/budget'); data = await r.json(); } catch { $('budKpis').replaceChildren(el('p', 'subtle', 'Could not load the national budget.')); return; }
  if (!data.years.length) { $('budKpis').replaceChildren(el('p', 'subtle', 'No national budget has been published here yet.')); return; }
  for (const y of data.years) $('budFy').append(new Option(`FY ${y.fy}${y.real ? ' · official figures' : y.demo ? ' · sample' : ''}`, y.id));
  const want = new URLSearchParams(location.search).get('fy'); const hit = want && (data.years.find(y => y.id === want) || data.years.find(y => y.fy === want)); if (hit) $('budFy').value = hit.id;

  function kpi(label, value, note) { const d = el('div', 'kpi'); d.append(el('span', '', label), el('b', '', value)); if (note) d.append(el('small', '', note)); return d; }

  function splitBar(split, { compact = false } = {}) {
    const wrap = el('div', `bud-split${compact ? ' is-compact' : ''}`);
    const bar = el('div', 'bud-split-bar'); bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', split.map(s => `${s.label} ${pct(s.share)}`).join(', '));
    for (const key of SPLIT_ORDER) {
      const s = split.find(x => x.key === key); if (!s || !s.share) continue;
      const seg = el('i', `seg-${key}`); seg.style.width = `${s.share}%`; seg.title = `${s.label}: ${pct(s.share)}${s.spent != null ? ` · ${ksh(s.spent)}` : ''}`;
      if (s.share >= 9) seg.append(el('span', '', `${Math.round(s.share)}%`));
      bar.append(seg);
    }
    wrap.append(bar);
    if (!compact) {
      const legend = el('div', 'bud-legend');
      for (const key of SPLIT_ORDER) { const s = split.find(x => x.key === key); if (!s) continue; const li = el('span'); li.append(el('i', `seg-${key}`), document.createTextNode(`${s.label} · ${pct(s.share)}${s.spent != null ? ` · ${ksh(s.spent)}` : ''}`)); legend.append(li); }
      wrap.append(legend);
    }
    return wrap;
  }

  function render() {
    const y = data.years.find(x => x.id === $('budFy').value) || data.years[0];
    $('budDemo').hidden = !y.demo;
    const t = y.totals;

    // 1. Big picture.
    $('budKpis').replaceChildren(
      kpi('Approved', ksh(t.approved), `FY ${y.fy}`),
      kpi('Revised', ksh(t.revised), y.revisedChange != null ? `${y.revisedChange >= 0 ? '+' : '−'}${ksh(Math.abs(y.revisedChange))} in supplementary budgets` : 'No revision published'),
      kpi('Released by Treasury', ksh(t.released), y.releasedPct != null ? `${y.releasedPct}% of ${y.reported?.releasedBase || 'the budget'}` : ''),
      kpi('Spent', ksh(t.spent), y.spentPct != null ? `${y.spentPct}% of ${y.reported?.spentBase || 'the budget'}` : '')
    );
    $('budSplit').replaceChildren(y.split.length ? splitBar(y.split) : el('p', 'subtle', 'The split is not published for this year.'));
    const rev = $('budRevenue'); rev.replaceChildren();
    if (y.revenue?.target) {
      const box = el('div', 'bud-revenue');
      box.append(el('h3', 'bud-h', y.real ? 'Tax revenue collected vs target' : 'Revenue collected vs target'));
      const bar = el('div', 'nat-bar'); const f = el('i'); f.style.width = `${Math.min(100, y.revenue.pct || 0)}%`; if ((y.revenue.pct || 0) < 90) f.classList.add('is-low'); bar.append(f);
      box.append(el('p', 'bud-rev-line', `${ksh(y.revenue.collected)} of ${ksh(y.revenue.target)} (${pct(y.revenue.pct)})${y.revenue.gap > 0 ? ` · ${ksh(y.revenue.gap)} short` : ''}`), bar);
      if (y.revenue.source) box.append(srcLinks([y.revenue.source]));
      rev.append(box);
    }
    $('budSources').replaceChildren(srcLinks(y.sources));
    const notes = $('budNotes'); notes.replaceChildren();
    if (y.real || y.notes?.length) {
      if (y.real) notes.append(el('span', 'real-badge', `Official figures · checked ${y.checkedOn || ''}`));
      if (y.notes?.length) { const ul = el('ul', 'bud-notes'); for (const n of y.notes) { const li = el('li', '', n.text + ' '); if (n.source) li.append(srcLinks([n.source])); ul.append(li); } notes.append(ul); }
    }

    // 2. Promises.
    const counts = $('budPromiseCounts'); counts.replaceChildren();
    for (const [k, label] of Object.entries(data.promiseStatus)) {
      if (!y.promiseCounts[k]) continue;
      const [cls, icon] = STATUS[k]; const c = el('span', `sig sig-${cls}`); c.append(el('i', '', icon), document.createTextNode(`${y.promiseCounts[k]} ${label.toLowerCase()}`)); counts.append(c);
    }
    $('budPromises').replaceChildren(...(y.promises.length ? y.promises.map(p => {
      const card = el('article', 'bud-promise');
      const [cls, icon] = STATUS[p.status] || STATUS.unclear;
      const head = el('div', 'bud-promise-head'); const chip = el('span', `sig sig-${cls}`); chip.append(el('i', '', icon), document.createTextNode(p.statusLabel));
      head.append(el('span', 'board-office', p.sectorLabel), chip);
      card.append(head, el('h3', '', clean(p.text)));
      const steps = el('ol', 'bud-steps');
      const step = (label, v, base) => { const li = el('li'); li.append(el('span', '', label), el('b', '', ksh(v))); if (base && v != null) { const b = el('div', 'nat-bar'); const f = el('i'); f.style.width = `${Math.min(100, (v / base) * 100)}%`; b.append(f); li.append(b); } return li; };
      steps.append(step('Promised', p.promised, p.promised), step('Released', p.released, p.promised), step('Spent', p.spent, p.promised));
      card.append(steps);
      card.append(el('p', 'bud-delivery', p.delivery ? `${p.status === 'unclear' ? 'What the reports say' : 'Delivered'}: ${clean(p.delivery)}` : 'No delivery report published yet.'));
      card.append(srcLinks(p.sources));
      return card;
    }) : [el('p', 'subtle', 'No budget speech promises published for this year.')]));

    // 3. Sectors.
    $('budSectors').replaceChildren(...(y.sectors.length ? y.sectors.map(s => {
      const tr = el('tr');
      const name = el('td'); name.append(el('b', '', s.label)); if (s.note) name.append(el('small', 'bud-sector-note', s.note));
      const who = el('td'); who.append(el('span', '', clean(s.ministry)), el('small', 'bud-cs', s.cs ? ` · ${clean(s.cs)}` : ''));
      const spent = el('td', 'num'); spent.append(document.createTextNode(ksh(s.spent)), el('small', `bud-pct${s.spentPct != null && s.spentPct < 75 ? ' is-low' : ''}`, s.spentPct != null ? ` ${s.spentPct}%` : ''));
      const targets = el('td', 'num', s.targetsTotal ? `${s.targetsMet} of ${s.targetsTotal}` : '–');
      const link = el('td', 'num'); const a = el('a', 'link-btn', 'Projects →'); a.href = `money.html?sector=${encodeURIComponent(s.key)}#natTitle`; link.append(a);
      const alloc = el('td', 'num', s.allocated != null ? ksh(s.allocated) : 'Not legible'); if (s.allocated == null) alloc.classList.add('subtle');
      tr.append(name, who, alloc, spent, targets, link);
      return tr;
    }) : [(() => { const tr = el('tr'); const td = el('td', 'subtle', 'No sector figures published for this year.'); td.colSpan = 6; tr.append(td); return tr; })()]));

    // 4. Money moved (diverging: cuts vs additions, one bar per budget line).
    const mv = $('budMoved'); mv.replaceChildren();
    if (!y.supplementary.length) mv.append(el('p', 'subtle', 'No supplementary budget published for this year.'));
    else {
      mv.append(el('p', 'bud-lead', y.real ? 'The largest changes by ministry, as reported by the Controller of Budget:' : `${ksh(y.movedTotal)} was moved between budget lines during the year.`));
      const max = Math.max(...y.netMoves.map(m => Math.abs(m.amount)), 1);
      const net = el('div', 'bud-net'); net.setAttribute('role', 'list');
      for (const m of y.netMoves) {
        const row = el('div', 'bud-net-row'); row.setAttribute('role', 'listitem');
        const bar = el('div', 'bud-net-track'); const f = el('i', m.amount < 0 ? 'is-cut' : 'is-add'); f.style.width = `${(Math.abs(m.amount) / max) * 50}%`; bar.append(f);
        row.append(el('span', 'bud-net-name', m.name), bar, el('b', m.amount < 0 ? 'is-cut' : 'is-add', `${m.amount < 0 ? '−' : '+'}${ksh(Math.abs(m.amount))}`));
        net.append(row);
      }
      mv.append(net);
      for (const sb of y.supplementary) {
        const box = el('div', 'bud-supp'); box.append(el('h3', 'bud-h', `${clean(sb.name)}${sb.date ? ` · ${new Date(sb.date).toLocaleDateString()}` : ''}`)); if (sb.note) box.append(el('p', 'subtle', clean(sb.note)));
        const ul = el('ul', 'bud-moves');
        for (const c of sb.changes) { const li = el('li'); li.append(el('b', '', ksh(Math.abs(c.amount))), document.createTextNode(` from ${c.from || '—'} to ${c.to || '—'}`), el('small', '', c.reason ? ` · ${clean(c.reason)}` : '')); ul.append(li); }
        box.append(ul, srcLinks(sb.sources)); mv.append(box);
      }
    }

    // 5. Audit.
    $('budAudit').replaceChildren(...(y.audit.length ? y.audit.map(a => {
      const card = el('article', 'bud-audit-card');
      const head = el('div', 'bud-promise-head'); head.append(el('h3', '', clean(a.ministry)), el('b', 'nat-amount', ksh(a.total)));
      card.append(head);
      if (a.opinion) card.append(el('span', 'tag', `Audit opinion: ${a.opinion}`));
      const list = el('div', 'bud-findings'); for (const f of a.findings) { const c = el('span', 'bud-finding'); c.append(el('b', '', f.label), document.createTextNode(` ${ksh(f.amount)}`)); list.append(c); }
      card.append(list, el('p', 'subtle', `Public Accounts Committee: ${clean(a.pac) || 'no action recorded'}`), srcLinks(a.sources, 'Report'));
      return card;
    }) : [(() => { const p = el('p', 'subtle', y.auditNote || 'No audit findings published for this year.'); if (y.auditLink) { p.append(document.createTextNode(' ')); p.append(srcLinks([y.auditLink], 'Reports')); } return p; })()]));
  }

  // 6. Year on year (all years, oldest first).
  function renderTrend() {
    const box = $('budTrend'); box.replaceChildren();
    const tr = data.trend;
    if (tr.length < 2) { box.append(el('p', 'subtle', 'Comparisons appear once two or more years are published.')); return; }
    const withSplit = tr.filter(t => t.split.debt != null && t.split.development != null);
    const first = withSplit[0] || tr[0], last = withSplit[withSplit.length - 1] || tr[tr.length - 1];
    if (withSplit.length > 1) {
      const up = last.split.debt > first.split.debt, devDown = last.split.development < first.split.development;
      $('budTrendLead').textContent = `Debt repayment took ${first.split.debt}% of spending in ${first.fy} and ${last.split.debt}% in ${last.fy}${up && devDown ? `, while development fell from ${first.split.development}% to ${last.split.development}%` : ''}.`;
    }
    const legend = el('div', 'bud-legend');
    for (const k of SPLIT_ORDER) { const li = el('span'); li.append(el('i', `seg-${k}`), document.createTextNode(data.splitLabels[k])); legend.append(li); }
    box.append(legend);
    for (const t of withSplit) {
      const row = el('div', 'bud-trend-row'); row.append(el('span', 'bud-trend-fy', `FY ${t.fy}`));
      row.append(splitBar(SPLIT_ORDER.filter(k => t.split[k] != null).map(k => ({ key: k, label: data.splitLabels[k], share: t.split[k] })), { compact: true }));
      row.append(el('small', 'bud-trend-meta', `${ksh(t.spent)} spent${t.spentPct != null ? ` · ${t.spentPct}%` : ''}${t.revenuePct != null ? ` · revenue ${t.revenuePct}% of target` : ''}`));
      box.append(row);
    }
    const table = el('table', 'data-table'); const head = el('tr');
    for (const h of ['Year', 'Approved', 'Spent', ...SPLIT_ORDER.map(k => data.splitLabels[k]), 'Revenue vs target', 'Audit flagged']) head.append(el('th', h === 'Year' ? '' : 'num', h));
    const thead = el('thead'); thead.append(head); const tbody = el('tbody');
    for (const t of tr) { const r = el('tr'); r.append(el('td', '', t.fy), el('td', 'num', ksh(t.approved)), el('td', 'num', ksh(t.spent)), ...SPLIT_ORDER.map(k => el('td', 'num', pct(t.split[k]))), el('td', 'num', pct(t.revenuePct)), el('td', 'num', ksh(t.auditTotal))); tbody.append(r); }
    table.append(thead, tbody); $('budTrendTable').replaceChildren(table);
  }

  $('budFy').addEventListener('change', () => { render(); history.replaceState(null, '', `?fy=${encodeURIComponent($('budFy').value)}${location.hash}`); });
  render(); renderTrend();
})();
