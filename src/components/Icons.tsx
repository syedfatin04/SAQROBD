import type { SVGProps } from 'react';

const base = (d: React.ReactNode) => (p: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" {...p}>{d}</svg>
);

export const I = {
  garage: base(<><path d="M3 21V9l9-5 9 5v12" /><path d="M7 21v-7h10v7" /><path d="M7 17h10" /></>),
  dash: base(<><path d="M4 16a8 8 0 1 1 16 0" /><path d="M12 16l4-5" /><circle cx="12" cy="16" r="1.4" fill="currentColor" /><path d="M4 20h16" /></>),
  gauges: base(<><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="3" width="7" height="7" rx="2" /><rect x="3" y="14" width="7" height="7" rx="2" /><rect x="14" y="14" width="7" height="7" rx="2" /></>),
  live: base(<><path d="M3 12h4l3-8 4 16 3-8h4" /></>),
  diag: base(<><path d="M12 3l9 16H3z" /><path d="M12 10v4" /><circle cx="12" cy="17" r=".6" fill="currentColor" /></>),
  trips: base(<><path d="M5 19c3-6 11-2 14-12" /><circle cx="5" cy="19" r="2" /><circle cx="19" cy="7" r="2" /></>),
  fuel: base(<><path d="M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16" /><path d="M3 21h13" /><path d="M7 8h5" /><path d="M15 10h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V8l-3-3" /></>),
  tilt: base(<><path d="M3 18l18-6" /><path d="M7 12l4-4 4 3" /><circle cx="12" cy="12" r="9" /></>),
  perf: base(<><circle cx="12" cy="13" r="8" /><path d="M12 13l3-3" /><path d="M10 2h4" /><path d="M12 2v3" /></>),
  term: base(<><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 9l3 3-3 3" /><path d="M13 15h4" /></>),
  settings: base(<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>),
  bt: base(<><path d="M7 7l10 10-5 4V3l5 4L7 17" /></>),
  usb: base(<><circle cx="12" cy="20" r="2" /><path d="M12 18V4" /><path d="M9 7l3-3 3 3" /><path d="M12 14l-5-3V9" /><path d="M12 12l5-3V7" /></>),
  play: base(<><path d="M7 4l13 8-13 8z" /></>),
  plug: base(<><path d="M9 2v6" /><path d="M15 2v6" /><path d="M6 8h12v4a6 6 0 0 1-12 0z" /><path d="M12 18v4" /></>),
  bell: base(<><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z" /><path d="M10 20a2 2 0 0 0 4 0" /></>),
  x: base(<><path d="M6 6l12 12M18 6L6 18" /></>),
  check: base(<><path d="M5 12l5 5 9-10" /></>),
  warn: base(<><path d="M12 3l9 16H3z" /><path d="M12 10v4" /><circle cx="12" cy="17" r=".6" fill="currentColor" /></>),
  info: base(<><circle cx="12" cy="12" r="9" /><path d="M12 11v6" /><circle cx="12" cy="7.5" r=".6" fill="currentColor" /></>),
  engine: base(<><path d="M4 10h2V7h6v2h3l2 2h2v6h-2l-2 2H8l-2-2H4z" /><path d="M2 12v4" /></>),
  refresh: base(<><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></>),
  trash: base(<><path d="M4 7h16" /><path d="M9 7V4h6v3" /><path d="M6 7l1 13h10l1-13" /></>),
  plus: base(<><path d="M12 5v14M5 12h14" /></>),
  edit: base(<><path d="M4 20h4L20 8l-4-4L4 16z" /></>),
  rec: base(<><circle cx="12" cy="12" r="6" fill="currentColor" /></>),
  stop: base(<><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" /></>),
  download: base(<><path d="M12 4v12" /><path d="M7 11l5 5 5-5" /><path d="M4 20h16" /></>),
  upload: base(<><path d="M12 20V8" /><path d="M7 13l5-5 5 5" /><path d="M4 4h16" /></>),
  full: base(<><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></>),
  eye: base(<><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>),
  cube: base(<><path d="M12 2l9 5v10l-9 5-9-5V7z" /><path d="M12 22V12M3 7l9 5 9-5" /></>),
  wrench: base(<><path d="M14.7 6.3a4 4 0 0 0-5.4 5.2L3 17.8V21h3.2l6.3-6.3a4 4 0 0 0 5.2-5.4l-2.6 2.6-2.4-.6-.6-2.4z" /></>),
  search: base(<><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></>),
  speaker: base(<><path d="M4 9v6h4l5 4V5L8 9z" /><path d="M17 8a5 5 0 0 1 0 8" /></>),
  sun: base(<><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5" /></>),
  compass: base(<><circle cx="12" cy="12" r="9" /><path d="M15.5 8.5l-2 5-5 2 2-5z" /></>),
  car: base(<><path d="M3 16v-4l2-5h14l2 5v4" /><path d="M3 16h18v2H3z" /><circle cx="7" cy="16" r="2" /><circle cx="17" cy="16" r="2" /></>),
};

export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48">
      <defs>
        <linearGradient id="lg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ff2a36" /><stop offset="1" stopColor="#a00b14" /></linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="12" fill="#0d0d10" stroke="#2a2a31" />
      <path d="M10 32a14 14 0 1 1 28 0" fill="none" stroke="#e8e8ec" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M33.9 22.5A14 14 0 0 1 38 32" fill="none" stroke="url(#lg)" strokeWidth="3.6" strokeLinecap="round" />
      <path d="M24 32l9-8" stroke="#ff2a36" strokeWidth="3" strokeLinecap="round" />
      <circle cx="24" cy="32" r="3.2" fill="#ff2a36" />
    </svg>
  );
}
