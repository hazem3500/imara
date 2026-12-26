import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeStore, decideImport, payloadFor, stateFromPayload } from '../site/lib/store.js';
import { encodePayload, decodePayload } from '../site/lib/link.js';
import { fingerprint, migrate } from '../site/lib/model.js';
import { sampleState } from './fixture.js';

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

test('first opening of the link saves it', () => {
  assert.equal(decideImport(null, sampleState(), []), 'import');
});

test('opening the same link again never overwrites edits', () => {
  const store = makeStore(memoryStorage());
  const seed = sampleState();
  store.save(JSON.parse(JSON.stringify(seed)));
  store.markSeen(fingerprint(seed));
  const edited = store.load();
  edited.months[0].people[0].cells.rent = 999;
  store.save(edited);
  assert.equal(decideImport(store.load(), seed, store.seen()), 'ignore');
});

test('identical data is ignored, different data asks', () => {
  const local = sampleState();
  assert.equal(decideImport(local, sampleState(), []), 'ignore');
  const other = sampleState();
  other.months[0].people[1].cells.rent = 1;
  assert.equal(decideImport(local, other, []), 'ask');
});

test('a link saved by this phone earlier (older copy) is ignored', () => {
  const store = makeStore(memoryStorage());
  const s = sampleState();
  store.save(s);
  const older = JSON.parse(JSON.stringify(store.load()));
  const newer = store.load();
  newer.months[0].people[0].name = 'سمير عبد الله';
  store.save(newer);
  assert.equal(decideImport(store.load(), older, store.seen()), 'ignore');
});

test('links carry data both plain and packed', async () => {
  const s = sampleState();
  for (const compress of [false, true]) {
    const enc = await encodePayload(payloadFor(s, 'seed'), { compress });
    assert.match(enc, compress ? /^d=z\./ : /^d=j\./);
    const back = stateFromPayload(await decodePayload('https://example.test/#' + enc));
    assert.deepEqual(back.months, migrate(sampleState()).months);
  }
});

test('a damaged link is reported, not saved', async () => {
  await assert.rejects(decodePayload('#d=j.bm90LWpzb24'));
  assert.equal(await decodePayload('#nothing'), null);
  assert.equal(stateFromPayload({ app: 'other' }), null);
});

test('snapshots keep copies before big changes', () => {
  const store = makeStore(memoryStorage());
  for (let i = 0; i < 20; i++) store.snapshot(sampleState(), 'n' + i);
  const snaps = store.snapshots();
  assert.equal(snaps.length, 15);
  assert.equal(snaps.at(-1).reason, 'n19');
});
