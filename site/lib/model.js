// The building's data, the sums, and starting a new month. No DOM here: tests run this in Node.
import { nextMonthId, monthName, MONTHS, ar } from './arabic.js';

export const SCHEMA = 1;

// A cell in the table:
//   number  -> pays this amount
//   '-'     -> doesn't pay this (a dash on paper)
//   ''      -> left empty
//   'auto'  -> (bill columns only) pays this month's share of the bill
export const DASH = '-';
export const AUTO = 'auto';

let seq = 0;
export function uid(prefix = 'x') {
  seq = (seq + 1) % 1e6;
  return prefix + Date.now().toString(36) + seq.toString(36) + Math.random().toString(36).slice(2, 6);
}

export function emptyState() {
  return { schema: SCHEMA, building: { name: 'العمارة', address: '' }, months: [], updatedAt: 0 };
}

/** A starting month for someone opening the app without a private link. */
export function starterMonth(id) {
  const col = (label, bill = null) => ({ id: uid('c'), label, bill });
  const bills = [
    { id: uid('b'), label: 'نور السلم', amounts: [null, null], divideBy: 10, hint: [] },
    { id: uid('b'), label: 'مياه', amounts: [null], divideBy: 10, hint: [] },
  ];
  return {
    id,
    bills,
    columns: [col('إيجار'), col('مياه', bills[1].id), col('نور السلم', bills[0].id)],
    people: [],
    receipts: [],
  };
}

// ---------- sums ----------

export function billTotal(bill) {
  return (bill.amounts || []).reduce((a, v) => a + (typeof v === 'number' ? v : 0), 0);
}

export function billFilled(bill) {
  return (bill.amounts || []).some((v) => typeof v === 'number');
}

/** Each person's share, rounded to the nearest pound. null while the bill is empty. */
export function billShare(bill) {
  if (!billFilled(bill)) return null;
  const by = Number(bill.divideBy) || 0;
  if (by <= 0) return null;
  return Math.round(billTotal(bill) / by);
}

/** "٤٠٥ + ٣٠٨ = ٧١٣ ÷ ١٤ = ٥١" the way it's written on paper. */
export function billSum(bill) {
  const nums = (bill.amounts || []).filter((v) => typeof v === 'number');
  if (!nums.length) return '';
  const share = billShare(bill);
  let s = nums.map(ar).join(' + ');
  if (nums.length > 1) s += ' = ' + ar(billTotal(bill));
  s += ' ÷ ' + ar(bill.divideBy) + ' = ' + (share === null ? '؟' : ar(share));
  return s;
}

/** What a cell adds to the totals (number), whatever the cell holds. */
export function cellValue(month, person, column) {
  const v = person.cells?.[column.id];
  if (typeof v === 'number') return v;
  if (v === AUTO && column.bill) {
    const bill = month.bills.find((b) => b.id === column.bill);
    return (bill && billShare(bill)) || 0;
  }
  return 0;
}

export function rowTotal(month, person) {
  return month.columns.reduce((a, c) => a + cellValue(month, person, c), 0);
}

export function columnTotal(month, column) {
  return month.people.reduce((a, p) => a + cellValue(month, p, column), 0);
}

export function grandTotal(month) {
  return month.people.reduce((a, p) => a + rowTotal(month, p), 0);
}

/** How a cell reads in the table: '٥١', '—' or ''. */
export function cellText(month, person, column) {
  const v = person.cells?.[column.id];
  if (v === DASH) return '—';
  if (v === '' || v === undefined || v === null) return '';
  if (v === AUTO) {
    const bill = month.bills.find((b) => b.id === column.bill);
    const s = bill && billShare(bill);
    return s === null || s === undefined ? '…' : ar(s);
  }
  return ar(v);
}

// ---------- receipts ----------

export function receiptAmount(month, r) {
  if (r.personId) {
    const p = month.people.find((x) => x.id === r.personId);
    if (p && r.amountFrom !== 'custom') {
      if (r.amountFrom === 'rent') {
        const rent = month.columns[0];
        return rent ? cellValue(month, p, rent) : 0;
      }
      return rowTotal(month, p);
    }
  }
  return Number(r.amount) || 0;
}

export function receiptTenant(month, r) {
  if (r.tenant) return r.tenant;
  const p = r.personId && month.people.find((x) => x.id === r.personId);
  return p ? p.name : '';
}

/** Filled-in receipt fields, with the month's defaults where nothing was typed. */
export function receiptFields(state, month, r) {
  const [y, m] = month.id.split('-').map(Number);
  return {
    amount: receiptAmount(month, r),
    tenant: receiptTenant(month, r),
    what: r.what ?? 'دكان',
    number: r.number ?? '',
    location: r.location ?? state.building.address ?? '',
    period: r.period ?? 'شهر',
    from: r.from || `أول ${MONTHS[m - 1]} ${ar(y)}`,
    to: r.to || 'نهايته',
    day: r.day || `${ar(1)}/${ar(m)}`,
    year: ar(y),
  };
}

/**
 * Every resident gets a receipt. Runs once per month (deletions stay deleted). Ids come from the
 * person, so opening the same private link twice gives identical data.
 */
export function receiptsForAll(month) {
  if (month.allReceipts) return month;
  const have = new Set(month.receipts.map((r) => r.personId).filter(Boolean));
  const added = month.people.filter((p) => !have.has(p.id)).map((p) => ({
    id: 'r-' + p.id, personId: p.id, amountFrom: 'total', amount: null, tenant: '', what: 'شقة', number: '',
  }));
  // (autoReceipt below recognises these while nobody has changed them.)
  month.receipts.push(...added);
  month.allReceipts = true;
  return month;
}

// ---------- months ----------

export function latestMonth(state) {
  return state.months[state.months.length - 1] || null;
}

export function findMonth(state, id) {
  return state.months.find((m) => m.id === id) || null;
}

/**
 * Copies the last month into the next one: people, columns, fixed amounts and who pays what.
 * Bills start empty, with last month's figures kept as a hint.
 */
export function makeNextMonth(prev) {
  const copy = JSON.parse(JSON.stringify(prev));
  copy.id = nextMonthId(prev.id);
  for (const b of copy.bills) {
    const filled = (b.amounts || []).filter((v) => typeof v === 'number');
    b.hint = filled.length ? (b.amounts || []).slice() : b.hint || [];
    b.amounts = (b.amounts || [null]).map(() => null);
  }
  for (const r of copy.receipts) {
    // Dates follow the new month unless someone typed their own wording.
    delete r.from; delete r.day;
  }
  delete copy.closedAt;
  return copy;
}

export function addNextMonth(state) {
  const last = latestMonth(state);
  if (!last) return state;
  state.months.push(makeNextMonth(last));
  return state;
}

export function monthTitle(month) {
  return 'شهر ' + monthName(month.id);
}

// ---------- versions ----------

/**
 * Brings saved data from any older version up to the current shape. Never drops months or fields
 * it does not know: a newer field is kept as it is.
 */
export function migrate(raw) {
  if (!raw || typeof raw !== 'object') return emptyState();
  const s = { ...raw };
  if (!s.schema) s.schema = 1; // the first version had no number
  if (!Array.isArray(s.months)) s.months = [];
  s.building = { name: 'العمارة', address: '', ...(s.building || {}) };
  for (const m of s.months) {
    m.bills ||= [];
    m.columns ||= [];
    m.people ||= [];
    m.receipts ||= [];
    for (const p of m.people) p.cells ||= {};
    for (const b of m.bills) { b.amounts ||= [null]; b.hint ||= []; }
  }
  s.months.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  // Old months stay as they were written; the month being worked on gets a receipt per resident.
  if (s.months.length) receiptsForAll(s.months[s.months.length - 1]);
  // Future schema numbers are left as they are, so an older app never rewrites newer data.
  return s;
}

/** Same content, ignoring when it was saved. */
export function sameData(a, b) {
  return contentKey(a) === contentKey(b);
}

// A receipt added automatically for a resident and never changed.
const autoReceipt = (r) => r.id === 'r-' + r.personId && r.amountFrom === 'total' && r.amount == null && !r.tenant
  && r.what === 'شقة' && !r.number && Object.keys(r).length === 7;

// The content that matters for "is this the same data": not the save time, and not the receipts
// added automatically, so a link opened before this change still counts as the same link.
function contentKey(s) {
  const months = Array.isArray(s.months)
    ? s.months.map((m) => ({ ...m, allReceipts: undefined, receipts: m.receipts?.filter((r) => !autoReceipt(r)) }))
    : s.months;
  return JSON.stringify({ ...s, months, updatedAt: 0, seen: undefined });
}

/** Short fingerprint of a state's content. */
export function fingerprint(s) {
  const str = contentKey(s);
  let h1 = 0x811c9dc5, h2 = 0x12345;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ c, 2246822519);
  }
  return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36);
}
