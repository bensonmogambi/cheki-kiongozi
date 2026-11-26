// Leader Directory Sync: compare official sources with the live directory and create
// CHANGE PROPOSALS. Nothing here publishes a name or photo; `applyProposal` runs only when
// an admin approves a proposal.
//
// Data (inside the main state file):
//   people[]  { id, name, rawNames[], photo:{ file, sourceUrl, credit, terms, addedAt } | null, profileUrls[], lastVerifiedAt }
//   terms[]   { id, personId, office, county, constituency, ward, area, start, end|null, sourceUrl, endedBy? }
//             History is never overwritten: a replaced leader's term gets an end date, so old
//             scorecards still show who held the seat.
//   directoryProposals[] { id, kind, status, seat, office, county, area, current, proposed, match, notes[], source, createdAt, decidedAt, decidedBy }
//   directorySync { lastRunAt, running, adapters: { [id]: { lastRunAt, ok, error, pages, records, skipped[], proposals } } }
import { randomBytes } from 'node:crypto';
import { compareNames, displayName } from './names.mjs';
import { seatCount, loadAreas } from './areas.mjs';
import { fetchPhoto, publishPhoto, PHOTO_TERMS } from './photos.mjs';

const id = () => randomBytes(8).toString('hex');
const today = (now = new Date()) => now.toISOString().slice(0, 10);
export const COUNTY_WIDE = new Set(['Governor', 'Senator', 'Woman Representative']);
export const SYNC_OFFICES = ['Governor', 'Senator', 'Woman Representative', 'MP', 'MCA'];

export function ensureDirectoryState(state) {
  state.people ??= []; state.terms ??= []; state.directoryProposals ??= [];
  state.directorySync ??= { lastRunAt: null, adapters: {} }; state.directorySync.adapters ??= {};
  state.directorySync.running = false; // a run cannot survive a restart
}
export function seatOf(r) {
  const area = COUNTY_WIDE.has(r.office) ? r.county : (r.office === 'MCA' ? (r.ward || r.area) : (r.constituency || r.area));
  return { office: r.office, county: r.county, area, key: `${r.office}|${r.county}|${area}`.toLowerCase() };
}
export const openTerm = (state, seatKey) => state.terms.find(t => !t.end && seatOf(t).key === seatKey);
const personOf = (state, term) => term && state.people.find(p => p.id === term.personId);
const fingerprint = p => [p.kind, p.seat, (p.proposed?.name || '').toLowerCase(), p.proposed?.photoUrl || ''].join('|');

/** Describe how one fetched record differs from the live directory (null when nothing changed). */
export function compareRecord(state, r) {
  const seat = seatOf(r); const term = openTerm(state, seat.key); const person = personOf(state, term);
  const proposed = { name: displayName(r.name), rawName: r.name, photoUrl: r.photoUrl || '', profileUrl: r.profileUrl || '', constituency: r.constituency || '', ward: r.ward || '' };
  const base = { seat: seat.key, office: seat.office, county: seat.county, area: seat.area, proposed, notes: r.uncertain ? [r.uncertain] : [] };
  if (!person) return { ...base, kind: 'new_leader', current: null, match: null };
  const current = { personId: person.id, termId: term.id, name: person.name, photoFile: person.photo?.file || '', photoUrl: person.photo?.sourceUrl || '' };
  const match = compareNames(person.name, r.name);
  if (match.verdict === 'different') return { ...base, kind: 'leader_replaced', current, match };
  if (match.verdict === 'likely') return { ...base, kind: 'name_change', current, match, notes: [...base.notes, `Names only partly match (${match.notes.join(', ') || 'different words'}). Check it is the same person.`] };
  // 'same' means the same words, perhaps in another order or case: not worth a change.
  if (proposed.photoUrl && proposed.photoUrl !== current.photoUrl) return { ...base, kind: 'new_photo', current, match };
  return null; // same name, same photo: verified, nothing to change
}

/** Add a proposal unless the same one is already pending or was rejected before. Older pending proposals for the seat are superseded. */
export function addProposal(state, p, now = new Date()) {
  const fp = fingerprint(p);
  if (state.directoryProposals.some(x => x.fingerprint === fp && (x.status === 'pending' || x.status === 'rejected'))) return null;
  for (const x of state.directoryProposals) if (x.status === 'pending' && x.seat === p.seat && x.kind !== 'report' && p.kind !== 'report') { x.status = 'superseded'; x.decidedAt = now.toISOString(); }
  const full = { id: id(), status: 'pending', createdAt: now.toISOString(), notes: [], ...p, fingerprint: fp };
  state.directoryProposals.push(full);
  return full;
}

/**
 * Run adapters, compare, and create proposals. `fetcher` comes from createFetcher; `photoDir`
 * is where pending photos go (omit to skip photos). Returns a short report per adapter.
 */
export async function runSync(state, { adapters, fetcher, photoDir = null, only = null, areas = loadAreas(), now = () => new Date(), log = () => {} }) {
  ensureDirectoryState(state);
  const report = [];
  state.directorySync.running = true;
  try {
    for (const a of adapters.filter(x => !only || only.includes(x.id))) {
      const status = { lastRunAt: now().toISOString(), ok: false, error: '', pages: 0, records: 0, skipped: [], proposals: 0, fromCache: 0 };
      const seen = new Set(); let complete = true; const records = [];
      try {
        for (const start of a.startUrls) {
          let url = start; const visited = new Set();
          while (url && !visited.has(url) && visited.size < (a.maxPages || 20)) {
            visited.add(url);
            const page = await a.fetchPage?.(url) ?? await fetcher.getText(url);
            status.pages++; if (page.fromCache) status.fromCache++;
            const out = a.parse(page.text, url, areas);
            records.push(...out.records); status.skipped.push(...out.skipped);
            url = out.next;
          }
          if (url) complete = false; // stopped at maxPages
        }
      } catch (err) { status.error = err.robots ? `Blocked by robots.txt: ${err.message}` : err.message; complete = false; }
      status.records = records.length;
      for (const r of records) {
        const diff = compareRecord(state, r); seen.add(seatOf(r).key);
        if (!diff) { const p = personOf(state, openTerm(state, diff?.seat || seatOf(r).key)); if (p) p.lastVerifiedAt = now().toISOString(); continue; }
        if (photoDir && diff.proposed.photoUrl && diff.kind !== 'name_change') {
          try { const ph = await fetchPhoto(fetcher, diff.proposed.photoUrl, a.hosts, photoDir); diff.proposed.photoFile = ph.file; }
          catch (err) { diff.notes.push(`Photo not downloaded: ${err.message}`); }
        }
        if (addProposal(state, { ...diff, source: { adapter: a.id, label: a.label, url: r.sourceUrl, profileUrl: r.profileUrl, fetchedAt: now().toISOString() }, snapshot: r }, now())) status.proposals++;
      }
      // Seats that disappeared from the source. Only trusted after a complete run that found
      // at least 80% as many members as last time, so a broken page cannot empty the directory.
      const prev = state.directorySync.adapters[a.id]?.records || 0;
      if (complete && !status.error && records.length >= prev * 0.8) {
        for (const t of state.terms.filter(t => !t.end && a.offices.includes(t.office) && (!a.counties || a.counties.includes(t.county)))) {
          const key = seatOf(t).key; if (seen.has(key)) continue;
          const p = personOf(state, t);
          if (addProposal(state, { kind: 'seat_vacated', seat: key, office: t.office, county: t.county, area: seatOf(t).area, current: { personId: p?.id, termId: t.id, name: p?.name || '', photoFile: p?.photo?.file || '' }, proposed: null, match: null, notes: ['No longer listed by the official source. Check for a vacancy notice in the Kenya Gazette before approving.'], source: { adapter: a.id, label: a.label, url: a.startUrls[0], fetchedAt: now().toISOString() } }, now())) status.proposals++;
        }
      } else if (!status.error && !complete) status.error = 'Stopped before the last page; vacated seats were not checked.';
      status.ok = !status.error;
      status.skipped = status.skipped.slice(0, 60);
      state.directorySync.adapters[a.id] = status;
      report.push({ id: a.id, ...status });
      log(`${a.id}: ${status.records} records, ${status.proposals} proposals${status.error ? `, error: ${status.error}` : ''}`);
    }
    state.directorySync.lastRunAt = now().toISOString();
  } finally { state.directorySync.running = false; }
  return report;
}

/** Turn CSV rows into proposals (same review queue as the sync). */
export function proposalsFromRows(state, rows, { areas = loadAreas(), findCounty, findConstituency, findWard, now = new Date(), actor = '' }) {
  const made = [], problems = [];
  rows.forEach((row, k) => {
    const office = SYNC_OFFICES.find(o => o.toLowerCase() === String(row.office || '').trim().toLowerCase()) || (/^woman rep/i.test(row.office || '') ? 'Woman Representative' : '');
    const county = findCounty(row.county, areas);
    const name = String(row.name || '').trim();
    const url = String(row.sourceUrl || '').trim();
    if (!office || name.length < 4 || !county || !/^https:\/\//.test(url)) { problems.push(`Row ${k + 1}: needs office, full name, county and an https source.`); return; }
    let rec = { office, county, area: county, name, photoUrl: '', profileUrl: '', sourceUrl: url };
    if (office === 'MP') { const c = findConstituency(county, row.area, areas); if (!c) { problems.push(`Row ${k + 1}: "${row.area}" is not a constituency in ${county}.`); return; } rec = { ...rec, area: c, constituency: c }; }
    if (office === 'MCA') { const w = findWard(county, row.area, areas); if (!w.ward) { problems.push(`Row ${k + 1}: "${row.area}" is not a ward in ${county}.`); return; } rec = { ...rec, area: w.ward, ward: w.ward, constituency: w.constituency }; }
    const diff = compareRecord(state, rec);
    if (!diff) { problems.push(`Row ${k + 1}: ${name} is already the ${office} for ${rec.area}.`); return; }
    const p = addProposal(state, { ...diff, source: { adapter: 'csv', label: String(row.sourceLabel || 'CSV import').slice(0, 160), url, importedBy: actor, fetchedAt: now.toISOString() }, snapshot: rec }, now);
    if (p) made.push(p); else problems.push(`Row ${k + 1}: the same change is already waiting or was rejected.`);
  });
  return { made, problems };
}

/** A public "wrong name or photo" report: goes to the queue, changes nothing by itself. */
export function reportProblem(state, { office, county, area, leader, problem, suggestedName = '', note = '', sourceUrl = '' }, now = new Date()) {
  const seat = seatOf({ office, county, area, constituency: area, ward: area });
  const term = openTerm(state, seat.key); const person = personOf(state, term);
  return addProposal(state, {
    kind: 'report', seat: seat.key, office, county, area: seat.area,
    current: person ? { personId: person.id, termId: term.id, name: person.name, photoFile: person.photo?.file || '' } : { name: leader },
    proposed: { name: suggestedName ? displayName(suggestedName) : '', problem, sourceUrl },
    match: null, notes: [`Reported by a visitor: ${problem === 'photo' ? 'wrong photo' : problem === 'both' ? 'wrong name and photo' : 'wrong name'}.${note ? ` “${note}”` : ''}`],
    source: { adapter: 'public-report', label: 'Visitor report', url: sourceUrl, fetchedAt: now.toISOString() }
  }, now);
}

/**
 * Apply an approved proposal. `edits` may override { name, office, removePhoto, usePhoto }.
 * Returns a short description of what changed.
 */
export function applyProposal(state, p, { actor, edits = {}, photoDir = null, now = new Date() }) {
  const date = today(now); const changes = [];
  const office = edits.office && SYNC_OFFICES.includes(edits.office) ? edits.office : p.office;
  const seatKey = office === p.office ? p.seat : seatOf({ office, county: p.county, area: office === 'Woman Representative' ? p.county : p.area, constituency: p.proposed?.constituency, ward: p.proposed?.ward }).key;
  const term = openTerm(state, seatKey); let person = personOf(state, term);
  const photoFrom = () => {
    if (edits.usePhoto === false || !p.proposed?.photoFile || !photoDir || !publishPhoto(photoDir, p.proposed.photoFile)) return null;
    return { file: p.proposed.photoFile, sourceUrl: p.proposed.photoUrl, credit: p.source?.label || 'Official source', terms: PHOTO_TERMS, addedAt: now.toISOString() };
  };
  const name = String(edits.name || p.proposed?.name || '').trim();
  const kind = p.kind === 'report' ? (name && person && compareNames(person.name, name).verdict === 'different' ? 'leader_replaced' : name ? 'name_change' : 'report') : p.kind;

  if (kind === 'new_leader' || kind === 'leader_replaced') {
    if (!name) throw new Error('A name is needed.');
    if (term) { term.end = date; term.endedBy = p.id; changes.push(`ended ${person?.name || 'previous'} term`); }
    person = { id: id(), name, rawNames: [p.proposed?.rawName || name], photo: photoFrom(), profileUrls: p.proposed?.profileUrl ? [p.proposed.profileUrl] : [], lastVerifiedAt: now.toISOString() };
    state.people.push(person);
    const [, , area] = seatKey.split('|');
    const seat = { office, county: p.county, area: COUNTY_WIDE.has(office) ? p.county : (p.proposed?.ward || p.proposed?.constituency || p.area) };
    state.terms.push({ id: id(), personId: person.id, office, county: p.county, constituency: p.proposed?.constituency || '', ward: p.proposed?.ward || '', area: seat.area || area, start: date, end: null, sourceUrl: p.source?.url || '', startNote: 'Date first approved from the official source' });
    changes.push(`${name} is now ${office} for ${seat.area}`);
  } else if (kind === 'name_change') {
    if (!person) throw new Error('Nobody holds this seat in the directory yet.');
    if (!name) throw new Error('A name is needed.');
    if (!person.rawNames.includes(p.proposed?.rawName || name)) person.rawNames.push(p.proposed?.rawName || name);
    changes.push(`name ${person.name} → ${name}`); person.name = name; person.lastVerifiedAt = now.toISOString();
  } else if (kind === 'new_photo') {
    if (!person) throw new Error('Nobody holds this seat in the directory yet.');
    const ph = photoFrom(); if (!ph) throw new Error('The new photo is not available. Run the sync again.');
    person.photo = ph; changes.push('new official photo');
  } else if (kind === 'seat_vacated') {
    if (term) { term.end = date; term.endedBy = p.id; changes.push(`${person?.name || 'holder'} left the seat`); }
  }
  if (edits.removePhoto && person?.photo) { person.photo = null; changes.push('photo removed'); }
  if (!changes.length && p.kind === 'report') changes.push('report noted, no change');
  p.status = 'approved'; p.decidedAt = now.toISOString(); p.decidedBy = actor; p.applied = changes; if (Object.keys(edits).length) p.edits = edits;
  return changes;
}

/** Keep the older flat directory (used by the voting page) in step with the approved terms. */
export function rebuildLegacyDirectory(state) {
  const fromTerms = state.terms.filter(t => !t.end).map(t => {
    const p = state.people.find(x => x.id === t.personId); if (!p) return null;
    return { id: t.id, office: t.office, name: p.name, county: t.county, area: COUNTY_WIDE.has(t.office) ? `${t.county} County` : t.area, source: { label: 'Official source (reviewed)', url: t.sourceUrl }, photo: p.photo?.file || '', personId: p.id, verified: p.lastVerifiedAt };
  }).filter(Boolean);
  const covered = new Set(fromTerms.map(d => `${d.office}|${d.county}|${COUNTY_WIDE.has(d.office) ? '' : d.area}`.toLowerCase()));
  const keep = (state.leaderDirectory || []).filter(d => !d.personId && !covered.has(`${d.office}|${d.county}|${COUNTY_WIDE.has(d.office) ? '' : d.area}`.toLowerCase()));
  state.leaderDirectory = [...keep, ...fromTerms];
}

/** Coverage: for each office and county, seats, verified names and photos. */
export function coverage(state, areas = loadAreas()) {
  const open = state.terms.filter(t => !t.end);
  const legacy = state.leaderDirectory || [];
  return SYNC_OFFICES.map(office => {
    const counties = Object.keys(areas).map(county => {
      const seats = seatCount(office, county, areas);
      const terms = open.filter(t => t.office === office && t.county === county);
      const photos = terms.filter(t => state.people.find(p => p.id === t.personId)?.photo).length;
      const verified = terms.map(t => state.people.find(p => p.id === t.personId)?.lastVerifiedAt).filter(Boolean).sort()[0] || null;
      const unreviewed = legacy.filter(d => !d.personId && !d.demo && d.office === office && d.county === county).length;
      return { county, seats, named: Math.min(terms.length, seats), photos, oldestCheck: verified, unreviewed };
    });
    const sum = k => counties.reduce((n, c) => n + c[k], 0);
    return { office, seats: sum('seats'), named: sum('named'), photos: sum('photos'), unreviewed: sum('unreviewed'), counties };
  });
}
