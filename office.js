// Office reply page: reached from the private link in the daily email. No account needed.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const fmt = v => v ? new Date(v).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const name = s => String(s || '').replace(/^DEMO — /, '');
  // Keep the private link out of the address bar after reading it, so it isn't shown on screen-shares.
  // It is kept for this browser tab only, so a refresh still works.
  let token = new URLSearchParams(location.search).get('t') || '';
  try { if (token) sessionStorage.setItem('ck-office-t', token); else token = sessionStorage.getItem('ck-office-t') || ''; } catch {}
  if (new URLSearchParams(location.search).has('t')) history.replaceState(null, '', '/office');
  const HINT = { acknowledged: 'Optional: what happens next', in_progress: 'Optional: what is being done and by when', fixed_claimed: 'Required: what was done', not_ours: 'Required: which office handles this' };

  function render(d) {
    $('offName').textContent = name(d.office.name);
    document.title = `${name(d.office.name)} · Cheki Kiongozi`;
    $('offDays').textContent = d.confirmDays;
    const s = d.stats, k = $('offStats'); k.hidden = false; k.replaceChildren();
    const kpi = (l, v, cls) => { const x = el('div', `kpi ${cls || ''}`); x.append(el('span', '', l), el('b', '', v)); k.append(x); };
    kpi('Reports sent to you', String(s.told)); kpi('Fixed', String(s.fixed)); kpi('Not fixed yet', String(s.open));
    kpi('Median days to fix', s.medianDaysToFix != null ? `${s.medianDaysToFix}` : '–'); kpi('No reply after 7 days', String(s.unanswered), s.unanswered ? 'kpi-alert' : '');
    renderRequests(d);
    const list = $('offList');
    list.replaceChildren(...(d.problems.length ? d.problems.map(p => card(p, d.actions)) : [el('p', 'subtle', 'No reports for your office right now.')]));
  }

  const RHINT = { acknowledged: 'Optional: when you expect to decide', extended: 'Required: why more time is needed (large amount of information, or consultations)', answered: 'Optional: a note. Add links to the documents below.', partial: 'Required: what was withheld and why (s.9(4)(c))', refused: 'Required: the reasons, including why the information is exempt (s.9(4)(c))', transferred: 'Required: which public body holds the information' };
  function renderRequests(d) {
    const box = $('offReqBox'); box.hidden = !d.requests?.length; if (!d.requests?.length) return;
    $('offReqs').replaceChildren(...d.requests.map(r => {
      const a = el('article', 'prob-card prob-office');
      a.append(el('span', 'board-office', `${r.statusLabel}${r.urgent ? ' · life or liberty: 48 hours' : ''}`), el('h3', '', r.subject), el('p', 'prob-desc req-details', r.details));
      a.append(el('p', 'prob-meta', `Received ${fmt(r.sentAt)} · decision due ${fmt(r.dueAt)}${r.daysLeft != null ? ` · ${r.daysLeft} day${r.daysLeft === 1 ? '' : 's'} left` : ''}`));
      if (!r.mine || !['awaiting', 'extended'].includes(r.status)) return a;
      const form = el('form', 'office-reply'); form.noValidate = true;
      const choice = el('div', 'office-choices');
      for (const [k, label] of Object.entries(d.requestActions)) { if (k === 'extended' && r.extensionDays) continue; const l = el('label', 'check-opt'); const i = el('input'); i.type = 'radio'; i.name = `ra-${r.id}`; i.value = k; l.append(i, el('span', '', label)); choice.append(l); }
      const msg = el('textarea'); msg.rows = 3; msg.maxLength = 2000; msg.placeholder = 'Choose a reply first'; msg.setAttribute('aria-label', 'Your reply');
      const links = el('textarea'); links.rows = 2; links.placeholder = 'Links to the documents (https), one per line'; links.setAttribute('aria-label', 'Links to documents'); links.hidden = true;
      const days = el('input'); days.type = 'number'; days.min = '1'; days.max = '14'; days.value = '14'; days.setAttribute('aria-label', 'Extra days (1 to 14)'); const dl = el('label', 'prob-field', 'Extra days (1–14)'); dl.append(days); dl.hidden = true;
      choice.addEventListener('change', () => { const v = form.querySelector('input:checked')?.value; msg.placeholder = RHINT[v] || ''; links.hidden = !['answered', 'partial'].includes(v); dl.hidden = v !== 'extended'; });
      const err = el('p', 'score-error'); err.setAttribute('role', 'alert');
      const send = el('button', 'btn small', 'Post reply'); send.type = 'submit';
      form.append(choice, dl, msg, links, err, send);
      form.addEventListener('submit', async e => {
        e.preventDefault(); err.textContent = '';
        const action = form.querySelector('input:checked')?.value; if (!action) { err.textContent = 'Choose a reply.'; return; }
        send.disabled = true;
        let res, out; try { res = await fetch('/api/office', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: token, requestId: r.id, action, message: msg.value, links: links.value.split(/\s+/).filter(Boolean), extensionDays: Number(days.value) }) }); out = await res.json(); } catch { out = { error: 'Could not send. Check your connection.' }; }
        if (!res?.ok) { err.textContent = out.error || 'Could not send.'; send.disabled = false; return; }
        render(out);
      });
      a.append(form); return a;
    }));
  }

  function card(p, actions) {
    const a = el('article', 'prob-card prob-office');
    a.append(el('span', 'board-office', `${p.categoryLabel} · ${p.ward} ward, ${p.constituency} · ${p.statusLabel}`), el('h3', '', p.place), el('p', 'prob-desc', p.description));
    const meta = el('p', 'prob-meta', `Emailed ${fmt(p.notifiedAt)}${p.status === 'fixed' ? ` · fixed in ${p.daysToFix} days` : ` · ${p.daysOpen} days ago`}`);
    a.append(meta);
    if (p.location) { const m = el('a', 'text-link', 'Open the location on a map ↗'); m.href = `https://www.openstreetmap.org/?mlat=${p.location.lat}&mlon=${p.location.lng}#map=17/${p.location.lat}/${p.location.lng}`; m.target = '_blank'; m.rel = 'noopener noreferrer'; a.append(m); }
    if (p.photo) { const img = el('img', 'prob-thumb'); img.src = p.photo; img.alt = 'Photo from the resident'; img.loading = 'lazy'; a.append(img); }
    const last = [...p.events].reverse().find(e => e.by === 'office' || e.by === 'reporter' || e.by === 'resident');
    if (last) a.append(el('p', 'subtle', `Latest: ${last.by === 'office' ? 'your office' : 'a resident'} on ${fmt(last.at)}${last.message ? ` — “${last.message}”` : ''}`));
    if (p.status === 'fixed') return a;
    if (p.status === 'fixed_claimed') { a.append(el('p', 'check-note', 'You marked this fixed. Residents can confirm or dispute it.')); return a; }

    const form = el('form', 'office-reply'); form.noValidate = true;
    const choice = el('div', 'office-choices'); choice.setAttribute('role', 'radiogroup'); choice.setAttribute('aria-label', 'Your reply');
    for (const [k, label] of Object.entries(actions)) {
      if (k === p.status) continue;
      const l = el('label', 'check-opt'); const r = el('input'); r.type = 'radio'; r.name = `act-${p.id}`; r.value = k; l.append(r, el('span', '', label)); choice.append(l);
    }
    const msg = el('textarea'); msg.rows = 2; msg.maxLength = 800; msg.placeholder = 'Choose a reply first'; msg.setAttribute('aria-label', 'Message to residents');
    choice.addEventListener('change', () => { msg.placeholder = HINT[form.querySelector('input:checked')?.value] || ''; });
    const err = el('p', 'score-error'); err.setAttribute('role', 'alert');
    const send = el('button', 'btn small', 'Post reply'); send.type = 'submit';
    form.append(choice, msg, err, send);
    form.addEventListener('submit', async e => {
      e.preventDefault(); err.textContent = '';
      const action = form.querySelector('input:checked')?.value; if (!action) { err.textContent = 'Choose a reply.'; return; }
      send.disabled = true;
      let r, d; try { r = await fetch('/api/office', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: token, problemId: p.id, action, message: msg.value }) }); d = await r.json(); } catch { d = { error: 'Could not send. Check your connection.' }; }
      if (!r?.ok) { err.textContent = d.error || 'Could not send.'; send.disabled = false; return; }
      render(d);
    });
    a.append(form);
    return a;
  }

  (async () => {
    if (!token) { $('offList').replaceChildren(el('p', 'subtle', 'Open this page from the link in your office’s email.')); return; }
    let r, d; try { r = await fetch(`/api/office?t=${encodeURIComponent(token)}`); d = await r.json(); } catch { d = { error: 'Could not load. Check your connection.' }; }
    if (!r?.ok) { $('offList').replaceChildren(el('p', 'subtle', d.error || 'This link is not valid.')); return; }
    render(d);
  })();
})();
