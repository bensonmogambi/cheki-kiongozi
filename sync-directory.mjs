// Preview a directory sync from the command line WITHOUT changing anything:
//
//   npm run sync-directory                       all sources
//   npm run sync-directory -- --only parliament-senate --pages 2
//   npm run sync-directory -- --demo             compare against the demo data
//
// It fetches the official sources (politely), compares them with a copy of the data and
// prints the changes it would propose. Real runs happen inside the server (weekly, or
// "Run sync now" on the admin page) so every proposal lands in the review queue.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ADAPTERS, UNAVAILABLE_SOURCES } from './directory/adapters/index.mjs';
import { createFetcher } from './directory/fetcher.mjs';
import { runSync, ensureDirectoryState } from './directory/sync.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : ''; };
const dir = process.env.SCORECARD_DATA_DIR || path.join(root, args.includes('--demo') ? 'data-demo' : 'data');
const file = path.join(dir, 'scorecard.json');
const state = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
state.leaderDirectory ??= [];
ensureDirectoryState(state);
const before = new Set(state.directoryProposals.map(p => p.id));
const pages = Number(opt('--pages')) || 0;
const only = opt('--only') ? opt('--only').split(',') : null;
const adapters = ADAPTERS.map(a => pages ? { ...a, maxPages: pages } : a);

console.log(`Dry run against ${path.relative(root, file)} — nothing will be saved.\n`);
const report = await runSync(state, { adapters, fetcher: createFetcher({ cacheDir: path.join(dir, 'source-cache') }), only, log: m => console.log('  ' + m) });
const fresh = state.directoryProposals.filter(p => !before.has(p.id));
const byKind = fresh.reduce((m, p) => (m[p.kind] = (m[p.kind] || 0) + 1, m), {});
console.log('\nWould propose:', Object.keys(byKind).length ? byKind : 'no changes');
for (const p of fresh.slice(0, 15)) console.log(`  ${p.kind.padEnd(16)} ${p.office} · ${p.area}: ${p.current?.name || '—'} → ${p.proposed?.name || '(vacant)'}${p.notes.length ? '  ⚠ ' + p.notes[0] : ''}`);
if (fresh.length > 15) console.log(`  … and ${fresh.length - 15} more`);
const skipped = report.flatMap(r => r.skipped.map(s => `${r.id}: ${s.name || ''} — ${s.reason}`));
if (skipped.length) { console.log(`\nSkipped rows (${skipped.length}):`); for (const s of skipped.slice(0, 20)) console.log('  ' + s); }
console.log('\nNot fetched automatically:'); for (const u of UNAVAILABLE_SOURCES) console.log(`  ${u.label}: ${u.reason}`);
