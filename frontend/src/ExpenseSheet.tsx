import { useState, type FormEvent } from 'react';
import { AmountInput } from './AmountInput';
import { call } from './api';
import { CategoryChips, ConfirmDialog, FamilySwitch, Sheet } from './components';
import { dayLabel, formatEur, hueClass, NEUTRAL_COLOR, parsePrice, priceToInput } from './format';
import { useOnline } from './online';
import type { Category, Expense } from './types';
import { runWrite } from './write';
import { TemplateForm } from './Templates';

export type SheetOutcome =
  | { kind: 'saved' }
  | { kind: 'deleted' }
  | { kind: 'gone'; message: string } // NOT_FOUND: someone else already removed it
  | { kind: 'uncertain'; message: string }; // NETWORK / SERVER_ERROR: caller refetches and warns

function DeleteDialog({ expense, busy, onCancel, onConfirm }: { expense: Expense; busy: boolean; onCancel: () => void; onConfirm: () => void }) {
  return (
    <ConfirmDialog
      title="Изтриване"
      message={`Да изтрия ли „${expense.item}“ (${formatEur(expense.price)})? После само админът може да го върне.`}
      confirmText="Изтрий"
      danger
      busy={busy}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}

// Delete straight from the list (new look): the same question and the same outcomes as in the sheet.
export function DeleteExpense({ expense, onClose, onDone }: { expense: Expense; onClose: () => void; onDone: (outcome: SheetOutcome) => void }) {
  const [busy, setBusy] = useState(false);
  async function remove() {
    if (busy) return;
    setBusy(true);
    const r = await runWrite(() => call('deleteExpense', { id: expense.id }));
    if (r.ok) onDone({ kind: 'deleted' });
    else onDone({ kind: r.code === 'NOT_FOUND' ? 'gone' : 'uncertain', message: r.message });
  }
  return <DeleteDialog expense={expense} busy={busy} onCancel={onClose} onConfirm={() => void remove()} />;
}

// Edit or delete one expense. Sends only the fields that changed.
export function ExpenseSheet({ expense, categories, onClose, onDone }: {
  expense: Expense;
  categories: Category[]; // active categories
  onClose: () => void;
  onDone: (outcome: SheetOutcome) => void;
}) {
  const online = useOnline();
  const [price, setPrice] = useState(priceToInput(expense.price));
  const [item, setItem] = useState(expense.item);
  const [date, setDate] = useState(expense.date);
  const [category, setCategory] = useState(expense.category);
  const [family, setFamily] = useState(expense.family === true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [asTemplate, setAsTemplate] = useState(false);

  // The row's current category stays selectable even if it is inactive or gone.
  const options = categories.some((c) => c.name === expense.category)
    ? categories
    : [...categories, { name: expense.category, color: NEUTRAL_COLOR, order: 999 }];

  async function send(fn: () => Promise<unknown>, ok: SheetOutcome) {
    setBusy(true);
    setError('');
    const r = await runWrite(fn);
    if (r.ok) return onDone(ok);
    if (r.uncertain) return onDone({ kind: 'uncertain', message: r.message });
    if (r.code === 'NOT_FOUND') return onDone({ kind: 'gone', message: r.message });
    setError(r.message);
    setBusy(false);
    setConfirmDelete(false);
  }

  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const wrong = (text: string, field: string) => {
      setError(text);
      form.querySelector<HTMLElement>(field)?.focus();
    };
    const amount = parsePrice(price);
    const text = item.trim();
    if (amount === null) return wrong('Въведи валидна цена (над 0, до 2 цифри след запетаята).', '#e-price');
    if (!text) return wrong('Въведи описание.', '#e-item');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return wrong('Избери дата.', '#e-date');

    const patch: Record<string, unknown> = {};
    if (amount !== expense.price) patch.price = amount;
    if (text !== expense.item) patch.item = text;
    if (date !== expense.date) patch.date = date;
    if (category !== expense.category) patch.category = category;
    if (family !== (expense.family === true)) patch.family = family;
    if (Object.keys(patch).length === 0) return onClose();

    void send(() => call('updateExpense', { id: expense.id, ...patch }), { kind: 'saved' });
  }

  if (asTemplate) {
    return (
      <Sheet key="template" pinned title="Нов шаблон" onClose={() => setAsTemplate(false)}>
        <TemplateForm
          draft={{
            title: expense.item,
            category: categories.some((c) => c.name === expense.category) ? expense.category : null,
            amount: priceToInput(expense.price),
            family,
          }}
          categories={categories}
          onSaved={() => setAsTemplate(false)}
        />
      </Sheet>
    );
  }

  return (
    <Sheet pinned title="Редакция" onClose={onClose}>
      <form onSubmit={save} noValidate>
        <div className="sheet-scroll">
        <div className={`entry ${hueClass(options.find((c) => c.name === category)?.color ?? NEUTRAL_COLOR)}`}>
        <div className="amount-field">
          <label htmlFor="e-price" className="sr-only">Сума (€)</label>
          <AmountInput
            id="e-price"
            placeholder="0,00"
            style={{ width: `${Math.max(price.length, 4) + 0.5}ch` }}
            value={price}
            onChange={setPrice}
          />
          <span className="amount-currency" aria-hidden="true">€</span>
        </div>
        </div>
        <label htmlFor="e-item">Какво</label>
        <input id="e-item" type="text" maxLength={100} autoComplete="off" value={item} onChange={(e) => setItem(e.target.value)} />
        <label htmlFor="e-date">Дата</label>
        <div className="date-field">
          <span className="date-value">{/^\d{4}-\d{2}-\d{2}$/.test(date) ? dayLabel(date) : 'Дата'}</span>
          <input
            id="e-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            onClick={(e) => {
              try {
                e.currentTarget.showPicker?.(); // desktop browsers: open the picker on click
              } catch {
                /* not allowed here: the native control still works */
              }
            }}
          />
        </div>
        <span className="label">За кого</span>
        <FamilySwitch family={family} onChange={setFamily} />
        <span className="label" id="e-cat">Категория</span>
        <CategoryChips categories={options} selected={category} onSelect={setCategory} labelledBy="e-cat" grid />

        <p className="error" role="alert">{error}</p>
        {!online && <p className="muted">Няма връзка — промените са изключени.</p>}
        <button type="button" className="secondary wide" disabled={busy || !online} onClick={() => setAsTemplate(true)}>
          Запази като шаблон
        </button>
        </div>
        <div className="sheet-actions">
          <button type="submit" className="primary save" disabled={busy || !online}>
            {busy ? 'Записвам…' : 'Запази'}
          </button>
          <button type="button" className="danger-outline" disabled={busy || !online} onClick={() => setConfirmDelete(true)}>
            Изтрий
          </button>
        </div>
      </form>

      {confirmDelete && (
        <DeleteDialog
          expense={expense}
          busy={busy}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => void send(() => call('deleteExpense', { id: expense.id }), { kind: 'deleted' })}
        />
      )}
    </Sheet>
  );
}
