// Insights dashboard: KPIs, leader × service heatmap, focus areas, service averages,
// and published spending vs resident satisfaction. Data from /api/insights.
(async () => {
  'use strict';
  const $ = id => document.getElementById(id);
  const ORDER = ['roads', 'water', 'health', 'education', 'jobs', 'corruption', 'availability'];
  const SHORT = { roads:'Roads', water:'Water', health:'Health', education:'Education', jobs:'Jobs', corruption:'Integrity', availability:'Availability' };
  const OFFICE = { 'Woman Representative':'Woman Rep', 'NG-CDF Fund Manager':'NG-CDF Mgr' };
  const SIGNAL = { 'money-not-felt':['Money not felt', '!', 'sig-serious'], 'underfunded-need':['Under-funded need', '▲', 'sig-warning'], 'money-showing-results':['Money showing results', '✓', 'sig-good'] };
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const ksh = n => n >= 1e9 ? `KSh ${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `KSh ${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1)}M` : `KSh ${Math.round(n).toLocaleString()}`;
  const name = s => s.replace(/^DEMO ONLY — /, '');
  const leaderHref = l => `scorecard.html?office=${encodeURIComponent(l.office)}&leader=${encodeURIComponent(l.leader)}&fy=${encodeURIComponent(l.fy)}&county=${encodeURIComponent(l.county)}`;

  // Diverging scale: red (low) → grey midpoint at 5.5 → blue (high). Steps validated for light surfaces.
  const STEPS = [[1, '#c0392b'], [3, '#e57368'], [4.75, '#f3b7b1'], [5.5, '#ecebe8'], [6.25, '#b9dcf2'], [8, '#4ea6dd'], [10, '#0369a1']];
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  function colorFor(v) {
    for (let i = 1; i < STEPS.length; i++) if (v <= STEPS[i][0]) {
      const [a, ca] = STEPS[i - 1], [b, cb] = STEPS[i], t = (v - a) / (b - a), A = hex(ca), B = hex(cb);
      return `rgb(${A.map((x, k) => Math.round(x + (B[k] - x) * t)).join(',')})`;
    }
    return STEPS[STEPS.length - 1][1];
  }
  const inkFor = v => (v <= 2.6 || v >= 7.6) ? '#ffffff' : '#0a0a0b';

  let data;
  try { const r = await fetch('/api/insights'); data = await r.json(); } catch { $('heat').replaceWith(el('p', 'subtle', 'Could not load insights.')); return; }
  $('insFy').textContent = `FY ${data.fy}`;
  $('insDemo').hidden = !data.demoMode;
  $('insMethod').textContent = data.method;
  $('csvLink').href = `/api/insights.csv?fy=${encodeURIComponent(data.fy)}`;
  for (const [id, values] of [['fCounty', data.leaders.map(l => l.county)], ['fOffice', data.leaders.map(l => l.office)]]) for (const v of [...new Set(values)].sort()) $(id).append(new Option(v, v));

  const tip = $('vizTip');
  function showTip(e, html) { tip.replaceChildren(...html); tip.hidden = false; const x = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 10), y = Math.min(e.clientY + 14, innerHeight - tip.offsetHeight - 10); tip.style.left = `${x}px`; tip.style.top = `${y}px`; }
  const hideTip = () => { tip.hidden = true; };

  function render() {
    const county = $('fCounty').value, office = $('fOffice').value;
    const leaders = data.leaders.filter(l => (!county || l.county === county) && (!office || l.office === office));

    // KPIs (weighted by responses).
    const residents = leaders.reduce((a, l) => a + l.voteCount, 0);
    $('kResidents').textContent = residents.toLocaleString();
    $('kLeaders').textContent = String(leaders.length);
    const avg = leaders.length ? leaders.reduce((a, l) => a + l.score * l.voteCount, 0) / residents : null;
    $('kAvg').textContent = avg == null ? '–' : `${avg.toFixed(1)}/10`;
    const svc = {};
    for (const l of leaders) for (const c of l.categories) { const s = (svc[c.key] ??= { sum:0, n:0 }); s.sum += c.score * c.responses; s.n += c.responses; }
    const svcList = ORDER.filter(k => svc[k]?.n).map(k => ({ key:k, score:svc[k].sum / svc[k].n, n:svc[k].n }));
    const worst = [...svcList].sort((a, b) => a.score - b.score)[0];
    $('kWorst').textContent = worst ? SHORT[worst.key] : '–';
    $('kWorstScore').textContent = worst ? `${worst.score.toFixed(1)}/10 average` : '';

    // Heatmap.
    const heat = $('heat'), thead = heat.tHead, tbody = heat.tBodies[0];
    const hr = el('tr'); hr.append(el('th', 'heat-leader', 'Leader'));
    for (const k of ORDER) hr.append(el('th', '', SHORT[k]));
    hr.append(el('th', 'num', 'Overall'));
    thead.replaceChildren(hr); tbody.replaceChildren();
    for (const l of [...leaders].sort((a, b) => a.score - b.score)) {
      const tr = el('tr');
      const th = el('th', 'heat-leader'); const a = el('a', '', name(l.leader)); a.href = leaderHref(l);
      th.append(a, el('small', '', `${OFFICE[l.office] || l.office} · ${l.area}`)); tr.append(th);
      for (const k of ORDER) {
        const c = l.categories.find(x => x.key === k);
        const td = el('td', 'heat-cell');
        if (c) {
          td.textContent = c.score.toFixed(1); td.style.background = colorFor(c.score); td.style.color = inkFor(c.score);
          if (l.focus.slice(0, 2).includes(k)) td.classList.add('is-focus');
          td.tabIndex = 0;
          const lines = () => [el('b', '', `${name(l.leader)} · ${SHORT[k]}`), el('span', '', `${c.score.toFixed(1)}/10 from ${c.responses} residents`), el('span', '', c.peerScore != null ? `${OFFICE[l.office] || l.office} average ${c.peerScore.toFixed(1)}` : ''), el('span', '', c.spendKES ? `${ksh(c.spendKES)} published spend` : '')];
          td.addEventListener('mousemove', e => showTip(e, lines())); td.addEventListener('mouseleave', hideTip);
          td.addEventListener('focus', () => { const r = td.getBoundingClientRect(); showTip({ clientX:r.right, clientY:r.bottom }, lines()); }); td.addEventListener('blur', hideTip);
          td.setAttribute('aria-label', `${SHORT[k]}: ${c.score.toFixed(1)} out of 10 from ${c.responses} residents`);
        } else { td.textContent = '–'; td.classList.add('is-empty'); }
        tr.append(td);
      }
      const overall = el('td', 'num heat-overall'); overall.append(el('b', '', l.score.toFixed(1)), el('small', '', l.letter ? ` ${l.letter}` : '')); tr.append(overall);
      tbody.append(tr);
    }
    if (!leaders.length) { const tr = el('tr'); const td = el('td', 'subtle', 'No leader has at least ' + data.minVotes + ' reviewed scores yet.'); td.colSpan = ORDER.length + 2; tr.append(td); tbody.append(tr); }

    // Focus cards.
    const fc = $('focusCards'); fc.replaceChildren();
    for (const l of [...leaders].sort((a, b) => a.score - b.score)) {
      const card = el('article', 'focus-card');
      const head = el('div', 'focus-card-head'); const a = el('a', '', name(l.leader)); a.href = leaderHref(l);
      head.append(a, el('small', '', `${OFFICE[l.office] || l.office} · ${l.area} · ${l.voteCount} residents`));
      card.append(head);
      const maxP = Math.max(...l.categories.map(c => c.priority), 0.1);
      const ul = el('ul', 'prio');
      for (const key of l.focus) {
        const c = l.categories.find(x => x.key === key);
        const li = el('li'); li.append(el('span', 'prio-name', SHORT[key]));
        const tr = el('span', 'prio-track'); const fill = el('i'); fill.style.width = `${(c.priority / maxP) * 100}%`; tr.append(fill);
        li.append(tr, el('span', 'prio-val', `${c.score.toFixed(1)}/10`));
        li.title = `${SHORT[key]}: ${c.score.toFixed(1)}/10, rated by ${Math.round(c.responseRate * 100)}% of residents`;
        ul.append(li);
      }
      card.append(ul); fc.append(card);
    }

    // Service averages.
    const sb = $('svcBars'); sb.replaceChildren();
    for (const s of [...svcList].sort((a, b) => a.score - b.score)) {
      const li = el('li'); li.append(el('span', 'svc-name', SHORT[s.key]));
      const tr = el('span', 'svc-track'); const fill = el('i'); fill.style.width = `${s.score * 10}%`; tr.append(fill);
      li.append(tr, el('span', 'svc-val', s.score.toFixed(1)));
      li.title = `${SHORT[s.key]}: ${s.score.toFixed(1)}/10 across ${s.n} ratings`; sb.append(li);
    }

    // Money signals.
    const rows = $('sigRows'); rows.replaceChildren();
    const sigs = data.signals.filter(s => (!county || s.county === county) && (!office || s.office === office));
    for (const s of sigs) {
      const tr = el('tr');
      const td1 = el('td'); const a = el('a', '', name(s.leader)); a.href = leaderHref({ ...s, fy:data.fy }); td1.append(a, el('small', '', ` ${OFFICE[s.office] || s.office} · ${s.area}`));
      const [label, icon, cls] = SIGNAL[s.signal]; const chip = el('span', `sig ${cls}`); chip.append(el('i', '', icon), document.createTextNode(label));
      const tdSig = el('td'); tdSig.append(chip);
      tr.append(td1, el('td', '', SHORT[s.category]), el('td', 'num', s.spendKES ? ksh(s.spendKES) : 'None published'), el('td', 'num', `${s.score.toFixed(1)}/10`), el('td', 'num', String(s.responses)), tdSig);
      rows.append(tr);
    }
    if (!sigs.length) { const tr = el('tr'); const td = el('td', 'subtle', 'No spending signals for this selection.'); td.colSpan = 6; tr.append(td); rows.append(tr); }
  }
  $('fCounty').addEventListener('change', render); $('fOffice').addEventListener('change', render);
  render();
})();
