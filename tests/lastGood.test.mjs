import test from 'node:test';
import assert from 'node:assert/strict';
import { lastGood } from '../worker/lastGood.ts';

/** A tiny in-memory stand-in for the D1 binding: just the statements lastGood uses. */
function fakeD1() {
  const rows = new Map();
  const db = {
    rows,
    prepare(sql) {
      let args = [];
      const stmt = {
        bind(...values) { args = values; return stmt; },
        async run() { if (sql.startsWith('INSERT')) rows.set(args[0], { body: args[1], at: args[2] }); return {}; },
        async first() { return rows.get(args[0]) ?? null; },
        async all() { return { results: [] }; },
      };
      return stmt;
    },
    async batch() {},
  };
  return db;
}
const ctx = () => { const waits = []; return { waits, waitUntil: (p) => waits.push(p) }; };

test('no D1 binding means no store', () => {
  assert.equal(lastGood(undefined), undefined);
});
test('a saved body is read back while fresh and not once too old', async () => {
  let t = 1_000_000_000;
  const db = fakeD1(), c = ctx();
  const store = lastGood(db, c, () => t);
  store.save('test-a', '{"ok":1}');
  await Promise.all(c.waits);
  t += 60_000;
  assert.equal(await store.read('test-a', 120_000), '{"ok":1}');
  t += 120_000;
  assert.equal(await store.read('test-a', 120_000), null);
  assert.equal(await store.read('missing', 120_000), null);
});
test('saves are throttled per isolate', async () => {
  let t = 2_000_000_000;
  const db = fakeD1(), c = ctx();
  const store = lastGood(db, c, () => t);
  store.save('test-b', 'one');
  store.save('test-b', 'two');
  await Promise.all(c.waits);
  assert.equal(db.rows.get('test-b').body, 'one');
  t += 6 * 60_000;
  store.save('test-b', 'three');
  await Promise.all(c.waits);
  assert.equal(db.rows.get('test-b').body, 'three');
});
test('a broken database never breaks a read', async () => {
  const db = { prepare() { throw new Error('D1 down'); }, async batch() {} };
  assert.equal(await lastGood(db).read('test-c', 1e9), null);
});
test('a fresh isolate answers from the saved snapshot when the release fails', async () => {
  const { launchesResponse } = await import('../worker/launches.ts?fresh');
  const db = fakeD1();
  db.rows.set('launches', { body: '{"v":1,"saved":true}', at: Date.now() - 60_000 });
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response('rate limited', { status: 429 });
    const response = await launchesResponse(new Request('https://example.com/api/launches'), lastGood(db));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { v: 1, saved: true });
    const without = await import('../worker/launches.ts?fresh2');
    assert.equal((await without.launchesResponse(new Request('https://example.com/api/launches'))).status, 502);
  } finally { globalThis.fetch = original; }
});
