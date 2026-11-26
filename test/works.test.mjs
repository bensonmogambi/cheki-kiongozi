// "What Works" rules: inclusion criteria, status rules, currency conversion, county matching.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normaliseProgram, inclusion, canShowKeep, toKES, matchCounties, programsForCounty, present, demoWorks, demoProfiles, campaignHidesLeaders, normaliseProfile } from '../works.mjs';

const src = { url: 'https://example.org/x', title: 'Report' };
const base = (over = {}) => ({
  name: 'Test program', sector: 'health', where: { country: 'Kenya', county: 'Testland' },
  status: { value: 'running', date: '2026-01-01', source: src },
  results: [{ metric: 'Stock-outs', unit: '%', better: 'lower', baseline: { value: 40, year: 2020 }, latest: { value: 10, year: 2023 }, comparison: { label: 'National', baseline: { value: 40, year: 2020 }, latest: { value: 35, year: 2023 } }, evidence: 'official', source: src }],
  solves: [{ indicator: 'stockouts' }], adopt: { budgetMinKES: 100 },
  ...over
});
const P = over => normaliseProgram(base(over)).program;

test('inclusion: a fully evidenced program is Working', () => {
  assert.equal(inclusion(P()).tier, 'working');
});
test('inclusion: fewer than two years of data → Promising', () => {
  const p = P({ results: [{ ...base().results[0], latest: { value: 10, year: 2021 } }] });
  const inc = inclusion(p);
  assert.equal(inc.tier, 'promising'); assert.equal(inc.tests.find(t => t.id === 'twoYears').pass, false);
});
test('inclusion: a result without a source → Promising', () => {
  assert.equal(inclusion(P({ results: [{ ...base().results[0], source: null }] })).tier, 'promising');
});
test('inclusion: no comparison, or not beating it → Promising', () => {
  assert.equal(inclusion(P({ results: [{ ...base().results[0], comparison: null }] })).tier, 'promising');
  const same = { label: 'National', baseline: { value: 40, year: 2020 }, latest: { value: 5, year: 2023 } }; // comparison improved more
  assert.equal(inclusion(P({ results: [{ ...base().results[0], comparison: same }] })).tier, 'promising');
});
test('inclusion: serious unresolved audit finding → Promising; resolved → Working', () => {
  assert.equal(inclusion(P({ audit: [{ finding: 'x', serious: true, resolved: false, source: src }] })).tier, 'promising');
  assert.equal(inclusion(P({ audit: [{ finding: 'x', serious: true, resolved: true, source: src }] })).tier, 'working');
});
test('evidence: press releases and social media are not accepted for results', () => {
  const r = normaliseProgram(base({ results: [{ ...base().results[0], source: { ...src, type: 'press_release' } }] }));
  assert.equal(r.program.results.length, 0);
  assert.match(r.problems.join(' '), /press release/);
});
test('status: "Keep it running" only when Working AND Running', () => {
  assert.equal(canShowKeep(P()), true);
  for (const value of ['disrupted', 'dispute', 'paused', 'stopped']) assert.equal(canShowKeep(P({ status: { value, source: src } })), false, value);
  assert.equal(canShowKeep(P({ results: [] })), false);
});
test('status: In dispute needs both sides with sources', () => {
  const r = normaliseProgram(base({ status: { value: 'dispute', source: src }, disputes: [{ side: 'A', statement: 'Says yes', source: src }] }));
  assert.match(r.problems.join(' '), /each side/);
});
test('currency: KES passes through; foreign needs a rate', () => {
  assert.equal(toKES(1000, 'KES'), 1000);
  assert.equal(toKES(100, 'USD', { kesPerUnit: 129.2 }), 12920);
  assert.equal(toKES(100, 'USD'), null);
  const r = normaliseProgram(base({ cost: { total: 5, currency: 'USD' } }));
  assert.match(r.problems.join(' '), /exchange rate/);
  assert.equal(present(P({ cost: { total: 1000, perBeneficiary: 2, currency: 'EUR', rate: { kesPerUnit: 140, date: '2024-01-01' } } })).cost.kesTotal, 140000);
});
const national = { indicators: { stockouts: { value: 20, year: 2025 } } };
const prof = (county, v, budgetKES = 1000, connectivity = 80) => ({ county, budgetKES, connectivity, indicators: { stockouts: { value: v, year: 2025 } } });
test('matching: suggests only where the problem is worse than national, ranked by gap', () => {
  const m = matchCounties(P(), [prof('A', 30), prof('B', 50), prof('C', 15)], national);
  assert.deepEqual(m.map(x => x.county), ['B', 'A']);
  assert.match(m[0].line, /stock-outs at 50% \(2025\) vs national 20% \(2025\); budget meets minimum/);
  assert.equal(m[0].wording, 'could consider');
});
test('matching: skips counties below the minimum budget, flags connectivity to check', () => {
  assert.equal(matchCounties(P(), [prof('A', 30, 50)], national).length, 0);
  const m = matchCounties(P({ adopt: { budgetMinKES: 100, needsConnectivity: true } }), [prof('A', 30, 1000, 20)], national);
  assert.match(m[0].line, /needs facility internet \(check\)/);
});
test('matching: never suggests the county where it already runs; no leader names in lines', () => {
  assert.equal(matchCounties(P(), [prof('Testland', 90)], national).length, 0);
  const p = P({ who: { leader: { name: 'Jane Leader', termStart: 2020 } } });
  assert.ok(!matchCounties(p, [prof('A', 30)], national).some(m => /Jane/.test(m.line)));
});
test('county view and campaign rule', () => {
  const list = programsForCounty('A', [P()], [prof('A', 30)], national);
  assert.equal(list.length, 1);
  assert.equal(campaignHidesLeaders({ HIDE_LEADERS_IN_CAMPAIGN: 'true', CAMPAIGN_START: '2027-05-01', CAMPAIGN_END: '2027-08-09' }, new Date('2027-06-01')), true);
  assert.equal(campaignHidesLeaders({ HIDE_LEADERS_IN_CAMPAIGN: 'true', CAMPAIGN_START: '2027-05-01', CAMPAIGN_END: '2027-08-09' }, new Date('2026-06-01')), false);
  assert.equal(present(P({ who: { leader: { name: 'X' } } }), { hideLeaders: true }).who.leader, null);
  assert.equal(normaliseProfile({ county: 'Nakuru', indicators: { stockouts: { value: 3 } } }, ['Nakuru']).error.includes('source'), true);
});
test('demo seed: labelled, mixed, one in dispute, tiers as intended', () => {
  const d = demoWorks();
  assert.ok(d.length >= 6 && d.length <= 10 && d.every(p => p.demo && /^DEMO/.test(p.name)));
  assert.ok(d.some(p => p.where.country !== 'Kenya'));
  const tiers = Object.fromEntries(d.map(p => [p.id, inclusion(p).tier]));
  assert.equal(tiers['demo-water-kiosks'], 'promising');
  assert.equal(tiers['demo-market-stalls'], 'stalled');
  assert.equal(tiers['demo-pooled-medicines'], 'working');
  assert.equal(canShowKeep(d.find(p => p.id === 'demo-pooled-medicines')), false);
  const { profiles, national: nat } = demoProfiles();
  assert.ok(matchCounties(d.find(p => p.id === 'demo-sms-stock-reporting'), profiles, nat).length >= 2);
});
