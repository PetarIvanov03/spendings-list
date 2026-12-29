// The QR code on a Bulgarian fiscal receipt (Ordinance N-18) is one line of text, five fields
// separated by "*": fiscal memory number, receipt number, date, time, total. For example
// (made up): 02517985*0000085*2026-12-28*18:42:10*23.45
// Some shops have letters in the first field and 16 digits in the second, so both stay text.
// There is nothing about the shop or the items, and a refund looks like a purchase.
// No imports here, so that scripts/receipt.test.mjs can run it as it is.
export interface Receipt {
  id: string; // the same for every scan of one receipt
  date: string; // YYYY-MM-DD
  amount: number; // in the currency of that day, see inLeva()
}

function isRealDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [y, m, d] = text.split('-').map(Number);
  const real = new Date(Date.UTC(y, m - 1, d));
  return real.getUTCMonth() === m - 1 && real.getUTCDate() === d;
}

// null: this is some other QR code. The amount has the limits of parsePrice() in format.ts.
export function parseReceipt(text: string): Receipt | null {
  const parts = text.trim().split('*').map((p) => p.trim());
  if (parts.length !== 5) return null;
  const [memory, number, date, time, total] = parts;
  if (!/^[A-Za-z0-9]{6,12}$/.test(memory) || !/^\d+$/.test(number)) return null;
  if (!isRealDate(date) || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(time)) return null;
  if (!/^\d+([.,]\d{1,2})?$/.test(total)) return null;
  const amount = Number(total.replace(',', '.'));
  if (!(amount > 0 && amount < 100000)) return null;
  return { id: [memory, number, date, time].join('*'), date, amount };
}

// Bulgaria uses the euro since 1 January 2026.
export const inLeva = (r: Receipt): boolean => r.date < '2026-01-01';

// Receipts already saved from this phone, so that the same one is not entered twice.
// Kept as text in localStorage (receipts:<name>), the newest first.
const KEEP = 200;

export function savedReceipts(raw: string | null): string[] {
  try {
    const list: unknown = JSON.parse(raw ?? '[]');
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function withReceipt(raw: string | null, id: string): string {
  return JSON.stringify([id, ...savedReceipts(raw).filter((x) => x !== id)].slice(0, KEEP));
}
