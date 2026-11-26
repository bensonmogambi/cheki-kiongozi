// Live platform data for the Ask Kiongozi guide. Pure functions over a snapshot the
// server passes in: { leaders, budgets, overview, demo }. Used both by Claude's tools
// and by the built-in guide, so answers always come from the same published figures.

const LABEL = { roads:'Roads', water:'Water', health:'Health', education:'Education', jobs:'Jobs', corruption:'Integrity', availability:'Availability' };
const OFFICE_WORDS = [
  ['Woman Representative', /\b(woman rep(resentative)?|women rep|mwakilishi wa wanawake)\b/i],
  ['NG-CDF Fund Manager', /\b(cdf manager|fund manager)\b/i],
  ['Ward Administrator', /\bward admin(istrator)?\b/i],
  ['Governor', /\b(governor|gavana)\b/i],
  ['Senator', /\b(senator|seneta)\b/i],
  ['MCA', /\b(mca|diwani|ward rep)\b/i],
  ['MP', /\b(mp|mbunge|member of parliament)\b/i]
];
export const ksh = n => n >= 1e9 ? `KSh ${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1)} billion` : n >= 1e6 ? `KSh ${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1)} million` : `KSh ${Math.round(n).toLocaleString()}`;
const clean = s => String(s || '').replace(/^DEMO ONLY — /, '');
const same = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
const scorecardHref = l => `scorecard.html?office=${encodeURIComponent(l.office)}&leader=${encodeURIComponent(l.leader)}&county=${encodeURIComponent(l.county)}&fy=${encodeURIComponent(l.fy)}`;

export function searchLeaders(snap, { county = '', office = '', name = '' } = {}) {
  return snap.leaders
    .filter(l => (!county || same(l.county, county) || same(l.area, county)) && (!office || same(l.office, office)) && (!name || l.leader.toLowerCase().includes(String(name).toLowerCase())))
    .slice(0, 8)
    .map(l => ({ leader:clean(l.leader), office:l.office, county:l.county, area:l.area, fy:l.fy, score:l.score, letter:l.letter, residents:l.voteCount, focus_next:(l.focus || []).map(k => LABEL[k]), category_scores:Object.fromEntries(Object.entries(l.categories || {}).map(([k, v]) => [LABEL[k] || k, v])), href:scorecardHref(l) }));
}
export function getBudgets(snap, { county = '', area = '', level = '' } = {}) {
  return snap.budgets
    .filter(b => (!county || same(b.county, county)) && (!area || same(b.area, area) || same(b.county, area)) && (!level || b.level === level))
    .map(b => ({ name:clean(b.name), fund:b.level === 'ng-cdf' ? 'NG-CDF' : 'County budget', office:b.office, leader:clean(b.leader), county:b.county, area:b.area, fy:b.fy, allocated_kes:b.allocated, spent_kes:b.spent, spent_percent:b.absorption, traced_to_projects_kes:b.traced, spent_not_yet_traced_kes:b.untraced, not_spent_kes:b.unspent, flagged_items:b.flaggedItems || [], residents_asked:b.questions, href:`money.html?id=${encodeURIComponent(b.id)}` }));
}
export function overview(snap) { return snap.overview; }
export function getNational(snap, { sector = '', query = '' } = {}) {
  return (snap.national || []).filter(p => (!sector || p.sector === sector) && (!query || `${p.project} ${p.ministry}`.toLowerCase().includes(String(query).toLowerCase())))
    .map(p => ({ project:p.project.replace(/^DEMO — /, ''), ministry:p.ministry, accountable:p.accountable, sector:p.sectorLabel, fy:p.fy, status:p.status, allocated_kes:p.allocated, released_kes:p.released, spent_kes:p.spent, pending_bills_kes:p.pendingBills, target:p.hasTarget ? `${p.target.achieved} of ${p.target.planned} ${p.target.unit} (${p.deliveredPct}%)` : 'No measurable target in the budget', auditor_findings:p.audit.map(f => ({ category:f.categoryLabel, amount_kes:f.amount, page:f.reportPage, pac:f.pac })), href:'money.html#natTitle' }));
}

/* ---------- Built-in answers from live data (used when no AI key is set) ---------- */
export function answerFromData(question, snap, counties) {
  const q = String(question);
  const county = counties.find(c => new RegExp(`\\b${c.replace(/[-']/g, '.')}\\b`, 'i').test(q)) || '';
  const area = [...new Set([...snap.leaders.map(l => l.area), ...snap.budgets.map(b => b.area)])].find(a => a && new RegExp(`\\b${a.replace(/[-']/g, '.')}\\b`, 'i').test(q) && !same(a, `${county} County`)) || '';
  const office = OFFICE_WORDS.find(([, re]) => re.test(q))?.[0] || '';
  const demoNote = snap.demo ? ' (demo data)' : '';

  // The whole national budget (totals, split, revenue, promises).
  if (snap.nationalBudget && /\b(national budget|budget speech|debt|revenue|treasury|supplementary|promise[sd]?|development spending|whole budget)\b/i.test(q)) {
    const nb = snap.nationalBudget, t = nb.totals, d = nb.demo ? ' (demo data)' : '';
    const share = k => nb.split.find(s => s.label === k)?.share;
    const tr = nb.trend?.length > 1 ? nb.trend : null;
    const trendLine = tr && tr[0].debt != null ? ` Debt repayment went from ${tr[0].debt}% of spending in ${tr[0].fy} to ${tr[tr.length - 1].debt}% in ${tr[tr.length - 1].fy}, and development from ${tr[0].development}% to ${tr[tr.length - 1].development}%.` : '';
    const p = nb.promises || {};
    return {
      answer: `National budget FY ${nb.fy}${d}: ${ksh(t.approved)} approved${t.spent != null ? ` and ${ksh(t.spent)} spent (${nb.spentPct}%)` : ", spending not reported yet"}. Debt repayment took ${share('Debt repayment') ?? '–'}% of spending and development ${share('Development') ?? '–'}%.${nb.revenue?.target ? ` Revenue reached ${nb.revenue.pct}% of target.` : ''}${trendLine} Budget speech promises: ${p.delivered || 0} delivered, ${p.partly || 0} partly, ${p.not_delivered || 0} not delivered.`,
      offices: [], follow_ups: ['Which ministry did the auditor flag most?', 'Which county budget has the most money not yet traced?'],
      links: [{ label: 'See the whole national budget', href: 'budget.html' }], source: 'live'
    };
  }
  // National budget.
  if (/\b(national|ministry|ministries|treasury|national government|state department)\b/i.test(q) && (snap.national || []).length) {
    const list = getNational(snap, {});
    const flagged = [...(snap.national)].sort((a, b) => b.auditFlaggedKES - a.auditFlaggedKES)[0];
    const total = k => snap.national.reduce((a, p) => a + (p[k] || 0), 0);
    return {
      answer:`National projects tracked${demoNote}: ${list.length}, with ${ksh(total('allocated'))} allocated and ${ksh(total('spent'))} spent. The Auditor-General flagged ${ksh(total('auditFlaggedKES'))} in total; the largest is ${flagged.project.replace(/^DEMO — /, '')} (${flagged.audit[0]?.categoryLabel?.toLowerCase() || 'no findings'}, ${ksh(flagged.auditFlaggedKES)}). These are the auditor's categories, not proof of theft.`,
      offices:[], follow_ups:['Which county budget has the most money not yet traced?', 'Which service is rated lowest?'],
      links:[{ label:'See the national budget', href:'money.html#natTitle' }], source:'live'
    };
  }
  // Money questions.
  if (/\b(budget|cdf|ng-?cdf|money|pesa|spent|spend|allocat|unspent|traced|where did|where is the money|missing)\b/i.test(q) && (county || area || office)) {
    const level = /\bcdf\b/i.test(q) || office === 'MP' ? 'ng-cdf' : office === 'Governor' ? 'county' : '';
    const list = getBudgets(snap, { county, area: area || '', level });
    if (list.length) {
      const b = list[0];
      const flagged = b.flagged_items.length ? ` ${b.flagged_items.length} item${b.flagged_items.length === 1 ? ' is' : 's are'} stalled or not delivered, including ${b.flagged_items[0].title.toLowerCase()} (${ksh(b.flagged_items[0].paid)} paid).` : '';
      return {
        answer:`${b.name}${demoNote}, FY ${b.fy}: ${ksh(b.allocated_kes)} allocated, ${ksh(b.spent_kes)} spent (${b.spent_percent}%). ${ksh(b.traced_to_projects_kes)} is traced to published projects and purchases, and ${ksh(b.spent_not_yet_traced_kes)} is not yet traced to anything.${flagged} You can ask the office where it went.`,
        offices:[b.office], follow_ups:[`How is the ${b.office === 'MP' ? `${b.area} MP` : `${b.county} governor`} rated?`, 'Which service is rated lowest?'],
        links:[{ label:'Open the money trail', href:b.href }], source:'live'
      };
    }
  }
  // Lowest-rated service.
  if (/\b(services?|huduma|what do residents complain)\b/i.test(q) && snap.overview.lowestService) {
    const o = snap.overview;
    return { answer:`Across ${o.residents} verified residents${demoNote}, the lowest-rated service is ${o.lowestService.label} at ${o.lowestService.score}/10, and the highest is ${o.highestService.label} at ${o.highestService.score}/10.`, offices:[], follow_ups:['Who is responsible for water?', 'Which leader is rated lowest?'], links:[{ label:'See the insights', href:'insights.html' }], source:'live' };
  }
  // Rankings.
  if (/\b(lowest|worst|best|highest|top|bottom|rank)\b/i.test(q) && /\b(leader|governor|mp|mca|senator|rated|score)/i.test(q)) {
    const list = snap.leaders.filter(l => (!office || l.office === office) && (!county || same(l.county, county)));
    if (list.length) {
      const sorted = [...list].sort((a, b) => b.score - a.score);
      const low = /\b(lowest|worst|bottom)\b/i.test(q);
      const pick = low ? sorted[sorted.length - 1] : sorted[0];
      return {
        answer:`${low ? 'Lowest' : 'Highest'}-rated${office ? ` ${office}` : ' leader'}${county ? ` in ${county}` : ''}${demoNote}: ${clean(pick.leader)} (${pick.office}, ${pick.area}) with ${pick.score.toFixed(1)}/10${pick.letter ? ` (grade ${pick.letter})` : ''} from ${pick.voteCount} residents.${pick.focus?.length ? ` Residents want focus on ${pick.focus.slice(0, 2).map(k => LABEL[k]).join(' and ')}.` : ''}`,
        offices:[pick.office], follow_ups:['Which service is rated lowest?', `Where did the ${pick.county} budget go?`],
        links:[{ label:`${clean(pick.leader)}’s scorecard`, href:scorecardHref(pick) }, { label:'Full leaderboard', href:'results.html' }], source:'live'
      };
    }
  }
  // A specific leader.
  if (office && (county || area)) {
    const list = searchLeaders(snap, { county: area || county, office });
    if (list.length) {
      const l = list[0];
      return {
        answer:`${l.leader}${demoNote}, ${l.office} for ${l.area}, scores ${l.score.toFixed(1)}/10${l.letter ? ` (grade ${l.letter})` : ''} from ${l.residents} verified residents.${l.focus_next.length ? ` Residents want focus on ${l.focus_next.slice(0, 2).join(' and ')}.` : ''}`,
        offices:[l.office], follow_ups:[`Where did the ${l.county} budget go?`, `What does a ${l.office} do?`],
        links:[{ label:`Open ${l.leader}’s scorecard`, href:l.href }], source:'live'
      };
    }
    return { answer:`No ${office} in ${area || county} has a public grade yet. Be one of the first residents to score them.`, offices:[office], follow_ups:[`What does a ${office} do?`], links:[{ label:'Score a leader', href:`vote.html?office=${encodeURIComponent(office)}` }], source:'live' };
  }
  return null;
}
