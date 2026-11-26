// Leader photo (or initials) from the reviewed official directory, plus the public
// "Report a wrong name or photo" form. Used by the leaderboard and the scorecard page.
(() => {
  'use strict';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const TITLES = /^(hon|sen|dr|eng|amb|prof|he|mr|mrs|ms|cbs|egh|mbs|ogw|hsc|mp|mca|cs)$/;
  const key = s => String(s || '').replace(/^DEMO ONLY\s*[—-]\s*/i, '').toLowerCase().replace(/[’']/g, '').split(/[^a-z]+/).filter(w => w && !TITLES.test(w)).sort().join(' ');
  const clean = s => String(s || '').replace(/^DEMO ONLY\s*[—-]\s*/i, '');
  let directory = null;
  const load = () => directory ??= fetch('/api/directory').then(r => r.ok ? r.json() : { leaders: [] }).then(d => d.leaders || []).catch(() => []);
  const lowData = () => document.documentElement.classList.contains('low-data');

  /** A round photo or initials for a leader; fills in the photo once the directory loads. */
  function face(l, { large = false } = {}) {
    const box = el('span', `leader-face${large ? ' is-large' : ''}`);
    const initials = clean(l.leader).split(/\s+/).filter(w => w && !TITLES.test(w.toLowerCase().replace(/[^a-z]/g, ''))).slice(0, 2).map(w => w[0]).join('').toUpperCase();
    box.textContent = initials || '?'; box.setAttribute('aria-hidden', 'true');
    if (!lowData()) load().then(list => {
      const hit = list.find(d => d.photo && d.office === l.office && d.county === l.county && key(d.name) === key(l.leader));
      if (!hit) return;
      const img = el('img'); img.src = hit.photo; img.alt = `${l.office}, ${l.area || l.county}: ${hit.name}`; img.loading = 'lazy'; img.decoding = 'async'; img.width = large ? 84 : 52; img.height = large ? 84 : 52;
      img.addEventListener('load', () => { box.replaceChildren(img); box.removeAttribute('aria-hidden'); });
    });
    return box;
  }

  let modal = null;
  function report(l) {
    if (!modal) {
      modal = el('div', 'report-modal'); modal.hidden = true; modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('aria-labelledby', 'rpTitle');
      modal.innerHTML = `<form class="report-box" novalidate>
        <h2 id="rpTitle">Report a wrong name or photo</h2>
        <p class="subtle" id="rpWho"></p>
        <fieldset><legend class="subtle">What is wrong?</legend>
          <label><input type="radio" name="problem" value="name" checked> The name</label>
          <label><input type="radio" name="problem" value="photo"> The photo</label>
          <label><input type="radio" name="problem" value="both"> Both</label></fieldset>
        <label>Correct name (if you know it)<input name="suggestedName" maxlength="120" autocomplete="off"></label>
        <label>Official link that shows it (optional)<input name="sourceUrl" type="url" maxlength="500" placeholder="https://www.parliament.go.ke/..."></label>
        <label>Anything else (optional)<textarea name="note" rows="3" maxlength="400"></textarea></label>
        <p class="subtle">Nothing changes until a person checks it against the official source. We do not record who sent this.</p>
        <p class="auth-message" role="status"></p>
        <div class="row"><button type="button" class="btn secondary small" data-close>Close</button><button class="btn small">Send report</button></div></form>`;
      document.body.append(modal);
      const close = () => { modal.hidden = true; modal._opener?.focus(); };
      modal.addEventListener('click', e => { if (e.target === modal || e.target.closest('[data-close]')) close(); });
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden) close(); });
      modal.querySelector('form').addEventListener('submit', async e => {
        e.preventDefault(); const f = e.target, msg = f.querySelector('.auth-message'), btn = f.querySelector('.btn:not(.secondary)');
        const body = { ...modal._leader, ...Object.fromEntries(new FormData(f)) };
        btn.disabled = true; let r, d;
        try { r = await fetch('/api/directory/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); d = await r.json(); } catch { d = { error: 'Could not send. Check your connection.' }; }
        msg.className = `auth-message ${r?.ok ? 'success' : 'error'}`; msg.textContent = r?.ok ? d.message : d.error || 'Could not send.';
        if (!r?.ok) btn.disabled = false;
      });
    }
    const f = modal.querySelector('form'); f.reset(); f.querySelector('.auth-message').textContent = ''; f.querySelector('.btn:not(.secondary)').disabled = false;
    modal._leader = { office: l.office, county: l.county, area: l.area, leader: clean(l.leader) };
    modal.querySelector('#rpWho').textContent = `${clean(l.leader)} · ${l.office}, ${l.area || l.county}`;
    modal._opener = document.activeElement; modal.hidden = false; f.querySelector('input[name=problem]').focus();
  }
  function reportLink(l) {
    const b = el('button', 'report-link', 'Wrong name or photo?'); b.type = 'button';
    b.addEventListener('click', e => { e.stopPropagation(); report(l); });
    return b;
  }
  window.CKLeader = { face, report, reportLink };
})();
