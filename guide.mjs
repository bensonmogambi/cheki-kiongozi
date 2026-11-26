// Cheki Kiongozi · civic guide ("Ask Kiongozi").
// Answers plain-language questions about who is responsible for what in Kenya
// and points residents to the office they can score.
//
// Uses Claude when an Anthropic credential is configured (ANTHROPIC_API_KEY,
// ANTHROPIC_AUTH_TOKEN, or CK_AI_GUIDE=on with an `ant auth login` profile).
// Otherwise — or if the call fails — it answers from the built-in guide below,
// so the feature always works, including offline demos.
//
// Privacy: the guide never receives voter IDs, phone numbers or ratings.
// Questions are not stored. When Claude is enabled, the question text is sent
// to Anthropic's API to generate the answer.

import { searchLeaders, getBudgets, overview, answerFromData, getNational } from './livedata.mjs';

export const OFFICES = ['Governor', 'Senator', 'MP', 'Woman Representative', 'MCA', 'CEC', 'Chief Officer', 'Ward Administrator', 'NG-CDF Fund Manager'];

const MODEL = 'claude-opus-5-5';

const SYSTEM = `You are "Ask Kiongozi", the civic guide on Cheki Kiongozi, a non-partisan Kenyan website where residents score their leaders.

Your job: explain in plain language who is responsible for public services in Kenya, what each elected office does, how public money flows (county budgets, NG-CDF, NGAAF, Auditor-General, Controller of Budget), and how residents can take part (public participation, county budget hearings, petitions, scoring leaders on this site).

Rules:
- Ground answers in Kenya's Constitution (2010) and devolution: the Fourth Schedule splits functions between national and county governments.
- Be non-partisan. Never praise or attack a named politician, party or tribe, never tell people who to vote for, and never state allegations about a named person as fact.
- If a question is about a specific named leader's performance, say you can't judge individuals and suggest the resident score them and check sourced public records.
- Do not ask for or accept ID numbers, phone numbers or other personal data.
- If the question is outside Kenyan civic life, say briefly that you only help with civic questions.
- Reply in the same language as the question (English or Kiswahili). Keep "answer" to 2–4 short sentences a secondary-school student understands.
- "offices" lists the elected or county offices most responsible for the issue, most responsible first, chosen only from: ${OFFICES.join(', ')}. Use an empty list if none apply.
- "follow_ups" gives 2 short related questions the resident might ask next.`;

const SCHEMA = {
  type: 'object',
  properties: {
    answer: { type: 'string' },
    offices: { type: 'array', items: { type: 'string', enum: OFFICES } },
    follow_ups: { type: 'array', items: { type: 'string' } }
  },
  required: ['answer', 'offices', 'follow_ups'],
  additionalProperties: false
};

/* ------------------------------------------------------------------ built-in guide */
const TOPICS = [
  { match: /\b(road|roads|pothole|potholes|barabara|street ?light|bridge|drainage|matatu|boda|transport)\b/i,
    answer: 'Most local, feeder and urban roads are a county function, run by the Governor’s administration; your MCA approves the county budget and pushes for ward road projects. Big highways belong to national agencies (KeNHA, KURA, KeRRA), not the county.',
    offices: ['Governor', 'MCA'], follow_ups: ['How can I find my county’s road budget?', 'What does an MCA do?'] },
  { match: /\b(water|maji|borehole|sewer|sewage|sanitation|tap|taps|dam)\b/i,
    answer: 'Water supply and sanitation are devolved: the Governor’s administration and its county water company are responsible, and your MCA oversees the spending and can push for ward projects such as boreholes.',
    offices: ['Governor', 'MCA'], follow_ups: ['Who checks how county money is spent?', 'What does an MCA do?'] },
  { match: /\b(health|hospital|clinic|dispensary|afya|dawa|medicine|drugs|doctor|nurse|maternity)\b/i,
    answer: 'County health services — dispensaries, health centres and county hospitals — are run by the Governor’s administration through the County Executive for health. National referral hospitals such as KNH are run by the national government.',
    offices: ['Governor', 'CEC', 'MCA'], follow_ups: ['What is a CEC?', 'How do I attend a county budget hearing?'] },
  { match: /\b(school|schools|bursary|bursaries|elimu|ecde|classroom|polytechnic|fees|teacher|teachers)\b/i,
    answer: 'It depends on the level. Early childhood (ECDE) and village polytechnics are county functions, so the Governor is responsible. Primary and secondary schools are national, but your MP’s NG-CDF often funds classrooms and bursaries, and counties and the Woman Rep’s NGAAF also give bursaries.',
    offices: ['MP', 'Governor', 'NG-CDF Fund Manager', 'Woman Representative'], follow_ups: ['What is NG-CDF?', 'How do I apply for a bursary?'] },
  { match: /\b(job|jobs|youth|vijana|kazi|unemployment|business|market|traders|hustler)\b/i,
    answer: 'Jobs cut across offices. Counties handle trade licensing, markets and county youth programmes (Governor), the Woman Rep’s NGAAF funds women, youth and disability groups, and the MP can direct some NG-CDF support. Your MCA can push for ward-level programmes.',
    offices: ['Governor', 'Woman Representative', 'MP', 'MCA'], follow_ups: ['What is NGAAF?', 'What does a Woman Rep do?'] },
  { match: /\b(corrupt|corruption|ufisadi|audit|auditor|stolen|theft|budget|money|pesa|controller)\b/i,
    answer: 'The Auditor-General audits how public money was used and the Controller of Budget approves withdrawals. Your Senator oversees county funds, and your MCA oversees the county executive. On this site, money records only appear with an official source — a gap is not proof of theft.',
    offices: ['Senator', 'MCA', 'Governor'], follow_ups: ['What does a Senator do?', 'Where can I read audit reports?'] },
  { match: /\b(finance bill|maandamano|protest|protests|gen ?z|june 2024|reject|participation|petition)\b/i,
    answer: 'The Constitution requires public participation: Parliament and county assemblies must let residents comment on bills and budgets. In June 2024, young Kenyans protested the Finance Bill 2024 and it was withdrawn. You can send memoranda, attend county budget hearings, petition your assembly, and score your leaders here.',
    offices: ['MP', 'MCA', 'Senator'], follow_ups: ['How do I attend a county budget hearing?', 'What does an MP do?'] },
  { match: /\b(mca|ward rep|member of county assembly|diwani)\b/i,
    answer: 'Your MCA represents your ward in the County Assembly. They make county laws, approve the county budget and oversee the Governor’s administration. They don’t spend money directly, but they decide and check how it is spent.',
    offices: ['MCA'], follow_ups: ['Who fixes my road?', 'What does a Governor do?'] },
  { match: /\b(governor|gavana|county executive)\b/i,
    answer: 'The Governor heads the county executive and delivers devolved services: county health, local roads, water, early childhood education, agriculture, trade and markets. The County Assembly (MCAs) and the Senate oversee the Governor.',
    offices: ['Governor'], follow_ups: ['What is a CEC?', 'Who checks how county money is spent?'] },
  { match: /\b(senator|seneta|senate)\b/i,
    answer: 'Your Senator represents the county in the Senate, shares out national revenue between counties, and oversees how county money is used. A Senator does not run county projects.',
    offices: ['Senator'], follow_ups: ['Who checks how county money is spent?', 'What does a Governor do?'] },
  { match: /\b(mp|member of parliament|mbunge|ng-?cdf|cdf)\b/i,
    answer: 'Your MP represents the constituency in the National Assembly, makes national laws, approves the national budget and oversees national government. NG-CDF is a national fund for constituency projects such as classrooms and bursaries, managed by a committee and a Fund Manager.',
    offices: ['MP', 'NG-CDF Fund Manager'], follow_ups: ['What can NG-CDF fund?', 'Who fixes my road?'] },
  { match: /\b(woman rep|women rep|woman representative|ngaaf)\b/i,
    answer: 'The Woman Representative is elected county-wide to the National Assembly and manages the National Government Affirmative Action Fund (NGAAF) for women, youth, persons with disability and vulnerable groups.',
    offices: ['Woman Representative'], follow_ups: ['What does an MP do?', 'Who helps with youth jobs?'] },
  { match: /\b(cec|chief officer|ward administrator)\b/i,
    answer: 'County Executive Committee Members (CECs) are like county ministers, each running a department such as health or roads. Chief Officers manage the department day to day, and Ward Administrators coordinate county services in each ward.',
    offices: ['CEC', 'Chief Officer', 'Ward Administrator'], follow_ups: ['What does a Governor do?', 'Who fixes my road?'] },
  { match: /\b(score|scoring|grade|rate|rating|vote|how does this work|how it works)\b/i,
    answer: 'Pick a leader, answer seven 1–10 questions (skip any you can’t judge) and confirm you are a resident. Your score stays private; public grades only appear once enough residents have scored and their scores have been reviewed.',
    offices: [], follow_ups: ['Who fixes my road?', 'What does an MCA do?'] }
];

const DEFAULT = {
  answer: 'I can explain who is responsible for roads, water, health, schools, jobs and public money in Kenya, and what each leader does. Try asking about a problem where you live — for example, “Who fixes the potholes on my road?”',
  offices: [], follow_ups: ['Who fixes my road?', 'What does an MCA do?']
};

export function guideAnswer(question, snap, counties = []) {
  if (snap) { const live = answerFromData(question, snap, counties); if (live) return live; }
  const topic = TOPICS.find(t => t.match.test(question)) || DEFAULT;
  return { answer: topic.answer, offices: topic.offices, follow_ups: topic.follow_ups, links: [], source: 'guide' };
}

/* ------------------------------------------------------------------ tools over live data */
const TOOLS = [
  { name: 'search_leaders', description: 'Look up leaders on Cheki Kiongozi with their published resident score (0-10), letter grade, number of verified residents, category scores and the services residents want them to focus on next. Filter by county or area (constituency/ward), office, or part of the name. Use for any question about how a specific leader or office is rated.', strict: true,
    input_schema: { type: 'object', properties: { county: { type: 'string', description: 'County or area name, e.g. Nakuru or Njoro. Empty string for any.' }, office: { type: 'string', enum: ['', ...OFFICES] }, name: { type: 'string', description: 'Part of the leader name. Empty string for any.' } }, required: ['county', 'office', 'name'], additionalProperties: false } },
  { name: 'get_budgets', description: 'Look up published county budgets and NG-CDF allocations: amount allocated, spent, the part traced to published projects and purchases, the part spent but not yet traced, the part not spent, and items that are stalled, not started or paid but not delivered. Use for any question about money, budgets, CDF, spending or where money went.', strict: true,
    input_schema: { type: 'object', properties: { county: { type: 'string', description: 'County name or empty string.' }, area: { type: 'string', description: 'Constituency/area name or empty string.' }, level: { type: 'string', enum: ['', 'county', 'ng-cdf'] } }, required: ['county', 'area', 'level'], additionalProperties: false } },
  { name: 'get_national_projects', description: 'Look up national budget projects: ministry and accountable office, allocated/released/spent, pending bills, planned target vs delivered, and Auditor-General findings in the auditor’s own categories (unsupported, irregular, unaccounted-for, stalled, not in use) with report pages. Use for questions about the national budget, ministries or national projects.', strict: true,
    input_schema: { type: 'object', properties: { sector: { type: 'string', enum: ['', 'roads', 'health', 'education', 'water', 'energy', 'agriculture', 'housing', 'security', 'other'] }, query: { type: 'string', description: 'Words from the project or ministry name, or empty string.' } }, required: ['sector', 'query'], additionalProperties: false } },
  { name: 'get_national_budget', description: 'The whole national budget for the latest financial year: approved, spent and % spent; the split between debt repayment, salaries, running costs and development; revenue collected vs target; counts of budget speech promises delivered / partly / not delivered; the sector with the lowest spending rate; the ministry with the largest audit findings; and the year-on-year debt vs development shares. Use for questions about the overall budget, debt, revenue, the budget speech or trends.', strict: true,
    input_schema: { type: 'object', properties: {}, required: [], additionalProperties: false } },
  { name: 'platform_overview', description: 'Totals across the platform: verified residents, leaders graded, average score, lowest- and highest-rated services, highest- and lowest-scoring leaders.', strict: true,
    input_schema: { type: 'object', properties: {}, required: [], additionalProperties: false } }
];
function runTool(name, input, snap) {
  if (name === 'search_leaders') return searchLeaders(snap, input);
  if (name === 'get_budgets') return getBudgets(snap, input);
  if (name === 'get_national_projects') return getNational(snap, input);
  if (name === 'get_national_budget') return snap.nationalBudget || { note: 'No national budget year is published yet.' };
  if (name === 'platform_overview') return overview(snap);
  return { error: 'Unknown tool' };
}

/* ------------------------------------------------------------------ Claude */
let clientPromise = null;
export function aiEnabled() {
  if (process.env.CK_AI_GUIDE === 'off') return false;
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.CK_AI_GUIDE === 'on');
}
async function getClient() {
  clientPromise ||= import('@anthropic-ai/sdk').then(mod => ({ Anthropic: mod.default, client: new mod.default() }));
  return clientPromise;
}

export async function askGuide(question, snap = null, counties = []) {
  if (!aiEnabled()) return guideAnswer(question, snap, counties);
  let Anthropic;
  try {
    const sdk = await getClient();
    Anthropic = sdk.Anthropic;
    const messages = [{ role: 'user', content: question }];
    const links = [];
    const system = SYSTEM + (snap ? `\n\nYou can look up live Cheki Kiongozi data with the tools. For any question about a specific leader, a score, a ranking, a budget, CDF money or where money went, call a tool first and use only the figures it returns; never invent or estimate figures. Say "not yet traced in published records", never "stolen". ${snap.demo ? 'All data is DEMO sample data; say so when you quote figures.' : ''}` : '');
    let response;
    for (let turn = 0; turn < 4; turn++) {
      response = await sdk.client.beta.messages.create({
        model: MODEL,
        max_tokens: 4096,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
        system,
        ...(snap ? { tools: TOOLS } : {}),
        messages
      });
      if (response.stop_reason !== 'tool_use') break;
      messages.push({ role: 'assistant', content: response.content });
      const results = [];
      for (const block of response.content) {
        if (block.type !== 'tool_use') continue;
        const output = runTool(block.name, block.input || {}, snap);
        for (const row of Array.isArray(output) ? output.slice(0, 2) : []) if (row.href) links.push({ label: row.leader ? `${row.leader}’s scorecard` : `${row.name} money trail`, href: row.href });
        results.push({ type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(output).slice(0, 12000) });
      }
      messages.push({ role: 'user', content: results });
    }
    if (response.stop_reason === 'refusal' || response.stop_reason === 'max_tokens' || response.stop_reason === 'tool_use') return guideAnswer(question, snap, counties);
    const text = response.content.find(block => block.type === 'text')?.text;
    const data = JSON.parse(text);
    return {
      answer: String(data.answer).slice(0, 1200),
      offices: (data.offices || []).filter(o => OFFICES.includes(o)).slice(0, 4),
      follow_ups: (data.follow_ups || []).map(String).slice(0, 3),
      links: links.slice(0, 3),
      source: 'ai'
    };
  } catch (error) {
    if (Anthropic && error instanceof Anthropic.RateLimitError) console.warn('[guide] Claude rate limited; using built-in guide.');
    else if (Anthropic && error instanceof Anthropic.AuthenticationError) console.warn('[guide] Anthropic credential rejected; using built-in guide.');
    else if (Anthropic && error instanceof Anthropic.APIError) console.warn(`[guide] Claude API error ${error.status}; using built-in guide.`);
    else if (error instanceof SyntaxError) console.warn('[guide] Could not parse the AI answer; using built-in guide.');
    else console.warn('[guide] AI guide unavailable; using built-in guide.', error?.code || error?.message || '');
    return guideAnswer(question, snap, counties);
  }
}
