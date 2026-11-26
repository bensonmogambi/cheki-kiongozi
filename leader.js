// Leader scorecard page: grade, category bars vs office average, focus areas,
// money vs results, sourced records and the share card.
(async () => {
  'use strict';
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const office = params.get('office') || '', leaderName = params.get('leader') || '', fy = params.get('fy') || '', county = params.get('county') || '';
  const LABELS = { roads:'Roads & transport', water:'Water & sanitation', health:'Health', education:'Education & bursaries', jobs:'Jobs & youth', corruption:'Integrity', availability:'Availability & listening' };
  const ORDER = Object.keys(LABELS);
  const OFFICE_PLURAL = { 'Woman Representative':'Woman Reps', 'NG-CDF Fund Manager':'NG-CDF Managers' };
  const SIGNAL = {
    'money-not-felt':{ label:'Money not felt', icon:'!', cls:'sig-serious' },
    'underfunded-need':{ label:'Under-funded need', icon:'▲', cls:'sig-warning' },
    'money-showing-results':{ label:'Money showing results', icon:'✓', cls:'sig-good' }
  };
  const ksh = n => n == null ? 'Not published yet' : n >= 1e9 ? `KSh ${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `KSh ${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1)}M` : `KSh ${Math.round(n).toLocaleString()}`;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const same = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();

  let insights = null, results = null;
  try { const [a, b] = await Promise.all([fetch('/api/insights' + (fy ? `?fy=${encodeURIComponent(fy)}` : '')), fetch('/api/results')]); if (a.ok) insights = await a.json(); if (b.ok) results = await b.json(); } catch {}

  const matches = l => same(l.office, office) && (!leaderName || same(l.leader, leaderName)) && (!county || same(l.county, county));
  const rich = insights?.leaders?.find(matches);
  const basic = results?.eligibleLeaders?.find(matches);
  const L = rich || basic;
  const displayName = (L?.leader || leaderName || `${office} scorecard`);
  document.title = `${displayName.replace(/^DEMO ONLY — /, '')} · Cheki Kiongozi`;
  $('leaderName').textContent = displayName.replace(/^DEMO ONLY — /, '');
  const scoreHref = `vote.html?office=${encodeURIComponent(office)}${leaderName ? `&leader=${encodeURIComponent(leaderName)}` : ''}${L?.county ? `&county=${encodeURIComponent(L.county)}` : ''}#score`;
  $('scoreLeader').href = scoreHref;

  if (results && typeof window.renderPublicReports === 'function') {
    const place = L || { county, area:'' };
    const local = (results.reports || []).filter(r => r.office === office && (!place.county || r.county === place.county) && (!place.area || place.areaType === 'county' || r.area === place.area));
    window.renderPublicReports(local, 'publicRecords', office, '');
  }

  if (!L) {
    $('leaderMeta').textContent = office ? `${office}${county ? ` · ${county}` : ''}` : 'Choose a leader from the leaderboard.';
    $('leaderGrade').querySelector('b').textContent = '–';
    const empty = $('leaderEmpty'); empty.hidden = false;
    empty.textContent = 'Not enough reviewed scores yet for a public grade. Be one of the first residents to score this leader.';
    $('catBars').replaceChildren(el('li', 'subtle', 'Category scores appear once enough residents have scored.'));
    $('focusList').replaceChildren(el('li', 'subtle', 'Focus areas appear with the first public grade.'));
    return;
  }

  const demo = /^DEMO ONLY/.test(L.leader) || Boolean(insights?.demoMode && /DEMO/.test(L.leader));
  $('leaderKicker').textContent = `PEOPLE’S SCORECARD · FY ${L.fy}${demo ? ' · DEMO DATA' : ''}`;
  $('leaderMeta').textContent = [L.office, L.area, L.county && L.area !== `${L.county} County` && L.area !== L.county ? L.county : ''].filter(Boolean).join(' · ');
  // Official photo (or initials) and the public "wrong name or photo" report.
  if (window.CKLeader && ['Governor', 'Senator', 'Woman Representative', 'MP', 'MCA'].includes(L.office)) {
    const h1 = $('leaderName'), row = document.createElement('div'); row.className = 'leader-id';
    h1.before(row); row.append(window.CKLeader.face(L, { large: true }), h1);
    $('leaderMeta').append(document.createTextNode(' · '), window.CKLeader.reportLink(L));
  }
  $('leaderGrade').querySelector('b').textContent = L.letter || L.score?.toFixed(1) || '–';
  $('leaderGrade').dataset.letter = L.letter || '';
  $('leaderScore').textContent = L.score != null ? L.score.toFixed(1) : '–';
  $('leaderVotes').textContent = String(L.voteCount);

  // Rank among holders of the same office with a public grade.
  const peers = (insights?.leaders || []).filter(p => p.office === L.office).sort((a, b) => b.score - a.score);
  const rankIdx = peers.findIndex(p => same(p.leader, L.leader) && p.area === L.area);
  if (rankIdx >= 0 && peers.length > 1) { $('leaderRank').textContent = `#${rankIdx + 1}`; $('leaderRankLabel').textContent = `of ${peers.length} ${OFFICE_PLURAL[L.office] || `${L.office}s`}`; }
  else { $('leaderRank').parentElement.hidden = true; }
  $('peerLabel').textContent = `${OFFICE_PLURAL[L.office] || `${L.office}s`} average`;

  // Category bars.
  const cats = rich ? rich.categories : ORDER.filter(k => L.categoryScores?.[k] != null).map(k => ({ key:k, label:LABELS[k], score:L.categoryScores[k], peerScore:null, responses:null }));
  const focusSet = new Set(rich?.focus?.slice(0, 2) || []);
  const bars = $('catBars'); bars.replaceChildren();
  for (const c of cats.sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key))) {
    const li = el('li', focusSet.has(c.key) ? 'is-focus' : '');
    const name = el('span', 'cat-name', c.label || LABELS[c.key]);
    const track = el('span', 'cat-track'); const fill = el('i'); fill.style.width = `${c.score * 10}%`; track.append(fill);
    if (c.peerScore != null) { const tick = el('b', 'cat-peer'); tick.style.left = `${c.peerScore * 10}%`; track.append(tick); }
    const val = el('span', 'cat-val', c.score.toFixed(1));
    const tip = `${c.label || LABELS[c.key]}: ${c.score.toFixed(1)}/10${c.responses ? ` from ${c.responses} residents` : ''}${c.peerScore != null ? ` · office average ${c.peerScore.toFixed(1)}` : ''}`;
    li.title = tip; li.setAttribute('aria-label', tip);
    li.append(name, track, val); bars.append(li);
  }

  // Focus next.
  const focus = $('focusList'); focus.replaceChildren();
  if (rich?.focus?.length) {
    rich.focus.forEach(key => {
      const c = rich.categories.find(x => x.key === key);
      const li = el('li');
      const head = el('div', 'focus-head'); head.append(el('b', '', c.label), el('span', 'focus-score', `${c.score.toFixed(1)}/10`));
      const why = [];
      why.push(`${Math.round(c.responseRate * 100)}% of residents rated it`);
      if (c.gapVsPeers != null) why.push(c.gapVsPeers < 0 ? `${Math.abs(c.gapVsPeers).toFixed(1)} below other ${OFFICE_PLURAL[L.office] || `${L.office}s`}` : `${c.gapVsPeers.toFixed(1)} above other ${OFFICE_PLURAL[L.office] || `${L.office}s`}`);
      if (c.spendKES) why.push(`${ksh(c.spendKES)} published spend`);
      li.append(head, el('p', '', why.join(' · ')));
      focus.append(li);
    });
  } else focus.append(el('li', 'subtle', 'Focus areas appear once at least 5 residents have scored this leader.'));

  // Money vs results.
  const withSpend = (rich?.categories || []).filter(c => c.spendKES);
  if (withSpend.length) {
    $('moneyPanel').hidden = false;
    const rows = $('moneyRows');
    for (const c of withSpend) {
      const sig = insights.signals.find(s => same(s.leader, L.leader) && s.area === L.area && s.category === c.key);
      const tr = el('tr');
      tr.append(el('td', '', c.label), el('td', 'num', ksh(c.spendKES)), el('td', 'num', `${c.score.toFixed(1)}/10`));
      const td = el('td');
      if (sig) { const s = SIGNAL[sig.signal]; const chip = el('span', `sig ${s.cls}`); chip.append(el('i', '', s.icon), document.createTextNode(s.label)); td.append(chip); } else td.append(el('span', 'subtle', 'Watch'));
      tr.append(td); rows.append(tr);
    }
  }

  // Budget follow-up for this office and place.
  try {
    const bd = await (await fetch('/api/budgets')).json();
    const budget = (bd.budgets || []).find(x => x.office === L.office && same(x.county, L.county) && (x.level === 'county' || same(x.area, L.area)));
    if (budget) {
      $('budgetPanel').hidden = false;
      $('budgetLink').href = `money.html?id=${encodeURIComponent(budget.id)}`;
      const barEl = $('budgetBar');
      for (const [cls, v] of [['seg-traced', budget.traced], ['seg-untraced', budget.untraced], ['seg-unspent', budget.unspent]]) { if (!v) continue; const s = el('i', cls); s.style.width = `${v / budget.allocated * 100}%`; barEl.append(s); }
      const fig = (label, value, cls) => { const d = el('div', `fig ${cls || ''}`); d.append(el('span', '', label), el('b', '', value)); return d; };
      if (budget.spent == null) $('budgetFigs').append(fig('Allocated', ksh(budget.allocated)), fig('Spent', ksh(null)));
      else $('budgetFigs').append(fig('Allocated', ksh(budget.allocated)), fig('Spent', `${ksh(budget.spent)} · ${budget.absorption}%`), fig('Traced', ksh(budget.traced)), fig('Not yet traced', ksh(budget.untraced), 'is-alert'), fig('Not spent', ksh(budget.unspent)));
      $('budgetNote').textContent = `${budget.name.replace(/^DEMO ONLY — /, '')} · FY ${budget.fy}${budget.flaggedCount ? ` · ${budget.flaggedCount} item${budget.flaggedCount === 1 ? '' : 's'} stalled or not delivered` : ''}${budget.questions ? ` · ${budget.questions} residents asked where money went` : ''}`;
    }
  } catch {}

  // Problems residents reported to this leader's offices (Governor: county departments; MP: NG-CDF office).
  if (['Governor', 'MP'].includes(L.office)) try {
    const pr = await (await fetch(`/api/problems/leader?office=${encodeURIComponent(L.office)}&county=${encodeURIComponent(L.county)}&area=${encodeURIComponent(L.area)}`)).json();
    if (pr.offices?.length) {
      $('problemPanel').hidden = false;
      $('problemLink').href = `problems.html?county=${encodeURIComponent(L.county)}`;
      const fig = (label, value, cls) => { const d = el('div', `fig ${cls || ''}`); d.append(el('span', '', label), el('b', '', value)); return d; };
      $('problemFigs').append(fig('Sent to the office', String(pr.told)), fig('Fixed', String(pr.fixed)), fig('Not fixed yet', String(pr.open)),
        fig('Median days to fix', pr.medianDaysToFix != null ? `${pr.medianDaysToFix}` : `Needs ${pr.minFixed} fixes`), fig('No reply after 7 days', String(pr.unanswered), pr.unanswered ? 'is-alert' : ''));
      $('problemNote').textContent = `${L.office === 'MP' ? 'NG-CDF office' : 'County departments'}: ${pr.offices.map(o => o.name.replace(/^DEMO — /, '')).join(', ')}. Days are counted from when the office was emailed, and a fix counts once residents confirm it. This is separate from residents’ scores.`;
    }
  } catch {}

  // Programs that work in this leader's area.
  const progBox = $('progLeader');
  const helpBox = $('progHelp'); if (helpBox) { helpBox.setAttribute('data-programs', ''); helpBox.dataset.suggestCounty = L.county; helpBox.dataset.limit = '4'; }
  if (progBox) { progBox.setAttribute('data-programs', ''); Object.assign(progBox.dataset, { county: L.county }); const sc = document.createElement('script'); sc.src = 'programs.js'; document.body.append(sc); }

  // Share.
  const share = $('shareLeader'); share.disabled = false;
  share.addEventListener('click', () => window.CKShare.open({
    kind:'public', leader:L.leader, office:L.office, area:L.area, county:L.county, fy:L.fy, score:L.score, letter:L.letter, voteCount:L.voteCount,
    categories:Object.fromEntries(cats.map(c => [c.key, c.score])), focus:rich?.focus || [], demo
  }));
  if (params.get('share') === '1') share.click();
})();
