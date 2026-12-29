import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IconAlert, IconCheck, IconChevronLeft, IconChevronRight, IconClose, IconInbox } from './icons';
import { currentMonth, hueClass, monthLabel, NEUTRAL_COLOR, pastelVars, shiftMonth } from './format';
import { exitMs } from './exit';
import { useBack } from './nav';
import { usePullDown } from './swipe';
import type { Category } from './types';

export function MonthSwitcher({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  const atCurrent = month >= currentMonth(); // cannot go past the current month
  return (
    <div className="month-switcher">
      <button className="icon-btn" aria-label="Предишен месец" onClick={() => onChange(shiftMonth(month, -1))}>
        <IconChevronLeft />
      </button>
      <span className="month-label" aria-live="polite">{monthLabel(month)}</span>
      <button
        className="icon-btn"
        aria-label="Следващ месец"
        disabled={atCurrent}
        onClick={() => onChange(shiftMonth(month, 1))}
      >
        <IconChevronRight />
      </button>
    </div>
  );
}

// Bottom sheet modal. Escape, Back, a pull down or a tap on the backdrop closes it.
// A user-initiated close plays the leaving animation first (class "closing" on the overlay),
// then calls onClose after --dur-exit. Reduced motion, or an unmount in the meantime, skips it.
export function useExit(onClose: () => void) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [closing, setClosing] = useState(false);
  const started = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const [open, setOpen] = useState(true);
  useBack(open, requestClose);
  function requestClose() {
    if (started.current) return;
    started.current = true;
    setOpen(false);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return closeRef.current();
    setClosing(true);
    timer.current = window.setTimeout(() => closeRef.current(), exitMs());
  }
  return { closing, requestClose };
}

// `pinned`: the sheet has a .sheet-scroll area and a .sheet-actions footer that stays in view.
export function Sheet({
  title,
  onClose,
  pinned,
  children,
}: {
  title: string;
  onClose: () => void;
  pinned?: boolean;
  children: ReactNode;
}) {
  const { closing, requestClose } = useExit(onClose);
  const closeRef = useRef(requestClose);
  closeRef.current = requestClose;
  const panel = useRef<HTMLElement>(null);
  usePullDown(panel, closing, requestClose);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A confirm dialog on top handles Escape itself.
      if (e.key === 'Escape' && !document.querySelector('.confirm')) closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  return (
    <div className={closing ? 'overlay closing' : 'overlay'} onMouseDown={(e) => e.target === e.currentTarget && requestClose()}>
      <section className={pinned ? 'sheet sheet--pinned' : 'sheet'} role="dialog" aria-modal="true" aria-label={title} ref={panel} tabIndex={-1}>
        <div className="sheet-grip" aria-hidden="true" />
        <header className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="Затвори" onClick={requestClose}>
            <IconClose />
          </button>
        </header>
        <div className="sheet-body">{children}</div>
      </section>
    </div>
  );
}

export function ConfirmDialog(props: {
  title: string;
  message: string;
  confirmText: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { closing, requestClose } = useExit(props.onCancel);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && requestClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  return (
    <div className={closing ? 'overlay overlay-top closing' : 'overlay overlay-top'} onMouseDown={(e) => e.target === e.currentTarget && requestClose()}>
      <div className="confirm" role="alertdialog" aria-modal="true" aria-label={props.title}>
        <h2>{props.title}</h2>
        <p>{props.message}</p>
        <div className="confirm-actions">
          <button className="secondary" autoFocus onClick={requestClose}>
            Отказ
          </button>
          <button className={props.danger ? 'danger' : 'primary'} disabled={props.busy} onClick={props.onConfirm}>
            {props.confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="state">
      <span className="state-icon bad"><IconAlert size={28} /></span>
      <p className="state-title">Нещо се обърка</p>
      <p className="error" role="alert">{message}</p>
      <button className="primary" onClick={onRetry}>Опитай пак</button>
    </div>
  );
}

export function Empty({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <div className="state">
      <span className="state-icon"><IconInbox size={28} /></span>
      <p className="state-title">{children}</p>
      {hint && <p>{hint}</p>}
    </div>
  );
}

// Skeleton placeholders with the same size as the content they stand for, so nothing shifts
// when the data arrives.
export function Loading({ variant = 'rows' }: { variant?: 'rows' | 'summary' | 'chips' }) {
  if (variant === 'chips') {
    return (
      <div className="chips grid" role="status" aria-label="Зареждане">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton chip-skeleton" />
        ))}
      </div>
    );
  }
  if (variant === 'summary') {
    return (
      <div role="status" aria-label="Зареждане">
        <div className="card hero">
          <div className="skeleton" style={{ width: 72, height: 14 }} />
          <div className="skeleton" style={{ width: 200, height: 44, marginTop: 8 }} />
        </div>
        <div className="card bars">
          {[0, 1, 2].map((i) => (
            <div key={i}>
              <div className="skeleton" style={{ width: `${60 - i * 12}%`, height: 16, marginBottom: 8 }} />
              <div className="skeleton" style={{ height: 10, borderRadius: 999 }} />
            </div>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="card rows" role="status" aria-label="Зареждане">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="skeleton-row">
          <div className="skeleton-lines">
            <div className="skeleton" style={{ width: `${62 - i * 7}%`, height: 16 }} />
            <div className="skeleton" style={{ width: '32%', height: 12 }} />
          </div>
          <div className="skeleton" style={{ width: 64, height: 18 }} />
        </div>
      ))}
    </div>
  );
}

// "обновявам…" while cached data is shown and a refresh is running. Keeps its height.
export function Refreshing({ show }: { show: boolean }) {
  return <div className="refresh-line" role="status">{show ? 'обновявам…' : ''}</div>;
}

// Something that comes and goes: it opens and closes softly and pushes the rest gently (new look;
// the old one shows and hides it at once). What it held stays in it while it closes.
export function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  const last = useRef<ReactNode>(null);
  if (open) last.current = children;
  return (
    <div className={open ? 'fold open' : 'fold'}>
      <div>{last.current}</div>
    </div>
  );
}

// A refresh failed but the previous data is still shown.
export function StaleNotice({ show, onRetry }: { show: boolean; onRetry: () => void }) {
  return (
    <Fold open={show}>
      <div className="notice" role="status">
        <span>Не успях да обновя. Показвам последните данни.</span>
        <button className="ghost" onClick={onRetry}>Опитай пак</button>
      </div>
    </Fold>
  );
}

// Dismissible status line, e.g. "not sure whether it was saved".
export function Notice({ text, onDismiss }: { text: string; onDismiss: () => void }) {
  return (
    <Fold open={text !== ''}>
      <div className="notice" role="status">
        <span>{text}</span>
        <button className="icon-btn" aria-label="Скрий съобщението" onClick={onDismiss}>
          <IconClose size={20} />
        </button>
      </div>
    </Fold>
  );
}

// Row of selectable pills (user filters, scope switchers). `segmented`: equal-width control
// for a few fixed options.
export function ChipRow({ items, value, onChange, label, segmented = false }: {
  items: { value: string | null; label: string }[];
  value: string | null;
  onChange: (v: string | null) => void;
  label: string;
  segmented?: boolean;
}) {
  return (
    <div className={segmented ? 'filter-row segmented' : 'filter-row'} role="radiogroup" aria-label={label}>
      {items.map((i) => (
        <button
          key={i.value ?? '__all'}
          role="radio"
          aria-checked={i.value === value}
          className={i.value === value ? 'filter-chip on' : 'filter-chip'}
          onClick={() => onChange(i.value)}
        >
          {i.label}
        </button>
      ))}
    </div>
  );
}

// "Мой | Семеен": who an expense is for. Only a label: who can see the expense does not change.
export function FamilySwitch({ family, onChange }: { family: boolean; onChange: (family: boolean) => void }) {
  return (
    <div className={family ? 'segmented scope fam' : 'segmented scope'} role="radiogroup" aria-label="За кого е разходът">
      {[false, true].map((v) => (
        <button
          key={String(v)}
          type="button"
          role="radio"
          aria-checked={family === v}
          className={family === v ? 'filter-chip on' : 'filter-chip'}
          onClick={() => onChange(v)}
        >
          {v ? 'Семеен' : 'Мой'}
        </button>
      ))}
    </div>
  );
}

// Colored category chips, one tap to select. The categories passed in are the options.
// The selected one has a check mark, a heavier weight and a ring (new look: a twice as thick
// outline and a bigger button): not color alone.
export function CategoryChips({ categories, selected, onSelect, labelledBy, grid = false }: {
  categories: Category[];
  selected: string | null;
  onSelect: (name: string) => void;
  labelledBy?: string;
  grid?: boolean;
}) {
  return (
    <div className={grid ? 'chips grid' : 'chips'} role="radiogroup" aria-labelledby={labelledBy}>
      {categories.map((c) => {
        const on = c.name === selected;
        return (
          <button
            key={c.name}
            type="button"
            role="radio"
            aria-checked={on}
            className={`chip ${hueClass(c.color)}${on ? ' selected' : ''}`}
            style={pastelVars(c.color)}
            onClick={() => onSelect(c.name)}
          >
            {on && <IconCheck size={18} />}
            <span>{c.name}</span>
          </button>
        );
      })}
    </div>
  );
}

// Small colored tag with the category name (neutral when the category is not active).
export function CategoryTag({ name, colors }: { name: string; colors: Map<string, string> }) {
  return (
    <span className="tag" style={pastelVars(colors.get(name) ?? NEUTRAL_COLOR)}>
      {name}
    </span>
  );
}
