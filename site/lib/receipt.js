// Draws the وصل إيجار ملك form with its stub on a canvas, laid out like the printed booklet.
// Printed words use the app's face; what's filled in uses a pen-like Ruqaa in blue ink.
import { ar, poundsWords } from './arabic.js';

/** Whatever was typed (Western, Persian or Arabic digits), the paper shows Arabic digits. */
export function arabicDigits(s) {
  return String(s ?? '').replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]).replace(/[۰-۹]/g, (d) => '٠١٢٣٤٥٦٧٨٩'['۰۱۲۳۴۵۶۷۸۹'.indexOf(d)]);
}

export const W = 1000;
export const H = 520;
const INK = '#1f3b8f';
const PRINT = '#2b2622';
const GREY = '#d9d6d0';
const LABEL = (s) => `700 ${s}px Kufi, "Noto Kufi Arabic", sans-serif`;
const PEN = (s) => `400 ${s}px Ruqaa, "Aref Ruqaa", serif`;

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function dots(ctx, x1, x2, y) {
  ctx.save();
  ctx.strokeStyle = '#8f8a84';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([1.5, 3.5]);
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.restore();
}

function fitFont(ctx, text, maxW, size, font) {
  let s = size;
  ctx.font = font(s);
  while (s > 10 && ctx.measureText(text).width > maxW) { s -= 1; ctx.font = font(s); }
  return s;
}

/**
 * One printed line, laid out from the right: labels, then dotted fields with pen values.
 * parts: [{ label }, { value, w }] ; a field with w = 'rest' takes what is left down to `left`.
 */
function line(ctx, right, left, y, parts, size = 19, hits = null) {
  let x = right;
  parts.forEach((p, i) => {
    if (p.label !== undefined) {
      ctx.font = LABEL(size);
      ctx.fillStyle = PRINT;
      ctx.textAlign = 'right';
      ctx.fillText(p.label, x, y);
      x -= ctx.measureText(p.label).width + 4;
    } else {
      const w = p.w === 'rest' ? x - left : p.w;
      dots(ctx, x - w, x, y + 4);
      if (hits && p.key) (hits[p.key] ||= []).push({ x: x - w, y: y - size - 14, w, h: size + 24 });
      if (p.value) {
        const v = arabicDigits(p.value);
        ctx.fillStyle = INK;
        ctx.textAlign = 'center';
        fitFont(ctx, v, w - 8, p.size || size + 5, PEN);
        ctx.fillText(v, x - w / 2, y);
      }
      x -= w + 8;
    }
  });
}

/** f: the fields from receiptFields(). */
export function drawReceipt(ctx, f, hits = {}) {
  ctx.save();
  ctx.direction = 'rtl';
  ctx.textBaseline = 'alphabetic';

  // paper
  ctx.fillStyle = '#fdfcf9';
  ctx.fillRect(0, 0, W, H);

  // perforation between the receipt and the stub
  ctx.save();
  ctx.strokeStyle = '#b9b4ad';
  ctx.setLineDash([2, 5]);
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(252, 14); ctx.lineTo(252, H - 14); ctx.stroke();
  ctx.restore();

  // ---- receipt (right part) ----
  const R = 972, L = 340;
  // stamp box
  ctx.lineWidth = 2;
  ctx.strokeStyle = PRINT;
  ctx.fillStyle = '#ebe9e5';
  rr(ctx, 852, 26, 112, 52, 10); ctx.fill(); ctx.stroke();
  ctx.fillStyle = PRINT; ctx.font = LABEL(22); ctx.textAlign = 'center';
  ctx.fillText('تمغة', 908, 61);

  // pounds / piastres headings
  ctx.font = LABEL(17);
  ctx.fillText('قرش', 660, 98);
  ctx.fillText('جنيه', 570, 98);

  const amount = ar(f.amount);
  line(ctx, 760, L, 132, [{ label: 'الإيجار' }, { value: amount, w: 230, size: 30, key: 'amount' }], 19, hits);
  line(ctx, 760, L, 172, [{ label: '٪ نظافة' }, { value: '', w: 230 }]);
  // total boxes (left empty, like the booklet)
  ctx.font = LABEL(19); ctx.fillStyle = PRINT; ctx.textAlign = 'right';
  ctx.fillText('المجموع', 760, 214);
  ctx.fillStyle = '#e3e1dd';
  rr(ctx, 520, 188, 150, 40, 8); ctx.fill(); ctx.stroke();
  rr(ctx, 450, 188, 62, 40, 8); ctx.fill(); ctx.stroke();

  // amount in words
  ctx.font = LABEL(19); ctx.fillStyle = PRINT; ctx.textAlign = 'right';
  ctx.fillText('فقط وقدره:', R, 270);
  const boxR = R - ctx.measureText('فقط وقدره:').width - 10;
  const boxL = 470;
  ctx.fillStyle = '#e8e6e2';
  rr(ctx, boxL, 240, boxR - boxL, 46, 12); ctx.fill(); ctx.stroke();
  const words = poundsWords(f.amount);
  ctx.fillStyle = INK; ctx.textAlign = 'center';
  fitFont(ctx, words, boxR - boxL - 20, 28, PEN);
  ctx.fillText(words, (boxL + boxR) / 2, 272);
  (hits.words ||= []).push({ x: boxL, y: 240, w: boxR - boxL, h: 46 });
  ctx.font = LABEL(19); ctx.fillStyle = PRINT; ctx.textAlign = 'right';
  ctx.fillText('لا غير', boxL - 10, 270);

  line(ctx, R, L, 320, [{ label: 'المبلغ المرقوم أعلاه وصلني من السيد:' }, { value: f.tenant, w: 'rest', key: 'tenant' }], 19, hits);
  line(ctx, R, L, 366, [
    { label: 'عن إيجار:' }, { value: f.what, w: 120, key: 'what' },
    { label: 'نمرة:' }, { value: ar(f.number), w: 70, key: 'number' },
    { label: 'الكائن بجهة:' }, { value: f.location, w: 'rest', key: 'location' },
  ], 19, hits);
  line(ctx, R, L, 412, [
    { label: 'لمدة:' }, { value: f.period, w: 120, key: 'period' },
    { label: 'ابتداء من:' }, { value: f.from, w: 190, key: 'from' },
    { label: 'لغاية:' }, { value: f.to, w: 'rest', key: 'to' },
  ], 19, hits);
  ctx.font = LABEL(19); ctx.fillStyle = PRINT; ctx.textAlign = 'right';
  ctx.fillText('وتحرر هذا إيصالاً بالاستلام،،', 760, 452);
  line(ctx, R, L, 496, [
    { label: 'تحريراً في' }, { value: f.day, w: 90, key: 'day' },
    { label: 'سنة' }, { value: f.year, w: 90, key: 'year' },
  ], 19, hits);
  // signature: always empty, for a pen
  line(ctx, 640, L, 496, [{ label: 'المستلم:' }, { value: '', w: 'rest', key: 'sign' }], 19, hits);

  // "ملك" tab and the long grey box at the receipt's left edge
  ctx.fillStyle = '#ebe9e5';
  rr(ctx, 268, 30, 52, 100, 10); ctx.fill(); ctx.stroke();
  ctx.save();
  ctx.translate(294, 80); ctx.rotate(Math.PI / 2);
  ctx.fillStyle = PRINT; ctx.font = LABEL(22); ctx.textAlign = 'center';
  ctx.fillText('ملك', 0, 8);
  ctx.restore();
  ctx.fillStyle = '#e3e1dd';
  rr(ctx, 268, 144, 52, 352, 12); ctx.fill(); ctx.stroke();

  // ---- stub (left part) ----
  const stub = [
    ['المبلغ:', amount ? amount + ' جنيه' : '', 'amount'],
    ['اسم الساكن:', f.tenant, 'tenant'],
    ['عن إيجار:', [f.what, f.number ? 'نمرة ' + ar(f.number) : ''].filter(Boolean).join(' '), 'what'],
    ['بجهة:', f.location, 'location'],
    ['عن مدة:', f.period, 'period'],
    ['ابتداء من:', f.from, 'from'],
    ['لغاية:', f.to, 'to'],
    ['التاريخ:', f.day ? f.day + '/' + f.year : '', 'day'],
  ];
  stub.forEach(([lab, val, key], i) => {
    line(ctx, 236, 22, 74 + i * 56, [{ label: lab }, { value: val, w: 'rest', size: 22, key }], 16, hits);
  });

  ctx.restore();
  return hits;
}

/** Draws the receipt at a given scale on a new canvas (for the screen, sharing and print). */
export function receiptCanvas(doc, f, scale = 2) {
  const c = doc.createElement('canvas');
  c.width = W * scale;
  c.height = H * scale;
  const ctx = c.getContext('2d');
  ctx.scale(scale, scale);
  c.hits = drawReceipt(ctx, f);
  return c;
}
