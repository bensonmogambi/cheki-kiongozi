// One program: status first, then why it works, results (each with its evidence label and
// comparison), cost, who runs it, disputes, lessons, what adopting it takes, sources, and
// the counties that could consider it.
(async () => {
  'use strict';
  const root = document.getElementById('progPage'); if (!root) return;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const ksh = n => n == null ? '–' : n >= 1e9 ? `KSh ${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `KSh ${(n / 1e6).toFixed(1)}M` : `KSh ${Math.round(n).toLocaleString()}`;
  const money = (v, c) => v == null ? '–' : c === 'KES' ? ksh(v) : `${c} ${Number(v).toLocaleString()}`;
  const fmt = (v, unit) => `${v}${unit === '%' ? '%' : unit ? ` ${unit}` : ''}`;
  const STATUS_CLS = { running: 'good', disrupted: 'warning', dispute: 'warning', paused: 'info', stopped: 'serious' };
  const TIER = { working: 'Working', promising: 'Promising', stalled: 'Stalled or failing' };
  const ev = label => el('span', 'ev-tag', label);
  const srcLink = (s, prefix = 'Source') => { if (!s) return el('span', 'subtle', 'No source'); const a = el('a', 'prog-source', `${prefix}: ${s.title}${s.publisher ? ` · ${s.publisher}` : ''} ↗`); a.href = s.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
  const section = (title, cls = '') => { const s = el('section', `panelbox pg-sec ${cls}`); s.append(el('h2', 'section-title', title)); root.append(s); return s; };

  const id = new URLSearchParams(location.search).get('id');
  let d; try { const r = await fetch(`/api/works/${encodeURIComponent(id || '')}`); d = await r.json(); if (!r.ok) throw new Error(d.error); } catch (e) { document.getElementById('pgLoading').textContent = e.message || 'Could not load this program.'; return; }
  document.getElementById('pgLoading').remove();
  const p = d.program;
  document.title = `${p.name} · What Works · Cheki Kiongozi`;
  if (p.demo) root.append(el('div', 'sample-note', 'Demo mode: this program, its places and figures are fictional sample data.'));

  // Status at the top.
  const head = el('header', 'pg-head');
  const st = el('div', `pg-status sig sig-${STATUS_CLS[p.status.value]}`); st.append(el('i', '', p.status.value === 'running' ? '✓' : '!'), document.createTextNode(`${p.statusLabel}${p.status.date ? ` · ${new Date(p.status.date).toLocaleDateString()}` : ''}`));
  const tags = el('div', 'pg-tags'); tags.append(st, el('span', `tier-tag tier-${p.tier}`, TIER[p.tier]), el('span', 'prog-cat', p.sectorLabel));
  if (p.international) tags.append(el('span', 'prog-intl', `International · ${p.where.country}`));
  if (p.evidenceLabel) tags.append(ev(`Strongest evidence: ${p.evidenceLabel}`));
  head.append(tags, el('h1', 'page-title', p.name), el('p', 'page-intro', p.description || ''));
  head.append(el('p', 'pg-where', [p.where.county || p.where.region, p.where.country !== 'Kenya' ? p.where.country : '', p.where.reach, p.startYear ? `since ${p.startYear}` : ''].filter(Boolean).join(' · ')));
  const stSrc = el('p', 'subtle'); stSrc.append(document.createTextNode('Status '), srcLink(p.status.source)); head.append(stSrc);
  if (p.keep) {
    const btn = el('button', 'btn small prog-keep', `✓ Keep it running${p.backers ? ` · ${p.backers}` : ''}`); btn.type = 'button';
    btn.addEventListener('click', async () => { btn.disabled = true; try { const r = await fetch(`/api/works/${encodeURIComponent(p.id)}/keep`, { method: 'POST' }); const x = await r.json(); btn.textContent = r.ok ? `You back it · ${x.backers}` : x.error; } catch { btn.disabled = false; } });
    head.append(btn);
  }
  root.append(head);

  // Inclusion tests.
  const tests = el('ul', 'pg-tests');
  for (const t of p.tests) tests.append(el('li', t.pass ? 'is-pass' : 'is-fail', `${t.pass ? '✓' : '✗'} ${t.label}`));
  if (p.kind !== 'stalled') { const s = section('Evidence standard'); s.append(tests); }

  // Disputes (neutral, both sides).
  if (p.disputes.length) {
    const s = section('In dispute: both sides', 'pg-dispute');
    for (const x of p.disputes) { const b = el('div', 'pg-side'); b.append(el('b', '', x.side), el('p', '', x.statement), srcLink(x.source, 'Statement')); s.append(b); }
  }

  // Why it works.
  if (p.whyItWorks.length) { const s = section('Why it works'); const ul = el('ul', 'pg-list'); for (const w of p.whyItWorks) ul.append(el('li', '', w)); s.append(ul); }

  // Results.
  const rs = section('Results');
  if (!p.results.length) rs.append(el('p', 'subtle', 'No measured results published.'));
  for (const r of p.results) {
    const box = el('div', 'pg-result');
    const top = el('div', 'pg-result-top'); top.append(el('b', '', r.metric), ev(r.evidenceLabel)); box.append(top);
    const row = (label, a, b, cls) => { const line = el('div', `pg-rline ${cls || ''}`); line.append(el('span', '', label), el('span', 'pg-from', `${fmt(a.value, r.unit)} (${a.year})`), el('i', '', '→'), el('b', '', `${fmt(b.value, r.unit)} (${b.year})`)); return line; };
    box.append(row('This program', r.baseline, r.latest, 'is-prog'));
    if (r.comparison) box.append(row(r.comparison.label, r.comparison.baseline, r.comparison.latest, 'is-cmp'));
    else box.append(el('p', 'subtle', 'No comparison figure yet, so this cannot count as Working.'));
    box.append(el('p', 'pg-verdict', r.beatsComparison ? 'Improved more than the comparison over the same years.' : r.comparison ? 'Did not improve more than the comparison.' : r.improved ? 'Improved, but without a comparison.' : 'Did not improve.'));
    box.append(srcLink(r.source));
    rs.append(box);
  }

  // Cost.
  if (p.cost) {
    const s = section('Cost');
    const c = p.cost;
    const lines = el('div', 'pg-cost');
    lines.append(el('div', '', `Total: ${money(c.total, c.currency)}${c.currency !== 'KES' && c.kesTotal ? ` ≈ ${ksh(c.kesTotal)}` : ''}${c.year ? ` (${c.year})` : ''}`));
    if (c.perBeneficiary != null) lines.append(el('div', '', `Per person reached: ${money(c.perBeneficiary, c.currency)}${c.currency !== 'KES' && c.kesPerBeneficiary ? ` ≈ ${ksh(c.kesPerBeneficiary)}` : ''}`));
    if (c.rate) lines.append(el('small', 'subtle', `Converted at ${c.rate.kesPerUnit} KSh per ${c.currency} on ${c.rate.date}.`));
    s.append(lines, ev(c.evidenceLabel), srcLink(c.source));
  }

  // Who runs it.
  const who = section('Who runs it');
  const wl = el('ul', 'pg-list');
  if (p.who.agency) wl.append(el('li', '', `Run by: ${p.who.agency}`));
  if (p.who.partners.length) wl.append(el('li', '', `Partners: ${p.who.partners.join(', ')}`));
  if (p.who.leader) wl.append(el('li', '', `In office at launch: ${p.who.leader.name}${p.who.leader.office ? `, ${p.who.leader.office}` : ''}${p.who.leader.termStart ? ` (${p.who.leader.termStart}–${p.who.leader.termEnd || 'present'})` : ''}`));
  if (p.leaderHidden) wl.append(el('li', 'subtle', 'Leader names are hidden during the election campaign period.'));
  who.append(wl);
  if (p.who.contact) who.append(srcLink(p.who.contact, 'Official contact'));

  // Adopting it.
  const a = p.adopt, needs = [['Budget', a.budgetMinKES ? `${ksh(a.budgetMinKES)}${a.budgetMaxKES ? ` – ${ksh(a.budgetMaxKES)}` : '+'}` : ''], ['Staff and skills', a.staff], ['Technology', a.technology + (a.needsConnectivity ? (a.technology ? '; ' : '') + 'needs reliable internet at facilities' : '')], ['Laws or approvals', a.approvals], ['Partners', a.partners]].filter(([, v]) => v);
  if (needs.length || p.adaptForKenya.length) {
    const s = section('What it takes to adopt');
    const dl = el('dl', 'pg-needs'); for (const [k, v] of needs) dl.append(el('dt', '', k), el('dd', '', v)); s.append(dl);
    if (p.adaptForKenya.length) { s.append(el('h3', 'bud-h', 'What would need adapting for Kenya')); const ul = el('ul', 'pg-list'); for (const x of p.adaptForKenya) ul.append(el('li', '', x)); s.append(ul); }
  }

  // Counties that could consider it.
  if (p.kind !== 'stalled') {
    const s = section('Counties that could consider this');
    if (!d.suggestions.length) s.append(el('p', 'subtle', d.profilesCount ? 'No county profile shows the problem this program solves as worse than the national figure, with the requirements met.' : 'County profiles have not been added yet.'));
    else {
      s.append(el('p', 'subtle', 'Counties where the problem this program solves is worse than the national figure and the requirements look plausible. Ranked by the size of the gap. Ideas to consider, not orders.'));
      const ul = el('ul', 'pg-suggest');
      for (const m of d.suggestions) { const li = el('li'); li.append(el('b', '', `${m.county} could consider it`), el('span', '', m.line)); if (m.placeholder) li.append(el('small', 'subtle', ' Placeholder figures (demo).')); ul.append(li); }
      s.append(ul);
    }
  }

  // Lessons + audit.
  if (p.lessons.length || p.audit.length) {
    const s = section('Lessons and audit');
    const ul = el('ul', 'pg-list'); for (const l of p.lessons) ul.append(el('li', '', l)); s.append(ul);
    for (const f of p.audit) { const b = el('div', 'pg-side'); b.append(el('b', '', `${f.serious ? 'Serious' : 'Audit'} finding${f.resolved ? ' (resolved)' : ' (unresolved)'}`), el('p', '', f.finding), srcLink(f.source, 'Report')); s.append(b); }
  }

  // Sources.
  if (p.sources.length) {
    const s = section('Sources');
    const ul = el('ul', 'pg-sources'); for (const x of p.sources) { const li = el('li'); li.append(srcLink(x, x.publisher || 'Source'), el('small', 'subtle', x.accessed ? ` · accessed ${x.accessed}` : '')); ul.append(li); }
    s.append(ul);
  }
})();
