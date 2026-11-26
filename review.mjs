// Cheki Kiongozi · automatic review of resident scores.
// Every score is checked when it is submitted. Scores that pass are published straight
// away; scores that trip a check are held for a human reviewer, with the reasons recorded.

const HOUR = 60 * 60 * 1000;

/**
 * @param {object} rating   the score being saved (office, leader, county, scores, voterHash, createdAt)
 * @param {object[]} all    every stored rating (for surge and speed checks)
 * @param {object} [opts]   { now, surgePerHour, maxLeadersPer10Min }
 * @returns {{ decision: 'counted'|'held', reasons: string[] }}
 */
export function autoReview(rating, all, opts = {}) {
  const now = opts.now ?? Date.now();
  const surgePerHour = Number(opts.surgePerHour ?? process.env.REVIEW_SURGE_PER_HOUR ?? 25);
  const maxBurst = Number(opts.maxLeadersPer10Min ?? 6);
  const reasons = [];
  const sameLeader = r => r.office === rating.office && r.county === rating.county && String(r.leader).toLowerCase() === String(rating.leader).toLowerCase() && r.id !== rating.id;

  // 1. Straight-lining: every answer the same extreme value across most categories.
  const values = Object.values(rating.scores || {}).filter(Number.isFinite);
  if (values.length >= 5 && new Set(values).size === 1 && (values[0] === 1 || values[0] === 10)) reasons.push(`All ${values.length} answers are ${values[0]}/10`);

  // 2. Surge: many scores for one leader within the last hour, well above its usual pace.
  const recent = all.filter(r => sameLeader(r) && now - Date.parse(r.createdAt) < HOUR).length + 1;
  const older = all.filter(r => sameLeader(r) && now - Date.parse(r.createdAt) >= HOUR);
  const firstSeen = older.length ? Math.min(...older.map(r => Date.parse(r.createdAt))) : now;
  const hours = Math.max(1, (now - firstSeen) / HOUR);
  const usualPerHour = older.length / hours;
  if (recent > surgePerHour && recent > usualPerHour * 3) reasons.push(`Unusual surge: ${recent} scores for this leader in the last hour`);

  // 3. Speed: one voter scoring many different leaders within minutes.
  const burst = all.filter(r => r.voterHash === rating.voterHash && r.id !== rating.id && now - Date.parse(r.updatedAt || r.createdAt) < 10 * 60 * 1000).length + 1;
  if (burst > maxBurst) reasons.push(`${burst} leaders scored by one voter within 10 minutes`);

  // 4. Leader name sanity (until names are picked from the official directory).
  const name = String(rating.leader || '');
  if (/\d|https?:|www\.|@/.test(name) || /(.)\1{3,}/i.test(name) || name.trim().split(/\s+/).length < 2) reasons.push('Leader name needs checking');

  return { decision: reasons.length ? 'held' : 'counted', reasons };
}
