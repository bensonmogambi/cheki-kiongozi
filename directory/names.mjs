// Name matching for Kenyan leader names.
// Handles: titles (Hon., Sen., Dr., Eng., Amb., H.E., (Amb.)), honours (CBS, EGH, MBS, OGW, HSC, MP),
// different word order ("Sifuna Edwin" vs "Edwin Sifuna"), initials ("J. Kamau" vs "John Kamau"),
// and small spelling differences ("Edwin" vs "Edwine"). Uncertain matches are reported as such,
// never silently treated as the same person.

const TITLES = new Set(['hon', 'honourable', 'honorable', 'sen', 'senator', 'dr', 'eng', 'amb', 'he', 'his', 'her', 'excellency', 'prof', 'mr', 'mrs', 'ms', 'miss', 'rev', 'bishop', 'arch', 'cpa', 'adv', 'gen', 'rtd', 'col', 'maj', 'capt', 'lt', 'mca', 'mp', 'cs', 'cbs', 'egh', 'mbs', 'ogw', 'hsc', 'mgh', 'ebs', 'fcpa', 'phd', 'ndc', 'governor', 'gov', 'deputy', 'speaker']);

/** Lower-case words of a name with titles, honours and punctuation removed. */
const HIS_EXCELLENCY = /\bH\.\s*E\.?(?=\s|$)/gi; // "H.E." would otherwise look like two initials

export function nameTokens(raw) {
  return String(raw || '')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/^DEMO ONLY\s*[—-]\s*/i, '')
    .replace(HIS_EXCELLENCY, ' ')
    .toLowerCase()
    .replace(/[’']/g, '')                 // King'ola -> kingola
    .replace(/[^a-z\s.,()-]/g, ' ')
    .replace(/[.,()-]/g, ' ')
    .split(/\s+/)
    .filter(t => t && !TITLES.has(t));
}

/** A clean display name: titles and honours removed, words in Title Case, original order kept. */
export function displayName(raw) {
  const letters = w => w.toLowerCase().replace(/[^a-z]/g, '');
  return String(raw || '').replace(/^DEMO ONLY\s*[—-]\s*/i, '').replace(HIS_EXCELLENCY, ' ')
    .replace(/\([^)]*\)/g, m => TITLES.has(letters(m)) ? ' ' : m)
    .split(/[\s,]+/).map(w => w.replace(/[()]/g, '')).filter(w => w && !TITLES.has(letters(w)) && letters(w))
    .map(w => {
      if (/^[a-z]\.?$/i.test(w)) return `${w[0].toUpperCase()}.`;
      if (/[a-z]/.test(w)) return w; // already mixed case on the source: keep it
      return w.toLowerCase().replace(/(^|-)([a-z])/g, (m, a, b) => a + b.toUpperCase()); // King'ola, Ng'ondi stay as written
    }).join(' ');
}

function editDistance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return d[a.length][b.length];
}

/** How two single name words relate: 'exact', 'initial', 'spelling' or null. */
function tokenMatch(a, b) {
  if (a === b) return 'exact';
  if ((a.length === 1 && b.startsWith(a)) || (b.length === 1 && a.startsWith(b))) return 'initial';
  if (a.length >= 5 && b.length >= 5 && editDistance(a, b) <= 1) return 'spelling';
  return null;
}

/**
 * Compare two names.
 * verdict: 'same'      – the same words (any order, titles ignored): safe to treat as one person;
 *          'likely'    – overlap with initials, a spelling difference or an extra/missing name: needs a person to check;
 *          'different' – not the same person.
 */
export function compareNames(a, b) {
  const A = nameTokens(a), B = nameTokens(b);
  if (!A.length || !B.length) return { verdict: 'different', score: 0, notes: ['empty name'] };
  const used = new Set(); const notes = []; let points = 0, full = 0;
  for (const t of A) {
    let best = null, bestJ = -1;
    B.forEach((u, j) => { if (used.has(j)) return; const m = tokenMatch(t, u); if (m && (!best || m === 'exact')) { best = m; bestJ = j; } });
    if (best) { used.add(bestJ); points += best === 'exact' ? 1 : 0.7; if (best === 'exact' && t.length > 1) full++; if (best !== 'exact') notes.push(best === 'initial' ? `initial ${t}/${B[bestJ]}` : `spelling ${t}/${B[bestJ]}`); }
  }
  const score = Math.round((points / Math.max(A.length, B.length)) * 100) / 100;
  const sameSet = A.length === B.length && points === A.length;
  if (sameSet) return { verdict: 'same', score: 1, notes: [] };
  if (A.length !== B.length) notes.push('different number of names');
  // At least two full words in common (or every word of the shorter name, with at least one full word) → likely.
  const shorter = Math.min(A.length, B.length);
  if (full >= 2 || (full >= 1 && used.size === shorter && shorter >= 2) || (full >= 1 && score >= 0.6 && used.size >= 2)) return { verdict: 'likely', score, notes };
  return { verdict: 'different', score, notes };
}

export const sameName = (a, b) => compareNames(a, b).verdict === 'same';
