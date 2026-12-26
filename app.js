// عمارة – the monthly building accounts. Everything stays on this phone.
import { ar, parseAmount, monthName, nextMonthId } from './lib/arabic.js';
import {
  uid, DASH, AUTO, billShare, billSum, billFilled, cellText, rowTotal, columnTotal, grandTotal,
  receiptFields, receiptAmount, receiptTenant, latestMonth, findMonth, makeNextMonth, monthTitle, starterMonth,
  emptyState, fingerprint,
} from './lib/model.js';
import { makeStore, decideImport, payloadFor, stateFromPayload } from './lib/store.js';
import { encodePayload, decodePayload } from './lib/link.js';
import { receiptCanvas, W as RW, H as RH } from './lib/receipt.js';

const store = makeStore(localStorage);
const app = document.getElementById('app');
const toastEl = document.getElementById('toast');
const printArea = document.getElementById('print-area');

const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const TABS = ['home', 'bills', 'people', 'receipts', 'more'];

let state = null;
let monthId = null;
let route = { view: 'home' };
let peopleView = 'list';
let zoomed = false;
let live = [];
const undoStack = [];
let editing = null;

// ---------- DOM helpers ----------
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

// Lucide icons (ISC licence), inline so they take the text colour.
const ICONS = {
  back: '<path d="m9 18 6-6-6-6"/>',
  chev: '<path d="m15 18-6-6 6-6"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"/>',
  edit: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
  table: '<path d="M12 3v18"/><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/>',
  receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 17.5v-11"/>',
  bolt: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
  share: '<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="m16 6-4-4-4 4"/><path d="M12 2v13"/>',
  print: '<path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"/><rect x="6" y="14" width="12" height="8" rx="1"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  cal: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
  up: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  down: '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
  right: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  left: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
  zoom: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/><path d="M11 8v6"/><path d="M8 11h6"/>',
  building: '<rect width="16" height="20" x="4" y="2" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01"/><path d="M16 6h.01"/><path d="M12 6h.01"/><path d="M12 10h.01"/><path d="M12 14h.01"/><path d="M16 10h.01"/><path d="M16 14h.01"/><path d="M8 10h.01"/><path d="M8 14h.01"/>',
  phone: '<rect width="14" height="20" x="5" y="2" rx="2"/><path d="M12 18h.01"/>',
  history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  columns: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="M15 3v18"/>',
};
const FLIP = new Set(['undo']);
function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', 'svg' + (FLIP.has(name) ? ' flip' : ''));
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = ICONS[name] || '';
  return s;
}

const month = () => (state ? findMonth(state, monthId) : null);
const pounds = (n) => ar(n) + ' جنيه';
const short = (id) => monthName(id).split(' ')[0];

// ---------- saving and undo ----------
let saveTimer = null;
let mirrorTimer = null;

function snapshotForUndo() {
  undoStack.push(JSON.stringify({ state, monthId }));
  if (undoStack.length > 80) undoStack.shift();
}

/** A change made with a button: one undo step, saved at once, screen redrawn. */
function change(fn, { redraw = true } = {}) {
  hideToast();
  snapshotForUndo();
  editing = null;
  fn();
  saveNow();
  if (redraw) render();
}

/** A change while typing: one undo step per field, saved shortly after. */
function typing(fieldKey, fn) {
  if (editing !== fieldKey) { hideToast(); snapshotForUndo(); editing = fieldKey; }
  fn();
  live.forEach((f) => f());
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 400);
  showSaved(false);
}

function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  try {
    store.save(state);
    showSaved(true);
  } catch {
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
  toast('رجعنا آخر تغيير.');
}

// "Saved" only shows for a moment after a change; saving is automatic, so it stays out of the way.
let savedTimer, savedVisible = false;
function showSaved(done, flash = true) {
  if (flash) {
    savedVisible = true;
    clearTimeout(savedTimer);
    if (done) savedTimer = setTimeout(() => { savedVisible = false; document.querySelectorAll('.status').forEach((el) => el.classList.remove('show')); }, 1600);
  }
  document.querySelectorAll('.status').forEach((el) => {
    el.classList.toggle('show', savedVisible);
    el.classList.toggle('pending', !done);
    el.lastChild.textContent = done ? 'اتحفظ' : 'بيتحفظ…';
  });
  document.querySelectorAll('.undo-btn').forEach((b) => { b.hidden = !undoStack.length; });
}

// Keeps the latest data in this page's link while it's open in the browser, so that
// "Add to Home Screen" on iPhone (which has its own storage) starts with the same data.
function scheduleMirror() {
  if (standalone || !state) return;
  clearTimeout(mirrorTimer);
  mirrorTimer = setTimeout(async () => {
    try {
      const enc = await encodePayload(payloadFor(state, 'mirror'));
      history.replaceState(history.state, '', location.pathname + location.search + '#' + enc);
    } catch { /* the link stays as it was */ }
  }, 700);
}

let toastTimer;
function hideToast() { clearTimeout(toastTimer); toastEl.classList.remove('show'); }
function toast(msg, action, ms = 5000) {
  clearTimeout(toastTimer);
  toastEl.replaceChildren(h('span', {}, msg));
  if (action) toastEl.append(h('button', { class: 'btn sm primary', onclick: () => { hideToast(); action.fn(); } }, action.undo ? icon('undo') : null, action.label));
  toastEl.classList.toggle('has-action', !!action);
  toastEl.classList.add('show');
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
}

// ---------- navigation ----------
function go(view, extra = {}) {
  route = { view, ...extra };
  if (TABS.includes(view)) history.replaceState({ route, monthId }, '', location.href);
  else history.pushState({ route, monthId }, '', location.href);
  render();
  window.scrollTo(0, 0);
}
function back() {
  if (history.state?.route && !TABS.includes(history.state.route.view)) history.back();
  else { route = { view: 'home' }; render(); }
}
addEventListener('popstate', (e) => {
  route = e.state?.route || { view: 'home' };
  if (e.state?.monthId && state && findMonth(state, e.state.monthId)) monthId = e.state.monthId;
  render();
});
addEventListener('scroll', () => {
  const t = document.querySelector('.top');
  if (t) t.classList.toggle('scrolled', scrollY > 4);
}, { passive: true });

// ---------- shared pieces ----------
function topBar(title, { tab = false } = {}) {
  return h('header', { class: 'top' },
    tab ? null : h('button', { class: 'btn ghost sm', onclick: back }, icon('back'), 'رجوع'),
    h('div', { class: 'top-title' }, title),
    h('div', { class: 'top-side' },
      h('button', { class: 'btn ghost sm undo-btn', hidden: !undoStack.length, onclick: undo }, icon('undo'), 'تراجع'),
      h('span', { class: 'status', role: 'status' }, h('span', { class: 'dot' }), 'اتحفظ')),
  );
}

function tabBar(active) {
  const tab = (view, ic, label) => h('button', { class: 'tab', 'aria-current': active === view ? 'page' : null, onclick: () => go(view) }, icon(ic), label);
  return h('nav', { class: 'tabs', 'aria-label': 'الأقسام' }, h('div', { class: 'tabs-in' },
    tab('home', 'home', 'الشهر'), tab('bills', 'bolt', 'الفواتير'), tab('people', 'users', 'السكان'),
    tab('receipts', 'receipt', 'الإيصالات'), tab('more', 'more', 'المزيد')));
}

function doneFoot(label = 'تمام') {
  return h('div', { class: 'foot' }, h('button', { class: 'btn primary lg block', onclick: back }, icon('check'), label));
}

function pageHead(eyebrow, title) {
  return h('div', { class: 'page-head' }, eyebrow ? h('div', { class: 'eyebrow' }, eyebrow) : null, h('h1', {}, title));
}

function numberInput({ value, placeholder, key, onValue, label, full, onEmptyBlur }) {
  const inp = h('input', {
    class: 'input num' + (full ? ' full' : ''), type: 'text', inputmode: 'decimal', autocomplete: 'off', enterkeyhint: 'done',
    'aria-label': label, placeholder: placeholder || '',
  });
  inp.value = typeof value === 'number' ? ar(value) : '';
  inp.addEventListener('focus', () => inp.select());
  inp.addEventListener('input', () => typing(key, () => onValue(parseAmount(inp.value))));
  inp.addEventListener('blur', () => {
    const n = parseAmount(inp.value);
    inp.value = n === null ? '' : ar(n);
    editing = null;
    if (n === null && onEmptyBlur) setTimeout(onEmptyBlur, 0);
  });
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
  return inp;
}

function textInput({ value, key, onValue, label, placeholder, cls }) {
  const inp = h('input', { class: 'input ' + (cls || ''), type: 'text', 'aria-label': label, placeholder: placeholder || '', autocomplete: 'off', enterkeyhint: 'done' });
  inp.value = value || '';
  inp.addEventListener('input', () => typing(key, () => onValue(inp.value)));
  inp.addEventListener('blur', () => { editing = null; });
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
  return inp;
}

function seg(options, current, onPick, label) {
  return h('div', { class: 'seg', role: 'group', 'aria-label': label },
    options.map(([val, text]) => h('button', { 'aria-pressed': String(current === val), onclick: () => onPick(val) }, text)));
}

const liveText = (fn, tag = 'span', cls = '') => {
  const el = h(tag, { class: cls });
  const f = () => { el.textContent = fn(); };
  f(); live.push(f);
  return el;
};

function countWord(n, one, many) {
  if (n === 1) return one + ' واحد';
  if (n === 2) return ar(2) + ' ' + one;
  return ar(n) + ' ' + (n >= 3 && n <= 10 ? many : one);
}

function sheetDialog(...kids) {
  const dlg = h('dialog', { class: 'sheet' }, ...kids);
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

// ---------- screens ----------
function render() {
  live = [];
  document.querySelector('.dock')?.remove();
  const m = month();
  let screen;
  if (!state || !state.months.length) screen = welcome();
  else if (!m) { monthId = latestMonth(state).id; return render(); }
  else {
    const v = route.view;
    screen = v === 'bills' ? billsScreen(m)
      : v === 'people' ? peopleScreen(m)
      : v === 'person' ? personScreen(m, route.id)
      : v === 'columns' ? columnsScreen(m)
      : v === 'receipts' ? receiptsScreen(m)
      : v === 'receipt' ? receiptScreen(m, route.id)
      : v === 'months' ? monthsScreen()
      : v === 'more' ? moreScreen()
      : homeScreen(m);
  }
  app.replaceChildren(screen);
  if (state?.months.length && TABS.includes(route.view)) app.append(tabBar(route.view));
  showSaved(true, false);
}

function welcome() {
  const now = new Date();
  const id = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return h('main', { class: 'screen welcome' },
    h('div', { class: 'brand' },
      h('img', { src: 'icons/icon.svg', alt: '', width: 64, height: 64 }),
      h('h1', {}, 'العمارة'),
      h('p', { class: 'muted' }, 'حسابات العمارة كل شهر: الفواتير والسكان والإيصالات.')),
    standalone ? h('div', { class: 'card card-pad' },
      h('h2', {}, 'مفيش حسابات هنا لسه'),
      h('p', { class: 'muted' }, 'لو عندك الرابط الخاص بالعمارة على واتساب، افتحه تاني، أو افتح نسخة محفوظة كملف.')) : null,
    h('div', { class: 'actions' },
      h('button', { class: 'btn primary lg block', onclick: () => {
        state = emptyState();
        state.months.push(starterMonth(id));
        monthId = id;
        saveNow(); render();
      } }, icon('plus'), 'ابدأ حسابات عمارة جديدة'),
      importFileButton('افتح نسخة محفوظة', 'lg block')),
  );
}

// ----- the month (home tab): where am I, and what's next -----
function homeScreen(m) {
  const latest = latestMonth(state);
  const isLatest = latest.id === m.id;
  const idx = state.months.findIndex((x) => x.id === m.id);
  const prev = state.months[idx - 1];
  const next = state.months[idx + 1];
  const billsDone = m.bills.length > 0 && m.bills.every(billFilled);
  const filled = m.bills.filter(billFilled).length;
  const rent = m.columns[0];
  const total = grandTotal(m);
  const bname = state.building.name && state.building.name !== 'العمارة' ? 'عمارة ' + state.building.name : 'حسابات العمارة';

  const step = (n, done, now, title, sub, view) => h('li', {}, h('button', { class: 'row', onclick: () => go(view) },
    h('span', { class: 'step-mark' + (done ? ' done' : now ? ' now' : '') }, done ? icon('check') : ar(n)),
    h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, title), h('span', { class: 'row-sub' }, sub)),
    icon('chev')));

  const cta = !billsDone
    ? h('button', { class: 'btn primary lg block', onclick: () => go('bills') }, icon('edit'), 'اكتب فواتير ', short(m.id))
    : h('button', { class: 'btn primary lg block', onclick: () => go('receipts') }, icon('receipt'), 'اعمل الإيصالات وابعتها');

  return h('main', { class: 'screen home' },
    topBar(h('span', { class: 'muted' }, bname), { tab: true }),
    h('div', { class: 'month-switch' },
      h('button', { class: 'btn ghost icon', disabled: !prev, 'aria-label': 'الشهر اللي قبله', onclick: () => { monthId = prev.id; render(); } }, icon('back')),
      h('h1', {}, monthTitle(m)),
      h('button', { class: 'btn ghost icon', disabled: !next, 'aria-label': 'الشهر اللي بعده', onclick: () => { monthId = next.id; render(); } }, icon('chev'))),

    !isLatest ? h('button', { class: 'btn sm', onclick: () => { monthId = latest.id; render(); } }, 'ده شهر قديم · ارجع لـ ', monthTitle(latest)) : null,

    h('section', { class: 'card summary' },
      h('div', {}, h('div', { class: 'eyebrow' }, 'إجمالي الشهر'), h('div', { class: 'big-num' }, ar(total), h('small', {}, 'جنيه'))),
      cta,
      h('div', { class: 'kpis' },
        h('div', { class: 'kpi' }, h('span', {}, rent ? rent.label : 'الإيجار'), h('strong', {}, ar(rent ? columnTotal(m, rent) : 0))),
        h('div', { class: 'kpi' }, h('span', {}, 'الفواتير'), h('strong', {}, ar(m.columns.filter((c) => c.bill).reduce((a, c) => a + columnTotal(m, c), 0)))),
        h('div', { class: 'kpi' }, h('span', {}, 'السكان'), h('strong', {}, ar(m.people.length))))),

    h('div', { class: 'section-label' }, 'خطوات الشهر'),
    h('section', { class: 'card' }, h('ol', { class: 'list' },
      step(1, billsDone, !billsDone, 'الفواتير', billsDone ? 'كلها اتكتبت' : `${ar(filled)} من ${ar(m.bills.length)} اتكتبت`, 'bills'),
      step(2, billsDone, false, 'السكان والجدول', `${countWord(m.people.length, 'ساكن', 'ساكنين')} · ${pounds(total)}`, 'people'),
      step(3, false, billsDone, 'الإيصالات', m.receipts.length ? `${countWord(m.receipts.length, 'إيصال', 'إيصالات')} جاهزة` : 'مفيش لسه', 'receipts'))),

    isLatest ? h('section', { class: 'card dashed card-pad' },
      h('div', {}, h('h2', {}, 'شهر جديد'),
        h('p', { class: 'muted small' }, 'بنفس السكان والإيجارات، والفواتير فاضية.')),
      h('button', { class: 'btn lg', onclick: () => newMonth() }, icon('plus'), 'ابدأ ', monthName(nextMonthId(latest.id)))) : null,
  );
}

function newMonth() {
  const next = makeNextMonth(latestMonth(state));
  change(() => {
    store.snapshot(state, 'قبل ' + monthTitle(next));
    state.months.push(next);
    monthId = next.id;
  }, { redraw: false });
  go('bills');
  // Undoing only takes back the new month itself; the note goes away at the first edit.
  const mark = undoStack.length;
  toast('بدأنا ' + monthTitle(next) + '.', { label: 'تراجع', undo: true, fn: () => { if (undoStack.length === mark) undo(); } }, 7000);
}

// ----- bills tab -----
function billsScreen(m) {
  const cards = m.bills.map((b, bi) => {
    const col = m.columns.find((c) => c.bill === b.id);
    const hintNums = (b.hint || []).filter((x) => typeof x === 'number');
    return h('section', { class: 'card card-pad bill' },
      h('div', { class: 'card-title-row' },
        textInput({ value: b.label, key: 'bl' + b.id, label: 'اسم الفاتورة', cls: 'title bare', onValue: (v) => { b.label = v; if (col) col.label = v; } }),
        h('div', { class: 'share-box' },
          liveText(() => { const s = billShare(b); return s === null ? '' : ar(s); }, 'strong', 'share'),
          h('span', { class: 'share-cap' }, 'على الواحد'))),
      h('div', { class: 'eq' },
        b.amounts.map((v, i) => [
          i > 0 ? h('span', { class: 'op' }, '+') : null,
          h('div', { class: 'eq-cell' },
            numberInput({
              value: v, key: `bill-${b.id}-${i}`, label: `${b.label} رقم ${ar(i + 1)}`,
              onValue: (n) => { b.amounts[i] = n; },
              onEmptyBlur: i > 0 ? () => change(() => b.amounts.splice(i, 1)) : null,
            })),
        ]),
        h('span', { class: 'op' }, '÷'),
        h('div', { class: 'eq-cell small-cell' },
          numberInput({ value: b.divideBy, key: 'bd' + b.id, label: 'تتقسم على كام', onValue: (n) => { b.divideBy = n || 0; } }))),
      hintNums.length ? h('div', { class: 'hint' }, 'الشهر اللي فات: ', hintNums.map(ar).join(' + ')) : null,
      h('div', { class: 'bill-foot' },
        liveText(() => (billFilled(b) ? billSum(b) : ''), 'span', 'calc'),
        h('div', { class: 'bill-tools' },
          h('button', { class: 'btn ghost sm icon', 'aria-label': 'رقم فاتورة تاني', title: 'رقم فاتورة تاني', onclick: () => { change(() => b.amounts.push(null)); } }, icon('plus')),
          h('button', { class: 'btn ghost sm icon', 'aria-label': 'امسح الفاتورة', onclick: () => removeBill(m, bi) }, icon('trash')))),
    );
  });
  const allDone = m.bills.length > 0 && m.bills.every(billFilled);
  return h('main', { class: 'screen' },
    topBar(monthTitle(m), { tab: true }),
    pageHead(null, 'الفواتير'),
    cards,
    h('button', { class: 'btn lg', onclick: () => addBill(m) }, icon('plus'), 'فاتورة جديدة'),
    allDone ? h('button', { class: 'btn primary lg block', onclick: () => go('people') }, 'كده الفواتير خلصت · شوف الجدول', icon('left')) : null,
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
  toast(`اتمسحت فاتورة «${b.label}»`, { label: 'رجّعها', fn: undo, undo: true }, 10000);
}

// ----- people tab: list or the paper table -----
function peopleScreen(m) {
  const total = grandTotal(m);
  const body = peopleView === 'table'
    ? h('div', { class: 'card table-wrap', tabindex: '0', role: 'region', 'aria-label': 'جدول الشهر' }, paperTable(m, { clickable: true }))
    : h('section', { class: 'card' },
      h('ul', { class: 'list' }, m.people.map((p) => h('li', {}, h('button', { class: 'row', onclick: () => go('person', { id: p.id }) },
        h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, p.name || 'من غير اسم'),
          h('span', { class: 'row-sub' }, personSub(m, p))),
        h('span', { class: 'row-num' }, ar(rowTotal(m, p))),
        icon('chev'))))),
      h('div', { class: 'total-line' }, h('span', {}, 'الإجمالي'), h('span', {}, pounds(total))));
  return h('main', { class: 'screen' + (peopleView === 'table' ? ' wide' : '') },
    topBar(monthTitle(m), { tab: true }),
    pageHead(null, 'السكان'),
    h('div', { class: 'view-switch' }, seg([['list', 'قائمة'], ['table', 'الجدول زي الورقة']], peopleView, (v) => { peopleView = v; render(); }, 'طريقة العرض')),
    body,
    h('div', { class: 'quick' },
      h('button', { class: 'btn', onclick: () => addPerson(m) }, icon('plus'), 'ساكن جديد'),
      peopleView === 'table'
        ? h('button', { class: 'btn', onclick: () => printTable(m) }, icon('print'), 'اطبع الجدول')
        : h('button', { class: 'btn', onclick: () => go('columns') }, icon('columns'), 'أعمدة الجدول')),
  );
}

function personSub(m, p) {
  const parts = [];
  for (const c of m.columns) {
    const t = cellText(m, p, c);
    if (t && t !== '—') parts.push(`${c.label} ${t}`);
  }
  return parts.slice(0, 3).join(' · ');
}

function addPerson(m) {
  const p = { id: uid('p'), name: '', cells: {} };
  for (const c of m.columns) p.cells[c.id] = c.bill ? AUTO : '';
  change(() => {
    m.people.push(p);
    m.receipts.push({ id: 'r-' + p.id, personId: p.id, amountFrom: 'total', amount: null, tenant: '', what: 'شقة', number: '' });
  }, { redraw: false });
  go('person', { id: p.id });
  setTimeout(() => app.querySelector('.input.title')?.focus(), 50);
}

function personScreen(m, id) {
  const p = m.people.find((x) => x.id === id);
  if (!p) { route = { view: 'people' }; return peopleScreen(m); }
  const idx = m.people.indexOf(p);
  const cells = m.columns.map((c) => {
    const v = p.cells[c.id];
    if (c.bill) {
      const bill = m.bills.find((b) => b.id === c.bill);
      const share = bill ? billShare(bill) : null;
      const cur = typeof v === 'number' ? 'num' : v === AUTO ? AUTO : DASH;
      return h('div', { class: 'cell' },
        h('div', { class: 'cell-head' }, h('span', { class: 'label' }, c.label), liveText(() => cellText(m, p, c) || '—', 'span', 'row-num')),
        seg([[AUTO, share === null ? 'نصيبه' : `نصيبه ${ar(share)}`], [DASH, 'مش بيدفع'], ['num', 'مبلغ تاني']], cur,
          (val) => change(() => { p.cells[c.id] = val === 'num' ? (share ?? 0) : val; }), c.label),
        cur === 'num' ? numberInput({ value: v, key: `cell-${p.id}-${c.id}`, label: c.label, full: true, onValue: (n) => { p.cells[c.id] = n ?? 0; } }) : null);
    }
    const paying = v !== DASH;
    return h('div', { class: 'cell' },
      h('div', { class: 'cell-head' }, h('span', { class: 'label' }, c.label)),
      h('div', { class: 'cell-ctl' },
        paying ? numberInput({ value: v, key: `cell-${p.id}-${c.id}`, label: c.label, placeholder: 'فاضي', onValue: (n) => { p.cells[c.id] = n === null ? '' : n; } }) : null,
        seg([['pay', 'بيدفع'], [DASH, 'مش بيدفع']], paying ? 'pay' : DASH, (val) => change(() => { p.cells[c.id] = val === DASH ? DASH : ''; }), c.label)));
  });
  const receipt = m.receipts.find((r) => r.personId === p.id);
  return h('main', { class: 'screen' },
    topBar(p.name || 'ساكن جديد'),
    h('section', { class: 'card card-pad' },
      h('label', { class: 'field' }, h('span', { class: 'label' }, 'الاسم'),
        textInput({ value: p.name, key: 'pn' + p.id, label: 'الاسم', cls: 'title', placeholder: 'اكتب الاسم', onValue: (v) => { p.name = v; } }))),
    h('section', { class: 'card' }, cells,
      h('div', { class: 'total-line' }, h('span', {}, 'إجمالي ', short(m.id)), liveText(() => pounds(rowTotal(m, p))))),
    h('section', { class: 'card' }, h('ul', { class: 'list' },
      h('li', {}, h('button', { class: 'row', onclick: () => receipt ? go('receipt', { id: receipt.id }) : addReceipt(m, p.id) },
        icon('receipt'),
        h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, receipt ? 'إيصال الشهر' : 'اعمل له إيصال')),
        icon('chev'))))),
    h('details', { class: 'card more-box' },
      h('summary', { class: 'row' }, h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, 'الترتيب والمسح')), icon('chev')),
      h('div', { class: 'card-pad' },
        h('div', { class: 'actions' },
          h('button', { class: 'btn', disabled: idx === 0, onclick: () => change(() => { m.people.splice(idx, 1); m.people.splice(idx - 1, 0, p); }) }, icon('up'), 'لفوق'),
          h('button', { class: 'btn', disabled: idx === m.people.length - 1, onclick: () => change(() => { m.people.splice(idx, 1); m.people.splice(idx + 1, 0, p); }) }, icon('down'), 'لتحت')),
        h('button', { class: 'btn ghost destructive', onclick: () => {
          const name = p.name || 'الساكن';
          change(() => { m.people.splice(idx, 1); m.receipts = m.receipts.filter((r) => r.personId !== p.id); }, { redraw: false });
          back();
          toast(`اتمسح «${name}» من ${monthTitle(m)}`, { label: 'رجّعه', fn: undo, undo: true }, 10000);
        } }, icon('trash'), 'امسح الساكن ده من الشهر'))),
    doneFoot(),
  );
}

function paperTable(m, { clickable }) {
  const head = h('tr', {}, h('th', { class: 'name-col' }, 'الاسم'), m.columns.map((c) => h('th', {}, c.label)), h('th', { class: 'tot-col' }, 'إجمالي'));
  const body = m.people.map((p) => h('tr', clickable ? { onclick: () => go('person', { id: p.id }), class: 'tap' } : {},
    h('th', { class: 'name-col', scope: 'row' }, p.name),
    m.columns.map((c) => { const t = cellText(m, p, c); return h('td', { class: t === '—' ? 'dash' : '' }, t); }),
    h('td', { class: 'tot-col' }, ar(rowTotal(m, p)))));
  const foot = h('tr', {}, h('th', { class: 'name-col', scope: 'row' }, 'الإجمالي'),
    m.columns.map((c) => { const t = columnTotal(m, c); return h('td', {}, t ? ar(t) : ''); }),
    h('td', { class: 'tot-col' }, ar(grandTotal(m))));
  return h('table', { class: 'paper' }, h('thead', {}, head), h('tbody', {}, body), h('tfoot', {}, foot));
}

function columnsScreen(m) {
  const rows = m.columns.map((c, i) => {
    const bill = c.bill && m.bills.find((b) => b.id === c.bill);
    return h('section', { class: 'card card-pad' },
      h('label', { class: 'field' }, h('span', { class: 'label' }, i === 0 ? 'العمود الأول (الإيجار)' : bill ? 'بيتحسب من فاتورة' : 'عمود'),
        textInput({ value: c.label, key: 'cl' + c.id, label: 'اسم العمود', cls: 'title', onValue: (v) => { c.label = v; if (bill) bill.label = v; } })),
      h('div', { class: 'actions' },
        h('button', { class: 'btn sm', disabled: i === 0, onclick: () => change(() => { m.columns.splice(i, 1); m.columns.splice(i - 1, 0, c); }) }, icon('right'), 'يمين'),
        h('button', { class: 'btn sm', disabled: i === m.columns.length - 1, onclick: () => change(() => { m.columns.splice(i, 1); m.columns.splice(i + 1, 0, c); }) }, icon('left'), 'شمال'),
        h('button', { class: 'btn sm ghost destructive', onclick: () => {
          change(() => { m.columns.splice(i, 1); if (bill) m.bills = m.bills.filter((b) => b !== bill); });
          toast(`اتمسح عمود «${c.label}»`, { label: 'رجّعه', fn: undo, undo: true }, 10000);
        } }, icon('trash'), 'امسح')));
  });
  return h('main', { class: 'screen' },
    topBar('أعمدة الجدول'),
    h('p', { class: 'lead' }, 'غيّر الأسماء أو الترتيب. الأعمدة اللي ليها فاتورة بتتحسب لوحدها.'),
    rows,
    h('button', { class: 'btn lg', onclick: () => change(() => { const c = { id: uid('c'), label: 'عمود جديد', bill: null }; m.columns.push(c); for (const p of m.people) p.cells[c.id] = ''; }) }, icon('plus'), 'عمود جديد'),
    doneFoot(),
  );
}

// ----- receipts tab -----
async function fontsReady() {
  try { await Promise.all([document.fonts.load('700 20px Kufi'), document.fonts.load('400 20px Ruqaa')]); } catch { /* draw anyway */ }
}

function receiptsScreen(m) {
  const list = m.receipts.map((r) => {
    const sheet = h('div', { class: 'paper-sheet' });
    fontsReady().then(() => sheet.replaceChildren(receiptCanvas(document, receiptFields(state, m, r), 1.2)));
    return h('section', { class: 'card receipt-card' },
      h('button', { class: 'row sheet-btn', onclick: () => go('receipt', { id: r.id }), 'aria-label': 'افتح الإيصال وعدّل فيه' }, sheet),
      h('div', { class: 'receipt-meta' },
        h('div', { class: 'row-main' },
          h('span', { class: 'row-title' }, receiptTenant(m, r) || 'من غير اسم'),
          h('span', { class: 'row-sub' }, [r.what, r.number ? 'نمرة ' + ar(r.number) : ''].filter(Boolean).join(' '), !r.personId ? ' · مش في الجدول' : '')),
        h('span', { class: 'row-num' }, pounds(receiptAmount(m, r)))),
      h('div', { class: 'card-foot' },
        h('button', { class: 'btn', onclick: () => shareReceipt(m, r) }, icon('share'), 'ابعت صورة'),
        h('button', { class: 'btn', onclick: () => printReceipt(m, r) }, icon('print'), 'اطبع'),
        h('button', { class: 'btn icon', 'aria-label': 'عدّل الإيصال', title: 'عدّل', onclick: () => go('receipt', { id: r.id }) }, icon('edit'))));
  });
  return h('main', { class: 'screen' },
    topBar(monthTitle(m), { tab: true }),
    pageHead(null, 'الإيصالات'),
    missingBillsNote(m),
    copyReminder(m),
    list.length ? list : h('div', { class: 'card card-pad center muted' }, 'مفيش إيصالات الشهر ده لسه.'),
    h('div', { class: 'quick' },
      h('button', { class: 'btn', onclick: () => pickPersonForReceipt(m) }, icon('users'), 'إيصال لساكن'),
      h('button', { class: 'btn', onclick: () => addReceipt(m, null) }, icon('plus'), 'إيصال لحد تاني')),
    m.receipts.length > 1 ? h('div', { class: 'tab-action' },
      h('button', { class: 'btn primary lg block', onclick: () => printReceipts(m, m.receipts) }, icon('print'), 'اطبع كل الإيصالات (', ar(m.receipts.length), ')')) : null,
  );
}

function pickPersonForReceipt(m) {
  const dlg = sheetDialog(
    h('h2', {}, 'الإيصال لمين؟'),
    h('ul', { class: 'list card' }, m.people.map((p) => h('li', {}, h('button', { class: 'row', onclick: () => { dlg.close(); addReceipt(m, p.id); } },
      h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, p.name),
        m.receipts.some((r) => r.personId === p.id) ? h('span', { class: 'row-sub' }, 'عنده إيصال') : null),
      h('span', { class: 'row-num' }, ar(rowTotal(m, p))))))),
    h('button', { class: 'btn lg block', onclick: () => dlg.close() }, 'إلغاء'));
}

function addReceipt(m, personId) {
  const r = { id: uid('r'), personId, amountFrom: personId ? 'total' : 'custom', amount: null, tenant: '', what: 'دكان', number: '' };
  change(() => m.receipts.push(r), { redraw: false });
  go('receipt', { id: r.id, field: personId ? null : 'tenant' });
}

// What each part of the paper edits. Order = the "next" button.
const RFIELDS = {
  amount: { label: 'المبلغ' },
  tenant: { label: 'اسم الساكن' },
  what: { label: 'عن إيجار', ph: 'دكان أو شقة' },
  number: { label: 'نمرة', numeric: true },
  location: { label: 'العنوان (الكائن بجهة)' },
  period: { label: 'لمدة', ph: 'شهر' },
  from: { label: 'ابتداء من' },
  to: { label: 'لغاية', ph: 'نهايته' },
  day: { label: 'التاريخ' },
};
const RORDER = Object.keys(RFIELDS);
const RFIXED = {
  words: 'المبلغ بالحروف بيتكتب لوحده من الرقم.',
  sign: 'الإمضاء بيفضل فاضي عشان تمضي بالقلم.',
  year: 'السنة بتيجي من الشهر.',
};
const keyOf = (k) => (k.startsWith('stub') ? (k.replace(/^stub[-_.]?/, '').toLowerCase() || k) : k);

// A receipt text field that shows what will print. Emptying it goes back to the default.
function receiptText(m, r, key, prefix, set) {
  const f = RFIELDS[key];
  const now = () => { const v = receiptFields(state, m, r)[key]; return typeof v === 'number' ? ar(v) : v ?? ''; };
  const inp = textInput({ value: now(), key: prefix + key + r.id, label: f.label, placeholder: f.ph || '', onValue: set || ((val) => { r[key] = val; }) });
  if (f.numeric) inp.setAttribute('inputmode', 'numeric');
  inp.addEventListener('blur', () => { if (!inp.value.trim()) inp.value = now(); });
  return inp;
}

function receiptScreen(m, id) {
  const r = m.receipts.find((x) => x.id === id);
  if (!r) { route = { view: 'receipts' }; return receiptsScreen(m); }
  const p = r.personId && m.people.find((x) => x.id === r.personId);
  let active = route.field || null;
  const sheet = h('div', { class: 'paper-sheet editable' });
  let dock = null;

  const draw = async () => {
    await fontsReady();
    const c = receiptCanvas(document, receiptFields(state, m, r), Math.min(2.5, Math.max(1.5, devicePixelRatio || 1)));
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', 'الإيصال');
    const hits = [];
    for (const [rawKey, rects] of Object.entries(c.hits || {})) {
      const key = RFIELDS[rawKey] || RFIXED[rawKey] ? rawKey : keyOf(rawKey);
      if (!RFIELDS[key] && !RFIXED[key]) continue;
      for (const rc of rects) {
        const b = h('button', {
          class: 'hit' + (key === active ? ' active' : '') + (RFIXED[key] ? ' fixed' : ''),
          'aria-label': RFIELDS[key]?.label || RFIXED[key],
          onclick: () => { if (RFIXED[key]) toast(RFIXED[key]); else openField(key); },
        });
        b.style.left = (rc.x / RW * 100) + '%';
        b.style.top = (rc.y / RH * 100) + '%';
        b.style.width = (rc.w / RW * 100) + '%';
        b.style.height = (rc.h / RH * 100) + '%';
        hits.push(b);
      }
    }
    sheet.replaceChildren(c, ...hits);
  };
  let t;
  live.push(() => { clearTimeout(t); t = setTimeout(draw, 60); });
  draw();

  function openField(key) {
    active = key;
    route.field = key;
    dock?.remove();
    const f = RFIELDS[key];
    let control;
    if (key === 'amount') {
      control = h('div', { class: 'field' },
        p ? seg([['total', 'إجمالي الشهر'], ['rent', 'الإيجار بس'], ['custom', 'مبلغ تاني']], r.amountFrom || 'total', (val) => {
          change(() => { r.amountFrom = val; if (val === 'custom' && r.amount == null) r.amount = receiptAmount(m, { ...r, amountFrom: 'total' }); }, { redraw: false });
          openField('amount');
        }, 'المبلغ') : null,
        !p || r.amountFrom === 'custom'
          ? numberInput({ value: r.amount, key: 'ra' + r.id, label: 'المبلغ', full: true, onValue: (n) => { r.amount = n; } })
          : h('div', { class: 'result' }, h('span', { class: 'hint' }, r.amountFrom === 'rent' ? 'من عمود الإيجار' : 'من إجمالي الشهر في الجدول'), h('strong', {}, pounds(receiptAmount(m, r)))));
    } else if (key === 'location') {
      control = textInput({ value: state.building.address, key: 'baddr-r', label: f.label, onValue: (v) => { state.building.address = v; } });
    } else {
      control = receiptText(m, r, key, 'r');
    }
    const i = RORDER.indexOf(key);
    const nextKey = RORDER[i + 1];
    dock = h('div', { class: 'dock', role: 'dialog', 'aria-label': f.label },
      h('div', { class: 'dock-in' },
        h('div', { class: 'dock-head' }, h('span', { class: 'label' }, f.label),
          h('button', { class: 'btn ghost sm', onclick: closeField }, icon('check'), 'خلاص')),
        control,
        h('div', { class: 'dock-row' },
          h('button', { class: 'btn', disabled: i === 0, onclick: () => openField(RORDER[i - 1]) }, icon('right'), 'اللي قبله'),
          nextKey ? h('button', { class: 'btn primary', onclick: () => openField(nextKey) }, 'اللي بعده', icon('left'))
            : h('button', { class: 'btn primary', onclick: closeField }, icon('check'), 'خلصت'))));
    document.body.append(dock);
    app.querySelector('.screen')?.classList.add('docked');
    app.querySelector('.foot')?.setAttribute('hidden', '');
    draw();
    const inp = dock.querySelector('input');
    if (inp) setTimeout(() => { inp.focus({ preventScroll: true }); inp.select?.(); }, 30);
    sheet.scrollIntoView({ block: 'start', behavior: 'smooth' });
    const hit = sheet.querySelector('.hit.active');
    if (hit) hit.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }
  function closeField() {
    active = null; route.field = null;
    dock?.remove(); dock = null;
    app.querySelector('.screen')?.classList.remove('docked');
    saveNow();
    render();
  }
  if (active) setTimeout(() => openField(active), 0);

  // The same fields as a plain form under the paper, for whoever finds that easier.
  const row = (key, control) => h('label', { class: 'form-row' }, h('span', { class: 'label' }, RFIELDS[key].label), control);
  const txt = (key) => row(key, receiptText(m, r, key, 'f'));
  const form = h('section', { class: 'card card-pad receipt-form' },
    h('h2', { class: 'with-icon' }, icon('edit'), 'بيانات الإيصال'),
    h('div', { class: 'form-row' }, h('span', { class: 'label' }, 'المبلغ'),
      p ? seg([['total', 'إجمالي الشهر'], ['rent', 'الإيجار بس'], ['custom', 'مبلغ تاني']], r.amountFrom || 'total', (val) => {
        change(() => { r.amountFrom = val; if (val === 'custom' && r.amount == null) r.amount = receiptAmount(m, { ...r, amountFrom: 'total' }); });
      }, 'المبلغ') : null,
      !p || r.amountFrom === 'custom'
        ? numberInput({ value: r.amount, key: 'fa' + r.id, label: 'المبلغ', full: true, onValue: (n) => { r.amount = n; } })
        : liveText(() => pounds(receiptAmount(m, r)), 'strong', 'form-amount')),
    txt('tenant'),
    h('div', { class: 'two' }, txt('what'), txt('number')),
    row('location', textInput({ value: state.building.address, key: 'fl' + r.id, label: RFIELDS.location.label, onValue: (v) => { state.building.address = v; } })),
    h('div', { class: 'two' }, txt('period'), txt('day')),
    h('div', { class: 'two' }, txt('from'), txt('to')),
  );

  const scroller = h('div', { class: 'sheet-scroll' + (zoomed ? ' zoomed' : '') }, sheet);
  const zoomBtn = h('button', { class: 'btn sm', 'aria-pressed': String(zoomed), onclick: () => {
    zoomed = !zoomed;
    scroller.classList.toggle('zoomed', zoomed);
    zoomBtn.setAttribute('aria-pressed', String(zoomed));
    zoomBtn.replaceChildren(icon('zoom'), zoomed ? 'صغّر' : 'كبّر');
  } }, icon('zoom'), zoomed ? 'صغّر' : 'كبّر');

  return h('main', { class: 'screen' },
    topBar('الإيصال'),
    scroller,
    h('div', { class: 'sheet-help' }, h('span', { class: 'muted small' }, 'اكتب على الإيصال أو في البيانات تحت.'), zoomBtn),
    form,
    h('p', { class: 'muted small' }, p ? `مربوط بـ «${p.name}» في الجدول، والمبلغ بيتغيّر معاه.` : 'الإيصال ده مش في الجدول، ومش بيدخل في إجمالي الشهر.'),
    h('button', { class: 'btn ghost destructive sm', onclick: () => {
      change(() => { m.receipts = m.receipts.filter((x) => x !== r); }, { redraw: false });
      back();
      toast('اتمسح الإيصال', { label: 'رجّعه', fn: undo, undo: true }, 10000);
    } }, icon('trash'), 'امسح الإيصال'),
    h('div', { class: 'foot' }, h('div', { class: 'actions' },
      h('button', { class: 'btn primary lg', onclick: () => shareReceipt(m, r) }, icon('share'), 'ابعت صورة'),
      h('button', { class: 'btn lg', onclick: () => printReceipt(m, r) }, icon('print'), 'اطبع'))),
  );
}

async function receiptBlob(m, r) {
  await fontsReady();
  const c = receiptCanvas(document, receiptFields(state, m, r), 2.5);
  return new Promise((res) => c.toBlob(res, 'image/png'));
}

function fileName(m, r) {
  return `ايصال-${(receiptTenant(m, r) || 'ايجار').replace(/\s+/g, '-')}-${m.id}.png`;
}

function shareReceipt(m, r) { checkBills(m, [r], () => doShareReceipt(m, r)); }
async function doShareReceipt(m, r) {
  markSent(m);
  const blob = await receiptBlob(m, r);
  const file = new File([blob], fileName(m, r), { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'إيصال ' + monthName(m.id) }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  // No share sheet here (some in-app browsers): show the picture to save.
  const url = URL.createObjectURL(blob);
  const dlg = sheetDialog(
    h('h2', {}, 'صورة الإيصال'),
    h('p', {}, 'اضغط على الصورة ضغطة طويلة واختار «حفظ الصورة»، وبعدين ابعتها على واتساب.'),
    h('div', { class: 'paper-sheet' }, h('img', { src: url, alt: 'صورة الإيصال' })),
    h('a', { class: 'btn lg', href: url, download: file.name }, icon('download'), 'نزّل الصورة'),
    h('button', { class: 'btn primary lg', onclick: () => dlg.close() }, 'تمام'));
  dlg.addEventListener('close', () => URL.revokeObjectURL(url));
}

function printReceipt(m, r) { printReceipts(m, [r]); }

/** Bills of this month that are still empty, by name. */
function missingBills(m) { return m.bills.filter((b) => !billFilled(b)).map((b) => b.label || 'فاتورة'); }
const andList = (names) => (names.length < 2 ? names.join('') : names.slice(0, -1).join('، ') + ' و' + names.at(-1));
const needsBills = (m, list) => list.some((r) => r.personId && (r.amountFrom || 'total') === 'total');

function missingBillsNote(m) {
  const miss = missingBills(m);
  if (!miss.length || !needsBills(m, m.receipts)) return null;
  return h('section', { class: 'card card-pad note warn' },
    h('p', {}, h('strong', {}, `لسه ${miss.length > 1 ? 'فواتير' : 'فاتورة'} ${andList(miss)} فاضية.`), ' المبالغ في الإيصالات هتطلع أقل من الحقيقة لحد ما تتكتب.'),
    h('button', { class: 'btn sm', onclick: () => go('bills') }, icon('edit'), 'اكتب الفواتير'));
}

/** Asks first when a bill is still empty, so nobody sends receipts that are too low. */
function checkBills(m, list, then) {
  const miss = missingBills(m);
  if (!miss.length || !needsBills(m, list)) return then();
  askChoice({
    title: `لسه ${miss.length > 1 ? 'فواتير' : 'فاتورة'} ${andList(miss)} فاضية`,
    body: 'المبلغ في الإيصال هيطلع أقل من الحقيقة. اكتب الفاتورة الأول؟',
    keep: 'اكتب الفاتورة الأول',
    take: 'كمّل كده',
    onKeep: () => go('bills'),
    onTake: then,
  });
}

// After the month's receipts go out, a gentle nudge to keep a copy somewhere else.
const sentKey = (m) => 'imara.sent.' + m.id;
function markSent(m) { if (!localStorage.getItem(sentKey(m))) localStorage.setItem(sentKey(m), 'sent'); }
function copyReminder(m) {
  if (localStorage.getItem(sentKey(m)) !== 'sent') return null;
  const done = () => { localStorage.setItem(sentKey(m), 'done'); card.remove(); };
  const card = h('section', { class: 'card card-pad note' },
    h('div', { class: 'card-title-row' }, h('p', { class: 'grow' }, 'الإيصالات خرجت. ابعت نسخة من الحسابات لنفسك على واتساب عشان ما تضيعش لو التليفون ضاع.'),
      h('button', { class: 'btn ghost sm icon', 'aria-label': 'مش دلوقتي', onclick: done }, icon('x'))),
    h('button', { class: 'btn primary block', onclick: async () => { await shareCopy(); done(); } }, icon('share'), 'ابعت نسخة'));
  return card;
}

/** Three receipts to an A4 page, each with a dashed cut line and corner marks. */
function printReceipts(m, list) { checkBills(m, list, () => doPrintReceipts(m, list)); }
async function doPrintReceipts(m, list) {
  markSent(m);
  await fontsReady();
  const slots = list.map((r) => h('div', { class: 'slot' },
    h('i', { class: 'cm tl' }), h('i', { class: 'cm tr' }), h('i', { class: 'cm bl' }), h('i', { class: 'cm br' }),
    h('img', { src: receiptCanvas(document, receiptFields(state, m, r), 3).toDataURL('image/png'), alt: '' })));
  const pages = [];
  for (let i = 0; i < slots.length; i += 3) pages.push(h('div', { class: 'print-page' }, slots.slice(i, i + 3)));
  printArea.className = 'print-receipts';
  printArea.replaceChildren(...pages);
  await Promise.all([...printArea.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));
  window.print();
}

function printTable(m) {
  printArea.className = 'print-table-page';
  printArea.replaceChildren(
    h('div', { class: 'print-bills' }, m.bills.filter(billFilled).map((b) => h('div', {}, h('span', {}, b.label, ' '), h('span', { class: 'pen' }, billSum(b))))),
    h('h1', {}, monthTitle(m)),
    paperTable(m, { clickable: false }),
  );
  window.print();
}

// ----- more tab -----
function moreScreen() {
  const latest = latestMonth(state);
  const navRow = (ic, title, sub, fn) => h('li', {}, h('button', { class: 'row', onclick: fn },
    icon(ic), h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, title), sub ? h('span', { class: 'row-sub' }, sub) : null), icon('chev')));
  return h('main', { class: 'screen' },
    topBar('المزيد', { tab: true }),
    pageHead(null, 'المزيد'),
    h('div', { class: 'section-label' }, 'نسخة من الحسابات'),
    h('section', { class: 'card card-pad' },
      h('p', { class: 'muted small' }, 'الحسابات محفوظة على التليفون ده بس. التليفونات مش بتتزامن لوحدها: لو حد تاني عايز يكمّل، ابعت له نسخة، واللي يعدّل بعده يبعت نسخة جديدة.'),
      h('button', { class: 'btn primary lg block', onclick: shareCopy }, icon('share'), 'ابعت نسخة على واتساب'),
      h('div', { class: 'quick' },
        h('button', { class: 'btn', onclick: downloadBackup }, icon('download'), 'احفظ ملف'),
        importFileButton('افتح ملف', ''))),
    h('div', { class: 'section-label' }, 'العمارة'),
    h('section', { class: 'card' }, h('ul', { class: 'list' },
      navRow('cal', 'الشهور اللي فاتت', `${countWord(state.months.length, 'شهر', 'شهور')} · آخرهم ${monthTitle(latest)}`, () => go('months')),
      navRow('building', 'اسم العمارة وعنوانها', state.building.address || 'العنوان بيتكتب في الإيصالات', editBuilding),
      navRow('columns', 'أعمدة الجدول', null, () => go('columns')),
      store.snapshots().length ? navRow('history', 'نسخ قديمة على التليفون', countWord(store.snapshots().length, 'نسخة', 'نسخ'), snapshotsSheet) : null)),
    installHint(),
  );
}

async function shareCopy() {
  const json = JSON.stringify(payloadFor(state, 'backup'));
  // Plain links open on every phone; very long ones are packed smaller.
  const enc = await encodePayload(payloadFor(state, 'backup'), { compress: json.length > 20000 });
  const url = location.origin + location.pathname + '#' + enc;
  if (navigator.share) {
    try { await navigator.share({ title: 'نسخة حسابات العمارة', text: 'نسخة من حسابات العمارة لحد ' + monthTitle(latestMonth(state)) + ':', url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); toast('اتنسخ الرابط. الصقه في واتساب.'); } catch { prompt('انسخ الرابط ده:', url); }
}

function editBuilding() {
  const dlg = sheetDialog(
    h('h2', {}, 'اسم العمارة وعنوانها'),
    h('label', { class: 'field' }, h('span', { class: 'label' }, 'اسم العمارة'), textInput({ value: state.building.name, key: 'bname', label: 'اسم العمارة', onValue: (v) => { state.building.name = v; } })),
    h('label', { class: 'field' }, h('span', { class: 'label' }, 'العنوان'), textInput({ value: state.building.address, key: 'baddr', label: 'العنوان', onValue: (v) => { state.building.address = v; } }), h('span', { class: 'hint' }, 'بيتكتب في الإيصالات.')),
    h('button', { class: 'btn primary lg block', onclick: () => dlg.close() }, 'تمام'));
  dlg.addEventListener('close', () => { saveNow(); render(); });
}

function snapshotsSheet() {
  const snaps = store.snapshots().slice().reverse();
  const dlg = sheetDialog(
    h('h2', {}, 'نسخ قديمة'),
    h('p', {}, 'التطبيق بيحتفظ بنسخة قبل أي تغيير كبير، زي شهر جديد أو فتح نسخة تانية.'),
    h('ul', { class: 'list card' }, snaps.map((s) => h('li', {}, h('button', { class: 'row', onclick: () => { dlg.close(); restoreSnapshot(s); } },
      h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, s.reason || 'نسخة'),
        h('span', { class: 'row-sub' }, new Date(s.at).toLocaleString('ar-EG', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }))),
      icon('chev'))))),
    h('button', { class: 'btn lg block', onclick: () => dlg.close() }, 'قفل'));
}

function monthsScreen() {
  return h('main', { class: 'screen' },
    topBar('الشهور'),
    h('p', { class: 'lead' }, 'كل الشهور محفوظة على التليفون ده. دوس على شهر عشان تشوفه أو تعدّل فيه.'),
    h('section', { class: 'card' }, h('ul', { class: 'list' }, state.months.slice().reverse().map((mm) => h('li', {},
      h('button', { class: 'row' + (mm.id === monthId ? ' current' : ''), onclick: () => { monthId = mm.id; route = { view: 'home' }; history.back(); setTimeout(render, 0); } },
        h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, monthTitle(mm)), h('span', { class: 'row-sub' }, countWord(mm.people.length, 'ساكن', 'ساكنين'))),
        h('span', { class: 'row-num' }, ar(grandTotal(mm))), icon('chev')))))));
}

function downloadBackup() {
  const blob = new Blob([JSON.stringify(payloadFor(state, 'backup'))], { type: 'application/json' });
  const name = `العمارة-نسخة-${latestMonth(state).id}.json`;
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file], title: 'نسخة حسابات العمارة' }).catch(() => {});
    return;
  }
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
}

function importFileButton(label, size = '') {
  const inp = h('input', { type: 'file', accept: '.json,application/json,text/plain', hidden: true, onchange: async () => {
    const file = inp.files[0];
    if (!file) return;
    try {
      const incoming = stateFromPayload(JSON.parse(await file.text()));
      if (!incoming) throw new Error('bad');
      offerImport(incoming, 'file');
    } catch { toast('الملف ده مش نسخة من العمارة.'); }
  } });
  return h('label', { class: 'btn ' + size }, icon('upload'), label, inp);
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
  toast('اتفتحت النسخة.', { label: 'تراجع', fn: undo, undo: true }, 9000);
}

function askChoice({ title, body, keep, take, onTake, onKeep }) {
  const dlg = sheetDialog(
    h('h2', {}, title), h('p', {}, body),
    h('button', { class: 'btn primary lg block', onclick: () => { dlg.close(); onKeep && onKeep(); } }, keep),
    h('button', { class: 'btn lg block', onclick: () => { dlg.close(); onTake(); } }, take));
  dlg.addEventListener('cancel', () => onKeep && onKeep());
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
    toast('الحسابات اتحفظت على التليفون ده.');
    return;
  }
  const where = source === 'file' ? 'الملف' : 'الرابط';
  askChoice({
    title: `${where} ده فيه حسابات مختلفة`,
    body: `اللي على التليفون: ${describe(state)}. اللي في ${where}: ${describe(incoming)}. لو فتحت اللي في ${where}، اللي على التليفون هيتحفظ كنسخة قديمة.`,
    keep: 'خليني على اللي على التليفون',
    take: `افتح اللي في ${where}`,
    onTake: () => replaceWith(incoming, 'قبل فتح نسخة تانية'),
    onKeep: () => store.markSeen(fingerprint(incoming)),
  });
}

// Chrome on Android offers a real install button; keep its prompt for our own button.
let installPrompt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; if (route.view === 'more') render(); });
addEventListener('appinstalled', () => { installPrompt = null; localStorage.setItem('imara.hideInstall', '1'); });

function installHint() {
  if (standalone || localStorage.getItem('imara.hideInstall')) return null;
  if (installPrompt) {
    return h('section', { class: 'card card-pad' },
      h('h2', { class: 'with-icon' }, icon('phone'), 'حطها على الشاشة الرئيسية'),
      h('p', { class: 'muted small' }, 'عشان تفتحها بسهولة كل شهر وتشتغل من غير نت.'),
      h('button', { class: 'btn primary block', onclick: async () => { const pr = installPrompt; installPrompt = null; pr.prompt(); await pr.userChoice.catch(() => {}); render(); } }, icon('download'), 'ثبّت التطبيق'));
  }
  const steps = isIOS
    ? 'في سفاري: دوس على زرار المشاركة وبعدين «إضافة إلى الشاشة الرئيسية». لو فاتحها من واتساب، افتحها الأول في سفاري.'
    : 'في كروم: دوس على النقط التلاتة فوق وبعدين «إضافة إلى الشاشة الرئيسية».';
  const card = h('section', { class: 'card card-pad' },
    h('h2', { class: 'with-icon' }, icon('phone'), 'حطها على الشاشة الرئيسية'),
    h('p', { class: 'muted small' }, 'عشان تفتحها بسهولة كل شهر وتشتغل من غير نت. ', steps),
    h('button', { class: 'btn sm', onclick: () => { localStorage.setItem('imara.hideInstall', '1'); card.remove(); } }, 'خلاص، فهمت'));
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
  const hadWorker = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    // Look for a new version whenever the app comes back to the front.
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadWorker) return;
    toast('في نسخة جديدة من التطبيق. حساباتك محفوظة زي ما هي.', { label: 'حدّث', fn: () => { if (saveTimer) saveNow(); location.reload(); } }, 15000);
  });
}

start();

window.__imara = { get state() { return state; }, store };
