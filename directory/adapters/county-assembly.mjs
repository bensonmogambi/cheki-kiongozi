// County assembly adapters (MCAs). There are 47 assemblies and their sites differ a lot,
// so each one is a few lines of config on top of a shared layout parser.
//
// To add a county assembly:
//   1. Open the assembly's list of ELECTED members (not nominated) and check its robots.txt.
//   2. Pick the layout below that matches the page, or add a new layout function.
//   3. Add an entry to COUNTY_ASSEMBLIES with the county name exactly as in kenya-areas.json.
//   4. Save a copy of the page to test/fixtures/<county>-assembly.html and add a test in
//      test/directory.test.mjs that checks a few names, wards and photos.
// Wards that do not match the official ward list are skipped and listed in the run report.
import { blocks, byClass, text, attr, absolute, nextLink } from '../html.mjs';
import { findWard, loadAreas } from '../areas.mjs';

const LAYOUTS = {
  /** WordPress theme with <div class="member"> cards: name link, "Ward: X", photo as a CSS background. */
  'wp-member-cards'(html, url, county, areas) {
    const records = [], skipped = [];
    for (const card of blocks(html, '<div class="member">')) {
      const nameHtml = byClass(card, 'member-name');
      const rawName = text(nameHtml);
      const wardRaw = text(byClass(card, 'member-ward')).replace(/^ward\s*:\s*/i, '');
      if (!rawName) continue;
      const { ward, constituency } = findWard(county, wardRaw, areas);
      if (!ward) { skipped.push({ reason: `ward "${wardRaw}" is not on the official ward list for ${county}`, name: rawName }); continue; }
      const bg = /background-image:\s*url\(\s*['"]?([^'")]+)['"]?\s*\)/i.exec(/class="member-thumb"[^>]*/i.exec(card)?.[0] || '')?.[1] || '';
      const profile = absolute(attr(/<a[^>]*href="[^"]+"/i.exec(nameHtml)?.[0] || '', 'href'), url);
      records.push({ office: 'MCA', county, constituency, area: ward, ward, name: rawName, photoUrl: bg ? absolute(bg, url) : '', profileUrl: profile, sourceUrl: url });
    }
    return { records, skipped, next: nextLink(html, url) };
  }
};

export const COUNTY_ASSEMBLIES = [
  { county: 'Nairobi', layout: 'wp-member-cards', hosts: ['nairobiassembly.go.ke'], startUrls: ['https://nairobiassembly.go.ke/members/elected-third-assembly/'], maxPages: 12 }
  // Add more counties here (see the steps at the top of this file).
];

export function countyAssemblyAdapter(cfg) {
  const layout = LAYOUTS[cfg.layout];
  if (!layout) throw new Error(`Unknown county assembly layout: ${cfg.layout}`);
  return {
    id: `assembly-${cfg.county.toLowerCase().replace(/[^a-z]+/g, '-')}`,
    label: `${cfg.county} County Assembly · elected MCAs`,
    offices: ['MCA'], counties: [cfg.county], hosts: cfg.hosts, startUrls: cfg.startUrls, maxPages: cfg.maxPages || 10,
    parse: (html, url, areas = loadAreas()) => layout(html, url, cfg.county, areas)
  };
}
export const assemblyAdapters = COUNTY_ASSEMBLIES.map(countyAssemblyAdapter);
