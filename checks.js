// Residents verify projects: "Verify this project" button, what residents found, and their photos.
// Used by money.js (county / NG-CDF items) and national.js (national projects) through window.CKCheck.
(() => {
  'use strict';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const fmtDate = v => v ? new Date(v).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const TONE = { in_use: 'good', built_not_used: 'warning', under_way: 'info', stalled: 'serious', not_found: 'serious' };
  const ICON = { in_use: '✓', built_not_used: '▲', under_way: '•', stalled: '!', not_found: '?' };
  const key = (b, i) => `${b}:${i}`;
  let observations = {}, needed = 2, photosEnabled = true;
  const summaries = new Map();
  const widgets = new Map();
  const ready = fetch('/api/checks/summary').then(r => r.json()).then(d => {
    observations = d.observations || {}; needed = d.notFoundNeeded || 2; photosEnabled = d.photosEnabled !== false;
    for (const [k, v] of Object.entries(d.summaries || {})) summaries.set(k, v);
  }).catch(() => {});

  function chip(obs, text) { const c = el('span', `sig sig-${TONE[obs] || 'info'}`); c.append(el('i', '', ICON[obs] || '•'), document.createTextNode(text)); return c; }

  function summaryLine(s) {
    const line = el('div', 'check-line');
    if (!s || !s.total) { line.append(el('span', 'check-none', 'No resident has checked this yet.')); return line; }
    if (s.headline) line.append(chip(s.headline.observation, `Residents: ${s.headline.label.toLowerCase()}`));
    const parts = Object.entries(s.counts).filter(([k]) => k !== 'not_found').map(([k, n]) => `${n} ${observations[k]?.toLowerCase() || k}`);
    if (s.notFound.reports) parts.push(s.notFound.confirmed ? `${s.notFound.residents} could not find it` : `${s.notFound.residents} could not find it, needs ${s.notFound.needed - s.notFound.residents} more check${s.notFound.needed - s.notFound.residents === 1 ? '' : 's'}`);
    line.append(el('span', 'check-detail', `${s.total} check${s.total === 1 ? '' : 's'}: ${parts.join(' · ')}`));
    return line;
  }

  /** A widget showing what residents found, with "See photos" and "Verify this project". */
  function widget(target) {
    const box = el('div', 'check-widget');
    const k = key(target.budgetId, target.itemId);
    const draw = () => {
      const s = summaries.get(k);
      const actions = el('div', 'check-actions');
      if (s?.total) { const see = el('button', 'link-btn', `See photos (${s.total})`); see.type = 'button'; see.addEventListener('click', () => openGallery(target)); actions.append(see); }
      const verify = el('button', 'btn secondary small check-verify', 'Verify this project'); verify.type = 'button';
      verify.addEventListener('click', () => openForm(target)); actions.append(verify);
      box.replaceChildren(summaryLine(s), actions);
    };
    if (!widgets.has(k)) widgets.set(k, new Set()); widgets.get(k).add(draw);
    ready.then(draw); draw();
    return box;
  }

  // ---------- Dialog shell ----------
  function modal(labelledBy) {
    const wrap = el('div', 'share-modal check-modal'); wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-labelledby', labelledBy);
    const panel = el('div', 'ask-dialog check-dialog');
    const close = el('button', 'share-close', '×'); close.type = 'button'; close.setAttribute('aria-label', 'Close');
    const opener = document.activeElement;
    const shut = () => { wrap.remove(); document.removeEventListener('keydown', onKey); opener?.focus?.(); };
    const onKey = e => { if (e.key === 'Escape') shut(); };
    close.addEventListener('click', shut);
    wrap.addEventListener('click', e => { if (e.target === wrap) shut(); });
    document.addEventListener('keydown', onKey);
    panel.append(close); wrap.append(panel); document.body.append(wrap);
    return { panel, shut };
  }

  // ---------- Gallery ----------
  async function openGallery(target) {
    const { panel } = modal('checkGalleryTitle');
    const h = el('h2', '', 'What residents found'); h.id = 'checkGalleryTitle';
    panel.append(el('span', 'kicker', 'RESIDENT CHECKS'), h, el('p', 'subtle', `${target.title}${target.place ? ` · ${target.place}` : ''}`));
    const list = el('div', 'check-gallery'); list.append(el('p', 'subtle', 'Loading…')); panel.append(list);
    panel.querySelector('.share-close').focus();
    let d; try { d = await (await fetch(`/api/checks?budgetId=${encodeURIComponent(target.budgetId)}&itemId=${encodeURIComponent(target.itemId)}`)).json(); } catch { list.replaceChildren(el('p', 'subtle', 'Could not load the photos.')); return; }
    if (d.summary?.notFound?.reports && !d.summary.notFound.confirmed) panel.insertBefore(el('p', 'check-note', `“Could not find it” is shown as a finding only after ${d.summary.notFound.needed} different residents report it.`), list);
    list.replaceChildren(...(d.checks?.length ? d.checks.map(c => {
      const fig = el('figure', 'check-item');
      const img = el('img'); img.src = c.photo; img.alt = `Photo by a resident: ${c.label}`; img.loading = 'lazy';
      const cap = el('figcaption');
      const meta = el('div', 'check-meta'); meta.append(chip(c.observation, c.label));
      if (c.verifiedResident) meta.append(el('span', 'tag green', 'Verified resident'));
      if (c.demo) meta.append(el('span', 'tag', 'Demo'));
      cap.append(meta);
      if (c.note) cap.append(el('p', '', c.note));
      cap.append(el('small', 'subtle', `${c.takenAt ? `Photo dated ${fmtDate(c.takenAt)} · ` : ''}published ${fmtDate(c.publishedAt)}`));
      fig.append(img, cap); return fig;
    }) : [el('p', 'subtle', 'No published photos yet.')]));
    panel.append(el('p', 'fine-print', 'Photos are from residents and reviewed by a person before publishing; faces and number plates are blurred. A resident’s check is a question with evidence, not proof of wrongdoing.'));
  }

  // ---------- Form ----------
  async function shrink(file) {
    // Redraw on a canvas: fits within 1600 px and drops camera data (including GPS) before upload.
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
    let src = bmp, w, h;
    if (!src) { src = await new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error('That file is not a photo we can read.')); i.src = URL.createObjectURL(file); }); }
    w = src.width; h = src.height;
    const scale = Math.min(1, 1600 / Math.max(w, h));
    const c = document.createElement('canvas'); c.width = Math.round(w * scale); c.height = Math.round(h * scale);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    let q = 0.85, out = c.toDataURL('image/jpeg', q);
    while (out.length > 3_800_000 && q > 0.45) { q -= 0.1; out = c.toDataURL('image/jpeg', q); }
    return out;
  }

  async function openForm(target) {
    await ready;
    const { panel, shut } = modal('checkFormTitle');
    const form = el('form', 'check-form'); form.noValidate = true;
    const h = el('h2', '', 'Verify this project'); h.id = 'checkFormTitle';
    form.append(el('span', 'kicker', 'RESIDENTS VERIFY PROJECTS'), h, el('p', 'subtle', `${target.title}${target.place ? ` · ${target.place}` : ''}`));
    if (!photosEnabled) { form.append(el('p', 'score-error', 'Photo checks are not switched on for this site yet.')); panel.append(form); return; }

    const fs1 = el('fieldset', 'check-obs'); fs1.append(el('legend', '', '1. What did you see?'));
    for (const [k, label] of Object.entries(observations)) {
      const l = el('label', 'check-opt'); const r = el('input'); r.type = 'radio'; r.name = 'observation'; r.value = k; r.required = true;
      l.append(r, chip(k, label)); fs1.append(l);
    }
    const fs2 = el('fieldset', 'check-photo'); fs2.append(el('legend', '', '2. Add a photo you took'));
    const file = el('input'); file.type = 'file'; file.accept = 'image/jpeg,image/png,image/webp,image/heic,image/*'; file.id = 'checkFile';
    const fileLabel = el('label', 'btn secondary small check-file', 'Choose or take a photo'); fileLabel.htmlFor = 'checkFile';
    const preview = el('img', 'check-preview'); preview.alt = 'Your photo'; preview.hidden = true;
    fs2.append(file, fileLabel, preview, el('p', 'fine-print', 'For a place you can’t photograph, like a missing project, photograph the spot where it should be.'));

    const fs3 = el('fieldset', 'check-extra'); fs3.append(el('legend', '', '3. Optional'));
    const locBtn = el('button', 'link-btn', 'Add my location'); locBtn.type = 'button';
    const locMsg = el('span', 'subtle');
    let location = null;
    locBtn.addEventListener('click', () => {
      if (!navigator.geolocation) { locMsg.textContent = 'This browser cannot share a location.'; return; }
      locMsg.textContent = 'Finding your location…';
      navigator.geolocation.getCurrentPosition(p => { location = { lat: Math.round(p.coords.latitude * 1000) / 1000, lng: Math.round(p.coords.longitude * 1000) / 1000 }; locMsg.textContent = 'Location added, rounded to about 100 m. Only the reviewer sees it.'; locBtn.hidden = true; },
        () => { locMsg.textContent = 'Location not shared. That’s fine.'; }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
    });
    const locRow = el('div', 'check-loc'); locRow.append(locBtn, locMsg);
    const note = el('textarea'); note.rows = 3; note.maxLength = 400; note.placeholder = 'What you saw, e.g. “Roof finished, no doors yet, no workers on site.” Please don’t name private people.';
    note.setAttribute('aria-label', 'What you saw');
    fs3.append(locRow, note);

    const own = el('label', 'check-own'); const ownBox = el('input'); ownBox.type = 'checkbox';
    own.append(ownBox, document.createTextNode(' I took this photo myself, of this project.'));
    const err = el('p', 'score-error'); err.setAttribute('role', 'alert');
    const send = el('button', 'btn', 'Send for review'); send.type = 'submit';
    const actions = el('div', 'score-actions'); actions.append(send);
    form.append(fs1, fs2, fs3, own, err, actions,
      el('p', 'fine-print', 'A person checks every photo and blurs faces and number plates before it is published. Your location is never published. No ID or phone number needed. A check is a question with evidence, not an accusation.'));
    panel.append(form);
    fs1.querySelector('input')?.focus();

    let photoData = null, takenAt = null;
    file.addEventListener('change', async () => {
      err.textContent = ''; photoData = null; preview.hidden = true;
      const f = file.files?.[0]; if (!f) return;
      fileLabel.textContent = 'Preparing photo…';
      try { photoData = await shrink(f); takenAt = f.lastModified ? new Date(f.lastModified).toISOString() : null; preview.src = photoData; preview.hidden = false; fileLabel.textContent = 'Change photo'; }
      catch (e) { err.textContent = e.message || 'Could not read that photo. Try another.'; fileLabel.textContent = 'Choose or take a photo'; }
    });
    form.addEventListener('submit', async e => {
      e.preventDefault(); err.textContent = '';
      const obs = form.querySelector('input[name="observation"]:checked')?.value;
      if (!obs) { err.textContent = 'Choose what you saw.'; return; }
      if (!photoData) { err.textContent = 'Add a photo of the project.'; return; }
      if (!ownBox.checked) { err.textContent = 'Confirm that you took this photo yourself.'; return; }
      send.disabled = true; send.textContent = 'Sending…';
      let r, d; try { r = await fetch('/api/checks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ budgetId: target.budgetId, itemId: target.itemId, observation: obs, note: note.value, photo: photoData, takenAt, location, ownPhoto: true }) }); d = await r.json(); }
      catch { d = { error: 'Could not send. Check your connection and try again.' }; }
      if (!r?.ok) { err.textContent = d.error || 'Could not send.'; send.disabled = false; send.textContent = 'Send for review'; return; }
      const done = el('div', 'check-done');
      done.append(el('h3', '', 'Thank you.'), el('p', '', d.message));
      const ok = el('button', 'btn', 'Close'); ok.type = 'button'; ok.addEventListener('click', shut); done.append(ok);
      form.replaceWith(done); ok.focus();
    });
  }

  window.CKCheck = { widget, ready };
})();
