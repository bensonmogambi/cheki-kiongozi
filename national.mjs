// Cheki Kiongozi · national budget follow-up.
// For each national programme/project: what was planned (Programme Based Budget target),
// what was allocated, released and spent (Controller of Budget), what was delivered
// (ministry performance reports), and what the Auditor-General flagged, in the auditor's
// own categories. The site never labels money "lost" or "stolen".

export const AUDIT_CATEGORIES = {
  unsupported: 'Unsupported expenditure',
  irregular: 'Irregular expenditure',
  unaccounted: 'Unaccounted-for funds',
  stalled: 'Stalled project',
  idle: 'Completed but not in use',
  pending_bills: 'Pending bills',
  other: 'Other audit finding'
};
export const SECTORS = { roads:'Roads & transport', health:'Health', education:'Education', water:'Water & irrigation', energy:'Energy', agriculture:'Agriculture', housing:'Housing', security:'Security', other:'Other' };

const n = v => { const x = Number(String(v ?? '').replace(/[,\s]/g, '')); return Number.isFinite(x) && x >= 0 ? x : null; };

/** Derived figures for one project. */
export function summarise(p, questions = []) {
  const t = p.target && p.target.planned ? p.target : null;
  const delivered = t && Number.isFinite(t.achieved) ? Math.round(Math.min(t.achieved / t.planned, 2) * 100) : null;
  const flagged = (p.audit || []).reduce((a, f) => a + (n(f.amount) || 0), 0);
  return {
    ...p,
    sectorLabel: SECTORS[p.sector] || p.sector,
    hasTarget: Boolean(t),
    deliveredPct: delivered,
    absorption: p.allocated ? Math.round((p.spent || 0) / p.allocated * 100) : null,
    auditFlaggedKES: flagged,
    audit: (p.audit || []).map(f => ({ ...f, categoryLabel: AUDIT_CATEGORIES[f.category] || f.category })),
    questions: questions.filter(q => q.budgetId === p.id).length
  };
}

/** Validates and normalises one imported project. Returns { project } or { error }. */
export function normalise(raw, i) {
  const where = `Project ${i + 1}${raw?.project ? ` (${raw.project})` : ''}`;
  if (!raw || typeof raw !== 'object') return { error: `${where}: not an object.` };
  const str = (v, max = 200) => typeof v === 'string' ? v.trim().slice(0, max) : '';
  const project = str(raw.project, 200), ministry = str(raw.ministry, 160), fy = str(raw.fy, 9);
  if (project.length < 4 || ministry.length < 4) return { error: `${where}: needs "project" and "ministry".` };
  if (!/^\d{4}\/\d{2}$/.test(fy)) return { error: `${where}: "fy" must look like 2024/25.` };
  const allocated = n(raw.allocated), released = n(raw.released), spent = n(raw.spent);
  if ([allocated, released, spent].some(v => v === null)) return { error: `${where}: allocated, released and spent must be amounts in KSh.` };
  if (released > allocated || spent > released) return { error: `${where}: released cannot exceed allocated, and spent cannot exceed released.` };
  const sources = (Array.isArray(raw.sources) ? raw.sources : []).map(s => ({ label: str(s.label, 160), url: str(s.url, 500), locator: str(s.locator, 120) })).filter(s => /^https:\/\//.test(s.url));
  if (!sources.length) return { error: `${where}: at least one source with an https link is required.` };
  let target = null;
  if (raw.target && n(raw.target.planned)) target = { text: str(raw.target.text, 200), unit: str(raw.target.unit, 40), planned: n(raw.target.planned), achieved: n(raw.target.achieved) };
  const audit = (Array.isArray(raw.audit) ? raw.audit : []).map(f => ({ category: AUDIT_CATEGORIES[f.category] ? f.category : 'other', amount: n(f.amount), finding: str(f.finding, 400), reportPage: str(f.reportPage, 60), sourceUrl: str(f.sourceUrl, 500), pac: str(f.pac, 200) }));
  if (audit.some(f => !/^https:\/\//.test(f.sourceUrl))) return { error: `${where}: every audit finding needs its report link (https).` };
  const id = str(raw.id, 80) || `nat-${fy}-${project}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
  return { project: {
    id, fy, project, ministry, programme: str(raw.programme, 200), sector: SECTORS[raw.sector] ? raw.sector : 'other',
    accountable: str(raw.accountable, 160), counties: (Array.isArray(raw.counties) ? raw.counties : []).map(c => str(c, 40)).filter(Boolean).slice(0, 47),
    status: ['planned', 'ongoing', 'completed', 'stalled'].includes(raw.status) ? raw.status : 'ongoing',
    allocated, released, spent, pendingBills: n(raw.pendingBills) || 0, target,
    years: (Array.isArray(raw.years) ? raw.years : []).map(y => ({ fy: str(y.fy, 9), allocated: n(y.allocated), spent: n(y.spent) })).filter(y => /^\d{4}\/\d{2}$/.test(y.fy)),
    audit, sources, note: str(raw.note, 400)
  } };
}

export function demoNational() {
  const src = [{ label: 'Cheki Kiongozi demo fixture', url: 'https://example.org/demo-fixture', locator: 'Sample table' }];
  const audit = (category, amount, finding, reportPage, pac) => ({ category, amount, finding, reportPage, sourceUrl: 'https://example.org/demo-fixture', pac });
  return [
    { id: 'demo-nat-rural-roads', demo: true, fy: '2024/25', project: 'DEMO — Rural roads upgrade programme', ministry: 'Ministry of Roads and Transport (sample)', programme: 'Road development', sector: 'roads', accountable: 'Cabinet Secretary, Roads and Transport', counties: ['Nakuru', 'Kisumu', 'Baringo'], status: 'ongoing',
      allocated: 12000000000, released: 10000000000, spent: 9100000000, pendingBills: 1400000000, target: { text: 'Kilometres of rural road upgraded to bitumen', unit: 'km', planned: 1000, achieved: 640 },
      years: [{ fy: '2022/23', allocated: 8000000000, spent: 7200000000 }, { fy: '2023/24', allocated: 10000000000, spent: 8800000000 }, { fy: '2024/25', allocated: 12000000000, spent: 9100000000 }],
      audit: [audit('unsupported', 820000000, 'Payments to contractors without measurement sheets or completion certificates.', 'p. 214', 'Considered; PAC recommended recovery'), audit('irregular', 310000000, 'Contract variations above the 25% legal limit without approval.', 'p. 216', 'Not yet considered')], sources: src },
    { id: 'demo-nat-hospital-equipment', demo: true, fy: '2024/25', project: 'DEMO — Hospital equipment leasing', ministry: 'Ministry of Health (sample)', programme: 'Health infrastructure', sector: 'health', accountable: 'Cabinet Secretary, Health', counties: ['Nakuru', 'Kisumu'], status: 'completed',
      allocated: 6300000000, released: 6300000000, spent: 6300000000, pendingBills: 0, target: { text: 'County hospitals equipped', unit: 'hospitals', planned: 120, achieved: 98 },
      audit: [audit('unaccounted', 450000000, 'Equipment paid for could not be traced to receiving facilities.', 'p. 88', 'Considered; referred to EACC'), audit('idle', 210000000, 'Equipment delivered but not in use for lack of trained staff.', 'p. 91', 'Not yet considered')], sources: src },
    { id: 'demo-nat-classrooms', demo: true, fy: '2024/25', project: 'DEMO — Junior school classrooms', ministry: 'Ministry of Education (sample)', programme: 'Basic education infrastructure', sector: 'education', accountable: 'Cabinet Secretary, Education', counties: ['All 47 counties'], status: 'ongoing',
      allocated: 9000000000, released: 8600000000, spent: 8200000000, pendingBills: 300000000, target: { text: 'Classrooms built', unit: 'classrooms', planned: 10000, achieved: 8700 }, audit: [], sources: src },
    { id: 'demo-nat-last-mile', demo: true, fy: '2024/25', project: 'DEMO — Last-mile electricity connections', ministry: 'Ministry of Energy (sample)', programme: 'Rural electrification', sector: 'energy', accountable: 'Cabinet Secretary, Energy', counties: ['Baringo', 'Kisumu'], status: 'ongoing',
      allocated: 3500000000, released: 3200000000, spent: 3000000000, pendingBills: 0, target: null, note: 'The budget gives no measurable target for this programme.', audit: [], sources: src },
    { id: 'demo-nat-dams', demo: true, fy: '2024/25', project: 'DEMO — Multipurpose dams', ministry: 'Ministry of Water (sample)', programme: 'Water storage and irrigation', sector: 'water', accountable: 'Cabinet Secretary, Water', counties: ['Baringo', 'Nakuru'], status: 'stalled',
      allocated: 4000000000, released: 3100000000, spent: 2900000000, pendingBills: 900000000, target: { text: 'Dams completed', unit: 'dams', planned: 3, achieved: 1 },
      years: [{ fy: '2022/23', allocated: 2000000000, spent: 1800000000 }, { fy: '2023/24', allocated: 3000000000, spent: 2600000000 }, { fy: '2024/25', allocated: 4000000000, spent: 2900000000 }],
      audit: [audit('stalled', 2900000000, 'Two of three dams stalled; contractor left site with works incomplete.', 'p. 132', 'Considered; ministry to report in 90 days')], sources: src }
  ];
}
