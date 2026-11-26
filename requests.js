// Information requests: list, office figures, one request's timeline and deadline, the request form,
// and the requester's verdict with how to ask the Commission for a review.
(async () => {
  'use strict';
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const fmt = v => v ? new Date(v).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const name = s => String(s || '').replace(/^DEMO — /, '');
  const params = new URLSearchParams(location.search);
  const TONE = { approved: 'info', awaiting: 'info', extended: 'warning', answered: 'good', partial: 'warning', refused: 'serious', overdue: 'serious', transferred: 'info', withdrawn: 'info' };
  const ICON = { approved: '•', awaiting: '•', extended: '▲', answered: '✓', partial: '▲', refused: '!', overdue: '!', transferred: '→', withdrawn: '•' };
  const EVENT = { approved: 'Checked and approved', sent: 'Sent to the office: the 21 days start', routed: 'Sent on to another office', office_acknowledged: 'Office: received', office_extended: 'Office extended the deadline', office_answered: 'Office provided the information',
    office_partial: 'Office provided part of it', office_refused: 'Office refused', office_transferred: 'Office: another office holds this', requester_satisfied: 'Requester: this answers the request', requester_unsatisfied: 'Requester: this does not answer the request', withdrawn: 'Withdrawn' };
  let data = null;
  const chip = r => { const c = el('span', `sig sig-${TONE[r.status] || 'info'}`); c.append(el('i', '', ICON[r.status] || '•'), document.createTextNode(r.statusLabel)); return c; };
  const link = (href, text) => { const a = el('a', '', text); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };

  async function load() {
    const q = new URLSearchParams(); if ($('rOffice').value) q.set('office', $('rOffice').value); if ($('rStatus').value) q.set('status', $('rStatus').value); if (params.get('budgetId')) q.set('budgetId', params.get('budgetId'));
    try { data = await (await fetch('/api/requests?' + q)).json(); } catch { $('reqList').replaceChildren(el('p', 'subtle', 'Could not load requests.')); return; }
    $('reqDemo').hidden = !data.demoMode;
    if ($('rOffice').options.length === 1) for (const o of data.offices) $('rOffice').append(new Option(name(o.name), o.name));
    $('reqStatsBox').hidden = !data.officeStats.length;
    $('reqStatsRows').replaceChildren(...data.officeStats.map(s => { const tr = el('tr'); const n = el('td'); n.append(el('b', '', name(s.name))); tr.append(n, ...[s.sent, s.answered, s.onTime, s.refused].map(v => el('td', 'num', String(v))), el('td', `num ${s.overdue ? 'is-alert' : ''}`, String(s.overdue)), el('td', 'num', String(s.waiting))); return tr; }));
    $('reqListTitle').textContent = `Requests (${data.total})`;
    $('reqList').replaceChildren(...(data.requests.length ? data.requests.map(card) : [el('p', 'subtle', 'No requests yet. Use “Make a request” to ask for a document.')]));
  }

  function card(r) {
    const a = el('article', 'prob-card');
    const top = el('div', 'prob-top'); top.append(el('span', 'board-office', `${name(r.office?.name || r.transferredFrom?.name || 'Office')}${r.demo ? ' · demo' : ''}`), chip(r)); a.append(top);
    const h = el('h3'); const l = el('a', '', r.subject); l.href = `requests.html?id=${encodeURIComponent(r.id)}`; h.append(l); a.append(h);
    a.append(el('p', 'prob-meta', r.daysLeft != null ? (r.daysLeft >= 0 ? `Due ${fmt(r.dueAt)} · ${r.daysLeft} day${r.daysLeft === 1 ? '' : 's'} left` : '') : r.status === 'overdue' ? `Was due ${fmt(r.dueAt)}` : r.decidedAt ? `Decided ${fmt(r.decidedAt)}` : r.sentAt ? `Sent ${fmt(r.sentAt)}` : 'Being sent'));
    return a;
  }

  // ---------- One request ----------
  async function showDetail(id, key) {
    $('reqListView').hidden = true; const box = $('reqDetail'); box.hidden = false; box.replaceChildren(el('p', 'subtle', 'Loading…'));
    let d; try { const res = await fetch(`/api/requests/${encodeURIComponent(id)}${key ? `?k=${encodeURIComponent(key)}` : ''}`); d = await res.json(); if (!res.ok) throw new Error(d.error); } catch (e) { box.replaceChildren(el('p', 'subtle', e.message || 'Could not load this request.')); return; }
    const r = d.request; document.title = `${r.subject} · Cheki Kiongozi`;
    const back = el('a', 'text-link', '← All requests'); back.href = 'requests.html';
    const head = el('div', 'prob-detail-head'); head.append(el('span', 'board-office', `To ${name(r.office?.name || r.transferredFrom?.name || '')}${r.urgent ? ' · concerns life or liberty: 48 hours' : ''}`), chip(r));
    box.replaceChildren(back, head, el('h2', 'prob-detail-title', r.subject), el('p', 'prob-desc req-details', r.details));
    if (d.isRequester && key) { const k = el('div', 'sample-note'); k.append(el('b', '', 'This is your private link. '), document.createTextNode('Keep it to follow the request and say whether the answer is complete.')); box.append(k); }
    const facts = el('div', 'budget-figs'); const fig = (l, v, cls) => { const f = el('div', `fig ${cls || ''}`); f.append(el('span', '', l), el('b', '', v)); return f; };
    facts.append(fig('Sent', r.sentAt ? fmt(r.sentAt) : 'Not yet'), fig('Decision due', r.dueAt ? fmt(r.dueAt) : '–', r.status === 'overdue' ? 'is-alert' : ''), fig('Extension', r.extensionDays ? `${r.extensionDays} days` : 'None'), fig('Decided', r.decidedAt ? fmt(r.decidedAt) : '–'));
    box.append(facts);
    // What the requester can do next.
    if (r.reviewBy) {
      const n = el('section', 'panelbox req-review');
      n.append(el('h3', 'section-title', r.status === 'overdue' ? 'No answer in time: this counts as a refusal' : 'Not satisfied with the answer?'));
      n.append(el('p', '', `You can ask the ${d.act.commission.name} to review it, in writing, by ${fmt(r.reviewBy)} (30 days, s.14(2)).`));
      const p = el('p', 'subtle'); p.append(link(d.act.commission.url, 'Commission’s Access to Information Center ↗'), document.createTextNode(` · email ${d.act.commission.email}. Mention the office, the date of the request, this page’s link, and what was refused or missing.`)); n.append(p);
      box.append(n);
    }
    if (d.isRequester && ['answered', 'partial', 'refused', 'overdue'].includes(r.status) && !r.requesterVerdict) box.append(verdictBlock(r, key));
    const tl = el('ol', 'prob-timeline');
    for (const e of r.events) {
      const li = el('li', `by-${e.by === 'admin_recorded' ? 'office' : e.by} ev-${e.type}`);
      li.append(el('b', '', EVENT[e.type] || e.type), el('small', '', ` ${fmt(e.at)}${e.by === 'admin_recorded' ? ' · reply received by email or post, recorded by the site' : ''}`));
      if (e.message) li.append(el('p', '', e.message));
      if (e.links?.length) { const ul = el('ul', 'req-links'); for (const u of e.links) { const i = el('li'); i.append(link(u, `${u.replace(/^https:\/\//, '').slice(0, 80)} ↗`)); ul.append(i); } li.append(ul); }
      tl.append(li);
    }
    const t = el('section', 'panelbox'); t.append(el('h3', 'section-title', 'What has happened'), r.events.length ? tl : el('p', 'subtle', 'Waiting to be checked and sent.')); box.append(t);
    if (r.budgetId) { const m = el('a', 'text-link', 'See the money this request is about →'); m.href = `money.html?id=${encodeURIComponent(r.budgetId)}`; box.append(m); }
    const actP = el('p', 'fine-print'); actP.append(document.createTextNode('Deadlines follow the '), link(d.act.url, `${d.act.title} ↗`), document.createTextNode('.')); box.append(actP);
  }

  function verdictBlock(r, key) {
    const box = el('section', 'panelbox prob-confirm');
    box.append(el('h3', 'section-title', 'Did this answer your request?'));
    const note = el('textarea'); note.rows = 2; note.maxLength = 600; note.placeholder = 'Optional: what is missing'; note.setAttribute('aria-label', 'What is missing');
    const msg = el('p', 'score-error'); msg.setAttribute('role', 'alert');
    const yes = el('button', 'btn small', 'Yes, it’s complete'), no = el('button', 'btn secondary small', 'No, something is missing'); yes.type = no.type = 'button';
    const send = async complete => { yes.disabled = no.disabled = true; let res, d; try { res = await fetch(`/api/requests/${encodeURIComponent(r.id)}/verdict`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ k: key, complete, note: note.value }) }); d = await res.json(); } catch { d = { error: 'Could not send.' }; } if (!res?.ok) { msg.textContent = d.error; yes.disabled = no.disabled = false; return; } showDetail(r.id, key); };
    yes.addEventListener('click', () => send(true)); no.addEventListener('click', () => send(false));
    const row = el('div', 'score-actions'); row.append(yes, no); box.append(note, msg, row); return box;
  }

  // ---------- Form ----------
  function openForm() {
    const wrap = el('div', 'share-modal check-modal'); wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-labelledby', 'reqFormTitle');
    const panel = el('div', 'ask-dialog check-dialog');
    const close = el('button', 'share-close', '×'); close.type = 'button'; close.setAttribute('aria-label', 'Close');
    const opener = document.activeElement;
    const shut = () => { wrap.remove(); document.removeEventListener('keydown', onKey); opener?.focus?.(); };
    const onKey = e => { if (e.key === 'Escape') shut(); };
    close.addEventListener('click', shut); wrap.addEventListener('click', e => { if (e.target === wrap) shut(); }); document.addEventListener('keydown', onKey);
    const form = el('form', 'check-form'); form.noValidate = true;
    const h = el('h2', '', 'Ask for documents'); h.id = 'reqFormTitle';
    form.append(el('span', 'kicker', 'ACCESS TO INFORMATION ACT, 2016'), h);
    if (!data.offices.length) { form.append(el('p', 'score-error', 'No office can receive requests yet. An admin needs to add and switch on an office contact.')); panel.append(close, form); wrap.append(panel); document.body.append(wrap); return; }
    const office = el('select'); office.id = 'fOffice'; office.append(new Option('Choose the office', ''));
    for (const o of data.offices) office.append(new Option(`${name(o.name)}${o.constituency ? ` · ${o.constituency}` : ''}`, o.id));
    const hint = data.budgetHint;
    if (hint) { const m = data.offices.find(o => o.county === hint.county && (hint.level === 'ng-cdf' ? o.constituency === hint.area : !o.constituency)); if (m) office.value = m.id; }
    const lo = el('label', 'prob-field prob-wide', 'Which office holds the information?'); lo.append(office);
    const subject = el('input'); subject.maxLength = 140; subject.placeholder = 'e.g. Payment records for the Njoro aggregation park';
    const ls = el('label', 'prob-field prob-wide', 'Short title'); ls.append(subject);
    const details = el('textarea'); details.rows = 6; details.maxLength = 1500; details.setAttribute('aria-label', 'Exactly what you are asking for');
    details.placeholder = 'Say exactly which documents and which period, e.g. “Copies of the contract, payment vouchers and completion certificates for … in FY 2024/25.”';
    if (hint) {
      subject.value = `Spending records: ${hint.name}, FY ${hint.fy}`;
      details.value = `Please provide copies of the following records for the ${hint.name} (${hint.area}, ${hint.county}) for financial year ${hint.fy}:\n1. The list of projects and purchases funded, with the amount allocated and paid to each.\n2. The amounts released and spent, by quarter.\n3. The contracts, payment vouchers and completion certificates for each project.`;
    }
    const ld = el('label', 'prob-field prob-wide', 'Exactly what you are asking for (s.8: “sufficient particulars”)'); ld.append(details);
    const urgent = el('label', 'check-own'); const ub = el('input'); ub.type = 'checkbox'; urgent.append(ub, document.createTextNode(' This concerns someone’s life or liberty (48-hour deadline, s.9(2)). The reviewer will check this.'));
    const ok = el('label', 'check-own'); const ob = el('input'); ob.type = 'checkbox';
    ok.append(ob, document.createTextNode(` I understand the request is sent in the name of the site’s registered requester, a Kenyan citizen, and that the request and the reply will be public. It asks for public records, not personal information about private people.`));
    const err = el('p', 'score-error'); err.setAttribute('role', 'alert');
    const send = el('button', 'btn', 'Send for review'); send.type = 'submit';
    const actions = el('div', 'score-actions'); actions.append(send);
    const grid = el('div', 'prob-grid'); grid.append(lo, ls, ld);
    form.append(grid, urgent, ok, err, actions, el('p', 'fine-print', 'No fee to ask (s.12(1)). Copies may carry a fee of no more than their actual cost (s.12(2)). No account, ID or phone needed. You get a private link to follow the request.'));
    panel.append(close, form); wrap.append(panel); document.body.append(wrap); office.focus();
    form.addEventListener('submit', async e => {
      e.preventDefault(); err.textContent = '';
      if (!ob.checked) { err.textContent = 'Confirm that you understand how the request is sent and published.'; return; }
      send.disabled = true; send.textContent = 'Sending…';
      let res, d; try { res = await fetch('/api/requests', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ officeId: office.value, subject: subject.value, details: details.value, urgent: ub.checked, understood: true, budgetId: hint?.id }) }); d = await res.json(); } catch { d = { error: 'Could not send. Check your connection.' }; }
      if (!res?.ok) { err.textContent = d.error || 'Could not send.'; send.disabled = false; send.textContent = 'Send for review'; return; }
      const done = el('div', 'check-done'); const full = new URL(d.track, location.href).href;
      const lb = el('input', 'prob-link'); lb.readOnly = true; lb.value = full; lb.setAttribute('aria-label', 'Your private link');
      const copy = el('button', 'btn secondary small', 'Copy link'); copy.type = 'button'; copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(full); copy.textContent = 'Copied ✓'; } catch { lb.select(); } });
      const okb = el('button', 'btn', 'Done'); okb.type = 'button'; okb.addEventListener('click', shut);
      const row = el('div', 'score-actions'); row.append(okb);
      done.append(el('h3', '', 'Thank you. Your request is in.'), el('p', '', d.message), el('p', '', 'Save this private link to follow it and say whether the answer is complete:'), lb, copy, row);
      form.replaceWith(done); copy.focus();
    });
  }

  $('reqNew').addEventListener('click', openForm);
  $('rOffice').addEventListener('change', load); $('rStatus').addEventListener('change', load);
  await load();
  if (params.get('id')) showDetail(params.get('id'), params.get('k'));
  else if (params.has('new')) openForm();
})();
