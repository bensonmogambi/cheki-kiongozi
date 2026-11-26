// Report a problem: list, office "days to fix", one report's timeline, the report form and fix confirmation.
(async () => {
  'use strict';
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const fmt = v => v ? new Date(v).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const name = s => String(s || '').replace(/^DEMO — /, '');
  const params = new URLSearchParams(location.search);
  const TONE = { open: 'warning', acknowledged: 'info', in_progress: 'info', fixed_claimed: 'info', fixed: 'good' };
  const ICON = { open: '!', acknowledged: '•', in_progress: '•', fixed_claimed: '?', fixed: '✓' };
  const EVENT = {
    published: 'Published after review', routed: 'Sent to the office', office_notified: 'Office emailed: the clock starts',
    office_acknowledged: 'Office: we have seen this', office_in_progress: 'Office: work has started', office_fixed_claimed: 'Office: fixed',
    office_not_ours: 'Office: not our office', resident_confirmed: 'Resident confirmed the fix', resident_disputed: 'Resident: not fixed',
    fix_unchallenged: 'Counted as fixed: nobody disputed it'
  };
  let areas = {}, data = null;
  const chip = p => { const c = el('span', `sig sig-${TONE[p.status] || 'info'}`); c.append(el('i', '', ICON[p.status] || '•'), document.createTextNode(p.statusLabel)); return c; };

  try { areas = (await (await fetch('assets/kenya-areas.json')).json()).counties; } catch {}
  for (const c of Object.keys(areas).sort()) $('pCounty').append(new Option(c, c));

  function fillChildren() {
    const c = $('pCounty').value, k = $('pConst').value;
    $('pConst').replaceChildren(new Option('All', '')); $('pWard').replaceChildren(new Option('All', ''));
    $('pConst').disabled = !c; $('pWard').disabled = true;
    if (c) for (const con of Object.keys(areas[c] || {}).sort()) $('pConst').append(new Option(con, con));
    if (k && areas[c]?.[k]) { $('pConst').value = k; $('pWard').disabled = false; for (const w of areas[c][k]) $('pWard').append(new Option(w, w)); }
  }

  async function load() {
    const q = new URLSearchParams();
    for (const [id, k] of [['pCounty', 'county'], ['pConst', 'constituency'], ['pWard', 'ward'], ['pStatus', 'status']]) if ($(id).value) q.set(k, $(id).value);
    try { data = await (await fetch('/api/problems?' + q)).json(); } catch { $('probList').replaceChildren(el('p', 'subtle', 'Could not load reports.')); return; }
    $('probDemo').hidden = !data.demoMode;
    document.querySelectorAll('[data-confirm-days]').forEach(n => { n.textContent = data.confirmDays; });
    if (data.coveredCounties.length) { $('probPilot').hidden = false; $('probPilot').textContent = `Offices reachable by email so far: ${data.coveredCounties.join(', ')}. Reports from other counties are published and wait until we have a verified contact for that office.`; }
    // Offices.
    const rows = $('probOffRows'); rows.replaceChildren();
    const offs = [...data.offices].sort((a, b) => b.told - a.told);
    if (!offs.length) { const tr = el('tr'); const td = el('td', 'subtle', 'No office in this area has a verified contact yet.'); td.colSpan = 6; tr.append(td); rows.append(tr); }
    for (const o of offs) {
      const tr = el('tr');
      const med = o.medianDaysToFix != null ? `${o.medianDaysToFix} days` : o.fixed ? `Needs ${data.minFixed} fixes` : '–';
      const nm = el('td'); nm.append(el('b', '', name(o.name)), el('small', '', ` ${o.level === 'constituency' ? `NG-CDF · ${o.constituency}` : `County · ${o.county}`}`));
      tr.append(nm, el('td', 'num', String(o.told)), el('td', 'num', String(o.fixed)), el('td', 'num', String(o.open)), el('td', 'num', med), el('td', `num ${o.unanswered ? 'is-alert' : ''}`, String(o.unanswered)));
      rows.append(tr);
    }
    // Reports.
    $('probListTitle').textContent = `Reports (${data.total})`;
    $('probList').replaceChildren(...(data.problems.length ? data.problems.map(card) : [el('p', 'subtle', 'No reports here yet. Be the first: use “Report a problem”.')]));
  }

  function card(p) {
    const a = el('article', 'prob-card');
    const top = el('div', 'prob-top'); top.append(el('span', 'board-office', `${p.categoryLabel} · ${p.ward}, ${p.constituency}${p.demo ? ' · demo' : ''}`), chip(p));
    const h = el('h3'); const link = el('a', '', p.place); link.href = `problems.html?id=${encodeURIComponent(p.id)}`; h.append(link);
    a.append(top, h, el('p', 'prob-desc', p.description));
    const meta = el('p', 'prob-meta');
    meta.textContent = !p.office ? 'Waiting for a verified office contact' : !p.officeTold ? `Going to ${name(p.office.name)} in the next daily email` : p.status === 'fixed' ? `Fixed by ${name(p.office.name)} in ${p.daysToFix} days` : `${name(p.office.name)} · ${p.daysOpen} days since emailed`;
    a.append(meta);
    if (p.photo) { const img = el('img', 'prob-thumb'); img.src = p.photo; img.alt = `Photo of the problem at ${p.place}`; img.loading = 'lazy'; a.prepend(img); a.classList.add('has-photo'); }
    return a;
  }

  // ---------- One report ----------
  async function showDetail(id, key) {
    $('probListView').hidden = true; const box = $('probDetail'); box.hidden = false; box.replaceChildren(el('p', 'subtle', 'Loading…'));
    let d; try { const r = await fetch(`/api/problems/${encodeURIComponent(id)}${key ? `?k=${encodeURIComponent(key)}` : ''}`); d = await r.json(); if (!r.ok) throw new Error(d.error); } catch (e) { box.replaceChildren(el('p', 'subtle', e.message || 'Could not load this report.')); return; }
    const p = d.problem; document.title = `${p.categoryLabel}: ${p.place} · Cheki Kiongozi`;
    const back = el('a', 'text-link', '← All reports'); back.href = 'problems.html';
    const head = el('div', 'prob-detail-head'); head.append(el('span', 'board-office', `${p.categoryLabel} · ${p.ward} ward, ${p.constituency}, ${p.county}${p.demo ? ' · demo' : ''}`), chip(p));
    box.replaceChildren(back, head, el('h2', 'prob-detail-title', p.place), el('p', 'prob-desc', p.description));
    if (d.isReporter && key) {
      const keep = el('div', 'sample-note');
      keep.append(el('b', '', 'This is your private link. '), document.createTextNode('Keep it to follow your report and confirm the fix. Anyone with the link can confirm as you.'));
      box.append(keep);
    }
    if (p.photo) { const img = el('img', 'prob-photo'); img.src = p.photo; img.alt = `Photo of the problem at ${p.place}`; box.append(img); }
    const facts = el('div', 'budget-figs');
    const fig = (l, v, cls) => { const f = el('div', `fig ${cls || ''}`); f.append(el('span', '', l), el('b', '', v)); return f; };
    facts.append(fig('Office', p.office ? name(p.office.name) : 'Not yet reachable'), fig('Emailed', p.officeTold ? fmt(p.notifiedAt) : 'Not yet'),
      p.status === 'fixed' ? fig('Days to fix', `${p.daysToFix}`) : fig('Days since emailed', p.daysOpen != null ? `${p.daysOpen}` : '–', p.daysOpen > 14 ? 'is-alert' : ''),
      fig('Fix disputed', String(p.disputes)));
    box.append(facts);

    if (p.status === 'fixed_claimed') box.append(confirmBlock(p, key, d.isReporter, d.confirmDays));

    const tl = el('ol', 'prob-timeline'); tl.setAttribute('aria-label', 'What has happened');
    for (const e of p.events) {
      const li = el('li', `by-${e.by} ev-${e.type}`);
      li.append(el('b', '', EVENT[e.type] || e.type), el('small', '', ` ${fmt(e.at)}${e.by === 'reporter' ? ' · the person who reported it' : ''}`));
      if (e.message && !['routed'].includes(e.type)) li.append(el('p', '', e.message));
      if (e.photo) { const img = el('img', 'prob-thumb'); img.src = e.photo; img.alt = 'Follow-up photo'; img.loading = 'lazy'; li.append(img); }
      tl.append(li);
    }
    const tlBox = el('section', 'panelbox'); tlBox.append(el('h3', 'section-title', 'What has happened'), tl); box.append(tlBox);
    box.append(el('p', 'fine-print', `A report is a request for a fix, not an accusation. An office can reply at any time; its reply appears here.`));
  }

  function confirmBlock(p, key, isReporter, days) {
    const box = el('section', 'panelbox prob-confirm');
    box.append(el('h3', 'section-title', 'Is it fixed?'), el('p', 'subtle', `The office says this is fixed. If you live nearby, please check. If nobody says otherwise within ${days} days, it counts as fixed.`));
    const note = el('textarea'); note.rows = 2; note.maxLength = 400; note.placeholder = 'Optional: what you saw'; note.setAttribute('aria-label', 'What you saw');
    const file = el('input'); file.type = 'file'; file.accept = 'image/*'; file.id = 'confirmFile';
    const fileLabel = el('label', 'link-btn', 'Add a photo (optional)'); fileLabel.htmlFor = 'confirmFile';
    const msg = el('p', 'score-error'); msg.setAttribute('role', 'alert');
    let photo = null;
    file.addEventListener('change', async () => { const f = file.files?.[0]; if (!f) return; fileLabel.textContent = 'Preparing…'; try { photo = await shrink(f); fileLabel.textContent = 'Photo added ✓'; } catch { fileLabel.textContent = 'Could not read that photo'; } });
    const yes = el('button', 'btn small', 'Yes, it’s fixed'), no = el('button', 'btn secondary small', 'No, still broken');
    for (const b of [yes, no]) b.type = 'button';
    const send = async fixed => {
      yes.disabled = no.disabled = true; msg.textContent = '';
      let r, d; try { r = await fetch(`/api/problems/${encodeURIComponent(p.id)}/confirm`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fixed, note: note.value, k: isReporter ? key : undefined, photo }) }); d = await r.json(); } catch { d = { error: 'Could not send. Check your connection.' }; }
      if (!r?.ok) { msg.textContent = d.error || 'Could not send.'; yes.disabled = no.disabled = false; return; }
      box.replaceChildren(el('p', 'ask-done', d.message + (photo ? ' Your photo will appear after review.' : '')));
      setTimeout(() => showDetail(p.id, key), 1800);
    };
    yes.addEventListener('click', () => send(true)); no.addEventListener('click', () => send(false));
    const row = el('div', 'score-actions'); row.append(yes, no);
    const ph = el('div', 'check-photo'); ph.append(file, fileLabel);
    box.append(note, ph, msg, row);
    return box;
  }

  // ---------- Report form ----------
  async function shrink(f) {
    const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
    const s = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    let q = 0.85, out = c.toDataURL('image/jpeg', q); while (out.length > 3_800_000 && q > 0.45) { q -= 0.1; out = c.toDataURL('image/jpeg', q); }
    return out;
  }

  function openForm() {
    const wrap = el('div', 'share-modal check-modal'); wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-labelledby', 'probFormTitle');
    const panel = el('div', 'ask-dialog check-dialog');
    const close = el('button', 'share-close', '×'); close.type = 'button'; close.setAttribute('aria-label', 'Close');
    const opener = document.activeElement;
    const shut = () => { wrap.remove(); document.removeEventListener('keydown', onKey); opener?.focus?.(); };
    const onKey = e => { if (e.key === 'Escape') shut(); };
    close.addEventListener('click', shut); wrap.addEventListener('click', e => { if (e.target === wrap) shut(); }); document.addEventListener('keydown', onKey);

    const form = el('form', 'check-form'); form.noValidate = true;
    const h = el('h2', '', 'Report a problem'); h.id = 'probFormTitle';
    form.append(el('span', 'kicker', 'GOES TO THE OFFICE RESPONSIBLE'), h);

    const f1 = el('fieldset', 'check-obs'); f1.append(el('legend', '', '1. What is the problem?'));
    for (const [k, label] of Object.entries(data?.categories || {})) {
      const l = el('label', 'check-opt'); const r = el('input'); r.type = 'radio'; r.name = 'category'; r.value = k; if (params.get('category') === k) r.checked = true;
      l.append(r, el('span', '', label)); f1.append(l);
    }
    const f2 = el('fieldset', 'prob-where'); f2.append(el('legend', '', '2. Where is it?'));
    const sel = (label, id) => { const l = el('label', 'prob-field', label); const s = el('select'); s.id = id; s.required = true; l.append(s); return [l, s]; };
    const [lc, sc] = sel('County', 'fCounty'), [lk, sk] = sel('Constituency', 'fConst'), [lw, sw] = sel('Ward', 'fWard');
    sc.append(new Option('Choose county', '')); for (const c of Object.keys(areas).sort()) sc.append(new Option(c, c));
    const refill = () => {
      sk.replaceChildren(new Option('Choose constituency', '')); sw.replaceChildren(new Option('Choose ward', ''));
      for (const k of Object.keys(areas[sc.value] || {}).sort()) sk.append(new Option(k, k));
    };
    sc.addEventListener('change', refill);
    sk.addEventListener('change', () => { sw.replaceChildren(new Option('Choose ward', '')); for (const w of areas[sc.value]?.[sk.value] || []) sw.append(new Option(w, w)); });
    const pre = $('pCounty').value || params.get('county') || '';
    if (pre && areas[pre]) { sc.value = pre; refill(); if ($('pConst').value) { sk.value = $('pConst').value; sk.dispatchEvent(new Event('change')); if ($('pWard').value) sw.value = $('pWard').value; } }
    const place = el('input'); place.maxLength = 160; place.placeholder = 'e.g. Njoro–Mau Narok road, near the market junction';
    const lp = el('label', 'prob-field prob-wide', 'Exactly where'); lp.append(place);
    const grid = el('div', 'prob-grid'); grid.append(lc, lk, lw, lp); f2.append(grid);
    const locBtn = el('button', 'link-btn', 'I’m at the spot: add the location'); locBtn.type = 'button';
    const locMsg = el('span', 'subtle'); let geo = null;
    locBtn.addEventListener('click', () => {
      if (!navigator.geolocation) { locMsg.textContent = 'This browser cannot share a location.'; return; }
      locMsg.textContent = 'Finding the location…';
      navigator.geolocation.getCurrentPosition(pos => { geo = { lat: Math.round(pos.coords.latitude * 1000) / 1000, lng: Math.round(pos.coords.longitude * 1000) / 1000 }; locMsg.textContent = 'Location added, rounded to about 100 m. Only the office and the reviewer see it.'; locBtn.hidden = true; },
        () => { locMsg.textContent = 'Location not shared. That’s fine.'; }, { timeout: 15000, maximumAge: 600000 });
    });
    const lr = el('div', 'check-loc'); lr.append(locBtn, locMsg); f2.append(lr);

    const f3 = el('fieldset'); f3.append(el('legend', '', '3. Describe it'));
    const desc = el('textarea'); desc.rows = 3; desc.maxLength = 600; desc.placeholder = 'What’s wrong and since when, e.g. “Four streetlights out for two weeks; the road is dark at night.” Please don’t name private people.'; desc.setAttribute('aria-label', 'Describe the problem');
    const file = el('input'); file.type = 'file'; file.accept = 'image/*'; file.id = 'probFile';
    const fileLabel = el('label', 'btn secondary small check-file', 'Add a photo (optional)'); fileLabel.htmlFor = 'probFile';
    const preview = el('img', 'check-preview'); preview.alt = 'Your photo'; preview.hidden = true;
    let photo = null;
    file.addEventListener('change', async () => { const f = file.files?.[0]; if (!f) return; fileLabel.textContent = 'Preparing photo…'; try { photo = await shrink(f); preview.src = photo; preview.hidden = false; fileLabel.textContent = 'Change photo'; } catch { fileLabel.textContent = 'Could not read that photo'; } });
    const ph = el('div', 'check-photo'); ph.append(file, fileLabel, preview);
    f3.append(desc, ph);

    const own = el('label', 'check-own'); const ownBox = el('input'); ownBox.type = 'checkbox';
    own.append(ownBox, document.createTextNode(' This is a public problem. It doesn’t accuse or name a private person.'));
    const err = el('p', 'score-error'); err.setAttribute('role', 'alert');
    const send = el('button', 'btn', 'Send report'); send.type = 'submit';
    const actions = el('div', 'score-actions'); actions.append(send);
    form.append(f1, f2, f3, own, err, actions, el('p', 'fine-print', 'A person checks every report and blurs faces and number plates before publishing. No account, ID or phone number needed. You get a private link to follow it.'));
    panel.append(close, form); wrap.append(panel); document.body.append(wrap);
    (form.querySelector('input[name="category"]:checked') || form.querySelector('input[name="category"]'))?.focus();

    form.addEventListener('submit', async e => {
      e.preventDefault(); err.textContent = '';
      const category = form.querySelector('input[name="category"]:checked')?.value;
      if (!category) { err.textContent = 'Choose what kind of problem it is.'; return; }
      if (!ownBox.checked) { err.textContent = 'Confirm that this is a public problem.'; return; }
      send.disabled = true; send.textContent = 'Sending…';
      let r, d; try { r = await fetch('/api/problems', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ category, county: sc.value, constituency: sk.value, ward: sw.value, place: place.value, description: desc.value, photo, location: geo, publicProblem: true }) }); d = await r.json(); }
      catch { d = { error: 'Could not send. Check your connection and try again.' }; }
      if (!r?.ok) { err.textContent = d.error || 'Could not send.'; send.disabled = false; send.textContent = 'Send report'; return; }
      const done = el('div', 'check-done');
      const link = new URL(d.track, location.href).href;
      const linkBox = el('input', 'prob-link'); linkBox.readOnly = true; linkBox.value = link; linkBox.setAttribute('aria-label', 'Your private link');
      const copy = el('button', 'btn secondary small', 'Copy link'); copy.type = 'button';
      copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(link); copy.textContent = 'Copied ✓'; } catch { linkBox.select(); } });
      const ok = el('button', 'btn', 'Done'); ok.type = 'button'; ok.addEventListener('click', shut);
      done.append(el('h3', '', 'Thank you. Your report is in.'), el('p', '', d.message), el('p', '', 'Save this private link. You’ll need it to follow your report and confirm the fix:'), linkBox, copy, el('div', 'score-actions'));
      done.lastChild.append(ok);
      form.replaceWith(done); copy.focus();
    });
  }

  $('probReport').addEventListener('click', openForm);
  $('pCounty').addEventListener('change', () => { $('pConst').value = ''; fillChildren(); load(); });
  $('pConst').addEventListener('change', () => { const c = $('pConst').value; fillChildren(); $('pConst').value = c; load(); });
  $('pWard').addEventListener('change', load); $('pStatus').addEventListener('change', load);
  if (params.get('county') && areas[params.get('county')]) { $('pCounty').value = params.get('county'); fillChildren(); }
  await load();
  if (params.get('id')) showDetail(params.get('id'), params.get('k'));
  else if (params.has('report')) openForm();
})();
