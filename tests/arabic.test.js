import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ar, parseAmount, poundsWords, numberWords, monthName, nextMonthId } from '../site/lib/arabic.js';

test('Arabic digits', () => {
  assert.equal(ar(9704), '٩٧٠٤');
  assert.equal(ar(0), '٠');
  assert.equal(ar(null), '');
});

test('typing accepts Arabic, Persian and Western digits', () => {
  assert.equal(parseAmount('٤٠٥'), 405);
  assert.equal(parseAmount('405'), 405);
  assert.equal(parseAmount('۴۰۵'), 405);
  assert.equal(parseAmount(' ١٬٢٠٠ '), 1200);
  assert.equal(parseAmount('١٢٫٥'), 12.5);
  assert.equal(parseAmount(''), null);
  assert.equal(parseAmount('abc'), null);
});

test('pounds in words: singular, dual, plural and accusative', () => {
  const cases = {
    1: 'جنيه واحد',
    2: 'جنيهان',
    3: 'ثلاثة جنيهات',
    8: 'ثمانية جنيهات',
    10: 'عشرة جنيهات',
    11: 'أحد عشر جنيهاً',
    12: 'اثنا عشر جنيهاً',
    15: 'خمسة عشر جنيهاً',
    20: 'عشرون جنيهاً',
    21: 'واحد وعشرون جنيهاً',
    99: 'تسعة وتسعون جنيهاً',
    100: 'مائة جنيه',
    101: 'مائة وواحد جنيه',
    103: 'مائة وثلاثة جنيهات',
    150: 'مائة وخمسون جنيهاً',
    200: 'مائتا جنيه',
    377: 'ثلاثمائة وسبعة وسبعون جنيهاً',
    1000: 'ألف جنيه',
    1150: 'ألف ومائة وخمسون جنيهاً',
    2000: 'ألفا جنيه',
    2200: 'ألفان ومائتا جنيه',
    2643: 'ألفان وستمائة وثلاثة وأربعون جنيهاً',
    3000: 'ثلاثة آلاف جنيه',
    7500: 'سبعة آلاف وخمسمائة جنيه',
    9704: 'تسعة آلاف وسبعمائة وأربعة جنيهات',
    10000: 'عشرة آلاف جنيه',
    11000: 'أحد عشر ألف جنيه',
    25000: 'خمسة وعشرون ألف جنيه',
    25300: 'خمسة وعشرون ألفاً وثلاثمائة جنيه',
    100000: 'مائة ألف جنيه',
    1000000: 'مليون جنيه',
  };
  for (const [n, words] of Object.entries(cases)) assert.equal(poundsWords(Number(n)), words, `for ${n}`);
});

test('number words never leave a dangling "و"', () => {
  for (let n = 1; n < 120000; n += 37) {
    const w = numberWords(n);
    assert.ok(!w.split(' ').includes('و') && !w.endsWith(' و') && !w.includes('  '), `${n}: ${w}`);
  }
});

test('month names and the next month', () => {
  assert.equal(monthName('2027-01'), 'يناير ٢٠٢٧');
  assert.equal(nextMonthId('2027-01'), '2027-02');
  assert.equal(nextMonthId('2027-12'), '2028-01');
});
