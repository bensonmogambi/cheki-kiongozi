// Admin: review information requests before they are sent, record replies that arrive by email or post,
// and send transferred requests on to the right office.
(() => {
  'use strict';
  const list = document.getElementById('rqList'); if (!list) return;
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const fmt = v => v ? new Date(v).toLocaleDateString() : '–';
  const name = s => String(s || '').replace(/^DEMO — /, '');
  let filter = 'pending';
  const post = async (id, body) => { const r = await fetch(`/api/admin/requests/${id}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Could not save.'); return d; };
  const GROUPS = { pending: r => r.status === 'pending', open: r => ['approved', 'awaiting', 'extended', 'transferred', 'overdue'].includes(r.status), closed: r => ['answered', 'partial', 'refused', 'withdrawn'].includes(r.status), rejected: r => r.status === 'rejected' };

  function officeSelect(d, value) { const s = el('select'); s.setAttribute('aria-label', 'Office'); s.append(new Option('Choose office…', '')); for (const o of d.offices) s.append(new Option(`${name(o.name)}${o.active ? '' : ' (switched off)'}`, o.id)); s.value = value || ''; return s; }

  function row(r, d) {
    const card = el('article', 'pc-card pc-published rq-card');
    const side = el('div', 'pc-side');
    const tags = el('div', 'pc-tags'); tags.append(el('span', `tag ${r.status === 'pending' ? 'gold' : ['overdue', 'refused', 'rejected'].includes(r.status) ? 'red' : 'green'}`, r.status === 'pending' ? 'Waiting for review' : r.statusLabel || r.status));
    if (r.urgent) tags.append(el('span', 'tag red', 'Claims life or liberty: 48 h'));
    if (r.demo) tags.append(el('span', 'tag', 'Demo'));
    side.append(tags);
    const msg = el('p', 'auth-message'); msg.setAttribute('role', 'status');
    const fail = e => { msg.className = 'auth-message error'; msg.textContent = e.message; };
    if (r.status === 'pending') {
      const subject = el('input'); subject.value = r.subject; subject.maxLength = 140; subject.setAttribute('aria-label', 'Title');
      const details = el('textarea'); details.value = r.details; details.rows = 6; details.maxLength = 1500; details.setAttribute('aria-label', 'Details');
      const off = officeSelect(d, r.officeId);
      const urg = el('label', 'pc-confirm'); const ub = el('input'); ub.type = 'checkbox'; ub.checked = r.urgent; urg.append(ub, document.createTextNode(' Genuinely concerns someone’s life or liberty (48-hour deadline)'));
      const edits = el('div', 'pr-edits'); edits.append(el('label', '', 'Title'), subject, el('label', '', 'What is asked for (remove personal information about private people)'), details, el('label', '', 'Send to'), off, urg);
      const ok = el('label', 'pc-confirm'); const ob = el('input'); ob.type = 'checkbox'; ok.append(ob, document.createTextNode(' It asks for public records, names no private person, and makes no accusation.'));
      const approve = el('button', 'btn small', 'Approve and send'); approve.type = 'button'; approve.disabled = true;
      ob.addEventListener('change', () => { approve.disabled = !ob.checked; });
      approve.addEventListener('click', async () => { approve.disabled = true; try { const res = await post(r.id, { action: 'approve', subject: subject.value, details: details.value, officeId: off.value, urgent: ub.checked }); msg.className = 'auth-message success'; msg.textContent = res.email === 'sent' ? 'Sent.' : `Approved. The email is waiting in “Daily emails to offices”: ${res.reason || 'send it from there.'}`; setTimeout(load, 1200); window.CKOutboxReload?.(); } catch (e) { fail(e); approve.disabled = false; } });
      const why = el('select'); why.setAttribute('aria-label', 'Reason for not sending'); why.append(new Option('Don’t send because…', '')); for (const [k, v] of Object.entries(d.rejectReasons)) why.append(new Option(v, k));
      const rej = el('button', 'link-btn pc-reject', 'Don’t send'); rej.type = 'button';
      rej.addEventListener('click', async () => { if (!why.value) return fail(new Error('Choose a reason.')); try { await post(r.id, { action: 'reject', reason: why.value }); load(); } catch (e) { fail(e); } });
      const decide = el('div', 'pc-decide'); decide.append(ok, approve, why, rej);
      side.append(edits, decide, msg);
    } else {
      side.append(el('h3', '', r.subject), el('p', 'subtle', `To ${name(r.office?.name || r.transferredFrom?.name || '–')} · sent ${fmt(r.sentAt)} · due ${fmt(r.dueAt)}${r.extensionDays ? ` (extended ${r.extensionDays} days)` : ''}`));
      if (r.rejectReason) side.append(el('p', 'subtle', `Not sent: ${d.rejectReasons[r.rejectReason] || r.rejectReason}`));
      if (r.status === 'transferred') {
        const off = officeSelect(d, ''); const go = el('button', 'btn secondary small', 'Send to this office'); go.type = 'button';
        go.addEventListener('click', async () => { try { await post(r.id, { action: 'route', officeId: off.value }); load(); window.CKOutboxReload?.(); } catch (e) { fail(e); } });
        const t = el('div', 'pc-tools'); t.append(off, go); side.append(el('p', 'subtle', `The office said: “${[...r.events].reverse().find(e => e.type === 'office_transferred')?.message || ''}”`), t);
      }
      if (['awaiting', 'extended', 'overdue'].includes(r.status)) {
        // A reply that came by email or post: record it so the public page is complete.
        const det = el('details', 'rq-record'); det.append(el('summary', '', 'Record a reply that came by email or post'));
        const sel = el('select'); sel.setAttribute('aria-label', 'Reply type'); for (const [k, v] of Object.entries(d.actions)) sel.append(new Option(v, k));
        const m = el('textarea'); m.rows = 3; m.placeholder = 'What the office said'; m.setAttribute('aria-label', 'What the office said');
        const links = el('textarea'); links.rows = 2; links.placeholder = 'Links to the documents you published (https), one per line'; links.setAttribute('aria-label', 'Links');
        const days = el('input'); days.type = 'number'; days.min = '1'; days.max = '14'; days.value = '14'; days.setAttribute('aria-label', 'Extension days');
        const save = el('button', 'btn small', 'Record reply'); save.type = 'button';
        save.addEventListener('click', async () => { try { await post(r.id, { action: 'record', reply: sel.value, message: m.value, links: links.value.split(/\s+/).filter(Boolean), extensionDays: Number(days.value) }); load(); } catch (e) { fail(e); } });
        det.append(el('div', 'pr-edits'), msg); det.firstChild.nextSibling.append(el('label', '', 'Reply'), sel, el('label', '', 'Message'), m, el('label', '', 'Document links'), links, el('label', '', 'Extension days (only for an extension)'), days, save);
        const wd = el('button', 'link-btn pc-reject', 'Withdraw request'); wd.type = 'button';
        wd.addEventListener('click', async () => { if (!window.confirm('Withdraw this request? It will be marked withdrawn on the public page.')) return; try { await post(r.id, { action: 'withdraw' }); load(); } catch (e) { fail(e); } });
        side.append(det, wd);
      }
      const view = el('a', 'text-link', 'Open public page ↗'); view.href = `/requests?id=${r.id}`; view.target = '_blank'; side.append(view, msg);
    }
    card.append(side);
    return card;
  }

  async function load() {
    let d; try { const res = await fetch('/api/admin/requests', { credentials: 'same-origin' }); if (!res.ok) throw 0; d = await res.json(); } catch { list.textContent = 'Could not load requests.'; return; }
    $('rqRequester').textContent = d.requester ? `Requests are made in the name of: ${d.requester}.` : 'Requests can be approved, but they will wait in the outbox until REQUESTS_REQUESTER_NAME is set to the Kenyan citizen the requests are made by. The Act gives the right to citizens (s.4).';
    $('rqRequester').className = `sample-note ${d.requester ? '' : 'ob-warn'}`;
    for (const b of document.querySelectorAll('[data-rq-filter]')) { const k = b.dataset.rqFilter; b.textContent = `${{ pending: 'Waiting', open: 'Open', closed: 'Decided', rejected: 'Not sent' }[k]} (${d.requests.filter(GROUPS[k]).length})`; b.setAttribute('aria-pressed', String(k === filter)); }
    $('rqCount').textContent = `${d.requests.filter(GROUPS.pending).length} waiting · ${d.requests.filter(r => r.status === 'overdue').length} overdue`;
    const shown = d.requests.filter(GROUPS[filter]);
    list.replaceChildren(...(shown.length ? shown.map(r => row(r, d)) : [el('p', 'subtle', filter === 'pending' ? 'Nothing is waiting for review.' : 'None.')]));
  }
  for (const b of document.querySelectorAll('[data-rq-filter]')) b.addEventListener('click', () => { filter = b.dataset.rqFilter; load(); });
  load();
})();
