import { useSyncExternalStore } from 'react';
import { IS_DEMO } from './config';
import { store } from './storage';

// How the app looks, chosen in the settings and kept on this device only, per person:
//   look:<name>  what this person chose
//   look         what is shown now: index.html reads it before the first paint, and the login
//                screen keeps it after a logout
// It ends up as data-look, data-theme, data-color and so on on <html>; the stylesheets do the rest.
export interface Look {
  look: 'new' | 'classic'; // classic = the look until 2026.12.3
  theme: 'auto' | 'light' | 'dark';
  // the rest is for the new look only
  color: 'soft' | 'graphite' | 'green' | 'petrol' | 'purple' | 'plum' | 'brick' | 'brown'; // main colour: buttons, amount field, what is on
  tone: Look['color']; // colour of the page, panels and bars, apart from the main one
  bg: 'fade' | 'plain' | 'wave'; // the page behind everything
  field: 'light' | 'mid' | 'full'; // how strong the colour of the amount field is
  cats: 'fill' | 'outline'; // 'line', the default of 2026.12.6, is unknown now and becomes 'fill'
  shape: 'soft' | 'round' | 'firm'; // corners; firm runs from edge to edge on a phone
}

// The colours, the same as --hue and --tone in look-new.css.
export const HUES: Record<Look['color'], string> = {
  soft: '#4766b8', graphite: '#4a5162', green: '#1d6b4f', petrol: '#1f6f80',
  purple: '#6a54a8', plum: '#94406f', brick: '#9c4a32', brown: '#7a5a2c',
};

const DEFAULT: Look = { look: 'new', theme: 'auto', color: 'soft', tone: 'soft', bg: 'fade', field: 'mid', cats: 'fill', shape: 'soft' };
const ALLOWED: { [K in keyof Look]: readonly Look[K][] } = {
  look: ['new', 'classic'],
  theme: ['auto', 'light', 'dark'],
  color: Object.keys(HUES) as Look['color'][],
  tone: Object.keys(HUES) as Look['color'][],
  bg: ['fade', 'plain', 'wave'],
  field: ['light', 'mid', 'full'],
  cats: ['fill', 'outline'],
  shape: ['soft', 'round', 'firm'],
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
    return {
      look: pick('look'), theme: pick('theme'), color: pick('color'),
      tone: v?.tone ? pick('tone') : pick('color'), // until 2026.12.6 there was one colour for both
      bg: pick('bg'),
      field: pick('field'), cats: pick('cats'), shape: pick('shape'),
    };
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

// In the new look the bar continues the page under it: --wash or --wave of look-new.css.
// The demo keeps its orange bar.
function barColor(dark: boolean): string {
  const { look, bg, tone } = current;
  if (IS_DEMO || look === 'classic' || bg === 'plain') return barColors[dark ? 1 : 0];
  const page = dark ? '#07080b' : '#f3f4f7';
  const part = dark ? 0.24 : 0.28;
  const mixed = [1, 3, 5].map((i) => {
    const at = (hex: string) => parseInt(hex.slice(i, i + 2), 16);
    return Math.round(at(HUES[tone]) * part + at(page) * (1 - part)).toString(16).padStart(2, '0');
  });
  return `#${mixed.join('')}`;
}

function apply(): void {
  const dark = current.theme === 'auto' ? systemDark.matches : current.theme === 'dark';
  const root = document.documentElement.dataset;
  root.look = current.look;
  root.theme = dark ? 'dark' : 'light';
  root.color = current.color;
  root.tone = current.tone;
  root.bg = current.bg;
  root.field = current.field;
  root.cats = current.cats;
  root.shape = current.shape;
  bars.forEach((m, i) => (m.content = barColor(current.theme === 'auto' ? i === 1 : dark)));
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
