import { useSyncExternalStore } from 'react';
import { store } from './storage';

// How the app looks, chosen in the settings and kept on this device only, per person:
//   look:<name>  what this person chose
//   look         what is shown now: index.html reads it before the first paint, and the login
//                screen keeps it after a logout
// It ends up as data-look, data-color and data-theme on <html>; the stylesheets do the rest.
export interface Look {
  look: 'new' | 'classic'; // classic = the look until 2026.12.3
  color: 'soft' | 'graphite' | 'green'; // main colour, new look only
  theme: 'auto' | 'light' | 'dark';
}

const DEFAULT: Look = { look: 'new', color: 'soft', theme: 'auto' };
const ALLOWED: { [K in keyof Look]: readonly Look[K][] } = {
  look: ['new', 'classic'],
  color: ['soft', 'graphite', 'green'],
  theme: ['auto', 'light', 'dark'],
};

// Anything missing or unknown (an older or a newer version wrote it) becomes the default.
function read(key: string): Look | null {
  const raw = store.get(key);
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<Look> | null;
    const pick = <K extends keyof Look>(k: K): Look[K] => {
      const x = v?.[k];
      return x !== undefined && ALLOWED[k].includes(x as Look[K]) ? (x as Look[K]) : DEFAULT[k];
    };
    return { look: pick('look'), color: pick('color'), theme: pick('theme') };
  } catch {
    return null;
  }
}

let current: Look = read('look') ?? DEFAULT;
const listeners = new Set<() => void>();
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

// The browser's bar (theme-color) has one value per phone theme in index.html. A theme chosen
// by hand uses its value for both.
const bars = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
const barColors = bars.map((m) => m.content); // [light, dark]

function apply(): void {
  const dark = current.theme === 'auto' ? systemDark.matches : current.theme === 'dark';
  const root = document.documentElement.dataset;
  root.look = current.look;
  root.color = current.color;
  root.theme = dark ? 'dark' : 'light';
  bars.forEach((m, i) => (m.content = barColors[current.theme === 'auto' ? i : dark ? 1 : 0] ?? m.content));
  listeners.forEach((l) => l());
}

function show(next: Look): void {
  current = next;
  store.set('look', JSON.stringify(next));
  apply();
}

// After login or at start: what this person chose here, or the defaults.
export const loadLook = (user: string): void => show(read(`look:${user}`) ?? DEFAULT);

export function changeLook(user: string, change: Partial<Look>): void {
  const next = { ...current, ...change };
  store.set(`look:${user}`, JSON.stringify(next));
  show(next);
}

systemDark.addEventListener?.('change', apply); // Safari before 14 has no addEventListener here
apply();

export function useLook(): Look {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
