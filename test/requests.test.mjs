// Information requests (Access to Information Act, 2016), the data explorer, and the real Nakuru data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../requests.mjs';
import * as D from '../datasets.mjs';
import { realBudgets, LEADERS, OFFICES, seedReal, nationalYear } from '../real-data.mjs';
import { normaliseYear, summariseYear } from '../national-budget.mjs';
import { summarise as summariseBudget } from '../budgets.mjs';
import { loadAreas } from '../directory/areas.mjs';

const DAY = 864e5, t0 = new Date('2026-11-02T07:00:00Z'), at = d => new Date(t0.getTime() + d * DAY);
const office = { id: 'o1', name: 'County Treasury', email: 't@x.invalid', token: 'k'.repeat(48), active: true };
const sent = (over = {}) => ({ id: 'r1', officeId: 'o1', subject: 'Payment records', details: 'x'.repeat(50), status: 'awaiting', sentAt: t0.toISOString(), firstSentAt: t0.toISOString(), events: [], ...over });

test('validation: an active office, a title, sufficient particulars (s.8) and the confirmation', () => {
  const ok = { officeId: 'o1', subject: 'Payment vouchers for Njoro CAIP', details: 'Copies of every payment voucher for the County Aggregation and Industrial Park in FY 2024/25.', understood: true };
  assert.ok(R.normaliseRequest(ok, [office]).request);
  assert.match(R.normaliseRequest({ ...ok, officeId: 'x' }, [office]).error, /office/);
  assert.match(R.normaliseRequest(ok, [{ ...office, active: false }]).error, /office/, 'switched-off offices cannot receive requests');
  assert.match(R.normaliseRequest({ ...ok, details: 'everything please' }, [office]).error, /s\.8/);
  assert.match(R.normaliseRequest({ ...ok, understood: false }, [office]).error, /public/);
});

test('deadlines: 21 days (s.9(1)), 48 hours when life or liberty is at stake (s.9(2))', () => {
  assert.equal(R.dueAt(sent()), at(21).toISOString());
  assert.equal(R.dueAt(sent({ urgent: true })), at(2).toISOString());
  assert.equal(R.dueAt({ ...sent(), sentAt: null, firstSentAt: null }), null, 'no deadline before it is sent');
});

test('no decision in time counts as refused (s.9(6)), and the review window is 30 days (s.14(2))', () => {
  const r = sent();
  assert.equal(R.effectiveStatus(r, at(20)), 'awaiting');
  assert.equal(R.effectiveStatus(r, at(22)), 'overdue');
  assert.equal(R.reviewDeadline(r, at(22)), at(51).toISOString());
});

test('one extension only, of 1–14 days, with a reason, before the deadline (s.9(3))', () => {
  const r = sent();
  assert.match(R.officeReply(r, 'extended', { message: 'Large volume of vouchers', extensionDays: 20 }, at(5)), /1 to 14/);
  assert.match(R.officeReply(r, 'extended', { message: '', extensionDays: 10 }, at(5)), /reason/);
  assert.equal(R.officeReply(r, 'extended', { message: 'Large volume of vouchers', extensionDays: 10 }, at(5)), null);
  assert.equal(R.dueAt(r), at(31).toISOString());
  assert.match(R.officeReply(r, 'extended', { message: 'Still searching the files', extensionDays: 4 }, at(6)), /one extension/);
  assert.equal(R.effectiveStatus(r, at(25)), 'extended', 'not overdue inside the extension');
  assert.match(R.officeReply(sent(), 'extended', { message: 'Too late for this one', extensionDays: 5 }, at(22)), /already passed/);
});

test('answers need documents or the information; refusals and partial answers need reasons (s.9(4))', () => {
  const r = sent();
  assert.match(R.officeReply(r, 'answered', { message: 'ok' }, at(3)), /link/);
  assert.match(R.officeReply(r, 'answered', { links: ['http://insecure.example/doc.pdf'] }, at(3)), /link/, 'links must be https');
  assert.equal(R.officeReply(r, 'answered', { links: ['https://nakuru.go.ke/vouchers.pdf'] }, at(3)), null);
  assert.equal(r.status, 'answered'); assert.equal(r.decidedBy, 'o1');
  assert.match(R.officeReply(sent(), 'refused', { message: 'no' }, at(3)), /reasons/);
  assert.match(R.officeReply(sent(), 'partial', { links: ['https://x.go.ke/a.pdf'] }, at(3)), /withheld/);
});

test('transfer keeps the original deadline (s.10(3))', () => {
  const r = sent();
  assert.equal(R.officeReply(r, 'transferred', { message: 'Held by the NG-CDF office' }, at(2)), null);
  assert.equal(r.officeId, null); assert.equal(r.sentAt, null);
  r.officeId = 'o2'; R.markSent(r, { to: 'b@x', status: 'sent' }, at(4));
  assert.equal(R.dueAt(r), at(21).toISOString(), 'still 21 days from the first request');
});

test('requester verdict only after a decision; an incomplete answer opens the review window', () => {
  const r = sent();
  assert.match(R.requesterVerdict(r, true, '', at(2)), /no decision/);
  R.officeReply(r, 'answered', { links: ['https://x.go.ke/a.pdf'] }, at(3));
  assert.equal(R.reviewDeadline(r, at(4)), null, 'nothing to review while the requester has not objected');
  R.requesterVerdict(r, false, 'Vouchers for Q3 missing', at(4));
  assert.equal(R.reviewDeadline(r, at(4)), at(33).toISOString());
});

test('office figures: on time vs late vs no answer; median needs 3 decisions', () => {
  const a = sent({ id: 'a' }); R.officeReply(a, 'answered', { links: ['https://x.go.ke/a.pdf'] }, at(5));
  const b = sent({ id: 'b' }); R.officeReply(b, 'refused', { message: 'Exempt under section 6(1)(c)' }, at(10));
  const c = sent({ id: 'c' });
  const s = R.officeStats(office, [a, b, c], at(30));
  assert.deepEqual([s.sent, s.answered, s.refused, s.onTime, s.overdue, s.waiting, s.medianDaysToDecide], [3, 1, 1, 2, 1, 0, null]);
});

test('the formal email cites the Act and carries the reply link; demo never names a real requester', () => {
  const m = R.buildRequestEmail(sent(), office, { baseUrl: 'https://cheki.example', requester: 'Jane Wanjiru' }, at(0));
  assert.match(m.subject, /^Access to Information request: Payment records/);
  for (const s of ['SECTION 8', 'section 9(1)', 'section 12(1)', 'section 10', 'Jane Wanjiru, a citizen of Kenya', 'https://cheki.example/office?t=' + 'k'.repeat(48), 'https://cheki.example/requests?id=r1']) assert.ok(m.text.includes(s), s);
  assert.equal(R.requesterName({ MVP_DEMO_MODE: 'true', REQUESTS_REQUESTER_NAME: 'Jane' }).startsWith('DEMO'), true);
  assert.equal(R.requesterName({}), '', 'no name set means no requests are sent');
});

test('data explorer: filters, counts, CSV safety, and no private fields', () => {
  const state = { ratings: [{ county: 'Nakuru', office: 'MP', leader: 'A', fy: '2026/27', scores: { roads: 6 }, voterHash: 'secret-hash', comment: 'private words', createdAt: '2026-11-01T00:00:00Z' }, { county: 'Kisumu', office: 'MP', leader: 'B', scores: { roads: 2 }, createdAt: '2026-11-05T00:00:00Z' }],
    problems: [{ id: 'p1', category: 'roads', county: 'Nakuru', status: 'open', reporterKeyHash: 'h', location: { lat: 1, lng: 36 }, events: [] }], offices: [{ ...office, token: 'tok' }] };
  const q = D.query(state, 'ratings', { filters: { county: 'Nakuru' } });
  assert.equal(q.total, 1); assert.equal(q.rows[0].hasComment, 'yes');
  const all = JSON.stringify([D.query(state, 'ratings').rows, D.query(state, 'problems').rows, D.query(state, 'offices').rows]);
  for (const secret of ['secret-hash', 'private words', '"h"', 'lat', 'tok']) assert.equal(all.includes(secret), false, `leaks ${secret}`);
  assert.deepEqual(D.query(state, 'ratings', { groupBy: 'county' }).groups.map(g => g.count), [1, 1]);
  assert.equal(D.query(state, 'ratings', { from: '2026-11-03' }).total, 1);
  assert.ok(D.toCsv(['a'], [{ a: '=HYPERLINK("x")' }]).includes(`"'=HYPERLINK`), 'formula injection neutralised');
  assert.match(D.query(state, 'nope').error, /Unknown/);
});

test('real data: Nakuru only, real wards and constituencies, sources on everything, no invented figures', () => {
  const areas = loadAreas().Nakuru;
  const budgets = realBudgets();
  for (const b of budgets) {
    assert.match(b.source.url, /^https:\/\/(mzalendo\.com|nakuru\.go\.ke)\//, b.id);
    if (b.level === 'ng-cdf') { assert.ok(areas[b.area], `${b.area} is a Nakuru constituency`); assert.equal(b.spent, null, 'NG-CDF spending is not published, so it is not filled in'); }
    const s = summariseBudget(b);
    assert.ok(b.spent == null ? s.untraced === null : s.untraced >= 0);
  }
  const county = budgets.find(b => b.level === 'county');
  assert.equal(county.allocated, 9310143003); assert.equal(county.spent, 3616293400); assert.equal(Math.round(county.spent / county.allocated * 100), 39, 'matches the report’s 39%');
  assert.equal(budgets.filter(b => b.level === 'ng-cdf').length, 11);
  assert.equal(LEADERS.filter(l => l.office === 'MP').length, 11);
  for (const l of LEADERS) { assert.match(l.source.url, /^https?:\/\/(www\.)?(parliament|nakuru)\.go\.ke\//); if (l.office === 'MP') assert.ok(areas[l.area]); }
  assert.equal(OFFICES[0].active, false, 'the real county contact starts switched off');
  const state = { budgets: [], offices: [], leaderDirectory: [] };
  assert.equal(seedReal(state, { newToken: () => 't' }), 11 + 1 + 1 + 1 + LEADERS.length, 'budgets, office, national year, leaders');
  assert.equal(state.nationalBudget[0].id, 'real-2024-25');
  assert.equal(seedReal(state, { newToken: () => 't' }), 0, 'seeding twice adds nothing');
});

test('real national budget FY 2024/25: valid, sourced, and the figures add up', () => {
  const r = normaliseYear(nationalYear());
  assert.ok(r.year, r.error); assert.deepEqual(r.problems, []);
  const y = summariseYear(r.year), B = 1e9;
  assert.equal(y.real, true);
  // Released = ministries' development 335.08 + recurrent 1,442.66 + CFS 1,790.70 + counties 418.26 (report, PDF page 23).
  assert.equal(Math.round(y.totals.released / 1e7), Math.round((335.08 + 1442.66 + 1790.70 + 418.26) * B / 1e7));
  // The four parts of spending add up to the reported total exactly.
  assert.equal(Math.round(y.split.reduce((n, p) => n + p.spent, 0) / 1e7), Math.round(4031.11 * B / 1e7));
  assert.equal(Math.round(y.split.find(p => p.key === 'debt').spent / 1e7), Math.round((540.12 + 366.80 + 678.25) * B / 1e7), 'debt = external + domestic principal + domestic interest');
  // Tax receipts = FY 2023/24 receipts + the reported increase.
  assert.equal(y.revenue.collected, Math.round(2161080036283 + 96731627180.60));
  assert.equal(y.sectors.length, 10);
  assert.equal(y.sectors.filter(x => x.allocated != null).length, 1, 'only the allocation stated in the text (Education) is shown');
  assert.equal(y.sectors.find(x => x.name === 'Education').spentPct, 98.7);
  for (const x of y.sectors) { assert.ok(x.spentPct > 0 && x.sources[0].url.startsWith('https://libraryir.parliament.go.ke/'), x.name); if (x.allocated == null) assert.match(x.note, /not legible/); }
  assert.equal(y.promises.length, 8);
  for (const p of y.promises) assert.ok(p.sources.some(s => s.url.startsWith('https://www.treasury.go.ke/') && /page \d+/.test(s.locator)), p.text);
  assert.equal(y.audit.length, 0, 'no audit figures until they are read and checked'); assert.ok(y.auditLink.url.startsWith('https://www.oagkenya.go.ke/'));
});
