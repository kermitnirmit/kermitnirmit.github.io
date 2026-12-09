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
    const f = () => {
      navigatedInApp = true;
      setHash(location.hash);
    };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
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
