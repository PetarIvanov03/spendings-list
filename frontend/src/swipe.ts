import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';

// The two things a finger can pull: a sheet down, and the screens of the tab bar left and right.
// A mouse has the buttons that do the same.

const EASE = 'cubic-bezier(0.32, 0.72, 0.24, 1)'; // --soft
const FLICK = 0.35; // px per ms
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Speed over the last moments only: a finger that stopped before it let go did not throw.
function speedometer() {
  let points: { at: number; v: number }[] = [];
  return {
    add(at: number, v: number) {
      points = [...points.filter((p) => at - p.at < 130), { at, v }];
    },
    read(now: number) {
      const recent = points.filter((p) => now - p.at < 130);
      const [a, b] = [recent[0], recent[recent.length - 1]];
      return a && b && b.at > a.at ? (b.v - a.v) / (b.at - a.at) : 0;
    },
  };
}

/* ---- a sheet: by its grip and title from anywhere, by its body when that is scrolled to the top ---- */
export function usePullDown(panel: RefObject<HTMLElement | null>, closing: boolean, close: () => void) {
  const latest = useRef(close);
  latest.current = close;

  // The leaving animation starts from where the finger left the sheet.
  useLayoutEffect(() => {
    if (closing && panel.current) panel.current.style.animation = panel.current.style.transition = '';
  }, [closing, panel]);

  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    let start: { x: number; y: number; from: number } | null = null;
    let pulling = false;
    let y = 0;
    let speed = speedometer();

    const down = (e: TouchEvent) => {
      const t = e.target as Element;
      start = null;
      if (e.touches.length > 1) return pulling ? release(false) : undefined;
      if (window.matchMedia('(min-width: 768px)').matches) return; // a drawer there
      if (t.closest('.overlay') !== el.parentElement) return; // a question on top of the sheet
      const body = t.closest('.sheet-scroll, .sheet-body');
      if (body && body.scrollTop > 0) return;
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY, from: 0 };
      speed = speedometer();
    };

    const move = (e: TouchEvent) => {
      if (!start) return;
      const { clientX, clientY } = e.touches[0];
      if (!pulling) {
        const dy = clientY - start.y;
        if (Math.abs(dy) < 6 && Math.abs(clientX - start.x) < 6) return;
        if (dy <= Math.abs(clientX - start.x) || !e.cancelable) {
          start = null; // scrolling, or sideways
          return;
        }
        pulling = true;
        // It may still be coming in or going back: take it from where it is.
        start.from = new DOMMatrix(getComputedStyle(el).transform).m42;
        start.y = clientY;
        el.style.animation = el.style.transition = 'none';
      }
      e.preventDefault();
      y = Math.max(0, start.from + clientY - start.y);
      speed.add(e.timeStamp, clientY);
      el.style.transform = `translateY(${y}px)`;
    };

    function release(close: boolean) {
      pulling = false;
      start = null;
      if (close) return latest.current();
      el!.style.transition = reducedMotion() ? 'none' : `transform 320ms ${EASE}`;
      el!.style.transform = ''; // the entrance stays off, or it would play again
    }

    const up = (e: TouchEvent) => {
      if (!pulling) return void (start = null);
      const v = speed.read(e.timeStamp);
      release(e.type === 'touchend' && v > -FLICK && (v > FLICK || y > el.offsetHeight / 3));
    };

    el.addEventListener('touchstart', down, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', up);
    el.addEventListener('touchcancel', up);
    return () => {
      el.removeEventListener('touchstart', down);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', up);
      el.removeEventListener('touchcancel', up);
    };
  }, [panel]);
}

/* ---- the screens ----
   `p` is how far the finger has pulled, in screens: 0 is this one, 1 the next, -1 the one before.
   The neighbour is drawn only while it is needed, beside this one, at the height that is in sight.
   On a phone the parts of "Добави" move, not the page: a page that moves takes the fixed save button
   with it (see look-new.css). */
const PARTS = '.page:not(.add), .page.add :is(.add-side, .slot, form > *)';
const EDGE = 22; // px at both sides, where the phone's own "back" starts
const NOT_HERE = 'input, textarea, select, .save-bar';

export function useScreens({ content, index, count, onStart, onArrive }: {
  content: RefObject<HTMLElement | null>;
  index: number;
  count: number;
  onStart: () => void;
  onArrive: (index: number) => void;
}): number | null {
  const [peek, setPeek] = useState<number | null>(null);
  const live = useRef({ index, count, onStart, onArrive });
  live.current = { index, count, onStart, onArrive };
  const paintRef = useRef(() => {});
  const stopRef = useRef(() => {});

  // The neighbour has just been drawn: put it in its place before anybody sees it.
  useLayoutEffect(() => paintRef.current(), [peek]);
  // Changed by a button or by Back meanwhile: that wins.
  useLayoutEffect(() => () => stopRef.current(), [index]);

  useEffect(() => {
    const el = content.current;
    if (!el) return;
    let p = 0;
    let shown: number | null = null; // the neighbour, same as `peek`
    let frame = 0;
    let goal: number | null = null; // where it is sliding to
    let arriving = false;
    let left = { index: -1, y: 0 }; // the screen that was just left, and how far down it was
    let touch: { x: number; y: number; from: number; thrown: number; pulling: boolean } | null = null;
    let speed = speedometer();
    let watch: AbortController | null = null;
    const width = () => el.clientWidth;
    const exists = (d: number) => live.current.index + d >= 0 && live.current.index + d < live.current.count;

    function paint() {
      const pill = el!.parentElement?.querySelector<HTMLElement>('.tab-pill');
      if (p === 0 && shown === null) {
        left = { index: -1, y: 0 };
        delete el!.dataset.pulled;
        pill?.style.removeProperty('--p');
        el!.querySelectorAll<HTMLElement>(PARTS).forEach((x) => (x.style.transform = ''));
        el!.querySelectorAll<HTMLElement>('.screen').forEach((x) => (x.style.top = ''));
        return;
      }
      el!.dataset.pulled = '';
      pill?.style.setProperty('--p', String(p));
      el!.querySelectorAll<HTMLElement>('.screen:not([hidden])').forEach((screen) => {
        const i = Number(screen.dataset.i);
        const here = i === live.current.index;
        screen.style.top = here ? '' : `${window.scrollY - (i === left.index ? left.y : 0)}px`;
        const x = (i - live.current.index - p) * width();
        screen.querySelectorAll<HTMLElement>(PARTS).forEach((part) => {
          const centred = part.classList.contains('save-bar') && getComputedStyle(part).position === 'fixed';
          part.style.transform = centred ? `translateX(calc(-50% + ${x}px))` : `translateX(${x}px)`;
        });
      });
    }

    function to(next: number) {
      p = next;
      const d = Math.sign(p);
      const n = d !== 0 && exists(d) ? live.current.index + d : null;
      if (n !== shown) {
        shown = n;
        setPeek(n); // the layout effect above paints once more, with it
      }
      paint();
    }

    // The neighbour becomes the screen. `rest` is what is still to slide, when a finger caught it.
    function arrive(d: number, rest: number) {
      const old = live.current.index;
      left = { index: old, y: window.scrollY };
      (document.activeElement as HTMLElement | null)?.blur(); // no keyboard for a field that is gone
      arriving = true;
      p = rest;
      shown = rest === 0 ? null : old;
      flushSync(() => {
        live.current.onArrive(old + d);
        setPeek(shown);
      });
      arriving = false;
      window.scrollTo(0, 0);
      paint();
    }

    function slide(target: number) {
      cancelAnimationFrame(frame);
      goal = target;
      const end = () => {
        goal = null;
        if (target === 0) to(0);
        else arrive(target, 0);
      };
      if (reducedMotion() || p === target) return end();
      const from = p;
      let t0 = 0;
      const step = (t: number) => {
        t0 ||= t;
        const k = Math.min(1, (t - t0) / 320);
        if (k === 1) return end();
        to(from + (target - from) * (1 - (1 - k) ** 3));
        frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    }

    stopRef.current = () => {
      if (arriving) return;
      cancelAnimationFrame(frame);
      goal = touch = null;
      p = 0;
      shown = null;
      setPeek(null);
      paint();
    };
    paintRef.current = paint;

    const down = (e: TouchEvent) => {
      if (e.touches.length > 1) {
        const was = touch;
        touch = null;
        if (was && p !== 0) slide(0);
        return;
      }
      const { clientX: x, clientY: y } = e.touches[0];
      // Still sliding: catch it. What was on its way in is already the screen.
      const thrown = goal ?? 0;
      const caught = goal !== null;
      cancelAnimationFrame(frame);
      goal = null;
      if (thrown !== 0) arrive(thrown, p - thrown);
      if (!mayPull(e.target as Element, x)) {
        if (caught) slide(0);
        return;
      }
      touch = { x, y, from: p, thrown, pulling: false };
      speed = speedometer();
      follow(e.target as Element);
    };

    // The finger may stand on a screen that goes away under it. What it does next is then told only
    // to what it touched, not to `el`, and the screens would stay where they are.
    function follow(target: Element) {
      watch?.abort();
      watch = new AbortController();
      const { signal } = watch;
      const gone = (then: (e: TouchEvent) => void) => (e: TouchEvent) => {
        if (!el!.contains(target)) then(e);
      };
      target.addEventListener('touchmove', gone(move) as EventListener, { passive: false, signal });
      target.addEventListener('touchend', gone(up) as EventListener, { signal });
      target.addEventListener('touchcancel', gone(up) as EventListener, { signal });
    }

    function mayPull(target: Element, x: number): boolean {
      if (x < EDGE || x > window.innerWidth - EDGE || target.closest(NOT_HERE)) return false;
      if (window.matchMedia('(min-width: 1024px)').matches) return false; // a side menu, not a row of tabs
      if (document.querySelector('.overlay, .scanner, .dd-panel')) return false;
      for (let n: Element | null = target; n && n !== el; n = n.parentElement) {
        if (n.scrollWidth > n.clientWidth && /auto|scroll/.test(getComputedStyle(n).overflowX)) return false; // moves by itself
      }
      return true;
    }

    const move = (e: TouchEvent) => {
      if (!touch) return;
      const { clientX, clientY } = e.touches[0];
      if (!touch.pulling) {
        const dx = Math.abs(clientX - touch.x);
        const dy = Math.abs(clientY - touch.y);
        if (dx < 8 && dy < 8) return;
        if (dx < dy * 1.2 || !e.cancelable) {
          touch = null; // scrolling
          if (p !== 0) slide(0);
          return;
        }
        touch.pulling = true;
        touch.x = clientX;
        live.current.onStart();
      }
      e.preventDefault();
      speed.add(e.timeStamp, clientX);
      const next = touch.from - (clientX - touch.x) / width();
      const d = Math.sign(next);
      to(exists(d) ? Math.max(-0.999, Math.min(0.999, next)) : next * 0.2); // past the last one only a little
    };

    const up = (e: TouchEvent) => {
      const t = touch;
      touch = null;
      if (!t) return;
      if (!t.pulling || e.type === 'touchcancel') {
        if (p !== 0) slide(0);
        return;
      }
      const v = speed.read(e.timeStamp);
      const d = Math.abs(v) > FLICK ? -Math.sign(v) : 0;
      let target: number;
      if (d === 0) target = Math.abs(p) > 1 / 3 ? Math.sign(p) : 0;
      // Thrown the way it was pulled: the next one. Thrown back: this one stays.
      else target = Math.sign(p - t.from) === d && (p * d > 0 || t.thrown === d) ? d : 0;
      slide(exists(target) ? target : 0);
    };

    el.addEventListener('touchstart', down, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', up);
    el.addEventListener('touchcancel', up);
    return () => {
      cancelAnimationFrame(frame);
      watch?.abort();
      el.removeEventListener('touchstart', down);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', up);
      el.removeEventListener('touchcancel', up);
    };
  }, [content]);

  return peek;
}
