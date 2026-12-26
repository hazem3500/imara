import { test } from 'node:test';
import assert from 'node:assert/strict';
import { billShare, billSum, rowTotal, columnTotal, grandTotal, cellText, makeNextMonth, receiptFields, migrate, fingerprint, sameData } from '../site/lib/model.js';
import { sampleState } from './fixture.js';

test('bills: add the amounts, divide, round to the nearest pound', () => {
  const m = sampleState().months[0];
  assert.equal(billShare(m.bills[0]), 52); // 520 / 10
  assert.equal(billShare(m.bills[1]), 150);
  assert.equal(billShare(m.bills[2]), 125);
  assert.equal(billSum(m.bills[0]), '٣٠٠ + ٢٢٠ = ٥٢٠ ÷ ١٠ = ٥٢');
  assert.equal(billSum(m.bills[1]), '١٥٠٠ ÷ ١٠ = ١٥٠');
  assert.equal(billShare({ amounts: [715], divideBy: 13 }), 55);
  assert.equal(billShare({ amounts: [2643], divideBy: 12 }), 220);
  assert.equal(billShare({ amounts: [null], divideBy: 14 }), null);
});

test('row, column and grand totals', () => {
  const m = sampleState().months[0];
  const [p1, p2, p3, p4] = m.people;
  assert.equal(rowTotal(m, p1), 250);
  assert.equal(rowTotal(m, p2), 400 + 100 + 150 + 52);
  assert.equal(rowTotal(m, p3), 700 + 150 + 52 + 125);
  assert.equal(rowTotal(m, p4), 700 + 100 + 150 + 52 + 90);
  assert.equal(columnTotal(m, m.columns[0]), 2050);
  assert.equal(grandTotal(m), 250 + 702 + 1027 + 1092);
  // a receipt that is not in the table never changes the table's total
  assert.equal(grandTotal(m), m.people.reduce((a, p) => a + rowTotal(m, p), 0));
});

test('cells read like the paper', () => {
  const m = sampleState().months[0];
  assert.equal(cellText(m, m.people[0], m.columns[2]), '—');
  assert.equal(cellText(m, m.people[0], m.columns[1]), '');
  assert.equal(cellText(m, m.people[1], m.columns[2]), '١٥٠');
});

test('new month copies people and amounts, bills start empty with a hint', () => {
  const s = sampleState();
  const next = makeNextMonth(s.months[0]);
  assert.equal(next.id, '2027-02');
  assert.deepEqual(next.people.map((p) => p.name), ['سمير', 'نادية', 'رامي', 'منى']);
  assert.equal(next.people[1].cells.rent, 400);
  assert.equal(next.people[1].cells.water, 'auto');
  assert.deepEqual(next.bills[0].amounts, [null, null]);
  assert.deepEqual(next.bills[0].hint, [300, 220]);
  assert.equal(next.bills[0].divideBy, 10);
  // the old month is untouched
  assert.deepEqual(s.months[0].bills[0].amounts, [300, 220]);
  // rent still counts while bills are empty
  assert.equal(rowTotal(next, next.people[0]), 250);
  // a second new month keeps the hint from the last filled month
  const third = makeNextMonth(next);
  assert.deepEqual(third.bills[0].hint, [300, 220]);
});

test('receipts are filled from the month', () => {
  const s = sampleState();
  const m = s.months[0];
  const f1 = receiptFields(s, m, m.receipts[0]);
  assert.equal(f1.amount, 250);
  assert.equal(f1.tenant, 'سمير');
  assert.equal(f1.from, 'أول يناير ٢٠٢٧');
  assert.equal(f1.to, 'نهايته');
  assert.equal(f1.day, '١/١');
  assert.equal(f1.location, '٩ ش الورد');
  const f2 = receiptFields(s, m, m.receipts[1]);
  assert.equal(f2.amount, 4200);
  assert.equal(f2.tenant, 'شريف عبد السلام');
  const feb = makeNextMonth(m);
  assert.equal(receiptFields(s, feb, feb.receipts[0]).from, 'أول فبراير ٢٠٢٧');
});

test('older saved data opens in this version without losing months', () => {
  const s = sampleState();
  const old = JSON.parse(JSON.stringify(s));
  delete old.schema; // the very first shape had no version number
  delete old.months[0].receipts;
  old.months.push({ ...JSON.parse(JSON.stringify(s.months[0])), id: '2026-12' });
  old.someFutureField = { keep: true };
  const m = migrate(old);
  assert.equal(m.schema, 1);
  assert.deepEqual(m.months.map((x) => x.id), ['2026-12', '2027-01']);
  assert.deepEqual(m.months[1].receipts.map((r) => r.personId), m.months[1].people.map((p) => p.id));
  assert.deepEqual(m.months[0].receipts, s.months[0].receipts); // older months stay as written
  assert.deepEqual(m.someFutureField, { keep: true });
  assert.equal(grandTotal(m.months[1]), grandTotal(s.months[0]));
});

test('data from a newer version is left as it is', () => {
  const s = { ...sampleState(), schema: 9 };
  assert.equal(migrate(s).schema, 9);
});

test('fingerprint ignores the save time only', () => {
  const a = sampleState();
  const b = { ...sampleState(), updatedAt: 123 };
  assert.equal(fingerprint(a), fingerprint(b));
  assert.ok(sameData(a, b));
  b.months[0].people[0].cells.rent = 251;
  assert.notEqual(fingerprint(a), fingerprint(b));
});

import { arabicDigits } from '../site/lib/receipt.js';
test('receipt values always show Arabic digits', () => {
  assert.equal(arabicDigits('12/3'), '١٢/٣');
  assert.equal(arabicDigits('۴۵ شارع'), '٤٥ شارع');
  assert.equal(arabicDigits('٧ ب'), '٧ ب');
});

import { receiptsForAll } from '../site/lib/model.js';
import { decideImport, stateFromPayload, payloadFor } from '../site/lib/store.js';

test('every resident gets a receipt once, with stable ids, and deletions stay deleted', () => {
  const m = sampleState().months[0];
  const before = m.receipts.length;
  receiptsForAll(m);
  const linked = new Set(m.receipts.map((r) => r.personId).filter(Boolean));
  assert.ok(m.people.every((p) => linked.has(p.id)));
  const ids = m.receipts.map((r) => r.id);
  m.receipts.pop();
  receiptsForAll(m);
  assert.equal(m.receipts.length, ids.length - 1);
  assert.deepEqual(migrate(sampleState()).months[0].receipts.map((r) => r.id), ids);
  assert.ok(ids.length >= before);
});

test('a private link opened by an earlier version stays seen after the receipts change', () => {
  const raw = sampleState();
  const oldFp = fingerprint(raw); // what an earlier version stored for this link
  const incoming = stateFromPayload(payloadFor(sampleState(), 'share'));
  const local = migrate(sampleState());
  local.months[0].people[0].name = 'تغيير';
  assert.equal(decideImport(local, incoming, [oldFp]), 'ignore');
  assert.equal(decideImport(local, incoming, []), 'ask');
  assert.equal(decideImport(migrate(sampleState()), incoming, []), 'ignore');
});
