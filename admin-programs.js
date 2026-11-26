// Admin: add or update programs and see which effectiveness tests each one passes.
(async () => {
  'use strict';
  const form = document.getElementById('progForm'); if (!form) return;
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const COUNTIES = ['Baringo','Bomet','Bungoma','Busia','Elgeyo-Marakwet','Embu','Garissa','Homa Bay','Isiolo','Kajiado','Kakamega','Kericho','Kiambu','Kilifi','Kirinyaga','Kisii','Kisumu','Kitui','Kwale','Laikipia','Lamu','Machakos','Makueni','Mandera','Marsabit','Meru','Migori','Mombasa',"Murang'a",'Nairobi','Nakuru','Nandi','Narok','Nyamira','Nyandarua','Nyeri','Samburu','Siaya','Taita-Taveta','Tana River','Tharaka-Nithi','Trans Nzoia','Turkana','Uasin Gishu','Vihiga','Wajir','West Pokot'];
  for (const c of COUNTIES) form.elements.county.append(new Option(c, c));
  let all = [];
  async function load() {
    try { const r = await fetch('/api/admin/programs', { credentials: 'same-origin' }); if (!r.ok) return; all = (await r.json()).programs; } catch { return; }
    const list = $('progAdminList'); list.replaceChildren();
    for (const p of all) {
      const row = el('div', 'acct-row');
      const who = el('div'); who.append(el('b', '', `${p.name} · ${p.area}`), el('small', '', p.tests.map(t => `${t.pass ? '✓' : '✗'} ${t.label}${!t.pass && t.detail ? ` (${t.detail})` : ''}`).join('  ')));
      const edit = el('button', 'link-btn', 'Edit'); edit.type = 'button'; edit.addEventListener('click', () => fill(p));
      row.append(who, el('span', `tag ${p.effective ? 'green' : 'gold'}`, p.effective ? `Listed · ${p.backers} backers` : 'Not listed'), edit);
      list.append(row);
    }
  }
  function fill(p) {
    form.reset(); form.elements.id.value = p.id;
    for (const k of ['name', 'level', 'office', 'county', 'area', 'category', 'startedFy', 'status', 'spentKES', 'description']) if (form.elements[k]) form.elements[k].value = p[k] ?? '';
    form.elements.sourceLabel.value = p.source?.label || ''; form.elements.sourceUrl.value = p.source?.url || '';
    p.outcomes.slice(0, 2).forEach((o, i) => { for (const k of ['metric', 'before', 'after', 'unit', 'sourceUrl']) form.elements[`o${i}_${k}`].value = o[k] ?? ''; form.elements[`o${i}_lower`].checked = o.higherIsBetter === false; });
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    const body = { id: f.id, name: f.name, level: f.level, office: f.office, county: f.county, area: f.area, category: f.category, startedFy: f.startedFy, status: f.status, spentKES: f.spentKES, description: f.description, sourceLabel: f.sourceLabel, sourceUrl: f.sourceUrl,
      outcomes: [0, 1].map(i => ({ metric: f[`o${i}_metric`], before: f[`o${i}_before`], after: f[`o${i}_after`], unit: f[`o${i}_unit`], sourceUrl: f[`o${i}_sourceUrl`], higherIsBetter: !f[`o${i}_lower`] })).filter(o => o.metric) };
    let r, d; try { r = await fetch('/api/admin/programs', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); d = await r.json(); } catch { d = { error: 'Could not reach the server.' }; }
    const msg = $('progMsg'); msg.className = `auth-message ${r?.ok ? (d.effective ? 'success' : 'error') : 'error'}`; msg.textContent = r?.ok ? d.message : d.error;
    if (r?.ok) { form.elements.id.value = d.id; load(); }
  });
  load();
})();
