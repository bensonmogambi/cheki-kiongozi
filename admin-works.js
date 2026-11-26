// Admin: What Works library — review queue, quick form, JSON import, county profiles, published list.
(() => {
  'use strict';
  const root = document.getElementById('worksAdmin'); if (!root) return;
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const post = async (url, body) => { let r, d; try { r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); d = await r.json(); } catch { d = { error: 'Could not reach the server.' }; } return { ok: Boolean(r?.ok), d }; };
  const say = (id, ok, text) => { const m = $(id); m.className = `auth-message ${ok ? 'success' : 'error'}`; m.textContent = text; };
  const TIER = { working: 'Working', promising: 'Promising', stalled: 'Stalled or failing' };
  let meta = null;

  function pendingCard(q) {
    const c = el('article', `ds-card${q.problems?.length ? ' has-notes' : ''}`);
    if (q.type === 'suggestion') {
      c.append(el('span', 'sig sig-info', 'Public suggestion'), el('b', '', q.suggestion.name), el('p', 'subtle', `${q.suggestion.place}${q.suggestion.note ? ` · “${q.suggestion.note}”` : ''}`));
      const a = el('a', 'prog-source', 'Source they gave ↗'); a.href = q.suggestion.sourceUrl; a.target = '_blank'; a.rel = 'noopener noreferrer'; c.append(a);
    } else {
      const p = q.preview;
      c.append(el('span', `tier-tag tier-${p.tier}`, `Would publish as: ${TIER[p.tier]}`), el('b', '', p.name), el('p', 'subtle', [p.sectorLabel, p.where.county || p.where.region, p.where.country, p.statusLabel, q.replaces ? 'updates an existing program' : 'new'].filter(Boolean).join(' · ')));
      const tests = el('ul', 'pg-tests'); for (const t of p.tests) tests.append(el('li', t.pass ? 'is-pass' : 'is-fail', `${t.pass ? '✓' : '✗'} ${t.label}`)); c.append(tests);
      for (const n of q.problems || []) c.append(el('p', 'ds-note', n));
      c.append(el('small', 'subtle', `Sent by ${q.submittedByEmail || 'admin'} · ${new Date(q.submittedAt).toLocaleString()}`));
    }
    const actions = el('div', 'ds-actions'), msg = el('p', 'auth-message');
    const ok = el('button', 'btn small', q.type === 'suggestion' ? 'Note for research' : 'Approve and publish'); ok.type = 'button';
    const no = el('button', 'btn secondary small', 'Reject'); no.type = 'button';
    const decide = async action => { ok.disabled = no.disabled = true; const { ok: good, d } = await post(`/api/admin/works/queue/${q.id}`, { action }); msg.className = `auth-message ${good ? 'success' : 'error'}`; msg.textContent = good ? d.message : d.error; if (good) { c.classList.add('is-done'); setTimeout(load, 900); } else ok.disabled = no.disabled = false; };
    ok.addEventListener('click', () => decide('approve')); no.addEventListener('click', () => decide('reject'));
    actions.append(ok, no, msg); c.append(actions);
    return c;
  }

  async function load() {
    let d; try { const r = await fetch('/api/admin/works', { credentials: 'same-origin' }); if (!r.ok) return; d = await r.json(); } catch { return; }
    $('waPendingCount').textContent = String(d.pending.length);
    $('waCount').textContent = `${d.programs.filter(p => !p.withdrawn).length} published · ${d.pending.length} waiting`;
    $('waPending').replaceChildren(...(d.pending.length ? d.pending.map(pendingCard) : [el('p', 'subtle', 'Nothing is waiting for review.')]));
    $('waProfiles').textContent = d.profiles.length ? `Profiles saved: ${d.profiles.map(p => p.county + (p.placeholder ? ' (placeholder)' : '')).join(', ')}.` : 'No profiles yet.';
    $('waList').replaceChildren(...d.programs.map(p => {
      const row = el('div', 'acct-row'), who = el('div'); const a = el('a', '', p.name); a.href = `program.html?id=${encodeURIComponent(p.id)}`; const b = el('b'); b.append(a);
      who.append(b, el('small', '', `${TIER[p.tier]} · ${p.status}${p.demo ? ' · demo' : ''}${p.withdrawn ? ' · withdrawn' : ''}`));
      const btn = el('button', 'btn secondary small', p.withdrawn ? 'Restore' : 'Withdraw'); btn.type = 'button';
      btn.addEventListener('click', async () => { const { ok } = await post(`/api/admin/works/${p.id}/${p.withdrawn ? 'restore' : 'withdraw'}`, {}); if (ok) load(); });
      row.append(who, btn); return row;
    }));
    $('waRecent').replaceChildren(...(d.recent.length ? d.recent.map(q => { const row = el('div', 'acct-row'), who = el('div'); who.append(el('b', '', q.program?.name || q.suggestion?.name), el('small', '', `${q.status} by ${q.decidedByEmail || '—'} · ${new Date(q.decidedAt).toLocaleString()}`)); row.append(who); return row; }) : [el('p', 'subtle', 'No decisions yet.')]));
  }

  // Quick form → one record in the queue.
  async function fillSelects() {
    try { meta = await (await fetch('/api/works')).json(); } catch { return; }
    const f = $('waForm').elements;
    for (const [k, v] of Object.entries(meta.sectors)) f.sector.append(new Option(v, k));
    for (const [k, v] of Object.entries(meta.statuses)) f.status.append(new Option(v, k));
    for (const [k, v] of Object.entries(meta.evidence)) f.evidence.append(new Option(v, k, false, k === 'official'));
    for (const [k, v] of Object.entries(meta.indicators)) f.solves.append(new Option(v.label, k));
  }
  $('waForm').addEventListener('submit', async e => {
    e.preventDefault(); const v = Object.fromEntries(new FormData(e.target));
    const kenya = !v.country || /^kenya$/i.test(v.country);
    const src = url => url ? { url, title: 'Official source' } : null;
    const rec = {
      name: v.name, sector: v.sector, description: v.description, startYear: v.startYear,
      where: { country: v.country || 'Kenya', county: kenya ? v.place : '', region: kenya ? '' : v.place }, who: { agency: v.agency },
      status: { value: v.status, date: new Date().toISOString().slice(0, 10), source: src(v.statusUrl) },
      whyItWorks: v.why.split(/\n+/).map(s => s.trim()).filter(Boolean),
      results: v.metric ? [{ metric: v.metric, unit: v.unit, better: v.better, baseline: { value: v.b, year: v.by }, latest: { value: v.l, year: v.ly }, comparison: v.cmpLabel ? { label: v.cmpLabel, baseline: { value: v.cb, year: v.by }, latest: { value: v.cl, year: v.ly } } : null, evidence: v.evidence, source: src(v.resultUrl) }] : [],
      solves: v.solves ? [{ indicator: v.solves }] : [], adopt: { budgetMinKES: v.budgetMin }, sources: [src(v.resultUrl), src(v.statusUrl)].filter(Boolean)
    };
    const { ok, d } = await post('/api/admin/works', rec);
    say('waFormMsg', ok, ok ? `Sent to review (would publish as ${TIER[d.queued[0].tier]}).${d.queued[0].problems.length ? ` Check: ${d.queued[0].problems.join(' ')}` : ''}` : d.error);
    if (ok) { e.target.reset(); load(); }
  });

  // JSON import.
  const TEMPLATE = { programs: [{
    name: 'Program name', sector: 'health', description: 'What it does, in one or two sentences.',
    where: { country: 'Kenya', county: 'County name', reach: 'e.g. all 170 facilities' },
    who: { agency: 'County Department of Health', partners: ['Partner'], leader: { name: 'Name', office: 'Governor', termStart: 2022, termEnd: 2027 }, contact: { url: 'https://…', label: 'Official contact page' } },
    startYear: 2021, status: { value: 'running', date: '2026-09-30', source: { url: 'https://…', title: 'Report title', publisher: 'Controller of Budget', accessed: '2026-11-26' } },
    whyItWorks: ['Key design choice'],
    cost: { total: 300000000, perBeneficiary: 1400, currency: 'KES', year: 2025, evidence: 'audited', source: { url: 'https://…', title: 'Report' } },
    results: [{ metric: 'Births in a health facility', unit: '%', better: 'higher', baseline: { value: 58, year: 2021 }, latest: { value: 83, year: 2025 }, comparison: { label: 'National average', baseline: { value: 66, year: 2021 }, latest: { value: 71, year: 2025 } }, evidence: 'independent', source: { url: 'https://…', title: 'Evaluation', publisher: 'Publisher', accessed: '2026-11-26' } }],
    disputes: [{ side: 'County executive', statement: 'One neutral line.', source: { url: 'https://…', title: 'Official statement' } }, { side: 'Petitioners', statement: 'One neutral line.', source: { url: 'https://…', title: 'Court record' } }],
    adopt: { budgetMinKES: 150000000, budgetMaxKES: 400000000, staff: 'Who is needed', technology: 'What systems', approvals: 'Laws or certifications', partners: 'Who helps', needsConnectivity: false },
    solves: [{ indicator: 'facility_births' }], adaptForKenya: ['For international programs: what would need adapting'],
    lessons: ['Neutral note on what went wrong or what to plan for'], audit: [{ finding: 'Auditor finding', serious: false, resolved: true, source: { url: 'https://…', title: 'Auditor-General report' } }],
    sources: [{ url: 'https://…', title: 'Title', publisher: 'Publisher', accessed: '2026-11-26' }]
  }] };
  $('waTemplate').addEventListener('click', () => { $('waJson').value = JSON.stringify(TEMPLATE, null, 2); });
  $('waImport').addEventListener('click', async () => {
    let body; try { body = JSON.parse($('waJson').value); } catch (e) { return say('waImportMsg', false, `Not valid JSON: ${e.message}`); }
    if (Array.isArray(body)) body = { programs: body };
    const { ok, d } = await post('/api/admin/works', body);
    say('waImportMsg', ok, ok ? `${d.queued.length} sent to review: ${d.queued.map(q => `${q.name} (${TIER[q.tier]})`).join(', ')}.${d.problems.length ? ` Skipped: ${d.problems.join(' ')}` : ''}` : d.error);
    if (ok) load();
  });
  const PROFILE = { national: { indicators: { stockouts: { value: 21, year: 2025, source: { url: 'https://…', title: 'Kenya Health Information System' } } } },
    profiles: [{ county: 'Nakuru', population: 2162202, urbanShare: 41, budgetKES: 19000000000, devAbsorption: 52, connectivity: 70, indicators: { stockouts: { value: 30, year: 2025, source: { url: 'https://…', title: 'Source' } } } }] };
  $('waProfTemplate').addEventListener('click', () => { $('waProfJson').value = JSON.stringify(PROFILE, null, 2); });
  $('waProfSave').addEventListener('click', async () => {
    let body; try { body = JSON.parse($('waProfJson').value); } catch (e) { return say('waProfMsg', false, `Not valid JSON: ${e.message}`); }
    const { ok, d } = await post('/api/admin/works/profiles', body);
    say('waProfMsg', ok, ok ? `Saved: ${d.saved.join(', ')}.${d.problems.length ? ` Skipped: ${d.problems.join(' ')}` : ''}` : d.error);
    if (ok) load();
  });
  fillSelects(); load();
})();
