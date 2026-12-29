// The amount fields take digits only and the last two are the cents, as on a card terminal:
// 1 is 0,01, 11 is 0,11, 110 is 1,10. No imports, so `npm test` runs it with Node alone.
export function typeAmount(text: string): string {
  const digits = text.replace(/\D/g, '').replace(/^0+/, '').slice(0, 7); // up to 99 999,99
  if (!digits) return '';
  const d = digits.padStart(3, '0');
  return `${d.slice(0, -2)},${d.slice(-2)}`;
}

// A pasted amount is already whole: "12" is 12,00 and "1 234,5 €" is 1234,50.
export function pasteAmount(text: string): string {
  const m = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(text.replace(/[\s€]/g, ''));
  return m ? typeAmount(m[1] + (m[2] ?? '').padEnd(2, '0')) : '';
}
