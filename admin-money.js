// Admin: answer or hide residents' "where did the money go?" questions.
(async () => {
  'use strict';
  const list = document.getElementById('mqList'); if (!list) return;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const ksh = n => n == null ? '' : n >= 1e9 ? `KSh ${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `KSh ${(n / 1e6).toFixed(1)}M` : `KSh ${Math.round(n).toLocaleString()}`;
  async function load() {
    let data; try { const r = await fetch('/api/admin/budget-questions', { credentials:'same-origin' }); if (!r.ok) { list.textContent = 'Sign in as an admin to see money questions.'; return; } data = await r.json(); } catch { list.textContent = 'Could not load questions.'; return; }
    const open = data.questions.filter(q => q.status === 'pending_review');
    document.getElementById('mqCount').textContent = `${open.length} waiting · ${data.questions.length} total`;
    list.replaceChildren();
    if (!data.questions.length) { list.textContent = 'No money questions yet.'; return; }
    for (const q of data.questions) {
      const row = el('article', 'queue-row');
      const info = el('div');
      info.append(el('span', `tag ${q.status === 'answered' ? 'green' : q.status === 'hidden' ? 'red' : 'gold'}`, q.status === 'answered' ? 'Answered' : q.status === 'hidden' ? 'Hidden' : 'Waiting'));
      const title = el('h3', '', `${q.budgetName.replace(/^DEMO ONLY — /, '')} · ${q.about}${q.amount != null ? ` · ${ksh(q.amount)}` : ''}`); title.style.marginTop = '8px';
      info.append(title, el('p', '', q.question), el('p', 'subtle', `${q.office || ''}: ${String(q.leader || '').replace(/^DEMO ONLY — /, '')} · asked ${new Date(q.createdAt).toLocaleString()}`));
      if (q.answer) info.append(el('p', '', `Reply (${q.answeredBy}): ${q.answer}`));
      const actions = el('div', 'mq-actions');
      if (q.status === 'pending_review') {
        const by = el('input'); by.placeholder = 'Reply from (e.g. County Treasury office)'; by.setAttribute('aria-label', 'Reply from');
        const text = el('textarea'); text.rows = 3; text.placeholder = 'The office’s reply, with a source if possible'; text.setAttribute('aria-label', 'Reply');
        const msg = el('p', 'subtle');
        const publish = el('button', 'approve', 'Publish reply'), hide = el('button', '', 'Hide');
        const send = async body => { const r = await fetch(`/api/admin/budget-questions/${q.id}`, { method:'POST', credentials:'same-origin', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(body) }); const d = await r.json(); if (!r.ok) { msg.textContent = d.error || 'Could not save.'; return; } load(); };
        publish.addEventListener('click', () => send({ answer:text.value, answeredBy:by.value }));
        hide.addEventListener('click', () => send({ action:'hide' }));
        const btns = el('div', 'queue-actions'); btns.append(publish, hide);
        actions.append(by, text, btns, msg);
      }
      row.append(info, actions); list.append(row);
    }
  }
  load();
})();
