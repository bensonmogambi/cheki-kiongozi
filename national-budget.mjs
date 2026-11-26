// The whole national budget, one record per financial year:
//   1. big picture   – approved, revised, released, spent; debt / salaries / running costs / development; revenue vs target
//   2. speech promises – each headline from the budget speech: promised → released → spent → delivered?
//   3. sectors       – allocation, spending, targets met, ministry and Cabinet Secretary
//   4. money moved   – supplementary budgets: what was cut or added, from where to where
//   5. audit         – Auditor-General findings per ministry in the auditor's own categories, and what PAC did
//   6. year on year  – computed across all years
// Every figure carries a source (report + page/table). Projects in national.mjs are the drill-down.
import { randomBytes } from 'node:crypto';
import { AUDIT_CATEGORIES, SECTORS } from './national.mjs';

export const SPLIT = { debt: 'Debt repayment', salaries: 'Salaries', operations: 'Running costs', development: 'Development' };
export const PROMISE_STATUS = { delivered: 'Delivered', partly: 'Partly delivered', not_delivered: 'Not delivered', unclear: 'No report yet' };

const num = v => { if (v === '' || v == null) return null; const x = Number(String(v).replace(/[,\s]/g, '')); return Number.isFinite(x) ? x : null; };
const pos = v => { const x = num(v); return x != null && x >= 0 ? x : null; };
const str = (v, max = 300) => typeof v === 'string' ? v.trim().replace(/[<>\u0000-\u001f]/g, '').slice(0, max) : '';
const pct = (a, b) => a != null && b ? Math.round((a / b) * 1000) / 10 : null;
function sources(list) {
  return (Array.isArray(list) ? list : []).slice(0, 8).map(s => ({ label: str(s?.label, 200), url: str(s?.url, 500), locator: str(s?.locator, 120) })).filter(s => s.label && /^https:\/\//.test(s.url));
}

/** Validate one year from the admin import. Returns { year } or { error }. */
export function normaliseYear(raw) {
  const fy = str(raw?.fy, 9);
  if (!/^\d{4}\/\d{2}$/.test(fy)) return { error: 'Each year needs fy like 2024/25.' };
  const t = raw.totals || {};
  const totals = { approved: pos(t.approved), revised: pos(t.revised), released: pos(t.released), spent: pos(t.spent) };
  if (totals.approved == null) return { error: `${fy}: totals.approved is required.` };
  // Percentages exactly as a report states them (its rounded totals may not divide out to the same figure).
  const reported = { released: pos(raw.reported?.released), releasedBase: str(raw.reported?.releasedBase, 80), spent: pos(raw.reported?.spent), spentBase: str(raw.reported?.spentBase, 80) };
  const src = sources(raw.sources);
  if (!src.length) return { error: `${fy}: add at least one https source (e.g. the Controller of Budget report).` };
  const split = Object.keys(SPLIT).map(key => ({ key, allocated: pos(raw.split?.[key]?.allocated ?? raw.split?.[key]), spent: pos(raw.split?.[key]?.spent) })).filter(x => x.allocated != null || x.spent != null);
  const revenue = raw.revenue ? { target: pos(raw.revenue.target), collected: pos(raw.revenue.collected), source: sources([raw.revenue.source])[0] || null } : null;
  const problems = [];
  const promises = (Array.isArray(raw.promises) ? raw.promises : []).slice(0, 80).map((p, i) => {
    const text = str(p.text, 300); if (!text) { problems.push(`${fy}: promise ${i + 1} has no text.`); return null; }
    const s = sources(p.sources); if (!s.length) { problems.push(`${fy}: promise "${text.slice(0, 40)}" needs a source.`); return null; }
    return { id: str(p.id, 40) || randomBytes(5).toString('hex'), text, sector: SECTORS[p.sector] ? p.sector : 'other', promised: pos(p.promised), released: pos(p.released), spent: pos(p.spent), status: PROMISE_STATUS[p.status] ? p.status : 'unclear', delivery: str(p.delivery, 300), sources: s };
  }).filter(Boolean);
  // A sector needs its allocation, or (for a scanned report where it is not legible) its spending and the
  // share of the budget the report states, so the page never shows a guessed allocation.
  const sectors = (Array.isArray(raw.sectors) ? raw.sectors : []).slice(0, 30).map(x => ({
    key: SECTORS[x.key] ? x.key : 'other', name: str(x.name, 120), ministry: str(x.ministry, 160), cs: str(x.cs, 160), allocated: pos(x.allocated), spent: pos(x.spent),
    spentPctReported: pos(x.spentPctReported), targetsMet: pos(x.targetsMet), targetsTotal: pos(x.targetsTotal), note: str(x.note, 300), sources: sources(x.sources)
  })).filter(x => x.allocated != null || (x.spent != null && x.spentPctReported != null));
  const supplementary = (Array.isArray(raw.supplementary) ? raw.supplementary : []).slice(0, 6).map(sb => ({
    name: str(sb.name, 120) || 'Supplementary estimates', date: str(sb.date, 10), note: str(sb.note, 300),
    changes: (Array.isArray(sb.changes) ? sb.changes : []).slice(0, 60).map(c => ({ from: str(c.from, 120), to: str(c.to, 120), amount: num(c.amount), reason: str(c.reason, 300) })).filter(c => c.amount != null && (c.from || c.to)),
    sources: sources(sb.sources)
  }));
  const audit = (Array.isArray(raw.audit) ? raw.audit : []).slice(0, 60).map(a => {
    const cats = Object.fromEntries(Object.entries(a.categories || {}).filter(([k, v]) => AUDIT_CATEGORIES[k] && pos(v) != null).map(([k, v]) => [k, pos(v)]));
    const bad = Object.keys(a.categories || {}).filter(k => !AUDIT_CATEGORIES[k]);
    if (bad.length) problems.push(`${fy}: ${a.ministry || 'audit'} uses categories that are not the auditor's (${bad.join(', ')}).`);
    return { ministry: str(a.ministry, 160), categories: cats, opinion: str(a.opinion, 60), pac: str(a.pac, 300), sources: sources(a.sources) };
  }).filter(a => a.ministry && Object.keys(a.categories).length && a.sources.length);
  const notes = (Array.isArray(raw.notes) ? raw.notes : []).slice(0, 12).map(n => ({ text: str(n?.text, 400), source: sources([n?.source])[0] || null })).filter(n => n.text);
  const auditNote = str(raw.auditNote, 400), auditLink = sources([raw.auditLink])[0] || null;
  return { year: { id: fy.replace('/', '-'), fy, totals, reported, split, revenue, promises, sectors, supplementary, audit, notes, auditNote, auditLink, sources: src, demo: Boolean(raw.demo), real: Boolean(raw.real), checkedOn: str(raw.checkedOn, 10) }, problems };
}

/** Add the computed figures the page needs. */
export function summariseYear(y) {
  const t = y.totals;
  const splitTotal = y.split.reduce((n, s) => n + (s.spent ?? s.allocated ?? 0), 0);
  const moved = y.supplementary.flatMap(sb => sb.changes);
  const net = {}; for (const c of moved) { if (c.from) net[c.from] = (net[c.from] || 0) - Math.abs(c.amount); if (c.to) net[c.to] = (net[c.to] || 0) + Math.abs(c.amount); }
  return {
    ...y,
    releasedPct: y.reported?.released ?? pct(t.released, t.revised ?? t.approved), spentPct: y.reported?.spent ?? pct(t.spent, t.revised ?? t.approved), revisedChange: t.revised != null ? t.revised - t.approved : null,
    split: y.split.map(s => ({ ...s, label: SPLIT[s.key], share: splitTotal ? pct(s.spent ?? s.allocated, splitTotal) : null })),
    revenue: y.revenue && { ...y.revenue, pct: pct(y.revenue.collected, y.revenue.target), gap: y.revenue.target != null && y.revenue.collected != null ? y.revenue.target - y.revenue.collected : null },
    promises: y.promises.map(p => ({ ...p, sectorLabel: SECTORS[p.sector], statusLabel: PROMISE_STATUS[p.status] })),
    promiseCounts: Object.fromEntries(Object.keys(PROMISE_STATUS).map(k => [k, y.promises.filter(p => p.status === k).length])),
    sectors: y.sectors.map(s => ({ ...s, label: s.name || SECTORS[s.key], spentPct: pct(s.spent, s.allocated) ?? s.spentPctReported ?? null, targetsPct: pct(s.targetsMet, s.targetsTotal) })).sort((a, b) => (b.allocated ?? b.spent ?? 0) - (a.allocated ?? a.spent ?? 0)),
    movedTotal: moved.reduce((n, c) => n + Math.abs(c.amount), 0),
    netMoves: Object.entries(net).map(([name, amount]) => ({ name, amount })).sort((a, b) => a.amount - b.amount),
    audit: y.audit.map(a => ({ ...a, total: Object.values(a.categories).reduce((n, v) => n + v, 0), findings: Object.entries(a.categories).map(([k, v]) => ({ key: k, label: AUDIT_CATEGORIES[k], amount: v })) })).sort((a, b) => b.total - a.total)
  };
}

/** Year-on-year series (oldest first). */
export function trend(years) {
  return [...years].sort((a, b) => a.fy.localeCompare(b.fy)).map(y => {
    const s = summariseYear(y);
    return { fy: y.fy, approved: y.totals.approved, spent: y.totals.spent, spentPct: s.spentPct, revenuePct: s.revenue?.pct ?? null, split: Object.fromEntries(s.split.map(x => [x.key, x.share])), auditTotal: s.audit.reduce((n, a) => n + a.total, 0), demo: y.demo };
  });
}

/* ---------- Demo data: clearly fictional, for the local demo only ---------- */
export function demoNationalBudget() {
  const src = [{ label: 'DEMO source — not an official report', url: 'https://example.org/demo-source', locator: 'demo' }];
  const B = 1e9;
  const year = (fy, k) => ({
    fy, demo: true, sources: src,
    totals: { approved: Math.round(3900 * k) * B, revised: Math.round(4010 * k) * B, released: Math.round(3700 * k) * B, spent: Math.round(3550 * k) * B },
    split: { debt: { spent: Math.round((1180 + 160 * (k - 1) * 10) * k) * B }, salaries: { spent: Math.round(980 * k) * B }, operations: { spent: Math.round(760 * k) * B }, development: { spent: Math.round((630 - 120 * (k - 1) * 10) * k) * B } },
    revenue: { target: Math.round(2900 * k) * B, collected: Math.round(2620 * k) * B, source: src[0] },
    promises: [
      { text: 'DEMO — Hire 20,000 new teachers', sector: 'education', promised: 12 * B, released: 9 * B, spent: 8.4 * B, status: 'partly', delivery: '14,500 of 20,000 hired (demo)', sources: src },
      { text: 'DEMO — Build 100 new health centres', sector: 'health', promised: 15 * B, released: 6 * B, spent: 5.1 * B, status: 'not_delivered', delivery: '18 of 100 finished (demo)', sources: src },
      { text: 'DEMO — Fertiliser subsidy for 2 million farmers', sector: 'agriculture', promised: 10 * B, released: 10 * B, spent: 9.8 * B, status: 'delivered', delivery: '2.1 million farmers reached (demo)', sources: src },
      { text: 'DEMO — Tarmac 1,000 km of rural roads', sector: 'roads', promised: 40 * B, released: 22 * B, spent: 21 * B, status: 'partly', delivery: '410 of 1,000 km (demo)', sources: src },
      { text: 'DEMO — Connect 500,000 homes to water', sector: 'water', promised: 8 * B, released: 3 * B, spent: 2.2 * B, status: 'unclear', delivery: '', sources: src }
    ],
    sectors: [
      { key: 'education', ministry: 'DEMO Ministry of Education', cs: 'Cabinet Secretary, Education', allocated: 650 * k * B, spent: 610 * k * B, targetsMet: 7, targetsTotal: 10, sources: src },
      { key: 'security', ministry: 'DEMO Ministry of Interior', cs: 'Cabinet Secretary, Interior', allocated: 340 * k * B, spent: 330 * k * B, targetsMet: 5, targetsTotal: 8, sources: src },
      { key: 'roads', ministry: 'DEMO Ministry of Roads and Transport', cs: 'Cabinet Secretary, Roads and Transport', allocated: 260 * k * B, spent: 180 * k * B, targetsMet: 3, targetsTotal: 9, sources: src },
      { key: 'health', ministry: 'DEMO Ministry of Health', cs: 'Cabinet Secretary, Health', allocated: 140 * k * B, spent: 98 * k * B, targetsMet: 4, targetsTotal: 11, sources: src },
      { key: 'energy', ministry: 'DEMO Ministry of Energy', cs: 'Cabinet Secretary, Energy', allocated: 120 * k * B, spent: 101 * k * B, targetsMet: 6, targetsTotal: 7, sources: src },
      { key: 'agriculture', ministry: 'DEMO Ministry of Agriculture', cs: 'Cabinet Secretary, Agriculture', allocated: 80 * k * B, spent: 74 * k * B, targetsMet: 5, targetsTotal: 6, sources: src },
      { key: 'water', ministry: 'DEMO Ministry of Water', cs: 'Cabinet Secretary, Water', allocated: 70 * k * B, spent: 41 * k * B, targetsMet: 2, targetsTotal: 6, sources: src }
    ],
    supplementary: [{ name: 'DEMO Supplementary Estimates I', date: `${fy.slice(0, 4)}-11-15`, sources: src, changes: [
      { from: 'Health', to: 'Debt repayment', amount: 14 * B, reason: 'Exchange-rate movement on external loans (demo)' },
      { from: 'Water & irrigation', to: 'Security', amount: 6 * B, reason: 'Operations in drought-hit counties (demo)' },
      { from: 'Roads & transport', to: 'Salaries', amount: 9 * B, reason: 'Teachers’ pay review (demo)' }
    ] }],
    audit: [
      { ministry: 'DEMO Ministry of Health', opinion: 'Qualified', categories: { unsupported: 3.2 * B, pending_bills: 5.1 * B }, pac: 'Not yet considered', sources: src },
      { ministry: 'DEMO Ministry of Roads and Transport', opinion: 'Qualified', categories: { stalled: 4.4 * B, irregular: 1.1 * B }, pac: 'Considered; asked for a status report (demo)', sources: src },
      { ministry: 'DEMO Ministry of Water', opinion: 'Adverse', categories: { idle: 0.9 * B, unaccounted: 0.6 * B }, pac: 'Not yet considered', sources: src }
    ]
  });
  return [year('2022/23', 0.85), year('2023/24', 0.92), year('2024/25', 1)].map(y => normaliseYear(y).year);
}
