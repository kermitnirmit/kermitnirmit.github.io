import { flushSync } from 'react-dom';

let listY = 0;
let fromList = false;
let swipeComplete = false;
let stop = () => {};
const rect = (el: Element) => el.getBoundingClientRect();

/** Keep a noninteractive copy of the outgoing screen only for the transition.
 * React remains responsible for the real controls, history and persisted data. */
export function navigateHabit(from: string, to: string, render: () => void) {
  const completed = swipeComplete;
  stop();
  const opening = to.startsWith('#/habit/');
  fromList = opening && (from === '' || from === '#/');
  const target = opening ? to : from;
  const old = document.querySelector<HTMLElement>('.app > .screen');
  if (!old || !target.startsWith('#/habit/') || !['', '#/'].includes(opening ? from : to)) {
    render();
    return;
  }
  if (opening) listY = window.scrollY;
  const destination = opening ? 0 : listY;
  if (completed || matchMedia('(prefers-reduced-motion: reduce)').matches || !Element.prototype.animate) {
    flushSync(render);
    window.scrollTo(0, destination);
    return;
  }

  const box = rect(old);
  const copy = old.cloneNode(true) as HTMLElement;
  copy.inert = true;
  copy.setAttribute('aria-hidden', 'true');
  Object.assign(copy.style, {
    position: 'fixed', top: box.top + 'px', left: box.left + 'px', width: box.width + 'px',
    pointerEvents: 'none', zIndex: opening ? '0' : '90', backgroundColor: 'var(--bg)',
  });
  document.body.append(copy);
  const scrolls = old.querySelectorAll('.hscroll');
  copy.querySelectorAll('.hscroll').forEach((el, i) => { el.scrollLeft = scrolls[i].scrollLeft; });
  const animations: Animation[] = [];
  const pieces: HTMLElement[] = [copy];
  const cleanup = () => {
    animations.forEach(a => a.cancel());
    pieces.forEach(el => el.remove());
    window.removeEventListener('resize', cleanup);
    if (stop === cleanup) stop = () => {};
  };
  stop = cleanup;
  window.addEventListener('resize', cleanup);
  flushSync(render);
  window.scrollTo(0, destination);
  const next = document.querySelector<HTMLElement>('.app > .screen');
  if (!next) return cleanup();
  const list = opening ? copy : next;
  const detail = opening ? next : copy;
  animateScreens(list, detail, opening, target, animations, pieces);
  Promise.all(animations.map(a => a.finished)).then(cleanup, cleanup);
}

// Both the Back button and an interactive swipe use this exact timeline.
function animateScreens(list: HTMLElement, detail: HTMLElement, opening: boolean, target: string,
  animations: Animation[], pieces: HTMLElement[]) {
  const link = Array.from(list.querySelectorAll<HTMLAnchorElement>('.habit-main')).find(a => a.hash === target);
  const title = detail.querySelector<HTMLElement>('.hero-name');
  const name = link?.querySelector('.habit-name');
  if (!link?.parentElement || !title || !name) return;
  const r = rect(link.parentElement), d = rect(detail);
  if (r.bottom < 0 || r.top > innerHeight) return;

  function play(el: Element, keys: Keyframe[], duration = 540, delay = 0) {
    const animation = el.animate(keys, {
      duration, delay: opening ? delay : Math.max(0, 540 - duration - delay),
      direction: opening ? 'normal' : 'reverse', fill: 'both',
      easing: opening ? 'cubic-bezier(.24,.85,.22,1)' : 'ease-in-out',
    });
    if (!opening) animation.playbackRate = 1.3;
    animations.push(animation);
  }
  const inset = [r.top - d.top, d.right - r.right, d.bottom - r.bottom, r.left - d.left].map(n => n + 'px').join(' ');
  play(detail, [{ clipPath: `inset(${inset} round 16px)` }, { clipPath: 'inset(0px round 0px)' }]);
  play(list, [{ opacity: 1 }, { opacity: .2 }]);
  const a = rect(name), b = rect(title);
  if (b.bottom > 0) play(title, [
    { transform: `translate(${a.x-b.x}px,${a.y-b.y}px) scale(.72)`, color: 'var(--text)' },
    { transform: 'none', color: 'var(--habit)' },
  ], opening ? 370 : 540);
  detail.querySelectorAll('.detail-head,.hero-name span,.hero-q,.hero-score,.hero-sum,.notes,.card').forEach((el, i) => {
    const keys = [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }];
    if (opening) play(el, keys, 235, 200 + Math.min(i, 7) * 14);
    else play(el, keys, 170, 370);
  });

  // Both strips end today. Match only visible dates when the calendar has scrolled.
  const dots = link.querySelectorAll('.sq');
  const cells = Array.from(detail.querySelectorAll('.cal-cell')).slice(-dots.length);
  dots.forEach((dot, i) => {
    const cell = cells[i];
    if (!cell) return;
    const start = rect(dot), end = rect(cell);
    if (end.x < d.left || end.right > d.right || end.bottom < 0 || end.y > innerHeight) return;
    const tile = dot.cloneNode(true) as HTMLElement;
    Object.assign(tile.style, {
      position: 'fixed', pointerEvents: 'none', zIndex: '105',
      left: start.x + 'px', top: start.y + 'px', backgroundColor: getComputedStyle(dot).backgroundColor,
    });
    pieces.push(tile);
    document.body.append(tile);
    const dx = end.x + end.width / 2 - start.x - start.width / 2;
    const dy = end.y + end.height / 2 - start.y - start.height / 2;
    play(tile, [{ transform: 'none' }, { transform: `translate(${dx}px,${dy}px) scale(1.55)`, opacity: 0 }], 430, 2 * i);
  });
  const path = detail.querySelector<SVGPathElement>('.card .chart path');
  if (opening && path) {
    const length = path.getTotalLength();
    if (length) play(path, [{ strokeDasharray: length, strokeDashoffset: length }, { strokeDasharray: length, strokeDashoffset: 0 }], 530, 250);
    path.parentElement?.querySelectorAll('circle').forEach(el => play(el, [{ opacity: 0 }, { opacity: 1 }], 200, 500));
  }
}

export function enableHabitSwipe(hash: string, preview: (show: boolean) => void, back: () => void) {
  if (!fromList || !hash.startsWith('#/habit/')) return;
  const screen = document.querySelector<HTMLElement>('.app > .habit-detail');
  if (!screen) return;

  let origin: Touch | undefined;
  let drag: ReturnType<typeof begin> | undefined;
  let progress = 0;
  let moving = false;
  let settling = false;
  let lastX = 0, lastTime = 0, speed = 0;

  function begin(detail: HTMLElement) {
    stop();
    flushSync(() => preview(true));
    const list = document.querySelector<HTMLElement>('.swipe-preview')!;
    list.scrollTop = listY;
    const animations: Animation[] = [];
    const pieces: HTMLElement[] = [];
    animateScreens(list, detail, false, hash, animations, pieces);
    if (!animations.length) {
      // The row may now be hidden by a completed group or a filter.
      animations.push(detail.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 540, fill: 'both' }));
    }
    for (const a of animations) a.pause();
    const cleanup = () => {
      if (stop !== cleanup) return;
      stop = () => {};
      animations.forEach(a => a.cancel());
      pieces.forEach(el => el.remove());
      swipeComplete = false;
      drag = undefined;
      settling = false;
      preview(false);
    };
    stop = cleanup;
    return {
      seek(fraction: number) {
        // Invert ease-in-out so the clipping rectangle tracks the finger 1:1.
        const t = .5 - Math.sin(Math.asin(1 - 2 * fraction) / 3);
        const time = 3 * t * (1 - t) * (.42 + .16 * t) + t ** 3;
        for (const a of animations) a.currentTime = 540 * time;
      },
      release(commit: boolean) {
        settling = true;
        // Playing an already finished animation would rewind it. Keep all
        // shorter tracks on the same clock while the gesture settles.
        const running = animations.filter(a => commit
          ? Number(a.currentTime) < Number(a.effect?.getComputedTiming().endTime)
          : Number(a.currentTime) > 0);
        for (const a of running) {
          a.playbackRate = commit ? 1.3 : -2.2;
          a.play();
        }
        Promise.all(running.map(a => a.finished)).then(() => {
          if (stop !== cleanup) return;
          if (!commit) return cleanup();
          swipeComplete = true;
          back();
        }, cleanup);
      },
    };
  }

  function cancel() {
    origin = undefined;
    moving = false;
    if (drag && !settling) drag.release(false);
  }
  function start(e: TouchEvent) {
    if (e.touches.length !== 1) return cancel();
    if (settling || !(e.target instanceof Element) || e.target.closest('.overlay, button, a, input, textarea, select, .hscroll')) return;
    const touch = e.touches[0];
    if (touch.clientX > Math.min(96, innerWidth * .25)) return;
    // WebKit decides whether to take over the system edge gesture at touchstart.
    if (touch.clientX < 20 && e.cancelable && CSS.supports('-webkit-touch-callout', 'none')) e.preventDefault();
    origin = touch;
    lastX = touch.clientX;
    lastTime = e.timeStamp;
    progress = speed = 0;
  }
  function move(e: TouchEvent) {
    if (!origin || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - origin.clientX;
    const dy = Math.abs(touch.clientY - origin.clientY);
    if (!moving) {
      if (Math.max(Math.abs(dx), dy) < 8) return;
      if (dx < dy * 1.4 || !e.cancelable) return cancel();
      moving = true;
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches && typeof Element.prototype.animate === 'function') {
        drag = begin(screen!);
      }
    }
    if (e.cancelable) e.preventDefault();
    speed = (touch.clientX - lastX) / Math.max(1, e.timeStamp - lastTime);
    lastX = touch.clientX;
    lastTime = e.timeStamp;
    progress = Math.max(0, Math.min(.999, dx / Math.min(innerWidth, 520)));
    drag?.seek(progress);
  }
  function end(e: TouchEvent) {
    origin = undefined;
    if (!moving) return;
    moving = false;
    const flick = progress > .12 && speed > .55 && e.timeStamp - lastTime < 100;
    const reversing = speed < -.45 && e.timeStamp - lastTime < 100;
    const commit = !reversing && (progress >= .36 || flick);
    if (drag) drag.release(commit);
    else if (commit) back();
  }
  screen.addEventListener('touchstart', start, { passive: false });
  screen.addEventListener('touchmove', move, { passive: false });
  screen.addEventListener('touchend', end);
  screen.addEventListener('touchcancel', cancel);
  window.addEventListener('resize', cancel);
  return () => {
    screen.removeEventListener('touchstart', start);
    screen.removeEventListener('touchmove', move);
    screen.removeEventListener('touchend', end);
    screen.removeEventListener('touchcancel', cancel);
    window.removeEventListener('resize', cancel);
    if (drag) stop();
  };
}
