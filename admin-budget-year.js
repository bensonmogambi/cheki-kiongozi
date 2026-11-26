// Admin: import a whole national budget year (big picture, promises, sectors, supplementary, audit).
(() => {
  'use strict';
  const box = document.getElementById('byJson'); if (!box) return;
  const $ = id => document.getElementById(id);
  const src = [{ label: 'Controller of Budget, National Government Budget Implementation Review Report FY 2024/25', url: 'https://cob.go.ke/reports/...', locator: 'Table 2.1, p. 12' }];
  const TEMPLATE = { years: [{
    fy: '2024/25', sources: src,
    totals: { approved: 3900000000000, revised: 4010000000000, released: 3700000000000, spent: 3550000000000 },
    split: { debt: { allocated: 1200000000000, spent: 1180000000000 }, salaries: { spent: 980000000000 }, operations: { spent: 760000000000 }, development: { spent: 630000000000 } },
    revenue: { target: 2900000000000, collected: 2620000000000, source: { label: 'National Treasury, Quarterly Economic and Budgetary Review Q4', url: 'https://treasury.go.ke/...', locator: 'Table 1' } },
    promises: [{ text: 'What the Cabinet Secretary promised in the budget speech', sector: 'education', promised: 12000000000, released: 9000000000, spent: 8400000000, status: 'partly', delivery: 'What was delivered, with numbers', sources: [{ label: 'Budget Statement FY 2024/25', url: 'https://treasury.go.ke/...', locator: 'para. 45' }] }],
    sectors: [{ key: 'health', ministry: 'Ministry of Health', cs: 'Cabinet Secretary, Health', allocated: 140000000000, spent: 98000000000, targetsMet: 4, targetsTotal: 11, sources: src }],
    supplementary: [{ name: 'Supplementary Estimates I', date: '2024-11-15', changes: [{ from: 'Health', to: 'Debt repayment', amount: 14000000000, reason: 'Reason given in the estimates' }], sources: [{ label: 'Supplementary Estimates I FY 2024/25', url: 'https://treasury.go.ke/...', locator: 'Annex 1' }] }],
    audit: [{ ministry: 'Ministry of Health', opinion: 'Qualified', categories: { unsupported: 3200000000, pending_bills: 5100000000 }, pac: 'Not yet considered', sources: [{ label: 'Auditor-General report, National Government FY 2024/25', url: 'https://www.oagkenya.go.ke/...', locator: 'p. 214' }] }]
  }] };
  $('byTemplate').addEventListener('click', () => { box.value = JSON.stringify(TEMPLATE, null, 2); });
  $('byImport').addEventListener('click', async () => {
    const msg = $('byMsg'); msg.className = 'auth-message'; msg.textContent = '';
    let body; try { body = JSON.parse(box.value); } catch (e) { msg.className = 'auth-message error'; msg.textContent = `That is not valid JSON: ${e.message}`; return; }
    if (Array.isArray(body)) body = { years: body };
    let r, d; try { r = await fetch('/api/admin/national/budget', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); d = await r.json(); } catch { d = { error: 'Could not reach the server.' }; }
    msg.className = `auth-message ${r?.ok ? 'success' : 'error'}`;
    msg.textContent = r?.ok ? `Saved FY ${d.saved.join(', ')}.${d.problems?.length ? ` Left out: ${d.problems.join(' ')}` : ''}` : d.error;
  });
})();
