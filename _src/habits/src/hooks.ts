import { navigateHabit } from './habitMotion';
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { today } from './date';

/** Current local day; rolls over at midnight and when the app comes back to the foreground. */
export function useToday() {
  const [t, setT] = useState(today);
  useEffect(() => {
    const tick = () => setT(today());
    const id = setInterval(tick, 30_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return t;
}

export function useWidth(ref: RefObject<HTMLElement | null>) {
  const [w, setW] = useState(() => Math.min(window.innerWidth, 900));
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setW(el.getBoundingClientRect().width);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

let navigatedInApp = false;
/** True once the hash has changed in this session, so history.back() stays inside the app. */
export const hasNavigatedInApp = () => navigatedInApp;

export function useHash() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    // Let the transition restore the list position before the browser paints.
    const restore = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    let previous = location.hash;
    const f = () => {
      navigatedInApp = true;
      const next = location.hash;
      navigateHabit(previous, next, () => setHash(next));
      previous = next;
    };
    window.addEventListener('hashchange', f);
    return () => {
      window.removeEventListener('hashchange', f);
      history.scrollRestoration = restore;
    };
  }, []);
  return hash;
}

/**
 * Tap handler with an optional long-press. Touch scrolling fires pointercancel, which
 * cancels the long-press so swiping the list never triggers it.
 */
export function usePress(onTap: () => void, onLong?: () => void) {
  const timer = useRef<number | undefined>(undefined);
  const fired = useRef(false);
  const clear = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
  };
  if (!onLong) return { onClick: onTap };
  return {
    onPointerDown: () => {
      fired.current = false;
      clear();
      timer.current = window.setTimeout(() => {
        fired.current = true;
        onLong();
      }, 450);
    },
    onPointerUp: clear,
    onPointerLeave: clear,
    onPointerCancel: clear,
    onContextMenu: (e: MouseEvent) => e.preventDefault(),
    onClick: () => {
      if (fired.current) fired.current = false;
      else onTap();
    },
  };
}

/** True when the dark theme is showing: the setting, or the system preference when it is 'system'. */
export function useDark(theme: 'system' | 'light' | 'dark') {
  const [sysDark, setSysDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const f = () => setSysDark(mq.matches);
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, []);
  return theme === 'dark' || (theme === 'system' && sysDark);
}
