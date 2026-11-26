// Polite fetching for official sources:
// - obeys robots.txt (our bot name and "*"), and refuses a host whose robots.txt blocks us;
// - identifies itself in the User-Agent with a link explaining what the bot does;
// - waits between requests to the same host (default 3 s);
// - caches responses on disk and revalidates with ETag / Last-Modified;
// - retries network errors, 429 and 5xx with exponential backoff, honouring Retry-After.
// `fetchImpl` and `sleep` can be swapped out so tests never touch the network.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';

export const BOT_NAME = 'ChekiKiongoziBot';

/** Parse robots.txt into the rule groups that apply to `agent` (falls back to "*"). */
export function parseRobots(txt, agent = BOT_NAME) {
  const groups = []; let current = null, lastWasAgent = false;
  for (const raw of String(txt || '').split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim(); if (!line) continue;
    const i = line.indexOf(':'); if (i < 0) continue;
    const field = line.slice(0, i).trim().toLowerCase(), value = line.slice(i + 1).trim();
    if (field === 'user-agent') { if (!lastWasAgent || !current) { current = { agents: [], rules: [] }; groups.push(current); } current.agents.push(value.toLowerCase()); lastWasAgent = true; continue; }
    lastWasAgent = false;
    if (!current) continue;
    if (field === 'allow' || field === 'disallow') current.rules.push({ allow: field === 'allow', path: value });
    if (field === 'crawl-delay') current.crawlDelay = Number(value) || undefined;
  }
  const a = agent.toLowerCase();
  const mine = groups.filter(g => g.agents.some(x => x !== '*' && a.includes(x)));
  const chosen = mine.length ? mine : groups.filter(g => g.agents.includes('*'));
  return { rules: chosen.flatMap(g => g.rules), crawlDelay: chosen.map(g => g.crawlDelay).find(Boolean) };
}
const patternToRe = p => new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
/** Longest matching rule wins; Allow wins a tie; an empty Disallow allows everything. */
export function robotsAllows(robots, pathAndQuery) {
  let best = null;
  for (const r of robots.rules) {
    if (!r.path) continue;
    if (patternToRe(r.path).test(pathAndQuery) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r;
  }
  return !best || best.allow;
}

export function createFetcher({ cacheDir, userAgent, minDelayMs = 3000, retries = 3, fetchImpl = globalThis.fetch, sleep = ms => new Promise(r => setTimeout(r, ms)), timeoutMs = 30000 } = {}) {
  const robotsCache = new Map(), lastHit = new Map();
  if (cacheDir) mkdirSync(cacheDir, { recursive: true });
  const ua = userAgent || `${BOT_NAME}/1.0 (+${process.env.PUBLIC_URL || 'https://chekikiongozi.ke'}/method#directory)`;

  async function waitTurn(host, extraDelay = 0) {
    const gap = Math.max(minDelayMs, extraDelay * 1000);
    const wait = (lastHit.get(host) || 0) + gap - Date.now();
    if (wait > 0) await sleep(wait);
    lastHit.set(host, Date.now());
  }
  async function raw(url, headers = {}) {
    let attempt = 0;
    for (;;) {
      const host = new URL(url).host;
      await waitTurn(host, robotsCache.get(host)?.crawlDelay || 0);
      try {
        const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
        const res = await fetchImpl(url, { headers: { 'User-Agent': ua, Accept: 'text/html,application/xhtml+xml,image/*;q=0.8,*/*;q=0.5', ...headers }, redirect: 'follow', signal: ctrl?.signal });
        if (timer) clearTimeout(timer);
        if ((res.status === 429 || res.status >= 500) && attempt < retries) {
          const after = Number(res.headers?.get?.('retry-after')) || 0;
          await sleep(Math.max(after * 1000, 2000 * 2 ** attempt)); attempt++; continue;
        }
        return res;
      } catch (err) {
        if (attempt >= retries) throw new Error(`Could not reach ${url}: ${err.message}`);
        await sleep(2000 * 2 ** attempt); attempt++;
      }
    }
  }
  async function robotsFor(u) {
    const host = u.host;
    if (!robotsCache.has(host)) {
      let parsed = { rules: [] };
      try {
        const res = await raw(`${u.protocol}//${host}/robots.txt`);
        if (res.ok) parsed = parseRobots(await res.text());
        else if (res.status === 401 || res.status === 403) parsed = { rules: [{ allow: false, path: '/' }] };
      } catch { /* unreachable robots.txt: treat as no rules, the page fetch will report its own error */ }
      robotsCache.set(host, parsed);
    }
    return robotsCache.get(host);
  }
  const cacheFile = url => cacheDir && path.join(cacheDir, createHash('sha1').update(url).digest('hex') + '.json');

  /** Fetch a page as text. Throws a RobotsError when robots.txt does not allow it. */
  async function getText(url) {
    const u = new URL(url);
    if (!robotsAllows(await robotsFor(u), u.pathname + u.search)) { const e = new Error(`robots.txt on ${u.host} does not allow ${u.pathname}`); e.robots = true; throw e; }
    const file = cacheFile(url); let cached = null;
    if (file && existsSync(file)) { try { cached = JSON.parse(readFileSync(file, 'utf8')); } catch { cached = null; } }
    const headers = {};
    if (cached?.etag) headers['If-None-Match'] = cached.etag;
    if (cached?.lastModified) headers['If-Modified-Since'] = cached.lastModified;
    const res = await raw(url, headers);
    if (res.status === 304 && cached) return { text: cached.body, fromCache: true, fetchedAt: cached.fetchedAt };
    if (!res.ok) throw new Error(`${url} answered ${res.status}`);
    const body = await res.text(); const fetchedAt = new Date().toISOString();
    if (file) writeFileSync(file, JSON.stringify({ url, etag: res.headers?.get?.('etag') || '', lastModified: res.headers?.get?.('last-modified') || '', fetchedAt, body }));
    return { text: body, fromCache: false, fetchedAt };
  }
  /** Fetch an image as bytes (robots-checked, not cached as text). */
  async function getBytes(url, maxBytes = 5_000_000) {
    const u = new URL(url);
    if (!robotsAllows(await robotsFor(u), u.pathname + u.search)) { const e = new Error(`robots.txt on ${u.host} does not allow ${u.pathname}`); e.robots = true; throw e; }
    const res = await raw(url);
    if (!res.ok) throw new Error(`${url} answered ${res.status}`);
    const type = res.headers?.get?.('content-type') || '';
    if (type && !/^image\//i.test(type)) throw new Error(`${url} is not an image (${type})`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) throw new Error(`${url} is larger than ${maxBytes} bytes`);
    return buf;
  }
  return { getText, getBytes, userAgent: ua };
}
