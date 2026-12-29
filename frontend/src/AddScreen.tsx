import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { AmountInput } from './AmountInput';
import { ApiError, call, newClientId } from './api';
import type { Session } from './auth';
import { invalidateDataCaches } from './cache';
import { getCategories, peekCategories } from './categories';
import { CategoryChips, CategoryTag, ErrorBox, FamilySwitch, Fold, Loading } from './components';
import { markAction } from './debug';
import { currentMonth, dayLabel, formatEur, hueClass, monthLabel, NEUTRAL_COLOR, parsePrice, priceToInput, sumPrices, todayLocal } from './format';
import { IconAlert, IconCalendar, IconCheck, IconScan } from './icons';
import { markFresh } from './fresh';
import { useLook } from './look';
import { errorText } from './messages';
import { isOnline } from './online';
import { loadPending, savePending, type PendingExpense } from './pending';
import { inLeva, savedReceipts, withReceipt, type Receipt } from './receipt';
import { Scanner } from './Scanner';
import { store } from './storage';
import { TemplatesSheet } from './Templates';
import type { Category, Expense, Template } from './types';
import { useFetch } from './useFetch';
import { useDesktop, useWide } from './useMediaQuery';

// What the strip says when an item could not be sent. Retrying is safe (same client_id).
function failureText(e: unknown): string {
  const transport = e instanceof ApiError && ['NETWORK', 'TIMEOUT', 'SERVER_ERROR'].includes(e.code);
  return transport ? 'Не успях да изпратя. „Опитай пак“ няма да го запише два пъти.' : errorText(e);
}

const RECENT_ROWS = 6;

// The place of the templates row (new look): a message takes it over for a while, so nothing on
// the screen moves. The last message stays in it while it fades out.
function TopSlot({ message, kind, children }: { message: ReactNode; kind: '' | 'ok' | 'warn'; children: ReactNode }) {
  const last = useRef({ message, kind });
  if (message) last.current = { message, kind };
  return (
    <div className="slot">
      <div className={message ? 'off' : undefined}>{children}</div>
      <div className={`slot-msg ${last.current.kind}${message ? '' : ' off'}`} role="status">{last.current.message}</div>
    </div>
  );
}

// Desktop only (next to the form): this month's own total and the latest own expenses.
// `saved` changes after every confirmed save, so the card refreshes.
function RecentCard({ user, categories, saved, onShowList }: {
  user: Session['user'];
  categories: Category[] | null;
  saved: number;
  onShowList: () => void;
}) {
  const month = currentMonth();
  const list = useFetch(
    () => call<Expense[]>('listExpenses', { month, user: user.name }),
    [month, saved],
    { name: 'recent', match: `${month}|${user.name}` },
  );
  const colors = new Map((categories ?? []).map((c) => [c.name, c.color]));
  const rows = list.data ?? [];
  return (
    <div className="recent-card card">
      <div className="recent-head">
        <span className="muted">{monthLabel(month)}, мои</span>
        {list.data === null ? <span className="skeleton" style={{ width: 96, height: 24 }} /> : <strong>{formatEur(sumPrices(rows.map((r) => r.price)))}</strong>}
      </div>
      {rows.length > 0 && (
        <ul className="rows">
          {rows.slice(0, RECENT_ROWS).map((r) => (
            <li key={r.id}>
              <div className="row row-static">
                <span className={`row-dot ${hueClass(colors.get(r.category) ?? NEUTRAL_COLOR)}`} aria-hidden="true" />
                <span className="row-main">
                  <span className="row-item">{r.item}</span>
                  <span className="row-meta">
                    <CategoryTag name={r.category} colors={colors} />
                    <span>{dayLabel(r.date)}</span>
                    {r.family && <span className="badge badge-family">семеен</span>}
                  </span>
                </span>
                <span className="row-price">{formatEur(r.price)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="ghost recent-foot" onClick={onShowList}>
        Всички в „Списък“
      </button>
    </div>
  );
}

// `active` is false while another tab is shown: this screen stays mounted so unsaved
// fields and the pending strip survive tab switches.
// Without the weekday when the year is shown: it has to fit next to "Мой | Семеен".
const shortDay = (date: string) => (date.slice(0, 4) === todayLocal().slice(0, 4) ? dayLabel(date) : dayLabel(date).replace(/^.*?, /, ''));

export function AddScreen({ user, active, onShowList }: { user: Session['user']; active: boolean; onShowList: () => void }) {
  const wide = useWide();
  const desktop = useDesktop();
  const [saved, setSaved] = useState(0); // confirmed saves, to refresh the desktop side card
  const lastKey = `lastCategory:${user.name}`;
  const [categories, setCategories] = useState<Category[] | null>(peekCategories);
  const [catError, setCatError] = useState('');
  const [category, setCategory] = useState<string | null>(() => {
    const last = store.get(lastKey);
    return peekCategories()?.some((c) => c.name === last) ? last : null;
  });
  const [picked, setPicked] = useState(false); // chosen by hand for this expense, not remembered from the last one
  const [price, setPrice] = useState('');
  const [item, setItem] = useState('');
  const [date, setDate] = useState(todayLocal);
  const [family, setFamily] = useState(false); // "Мой" by default, back to it after every save
  const [error, setError] = useState('');
  const [pending, setPending] = useState<PendingExpense[]>(() => loadPending(user.name));
  const [justSaved, setJustSaved] = useState(false); // new look: the save button says so for a moment
  const doneTimer = useRef<number | undefined>(undefined);
  const newLook = useLook().look === 'new';
  const [scanFrom, setScanFrom] = useState<{ x: number; y: number } | null>(null); // the camera is open, and where it grows from
  const [scanned, setScanned] = useState<Receipt | null>(null); // the form was filled from this receipt
  const [counting, setCounting] = useState<string | null>(null); // the amount on its way up after a scan, only for show
  const [dateLit, setDateLit] = useState(false);
  const [note, setNote] = useState('');
  const receiptsKey = `receipts:${user.name}`;
  const [manageOpen, setManageOpen] = useState(false);
  const templates = useFetch(() => call<Template[]>('templates'), [], { name: 'templates', match: '' });
  const priceRef = useRef<HTMLInputElement>(null);
  const sending = useRef(new Set<string>()); // client_ids being sent right now (no double sends)
  const timers = useRef<number[]>([]);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;

  const loadCategories = useCallback((keepList = false) => {
    if (!keepList) setCategories(null);
    setCatError('');
    getCategories()
      .then((list) => {
        setCategories(list);
        const last = store.get(lastKey);
        // Keep the selection if it still exists, else fall back to the last used one.
        setCategory((current) => {
          if (current && list.some((c) => c.name === current)) return current;
          return list.some((c) => c.name === last) ? last : null;
        });
      })
      .catch((e) => {
        // With a (possibly stale) list on screen a failed refresh is not worth an error.
        if (!keepList) setCatError(errorText(e));
      });
  }, [lastKey]);

  useEffect(() => {
    if (active) loadCategories(true);
  }, [active, loadCategories]);

  // This screen stays mounted: pick up template changes when it is shown again.
  const shownBefore = useRef(false);
  useEffect(() => {
    if (active && shownBefore.current) templates.refetch();
    if (active) shownBefore.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  // Fills the form from a template. Only the form changes: saving is a normal new expense.
  function applyTemplate(t: Template) {
    setItem(t.title);
    const keep = scanned !== null && price !== ''; // the amount on the receipt wins
    if (!keep) setPrice(t.amount === null ? '' : priceToInput(t.amount));
    setFamily(t.family === true); // a template cached before the label existed has none
    setError(t.categoryActive ? '' : 'Категорията е изключена');
    if (t.categoryActive) {
      setCategory(t.category);
      setPicked(true);
    }
    if (t.amount === null && !keep) priceRef.current?.focus();
  }

  // Fills only the amount and the date. A receipt in leva gives the date alone.
  function applyReceipt(r: Receipt) {
    setScanned(r);
    setDate(r.date);
    setDateLit(true);
    timers.current.push(window.setTimeout(() => setDateLit(false), 1500));
    setError('');
    if (inLeva(r)) {
      setPrice('');
      const text = 'Бележката е в левове. Въведи сумата в евро.';
      if (newLook) setNote(text);
      else setError(text);
      priceRef.current?.focus();
      return;
    }
    setNote('');
    setPrice(priceToInput(r.amount)); // the real value at once: the counting below is only drawn
    if (!newLook || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - t0) / 520));
      setCounting(p < 1 ? priceToInput(r.amount * (1 - (1 - p) ** 3)) : null);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // New look: what is wrong goes away by itself or with the first change, softly, like every message.
  const lastError = useRef('');
  if (error) lastError.current = error;
  useEffect(() => {
    if (!error || !newLook) return;
    const t = window.setTimeout(() => setError(''), 5000);
    return () => window.clearTimeout(t);
  }, [error, newLook]);

  useEffect(() => savePending(user.name, pending), [pending, user.name]);
  useEffect(() => () => [...timers.current, doneTimer.current].forEach((t) => window.clearTimeout(t)), []);

  const patch = useCallback((rid: string, change: Partial<PendingExpense>) => {
    setPending((list) => list.map((p) => (p.rid === rid ? { ...p, ...change } : p)));
  }, []);

  // Sends one pending item in the background. call() retries network failures and timeouts
  // with the same client_id; only when that is exhausted does the item stay in the strip.
  const send = useCallback(async (p: PendingExpense) => {
    if (sending.current.has(p.rid)) return;
    if (!isOnline()) {
      patch(p.rid, { status: 'failed', error: 'Няма връзка. Ще опитам пак, когато се върне.' });
      return;
    }
    sending.current.add(p.rid);
    patch(p.rid, { status: 'sending', attempt: 0, error: undefined });
    try {
      const payload = { date: p.date, item: p.item, price: p.price, category: p.category, family: p.family === true };
      const added = await call<Expense | undefined>('addExpense', { ...payload, clientId: p.rid, forUser: user.name }, {
        onRetry: (n) => patch(p.rid, { attempt: n }),
      });
      invalidateDataCaches();
      patch(p.rid, { status: 'saved' });
      if (added?.id) markFresh(added.id);
      setJustSaved(true); // only now: before this the expense is not saved yet
      window.clearTimeout(doneTimer.current);
      doneTimer.current = window.setTimeout(() => setJustSaved(false), 1200);
      setSaved((n) => n + 1);
      timers.current.push(window.setTimeout(() => setPending((l) => l.filter((x) => x.rid !== p.rid)), 2500));
    } catch (e) {
      invalidateDataCaches(); // it may have been executed even though we got an error
      patch(p.rid, { status: 'failed', error: failureText(e) });
    } finally {
      sending.current.delete(p.rid);
    }
  }, [patch]);

  // Back online: send what could not be sent (same client_id, so no duplicates).
  useEffect(() => {
    const onOnline = () => {
      pendingRef.current
        .filter((p) => p.status === 'failed')
        .forEach((p) => void send(p));
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [send]);

  // Saving is instant: the form clears and the item goes to the strip; the send happens in the background.
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const wrong = (text: string, field: string) => {
      setError(text);
      form.querySelector<HTMLElement>(field)?.focus(); // straight to what has to be filled
    };
    const amount = parsePrice(price);
    const text = item.trim();
    if (amount === null) return wrong('Въведи сума над 0.', '#price');
    if (!text) return wrong('Въведи какво е.', '#item');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return wrong('Избери дата.', '#date');
    if (!category) return wrong('Избери категория.', '.chip');

    const p: PendingExpense = {
      rid: newClientId(),
      date,
      item: text,
      price: amount,
      category,
      family,
      createdAt: Date.now(),
      status: 'sending',
      attempt: 0,
    };
    store.set(lastKey, category);
    if (scanned) {
      store.set(receiptsKey, withReceipt(store.get(receiptsKey), scanned.id));
      setDate(todayLocal()); // the date came from the receipt, the next expense is not from that day
      setScanned(null);
    }
    markAction('add:save');
    setPending((l) => [p, ...l]);
    setPrice('');
    setItem('');
    setFamily(false);
    setPicked(false);
    setError('');
    setNote('');
    setCounting(null);
    priceRef.current?.focus();
    void send(p);
  }

  // The glow (new look) takes the category's colour only after a tap: the remembered category can be
  // below the fold, and then its colour looks like a mistake.
  const categoryColor = picked ? categories?.find((c) => c.name === category)?.color : undefined;
  const dateText = date === todayLocal() ? 'Днес' : /^\d{4}-\d{2}-\d{2}$/.test(date) ? shortDay(date) : 'Дата';

  // New look: what is being saved shows in the place of the templates; only what failed needs a strip.
  const live = newLook ? pending.find((p) => p.status !== 'failed') : undefined;
  const strip = newLook ? pending.filter((p) => p.status === 'failed') : pending;
  const message = live ? (
    <>
      {live.status === 'saved' ? <IconCheck size={20} /> : <span className="spinner" aria-hidden="true" />}
      <span className="slot-text"><strong>{live.item}</strong> · {formatEur(live.price)}</span>
      {live.status === 'saved' ? 'Записано' : live.attempt > 0 ? 'Опитвам пак…' : 'Записвам…'}
    </>
  ) : note ? (
    <>
      <IconAlert size={20} />
      <span className="slot-text">{note}</span>
    </>
  ) : null;

  return (
    <section className="page add">
      {/* phones: one column, pending strip on top. Desktop: form on the left, this column on the right. */}
      <div className="add-layout">
        <div className="add-side">
          <Fold open={strip.length > 0}>
            <ul className="pending card" aria-label="Изпращане на разходи">
              {strip.map((p) => (
                <li key={p.rid} className={`pending-item ${p.status}`}>
                  <div className="pending-line">
                    <span className="pending-text">
                      <strong>{p.item}</strong> · {formatEur(p.price)}
                    </span>
                    {p.status === 'sending' && (
                      <span className="pending-state" role="status">
                        <span className="spinner" aria-hidden="true" /> {p.attempt > 0 ? 'Опитвам пак…' : 'Записвам…'}
                      </span>
                    )}
                    {p.status === 'saved' && (
                      <span className="pending-state ok" role="status">
                        <IconCheck size={18} /> Записано
                      </span>
                    )}
                    {p.status === 'failed' && (
                      <span className="pending-state bad" aria-hidden="true">
                        <IconAlert size={18} />
                      </span>
                    )}
                  </div>
                  {p.status === 'failed' && (
                    <>
                      <p className="error">{p.error}</p>
                      <div className="pending-actions">
                        <button className="secondary" onClick={() => void send(p)}>Опитай пак</button>
                        <button className="secondary" onClick={() => setPending((l) => l.filter((x) => x.rid !== p.rid))}>
                          Изтрий
                        </button>
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </Fold>
          {wide && active && <RecentCard user={user} categories={categories} saved={saved} onShowList={onShowList} />}
        </div>

        <div className="add-main">
          <TopSlot message={message} kind={live ? (live.status === 'saved' ? 'ok' : '') : 'warn'}>
          <div className="filter-row" role="group" aria-label="Шаблони">
            {(templates.data ?? []).map((t) => (
              <button
                key={t.id}
                type="button"
                className="filter-chip"
                style={t.categoryActive ? undefined : { opacity: 0.5 }}
                onClick={() => applyTemplate(t)}
              >
                {t.title}
              </button>
            ))}
            <button type="button" className="filter-chip" onClick={() => setManageOpen(true)}>
              Шаблони
            </button>
          </div>
          </TopSlot>

          <form onSubmit={save} noValidate>
            <div className={categoryColor ? `entry ${hueClass(categoryColor)}` : 'entry'}>
            <div className="amount-field">
              <label htmlFor="price" className="sr-only">Сума (€)</label>
              <AmountInput
                id="price"
                ref={priceRef}
                autoFocus={desktop || !newLook}
                placeholder="0,00"
                style={{ width: `${Math.max((counting ?? price).length, 4) + 0.5}ch` }}
                value={counting ?? price}
                onChange={(v) => {
                  setCounting(null);
                  setPrice(v);
                  setError('');
                  setNote('');
                }}
              />
              <span className="amount-currency" aria-hidden="true">€</span>
            </div>
            {!desktop && ( // a tablet has a camera too
              <button
                type="button"
                className={price ? 'scan off' : 'scan'}
                aria-label="Сканирай касова бележка"
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  setScanFrom({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
                }}
              >
                <IconScan size={35} />
                <span>Сканирай</span>
              </button>
            )}

            <label htmlFor="item" className="sr-only">Какво</label>
            <input
              id="item"
              className="entry-what"
              type="text"
              maxLength={100}
              autoComplete="off"
              placeholder="Какво купи?"
              value={item}
              onChange={(e) => { setItem(e.target.value); setError(''); }}
            />
            </div>

            <div className="meta-row">
              <label className={dateLit ? 'date-pill lit' : 'date-pill'}>
                <IconCalendar size={18} />
                <span>{dateText}</span>
                <input
                  id="date"
                  type="date"
                  aria-label="Дата"
                  value={date}
                  onChange={(e) => { setDate(e.target.value); setError(''); }}
                  onClick={(e) => {
                    try {
                      e.currentTarget.showPicker?.(); // desktop browsers: open the picker on click
                    } catch {
                      /* not allowed here: the native control still works */
                    }
                  }}
                />
              </label>
              <FamilySwitch family={family} onChange={setFamily} />
            </div>

            <div className="panel">
            <span className="label" id="cat-label">Категория</span>
            {catError ? (
              <ErrorBox message={catError} onRetry={() => loadCategories()} />
            ) : categories === null ? (
              <Loading variant="chips" />
            ) : categories.length === 0 ? (
              <p className="muted">Няма активни категории.</p>
            ) : (
              <CategoryChips categories={categories} selected={category} onSelect={(name) => { setCategory(name); setPicked(true); setError(''); }} labelledBy="cat-label" grid />
            )}
            </div>

            <div className="save-bar">
              <p className={error ? 'error' : 'error off'} role="alert">{error || (newLook && lastError.current)}</p>
              <button type="submit" className={justSaved ? 'primary save done' : 'primary save'}>
                <span className="save-label">Запази</span>
                <span className="save-done" aria-hidden="true"><IconCheck size={20} /> Записано</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {scanFrom && (
        <Scanner
          from={scanFrom}
          isSaved={(id) => savedReceipts(store.get(receiptsKey)).includes(id)}
          onFound={applyReceipt}
          onClose={() => setScanFrom(null)}
        />
      )}
      {manageOpen && (
        <TemplatesSheet
          categories={categories ?? []}
          onClose={() => {
            setManageOpen(false);
            templates.refetch(); // the chips must use what was just added, edited or deleted
          }}
        />
      )}
    </section>
  );
}
