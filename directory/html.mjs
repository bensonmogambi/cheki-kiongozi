// Tiny, dependency-free HTML helpers for source adapters. Adapters parse a known page
// layout; they are not a general HTML parser. Each adapter has tests against a saved
// copy of the real page (test/fixtures), so a site redesign shows up as a failing test
// and an adapter error in the coverage report, not as wrong names.

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘' };
export function decode(s) {
  return String(s || '').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}
export const text = html => decode(String(html || '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
export const attr = (html, name) => { const m = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(html || ''); return m ? decode(m[2] ?? m[3]) : ''; };
export const absolute = (href, base) => { try { return href ? new URL(href, base).href : ''; } catch { return ''; } };

/** Split HTML into blocks that start with `startPattern` (a regex source), each up to the next start. */
export function blocks(html, startPattern) {
  const re = new RegExp(startPattern, 'gi'); const starts = [];
  let m; while ((m = re.exec(html))) starts.push(m.index);
  return starts.map((s, i) => html.slice(s, starts[i + 1] ?? html.length));
}
/** Inner HTML of the first element whose class list contains `cls` (tag-agnostic, stops at its first closing tag of the same name). */
export function byClass(html, cls) {
  const m = new RegExp(`<(\\w+)[^>]*class="[^"]*\\b${cls.replace(/[-]/g, '\\-')}\\b[^"]*"[^>]*>`, 'i').exec(html || '');
  if (!m) return '';
  const rest = html.slice(m.index + m[0].length);
  const end = rest.search(new RegExp(`</${m[1]}>`, 'i'));
  return end < 0 ? rest : rest.slice(0, end);
}
/** Link to the next page in a Drupal (pager__item--next) or WordPress (next page-numbers) pager. */
export function nextLink(html, base) {
  const drupal = /pager__item--next[\s\S]*?<a[^>]*href="([^"]+)"/i.exec(html);
  if (drupal) return absolute(decode(drupal[1]), base);
  const wp = /<a[^>]*class="next page-numbers"[^>]*href="([^"]+)"|<a[^>]*href="([^"]+)"[^>]*class="next page-numbers"/i.exec(html);
  return wp ? absolute(decode(wp[1] || wp[2]), base) : '';
}
