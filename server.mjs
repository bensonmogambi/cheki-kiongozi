import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHmac } from 'node:crypto';
import { promisify } from 'node:util';
import { askGuide, aiEnabled } from './guide.mjs';
import { buildInsights, insightsCsv } from './insights.mjs';
import { autoReview } from './review.mjs';
import { passwordProblems, newTotpSecret, verifyTotp, otpauthUri } from './accounts.mjs';
import { evaluate as evaluateProgram, demoPrograms, CATEGORY_LABEL as PROGRAM_CATEGORIES } from './programs.mjs';
import { summarise as summariseNational, normalise as normaliseNational, demoNational } from './national.mjs';
import { ADAPTERS, UNAVAILABLE_SOURCES } from './directory/adapters/index.mjs';
import { createFetcher } from './directory/fetcher.mjs';
import { photosSupported, photoPath } from './directory/photos.mjs';
import { ensureDirectoryState, runSync, proposalsFromRows, reportProblem, applyProposal, rebuildLegacyDirectory, coverage as directoryCoverage, SYNC_OFFICES } from './directory/sync.mjs';
import { findCounty as dirCounty, findConstituency as dirConstituency, findWard as dirWard } from './directory/areas.mjs';
import { normaliseYear, summariseYear, trend as budgetTrend, demoNationalBudget, SPLIT as BUDGET_SPLIT, PROMISE_STATUS } from './national-budget.mjs';
import * as Works from './works.mjs';
import * as Checks from './checks.mjs';
import * as Problems from './problems.mjs';
import * as Requests from './requests.mjs';
import * as Datasets from './datasets.mjs';
import { seedReal } from './real-data.mjs';
import { loadAreas } from './directory/areas.mjs';
import { summarise as summariseBudget, detail as budgetDetail, demoBudgets } from './budgets.mjs';

const scrypt = promisify(scryptCb);
const root = path.dirname(fileURLToPath(import.meta.url));
const storeDir = process.env.SCORECARD_DATA_DIR || path.join(root, 'data');
const storePath = path.join(storeDir, 'scorecard.json');
const sessions = new Map();
const voterSessions = new Map();
const verificationChallenges = new Map();
const attempts = new Map();
const sessionLifetimeMs = 8 * 60 * 60 * 1000;
const offices = ['Governor', 'Senator', 'MP', 'Woman Representative', 'MCA', 'CEC', 'Chief Officer', 'Ward Administrator', 'NG-CDF Fund Manager'];
const officeArea = { 'Governor':'county', 'Senator':'county', 'Woman Representative':'county', 'MP':'constituency', 'MCA':'ward', 'CEC':'county', 'Chief Officer':'county', 'Ward Administrator':'ward', 'NG-CDF Fund Manager':'constituency' };
const setupToken = randomBytes(24).toString('hex');
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.json': 'application/json; charset=utf-8' };
let state;

function newState() { return { users: [], ratings: [], reports: [], audit: [], settings:{thresholds:{},bands:{}} }; }
function saveState() {
  fs.mkdirSync(storeDir, { recursive: true });
  const temp = `${storePath}.tmp`;
  if (fs.existsSync(storePath)) fs.copyFileSync(storePath, `${storePath}.bak`);
  fs.writeFileSync(temp, JSON.stringify(state, null, 2), { mode: 0o600 });
  fs.renameSync(temp, storePath);
}
function loadState() {
  fs.mkdirSync(storeDir, { recursive: true });
  if (!fs.existsSync(storePath)) { state = newState(); saveState(); }
  else {
    try { state = JSON.parse(fs.readFileSync(storePath, 'utf8')); }
    catch { throw new Error(`Could not read ${storePath}. Move the damaged file aside and restart.`); }
    state.users ??= []; state.ratings ??= []; state.reports ??= []; state.audit ??= []; state.settings ??= {thresholds:{},bands:{}}; state.settings.thresholds ??= {}; state.settings.bands ??= {}; state.budgets ??= []; state.budgetQuestions ??= []; state.leaderDirectory ??= []; state.programs ??= [];
    // Repair ratings saved by an older demo seed as [index, scores] arrays.
    for (const r of state.ratings) if (Array.isArray(r.scores)) r.scores = r.scores.find(x => x && typeof x === 'object' && !Array.isArray(x)) || {};
  }
}
function seedSourceExamples() {
  const sourceUrl = 'https://njoro.ngcdf.go.ke/wp-content/uploads/2026/10/Njoro.pdf';
  const examples = [
    { key:'njoro-fy2425-item6', title:'Bagaria Primary School — tree planting and water tank', detail:'The approved FY 2024/25 project list describes planting 2,000 tree seedlings and installing a 5,000-litre water tank. The source marks this proposal “New”. This is a budget proposal, not evidence of completed work.', amountValue:400000, sourceLocator:'PDF page 1, item 6' },
    { key:'njoro-fy2425-item11', title:'Analat Primary School — two classrooms', detail:'The approved FY 2024/25 project list describes construction to completion of two classrooms and marks the proposal “New”. This is a budget proposal, not evidence of completed work.', amountValue:2200000, sourceLocator:'PDF page 2, item 11' },
    { key:'njoro-fy2425-item20', title:'Kusumek Primary School — classroom completion', detail:'The approved FY 2024/25 project list describes completion of two classrooms and marks the proposal “Ongoing”. This is a paper status only; Cheki Kiongozi has not verified the site.', amountValue:200000, projectStatus:'ongoing', sourceLocator:'PDF page 3, item 20' },
    { key:'njoro-fy2425-item45', title:'Kenyatta Mixed Day Secondary School — administration block', detail:'The approved FY 2024/25 project list describes completion of an administration block with four offices and marks the proposal “Ongoing”. This is a paper status only; Cheki Kiongozi has not verified the site.', amountValue:1200000, projectStatus:'ongoing', sourceLocator:'PDF page 5, item 45' },
  ];
  let changed = false;
  for (const item of examples) {
    if (state.reports.some(record => record.seedKey === item.key)) continue;
    const record = { id:randomBytes(12).toString('hex'), seedKey:item.key, type:'project', office:'NG-CDF Fund Manager', leader:'Njoro Constituency NG-CDF Office', county:'Nakuru', area:'Njoro', financialYear:'2024/25', fundType:'ng_cdf', fundName:'Njoro NG-CDF', title:item.title, detail:item.detail, amountType:'approved_project_budget', amountValue:item.amountValue, currency:'KES', auditCategory:'', managementResponse:'', queryStatus:'', projectStatus:item.projectStatus||'not_reported', groundStatus:'not_reported', promiseStatus:'', reportPage:'', sourceLocator:item.sourceLocator, evidenceClass:'official_source', sourceLabel:'NG-CDF Njoro Constituency — approved project proposals', sourceUrl, sourceReviewed:false, termsCleared:false, status:'draft', createdBy:'system-seed', createdAt:new Date().toISOString(), publishedAt:null };
    state.reports.push(record); state.audit.push({ action:'source_demo_record_added', actor:'system', subject:record.id, at:record.createdAt }); changed = true;
  }
  if (changed) saveState();
}
// ---------------------------------------------------------------------------
// Identity store. Holds ONLY keyed hashes (HMAC) of ID and phone, plus a random
// voter token. Scores reference the token, never the ID or phone hash, so the
// scores file alone cannot be traced to a person. Raw ID and phone numbers are
// never written anywhere. The HMAC key lives in IDENTITY_HASH_SECRET, outside
// both files.
// ---------------------------------------------------------------------------
const identityPath = path.join(storeDir, 'identities.json');
let identities = { records: [], flags: [] };
function loadIdentities() {
  if (fs.existsSync(identityPath)) {
    try { identities = JSON.parse(fs.readFileSync(identityPath, 'utf8')); }
    catch { throw new Error(`Could not read ${identityPath}. Move the damaged file aside and restart.`); }
  }
  identities.records ??= []; identities.flags ??= [];
}
function saveIdentities() {
  const temp = `${identityPath}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(identities, null, 2), { mode: 0o600 });
  fs.renameSync(temp, identityPath);
}
/** Read-only: would this ID/phone pair clash with an earlier verification this year? */
function voterConflict(idHash, phoneHash, fy) {
  const byId = identities.records.find(r => r.fy === fy && r.idHash === idHash);
  const byPhone = identities.records.find(r => r.fy === fy && r.phoneHash === phoneHash);
  return Boolean((byId && byId.phoneHash !== phoneHash) || (byPhone && byPhone.idHash !== idHash));
}
/** Map a verified ID/phone pair to its voter token. Same person → same token; clashing pairs are flagged and refused. */
function resolveVoter(idHash, phoneHash, fy) {
  const now = new Date().toISOString();
  const byId = identities.records.find(r => r.fy === fy && r.idHash === idHash);
  const byPhone = identities.records.find(r => r.fy === fy && r.phoneHash === phoneHash);
  if ((byId && byId.phoneHash !== phoneHash) || (byPhone && byPhone.idHash !== idHash)) {
    identities.flags.push({ at: now, fy, kind: byId ? 'id_seen_with_new_phone' : 'phone_seen_with_new_id' });
    saveIdentities();
    state.audit.push({ action: 'duplicate_identity_blocked', actor: 'system', at: now }); saveState();
    return { conflict: true };
  }
  if (byId) { byId.lastSeenAt = now; saveIdentities(); return { token: byId.token, returning: true }; }
  const record = { idHash, phoneHash, token: randomBytes(16).toString('hex'), fy, createdAt: now };
  identities.records.push(record); saveIdentities();
  return { token: record.token };
}
/** Review mode: 'auto' counts verified scores immediately (admins can still exclude them); 'manual' waits for review. */
function reviewMode() { return process.env.REVIEW_MODE === 'manual' ? 'manual' : 'auto'; }
/** Public snapshot for the Ask Kiongozi guide: only data already shown on public pages. */
function liveSnapshot() {
  const fy = financialCycle().fy;
  const ins = buildInsights({ ratings: state.ratings, reports: state.reports, fy, minVotesFor: office => thresholdForOffice(office) || Infinity, letterFor: letterForScore });
  const LABELS = { roads:'Roads', water:'Water', health:'Health', education:'Education', jobs:'Jobs', corruption:'Integrity', availability:'Availability' };
  const leaders = ins.leaders.map(l => ({ leader:l.leader, office:l.office, county:l.county, area:l.area, fy:l.fy, score:l.score, letter:l.letter, voteCount:l.voteCount, focus:l.focus, categories:Object.fromEntries(l.categories.map(c => [c.key, c.score])) }));
  const budgets = state.budgets.map(b => ({ ...summariseBudget(b, state.budgetQuestions), flaggedItems:(b.items || []).filter(i => ['stalled', 'not_started', 'paid_not_delivered'].includes(i.status)).map(i => ({ title:i.title, paid:i.paid, status:i.status })) }));
  const services = Object.entries(ins.overall || {}).sort((a, b) => a[1] - b[1]);
  const ranked = [...leaders].sort((a, b) => b.score - a.score);
  const brief = l => l && ({ leader:l.leader.replace(/^DEMO ONLY — /, ''), office:l.office, area:l.area, score:l.score, letter:l.letter });
  return {
    nationalBudget: (() => { const y = [...(state.nationalBudget || [])].filter(x => state.settings?.showSamples !== false || !x.demo).sort((a, b) => b.fy.localeCompare(a.fy) || (b.real ? 1 : 0) - (a.real ? 1 : 0))[0]; if (!y) return null; const x = summariseYear(y); return { fy: x.fy, demo: x.demo, totals: x.totals, spentPct: x.spentPct, split: x.split.map(p => ({ label: p.label, share: p.share })), revenue: x.revenue, promises: x.promiseCounts, worstSector: [...x.sectors].filter(z => z.spentPct != null).sort((a, b) => a.spentPct - b.spentPct)[0] || null, topAudit: x.audit[0] || null, trend: budgetTrend(state.nationalBudget).map(t => ({ fy: t.fy, debt: t.split.debt, development: t.split.development })) }; })(),
    demo: process.env.MVP_DEMO_MODE === 'true', leaders, budgets, national: state.nationalProjects.map(p => summariseNational(p, state.budgetQuestions)),
    overview: { fy, residents: ins.totals.residents, leaders_graded: leaders.length, average_score: ins.totals.averageScore,
      lowestService: services[0] ? { label: LABELS[services[0][0]], score: services[0][1] } : null,
      highestService: services.length ? { label: LABELS[services[services.length - 1][0]], score: services[services.length - 1][1] } : null,
      highest_leader: brief(ranked[0]), lowest_leader: brief(ranked[ranked.length - 1]) }
  };
}
/** Open Graph / X card tags so shared links unfold into a preview card. */
const PAGE_PREVIEWS = {
  'index.html': ['Cheki Kiongozi · How are your leaders doing?', 'Score your Governor, MP or MCA in 60 seconds, share the scorecard, and follow the money.'],
  'results.html': ['Leaderboard · Cheki Kiongozi', 'How Kenyan residents rate their leaders: grades from verified residents, with the services they want fixed next.'],
  'money.html': ['Follow the money · Cheki Kiongozi', 'County budgets and NG-CDF: the whole amount, what was spent, what it bought, and what is not yet traced.'],
  'insights.html': ['Insights · Cheki Kiongozi', 'Where residents want leaders to focus, and whether published spending is being felt.'],
  'vote.html': ['Score your leader · Cheki Kiongozi', 'Seven quick questions, one minute. Your score joins other residents and makes the scorecard.'],
  'method.html': ['How grades work · Cheki Kiongozi', 'The same published rules for every leader.']
};
function previewTags(req, name) {
  const esc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const proto = String(req.headers['x-forwarded-proto'] || (req.socket.encrypted ? 'https' : 'http')).split(',')[0];
  const base = `${proto}://${req.headers.host || 'localhost'}`;
  const url = new URL(req.url, base);
  let [title, description] = PAGE_PREVIEWS[name] || ['Cheki Kiongozi', 'Kenya’s people’s scorecard.'];
  if (name === 'scorecard.html') {
    const office = url.searchParams.get('office') || '', leader = url.searchParams.get('leader') || '', county = url.searchParams.get('county') || '';
    const L = liveSnapshot().leaders.find(l => l.office === office && sameArea(l.leader, leader) && (!county || sameArea(l.county, county)));
    if (L) {
      const LABELS = { roads:'Roads', water:'Water', health:'Health', education:'Education', jobs:'Jobs', corruption:'Integrity', availability:'Availability' };
      const who = L.leader.replace(/^DEMO ONLY — /, '');
      title = `${who} (${L.office}, ${L.area}) scores ${L.letter ? `${L.letter} · ` : ''}${L.score.toFixed(1)}/10`;
      description = `From ${L.voteCount} verified residents on Cheki Kiongozi.${L.focus?.length ? ` Residents want focus on ${L.focus.slice(0, 2).map(k => LABELS[k]).join(' & ')}.` : ''} How is your leader doing?`;
    }
  }
  const image = `${base}/assets/og-card.jpg`;
  return [
    ['property', 'og:type', 'website'], ['property', 'og:site_name', 'Cheki Kiongozi'], ['property', 'og:title', title], ['property', 'og:description', description],
    ['property', 'og:url', url.href], ['property', 'og:image', image], ['property', 'og:image:width', '1200'], ['property', 'og:image:height', '630'],
    ['name', 'twitter:card', 'summary_large_image'], ['name', 'twitter:title', title], ['name', 'twitter:description', description], ['name', 'twitter:image', image]
  ].map(([k, n, v]) => `<meta ${k}="${n}" content="${esc(v)}">`).join('');
}
/** Official leader directory: entries for an office in a place, if the directory covers it. */
function directoryFor(office, county, constituency, ward) {
  const areaType = officeArea[office];
  const place = areaType === 'ward' ? ward : areaType === 'constituency' ? constituency : null;
  return state.leaderDirectory.filter(d => d.office === office && sameArea(d.county, county) && (!place || sameArea(d.area, place)));
}
/**
 * Run the automatic checks over scores that are still waiting from before automatic
 * review existed (no decision recorded), so nothing sits in the queue without a reason.
 */
function backfillReview() {
  if (reviewMode() !== 'auto') return;
  const now = new Date().toISOString();
  let changed = 0;
  for (const r of state.ratings) {
    if (r.voteStatus !== 'pending_review' || r.reviewReasons || r.identityStatus !== 'verified') continue;
    const review = autoReview(r, state.ratings);
    const listed = directoryFor(r.office, r.county, r.constituency, r.ward);
    if (listed.length && !listed.some(d => sameArea(d.name, r.leader) || sameArea(d.name.replace(/^DEMO ONLY — /, ''), r.leader))) review.reasons.push('Not in the official leader directory for this office and area');
    const home = identities.records.find(x => x.token === r.voterHash && x.fy === r.fy)?.home;
    if (home && !sameArea(home.county, r.county)) review.reasons.push(`Outside this voter’s home county (${home.county})`);
    const counted = review.reasons.length === 0;
    Object.assign(r, { voteStatus: counted ? 'counted' : 'pending_review', counted, reviewReasons: review.reasons, reviewedBy: counted ? 'automatic-checks' : null, reviewedAt: counted ? now : null });
    changed++;
  }
  if (changed) { state.audit.push({ action: 'automatic_review_backfill', actor: 'system', after: { checked: changed }, at: now }); saveState(); }
}
/** Residents' average for a service, for the office that runs a program, in its area (null when too few scores). */
function programWithTests(p) {
  const ins = buildInsights({ ratings: state.ratings, reports: state.reports, fy: financialCycle().fy, minVotesFor: office => Math.max(thresholdForOffice(office) || 1, 5), letterFor: letterForScore });
  const leader = ins.leaders.find(l => l.office === p.office && sameArea(l.county, p.county) && (officeArea[p.office] === 'county' || sameArea(l.area, p.area)));
  const score = leader?.categories.find(c => c.key === p.category)?.score ?? null;
  const result = evaluateProgram(p, score);
  return { id: p.id, name: p.name, level: p.level, office: p.office, county: p.county, area: p.area, category: p.category, categoryLabel: PROGRAM_CATEGORIES[p.category] || p.category, startedFy: p.startedFy, status: p.status, spentKES: p.spentKES, description: p.description, outcomes: p.outcomes || [], source: p.source, demo: Boolean(p.demo), backers: p.backers || 0, tests: result.tests, effective: result.effective, residentScore: result.residentScore, leader: leader?.leader || null };
}
/** Official counties → constituencies → wards (Legal Notice 14 of 2012). */
let KENYA_AREAS = {};
try { KENYA_AREAS = JSON.parse(fs.readFileSync(path.join(root, 'assets', 'kenya-areas.json'), 'utf8')).counties || {}; } catch { console.warn('[areas] assets/kenya-areas.json missing; constituency and ward checks are off.'); }
/** Returns official spellings, or an error when the constituency or ward is not in that county/constituency. */
function officialArea(county, constituency, ward) {
  const cons = KENYA_AREAS[county]; if (!cons) return { constituency, ward };
  const k = Object.keys(cons).find(x => sameArea(x, constituency));
  if (!k) return { error: `${constituency || 'That constituency'} is not a constituency in ${county} County. Choose one from the list.` };
  if (!ward) return { constituency: k, ward: '' };
  const w = cons[k].find(x => sameArea(x, ward));
  if (!w) return { error: `${ward} is not a ward in ${k} constituency. Choose one from the list.` };
  return { constituency: k, ward: w };
}
/** Identity record for a voter token in the current financial year. */
function identityForToken(token) {
  const fy = financialCycle().fy;
  return identities.records.find(r => r.token === token && r.fy === fy) || null;
}
const KENYA_COUNTIES = ['Baringo','Bomet','Bungoma','Busia','Elgeyo-Marakwet','Embu','Garissa','Homa Bay','Isiolo','Kajiado','Kakamega','Kericho','Kiambu','Kilifi','Kirinyaga','Kisii','Kisumu','Kitui','Kwale','Laikipia','Lamu','Machakos','Makueni','Mandera','Marsabit','Meru','Migori','Mombasa',"Murang'a",'Nairobi','Nakuru','Nandi','Narok','Nyamira','Nyandarua','Nyeri','Samburu','Siaya','Taita-Taveta','Tana River','Tharaka-Nithi','Trans Nzoia','Turkana','Uasin Gishu','Vihiga','Wajir','West Pokot'];
const titleCase = v => String(v || '').trim().replace(/\s+/g, ' ').toLowerCase().replace(/(^|[\s-])([a-z])/g, (m, sep, ch) => sep + ch.toUpperCase());
const sameArea = (a, b) => String(a || '').trim().toLowerCase().replace(/\s+/g, ' ') === String(b || '').trim().toLowerCase().replace(/\s+/g, ' ');
/**
 * Each verified voter scores leaders in one home area per financial year:
 * county-wide offices in their county, MP/NG-CDF in their constituency, MCA/Ward Administrator in their ward.
 * The first score sets the home area; later scores must match it.
 * Returns { home } with canonical spellings, or { error, home }.
 */
function checkHomeArea(record, areaType, county, constituency, ward) {
  const home = record.home;
  if (!home) return { home: { county, constituency, ward: ward || '' }, isNew: true };
  if (!sameArea(home.county, county)) return { error: `You score leaders in ${home.county} County this year. This leader is outside your county.`, home };
  if (!sameArea(home.constituency, constituency)) return { error: `You score leaders in ${home.constituency} constituency this year. Your home area can’t change until the next financial year.`, home };
  if (home.ward && ward && !sameArea(home.ward, ward)) return { error: `You score ward leaders in ${home.ward} ward this year.`, home };
  if (areaType === 'ward' && !home.ward && !ward) return { error: 'Enter your ward before grading a ward leader.', home };
  return { home: { county: home.county, constituency: home.constituency, ward: home.ward || ward || '' }, wardAdded: !home.ward && Boolean(ward) };
}
const publicHome = record => record?.home ? { county: record.home.county, constituency: record.home.constituency, ward: record.home.ward || '' } : null;

/** Move any ratings that still carry identity hashes onto voter tokens, and drop identity rows from closed years. */
function separateIdentities() {
  const fy = financialCycle().fy;
  let changed = false;
  for (const r of state.ratings) {
    if (!r.phoneHash) continue;
    let rec = identities.records.find(x => x.fy === r.fy && x.idHash === r.voterHash && x.phoneHash === r.phoneHash);
    if (!rec) { rec = { idHash: r.voterHash, phoneHash: r.phoneHash, token: randomBytes(16).toString('hex'), fy: r.fy, createdAt: r.createdAt }; identities.records.push(rec); }
    r.voterHash = rec.token; delete r.phoneHash; changed = true;
  }
  // Older audit entries named voters by a prefix of their ID hash; keep only the role.
  for (const entry of state.audit) if (/^(demo-voter|verified-voter):[0-9a-f]+$/.test(entry.actor || '')) { entry.actor = entry.actor.split(':')[0]; changed = true; }
  for (const rec of identities.records) {
    if (rec.home) continue;
    const first = state.ratings.filter(r => r.voterHash === rec.token && r.fy === rec.fy).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))[0];
    if (first) { rec.home = { county: first.county, constituency: first.constituency, ward: first.ward || '' }; changed = true; }
  }
  const before = identities.records.length;
  identities.records = identities.records.filter(x => x.fy === fy);
  if (changed || before !== identities.records.length) { saveIdentities(); saveState(); }
}
async function seedDemoWorkspace() {
  if (process.env.MVP_DEMO_MODE !== 'true') return;
  if (!state.users.some(user => user.role === 'admin')) state.users.push(await makeUser('admin@demo.local', 'admin', 'admin'));
  const demoKey='demo-visual-v1';
  if (state.reports.some(record=>String(record.seedKey||'').startsWith(demoKey))) { saveState(); return; }
  const fy=financialCycle().fy, now=new Date().toISOString();
  const reports=[
    {type:'leader_profile',office:'Governor',leader:'Sample County Governor',county:'Nakuru',area:'Nakuru County',title:'DEMO ONLY — sample county leadership profile',detail:'Fictional sample entry for previewing the directory. This is not a real official and is not a verified office-holder record.',sourceLabel:'Cheki Kiongozi demo fixture',sourceUrl:'https://example.org/demo-fixture',evidenceClass:'demo_sample'},
    {type:'leader_profile',office:'MP',leader:'Sample Constituency MP',county:'Nakuru',area:'Njoro',title:'DEMO ONLY — sample constituency leadership profile',detail:'Fictional sample entry for previewing the directory. This is not a real official and is not a verified office-holder record.',sourceLabel:'Cheki Kiongozi demo fixture',sourceUrl:'https://example.org/demo-fixture',evidenceClass:'demo_sample'},
    {type:'project',office:'NG-CDF Fund Manager',leader:'Njoro Constituency NG-CDF Office',county:'Nakuru',area:'Njoro',financialYear:fy,fundType:'ng_cdf',fundName:'Demo constituency project fund',title:'DEMO ONLY — community water point project',detail:'Fictional sample project showing how the paper budget, reported progress and ground check appear. It is not a real public project or expenditure claim.',amountType:'approved_project_budget',amountValue:2400000,currency:'KES',projectStatus:'ongoing',groundStatus:'not_reported',sourceLabel:'Cheki Kiongozi demo fixture',sourceLocator:'Sample page 2',sourceUrl:'https://example.org/demo-fixture',evidenceClass:'demo_sample'},
    {type:'audit_finding',office:'Governor',leader:'Sample County Governor',county:'Nakuru',area:'Nakuru County',financialYear:fy,title:'DEMO ONLY — sample audit finding',detail:'Fictional record used to preview a source-linked audit card. It does not describe a real audit or a real person.',auditCategory:'unsupported_expenditure',sourceLabel:'Cheki Kiongozi demo fixture',sourceLocator:'Sample page 4',sourceUrl:'https://example.org/demo-fixture',evidenceClass:'demo_sample'},
    {type:'promise',office:'MP',leader:'Sample Constituency MP',county:'Nakuru',area:'Njoro',financialYear:fy,title:'DEMO ONLY — sample public promise',detail:'Fictional promise record to preview delivery status and evidence fields.',promiseStatus:'in_progress',sourceLabel:'Cheki Kiongozi demo fixture',sourceLocator:'Sample meeting note',sourceUrl:'https://example.org/demo-fixture',evidenceClass:'demo_sample'}
  ];
  for(const [index,item] of reports.entries())state.reports.push({id:randomBytes(12).toString('hex'),seedKey:`${demoKey}-${index}`,status:'published',createdBy:'demo-fixture',createdAt:now,publishedAt:now,sourceReviewed:true,termsCleared:true,groundStatus:item.groundStatus||'not_reported',...item});
  const demoSecret=process.env.MVP_DEMO_SECRET||'cheki-kiongozi-local-demo-only-do-not-deploy';
  for(const [index,scores] of [[0,{roads:7,water:6,health:8,education:7,jobs:5,corruption:7,availability:8}],[1,{roads:6,water:7,health:6,education:8,jobs:6,corruption:6,availability:7}],[2,{roads:8,water:6,health:7,education:7,jobs:7,corruption:8,availability:6}]]){
    const voterHash=createHmac('sha256',demoSecret).update(`demo-voter-${index}`).digest('hex');
    state.ratings.push({id:randomBytes(12).toString('hex'),seedKey:`${demoKey}-rating-${index}`,userId:null,voterHash,phoneHash:createHmac('sha256',demoSecret).update(`demo-phone-${index}`).digest('hex'),county:'Nakuru',constituency:'Njoro',ward:'Njoro',area:'Nakuru County',areaType:'county',office:'Governor',leader:'DEMO ONLY — Sample County Governor',fy,scores,comment:'',identityStatus:'verified',voteStatus:'counted',commentStatus:'private',counted:true,createdAt:now,updatedAt:now,demoFixture:true});
  }
  state.audit.push({action:'demo_preview_data_seeded',actor:'system',at:now});saveState();
}

// Demo-only sample data for the insights dashboard and share cards. Every record is labelled DEMO ONLY.
async function seedInsightsDemo() {
  if (process.env.MVP_DEMO_MODE !== 'true') return;
  const key = 'demo-insights-v1';
  if (state.ratings.some(r => String(r.seedKey || '').startsWith(key))) return;
  const fy = financialCycle().fy, now = new Date().toISOString();
  const demoSecret = process.env.MVP_DEMO_SECRET || 'cheki-kiongozi-local-demo-only-do-not-deploy';
  let seed = 42; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // Target averages per category; null means residents rarely rate this category for the office.
  const leaders = [
    { office:'Governor', leader:'DEMO ONLY — Sample County Governor', county:'Nakuru', constituency:'Njoro', ward:'', area:'Nakuru County', areaType:'county', n:34, t:{roads:4.2,water:5.1,health:6.8,education:6.4,jobs:3.9,corruption:4.6,availability:5.8} },
    { office:'MP', leader:'DEMO ONLY — Sample Constituency MP', county:'Nakuru', constituency:'Njoro', ward:'', area:'Njoro', areaType:'constituency', n:41, t:{roads:3.6,water:4.4,health:null,education:7.3,jobs:4.1,corruption:5.2,availability:3.4} },
    { office:'MCA', leader:'DEMO ONLY — Sample Ward MCA', county:'Nakuru', constituency:'Njoro', ward:'Mau Narok', area:'Mau Narok', areaType:'ward', n:22, t:{roads:5.9,water:3.2,health:null,education:null,jobs:4.8,corruption:6.1,availability:7.6} },
    { office:'Senator', leader:'DEMO ONLY — Sample County Senator', county:'Nakuru', constituency:'Njoro', ward:'', area:'Nakuru', areaType:'county', n:18, t:{roads:null,water:null,health:5.4,education:null,jobs:null,corruption:4.1,availability:3.9} },
    { office:'Governor', leader:'DEMO ONLY — Sample Lakeside Governor', county:'Kisumu', constituency:'Kisumu Central', ward:'', area:'Kisumu County', areaType:'county', n:29, t:{roads:6.6,water:4.0,health:7.1,education:5.9,jobs:5.2,corruption:5.5,availability:6.3} },
    { office:'MP', leader:'DEMO ONLY — Sample City MP', county:'Kisumu', constituency:'Kisumu Central', ward:'', area:'Kisumu Central', areaType:'constituency', n:26, t:{roads:5.1,water:6.2,health:null,education:7.8,jobs:6.4,corruption:6.6,availability:7.0} }
  ];
  for (const L of leaders) for (let i = 0; i < L.n; i++) {
    const scores = {};
    for (const [cat, target] of Object.entries(L.t)) {
      if (target === null ? rnd() < 0.85 : rnd() < 0.12) continue;
      const base = target ?? 5;
      scores[cat] = Math.max(1, Math.min(10, Math.round(base + (rnd() + rnd() + rnd() - 1.5) * 2.6)));
    }
    if (!Object.keys(scores).length) scores.availability = Math.max(1, Math.round(L.t.availability ?? 5));
    const id = `${key}-${L.office}-${L.county}-${i}`;
    state.ratings.push({ id:randomBytes(12).toString('hex'), seedKey:id, userId:null, voterHash:createHmac('sha256', demoSecret).update(`voter:${id}`).digest('hex'), phoneHash:createHmac('sha256', demoSecret).update(`phone:${id}`).digest('hex'), county:L.county, constituency:L.constituency, ward:L.ward, area:L.area, areaType:L.areaType, office:L.office, leader:L.leader, fy, scores, comment:'', identityStatus:'verified', voteStatus:'counted', commentStatus:'private', counted:true, createdAt:now, updatedAt:now, demoFixture:true });
  }
  const money = [
    ['Governor', 'Sample County Governor', 'Nakuru', 'Nakuru County', 'roads', 410000000, 'county roads programme'],
    ['Governor', 'Sample County Governor', 'Nakuru', 'Nakuru County', 'health', 220000000, 'county health facilities'],
    ['Governor', 'Sample County Governor', 'Nakuru', 'Nakuru County', 'water', 60000000, 'county water projects'],
    ['Governor', 'Sample County Governor', 'Nakuru', 'Nakuru County', 'jobs', 15000000, 'youth enterprise fund'],
    ['MP', 'Njoro Constituency NG-CDF Office', 'Nakuru', 'Njoro', 'education', 26000000, 'NG-CDF classrooms and bursaries'],
    ['MP', 'Njoro Constituency NG-CDF Office', 'Nakuru', 'Njoro', 'water', 4000000, 'NG-CDF school water tanks'],
    ['MCA', 'Mau Narok Ward', 'Nakuru', 'Mau Narok', 'roads', 12000000, 'ward roads allocation'],
    ['MCA', 'Mau Narok Ward', 'Nakuru', 'Mau Narok', 'water', 1500000, 'ward water allocation'],
    ['Governor', 'Sample Lakeside Governor', 'Kisumu', 'Kisumu County', 'water', 300000000, 'county water and sanitation programme'],
    ['Governor', 'Sample Lakeside Governor', 'Kisumu', 'Kisumu County', 'roads', 90000000, 'county roads programme'],
    ['Governor', 'Sample Lakeside Governor', 'Kisumu', 'Kisumu County', 'health', 150000000, 'county health facilities'],
    ['MP', 'Kisumu Central NG-CDF Office', 'Kisumu', 'Kisumu Central', 'education', 31000000, 'NG-CDF classrooms and bursaries']
  ];
  money.forEach(([office, leader, county, area, category, amount, what], i) => state.reports.push({ id:randomBytes(12).toString('hex'), seedKey:`${key}-money-${i}`, type:'money', status:'published', office, leader, county, area, financialYear:fy, serviceCategory:category, fundName:what, title:`DEMO ONLY — ${area}: ${what}`, detail:'Fictional sample allocation used to preview the insights dashboard. It is not a real public budget figure.', amountType:'approved_budget', amountValue:amount, currency:'KES', sourceLabel:'Cheki Kiongozi demo fixture', sourceLocator:'Sample table', sourceUrl:'https://example.org/demo-fixture', evidenceClass:'demo_sample', sourceReviewed:true, termsCleared:true, groundStatus:'not_reported', createdBy:'demo-fixture', createdAt:now, publishedAt:now }));
  state.audit.push({ action:'demo_insights_seeded', actor:'system', at:now }); saveState();
}
function send(res, status, payload, headers = {}) {
  const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
  res.writeHead(status, { 'Content-Type': typeof payload === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; form-action 'self'; frame-ancestors 'none'", ...headers });
  res.end(body);
}
function json(res, status, data, headers) { send(res, status, data, headers); }
function cookies(req) { return Object.fromEntries((req.headers.cookie ?? '').split(';').map(v => v.trim()).filter(Boolean).map(v => { const i = v.indexOf('='); return [v.slice(0, i), decodeURIComponent(v.slice(i + 1))]; })); }
function currentUser(req) {
  const token = cookies(req).ck_session;
  const entry = token && sessions.get(token);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) { sessions.delete(token); return null; }
  return state.users.find(u => u.id === entry.userId) ?? null;
}
function currentVoter(req) {
  const token = cookies(req).ck_voter;
  const entry = token && voterSessions.get(token);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) { voterSessions.delete(token); return null; }
  return entry;
}
// Not a credential: it only tells public pages to show the admin bar ("Back to admin · Sign out").
// Every admin request is still checked against the HttpOnly session on the server.
function roleCookie(role, req, clear = false) {
  if (clear) return 'ck_role=; SameSite=Strict; Path=/; Max-Age=0';
  const secure = process.env.NODE_ENV === 'production' || (req.headers['x-forwarded-proto'] === 'https');
  return `ck_role=${role}; SameSite=Strict; Path=/; Max-Age=${Math.floor(sessionLifetimeMs / 1000)}${secure ? '; Secure' : ''}`;
}
function sessionCookie(token, req) {
  const secure = process.env.NODE_ENV === 'production' || (req.headers['x-forwarded-proto'] === 'https');
  return `ck_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.floor(sessionLifetimeMs / 1000)}${secure ? '; Secure' : ''}`;
}
function voterCookie(token, req) {
  const secure = process.env.NODE_ENV === 'production' || (req.headers['x-forwarded-proto'] === 'https');
  return `ck_voter=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.floor(sessionLifetimeMs / 1000)}${secure ? '; Secure' : ''}`;
}
function requireRole(req, res, roles) {
  const user = currentUser(req);
  if (!user) { json(res, 401, { error: 'Please sign in to continue.' }); return null; }
  if (!roles.includes(user.role)) { json(res, 403, { error: 'This account does not have access to that area.' }); return null; }
  // A temporary password can sign in, but cannot change anything until it is replaced.
  if (user.mustChangePassword && req.method !== 'GET' && !new URL(req.url, 'http://local').pathname.startsWith('/api/admin/account')) { json(res, 403, { mustChangePassword: true, error: 'Change your temporary password first (Admin accounts & security).' }); return null; }
  return user;
}
function limited(req, res, key, max = 12) {
  const ip = req.socket.remoteAddress ?? 'unknown';
  const now = Date.now();
  const record = attempts.get(`${key}:${ip}`) ?? { start: now, count: 0 };
  if (now - record.start > 15 * 60 * 1000) { record.start = now; record.count = 0; }
  record.count++;
  attempts.set(`${key}:${ip}`, record);
  if (record.count <= max) return false;
  json(res, 429, { error: 'Too many attempts. Please wait and try again.' });
  return true;
}
async function readBody(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 24_000) throw new Error('Request is too large.');
  }
  try { return raw ? JSON.parse(raw) : {}; }
  catch { throw new Error('Please send valid form data.'); }
}
async function readLargeBody(req, max) {
  const chunks = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > max) throw new Error('That photo is too large. Try a smaller one.'); chunks.push(chunk); }
  try { return size ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}; }
  catch { throw new Error('Please send valid form data.'); }
}
function validEmail(v) { return typeof v === 'string' && v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v); }
function clean(v, max = 180) { return typeof v === 'string' ? v.trim().replace(/[<>\u0000-\u001f]/g, '').slice(0, max) : ''; }
async function makeUser(email, password, role, extra = {}) {
  const salt = randomBytes(16);
  const derived = await scrypt(password, salt, 64);
  return { id: randomBytes(12).toString('hex'), email: email.toLowerCase(), salt: salt.toString('hex'), passwordHash: Buffer.from(derived).toString('hex'), role, createdAt: new Date().toISOString(), ...extra };
}
async function passwordMatches(user, password) {
  const hash = Buffer.from(await scrypt(password, Buffer.from(user.salt, 'hex'), 64));
  return timingSafeEqual(hash, Buffer.from(user.passwordHash, 'hex'));
}
function publicUser(user) { return { id: user.id, email: user.email, role: user.role, county: user.county ?? '', constituency: user.constituency ?? '', ward: user.ward ?? '', identityStatus: user.identityStatus ?? 'not_verified' }; }
function financialCycle(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone:'Africa/Nairobi', year:'numeric', month:'numeric', day:'numeric' }).formatToParts(now).map(p => [p.type,p.value]));
  const year = Number(parts.year), month = Number(parts.month), start = month >= 7 ? year : year - 1, end = start + 1;
  return { fy:`${start}/${String(end).slice(-2)}`, startYear:start, closes:`${end}-06-30` };
}
function thresholdForOffice(office) {
  const key = office.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
  const raw = state?.settings?.thresholds?.[office] ?? process.env[`MIN_VOTES_${key}`] ?? process.env.MIN_VOTES_TO_PUBLISH ?? '';
  const n = Number(raw); return Number.isInteger(n) && n > 0 ? n : (process.env.MVP_DEMO_MODE === 'true' ? 1 : null);
}
function letterForScore(score) {
  const demo=process.env.MVP_DEMO_MODE==='true';
  const bands=state?.settings?.bands||{};
  const a=Number(bands.A??(demo?(process.env.GRADE_A_MIN||8.5):process.env.GRADE_A_MIN)), b=Number(bands.B??(demo?(process.env.GRADE_B_MIN||7):process.env.GRADE_B_MIN)), c=Number(bands.C??(demo?(process.env.GRADE_C_MIN||5):process.env.GRADE_C_MIN)), d=Number(bands.D??(demo?(process.env.GRADE_D_MIN||3):process.env.GRADE_D_MIN));
  if (![a,b,c,d].every(Number.isFinite) || a>10 || d<1 || !(a>b&&b>c&&c>d)) return null;
  return score>=a?'A':score>=b?'B':score>=c?'C':score>=d?'D':'E';
}
function redirect(res, url, cookie) { res.writeHead(303, { Location: url, 'Cache-Control': 'no-store', ...(cookie ? { 'Set-Cookie': cookie } : {}) }); res.end(); }
function serveFile(res, req, name) {
  const file = path.join(root, name);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, 'Not found');
  const isHtml = name.endsWith('.html');
  res.writeHead(200, { 'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin', 'Content-Security-Policy': "default-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; form-action 'self'; frame-ancestors 'none'" });
  if (isHtml) { const html = fs.readFileSync(file, 'utf8'); return res.end(html.replace('</head>', `${previewTags(req, name)}</head>`)); }
  fs.createReadStream(file).pipe(res);
}

loadState();
seedSourceExamples();
await seedDemoWorkspace();
await seedInsightsDemo();
state.budgets ??= []; state.budgetQuestions ??= [];
if (process.env.MVP_DEMO_MODE === 'true' && !state.budgets.some(b => b.demo)) { state.budgets.push(...demoBudgets(financialCycle().fy)); saveState(); }
state.leaderDirectory ??= []; state.programs ??= []; state.nationalProjects ??= []; state.nationalBudget ??= [];
if (process.env.MVP_DEMO_MODE === 'true' && !state.nationalBudget.some(y => y.demo)) { state.nationalBudget.push(...demoNationalBudget()); saveState(); }
if (process.env.MVP_DEMO_MODE === 'true' && !state.nationalProjects.some(p => p.demo)) { state.nationalProjects.push(...demoNational()); saveState(); }
// What Works library (replaces the older "effective programs" list; old non-demo records are carried over once).
state.works ??= []; state.worksQueue ??= []; state.worksProfiles ??= []; state.worksNational ??= null;
if (!state.worksMigrated) {
  for (const old of state.programs.filter(p => !p.demo)) {
    const r = Works.normaliseProgram({ id: old.id, name: old.name, sector: { jobs: 'jobs', water: 'water', health: 'health', education: 'education', roads: 'roads' }[old.category] || 'other', description: old.description, where: { country: 'Kenya', county: old.county, reach: old.area }, who: { agency: old.level === 'ng-cdf' ? 'NG-CDF committee' : 'County government' }, startYear: Number(String(old.startedFy || '').slice(0, 4)) || null, status: { value: old.status === 'stalled' ? 'paused' : 'running', source: old.source && { url: old.source.url, title: old.source.label } }, results: (old.outcomes || []).map(o => ({ metric: o.metric, unit: o.unit, better: o.higherIsBetter === false ? 'lower' : 'higher', baseline: { value: o.before, year: null }, latest: { value: o.after, year: null }, evidence: 'official', source: { url: o.sourceUrl || old.source?.url, title: old.source?.label || 'Official source' } })), sources: old.source ? [{ url: old.source.url, title: old.source.label }] : [] });
    if (r.program && !state.works.some(w => w.id === r.program.id)) state.works.push({ ...r.program, backers: old.backers || 0, migrated: true });
  }
  state.worksMigrated = true; saveState();
}
if (process.env.MVP_DEMO_MODE === 'true' && !state.works.some(p => p.demo)) {
  state.works.push(...Works.demoWorks());
  const d = Works.demoProfiles(); if (!state.worksProfiles.length) state.worksProfiles = d.profiles; state.worksNational ??= d.national;
  saveState();
}
if (process.env.MVP_DEMO_MODE === 'true' && !state.leaderDirectory.some(d => d.demo)) {
  const src = { label: 'Cheki Kiongozi demo fixture', url: 'https://example.org/demo-fixture' };
  for (const [office, name, county, area] of [['Governor', 'DEMO ONLY — Sample County Governor', 'Nakuru', 'Nakuru County'], ['Senator', 'DEMO ONLY — Sample County Senator', 'Nakuru', 'Nakuru'], ['MP', 'DEMO ONLY — Sample Constituency MP', 'Nakuru', 'Njoro'], ['MCA', 'DEMO ONLY — Sample Ward MCA', 'Nakuru', 'Mau Narok'], ['Governor', 'DEMO ONLY — Sample Lakeside Governor', 'Kisumu', 'Kisumu County'], ['MP', 'DEMO ONLY — Sample City MP', 'Kisumu', 'Kisumu Central']])
    state.leaderDirectory.push({ id: randomBytes(8).toString('hex'), office, name, county, area, source: src, demo: true });
  saveState();
}
// Residents verify projects: state, a secret for reporter hashes, and demo checks.
state.projectChecks ??= [];
state.checksSecret ??= randomBytes(32).toString('hex');
const checkPhotoDir = path.join(storeDir, 'project-photos');
if (process.env.MVP_DEMO_MODE === 'true' && !state.projectChecks.some(c => c.demo) && await Checks.checkPhotosSupported()) {
  const demo = [
    ['demo-budget-nakuru-county', 'nk-ecde', 'in_use', 'Classrooms open; children were in class on a weekday morning.', 200, 'r1'],
    ['demo-budget-nakuru-county', 'nk-mkt', 'stalled', 'Foundations and some columns. No workers on site; grass growing through.', 30, 'r2'],
    ['demo-budget-nakuru-county', 'nk-mkt', 'stalled', 'Same as before: no work going on.', 30, 'r3'],
    ['demo-budget-njoro-ngcdf', 'nj-sport', 'not_found', 'Walked the area named in the budget; only an open field.', 90, 'r4'],
    ['demo-nat-dams', 'project', 'stalled', 'Machinery parked; site fenced off with no activity.', 20, 'r5']
  ];
  let day = 0;
  for (const [budgetId, itemId, observation, note, hue, who] of demo) {
    const t = Checks.findTarget(state, budgetId, itemId); if (!t) continue;
    const img = await Checks.demoPhoto(t.title.replace(/^DEMO — /, ''), hue); if (!img) continue;
    const photo = Checks.storePending(checkPhotoDir, img); Checks.publishPhoto(checkPhotoDir, photo);
    const at = new Date(Date.now() - (++day) * 6 * 864e5).toISOString();
    state.projectChecks.push({ id: randomBytes(12).toString('hex'), demo: true, budgetId, itemId, observation, note, takenAt: at, location: null, photo, reporter: Checks.reporterKey(state.checksSecret, 'demo-' + who), verifiedResident: true, review: 'published', facesChecked: true, createdAt: at, publishedAt: at });
  }
  saveState();
}
// Report a problem: offices, reports, outbox.
state.offices ??= []; state.problems ??= []; state.outbox ??= []; state.problemDigest ??= { lastDate: '' };
const problemPhotoDir = path.join(storeDir, 'problem-photos');
const AREAS = loadAreas();
if (process.env.MVP_DEMO_MODE === 'true' && !state.offices.some(o => o.demo)) {
  const d = Problems.demoPilot();
  state.offices.push(...d.offices); state.problems.push(...d.problems); saveState();
}
// Information requests.
state.requests ??= [];
// Real, sourced Nakuru records (added once; admins can edit them like any other record).
if (seedReal(state, { newToken: Problems.newToken })) saveState();
// Sample (demo) records can be hidden from the public site; real records always show.
state.settings.showSamples ??= true;
const vis = x => state.settings.showSamples !== false || !(x && (x.demo || x.demoFixture));
function problemBaseUrl() { const cfg = Problems.mailConfig(); return cfg.sending ? cfg.base.replace(/\/$/, '') : (process.env.PUBLIC_BASE_URL || `http://127.0.0.1:${Number(process.env.PORT || 4173)}`).replace(/\/$/, ''); }
function routeUnrouted() {
  let n = 0;
  for (const p of state.problems) {
    if (p.officeId || !['open', 'acknowledged', 'in_progress'].includes(p.status)) continue;
    const o = Problems.routeProblem(state.offices.filter(x => x.id !== p.previousOfficeId), p);
    if (o) { p.officeId = o.id; p.events.push(Problems.event('routed', 'system', { message: `Sent to ${o.name}.`, officeId: o.id })); n++; }
  }
  return n;
}
function afterDelivery(item) {
  if (item.kind === 'request') { const r = state.requests.find(x => x.id === item.requestId); if (r) Requests.markSent(r, item); }
  else Problems.markNotified(state, item);
}
async function deliver(item) {
  const cfg = Problems.mailConfig();
  if (!cfg.sending) { item.status = 'preview'; item.reason = cfg.reason; return; }
  if (item.kind === 'request' && !Requests.requesterName()) { item.status = 'preview'; item.reason = 'Set REQUESTS_REQUESTER_NAME to the Kenyan citizen the requests are made by (the Act gives the right to citizens, s.4).'; return; }
  try { await Problems.sendMail(cfg, item); item.status = 'sent'; item.sentAt = new Date().toISOString(); item.error = ''; afterDelivery(item); }
  catch (err) { item.status = 'failed'; item.error = err.message; }
}
async function queueRequestEmail(r) {
  const office = state.offices.find(o => o.id === r.officeId); if (!office) return null;
  const item = { id: randomBytes(12).toString('hex'), ...Requests.buildRequestEmail(r, office, { baseUrl: problemBaseUrl(), requester: Requests.requesterName() || '[requester name not set]' }), status: 'new' };
  await deliver(item); state.outbox.push(item); return item;
}
async function runDigest(actor) {
  Problems.settleUnchallenged(state.problems);
  routeUnrouted();
  const mails = Problems.buildDigests(state, problemBaseUrl());
  const made = [];
  for (const m of mails) {
    const item = { id: randomBytes(12).toString('hex'), ...m, status: 'new' };
    for (const id of m.problemIds) { const p = state.problems.find(x => x.id === id); if (p) p.digestedAt = item.createdAt; }
    await deliver(item);
    state.outbox.push(item); made.push(item);
  }
  if (state.outbox.length > 500) state.outbox = state.outbox.slice(-500);
  state.audit.push({ action: 'problem_digest_run', actor, after: { emails: made.length, sent: made.filter(m => m.status === 'sent').length }, at: new Date().toISOString() });
  saveState();
  return made;
}
{
  const tick = () => {
    const { date, hour } = Problems.eat();
    if (Problems.settleUnchallenged(state.problems)) saveState();
    if (hour >= Problems.DIGEST_HOUR_EAT && state.problemDigest.lastDate !== date) {
      state.problemDigest.lastDate = date;
      runDigest('schedule').catch(err => console.error('[problems] digest failed:', err.message));
    }
  };
  setTimeout(tick, 15_000).unref(); setInterval(tick, 3_600_000).unref();
}
ensureDirectoryState(state);
const photoDir = path.join(storeDir, 'leader-photos');
let directoryFetcher = null;
async function runDirectorySync(only = null, actor = 'schedule') {
  if (state.directorySync.running) return null;
  directoryFetcher ??= createFetcher({ cacheDir: path.join(storeDir, 'source-cache') });
  const report = await runSync(state, { adapters: ADAPTERS, fetcher: directoryFetcher, photoDir: await photosSupported() ? photoDir : null, only, log: m => console.log('[directory] ' + m) });
  state.audit.push({ action: 'directory_sync_run', actor, after: report.map(r => ({ id: r.id, records: r.records, proposals: r.proposals, error: r.error || undefined })), at: new Date().toISOString() });
  saveState(); return report;
}
// Weekly by default (DIRECTORY_SYNC_DAYS). Off in local demo mode unless DIRECTORY_SYNC=on; DIRECTORY_SYNC=off turns it off anywhere.
const directorySyncDays = Number(process.env.DIRECTORY_SYNC_DAYS || 7);
const directorySyncOn = (process.env.DIRECTORY_SYNC ? process.env.DIRECTORY_SYNC !== 'off' : process.env.MVP_DEMO_MODE !== 'true') && directorySyncDays > 0;
if (directorySyncOn) {
  const due = () => !state.directorySync.lastRunAt || Date.now() - Date.parse(state.directorySync.lastRunAt) > directorySyncDays * 864e5;
  const tick = () => { if (due()) runDirectorySync().catch(err => { state.directorySync.running = false; console.error('[directory] sync failed:', err.message); }); };
  setTimeout(tick, 60_000).unref(); setInterval(tick, 3_600_000).unref();
}
loadIdentities();
separateIdentities();
backfillReview();
const protectedPages = new Map([
  ['/admin', { file: 'admin.html', roles: ['admin'] }],
  ['/admin.html', { file: 'admin.html', roles: ['admin'] }],
]);
const assets = new Set(['pages.css', 'theme.css', 'home.css', 'polish.css', 'score.css', 'score.js', 'cards.css', 'share-card.js', 'leader.js', 'board.js', 'dashboard.js', 'money.js', 'admin-money.js', 'admin-budgets.js', 'admin-directory.js', 'admin-accounts.js', 'programs.js', 'admin-programs.js', 'national.js', 'admin-national.js', 'password-rules.js', 'setup.js', 'auth.css', 'pages.js', 'auth.js', 'app-pages.js', 'method.js', 'project.js', 'response.js', 'site-access.js', 'pwa.js', 'manifest.webmanifest', 'service-worker.js', 'assets/kenya-landscape.svg', 'assets/logo-mark.svg', 'assets/maandamano.svg', 'assets/nairobi-skyline.jpg', 'assets/hero-protest.jpg', 'assets/hero-flag-sky.jpg', 'assets/hero-flag-closeup.jpg', 'assets/og-card.jpg', 'assets/kenya-areas.json', 'ask.js', 'leader-face.js', 'admin-dirsync.js', 'budget.js', 'admin-budget-year.js', 'works.js', 'program.js', 'admin-works.js', 'admin-shell.js', 'checks.js', 'admin-checks.js', 'problems.js', 'office.js', 'admin-problems.js', 'requests.js', 'admin-requests.js', 'admin-data.js']);
function verificationConfig() {
  if (process.env.MVP_DEMO_MODE === 'true') return { enabled:true, demo:true, providerName:'Local demo check', privacyUrl:'' };
  const start = process.env.IDENTITY_PROVIDER_START_URL || '';
  const confirm = process.env.IDENTITY_PROVIDER_CONFIRM_URL || '';
  const secret = process.env.IDENTITY_HASH_SECRET || '';
  let validUrls = false;
  try { validUrls = new URL(start).protocol === 'https:' && new URL(confirm).protocol === 'https:'; } catch { /* provider not configured */ }
  const enabled = process.env.IDENTITY_PROCESSING_APPROVED === 'true' && validUrls && Boolean(process.env.IDENTITY_PROVIDER_TOKEN) && secret.length >= 32 && Boolean(process.env.IDENTITY_PROVIDER_NAME);
  return { enabled, providerName: enabled ? process.env.IDENTITY_PROVIDER_NAME : '', privacyUrl: enabled ? (process.env.IDENTITY_PROVIDER_PRIVACY_URL || '') : '' };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`);
  const pathname = decodeURIComponent(url.pathname);
  try {
    if (req.method === 'GET' && ['/', '/index.html'].includes(pathname)) return serveFile(res, req, 'index.html');
    if (req.method === 'GET' && ['/vote', '/vote.html'].includes(pathname)) {
      let token = cookies(req).ck_voter;
      if (!token || !voterSessions.has(token)) { token = randomBytes(32).toString('hex'); voterSessions.set(token, { expiresAt: Date.now() + sessionLifetimeMs }); }
      res.setHeader('Set-Cookie', voterCookie(token, req));
      return serveFile(res, req, 'vote.html');
    }
    if (req.method === 'GET' && ['/method', '/method.html'].includes(pathname)) return serveFile(res, req, 'method.html');
    if (req.method === 'GET' && ['/results', '/results.html'].includes(pathname)) return serveFile(res, req, 'results.html');
    if (req.method === 'GET' && ['/scorecard', '/scorecard.html'].includes(pathname)) return serveFile(res, req, 'scorecard.html');
    if (req.method === 'GET' && ['/money', '/money.html'].includes(pathname)) return serveFile(res, req, 'money.html');
    if (req.method === 'GET' && ['/budget', '/budget.html'].includes(pathname)) return serveFile(res, req, 'budget.html');
    if (req.method === 'GET' && ['/works', '/works.html'].includes(pathname)) return serveFile(res, req, 'works.html');
    if (req.method === 'GET' && ['/program', '/program.html'].includes(pathname)) return serveFile(res, req, 'program.html');
    if (req.method === 'GET' && ['/insights', '/insights.html'].includes(pathname)) return serveFile(res, req, 'insights.html');
    if (req.method === 'GET' && ['/problems', '/problems.html'].includes(pathname)) return serveFile(res, req, 'problems.html');
    if (req.method === 'GET' && ['/requests', '/requests.html'].includes(pathname)) return serveFile(res, req, 'requests.html');
    if (req.method === 'GET' && ['/office', '/office.html'].includes(pathname)) { res.setHeader('X-Robots-Tag', 'noindex'); res.setHeader('Referrer-Policy', 'no-referrer'); return serveFile(res, req, 'office.html'); }
    if (req.method === 'GET' && ['/project', '/project.html'].includes(pathname)) return serveFile(res, req, 'project.html');
    if (req.method === 'GET' && ['/response', '/response.html'].includes(pathname)) return serveFile(res, req, 'response.html');
    if (req.method === 'GET' && ['/register', '/register.html'].includes(pathname)) return redirect(res, '/vote.html');
    if (req.method === 'GET' && ['/login', '/login.html', '/setup', '/setup.html'].includes(pathname)) return serveFile(res, req, `${pathname.replace(/\.html$/, '').slice(1)}.html`);
    if (req.method === 'GET' && assets.has(pathname.slice(1))) return serveFile(res, req, pathname.slice(1));
    if (req.method === 'GET' && protectedPages.has(pathname)) {
      const user = currentUser(req);
      if (!user) return redirect(res, `/login?next=${encodeURIComponent(pathname)}`);
      const page = protectedPages.get(pathname);
      if (!page.roles.includes(user.role)) return send(res, 403, 'This area is not available to your account. <a href="/login">Sign in with the correct account</a>.');
      return serveFile(res, req, page.file);
    }
    if (pathname.endsWith('.html')) return send(res, 404, 'Page not found');

    if (req.method === 'GET' && pathname === '/api/me') {
      const user = currentUser(req);
      return user ? json(res, 200, { user: publicUser(user) }) : json(res, 401, { error: 'Sign in required.' });
    }
    if (req.method === 'GET' && pathname === '/api/voter/session') {
      let token = cookies(req).ck_voter, voter = currentVoter(req);
      if (!voter) { token = randomBytes(32).toString('hex'); voter = { expiresAt: Date.now() + sessionLifetimeMs }; voterSessions.set(token, voter); }
      return json(res, 200, { identityStatus: voter.voterHash ? 'verified' : 'not_verified', home: voter.voterHash ? publicHome(identityForToken(voter.voterHash)) : null, ...verificationConfig(), financialYear: financialCycle().fy, cycleCloses: financialCycle().closes }, { 'Set-Cookie': voterCookie(token, req) });
    }
    if (req.method === 'GET' && pathname === '/api/method') {
      const demo=process.env.MVP_DEMO_MODE==='true',saved=state.settings.bands;
      const bands={A:Number(saved.A??(demo?(process.env.GRADE_A_MIN||8.5):process.env.GRADE_A_MIN)),B:Number(saved.B??(demo?(process.env.GRADE_B_MIN||7):process.env.GRADE_B_MIN)),C:Number(saved.C??(demo?(process.env.GRADE_C_MIN||5):process.env.GRADE_C_MIN)),D:Number(saved.D??(demo?(process.env.GRADE_D_MIN||3):process.env.GRADE_D_MIN))};
      const bandsConfigured=Object.values(bands).every(Number.isFinite)&&bands.A<=10&&bands.D>=1&&bands.A>bands.B&&bands.B>bands.C&&bands.C>bands.D;
      return json(res,200,{financialYear:financialCycle().fy,offices,thresholds:Object.fromEntries(offices.map(office=>[office,thresholdForOffice(office)])),scale:{min:1,max:10},citizenCategories:['Roads','Water','Health','Education and bursaries','Jobs and youth','Corruption','Availability'],peopleGrade:'Mean each verified voter’s answered categories, then average across eligible voters; newest grade per voter/leader/financial year counts.',letterBands:bandsConfigured?bands:null,evidenceComponents:[{name:'Verified projects',weight:35},{name:'Audit health',weight:30},{name:'Promises',weight:20},{name:'Budget execution',weight:15}],missingEvidence:'Exclude unavailable Evidence Grade components and renormalize remaining weights; display the number of components used.',combinedGrade:false,areaRule:'Pilot voter area is declared residence entered with the rating; official ward eligibility still needs verified boundary data and enforcement.',status:'provisional'});
    }
    if (req.method === 'POST' && pathname === '/api/login') {
      if (limited(req, res, 'login')) return;
      const data = await readBody(req);
      const submittedLogin=clean(data.email,254).toLowerCase();
      const email=process.env.MVP_DEMO_MODE==='true'&&submittedLogin==='admin'?'admin@demo.local':submittedLogin;
      const user = state.users.find(u => u.email === email);
      const ok = user && typeof data.password === 'string' && data.password.length <= 200 && await passwordMatches(user, data.password);
      if (!ok) return json(res, 401, { error: 'Email or password is incorrect.' });
      if (user.totpEnabled) {
        if (!data.otp) return json(res, 401, { needOtp: true, error: 'Enter the 6-digit code from your authenticator app.' });
        if (!verifyTotp(user.totpSecret, data.otp)) return json(res, 401, { needOtp: true, error: 'That code is not right. Use the current code from your authenticator app.' });
      }
      attempts.delete(`login:${req.socket.remoteAddress ?? 'unknown'}`); // only failed attempts count towards the limit
      user.lastLoginAt = new Date().toISOString(); state.audit.push({ action: 'signed_in', actor: user.id, at: user.lastLoginAt }); saveState();
      const old = cookies(req).ck_session;
      if (old) sessions.delete(old);
      const token = randomBytes(32).toString('hex');
      sessions.set(token, { userId: user.id, expiresAt: Date.now() + sessionLifetimeMs });
      const defaultDestination = { resident: '/vote', admin: '/admin', results: '/results' }[user.role];
      let destination = defaultDestination;
      if (typeof data.next === 'string' && data.next.startsWith('/') && !data.next.startsWith('//')) {
        const requested = new URL(data.next, 'http://localhost');
        const allowed = user.role === 'admin' ? requested.pathname === '/admin' : user.role === 'results' ? ['/results', '/scorecard'].includes(requested.pathname) : requested.pathname === '/vote';
        if (allowed) destination = `${requested.pathname}${requested.search}${requested.hash}`;
      }
      if (user.mustChangePassword && user.role === 'admin') destination = '/admin#adminAccounts';
      return json(res, 200, { user: publicUser(user), redirect: destination, mustChangePassword: Boolean(user.mustChangePassword) }, { 'Set-Cookie': [sessionCookie(token, req), roleCookie(user.role, req)] });
    }
    if (req.method === 'POST' && pathname === '/api/logout') {
      const token = cookies(req).ck_session;
      if (token) sessions.delete(token);
      return json(res, 200, { ok: true }, { 'Set-Cookie': ['ck_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0', roleCookie('', req, true)] });
    }
    if (req.method === 'POST' && pathname === '/api/register') {
      return json(res, 410, { error: 'Resident accounts are not needed. Verify your ID and rate directly at /vote.' });
      const data = await readBody(req);
      const email = clean(data.email, 254).toLowerCase();
      if (!validEmail(email)) return json(res, 400, { error: 'Enter a valid email address.' });
      if (typeof data.password !== 'string' || data.password.length < 12 || data.password.length > 200) return json(res, 400, { error: 'Use a password of at least 12 characters.' });
      if (state.users.some(u => u.email === email)) return json(res, 409, { error: 'An account already uses this email.' });
      const county = clean(data.county, 80), constituency = clean(data.constituency, 100), ward = clean(data.ward, 100);
      if (!county || !constituency) return json(res, 400, { error: 'Choose your county and constituency.' });
      const user = await makeUser(email, data.password, 'resident', { county, constituency, ward, identityStatus: 'not_verified' });
      state.users.push(user); saveState();
      state.audit.push({ action: 'resident_registered', actor: user.id, at: new Date().toISOString() }); saveState();
      const token = randomBytes(32).toString('hex');
      sessions.set(token, { userId: user.id, expiresAt: Date.now() + sessionLifetimeMs });
      return json(res, 201, { user: publicUser(user), redirect: '/vote' }, { 'Set-Cookie': sessionCookie(token, req) });
    }
    if (req.method === 'POST' && pathname === '/api/setup-admin') {
      if (limited(req, res, 'setup', 5)) return;
      if (state.users.some(u => u.role === 'admin')) return json(res, 409, { error: 'Admin setup is already complete.' });
      const data = await readBody(req);
      if (data.setupToken !== setupToken) return json(res, 403, { error: 'The one-time setup link is invalid. Use the link printed by the server.' });
      const email = clean(data.email, 254).toLowerCase();
      if (!validEmail(email)) return json(res, 400, { error: 'Enter a valid email address.' });
      const setupProblems = passwordProblems(data.password, email);
      if (setupProblems.length) return json(res, 400, { error: `Choose a stronger password: ${setupProblems.join('; ')}.` });
      if (data.password !== data.confirmPassword) return json(res, 400, { error: 'The two passwords do not match.' });
      if (state.users.some(u => u.email === email)) return json(res, 409, { error: 'This email already has an account.' });
      const user = await makeUser(email, data.password, 'admin', { createdBy: 'setup-link' });
      state.users.push(user); saveState();
      const token = randomBytes(32).toString('hex');
      sessions.set(token, { userId: user.id, expiresAt: Date.now() + sessionLifetimeMs });
      return json(res, 201, { redirect: '/admin' }, { 'Set-Cookie': [sessionCookie(token, req), roleCookie('admin', req)] });
    }
    if (req.method === 'POST' && pathname === '/api/ratings') {
      const voter = currentVoter(req);
      const identityHash = voter?.voterHash; // random voter token from the identity store, not derived from the ID
      if (!identityHash) return json(res, 403, { error: 'Verify your ID and phone before submitting a rating.' });
      const data = await readBody(req);
      const office = clean(data.office, 40);
      if (!offices.includes(office)) return json(res, 400, { error: 'Choose a valid office.' });
      const leader = clean(data.leader, 120);
      const areaType = officeArea[office];
      let county = clean(data.county, 80), constituency = titleCase(clean(data.constituency, 100)), ward = titleCase(clean(data.ward, 100));
      county = KENYA_COUNTIES.find(c => sameArea(c, county) || sameArea(`${c} County`, county)) || '';
      if (!county) return json(res, 400, { error: 'Choose your county from the list of 47 counties.' });
      const official = officialArea(county, constituency, ward);
      if (official.error) return json(res, 400, { error: official.error });
      ({ constituency, ward } = official);
      let area = areaType === 'ward' ? ward : areaType === 'constituency' ? constituency : county;
      if (!county || !constituency) return json(res, 400, { error: 'Enter your county and constituency to place your rating in the right area.' });
      if (!leader || (areaType === 'ward' && !ward)) return json(res, 400, { error: areaType === 'ward' ? 'Enter your ward before grading a ward leader.' : 'Select a leader.' });
      const scores = {};
      for (const key of ['roads', 'water', 'health', 'education', 'jobs', 'availability', 'corruption']) {
        const value = data.scores?.[key];
        if (value === '' || value === null || value === undefined) continue;
        const n = Number(value); if (!Number.isInteger(n) || n < 1 || n > 10) return json(res, 400, { error: 'Each rating must be from 1 to 10.' }); scores[key] = n;
      }
      if (!Object.keys(scores).length) return json(res, 400, { error: 'Rate at least one area before submitting.' });
      const identity = identityForToken(identityHash);
      if (!identity) return json(res, 403, { error: 'Your verification has expired. Verify again to continue.' });
      const homeCheck = checkHomeArea(identity, areaType, county, constituency, ward);
      if (homeCheck.error) return json(res, 409, { error: homeCheck.error, home: publicHome(identity) });
      // Save under the stored spelling so one place never splits into several.
      ({ county, constituency, ward } = homeCheck.home);
      if (areaType !== 'ward' && !data.ward) ward = homeCheck.home.ward;
      area = areaType === 'ward' ? ward : areaType === 'constituency' ? constituency : county;
      if (homeCheck.isNew || homeCheck.wardAdded) { identity.home = homeCheck.home; saveIdentities(); }
      const cycle=financialCycle(), now=new Date().toISOString();
      const actor = 'verified-voter';
      const existing=state.ratings.find(r=>r.fy===cycle.fy&&r.voterHash===identityHash&&r.office===office&&r.leader.toLowerCase()===leader.toLowerCase());
      // Automatic review: checks run now; passing scores are published, others are held for a person.
      const decide = target => {
        if (reviewMode() !== 'auto') return { decision: 'held', reasons: ['Manual review mode'] };
        const review = autoReview(target, state.ratings);
        const listed = directoryFor(target.office, target.county, target.constituency, target.ward);
        if (listed.length) {
          const match = listed.find(d => sameArea(d.name, target.leader) || sameArea(d.name.replace(/^DEMO ONLY — /, ''), target.leader));
          if (match) { target.leader = match.name; review.reasons = review.reasons.filter(r => r !== 'Leader name needs checking'); }
          else review.reasons.push('Not in the official leader directory for this office and area');
          review.decision = review.reasons.length ? 'held' : 'counted';
        }
        return review;
      };
      const applyReview = (target, review) => Object.assign(target, { voteStatus: review.decision === 'counted' ? 'counted' : 'pending_review', counted: review.decision === 'counted', reviewReasons: review.reasons, reviewedBy: review.decision === 'counted' ? 'automatic-checks' : null, reviewedAt: review.decision === 'counted' ? now : null });
      const reply = (status, target, review, updated) => {
        const live = review.decision === 'counted';
        return json(res, status, { ok: true, updated, live, held: !live, home: publicHome(identity), leader: target.leader, office, county, fy: cycle.fy,
          message: live ? `Your ${updated ? 'updated ' : ''}score passed the automatic checks and is live on ${target.leader}’s scorecard.` : 'Your score is saved. It needs a quick check by a reviewer before it counts.' });
      };
      if (existing) {
        const before = { scores: existing.scores, voteStatus: existing.voteStatus };
        Object.assign(existing, { county, constituency, ward, area, areaType, scores, comment: clean(data.comment, 500), commentStatus: 'private_pending_review', updatedAt: now });
        const review = decide(existing); applyReview(existing, review);
        state.audit.push({ action: 'rating_updated', actor, subject: existing.id, before, after: { office, leader, fy: cycle.fy, review: review.decision }, at: now }); saveState();
        return reply(200, existing, review, true);
      }
      const rating = { id: randomBytes(12).toString('hex'), userId: null, voterHash: identityHash, county, constituency, ward, area, areaType, office, leader, fy: cycle.fy, scores, comment: clean(data.comment, 500), identityStatus: 'verified', commentStatus: 'private_pending_review', createdAt: now, updatedAt: now };
      const review = decide(rating); applyReview(rating, review);
      state.ratings.push(rating); state.audit.push({ action: 'rating_submitted', actor, subject: rating.id, after: { office, leader, fy: cycle.fy, review: review.decision }, at: now }); saveState();
      return reply(201, rating, review, false);
    }
    if (req.method === 'GET' && pathname === '/api/voter/ratings') {
      const voter = currentVoter(req); if (!voter?.voterHash) return json(res, 401, { error: 'Verify your identity first.' });
      return json(res, 200, { ratings: state.ratings.filter(r => r.voterHash === voter.voterHash).map(({ userId, voterHash, phoneHash, ...r }) => r), financialYear:financialCycle().fy, cycleCloses:financialCycle().closes });
    }
    if (req.method === 'GET' && pathname === '/api/my-ratings') {
      const user = requireRole(req, res, ['resident']); if (!user) return;
      return json(res, 200, { ratings: state.ratings.filter(r => r.userId === user.id).map(({ userId, voterHash, phoneHash, ...r }) => r), financialYear:financialCycle().fy, cycleCloses:financialCycle().closes });
    }
    if (req.method === 'GET' && (pathname === '/api/verification/config' || pathname === '/api/voter/verification/config')) {
      if (pathname.startsWith('/api/voter/')) return json(res, 200, { ...verificationConfig(), identityStatus: currentVoter(req)?.voterHash ? 'verified' : 'not_verified', financialYear:financialCycle().fy, cycleCloses:financialCycle().closes, offices });
      const user = requireRole(req, res, ['resident']); if (!user) return;
      return json(res, 200, { ...verificationConfig(), identityStatus: user.identityStatus ?? 'not_verified', financialYear:financialCycle().fy, cycleCloses:financialCycle().closes, offices });
    }
    if (req.method === 'POST' && (pathname === '/api/verification/start' || pathname === '/api/voter/verification/start')) {
      const guest = pathname.startsWith('/api/voter/');
      const user = guest ? null : requireRole(req, res, ['resident']); if (!guest && !user) return;
      const voter = guest ? currentVoter(req) : null;
      if (guest && !voter) return json(res, 401, { error: 'Refresh the rating page and start again.' });
      if (limited(req, res, 'identity-start', 4)) return;
      const config = verificationConfig();
      if (!config.enabled) return json(res, 503, { error: 'Identity verification is unavailable. No ID number or phone was collected or stored.' });
      if (guest ? Boolean(voter.voterHash) : user.identityStatus === 'verified') return json(res, 409, { error: 'This voter session is already verified.' });
      const data = await readBody(req);
      const nationalId = typeof data.nationalId === 'string' ? data.nationalId.replace(/[\s-]/g, '') : '';
      const phone = typeof data.phone === 'string' ? data.phone.replace(/[\s()-]/g, '') : '';
      if (!/^\d{6,12}$/.test(nationalId)) return json(res, 400, { error: 'Enter a valid national ID number.' });
      if (!/^\+?\d{9,15}$/.test(phone)) return json(res, 400, { error: 'Enter a valid phone number.' });
      if (data.consent !== true) return json(res, 400, { error: 'Consent is required before sending your details to the verification provider.' });
      const hashSecret=config.demo?(process.env.MVP_DEMO_SECRET||'cheki-kiongozi-local-demo-only-do-not-deploy'):process.env.IDENTITY_HASH_SECRET;
      const identityHash=createHmac('sha256',hashSecret).update(`id:${nationalId}`).digest('hex');
      const phoneHash=createHmac('sha256',hashSecret).update(`phone:${phone}`).digest('hex');
      const cycle=financialCycle();
      if(voterConflict(identityHash,phoneHash,cycle.fy)){resolveVoter(identityHash,phoneHash,cycle.fy);return json(res,409,{error:'This ID or phone is already linked to a different phone or ID this financial year.'});}
      if (config.demo) {
        const resolved=resolveVoter(identityHash,phoneHash,cycle.fy);
        if(resolved.conflict)return json(res,409,{error:'This ID or phone is already linked to a different phone or ID this financial year.'});
        voter.voterHash=resolved.token;
        state.audit.push({action:'demo_identity_verified',actor:'demo-voter',at:new Date().toISOString()});saveState();
        return json(res,200,{identityStatus:'verified',home:publicHome(identityForToken(resolved.token)),providerName:config.providerName,message:'Demo only: accepted locally. No real ID database or phone network was checked.'});
      }
      let providerResponse;
      try {
        providerResponse = await fetch(process.env.IDENTITY_PROVIDER_START_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${process.env.IDENTITY_PROVIDER_TOKEN}` }, body: JSON.stringify({ nationalId, phone, purpose: 'civic-voter-verification' }), signal: AbortSignal.timeout(15000) });
      } catch { return json(res, 502, { error: 'The licensed verification provider could not be reached. Your ID and phone were not saved.' }); }
      if (!providerResponse.ok) return json(res, 502, { error: 'The verification provider could not start a check. Your ID and phone were not saved.' });
      let providerData;
      try { providerData = await providerResponse.json(); } catch { return json(res, 502, { error: 'The verification provider returned an invalid response. Your ID and phone were not saved.' }); }
      const providerChallenge = clean(providerData.challengeId, 300);
      if (providerData.status !== 'otp_sent' || !providerChallenge) return json(res, 502, { error: 'The provider did not confirm that an OTP was sent. Your ID and phone were not saved.' });
      const challengeId = randomBytes(24).toString('hex');
      verificationChallenges.set(challengeId, { userId: user?.id || null, voterToken: guest ? cookies(req).ck_voter : null, providerChallenge, identityHash, phoneHash, expiresAt: Date.now() + 10 * 60 * 1000, attempts: 0 });
      return json(res, 200, { challengeId, providerName: config.providerName, expiresInSeconds: 600, message: `Enter the one-time code sent to the phone registered with your ID by ${config.providerName}.` });
    }
    if (req.method === 'POST' && (pathname === '/api/verification/complete' || pathname === '/api/voter/verification/complete')) {
      const guest = pathname.startsWith('/api/voter/');
      const user = guest ? null : requireRole(req, res, ['resident']); if (!guest && !user) return;
      const voter = guest ? currentVoter(req) : null;
      if (guest && !voter) return json(res, 401, { error: 'Refresh the rating page and start again.' });
      if (limited(req, res, 'identity-complete', 8)) return;
      const config = verificationConfig();
      if (!config.enabled) return json(res, 503, { error: 'Identity verification is unavailable.' });
      const data = await readBody(req);
      const challengeId = clean(data.challengeId, 100); const otp = typeof data.otp === 'string' ? data.otp.replace(/\s/g, '') : '';
      const challenge = verificationChallenges.get(challengeId);
      if (!challenge || challenge.expiresAt < Date.now() || (guest ? challenge.voterToken !== cookies(req).ck_voter : challenge.userId !== user.id)) return json(res, 400, { error: 'That verification session has expired. Start again.' });
      if (!/^\d{4,10}$/.test(otp)) return json(res, 400, { error: 'Enter the one-time code from your phone.' });
      challenge.attempts++;
      if (challenge.attempts > 5) { verificationChallenges.delete(challengeId); return json(res, 429, { error: 'Too many code attempts. Start verification again.' }); }
      if (config.demo) {
        if (otp !== (process.env.MVP_DEMO_OTP||'000000')) return json(res,400,{error:'Demo code did not match. Use the code shown above.'});
        challenge.demoVerified=true;
      }
      if (config.demo && challenge.demoVerified) {
        const identityHash=challenge.identityHash;
        verificationChallenges.delete(challengeId);
        const voterToken=cookies(req).ck_voter, voter=voterToken&&voterSessions.get(voterToken);
        if(!voter)return json(res,401,{error:'Refresh the rating page and start again.'});
        const resolved=resolveVoter(identityHash,challenge.phoneHash,financialCycle().fy);
        if(resolved.conflict)return json(res,409,{error:'This ID or phone is already linked to a different phone or ID this financial year.'});
        voter.voterHash=resolved.token;
        const verifiedAt=new Date().toISOString();state.audit.push({action:'demo_identity_verified',actor:'demo-voter',at:verifiedAt});saveState();
        return json(res,200,{ok:true,identityStatus:'verified',message:'Demo identity accepted locally. This does not verify a real person or national ID.'});
      }
      let providerResponse;
      try {
        providerResponse = await fetch(process.env.IDENTITY_PROVIDER_CONFIRM_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${process.env.IDENTITY_PROVIDER_TOKEN}` }, body: JSON.stringify({ challengeId: challenge.providerChallenge, otp }), signal: AbortSignal.timeout(15000) });
      } catch { return json(res, 502, { error: 'The verification provider could not be reached. Try again.' }); }
      if (!providerResponse.ok) return json(res, 400, { error: 'The verification provider did not accept that code. Check it and try again.' });
      let providerData;
      try { providerData = await providerResponse.json(); } catch { return json(res, 502, { error: 'The verification provider returned an invalid response.' }); }
      if (providerData.verified !== true || typeof providerData.subjectReference !== 'string' || providerData.subjectReference.length < 16 || providerData.subjectReference.length > 500) return json(res, 400, { error: 'The provider has not verified this ID and registered phone.' });
      const identityHash = challenge.identityHash, phoneHash=challenge.phoneHash;
      const resolved = guest ? resolveVoter(identityHash, phoneHash, financialCycle().fy) : null;
      if(resolved?.conflict){verificationChallenges.delete(challengeId);return json(res,409,{error:'This ID or phone is already linked to a different phone or ID this financial year.'});}
      const otherAccount = !guest && state.users.find(u => u.id !== user.id && u.identityHash === identityHash);
      if (otherAccount) { verificationChallenges.delete(challengeId); return json(res, 409, { error: 'This verified identity is already linked to another account. Contact support.' }); }
      const verifiedAt = new Date().toISOString();
      if (guest) { voter.voterHash = resolved.token; }
      else { user.identityHash = identityHash; user.identityStatus = 'verified'; user.verifiedAt = verifiedAt; for (const rating of state.ratings.filter(r => r.userId === user.id)) { rating.identityStatus = 'verified'; rating.voterHash = identityHash; rating.voteStatus = 'pending_review'; } }
      verificationChallenges.delete(challengeId); state.audit.push({ action: 'voter_identity_verified', actor: user?.id || 'verified-voter', at: verifiedAt }); saveState();
      return json(res, 200, { ok: true, identityStatus: 'verified', message: 'Identity matched by the verification provider. Your vote can now be submitted privately for review; it will only count after review and the publication threshold.' });
    }
    if (req.method === 'GET' && pathname === '/api/results') {
      const published = state.ratings.filter(r => r.counted === true && r.identityStatus === 'verified');
      const groups = new Map();
      for (const rating of published) {
        const key = [rating.office, rating.leader.toLowerCase(), rating.county, rating.area, rating.fy].join('|');
        const group = groups.get(key) ?? { office: rating.office, leader: rating.leader, county:rating.county, area: rating.area, fy:rating.fy, votes: new Map() };
        group.votes.set(rating.voterHash,rating); groups.set(key, group);
      }
      const eligible = [...groups.values()].map(group=>{
        const threshold=thresholdForOffice(group.office);const votes=[...group.votes.values()];
        const voterMeans=votes.map(v=>{const vals=Object.values(v.scores).filter(Number.isFinite);return vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:null;}).filter(Number.isFinite);
        const score=voterMeans.length?voterMeans.reduce((a,b)=>a+b,0)/voterMeans.length:null;
        const categories={};for(const category of ['roads','water','health','education','jobs','corruption','availability']){const values=votes.map(v=>v.scores[category]).filter(Number.isFinite);if(values.length)categories[category]=Number((values.reduce((a,b)=>a+b,0)/values.length).toFixed(1));}
        return {office:group.office,leader:group.leader,county:group.county,area:group.area,fy:group.fy,voteCount:group.votes.size,threshold,score:score===null?null:Number(score.toFixed(1)),letter:score===null?null:letterForScore(score),categoryScores:categories};
      }).filter(g=>g.threshold&&g.voteCount>=g.threshold);
      const reports = state.reports.filter(r => r.status === 'published').map(({ createdBy, ...r }) => r);
      const demo=process.env.MVP_DEMO_MODE==='true',saved=state.settings.bands;
      const letterBands={A:Number(saved.A??(demo?(process.env.GRADE_A_MIN||8.5):process.env.GRADE_A_MIN)),B:Number(saved.B??(demo?(process.env.GRADE_B_MIN||7):process.env.GRADE_B_MIN)),C:Number(saved.C??(demo?(process.env.GRADE_C_MIN||5):process.env.GRADE_C_MIN)),D:Number(saved.D??(demo?(process.env.GRADE_D_MIN||3):process.env.GRADE_D_MIN))};
      const bandsConfigured=Object.values(letterBands).every(Number.isFinite)&&letterBands.A<=10&&letterBands.D>=1&&letterBands.A>letterBands.B&&letterBands.B>letterBands.C&&letterBands.C>letterBands.D;
      const thresholds=Object.fromEntries(offices.map(office=>[office,thresholdForOffice(office)]));
      return json(res, 200, { demoMode:process.env.MVP_DEMO_MODE==='true',publishedRatings: eligible.reduce((sum, g) => sum + g.voteCount, 0), eligibleLeaders:eligible, thresholds, letterBands:bandsConfigured?letterBands:null, reports, financialYear:financialCycle().fy, note: 'People’s score is the mean of each verified resident’s answered categories, averaged across eligible voters. Evidence Grade remains separate and requires verified project and official source data.' });
    }
    if (req.method === 'GET' && pathname === '/api/directory') {
      return json(res, 200, { leaders: state.leaderDirectory.filter(vis).map(({ id, office, name, county, area, source, photo, verified }) => ({ id, office, name, county, area, source, photo: photo ? '/leader-photos/' + photo : '', verified: verified || null })) });
    }
    if (req.method === 'GET' && pathname.startsWith('/leader-photos/')) {
      const file = pathname.slice('/leader-photos/'.length);
      const admin = currentUser(req)?.role === 'admin';
      const p = photoPath(photoDir, file, { allowPending: admin });
      if (!p) return send(res, 404, 'Not found');
      const live = p === path.join(photoDir, file);
      res.writeHead(200, { 'Content-Type': 'image/webp', 'Cache-Control': live ? 'public, max-age=604800' : 'no-store', 'X-Content-Type-Options': 'nosniff' });
      return fs.createReadStream(p).pipe(res);
    }
    if (req.method === 'POST' && pathname === '/api/directory/report') {
      if (limited(req, res, 'directory-report', 6)) return;
      const data = await readBody(req);
      const office = SYNC_OFFICES.find(o => o === data.office), county = KENYA_COUNTIES.find(c => sameArea(c, clean(data.county, 80)));
      const problem = ['name', 'photo', 'both'].includes(data.problem) ? data.problem : '';
      const sourceUrl = clean(data.sourceUrl, 500);
      if (!office || !county || !problem) return json(res, 400, { error: 'Choose what is wrong.' });
      if (sourceUrl && !/^https?:\/\//.test(sourceUrl)) return json(res, 400, { error: 'The link must start with https://' });
      reportProblem(state, { office, county, area: clean(data.area, 100) || county, leader: clean(data.leader, 120), problem, suggestedName: clean(data.suggestedName, 120), note: clean(data.note, 400), sourceUrl });
      saveState();
      return json(res, 201, { ok: true, message: 'Thank you. A person will check this against the official source before anything changes.' });
    }
    if (pathname.startsWith('/api/admin/directory/')) {
      const user = requireRole(req, res, ['admin']); if (!user) return;
      const withPhoto = f => f ? '/leader-photos/' + f : '';
      const view = p => ({ ...p, fingerprint: undefined, snapshot: undefined, current: p.current && { ...p.current, photo: withPhoto(p.current.photoFile) }, proposed: p.proposed && { ...p.proposed, photo: withPhoto(p.proposed.photoFile) } });
      if (req.method === 'GET' && pathname === '/api/admin/directory/sync') {
        const pending = state.directoryProposals.filter(p => p.status === 'pending');
        return json(res, 200, {
          running: Boolean(state.directorySync.running), lastRunAt: state.directorySync.lastRunAt, schedule: { on: directorySyncOn, days: directorySyncDays }, photos: await photosSupported(),
          adapters: ADAPTERS.map(a => ({ id: a.id, label: a.label, offices: a.offices, url: a.startUrls[0], status: state.directorySync.adapters[a.id] || null })),
          unavailable: UNAVAILABLE_SOURCES, coverage: directoryCoverage(state),
          pending: pending.slice(0, 300).map(view), pendingCount: pending.length,
          recent: state.directoryProposals.filter(p => ['approved', 'rejected'].includes(p.status)).sort((a, b) => String(b.decidedAt).localeCompare(String(a.decidedAt))).slice(0, 40).map(p => ({ ...view(p), decidedBy: state.users.find(u => u.id === p.decidedBy)?.email || p.decidedBy }))
        });
      }
      if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
      const data = await readBody(req);
      if (pathname === '/api/admin/directory/sync/run') {
        if (state.directorySync.running) return json(res, 409, { error: 'A sync is already running.' });
        const only = Array.isArray(data.only) ? data.only.filter(x => ADAPTERS.some(a => a.id === x)) : null;
        runDirectorySync(only?.length ? only : null, user.id).catch(err => { state.directorySync.running = false; console.error('[directory] sync failed:', err.message); });
        return json(res, 202, { ok: true, message: 'Sync started. It waits a few seconds between pages, so a full run takes several minutes. New changes will appear below for review.' });
      }
      const decide = (p, action, edits) => {
        if (action === 'reject') { p.status = 'rejected'; p.decidedAt = new Date().toISOString(); p.decidedBy = user.id; p.reason = clean(data.reason, 300); state.audit.push({ action: 'directory_change_rejected', actor: user.id, subject: p.id, after: { kind: p.kind, seat: p.seat }, at: p.decidedAt }); return ['rejected']; }
        const changes = applyProposal(state, p, { actor: user.id, edits, photoDir });
        state.audit.push({ action: 'directory_change_approved', actor: user.id, subject: p.id, after: { kind: p.kind, seat: p.seat, changes, edits }, at: p.decidedAt });
        return changes;
      };
      if (pathname === '/api/admin/directory/proposals/bulk') {
        // Bulk approval only covers new names and new photos with no warnings; everything else is one by one.
        const ids = new Set(Array.isArray(data.ids) ? data.ids : []); let done = 0, skipped = 0;
        for (const p of state.directoryProposals.filter(x => ids.has(x.id) && x.status === 'pending')) {
          if (p.notes?.length || !['new_leader', 'new_photo'].includes(p.kind)) { skipped++; continue; }
          try { decide(p, 'approve', {}); done++; } catch { skipped++; }
        }
        rebuildLegacyDirectory(state); saveState();
        return json(res, 200, { ok: true, message: 'Approved ' + done + '.' + (skipped ? ' ' + skipped + ' need a one-by-one check (warnings, name changes, replacements or vacancies).' : '') });
      }
      const m = /^\/api\/admin\/directory\/proposals\/([a-f0-9]{16})$/.exec(pathname);
      if (m) {
        const p = state.directoryProposals.find(x => x.id === m[1]);
        if (!p || p.status !== 'pending') return json(res, 404, { error: 'This change was already decided or replaced by a newer one.' });
        if (!['approve', 'reject'].includes(data.action)) return json(res, 400, { error: 'Choose approve or reject.' });
        const edits = {};
        if (data.edits?.name) edits.name = clean(data.edits.name, 120);
        if (data.edits?.office && SYNC_OFFICES.includes(data.edits.office)) edits.office = data.edits.office;
        if (data.edits?.usePhoto === false) edits.usePhoto = false;
        if (data.edits?.removePhoto) edits.removePhoto = true;
        let changes; try { changes = decide(p, data.action, edits); } catch (err) { return json(res, 400, { error: err.message }); }
        rebuildLegacyDirectory(state); saveState();
        return json(res, 200, { ok: true, message: data.action === 'reject' ? 'Rejected. The same change will not be proposed again.' : 'Approved: ' + changes.join('; ') + '.' });
      }
      return json(res, 404, { error: 'Not found' });
    }
    if (req.method === 'POST' && pathname === '/api/admin/directory') {
      // CSV import: every row becomes a proposal in the same review queue as the sync.
      const user = requireRole(req, res, ['admin']); if (!user) return;
      const data = await readBody(req);
      const rows = Array.isArray(data.rows) ? data.rows.slice(0, 2000) : [];
      const { made, problems } = proposalsFromRows(state, rows.map(r => ({ office: clean(r.office, 40), name: clean(r.name, 120), county: clean(r.county, 80), area: clean(r.area, 100), sourceUrl: clean(r.sourceUrl, 500), sourceLabel: clean(r.sourceLabel, 160) })), { findCounty: dirCounty, findConstituency: dirConstituency, findWard: dirWard, actor: user.id });
      state.audit.push({ action: 'directory_csv_imported', actor: user.id, after: { proposals: made.length, problems: problems.length }, at: new Date().toISOString() }); saveState();
      return json(res, problems.length && !made.length ? 400 : 200, { ok: made.length > 0, added: made.length, total: state.leaderDirectory.length, problems: problems.slice(0, 20), error: problems.length && !made.length ? problems.slice(0, 5).join(' ') : undefined });
    }
    /* ---------------- What Works library ---------------- */
    const worksPublic = () => { const hide = Works.campaignHidesLeaders(); return state.works.filter(p => !p.withdrawn).map(p => Works.present(p, { hideLeaders: hide })); };
    if (req.method === 'GET' && (pathname === '/api/works' || pathname === '/api/programs')) {
      const all = worksPublic().filter(vis);
      return json(res, 200, { demoMode: process.env.MVP_DEMO_MODE === 'true', programs: pathname === '/api/programs' ? all.filter(p => p.tier === 'working') : all, criteria: Works.CRITERIA, statuses: Works.STATUS, evidence: Works.EVIDENCE, sectors: Works.SECTORS, indicators: Works.INDICATORS, leadersHidden: Works.campaignHidesLeaders() });
    }
    const worksCounty = pathname.match(/^\/api\/works\/county\/([^/]{2,40})$/);
    if (req.method === 'GET' && worksCounty) {
      const county = KENYA_COUNTIES.find(c => sameArea(c, worksCounty[1]));
      if (!county) return json(res, 404, { error: 'Unknown county.' });
      const live = state.works.filter(p => !p.withdrawn && p.kind !== 'stalled');
      return json(res, 200, { county, hasProfile: state.worksProfiles.some(p => p.county === county), programs: Works.programsForCounty(county, live, state.worksProfiles, state.worksNational) });
    }
    if (req.method === 'POST' && pathname === '/api/works/suggest') {
      if (limited(req, res, 'works-suggest', 5)) return;
      const data = await readBody(req);
      const name = clean(data.name, 160), place = clean(data.place, 120), sourceUrl = clean(data.sourceUrl, 500);
      if (name.length < 4 || place.length < 2) return json(res, 400, { error: 'Add the program name and where it runs.' });
      if (!/^https:\/\//.test(sourceUrl)) return json(res, 400, { error: 'Add a link to an official report or evaluation (https://…).' });
      state.worksQueue.push({ id: randomBytes(8).toString('hex'), type: 'suggestion', status: 'pending', suggestion: { name, place, sourceUrl, note: clean(data.note, 500) }, submittedAt: new Date().toISOString() });
      saveState();
      return json(res, 201, { ok: true, message: 'Thank you. A person will check the source and the evidence before anything is published.' });
    }
    const worksKeep = pathname.match(/^\/api\/(?:works|programs)\/([a-z0-9-]{3,80})\/keep$/);
    if (req.method === 'POST' && worksKeep) {
      if (limited(req, res, 'program-keep', 10)) return;
      const p = state.works.find(x => x.id === worksKeep[1] && !x.withdrawn);
      if (!p || !Works.canShowKeep(p)) return json(res, 404, { error: 'Only running programs that meet every criterion can be backed.' });
      p.backers = (p.backers || 0) + 1; saveState();
      return json(res, 200, { ok: true, backers: p.backers });
    }
    const worksOne = pathname.match(/^\/api\/works\/([a-z0-9-]{3,80})$/);
    if (req.method === 'GET' && worksOne) {
      const p = state.works.find(x => x.id === worksOne[1] && !x.withdrawn);
      if (!p) return json(res, 404, { error: 'Program not found.' });
      const suggestions = p.kind === 'stalled' ? [] : Works.matchCounties(p, state.worksProfiles, state.worksNational);
      return json(res, 200, { demoMode: process.env.MVP_DEMO_MODE === 'true', program: Works.present(p, { hideLeaders: Works.campaignHidesLeaders() }), suggestions, indicators: Works.INDICATORS, profilesCount: state.worksProfiles.length });
    }
    if (pathname.startsWith('/api/admin/works')) {
      const user = requireRole(req, res, ['admin']); if (!user) return;
      if (req.method === 'GET' && pathname === '/api/admin/works') {
        const viewQ = q => ({ ...q, submittedByEmail: state.users.find(u => u.id === q.submittedBy)?.email || (q.type === 'suggestion' ? 'Public suggestion' : ''), decidedByEmail: state.users.find(u => u.id === q.decidedBy)?.email || '', preview: q.program ? Works.present(q.program) : null });
        return json(res, 200, {
          pending: state.worksQueue.filter(q => q.status === 'pending').map(viewQ),
          recent: state.worksQueue.filter(q => q.status !== 'pending').slice(-30).reverse().map(viewQ),
          programs: state.works.map(p => ({ id: p.id, name: p.name, tier: Works.inclusion(p).tier, status: Works.STATUS[p.status.value], withdrawn: Boolean(p.withdrawn), demo: Boolean(p.demo) })),
          profiles: state.worksProfiles.map(p => ({ county: p.county, placeholder: p.placeholder, indicators: Object.keys(p.indicators) })), national: state.worksNational, indicators: Works.INDICATORS
        });
      }
      if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
      const data = await readBody(req);
      if (pathname === '/api/admin/works') {
        // Admin form and JSON import: everything goes to the review queue first.
        const list = Array.isArray(data.programs) ? data.programs : [data];
        const queued = [], problems = [];
        for (const raw of list.slice(0, 50)) {
          const r = Works.normaliseProgram(raw);
          if (r.error) { problems.push(r.error); continue; }
          const q = { id: randomBytes(8).toString('hex'), type: 'submission', status: 'pending', program: r.program, problems: r.problems, replaces: state.works.some(p => p.id === r.program.id) ? r.program.id : null, submittedBy: user.id, submittedAt: new Date().toISOString() };
          state.worksQueue.push(q); queued.push({ name: r.program.name, tier: Works.inclusion(r.program).tier, problems: r.problems });
        }
        if (queued.length) { state.audit.push({ action: 'works_submitted', actor: user.id, after: { count: queued.length }, at: new Date().toISOString() }); saveState(); }
        return json(res, queued.length ? 200 : 400, { ok: queued.length > 0, queued, problems, error: queued.length ? undefined : problems.join(' ') });
      }
      if (pathname === '/api/admin/works/profiles') {
        const saved = [], problems = [];
        for (const raw of (Array.isArray(data.profiles) ? data.profiles : []).slice(0, 47)) {
          const r = Works.normaliseProfile(raw, KENYA_COUNTIES); if (r.error) { problems.push(r.error); continue; }
          const i = state.worksProfiles.findIndex(p => p.county === r.profile.county);
          if (i >= 0) state.worksProfiles[i] = r.profile; else state.worksProfiles.push(r.profile);
          saved.push(r.profile.county);
        }
        if (data.national?.indicators) {
          const r = Works.normaliseProfile({ ...data.national, county: KENYA_COUNTIES[0] }, KENYA_COUNTIES);
          if (r.error) problems.push(r.error.replace(KENYA_COUNTIES[0], 'National')); else { state.worksNational = { indicators: r.profile.indicators }; saved.push('national figures'); }
        }
        if (saved.length) { state.audit.push({ action: 'works_profiles_saved', actor: user.id, after: { saved }, at: new Date().toISOString() }); saveState(); }
        return json(res, saved.length ? 200 : 400, { ok: saved.length > 0, saved, problems, error: saved.length ? undefined : problems.join(' ') || 'Send { "national": {...}, "profiles": [...] }.' });
      }
      const qm = pathname.match(/^\/api\/admin\/works\/queue\/([a-f0-9]{16})$/);
      if (qm) {
        const q = state.worksQueue.find(x => x.id === qm[1] && x.status === 'pending');
        if (!q) return json(res, 404, { error: 'Already decided.' });
        if (!['approve', 'reject'].includes(data.action)) return json(res, 400, { error: 'Choose approve or reject.' });
        q.status = data.action === 'reject' ? 'rejected' : q.type === 'suggestion' ? 'noted' : 'approved';
        q.decidedBy = user.id; q.decidedAt = new Date().toISOString(); q.note = clean(data.note, 300);
        if (q.status === 'approved') {
          const i = state.works.findIndex(p => p.id === q.program.id);
          const record = { ...q.program, backers: i >= 0 ? state.works[i].backers || 0 : 0, approvedBy: user.id, approvedAt: q.decidedAt, submittedBy: q.submittedBy };
          if (i >= 0) state.works[i] = record; else state.works.push(record);
        }
        state.audit.push({ action: `works_${q.status}`, actor: user.id, subject: q.id, after: { name: q.program?.name || q.suggestion?.name }, at: q.decidedAt }); saveState();
        const tier = q.program ? Works.inclusion(q.program).tier : '';
        return json(res, 200, { ok: true, message: q.status === 'approved' ? `Published as ${tier === 'working' ? 'Working' : tier === 'stalled' ? 'Stalled or failing' : 'Promising'}.${q.submittedBy === user.id ? ' Tip: a second admin reviewing your own submissions is better practice.' : ''}` : q.status === 'noted' ? 'Noted for research. Add the full record with the admin form when the evidence is checked.' : 'Rejected.' });
      }
      const wm = pathname.match(/^\/api\/admin\/works\/([a-z0-9-]{3,80})\/(withdraw|restore)$/);
      if (wm) {
        const p = state.works.find(x => x.id === wm[1]); if (!p) return json(res, 404, { error: 'Not found.' });
        p.withdrawn = wm[2] === 'withdraw'; state.audit.push({ action: `works_${wm[2]}`, actor: user.id, subject: p.id, at: new Date().toISOString() }); saveState();
        return json(res, 200, { ok: true, message: p.withdrawn ? 'Withdrawn from the public library.' : 'Restored.' });
      }
      return json(res, 404, { error: 'Not found' });
    }
    if (pathname === '/api/admin/programs') {
      const user = requireRole(req, res, ['admin']); if (!user) return;
      if (req.method === 'GET') return json(res, 200, { programs: state.programs.map(programWithTests) });
      if (req.method === 'POST') {
        const data = await readBody(req);
        const county = KENYA_COUNTIES.find(c => sameArea(c, clean(data.county, 80)));
        const level = data.level === 'ng-cdf' ? 'ng-cdf' : 'county';
        const office = offices.includes(clean(data.office, 40)) ? clean(data.office, 40) : (level === 'ng-cdf' ? 'MP' : 'Governor');
        const area = officeArea[office] === 'county' ? `${county} County` : titleCase(clean(data.area, 100));
        const num = v => { const n = Number(String(v ?? '').replace(/[,\s%]/g, '')); return Number.isFinite(n) ? n : NaN; };
        const outcomes = (Array.isArray(data.outcomes) ? data.outcomes : []).slice(0, 5).map(o => ({ metric: clean(o.metric, 120), before: num(o.before), after: num(o.after), unit: clean(o.unit, 20), higherIsBetter: o.higherIsBetter !== false && o.higherIsBetter !== 'false', sourceUrl: clean(o.sourceUrl, 500) })).filter(o => o.metric);
        const record = { id: clean(data.id, 80) || `prog-${county}-${area}-${clean(data.name, 60)}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80), name: clean(data.name, 160), level, office, county, area, category: Object.keys(PROGRAM_CATEGORIES).includes(data.category) ? data.category : 'other', startedFy: clean(data.startedFy, 9), status: ['running', 'completed', 'stalled', 'ended'].includes(data.status) ? data.status : 'running', spentKES: num(data.spentKES) || 0, description: clean(data.description, 500), outcomes, source: { label: clean(data.sourceLabel, 160), url: clean(data.sourceUrl, 500) }, updatedAt: new Date().toISOString(), updatedBy: user.id };
        if (!county || record.name.length < 4) return json(res, 400, { error: 'Add a program name and choose a county.' });
        if (outcomes.some(o => !Number.isFinite(o.before) || !Number.isFinite(o.after))) return json(res, 400, { error: 'Each result needs a number before and after.' });
        const i = state.programs.findIndex(p => p.id === record.id);
        if (i >= 0) state.programs[i] = { ...state.programs[i], ...record, demo: false }; else state.programs.push(record);
        state.audit.push({ action: i >= 0 ? 'program_updated' : 'program_created', actor: user.id, subject: record.id, at: record.updatedAt }); saveState();
        const checked = programWithTests(state.programs.find(p => p.id === record.id));
        return json(res, 200, { ok: true, id: record.id, effective: checked.effective, tests: checked.tests, message: checked.effective ? 'Saved. It passes every test and is now listed as an effective program.' : `Saved, but not listed publicly yet: ${checked.tests.filter(t => !t.pass).map(t => t.label.toLowerCase()).join('; ')}.` });
      }
    }
    if (req.method === 'GET' && pathname === '/api/national/budget') {
      const shownYears = state.nationalBudget.filter(vis);
      const years = [...shownYears].sort((a, b) => b.fy.localeCompare(a.fy) || (b.real ? 1 : 0) - (a.real ? 1 : 0)).map(summariseYear);
      const trendYears = [...new Map([...shownYears].sort((a, b) => (a.real ? 1 : 0) - (b.real ? 1 : 0)).map(y => [y.fy, y])).values()];
      return json(res, 200, { demoMode: process.env.MVP_DEMO_MODE === 'true', years, trend: budgetTrend(trendYears), splitLabels: BUDGET_SPLIT, promiseStatus: PROMISE_STATUS });
    }
    if (pathname === '/api/admin/national/budget') {
      const user = requireRole(req, res, ['admin']); if (!user) return;
      if (req.method === 'GET') return json(res, 200, { years: state.nationalBudget });
      if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
      const data = await readBody(req);
      const list = Array.isArray(data.years) ? data.years : data.fy ? [data] : [];
      if (!list.length) return json(res, 400, { error: 'Send { "years": [ ... ] }.' });
      const saved = [], problems = [];
      for (const raw of list.slice(0, 10)) {
        const r = normaliseYear(raw);
        if (r.error) { problems.push(r.error); continue; }
        problems.push(...r.problems);
        r.year.updatedAt = new Date().toISOString(); r.year.updatedBy = user.id;
        const k = state.nationalBudget.findIndex(y => y.fy === r.year.fy && !y.real);
        if (k >= 0) state.nationalBudget[k] = r.year; else state.nationalBudget.push(r.year);
        saved.push(r.year.fy);
      }
      if (saved.length) { state.audit.push({ action: 'national_budget_imported', actor: user.id, after: { years: saved }, at: new Date().toISOString() }); saveState(); }
      return json(res, saved.length ? 200 : 400, { ok: saved.length > 0, saved, problems, error: saved.length ? undefined : problems.join(' ') });
    }
    if (req.method === 'GET' && pathname === '/api/national') {
      return json(res, 200, { demoMode: process.env.MVP_DEMO_MODE === 'true', projects: state.nationalProjects.filter(vis).map(p => summariseNational(p, state.budgetQuestions)) });
    }
    if (pathname === '/api/admin/national') {
      const user = requireRole(req, res, ['admin']); if (!user) return;
      if (req.method === 'GET') return json(res, 200, { projects: state.nationalProjects });
      if (req.method === 'POST') {
        const data = await readBody(req);
        const list = Array.isArray(data.projects) ? data.projects.slice(0, 500) : [];
        if (!list.length) return json(res, 400, { error: 'Paste a JSON object with a "projects" array.' });
        const saved = [], problems = [];
        list.forEach((raw, i) => { const r = normaliseNational(raw, i); if (r.error) { problems.push(r.error); return; } const k = state.nationalProjects.findIndex(p => p.id === r.project.id); r.project.updatedAt = new Date().toISOString(); r.project.updatedBy = user.id; if (k >= 0) state.nationalProjects[k] = r.project; else state.nationalProjects.push(r.project); saved.push(r.project.project); });
        if (saved.length) { state.audit.push({ action: 'national_projects_imported', actor: user.id, after: { saved: saved.length, problems: problems.length }, at: new Date().toISOString() }); saveState(); }
        return json(res, saved.length ? 200 : 400, { ok: saved.length > 0, saved: saved.length, problems, error: saved.length ? undefined : problems.slice(0, 5).join(' ') });
      }
    }
    // ---------- Information requests (Access to Information Act, 2016) ----------
    if (req.method === 'GET' && pathname === '/api/requests') {
      const office = clean(url.searchParams.get('office') || '', 60), status = clean(url.searchParams.get('status') || '', 20);
      const list = state.requests.filter(vis).filter(r => !['pending', 'rejected'].includes(r.status))
        .map(r => Requests.publicRequest(r, state.offices))
        .filter(r => (!office || r.office?.name === office || r.transferredFrom?.name === office) && (!status || (status === 'waiting' ? ['awaiting', 'extended', 'approved'].includes(r.status) : r.status === status)))
        .sort((a, b) => String(b.sentAt || '').localeCompare(String(a.sentAt || '')));
      const offs = state.offices.filter(vis).filter(o => o.active !== false);
      return json(res, 200, { demoMode: process.env.MVP_DEMO_MODE === 'true', act: Requests.ACT, statuses: Requests.STATUS, requesterSet: Boolean(Requests.requesterName()),
        offices: offs.map(o => ({ id: o.id, name: o.name, county: o.county, constituency: o.constituency || '' })),
        officeStats: offs.map(o => Requests.officeStats(o, state.requests)).filter(s => s.sent), requests: list.slice(0, 200), total: list.length,
        budgetHint: (() => { const b = state.budgets.find(x => x.id === clean(url.searchParams.get('budgetId') || '', 80)); return b && vis(b) ? { id: b.id, name: b.name, county: b.county, area: b.area, level: b.level, fy: b.fy } : null; })() });
    }
    const reqMatch = pathname.match(/^\/api\/requests\/([a-z0-9-]{6,40})(\/verdict)?$/);
    if (reqMatch) {
      const r = state.requests.find(x => x.id === reqMatch[1] && !['pending', 'rejected'].includes(x.status) && vis(x));
      if (!r) return json(res, 404, { error: 'Request not found.' });
      if (req.method === 'GET' && !reqMatch[2]) { const k = clean(url.searchParams.get('k') || '', 80); return json(res, 200, { request: Requests.publicRequest(r, state.offices), isRequester: Boolean(k) && Problems.hashToken(k) === r.requesterKeyHash, act: Requests.ACT }); }
      if (req.method === 'POST' && reqMatch[2]) {
        if (limited(req, res, 'request-verdict', 10)) return;
        const data = await readBody(req);
        if (!data.k || Problems.hashToken(clean(data.k, 80)) !== r.requesterKeyHash) return json(res, 403, { error: 'Only the person who made the request can answer this, using their private link.' });
        const err = Requests.requesterVerdict(r, data.complete === true, clean(data.note, 600)); if (err) return json(res, 400, { error: err });
        saveState(); return json(res, 200, { ok: true, request: Requests.publicRequest(r, state.offices) });
      }
    }
    if (req.method === 'POST' && pathname === '/api/requests') {
      if (limited(req, res, 'request-new', 3)) return;
      const data = await readBody(req);
      const v = Requests.normaliseRequest(data, state.offices.filter(vis));
      if (v.error) return json(res, 400, { error: v.error });
      const key = Problems.newToken(), id = 'r' + randomBytes(8).toString('hex');
      state.requests.push({ id, ...v.request, status: 'pending', requesterKeyHash: Problems.hashToken(key), createdAt: new Date().toISOString(), events: [] });
      state.audit.push({ action: 'request_submitted', actor: 'public', subject: id, at: new Date().toISOString() }); saveState();
      return json(res, 201, { ok: true, id, key, track: `/requests?id=${id}&k=${key}`, message: 'Thank you. A person checks each request, usually within a day, then it is sent to the office and published here with its deadline.' });
    }
    // Admin: requests, the data explorer, and the sample-data switch.
    if (pathname.startsWith('/api/admin/requests') || pathname.startsWith('/api/admin/data') || pathname === '/api/admin/samples') {
      const user = requireRole(req, res, ['admin']); if (!user) return;
      if (pathname === '/api/admin/samples') {
        if (req.method === 'POST') { const data = await readBody(req); state.settings.showSamples = data.show === true; state.audit.push({ action: 'samples_' + (data.show === true ? 'shown' : 'hidden'), actor: user.id, at: new Date().toISOString() }); saveState(); }
        return json(res, 200, { show: state.settings.showSamples !== false });
      }
      if (req.method === 'GET' && pathname === '/api/admin/requests') {
        return json(res, 200, { requests: state.requests.map(r => ({ ...Requests.publicRequest(r, state.offices), status: r.status === 'pending' || r.status === 'rejected' ? r.status : Requests.effectiveStatus(r), createdAt: r.createdAt, officeId: r.officeId, rejectReason: r.rejectReason || '' }))
          .sort((a, b) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1) || String(b.createdAt).localeCompare(String(a.createdAt))),
          offices: state.offices.map(o => ({ id: o.id, name: o.name, active: o.active !== false })), rejectReasons: Requests.REJECT_REASONS, actions: Requests.OFFICE_ACTIONS, requester: Requests.requesterName(), act: Requests.ACT });
      }
      const rm = pathname.match(/^\/api\/admin\/requests\/([a-z0-9-]{6,40})$/);
      if (req.method === 'POST' && rm) {
        const r = state.requests.find(x => x.id === rm[1]); if (!r) return json(res, 404, { error: 'Request not found.' });
        const data = await readBody(req);
        const audit = a => state.audit.push({ action: 'request_' + a, actor: user.id, subject: r.id, at: new Date().toISOString() });
        if (data.action === 'approve' || data.action === 'route') {
          if (data.action === 'approve' && r.status !== 'pending') return json(res, 400, { error: 'This request has already been decided.' });
          if (data.action === 'route' && r.status !== 'transferred') return json(res, 400, { error: 'Only a transferred request can be sent to a new office.' });
          const o = state.offices.find(x => x.id === (data.officeId || r.officeId) && x.active !== false);
          if (!o) return json(res, 400, { error: 'Choose an active office (switch it on under Office contacts first).' });
          if (data.action === 'approve') {
            const subject = clean(data.subject, 140), details = typeof data.details === 'string' ? data.details.trim().replace(/[<>]/g, '').slice(0, 1500) : '';
            if (subject) r.subject = subject; if (details.length >= 40) r.details = details;
            if (typeof data.urgent === 'boolean') r.urgent = data.urgent;
            r.events.push({ at: new Date().toISOString(), type: 'approved', by: 'admin', message: 'Checked and approved for sending.' });
          } else r.events.push({ at: new Date().toISOString(), type: 'routed', by: 'admin', message: `Sent on to ${o.name}. The deadline still counts from the first request (s.10(3)).` });
          Object.assign(r, { officeId: o.id, status: 'approved', reviewedBy: user.id });
          const item = await queueRequestEmail(r);
          audit(data.action === 'approve' ? 'approved' : 'routed'); saveState();
          return json(res, 200, { ok: true, email: item?.status || null, reason: item?.reason || '' });
        }
        if (data.action === 'reject') {
          if (r.status !== 'pending') return json(res, 400, { error: 'This request has already been decided.' });
          if (!Requests.REJECT_REASONS[data.reason]) return json(res, 400, { error: 'Choose why it is not sent.' });
          Object.assign(r, { status: 'rejected', rejectReason: data.reason, reviewedBy: user.id }); audit('rejected'); saveState();
          return json(res, 200, { ok: true });
        }
        if (data.action === 'record') {
          const err = Requests.officeReply(r, data.reply, { message: data.message, links: data.links, extensionDays: data.extensionDays, by: 'admin' });
          if (err) return json(res, 400, { error: err });
          audit('reply_recorded'); saveState(); return json(res, 200, { ok: true });
        }
        if (data.action === 'withdraw') {
          if (['answered', 'partial', 'refused', 'rejected', 'withdrawn'].includes(r.status)) return json(res, 400, { error: 'This request is already closed.' });
          r.status = 'withdrawn'; r.events.push({ at: new Date().toISOString(), type: 'withdrawn', by: 'admin', message: clean(data.message, 300) }); audit('withdrawn'); saveState();
          return json(res, 200, { ok: true });
        }
        return json(res, 400, { error: 'Unknown action.' });
      }
      if (req.method === 'GET' && (pathname === '/api/admin/data' || pathname === '/api/admin/data.csv' || pathname === '/api/admin/data.json')) {
        const p = url.searchParams, name = clean(p.get('dataset') || 'problems', 40);
        const filters = Object.fromEntries([...p.entries()].filter(([k]) => k.startsWith('f_')).map(([k, v]) => [k.slice(2), clean(v, 200)]));
        const full = pathname !== '/api/admin/data';
        const out = Datasets.query(state, name, { filters, from: clean(p.get('from') || '', 10), to: clean(p.get('to') || '', 10), q: clean(p.get('q') || '', 120), groupBy: clean(p.get('groupBy') || '', 40), limit: full ? 0 : 200 });
        if (out.error) return json(res, 400, out);
        state.audit.push({ action: full ? 'data_downloaded' : 'data_viewed', actor: user.id, subject: name, after: full ? { rows: out.total, format: pathname.endsWith('.csv') ? 'csv' : 'json' } : undefined, at: new Date().toISOString() });
        if (full) saveState();
        if (!full) return json(res, 200, { ...out, datasets: Object.fromEntries(Object.entries(Datasets.DATASETS).map(([k, v]) => [k, { label: v.label, from: v.from }])) });
        const stamp = new Date().toISOString().slice(0, 10), fname = `cheki-kiongozi-${name}-${stamp}`;
        const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY' };
        if (pathname.endsWith('.csv')) { res.writeHead(200, { ...headers, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${fname}.csv"` }); return res.end('\ufeff' + Datasets.toCsv(out.columns, out.rows)); }
        res.writeHead(200, { ...headers, 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="${fname}.json"` });
        return res.end(JSON.stringify({ dataset: name, label: out.label, exportedAt: new Date().toISOString(), filters, rows: out.rows }, null, 2));
      }
    }
    // ---------- Report a problem ----------
    if (req.method === 'GET' && pathname === '/api/problems') {
      const q = k => clean(url.searchParams.get(k) || '', 80);
      const county = q('county'), constituency = q('constituency'), ward = q('ward'), status = q('status');
      const list = state.problems.filter(vis).filter(p => !['pending', 'rejected'].includes(p.status))
        .filter(p => (!county || p.county === county) && (!constituency || p.constituency === constituency) && (!ward || p.ward === ward))
        .filter(p => !status || (status === 'open' ? p.status !== 'fixed' : p.status === status))
        .sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));
      const offices = state.offices.filter(vis).filter(o => o.active !== false && (!county || o.county === county));
      return json(res, 200, {
        demoMode: process.env.MVP_DEMO_MODE === 'true', categories: Object.fromEntries(Object.entries(Problems.CATEGORIES).map(([k, v]) => [k, v.label])), statuses: Problems.STATUS,
        coveredCounties: [...new Set(state.offices.filter(o => o.active !== false).map(o => o.county))].sort(),
        problems: list.slice(0, 200).map(p => Problems.publicProblem(p, state.offices)), total: list.length,
        offices: offices.map(o => Problems.officeStats(o, state.problems)), minFixed: Problems.MIN_FIXED_FOR_MEDIAN, confirmDays: Problems.CONFIRM_WINDOW_DAYS
      });
    }
    if (req.method === 'GET' && pathname === '/api/problems/leader') {
      const office = clean(url.searchParams.get('office') || '', 40), county = clean(url.searchParams.get('county') || '', 60), area = clean(url.searchParams.get('area') || '', 80);
      const offs = state.offices.filter(vis).filter(o => o.active !== false && o.county === county && (office === 'Governor' ? o.level === 'county' : office === 'MP' ? o.level === 'constituency' && o.constituency === area : false));
      const stats = offs.map(o => Problems.officeStats(o, state.problems));
      const sum = k => stats.reduce((a, s) => a + s[k], 0);
      const told = state.problems.filter(p => p.notifiedAt && offs.some(o => o.id === (p.fixedOfficeId || p.officeId)));
      const fixDays = told.filter(p => p.status === 'fixed').map(p => (Date.parse(p.fixedAt) - Date.parse(p.notifiedAt)) / 864e5).sort((a, b) => a - b);
      const mid = fixDays.length >= Problems.MIN_FIXED_FOR_MEDIAN ? Math.round((fixDays.length % 2 ? fixDays[fixDays.length >> 1] : (fixDays[fixDays.length / 2 - 1] + fixDays[fixDays.length / 2]) / 2) * 10) / 10 : null;
      return json(res, 200, { offices: stats, told: sum('told'), fixed: sum('fixed'), open: sum('open'), unanswered: sum('unanswered'), medianDaysToFix: mid, minFixed: Problems.MIN_FIXED_FOR_MEDIAN });
    }
    const probMatch = pathname.match(/^\/api\/problems\/([a-z0-9-]{6,40})(\/confirm)?$/);
    if (probMatch && probMatch[1] !== 'leader') {
      const p = state.problems.find(x => x.id === probMatch[1] && !['pending', 'rejected'].includes(x.status));
      if (!p) return json(res, 404, { error: 'Report not found.' });
      const k = clean(url.searchParams.get('k') || '', 80);
      if (req.method === 'GET' && !probMatch[2]) return json(res, 200, { problem: Problems.publicProblem(p, state.offices), isReporter: Boolean(k) && Problems.hashToken(k) === p.reporterKeyHash, confirmDays: Problems.CONFIRM_WINDOW_DAYS });
      if (req.method === 'POST' && probMatch[2]) {
        if (limited(req, res, 'problem-confirm', 10)) return;
        const data = await readLargeBody(req, 4_200_000);
        const byReporter = Boolean(data.k) && Problems.hashToken(clean(data.k, 80)) === p.reporterKeyHash;
        const who = Checks.reporterKey(state.checksSecret, byReporter ? 'reporter' : 'ip:' + (req.socket.remoteAddress || ''));
        p.claimVoters ??= [];
        if (p.claimVoters.includes(who)) return json(res, 409, { error: 'You already answered for this fix. Thank you.' });
        let photo = null;
        if (data.photo) { if (!await Checks.checkPhotosSupported()) return json(res, 503, { error: 'Photos are not switched on for this site yet.' }); photo = Checks.storePending(problemPhotoDir, await Checks.cleanPhoto(Checks.decodePhoto(data.photo))); }
        // A confirmation photo goes public only after review, so it is kept with the event but marked pending.
        const err = Problems.residentConfirm(p, data.fixed === true, { byReporter, note: clean(data.note, 400), photo: null });
        if (err) return json(res, 400, { error: err });
        if (photo) { p.pendingPhotos ??= []; p.pendingPhotos.push({ photo, at: new Date().toISOString(), eventIndex: p.events.length - 1 }); }
        p.claimVoters.push(who);
        if (p.status !== 'fixed_claimed') p.claimVoters = [];
        state.audit.push({ action: data.fixed === true ? 'problem_fix_confirmed' : 'problem_fix_disputed', actor: byReporter ? 'reporter' : 'public', subject: p.id, at: new Date().toISOString() }); saveState();
        return json(res, 200, { ok: true, problem: Problems.publicProblem(p, state.offices), message: data.fixed === true ? 'Thank you. The report is now marked fixed.' : 'Thank you. The report is open again, and the office’s clock keeps running.' });
      }
    }
    if (req.method === 'POST' && pathname === '/api/problems') {
      if (limited(req, res, 'problem-report', 4)) return;
      const data = await readLargeBody(req, 4_200_000);
      const r = Problems.normaliseProblem(data, AREAS);
      if (r.error) return json(res, 400, { error: r.error });
      let photo = null;
      if (data.photo) { if (!await Checks.checkPhotosSupported()) return json(res, 503, { error: 'Photos are not switched on yet. Send the report without a photo.' }); photo = Checks.storePending(problemPhotoDir, await Checks.cleanPhoto(Checks.decodePhoto(data.photo))); }
      const key = Problems.newToken(), id = 'p' + randomBytes(8).toString('hex');
      state.problems.push({ id, ...r.problem, photo, location: Checks.roundLocation(data.location), reporterKeyHash: Problems.hashToken(key), officeId: null, status: 'pending', createdAt: new Date().toISOString(), events: [] });
      state.audit.push({ action: 'problem_reported', actor: 'public', subject: id, at: new Date().toISOString() }); saveState();
      return json(res, 201, { ok: true, id, key, track: `/problems?id=${id}&k=${key}`, message: 'Thank you. A person checks each report, usually within a day, then it is published and sent to the office responsible.' });
    }
    if (req.method === 'GET' && pathname.startsWith('/problem-photos/')) {
      const f = pathname.slice('/problem-photos/'.length);
      const p = Checks.checkPhotoPath(problemPhotoDir, f, { allowPending: currentUser(req)?.role === 'admin' });
      if (!p) return send(res, 404, 'Not found');
      const live = p === path.join(problemPhotoDir, f);
      res.writeHead(200, { 'Content-Type': 'image/webp', 'Cache-Control': live ? 'public, max-age=604800' : 'no-store', 'X-Content-Type-Options': 'nosniff' });
      return fs.createReadStream(p).pipe(res);
    }
    // Office reply page (private link, no account).
    if (pathname === '/api/office') {
      if (limited(req, res, 'office', 60)) return;
      const data = req.method === 'POST' ? await readBody(req) : {};
      const t = clean(req.method === 'POST' ? data.t : (url.searchParams.get('t') || ''), 80);
      const o = t.length >= 40 && state.offices.find(x => x.active !== false && x.token && x.token.length === t.length && timingSafeEqual(Buffer.from(x.token), Buffer.from(t)));
      if (!o) return json(res, 404, { error: 'This link is not valid. Ask Cheki Kiongozi for a new one.' });
      if (req.method === 'POST' && data.requestId) {
        const r = state.requests.find(x => x.id === clean(data.requestId, 40) && x.officeId === o.id);
        if (!r) return json(res, 404, { error: 'That request is not with your office.' });
        const err = Requests.officeReply(r, data.action, { message: data.message, links: data.links, extensionDays: data.extensionDays });
        if (err) return json(res, 400, { error: err });
        state.audit.push({ action: `request_office_${data.action}`, actor: 'office:' + o.id, subject: r.id, at: new Date().toISOString() }); saveState();
      } else if (req.method === 'POST') {
        const p = state.problems.find(x => x.id === clean(data.problemId, 40) && x.officeId === o.id);
        if (!p) return json(res, 404, { error: 'That report is not with your office.' });
        const err = Problems.officeReply(p, data.action, data.message);
        if (err) return json(res, 400, { error: err });
        if (data.action === 'not_ours') routeUnrouted();
        state.audit.push({ action: `office_reply_${data.action}`, actor: 'office:' + o.id, subject: p.id, at: new Date().toISOString() }); saveState();
      }
      const mine = state.problems.filter(p => p.officeId === o.id && p.notifiedAt || (p.fixedOfficeId === o.id));
      const reqs = state.requests.filter(r => (r.officeId === o.id && r.sentAt) || r.decidedBy === o.id || r.transferredFrom === o.id);
      return json(res, 200, { office: { name: o.name, county: o.county, constituency: o.constituency }, actions: Problems.OFFICE_ACTIONS, confirmDays: Problems.CONFIRM_WINDOW_DAYS,
        requestActions: Requests.OFFICE_ACTIONS, act: Requests.ACT, requestStats: Requests.officeStats(o, state.requests),
        requests: reqs.sort((a, b) => String(b.sentAt || '').localeCompare(String(a.sentAt || ''))).map(r => ({ ...Requests.publicRequest(r, state.offices), mine: r.officeId === o.id })),
        stats: Problems.officeStats(o, state.problems),
        problems: mine.sort((a, b) => (a.status === 'fixed') - (b.status === 'fixed') || String(a.notifiedAt).localeCompare(String(b.notifiedAt))).map(p => ({ ...Problems.publicProblem(p, state.offices), location: p.location || null })) });
    }
    // Admin: reports, offices, outbox.
    if (pathname.startsWith('/api/admin/problems') || pathname.startsWith('/api/admin/offices') || pathname.startsWith('/api/admin/outbox') || pathname.startsWith('/api/admin/requests') || pathname.startsWith('/api/admin/data') || pathname === '/api/admin/samples') {
      const user = requireRole(req, res, ['admin']); if (!user) return;
      const audit = (action, subject, after) => state.audit.push({ action, actor: user.id, subject, after, at: new Date().toISOString() });
      if (req.method === 'GET' && pathname === '/api/admin/problems') {
        return json(res, 200, {
          problems: state.problems.map(p => ({ ...Problems.publicProblem(p, state.offices), status: p.status, createdAt: p.createdAt, location: p.location || null, photo: p.photo ? '/problem-photos/' + p.photo : null, officeId: p.officeId, misrouted: Boolean(p.misrouted), suggested: p.status === 'pending' ? (Problems.routeProblem(state.offices, p)?.id || null) : null, pendingPhotos: (p.pendingPhotos || []).map(x => '/problem-photos/' + x.photo) }))
            .sort((a, b) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1) || String(b.createdAt).localeCompare(String(a.createdAt))),
          offices: state.offices.map(o => ({ id: o.id, name: o.name, active: o.active !== false })), rejectReasons: Problems.REJECT_REASONS, categories: Object.fromEntries(Object.entries(Problems.CATEGORIES).map(([k, v]) => [k, v.label]))
        });
      }
      const pm = pathname.match(/^\/api\/admin\/problems\/([a-z0-9-]{6,40})$/);
      if (req.method === 'POST' && pm) {
        const p = state.problems.find(x => x.id === pm[1]); if (!p) return json(res, 404, { error: 'Report not found.' });
        const data = await readBody(req);
        if (data.action === 'blur') {
          if (!p.photo) return json(res, 400, { error: 'This report has no photo.' });
          const boxes = Checks.normaliseBoxes(data.boxes); if (!boxes.length) return json(res, 400, { error: 'Drag a box over each face or number plate first.' });
          const src = Checks.checkPhotoPath(problemPhotoDir, p.photo, { allowPending: true }); if (!src) return json(res, 404, { error: 'Photo not found.' });
          const wasLive = src === path.join(problemPhotoDir, p.photo);
          const out = await Checks.blurRegions(fs.readFileSync(src), boxes); const old = p.photo;
          p.photo = Checks.storePending(problemPhotoDir, out);
          if (old !== p.photo) { if (wasLive) { try { fs.unlinkSync(src); } catch {} Checks.publishPhoto(problemPhotoDir, p.photo); } else Checks.removePending(problemPhotoDir, old); }
          audit('problem_photo_blurred', p.id, { areas: boxes.length }); saveState();
          return json(res, 200, { ok: true, photo: '/problem-photos/' + p.photo });
        }
        if (data.action === 'remove_photo') { if (p.photo) { Checks.removePending(problemPhotoDir, p.photo); try { fs.unlinkSync(path.join(problemPhotoDir, p.photo)); } catch {} } p.photo = null; audit('problem_photo_removed', p.id); saveState(); return json(res, 200, { ok: true }); }
        if (data.action === 'publish') {
          if (p.status !== 'pending') return json(res, 400, { error: 'This report has already been decided.' });
          if (p.photo && data.facesChecked !== true) return json(res, 400, { error: 'Confirm that no face, child, number plate or house number can be recognised in the photo.' });
          const desc = clean(data.description, 600), place = clean(data.place, 160);
          if (desc) p.description = desc; if (place) p.place = place;
          if (Problems.CATEGORIES[data.category]) p.category = data.category;
          if (p.photo && !Checks.publishPhoto(problemPhotoDir, p.photo)) return json(res, 404, { error: 'Photo not found.' });
          const chosen = data.officeId ? state.offices.find(o => o.id === data.officeId && o.active !== false) : Problems.routeProblem(state.offices, p);
          Object.assign(p, { status: 'open', publishedAt: new Date().toISOString(), reviewedBy: user.id, officeId: chosen?.id || null });
          p.events.push(Problems.event('published', 'admin'));
          if (chosen) p.events.push(Problems.event('routed', 'system', { message: `Sent to ${chosen.name}.`, officeId: chosen.id }));
          audit('problem_published', p.id, { officeId: p.officeId }); saveState();
          return json(res, 200, { ok: true, officeId: p.officeId });
        }
        if (data.action === 'reject') {
          if (p.status !== 'pending') return json(res, 400, { error: 'This report has already been decided.' });
          if (!Problems.REJECT_REASONS[data.reason]) return json(res, 400, { error: 'Choose why it is not published.' });
          if (p.photo) Checks.removePending(problemPhotoDir, p.photo);
          Object.assign(p, { status: 'rejected', rejectReason: data.reason, photo: null, location: null, reviewedBy: user.id });
          audit('problem_rejected', p.id, { reason: data.reason }); saveState();
          return json(res, 200, { ok: true });
        }
        if (data.action === 'route') {
          const o = state.offices.find(x => x.id === data.officeId && x.active !== false);
          if (!o) return json(res, 400, { error: 'Choose an office.' });
          if (['pending', 'rejected', 'fixed'].includes(p.status)) return json(res, 400, { error: 'Only open reports can be sent to another office.' });
          Object.assign(p, { officeId: o.id, notifiedAt: null, digestedAt: null, misrouted: false });
          p.events.push(Problems.event('routed', 'admin', { message: `Sent to ${o.name}.`, officeId: o.id }));
          audit('problem_routed', p.id, { officeId: o.id }); saveState();
          return json(res, 200, { ok: true });
        }
        if (data.action === 'approve_photo' || data.action === 'drop_photo') {
          const i = (p.pendingPhotos || []).findIndex(x => '/problem-photos/' + x.photo === data.photo);
          if (i < 0) return json(res, 404, { error: 'Photo not found.' });
          const [item] = p.pendingPhotos.splice(i, 1);
          if (data.action === 'approve_photo') { if (data.facesChecked !== true) return json(res, 400, { error: 'Confirm nothing recognisable remains.' }); Checks.publishPhoto(problemPhotoDir, item.photo); if (p.events[item.eventIndex]) p.events[item.eventIndex].photo = item.photo; }
          else Checks.removePending(problemPhotoDir, item.photo);
          audit('problem_followup_photo_' + (data.action === 'approve_photo' ? 'published' : 'removed'), p.id); saveState();
          return json(res, 200, { ok: true });
        }
        return json(res, 400, { error: 'Unknown action.' });
      }
      if (pathname === '/api/admin/offices') {
        if (req.method === 'GET') return json(res, 200, { offices: state.offices.map(o => ({ ...o, token: undefined, replyLink: `${problemBaseUrl()}/office?t=${o.token}`, stats: Problems.officeStats(o, state.problems) })), categories: Object.fromEntries(Object.entries(Problems.CATEGORIES).map(([k, v]) => [k, { label: v.label, level: v.level }])) });
        if (req.method === 'POST') {
          const data = await readBody(req);
          const r = Problems.normaliseOffice(data, AREAS); if (r.error) return json(res, 400, { error: r.error });
          const existing = data.id && state.offices.find(o => o.id === data.id);
          if (existing) Object.assign(existing, r.office, { verifiedAt: new Date().toISOString(), verifiedBy: user.id });
          else state.offices.push({ id: 'off-' + randomBytes(6).toString('hex'), ...r.office, active: true, token: Problems.newToken(), verifiedAt: new Date().toISOString(), verifiedBy: user.id });
          const routed = routeUnrouted();
          audit(existing ? 'office_updated' : 'office_added', existing?.id || state.offices.at(-1).id); saveState();
          return json(res, 200, { ok: true, routed });
        }
      }
      const om = pathname.match(/^\/api\/admin\/offices\/([a-z0-9-]{4,40})$/);
      if (req.method === 'POST' && om) {
        const o = state.offices.find(x => x.id === om[1]); if (!o) return json(res, 404, { error: 'Office not found.' });
        const data = await readBody(req);
        if (data.action === 'rotate') o.token = Problems.newToken();
        else if (data.action === 'deactivate') { o.active = false; for (const p of state.problems) if (p.officeId === o.id && p.status !== 'fixed') { p.officeId = null; p.notifiedAt = null; p.digestedAt = null; } routeUnrouted(); }
        else if (data.action === 'activate') { o.active = true; routeUnrouted(); }
        else return json(res, 400, { error: 'Unknown action.' });
        audit('office_' + data.action, o.id); saveState();
        return json(res, 200, { ok: true });
      }
      if (req.method === 'GET' && pathname === '/api/admin/outbox') {
        const cfg = Problems.mailConfig();
        return json(res, 200, { mail: { sending: cfg.sending, provider: cfg.provider || '', reason: cfg.reason || '' }, digestHour: Problems.DIGEST_HOUR_EAT, lastRun: state.problemDigest.lastDate, items: [...state.outbox].reverse().slice(0, 100).map(m => ({ ...m, office: state.offices.find(o => o.id === m.officeId)?.name || '' })) });
      }
      if (req.method === 'POST' && pathname === '/api/admin/outbox/prepare') {
        const made = await runDigest(user.id);
        return json(res, 200, { ok: true, made: made.length, sent: made.filter(m => m.status === 'sent').length, message: made.length ? '' : 'Nothing new to send: every published report is already in an email.' });
      }
      const xm = pathname.match(/^\/api\/admin\/outbox\/([0-9a-f]{24})$/);
      if (req.method === 'POST' && xm) {
        const item = state.outbox.find(m => m.id === xm[1]); if (!item) return json(res, 404, { error: 'Email not found.' });
        const data = await readBody(req);
        if (['sent', 'delivered_by_hand'].includes(item.status)) return json(res, 400, { error: 'This email has already gone.' });
        if (data.action === 'delivered_by_hand') { item.status = 'delivered_by_hand'; item.sentAt = new Date().toISOString(); item.deliveredBy = user.id; afterDelivery(item); }
        else if (data.action === 'send') { await deliver(item); if (item.status !== 'sent') { saveState(); return json(res, 400, { error: item.error || item.reason || 'Could not send.' }); } }
        else return json(res, 400, { error: 'Unknown action.' });
        audit('outbox_' + item.status, item.id); saveState();
        return json(res, 200, { ok: true, status: item.status });
      }
      return json(res, 404, { error: 'Not found.' });
    }
    // Residents verify projects.
    if (req.method === 'GET' && pathname === '/api/checks/summary') {
      return json(res, 200, { summaries: Checks.allSummaries(state.projectChecks.filter(vis)), observations: Checks.OBSERVATIONS, notFoundNeeded: Checks.NOT_FOUND_CONFIRMATIONS, photosEnabled: await Checks.checkPhotosSupported() });
    }
    if (req.method === 'GET' && pathname === '/api/checks') {
      const budgetId = clean(url.searchParams.get('budgetId') || '', 80), itemId = clean(url.searchParams.get('itemId') || '', 60);
      const target = Checks.findTarget(state, budgetId, itemId);
      if (!target) return json(res, 404, { error: 'Project not found.' });
      const list = state.projectChecks.filter(c => c.budgetId === budgetId && c.itemId === itemId);
      return json(res, 200, { target: { title: target.title, place: target.place, fund: target.fund }, summary: Checks.summarise(list), checks: list.filter(c => c.review === 'published').sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt))).map(Checks.publicCheck) });
    }
    if (req.method === 'POST' && pathname === '/api/checks') {
      if (limited(req, res, 'project-check', 5)) return;
      if (!await Checks.checkPhotosSupported()) return json(res, 503, { error: 'Photo checks are not switched on for this site yet.' });
      const data = await readLargeBody(req, 4_200_000);
      const r = Checks.normaliseCheck(data, state);
      if (r.error) return json(res, 400, { error: r.error });
      const voter = currentVoter(req);
      const reporter = Checks.reporterKey(state.checksSecret, voter?.voterHash ? 'v:' + voter.voterHash : 'ip:' + (req.socket.remoteAddress || 'unknown'));
      const recent = state.projectChecks.find(c => c.reporter === reporter && c.budgetId === r.check.budgetId && c.itemId === r.check.itemId && c.review !== 'rejected' && Date.now() - Date.parse(c.createdAt) < 30 * 864e5);
      if (recent) return json(res, 409, { error: 'You already sent a check for this project in the last 30 days. Thank you.' });
      const photo = Checks.storePending(checkPhotoDir, await Checks.cleanPhoto(Checks.decodePhoto(data.photo)));
      state.projectChecks.push({ id: randomBytes(12).toString('hex'), ...r.check, photo, reporter, verifiedResident: Boolean(voter?.voterHash), review: 'pending', createdAt: new Date().toISOString() });
      state.audit.push({ action: 'project_check_submitted', actor: 'public', subject: Checks.targetKey(r.check.budgetId, r.check.itemId), at: new Date().toISOString() });
      saveState();
      return json(res, 201, { ok: true, message: 'Thank you. A person will check your photo and blur any faces or number plates before it is published. This usually takes a few days.' });
    }
    if (req.method === 'GET' && pathname.startsWith('/project-photos/')) {
      const file = pathname.slice('/project-photos/'.length);
      const p = Checks.checkPhotoPath(checkPhotoDir, file, { allowPending: currentUser(req)?.role === 'admin' });
      if (!p) return send(res, 404, 'Not found');
      const live = p === path.join(checkPhotoDir, file);
      res.writeHead(200, { 'Content-Type': 'image/webp', 'Cache-Control': live ? 'public, max-age=604800' : 'no-store', 'X-Content-Type-Options': 'nosniff' });
      return fs.createReadStream(p).pipe(res);
    }
    if (req.method === 'GET' && pathname === '/api/admin/checks') {
      const user = requireRole(req, res, ['admin']); if (!user) return;
      const rows = state.projectChecks.map(c => {
        const t = Checks.findTarget(state, c.budgetId, c.itemId);
        const sameReporter = state.projectChecks.filter(x => x.reporter === c.reporter).length;
        return { id: c.id, demo: Boolean(c.demo), observation: c.observation, label: Checks.OBSERVATIONS[c.observation], note: c.note, takenAt: c.takenAt, createdAt: c.createdAt, location: c.location, photo: '/project-photos/' + c.photo, verifiedResident: c.verifiedResident, review: c.review, rejectReason: c.rejectReason ? Checks.REJECT_REASONS[c.rejectReason] : '', blurred: c.blurred || 0, reporterChecks: sameReporter, target: t ? { title: t.title, place: t.place, fund: t.fund, budgetId: c.budgetId, itemId: c.itemId } : null };
      }).sort((a, b) => (a.review === 'pending' ? 0 : 1) - (b.review === 'pending' ? 0 : 1) || String(b.createdAt).localeCompare(String(a.createdAt)));
      return json(res, 200, { checks: rows, rejectReasons: Checks.REJECT_REASONS });
    }
    const checkMatch = pathname.match(/^\/api\/admin\/checks\/([0-9a-f]{24})$/);
    if (req.method === 'POST' && checkMatch) {
      const user = requireRole(req, res, ['admin']); if (!user) return;
      const c = state.projectChecks.find(x => x.id === checkMatch[1]);
      if (!c) return json(res, 404, { error: 'Check not found.' });
      const data = await readBody(req);
      if (data.action === 'blur') {
        if (c.review !== 'pending') return json(res, 400, { error: 'Only checks waiting for review can be edited.' });
        const boxes = Checks.normaliseBoxes(data.boxes);
        if (!boxes.length) return json(res, 400, { error: 'Drag a box over each face or number plate first.' });
        const p = Checks.checkPhotoPath(checkPhotoDir, c.photo, { allowPending: true });
        if (!p) return json(res, 404, { error: 'Photo not found.' });
        const out = await Checks.blurRegions(fs.readFileSync(p), boxes);
        const old = c.photo; c.photo = Checks.storePending(checkPhotoDir, out); if (old !== c.photo) Checks.removePending(checkPhotoDir, old);
        c.blurred = (c.blurred || 0) + boxes.length;
        state.audit.push({ action: 'project_check_blurred', actor: user.id, subject: c.id, after: { areas: boxes.length }, at: new Date().toISOString() }); saveState();
        return json(res, 200, { ok: true, photo: '/project-photos/' + c.photo, blurred: c.blurred });
      }
      if (data.action === 'publish') {
        if (c.review !== 'pending') return json(res, 400, { error: 'This check has already been decided.' });
        if (data.facesChecked !== true) return json(res, 400, { error: 'Confirm that no faces, children, number plates or house numbers can be recognised.' });
        if (!Checks.publishPhoto(checkPhotoDir, c.photo)) return json(res, 404, { error: 'Photo not found.' });
        Object.assign(c, { review: 'published', facesChecked: true, publishedAt: new Date().toISOString(), reviewedBy: user.id });
        // The reviewer has seen the location; it is not needed after publication.
        c.location = null;
      } else if (data.action === 'reject') {
        if (c.review !== 'pending') return json(res, 400, { error: 'This check has already been decided.' });
        if (!Checks.REJECT_REASONS[data.reason]) return json(res, 400, { error: 'Choose why it is rejected.' });
        Checks.removePending(checkPhotoDir, c.photo);
        Object.assign(c, { review: 'rejected', rejectReason: data.reason, reviewedBy: user.id, reviewedAt: new Date().toISOString(), location: null });
      } else if (data.action === 'withdraw') {
        if (c.review !== 'published') return json(res, 400, { error: 'Only published checks can be withdrawn.' });
        Object.assign(c, { review: 'rejected', rejectReason: Checks.REJECT_REASONS[data.reason] ? data.reason : 'unsafe', reviewedBy: user.id, reviewedAt: new Date().toISOString() });
        try { fs.renameSync(path.join(checkPhotoDir, c.photo), path.join(checkPhotoDir, 'pending', c.photo)); } catch { /* already moved */ }
      } else return json(res, 400, { error: 'Unknown action.' });
      state.audit.push({ action: `project_check_${c.review === 'published' ? 'published' : data.action === 'withdraw' ? 'withdrawn' : 'rejected'}`, actor: user.id, subject: c.id, at: new Date().toISOString() }); saveState();
      return json(res, 200, { ok: true, review: c.review });
    }
    if (req.method === 'GET' && pathname === '/api/budgets') {
      return json(res, 200, { demoMode: process.env.MVP_DEMO_MODE === 'true', budgets: state.budgets.filter(vis).sort((a, b) => (b.real ? 1 : 0) - (a.real ? 1 : 0)).map(b => summariseBudget(b, state.budgetQuestions)) });
    }
    const budgetMatch = pathname.match(/^\/api\/budgets\/([a-z0-9-]{3,80})(\/ask)?$/);
    if (budgetMatch) {
      const budget = state.budgets.find(b => b.id === budgetMatch[1]) || state.nationalProjects.find(p => p.id === budgetMatch[1]);
      if (!budget || !vis(budget)) return json(res, 404, { error: 'Budget not found.' });
      if (req.method === 'GET' && !budgetMatch[2]) return json(res, 200, budgetDetail(budget, state.budgetQuestions));
      if (req.method === 'POST' && budgetMatch[2]) {
        if (limited(req, res, 'budget-ask', 6)) return;
        const data = await readBody(req);
        const itemId = clean(data.itemId, 60) || 'general';
        if (!['general', 'untraced', 'unspent'].includes(itemId) && !(budget.items || []).some(i => i.id === itemId)) return json(res, 400, { error: 'Choose what you are asking about.' });
        const question = clean(data.question, 500);
        if (question.length < 10) return json(res, 400, { error: 'Write your question in at least a few words.' });
        state.budgetQuestions.push({ id: randomBytes(12).toString('hex'), budgetId: budget.id, itemId, question, status: 'pending_review', createdAt: new Date().toISOString() });
        state.audit.push({ action: 'budget_question_submitted', actor: 'public', subject: budget.id, at: new Date().toISOString() }); saveState();
        const count = state.budgetQuestions.filter(q => q.budgetId === budget.id && q.itemId === itemId).length;
        return json(res, 201, { ok: true, count, message: `Your question is in. ${count} resident${count === 1 ? ' has' : 's have'} asked about this. The office is invited to reply, and replies are published here after review.` });
      }
    }
    if (req.method === 'GET' && (pathname === '/api/insights' || pathname === '/api/insights.csv')) {
      const fy = clean(new URL(req.url, 'http://localhost').searchParams.get('fy') || '', 9) || financialCycle().fy;
      const minInsight = Number(process.env.INSIGHTS_MIN_VOTES || 5);
      const data = buildInsights({ ratings:state.ratings, reports:state.reports, fy, minVotesFor:office => Math.max(thresholdForOffice(office) || 1, minInsight), letterFor:letterForScore });
      if (pathname.endsWith('.csv')) { res.writeHead(200, { 'Content-Type':'text/csv; charset=utf-8', 'Content-Disposition':`attachment; filename="cheki-kiongozi-insights-${fy.replace('/', '-')}.csv"`, 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff' }); return res.end(insightsCsv(data)); }
      return json(res, 200, { demoMode:process.env.MVP_DEMO_MODE === 'true', minVotes:minInsight, ...data });
    }
    if (req.method === 'GET' && pathname === '/api/guide/status') return json(res, 200, { ai: aiEnabled() });
    if (req.method === 'POST' && pathname === '/api/guide') {
      if (limited(req, res, 'guide', 20)) return;
      const data = await readBody(req);
      const question = clean(data.question, 400);
      if (question.length < 3) return json(res, 400, { error: 'Ask a question about a leader or a public service.' });
      return json(res, 200, await askGuide(question, liveSnapshot(), KENYA_COUNTIES));
    }
    if (req.method === 'POST' && pathname === '/api/public/submissions') {
      if (limited(req, res, 'public-submission', 4)) return;
      const data = await readBody(req), type = clean(data.type, 30);
      if (!['leader_reply', 'correction'].includes(type)) return json(res, 400, { error:'Choose a reply or correction.' });
      const office=clean(data.office,30),leader=clean(data.leader,120),county=clean(data.county,80),area=clean(data.area,120);
      const title=clean(data.title,180),detail=clean(data.detail,1200),sourceLabel=clean(data.sourceLabel,180),sourceUrl=clean(data.sourceUrl,500),sourceLocator=clean(data.sourceLocator,100);
      if(!offices.includes(office)||!leader||!county||!title||!detail||!sourceLabel||!sourceUrl)return json(res,400,{error:'Add the leader, area, statement and its public source.'});
      let source;try{source=new URL(sourceUrl);}catch{return json(res,400,{error:'Enter a valid public source link.'});}
      if(source.protocol!=='https:')return json(res,400,{error:'The supporting source must use HTTPS.'});
      const relatedReportId=clean(data.relatedReportId,32);
      if(type==='correction'&&(!relatedReportId||!state.reports.some(r=>r.id===relatedReportId&&r.status==='published')))return json(res,400,{error:'Select the published record that needs correction.'});
      const now=new Date().toISOString(),record={id:randomBytes(12).toString('hex'),type,office,leader,county,area,financialYear:'',fundType:'',fundName:'',contractor:'',latitude:null,longitude:null,title,detail,amountType:'',amountValue:null,currency:'KES',auditCategory:'',managementResponse:'',queryStatus:'',projectStatus:'',groundStatus:'',promiseStatus:'',reportPage:'',sourceLocator,sourceLabel,sourceUrl,evidenceClass:'reported',sourceReviewed:false,termsCleared:false,status:'draft',createdBy:'public-submission',createdAt:now,publishedAt:null,relatedReportId};
      state.reports.push(record);state.audit.push({action:`public_${type}_submitted`,actor:'public',subject:record.id,at:now});saveState();
      return json(res,201,{ok:true,message:'Thank you. Your submission is private while an admin checks the evidence before publishing a reply or correction.'});
    }
    if (req.method === 'GET' && pathname === '/api/admin/overview') {
      const user = requireRole(req, res, ['admin']); if (!user) return;
      return json(res, 200, { demoMode:process.env.MVP_DEMO_MODE==='true',ratings: state.ratings.map(({ userId, voterHash, phoneHash, ...r }) => r), reports: state.reports, resultsAccountCount: state.users.filter(u => u.role === 'results').length, settings:{thresholds:Object.fromEntries(offices.map(office=>[office,thresholdForOffice(office)])),bands:state.settings.bands} });
    }
    if (pathname.startsWith('/api/admin/account')) {
      const me = requireRole(req, res, ['admin']); if (!me) return;
      const demoAdmin = me.email === 'admin@demo.local';
      if (req.method === 'GET' && pathname === '/api/admin/accounts') {
        return json(res, 200, { me: me.id, mustChangePassword: Boolean(me.mustChangePassword), demo: process.env.MVP_DEMO_MODE === 'true', accounts: state.users.filter(u => u.role === 'admin').map(u => ({ id: u.id, email: u.email, createdAt: u.createdAt, createdBy: state.users.find(x => x.id === u.createdBy)?.email || u.createdBy || '', lastLoginAt: u.lastLoginAt || null, totpEnabled: Boolean(u.totpEnabled), disabled: Boolean(u.disabled) })) });
      }
      if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
      if (limited(req, res, 'account-change', 10)) return;
      const data = await readBody(req);
      const confirmed = typeof data.currentPassword === 'string' && await passwordMatches(me, data.currentPassword);
      if (pathname === '/api/admin/accounts') {
        if (!confirmed) return json(res, 403, { error: 'Enter your own current password to add an admin.' });
        const email = clean(data.email, 254).toLowerCase();
        if (!validEmail(email)) return json(res, 400, { error: 'Enter a valid email address.' });
        if (state.users.some(u => u.email === email)) return json(res, 409, { error: 'This email already has an account.' });
        const problems = passwordProblems(data.password, email);
        if (problems.length) return json(res, 400, { error: `Choose a stronger password: ${problems.join('; ')}.` });
        const user = await makeUser(email, data.password, 'admin', { createdBy: me.id, mustChangePassword: true });
        state.users.push(user); state.audit.push({ action: 'admin_created', actor: me.id, subject: user.id, at: new Date().toISOString() }); saveState();
        return json(res, 201, { ok: true, message: `Admin ${email} created. Share the password privately; they should change it and turn on two-step sign-in after their first sign-in.` });
      }
      if (pathname === '/api/admin/account/password') {
        if (!confirmed) return json(res, 403, { error: 'Your current password is not right.' });
        const problems = passwordProblems(data.newPassword, me.email);
        if (problems.length) return json(res, 400, { error: `Choose a stronger password: ${problems.join('; ')}.` });
        if (data.newPassword !== data.confirmPassword) return json(res, 400, { error: 'The two new passwords do not match.' });
        const fresh = await makeUser(me.email, data.newPassword, me.role);
        Object.assign(me, { salt: fresh.salt, passwordHash: fresh.passwordHash, mustChangePassword: false, passwordChangedAt: new Date().toISOString() });
        // Sign out every other session for this account.
        for (const [token, sess] of sessions) if (sess.userId === me.id && token !== cookies(req).ck_session) sessions.delete(token);
        state.audit.push({ action: 'password_changed', actor: me.id, at: new Date().toISOString() }); saveState();
        return json(res, 200, { ok: true, message: 'Password changed. Other signed-in sessions were signed out.' });
      }
      if (pathname === '/api/admin/account/2fa/start') {
        if (!confirmed) return json(res, 403, { error: 'Enter your current password to set up two-step sign-in.' });
        me.totpPending = newTotpSecret(); saveState();
        return json(res, 200, { secret: me.totpPending, uri: otpauthUri(me.totpPending, me.email) });
      }
      if (pathname === '/api/admin/account/2fa/confirm') {
        if (!me.totpPending || !verifyTotp(me.totpPending, data.code)) return json(res, 400, { error: 'That code does not match. Check the key was entered correctly and try the current code.' });
        Object.assign(me, { totpSecret: me.totpPending, totpEnabled: true, totpPending: null });
        state.audit.push({ action: 'two_step_enabled', actor: me.id, at: new Date().toISOString() }); saveState();
        return json(res, 200, { ok: true, message: 'Two-step sign-in is on. You will need a code from the app each time you sign in.' });
      }
      if (pathname === '/api/admin/account/2fa/disable') {
        if (!confirmed || !verifyTotp(me.totpSecret, data.code)) return json(res, 403, { error: 'Enter your current password and a current code to turn two-step sign-in off.' });
        Object.assign(me, { totpSecret: null, totpEnabled: false });
        state.audit.push({ action: 'two_step_disabled', actor: me.id, at: new Date().toISOString() }); saveState();
        return json(res, 200, { ok: true, message: 'Two-step sign-in is off.' });
      }
      void demoAdmin;
      return json(res, 404, { error: 'Not found.' });
    }
    if (req.method === 'POST' && pathname === '/api/admin/budgets') {
      const user = requireRole(req, res, ['admin']); if (!user) return;
      const data = await readBody(req);
      const num = v => { const n = Number(String(v ?? '').replace(/[,\s]/g, '')); return Number.isFinite(n) && n >= 0 ? Math.round(n) : NaN; };
      const level = data.level === 'ng-cdf' ? 'ng-cdf' : 'county';
      const office = offices.includes(clean(data.office, 40)) ? clean(data.office, 40) : (level === 'ng-cdf' ? 'MP' : 'Governor');
      const county = KENYA_COUNTIES.find(c => sameArea(c, clean(data.county, 80)));
      const area = titleCase(clean(data.area, 100)) || (county ? `${county} County` : '');
      const fy = clean(data.fy, 9), name = clean(data.name, 160), leader = clean(data.leader, 120);
      const allocated = num(data.allocated), released = num(data.released), spent = num(data.spent);
      const source = { label: clean(data.sourceLabel, 160), url: clean(data.sourceUrl, 500), locator: clean(data.sourceLocator, 160) };
      const problems = [];
      if (!county) problems.push('Choose a county from the list of 47.');
      if (!/^\d{4}\/\d{2}$/.test(fy)) problems.push('Financial year must look like 2025/26.');
      if (name.length < 4) problems.push('Give the budget a name.');
      if (![allocated, released, spent].every(Number.isFinite)) problems.push('Allocated, released and spent must be amounts in shillings.');
      else { if (released > allocated) problems.push('Released cannot be more than allocated.'); if (spent > released) problems.push('Spent cannot be more than released.'); }
      if (!/^https:\/\//.test(source.url) || !source.label) problems.push('Add the official source with an https link.');
      const STATUSES = ['completed', 'ongoing', 'stalled', 'not_started', 'paid_not_delivered', 'delivered'];
      const items = (Array.isArray(data.items) ? data.items : []).slice(0, 300).map((it, k) => ({
        id: clean(it.id, 60) || `item-${k + 1}-${randomBytes(3).toString('hex')}`, title: clean(it.title, 200), category: clean(it.category, 30).toLowerCase() || 'other',
        kind: it.kind === 'purchase' ? 'purchase' : 'project', amount: num(it.amount), paid: num(it.paid), status: STATUSES.includes(it.status) ? it.status : 'ongoing', note: clean(it.note, 300)
      })).filter(it => it.title);
      items.forEach((it, k) => { if (!Number.isFinite(it.amount) || !Number.isFinite(it.paid)) problems.push(`Item ${k + 1}: amount and paid must be numbers.`); else if (it.paid > it.amount) problems.push(`Item ${k + 1} (${it.title}): paid is more than its budget.`); });
      if (Number.isFinite(spent) && items.reduce((a, it) => a + (it.paid || 0), 0) > spent) problems.push('Items paid add up to more than the total spent.');
      if (problems.length) return json(res, 400, { error: problems.join(' ') });
      const id = clean(data.id, 80) || `${level}-${county}-${area}-${fy}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const record = { id, fy, level, office, leader, county, area, name, fundName: level === 'ng-cdf' ? 'NG-CDF' : 'County development budget', allocated, released, spent, source, items, updatedAt: new Date().toISOString(), updatedBy: user.id };
      const existing = state.budgets.findIndex(b => b.id === id);
      if (existing >= 0) state.budgets[existing] = { ...state.budgets[existing], ...record, demo: false }; else state.budgets.push({ ...record, createdAt: record.updatedAt });
      state.audit.push({ action: existing >= 0 ? 'budget_updated' : 'budget_created', actor: user.id, subject: id, at: record.updatedAt }); saveState();
      return json(res, existing >= 0 ? 200 : 201, { ok: true, id, message: existing >= 0 ? 'Budget updated and published.' : 'Budget published on the Money page.' });
    }
    if (req.method === 'GET' && pathname === '/api/admin/budgets') {
      const user = requireRole(req, res, ['admin']); if (!user) return;
      return json(res, 200, { budgets: state.budgets });
    }
    if (req.method === 'GET' && pathname === '/api/admin/budget-questions') {
      const user = requireRole(req, res, ['admin']); if (!user) return;
      const rows = state.budgetQuestions.map(q => {
        const b = state.budgets.find(x => x.id === q.budgetId) || (() => { const p = state.nationalProjects.find(x => x.id === q.budgetId); return p && { name: p.project, office: p.accountable, leader: p.ministry, items: [], allocated: p.allocated, spent: p.spent }; })();
        const item = (b?.items || []).find(i => i.id === q.itemId);
        const about = q.itemId === 'untraced' ? 'Spending not yet traced' : q.itemId === 'unspent' ? 'Money not spent' : q.itemId === 'general' ? 'General' : item?.title || q.itemId;
        const amount = q.itemId === 'untraced' ? Math.max(0, (b?.spent || 0) - (b?.items || []).reduce((a, i) => a + (Number(i.paid) || 0), 0)) : q.itemId === 'unspent' ? Math.max(0, (b?.allocated || 0) - (b?.spent || 0)) : item?.paid ?? null;
        return { ...q, budgetName: b?.name || q.budgetId, office: b?.office, leader: b?.leader, about, amount };
      }).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      return json(res, 200, { questions: rows });
    }
    const questionMatch = pathname.match(/^\/api\/admin\/budget-questions\/([0-9a-f]{24})$/);
    if (req.method === 'POST' && questionMatch) {
      const user = requireRole(req, res, ['admin']); if (!user) return;
      const q = state.budgetQuestions.find(x => x.id === questionMatch[1]);
      if (!q) return json(res, 404, { error: 'Question not found.' });
      const data = await readBody(req);
      if (data.action === 'hide') { q.status = 'hidden'; }
      else {
        const answer = clean(data.answer, 1500), answeredBy = clean(data.answeredBy, 120);
        if (answer.length < 10 || !answeredBy) return json(res, 400, { error: 'Add the reply and who it is from (for example, the county Treasury office).' });
        Object.assign(q, { status: 'answered', answer, answeredBy, answeredAt: new Date().toISOString() });
      }
      q.reviewedBy = user.id;
      state.audit.push({ action: `budget_question_${q.status}`, actor: user.id, subject: q.id, at: new Date().toISOString() }); saveState();
      return json(res, 200, { ok: true, status: q.status });
    }
    if (req.method === 'POST' && pathname === '/api/admin/settings') {
      const actor=requireRole(req,res,['admin']);if(!actor)return;
      const data=await readBody(req),minimum=Number(data.minimumVotes),bands={A:Number(data.gradeA),B:Number(data.gradeB),C:Number(data.gradeC),D:Number(data.gradeD)};
      if(!Number.isInteger(minimum)||minimum<1||minimum>100000)return json(res,400,{error:'The publication minimum must be a whole number from 1 to 100,000.'});
      if(!Object.values(bands).every(Number.isFinite)||bands.A>10||bands.D<1||!(bands.A>bands.B&&bands.B>bands.C&&bands.C>bands.D))return json(res,400,{error:'Set grade bands in descending order from 10 to 1.'});
      const before=structuredClone(state.settings);state.settings={thresholds:Object.fromEntries(offices.map(office=>[office,minimum])),bands};
      const at=new Date().toISOString();state.audit.push({action:'publication_method_updated',actor:actor.id,before,after:state.settings,at});saveState();
      return json(res,200,{ok:true,message:'Publication threshold and People’s Grade bands saved and applied to results.'});
    }
    if (req.method === 'POST' && pathname === '/api/admin/results-accounts') {
      const actor = requireRole(req, res, ['admin']); if (!actor) return;
      const data = await readBody(req); const email = clean(data.email, 254).toLowerCase();
      if (!validEmail(email) || typeof data.password !== 'string' || data.password.length < 12 || data.password.length > 200) return json(res, 400, { error: 'Enter a valid email and a password of at least 12 characters.' });
      if (state.users.some(u => u.email === email)) return json(res, 409, { error: 'An account already uses this email.' });
      const newAccount = await makeUser(email, data.password, 'results'); state.users.push(newAccount); state.audit.push({ action: 'results_account_created', actor: actor.id, subject: newAccount.id, at: new Date().toISOString() }); saveState();
      return json(res, 201, { message: 'Results account created. Share the login details directly with that person.' });
    }
    const reviewMatch = pathname.match(/^\/api\/admin\/ratings\/([a-f0-9]+)$/);
    if (req.method === 'PATCH' && reviewMatch) {
      const actor = requireRole(req, res, ['admin']); if (!actor) return;
      const data = await readBody(req); const rating = state.ratings.find(r => r.id === reviewMatch[1]);
      if (!rating) return json(res, 404, { error: 'Submission not found.' });
      if (data.commentStatus !== undefined) {
        if (!['private_pending_review', 'approved_for_comment', 'rejected'].includes(data.commentStatus)) return json(res, 400, { error: 'Choose a valid comment status.' });
        rating.commentStatus = data.commentStatus;
      }
      if (data.ratingStatus !== undefined) {
        if (!['counted', 'excluded'].includes(data.ratingStatus)) return json(res, 400, { error: 'Choose whether to count or exclude this rating.' });
        if (data.ratingStatus === 'counted' && (rating.identityStatus !== 'verified' || !rating.voterHash)) return json(res, 409, { error: 'An unverified rating cannot be counted.' });
        rating.counted = data.ratingStatus === 'counted'; rating.voteStatus = data.ratingStatus;
      }
      if (data.commentStatus === undefined && data.ratingStatus === undefined) return json(res, 400, { error: 'Choose a review change.' });
      rating.reviewedBy = actor.id; rating.reviewedAt = new Date().toISOString();
      state.audit.push({ action: data.ratingStatus ? `rating_${data.ratingStatus}` : `comment_${data.commentStatus}`, actor: actor.id, subject: rating.id, at: rating.reviewedAt }); saveState();
      return json(res, 200, { ok: true, message: data.ratingStatus === 'counted' ? 'Rating included in the shared aggregate. Results update when the published threshold is met.' : data.ratingStatus === 'excluded' ? 'Rating excluded from results. The resident can see the updated status in their account.' : 'Comment review saved. Approval does not publish the comment or change the vote count by itself.' });
    }
    if (req.method === 'POST' && pathname === '/api/admin/reports') {
      const actor = requireRole(req, res, ['admin']); if (!actor) return;
      const data = await readBody(req);
      const type = clean(data.type, 30), office = clean(data.office, 30), leader = clean(data.leader, 120);
      const title = clean(data.title, 180), detail = clean(data.detail, 1200), sourceLabel = clean(data.sourceLabel, 180);
      const sourceUrl = clean(data.sourceUrl, 500), evidenceClass = clean(data.evidenceClass, 30), status = clean(data.status, 20);
      const county = clean(data.county, 80), area = clean(data.area, 120), financialYear = clean(data.financialYear, 7);
      const fundType=clean(data.fundType,40),fundName=clean(data.fundName,120),contractor=clean(data.contractor,180);
      const sourceLocator=clean(data.sourceLocator,100),managementResponse=clean(data.managementResponse,800),queryStatus=clean(data.queryStatus,20);
      if (!['money', 'audit_finding', 'project', 'promise', 'leader_reply', 'correction', 'leader_profile'].includes(type)) return json(res, 400, { error: 'Choose a valid report type.' });
      if (!offices.includes(office) || !leader || !title || !detail || !county) return json(res, 400, { error: 'Choose an office and provide the county, leader, title and details.' });
      if (financialYear && !/^\d{4}\/\d{2}$/.test(financialYear)) return json(res, 400, { error: 'Financial year must use the format YYYY/YY.' });
      if (!['reported', 'official_source'].includes(evidenceClass)) return json(res, 400, { error: 'Evidence must be labelled reported or official source. Professional verification is not connected.' });
      if(type==='leader_profile'&&evidenceClass!=='official_source')return json(res,400,{error:'Leader directory entries require an official source.'});
      if (!['draft', 'published'].includes(status)) return json(res, 400, { error: 'Choose draft or published.' });
      const amountTypes = ['allocation', 'approved_project_budget', 'received', 'completed_spend', 'ongoing_spend', 'carry_forward', 'audit_query', 'contract_value'];
      const amountType = clean(data.amountType, 30);
      const amountValue = data.amountValue === '' || data.amountValue === undefined ? null : Number(data.amountValue);
      if (amountValue !== null && (!Number.isFinite(amountValue) || amountValue < 0 || amountValue > 1e15 || !amountTypes.includes(amountType))) return json(res, 400, { error: 'Enter a valid KSh amount and amount type.' });
      const auditCategories = ['unsupported_spending', 'stalled_or_abandoned', 'completed_but_unused', 'other_official_finding'];
      const auditCategory = clean(data.auditCategory, 40);
      if (auditCategory && !auditCategories.includes(auditCategory)) return json(res, 400, { error: 'Choose an Auditor-General category.' });
      if (type === 'audit_finding' && !auditCategory) return json(res, 400, { error: 'Select the Auditor-General’s published category for an audit finding.' });
      if (queryStatus && !['open','resolved'].includes(queryStatus)) return json(res, 400, { error: 'Audit query status must be open or resolved.' });
      const fundTypes=['county_budget','constituency_fund','ng_cdf','ward_allocation','other_fund'];
      if(fundType&&!fundTypes.includes(fundType))return json(res,400,{error:'Choose a supported fund type.'});
      if(type==='money'&&(!fundType||!fundName))return json(res,400,{error:'Money records must identify the generic fund type and fund name.'});
      const projectStatuses = ['not_reported', 'ongoing', 'complete_on_paper', 'stalled', 'abandoned', 'completed_but_unused'];
      const projectStatus = clean(data.projectStatus, 40), groundStatus = clean(data.groundStatus, 40);
      if (projectStatus && !projectStatuses.includes(projectStatus)) return json(res, 400, { error: 'Choose a valid project status.' });
      if (groundStatus && !projectStatuses.includes(groundStatus)) return json(res, 400, { error: 'Choose a valid ground status.' });
      const promiseStatuses = ['delivered', 'in_progress', 'not_started', 'broken', 'not_assessed'];
      const promiseStatus = clean(data.promiseStatus, 30);
      if (promiseStatus && !promiseStatuses.includes(promiseStatus)) return json(res, 400, { error: 'Choose a valid promise status.' });
      const reportPage = clean(data.reportPage, 12);
      if (reportPage && !/^\d{1,6}$/.test(reportPage)) return json(res, 400, { error: 'Report page must be a page number.' });
      const latitude=data.latitude===''||data.latitude===undefined?null:Number(data.latitude),longitude=data.longitude===''||data.longitude===undefined?null:Number(data.longitude);
      if((latitude===null)!==(longitude===null)||latitude!==null&&(!Number.isFinite(latitude)||latitude < -5.5||latitude>5.5||!Number.isFinite(longitude)||longitude<33.5||longitude>42.5))return json(res,400,{error:'Enter a valid Kenya map point with both latitude and longitude.'});
      if (status === 'published') {
        let source;
        try { source = new URL(sourceUrl); } catch { return json(res, 400, { error: 'A valid source link is required before publication.' }); }
        if (source.protocol !== 'https:' || !sourceLabel || data.sourceReviewed!==true || data.termsCleared!==true) return json(res, 400, { error: 'Publishing requires an HTTPS source, source name, human review and cleared usage terms.' });
        if(amountValue!==null&&!sourceLocator)return json(res,400,{error:'Every published number needs its source page, table or section.'});
        if(type==='audit_finding'&&(!reportPage||!queryStatus))return json(res,400,{error:'Every published audit finding needs its report page and open/resolved status.'});
      }
      const report = { id: randomBytes(12).toString('hex'), type, office, leader, county, area, financialYear, fundType, fundName, contractor, latitude, longitude, title, detail, amountType: amountType || '', amountValue, currency: 'KES', auditCategory, managementResponse, queryStatus, projectStatus, groundStatus, promiseStatus, reportPage, sourceLocator, evidenceClass, sourceLabel, sourceUrl, sourceReviewed:data.sourceReviewed===true, termsCleared:data.termsCleared===true, relatedReportId:clean(data.relatedReportId,32), status, createdBy: actor.id, createdAt: new Date().toISOString(), publishedAt: status === 'published' ? new Date().toISOString() : null };
      state.reports.push(report); state.audit.push({ action: `report_${status}`, actor: actor.id, subject: report.id, at: report.createdAt }); saveState();
      return json(res, 201, { ok: true, message: status === 'published' ? 'Published to the shared results portal.' : 'Draft saved. It is visible only to admins.' });
    }
    const reportMatch = pathname.match(/^\/api\/admin\/reports\/([a-f0-9]+)$/);
    if (req.method === 'PATCH' && reportMatch) {
      const actor = requireRole(req, res, ['admin']); if (!actor) return;
      const data = await readBody(req); const report = state.reports.find(r => r.id === reportMatch[1]);
      if (!report) return json(res, 404, { error: 'Report record not found.' });
      if(data.action==='edit_summary'){
        const title=clean(data.title,180),detail=clean(data.detail,1200);if(!title||!detail)return json(res,400,{error:'A title and source summary are required.'});
        const before={title:report.title,detail:report.detail,status:report.status};report.title=title;report.detail=detail;
        if(report.status==='published'){report.status='draft';report.publishedAt=null;}
        const at=new Date().toISOString();state.audit.push({action:'report_corrected',actor:actor.id,subject:report.id,before,after:{title,detail},at});saveState();
        return json(res,200,{ok:true,message:before.status==='published'?'Correction saved as a draft. Review its source and republish the corrected entry.':'Draft correction saved.'});
      }
      if (!['draft', 'published'].includes(data.status)) return json(res, 400, { error: 'Choose draft or published.' });
      const sourceReviewed = data.sourceReviewed === true || report.sourceReviewed === true;
      const termsCleared = data.termsCleared === true || report.termsCleared === true;
      if (data.status === 'published') {
        let source;
        try { source = new URL(report.sourceUrl); } catch { return json(res, 400, { error: 'A source link is required before publication.' }); }
        if (source.protocol !== 'https:' || !report.sourceLabel || !sourceReviewed || !termsCleared) return json(res, 400, { error: 'Publishing requires the reviewer to confirm the source details and clear its usage terms.' });
        if(report.amountValue!==null&&!report.sourceLocator)return json(res,400,{error:'Every published number needs a source page, table or section.'});
        if(report.type==='audit_finding'&&(!report.reportPage||!report.queryStatus))return json(res,400,{error:'Audit findings need a report page and open/resolved status.'});
      }
      report.sourceReviewed = sourceReviewed; report.termsCleared = termsCleared;
      report.status = data.status; report.publishedAt = data.status === 'published' ? new Date().toISOString() : null;
      state.audit.push({ action: `report_${data.status}`, actor: actor.id, subject: report.id, at: new Date().toISOString() }); saveState();
      return json(res, 200, { ok: true, message: data.status === 'published' ? 'Published to shared results.' : 'Removed from shared results and saved as a draft.' });
    }
    if (req.method === 'GET' && pathname === '/api/admin/export.csv') {
      const user = requireRole(req, res, ['admin']); if (!user) return;
      const fields = ['type','county','financialYear','office','leader','area','fundType','fundName','title','detail','contractor','latitude','longitude','amountType','amountValue','currency','auditCategory','managementResponse','queryStatus','projectStatus','groundStatus','promiseStatus','reportPage','sourceLocator','evidenceClass','sourceLabel','sourceUrl','publishedAt'];
      const cell = value => { let text = String(value ?? ''); if (/^[=+@\-\t\r]/.test(text)) text = `'${text}`; return `"${text.replace(/"/g, '""')}"`; };
      const records = state.reports.filter(r => r.status === 'published' && r.sourceUrl);
      const csv = [fields.join(','), ...records.map(r => fields.map(key => cell(r[key])).join(','))].join('\r\n');
      res.writeHead(200, { 'Content-Type':'text/csv; charset=utf-8', 'Content-Disposition':'attachment; filename="cheki-kiongozi-public-records.csv"', 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff', 'X-Frame-Options':'DENY' });
      res.end(csv); return;
    }
    if (req.method === 'GET' && pathname === '/api/admin/backup.json') {
      const user = requireRole(req, res, ['admin']); if (!user) return;
      res.writeHead(200, {'Content-Type':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="cheki-kiongozi-private-backup.json"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'});
      res.end(JSON.stringify({schemaVersion:1,createdAt:new Date().toISOString(),state})); return;
    }
    if (req.method === 'GET' && pathname === '/health') return json(res, 200, { ok: true });
    return send(res, 404, 'Not found');
  } catch (error) {
    console.error('Request error:', error.message);
    if (!res.headersSent) json(res, 400, { error: error.message || 'Request could not be completed.' });
    else res.end();
  }
});

const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 4173);
if (process.env.MVP_DEMO_MODE === 'true' && !['127.0.0.1','localhost','::1'].includes(host)) throw new Error('MVP_DEMO_MODE is only allowed on localhost.');
if (process.env.MVP_DEMO_MODE === 'true' && process.env.NODE_ENV === 'production') throw new Error('MVP_DEMO_MODE cannot run with NODE_ENV=production.');
server.listen(port, host, () => {
  console.log(`Cheki Kiongozi running at http://${host}:${port}`);
  if (!state.users.some(u => u.role === 'admin')) console.log(`Create the first administrator at http://${host}:${port}/setup?token=${setupToken}`);
});
