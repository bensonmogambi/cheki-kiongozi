// Report a problem: routing, the office/resident lifecycle, fair "days to fix", and the daily email.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../problems.mjs';
import { loadAreas } from '../directory/areas.mjs';

const areas = loadAreas();
const DAY = 864e5;
const t0 = new Date('2026-11-01T06:00:00Z');
const at = d => new Date(t0.getTime() + d * DAY);
const office = (id, level, covers, extra = {}) => ({ id, name: id, level, county: 'Nakuru', constituency: level === 'constituency' ? 'Njoro' : '', email: `${id}@x.invalid`, sourceUrl: 'https://x', covers, active: true, token: 't'.repeat(48), ...extra });
const offices = [office('roads', 'county', ['roads', 'lights']), office('general', 'county', ['health', 'other']), office('njoro', 'constituency', ['school'])];
const prob = (over = {}) => ({ id: 'p1', category: 'roads', county: 'Nakuru', constituency: 'Njoro', ward: 'Njoro', place: 'Main road', description: 'Big potholes', status: 'open', officeId: 'roads', events: [], ...over });

test('routing: county departments, NG-CDF by constituency, fallback, none', () => {
  assert.equal(P.routeProblem(offices, prob()).id, 'roads');
  assert.equal(P.routeProblem(offices, prob({ category: 'school' })).id, 'njoro');
  assert.equal(P.routeProblem(offices, prob({ category: 'school', constituency: 'Molo' })), null, 'no NG-CDF contact for Molo');
  assert.equal(P.routeProblem(offices, prob({ category: 'water' })).id, 'general', 'falls back to the office that takes "other"');
  assert.equal(P.routeProblem(offices, prob({ county: 'Kisumu' })), null, 'no verified office in Kisumu');
  assert.equal(P.routeProblem([{ ...offices[0], active: false }], prob()), null, 'switched-off offices get nothing');
});

test('report validation: real areas, a description, a place, and the public-problem confirmation', () => {
  const ok = { category: 'roads', county: 'Nakuru', constituency: 'Njoro', ward: 'Lare', place: 'Lare junction', description: 'Potholes across the whole road.', publicProblem: true };
  assert.ok(P.normaliseProblem(ok, areas).problem);
  assert.match(P.normaliseProblem({ ...ok, ward: 'Kileleshwa' }, areas).error, /ward/);
  assert.match(P.normaliseProblem({ ...ok, category: 'politics' }, areas).error, /kind of problem/);
  assert.match(P.normaliseProblem({ ...ok, description: 'bad' }, areas).error, /Describe/);
  assert.match(P.normaliseProblem({ ...ok, publicProblem: false }, areas).error, /public problem/);
  assert.equal(P.normaliseProblem({ ...ok, description: 'Potholes <script>x</script> everywhere now' }, areas).problem.description.includes('<'), false);
});

test('office contacts: official email, a source page, and matching categories', () => {
  const ok = { name: 'Nakuru Roads', level: 'county', county: 'Nakuru', email: 'roads@nakuru.go.ke', sourceUrl: 'https://nakuru.go.ke/roads', covers: ['roads', 'school'] };
  assert.deepEqual(P.normaliseOffice(ok, areas).office.covers, ['roads'], 'a county office cannot take NG-CDF school buildings');
  assert.match(P.normaliseOffice({ ...ok, sourceUrl: 'http://x' }, areas).error, /https/);
  assert.match(P.normaliseOffice({ ...ok, email: 'nope' }, areas).error, /email/);
  assert.match(P.normaliseOffice({ ...ok, level: 'constituency', covers: ['school'] }, areas).error, /constituency/);
  assert.ok(P.normaliseOffice({ ...ok, level: 'constituency', constituency: 'Njoro', covers: ['school'] }, areas).office);
});

test('lifecycle: office claims fixed, a resident disputes, office fixes, resident confirms', () => {
  const p = prob({ notifiedAt: at(0).toISOString() });
  assert.match(P.officeReply(p, 'fixed_claimed', '', at(2)), /what was done/);
  assert.equal(P.officeReply(p, 'fixed_claimed', 'Patched', at(2)), null);
  assert.equal(p.status, 'fixed_claimed');
  assert.equal(P.residentConfirm(p, false, { byReporter: true }, at(3)), null);
  assert.equal(p.status, 'in_progress'); assert.equal(p.disputes, 1);
  P.officeReply(p, 'fixed_claimed', 'Properly fixed now', at(9));
  P.residentConfirm(p, true, {}, at(10));
  assert.equal(p.status, 'fixed'); assert.equal(p.fixedAt, at(9).toISOString(), 'counted to the claim that residents accepted');
  assert.equal(P.officeReply(p, 'acknowledged', '', at(11)), 'This report is closed.');
});

test('"not our office" sends the report back for routing and resets the clock', () => {
  const p = prob({ notifiedAt: at(0).toISOString(), digestedAt: at(0).toISOString() });
  assert.match(P.officeReply(p, 'not_ours', '', at(1)), /which office/);
  P.officeReply(p, 'not_ours', 'Kenya Power handles this', at(1));
  assert.equal(p.officeId, null); assert.equal(p.notifiedAt, null); assert.equal(p.previousOfficeId, 'roads'); assert.ok(p.misrouted);
});

test('a fix nobody disputes for 14 days counts as fixed', () => {
  const p = prob({ notifiedAt: at(0).toISOString() });
  P.officeReply(p, 'fixed_claimed', 'Patched the road', at(5));
  assert.equal(P.settleUnchallenged([p], at(18)), 0);
  assert.equal(P.settleUnchallenged([p], at(19)), 1);
  assert.equal(p.status, 'fixed'); assert.equal(p.confirmedBy, 'unchallenged'); assert.equal(p.fixedAt, at(5).toISOString());
});

test('days to fix is fair: only emailed reports, median needs 3 fixes', () => {
  const o = offices[0];
  const fixed = d => { const p = prob({ id: 'f' + d, notifiedAt: at(0).toISOString() }); P.officeReply(p, 'fixed_claimed', 'Patched the road', at(d)); P.residentConfirm(p, true, {}, at(d + 1)); return p; };
  const never = prob({ id: 'n', notifiedAt: null });
  let s = P.officeStats(o, [fixed(2), fixed(10), never], at(20));
  assert.equal(s.told, 2, 'a report the office was never told about does not count');
  assert.equal(s.medianDaysToFix, null, 'two fixes are too few for a median');
  s = P.officeStats(o, [fixed(2), fixed(10), fixed(4), prob({ id: 'o', notifiedAt: at(5).toISOString() })], at(20));
  assert.equal(s.medianDaysToFix, 4); assert.equal(s.open, 1); assert.equal(s.unanswered, 1); assert.equal(s.oldestOpenDays, 15);
});

test('daily email: one per office, only new reports, with the reply link; notified only once it goes', () => {
  const state = { offices, problems: [prob({ id: 'a' }), prob({ id: 'b', category: 'lights' }), prob({ id: 'c', officeId: 'njoro', category: 'school', digestedAt: at(0).toISOString() }), prob({ id: 'd', officeId: null })] };
  const mails = P.buildDigests(state, 'https://cheki.example', at(1));
  assert.equal(mails.length, 1); assert.deepEqual(mails[0].problemIds, ['a', 'b']);
  assert.match(mails[0].subject, /^2 new resident reports for roads/);
  assert.ok(mails[0].text.includes('https://cheki.example/office?t=' + 't'.repeat(48)));
  assert.equal(state.problems[0].notifiedAt, undefined, 'building an email does not start the clock');
  P.markNotified(state, { ...mails[0], status: 'sent' }, at(1));
  assert.equal(state.problems[0].notifiedAt, at(1).toISOString());
  assert.equal(state.problems[0].events.at(-1).type, 'office_notified');
});

test('email config: demo never sends; real sending needs a provider, key, sender and an https site address', () => {
  assert.equal(P.mailConfig({ MVP_DEMO_MODE: 'true', MAIL_PROVIDER: 'brevo', MAIL_API_KEY: 'k', MAIL_FROM: 'a@b.c', PUBLIC_BASE_URL: 'https://x' }).sending, false);
  assert.equal(P.mailConfig({}).sending, false);
  assert.equal(P.mailConfig({ MAIL_PROVIDER: 'postmark', MAIL_API_KEY: 'k', MAIL_FROM: 'a@b.c', PUBLIC_BASE_URL: 'http://x' }).sending, false);
  assert.equal(P.mailConfig({ MAIL_PROVIDER: 'postmark', MAIL_API_KEY: 'k', MAIL_FROM: 'a@b.c', PUBLIC_BASE_URL: 'https://x' }).sending, true);
});

test('sending: the right request for Brevo and Postmark, and errors surface', async () => {
  const calls = [];
  const fake = ok => async (url, init) => { calls.push({ url, headers: init.headers, body: JSON.parse(init.body) }); return { ok, status: ok ? 200 : 401, json: async () => ({ message: 'Key not found' }) }; };
  process.env.MAIL_API_KEY = 'secret-key';
  const mail = { to: 'roads@nakuru.go.ke', subject: 'S', text: 'T' };
  await P.sendMail({ provider: 'brevo', from: 'a@b.c', fromName: 'CK' }, mail, fake(true));
  assert.equal(calls[0].url, 'https://api.brevo.com/v3/smtp/email'); assert.equal(calls[0].headers['api-key'], 'secret-key'); assert.equal(calls[0].body.to[0].email, mail.to);
  await P.sendMail({ provider: 'postmark', from: 'a@b.c', fromName: 'CK' }, mail, fake(true));
  assert.equal(calls[1].headers['X-Postmark-Server-Token'], 'secret-key'); assert.equal(calls[1].body.To, mail.to); assert.equal(calls[1].body.TextBody, 'T');
  await assert.rejects(P.sendMail({ provider: 'brevo', from: 'a@b.c', fromName: 'CK' }, mail, fake(false)), /brevo refused the email \(401\): Key not found/);
  delete process.env.MAIL_API_KEY;
});

test('public view hides who reported it and the exact location', () => {
  const v = P.publicProblem(prob({ reporterKeyHash: 'h', location: { lat: 1, lng: 36 }, notifiedAt: at(0).toISOString() }), offices, at(3));
  assert.equal('reporterKeyHash' in v, false); assert.equal('location' in v, false);
  assert.equal(v.daysOpen, 3); assert.equal(v.office.name, 'roads');
});

test('demo pilot: Nakuru only, undeliverable .invalid addresses, consistent states', () => {
  const d = P.demoPilot(t0);
  assert.ok(d.offices.every(o => o.county === 'Nakuru' && o.email.endsWith('.invalid')));
  const s = P.officeStats(d.offices[0], d.problems, t0);
  assert.equal(s.fixed, 3); assert.equal(s.medianDaysToFix, 9, 'fixes took 9, 4 and 11 days');
  assert.ok(d.problems.every(p => P.normaliseProblem({ ...p, publicProblem: true }, areas).problem), 'demo reports use real wards');
});
