/** Decorative only. The habit color comes from the containing screen. */
export function Waves() {
  return (
    <svg className="habit-waves" viewBox="0 0 400 200" preserveAspectRatio="none" aria-hidden="true">
      {Array.from({ length: 34 }, (_, i) => (
        <path
          key={i}
          d={`M 0 ${80 + i * 3} C 190 ${160 + i} 215 ${-58 + i * 7} 323 ${55 + i * 2} S 435 ${95 - i * 5} 490 0`}
          opacity={0.06 + 0.33 * Math.sin(i / 34 * Math.PI) ** 2}
        />
      ))}
    </svg>
  );
}
