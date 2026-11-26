// Cheki Kiongozi · data explorer. Every dataset the site collects, flattened into rows an admin can
// filter, count and download. Private fields never leave here: voter identities and tokens, reporter
// keys, exact locations, office reply links, and private free text (comments and money questions
// are counted, not exported).
import * as Problems from './problems.mjs';
import * as Requests from './requests.mjs';
import * as Checks from './checks.mjs';

const fy = iso => { if (!iso) return ''; const d = new Date(iso); const y = d.getUTCMonth() >= 6 ? d.getUTCFullYear() : d.getUTCFullYear() - 1; return `${y}/${String((y + 1) % 100).padStart(2, '0')}`; };
const date = iso => iso ? String(iso).slice(0, 10) : '';

/** Each dataset: what it is, where it comes from, its columns, and how to build rows from the state. */
export const DATASETS = {
  ratings: {
    label: 'Resident scores', from: 'Score a leader (/vote)', note: 'One row per verified resident score. No identity, token or comment text.',
    columns: ['date', 'financialYear', 'office', 'leader', 'county', 'constituency', 'ward', 'area', 'status', 'average', 'roads', 'water', 'health', 'education', 'jobs', 'corruption', 'availability', 'hasComment', 'demo'],
    rows: s => (s.ratings || []).map(r => {
      const sc = r.scores || {}, vals = Object.values(sc).map(Number).filter(Number.isFinite);
      return { date: date(r.createdAt), financialYear: r.fy || fy(r.createdAt), office: r.office, leader: r.leader, county: r.county, constituency: r.constituency || '', ward: r.ward || '', area: r.area || '', status: r.voteStatus || r.ratingStatus || '', average: vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length * 10) / 10 : '',
        roads: sc.roads ?? '', water: sc.water ?? '', health: sc.health ?? '', education: sc.education ?? '', jobs: sc.jobs ?? '', corruption: sc.corruption ?? '', availability: sc.availability ?? '', hasComment: r.comment ? 'yes' : 'no', demo: r.demo || r.demoFixture ? 'yes' : 'no' };
    })
  },
  problems: {
    label: 'Problem reports', from: 'Report a problem (/problems)', note: 'No reporter key or exact location.',
    columns: ['id', 'date', 'category', 'county', 'constituency', 'ward', 'place', 'description', 'status', 'office', 'emailedOn', 'fixedOn', 'daysToFix', 'confirmedBy', 'disputes', 'hasPhoto', 'demo'],
    rows: s => (s.problems || []).map(p => { const o = (s.offices || []).find(x => x.id === (p.fixedOfficeId || p.officeId)); return {
      id: p.id, date: date(p.createdAt), category: Problems.CATEGORIES[p.category]?.label || p.category, county: p.county, constituency: p.constituency, ward: p.ward, place: p.place, description: p.description, status: Problems.STATUS[p.status] || p.status,
      office: o?.name || '', emailedOn: date(p.notifiedAt), fixedOn: date(p.fixedAt), daysToFix: p.fixedAt && p.notifiedAt ? Math.round((Date.parse(p.fixedAt) - Date.parse(p.notifiedAt)) / 864e5 * 10) / 10 : '', confirmedBy: p.confirmedBy || '', disputes: p.disputes || 0, hasPhoto: p.photo ? 'yes' : 'no', demo: p.demo ? 'yes' : 'no' }; })
  },
  requests: {
    label: 'Information requests', from: 'Ask for documents (/requests)', note: 'No requester key.',
    columns: ['id', 'date', 'subject', 'details', 'office', 'status', 'urgent', 'sentOn', 'dueOn', 'decidedOn', 'extensionDays', 'requesterSays', 'demo'],
    rows: (s, now) => (s.requests || []).map(r => { const v = Requests.publicRequest(r, s.offices || [], now); return {
      id: r.id, date: date(r.createdAt), subject: r.subject, details: r.details, office: v.office?.name || v.transferredFrom?.name || '', status: v.statusLabel, urgent: r.urgent ? 'yes' : 'no', sentOn: date(v.sentAt), dueOn: date(v.dueAt), decidedOn: date(v.decidedAt), extensionDays: v.extensionDays, requesterSays: r.requesterVerdict || '', demo: r.demo ? 'yes' : 'no' }; })
  },
  checks: {
    label: 'Resident project checks', from: 'Verify this project (/money)', note: 'No location, no sender.',
    columns: ['id', 'date', 'project', 'place', 'fund', 'observation', 'note', 'review', 'verifiedResident', 'demo'],
    rows: s => (s.projectChecks || []).map(c => { const t = Checks.findTarget(s, c.budgetId, c.itemId); return {
      id: c.id, date: date(c.createdAt), project: t?.title || `${c.budgetId}:${c.itemId}`, place: t?.place || '', fund: t?.fund || '', observation: Checks.OBSERVATIONS[c.observation] || c.observation, note: c.review === 'published' ? c.note : '', review: c.review, verifiedResident: c.verifiedResident ? 'yes' : 'no', demo: c.demo ? 'yes' : 'no' }; })
  },
  budgets: {
    label: 'County and NG-CDF budgets', from: 'Admin budget editor and official sources', note: 'One row per budget. Blank released/spent means not yet published by the source.',
    columns: ['id', 'financialYear', 'level', 'county', 'area', 'name', 'office', 'leader', 'allocated', 'released', 'spent', 'items', 'itemsPaid', 'questionsAsked', 'source', 'sourcePage', 'demo'],
    rows: s => (s.budgets || []).map(b => ({ id: b.id, financialYear: b.fy, level: b.level, county: b.county, area: b.area, name: b.name, office: b.office, leader: b.leader, allocated: b.allocated ?? '', released: b.released ?? '', spent: b.spent ?? '',
      items: (b.items || []).length, itemsPaid: (b.items || []).reduce((a, i) => a + (Number(i.paid) || 0), 0), questionsAsked: (s.budgetQuestions || []).filter(q => q.budgetId === b.id).length, source: b.source?.url || '', sourcePage: b.source?.locator || '', demo: b.demo ? 'yes' : 'no' }))
  },
  budgetItems: {
    label: 'Budget items (what money paid for)', from: 'Admin budget editor and official sources', note: 'One row per project or purchase.',
    columns: ['budgetId', 'financialYear', 'county', 'area', 'item', 'kind', 'category', 'amount', 'paid', 'status', 'note', 'residentChecks', 'demo'],
    rows: s => (s.budgets || []).flatMap(b => (b.items || []).map(i => ({ budgetId: b.id, financialYear: b.fy, county: b.county, area: b.area, item: i.title, kind: i.kind, category: i.category, amount: i.amount ?? '', paid: i.paid ?? '', status: i.status, note: i.note || '',
      residentChecks: (s.projectChecks || []).filter(c => c.budgetId === b.id && c.itemId === i.id && c.review === 'published').length, demo: b.demo ? 'yes' : 'no' })))
  },
  national: {
    label: 'National budget projects', from: 'Admin national import', note: '',
    columns: ['id', 'financialYear', 'project', 'ministry', 'sector', 'counties', 'status', 'allocated', 'released', 'spent', 'pendingBills', 'auditFlagged', 'source', 'demo'],
    rows: s => (s.nationalProjects || []).map(p => ({ id: p.id, financialYear: p.fy, project: p.project, ministry: p.ministry, sector: p.sector, counties: (p.counties || []).join('; '), status: p.status, allocated: p.allocated, released: p.released, spent: p.spent, pendingBills: p.pendingBills || 0,
      auditFlagged: (p.audit || []).reduce((a, f) => a + (Number(f.amount) || 0), 0), source: p.sources?.[0]?.url || '', demo: p.demo ? 'yes' : 'no' }))
  },
  offices: {
    label: 'Office contacts', from: 'Admin office contacts', note: 'No reply links.',
    columns: ['id', 'name', 'level', 'county', 'constituency', 'email', 'handles', 'active', 'source', 'problemsSent', 'problemsFixed', 'requestsSent', 'requestsAnswered', 'requestsOverdue', 'demo'],
    rows: (s, now) => (s.offices || []).map(o => { const p = Problems.officeStats(o, s.problems || [], now), r = Requests.officeStats(o, s.requests || [], now); return {
      id: o.id, name: o.name, level: o.level, county: o.county, constituency: o.constituency || '', email: o.email, handles: (o.covers || []).join('; '), active: o.active === false ? 'no' : 'yes', source: o.sourceUrl,
      problemsSent: p.told, problemsFixed: p.fixed, requestsSent: r.sent, requestsAnswered: r.answered, requestsOverdue: r.overdue, demo: o.demo ? 'yes' : 'no' }; })
  },
  leaders: {
    label: 'Leaders directory', from: 'Official sources (Parliament, county sites) and admin imports', note: '',
    columns: ['office', 'name', 'county', 'area', 'source', 'demo'],
    rows: s => (s.leaderDirectory || []).map(l => ({ office: l.office, name: l.name, county: l.county, area: l.area, source: l.source?.url || '', demo: l.demo ? 'yes' : 'no' }))
  },
  audit: {
    label: 'Admin and system activity log', from: 'Every publish, review and import', note: 'Who did what, and when.',
    columns: ['date', 'time', 'action', 'actor', 'subject'],
    rows: s => (s.audit || []).map(a => ({ date: date(a.at), time: String(a.at || '').slice(11, 19), action: a.action, actor: a.actor, subject: typeof a.subject === 'string' ? a.subject : '' }))
  }
};

/** Filters rows: exact match on chosen fields, a date range, and a text search across all columns. */
export function query(state, name, { filters = {}, from = '', to = '', q = '', groupBy = '', limit = 200, now = new Date() } = {}) {
  const ds = DATASETS[name]; if (!ds) return { error: 'Unknown dataset.' };
  let rows = ds.rows(state, now);
  for (const [k, v] of Object.entries(filters)) if (v !== '' && v != null && ds.columns.includes(k)) rows = rows.filter(r => String(r[k] ?? '') === String(v));
  const dateCol = ds.columns.includes('date') ? 'date' : ds.columns.includes('sentOn') ? 'sentOn' : null;
  if (dateCol && from) rows = rows.filter(r => r[dateCol] && r[dateCol] >= from);
  if (dateCol && to) rows = rows.filter(r => r[dateCol] && r[dateCol] <= to);
  const needle = String(q || '').trim().toLowerCase();
  if (needle) rows = rows.filter(r => ds.columns.some(c => String(r[c] ?? '').toLowerCase().includes(needle)));
  // Values available for each filterable column (few distinct values), so the page can offer dropdowns.
  const all = ds.rows(state, now);
  const options = Object.fromEntries(ds.columns.map(c => [c, [...new Set(all.map(r => String(r[c] ?? '')).filter(Boolean))]]).filter(([, v]) => v.length > 0 && v.length <= 60).map(([c, v]) => [c, v.sort()]));
  let groups = null;
  if (groupBy && ds.columns.includes(groupBy)) {
    const m = new Map(); for (const r of rows) { const k = String(r[groupBy] ?? '') || '(blank)'; m.set(k, (m.get(k) || 0) + 1); }
    groups = [...m].sort((a, b) => b[1] - a[1]).map(([value, count]) => ({ value, count }));
  }
  return { dataset: name, label: ds.label, from: ds.from, note: ds.note, columns: ds.columns, total: rows.length, rows: limit ? rows.slice(0, limit) : rows, options, groups };
}

/** CSV with spreadsheet-formula protection. */
export function toCsv(columns, rows) {
  const cell = v => { let t = String(v ?? ''); if (/^[=+@\-\t\r]/.test(t)) t = `'${t}`; return `"${t.replace(/"/g, '""')}"`; };
  return [columns.join(','), ...rows.map(r => columns.map(c => cell(r[c])).join(','))].join('\r\n');
}
