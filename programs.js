// "What Works" cards. Renders into any [data-programs] container (home, Money page, scorecard).
// Attributes: data-limit, data-county (programs running in that county),
//             data-suggest-county (programs that could help there, from the transparent matching),
//             data-tier ("working" default, "stalled" for the Stalled or failing list).
// Also exposes window.CKWorks.card for the library page.
(async () => {
  'use strict';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const ksh = n => n == null ? '' : n >= 1e9 ? `KSh ${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `KSh ${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1)}M` : `KSh ${Math.round(n).toLocaleString()}`;
  const same = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
  const STATUS_CLS = { running: 'good', disrupted: 'warning', dispute: 'warning', paused: 'info', stopped: 'serious' };
  const TIER = { working: 'Working', promising: 'Promising', stalled: 'Stalled or failing' };
  const fmt = (v, unit) => `${v}${unit === '%' ? '%' : unit ? ` ${unit}` : ''}`;

  function evidenceTag(label) { return el('span', 'ev-tag', label); }
  function card(p) {
    const a = el('article', `prog-card tier-${p.tier}`); a.dataset.id = p.id;
    const top = el('div', 'prog-top');
    const st = el('span', `sig sig-${STATUS_CLS[p.status.value] || 'info'}`); st.append(el('i', '', p.status.value === 'running' ? '✓' : p.status.value === 'stopped' ? '■' : '!'), document.createTextNode(p.statusLabel));
    top.append(el('span', 'prog-cat', p.sectorLabel), st);
    if (p.international) top.append(el('span', 'prog-intl', `International · ${p.where.country}`));
    a.append(top);
    const h = el('h3'); const link = el('a', '', p.name); link.href = `program.html?id=${encodeURIComponent(p.id)}`; h.append(link); a.append(h);
    a.append(el('p', 'prog-where', [p.who.agency, p.where.county || p.where.region, p.where.reach, p.startYear ? `since ${p.startYear}` : ''].filter(Boolean).join(' · ') + (p.demo ? ' · demo' : '')));
    const r = p.results.find(x => x.beatsComparison) || p.results.find(x => x.improved) || p.results[0];
    if (r) {
      const res = el('div', 'prog-result');
      res.append(el('span', 'prog-metric', r.metric));
      const nums = el('div', 'prog-nums');
      const val = (tag, v, y) => { const n = el(tag, '', fmt(v.value, r.unit)); n.append(el('small', '', ` ${v.year}`)); return n; };
      nums.append(val('s', r.baseline), el('i', '', '→'), val('b', r.latest));
      res.append(nums);
      if (r.comparison) res.append(el('span', 'prog-cmp', `${r.comparison.label}: ${fmt(r.comparison.baseline.value, r.unit)} → ${fmt(r.comparison.latest.value, r.unit)} over the same years`));
      res.append(evidenceTag(r.evidenceLabel));
      a.append(res);
    }
    if (p.whyItWorks?.[0]) a.append(el('p', 'prog-desc', `Why it works: ${p.whyItWorks[0]}`));
    const foot = el('div', 'prog-foot');
    const tierTag = el('span', `tier-tag tier-${p.tier}`, TIER[p.tier]); tierTag.title = p.tests.map(t => `${t.pass ? '✓' : '✗'} ${t.label}`).join('\n');
    foot.append(tierTag);
    if (p.cost?.kesPerBeneficiary) foot.append(el('span', 'subtle', `${ksh(p.cost.kesPerBeneficiary)} per person`));
    if (p.keep) {
      const btn = el('button', 'btn small prog-keep', `✓ Keep it running${p.backers ? ` · ${p.backers}` : ''}`); btn.type = 'button';
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try { const res = await fetch(`/api/works/${encodeURIComponent(p.id)}/keep`, { method: 'POST' }); const d = await res.json(); btn.textContent = res.ok ? `You back it · ${d.backers}` : d.error || 'Try again later'; } catch { btn.disabled = false; }
      });
      foot.append(btn);
    }
    a.append(foot);
    return a;
  }
  window.CKWorks = { card, TIER };

  const boxes = [...document.querySelectorAll('[data-programs]')]; if (!boxes.length) return;
  let data;
  try { data = await (await fetch('/api/works')).json(); } catch { return; }
  for (const box of boxes) {
    const { county, limit, tier = 'working', suggestCounty } = box.dataset;
    let list;
    if (suggestCounty) {
      let s; try { s = await (await fetch(`/api/works/county/${encodeURIComponent(suggestCounty)}`)).json(); } catch { s = { programs: [] }; }
      const byId = new Map(data.programs.map(p => [p.id, p]));
      box.replaceChildren(...s.programs.slice(0, Number(limit) || 4).map(m => {
        const p = byId.get(m.id); const c = el('article', 'prog-suggest');
        const h = el('h3'); const a = el('a', '', m.name); a.href = `program.html?id=${encodeURIComponent(m.id)}`; h.append(a);
        c.append(el('span', 'prog-cat', `${p?.sectorLabel || ''}${m.international ? ` · International · ${m.country}` : ''} · ${TIER[m.tier]}`), h, el('p', '', `Could consider: ${m.line}`));
        if (m.placeholder) c.append(el('small', 'subtle', 'Placeholder county figures (demo).'));
        return c;
      }));
      const section = box.closest('[data-programs-section]'); if (section) section.hidden = !s.programs.length;
      box.removeAttribute('aria-busy'); continue;
    }
    list = data.programs.filter(p => p.tier === tier && (!county || same(p.where.county, county)));
    list.sort((x, y) => (y.keep - x.keep) || (y.backers || 0) - (x.backers || 0));
    if (limit) list = list.slice(0, Number(limit));
    box.replaceChildren(...list.map(card)); box.removeAttribute('aria-busy');
    const section = box.closest('[data-programs-section]');
    if (section) section.hidden = !list.length;
  }
})();
