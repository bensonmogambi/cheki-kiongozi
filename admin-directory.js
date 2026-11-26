// Admin: import the official leader directory from pasted CSV lines.
(async () => {
  'use strict';
  const btn = document.getElementById('dirImport'); if (!btn) return;
  const $ = id => document.getElementById(id);
  const count = async () => { try { const d = await (await fetch('/api/directory')).json(); $('dirCount').textContent = `${d.leaders.length} names live in the directory`; } catch {} };
  btn.addEventListener('click', async () => {
    $('dirError').textContent = ''; $('dirDone').textContent = '';
    const rows = $('dirPaste').value.split(/\r?\n/).map(l => l.split(/\t|,/).map(c => c.trim())).filter(c => c[0]).map(([office, name, county, area, sourceUrl]) => ({ office, name, county, area, sourceUrl }));
    if (!rows.length) { $('dirError').textContent = 'Paste at least one line.'; return; }
    let r, d; try { r = await fetch('/api/admin/directory', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rows }) }); d = await r.json(); } catch { d = { error: 'Could not reach the server.' }; }
    if (!r?.ok) { $('dirError').textContent = d.error || 'Could not import.'; return; }
    $('dirDone').textContent = `${d.added} change${d.added === 1 ? '' : 's'} sent to review.${d.problems?.length ? ` Skipped: ${d.problems.join(' ')}` : ''}`;
    $('dirPaste').value = ''; count(); window.dispatchEvent(new Event('ck-directory-changed'));
  });
  count();
})();
