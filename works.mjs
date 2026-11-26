// "What Works": programs that work, from Kenyan counties and other countries — why they work,
// who runs them, and which counties could consider them. Pure functions; the server stores
// the records and runs the review queue.
//
// Rules that apply to every program, county, party and leader alike:
//   - "Working" needs: >= 2 years of results data, a named source for every result, a
//     comparison figure that the program beat, and no serious unresolved audit finding.
//     Anything short of that is "Promising" (never shown as Working).
//   - No "Keep it running" badge unless the status is Running.
//   - Every claim carries an evidence label; press releases and social media posts are not
//     accepted as evidence of results.
//   - The program and the institution come first; a leader appears only with term dates
//     (and is hidden during a configured campaign period).
//   - Suggestions say "could consider", never "should adopt", and never name leaders.

export const SECTORS = { health: 'Health', education: 'Education', water: 'Water & sanitation', agriculture: 'Agriculture', roads: 'Roads & transport', revenue: 'Revenue', digital: 'Digital services', jobs: 'Jobs & youth', other: 'Other' };
export const STATUS = { running: 'Running', disrupted: 'Disrupted', dispute: 'In dispute', paused: 'Paused', stopped: 'Stopped' };
export const EVIDENCE = { randomised: 'Randomised evaluation', independent: 'Independent evaluation', audited: 'Audited', official: 'Official data', self: 'Self-reported by implementer' };
const EVIDENCE_RANK = { randomised: 5, independent: 4, audited: 3, official: 2, self: 1 };
const NOT_EVIDENCE = new Set(['press_release', 'social_media']);

/** Indicators a program can improve and a county profile can report. */
export const INDICATORS = {
  stockouts: { label: 'Health facilities reporting medicine stock-outs', unit: '%', better: 'lower' },
  facility_births: { label: 'Births in a health facility', unit: '%', better: 'higher' },
  transition: { label: 'Primary-to-secondary transition', unit: '%', better: 'higher' },
  water_access: { label: 'Households with safe drinking water', unit: '%', better: 'higher' },
  own_revenue: { label: 'Own-source revenue collected vs target', unit: '%', better: 'higher' },
  dev_absorption: { label: 'Development budget spent', unit: '%', better: 'higher' }
};

export const CRITERIA = [
  { id: 'twoYears', label: 'At least two years of results data' },
  { id: 'sourced', label: 'A named source for every result' },
  { id: 'comparison', label: 'Did better than a comparison (national average or similar areas, same years)' },
  { id: 'audit', label: 'No serious unresolved audit finding for the program' }
];

/* ---------------- small helpers ---------------- */
const str = (v, max = 300) => typeof v === 'string' ? v.trim().replace(/[<>\u0000-\u001f]/g, '').slice(0, max) : '';
const num = v => { if (v === '' || v == null) return null; const x = Number(String(v).replace(/[,\s%]/g, '')); return Number.isFinite(x) ? x : null; };
const year = v => { const y = num(v); return y && y >= 1950 && y <= 2100 ? Math.round(y) : null; };
const list = (v, max = 10, each = s => str(s, 300)) => (Array.isArray(v) ? v : []).slice(0, max).map(each).filter(Boolean);
export const slug = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);
export function source(s) {
  if (!s || typeof s !== 'object') return null;
  const url = str(s.url, 500);
  if (!/^https:\/\//.test(url)) return null;
  return { url, title: str(s.title, 200) || 'Source', publisher: str(s.publisher, 120), accessed: str(s.accessed, 10), type: str(s.type, 30) };
}

/* ---------------- currency ---------------- */
/**
 * Convert an amount to KSh. Foreign amounts need the rate used and its date, so the page can
 * show "USD 120,000 ≈ KSh 15.5M at 129.2 (1 Jul 2024)". Returns null when no rate is given.
 */
export function toKES(amount, currency = 'KES', rate = null) {
  const a = num(amount); if (a == null) return null;
  const c = String(currency || 'KES').toUpperCase();
  if (c === 'KES' || c === 'KSH') return a;
  const r = num(rate?.kesPerUnit);
  return r && r > 0 ? Math.round(a * r) : null;
}

/* ---------------- normalise one submitted program ---------------- */
export function normaliseProgram(raw = {}) {
  const problems = [];
  const name = str(raw.name, 160);
  if (name.length < 4) return { error: 'Each program needs a name.' };
  const country = str(raw.where?.country, 60) || 'Kenya';
  const kind = raw.kind === 'stalled' ? 'stalled' : 'works';
  const statusValue = STATUS[raw.status?.value] ? raw.status.value : 'running';
  const status = { value: statusValue, date: str(raw.status?.date, 10), source: source(raw.status?.source) };
  if (!status.source) problems.push('The status needs a source.');

  const results = (Array.isArray(raw.results) ? raw.results : []).slice(0, 8).map((r, i) => {
    const metric = str(r.metric, 160); if (!metric) return null;
    const src = source(r.source);
    if (src && NOT_EVIDENCE.has(src.type)) { problems.push(`Result "${metric}": a ${src.type.replace('_', ' ')} is not accepted as evidence of results.`); return null; }
    const pair = p => p && num(p.value) != null && year(p.year) ? { value: num(p.value), year: year(p.year) } : null;
    const cmp = r.comparison && pair(r.comparison.baseline) && pair(r.comparison.latest) ? { label: str(r.comparison.label, 160) || 'Comparison', baseline: pair(r.comparison.baseline), latest: pair(r.comparison.latest), source: source(r.comparison.source) || src } : null;
    const out = { metric, unit: str(r.unit, 16), better: r.better === 'lower' ? 'lower' : 'higher', baseline: pair(r.baseline), latest: pair(r.latest), comparison: cmp, evidence: EVIDENCE[r.evidence] ? r.evidence : 'self', source: src };
    if (!out.baseline || !out.latest) { problems.push(`Result ${i + 1} needs a baseline and a latest value, each with a year.`); return null; }
    return out;
  }).filter(Boolean);

  const costCurrency = (str(raw.cost?.currency, 6) || 'KES').toUpperCase();
  const cost = raw.cost ? {
    total: num(raw.cost.total), perBeneficiary: num(raw.cost.perBeneficiary), currency: costCurrency, year: year(raw.cost.year),
    rate: costCurrency === 'KES' ? null : (num(raw.cost.rate?.kesPerUnit) ? { kesPerUnit: num(raw.cost.rate.kesPerUnit), date: str(raw.cost.rate.date, 10), source: source(raw.cost.rate.source) } : null),
    evidence: EVIDENCE[raw.cost.evidence] ? raw.cost.evidence : 'self', source: source(raw.cost.source)
  } : null;
  if (cost && cost.currency !== 'KES' && !cost.rate) problems.push('A foreign cost needs the exchange rate to KSh and its date.');

  const program = {
    id: slug(raw.id) || slug(`${name}-${country}-${raw.where?.county || raw.where?.region || ''}`),
    demo: Boolean(raw.demo), kind, name, sector: SECTORS[raw.sector] ? raw.sector : 'other', description: str(raw.description, 600),
    where: { country, county: str(raw.where?.county, 80), region: str(raw.where?.region, 120), reach: str(raw.where?.reach, 160) },
    who: {
      agency: str(raw.who?.agency, 160), partners: list(raw.who?.partners, 8, s => str(s, 120)),
      leader: raw.who?.leader?.name ? { name: str(raw.who.leader.name, 120), office: str(raw.who.leader.office, 80), termStart: year(raw.who.leader.termStart), termEnd: year(raw.who.leader.termEnd) } : null,
      contact: source({ url: raw.who?.contact?.url, title: raw.who?.contact?.label || 'Official contact' })
    },
    startYear: year(raw.startYear), status,
    whyItWorks: list(raw.whyItWorks, 8), cost, results,
    disputes: (Array.isArray(raw.disputes) ? raw.disputes : []).slice(0, 6).map(d => ({ side: str(d.side, 80), statement: str(d.statement, 300), source: source(d.source) })).filter(d => d.side && d.statement && d.source),
    adopt: {
      budgetMinKES: num(raw.adopt?.budgetMinKES), budgetMaxKES: num(raw.adopt?.budgetMaxKES), staff: str(raw.adopt?.staff, 300), technology: str(raw.adopt?.technology, 300),
      approvals: str(raw.adopt?.approvals, 300), partners: str(raw.adopt?.partners, 300), needsConnectivity: Boolean(raw.adopt?.needsConnectivity)
    },
    solves: (Array.isArray(raw.solves) ? raw.solves : []).slice(0, 4).filter(s => INDICATORS[s?.indicator]).map(s => ({ indicator: s.indicator, direction: INDICATORS[s.indicator].better })),
    adaptForKenya: list(raw.adaptForKenya, 6), lessons: list(raw.lessons, 8),
    audit: (Array.isArray(raw.audit) ? raw.audit : []).slice(0, 6).map(a => ({ finding: str(a.finding, 300), serious: Boolean(a.serious), resolved: Boolean(a.resolved), source: source(a.source) })).filter(a => a.finding),
    sources: (Array.isArray(raw.sources) ? raw.sources : []).slice(0, 20).map(source).filter(Boolean)
  };
  if (raw.disputes?.length && program.disputes.length < raw.disputes.length) problems.push('Each side of a dispute needs a neutral line and an official statement or court record.');
  if (program.status.value === 'dispute' && program.disputes.length < 2) problems.push('A program "In dispute" needs one line for each side, each with a source.');
  return { program, problems };
}

/* ---------------- inclusion, status and evidence rules ---------------- */
const improved = r => r.better === 'lower' ? r.latest.value < r.baseline.value : r.latest.value > r.baseline.value;
/** Relative change in the good direction (positive = better). */
const gain = (b, l, better) => b.value ? ((better === 'lower' ? b.value - l.value : l.value - b.value) / Math.abs(b.value)) : 0;
export const beatsComparison = r => Boolean(r.comparison) && improved(r) && gain(r.baseline, r.latest, r.better) > gain(r.comparison.baseline, r.comparison.latest, r.better);

export function inclusion(p) {
  const checks = {
    twoYears: p.results.some(r => r.latest.year - r.baseline.year >= 2),
    sourced: p.results.length > 0 && p.results.every(r => r.source),
    comparison: p.results.some(beatsComparison),
    audit: !p.audit.some(a => a.serious && !a.resolved)
  };
  const tests = CRITERIA.map(c => ({ ...c, pass: checks[c.id] }));
  const tier = p.kind === 'stalled' ? 'stalled' : tests.every(t => t.pass) ? 'working' : 'promising';
  return { tier, tests };
}
/** "Keep it running" only for Working programs whose status is Running. */
export const canShowKeep = (p, tier = inclusion(p).tier) => tier === 'working' && p.status.value === 'running';
export const strongestEvidence = p => [...p.results.map(r => r.evidence)].sort((a, b) => EVIDENCE_RANK[b] - EVIDENCE_RANK[a])[0] || null;

/** Campaign period: hide leader names on program cards when configured. */
export function campaignHidesLeaders(env = process.env, now = new Date()) {
  if (env.HIDE_LEADERS_IN_CAMPAIGN !== 'true') return false;
  const start = Date.parse(env.CAMPAIGN_START || ''), end = Date.parse(env.CAMPAIGN_END || '');
  return Number.isFinite(start) && Number.isFinite(end) && now >= start && now <= end + 864e5;
}

/** Public view of a program, with computed fields. */
export function present(p, { hideLeaders = false } = {}) {
  const inc = inclusion(p);
  const kesTotal = p.cost ? toKES(p.cost.total, p.cost.currency, p.cost.rate) : null;
  const kesPer = p.cost ? toKES(p.cost.perBeneficiary, p.cost.currency, p.cost.rate) : null;
  return {
    ...p,
    who: { ...p.who, leader: hideLeaders ? null : p.who.leader }, leaderHidden: hideLeaders && Boolean(p.who.leader),
    international: p.where.country !== 'Kenya',
    sectorLabel: SECTORS[p.sector], statusLabel: STATUS[p.status.value], tier: inc.tier, tests: inc.tests,
    keep: canShowKeep(p, inc.tier), evidence: strongestEvidence(p), evidenceLabel: EVIDENCE[strongestEvidence(p)] || null,
    results: p.results.map(r => ({ ...r, evidenceLabel: EVIDENCE[r.evidence], improved: improved(r), beatsComparison: beatsComparison(r) })),
    cost: p.cost && { ...p.cost, kesTotal, kesPerBeneficiary: kesPer, evidenceLabel: EVIDENCE[p.cost.evidence] }
  };
}

/* ---------------- "Could this work in your county?" ---------------- */
/**
 * Transparent matching. A county is suggested when one of the problems the program solves is
 * worse there than the national figure AND the program's needs are plausibly met. Ranked by
 * the size of the gap. Each suggestion explains itself in one line.
 */
export function matchCounties(p, profiles, national) {
  const out = [];
  for (const prof of profiles) {
    if (p.where.country === 'Kenya' && prof.county === p.where.county) continue; // already runs there
    const gaps = [];
    for (const s of p.solves) {
      const c = prof.indicators?.[s.indicator], n = national?.indicators?.[s.indicator];
      if (c?.value == null || n?.value == null || !n.value) continue;
      const worse = s.direction === 'lower' ? c.value > n.value : c.value < n.value;
      if (worse) gaps.push({ indicator: s.indicator, county: c, national: n, gap: Math.abs(c.value - n.value) / Math.abs(n.value) });
    }
    if (!gaps.length) continue;
    const notes = [];
    const min = p.adopt.budgetMinKES;
    if (min && prof.budgetKES != null) { if (prof.budgetKES < min) continue; notes.push('budget meets minimum'); }
    else if (min) notes.push('budget not known (check)');
    if (p.adopt.needsConnectivity) notes.push(prof.connectivity != null && prof.connectivity >= 60 ? `facility internet ${prof.connectivity}%` : 'needs facility internet (check)');
    gaps.sort((a, b) => b.gap - a.gap);
    const g = gaps[0], ind = INDICATORS[g.indicator], u = ind.unit;
    const line = `${ind.label} at ${g.county.value}${u} (${g.county.year}) vs national ${g.national.value}${u} (${g.national.year})${notes.length ? `; ${notes.join('; ')}` : ''}.`;
    out.push({ county: prof.county, gap: Math.round(g.gap * 1000) / 10, line, placeholder: Boolean(prof.placeholder || national?.placeholder), wording: 'could consider' });
  }
  return out.sort((a, b) => b.gap - a.gap);
}
/** The other direction: for one county, which programs could help there. */
export function programsForCounty(county, programs, profiles, national) {
  const prof = profiles.find(x => x.county === county); if (!prof) return [];
  return programs.map(p => ({ p, m: matchCounties(p, [prof], national)[0] })).filter(x => x.m).sort((a, b) => b.m.gap - a.m.gap).map(x => ({ id: x.p.id, name: x.p.name, international: x.p.where.country !== 'Kenya', country: x.p.where.country, tier: inclusion(x.p).tier, line: x.m.line, placeholder: x.m.placeholder }));
}

/** County profile from the admin import: every figure needs a year and a source. */
export function normaliseProfile(raw = {}, counties = []) {
  const county = counties.find(c => c.toLowerCase() === String(raw.county || '').toLowerCase());
  if (!county) return { error: `Unknown county "${raw.county}".` };
  const indicators = {};
  for (const [k, v] of Object.entries(raw.indicators || {})) {
    if (!INDICATORS[k]) continue;
    const s = source(v?.source), value = num(v?.value), y = year(v?.year);
    if (value == null || !y || !s) return { error: `${county}: ${k} needs a value, a year and a source.` };
    indicators[k] = { value, year: y, source: s };
  }
  return { profile: { county, population: num(raw.population), urbanShare: num(raw.urbanShare), budgetKES: num(raw.budgetKES), devAbsorption: num(raw.devAbsorption), connectivity: num(raw.connectivity), indicators, sources: (raw.sources || []).map(source).filter(Boolean), placeholder: Boolean(raw.placeholder) } };
}

/* ---------------- Demo data: fictional places, placeholder figures ---------------- */
export function demoWorks() {
  const S = (title, type = '') => ({ url: 'https://example.org/demo-source', title: `DEMO — ${title}`, publisher: 'Demo fixture (not a real source)', accessed: '2026-11-01', type });
  const res = (metric, unit, better, b, by, l, ly, cmp, evidence) => ({ metric, unit, better, baseline: { value: b, year: by }, latest: { value: l, year: ly }, comparison: cmp && { label: cmp[0], baseline: { value: cmp[1], year: by }, latest: { value: cmp[2], year: ly } }, evidence, source: S(`${metric} report`) });
  const programs = [
    { id: 'demo-chp-home-visits', demo: true, name: 'DEMO — Paid community health promoters', sector: 'health', description: 'Paid community health promoters visit every household with a pregnant woman or a child under five each month and refer them to the nearest facility.',
      where: { country: 'Kenya', county: 'Demo County Lakeside (fictional)', reach: 'all 14 wards (demo)' }, who: { agency: 'County Department of Health (demo)', partners: ['Demo health NGO'], leader: { name: 'Demo Governor A', office: 'Governor', termStart: 2022, termEnd: 2027 }, contact: { url: 'https://example.org/demo-contact', label: 'County health department' } },
      startYear: 2021, status: { value: 'running', date: '2026-09-30', source: S('Quarterly county health report') },
      whyItWorks: ['Promoters are paid a monthly stipend, so visits do not stop', 'Each promoter has a fixed list of households', 'Referrals are tracked on a phone app'],
      cost: { total: 310000000, perBeneficiary: 1400, currency: 'KES', year: 2025, evidence: 'audited', source: S('County budget implementation review') },
      results: [res('Births in a health facility', '%', 'higher', 58, 2021, 83, 2025, ['National average (placeholder)', 66, 71], 'independent')],
      solves: [{ indicator: 'facility_births' }], adopt: { budgetMinKES: 150000000, staff: 'One promoter per 100 households; a supervisor per 20 promoters', technology: 'Basic smartphones for referrals', approvals: 'County Community Health Services Act', partners: 'Optional NGO for training' },
      lessons: ['Stipends paid late in one quarter led to fewer visits; pay on a fixed date'], sources: [S('County health report')] },
    { id: 'demo-pooled-medicines', demo: true, name: 'DEMO — Pooled buying of essential medicines', sector: 'health', description: 'The county buys essential medicines in one pooled order and restocks every facility monthly.',
      where: { country: 'Kenya', county: 'Demo County Highland (fictional)', reach: 'all 170 facilities (demo)' }, who: { agency: 'County Pharmaceutical Unit (demo)', partners: [], leader: { name: 'Demo Governor B', office: 'Governor', termStart: 2017, termEnd: 2022 } },
      startYear: 2019, status: { value: 'dispute', date: '2026-08-12', source: S('Court cause list') },
      whyItWorks: ['One tender instead of many small orders', 'Monthly restocking based on use, not requests'],
      cost: { total: 600000000, perBeneficiary: 520, currency: 'KES', year: 2025, evidence: 'official', source: S('County budget') },
      results: [res('Facilities reporting stock-outs', '%', 'lower', 40, 2020, 9, 2024, ['Similar counties (placeholder)', 38, 30], 'official')],
      disputes: [{ side: 'County executive', statement: 'Says the pooled contract follows procurement law and should continue.', source: S('County executive statement') }, { side: 'Petitioners', statement: 'Say the tender should be cancelled and re-advertised; the case is before the court.', source: S('High Court petition record') }],
      solves: [{ indicator: 'stockouts' }], adopt: { budgetMinKES: 300000000, staff: 'Pharmacist-led supply unit', technology: 'Stock reporting from each facility', approvals: 'Procurement plan approved by the county assembly' },
      lessons: ['A single contract concentrates risk; keep a fallback supplier'], sources: [S('County pharmaceutical report')] },
    { id: 'demo-direct-bursaries', demo: true, name: 'DEMO — Bursaries paid directly to schools', sector: 'education', description: 'Need-based bursaries are paid straight to the school each term, never to individuals.',
      where: { country: 'Kenya', county: 'Demo County Lakeside (fictional)', reach: '9,000 students a year (demo)' }, who: { agency: 'Constituency bursary committee (demo)', partners: [] },
      startYear: 2020, status: { value: 'running', date: '2026-10-01', source: S('Bursary disbursement list') },
      whyItWorks: ['Money goes to schools, so it is spent on fees', 'Lists of beneficiaries are published every term'],
      cost: { total: 40000000, perBeneficiary: 4400, currency: 'KES', year: 2025, evidence: 'audited', source: S('Fund audit') },
      results: [res('Primary-to-secondary transition', '%', 'higher', 62, 2020, 88, 2025, ['National average (placeholder)', 75, 80], 'official')],
      solves: [{ indicator: 'transition' }], adopt: { budgetMinKES: 20000000, staff: 'Committee with a public vetting process', approvals: 'Fund regulations' }, sources: [S('Bursary report')] },
    { id: 'demo-digital-revenue', demo: true, name: 'DEMO — Cashless revenue collection', sector: 'revenue', description: 'All county fees are paid by mobile money into one account; receipts are automatic.',
      where: { country: 'Kenya', county: 'Demo County Plains (fictional)', reach: 'all county fees (demo)' }, who: { agency: 'County Revenue Board (demo)', partners: ['Demo payments provider'] },
      startYear: 2021, status: { value: 'disrupted', date: '2026-07-20', source: S('Revenue board notice') },
      whyItWorks: ['No cash handled by collectors', 'Daily reconciliation against the bank'],
      cost: { total: 85000000, currency: 'KES', year: 2024, evidence: 'official', source: S('County budget') },
      results: [res('Own-source revenue vs target', '%', 'higher', 54, 2021, 81, 2025, ['Similar counties (placeholder)', 55, 63], 'audited')],
      solves: [{ indicator: 'own_revenue' }], adopt: { budgetMinKES: 50000000, technology: 'Revenue system integrated with mobile money', approvals: 'Finance Act amendment', needsConnectivity: true },
      lessons: ['A system outage in July 2026 (demo) stopped collection for two weeks; plan a manual fallback'], sources: [S('Revenue report')] },
    { id: 'demo-school-meals-demoland', demo: true, name: 'DEMO — School meals tied to attendance', sector: 'education', description: 'Daily school meals in poor districts, with a take-home ration for regular attendance.',
      where: { country: 'Demoland (fictional country)', region: 'Northern Province (fictional)', reach: '300 schools (demo)' }, who: { agency: 'Demoland Ministry of Education (fictional)', partners: ['Demo research lab'] },
      startYear: 2016, status: { value: 'running', date: '2026-06-30', source: S('Ministry annual report') },
      whyItWorks: ['Meals are cooked by parents\' groups with local produce', 'The take-home ration rewards attendance'],
      cost: { total: 1200000, perBeneficiary: 18, currency: 'USD', year: 2024, rate: { kesPerUnit: 129.2, date: '2024-07-01', source: S('Central bank rate') }, evidence: 'independent', source: S('Evaluation cost annex') },
      results: [res('Primary-to-secondary transition', '%', 'higher', 48, 2016, 71, 2022, ['Comparison schools in the trial (placeholder)', 47, 55], 'randomised')],
      solves: [{ indicator: 'transition' }], adopt: { budgetMinKES: 80000000, staff: 'School meal coordinators', partners: 'Local farmers\' groups' },
      adaptForKenya: ['Align with the national school meals policy', 'Prices and rations in KSh', 'Run through county early-years departments'], sources: [S('Randomised evaluation report')] },
    { id: 'demo-sms-stock-reporting', demo: true, name: 'DEMO — Text-message medicine stock reports', sector: 'health', description: 'Every clinic sends a weekly text with its stock levels; shortages trigger a delivery within 72 hours.',
      where: { country: 'Demoland (fictional country)', region: 'Eastern Province (fictional)', reach: '420 clinics (demo)' }, who: { agency: 'Demoland Medical Stores (fictional)', partners: [] },
      startYear: 2018, status: { value: 'running', date: '2026-05-01', source: S('Medical stores report') },
      whyItWorks: ['Works on any phone, no internet app needed at clinics', 'A named officer must act within 72 hours'],
      cost: { total: 350000, perBeneficiary: 0.4, currency: 'EUR', year: 2023, rate: { kesPerUnit: 141.5, date: '2023-12-31', source: S('Central bank rate') }, evidence: 'independent', source: S('Evaluation') },
      results: [res('Clinics reporting stock-outs', '%', 'lower', 35, 2018, 12, 2023, ['Provinces without the system (placeholder)', 33, 29], 'independent')],
      solves: [{ indicator: 'stockouts' }], adopt: { budgetMinKES: 30000000, technology: 'Bulk SMS gateway and a dashboard at the county store', needsConnectivity: true },
      adaptForKenya: ['Link to KEMSA and county stores', 'Data protection review under the Data Protection Act'], sources: [S('Independent evaluation')] },
    { id: 'demo-water-kiosks', demo: true, name: 'DEMO — Prepaid water kiosks', sector: 'water', description: 'Solar-powered kiosks sell treated water with prepaid tokens.',
      where: { country: 'Kenya', county: 'Demo County Plains (fictional)', reach: '40 kiosks (demo)' }, who: { agency: 'County water company (demo)', partners: [] },
      startYear: 2025, status: { value: 'running', date: '2026-09-01', source: S('Water company report') },
      whyItWorks: ['Prepaid tokens fund maintenance'],
      results: [res('Households with safe drinking water', '%', 'higher', 41, 2025, 49, 2026, null, 'self')],
      solves: [{ indicator: 'water_access' }], adopt: { budgetMinKES: 25000000 }, lessons: ['Only one year of data: listed as Promising'], sources: [S('Water company report')] },
    { id: 'demo-market-stalls', demo: true, kind: 'stalled', name: 'DEMO — Market stalls upgrade', sector: 'jobs', description: 'Market upgrade that stopped after the first phase.',
      where: { country: 'Kenya', county: 'Demo County Highland (fictional)', reach: '1 of 4 markets (demo)' }, who: { agency: 'County Trade Department (demo)', partners: [] },
      startYear: 2022, status: { value: 'stopped', date: '2025-03-01', source: S('Budget implementation review') },
      cost: { total: 60000000, currency: 'KES', year: 2024, evidence: 'audited', source: S('Auditor report') },
      results: [], audit: [{ finding: 'Payments made for works not done (demo)', serious: true, resolved: false, source: S('Auditor report') }],
      lessons: ['Contract paid ahead of completed works; pay against certified progress'], sources: [S('Auditor report')] }
  ];
  return programs.map(p => normaliseProgram(p).program);
}
/** Placeholder county profiles for the local demo. Figures are NOT real. */
export function demoProfiles() {
  const s = { url: 'https://example.org/demo-source', title: 'DEMO placeholder figure', publisher: 'Demo fixture' };
  const ind = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { value: v, year: 2025, source: s }]));
  return {
    national: { placeholder: true, indicators: ind({ stockouts: 21, facility_births: 70, transition: 80, water_access: 60, own_revenue: 70 }) },
    profiles: [
      { county: 'Nakuru', placeholder: true, budgetKES: 19e9, connectivity: 72, indicators: ind({ stockouts: 38, facility_births: 64, transition: 83, water_access: 55, own_revenue: 74 }), sources: [s] },
      { county: 'Kisumu', placeholder: true, budgetKES: 13e9, connectivity: 45, indicators: ind({ stockouts: 26, facility_births: 74, transition: 72, water_access: 66, own_revenue: 61 }), sources: [s] },
      { county: 'Turkana', placeholder: true, budgetKES: 14e9, connectivity: 20, indicators: ind({ stockouts: 44, facility_births: 41, transition: 52, water_access: 38, own_revenue: 48 }), sources: [s] }
    ]
  };
}
