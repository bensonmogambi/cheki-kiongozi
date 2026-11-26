// Admin: import national budget projects as JSON (from the PDF extraction + human-check pipeline).
(() => {
  'use strict';
  const box = document.getElementById('natJson'); if (!box) return;
  const $ = id => document.getElementById(id);
  const TEMPLATE = { projects: [{
    project: 'Name of the programme or project', ministry: 'Ministry / State Department', programme: 'Programme in the Programme Based Budget', sector: 'roads',
    accountable: 'Cabinet Secretary, Roads and Transport', fy: '2024/25', counties: ['Nakuru'], status: 'ongoing',
    allocated: 1000000000, released: 800000000, spent: 750000000, pendingBills: 50000000,
    target: { text: 'Kilometres of road upgraded', unit: 'km', planned: 100, achieved: 60 },
    years: [{ fy: '2023/24', allocated: 900000000, spent: 700000000 }],
    audit: [{ category: 'unsupported', amount: 20000000, finding: 'What the Auditor-General reported, in their words', reportPage: 'p. 214', sourceUrl: 'https://www.oagkenya.go.ke/...', pac: 'Not yet considered' }],
    sources: [{ label: 'Controller of Budget, National Government BIRR FY 2024/25', url: 'https://cob.go.ke/...', locator: 'Table 3.4' }]
  }] };
  $('natTemplate').addEventListener('click', () => { box.value = JSON.stringify(TEMPLATE, null, 2); });
  $('natImport').addEventListener('click', async () => {
    const msg = $('natMsg'); msg.className = 'auth-message'; msg.textContent = '';
    let body; try { body = JSON.parse(box.value); } catch (e) { msg.className = 'auth-message error'; msg.textContent = `That is not valid JSON: ${e.message}`; return; }
    if (Array.isArray(body)) body = { projects: body };
    let r, d; try { r = await fetch('/api/admin/national', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); d = await r.json(); } catch { d = { error: 'Could not reach the server.' }; }
    msg.className = `auth-message ${r?.ok ? 'success' : 'error'}`;
    msg.textContent = r?.ok ? `Imported ${d.saved} project${d.saved === 1 ? '' : 's'}.${d.problems?.length ? ` Skipped: ${d.problems.join(' ')}` : ''}` : d.error;
  });
})();
