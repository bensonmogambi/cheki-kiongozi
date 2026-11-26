// Residents verify projects: validation, privacy rules and the "not found" confirmation rule.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import * as C from '../checks.mjs';

const state = {
  budgets: [{ id: 'b1', name: 'Fund', area: 'Njoro', county: 'Nakuru', office: 'MP', leader: 'X', items: [{ id: 'i1', title: 'Classrooms' }] }],
  nationalProjects: [{ id: 'n1', project: 'Dam', ministry: 'Water', counties: ['Baringo'] }]
};
const now = new Date('2026-11-26T10:00:00Z');
const check = (over = {}) => ({ budgetId: 'b1', itemId: 'i1', observation: 'in_use', ownPhoto: true, ...over });

test('targets: budget items and whole national projects only', () => {
  assert.equal(C.findTarget(state, 'b1', 'i1').place, 'Njoro, Nakuru');
  assert.equal(C.findTarget(state, 'n1', 'project').title, 'Dam');
  assert.equal(C.findTarget(state, 'b1', 'nope'), null);
  assert.equal(C.findTarget(state, 'n1', 'i1'), null);
});

test('normaliseCheck: needs a real target, an observation and the own-photo confirmation', () => {
  assert.ok(C.normaliseCheck(check(), state, now).check);
  assert.match(C.normaliseCheck(check({ itemId: 'x' }), state, now).error, /not found/);
  assert.match(C.normaliseCheck(check({ observation: 'stolen' }), state, now).error, /what you saw/);
  assert.match(C.normaliseCheck(check({ ownPhoto: false }), state, now).error, /took this photo/);
  assert.equal(C.normaliseCheck(check({ note: '<b>hi</b>' }), state, now).check.note, 'bhi/b');
});

test('location: rounded to about 100 m; outside Kenya or junk is dropped', () => {
  assert.deepEqual(C.roundLocation({ lat: -0.3612345, lng: 35.9456789 }), { lat: -0.361, lng: 35.946 });
  assert.equal(C.roundLocation({ lat: 51.5, lng: -0.12 }), null);
  assert.equal(C.roundLocation({ lat: 'x', lng: 1 }), null);
  assert.equal(C.roundLocation(null), null);
});

test('photo date: future or very old dates are ignored', () => {
  assert.ok(C.plausibleDate('2026-11-20T08:00:00Z', now));
  assert.equal(C.plausibleDate('2027-03-01T00:00:00Z', now), null);
  assert.equal(C.plausibleDate('2019-01-01T00:00:00Z', now), null);
  assert.equal(C.plausibleDate('nonsense', now), null);
});

test('decodePhoto: only image data URLs of a sensible size', () => {
  assert.throws(() => C.decodePhoto('data:text/html;base64,PGh0bWw+'), /Add a photo/);
  assert.throws(() => C.decodePhoto('data:image/jpeg;base64,AAAA'), /empty/);
  assert.equal(C.decodePhoto('data:image/jpeg;base64,' + Buffer.alloc(3000).toString('base64')).length, 3000);
});

test('summary: "could not find it" needs two different residents', () => {
  const pub = (observation, reporter, day) => ({ observation, reporter, review: 'published', publishedAt: `2026-11-${String(day).padStart(2, '0')}T00:00:00Z` });
  let s = C.summarise([pub('not_found', 'a', 1), pub('not_found', 'a', 2), pub('under_way', 'b', 3)]);
  assert.equal(s.notFound.confirmed, false, 'the same resident twice is not independent');
  assert.equal(s.headline.observation, 'under_way');
  s = C.summarise([pub('not_found', 'a', 1), pub('not_found', 'c', 2), pub('under_way', 'b', 3)]);
  assert.equal(s.notFound.confirmed, true);
  assert.equal(s.headline.observation, 'not_found');
  s = C.summarise([{ observation: 'stalled', reporter: 'x', review: 'pending' }]);
  assert.equal(s.total, 0, 'unreviewed checks never count');
  assert.equal(s.headline, null);
});

test('public view never includes location or who sent it', () => {
  const p = C.publicCheck({ id: '1', observation: 'stalled', photo: 'a'.repeat(20) + '.webp', location: { lat: 1, lng: 36 }, reporter: 'secret', review: 'published' });
  assert.equal('location' in p, false); assert.equal('reporter' in p, false); assert.equal('review' in p, false);
});

test('reporter key: stable, keyed, and not the raw identity', () => {
  const k = C.reporterKey('s3cret', 'ip:1.2.3.4');
  assert.equal(k, C.reporterKey('s3cret', 'ip:1.2.3.4'));
  assert.notEqual(k, C.reporterKey('other', 'ip:1.2.3.4'));
  assert.ok(!k.includes('1.2.3.4'));
});

test('blur boxes: clamped to the image, tiny or broken boxes dropped', () => {
  assert.deepEqual(C.normaliseBoxes([{ x: 0.9, y: 0.9, w: 0.5, h: 0.5 }]).map(b => [b.w, b.h].map(v => +v.toFixed(2))), [[0.1, 0.1]]);
  assert.equal(C.normaliseBoxes([{ x: 0, y: 0, w: 0.001, h: 0.5 }, { x: 'a' }]).length, 0);
  assert.equal(C.normaliseBoxes('x').length, 0);
});

test('photo pipeline: cleaned, blurred where marked, published', { skip: !(await C.checkPhotosSupported()) && 'sharp not installed' }, async () => {
  const sharp = (await import('sharp')).default;
  // A sharp black-and-white checkerboard: blurring must change the marked area and leave the rest alone.
  const px = Buffer.alloc(400 * 300 * 3);
  for (let y = 0; y < 300; y++) for (let x = 0; x < 400; x++) px.fill(((x >> 3) + (y >> 3)) % 2 ? 255 : 0, (y * 400 + x) * 3, (y * 400 + x) * 3 + 3);
  const jpg = await sharp(px, { raw: { width: 400, height: 300, channels: 3 } }).withMetadata({ exif: { IFD0: { Artist: 'someone' } } }).jpeg().toBuffer();
  const clean = await C.cleanPhoto(jpg);
  const meta = await sharp(clean).metadata();
  assert.equal(meta.format, 'webp'); assert.equal(meta.exif, undefined, 'camera data removed');
  const blurred = await C.blurRegions(clean, [{ x: 0, y: 0, w: 0.5, h: 0.5 }]);
  // stats() reads the whole input, so crop to a buffer first.
  const stats = async (buf, left, top) => (await sharp(await sharp(buf).extract({ left, top, width: 100, height: 80 }).png().toBuffer()).stats()).channels[0].stdev;
  assert.ok(await stats(blurred, 20, 20) < (await stats(clean, 20, 20)) / 3, 'marked area loses its detail');
  assert.ok(Math.abs(await stats(blurred, 280, 200) - await stats(clean, 280, 200)) < 15, 'unmarked area keeps its detail');
  const dir = mkdtempSync(path.join(tmpdir(), 'checks-'));
  const file = C.storePending(dir, blurred);
  assert.match(file, C.CHECK_PHOTO);
  assert.equal(C.checkPhotoPath(dir, file), null, 'pending photo is not public');
  assert.ok(C.checkPhotoPath(dir, file, { allowPending: true }));
  assert.ok(C.publishPhoto(dir, file)); assert.ok(existsSync(path.join(dir, file)));
  assert.ok(C.checkPhotoPath(dir, file));
  assert.equal(C.checkPhotoPath(dir, '../scorecard.json'), null);
  await assert.rejects(C.cleanPhoto(await sharp({ create: { width: 50, height: 50, channels: 3, background: '#000' } }).jpeg().toBuffer()), /too small/);
});
