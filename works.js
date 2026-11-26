// What Works library page: filters, Working / Promising / Stalled lists, and the suggestion form.
(async () => {
  'use strict';
  const $ = id => document.getElementById(id);
  if (!$('wWorking')) return;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  let data;
  try { data = await (await fetch('/api/works')).json(); } catch { $('wWorking').replaceChildren(el('p', 'subtle', 'Could not load the library.')); return; }
  for (let i = 0; i < 40 && !window.CKWorks; i++) await new Promise(r => setTimeout(r, 50));
  $('worksDemo').hidden = !data.programs.some(p => p.demo);
  $('worksCampaign').hidden = !data.leadersHidden;
  for (const c of data.criteria) $('worksCriteria').append(el('li', '', c.label));
  const fill = (id, entries) => { for (const [v, l] of entries) $(id).append(new Option(l, v)); };
  fill('wSector', Object.entries(data.sectors).filter(([k]) => data.programs.some(p => p.sector === k)));
  fill('wStatus', Object.entries(data.statuses));
  fill('wEvidence', Object.entries(data.evidence));
  fill('wCounty', [...new Set(data.programs.map(p => p.where.county).filter(Boolean))].sort().map(c => [c, c]));
  const params = new URLSearchParams(location.search);
  for (const [k, id] of [['sector', 'wSector'], ['county', 'wCounty'], ['status', 'wStatus']]) if (params.get(k)) $(id).value = params.get(k);

  function render() {
    const q = $('wQ').value.trim().toLowerCase(), sector = $('wSector').value, place = $('wPlace').value, county = $('wCounty').value, status = $('wStatus').value, ev = $('wEvidence').value;
    const shown = data.programs.filter(p => (!q || p.name.toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q))
      && (!sector || p.sector === sector) && (!place || (place === 'intl') === p.international) && (!county || p.where.county === county)
      && (!status || p.status.value === status) && (!ev || p.results.some(r => r.evidence === ev)));
    for (const [tier, box, count] of [['working', 'wWorking', 'wWorkingCount'], ['promising', 'wPromising', 'wPromCount'], ['stalled', 'wStalled', 'wStallCount']]) {
      const list = shown.filter(p => p.tier === tier);
      $(count).textContent = String(list.length);
      $(box).replaceChildren(...(list.length ? list.map(window.CKWorks.card) : [el('p', 'subtle', 'Nothing matches these filters.')]));
    }
  }
  for (const id of ['wSector', 'wPlace', 'wCounty', 'wStatus', 'wEvidence']) $(id).addEventListener('change', render);
  $('wQ').addEventListener('input', render);
  render();

  $('sugForm').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target, msg = $('sugMsg'), btn = f.querySelector('.btn');
    btn.disabled = true; let r, d;
    try { r = await fetch('/api/works/suggest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(f))) }); d = await r.json(); } catch { d = { error: 'Could not send. Check your connection.' }; }
    msg.className = `auth-message ${r?.ok ? 'success' : 'error'}`; msg.textContent = r?.ok ? d.message : d.error;
    if (r?.ok) f.reset(); btn.disabled = false;
  });
})();
