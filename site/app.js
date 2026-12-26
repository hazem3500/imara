// عمارة – the monthly building accounts. Everything stays on this phone.
import { ar, parseAmount, monthName, nextMonthId, MONTHS } from './lib/arabic.js';
import {
  uid, DASH, AUTO, billShare, billSum, billFilled, cellValue, cellText, rowTotal, columnTotal, grandTotal,
  receiptFields, receiptAmount, receiptTenant, latestMonth, findMonth, makeNextMonth, monthTitle, starterMonth,
  emptyState, fingerprint,
} from './lib/model.js';
import { makeStore, decideImport, payloadFor, stateFromPayload } from './lib/store.js';
import { encodePayload, decodePayload } from './lib/link.js';
import { receiptCanvas } from './lib/receipt.js';

const store = makeStore(localStorage);
const app = document.getElementById('app');
const toastEl = document.getElementById('toast');
const printArea = document.getElementById('print-area');

const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

let state = null;        // everything saved
let monthId = null;      // the month on screen
let route = { view: 'home' };
let live = [];           // functions that refresh computed numbers while typing
const undoStack = [];
let editing = null;      // the field being typed in (one undo step per field)

// ---------- tiny DOM helper ----------
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'text') el.textContent = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
const icon = (name) => h('span', { class: 'ic ic-' + name, 'aria-hidden': 'true' });
const month = () => (state ? findMonth(state, monthId) : null);

// ---------- saving and undo ----------
let saveTimer = null;
let mirrorTimer = null;

function snapshotForUndo() {
  undoStack.push(JSON.stringify({ state, monthId }));
  if (undoStack.length > 60) undoStack.shift();
}

/** A change made with a button: one undo step, saved at once, screen redrawn. */
function change(fn, { redraw = true } = {}) {
  snapshotForUndo();
  editing = null;
  fn();
  saveNow();
  if (redraw) render();
}

/** A change while typing: one undo step per field, saved shortly after. */
function typing(fieldKey, fn) {
  if (editing !== fieldKey) { snapshotForUndo(); editing = fieldKey; }
  fn();
  live.forEach((f) => f());
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 400);
  showSaved(false);
}

function saveNow() {
  clearTimeout(saveTimer);
  try {
    store.save(state);
    showSaved(true);
  } catch (e) {
    toast('مش قادر أحفظ على التليفون. ابعت نسخة لنفسك على واتساب دلوقتي.', null, 9000);
  }
  scheduleMirror();
}

function undo() {
  const prev = undoStack.pop();
  if (!prev) return;
  const p = JSON.parse(prev);
  state = p.state;
  monthId = findMonth(state, p.monthId) ? p.monthId : latestMonth(state)?.id;
  editing = null;
  store.save(state);
  scheduleMirror();
  render();
  toast('رجعت آخر تغيير');
}

function showSaved(done) {
  document.querySelectorAll('.saved').forEach((el) => {
    el.classList.toggle('pending', !done);
    el.querySelector('.saved-text').textContent = done ? 'اتحفظ' : 'بيتحفظ…';
  });
  document.querySelectorAll('.undo-btn').forEach((b) => { b.hidden = !undoStack.length; });
}

// Keeps the latest data in this page's link while it's open in the browser, so that
// "Add to Home Screen" on iPhone (which has its own storage) starts with the same data.
function scheduleMirror() {
  if (standalone) return;
  clearTimeout(mirrorTimer);
  mirrorTimer = setTimeout(async () => {
    try {
      const enc = await encodePayload(payloadFor(state, 'mirror'));
      history.replaceState(history.state, '', location.pathname + location.search + '#' + enc);
    } catch { /* the link just stays as it was */ }
  }, 700);
}

let toastTimer;
function toast(msg, action, ms = 5000) {
  clearTimeout(toastTimer);
  toastEl.replaceChildren(h('span', {}, msg));
  if (action) toastEl.append(h('button', { class: 'toast-btn', onclick: () => { toastEl.classList.remove('show'); action.fn(); } }, action.label));
  toastEl.classList.add('show');
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
}

// ---------- navigation ----------
function go(view, extra = {}) {
  route = { view, ...extra };
  history.pushState({ route, monthId }, '', location.href);
  render();
  window.scrollTo(0, 0);
}
function back() {
  if (history.state && history.state.route && history.state.route.view !== 'home') history.back();
  else { route = { view: 'home' }; render(); }
}
addEventListener('popstate', (e) => {
  route = e.state?.route || { view: 'home' };
  if (e.state?.monthId && findMonth(state, e.state.monthId)) monthId = e.state.monthId;
  render();
});

// ---------- shared pieces ----------
function topBar(title, { home = false } = {}) {
  return h('header', { class: 'top' },
    home ? null : h('button', { class: 'back', onclick: back }, icon('back'), 'رجوع'),
    h('div', { class: 'top-title' }, title),
    h('div', { class: 'top-side' },
      h('button', { class: 'undo-btn', hidden: !undoStack.length, onclick: undo }, icon('undo'), 'تراجع'),
      h('span', { class: 'saved' }, icon('check'), h('span', { class: 'saved-text' }, 'اتحفظ'))),
  );
}

function numberInput({ value, placeholder, key, onValue, label, wide }) {
  const inp = h('input', {
    class: 'num' + (wide ? ' wide' : ''), type: 'text', inputmode: 'decimal', autocomplete: 'off', enterkeyhint: 'done',
    'aria-label': label, placeholder: placeholder || '',
  });
  inp.value = typeof value === 'number' ? ar(value) : '';
  inp.addEventListener('focus', () => inp.select());
  inp.addEventListener('input', () => typing(key, () => onValue(parseAmount(inp.value))));
  inp.addEventListener('blur', () => { const n = parseAmount(inp.value); inp.value = n === null ? '' : ar(n); editing = null; });
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
  return inp;
}

function textInput({ value, key, onValue, label, placeholder, cls }) {
  const inp = h('input', { class: 'txt ' + (cls || ''), type: 'text', 'aria-label': label, placeholder: placeholder || '', autocomplete: 'off', enterkeyhint: 'done' });
  inp.value = value || '';
  inp.addEventListener('input', () => typing(key, () => onValue(inp.value)));
  inp.addEventListener('blur', () => { editing = null; });
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
  return inp;
}

const liveText = (fn, cls = '') => {
  const el = h('span', { class: cls });
  const f = () => { el.textContent = fn(); };
  f(); live.push(f);
  return el;
};

const pounds = (n) => ar(n) + ' جنيه';

// ---------- screens ----------
function render() {
  live = [];
  const m = month();
  let screen;
  if (!state || !state.months.length) screen = welcome();
  else if (!m) { monthId = latestMonth(state).id; return render(); }
  else {
    const v = route.view;
    screen = v === 'bills' ? billsScreen(m)
      : v === 'person' ? personScreen(m, route.id)
      : v === 'table' ? tableScreen(m)
      : v === 'columns' ? columnsScreen(m)
      : v === 'receipts' ? receiptsScreen(m)
      : v === 'receipt' ? receiptScreen(m, route.id)
      : v === 'months' ? monthsScreen()
      : v === 'copy' ? copyScreen()
      : homeScreen(m);
  }
  app.replaceChildren(screen);
  showSaved(true);
}

function welcome() {
  const now = new Date();
  const id = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return h('main', { class: 'screen welcome' },
    h('div', { class: 'brand' }, h('img', { src: 'icons/icon.svg', alt: '', width: 72, height: 72 }), h('h1', {}, 'عمارة'), h('p', {}, 'حسابات العمارة كل شهر، على التليفون.')),
    standalone ? h('div', { class: 'card note' },
      h('h2', {}, 'مفيش بيانات هنا لسه'),
      h('p', {}, 'لو عندك الرابط الخاص بالعمارة على واتساب، افتحه تاني من هنا، أو افتح نسخة محفوظة كملف.')) : null,
    h('div', { class: 'stack' },
      h('button', { class: 'btn primary big', onclick: () => {
        state = emptyState();
        state.months.push(starterMonth(id));
        monthId = id;
        saveNow(); render();
      } }, icon('plus'), 'ابدأ حسابات عمارة جديدة'),
      importFileButton('افتح نسخة محفوظة (ملف)')),
  );
}

function homeScreen(m) {
  const latest = latestMonth(state);
  const isLatest = latest.id === m.id;
  const billsDone = m.bills.length > 0 && m.bills.every(billFilled);
  const nextId = nextMonthId(latest.id);

  const billLines = m.bills.map((b) => h('li', { class: 'bill-line' },
    h('span', { class: 'bill-name' }, b.label),
    billFilled(b) ? h('span', { class: 'ink' }, billSum(b)) : h('span', { class: 'muted' }, 'لسه ما اتكتبتش')));

  const people = m.people.map((p) => h('li', {},
    h('button', { class: 'row-btn', onclick: () => go('person', { id: p.id }) },
      h('span', { class: 'row-name' }, p.name || 'من غير اسم'),
      h('span', { class: 'row-num' }, ar(rowTotal(m, p))),
      icon('chev'))));

  const rent = m.columns[0];
  const step = (n, done, current, title, sub, body, actions) => h('section', { class: 'card step' + (current ? ' current' : '') + (done ? ' done' : '') },
    h('div', { class: 'step-head' },
      h('span', { class: 'step-n', 'aria-hidden': 'true' }, done ? icon('check') : ar(n)),
      h('div', {}, h('h2', {}, title), sub ? h('p', { class: 'sub' }, sub) : null)),
    body, actions ? h('div', { class: 'actions' }, actions) : null);

  return h('main', { class: 'screen home' },
    topBar(h('span', { class: 'bname' }, 'عمارة ', state.building.name && state.building.name !== 'العمارة' ? state.building.name : ''), { home: true }),
    h('div', { class: 'hero' },
      h('h1', {}, monthTitle(m)),
      h('button', { class: 'link-btn', onclick: () => go('months') }, icon('cal'), 'الشهور')),
    !isLatest ? h('div', { class: 'card note old' },
      h('p', {}, 'ده شهر قديم. تقدر تشوفه وتعدّل فيه.'),
      h('button', { class: 'btn', onclick: () => { monthId = latest.id; render(); } }, 'ارجع لـ', monthTitle(latest))) : null,

    step(1, billsDone, !billsDone, 'الفواتير', 'نور السلم والمياه والمصعد',
      h('ul', { class: 'bill-lines' }, billLines),
      h('button', { class: 'btn ' + (billsDone ? '' : 'primary'), onclick: () => go('bills') }, icon('edit'), billsDone ? 'تعديل الفواتير' : 'اكتب الفواتير')),

    step(2, false, billsDone, 'السكان', `${countWord(m.people.length, 'ساكن', 'ساكنين')} · دوس على أي حد عشان تعدّل`,
      h('div', {},
        h('ul', { class: 'rows' }, people),
        h('div', { class: 'total-row' },
          h('span', {}, 'الإجمالي'), h('strong', { class: 'row-num' }, pounds(grandTotal(m)))),
        rent ? h('div', { class: 'total-sub' }, h('span', {}, 'منه ', rent.label), h('span', { class: 'row-num' }, ar(columnTotal(m, rent)))) : null),
      [h('button', { class: 'btn', onclick: () => addPerson(m) }, icon('plus'), 'ساكن جديد'),
        h('button', { class: 'btn', onclick: () => go('table') }, icon('table'), 'الجدول كله')]),

    step(3, false, false, 'الإيصالات', m.receipts.length ? `${countWord(m.receipts.length, 'إيصال', 'إيصالات')} جاهزين` : 'مفيش إيصالات لسه',
      null,
      h('button', { class: 'btn ' + (billsDone ? 'primary' : ''), onclick: () => go('receipts') }, icon('receipt'), 'افتح الإيصالات')),

    isLatest ? h('section', { class: 'card next-month' },
      h('div', {}, h('h2', {}, 'الشهر الجاي'), h('p', { class: 'sub' }, `ينسخ السكان والإيجارات ومين بيدفع إيه. الفواتير تبدأ فاضية.`)),
      h('button', { class: 'btn primary', onclick: () => newMonth() }, icon('plus'), 'ابدأ شهر ', monthName(nextId).split(' ')[0])) : null,

    h('nav', { class: 'more' },
      h('button', { class: 'link-btn', onclick: () => go('copy') }, icon('share'), 'ابعت نسخة / افتح نسخة'),
      h('button', { class: 'link-btn', onclick: () => editBuilding() }, icon('edit'), 'اسم العمارة وعنوانها')),
    installHint(),
  );
}

function countWord(n, one, many) {
  if (n === 1) return one + ' واحد';
  if (n === 2) return ar(2) + ' ' + one;
  return ar(n) + ' ' + (n >= 3 && n <= 10 ? many : one);
}

function newMonth() {
  const last = latestMonth(state);
  const next = makeNextMonth(last);
  change(() => {
    store.snapshot(state, 'قبل ' + monthTitle(next));
    state.months.push(next);
    monthId = next.id;
  });
  toast('بدأنا ' + monthTitle(next) + '. اكتب الفواتير الجديدة.', { label: 'تراجع', fn: undo }, 7000);
  go('bills');
}

function addPerson(m) {
  const p = { id: uid('p'), name: '', cells: {} };
  for (const c of m.columns) p.cells[c.id] = c.bill ? AUTO : '';
  change(() => m.people.push(p), { redraw: false });
  go('person', { id: p.id, fresh: true });
}

function editBuilding() {
  route = { view: 'home' };
  const dlg = h('dialog', { class: 'sheet' },
    h('h2', {}, 'اسم العمارة وعنوانها'),
    h('label', { class: 'field' }, h('span', {}, 'اسم العمارة'), textInput({ value: state.building.name, key: 'bname', label: 'اسم العمارة', onValue: (v) => { state.building.name = v; } })),
    h('label', { class: 'field' }, h('span', {}, 'العنوان (بيتكتب في الإيصالات)'), textInput({ value: state.building.address, key: 'baddr', label: 'العنوان', onValue: (v) => { state.building.address = v; } })),
    h('button', { class: 'btn primary big', onclick: () => { dlg.close(); } }, 'تمام'));
  dlg.addEventListener('close', () => { dlg.remove(); saveNow(); render(); });
  document.body.append(dlg);
  dlg.showModal();
}

// ----- bills -----
function billsScreen(m) {
  const cards = m.bills.map((b, bi) => {
    const col = m.columns.find((c) => c.bill === b.id);
    const payers = m.people.filter((p) => p.cells[col?.id] === AUTO).length;
    const amounts = h('div', { class: 'amounts' });
    const drawAmounts = () => {
      amounts.replaceChildren(...b.amounts.map((v, i) => h('div', { class: 'amount' },
        i > 0 ? h('span', { class: 'op' }, '+') : null,
        numberInput({
          value: v, key: `bill-${b.id}-${i}`, label: `${b.label} رقم ${i + 1}`,
          placeholder: typeof b.hint?.[i] === 'number' ? ar(b.hint[i]) : '',
          onValue: (n) => { b.amounts[i] = n; },
        }),
        b.amounts.length > 1 ? h('button', { class: 'icon-btn', 'aria-label': 'شيل الرقم ده', onclick: () => change(() => b.amounts.splice(i, 1)) }, icon('x')) : null)));
    };
    drawAmounts();
    const hint = (b.hint || []).filter((x) => typeof x === 'number');
    return h('section', { class: 'card bill' },
      h('label', { class: 'field' }, h('span', {}, 'اسم الفاتورة'),
        textInput({ value: b.label, key: 'bl' + b.id, label: 'اسم الفاتورة', cls: 'title-input', onValue: (v) => { b.label = v; if (col) col.label = v; } })),
      h('div', { class: 'field' }, h('span', {}, 'الفلوس اللي على الفاتورة'), amounts,
        hint.length ? h('p', { class: 'hint' }, 'الشهر اللي فات: ', hint.map(ar).join(' + ')) : null,
        h('button', { class: 'btn small', onclick: () => change(() => b.amounts.push(null)) }, icon('plus'), 'رقم كمان')),
      h('div', { class: 'field inline' }, h('span', {}, 'تتقسم على'),
        numberInput({ value: b.divideBy, key: 'bd' + b.id, label: 'تتقسم على كام', onValue: (n) => { b.divideBy = n || 0; } }),
        payers && payers !== b.divideBy ? h('span', { class: 'muted small' }, `(في الجدول ${ar(payers)} بيدفعوا)`) : null),
      h('div', { class: 'result' }, h('span', { class: 'muted' }, 'على كل واحد'),
        liveText(() => { const s = billShare(b); return s === null ? '—' : pounds(s); }, 'result-num'),
        liveText(() => billSum(b), 'ink')),
      h('button', { class: 'btn danger small', onclick: () => removeBill(m, bi) }, icon('trash'), 'امسح الفاتورة دي'),
    );
  });
  return h('main', { class: 'screen' },
    topBar('فواتير ' + monthName(m.id)),
    h('p', { class: 'lead' }, 'اكتب الأرقام اللي على الفواتير. الحساب بيتعمل لوحده ويتقرّب لأقرب جنيه.'),
    cards,
    h('button', { class: 'btn', onclick: () => addBill(m) }, icon('plus'), 'فاتورة جديدة'),
    h('div', { class: 'sticky-foot' }, h('button', { class: 'btn primary big', onclick: back }, icon('check'), 'تمام')),
  );
}

function addBill(m) {
  change(() => {
    const b = { id: uid('b'), label: 'فاتورة جديدة', amounts: [null], divideBy: m.people.length || 1, hint: [] };
    const c = { id: uid('c'), label: b.label, bill: b.id };
    m.bills.push(b); m.columns.push(c);
    for (const p of m.people) p.cells[c.id] = AUTO;
  });
}

function removeBill(m, i) {
  const b = m.bills[i];
  change(() => {
    m.bills.splice(i, 1);
    const ci = m.columns.findIndex((c) => c.bill === b.id);
    if (ci >= 0) m.columns.splice(ci, 1);
  });
  toast(`اتمسحت فاتورة «${b.label}»`, { label: 'رجّعها', fn: undo }, 8000);
}

// ----- one person -----
function personScreen(m, id) {
  const p = m.people.find((x) => x.id === id);
  if (!p) { route = { view: 'home' }; return homeScreen(m); }
  const idx = m.people.indexOf(p);
  const rows = m.columns.map((c) => {
    const v = p.cells[c.id];
    if (c.bill) {
      const bill = m.bills.find((b) => b.id === c.bill);
      const share = bill ? billShare(bill) : null;
      const opt = (val, label) => h('button', {
        class: 'chip' + ((val === 'num' ? typeof v === 'number' : v === val || (val === DASH && (v === '' || v == null))) ? ' on' : ''),
        'aria-pressed': String(val === 'num' ? typeof v === 'number' : v === val),
        onclick: () => change(() => { p.cells[c.id] = val === 'num' ? (share ?? 0) : val; }),
      }, label);
      return h('div', { class: 'cell-row' },
        h('div', { class: 'cell-label' }, c.label),
        h('div', { class: 'chips' },
          opt(AUTO, share === null ? 'بيدفع نصيبه' : `بيدفع ${ar(share)}`),
          opt(DASH, 'مش بيدفع'),
          opt('num', 'مبلغ تاني')),
        typeof v === 'number' ? numberInput({ value: v, key: `cell-${p.id}-${c.id}`, label: c.label, onValue: (n) => { p.cells[c.id] = n ?? 0; } }) : null);
    }
    return h('div', { class: 'cell-row' },
      h('div', { class: 'cell-label' }, c.label),
      h('div', { class: 'cell-ctl' },
        numberInput({ value: v, key: `cell-${p.id}-${c.id}`, label: c.label, placeholder: v === DASH ? '—' : '', onValue: (n) => { p.cells[c.id] = n === null ? '' : n; } }),
        h('button', { class: 'chip' + (v === DASH ? ' on' : ''), 'aria-pressed': String(v === DASH), onclick: () => change(() => { p.cells[c.id] = v === DASH ? '' : DASH; }) }, 'مش بيدفع')));
  });
  const receipts = m.receipts.filter((r) => r.personId === p.id);
  return h('main', { class: 'screen' },
    topBar(p.name || 'ساكن جديد'),
    h('section', { class: 'card' },
      h('label', { class: 'field' }, h('span', {}, 'الاسم'),
        textInput({ value: p.name, key: 'pn' + p.id, label: 'الاسم', cls: 'title-input', placeholder: 'اكتب الاسم', onValue: (v) => { p.name = v; } })),
      rows,
      h('div', { class: 'total-row big' }, h('span', {}, 'الإجمالي'), liveText(() => pounds(rowTotal(m, p)), 'row-num'))),
    h('section', { class: 'card' },
      h('h2', {}, 'الإيصال'),
      receipts.length
        ? receipts.map((r) => h('button', { class: 'btn', onclick: () => go('receipt', { id: r.id }) }, icon('receipt'), 'افتح إيصال ', r.what || '', ' ', r.number ? ar(r.number) : ''))
        : h('button', { class: 'btn', onclick: () => addReceipt(m, p.id) }, icon('plus'), 'اعمل له إيصال')),
    h('section', { class: 'card quiet' },
      h('h2', {}, 'مكانه في الجدول'),
      h('div', { class: 'actions' },
        h('button', { class: 'btn small', disabled: idx === 0, onclick: () => change(() => { m.people.splice(idx, 1); m.people.splice(idx - 1, 0, p); }) }, icon('up'), 'لفوق'),
        h('button', { class: 'btn small', disabled: idx === m.people.length - 1, onclick: () => change(() => { m.people.splice(idx, 1); m.people.splice(idx + 1, 0, p); }) }, icon('down'), 'لتحت')),
      h('button', { class: 'btn danger small', onclick: () => {
        const name = p.name || 'الساكن';
        change(() => { m.people.splice(idx, 1); m.receipts = m.receipts.filter((r) => r.personId !== p.id); }, { redraw: false });
        back();
        toast(`اتمسح «${name}» من ${monthTitle(m)}`, { label: 'رجّعه', fn: undo }, 9000);
      } }, icon('trash'), 'امسح الساكن ده من الشهر')),
    h('div', { class: 'sticky-foot' }, h('button', { class: 'btn primary big', onclick: back }, icon('check'), 'تمام')),
  );
}

// ----- whole table -----
function paperTable(m, { clickable }) {
  const head = h('tr', {}, h('th', { class: 'name-col' }, ''), m.columns.map((c) => h('th', {}, c.label)), h('th', { class: 'tot-col' }, 'إجمالي'));
  const body = m.people.map((p) => h('tr', clickable ? { onclick: () => go('person', { id: p.id }), class: 'tap' } : {},
    h('th', { class: 'name-col', scope: 'row' }, p.name),
    m.columns.map((c) => h('td', {}, cellText(m, p, c))),
    h('td', { class: 'tot-col' }, ar(rowTotal(m, p)))));
  const foot = h('tr', { class: 'sum' }, h('th', { class: 'name-col', scope: 'row' }, 'الإجمالي'),
    m.columns.map((c) => { const t = columnTotal(m, c); return h('td', {}, t ? ar(t) : ''); }),
    h('td', { class: 'tot-col' }, ar(grandTotal(m))));
  return h('table', { class: 'paper' }, h('thead', {}, head), h('tbody', {}, body), h('tfoot', {}, foot));
}

function tableScreen(m) {
  return h('main', { class: 'screen wide' },
    topBar('جدول ' + monthName(m.id)),
    h('p', { class: 'lead' }, 'دوس على أي صف عشان تعدّله. الإجماليات بتتحسب لوحدها.'),
    h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': 'جدول الشهر' }, paperTable(m, { clickable: true })),
    h('div', { class: 'actions' },
      h('button', { class: 'btn', onclick: () => printTable(m) }, icon('print'), 'اطبع الجدول'),
      h('button', { class: 'btn', onclick: () => go('columns') }, icon('edit'), 'الأعمدة'),
      h('button', { class: 'btn', onclick: () => addPerson(m) }, icon('plus'), 'ساكن جديد')),
  );
}

function columnsScreen(m) {
  const rows = m.columns.map((c, i) => {
    const bill = c.bill && m.bills.find((b) => b.id === c.bill);
    return h('section', { class: 'card col-card' },
      h('label', { class: 'field' }, h('span', {}, bill ? 'عمود بيتحسب من فاتورة' : 'عمود'),
        textInput({ value: c.label, key: 'cl' + c.id, label: 'اسم العمود', cls: 'title-input', onValue: (v) => { c.label = v; if (bill) bill.label = v; } })),
      h('div', { class: 'actions' },
        h('button', { class: 'btn small', disabled: i === 0, onclick: () => change(() => { m.columns.splice(i, 1); m.columns.splice(i - 1, 0, c); }) }, icon('right'), 'يمين'),
        h('button', { class: 'btn small', disabled: i === m.columns.length - 1, onclick: () => change(() => { m.columns.splice(i, 1); m.columns.splice(i + 1, 0, c); }) }, icon('left'), 'شمال'),
        h('button', { class: 'btn small danger', onclick: () => {
          change(() => { m.columns.splice(i, 1); if (bill) m.bills = m.bills.filter((b) => b !== bill); });
          toast(`اتمسح عمود «${c.label}»`, { label: 'رجّعه', fn: undo }, 8000);
        } }, icon('trash'), 'امسح')));
  });
  return h('main', { class: 'screen' },
    topBar('أعمدة الجدول'),
    h('p', { class: 'lead' }, 'أول عمود هو الإيجار. الأعمدة اللي ليها فاتورة بتتحسب لوحدها.'),
    rows,
    h('button', { class: 'btn', onclick: () => change(() => { const c = { id: uid('c'), label: 'عمود جديد', bill: null }; m.columns.push(c); for (const p of m.people) p.cells[c.id] = ''; }) }, icon('plus'), 'عمود جديد'),
    h('div', { class: 'sticky-foot' }, h('button', { class: 'btn primary big', onclick: back }, icon('check'), 'تمام')),
  );
}

// ----- receipts -----
async function fontsReady() {
  try { await Promise.all([document.fonts.load('700 20px Kufi'), document.fonts.load('400 20px Ruqaa')]); } catch { /* draw anyway */ }
}

function receiptImg(m, r, scale = 1.2) {
  const img = h('img', { class: 'receipt-img', alt: 'صورة الإيصال' });
  fontsReady().then(() => { img.src = receiptCanvas(document, receiptFields(state, m, r), scale).toDataURL('image/png'); });
  return img;
}

function receiptsScreen(m) {
  const list = m.receipts.map((r) => h('section', { class: 'card receipt-card' },
    h('button', { class: 'receipt-thumb', onclick: () => go('receipt', { id: r.id }), 'aria-label': 'افتح الإيصال' }, receiptImg(m, r, 1)),
    h('div', { class: 'receipt-meta' },
      h('strong', {}, receiptTenant(m, r) || 'من غير اسم'),
      h('span', { class: 'row-num' }, pounds(receiptAmount(m, r))),
      !r.personId ? h('span', { class: 'tag' }, 'مش في الجدول') : null),
    h('div', { class: 'actions' },
      h('button', { class: 'btn primary', onclick: () => shareReceipt(m, r) }, icon('share'), 'ابعت صورة'),
      h('button', { class: 'btn', onclick: () => printReceipt(m, r) }, icon('print'), 'اطبع'),
      h('button', { class: 'btn', onclick: () => go('receipt', { id: r.id }) }, icon('edit'), 'تعديل'))));
  return h('main', { class: 'screen' },
    topBar('إيصالات ' + monthName(m.id)),
    h('p', { class: 'lead' }, 'كل إيصال متملي من حسابات الشهر. الإمضاء بيفضل فاضي عشان القلم.'),
    list.length ? list : h('p', { class: 'muted center' }, 'مفيش إيصالات الشهر ده.'),
    h('section', { class: 'card' },
      h('h2', {}, 'إيصال جديد'),
      h('div', { class: 'actions' },
        h('button', { class: 'btn', onclick: () => pickPersonForReceipt(m) }, icon('plus'), 'لحد من الجدول'),
        h('button', { class: 'btn', onclick: () => addReceipt(m, null) }, icon('plus'), 'لحد مش في الجدول'))),
  );
}

function pickPersonForReceipt(m) {
  const dlg = h('dialog', { class: 'sheet' },
    h('h2', {}, 'الإيصال لمين؟'),
    h('ul', { class: 'rows' }, m.people.map((p) => h('li', {}, h('button', { class: 'row-btn', onclick: () => { dlg.close(); addReceipt(m, p.id); } },
      h('span', { class: 'row-name' }, p.name), h('span', { class: 'row-num' }, ar(rowTotal(m, p))))))),
    h('button', { class: 'btn big', onclick: () => dlg.close() }, 'إلغاء'));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

function addReceipt(m, personId) {
  const r = { id: uid('r'), personId, amountFrom: personId ? 'total' : 'custom', amount: null, tenant: '', what: 'دكان', number: '' };
  change(() => m.receipts.push(r), { redraw: false });
  go('receipt', { id: r.id });
}

function receiptScreen(m, id) {
  const r = m.receipts.find((x) => x.id === id);
  if (!r) { route = { view: 'receipts' }; return receiptsScreen(m); }
  const preview = h('button', { class: 'receipt-preview', 'aria-label': 'كبّر الإيصال', onclick: () => showBig(m, r) });
  let t;
  const redrawPreview = () => {
    clearTimeout(t);
    t = setTimeout(async () => {
      await fontsReady();
      const c = receiptCanvas(document, receiptFields(state, m, r), 1.6);
      c.className = 'receipt-img';
      c.setAttribute('role', 'img');
      c.setAttribute('aria-label', 'الإيصال');
      preview.replaceChildren(c);
    }, 120);
  };
  redrawPreview();
  live.push(redrawPreview);
  const f = receiptFields(state, m, r);
  const p = r.personId && m.people.find((x) => x.id === r.personId);
  const field = (label, key, ph) => h('label', { class: 'field' }, h('span', {}, label),
    textInput({ value: typeof r[key] === 'number' ? ar(r[key]) : r[key] ?? '', key: 'r' + key + r.id, label, placeholder: ph, onValue: (v) => { r[key] = v; } }));

  const src = (val, label) => h('button', { class: 'chip' + (r.amountFrom === val ? ' on' : ''), 'aria-pressed': String(r.amountFrom === val), onclick: () => change(() => { r.amountFrom = val; if (val === 'custom' && r.amount == null) r.amount = receiptAmount(m, { ...r, amountFrom: 'total' }); }) }, label);

  return h('main', { class: 'screen' },
    topBar('إيصال ' + (f.tenant || '')),
    preview,
    h('div', { class: 'actions' },
      h('button', { class: 'btn primary', onclick: () => shareReceipt(m, r) }, icon('share'), 'ابعت صورة'),
      h('button', { class: 'btn', onclick: () => printReceipt(m, r) }, icon('print'), 'اطبع')),
    h('section', { class: 'card' },
      h('h2', {}, 'بيانات الإيصال'),
      p ? h('p', { class: 'sub' }, 'مربوط بـ «', p.name, '» في الجدول.') : h('p', { class: 'sub' }, 'الإيصال ده مش في الجدول، ومش بيدخل في إجمالي الشهر.'),
      h('label', { class: 'field' }, h('span', {}, 'وصلني من السيد'),
        textInput({ value: r.tenant || '', key: 'rt' + r.id, label: 'الاسم في الإيصال', placeholder: p ? p.name : 'الاسم بالكامل', onValue: (v) => { r.tenant = v; } })),
      h('div', { class: 'field' }, h('span', {}, 'المبلغ'),
        p ? h('div', { class: 'chips' }, src('total', 'إجمالي الشهر'), src('rent', 'الإيجار بس'), src('custom', 'مبلغ تاني')) : null,
        r.amountFrom === 'custom' || !p
          ? numberInput({ value: r.amount, key: 'ra' + r.id, label: 'المبلغ', wide: true, onValue: (n) => { r.amount = n; } })
          : null,
        h('p', { class: 'hint' }, liveText(() => pounds(receiptAmount(m, r))))),
      h('div', { class: 'two' }, field('عن إيجار', 'what', 'دكان / شقة'), field('نمرة', 'number', '')),
      h('label', { class: 'field' }, h('span', {}, 'الكائن بجهة (عنوان العمارة)'),
        textInput({ value: state.building.address, key: 'baddr-r', label: 'العنوان', onValue: (v) => { state.building.address = v; } })),
      h('div', { class: 'two' }, field('لمدة', 'period', 'شهر'), field('لغاية', 'to', 'نهايته')),
      h('div', { class: 'two' }, field('ابتداء من', 'from', f.from), field('تحريراً في', 'day', f.day)),
      p ? null : h('p', { class: 'hint' }, 'اللي بيتكتب بالحروف بيتعمل لوحده من المبلغ.')),
    h('button', { class: 'btn danger small', onclick: () => {
      change(() => { m.receipts = m.receipts.filter((x) => x !== r); }, { redraw: false });
      back();
      toast('اتمسح الإيصال', { label: 'رجّعه', fn: undo }, 8000);
    } }, icon('trash'), 'امسح الإيصال ده'),
  );
}

async function showBig(m, r) {
  await fontsReady();
  const img = h('img', { src: receiptCanvas(document, receiptFields(state, m, r), 2.5).toDataURL('image/png'), class: 'receipt-big', alt: 'الإيصال' });
  const dlg = h('dialog', { class: 'sheet wide-sheet' },
    h('div', { class: 'big-scroll' }, img),
    h('p', { class: 'sub' }, 'حرّك الإيصال يمين وشمال عشان تقراه.'),
    h('button', { class: 'btn big', onclick: () => dlg.close() }, 'تمام'));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

async function receiptBlob(m, r) {
  await fontsReady();
  const c = receiptCanvas(document, receiptFields(state, m, r), 2.5);
  return new Promise((res) => c.toBlob(res, 'image/png'));
}

function fileName(m, r) {
  return `ايصال-${(receiptTenant(m, r) || 'ايجار').replace(/\s+/g, '-')}-${m.id}.png`;
}

async function shareReceipt(m, r) {
  const blob = await receiptBlob(m, r);
  const file = new File([blob], fileName(m, r), { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'إيصال ' + monthName(m.id) }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  // No share sheet here (some in-app browsers): show the picture to save.
  const url = URL.createObjectURL(blob);
  const dlg = h('dialog', { class: 'sheet' },
    h('h2', {}, 'صورة الإيصال'),
    h('p', {}, 'اضغط على الصورة ضغطة طويلة واختار «حفظ الصورة»، وبعدين ابعتها على واتساب.'),
    h('img', { src: url, class: 'receipt-img', alt: 'صورة الإيصال' }),
    h('a', { class: 'btn', href: url, download: file.name }, icon('down'), 'نزّل الصورة'),
    h('button', { class: 'btn big', onclick: () => dlg.close() }, 'تمام'));
  dlg.addEventListener('close', () => { dlg.remove(); URL.revokeObjectURL(url); });
  document.body.append(dlg);
  dlg.showModal();
}

async function printReceipt(m, r) {
  await fontsReady();
  const c = receiptCanvas(document, receiptFields(state, m, r), 3);
  const img = h('img', { src: c.toDataURL('image/png'), class: 'print-receipt', alt: '' });
  printArea.className = 'print-receipt-page';
  printArea.replaceChildren(img);
  await img.decode().catch(() => {});
  window.print();
}

function printTable(m) {
  printArea.className = 'print-table-page';
  printArea.replaceChildren(
    h('div', { class: 'print-bills' }, m.bills.filter(billFilled).map((b) => h('div', {}, h('span', {}, b.label, ' '), h('span', { class: 'ink' }, billSum(b))))),
    h('h1', {}, monthTitle(m)),
    paperTable(m, { clickable: false }),
  );
  window.print();
}

// ----- months -----
function monthsScreen() {
  const list = state.months.slice().reverse().map((mm) => h('li', {}, h('button', { class: 'row-btn' + (mm.id === monthId ? ' current' : ''), onclick: () => { monthId = mm.id; route = { view: 'home' }; history.replaceState({ route, monthId }, '', location.href); render(); } },
    h('span', { class: 'row-name' }, monthTitle(mm)),
    h('span', { class: 'row-num' }, ar(grandTotal(mm))), icon('chev'))));
  return h('main', { class: 'screen' },
    topBar('الشهور'),
    h('p', { class: 'lead' }, 'كل الشهور محفوظة على التليفون ده. دوس على شهر عشان تشوفه.'),
    h('section', { class: 'card' }, h('ul', { class: 'rows' }, list)));
}

// ----- copy (backup) -----
async function copyLink() {
  const json = JSON.stringify(payloadFor(state, 'backup'));
  // Plain links open on every phone; very long ones are packed smaller.
  const enc = await encodePayload(payloadFor(state, 'backup'), { compress: json.length > 20000 });
  return location.origin + location.pathname + '#' + enc;
}

function copyScreen() {
  const snaps = store.snapshots().slice().reverse();
  return h('main', { class: 'screen' },
    topBar('نسخة من الحسابات'),
    h('section', { class: 'card note' },
      h('h2', {}, 'مهم'),
      h('p', {}, 'الحسابات محفوظة على التليفون ده بس. التليفونات مش بتتزامن لوحدها: لو حد تاني عايز يشوف أو يكمّل، ابعتوا له نسخة، واللي يعدّل بعده يبعت نسخة جديدة.')),
    h('section', { class: 'card' },
      h('h2', {}, 'ابعت نسخة'),
      h('p', { class: 'sub' }, 'رابط فيه كل الشهور. اللي يفتحه على تليفون تاني يلاقي نفس الحسابات.'),
      h('div', { class: 'actions' },
        h('button', { class: 'btn primary', onclick: async () => {
          const url = await copyLink();
          if (navigator.share) {
            try { await navigator.share({ title: 'نسخة حسابات العمارة', text: 'نسخة من حسابات العمارة لحد ' + monthTitle(latestMonth(state)) + ':', url }); return; } catch (e) { if (e.name === 'AbortError') return; }
          }
          try { await navigator.clipboard.writeText(url); toast('اتنسخ الرابط. الصقه في واتساب.'); } catch { prompt('انسخ الرابط ده:', url); }
        } }, icon('share'), 'ابعت رابط'),
        h('button', { class: 'btn', onclick: () => downloadBackup() }, icon('down'), 'احفظ ملف'))),
    h('section', { class: 'card' },
      h('h2', {}, 'افتح نسخة'),
      h('p', { class: 'sub' }, 'لو معاك رابط، افتحه بس. لو معاك ملف، اختاره من هنا. هنسألك قبل ما نغيّر حاجة.'),
      importFileButton('اختار ملف النسخة')),
    snaps.length ? h('section', { class: 'card quiet' },
      h('h2', {}, 'نسخ قديمة على التليفون ده'),
      h('p', { class: 'sub' }, 'بتتحفظ لوحدها قبل أي شهر جديد أو قبل ما تفتح نسخة تانية.'),
      h('ul', { class: 'rows' }, snaps.map((s) => h('li', {}, h('button', { class: 'row-btn', onclick: () => restoreSnapshot(s) },
        h('span', { class: 'row-name' }, s.reason || 'نسخة'),
        h('span', { class: 'muted small' }, new Date(s.at).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' }))))))) : null,
  );
}

function downloadBackup() {
  const blob = new Blob([JSON.stringify(payloadFor(state, 'backup'))], { type: 'application/json' });
  const name = `عمارة-نسخة-${latestMonth(state).id}.json`;
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file], title: 'نسخة حسابات العمارة' }).catch(() => {});
    return;
  }
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
}

function importFileButton(label) {
  const inp = h('input', { type: 'file', accept: '.json,application/json,text/plain', hidden: true, onchange: async () => {
    const file = inp.files[0];
    if (!file) return;
    try {
      const incoming = stateFromPayload(JSON.parse(await file.text()));
      if (!incoming) throw new Error('bad');
      offerImport(incoming, 'file');
    } catch { toast('الملف ده مش نسخة من عمارة.'); }
  } });
  return h('label', { class: 'btn' }, icon('up'), label, inp);
}

function restoreSnapshot(s) {
  askChoice({
    title: 'ترجع للنسخة دي؟',
    body: 'الحسابات اللي على التليفون دلوقتي هتتحفظ كنسخة قديمة كمان، فتقدر ترجع لها.',
    keep: 'لا، خليني زي ما أنا',
    take: 'أيوه، رجّع النسخة دي',
    onTake: () => replaceWith(s.state, 'قبل استرجاع نسخة'),
  });
}

function replaceWith(incoming, reason) {
  change(() => {
    store.snapshot(state, reason);
    state = incoming;
    monthId = latestMonth(state)?.id;
    route = { view: 'home' };
  });
  store.markSeen(fingerprint(incoming));
  toast('اتفتحت النسخة.', { label: 'تراجع', fn: undo }, 9000);
}

function askChoice({ title, body, keep, take, onTake, onKeep }) {
  const dlg = h('dialog', { class: 'sheet choice' },
    h('h2', {}, title), h('p', {}, body),
    h('button', { class: 'btn primary big', onclick: () => { dlg.close(); onKeep && onKeep(); } }, keep),
    h('button', { class: 'btn big', onclick: () => { dlg.close(); onTake(); } }, take));
  dlg.addEventListener('cancel', () => onKeep && onKeep());
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

function describe(s) {
  const last = latestMonth(s);
  return last ? `${countWord(s.months.length, 'شهر', 'شهور')}، آخرهم ${monthTitle(last)}` : 'فاضية';
}

function offerImport(incoming, source) {
  const decision = decideImport(state, incoming, store.seen());
  if (decision === 'ignore') { if (source === 'file') toast('النسخة دي هي نفس اللي على التليفون.'); return; }
  if (decision === 'import') {
    state = incoming;
    monthId = latestMonth(state).id;
    store.save(state);
    store.markSeen(fingerprint(incoming));
    render();
    toast('أهلاً! الحسابات اتحفظت على التليفون ده.');
    return;
  }
  askChoice({
    title: 'الرابط ده فيه حسابات مختلفة',
    body: `اللي على التليفون: ${describe(state)}. اللي في ${source === 'file' ? 'الملف' : 'الرابط'}: ${describe(incoming)}. لو فتحت اللي في الرابط، اللي على التليفون هيتحفظ كنسخة قديمة.`,
    keep: 'خليني على اللي على التليفون',
    take: `افتح اللي في ${source === 'file' ? 'الملف' : 'الرابط'}`,
    onTake: () => replaceWith(incoming, 'قبل فتح نسخة تانية'),
    onKeep: () => store.markSeen(fingerprint(incoming)),
  });
}

// ----- install hint -----
function installHint() {
  if (standalone || localStorage.getItem('imara.hideInstall')) return null;
  const steps = isIOS
    ? 'في سفاري: دوس على زرار المشاركة (المربع اللي فيه سهم) وبعدين «إضافة إلى الشاشة الرئيسية».'
    : 'في كروم: دوس على النقط التلاتة فوق وبعدين «إضافة إلى الشاشة الرئيسية» أو «تثبيت التطبيق».';
  const card = h('section', { class: 'card note install' },
    h('h2', {}, 'خلّيها على الشاشة الرئيسية'),
    h('p', {}, 'عشان تفتحها بسهولة كل شهر وتشتغل من غير نت. ', steps),
    isIOS ? h('p', { class: 'sub' }, 'لو فتحتها من جوه واتساب، افتحها الأول في سفاري.') : null,
    h('button', { class: 'btn small', onclick: () => { localStorage.setItem('imara.hideInstall', '1'); card.remove(); } }, 'خلاص، فهمت'));
  return card;
}

// ---------- start ----------
async function start() {
  state = store.load();
  monthId = state ? latestMonth(state)?.id : null;
  if (history.state?.route) { route = history.state.route; if (history.state.monthId && state && findMonth(state, history.state.monthId)) monthId = history.state.monthId; }
  else history.replaceState({ route, monthId }, '', location.href);
  render();

  if (location.hash.includes('d=')) {
    try {
      const incoming = stateFromPayload(await decodePayload(location.hash));
      if (incoming) offerImport(incoming, 'link');
    } catch (e) {
      toast(e.message === 'old-browser' ? 'المتصفح ده قديم ومش قادر يفتح الرابط. جرّب كروم أو سفاري.' : 'الرابط ده ناقص أو بايظ. اطلب الرابط تاني.', null, 9000);
    }
  }
  if (state && state.months.length) scheduleMirror();
  navigator.storage?.persist?.().catch(() => {});
}

addEventListener('hashchange', async () => {
  if (!location.hash.includes('d=')) return;
  try {
    const incoming = stateFromPayload(await decodePayload(location.hash));
    if (incoming) offerImport(incoming, 'link');
  } catch { /* ignore */ }
});

// Data saved in another tab of this browser
addEventListener('storage', (e) => {
  if (e.key === 'imara.state' && e.newValue) {
    state = store.load();
    if (!findMonth(state, monthId)) monthId = latestMonth(state)?.id;
    render();
  }
});

addEventListener('afterprint', () => { printArea.replaceChildren(); printArea.className = ''; });
addEventListener('pagehide', () => { if (saveTimer) saveNow(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && saveTimer) saveNow(); });

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

start();

// for tests in a browser
window.__imara = { get state() { return state; }, store };
