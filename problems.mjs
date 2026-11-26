// Cheki Kiongozi · report a problem to the right office (after mySociety's FixMyStreet).
// A resident reports a problem (a pothole, a broken streetlight, no water). After a quick review it
// is public and goes to the office responsible in one daily email, with a private reply link.
// The office replies on the site; residents confirm the fix. "Days to fix" counts only from the day
// the office was actually told, and only fixes residents have not disputed.
import { randomBytes, createHash } from 'node:crypto';

export const CATEGORIES = {
  roads: { label: 'Road, pothole or drainage', level: 'county', leader: 'Governor' },
  lights: { label: 'Streetlight', level: 'county', leader: 'Governor' },
  water: { label: 'Water supply or sewage', level: 'county', leader: 'Governor' },
  waste: { label: 'Garbage or dumping', level: 'county', leader: 'Governor' },
  health: { label: 'Dispensary or health centre', level: 'county', leader: 'Governor' },
  market: { label: 'Market', level: 'county', leader: 'Governor' },
  ecde: { label: 'ECDE (nursery) centre', level: 'county', leader: 'Governor' },
  school: { label: 'Primary or secondary school building', level: 'constituency', leader: 'MP' },
  other: { label: 'Something else', level: 'county', leader: 'Governor' }
};
export const STATUS = {
  pending: 'Waiting for review',
  open: 'Reported',
  acknowledged: 'Office has seen it',
  in_progress: 'Office says work has started',
  fixed_claimed: 'Office says fixed: residents, please confirm',
  fixed: 'Fixed',
  rejected: 'Not published'
};
export const OFFICE_ACTIONS = { acknowledged: 'We have seen this', in_progress: 'Work has started', fixed_claimed: 'Fixed', not_ours: 'Not our office' };
export const REJECT_REASONS = {
  private: 'About a private person or private property',
  abuse: 'Abusive, or names or accuses a person',
  duplicate: 'Already reported',
  unclear: 'Too unclear to act on',
  not_public: 'Not a public service'
};
export const CONFIRM_WINDOW_DAYS = 14;   // a fix nobody disputes in 14 days counts as fixed
export const MIN_FIXED_FOR_MEDIAN = 3;   // "days to fix" is shown only with at least 3 fixes
export const DIGEST_HOUR_EAT = 7;        // daily summaries go out from 07:00 East Africa Time
const DAY = 864e5;

const str = (v, max) => typeof v === 'string' ? v.trim().replace(/[<>\u0000-\u001f]/g, '').replace(/\s+/g, ' ').slice(0, max) : '';
export const newToken = () => randomBytes(24).toString('hex');
export const hashToken = t => createHash('sha256').update(String(t)).digest('hex');

// ---------------- Offices ----------------
/** Validates an office contact entered by an admin. Returns { office } or { error }. */
export function normaliseOffice(raw, areas) {
  if (!raw || typeof raw !== 'object') return { error: 'Send the office details.' };
  const name = str(raw.name, 140), email = str(raw.email, 200).toLowerCase(), sourceUrl = str(raw.sourceUrl, 500);
  const level = raw.level === 'constituency' ? 'constituency' : 'county';
  const county = Object.keys(areas).find(c => c === raw.county);
  if (name.length < 4) return { error: 'Give the office’s name, e.g. “Nakuru County Roads and Public Works”.' };
  if (!county) return { error: 'Choose the county.' };
  const constituency = level === 'constituency' ? Object.keys(areas[county]).find(c => c === raw.constituency) : '';
  if (level === 'constituency' && !constituency) return { error: 'Choose the constituency for an NG-CDF office.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Enter the office’s official email address.' };
  if (!/^https:\/\//.test(sourceUrl)) return { error: 'Add the https link to the official page that publishes this email address.' };
  const covers = (Array.isArray(raw.covers) ? raw.covers : []).filter(c => CATEGORIES[c] && CATEGORIES[c].level === level);
  if (!covers.length) return { error: level === 'constituency' ? 'Tick the problems this NG-CDF office handles (school buildings).' : 'Tick the problems this office handles.' };
  return { office: { name, level, county, constituency, email, sourceUrl, covers } };
}

/** The active office responsible for a problem, or null when no verified contact exists yet. */
export function routeProblem(offices, p) {
  const cat = CATEGORIES[p.category]; if (!cat) return null;
  const live = offices.filter(o => o.active !== false && o.county === p.county);
  if (cat.level === 'constituency') return live.find(o => o.level === 'constituency' && o.constituency === p.constituency && o.covers.includes(p.category)) || null;
  return live.find(o => o.level === 'county' && o.covers.includes(p.category)) || live.find(o => o.level === 'county' && o.covers.includes('other')) || null;
}

// ---------------- Reports ----------------
/** Validates a resident's report. Returns { problem } (without photo) or { error }. */
export function normaliseProblem(raw, areas) {
  if (!raw || typeof raw !== 'object') return { error: 'Please send the form again.' };
  if (!CATEGORIES[raw.category]) return { error: 'Choose what kind of problem it is.' };
  const county = Object.keys(areas).find(c => c === raw.county);
  if (!county) return { error: 'Choose the county.' };
  const constituency = Object.keys(areas[county]).find(c => c === raw.constituency);
  if (!constituency) return { error: 'Choose the constituency.' };
  const ward = areas[county][constituency].find(w => w === raw.ward);
  if (!ward) return { error: 'Choose the ward.' };
  const description = str(raw.description, 600), place = str(raw.place, 160);
  if (description.length < 15) return { error: 'Describe the problem in a sentence or two.' };
  if (place.length < 4) return { error: 'Say where it is, e.g. “Njoro–Mau Narok road, near the market junction”.' };
  if (raw.publicProblem !== true) return { error: 'Confirm that this is a public problem, not about a private person.' };
  return { problem: { category: raw.category, county, constituency, ward, place, description } };
}

export const event = (type, by, extra = {}, at = new Date()) => ({ at: at.toISOString(), type, by, ...extra });

/** Applies an office's reply. Returns an error string or null. */
export function officeReply(p, action, message, now = new Date()) {
  if (!OFFICE_ACTIONS[action]) return 'Choose a reply.';
  if (!['open', 'acknowledged', 'in_progress', 'fixed_claimed'].includes(p.status)) return 'This report is closed.';
  const msg = str(message, 800);
  if ((action === 'not_ours' || action === 'fixed_claimed') && msg.length < 5) return action === 'not_ours' ? 'Say which office handles this, so we can send it on.' : 'Say briefly what was done.';
  p.events.push(event(action === 'not_ours' ? 'office_not_ours' : 'office_' + action, 'office', { message: msg, officeId: p.officeId }, now));
  if (action === 'not_ours') { p.status = 'open'; p.misrouted = true; p.previousOfficeId = p.officeId; p.officeId = null; p.notifiedAt = null; p.digestedAt = null; }
  else { p.status = action; if (action === 'fixed_claimed') p.fixClaimedAt = now.toISOString(); }
  p.updatedAt = now.toISOString();
  return null;
}

/** A resident confirms or disputes a claimed fix. */
export function residentConfirm(p, fixed, { byReporter = false, note = '', photo = null } = {}, now = new Date()) {
  if (p.status !== 'fixed_claimed') return 'There is no fix to confirm yet.';
  p.events.push(event(fixed ? 'resident_confirmed' : 'resident_disputed', byReporter ? 'reporter' : 'resident', { message: str(note, 400), photo }, now));
  if (fixed) { p.status = 'fixed'; p.fixedAt = p.fixClaimedAt; p.confirmedAt = now.toISOString(); p.confirmedBy = byReporter ? 'reporter' : 'resident'; p.fixedOfficeId = p.officeId; }
  else { p.status = 'in_progress'; p.disputes = (p.disputes || 0) + 1; p.fixClaimedAt = null; }
  p.updatedAt = now.toISOString();
  return null;
}

/** Fixes nobody disputed within the window become "fixed". Returns how many changed. */
export function settleUnchallenged(problems, now = new Date()) {
  let n = 0;
  for (const p of problems) if (p.status === 'fixed_claimed' && p.fixClaimedAt && now - Date.parse(p.fixClaimedAt) >= CONFIRM_WINDOW_DAYS * DAY) {
    p.status = 'fixed'; p.fixedAt = p.fixClaimedAt; p.confirmedAt = now.toISOString(); p.confirmedBy = 'unchallenged'; p.fixedOfficeId = p.officeId;
    p.events.push(event('fix_unchallenged', 'system', { message: `No resident disputed the fix within ${CONFIRM_WINDOW_DAYS} days.` }, now)); n++;
  }
  return n;
}

const median = list => { if (!list.length) return null; const s = [...list].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const days = ms => Math.max(0, Math.round(ms / DAY * 10) / 10);

/** Fair per-office figures: only reports the office was actually told about. */
export function officeStats(office, problems, now = new Date()) {
  const told = problems.filter(p => p.notifiedAt && (p.officeId === office.id || p.fixedOfficeId === office.id));
  const fixed = told.filter(p => p.status === 'fixed' && p.fixedAt);
  const open = told.filter(p => p.status !== 'fixed' && p.status !== 'rejected');
  const unanswered = open.filter(p => !p.events.some(e => e.by === 'office') && now - Date.parse(p.notifiedAt) > 7 * DAY);
  const fixDays = fixed.map(p => days(Date.parse(p.fixedAt) - Date.parse(p.notifiedAt)));
  return {
    officeId: office.id, name: office.name, level: office.level, county: office.county, constituency: office.constituency || '',
    leader: office.level === 'constituency' ? 'MP' : 'Governor',
    told: told.length, fixed: fixed.length, open: open.length, unanswered: unanswered.length,
    medianDaysToFix: fixDays.length >= MIN_FIXED_FOR_MEDIAN ? Math.round(median(fixDays) * 10) / 10 : null,
    oldestOpenDays: open.length ? Math.max(...open.map(p => days(now - Date.parse(p.notifiedAt)))) : null,
    disputedFixes: told.reduce((a, p) => a + (p.disputes || 0), 0)
  };
}

/** What the public sees of a report: no reporter key, no exact location. */
export function publicProblem(p, offices, now = new Date()) {
  const office = offices.find(o => o.id === p.officeId);
  const told = Boolean(p.notifiedAt);
  return {
    id: p.id, category: p.category, categoryLabel: CATEGORIES[p.category]?.label, status: p.status, statusLabel: STATUS[p.status],
    county: p.county, constituency: p.constituency, ward: p.ward, place: p.place, description: p.description,
    photo: p.photo ? `/problem-photos/${p.photo}` : null, demo: Boolean(p.demo),
    office: office ? { name: office.name } : null,
    officeTold: told, notifiedAt: p.notifiedAt || null, publishedAt: p.publishedAt,
    daysOpen: told && p.status !== 'fixed' ? days(now - Date.parse(p.notifiedAt)) : null,
    daysToFix: p.status === 'fixed' && told ? days(Date.parse(p.fixedAt) - Date.parse(p.notifiedAt)) : null,
    confirmedBy: p.confirmedBy || null, disputes: p.disputes || 0,
    events: (p.events || []).filter(e => e.type !== 'submitted_private').map(e => ({ at: e.at, type: e.type, by: e.by, message: e.message || '', photo: e.photo ? `/problem-photos/${e.photo}` : null }))
  };
}

// ---------------- Daily email ----------------
/** East Africa Time date (YYYY-MM-DD) and hour, without depending on the server's time zone. */
export function eat(now = new Date()) { const t = new Date(now.getTime() + 3 * 3600e3); return { date: t.toISOString().slice(0, 10), hour: t.getUTCHours() }; }

/** Builds one summary email per office for published reports it hasn't been sent yet. */
export function buildDigests(state, baseUrl, now = new Date()) {
  const out = [];
  for (const o of state.offices.filter(x => x.active !== false)) {
    const items = state.problems.filter(p => p.officeId === o.id && !p.digestedAt && ['open', 'acknowledged', 'in_progress'].includes(p.status));
    if (!items.length) continue;
    const reply = `${baseUrl}/office?t=${o.token}`;
    const lines = items.map((p, i) => [
      `${i + 1}. ${CATEGORIES[p.category].label} · ${p.ward} ward, ${p.constituency}`,
      `   Where: ${p.place}`,
      `   What: ${p.description}`,
      p.location ? `   Map (about 100 m): https://www.openstreetmap.org/?mlat=${p.location.lat}&mlon=${p.location.lng}#map=17/${p.location.lat}/${p.location.lng}` : '',
      p.photo ? `   Photo: ${baseUrl}/problem-photos/${p.photo}` : '',
      `   Public page: ${baseUrl}/problems?id=${p.id}`
    ].filter(Boolean).join('\n'));
    const subject = `${items.length} new resident report${items.length === 1 ? '' : 's'} for ${o.name}`;
    const text = [
      `Dear ${o.name},`, '',
      `Residents reported the following through Cheki Kiongozi, a non-partisan civic site. Each report was checked by a person before publishing. They are public, and your reply will be shown next to them.`, '',
      ...lines.flatMap(l => [l, '']),
      `Reply or mark a problem fixed (no account needed): ${reply}`,
      `If a report belongs to another office, choose “Not our office” and say which, and we will send it on.`, '',
      `“Days to fix” is counted from the date of this email, and a fix counts once residents confirm it or nobody disputes it within ${CONFIRM_WINDOW_DAYS} days.`, '',
      `Cheki Kiongozi`
    ].join('\n');
    out.push({ officeId: o.id, to: o.email, subject, text, problemIds: items.map(p => p.id), createdAt: now.toISOString() });
  }
  return out;
}

/** Marks reports as notified once the email has really gone (or an admin delivered it by hand). */
export function markNotified(state, mail, at = new Date()) {
  for (const id of mail.problemIds) {
    const p = state.problems.find(x => x.id === id); if (!p || p.notifiedAt) continue;
    p.notifiedAt = at.toISOString();
    p.events.push(event('office_notified', 'system', { message: mail.status === 'delivered_by_hand' ? 'Sent to the office by a site admin.' : 'Sent to the office in its daily email.', officeId: mail.officeId }, at));
  }
}

/** Which email service is connected. Demo mode never sends real email. */
export function mailConfig(env = process.env) {
  const provider = ['brevo', 'postmark'].includes(env.MAIL_PROVIDER) ? env.MAIL_PROVIDER : '';
  const from = env.MAIL_FROM || '', key = env.MAIL_API_KEY || '', base = env.PUBLIC_BASE_URL || '';
  if (env.MVP_DEMO_MODE === 'true') return { sending: false, reason: 'Demo mode: emails stay in this outbox and are never sent.' };
  if (!provider || !key || !/^[^\s@]+@[^\s@]+$/.test(from)) return { sending: false, reason: 'No email service connected. Set MAIL_PROVIDER (brevo or postmark), MAIL_API_KEY and MAIL_FROM.' };
  if (!/^https:\/\//.test(base)) return { sending: false, reason: 'Set PUBLIC_BASE_URL to the site’s https address so the links in emails work.' };
  return { sending: true, provider, from, fromName: env.MAIL_FROM_NAME || 'Cheki Kiongozi', base };
}

/** Sends one email through the configured provider. Throws with the provider's message on failure. */
export async function sendMail(cfg, mail, fetchImpl = globalThis.fetch) {
  const req = cfg.provider === 'brevo'
    ? ['https://api.brevo.com/v3/smtp/email', { 'api-key': process.env.MAIL_API_KEY }, { sender: { email: cfg.from, name: cfg.fromName }, to: [{ email: mail.to }], subject: mail.subject, textContent: mail.text }]
    : ['https://api.postmarkapp.com/email', { 'X-Postmark-Server-Token': process.env.MAIL_API_KEY }, { From: `${cfg.fromName} <${cfg.from}>`, To: mail.to, Subject: mail.subject, TextBody: mail.text, MessageStream: 'outbound' }];
  const r = await fetchImpl(req[0], { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...req[1] }, body: JSON.stringify(req[2]), signal: AbortSignal.timeout(20000) });
  if (!r.ok) { let m = ''; try { const d = await r.json(); m = d.message || d.Message || ''; } catch {} throw new Error(`${cfg.provider} refused the email (${r.status})${m ? `: ${m}` : ''}`); }
}

// ---------------- Demo ----------------
/** Nakuru pilot demo: offices with .invalid addresses (never deliverable) and reports in several states. */
export function demoPilot(now = new Date()) {
  const ago = d => new Date(now.getTime() - d * DAY).toISOString();
  const src = 'https://example.org/demo-fixture';
  const offices = [
    { id: 'demo-off-roads', name: 'DEMO — Nakuru County Roads and Public Works', level: 'county', county: 'Nakuru', constituency: '', email: 'roads@nakuru-demo.invalid', sourceUrl: src, covers: ['roads', 'lights'] },
    { id: 'demo-off-water', name: 'DEMO — Nakuru County Water and Environment', level: 'county', county: 'Nakuru', constituency: '', email: 'water@nakuru-demo.invalid', sourceUrl: src, covers: ['water', 'waste'] },
    { id: 'demo-off-county', name: 'DEMO — Nakuru County Public Service Delivery Office', level: 'county', county: 'Nakuru', constituency: '', email: 'service@nakuru-demo.invalid', sourceUrl: src, covers: ['health', 'market', 'ecde', 'other'] },
    { id: 'demo-off-njoro-cdf', name: 'DEMO — Njoro NG-CDF Office', level: 'constituency', county: 'Nakuru', constituency: 'Njoro', email: 'njoro@ngcdf-demo.invalid', sourceUrl: src, covers: ['school'] }
  ].map(o => ({ ...o, demo: true, active: true, token: newToken(), verifiedAt: ago(30), verifiedBy: 'demo' }));
  const P = (id, category, constituency, ward, place, description, officeId, published, notified, events, extra = {}) => ({
    id, demo: true, category, county: 'Nakuru', constituency, ward, place, description, photo: null, location: null, reporterKeyHash: hashToken('demo-' + id),
    officeId, status: 'open', createdAt: ago(published + 0.2), publishedAt: ago(published), notifiedAt: notified == null ? null : ago(notified), digestedAt: notified == null ? null : ago(notified),
    events: [event('published', 'admin', {}, new Date(Date.parse(ago(published)))), ...(notified == null ? [] : [event('office_notified', 'system', { message: 'Sent to the office in its daily email.', officeId }, new Date(Date.parse(ago(notified))))]), ...events.map(([d, type, by, message]) => event(type, by, { message }, new Date(Date.parse(ago(d)))))],
    ...extra
  });
  const problems = [
    P('demo-prob-1', 'roads', 'Njoro', 'Njoro', 'Njoro–Mau Narok road, by the Egerton junction', 'Deep potholes across both lanes; matatus swerve into oncoming traffic.', 'demo-off-roads', 40, 39, [[37, 'office_acknowledged', 'office', 'Added to this month’s patching list.'], [30, 'office_fixed_claimed', 'office', 'Potholes patched with cold mix.'], [29, 'resident_confirmed', 'resident', 'Patched, driving is fine now.']], { status: 'fixed', fixClaimedAt: ago(30), fixedAt: ago(30), confirmedAt: ago(29), confirmedBy: 'resident', fixedOfficeId: 'demo-off-roads' }),
    P('demo-prob-2', 'lights', 'Nakuru Town East', 'Menengai', 'Kenyatta Avenue, between the stage and the market', 'Four streetlights out for two weeks; the stretch is dark at night.', 'demo-off-roads', 25, 24, [[20, 'office_fixed_claimed', 'office', 'Bulbs replaced.']], { status: 'fixed', fixClaimedAt: ago(20), fixedAt: ago(20), confirmedAt: ago(6), confirmedBy: 'unchallenged', fixedOfficeId: 'demo-off-roads' }),
    P('demo-prob-3', 'roads', 'Rongai', 'Solai', 'Solai–Subukia murram road, near the river crossing', 'Culvert washed away; the road floods when it rains.', 'demo-off-roads', 18, 17, [[12, 'office_fixed_claimed', 'office', 'Culvert replaced.'], [11, 'resident_disputed', 'reporter', 'Only gravel was added. The culvert is still broken.'], [6, 'office_fixed_claimed', 'office', 'New culvert installed.'], [5, 'resident_confirmed', 'reporter', 'New culvert is in. Thank you.']], { status: 'fixed', fixClaimedAt: ago(6), fixedAt: ago(6), confirmedAt: ago(5), confirmedBy: 'reporter', disputes: 1, fixedOfficeId: 'demo-off-roads' }),
    P('demo-prob-4', 'water', 'Njoro', 'Mauche', 'Mauche centre, the community water kiosk', 'No water at the kiosk for 9 days; people are buying from vendors.', 'demo-off-water', 12, 11, [[9, 'office_acknowledged', 'office', 'A pump has failed; a replacement is ordered.']], { status: 'acknowledged' }),
    P('demo-prob-5', 'waste', 'Naivasha', 'Viwandani', 'Behind Naivasha bus park', 'Garbage has not been collected for three weeks and is spreading onto the road.', 'demo-off-water', 10, 9, []),
    P('demo-prob-6', 'school', 'Njoro', 'Lare', 'Lare Primary School', 'Roof of the grade 4 classroom is leaking badly; pupils move when it rains.', 'demo-off-njoro-cdf', 8, 7, [[4, 'office_in_progress', 'office', 'Included in this year’s NG-CDF project list; works start next month.']], { status: 'in_progress' }),
    P('demo-prob-7', 'health', 'Molo', 'Elburgon', 'Elburgon dispensary', 'No drugs for malaria for two weeks; patients are sent to buy from chemists.', 'demo-off-county', 3, null, [])
  ];
  return { offices, problems };
}
