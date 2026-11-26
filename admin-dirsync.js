// Admin: leader directory sync — sources, coverage and the review queue (approve / reject / edit).
(() => {
  'use strict';
  const root = document.getElementById('dirSync'); if (!root) return;
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const post = async (url, body) => { let r, d; try { r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); d = await r.json(); } catch { d = { error: 'Could not reach the server.' }; } return { ok: Boolean(r?.ok), d }; };
  const when = iso => iso ? new Date(iso).toLocaleString() : 'never';
  const KIND = { new_leader: 'New leader', leader_replaced: 'Leader replaced', name_change: 'Name change', new_photo: 'New photo', seat_vacated: 'Seat vacated', report: 'Visitor report' };
  const OFFICES = ['Governor', 'Senator', 'Woman Representative', 'MP', 'MCA'];
  let data = null, poll = null;

  function face(name, photo, office, area) {
    const box = el('div', 'ds-face');
    if (photo) { const img = el('img'); img.src = photo; img.alt = `${office}, ${area}: ${name || 'no name'}`; img.width = 72; img.height = 72; box.append(img); }
    else box.append(el('span', 'ds-initials', (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?'));
    return box;
  }
  function side(label, name, photo, p) {
    const s = el('div', 'ds-side'); s.append(el('span', 'ds-side-label', label), face(name, photo, p.office, p.area), el('b', '', name || '—'));
    return s;
  }

  function proposal(p) {
    const card = el('article', `ds-card${p.notes?.length ? ' has-notes' : ''}`); card.dataset.kind = p.kind;
    const head = el('div', 'ds-card-head');
    head.append(el('span', `sig sig-${p.kind === 'leader_replaced' || p.kind === 'seat_vacated' ? 'serious' : p.kind === 'report' ? 'warning' : 'info'}`, KIND[p.kind] || p.kind), el('b', '', `${p.office} · ${p.area}${p.area !== p.county ? `, ${p.county}` : ''}`));
    const src = el('span', 'subtle');
    if (p.source?.url) { const a = el('a', '', `${p.source.label} ↗`); a.href = p.source.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; src.append(a); } else src.textContent = p.source?.label || '';
    if (p.proposed?.profileUrl) { const a = el('a', '', ' · Profile ↗'); a.href = p.proposed.profileUrl; a.target = '_blank'; a.rel = 'noopener noreferrer'; src.append(a); }
    head.append(src);
    card.append(head);

    const compare = el('div', 'ds-compare');
    compare.append(side('Now', p.current?.name, p.current?.photo, p), el('span', 'ds-arrow', '→'));
    if (p.kind === 'seat_vacated') compare.append(side('Proposed', 'Seat empty', '', p));
    else if (p.kind === 'report') compare.append(side('Visitor suggests', p.proposed?.name || '(no name given)', '', p));
    else compare.append(side('Proposed', p.proposed?.name, p.proposed?.photo, p));
    card.append(compare);
    if (p.proposed?.rawName && p.proposed.rawName !== p.proposed.name) card.append(el('p', 'subtle', `As written on the source: ${p.proposed.rawName}`));
    for (const n of p.notes || []) card.append(el('p', 'ds-note', n));

    // Edits.
    const form = el('div', 'ds-edit');
    let nameIn = null, officeSel = null, usePhoto = null, removePhoto = null;
    if (['new_leader', 'leader_replaced', 'name_change', 'report'].includes(p.kind)) {
      const l = el('label', '', 'Name to publish'); nameIn = el('input'); nameIn.value = p.proposed?.name || ''; nameIn.maxLength = 120; l.append(nameIn); form.append(l);
    }
    if (p.notes?.some(n => /Woman Representative/.test(n))) {
      const l = el('label', '', 'Office'); officeSel = el('select'); for (const o of OFFICES) officeSel.append(new Option(o, o, false, o === p.office)); l.append(officeSel); form.append(l);
    }
    if (p.proposed?.photo) { const l = el('label', 'ds-check'); usePhoto = el('input'); usePhoto.type = 'checkbox'; usePhoto.checked = true; l.append(usePhoto, document.createTextNode(' Use the new photo')); form.append(l); }
    if (p.kind === 'report' && p.current?.photo) { const l = el('label', 'ds-check'); removePhoto = el('input'); removePhoto.type = 'checkbox'; removePhoto.checked = p.proposed?.problem !== 'name'; l.append(removePhoto, document.createTextNode(' Remove the current photo')); form.append(l); }
    if (form.childNodes.length) card.append(form);

    const actions = el('div', 'ds-actions');
    const ok = el('button', 'btn small', p.kind === 'report' ? 'Apply' : 'Approve'); ok.type = 'button';
    const no = el('button', 'btn secondary small', p.kind === 'report' ? 'Dismiss' : 'Reject'); no.type = 'button';
    const msg = el('p', 'auth-message'); msg.setAttribute('role', 'status');
    const decide = async action => {
      const edits = {};
      if (nameIn && nameIn.value.trim() && nameIn.value.trim() !== p.proposed?.name) edits.name = nameIn.value.trim();
      if (nameIn && p.kind === 'report' && nameIn.value.trim()) edits.name = nameIn.value.trim();
      if (officeSel && officeSel.value !== p.office) edits.office = officeSel.value;
      if (usePhoto && !usePhoto.checked) edits.usePhoto = false;
      if (removePhoto?.checked) edits.removePhoto = true;
      ok.disabled = no.disabled = true;
      const { ok: good, d } = await post(`/api/admin/directory/proposals/${p.id}`, { action, edits });
      msg.className = `auth-message ${good ? 'success' : 'error'}`; msg.textContent = good ? d.message : d.error;
      if (good) { card.classList.add('is-done'); setTimeout(load, 700); } else ok.disabled = no.disabled = false;
    };
    ok.addEventListener('click', () => decide('approve')); no.addEventListener('click', () => decide('reject'));
    actions.append(ok, no, msg); card.append(actions);
    return card;
  }

  function sources(d) {
    const box = $('dsSources'); box.replaceChildren();
    const top = el('div', 'ds-runbar');
    top.append(el('span', 'subtle', `${d.running ? 'Sync running…' : `Last sync: ${when(d.lastRunAt)}`} · ${d.schedule.on ? `runs every ${d.schedule.days} days` : 'automatic sync is off (local demo, or DIRECTORY_SYNC=off)'}${d.photos ? '' : ' · photos off (install sharp)'}`));
    const all = el('button', 'btn small', d.running ? 'Running…' : 'Run sync now'); all.type = 'button'; all.disabled = d.running;
    all.addEventListener('click', () => run(null, all)); top.append(all); box.append(top);
    const list = el('div', 'acct-list');
    for (const a of d.adapters) {
      const s = a.status, row = el('div', 'acct-row');
      const who = el('div'); const link = el('a', '', a.label); link.href = a.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
      const b = el('b'); b.append(link);
      who.append(b, el('small', '', s ? `Checked ${when(s.lastRunAt)} · ${s.pages} pages · ${s.records} members · ${s.proposals} new changes${s.skipped?.length ? ` · ${s.skipped.length} rows skipped` : ''}${s.error ? ` · ${s.error}` : ''}` : 'Not run yet'));
      if (s?.skipped?.length) { const det = el('details', 'ds-skipped'); det.append(el('summary', '', 'Skipped rows')); const ul = el('ul'); for (const k of s.skipped.slice(0, 30)) ul.append(el('li', '', `${k.name || ''} — ${k.reason}`)); det.append(ul); who.append(det); }
      const tag = el('span', `tag ${!s ? '' : s.ok ? 'green' : 'red'}`, !s ? 'Not run' : s.ok ? 'OK' : 'Failed');
      const btn = el('button', 'btn secondary small', 'Run'); btn.type = 'button'; btn.disabled = d.running; btn.addEventListener('click', () => run([a.id], btn));
      const right = el('div', 'ds-row-actions'); right.append(tag, btn);
      row.append(who, right); list.append(row);
    }
    for (const u of d.unavailable) {
      const row = el('div', 'acct-row is-muted'); const who = el('div');
      who.append(el('b', '', u.label), el('small', '', u.reason)); row.append(who, el('span', 'tag gold', 'Manual')); list.append(row);
    }
    box.append(list);
  }

  function coverageTable(cov) {
    const t = el('table', 'data-table ds-cov'); const thead = el('thead'), tr = el('tr');
    for (const h of ['Office', 'Seats', 'Named', 'With photo', 'Not yet reviewed', '']) tr.append(el('th', h && h !== 'Office' ? 'num' : '', h));
    thead.append(tr); const tbody = el('tbody');
    for (const o of cov) {
      const row = el('tr'); const pct = v => o.seats ? ` (${Math.round(v / o.seats * 100)}%)` : '';
      row.append(el('td', '', o.office), el('td', 'num', String(o.seats)), el('td', 'num', `${o.named}${pct(o.named)}`), el('td', 'num', `${o.photos}${pct(o.photos)}`), el('td', 'num', String(o.unreviewed || 0)));
      const cell = el('td', 'num'); const btn = el('button', 'link-btn', 'By county'); btn.type = 'button'; cell.append(btn); row.append(cell); tbody.append(row);
      const sub = el('tr', 'ds-cov-sub'); sub.hidden = true; const td = el('td'); td.colSpan = 6;
      const grid = el('div', 'ds-cov-grid');
      for (const c of o.counties) { const g = el('span', c.named >= c.seats ? 'is-full' : c.named ? 'is-part' : 'is-none', `${c.county} ${c.named}/${c.seats}${c.photos < c.named ? ` · ${c.photos} photos` : ''}`); g.title = c.oldestCheck ? `Oldest check: ${when(c.oldestCheck)}` : 'Not checked yet'; grid.append(g); }
      td.append(grid); sub.append(td); tbody.append(sub);
      btn.addEventListener('click', () => { sub.hidden = !sub.hidden; btn.textContent = sub.hidden ? 'By county' : 'Hide'; });
    }
    t.append(thead, tbody); return t;
  }

  function render() {
    if (!data) return;
    sources(data);
    $('dsCoverage').replaceChildren(coverageTable(data.coverage));
    $('dsPendingCount').textContent = String(data.pendingCount);
    $('dsStatus').textContent = `${data.pendingCount} waiting for review`;
    const kind = $('dsKind').value;
    const shown = data.pending.filter(p => !kind || p.kind === kind);
    $('dsPending').replaceChildren(...(shown.length ? shown.map(proposal) : [el('p', 'subtle', data.pendingCount ? 'Nothing of this kind is waiting.' : 'Nothing is waiting for review.')]));
    if (data.pendingCount > data.pending.length) $('dsPending').append(el('p', 'subtle', `Showing the first ${data.pending.length} of ${data.pendingCount}. Decide these to see more.`));
    const recent = $('dsRecent'); recent.replaceChildren();
    for (const p of data.recent) {
      const row = el('div', 'acct-row'); const who = el('div');
      who.append(el('b', '', `${KIND[p.kind] || p.kind} · ${p.office}, ${p.area}`), el('small', '', `${p.status === 'approved' ? `Approved: ${(p.applied || []).join('; ')}` : `Rejected${p.reason ? `: ${p.reason}` : ''}`} · ${p.decidedBy || ''} · ${when(p.decidedAt)}`));
      row.append(who, el('span', `tag ${p.status === 'approved' ? 'green' : ''}`, p.status)); recent.append(row);
    }
    if (!data.recent.length) recent.append(el('p', 'subtle', 'No decisions yet.'));
  }

  async function load() {
    try { const r = await fetch('/api/admin/directory/sync', { credentials: 'same-origin' }); if (!r.ok) return; data = await r.json(); } catch { return; }
    render();
    clearTimeout(poll); if (data.running) poll = setTimeout(load, 5000);
  }
  async function run(only, btn) {
    btn.disabled = true;
    const { ok, d } = await post('/api/admin/directory/sync/run', { only });
    const m = $('dsMsg'); m.className = `auth-message ${ok ? 'success' : 'error'}`; m.textContent = ok ? d.message : d.error;
    setTimeout(load, 1200);
  }
  $('dsKind').addEventListener('change', render);
  $('dsBulk').addEventListener('click', async () => {
    const kind = $('dsKind').value;
    const ids = data.pending.filter(p => (!kind || p.kind === kind) && !p.notes?.length && ['new_leader', 'new_photo'].includes(p.kind)).map(p => p.id);
    const m = $('dsMsg');
    if (!ids.length) { m.className = 'auth-message error'; m.textContent = 'No new names or photos without warnings in this list.'; return; }
    if (!confirm(`Approve ${ids.length} new names/photos? Check a sample against the source first. Changes with warnings are skipped.`)) return;
    const { ok, d } = await post('/api/admin/directory/proposals/bulk', { ids });
    m.className = `auth-message ${ok ? 'success' : 'error'}`; m.textContent = ok ? d.message : d.error; load();
  });
  window.addEventListener('ck-directory-changed', load);
  load();
})();
