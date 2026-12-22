import type { ReactNode } from 'react';

/** Decorative star chart, independent of the sky of any saved world. */
export function SkyTitle({ id, children }: { id: string; children: ReactNode }) {
  return (
    <header className="qh-sky-title">
      <h1 id={id}>{children}</h1>
      <svg viewBox="0 0 250 110" aria-hidden="true" fill="none" stroke="#e6c47f">
        <g opacity=".49">
          <ellipse rx="117" ry="41" cx="127" cy="84" transform="rotate(-21 127 84)" />
          <circle cx="142" cy="73" r="58" />
          <circle cx="142" cy="73" r="48" />
          <path d="M13 108 146 9l83 94M20 74h216M142 1v100" />
        </g>
        <path d="m142 24 5 35 31 7-31 5-5 30-6-30-30-5 30-7z" fill="#ffda84" />
        <circle cx="142" cy="66" r="6" fill="#fff0b6" />
        {[
          [37, 60],
          [95, 41],
          [181, 27],
          [205, 58],
          [46, 86],
          [165, 81],
          [110, 10],
          [222, 20],
          [76, 32],
          [60, 56],
        ].map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 2 : 1} fill="#ffe7a3" />
        ))}
      </svg>
    </header>
  );
}
