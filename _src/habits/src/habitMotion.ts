import { flushSync } from 'react-dom';

let listY = 0;
let stop = () => {};
const rect = (el: Element) => el.getBoundingClientRect();

/** Keep a noninteractive copy of the outgoing screen only for the transition.
 * React remains responsible for the real controls, history and persisted data. */
export function navigateHabit(from: string, to: string, render: () => void) {
  stop();
  const opening = to.startsWith('#/habit/');
  const target = opening ? to : from;
  const old = document.querySelector<HTMLElement>('.app > .screen');
  if (!old || !target.startsWith('#/habit/') || !['', '#/'].includes(opening ? from : to)) {
    render();
    return;
  }
  if (opening) listY = window.scrollY;
  const destination = opening ? 0 : listY;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !Element.prototype.animate) {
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
  const link = Array.from(list.querySelectorAll<HTMLAnchorElement>('.habit-main')).find(a => a.hash === target);
  const title = detail.querySelector<HTMLElement>('.hero-name');
  const name = link?.querySelector('.habit-name');
  if (!link?.parentElement || !title || !name) return cleanup();
  const r = rect(link.parentElement), d = rect(detail);
  if (r.bottom < 0 || r.top > innerHeight || d.top < -5) return cleanup();

  function play(el: Element, keys: Keyframe[], duration = 540, delay = 0) {
    const animation = el.animate(keys, {
      duration, delay: opening ? delay : Math.max(0, 540 - duration - delay),
      direction: opening ? 'normal' : 'reverse', fill: 'both', easing: 'cubic-bezier(.24,.85,.22,1)',
    });
    if (!opening) animation.playbackRate = 1.3;
    animations.push(animation);
  }
  const inset = [r.top - d.top, d.right - r.right, d.bottom - r.bottom, r.left - d.left].map(n => n + 'px').join(' ');
  play(detail, [{ clipPath: `inset(${inset} round 16px)` }, { clipPath: 'inset(0px round 0px)' }]);
  play(list, [{ opacity: 1 }, { opacity: .2 }]);
  const a = rect(name), b = rect(title);
  play(title, [
    { transform: `translate(${a.x-b.x}px,${a.y-b.y}px) scale(.72)`, color: 'var(--text)' },
    { transform: 'none', color: 'var(--habit)' },
  ], 370);
  detail.querySelectorAll('.detail-head,.hero-name span,.hero-q,.hero-score,.hero-sum,.notes,.card').forEach((el, i) => {
    play(el, [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], 235, 200 + Math.min(i, 7) * 14);
  });

  // Both strips end today. Match only visible dates when the calendar has scrolled.
  const dots = link.querySelectorAll('.sq');
  const cells = Array.from(detail.querySelectorAll('.cal-cell')).slice(-dots.length);
  dots.forEach((dot, i) => {
    const cell = cells[i];
    if (!cell) return;
    const start = rect(dot), end = rect(cell);
    if (end.x < d.left || end.right > d.right || end.y > innerHeight) return;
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
  Promise.all(animations.map(a => a.finished)).then(cleanup, cleanup);
}
