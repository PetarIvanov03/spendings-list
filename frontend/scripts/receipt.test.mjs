// `npm test`. Node runs the TypeScript file by itself (22.18 or newer), so no test tool is needed.
// Made-up receipts only: the repo is public.
import assert from 'node:assert/strict';
import test from 'node:test';
import { pasteAmount, typeAmount } from '../src/amount.ts';
import { inLeva, parseReceipt, savedReceipts, withReceipt } from '../src/receipt.ts';

const GOOD = '02517985*0000085*2026-12-28*18:42:10*23.45';

test('reads the amount and the date', () => {
  assert.deepEqual(parseReceipt(GOOD), { id: '02517985*0000085*2026-12-28*18:42:10', date: '2026-12-28', amount: 23.45 });
  assert.equal(parseReceipt(` ${GOOD}\n`)?.amount, 23.45);
  assert.equal(parseReceipt('02517985*85*2026-12-28*18:42*7')?.amount, 7);
  assert.equal(parseReceipt('02517985*85*2026-12-28*18:42:10*7,5')?.amount, 7.5);
});

// Some shops print a "системен бон": letters in the memory number, a long receipt number.
test('reads a receipt with a long number and keeps its zeros', () => {
  assert.deepEqual(parseReceipt('ABCD000123*0000000000001234*2026-12-28*09:15:20*4.56'), {
    id: 'ABCD000123*0000000000001234*2026-12-28*09:15:20', date: '2026-12-28', amount: 4.56,
  });
  assert.equal(parseReceipt('ABCD000123*00000000000012X4*2026-12-28*09:15:20*4.56'), null);
});

test('refuses other QR codes', () => {
  for (const text of ['', 'https://example.com/menu', 'WIFI:S:home;T:WPA;P:x;;', 'a*b*c*d*e', `${GOOD}*1`, '1*2*3*4']) {
    assert.equal(parseReceipt(text), null, text);
  }
});

test('refuses a bad date, time or amount', () => {
  const make = (date, time, total) => `02517985*0000085*${date}*${time}*${total}`;
  for (const text of [
    make('2026-02-30', '18:42:10', '23.45'), make('2026-13-01', '18:42:10', '23.45'), make('28.12.2026', '18:42:10', '23.45'),
    make('2026-12-28', '24:00:00', '23.45'), make('2026-12-28', '18:42:10', '0.00'), make('2026-12-28', '18:42:10', '-5.00'),
    make('2026-12-28', '18:42:10', '1.234'), make('2026-12-28', '18:42:10', '100000'), make('2026-12-28', '18:42:10', 'abc'),
  ]) assert.equal(parseReceipt(text), null, text);
  assert.ok(parseReceipt(make('2028-02-29', '00:00:00', '0.01')));
});

test('knows the receipts in leva', () => {
  assert.equal(inLeva(parseReceipt(GOOD.replace('2026-12-28', '2025-12-31'))), true);
  assert.equal(inLeva(parseReceipt(GOOD.replace('2026-12-28', '2026-01-01'))), false);
});

test('remembers the last 200 receipts, each once', () => {
  let raw = null;
  for (let i = 0; i < 205; i++) raw = withReceipt(raw, `r${i}`);
  raw = withReceipt(raw, 'r100');
  const list = savedReceipts(raw);
  assert.equal(list.length, 200);
  assert.equal(list[0], 'r100');
  assert.equal(list.filter((x) => x === 'r100').length, 1);
  assert.equal(list.includes('r0'), false);
  assert.deepEqual(savedReceipts('broken'), []);
  assert.deepEqual(savedReceipts('{"a":1}'), []);
});

test('an amount is typed from the cents', () => {
  const typed = (keys) => [...keys].reduce((v, k) => typeAmount(k === '<' ? v.slice(0, -1) : v + k), '');
  assert.deepEqual(['1', '11', '110', '1250', '12,50'].map(typed), ['0,01', '0,11', '1,10', '12,50', '12,50']);
  assert.deepEqual(['110<', '110<<', '110<<<', '0', ',', '123456789'].map(typed), ['0,11', '0,01', '', '', '', '12345,67']);
});

test('a pasted amount is whole', () => {
  assert.deepEqual(['12', '12,5', '1 234.50 €', 'abc'].map(pasteAmount), ['12,00', '12,50', '1234,50', '']);
});
