// Arabic digits, number parsing, month names and amounts written in words.

const AR = '٠١٢٣٤٥٦٧٨٩';
const FA = '۰۱۲۳۴۵۶۷۸۹';

/** Shows a number with Arabic digits (٣٨٨). Empty for null/undefined. */
export function ar(n) {
  if (n === null || n === undefined || n === '') return '';
  return String(n).replace(/[0-9]/g, (d) => AR[d]).replace(/\./g, '٫').replace(/-/g, '−');
}

/** Same text with Western digits; accepts Arabic, Persian and Western digits. */
export function toLatinDigits(s) {
  return String(s ?? '')
    .replace(/[٠-٩]/g, (d) => AR.indexOf(d))
    .replace(/[۰-۹]/g, (d) => FA.indexOf(d))
    .replace(/[٫,،]/g, '.')
    .replace(/[٬\s]/g, '');
}

/** Reads a typed amount. Returns a number, or null when the box is empty or not a number. */
export function parseAmount(s) {
  const t = toLatinDigits(s).replace(/[^0-9.]/g, '');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

/** '2027-01' -> 'يناير ٢٠٢٧' */
export function monthName(id) {
  const [y, m] = id.split('-').map(Number);
  return `${MONTHS[m - 1]} ${ar(y)}`;
}

export function nextMonthId(id) {
  let [y, m] = id.split('-').map(Number);
  m += 1;
  if (m > 12) { m = 1; y += 1; }
  return `${y}-${String(m).padStart(2, '0')}`;
}

// ---------- amounts in words ----------
// Counted nouns are masculine (جنيه، ألف، مليون), so 3–10 take the feminine form (ثلاثة).
const ONES = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة'];
const TEENS = ['', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
const TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
const HUNDREDS = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];

function below100(n) {
  if (n <= 10) return ONES[n];
  if (n < 20) return TEENS[n - 10];
  const o = n % 10;
  const t = TENS[Math.floor(n / 10)];
  return o ? `${ONES[o]} و${t}` : t;
}

function below1000(n) {
  const h = Math.floor(n / 100);
  const r = n % 100;
  const parts = [];
  if (h) parts.push(HUNDREDS[h]);
  if (r) parts.push(below100(r));
  return parts.join(' و');
}

// How many thousands / millions: ألف، ألفان، ثلاثة آلاف، أحد عشر ألفاً، مائة ألف
function scale(n, one, two, plural, accusative) {
  if (n === 1) return one;
  if (n === 2) return two;
  const r = n % 100;
  const words = below1000(n);
  if (r >= 3 && r <= 10) return `${words} ${plural}`;
  if (r >= 11) return `${words} ${accusative}`;
  return `${words} ${one}`; // 100, 200, 101, 102 … ألف
}

/** Whole number in Arabic words, masculine counted noun. 0 -> 'صفر'. */
export function numberWords(n) {
  n = Math.floor(Math.abs(n));
  if (n === 0) return 'صفر';
  const parts = [];
  const millions = Math.floor(n / 1e6);
  const thousands = Math.floor((n % 1e6) / 1000);
  const rest = n % 1000;
  if (millions) parts.push(scale(millions, 'مليون', 'مليونان', 'ملايين', 'مليوناً'));
  if (thousands) parts.push(scale(thousands, 'ألف', 'ألفان', 'آلاف', 'ألفاً'));
  if (rest) parts.push(below1000(rest));
  return parts.join(' و');
}

/**
 * An amount of pounds as written on a receipt:
 * 1 جنيه واحد · 2 جنيهان · 5 خمسة جنيهات · 15 خمسة عشر جنيهاً · 377 ثلاثمائة وسبعة وسبعون جنيهاً · 7500 سبعة آلاف وخمسمائة جنيه
 */
export function poundsWords(amount) {
  const n = Math.round(Math.abs(Number(amount) || 0));
  if (n === 0) return 'صفر جنيه';
  if (n === 1) return 'جنيه واحد';
  if (n === 2) return 'جنيهان';
  const r = n % 100;
  const words = numberWords(n);
  if (r >= 3 && r <= 10) return `${words} جنيهات`;
  if (r >= 11) return `${words} جنيهاً`;
  // The noun follows a hundred, thousand or million directly, so it is joined to it:
  // مائتا جنيه، ألفا جنيه، أحد عشر ألف جنيه
  const joined = words
    .replace(/(مائتان|ألفان|مليونان)$/, (w) => w.slice(0, -1))
    .replace(/ألفاً$/, 'ألف')
    .replace(/مليوناً$/, 'مليون');
  return `${joined} جنيه`;
}
