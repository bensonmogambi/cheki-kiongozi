// Parliament of Kenya (parliament.go.ke) member lists: National Assembly (MPs and Woman
// Representatives) and the Senate. Both are Drupal "views" tables, 10 members per page,
// with a "next" pager link. Nominated members are skipped: residents do not elect them,
// so they have no seat on a scorecard.
import { blocks, byClass, text, attr, absolute, nextLink } from '../html.mjs';
import { findCounty, findConstituency, key, loadAreas } from '../areas.mjs';

const PLACEHOLDER = /default_images|person-outline|photo not available/i;

function photoFrom(cell, base) {
  const img = /<img[^>]*>/i.exec(cell)?.[0] || '';
  const src = attr(img, 'src'), alt = attr(img, 'alt');
  if (!src || PLACEHOLDER.test(src) || PLACEHOLDER.test(alt)) return '';
  return absolute(src, base);
}

export const nationalAssembly = {
  id: 'parliament-na',
  label: 'Parliament of Kenya · National Assembly members',
  offices: ['MP', 'Woman Representative'],
  hosts: ['www.parliament.go.ke', 'parliament.go.ke'],
  startUrls: ['http://www.parliament.go.ke/the-national-assembly/mps'],
  maxPages: 45,
  parse(html, url, areas = loadAreas()) {
    const records = [], skipped = [];
    for (const row of blocks(html, '<tr class="mp"')) {
      const rawName = text(byClass(row, 'views-field-field-name'));
      const status = text(byClass(row, 'views-field-field-status')).toLowerCase();
      const countyRaw = text(byClass(row, 'views-field-field-county'));
      const conRaw = text(byClass(row, 'views-field-field-constituency'));
      const profile = absolute(attr(/<a[^>]*href="[^"]+"/i.exec(byClass(row, 'views-field-view-node'))?.[0] || '', 'href'), url);
      if (!rawName) { skipped.push({ reason: 'row has no name', profileUrl: profile }); continue; }
      if (status.startsWith('nominated')) { skipped.push({ reason: 'nominated member', name: rawName }); continue; }
      const county = findCounty(countyRaw, areas);
      if (!county) { skipped.push({ reason: `unknown county "${countyRaw}"`, name: rawName }); continue; }
      const photoUrl = photoFrom(byClass(row, 'views-field-field-image'), url);
      const base = { name: rawName, county, photoUrl, profileUrl: profile, sourceUrl: url };
      // Woman Representatives are listed with the county in the constituency column.
      const con = findConstituency(county, conRaw, areas);
      if (key(conRaw) === key(county) && !con) { records.push({ ...base, office: 'Woman Representative', area: county }); continue; }
      if (con && key(conRaw) === key(county)) {
        // A county with a constituency of the same name (e.g. Vihiga, Kisii): the list cannot tell MP from Woman Rep.
        records.push({ ...base, office: 'MP', area: con, constituency: con, uncertain: 'This county has a constituency with the same name, so the list does not say whether this is the MP or the Woman Representative. Check the profile page.' });
        continue;
      }
      if (!con) { skipped.push({ reason: `unknown constituency "${conRaw}" in ${county}`, name: rawName }); continue; }
      records.push({ ...base, office: 'MP', area: con, constituency: con });
    }
    return { records, skipped, next: nextLink(html, url) };
  }
};

export const senate = {
  id: 'parliament-senate',
  label: 'Parliament of Kenya · Senators',
  offices: ['Senator'],
  hosts: ['www.parliament.go.ke', 'parliament.go.ke'],
  startUrls: ['http://www.parliament.go.ke/the-senate/senators'],
  maxPages: 10,
  parse(html, url, areas = loadAreas()) {
    const records = [], skipped = [];
    const body = html.slice(html.search(/views-field-field-senator/i));
    for (const row of blocks(body, '<tr>').filter(r => /views-field-field-senator"/.test(r))) {
      const rawName = text(byClass(row, 'views-field-field-senator'));
      const status = text(byClass(row, 'views-field-field-status-senator')).toLowerCase();
      const countyRaw = text(byClass(row, 'views-field-field-county-senator'));
      const profile = absolute(attr(/<a[^>]*href="[^"]+"/i.exec(byClass(row, 'views-field-view-node'))?.[0] || '', 'href'), url);
      if (!rawName) continue;
      if (status.startsWith('nominated')) { skipped.push({ reason: 'nominated senator', name: rawName }); continue; }
      const county = findCounty(countyRaw, areas);
      if (!county) { skipped.push({ reason: `unknown county "${countyRaw}"`, name: rawName }); continue; }
      records.push({ office: 'Senator', county, area: county, name: rawName, photoUrl: photoFrom(byClass(row, 'views-field-field-image'), url), profileUrl: profile, sourceUrl: url });
    }
    return { records, skipped, next: nextLink(html, url) };
  }
};
