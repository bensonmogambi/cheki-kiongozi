// Leaderboard: one card per graded leader, with filters and a share button.
(async () => {
  'use strict';
  const $ = id => document.getElementById(id);
  const grid = $('leaderBoard'); if (!grid) return;
  const LABELS = { roads:'Roads', water:'Water', health:'Health', education:'Education', jobs:'Jobs', corruption:'Integrity', availability:'Availability' };
  const SHORT = { 'Woman Representative':'Woman Rep', 'NG-CDF Fund Manager':'NG-CDF Manager' };
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  let leaders = [];
  const DIRECTORY_OFFICES = new Set(['Governor', 'Senator', 'Woman Representative', 'MP', 'MCA']);

  try {
    const [r, i] = await Promise.all([fetch('/api/results'), fetch('/api/insights')]);
    const results = r.ok ? await r.json() : { eligibleLeaders:[] }, insights = i.ok ? await i.json() : { leaders:[] };
    leaders = (results.eligibleLeaders || []).map(l => {
      const rich = (insights.leaders || []).find(x => x.office === l.office && x.leader.toLowerCase() === l.leader.toLowerCase() && x.area === l.area);
      return { ...l, focus:rich?.focus || [], categories:rich ? Object.fromEntries(rich.categories.map(c => [c.key, c.score])) : l.categoryScores || {}, demo:/^DEMO ONLY/.test(l.leader) };
    });
  } catch { grid.replaceChildren(el('p', 'subtle', 'Could not load leaders. Refresh to try again.')); return; }

  const compact = !$('boardCounty');
  if ($('boardLeaders')) $('boardLeaders').textContent = String(leaders.length);
  const fill = (select, values) => { for (const v of [...new Set(values)].filter(Boolean).sort()) select.append(new Option(v, v)); };
  if (!compact) { fill($('boardCounty'), leaders.map(l => l.county)); fill($('boardOffice'), leaders.map(l => l.office)); }

  function card(l) {
    const a = el('article', 'board-card');
    const top = el('div', 'board-top');
    const grade = el('div', 'board-grade'); grade.dataset.letter = l.letter || ''; grade.append(el('b', '', l.letter || l.score.toFixed(1)), el('small', '', `${l.score.toFixed(1)}/10`));
    const who = el('div', 'board-who');
    who.append(el('span', 'board-office', `${SHORT[l.office] || l.office} · ${l.area}`), el('h3', '', l.leader.replace(/^DEMO ONLY — /, '')), el('span', 'board-meta', `${l.voteCount} residents · FY ${l.fy}${l.demo ? ' · demo' : ''}`));
    top.append(grade, who);
    if (window.CKLeader) top.append(window.CKLeader.face(l));
    const bar = el('div', 'board-bar-track'); const fillBar = el('i'); fillBar.style.width = `${l.score * 10}%`; bar.append(fillBar);
    a.append(top, bar);
    if (l.focus.length) { const f = el('p', 'board-focus'); f.append(el('span', '', 'Focus next:'), document.createTextNode(` ${l.focus.slice(0, 2).map(k => LABELS[k]).join(', ')}`)); a.append(f); }
    const actions = el('div', 'board-actions');
    const open = el('a', 'btn secondary small', 'Scorecard →'); open.href = `scorecard.html?office=${encodeURIComponent(l.office)}&leader=${encodeURIComponent(l.leader)}&fy=${encodeURIComponent(l.fy)}&county=${encodeURIComponent(l.county)}`;
    const share = el('button', 'btn small', 'Share card'); share.type = 'button';
    share.addEventListener('click', () => window.CKShare.open({ kind:'public', leader:l.leader, office:l.office, area:l.area, county:l.county, fy:l.fy, score:l.score, letter:l.letter, voteCount:l.voteCount, categories:l.categories, focus:l.focus, demo:l.demo }));
    actions.append(open, share); a.append(actions);
    if (window.CKLeader && DIRECTORY_OFFICES.has(l.office)) a.append(window.CKLeader.reportLink(l));
    // The whole card opens the scorecard; the buttons keep their own actions.
    a.classList.add('is-clickable');
    a.addEventListener('click', e => { if (!e.target.closest('a,button')) location.href = open.href; });
    return a;
  }
  // Trending strip: two identical groups scrolled right-to-left forever; the second copy is hidden from assistive tech.
  function marquee(list) {
    grid.classList.add('marquee'); grid.classList.remove('board-grid');
    const track = el('div', 'marquee-track');
    const group = clone => { const g = el('div', 'marquee-group'); for (const l of list) { const c = card(l); if (clone) { c.setAttribute('aria-hidden', 'true'); c.querySelectorAll('a,button').forEach(x => x.tabIndex = -1); } g.append(c); } return g; };
    track.append(group(false), group(true));
    track.style.setProperty('--marquee-duration', `${Math.max(30, list.length * 10)}s`);
    grid.replaceChildren(track);
  }
  function render() {
    if (compact) {
      const top = [...leaders].sort((a, b) => b.voteCount - a.voteCount).slice(0, Number(grid.dataset.limit || 12));
      if (!top.length) { grid.closest('section')?.setAttribute('hidden', ''); return; }
      if (grid.dataset.marquee !== undefined) marquee(top); else grid.replaceChildren(...top.map(card));
      grid.removeAttribute('aria-busy'); return;
    }
    const c = $('boardCounty').value, o = $('boardOffice').value, q = $('boardSearch').value.trim().toLowerCase(), sort = $('boardSort').value;
    const list = leaders.filter(l => (!c || l.county === c) && (!o || l.office === o) && (!q || l.leader.toLowerCase().includes(q)));
    list.sort((a, b) => sort === 'score-asc' ? a.score - b.score : sort === 'votes' ? b.voteCount - a.voteCount : b.score - a.score);
    grid.replaceChildren();
    if (!list.length) {
      const empty = el('div', 'board-empty');
      empty.append(el('p', '', leaders.length ? 'No leaders match these filters.' : 'No leader has enough reviewed scores for a public grade yet.'));
      const cta = el('a', 'btn', 'Be the first to score a leader →'); cta.href = 'vote.html'; empty.append(cta);
      grid.append(empty); return;
    }
    for (const l of list) grid.append(card(l));
  }
  if (!compact) { ['boardCounty', 'boardOffice', 'boardSort'].forEach(id => $(id).addEventListener('change', render)); $('boardSearch').addEventListener('input', render); }
  render();
})();
