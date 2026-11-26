// Cheki Kiongozi · effective programs: county and NG-CDF programs that work and should
// continue under the next administration. A program is shown publicly only when it passes
// every published test below, so "effective" is never one person's opinion.

export const CATEGORY_LABEL = { roads:'Roads & transport', water:'Water & sanitation', health:'Health', education:'Education & bursaries', jobs:'Jobs & youth', other:'Other' };
export const MIN_RESIDENT_SCORE = 6;

/**
 * @param {object} p        program record
 * @param {number|null} residentScore  residents' average for this service in this area (null if too few scores)
 */
export function evaluate(p, residentScore) {
  const outcomes = (p.outcomes || []).filter(o => o.metric && Number.isFinite(Number(o.before)) && Number.isFinite(Number(o.after)));
  const improved = outcomes.filter(o => (o.higherIsBetter === false ? Number(o.after) < Number(o.before) : Number(o.after) > Number(o.before)) && /^https:\/\//.test(o.sourceUrl || p.source?.url || ''));
  const tests = [
    { id:'delivered', label:'Delivered and running', pass:['running', 'completed'].includes(p.status) },
    { id:'results', label:'Measured results improved', pass:improved.length > 0, detail:improved[0] ? `${improved[0].metric}: ${improved[0].before}${improved[0].unit || ''} → ${improved[0].after}${improved[0].unit || ''}` : 'No sourced before/after result yet' },
    { id:'residents', label:`Residents rate this service ${MIN_RESIDENT_SCORE}/10 or higher`, pass:residentScore === null || residentScore >= MIN_RESIDENT_SCORE, detail:residentScore === null ? 'Not enough resident scores yet' : `${residentScore.toFixed(1)}/10 from residents` },
    { id:'sourced', label:'Official source', pass:/^https:\/\//.test(p.source?.url || '') }
  ];
  return { tests, effective:tests.every(t => t.pass), residentScore, improved };
}

export function demoPrograms() {
  const src = { label:'Cheki Kiongozi demo fixture', url:'https://example.org/demo-fixture' };
  const o = (metric, before, after, unit = '', higherIsBetter = true) => ({ metric, before, after, unit, higherIsBetter, sourceUrl:src.url });
  return [
    { id:'demo-prog-nakuru-maternal', demo:true, name:'Community health promoters & free maternity', level:'county', office:'Governor', county:'Nakuru', area:'Nakuru County', category:'health', startedFy:'2023/24', status:'running', spentKES:310000000,
      description:'Paid community health promoters follow up mothers and children at home; delivery at county facilities is free.', outcomes:[o('Births at a health facility', 58, 83, '%'), o('Under-5 clinic visits missed', 31, 12, '%', false)], source:src },
    { id:'demo-prog-njoro-bursary', demo:true, name:'Secondary school bursary scheme', level:'ng-cdf', office:'MP', county:'Nakuru', area:'Njoro', category:'education', startedFy:'2022/23', status:'running', spentKES:40000000,
      description:'Need-based bursaries paid directly to schools each term.', outcomes:[o('Primary-to-secondary transition', 62, 88, '%')], source:src },
    { id:'demo-prog-kisumu-medicines', demo:true, name:'Essential medicines supply', level:'county', office:'Governor', county:'Kisumu', area:'Kisumu County', category:'health', startedFy:'2023/24', status:'running', spentKES:600000000,
      description:'Pooled purchasing and monthly restocking of essential medicines for all county facilities.', outcomes:[o('Facilities reporting stock-outs', 40, 9, '%', false)], source:src },
    { id:'demo-prog-kisumu-central-classrooms', demo:true, name:'Classrooms & science labs', level:'ng-cdf', office:'MP', county:'Kisumu', area:'Kisumu Central', category:'education', startedFy:'2021/22', status:'completed', spentKES:31000000,
      description:'New classrooms and laboratories in five public secondary schools.', outcomes:[o('Average class size', 72, 46, ' pupils', false)], source:src },
    { id:'demo-prog-nakuru-markets', demo:true, name:'Modern market stalls', level:'county', office:'Governor', county:'Nakuru', area:'Nakuru County', category:'jobs', startedFy:'2024/25', status:'stalled', spentKES:60000000,
      description:'Market upgrade programme (stalled — shown here to illustrate a program that does not pass the tests).', outcomes:[], source:src }
  ];
}
