// National budget follow-up on the Money page: planned → spent → delivered → audited.
(async () => {
  'use strict';
  const list = document.getElementById('natList'); if (!list) return;
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const ksh = v => v == null ? '–' : v >= 1e9 ? `KSh ${(v / 1e9).toFixed(1)}B` : v >= 1e6 ? `KSh ${(v / 1e6).toFixed(v >= 1e8 ? 0 : 1)}M` : `KSh ${Math.round(v).toLocaleString()}`;
  const num = v => Number(v).toLocaleString();
  const STATUS = { completed: ['good', '✓', 'Completed'], ongoing: ['info', '•', 'Ongoing'], stalled: ['serious', '!', 'Stalled'], planned: ['info', '•', 'Planned'] };
  let projects = [];
  try { projects = (await (await fetch('/api/national')).json()).projects || []; } catch { list.textContent = 'Could not load national projects.'; return; }
  const sel = $('natSector');
  for (const [k, l] of [...new Map(projects.map(p => [p.sector, p.sectorLabel]))]) sel.append(new Option(l, k));

  function fig(label, value, cls) { const d = el('div', `fig ${cls || ''}`); d.append(el('span', '', label), el('b', '', value)); return d; }
  function card(p) {
    const a = el('article', 'nat-card');
    const top = el('div', 'nat-top');
    const [cls, icon, label] = STATUS[p.status] || STATUS.ongoing;
    const chip = el('span', `sig sig-${cls}`); chip.append(el('i', '', icon), document.createTextNode(label));
    top.append(el('span', 'board-office', `${p.sectorLabel} · FY ${p.fy}${p.demo ? ' · demo' : ''}`), chip);
    a.append(top, el('h3', '', p.project.replace(/^DEMO — /, '')), el('p', 'nat-who', `${p.ministry} · Accountable: ${p.accountable || 'not stated'}${p.counties?.length ? ` · ${p.counties.join(', ')}` : ''}`));

    // 1. Planned vs delivered.
    const plan = el('div', 'nat-plan');
    if (p.hasTarget) {
      plan.append(el('span', 'nat-label', 'Planned vs delivered'));
      const line = el('div', 'nat-plan-line'); line.append(el('b', '', `${num(p.target.achieved ?? 0)} of ${num(p.target.planned)} ${p.target.unit}`), el('span', '', ` · ${p.deliveredPct ?? 0}% · ${p.target.text}`));
      const bar = el('div', 'nat-bar'); const f = el('i'); f.style.width = `${Math.min(p.deliveredPct ?? 0, 100)}%`; if ((p.deliveredPct ?? 0) < 50) f.classList.add('is-low'); bar.append(f);
      plan.append(line, bar);
    } else {
      const nt = el('span', 'sig sig-warning'); nt.append(el('i', '', '?'), document.createTextNode('No measurable target in the budget')); plan.append(nt);
      if (p.note) plan.append(el('p', 'subtle', p.note));
    }
    a.append(plan);

    // 2. Money.
    const figs = el('div', 'budget-figs nat-figs');
    figs.append(fig('Allocated', ksh(p.allocated)), fig('Released', ksh(p.released)), fig('Spent', `${ksh(p.spent)}${p.absorption != null ? ` · ${p.absorption}%` : ''}`), fig('Pending bills', ksh(p.pendingBills), p.pendingBills ? 'is-alert' : ''));
    a.append(figs);
    if (p.years?.length > 1) {
      const yrs = el('div', 'nat-years');
      for (const y of p.years) yrs.append(el('span', '', `${y.fy}: ${ksh(y.spent)} of ${ksh(y.allocated)}`));
      a.append(yrs);
    }

    // 3. What the auditor flagged (auditor's own categories).
    const au = el('div', 'nat-audit');
    au.append(el('span', 'nat-label', 'Auditor-General'));
    if (!p.audit.length) au.append(el('p', 'subtle', 'No audit findings published for this project.'));
    for (const f of p.audit) {
      const row = el('div', 'nat-finding');
      const head = el('div', 'nat-finding-head'); head.append(el('b', 'nat-cat', f.categoryLabel), el('span', 'nat-amount', ksh(f.amount)));
      row.append(head, el('p', '', f.finding));
      const meta = el('p', 'subtle'); const l = el('a', '', `Report ${f.reportPage || ''} ↗`); l.href = f.sourceUrl; l.target = '_blank'; l.rel = 'noopener noreferrer'; meta.append(l, document.createTextNode(f.pac ? ` · Public Accounts Committee: ${f.pac}` : ''));
      row.append(meta); au.append(row);
    }
    a.append(au);

    // 4. What residents found on the ground.
    if (window.CKCheck) { const rc = el('div', 'nat-checks'); rc.append(el('span', 'nat-label', 'Residents on the ground'), window.CKCheck.widget({ budgetId: p.id, itemId: 'project', title: p.project.replace(/^DEMO — /, ''), place: (p.counties || []).join(', ') })); a.append(rc); }

    // 5. Ask + sources.
    const foot = el('div', 'budget-actions');
    const ask = el('button', 'btn small', p.questions ? `Ask where it went · ${p.questions} asked` : 'Ask where it went'); ask.type = 'button';
    ask.addEventListener('click', () => window.CKAsk?.({ id: p.id, name: p.project.replace(/^DEMO — /, ''), office: p.accountable || p.ministry, leader: p.ministry },
      p.auditFlaggedKES ? { id: 'general', title: `${p.audit[0].categoryLabel} of ${ksh(p.auditFlaggedKES)}`, paid: p.auditFlaggedKES, status: 'paid_not_delivered' } : { id: 'general', title: p.project.replace(/^DEMO — /, ''), paid: p.spent }));
    foot.append(ask);
    for (const s of p.sources || []) { const l = el('a', 'prog-source', `${s.label}${s.locator ? ` · ${s.locator}` : ''} ↗`); l.href = s.url; l.target = '_blank'; l.rel = 'noopener noreferrer'; foot.append(l); }
    a.append(foot);
    return a;
  }
  function render() {
    const sector = sel.value;
    const shown = projects.filter(p => !sector || p.sector === sector).sort((x, y) => y.auditFlaggedKES - x.auditFlaggedKES);
    list.replaceChildren(...(shown.length ? shown.map(card) : [el('p', 'subtle', 'No national projects published for this sector yet.')]));
    const tot = k => shown.reduce((a, p) => a + (p[k] || 0), 0);
    $('natTotals').textContent = shown.length ? `${shown.length} projects · ${ksh(tot('allocated'))} allocated · ${ksh(tot('spent'))} spent · ${ksh(tot('auditFlaggedKES'))} flagged by the auditor · ${ksh(tot('pendingBills'))} pending bills` : '';
  }
  const wanted = new URLSearchParams(location.search).get('sector');
  if (wanted && [...sel.options].some(o => o.value === wanted)) sel.value = wanted;
  sel.addEventListener('change', render); render();
  if (wanted && location.hash === '#natTitle') document.getElementById('natTitle')?.scrollIntoView({ block: 'start' });
})();
