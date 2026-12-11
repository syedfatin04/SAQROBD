import { memo } from 'react';

interface Props {
  value: number | undefined;
  min: number;
  max: number;
  label: string;
  unit: string;
  text?: string;
  redFrom?: number;
  warnFrom?: number;
  ticks?: number;
  /** label scale divider, e.g. 1000 for rpm */
  scaleDiv?: number;
  sub?: React.ReactNode;
}

const START = 135, SWEEP = 270;
const polar = (deg: number, r: number) => {
  const a = (deg * Math.PI) / 180;
  return [Math.cos(a) * r, Math.sin(a) * r];
};
const arc = (r: number, a0: number, a1: number) => {
  const [x0, y0] = polar(a0, r), [x1, y1] = polar(a1, r);
  return `M ${x0} ${y0} A ${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`;
};

function niceScale(min: number, max: number) {
  const range = max - min || 1;
  const mag = Math.pow(10, Math.floor(Math.log10(range / 6)));
  for (const m of [1, 2, 2.5, 5, 10, 20]) {
    const step = m * mag;
    const lo = Math.floor(min / step + 1e-9) * step;
    const hi = Math.ceil(max / step - 1e-9) * step;
    const n = Math.round((hi - lo) / step);
    if (n <= 10) return { lo, hi, n: Math.max(n, 1) };
  }
  return { lo: min, hi: max, n: 8 };
}

/** Radial sports gauge (SVG) */
export const Gauge = memo(function Gauge({ value, min: rawMin, max: rawMax, label, unit, text, redFrom, warnFrom, ticks: rawTicks, scaleDiv = 1, sub }: Props) {
  const ns = niceScale(rawMin, rawMax);
  const min = ns.lo, max = ns.hi, ticks = rawTicks ?? ns.n;
  const v = value === undefined || !Number.isFinite(value) ? min : Math.max(min, Math.min(max, value));
  const frac = (v - min) / (max - min || 1);
  const ang = START + frac * SWEEP;
  const toAng = (x: number) => START + ((x - min) / (max - min)) * SWEEP;
  const inRed = redFrom !== undefined && v >= redFrom;
  const majors = Array.from({ length: ticks + 1 }, (_, i) => min + ((max - min) * i) / ticks);
  return (
    <div className="gauge-wrap">
      <svg viewBox="-110 -110 220 200">
        <defs>
          <linearGradient id="gArc" x1="0" x2="1">
            <stop offset="0" stopColor="#7a0910" />
            <stop offset="1" stopColor="#ff2a36" />
          </linearGradient>
          <radialGradient id="gFace">
            <stop offset="0.6" stopColor="#0d0d10" />
            <stop offset="1" stopColor="#16161b" />
          </radialGradient>
        </defs>
        <circle r="104" fill="url(#gFace)" stroke="#24242b" strokeWidth="2" />
        <path d={arc(92, START, START + SWEEP)} stroke="#1f1f25" strokeWidth="10" fill="none" strokeLinecap="round" />
        {warnFrom !== undefined && <path d={arc(92, toAng(warnFrom), toAng(redFrom ?? max))} stroke="#5c3d05" strokeWidth="10" fill="none" />}
        {redFrom !== undefined && <path d={arc(92, toAng(redFrom), START + SWEEP)} stroke="#6b0a10" strokeWidth="10" fill="none" />}
        {frac > 0.002 && <path d={arc(92, START, ang)} stroke={inRed ? '#ff2a36' : 'url(#gArc)'} strokeWidth="10" fill="none" strokeLinecap="round" style={{ filter: inRed ? 'drop-shadow(0 0 6px #ff2a36)' : undefined }} />}
        {majors.map((m, i) => {
          const a = toAng(m);
          const [x0, y0] = polar(a, 80), [x1, y1] = polar(a, 70), [tx, ty] = polar(a, 57);
          const red = redFrom !== undefined && m >= redFrom;
          return (
            <g key={i}>
              <line x1={x0} y1={y0} x2={x1} y2={y1} stroke={red ? '#ff2a36' : '#8b8b96'} strokeWidth="2.4" />
              <text x={tx} y={ty + 4} fill={red ? '#ff4a54' : '#9a9aa5'} fontSize="12" fontWeight="700" textAnchor="middle">{+(m / scaleDiv).toFixed(Math.abs(max - min) / ticks / scaleDiv < 1 ? 1 : 0)}</text>
            </g>
          );
        })}
        {Array.from({ length: ticks * 4 }, (_, i) => {
          if (i % 4 === 0) return null;
          const a = START + (SWEEP * i) / (ticks * 4);
          const [x0, y0] = polar(a, 80), [x1, y1] = polar(a, 75);
          return <line key={`m${i}`} x1={x0} y1={y0} x2={x1} y2={y1} stroke="#45454f" strokeWidth="1.2" />;
        })}
        <g className="gauge-needle" style={{ transform: `rotate(${ang}deg)` }}>
          <path d="M -10 -3 L 84 -1 L 86 0 L 84 1 L -10 3 Z" fill="#ff2a36" style={{ filter: 'drop-shadow(0 0 4px rgba(255,42,54,.8))' }} />
        </g>
        <circle r="11" fill="#1a1a1f" stroke="#ff2a36" strokeWidth="2" />
        <text y="38" textAnchor="middle" fill="#fff" fontSize="30" fontWeight="900" style={{ fontVariantNumeric: 'tabular-nums' }}>{text ?? (value === undefined || !Number.isFinite(value) ? '—' : Math.round(value))}</text>
        <text y="56" textAnchor="middle" fill="#8b8b96" fontSize="11" fontWeight="600" letterSpacing="2">{unit.toUpperCase()}</text>
        <text y="80" textAnchor="middle" fill="#cfcfd6" fontSize="12" fontWeight="700" letterSpacing="2.5">{label.toUpperCase()}</text>
      </svg>
      {sub}
    </div>
  );
});
