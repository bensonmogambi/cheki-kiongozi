// Cheki Kiongozi · real, sourced data for the Nakuru pilot. Every figure was read from the linked
// official document or page on 26 Nov 2026. Nothing is estimated: where a source does not publish a
// figure (for example NG-CDF spending), it is left empty and the site says "not published yet".
// Loaded at start-up in every mode; records are only added if missing, never overwritten, so
// admins can correct them in the usual editors.

export const CHECKED = '2026-11-26';

// ---- Sources ----
const SRC = {
  ngcdf: slug => `https://mzalendo.com/public-finance/ngcdf/${slug}/`,
  ngcdfBoard: id => `https://crm.ngcdf.go.ke/api/bootstrap?n=mobile-allocations&constid=${id}`,
  q4: 'https://nakuru.go.ke/wp-content/uploads/2025/09/Quarter-4-Budget-Progress-Review-Report-FY2024.2025.pdf',
  mwananchi: 'https://nakuru.go.ke/wp-content/uploads/2025/07/Mwananchi-Budget-Approved-Estimates-2024.2025.pdf',
  executives: 'https://www.nakuru.go.ke/county-executives/',
  contact: 'https://www.nakuru.go.ke/contact-us/'
};

// ---- Leaders: Parliament member lists (parsed by directory/adapters/parliament.mjs) and the county site ----
const MP = (area, name, slug, page) => ({ office: 'MP', county: 'Nakuru', area, name, source: { label: 'Parliament of Kenya · Member profile', url: `http://www.parliament.go.ke/the-national-assembly/${slug}`, list: `http://www.parliament.go.ke/the-national-assembly/mps?field_parliament_value=2022&page=${page}` } });
export const LEADERS = [
  { office: 'Governor', county: 'Nakuru', area: 'Nakuru County', name: 'Susan Kihika', source: { label: 'County Government of Nakuru · County Executives', url: SRC.executives } },
  { office: 'Senator', county: 'Nakuru', area: 'Nakuru', name: 'Tabitha Karanja Keroche', source: { label: 'Parliament of Kenya · Senator profile', url: 'http://www.parliament.go.ke/the-senate/sen-keroche-tabitha-karanja' } },
  { office: 'Woman Representative', county: 'Nakuru', area: 'Nakuru', name: 'Liza Chepkorir Chelule', source: { label: 'Parliament of Kenya · Member profile', url: 'http://www.parliament.go.ke/the-national-assembly/hon-chelule-liza-chepkorir' } },
  MP('Bahati', 'Irene Njoki Mrembo', 'hon-mrembo-irene-njoki', 19),
  MP('Gilgil', 'Martha Wangari Wanjira', 'hon-wanjira-martha-wangari-cbs', 33),
  MP('Kuresoi North', 'Alfred Kipronoh Mutai', 'hon-mutai-kipronoh-alfred', 21),
  MP('Kuresoi South', 'Joseph Kipkosgei Tonui', 'hon-tonui-joseph-kipkosgei-cbs', 31),
  MP('Molo', 'Francis Kuria Kimani', 'honcpa-kimani-francis-kuria', 34),
  MP('Naivasha', 'Jayne N. W. Kihara', 'hon-kihara-jayne-nw', 12),
  MP('Nakuru Town East', 'David Gikaria', 'hon-gikaria-david', 7),
  MP('Nakuru Town West', 'Samuel Arama', 'hon-arama-samuel', 3),
  MP('Njoro', 'Charity Kathambi Chepkwony', 'hon-chepkwony-charity-kathambi', 5),
  MP('Rongai', 'Paul Kibet Chebor', 'hon-chebor-paul-kibet', 5),
  MP('Subukia', 'Samuel Kinuthia Gachobe', 'hon-gachobe-samuel-kinuthia', 7)
];

// ---- NG-CDF approved allocations, FY 2024/25 (NG-CDF Board record, as published by Mzalendo) ----
// [constituency, Mzalendo slug, Board constituency id, FY 2024/25 approved allocation in KSh]
const NGCDF = [
  ['Bahati', 'bahati', 174, 179441954], ['Gilgil', 'gilgil', 169, 179441954], ['Kuresoi North', 'kuresoi-north', 171, 170469857],
  ['Kuresoi South', 'kuresoi-south', 170, 170469857], ['Molo', 'molo', 166, 170469857], ['Naivasha', 'naivasha', 168, 206554248],
  ['Nakuru Town East', 'nakuru-town-east', 176, 179441954], ['Nakuru Town West', 'nakuru-town-west', 175, 188414052], ['Njoro', 'njoro', 167, 188414052],
  ['Rongai', 'rongai', 173, 179441954], ['Subukia', 'subukia', 172, 161497759]
];

function ngcdfBudgets() {
  return NGCDF.map(([area, slug, boardId, allocated]) => ({
    id: `real-ngcdf-${slug}-2024-25`, real: true, fy: '2024/25', level: 'ng-cdf', office: 'MP', leader: LEADERS.find(l => l.office === 'MP' && l.area === area)?.name || '',
    county: 'Nakuru', area, name: `${area} NG-CDF allocation`, fundName: 'NG-CDF',
    allocated, released: null, spent: null,
    source: { label: 'NG-CDF Board allocation record, via Mzalendo', url: SRC.ngcdf(slug), locator: `Approved allocation FY 2024/25 · Board constituency ID ${boardId}` },
    facts: [
      { label: 'Approved allocation', value: allocated, locator: 'NG-CDF Board record', url: SRC.ngcdfBoard(boardId) },
      { label: 'Released and spent', text: 'Not published yet. The NG-CDF Board publishes disbursements in a separate series.' },
      { label: 'Mid-year change', text: 'The national NG-CDF total was cut in a supplementary budget late in FY 2024/25, so the amount received may be lower than this approved figure.' }
    ],
    items: []
  }));
}

// ---- Nakuru County, FY 2024/25: County Treasury reports ----
function countyBudget() {
  // Items: named FY 2024/25 allocations in the approved budget (Mwananchi Guide), plus the one flagship
  // project with reported spending (Q4 report, Annex 2). Paid is left empty where no payment is reported.
  const it = (id, title, category, amount, page, extra = {}) => ({ id, title, category, kind: 'project', amount, paid: null, status: 'unreported', note: `Approved FY 2024/25 allocation (Mwananchi Guide, page ${page}). Payments not yet reported for this item.`, source: { url: SRC.mwananchi, locator: `page ${page}` }, ...extra });
  return {
    id: 'real-county-nakuru-2024-25', real: true, fy: '2024/25', level: 'county', office: 'Governor', leader: 'Susan Kihika',
    county: 'Nakuru', area: 'Nakuru County', name: 'Nakuru County development budget', fundName: 'County development budget',
    allocated: 9310143003, released: null, spent: 3616293400,
    source: { label: 'Nakuru County Treasury · Q4 FY 2024/25 Budget Progress Review Report', url: SRC.q4, locator: 'Table 5, page 20 (development: revised estimate and actual)' },
    facts: [
      { label: 'Whole county budget (revised)', value: 23980402312, locator: 'Q4 report, Table 5, page 20', url: SRC.q4 },
      { label: 'Whole county spending', value: 15608068290, locator: 'Q4 report, Table 5, page 20 · 65% of the budget', url: SRC.q4 },
      { label: 'Development spent', value: 3616293400, locator: 'Q4 report, page 19 · 39% of the development budget', url: SRC.q4 },
      { label: 'Own-source revenue', text: 'KSh 3.64 billion collected against a target of KSh 4.3 billion (83%).', locator: 'Q4 report, page 12', url: SRC.q4 },
      { label: 'Projects', text: '1,627 projects: 826 completed, 516 ongoing, 153 yet to start, 97 in procurement, 35 stalled.', locator: 'Q4 report, Figure 2 and Table 7, pages 22–23', url: SRC.q4 },
      { label: 'Lowest spending', text: 'Molo Municipality (6%), Gilgil Municipality (9%), Infrastructure (37%) and Lands (40%) spent the smallest share of their budgets.', locator: 'Q4 report, page 20', url: SRC.q4 },
      { label: 'Approved budget (original)', value: 21072255217, locator: 'Mwananchi Guide 2024/25, page 4', url: SRC.mwananchi }
    ],
    items: [
      { id: 'caip-njoro', title: 'County Aggregation and Industrial Park (CAIP), Njoro', category: 'jobs', kind: 'project', amount: null, paid: 133864758, status: 'ongoing', note: 'FY 2024/25 spending as reported; 27% complete. A multi-year project (Q4 report, Annex 2, page 54). Its total cost is given as KSh 500 million in the Mwananchi Guide, page 8.', source: { url: SRC.q4, locator: 'Annex 2, page 54' } },
      it('lvl4-rongai', 'Level IV hospital, Rongai Sub-County (phase II)', 'health', 50000000, 7),
      it('lvl4-kuresoi-north', 'Level IV hospital, Kuresoi North Sub-County (phase II)', 'health', 50000000, 7),
      it('maai-mahiu-hospital', 'Completion of Maai Mahiu Hospital', 'health', 30000000, 7),
      it('pgh-opd', 'Equipping the new outpatient department, Nakuru PGH', 'health', 82000000, 7),
      it('lare-water', 'Mugumo Community Dam rehabilitation, and borehole and water kiosk in Lare', 'water', 33500000, 7),
      it('solar-lights', 'Installation of solar streetlights', 'roads', 33000000, 7),
      it('new-markets', 'Construction of new modern markets', 'jobs', 31000000, 8),
      it('hq-office-block', 'Ongoing construction of the county headquarters office block', 'other', 340000000, 10),
      it('avocado-cold-store', 'Avocado cold store for Bahati and Subukia', 'jobs', 9000000, 6)
    ]
  };
}

// ---- Office contact (switched off until an admin turns it on) ----
export const OFFICES = [
  { id: 'real-nakuru-county-general', real: true, name: 'County Government of Nakuru (general contact)', level: 'county', county: 'Nakuru', constituency: '', email: 'info@nakuru.go.ke', sourceUrl: SRC.contact,
    covers: ['roads', 'lights', 'water', 'waste', 'health', 'market', 'ecde', 'other'], active: false,
    note: 'The only email the county publishes; no department or access-to-information address is listed. Switched off until you have sent the courtesy letter.' }
];

export function realBudgets() { return [countyBudget(), ...ngcdfBudgets()]; }

/** Adds missing real records. Returns how many were added. */
export function seedReal(state, { newToken, now = new Date() }) {
  let n = 0;
  for (const b of realBudgets()) if (!state.budgets.some(x => x.id === b.id)) { state.budgets.push({ ...b, createdAt: now.toISOString(), checkedOn: CHECKED }); n++; }
  for (const o of OFFICES) if (!state.offices.some(x => x.id === o.id)) { state.offices.push({ ...o, token: newToken(), verifiedAt: now.toISOString(), verifiedBy: 'real-data', checkedOn: CHECKED }); n++; }
  for (const l of LEADERS) if (!state.leaderDirectory.some(x => !x.demo && x.office === l.office && x.county === l.county && x.area === l.area)) {
    state.leaderDirectory.push({ id: `real-${l.office}-${l.area}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'), ...l, real: true, verified: { on: CHECKED, by: 'official source' } }); n++;
  }
  return n;
}
