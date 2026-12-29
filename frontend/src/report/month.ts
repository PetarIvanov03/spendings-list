import { call, ApiError } from '../api';
import { currentMonth, dayLabel, formatEur, monthLabel, monthLabelShort, shiftMonth, sumPrices, todayLocal } from '../format';
import type { Expense, SummaryData } from '../types';
import boldUrl from './bold.ttf?url';
import glyphs from './glyphs.json';
import { PAGE, Pdf, type Glyphs } from './pdf';
import regularUrl from './regular.ttf?url';

// The PDF of one month, for the admin: every split that can be made from the data and then every
// expense. It is meant to be given to an AI, so it says how to read it and leaves nothing out.

const BACK = 5; // earlier months to compare with
const WEEKDAYS = ['понеделник', 'вторник', 'сряда', 'четвъртък', 'петък', 'събота', 'неделя'];
const RANGES: [string, number, number][] = [['до 5 €', 0, 5], ['5 до 20 €', 5, 20], ['20 до 50 €', 20, 50], ['50 до 100 €', 50, 100], ['100 € и повече', 100, Infinity]];

const sum = (rows: Expense[]) => sumPrices(rows.map((r) => r.price));
const pct = (part: number, whole: number) => (whole > 0 ? `${((part / whole) * 100).toFixed(1).replace('.', ',')}%` : '0%');
const avg = (rows: Expense[]) => (rows.length ? sum(rows) / rows.length : 0);
const diff = (now: number, before: number) => `${now - before > 0.004 ? '+' : ''}${formatEur(sumPrices([now, -before]))}`;
const weekday = (date: string) => (new Date(`${date}T12:00:00`).getDay() + 6) % 7;
const two = (n: number) => String(n).padStart(2, '0');

function group(rows: Expense[], key: (r: Expense) => string): [string, Expense[]][] {
  const map = new Map<string, Expense[]>();
  for (const r of rows) map.set(key(r), [...(map.get(key(r)) ?? []), r]);
  return [...map].sort((a, b) => sum(b[1]) - sum(a[1]));
}

interface Col { title: string; width: number; right?: boolean } // width is a share of the page
const BLUE: [number, number, number] = [0.28, 0.4, 0.72];
const GREY: [number, number, number] = [0.36, 0.4, 0.46];

// Writes sections one under another and starts a new page when one is full.
class Report {
  pdf: Pdf;
  y = 0;
  constructor(regular: Uint8Array, bold: Uint8Array) {
    const g = glyphs as unknown as { regular: Glyphs; bold: Glyphs };
    this.pdf = new Pdf({ file: regular, glyphs: g.regular }, { file: bold, glyphs: g.bold });
    this.page();
  }
  page() { this.pdf.newPage(); this.y = PAGE.margin + 12; }
  room(height: number) { if (this.y + height > PAGE.height - PAGE.margin - 14) { this.page(); return true; } return false; }

  heading(text: string) {
    this.room(74); // never alone at the end of a page
    this.y += 16;
    this.pdf.text(PAGE.margin, this.y, text, 13, { bold: true, color: BLUE });
    this.y += 8;
  }
  note(text: string) {
    for (const line of this.pdf.wrap(text, PAGE.width - 2 * PAGE.margin, 9)) {
      this.room(14);
      this.y += 12;
      this.pdf.text(PAGE.margin, this.y, line, 9, { color: GREY });
    }
    this.y += 4;
  }
  table(cols: Col[], rows: string[][], lastBold = false) {
    const size = 7.5;
    const full = PAGE.width - 2 * PAGE.margin;
    const total = cols.reduce((s, c) => s + c.width, 0);
    const widths = cols.map((c) => (c.width / total) * full);
    const draw = (cells: string[], bold: boolean, back: [number, number, number] | null, color?: [number, number, number]) => {
      const lines = cells.map((c, i) => this.pdf.wrap(c, widths[i] - 8, size, bold));
      const height = Math.max(...lines.map((l) => l.length)) * 11 + 4;
      if (back) this.pdf.box(PAGE.margin, this.y, full, height, back);
      let x = PAGE.margin;
      lines.forEach((ls, i) => {
        ls.forEach((l, n) => this.pdf.text(cols[i].right ? x + widths[i] - 4 - this.pdf.width(l, size, bold) : x + 4, this.y + 10.5 + n * 11, l, size, { bold, color }));
        x += widths[i];
      });
      this.y += height;
      return height;
    };
    const head = () => draw(cols.map((c) => c.title), true, BLUE, [1, 1, 1]);
    this.room(48);
    head();
    rows.forEach((r, i) => {
      const last = lastBold && i === rows.length - 1;
      const height = Math.max(...r.map((c, k) => this.pdf.wrap(c, widths[k] - 8, size, last).length)) * 11 + 4;
      if (this.room(height)) head();
      draw(r, last, last ? [0.86, 0.89, 0.96] : i % 2 ? [0.955, 0.965, 0.985] : null);
    });
    this.y += 4;
  }
}

const L = (title: string, width: number): Col => ({ title, width });
const R = (title: string, width: number): Col => ({ title, width, right: true });

export async function monthPdf(month: string): Promise<File> {
  const months = Array.from({ length: BACK + 1 }, (_, i) => shiftMonth(month, i - BACK));
  const [found, summaries, ...fonts] = await Promise.all([
    call<Expense[]>('listExpenses', { month }),
    Promise.all(months.map((m) => call<SummaryData>('adminSummary', { month: m }))),
    ...[regularUrl, boldUrl].map(async (url) => {
      const r = await fetch(url).catch(() => null);
      if (!r?.ok) throw new ApiError('NETWORK', 'font');
      return new Uint8Array(await r.arrayBuffer());
    }),
  ]);
  const all = [...found].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  const total = sum(all);
  // The list and the totals come from two queries: a cut or changed list must not look complete.
  if (Math.abs(total - summaries[BACK].total) > 0.004) throw new ApiError('SERVER_ERROR', 'the list and the total differ');

  const [y, m] = month.split('-').map(Number);
  const running = month === currentMonth();
  const daysInMonth = new Date(y, m, 0).getDate();
  const days = running ? Number(todayLocal().slice(8)) : daysInMonth;
  const before = summaries[BACK - 1];
  const mine = all.filter((r) => !r.family);
  const family = all.filter((r) => r.family);
  const prices = all.map((r) => r.price).sort((a, b) => a - b);
  const mid = prices.length >> 1;
  const median = prices.length % 2 ? prices[mid] : (prices[mid - 1] + prices[mid]) / 2;
  const byDay = new Map(group(all, (r) => r.date));
  const byCategory = group(all, (r) => r.category);
  const byUser = group(all, (r) => r.user || 'Без потребител');
  const biggest = [...all].sort((a, b) => b.price - a.price);
  const was = (s: SummaryData, category: string) => s.byCategory.find((c) => c.category === category)?.total ?? 0;
  const name = monthLabel(month);
  const now = new Date();

  const r = new Report(fonts[0], fonts[1]);
  r.pdf.text(PAGE.margin, r.y + 10, `Разходи за ${name}`, 22, { bold: true });
  r.y += 18;
  r.note(`Семеен бюджет. Всички суми са в евро. Изготвен на ${todayLocal()} в ${two(now.getHours())}:${two(now.getMinutes())}.`
    + (running ? ` Месецът още не е приключил: данните са до ${todayLocal()} и средните на ден са за ${days} дни.` : ''));
  r.note('Как да се чете: „личен“ е разход само за човека, който го е записал, „семеен“ е за цялото семейство. Датата е денят на покупката, „записан“ е кога е въведена. Изтритите разходи не са вътре. Първо са разбивките, а накрая е пълният списък, от който те са сметнати. Датите са година-месец-ден.');

  r.heading('Накратко');
  r.table([L('Показател', 3), R('Стойност', 3)], [
    ['Общо за месеца', formatEur(total)],
    [`Предния месец (${monthLabelShort(months[BACK - 1])})`, formatEur(before.total)],
    ['Разлика с предния месец', `${diff(total, before.total)}${before.total > 0 ? ` (${total >= before.total ? '+' : '-'}${pct(Math.abs(total - before.total), before.total)})` : ''}`],
    ['Брой разходи', String(all.length)],
    ['Лични', `${formatEur(sum(mine))} (${pct(sum(mine), total)}, ${mine.length} бр.)`],
    ['Семейни', `${formatEur(sum(family))} (${pct(sum(family), total)}, ${family.length} бр.)`],
    ['Средно на ден', formatEur(total / days)],
    ['Среден разход', formatEur(avg(all))],
    ['Половината разходи са под', formatEur(median)],
    ['Най-голям разход', `${formatEur(biggest[0].price)}, ${biggest[0].item}, ${biggest[0].date}`],
    ['Дни без разход', String([...Array(days)].filter((_, i) => !byDay.has(`${month}-${two(i + 1)}`)).length)],
  ]);

  r.heading('По категории');
  const names = [...byCategory.map(([c]) => c), ...before.byCategory.map((c) => c.category).filter((c) => !byCategory.some(([x]) => x === c))];
  const rowsOf = new Map(byCategory);
  r.table([L('Категория', 3.4), R('Сума', 1.7), R('Дял', 1.1), R('Брой', 1.1), R('Средно', 1.5), R('Лични', 1.6), R('Семейни', 1.7), R('Преден месец', 1.8), R('Разлика', 1.8)], [
    ...names.map((c) => {
      const rows = rowsOf.get(c) ?? [];
      const s = sum(rows);
      return [c, formatEur(s), pct(s, total), String(rows.length), formatEur(avg(rows)), formatEur(sum(rows.filter((x) => !x.family))), formatEur(sum(rows.filter((x) => x.family))), formatEur(was(before, c)), diff(s, was(before, c))];
    }),
    ['Общо', formatEur(total), '100%', String(all.length), formatEur(avg(all)), formatEur(sum(mine)), formatEur(sum(family)), formatEur(before.total), diff(total, before.total)],
  ], true);

  r.heading('По хора');
  r.table([L('Човек', 2), R('Сума', 1.6), R('Дял', 1.1), R('Брой', 1.1), R('Средно', 1.4), R('Лични', 1.6), R('Семейни', 1.6), L('Най-голям разход', 3.4)], byUser.map(([u, rows]) => {
    const top = [...rows].sort((a, b) => b.price - a.price)[0];
    return [u, formatEur(sum(rows)), pct(sum(rows), total), String(rows.length), formatEur(avg(rows)), formatEur(sum(rows.filter((x) => !x.family))), formatEur(sum(rows.filter((x) => x.family))), `${top.item}, ${formatEur(top.price)}`];
  }));

  r.heading('Кой за какво харчи');
  r.table([L('Категория', 3), ...byUser.map(([u]) => R(u, 1.7)), R('Общо', 1.7)], [
    ...byCategory.map(([c, rows]) => [c, ...byUser.map(([, own]) => formatEur(sum(own.filter((x) => x.category === c)))), formatEur(sum(rows))]),
    ['Общо', ...byUser.map(([, own]) => formatEur(sum(own))), formatEur(total)],
  ], true);

  r.heading(`Последните ${BACK + 1} месеца`);
  const everyCategory = [...new Set(summaries.flatMap((s) => s.byCategory.map((c) => c.category)))]
    .sort((a, b) => summaries.reduce((d, s) => d + was(s, b) - was(s, a), 0));
  r.table([L('Категория', 2.8), ...months.map((x) => R(monthLabelShort(x), 1.7))], [
    ...everyCategory.map((c) => [c, ...summaries.map((s) => formatEur(was(s, c)))]),
    ['Лични', ...summaries.map((s) => formatEur(s.personal ?? 0))],
    ['Семейни', ...summaries.map((s) => formatEur(s.family ?? 0))],
    ['Общо', ...summaries.map((s) => formatEur(s.total))],
  ], true);

  r.heading('По дни от седмицата');
  r.table([L('Ден', 2), R('Сума', 1.6), R('Дял', 1.2), R('Брой разходи', 1.4), R('Среден разход', 1.6)], WEEKDAYS.map((d, i) => {
    const rows = all.filter((x) => weekday(x.date) === i);
    return [d, formatEur(sum(rows)), pct(sum(rows), total), String(rows.length), formatEur(avg(rows))];
  }));

  r.heading('По големина на разхода');
  r.table([L('Големина', 2), R('Брой', 1.2), R('Сума', 1.6), R('Дял от парите', 1.6)], RANGES.map(([label, from, to]) => {
    const rows = all.filter((x) => x.price >= from && x.price < to);
    return [label, String(rows.length), formatEur(sum(rows)), pct(sum(rows), total)];
  }));

  r.heading('Най-големите разходи');
  r.table([R('№', 0.5), L('Описание', 3.6), L('Категория', 2.6), L('Човек', 1.4), L('Дата', 1.5), R('Сума', 1.5), R('Дял', 1)], biggest.slice(0, 15).map((x, i) => [String(i + 1), x.item, x.category, x.user, x.date, formatEur(x.price), pct(x.price, total)]));

  const repeated = group(all, (x) => x.item.trim().toLocaleLowerCase('bg')).filter(([, rows]) => rows.length > 1);
  if (repeated.length) {
    r.heading('Повтарящи се покупки');
    r.table([L('Описание', 3.4), R('Брой', 0.9), R('Общо', 1.6), R('Средно', 1.5), R('Най-малко', 1.6), R('Най-много', 1.6), L('Кой', 2.4)], repeated.map(([, rows]) => {
      const p = rows.map((x) => x.price);
      return [rows[0].item, String(rows.length), formatEur(sum(rows)), formatEur(avg(rows)), formatEur(Math.min(...p)), formatEur(Math.max(...p)), [...new Set(rows.map((x) => x.user))].join(', ')];
    }));
  }

  r.heading('Ден по ден');
  let running2 = 0;
  r.table([L('Дата', 1.5), L('Ден', 1.7), R('Брой', 1), R('Сума', 1.5), R('От началото', 1.7), L('Категории', 5)], [...Array(days)].map((_, i) => {
    const date = `${month}-${two(i + 1)}`;
    const rows = byDay.get(date) ?? [];
    running2 = sumPrices([running2, sum(rows)]);
    return [date, WEEKDAYS[weekday(date)], String(rows.length), formatEur(sum(rows)), formatEur(running2), group(rows, (x) => x.category).map(([c, cr]) => `${c} ${formatEur(sum(cr))}`).join('; ') || '-'];
  }));

  r.heading('Всички разходи');
  r.table([R('№', 25), L('Дата', 57), L('Ден', 29), L('Описание', 104), L('Категория', 101), L('Човек', 46), L('Вид', 43), R('Сума', 52), L('Записан', 84)], [
    ...all.map((x, i) => {
      const at = new Date(x.createdAt);
      const when = Number.isNaN(at.getTime()) ? '-' : `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}`;
      return [String(i + 1), x.date, dayLabel(x.date).slice(0, 2), x.item, x.category, x.user || '-', x.family ? 'семеен' : 'личен', formatEur(x.price), when];
    }),
    ['', '', '', `Общо ${all.length} разхода`, '', '', '', formatEur(total), ''],
  ], true);

  const count = r.pdf.pageCount;
  for (let i = 0; i < count; i++) {
    const text = `Разходи, ${name} · ${i + 1} от ${count}`;
    r.pdf.text((PAGE.width - r.pdf.width(text, 8)) / 2, PAGE.height - 22, text, 8, { color: GREY, page: i });
  }
  return new File([r.pdf.save(`Разходи за ${name}`)], `razhodi-${month}.pdf`, { type: 'application/pdf' });
}
