// Admin: add or update a county budget / NG-CDF allocation and the items it paid for.
(async () => {
  'use strict';
  const form = document.getElementById('beForm'); if (!form) return;
  const $ = id => document.getElementById(id);
  const COUNTIES = ['Baringo','Bomet','Bungoma','Busia','Elgeyo-Marakwet','Embu','Garissa','Homa Bay','Isiolo','Kajiado','Kakamega','Kericho','Kiambu','Kilifi','Kirinyaga','Kisii','Kisumu','Kitui','Kwale','Laikipia','Lamu','Machakos','Makueni','Mandera','Marsabit','Meru','Migori','Mombasa',"Murang'a",'Nairobi','Nakuru','Nandi','Narok','Nyamira','Nyandarua','Nyeri','Samburu','Siaya','Taita-Taveta','Tana River','Tharaka-Nithi','Trans Nzoia','Turkana','Uasin Gishu','Vihiga','Wajir','West Pokot'];
  const STATUSES = [['ongoing', 'Ongoing'], ['completed', 'Completed'], ['delivered', 'Delivered'], ['stalled', 'Stalled'], ['not_started', 'Not started'], ['paid_not_delivered', 'Paid, not delivered']];
  for (const c of COUNTIES) $('beCounty').append(new Option(c, c));
  let budgets = [], editingId = '';

  function addRow(item = {}) {
    const tr = document.createElement('tr');
    const input = (name, value, attrs = {}) => { const td = document.createElement('td'); const i = document.createElement('input'); i.name = name; i.value = value ?? ''; Object.assign(i, attrs); i.setAttribute('aria-label', name); td.append(i); return td; };
    const select = (name, options, value) => { const td = document.createElement('td'); const s = document.createElement('select'); s.name = name; s.setAttribute('aria-label', name); for (const [v, l] of options) s.append(new Option(l, v)); s.value = value || options[0][0]; td.append(s); return td; };
    tr.dataset.id = item.id || '';
    tr.append(input('title', item.title), select('kind', [['project', 'Project'], ['purchase', 'Purchase']], item.kind), select('category', [['roads', 'Roads'], ['water', 'Water'], ['health', 'Health'], ['education', 'Education'], ['jobs', 'Jobs'], ['other', 'Other']], item.category),
      input('amount', item.amount, { inputMode: 'numeric' }), input('paid', item.paid, { inputMode: 'numeric' }), select('status', STATUSES, item.status), input('note', item.note));
    const del = document.createElement('td'); const b = document.createElement('button'); b.type = 'button'; b.className = 'link-btn'; b.textContent = 'Remove'; b.addEventListener('click', () => tr.remove()); del.append(b); tr.append(del);
    $('beItems').append(tr);
  }
  $('beAddItem').addEventListener('click', () => addRow());
  $('bePasteToggle').addEventListener('click', () => { $('bePaste').hidden = !$('bePaste').hidden; });
  $('bePasteApply').addEventListener('click', () => {
    for (const line of $('bePasteText').value.split(/\r?\n/)) {
      const cells = line.split(/\t|,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(c => c.trim().replace(/^"|"$/g, ''));
      if (!cells[0]) continue;
      addRow({ title: cells[0], kind: /purchase/i.test(cells[1]) ? 'purchase' : 'project', category: (cells[2] || 'other').toLowerCase(), amount: cells[3], paid: cells[4], status: (cells[5] || 'ongoing').toLowerCase().replace(/[\s,]+/g, '_'), note: cells[6] || '' });
    }
    $('bePasteText').value = ''; $('bePaste').hidden = true;
  });

  async function loadList() {
    try { const r = await fetch('/api/admin/budgets', { credentials: 'same-origin' }); if (!r.ok) return; budgets = (await r.json()).budgets || []; } catch { return; }
    const sel = $('beExisting'); sel.replaceChildren(new Option('New budget', ''));
    for (const b of budgets) sel.append(new Option(`${b.name} · FY ${b.fy}`, b.id));
    sel.value = editingId;
  }
  $('beExisting').addEventListener('change', e => {
    editingId = e.target.value; const b = budgets.find(x => x.id === editingId);
    form.reset(); $('beItems').replaceChildren(); $('beError').textContent = ''; $('beDone').textContent = '';
    if (!b) return;
    for (const [k, v] of Object.entries({ level: b.level, office: b.office, county: b.county, area: b.area, leader: b.leader, fy: b.fy, name: b.name, allocated: b.allocated, released: b.released, spent: b.spent, sourceLabel: b.source?.label, sourceUrl: b.source?.url, sourceLocator: b.source?.locator })) if (form.elements[k]) form.elements[k].value = v ?? '';
    for (const it of b.items || []) addRow(it);
  });

  form.addEventListener('submit', async e => {
    e.preventDefault(); $('beError').textContent = ''; $('beDone').textContent = '';
    const body = Object.fromEntries(new FormData(form)); body.id = editingId;
    body.items = [...$('beItems').querySelectorAll('tr')].map(tr => ({ id: tr.dataset.id, ...Object.fromEntries([...tr.querySelectorAll('input,select')].map(i => [i.name, i.value])) }));
    let r, d; try { r = await fetch('/api/admin/budgets', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); d = await r.json(); } catch { d = { error: 'Could not reach the server.' }; }
    if (!r?.ok) { $('beError').textContent = d.error || 'Could not save.'; return; }
    editingId = d.id; $('beDone').textContent = `${d.message} `; const a = document.createElement('a'); a.href = `money.html?id=${encodeURIComponent(d.id)}`; a.textContent = 'View on the Money page →'; $('beDone').append(a);
    loadList();
  });
  addRow(); loadList();
})();
