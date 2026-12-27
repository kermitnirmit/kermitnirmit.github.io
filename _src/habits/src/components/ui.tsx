import { useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';

const paths = {
  check: 'M5 12.5l4.5 4.5L19 7.5',
  x: 'M7 7l10 10M17 7L7 17',
  skip: 'M6 7l5 5-5 5M13 7l5 5-5 5',
  plus: 'M12 5v14M5 12h14',
  back: 'M15 5l-7 7 7 7',
  edit: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  more: 'M5.5 12h.01M12 12h.01M18.5 12h.01',
  right: 'M9 6l6 6-6 6',
  play: 'M8 5.5v13l10.5-6.5z',
  close: 'M6 6l12 12M18 6L6 18',
  minus: 'M5 12h14',
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 22, style, className }: { name: IconName; size?: number; style?: CSSProperties; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === 'more' ? 3.2 : 2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
      className={className}
      aria-hidden
    >
      <path d={paths[name]} />
    </svg>
  );
}

export function IconButton({ name, label, onClick, className }: { name: IconName; label: string; onClick: () => void; className?: string }) {
  return (
    <button className={`icon-btn ${className ?? ''}`} onClick={onClick} aria-label={label} title={label}>
      <Icon name={name} />
    </button>
  );
}

export function ScoreRing({ score, color, size = 26, stroke = 4 }: { score: number; color: string; size?: number; stroke?: number }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const mid = size / 2;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="ring" aria-label={`${Math.round(score * 100)}%`}>
      <circle cx={mid} cy={mid} r={r} fill="none" stroke="var(--ring-bg)" strokeWidth={stroke} />
      <circle
        cx={mid}
        cy={mid}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={stroke}
        strokeDasharray={`${c * score} ${c}`}
        transform={`rotate(-90 ${mid} ${mid})`}
      />
    </svg>
  );
}

export function Modal({ onClose, children, title, customHeader }: { onClose: () => void; children: ReactNode; title?: string; customHeader?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        {title && !customHeader && <h3 className="sheet-title">{title}</h3>}
        {children}
      </div>
    </div>
  );
}

export function Seg<T extends string | number>({ value, options, onChange, className }: { value: T; options: [T, string][]; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={className ? `seg ${className}` : 'seg'}>
      {options.map(([v, label]) => (
        <button key={String(v)} className={v === value ? 'on' : ''} onClick={() => onChange(v)} type="button">
          {label}
        </button>
      ))}
    </div>
  );
}

/**
 * Horizontal scroller that starts at the right end (most recent data) and re-snaps when `resetKey`
 * changes. When the content grows on the left (an older day got logged), it keeps what you were
 * looking at in place instead of jumping.
 */
export function ScrollEnd({ children, resetKey, className }: { children: ReactNode; resetKey: unknown; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef<{ key: unknown; width: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const prev = last.current;
    if (!prev || prev.key !== resetKey) el.scrollLeft = el.scrollWidth;
    else if (el.scrollWidth !== prev.width) el.scrollLeft += el.scrollWidth - prev.width;
    last.current = { key: resetKey, width: el.scrollWidth };
  });
  return (
    <div className={`hscroll ${className ?? ''}`} ref={ref}>
      {children}
    </div>
  );
}
