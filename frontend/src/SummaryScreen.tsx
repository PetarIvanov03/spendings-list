import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { call } from './api';
import { seesFamily, type Session } from './auth';
import { useCategories } from './categories';
import { Empty, ErrorBox, Loading, Refreshing, StaleNotice } from './components';
import { ExportMonth } from './ExportMonth';
import { Dropdown } from './Dropdown';
import { currentMonth, formatEur, formatPercent, hueClass, monthOptions, NEUTRAL_COLOR, shiftMonth } from './format';
import { IconChevronLeft, IconChevronRight } from './icons';
import { useLook } from './look';
import type { AdminUser, SummaryData } from './types';
import { useFetch } from './useFetch';

// One horizontal bar per row, width relative to the largest row.
function Bars({ rows, total, colorOf, byCategory = false }: {
  rows: { key: string; label: string; amount: number }[];
  total: number;
  colorOf: (key: string) => string;
  byCategory?: boolean; // colorOf gives category colours
}) {
  const max = Math.max(...rows.map((r) => r.amount), 0);
  return (
    <ul className="bars card">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="bar-line">
            <span className="bar-name">{r.label}</span>
            <span className="bar-amount">
              {formatEur(r.amount)} <span className="muted">· {formatPercent(r.amount, total)}</span>
            </span>
          </div>
          <div className="bar-track" aria-hidden="true">
            <div
              className={byCategory ? `bar-fill ${hueClass(colorOf(r.key))}` : 'bar-fill'}
              style={{ width: `${max > 0 ? (r.amount / max) * 100 : 0}%`, '--c': colorOf(r.key) } as CSSProperties}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

// An amount that runs to its new value instead of jumping. The first one is shown at once, and
// with `run` off or reduced motion so is every other.
function RunningAmount({ value, run }: { value: number; run: boolean }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (!run || start === value || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      from.current = value;
      setShown(value);
      return;
    }
    const t0 = performance.now();
    let frame = requestAnimationFrame(function step(t) {
      const p = Math.min(1, Math.max(0, (t - t0) / 450));
      from.current = p < 1 ? start + (value - start) * (1 - (1 - p) ** 4) : value;
      setShown(from.current);
      if (p < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value, run]);
  return <strong>{formatEur(shown)}</strong>;
}

// The last data, for at most HOLD_MS after a new month was asked for: a quick answer then flows
// from the old numbers to the new ones instead of blinking through a skeleton. A slow one gets
// the skeleton, so nobody reads the old numbers under the new month.
const HOLD_MS = 500;
function useHeld<T>(data: T | null, on: boolean): T | null {
  const last = useRef<T | null>(data);
  const [expired, setExpired] = useState(false);
  if (data !== null) last.current = data;
  useEffect(() => {
    if (data !== null) return setExpired(false);
    const t = window.setTimeout(() => setExpired(true), HOLD_MS);
    return () => window.clearTimeout(t);
  }, [data]);
  return data ?? (on && !expired ? last.current : null);
}

export function SummaryScreen({ user }: { user: Session['user'] }) {
  const family = seesFamily(user.role); // cosmetic: the server decides what each role may read
  const [month, setMonth] = useState(currentMonth);
  const [who, setWho] = useState<string | null>(null); // admin/parent: null = whole family

  const summary = useFetch(
    () =>
      family
        ? call<SummaryData>('adminSummary', { month, ...(who ? { user: who } : {}) })
        : call<SummaryData>('summary', { month }),
    [month, who, family],
    { name: 'summary', match: `${month}|${who ?? ''}` },
  );
  const categories = useCategories();
  const users = useFetch(
    () => (family ? call<AdminUser[]>('adminUsers') : Promise.resolve([])),
    [family],
    { name: 'adminUsers', match: '' },
  );

  // Only active categories have a color; inactive or removed ones stay neutral.
  const colors = useMemo(() => new Map((categories ?? []).map((c) => [c.name, c.color])), [categories]);
  const newLook = useLook().look === 'new';
  const data = useHeld(summary.data, newLook && !summary.error);
  // Missing in summaries cached before the family label existed.
  const hasSplit = data !== null && data.personal !== undefined && data.family !== undefined;

  const monthDropdown = (
    <Dropdown label="Месец" value={month} defaultValue={currentMonth()} onChange={setMonth} options={monthOptions(month)} />
  );

  return (
    <section className="page">
      {newLook && (
        <div className="month-nav">
          <button className="icon-btn" aria-label="Предишен месец" onClick={() => setMonth(shiftMonth(month, -1))}>
            <IconChevronLeft />
          </button>
          {monthDropdown}
          <button className="icon-btn" aria-label="Следващ месец" disabled={month >= currentMonth()} onClick={() => setMonth(shiftMonth(month, 1))}>
            <IconChevronRight />
          </button>
        </div>
      )}
      <div className="dd-row">
        {!newLook && monthDropdown}
        {family && (
          <Dropdown
            label="Обхват на справката"
            value={who}
            defaultValue={null}
            onChange={setWho}
            options={[{ value: null, label: 'Семейство' }, ...(users.data ?? []).map((u) => ({ value: u.name, label: u.name }))]}
          />
        )}
      </div>

      <Refreshing show={summary.refreshing} />
      <StaleNotice show={!!summary.error && summary.data !== null} onRetry={summary.refetch} />

      {summary.error && data === null ? (
        <ErrorBox message={summary.error} onRetry={summary.refetch} />
      ) : data === null ? (
        <Loading variant="summary" />
      ) : data.byCategory.length === 0 ? (
        <Empty hint="Когато добавиш разходи, ще ги видиш тук.">Няма разходи през този месец.</Empty>
      ) : (
        <div className={summary.data === null ? 'held' : undefined} aria-busy={summary.data === null}>
          <div className="card hero big-total">
            <span className="muted">Общо за месеца</span>
            <RunningAmount value={data.total} run={newLook} />
            {hasSplit && (
              <div className="split">
                <span>Лични <strong>{formatEur(data.personal ?? 0)}</strong></span>
                <span>Семейни <strong>{formatEur(data.family ?? 0)}</strong></span>
              </div>
            )}
          </div>

          {/* desktop: categories on the left, people and personal/family on the right */}
          <div className={(family && !who && data.byUser) || hasSplit ? 'summary-grid two' : 'summary-grid'}>
            <div className="panel">
              <h3 className="section-title">По категории</h3>
              <Bars
                byCategory
                total={data.total}
                rows={data.byCategory.map((c) => ({ key: c.category, label: c.category, amount: c.total }))}
                colorOf={(name) => colors.get(name) ?? NEUTRAL_COLOR}
              />
            </div>

            <div>
              {family && !who && data.byUser && (
                <div className="panel">
                  <h3 className="section-title">По хора</h3>
                  <Bars
                    total={data.total}
                    rows={data.byUser.map((u) => ({
                      key: u.user,
                      label: u.user || 'Без потребител',
                      amount: u.total,
                    }))}
                    colorOf={() => 'var(--accent)'}
                  />
                </div>
              )}
              {hasSplit && (
                <div className="panel">
                  <h3 className="section-title">Лични / семейни</h3>
                  <Bars
                    total={data.total}
                    rows={[
                      { key: 'personal', label: 'Лични', amount: data.personal ?? 0 },
                      { key: 'family', label: 'Семейни', amount: data.family ?? 0 },
                    ].sort((a, b) => b.amount - a.amount)}
                    colorOf={(key) => (key === 'family' ? 'var(--family)' : 'var(--accent)')}
                  />
                </div>
              )}
            </div>
          </div>
          {user.role === 'admin' && <ExportMonth month={month} />}
        </div>
      )}
    </section>
  );
}
