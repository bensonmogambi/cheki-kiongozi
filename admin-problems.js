// Admin: review problem reports, keep office contacts verified, and run the daily email outbox.
(() => {
  'use strict';
  const qList = document.getElementById('prList'); if (!qList) return;
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const when = v => v ? new Date(v).toLocaleString() : '–';
  const name = s => String(s || '').replace(/^DEMO — /, '');
  let areas = {}, cats = {}, offices = [], filter = 'pending';
  const post = async (url, body) => { const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Could not save.'); return d; };
  const say = (node, text, ok) => { node.className = `auth-message ${ok ? 'success' : 'error'}`; node.textContent = text; };

  // ---------------- Review queue ----------------
  function reviewCard(p, d) {
    const card = el('article', `pc-card pc-${p.status === 'pending' ? 'pending' : 'published'}`);
    const side = el('div', 'pc-side');
    const tags = el('div', 'pc-tags'); tags.append(el('span', `tag ${p.status === 'pending' ? 'gold' : p.status === 'rejected' ? 'red' : 'green'}`, p.statusLabel || p.status), el('span', 'tag', p.categoryLabel));
    if (p.misrouted) tags.append(el('span', 'tag red', 'Office says: not ours'));
    if (p.demo) tags.append(el('span', 'tag', 'Demo'));
    side.append(tags, el('h3', '', p.place), el('p', 'subtle', `${p.ward} ward · ${p.constituency} · ${p.county}`), el('p', 'pc-note', `“${p.description}”`));
    const facts = el('dl', 'pc-facts'); const fact = (k, v) => facts.append(el('dt', '', k), el('dd', '', v));
    fact('Sent', when(p.createdAt)); fact('Location', p.location ? `${p.location.lat}, ${p.location.lng} (about 100 m; the office sees it)` : 'Not shared');
    fact('Office', p.office ? name(p.office.name) : 'No verified office yet'); if (p.officeTold) fact('Emailed', when(p.notifiedAt));
    side.append(facts);
    const msg = el('p', 'auth-message'); msg.setAttribute('role', 'status');
    const officeSel = () => { const s = el('select'); s.setAttribute('aria-label', 'Office'); s.append(new Option('Choose office…', '')); for (const o of d.offices.filter(o => o.active)) s.append(new Option(name(o.name), o.id)); return s; };

    if (p.status === 'pending') {
      let ed = null;
      if (p.photo && window.CKBlurEditor) {
        ed = window.CKBlurEditor(p.photo);
        const blurBtn = el('button', 'btn secondary small', 'Blur marked areas'); blurBtn.type = 'button'; blurBtn.disabled = true;
        ed.node.addEventListener('boxes', () => { blurBtn.disabled = !ed.boxes().length; });
        blurBtn.addEventListener('click', async () => { blurBtn.disabled = true; try { const r = await post(`/api/admin/problems/${p.id}`, { action: 'blur', boxes: ed.boxes() }); ed.setSrc(r.photo); ed.clear(); say(msg, 'Blurred. Check the photo again.', true); } catch (e) { say(msg, e.message); } });
        const rm = el('button', 'link-btn pc-reject', 'Remove the photo'); rm.type = 'button';
        rm.addEventListener('click', async () => { try { await post(`/api/admin/problems/${p.id}`, { action: 'remove_photo' }); load(); } catch (e) { say(msg, e.message); } });
        const tools = el('div', 'pc-tools'); tools.append(blurBtn, rm); side.append(el('p', 'subtle', 'Drag boxes over faces, children, number plates and house numbers, then blur.'), tools);
      }
      // Light edits before publishing: fix the category, tidy the place or description.
      const cat = el('select'); cat.setAttribute('aria-label', 'Category'); for (const [k, v] of Object.entries(d.categories)) cat.append(new Option(v, k)); cat.value = p.category;
      const place = el('input'); place.value = p.place; place.setAttribute('aria-label', 'Place'); place.maxLength = 160;
      const desc = el('textarea'); desc.value = p.description; desc.rows = 3; desc.maxLength = 600; desc.setAttribute('aria-label', 'Description');
      const off = officeSel(); off.value = p.suggested || '';
      const edits = el('div', 'pr-edits'); edits.append(el('label', '', 'Category'), cat, el('label', '', 'Place'), place, el('label', '', 'Description (remove any names of private people)'), desc, el('label', '', 'Send to'), off);
      if (!p.suggested) edits.append(el('p', 'subtle', 'No verified office for this yet. It will be published and wait until one is added.'));
      const confirm = el('label', 'pc-confirm'); const box = el('input'); box.type = 'checkbox';
      confirm.append(box, document.createTextNode(p.photo ? ' The text names no private person, and nothing recognisable remains in the photo.' : ' The text names no private person and makes no accusation.'));
      const publish = el('button', 'btn small', 'Publish'); publish.type = 'button'; publish.disabled = true;
      box.addEventListener('change', () => { publish.disabled = !box.checked; });
      publish.addEventListener('click', async () => { publish.disabled = true; try { await post(`/api/admin/problems/${p.id}`, { action: 'publish', facesChecked: true, category: cat.value, place: place.value, description: desc.value, officeId: off.value || undefined }); load(); loadOutbox(); } catch (e) { say(msg, e.message); publish.disabled = false; } });
      const why = el('select'); why.setAttribute('aria-label', 'Reason for not publishing'); why.append(new Option('Don’t publish because…', '')); for (const [k, v] of Object.entries(d.rejectReasons)) why.append(new Option(v, k));
      const reject = el('button', 'link-btn pc-reject', 'Don’t publish'); reject.type = 'button';
      reject.addEventListener('click', async () => { if (!why.value) { say(msg, 'Choose a reason.'); return; } try { await post(`/api/admin/problems/${p.id}`, { action: 'reject', reason: why.value }); load(); } catch (e) { say(msg, e.message); } });
      const decide = el('div', 'pc-decide'); decide.append(confirm, publish, why, reject);
      side.append(edits, decide, msg);
      card.append(ed ? ed.node : el('div', 'pc-thumb pc-gone', 'No photo'), side);
    } else {
      if (p.photo) { const img = el('img', 'pc-thumb'); img.src = p.photo; img.alt = ''; card.append(img); } else card.append(el('div', 'pc-thumb pc-gone', 'No photo'));
      if (['open', 'acknowledged', 'in_progress', 'fixed_claimed'].includes(p.status)) {
        const off = officeSel(); const go = el('button', 'btn secondary small', 'Send to this office'); go.type = 'button';
        go.addEventListener('click', async () => { if (!off.value) return say(msg, 'Choose an office.'); try { await post(`/api/admin/problems/${p.id}`, { action: 'route', officeId: off.value }); load(); } catch (e) { say(msg, e.message); } });
        const row = el('div', 'pc-tools'); row.append(off, go); side.append(row);
      }
      for (const ph of p.pendingPhotos || []) {
        const fig = el('div', 'pr-followup'); const img = el('img', 'pc-thumb'); img.src = ph; img.alt = 'Follow-up photo from a resident';
        const ok = el('button', 'btn small', 'Publish follow-up photo'), no = el('button', 'link-btn pc-reject', 'Remove'); ok.type = no.type = 'button';
        ok.addEventListener('click', async () => { if (!window.confirm('Nothing recognisable (faces, plates, house numbers) in this photo?')) return; try { await post(`/api/admin/problems/${p.id}`, { action: 'approve_photo', photo: ph, facesChecked: true }); load(); } catch (e) { say(msg, e.message); } });
        no.addEventListener('click', async () => { try { await post(`/api/admin/problems/${p.id}`, { action: 'drop_photo', photo: ph }); load(); } catch (e) { say(msg, e.message); } });
        fig.append(img, ok, no); side.append(fig);
      }
      const view = el('a', 'text-link', 'Open public page ↗'); view.href = `/problems?id=${p.id}`; side.append(view, msg);
      card.append(side);
    }
    return card;
  }

  async function load() {
    let d; try { const r = await fetch('/api/admin/problems', { credentials: 'same-origin' }); if (!r.ok) throw 0; d = await r.json(); } catch { qList.textContent = 'Could not load reports.'; return; }
    cats = d.categories; offices = d.offices;
    const groups = { pending: p => p.status === 'pending', open: p => ['open', 'acknowledged', 'in_progress', 'fixed_claimed'].includes(p.status), fixed: p => p.status === 'fixed', rejected: p => p.status === 'rejected' };
    for (const b of document.querySelectorAll('[data-pr-filter]')) { const k = b.dataset.prFilter; b.textContent = `${{ pending: 'Waiting', open: 'Open', fixed: 'Fixed', rejected: 'Not published' }[k]} (${d.problems.filter(groups[k]).length})`; b.setAttribute('aria-pressed', String(k === filter)); }
    $('prCount').textContent = `${d.problems.filter(groups.pending).length} waiting · ${d.problems.filter(p => p.misrouted).length} need a new office`;
    const shown = d.problems.filter(groups[filter]).sort((a, b) => (b.misrouted ? 1 : 0) - (a.misrouted ? 1 : 0));
    qList.replaceChildren(...(shown.length ? shown.map(p => reviewCard(p, d)) : [el('p', 'subtle', filter === 'pending' ? 'Nothing is waiting for review.' : 'None.')]));
  }
  for (const b of document.querySelectorAll('[data-pr-filter]')) b.addEventListener('click', () => { filter = b.dataset.prFilter; load(); });

  // ---------------- Office contacts ----------------
  const form = $('ofForm');
  function fillOfficeForm() {
    const c = form.county.value, level = form.level.value;
    form.constituency.replaceChildren(new Option('Choose constituency', ''));
    for (const k of Object.keys(areas[c] || {}).sort()) form.constituency.append(new Option(k, k));
    form.constituency.closest('label').hidden = level !== 'constituency';
    const box = $('ofCovers'); box.replaceChildren();
    for (const [k, v] of Object.entries(cats)) { if (v.level !== level) continue; const l = el('label', 'pr-cover'); const i = el('input'); i.type = 'checkbox'; i.name = 'covers'; i.value = k; l.append(i, document.createTextNode(' ' + v.label)); box.append(l); }
  }
  async function loadOffices() {
    let d; try { d = await (await fetch('/api/admin/offices', { credentials: 'same-origin' })).json(); } catch { return; }
    cats = d.categories; fillOfficeForm();
    const list = $('ofList'); list.replaceChildren();
    if (!d.offices.length) list.append(el('p', 'subtle', 'No offices yet. Add the pilot county’s offices above.'));
    for (const o of d.offices) {
      const row = el('article', `pr-office ${o.active === false ? 'is-off' : ''}`);
      const info = el('div');
      info.append(el('b', '', name(o.name)), el('p', 'subtle', `${o.level === 'constituency' ? `NG-CDF · ${o.constituency}` : 'County'} · ${o.county} · ${o.email}${o.active === false ? ' · switched off' : ''}`),
        el('p', 'subtle', `Handles: ${o.covers.map(c => cats[c]?.label || c).join(', ')}`), el('p', 'subtle', `Sent ${o.stats.told} · fixed ${o.stats.fixed} · not fixed ${o.stats.open}${o.stats.medianDaysToFix != null ? ` · median ${o.stats.medianDaysToFix} days` : ''}`));
      const src = el('a', 'text-link', 'Where the email is published ↗'); src.href = o.sourceUrl; src.target = '_blank'; src.rel = 'noopener noreferrer'; info.append(src);
      const acts = el('div', 'pr-office-acts');
      const copy = el('button', 'btn secondary small', 'Copy reply link'); copy.type = 'button';
      copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(o.replyLink); copy.textContent = 'Copied ✓'; } catch { window.prompt('Reply link', o.replyLink); } });
      const edit = el('button', 'link-btn', 'Edit'); edit.type = 'button';
      edit.addEventListener('click', () => { form.oid.value = o.id; form.oname.value = o.name; form.level.value = o.level; form.county.value = o.county; fillOfficeForm(); form.constituency.value = o.constituency || ''; form.email.value = o.email; form.sourceUrl.value = o.sourceUrl; for (const i of form.querySelectorAll('[name=covers]')) i.checked = o.covers.includes(i.value); $('ofSave').textContent = 'Save changes'; form.scrollIntoView({ block: 'center' }); });
      const rot = el('button', 'link-btn', 'New reply link'); rot.type = 'button';
      rot.addEventListener('click', async () => { if (!window.confirm('Make a new reply link? The old link stops working.')) return; await post(`/api/admin/offices/${o.id}`, { action: 'rotate' }); loadOffices(); });
      const tog = el('button', 'link-btn pc-reject', o.active === false ? 'Switch on' : 'Switch off'); tog.type = 'button';
      tog.addEventListener('click', async () => { await post(`/api/admin/offices/${o.id}`, { action: o.active === false ? 'activate' : 'deactivate' }); loadOffices(); load(); });
      acts.append(copy, edit, rot, tog); row.append(info, acts); list.append(row);
    }
  }
  form.addEventListener('change', e => { if (e.target.name === 'county' || e.target.name === 'level') fillOfficeForm(); });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const body = { id: form.oid.value || undefined, name: form.oname.value, level: form.level.value, county: form.county.value, constituency: form.constituency.value, email: form.email.value, sourceUrl: form.sourceUrl.value, covers: [...form.querySelectorAll('[name=covers]:checked')].map(i => i.value) };
    try { const r = await post('/api/admin/offices', body); say($('ofMsg'), `Saved.${r.routed ? ` ${r.routed} waiting report${r.routed === 1 ? '' : 's'} now go to this office.` : ''}`, true); form.reset(); form.oid.value = ''; $('ofSave').textContent = 'Add office'; fillOfficeForm(); loadOffices(); load(); }
    catch (err) { say($('ofMsg'), err.message); }
  });

  // ---------------- Outbox ----------------
  async function loadOutbox() {
    let d; try { d = await (await fetch('/api/admin/outbox', { credentials: 'same-origin' })).json(); } catch { return; }
    $('obStatus').textContent = d.mail.sending ? `Email connected (${d.mail.provider}). Summaries go out daily from ${d.digestHour}:00 East Africa Time.` : `${d.mail.reason} Until then, summaries wait here: copy one into your own email, send it, then press “I sent this myself”.`;
    $('obStatus').className = `sample-note ${d.mail.sending ? '' : 'ob-warn'}`;
    const list = $('obList'); list.replaceChildren();
    if (!d.items.length) list.append(el('p', 'subtle', 'No emails yet.'));
    for (const m of d.items) {
      const row = el('details', 'ob-item');
      const sum = el('summary');
      const label = { preview: ['gold', 'Not sent: waiting for you'], sent: ['green', 'Sent'], delivered_by_hand: ['green', 'Sent by hand'], failed: ['red', 'Failed'] }[m.status] || ['', m.status];
      sum.append(el('span', `tag ${label[0]}`, label[1]), el('b', '', ` ${m.subject}`), el('span', 'subtle', ` · to ${m.to} · ${when(m.sentAt || m.createdAt)}`));
      row.append(sum);
      const pre = el('pre', 'ob-text', `To: ${m.to}\nSubject: ${m.subject}\n\n${m.text}`); row.append(pre);
      const acts = el('div', 'pc-tools'); const msg = el('p', 'auth-message');
      if (['preview', 'failed'].includes(m.status)) {
        const copy = el('button', 'btn secondary small', 'Copy email'); copy.type = 'button';
        copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(m.text); copy.textContent = 'Copied ✓'; } catch {} });
        const hand = el('button', 'btn small', 'I sent this myself'); hand.type = 'button';
        hand.addEventListener('click', async () => { if (!window.confirm(`Did you email this to ${m.to}? The office’s clock starts now.`)) return; try { await post(`/api/admin/outbox/${m.id}`, { action: 'delivered_by_hand' }); loadOutbox(); load(); } catch (e) { say(msg, e.message); } });
        acts.append(copy, hand);
        if (d.mail.sending) { const send = el('button', 'btn small', 'Send now'); send.type = 'button'; send.addEventListener('click', async () => { try { await post(`/api/admin/outbox/${m.id}`, { action: 'send' }); loadOutbox(); load(); } catch (e) { say(msg, e.message); } }); acts.append(send); }
        if (m.error) acts.append(el('span', 'subtle', m.error));
      }
      row.append(acts, msg); list.append(row);
    }
  }
  window.CKOutboxReload = loadOutbox; // admin-requests.js refreshes the outbox after approving a request
  $('obPrepare').addEventListener('click', async () => {
    try { const r = await post('/api/admin/outbox/prepare', {}); say($('obMsg'), r.message || `${r.made} email${r.made === 1 ? '' : 's'} prepared${r.sent ? `, ${r.sent} sent` : ''}.`, true); loadOutbox(); load(); }
    catch (e) { say($('obMsg'), e.message); }
  });

  (async () => {
    try { areas = (await (await fetch('assets/kenya-areas.json')).json()).counties; } catch {}
    for (const c of Object.keys(areas).sort()) form.county.append(new Option(c, c));
    form.county.value = 'Nakuru';
    await loadOffices(); load(); loadOutbox();
  })();
})();
