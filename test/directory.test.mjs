// Leader Directory Sync tests. No live websites: adapters run against saved copies of the
// official pages (test/fixtures) and the fetcher runs against a fake fetch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareNames, displayName } from '../directory/names.mjs';
import { nationalAssembly, senate } from '../directory/adapters/parliament.mjs';
import { assemblyAdapters } from '../directory/adapters/county-assembly.mjs';
import { findConstituency, findWard, findCounty } from '../directory/areas.mjs';
import { parseRobots, robotsAllows, createFetcher } from '../directory/fetcher.mjs';
import { ensureDirectoryState, runSync, applyProposal, compareRecord, proposalsFromRows, reportProblem, rebuildLegacyDirectory, coverage } from '../directory/sync.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = name => readFileSync(path.join(here, 'fixtures', name), 'utf8');
const NA = 'http://www.parliament.go.ke/the-national-assembly/mps';

/* ---------------- Name matching ---------------- */
test('names: titles, honours and word order are ignored', () => {
  assert.equal(compareNames('HON. (DR.) AMOLLO PAUL OTIENDE, CS, CBS', 'Paul Otiende Amollo').verdict, 'same');
  assert.equal(compareNames('Sen. Sifuna Edwin Watenya', 'Edwin Sifuna Watenya').verdict, 'same');
  assert.equal(compareNames('H.E. Eng. John Doe Kamau', 'John Kamau Doe').verdict, 'same');
});
test('names: initials and small spelling differences are "likely", never silently "same"', () => {
  assert.equal(compareNames('J. Kamau Mwangi', 'John Kamau Mwangi').verdict, 'likely');
  assert.equal(compareNames('Sifuna Edwin Watenya', 'Sifuna Edwine Watenya').verdict, 'likely');
  assert.equal(compareNames('Cherarkey Samson K', 'Cherarkey Samson Kiprotich').verdict, 'likely');
});
test('names: different people are "different"', () => {
  assert.equal(compareNames('Edwin Sifuna', 'Boni Khalwale').verdict, 'different');
  assert.equal(compareNames('Paul Abuor', 'Paul Otiende Amollo').verdict, 'different');
});
test('names: display name drops titles but keeps apostrophes and initials', () => {
  assert.equal(displayName("HON KING'OLA PATRICK MAKAU, CBS"), "King'ola Patrick Makau");
  assert.equal(displayName('HON. (AMB.) LANGAT BENJAMIN KIPKIRUI'), 'Langat Benjamin Kipkirui');
  assert.equal(displayName('Sen. Cherarkey Samson K'), 'Cherarkey Samson K.');
  assert.equal(displayName('Sen. Ali Ibrahim Roba, EGH, MP'), 'Ali Ibrahim Roba');
});

/* ---------------- Areas ---------------- */
test('areas: official spellings, accents and close spellings resolve', () => {
  assert.equal(findCounty('MURANGÁ'), "Murang'a");
  assert.equal(findCounty('TAITA TAVETA'), 'Taita-Taveta');
  assert.equal(findConstituency('Nairobi', 'KAMKUNJI'), 'Kamukunji');
  assert.equal(findWard('Nairobi', 'Waithaka').constituency, 'Dagoretti South');
  assert.equal(findConstituency('Nairobi', 'Atlantis'), '');
});

/* ---------------- Adapters (saved official pages) ---------------- */
test('adapter: National Assembly page → MPs and Woman Reps, nominated skipped', () => {
  const out = nationalAssembly.parse(fixture('parliament-mps-page2.html'), NA);
  assert.equal(out.records.length, 9);
  const wr = out.records.find(r => r.office === 'Woman Representative');
  assert.equal(wr.county, 'Tana River'); assert.match(wr.name, /AMINA DIKA/);
  const kam = out.records.find(r => r.area === 'Kamukunji');
  assert.equal(kam.office, 'MP'); assert.equal(kam.county, 'Nairobi');
  assert.ok(out.records.every(r => r.photoUrl.startsWith('http://www.parliament.go.ke/sites/default/files/')));
  assert.ok(out.records.every(r => r.profileUrl.startsWith('http://www.parliament.go.ke/the-national-assembly/')));
  assert.deepEqual(out.skipped.map(s => s.reason), ['nominated member']);
  assert.match(out.next, /page=2$/);
});
test('adapter: Senate page → elected senators by county', () => {
  const out = senate.parse(fixture('parliament-senators.html'), 'http://www.parliament.go.ke/the-senate/senators');
  assert.equal(out.records.length, 6);
  assert.deepEqual(out.records.map(r => r.county), ['Nairobi', 'Kakamega', 'Mandera', 'Kwale', 'Baringo', 'Nandi']);
  assert.equal(out.skipped.length, 4);
  assert.ok(out.next.includes('page=1'));
});
test('adapter: Nairobi County Assembly → MCAs with official wards and photos', () => {
  const out = assemblyAdapters[0].parse(fixture('nairobi-assembly.html'), 'https://nairobiassembly.go.ke/members/elected-third-assembly/');
  assert.equal(out.records.length, 11);
  const w = out.records.find(r => r.ward === 'Waithaka');
  assert.equal(w.constituency, 'Dagoretti South'); assert.match(w.name, /Kiragu/); assert.match(w.photoUrl, /^https:\/\/nairobiassembly\.go\.ke\//);
  assert.equal(out.skipped.length, 1); // the Speaker has no ward
  assert.equal(out.next, 'https://nairobiassembly.go.ke/members/elected-third-assembly/page/2/');
});

/* ---------------- Robots + fetcher ---------------- */
test('robots: longest match wins, "Disallow: /" blocks everything', () => {
  const r = parseRobots('User-agent: *\nDisallow: /core/\nAllow: /core/*.css$\nDisallow: /admin/\nDisallow:');
  assert.equal(robotsAllows(r, '/the-senate/senators'), true);
  assert.equal(robotsAllows(r, '/admin/x'), false);
  assert.equal(robotsAllows(r, '/core/a.css'), true);
  assert.equal(robotsAllows(r, '/core/a.js'), false);
  assert.equal(robotsAllows(parseRobots('User-agent: *\nDisallow: /'), '/current-governors/'), false);
  assert.equal(robotsAllows(parseRobots('User-agent: ChekiKiongoziBot\nDisallow: /\n\nUser-agent: *\nAllow: /'), '/x'), false);
});
function fakeFetch(routes, calls = []) {
  return async (url, init) => {
    calls.push({ url, ua: init.headers['User-Agent'], inm: init.headers['If-None-Match'] });
    const r = typeof routes[url] === 'function' ? routes[url]() : routes[url];
    if (!r) return { ok: false, status: 404, headers: new Map(), text: async () => '' };
    return { ok: r.status < 400, status: r.status, headers: new Map(Object.entries(r.headers || {})), text: async () => r.body || '', arrayBuffer: async () => Buffer.from(r.body || '') };
  };
}
test('fetcher: identifies itself, respects robots, retries 503 with backoff, uses the cache', async () => {
  const calls = [], sleeps = []; let n = 0;
  const fetchImpl = fakeFetch({
    'https://ok.go.ke/robots.txt': { status: 200, body: 'User-agent: *\nDisallow: /private/' },
    'https://ok.go.ke/list': () => (++n === 1 ? { status: 503 } : n === 2 ? { status: 200, body: 'hello', headers: { etag: '"v1"' } } : { status: 304 }),
    'https://blocked.go.ke/robots.txt': { status: 200, body: 'User-agent: *\nDisallow: /' }
  }, calls);
  const f = createFetcher({ fetchImpl, sleep: async ms => { sleeps.push(ms); }, minDelayMs: 10, cacheDir: mkdtempSync(path.join(tmpdir(), 'ck-cache-')) });
  assert.equal((await f.getText('https://ok.go.ke/list')).text, 'hello');
  assert.ok(sleeps.some(ms => ms >= 2000), 'backed off after 503');
  const again = await f.getText('https://ok.go.ke/list');
  assert.equal(again.text, 'hello'); assert.equal(again.fromCache, true);
  assert.equal(calls.at(-1).inm, '"v1"');
  assert.ok(calls.every(c => /^ChekiKiongoziBot\//.test(c.ua)));
  await assert.rejects(f.getText('https://ok.go.ke/private/x'), e => e.robots === true);
  await assert.rejects(f.getText('https://blocked.go.ke/current-governors/'), e => e.robots === true);
  assert.ok(!calls.some(c => c.url === 'https://blocked.go.ke/current-governors/'), 'never requested a blocked page');
});

/* ---------------- Change detection + approval ---------------- */
const adapterFrom = (records, extra = {}) => ({ id: 'test', label: 'Test source', offices: ['MP'], hosts: ['x.go.ke'], startUrls: ['https://x.go.ke/list'], parse: () => ({ records, skipped: [], next: '' }), fetchPage: async () => ({ text: '' }), ...extra });
const mp = (name, area = 'Njoro', photoUrl = '') => ({ office: 'MP', county: 'Nakuru', area, constituency: area, name, photoUrl, profileUrl: '', sourceUrl: 'https://x.go.ke/list' });
const fresh = () => { const s = { leaderDirectory: [], users: [] }; ensureDirectoryState(s); return s; };
const approveAll = s => { for (const p of s.directoryProposals.filter(p => p.status === 'pending')) applyProposal(s, p, { actor: 'admin1' }); rebuildLegacyDirectory(s); };

test('sync: proposes, never publishes by itself', async () => {
  const s = fresh();
  await runSync(s, { adapters: [adapterFrom([mp('HON. JANE WANJIRU DOE')])], fetcher: null });
  assert.equal(s.directoryProposals.length, 1);
  assert.equal(s.directoryProposals[0].kind, 'new_leader');
  assert.equal(s.terms.length, 0); assert.equal(s.leaderDirectory.length, 0);
  approveAll(s);
  assert.equal(s.terms.length, 1); assert.equal(s.people[0].name, 'Jane Wanjiru Doe');
  assert.equal(s.leaderDirectory[0].name, 'Jane Wanjiru Doe');
  assert.equal(s.directoryProposals[0].decidedBy, 'admin1');
});
test('sync: same name again → no proposal; a repeated or rejected change is not proposed twice', async () => {
  const s = fresh();
  await runSync(s, { adapters: [adapterFrom([mp('Jane Wanjiru Doe')])], fetcher: null }); approveAll(s);
  await runSync(s, { adapters: [adapterFrom([mp('Hon. Doe Jane Wanjiru')])], fetcher: null });
  assert.equal(s.directoryProposals.filter(p => p.status === 'pending').length, 0);
  await runSync(s, { adapters: [adapterFrom([mp('Peter Otieno Ochieng')])], fetcher: null });
  const p = s.directoryProposals.find(x => x.status === 'pending');
  assert.equal(p.kind, 'leader_replaced');
  p.status = 'rejected';
  await runSync(s, { adapters: [adapterFrom([mp('Peter Otieno Ochieng')])], fetcher: null });
  assert.equal(s.directoryProposals.filter(x => x.status === 'pending').length, 0);
});
test('sync: replacement keeps history (old term ends, new term starts)', async () => {
  const s = fresh();
  await runSync(s, { adapters: [adapterFrom([mp('Jane Wanjiru Doe')])], fetcher: null }); approveAll(s);
  await runSync(s, { adapters: [adapterFrom([mp('Peter Otieno Ochieng')])], fetcher: null }); approveAll(s);
  assert.equal(s.terms.length, 2);
  assert.ok(s.terms[0].end); assert.equal(s.terms[1].end, null);
  assert.equal(s.people.length, 2);
  assert.deepEqual(s.leaderDirectory.map(d => d.name), ['Peter Otieno Ochieng']);
});
test('sync: spelling difference → name_change with a warning; new photo → new_photo', async () => {
  const s = fresh();
  await runSync(s, { adapters: [adapterFrom([mp('Edwin Sifuna Watenya')])], fetcher: null }); approveAll(s);
  const d1 = compareRecord(s, mp('Edwine Sifuna Watenya'));
  assert.equal(d1.kind, 'name_change'); assert.ok(d1.notes.length);
  const d2 = compareRecord(s, mp('Edwin Sifuna Watenya', 'Njoro', 'https://x.go.ke/p.jpg'));
  assert.equal(d2.kind, 'new_photo');
});
test('sync: vacated seats only after a complete run that is not suspiciously small', async () => {
  const s = fresh();
  const many = ['Njoro', 'Molo', 'Naivasha', 'Gilgil', 'Kuresoi South'].map((a, i) => mp(`Leader Number${'abcde'[i]} Person`, a));
  await runSync(s, { adapters: [adapterFrom(many)], fetcher: null }); approveAll(s);
  await runSync(s, { adapters: [adapterFrom(many.slice(0, 2))], fetcher: null }); // 2 of 5: looks broken
  assert.equal(s.directoryProposals.filter(p => p.kind === 'seat_vacated').length, 0);
  await runSync(s, { adapters: [adapterFrom(many.slice(0, 4))], fetcher: null }); // 4 of 5: plausible
  const v = s.directoryProposals.filter(p => p.kind === 'seat_vacated');
  assert.equal(v.length, 1); assert.equal(v[0].area, 'Kuresoi South');
});
test('sync: a failing source records the error and proposes nothing', async () => {
  const s = fresh();
  await runSync(s, { adapters: [adapterFrom([], { fetchPage: async () => { const e = new Error('robots.txt blocks'); e.robots = true; throw e; } })], fetcher: null });
  assert.match(s.directorySync.adapters.test.error, /robots/);
  assert.equal(s.directorySync.adapters.test.ok, false);
  assert.equal(s.directoryProposals.length, 0);
});
test('csv import and visitor reports go to the same review queue', () => {
  const s = fresh();
  const { made, problems } = proposalsFromRows(s, [
    { office: 'Governor', name: 'Jane Wanjiru Doe', county: 'Nakuru', area: '', sourceUrl: 'https://nakuru.go.ke/governor' },
    { office: 'MCA', name: 'Paul Kados Muiruri', county: 'Nairobi', area: 'Mihango', sourceUrl: 'https://nairobiassembly.go.ke/x' },
    { office: 'MP', name: 'No Such Place', county: 'Nakuru', area: 'Atlantis', sourceUrl: 'https://x.go.ke' },
    { office: 'MP', name: 'No Source Given', county: 'Nakuru', area: 'Njoro', sourceUrl: '' }
  ], { findCounty, findConstituency, findWard });
  assert.equal(made.length, 2); assert.equal(problems.length, 2);
  assert.equal(s.terms.length, 0);
  const r = reportProblem(s, { office: 'Governor', county: 'Nakuru', area: 'Nakuru', leader: 'Jane', problem: 'name', suggestedName: 'Jane W. Doe' });
  assert.equal(r.kind, 'report'); assert.equal(r.status, 'pending'); assert.equal(s.terms.length, 0);
});
test('coverage counts seats from the official area list', () => {
  const s = fresh();
  const cov = coverage(s);
  const mps = cov.find(o => o.office === 'MP');
  assert.equal(mps.seats, 290);
  assert.equal(cov.find(o => o.office === 'Governor').seats, 47);
  assert.equal(cov.find(o => o.office === 'MCA').seats, 1450);
});
