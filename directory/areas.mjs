// Resolve county / constituency / ward names from source sites against the official list
// (Legal Notice 14 of 2012, assets/kenya-areas.json). Sites spell places differently:
// "MURANGÁ", "Murang'a", "TAITA TAVETA", "Embakasi Central".
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
let cached = null;
export function loadAreas(file = path.join(here, '..', 'assets', 'kenya-areas.json')) {
  if (!cached) cached = JSON.parse(readFileSync(file, 'utf8')).counties;
  return cached;
}
export const key = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\b(county|constituency|ward)\b/g, '').replace(/[^a-z]/g, '');

// Close spelling ("Kamkunji" vs "Kamukunji"): accepted only when exactly one official name is within
// one edit (two for long names), so a near-miss never picks between two real places.
function editDistance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { const cur = [i]; for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[b.length];
}
function closest(k, names) {
  if (k.length < 5) return '';
  const hits = names.filter(n => editDistance(key(n), k) <= (k.length >= 9 ? 2 : 1));
  return hits.length === 1 ? hits[0] : '';
}
export function findCounty(name, areas = loadAreas()) {
  const k = key(name); if (!k) return '';
  return Object.keys(areas).find(c => key(c) === k) || closest(k, Object.keys(areas));
}
export function findConstituency(county, name, areas = loadAreas()) {
  const k = key(name); if (!k || !areas[county]) return '';
  return Object.keys(areas[county]).find(c => key(c) === k) || closest(k, Object.keys(areas[county]));
}
export function findWard(county, name, areas = loadAreas()) {
  const k = key(name); if (!k || !areas[county]) return { ward: '', constituency: '' };
  for (const [con, wards] of Object.entries(areas[county])) {
    const w = wards.find(x => key(x) === k);
    if (w) return { ward: w, constituency: con };
  }
  const all = Object.entries(areas[county]).flatMap(([con, wards]) => wards.map(w => [w, con]));
  const near = closest(k, all.map(([w]) => w));
  if (near) return { ward: near, constituency: all.find(([w]) => w === near)[1] };
  return { ward: '', constituency: '' };
}
/** Number of seats each office has, for the coverage report. */
export function seatCount(office, county, areas = loadAreas()) {
  if (!areas[county]) return 0;
  if (office === 'MP') return Object.keys(areas[county]).length;
  if (office === 'MCA') return Object.values(areas[county]).reduce((n, w) => n + w.length, 0);
  return 1; // Governor, Senator, Woman Representative
}
