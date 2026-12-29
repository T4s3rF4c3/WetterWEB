import type { ReactNode } from 'react';

const UI: Record<string, ReactNode> = {
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  locate: (
    <>
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
    </>
  ),
  star: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  moon: <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z" />,
  play: <path d="M7 4.5v15l12-7.5z" fill="currentColor" />,
  pause: <path d="M7 5v14M17 5v14" strokeWidth="3" />,
  alert: (
    <>
      <path d="M12 3 2 20h20z" />
      <path d="M12 10v4M12 17v.5" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  radar: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="4.5" />
      <path d="M12 12l6.4-6.4" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3.5" />
      <path d="M3.5 10h17M8 2.8v4M16 2.8v4" />
    </>
  ),
  chart: <path d="M3 17l5-6 4 3.5L21 6M3 21h18" />,
  next: <path d="m9 5 7 7-7 7" />,
  arrow: <path d="M12 20V5M6 11l6-6 6 6" />,
};

export function Icon({ name, size = 18, filled = false }: { name: string; size?: number; filled?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {UI[name]}
    </svg>
  );
}

/* ---- Wettersymbole: wenige Bausteine, frei kombiniert ---- */

const Cloud = ({ y = 0 }: { y?: number }) => (
  <path
    transform={`translate(0 ${y})`}
    d="M15 33h19a7.5 7.5 0 0 0 1.2-14.9A10.5 10.5 0 0 0 14.9 20 6.6 6.6 0 0 0 15 33z"
    fill="var(--wx-cloud)"
  />
);

function Sun({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  const rays = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4;
    return (
      <line
        key={i}
        x1={cx + Math.cos(a) * (r + 3)}
        y1={cy + Math.sin(a) * (r + 3)}
        x2={cx + Math.cos(a) * (r + 6)}
        y2={cy + Math.sin(a) * (r + 6)}
      />
    );
  });
  return (
    <g stroke="var(--wx-sun)" strokeWidth="2.4" strokeLinecap="round">
      <circle cx={cx} cy={cy} r={r} fill="var(--wx-sun)" stroke="none" />
      {rays}
    </g>
  );
}

const Moon = ({ x = 0, y = 0, s = 1 }: { x?: number; y?: number; s?: number }) => (
  <path
    transform={`translate(${x} ${y}) scale(${s})`}
    d="M27 9a14 14 0 1 0 12 22A12 12 0 0 1 27 9z"
    fill="var(--wx-moon)"
  />
);

const Drops = ({ xs, y = 34 }: { xs: number[]; y?: number }) => (
  <g stroke="var(--wx-rain)" strokeWidth="2.6" strokeLinecap="round">
    {xs.map((x) => (
      <line key={x} x1={x} y1={y} x2={x - 2.5} y2={y + 7} />
    ))}
  </g>
);

const Flakes = ({ xs, y = 37, r = 2 }: { xs: number[]; y?: number; r?: number }) => (
  <g fill="var(--wx-snow)">
    {xs.map((x, i) => (
      <circle key={x} cx={x} cy={y + (i % 2) * 4} r={r} />
    ))}
  </g>
);

const WX: Record<string, ReactNode> = {
  'clear-day': <Sun cx={24} cy={24} r={9} />,
  'clear-night': <Moon />,
  'partly-cloudy-day': (
    <>
      <Sun cx={17} cy={16} r={6.5} />
      <Cloud y={4} />
    </>
  ),
  'partly-cloudy-night': (
    <>
      <Moon x={2} y={-2} s={0.62} />
      <Cloud y={4} />
    </>
  ),
  cloudy: <Cloud y={-2} />,
  fog: (
    <>
      <Cloud y={-7} />
      <g stroke="var(--wx-cloud)" strokeWidth="2.6" strokeLinecap="round">
        <line x1="12" y1="33" x2="36" y2="33" />
        <line x1="16" y1="40" x2="32" y2="40" />
      </g>
    </>
  ),
  wind: (
    <g stroke="var(--wx-cloud)" strokeWidth="2.8" strokeLinecap="round" fill="none">
      <path d="M8 18h20a5 5 0 1 0-5-5" />
      <path d="M8 26h28a5 5 0 1 1-5 5" />
      <path d="M8 34h12" />
    </g>
  ),
  rain: (
    <>
      <Cloud y={-7} />
      <Drops xs={[18, 26, 34]} y={31} />
    </>
  ),
  showers: (
    <>
      <Sun cx={17} cy={13} r={6} />
      <Cloud y={-2} />
      <Drops xs={[21, 31]} y={36} />
    </>
  ),
  sleet: (
    <>
      <Cloud y={-7} />
      <Drops xs={[19, 33]} y={31} />
      <Flakes xs={[25]} y={35} />
    </>
  ),
  snow: (
    <>
      <Cloud y={-7} />
      <Flakes xs={[17, 25, 33]} y={32} />
    </>
  ),
  hail: (
    <>
      <Cloud y={-7} />
      <Flakes xs={[18, 26, 34]} y={32} r={2.6} />
    </>
  ),
  thunderstorm: (
    <>
      <Cloud y={-7} />
      <path d="M26 27l-7 10h5l-2 8 8-11h-5l3-7z" fill="var(--wx-sun)" />
    </>
  ),
};

export function WeatherIcon({ kind, size = 48 }: { kind: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      {WX[kind] ?? WX.cloudy}
    </svg>
  );
}

export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="17" cy="17" r="9" fill="var(--wx-sun)" />
      <path d="M14 38h20a8 8 0 0 0 1-15.9A11 11 0 0 0 13.6 24 7 7 0 0 0 14 38z" fill="var(--wx-cloud)" />
    </svg>
  );
}
