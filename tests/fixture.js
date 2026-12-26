// Invented building used by the tests. Not real people or amounts.
export function sampleState() {
  const bills = [
    { id: 'b1', label: 'نور السلم', amounts: [300, 220], divideBy: 10, hint: [] },
    { id: 'b2', label: 'مياه', amounts: [1500], divideBy: 10, hint: [] },
    { id: 'b3', label: 'مصعد', amounts: [500], divideBy: 4, hint: [] },
  ];
  const columns = [
    { id: 'rent', label: 'إيجار', bill: null },
    { id: 'guard', label: 'بواب', bill: null },
    { id: 'water', label: 'مياه', bill: 'b2' },
    { id: 'light', label: 'نور سلم', bill: 'b1' },
    { id: 'lift', label: 'مصعد', bill: 'b3' },
  ];
  const people = [
    { id: 'p1', name: 'سمير', cells: { rent: 250, guard: '', water: '-', light: '-', lift: '-' } },
    { id: 'p2', name: 'نادية', cells: { rent: 400, guard: 100, water: 'auto', light: 'auto', lift: '' } },
    { id: 'p3', name: 'رامي', cells: { rent: 700, guard: '-', water: 'auto', light: 'auto', lift: 'auto' } },
    { id: 'p4', name: 'منى', cells: { rent: 700, guard: 100, water: 'auto', light: 'auto', lift: 90 } },
  ];
  const receipts = [
    { id: 'r1', personId: 'p1', amountFrom: 'total', what: 'دكان', number: 1 },
    { id: 'r2', personId: null, amountFrom: 'custom', amount: 4200, tenant: 'شريف عبد السلام', what: 'دكان', number: 2 },
  ];
  return { schema: 1, building: { name: 'التجربة', address: '٩ ش الورد' }, months: [{ id: '2027-01', bills, columns, people, receipts }], updatedAt: 0 };
}
