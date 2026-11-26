// Admin: review residents' project checks. Blur faces and number plates, then publish or reject.
(() => {
  'use strict';
  const list = document.getElementById('pcList'); if (!list) return;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const when = v => v ? new Date(v).toLocaleString() : '–';
  let reasons = {}, filter = 'pending';

  async function post(id, body) {
    const r = await fetch(`/api/admin/checks/${id}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Could not save.'); return d;
  }

  /** Photo with a drag-to-mark layer. Returns { node, boxes(), clear(), setSrc() }. */
  function blurEditor(src) {
    const wrap = el('div', 'pc-photo');
    const img = el('img'); img.src = src; img.alt = 'Resident photo'; img.draggable = false;
    const layer = el('div', 'pc-layer'); layer.setAttribute('aria-hidden', 'true');
    wrap.append(img, layer);
    let boxes = [], start = null, live = null;
    const frac = e => { const r = layer.getBoundingClientRect(); return { x: Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1), y: Math.min(Math.max((e.clientY - r.top) / r.height, 0), 1) }; };
    const place = (node, b) => Object.assign(node.style, { left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` });
    layer.addEventListener('pointerdown', e => { e.preventDefault(); layer.setPointerCapture(e.pointerId); start = frac(e); live = el('i', 'pc-box'); layer.append(live); });
    layer.addEventListener('pointermove', e => { if (!start) return; const p = frac(e); place(live, { x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) }); });
    layer.addEventListener('pointerup', e => {
      if (!start) return; const p = frac(e);
      const b = { x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) };
      if (b.w > 0.01 && b.h > 0.01) { boxes.push(b); place(live, b); } else live.remove();
      start = null; live = null; wrap.dispatchEvent(new Event('boxes'));
    });
    return { node: wrap, boxes: () => boxes, clear: () => { boxes = []; layer.replaceChildren(); wrap.dispatchEvent(new Event('boxes')); }, setSrc: s => { img.src = s; } };
  }
  window.CKBlurEditor = blurEditor; // also used by admin-problems.js

  function row(c) {
    const card = el('article', `pc-card pc-${c.review}`);
    const info = el('div', 'pc-info');
    const status = { pending: ['gold', 'Waiting for review'], published: ['green', 'Published'], rejected: ['red', 'Rejected'] }[c.review];
    const tags = el('div', 'pc-tags'); tags.append(el('span', `tag ${status[0]}`, status[1]), el('span', 'tag', c.label));
    tags.append(el('span', `tag ${c.verifiedResident ? 'green' : ''}`, c.verifiedResident ? 'Verified resident' : 'Not verified'));
    if (c.demo) tags.append(el('span', 'tag', 'Demo'));
    info.append(tags, el('h3', '', c.target ? c.target.title.replace(/^DEMO — /, '') : 'Project no longer listed'));
    if (c.target) info.append(el('p', 'subtle', `${c.target.fund.replace(/^DEMO ONLY — /, '')}${c.target.place ? ` · ${c.target.place}` : ''}`));
    if (c.note) info.append(el('p', 'pc-note', `“${c.note}”`));
    const facts = el('dl', 'pc-facts');
    const fact = (k, v) => facts.append(el('dt', '', k), el('dd', '', v));
    fact('Sent', when(c.createdAt));
    fact('Photo date', c.takenAt ? `${when(c.takenAt)} (from the phone; can be wrong)` : 'Not given');
    fact('Location', c.location ? `${c.location.lat}, ${c.location.lng} (about 100 m; deleted when you decide)` : c.review === 'pending' ? 'Not shared' : 'Deleted after review');
    fact('Same sender', c.reporterChecks > 1 ? `${c.reporterChecks} checks in total` : 'First check');
    if (c.blurred) fact('Blurred', `${c.blurred} area${c.blurred === 1 ? '' : 's'}`);
    if (c.rejectReason) fact('Reason', c.rejectReason);
    info.append(facts);

    const msg = el('p', 'auth-message'); msg.setAttribute('role', 'status');
    const fail = e => { msg.className = 'auth-message error'; msg.textContent = e.message; };
    if (c.review === 'pending') {
      const ed = blurEditor(c.photo);
      const help = el('p', 'subtle', 'Drag a box over every face, child, number plate or house number, then press “Blur marked areas”. Repeat if needed.');
      const blurBtn = el('button', 'btn secondary small', 'Blur marked areas'); blurBtn.type = 'button'; blurBtn.disabled = true;
      const clearBtn = el('button', 'link-btn', 'Clear boxes'); clearBtn.type = 'button';
      ed.node.addEventListener('boxes', () => { blurBtn.disabled = !ed.boxes().length; blurBtn.textContent = ed.boxes().length ? `Blur ${ed.boxes().length} marked area${ed.boxes().length === 1 ? '' : 's'}` : 'Blur marked areas'; });
      clearBtn.addEventListener('click', ed.clear);
      blurBtn.addEventListener('click', async () => {
        blurBtn.disabled = true; msg.className = 'auth-message'; msg.textContent = 'Blurring…';
        try { const d = await post(c.id, { action: 'blur', boxes: ed.boxes() }); ed.setSrc(d.photo); c.photo = d.photo; ed.clear(); msg.className = 'auth-message success'; msg.textContent = `Blurred. ${d.blurred} area${d.blurred === 1 ? '' : 's'} so far. Check the photo again.`; }
        catch (e) { fail(e); blurBtn.disabled = false; }
      });
      const tools = el('div', 'pc-tools'); tools.append(blurBtn, clearBtn);

      const confirm = el('label', 'pc-confirm'); const box = el('input'); box.type = 'checkbox';
      confirm.append(box, document.createTextNode(' I checked the whole photo: no face, child, number plate or house number can be recognised.'));
      const publish = el('button', 'btn small', 'Publish'); publish.type = 'button'; publish.disabled = true;
      box.addEventListener('change', () => { publish.disabled = !box.checked; });
      publish.addEventListener('click', async () => { publish.disabled = true; try { await post(c.id, { action: 'publish', facesChecked: true }); load(); } catch (e) { fail(e); publish.disabled = false; } });
      const why = el('select'); why.setAttribute('aria-label', 'Reason for rejecting'); why.append(new Option('Reject because…', ''));
      for (const [k, v] of Object.entries(reasons)) why.append(new Option(v, k));
      const reject = el('button', 'link-btn pc-reject', 'Reject'); reject.type = 'button';
      reject.addEventListener('click', async () => { if (!why.value) { fail(new Error('Choose why it is rejected.')); why.focus(); return; } try { await post(c.id, { action: 'reject', reason: why.value }); load(); } catch (e) { fail(e); } });
      const decide = el('div', 'pc-decide'); decide.append(confirm, publish, why, reject);
      card.append(ed.node, el('div', 'pc-side')); card.lastChild.append(info, help, tools, decide, msg);
    } else {
      const img = el('img', 'pc-thumb'); img.src = c.photo; img.alt = 'Resident photo'; img.loading = 'lazy';
      const side = el('div', 'pc-side'); side.append(info);
      if (c.review === 'published') {
        const withdraw = el('button', 'link-btn pc-reject', 'Withdraw from the site'); withdraw.type = 'button';
        withdraw.addEventListener('click', async () => { if (!window.confirm('Withdraw this photo from the public site?')) return; try { await post(c.id, { action: 'withdraw', reason: 'unsafe' }); load(); } catch (e) { fail(e); } });
        side.append(withdraw, msg);
      }
      card.append(c.review === 'rejected' ? el('div', 'pc-thumb pc-gone', 'Photo deleted') : img, side);
    }
    return card;
  }

  async function load() {
    let d; try { const r = await fetch('/api/admin/checks', { credentials: 'same-origin' }); if (!r.ok) { list.textContent = 'Sign in as an admin to review checks.'; return; } d = await r.json(); }
    catch { list.textContent = 'Could not load resident checks.'; return; }
    reasons = d.rejectReasons || {};
    const n = s => d.checks.filter(c => c.review === s).length;
    document.getElementById('pcCount').textContent = `${n('pending')} waiting · ${n('published')} published`;
    for (const b of document.querySelectorAll('[data-pc-filter]')) { const k = b.dataset.pcFilter; b.textContent = `${{ pending: 'Waiting', published: 'Published', rejected: 'Rejected' }[k]} (${n(k)})`; b.setAttribute('aria-pressed', String(k === filter)); }
    const shown = d.checks.filter(c => c.review === filter);
    list.replaceChildren(...(shown.length ? shown.map(row) : [el('p', 'subtle', filter === 'pending' ? 'Nothing is waiting for review.' : 'None yet.')]));
  }
  for (const b of document.querySelectorAll('[data-pc-filter]')) b.addEventListener('click', () => { filter = b.dataset.pcFilter; load(); });
  load();
})();
