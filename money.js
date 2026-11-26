// Money trail: county budgets and NG-CDF allocations, what was spent, what it bought,
// what is not yet traced, and a way for residents to ask where it went.
(async () => {
  'use strict';
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const ksh = n => n == null ? 'Not published yet' : n >= 1e9 ? `KSh ${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1)}B` : n >= 1e6 ? `KSh ${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1)}M` : `KSh ${Math.round(n).toLocaleString()}`;
  const name = s => String(s || '').replace(/^DEMO ONLY — /, '');
  const STATUS = {
    completed:['good', '✓'], delivered:['good', '✓'], ongoing:['info', '•'],
    stalled:['serious', '!'], not_started:['warning', '▲'], paid_not_delivered:['serious', '!'], unreported:['info', '?']
  };
  const params = new URLSearchParams(location.search);
  let budgets = [];
  try { const r = await fetch('/api/budgets'); const data = await r.json(); budgets = data.budgets || []; $('moneyDemo').hidden = !data.demoMode; }
  catch { $('budgetList').replaceChildren(el('p', 'subtle', 'Could not load budgets.')); return; }

  for (const c of [...new Set(budgets.map(b => b.county))].sort()) $('mCounty').append(new Option(c, c));
  if (params.get('county')) $('mCounty').value = params.get('county');

  function bar(b) {
    const wrap = el('div', 'money-bar'); wrap.setAttribute('role', 'img');
    if (b.spent == null) { wrap.classList.add('is-unknown'); wrap.setAttribute('aria-label', `${ksh(b.allocated)} allocated; spending not published yet`); const s = el('i', 'seg-unknown'); s.style.width = '100%'; s.title = 'Spending not published yet'; wrap.append(s); return wrap; }
    wrap.setAttribute('aria-label', `${ksh(b.traced)} traced, ${ksh(b.untraced)} spent but not yet traced, ${ksh(b.unspent)} not spent, of ${ksh(b.allocated)} allocated`);
    const seg = (cls, v, label) => { if (!v) return; const s = el('i', cls); s.style.width = `${(v / b.allocated) * 100}%`; s.title = `${label}: ${ksh(v)}`; wrap.append(s); };
    seg('seg-traced', b.traced, 'Traced'); seg('seg-untraced', b.untraced, 'Spent, not yet traced'); seg('seg-unspent', b.unspent, 'Not spent');
    return wrap;
  }
  function figure(label, value, cls) { const d = el('div', `fig ${cls || ''}`); d.append(el('span', '', label), el('b', '', value)); return d; }

  function card(b) {
    const a = el('article', 'budget-card'); a.id = `b-${b.id}`;
    const head = el('div', 'budget-head');
    const who = el('div');
    who.append(el('span', 'board-office', `${b.level === 'ng-cdf' ? 'NG-CDF' : 'County budget'} · ${b.area} · FY ${b.fy}`), el('h3', '', name(b.name)), el('span', 'board-meta', `${b.office}: ${name(b.leader) || 'not listed'}${b.demo ? ' · demo' : ''}`));
    if (b.real) { const src = el('a', 'real-badge', 'Official source ↗'); src.href = b.source?.url || '#'; src.target = '_blank'; src.rel = 'noopener noreferrer'; src.title = `${b.source?.label || ''}${b.source?.locator ? ` · ${b.source.locator}` : ''}`; who.append(src); }
    const chips = el('div', 'budget-chips');
    if (b.flaggedCount) { const c = el('span', 'sig sig-serious'); c.append(el('i', '', '!'), document.createTextNode(`${b.flaggedCount} item${b.flaggedCount === 1 ? '' : 's'} flagged`)); chips.append(c); }
    if (b.questions) chips.append(el('span', 'tag', `${b.questions} question${b.questions === 1 ? '' : 's'} asked`));
    head.append(who, chips);
    const figs = el('div', 'budget-figs');
    if (b.spent == null) figs.append(figure('Allocated', ksh(b.allocated)), figure('Released', ksh(b.released)), figure('Spent', ksh(null)));
    else figs.append(figure('Allocated', ksh(b.allocated)), figure('Spent', `${ksh(b.spent)} · ${b.absorption}%`), figure('Traced', ksh(b.traced)), figure('Not yet traced', ksh(b.untraced), 'is-alert'), figure('Not spent', ksh(b.unspent)));
    const actions = el('div', 'budget-actions');
    const open = el('button', 'btn small', 'Open money trail'); open.type = 'button';
    const ask = el('button', 'btn secondary small', 'Ask where it went'); ask.type = 'button';
    ask.addEventListener('click', () => openAsk(b, b.spent == null ? { id:'general', title:'How this money was spent', paid:b.allocated } : { id:'untraced', title:'Spending not yet traced', paid:b.untraced }));
    const docs = el('a', 'btn secondary small', 'Request the documents'); docs.href = `requests.html?new&budgetId=${encodeURIComponent(b.id)}`;
    actions.append(open, ask, docs);
    const body = el('div', 'budget-body'); body.hidden = true;
    open.addEventListener('click', async () => {
      if (body.hidden && !body.dataset.loaded) await loadDetail(b, body);
      body.hidden = !body.hidden; open.textContent = body.hidden ? 'Open money trail' : 'Close money trail';
    });
    a.append(head, bar(b), figs, actions, body);
    return a;
  }

  async function loadDetail(b, body) {
    body.replaceChildren(el('p', 'subtle', 'Loading…'));
    let d; try { d = await (await fetch(`/api/budgets/${encodeURIComponent(b.id)}`)).json(); } catch { body.replaceChildren(el('p', 'subtle', 'Could not load this budget.')); return; }
    body.dataset.loaded = '1'; body.replaceChildren();
    if (d.facts?.length) {
      const fx = el('dl', 'budget-facts');
      for (const f of d.facts) {
        const dd = el('dd', '', f.value != null ? `KSh ${Number(f.value).toLocaleString()}` : f.text || '');
        if (f.url) { const l = el('a', 'fact-src', ` ${f.locator || 'Source'} ↗`); l.href = f.url; l.target = '_blank'; l.rel = 'noopener noreferrer'; dd.append(l); } else if (f.locator) dd.append(el('small', '', ` ${f.locator}`));
        fx.append(el('dt', '', f.label), dd);
      }
      body.append(fx);
    }
    // Gaps first: the part residents most want explained.
    const gaps = el('div', 'gap-grid');
    const gap = (title, amount, text, target, count) => {
      const g = el('div', 'gap');
      g.append(el('span', 'gap-label', title), el('b', '', ksh(amount)), el('p', '', text));
      const btn = el('button', 'btn small', 'Ask where it went'); btn.type = 'button';
      btn.addEventListener('click', () => openAsk(d, target));
      const row = el('div', 'gap-row'); row.append(btn); if (count) row.append(el('span', 'subtle', `${count} asked`));
      g.append(row); return g;
    };
    if (d.untraced) gaps.append(gap('Spent, not yet traced', d.untraced, 'Paid out, but not matched to any published project or purchase.', { id:'untraced', title:'Spending not yet traced', paid:d.untraced }, d.untracedQuestions));
    if (d.unspent) gaps.append(gap('Not spent', d.unspent, d.notReleased == null ? 'How much was released has not been published for this budget.' : `${ksh(d.notReleased)} was never released by Treasury.`, { id:'unspent', title:'Money not spent', paid:d.unspent }, d.unspentQuestions));
    body.append(gaps);

    const table = el('table', 'data-table'); const thead = el('thead'); const hr = el('tr');
    for (const h of ['What it paid for', 'Budget', 'Paid', 'Status', '']) { const th = el('th', h === 'Budget' || h === 'Paid' ? 'num' : '', h); hr.append(th); }
    thead.append(hr); const tbody = el('tbody');
    for (const i of d.items) {
      const tr = el('tr', i.flagged ? 'is-flagged' : '');
      const t = el('td'); t.append(el('b', '', i.title), el('small', '', ` ${i.kind === 'purchase' ? 'Purchase' : 'Project'}${i.note ? ` · ${i.note}` : ''}`));
      if (window.CKCheck) t.append(window.CKCheck.widget({ budgetId: d.id, itemId: i.id, title: i.title, place: [d.area, d.county].filter((v, k, a) => v && a.indexOf(v) === k).join(', ') }));
      const [cls, icon] = STATUS[i.status] || ['info', '•'];
      const st = el('td'); const chip = el('span', `sig sig-${cls}`); chip.append(el('i', '', icon), document.createTextNode(i.statusLabel)); st.append(chip);
      const act = el('td', 'num'); const btn = el('button', 'link-btn', i.questions ? `Ask (${i.questions})` : 'Ask'); btn.type = 'button';
      btn.addEventListener('click', () => openAsk(d, i)); act.append(btn);
      tr.append(t, el('td', 'num', i.amount == null ? '–' : ksh(i.amount)), el('td', 'num', i.paid == null ? 'Not reported' : ksh(i.paid)), st, act); tbody.append(tr);
    }
    table.append(thead, tbody);
    if (!d.items.length) { const tr = el('tr'); const td = el('td', 'subtle', 'No list of projects or purchases has been published for this money yet. Ask for it: use “Request the documents”.'); td.colSpan = 5; tr.append(td); tbody.append(tr); }
    const scroll = el('div', 'table-scroll'); scroll.append(table); body.append(scroll);
    if (d.answers?.length) {
      const ans = el('div', 'answers'); ans.append(el('h4', '', 'Replies from the office'));
      for (const a of d.answers) { const p = el('blockquote'); p.append(el('b', '', a.question), el('p', '', a.answer), el('small', '', `${a.answeredBy || 'Office'} · ${new Date(a.answeredAt).toLocaleDateString()}`)); ans.append(p); }
      body.append(ans);
    }
    if (d.source?.url) { const src = el('p', 'fine-print'); const link = el('a', '', `Source: ${d.source.label}${d.source.locator ? ` · ${d.source.locator}` : ''} ↗`); link.href = d.source.url; link.target = '_blank'; link.rel = 'noopener noreferrer'; src.append(link); body.append(src); }
  }

  // Ask modal.
  let asking = null;
  function openAsk(b, target) {
    asking = { budgetId:b.id, itemId:target.id };
    $('askTitle').textContent = target.id === 'untraced' ? `Where did ${ksh(target.paid)} go?` : target.id === 'unspent' ? `Why wasn’t ${ksh(target.paid)} used?` : `Ask about: ${target.title}`;
    $('askAbout').textContent = `${name(b.name)} · ${b.office}: ${name(b.leader)}`;
    $('askText').value = target.id === 'untraced' ? `Please publish what the ${ksh(target.paid)} spent from the ${name(b.name)} paid for, with receipts or project lists.`
      : target.id === 'unspent' ? `Why was ${ksh(target.paid)} of the ${name(b.name)} not spent, and what will happen to it?`
      : target.status === 'paid_not_delivered' ? `${target.title} was paid for (${ksh(target.paid)}). When will it be delivered, and where is it now?`
      : target.status === 'stalled' || target.status === 'not_started' ? `Why has "${target.title}" ${target.status === 'stalled' ? 'stalled' : 'not started'} after ${ksh(target.paid)} was paid?`
      : `What is the current status of "${target.title}"?`;
    $('askError').textContent = ''; $('askDone').hidden = true; $('askSend').disabled = false; $('askText').disabled = false;
    $('askModal').hidden = false; $('askText').focus();
  }
  window.CKAsk = openAsk;
  const closeAsk = () => { $('askModal').hidden = true; };
  $('askClose').addEventListener('click', closeAsk);
  $('askModal').addEventListener('click', e => { if (e.target === $('askModal')) closeAsk(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('askModal').hidden) closeAsk(); });
  $('askDialog').addEventListener('submit', async e => {
    e.preventDefault(); if (!asking) return;
    $('askSend').disabled = true; $('askError').textContent = '';
    let r, data; try { r = await fetch(`/api/budgets/${encodeURIComponent(asking.budgetId)}/ask`, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ itemId:asking.itemId, question:$('askText').value }) }); data = await r.json(); } catch { data = { error:'Could not send. Check your connection.' }; }
    if (!r?.ok) { $('askError').textContent = data.error || 'Could not send.'; $('askSend').disabled = false; return; }
    $('askDone').textContent = data.message; $('askDone').hidden = false; $('askText').disabled = true;
  });

  function render() {
    const c = $('mCounty').value, lvl = $('mLevel').value;
    const list = budgets.filter(b => (!c || b.county === c) && (!lvl || b.level === lvl));
    const tot = k => list.reduce((a, b) => a + b[k], 0);
    $('tAllocated').textContent = ksh(tot('allocated')); $('tSpent').textContent = ksh(tot('spent'));
    $('tSpentPct').textContent = tot('allocated') ? `${Math.round(tot('spent') / tot('allocated') * 100)}% of allocated` : '';
    $('tTraced').textContent = ksh(tot('traced')); $('tUntraced').textContent = ksh(tot('untraced'));
    const grid = $('budgetList'); grid.replaceChildren();
    if (!list.length) { grid.append(el('p', 'subtle', 'No budgets published for this selection yet.')); return; }
    for (const b of list.sort((a, b) => b.untraced - a.untraced)) grid.append(card(b));
  }
  $('mCounty').addEventListener('change', render); $('mLevel').addEventListener('change', render);
  render();
  const focus = params.get('id') || (params.get('area') && budgets.find(b => b.area === params.get('area'))?.id);
  if (focus) { const node = $(`b-${focus}`); node?.querySelector('.budget-actions .btn').click(); node?.scrollIntoView({ block:'start' }); }
})();
