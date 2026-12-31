import { useEffect, useRef } from 'react';

// Addresses and the Back button, without a router. Every screen has an address (#list; "Добави" has
// none, so the installed app still starts there), and every open sheet, dialog or camera is one more
// step in the browser's history: Back closes the top one first, then goes one screen back.
export type Tab = 'add' | 'list' | 'summary' | 'admin';
const TABS: Tab[] = ['add', 'list', 'summary', 'admin'];

interface Step {
  tab: Tab;
  depth: number; // how many sheets are open at this step
}

const layers: { close: () => void }[] = []; // what is open now, the top one last
let listener: ((tab: Tab) => void) | null = null;
let leaving: number | undefined; // a history.go() is on its way; its popstate is ours, not the user's
let queued = false;

const fromAddress = (): Tab => TABS.find((t) => `#${t}` === window.location.hash) ?? 'add';
const addressOf = (tab: Tab) => window.location.pathname + window.location.search + (tab === 'add' ? '' : `#${tab}`);

function here(): Step {
  const s = window.history.state as Step | null;
  return s && TABS.includes(s.tab) && typeof s.depth === 'number' ? s : { tab: fromAddress(), depth: 0 };
}

let wanted = here().tab;

// Brings the history to what is on the screen. Going back is asynchronous, so nothing is added until
// it has arrived: a sheet that opens in that moment (menu -> settings) waits its turn.
function sync() {
  if (leaving !== undefined) return;
  const now = here();
  const extra = now.tab === wanted ? now.depth - layers.length : now.depth;
  if (extra > 0) {
    leaving = window.setTimeout(arrived, 600); // in case the browser has no such step
    window.history.go(-extra);
    return;
  }
  if (now.tab !== wanted) window.history.pushState({ tab: wanted, depth: 0 }, '', addressOf(wanted));
  for (let d = here().depth + 1; d <= layers.length; d++) window.history.pushState({ tab: wanted, depth: d }, '');
}

function arrived() {
  window.clearTimeout(leaving);
  leaving = undefined;
  sync();
}

// After the current event, so that closing one sheet and opening another is one change.
function syncSoon() {
  if (queued) return;
  queued = true;
  window.setTimeout(() => {
    queued = false;
    sync();
  });
}

// Reloaded with a sheet open: it is gone, so its step goes too, or Back would do nothing once.
if (here().depth > 0) syncSoon();

window.addEventListener('popstate', () => {
  if (leaving !== undefined) return arrived();
  const now = here();
  if (window.history.state === null) window.history.replaceState(now, ''); // an address typed by hand
  [...layers].slice(now.depth).reverse().forEach((l) => l.close());
  if (now.tab !== wanted) {
    wanted = now.tab;
    listener?.(wanted);
  }
  syncSoon();
});

export const currentTab = (): Tab => wanted;

export function goToTab(tab: Tab) {
  wanted = tab;
  syncSoon();
}

// The login screen: whoever comes next starts at "Добави".
export function resetAddress() {
  wanted = 'add';
  window.history.replaceState({ tab: 'add', depth: here().depth }, '', addressOf('add'));
  syncSoon();
}

export function onBackToTab(fn: (tab: Tab) => void) {
  listener = fn;
  return () => {
    if (listener === fn) listener = null;
  };
}

// For whatever opens over the screen. `open` goes false as soon as it starts to close.
export function useBack(open: boolean, close: () => void) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!open) return;
    const layer = { close: () => latest.current() };
    layers.push(layer);
    syncSoon();
    return () => {
      layers.splice(layers.indexOf(layer), 1);
      syncSoon();
    };
  }, [open]);
}
