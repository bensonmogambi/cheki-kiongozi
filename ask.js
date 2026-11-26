// "Ask Kiongozi" — interactive civic guide on the landing page.
// Sends the question to /api/guide (Claude when configured, built-in guide otherwise),
// types the answer out, and links each responsible office straight to the scoring flow.
(() => {
  'use strict';
  const form = document.getElementById('askForm');
  if (!form) return;
  const input = document.getElementById('askInput');
  const thread = document.getElementById('askThread');
  const button = form.querySelector('button[type="submit"]');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const OFFICE_LABEL = { 'Woman Representative': 'Woman Rep', 'NG-CDF Fund Manager': 'NG-CDF Manager' };
  const SCORABLE = ['Governor', 'Senator', 'MP', 'Woman Representative', 'MCA', 'CEC', 'Chief Officer', 'Ward Administrator', 'NG-CDF Fund Manager'];
  let busy = false;

  fetch('/api/guide/status').then(r => r.ok ? r.json() : null).then(s => {
    const badge = document.getElementById('askMode');
    if (badge && s) badge.textContent = s.ai ? 'AI-powered' : 'Built-in guide';
  }).catch(() => {});

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const scrollDown = () => { thread.scrollTop = thread.scrollHeight; };

  async function typeOut(node, text) {
    if (reduceMotion) { node.textContent = text; return; }
    const words = text.split(/(\s+)/);
    for (let i = 0; i < words.length; i++) {
      node.textContent += words[i];
      if (i % 2 === 0) { scrollDown(); await new Promise(r => setTimeout(r, 18)); }
    }
  }

  async function ask(question) {
    question = question.trim();
    if (busy || question.length < 3) return;
    busy = true; button.disabled = true; input.value = '';
    thread.append(el('div', 'ask-msg from-user', question));
    const bot = el('div', 'ask-msg from-bot');
    const typing = el('span', 'ask-typing'); typing.setAttribute('aria-label', 'Thinking'); typing.append(el('i'), el('i'), el('i'));
    bot.append(typing); thread.append(bot); scrollDown();

    let data;
    try {
      const response = await fetch('/api/guide', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question }) });
      data = await response.json();
      if (!response.ok) data = { answer: data.error || 'Please try again in a moment.', offices: [], follow_ups: [] };
    } catch {
      data = { answer: 'I couldn’t reach the guide. Check your connection and try again.', offices: [], follow_ups: [] };
    }

    typing.remove();
    if (data.source) bot.append(el('span', 'ask-source', data.source === 'ai' ? (data.links?.length ? '✳ AI answer · live data' : '✳ AI answer') : data.source === 'live' ? '● Live data' : '✓ Built-in guide'));
    const text = el('p', 'ask-text'); bot.append(text);
    await typeOut(text, data.answer || '');

    const offices = (data.offices || []).filter(o => SCORABLE.includes(o));
    if (offices.length) {
      const row = el('div', 'ask-offices');
      row.append(el('span', 'ask-offices-label', 'Responsible — score them:'));
      for (const office of offices) {
        const a = el('a', 'ask-office', `Score your ${OFFICE_LABEL[office] || office} →`);
        a.href = `vote.html?office=${encodeURIComponent(office)}#score`;
        row.append(a);
      }
      bot.append(row);
    }
    // A problem someone can report: offer to send it to the office responsible.
    const REPORTABLE = [[/pothole|road|drainage|culvert|murram|tarmac/i, 'roads'], [/street ?light|dark (street|road)|lights? (are )?out/i, 'lights'], [/water|tap|borehole|sewage|sewer/i, 'water'], [/garbage|rubbish|waste|dump/i, 'waste'], [/dispensary|health cent|clinic|hospital|drugs|medicine/i, 'health'], [/market/i, 'market'], [/ecde|nursery/i, 'ecde'], [/classroom|school (building|roof)|leaking roof/i, 'school']];
    const hit = REPORTABLE.find(([re]) => re.test(question));
    if (hit) {
      const row = el('div', 'ask-links');
      const a = el('a', 'ask-link ask-report', 'Report this problem to the office →'); a.href = `problems.html?report&category=${hit[1]}`;
      row.append(a); bot.append(row);
    }
    if (data.links?.length) {
      const row = el('div', 'ask-links');
      for (const link of data.links.slice(0, 3)) { const a = el('a', 'ask-link', `${link.label} →`); a.href = link.href; row.append(a); }
      bot.append(row);
    }
    const follow = (data.follow_ups || []).slice(0, 3);
    if (follow.length) {
      const row = el('div', 'ask-follow');
      for (const q of follow) { const b = el('button', 'ask-chip small', q); b.type = 'button'; b.addEventListener('click', () => ask(q)); row.append(b); }
      bot.append(row);
    }
    scrollDown();
    busy = false; button.disabled = false;
  }

  form.addEventListener('submit', e => { e.preventDefault(); ask(input.value); });
  document.querySelectorAll('[data-ask]').forEach(chip => chip.addEventListener('click', () => {
    ask(chip.dataset.ask);
    document.getElementById('askPanel')?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' });
  }));
})();
