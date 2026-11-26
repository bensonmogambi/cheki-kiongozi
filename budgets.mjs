// Cheki Kiongozi · budget follow-up ("money trail").
// For each county budget or NG-CDF allocation: the whole amount, what was released and
// spent, which projects and purchases it paid for, and the part not yet traced to any
// published item. Residents can ask where it went; question text stays private until reviewed.

const sum = list => list.reduce((a, b) => a + (Number(b) || 0), 0);
export const ITEM_STATUS = {
  completed: 'Completed', ongoing: 'Ongoing', stalled: 'Stalled', not_started: 'Not started',
  paid_not_delivered: 'Paid, not delivered', delivered: 'Delivered', unreported: 'Progress not yet reported'
};
const FLAGGED = new Set(['stalled', 'not_started', 'paid_not_delivered']);

/** Derived figures for one budget. */
export function summarise(budget, questions = []) {
  const items = budget.items || [];
  const traced = sum(items.map(i => i.paid));
  // A figure the source has not published stays null ("not published yet"), never 0.
  const known = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
  const allocated = Number(budget.allocated) || 0;
  const spent = known(budget.spent) ? Number(budget.spent) : null, released = known(budget.released) ? Number(budget.released) : null;
  const untraced = spent == null ? null : Math.max(0, spent - traced);
  const unspent = spent == null ? null : Math.max(0, allocated - spent);
  const flaggedItems = items.filter(i => FLAGGED.has(i.status));
  const qs = questions.filter(q => q.budgetId === budget.id);
  return {
    id:budget.id, fy:budget.fy, level:budget.level, office:budget.office, leader:budget.leader, county:budget.county, area:budget.area,
    name:budget.name, fundName:budget.fundName, source:budget.source, demo:Boolean(budget.demo), real:Boolean(budget.real), facts:budget.facts || [], checkedOn:budget.checkedOn || null,
    allocated, released, spent, traced, untraced, unspent, notReleased:released == null ? null : Math.max(0, allocated - released),
    absorption:allocated && spent != null ? Math.round(spent / allocated * 100) : null,
    flaggedCount:flaggedItems.length, flaggedPaid:sum(flaggedItems.map(i => i.paid)),
    itemCount:items.length, questions:qs.length
  };
}
export function detail(budget, questions = []) {
  const qs = questions.filter(q => q.budgetId === budget.id);
  return {
    ...summarise(budget, questions),
    items:(budget.items || []).map(i => ({ ...i, statusLabel:ITEM_STATUS[i.status] || i.status, flagged:FLAGGED.has(i.status), questions:qs.filter(q => q.itemId === i.id).length })),
    untracedQuestions:qs.filter(q => q.itemId === 'untraced').length,
    unspentQuestions:qs.filter(q => q.itemId === 'unspent').length,
    answers:qs.filter(q => q.status === 'answered' && q.answer).map(q => ({ itemId:q.itemId, question:q.question, answer:q.answer, answeredBy:q.answeredBy, answeredAt:q.answeredAt }))
  };
}

/** Demo budgets. Every figure is fictional and labelled DEMO ONLY. */
export function demoBudgets(fy) {
  const src = { label:'Cheki Kiongozi demo fixture', url:'https://example.org/demo-fixture', locator:'Sample table' };
  const item = (id, title, category, kind, amount, paid, status, note = '') => ({ id, title, category, kind, amount, paid, status, note });
  return [
    { id:'demo-budget-nakuru-county', demo:true, fy, level:'county', office:'Governor', leader:'DEMO ONLY — Sample County Governor', county:'Nakuru', area:'Nakuru County', name:'Nakuru County development budget', fundName:'County development budget', allocated:9200000000, released:7400000000, spent:5100000000, source:src, items:[
      item('nk-roads', 'County roads programme (tarmac and murram)', 'roads', 'project', 1800000000, 1600000000, 'ongoing'),
      item('nk-equip', 'Medical equipment for Level 4 hospitals', 'health', 'purchase', 420000000, 420000000, 'paid_not_delivered', 'Paid in full; delivery not confirmed in published records.'),
      item('nk-bore', '30 community boreholes', 'water', 'project', 260000000, 140000000, 'ongoing'),
      item('nk-ecde', 'ECDE classrooms', 'education', 'project', 180000000, 175000000, 'completed'),
      item('nk-amb', '12 county ambulances', 'health', 'purchase', 96000000, 96000000, 'delivered'),
      item('nk-mkt', 'Modern market stalls', 'jobs', 'project', 310000000, 60000000, 'stalled')
    ] },
    { id:'demo-budget-njoro-ngcdf', demo:true, fy, level:'ng-cdf', office:'MP', leader:'DEMO ONLY — Sample Constituency MP', county:'Nakuru', area:'Njoro', name:'Njoro NG-CDF allocation', fundName:'NG-CDF', allocated:137000000, released:110000000, spent:92000000, source:src, items:[
      item('nj-class', 'Classrooms in 6 primary schools', 'education', 'project', 26000000, 24000000, 'completed'),
      item('nj-burs', 'Secondary school bursaries', 'education', 'project', 40000000, 40000000, 'completed'),
      item('nj-tank', 'School water tanks', 'water', 'purchase', 4000000, 4000000, 'delivered'),
      item('nj-police', 'Police post', 'security', 'project', 8000000, 2000000, 'stalled'),
      item('nj-sport', 'Constituency sports ground', 'jobs', 'project', 6000000, 6000000, 'not_started', 'Paid in full; work not started per published records.')
    ] },
    { id:'demo-budget-kisumu-county', demo:true, fy, level:'county', office:'Governor', leader:'DEMO ONLY — Sample Lakeside Governor', county:'Kisumu', area:'Kisumu County', name:'Kisumu County development budget', fundName:'County development budget', allocated:7800000000, released:6100000000, spent:4400000000, source:src, items:[
      item('ks-water', 'Water and sanitation programme', 'water', 'project', 300000000, 270000000, 'ongoing'),
      item('ks-roads', 'Urban roads upgrade', 'roads', 'project', 900000000, 850000000, 'completed'),
      item('ks-hosp', 'County referral hospital wing', 'health', 'project', 1500000000, 1100000000, 'ongoing'),
      item('ks-drugs', 'Essential medicines', 'health', 'purchase', 600000000, 600000000, 'delivered'),
      item('ks-youth', 'Youth enterprise fund', 'jobs', 'project', 200000000, 90000000, 'stalled')
    ] },
    { id:'demo-budget-kisumu-central-ngcdf', demo:true, fy, level:'ng-cdf', office:'MP', leader:'DEMO ONLY — Sample City MP', county:'Kisumu', area:'Kisumu Central', name:'Kisumu Central NG-CDF allocation', fundName:'NG-CDF', allocated:137000000, released:120000000, spent:118000000, source:src, items:[
      item('kc-class', 'Classrooms and laboratories', 'education', 'project', 31000000, 31000000, 'completed'),
      item('kc-burs', 'Secondary school bursaries', 'education', 'project', 52000000, 52000000, 'completed'),
      item('kc-tank', 'Water tanks for schools', 'water', 'purchase', 6000000, 6000000, 'delivered'),
      item('kc-hall', 'Community hall', 'jobs', 'project', 23000000, 23000000, 'completed')
    ] }
  ];
}
