import test from 'node:test';
import assert from 'node:assert/strict';
import { classify } from '../scripts/health-streaks.mjs';
const feed = (ok, extra = {}) => ({ area: 'Feed', name: 'CelesTrak Starlink', ok, ...extra });
const levels = (c) => c.results.map((r) => r.level);
test('site and Worker failures are errors at once', () => {
  const c = classify([{ area: 'Site', name: 'Home page', ok: false }, { area: 'Worker', name: '/api/space', ok: false }]);
  assert.deepEqual(levels(c), ['error', 'error']);
});
test('a feed warns twice and errors on the third failure in a row', () => {
  let streaks = {};
  const seen = [];
  for (let i = 0; i < 3; i++) { const c = classify([feed(false)], streaks); streaks = c.streaks; seen.push(c.results[0].level); }
  assert.deepEqual(seen, ['warning', 'warning', 'error']);
});
test('a pass resets the streak', () => {
  const c = classify([feed(true)], { 'CelesTrak Starlink': 2 });
  assert.deepEqual(c.streaks, {});
  assert.equal(classify([feed(false)], c.streaks).results[0].level, 'warning');
});
test('a cooldown neither extends nor resets the streak', () => {
  assert.deepEqual(classify([feed(false, { cooldown: true })], { 'CelesTrak Starlink': 2 }).streaks, { 'CelesTrak Starlink': 2 });
  assert.equal(classify([feed(false, { cooldown: true })], {}).results[0].level, 'warning');
});
