// Cheki Kiongozi · residents verify projects (after BudgIT's Tracka).
// A resident near a budget project uploads a photo and says what they saw. A person reviews
// every photo, blurs faces and number plates, and only then publishes it. A check is a
// question with evidence, never an accusation.
//
// Privacy rules built in here:
// - The photo is re-encoded, so camera data (including GPS) is removed. The page also
//   resizes it in the browser first, so the original file never leaves the phone.
// - A location is optional, rounded to about 100 m, shown only to reviewers, never published.
// - Who sent a check is stored only as a keyed hash, used to tell independent residents apart.
// - "Could not find it" is shown as a finding only after two different residents report it.
import { createHash, createHmac } from 'node:crypto';
import { mkdirSync, writeFileSync, renameSync, existsSync, unlinkSync } from 'node:fs';
import path from 'node:path';

export const OBSERVATIONS = {
  in_use: 'Built and in use',
  built_not_used: 'Built, but not in use',
  under_way: 'Work is going on',
  stalled: 'Started, but no work going on',
  not_found: 'Could not find it'
};
export const REJECT_REASONS = {
  wrong_place: 'Not this project or place',
  unclear: 'Photo too unclear to show anything',
  unsafe: 'Shows people or private details that cannot be blurred',
  abuse: 'Abusive or off-topic',
  duplicate: 'Duplicate of another check'
};
export const CHECK_PHOTO = /^[a-f0-9]{20}\.webp$/;
export const NOT_FOUND_CONFIRMATIONS = 2;
const MAX_PHOTO_BYTES = 3_000_000;
// Rough bounding box for Kenya, with a margin. Locations outside it are dropped, not rejected.
const KENYA = { latMin: -5.2, latMax: 5.3, lngMin: 33.5, lngMax: 42.2 };

let sharpLib;
async function sharp() {
  if (sharpLib === undefined) { try { sharpLib = (await import('sharp')).default; } catch { sharpLib = null; } }
  return sharpLib;
}
export async function checkPhotosSupported() { return Boolean(await sharp()); }

const str = (v, max) => typeof v === 'string' ? v.trim().replace(/[<>\u0000-\u001f]/g, '').slice(0, max) : '';
export const targetKey = (budgetId, itemId) => `${budgetId}:${itemId}`;

/** What is being checked: a county/NG-CDF budget item, or a whole national project. */
export function findTarget(state, budgetId, itemId) {
  const b = (state.budgets || []).find(x => x.id === budgetId);
  if (b) {
    const item = (b.items || []).find(i => i.id === itemId);
    if (!item) return null;
    return { budgetId, itemId, title: item.title, place: [b.area, b.county].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', '), fund: b.name, office: b.office, leader: b.leader, demo: Boolean(b.demo) };
  }
  const p = (state.nationalProjects || []).find(x => x.id === budgetId);
  if (p && itemId === 'project') return { budgetId, itemId, title: p.project, place: (p.counties || []).join(', '), fund: p.ministry, office: p.accountable || p.ministry, leader: p.ministry, demo: Boolean(p.demo) };
  return null;
}

/** Location rounded to 3 decimals (about 100 m). Anything invalid or outside Kenya becomes null. */
export function roundLocation(loc) {
  if (!loc || typeof loc !== 'object') return null;
  const lat = Number(loc.lat), lng = Number(loc.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < KENYA.latMin || lat > KENYA.latMax || lng < KENYA.lngMin || lng > KENYA.lngMax) return null;
  return { lat: Math.round(lat * 1000) / 1000, lng: Math.round(lng * 1000) / 1000 };
}

/** A photo date from the browser, kept only if it is plausible: not in the future, not over 3 years old. */
export function plausibleDate(v, now = new Date()) {
  const t = Date.parse(v);
  if (!Number.isFinite(t)) return null;
  if (t > now.getTime() + 864e5 || t < now.getTime() - 3 * 365 * 864e5) return null;
  return new Date(t).toISOString();
}

/** Decodes the data-URL photo the page sends. Returns a Buffer or throws a resident-friendly error. */
export function decodePhoto(dataUrl) {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) throw new Error('Add a photo of the project (JPEG, PNG or WebP).');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length < 2_000) throw new Error('That photo looks empty. Try another one.');
  if (buf.length > MAX_PHOTO_BYTES) throw new Error('That photo is too large. Try a smaller one.');
  return buf;
}

/** Validates a resident's check. Returns { check } (without photo) or { error }. */
export function normaliseCheck(raw, state, now = new Date()) {
  if (!raw || typeof raw !== 'object') return { error: 'Please send the form again.' };
  const budgetId = str(raw.budgetId, 80), itemId = str(raw.itemId, 60);
  const target = findTarget(state, budgetId, itemId);
  if (!target) return { error: 'That project was not found.' };
  if (!OBSERVATIONS[raw.observation]) return { error: 'Choose what you saw.' };
  if (raw.ownPhoto !== true) return { error: 'Confirm that you took this photo of the project yourself.' };
  return { check: {
    budgetId, itemId, observation: raw.observation,
    note: str(raw.note, 400),
    takenAt: plausibleDate(raw.takenAt, now),
    location: roundLocation(raw.location)
  }, target };
}

/** Keyed hash of who sent a check. Used only to count independent residents; never shown. */
export function reporterKey(secret, identity) {
  return createHmac('sha256', secret).update(String(identity)).digest('hex').slice(0, 24);
}

/**
 * Public summary of the published checks for one target.
 * "Could not find it" counts as a finding only with NOT_FOUND_CONFIRMATIONS different residents.
 */
export function summarise(checks) {
  const pub = checks.filter(c => c.review === 'published');
  const counts = {};
  for (const c of pub) counts[c.observation] = (counts[c.observation] || 0) + 1;
  const notFoundBy = new Set(pub.filter(c => c.observation === 'not_found').map(c => c.reporter)).size;
  const notFoundConfirmed = notFoundBy >= NOT_FOUND_CONFIRMATIONS;
  // Headline: the most reported observation, ignoring unconfirmed "not found". Ties go to the most recent.
  const ranked = Object.entries(counts).filter(([k]) => k !== 'not_found' || notFoundConfirmed)
    .map(([k, n]) => [k, n, Math.max(...pub.filter(c => c.observation === k).map(c => Date.parse(c.publishedAt || c.createdAt) || 0))])
    .sort((a, b) => b[1] - a[1] || b[2] - a[2]);
  const headline = ranked[0] ? { observation: ranked[0][0], label: OBSERVATIONS[ranked[0][0]], count: ranked[0][1] } : null;
  return {
    total: pub.length,
    residents: new Set(pub.map(c => c.reporter)).size,
    counts,
    headline,
    notFound: { reports: counts.not_found || 0, residents: notFoundBy, confirmed: notFoundConfirmed, needed: NOT_FOUND_CONFIRMATIONS },
    latestAt: pub.map(c => c.publishedAt || c.createdAt).sort().pop() || null
  };
}

/** Summaries for every target that has at least one published check. */
export function allSummaries(checks) {
  const by = new Map();
  for (const c of checks) { if (c.review !== 'published') continue; const k = targetKey(c.budgetId, c.itemId); if (!by.has(k)) by.set(k, []); by.get(k).push(c); }
  return Object.fromEntries([...by].map(([k, list]) => [k, summarise(list)]));
}

/** What the public sees of one check: no location, no reporter, no review details. */
export function publicCheck(c) {
  return { id: c.id, observation: c.observation, label: OBSERVATIONS[c.observation], note: c.note, takenAt: c.takenAt, publishedAt: c.publishedAt, photo: `/project-photos/${c.photo}`, verifiedResident: Boolean(c.verifiedResident), demo: Boolean(c.demo) };
}

/** Clean a photo: apply camera rotation, fit within 1600 px, re-encode as WebP (drops all camera data). */
export async function cleanPhoto(buf) {
  const s = await sharp(); if (!s) throw new Error('Photo processing is not installed on this server.');
  const img = s(buf, { failOn: 'error', limitInputPixels: 50_000_000 });
  const meta = await img.metadata();
  if (!meta.width || !meta.height || meta.width < 200 || meta.height < 200) throw new Error('That photo is too small to show the project. Try a larger one.');
  return s(buf, { failOn: 'error', limitInputPixels: 50_000_000 }).rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 74, effort: 4 }).toBuffer();
}

/** Validates blur boxes given as fractions of the image (0–1). */
export function normaliseBoxes(boxes) {
  if (!Array.isArray(boxes)) return [];
  return boxes.slice(0, 40).map(b => ({ x: Number(b?.x), y: Number(b?.y), w: Number(b?.w), h: Number(b?.h) }))
    .filter(b => [b.x, b.y, b.w, b.h].every(Number.isFinite) && b.w > 0.005 && b.h > 0.005)
    .map(b => { const x = Math.min(Math.max(b.x, 0), 1), y = Math.min(Math.max(b.y, 0), 1); return { x, y, w: Math.min(b.w, 1 - x), h: Math.min(b.h, 1 - y) }; })
    .filter(b => b.w > 0.005 && b.h > 0.005);
}

/** Pixelates then blurs each box, so a face or plate cannot be recovered. */
export async function blurRegions(buf, boxes) {
  const s = await sharp(); if (!s) throw new Error('Photo processing is not installed on this server.');
  const { width, height } = await s(buf).metadata();
  const layers = [];
  for (const b of normaliseBoxes(boxes)) {
    const left = Math.floor(b.x * width), top = Math.floor(b.y * height);
    const w = Math.max(2, Math.min(width - left, Math.ceil(b.w * width))), h = Math.max(2, Math.min(height - top, Math.ceil(b.h * height)));
    // At most 8 blocks across, so a face cannot be recognised even by someone who knows the person.
    const cols = Math.max(2, Math.min(8, Math.round(w / 16))), rows = Math.max(2, Math.min(8, Math.round(h / 16)));
    const small = await s(buf).extract({ left, top, width: w, height: h }).resize(cols, rows, { fit: 'fill' }).toBuffer();
    const block = await s(small).resize(w, h, { fit: 'fill', kernel: 'nearest' }).blur(Math.max(3, Math.min(w, h) / 12)).toBuffer();
    layers.push({ input: block, left, top });
  }
  if (!layers.length) return buf;
  return s(buf).composite(layers).webp({ quality: 74, effort: 4 }).toBuffer();
}

/** Stores a cleaned photo under `dir/pending/`. Returns its file name. */
export function storePending(dir, webp) {
  const file = createHash('sha256').update(webp).digest('hex').slice(0, 20) + '.webp';
  const pending = path.join(dir, 'pending'); mkdirSync(pending, { recursive: true });
  const p = path.join(pending, file);
  if (!existsSync(p)) writeFileSync(p, webp);
  return file;
}
export function publishPhoto(dir, file) {
  if (!CHECK_PHOTO.test(file)) return false;
  const from = path.join(dir, 'pending', file), to = path.join(dir, file);
  if (existsSync(to)) return true;
  if (!existsSync(from)) return false;
  renameSync(from, to); return true;
}
export function removePending(dir, file) {
  if (!CHECK_PHOTO.test(file)) return;
  const p = path.join(dir, 'pending', file);
  try { if (existsSync(p)) unlinkSync(p); } catch { /* already gone */ }
}
/** Published photos for everyone; pending photos only for reviewers. */
export function checkPhotoPath(dir, file, { allowPending = false } = {}) {
  if (!CHECK_PHOTO.test(file)) return null;
  const live = path.join(dir, file);
  if (existsSync(live)) return live;
  const p = path.join(dir, 'pending', file);
  return allowPending && existsSync(p) ? p : null;
}

/** Demo photo: a plain labelled placeholder, clearly not a real site. */
export async function demoPhoto(label, hue) {
  const s = await sharp(); if (!s) return null;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue},55%,78%)"/><stop offset="1" stop-color="hsl(${hue},35%,52%)"/></linearGradient></defs><rect width="1200" height="800" fill="url(#g)"/><rect x="0" y="560" width="1200" height="240" fill="hsl(${hue},25%,38%)"/><rect x="380" y="300" width="440" height="280" fill="#f1f5f9" stroke="#334155" stroke-width="8"/><polygon points="350,310 600,170 850,310" fill="#64748b"/><text x="600" y="90" font-family="Arial" font-size="56" font-weight="700" text-anchor="middle" fill="#0f172a">DEMO PHOTO</text><text x="600" y="720" font-family="Arial" font-size="40" text-anchor="middle" fill="#fff">${label.replace(/[<&>]/g, '')}</text></svg>`;
  return s(Buffer.from(svg)).webp({ quality: 70 }).toBuffer();
}
