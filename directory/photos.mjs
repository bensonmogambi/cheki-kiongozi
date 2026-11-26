// Official photos: downloaded only from the adapter's own official host, cropped to a square
// head-and-shoulders frame, converted to WebP (aim 20–40 KB) and stored locally with the
// source URL and terms. If the image library is not installed, photos are skipped and the
// card shows initials instead; nothing else breaks.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import path from 'node:path';

let sharpLib;
async function sharp() {
  if (sharpLib === undefined) { try { sharpLib = (await import('sharp')).default; } catch { sharpLib = null; } }
  return sharpLib;
}
export async function photosSupported() { return Boolean(await sharp()); }

export const PHOTO_FILE = /^[a-f0-9]{16}\.webp$/;
export const PHOTO_TERMS = 'Official photograph published by the source office. Used to identify the office holder on a non-partisan scorecard; not edited beyond cropping and resizing.';

/** Make a square WebP from image bytes, stepping quality down until it is at most `maxBytes`. */
export async function toSquareWebp(buf, { size = 320, maxBytes = 40_000 } = {}) {
  const s = await sharp(); if (!s) throw new Error('Image processing is not installed (npm install sharp).');
  let out;
  for (const quality of [80, 70, 60, 50, 42]) {
    // "north" keeps the face when a portrait is taller than it is wide.
    out = await s(buf, { failOn: 'error', limitInputPixels: 40_000_000 }).rotate().resize(size, size, { fit: 'cover', position: 'north' }).webp({ quality, effort: 4 }).toBuffer();
    if (out.length <= maxBytes) break;
  }
  return out;
}

/**
 * Download and convert a photo into `dir/pending/`. Returns { file, sourceUrl, bytes } or throws.
 * The file name is a hash of the image, so the same photo is never stored twice.
 */
export async function fetchPhoto(fetcher, url, hosts, dir) {
  const host = new URL(url).host;
  if (!hosts.includes(host)) throw new Error(`Photo host ${host} is not the official source for this adapter.`);
  const webp = await toSquareWebp(await fetcher.getBytes(url));
  const file = createHash('sha256').update(webp).digest('hex').slice(0, 16) + '.webp';
  const pending = path.join(dir, 'pending'); mkdirSync(pending, { recursive: true });
  if (!existsSync(path.join(pending, file)) && !existsSync(path.join(dir, file))) writeFileSync(path.join(pending, file), webp);
  return { file, sourceUrl: url, bytes: webp.length };
}
/** Move an approved photo out of pending. */
export function publishPhoto(dir, file) {
  if (!PHOTO_FILE.test(file)) return false;
  const from = path.join(dir, 'pending', file), to = path.join(dir, file);
  if (existsSync(to)) return true;
  if (!existsSync(from)) return false;
  renameSync(from, to); return true;
}
/** Where to read a photo from: published first, then pending (admins previewing a proposal). */
export function photoPath(dir, file, { allowPending = false } = {}) {
  if (!PHOTO_FILE.test(file)) return null;
  const live = path.join(dir, file);
  if (existsSync(live)) return live;
  const p = path.join(dir, 'pending', file);
  return allowPending && existsSync(p) ? p : null;
}
