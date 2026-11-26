fetch('/api/method').then(response => response.json()).then(data => {
  document.getElementById('peopleMethodStatus').textContent = `FY ${data.financialYear}`;
  const table = document.getElementById('thresholdTable'); table.replaceChildren();
  for (const office of data.offices) {
    const row = document.createElement('article'); row.className = 'threshold-row';
    const title = document.createElement('h3'); title.textContent = office;
    const value = document.createElement('span'); const n = data.thresholds[office];
    value.className = 'tag ' + (n ? 'green' : 'gold'); value.textContent = n ? `${n} resident${n === 1 ? '' : 's'}` : 'Not set';
    row.append(title, value); table.append(row);
  }
  const bands = document.getElementById('letterBands');
  if (data.letterBands) {
    const b = data.letterBands;
    const rows = [['A', `${b.A}+`], ['B', `${b.B}–${b.A}`], ['C', `${b.C}–${b.B}`], ['D', `${b.D}–${b.C}`], ['E', `below ${b.D}`]];
    bands.replaceChildren(...rows.map(([letter, range]) => { const d = document.createElement('div'); d.className = 'band'; d.dataset.letter = letter; const l = document.createElement('b'); l.textContent = letter; const r = document.createElement('small'); r.textContent = range; d.append(l, r); return d; }));
  } else bands.textContent = 'Bands not configured yet';
}).catch(() => { document.getElementById('thresholdTable').textContent = 'Method settings could not load.'; });
