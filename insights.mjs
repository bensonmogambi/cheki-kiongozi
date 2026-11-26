// Cheki Kiongozi · insights: turns reviewed resident scores and sourced spending
// records into aggregate signals ("where should this leader focus next?",
// "is money reaching people?"). Only aggregates of reviewed, verified scores are
// produced, and only for groups with at least `minVotes` residents.

export const CATEGORIES = ['roads', 'water', 'health', 'education', 'jobs', 'corruption', 'availability'];
export const CATEGORY_LABEL = { roads:'Roads & transport', water:'Water & sanitation', health:'Health', education:'Education & bursaries', jobs:'Jobs & youth', corruption:'Integrity', availability:'Availability & listening' };

const KEYWORDS = [
  ['water', /\b(water|borehole|sanitation|sewer|dam|tank|irrigation)\b/i],
  ['roads', /\b(road|roads|bridge|transport|culvert|tarmac|murram|street ?light)\b/i],
  ['health', /\b(health|dispensary|clinic|hospital|maternity|medical)\b/i],
  ['education', /\b(school|classroom|bursary|bursaries|education|ecde|polytechnic|laboratory|dormitory)\b/i],
  ['jobs', /\b(youth|jobs|market|enterprise|empowerment|trade|business)\b/i]
];
export function categoryForRecord(record) {
  if (CATEGORIES.includes(record.serviceCategory)) return record.serviceCategory;
  const text = `${record.title || ''} ${record.detail || ''} ${record.fundName || ''}`;
  return KEYWORDS.find(([, re]) => re.test(text))?.[0] || null;
}

// A category score is shown only when at least this many residents rated it (privacy floor and noise guard).
export const MIN_CATEGORY_RESPONSES = 5;
// Services that are paid for from budget lines; integrity and availability are not.
const SPEND_CATEGORIES = new Set(['roads', 'water', 'health', 'education', 'jobs']);

const mean = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
const round1 = n => n === null ? null : Math.round(n * 10) / 10;

/** Group counted, verified ratings into one entry per leader/area/year (latest score per voter). */
export function groupLeaders(ratings, fy) {
  const groups = new Map();
  for (const r of ratings) {
    if (r.counted !== true || r.identityStatus !== 'verified' || (fy && r.fy !== fy)) continue;
    if (!r.scores || typeof r.scores !== 'object' || Array.isArray(r.scores)) continue;
    const key = [r.office, r.leader.toLowerCase(), r.county, r.area, r.fy].join('|');
    const g = groups.get(key) ?? { office:r.office, leader:r.leader, county:r.county, area:r.area, areaType:r.areaType, fy:r.fy, votes:new Map() };
    const prev = g.votes.get(r.voterHash);
    if (!prev || String(r.updatedAt || r.createdAt) >= String(prev.updatedAt || prev.createdAt)) g.votes.set(r.voterHash, r);
    groups.set(key, g);
  }
  return [...groups.values()].map(g => {
    const votes = [...g.votes.values()];
    const voterMeans = votes.map(v => mean(Object.values(v.scores).filter(Number.isFinite))).filter(Number.isFinite);
    const categoryScores = {}, categoryCounts = {};
    for (const c of CATEGORIES) {
      const vals = votes.map(v => v.scores[c]).filter(Number.isFinite);
      categoryCounts[c] = vals.length;
      if (vals.length >= Math.min(MIN_CATEGORY_RESPONSES, votes.length)) categoryScores[c] = round1(mean(vals));
    }
    return { office:g.office, leader:g.leader, county:g.county, area:g.area, areaType:g.areaType, fy:g.fy, voteCount:votes.length, score:round1(mean(voterMeans)), categoryScores, categoryCounts };
  });
}

/** Full insight payload. */
export function buildInsights({ ratings, reports, fy, minVotesFor, letterFor }) {
  const leaders = groupLeaders(ratings, fy).filter(l => l.voteCount >= minVotesFor(l.office) && l.score !== null);

  // Peer benchmark: mean of each category across leaders holding the same office.
  const peers = {};
  for (const l of leaders) {
    peers[l.office] ??= {};
    for (const c of CATEGORIES) if (l.categoryScores[c] != null) (peers[l.office][c] ??= []).push(l.categoryScores[c]);
  }
  const benchmark = Object.fromEntries(Object.entries(peers).map(([office, cats]) => [office, Object.fromEntries(Object.entries(cats).map(([c, v]) => [c, round1(mean(v))]))]));

  // Published spending, by place and service.
  const spending = [];
  for (const r of reports) {
    if (r.status !== 'published' || !Number.isFinite(Number(r.amountValue)) || r.type === 'leader_profile') continue;
    const category = categoryForRecord(r);
    if (!category) continue;
    spending.push({ county:r.county, area:r.area, office:r.office, category, amount:Number(r.amountValue), title:r.title, fy:r.financialYear, id:r.id });
  }
  // Spending is matched only to the office that spent it (Senators and Woman Reps oversee but do not run county budgets).
  const spendFor = (leader, category) => spending.filter(s => s.category === category && s.office === leader.office && s.county === leader.county && (leader.areaType === 'county' || s.area === leader.area));

  const allSpend = [];
  const enriched = leaders.map(l => {
    const categories = CATEGORIES.filter(c => l.categoryScores[c] != null).map(c => {
      const avg = l.categoryScores[c], answered = l.categoryCounts[c] / l.voteCount;
      const records = spendFor(l, c), spend = records.reduce((a, s) => a + s.amount, 0);
      if (spend) allSpend.push(spend);
      return {
        key:c, label:CATEGORY_LABEL[c], score:avg, responses:l.categoryCounts[c], responseRate:Math.round(answered * 100) / 100,
        peerScore:benchmark[l.office]?.[c] ?? null, gapVsPeers:benchmark[l.office]?.[c] != null ? round1(avg - benchmark[l.office][c]) : null,
        // Priority: how low the score is, weighted by how many residents rated it.
        priority:Math.round((10 - avg) * answered * 100) / 100,
        spendKES:spend || null, spendRecords:records.length
      };
    });
    const ranked = [...categories].sort((a, b) => b.priority - a.priority);
    return { ...l, letter:letterFor(l.score), categories, focus:ranked.slice(0, 3).map(c => c.key), strengths:[...categories].sort((a, b) => b.score - a.score).slice(0, 2).map(c => c.key) };
  });

  // Money vs satisfaction signal, relative to the median spend seen.
  const sorted = [...allSpend].sort((a, b) => a - b), median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
  const signals = [];
  for (const l of enriched) for (const c of l.categories) {
    if (!SPEND_CATEGORIES.has(c.key) || (c.score >= 6.5 && !c.spendKES)) continue;
    let signal = null;
    if (c.spendKES && c.spendKES >= median && c.score < 5.5) signal = 'money-not-felt';
    else if (c.score < 5 && l.office !== 'Senator' && (!c.spendKES || c.spendKES < median)) signal = 'underfunded-need';
    else if (c.spendKES && c.spendKES >= median && c.score >= 6.5) signal = 'money-showing-results';
    if (signal) signals.push({ leader:l.leader, office:l.office, county:l.county, area:l.area, category:c.key, label:c.label, score:c.score, spendKES:c.spendKES, responses:c.responses, signal });
  }
  const order = { 'money-not-felt':0, 'underfunded-need':1, 'money-showing-results':2 };
  signals.sort((a, b) => order[a.signal] - order[b.signal] || a.score - b.score);

  // Category averages across every reviewed score, by county.
  const counties = {};
  for (const l of enriched) for (const c of l.categories) { ((counties[l.county] ??= {})[c.key] ??= []).push([c.score, c.responses]); }
  const countySummary = Object.entries(counties).map(([county, cats]) => ({
    county,
    categories:Object.fromEntries(Object.entries(cats).map(([k, list]) => { const n = list.reduce((a, [, w]) => a + w, 0); return [k, round1(list.reduce((a, [v, w]) => a + v * w, 0) / n)]; }))
  }));

  const residents = enriched.reduce((a, l) => a + l.voteCount, 0);
  const catTotals = {};
  for (const l of enriched) for (const c of l.categories) { (catTotals[c.key] ??= []).push([c.score, c.responses]); }
  const overall = Object.fromEntries(Object.entries(catTotals).map(([k, list]) => { const n = list.reduce((a, [, w]) => a + w, 0); return [k, round1(list.reduce((a, [v, w]) => a + v * w, 0) / n)]; }));

  return {
    fy, leaders:enriched, benchmark, signals, counties:countySummary, overall,
    totals:{ residents, leaders:enriched.length, averageScore:round1(mean(enriched.map(l => l.score))), spendKES:spending.reduce((a, s) => a + s.amount, 0) },
    categories:CATEGORY_LABEL, medianSpendKES:median,
    method:'Only reviewed, identity-checked scores count; each resident’s latest score per leader is used. A leader appears once at least the minimum number of residents have scored them. Focus areas rank categories by (10 − average score) × share of residents who rated that category. Spending is matched by place and service from published, sourced records. These are signals for questions, not proof of waste or wrongdoing.'
  };
}

export function insightsCsv(data) {
  const esc = v => { const t = v == null ? '' : String(v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const rows = [['financial_year', 'office', 'leader', 'county', 'area', 'residents', 'overall_score', 'letter', 'category', 'category_score', 'responses', 'peer_average', 'gap_vs_peers', 'priority_index', 'focus_rank', 'published_spend_kes']];
  for (const l of data.leaders) for (const c of l.categories) {
    const rank = l.focus.indexOf(c.key);
    rows.push([l.fy, l.office, l.leader, l.county, l.area, l.voteCount, l.score, l.letter, c.label, c.score, c.responses, c.peerScore, c.gapVsPeers, c.priority, rank < 0 ? '' : rank + 1, c.spendKES]);
  }
  return rows.map(r => r.map(esc).join(',')).join('\r\n') + '\r\n';
}
