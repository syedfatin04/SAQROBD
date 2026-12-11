import type { VehicleModelId } from '../vehicles';

interface SideDef {
  body: string;
  windows: string[];
  wheels: [number, number];
  extra?: React.ReactNode;
  roof?: string;
  /** roof platform rack: x0..x1 at height y, pods at the front end */
  rack: [number, number, number];
  /** owner's livery overlay */
  livery?: React.ReactNode;
}

const arches = (front: number, rear: number, y = 140, r = 46) =>
  `L ${front + r} ${y} A ${r} ${r} 0 0 0 ${front - r} ${y} L ${rear + r} ${y} A ${r} ${r} 0 0 0 ${rear - r} ${y}`;

const SIDES: Record<VehicleModelId, SideDef> = {
  fj: {
    body: `M 34 142 L 30 64 Q 31 44 46 40 L 300 37 L 318 80 L 428 88 Q 448 90 451 100 L 453 142 ${arches(372, 106)} Z`,
    roof: 'M 44 41 L 300 37 L 303 45 L 44 49 Z',
    windows: ['M 50 51 L 128 50 L 128 78 L 54 80 Z', 'M 136 50 L 206 49 L 206 78 L 136 78 Z', 'M 214 49 L 294 48 L 312 79 L 214 79 Z'],
    wheels: [106, 372],
    rack: [44, 300, 37],
    livery: (
      <>
        <text x="236" y="122" fontSize="34" fontWeight="900" fontStyle="italic" fill="#0b0b0c" textAnchor="middle">13</text>
        <path d="M 36 60 L 70 54 L 62 74 L 92 70 L 76 96 L 100 104 L 70 120 L 40 118 Z" fill="#0b0b0c" opacity=".85" />
        <rect x="318" y="50" width="8" height="34" rx="3" fill="#111" />
      </>
    ),
    extra: (
      <>
        <circle cx="22" cy="96" r="25" fill="#111" stroke="#2a2a30" strokeWidth="4" />
        <circle cx="440" cy="100" r="8" fill="#ffe9b0" opacity=".9" />
        <rect x="30" y="86" width="6" height="18" fill="#ff2a36" />
      </>
    ),
  },
  '4runner': {
    body: `M 30 142 L 28 72 Q 30 50 46 45 L 284 41 L 334 82 L 430 90 Q 450 93 453 104 L 455 142 ${arches(370, 110)} Z`,
    windows: ['M 50 54 L 120 51 L 142 82 L 56 82 Z', 'M 150 51 L 214 50 L 214 82 L 150 82 Z', 'M 222 50 L 280 48 L 322 82 L 222 82 Z'],
    wheels: [110, 370],
    rack: [46, 284, 41],
    livery: (
      <>
        <path d="M 40 86 L 56 86 L 170 140 L 154 140 Z M 62 86 L 70 86 L 184 140 L 176 140 Z" fill="#0b0b0c" />
        <text x="178" y="118" fontSize="22" fontWeight="900" fontStyle="italic" fill="#0b0b0c" transform="rotate(-14 178 118)">SAQR</text>
      </>
    ),
    extra: (
      <>
        <path d="M 436 96 L 452 98 L 452 106 L 432 104 Z" fill="#ffe9b0" opacity=".9" />
        <rect x="28" y="80" width="7" height="22" fill="#ff2a36" />
        <path d="M 330 84 L 380 86 L 386 80 L 340 78 Z" fill="#000" opacity=".35" />
      </>
    ),
  },
  tacoma: {
    body: `M 18 142 L 16 88 L 166 88 L 170 50 Q 172 45 180 45 L 290 43 L 344 84 L 440 91 Q 460 94 463 104 L 464 142 ${arches(380, 96)} Z`,
    windows: ['M 180 54 L 240 52 L 240 84 L 180 84 Z', 'M 248 52 L 286 51 L 332 84 L 248 84 Z', 'M 172 54 L 176 54 L 176 84 L 172 84 Z'],
    wheels: [96, 380],
    rack: [174, 290, 43],
    livery: (
      <>
        <path d="M 30 90 L 42 90 L 60 136 L 48 136 Z M 48 90 L 54 90 L 72 136 L 66 136 Z" fill="#8f5bff" />
        <text x="74" y="108" fontSize="20" fontWeight="900" fontStyle="italic" fill="#8f5bff">SAQR</text>
      </>
    ),
    extra: (
      <>
        <line x1="166" y1="90" x2="166" y2="140" stroke="#000" strokeOpacity=".5" strokeWidth="2" />
        <path d="M 444 97 L 461 100 L 461 108 L 440 105 Z" fill="#ffe9b0" opacity=".9" />
        <rect x="16" y="92" width="7" height="20" fill="#ff2a36" />
      </>
    ),
  },
};

export function SideSilhouette({ model, color = '#c0131d', roof, wheelSpin = 0 }: { model: VehicleModelId; color?: string; roof?: string; wheelSpin?: number }) {
  const d = SIDES[model];
  return (
    <svg viewBox="0 0 480 200">
      <defs>
        <linearGradient id={`paint-${model}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".28" />
          <stop offset=".35" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".45" />
        </linearGradient>
      </defs>
      <ellipse cx="240" cy="188" rx="220" ry="8" fill="#000" opacity=".6" />
      <path d={d.body} fill={color} />
      <path d={d.body} fill={`url(#paint-${model})`} />
      {d.roof && <path d={d.roof} fill={roof ?? '#eee'} />}
      {d.windows.map((w, i) => <path key={i} d={w} fill="#0b0d12" stroke="#000" strokeWidth="1" opacity=".92" />)}
      {d.extra}
      {d.livery}
      {/* platform rack + amber pods */}
      <rect x={d.rack[0]} y={d.rack[2] - 6} width={d.rack[1] - d.rack[0]} height="5" rx="1.5" fill="#2c2c32" />
      {Array.from({ length: Math.floor((d.rack[1] - d.rack[0]) / 34) }, (_, i) => d.rack[0] + 14 + i * 34).map((x) => <rect key={x} x={x} y={d.rack[2] - 6} width="3" height="6" fill="#2c2c32" />)}
      <rect x={d.rack[1] - 4} y={d.rack[2] - 17} width="12" height="12" rx="2" fill="#ff8c00" stroke="#151517" strokeWidth="2.5" />
      <rect x={d.rack[1] + 8} y={d.rack[2] - 9} width="6" height="4" fill="#2c2c32" />
      <path d="M 40 142 L 450 142 L 450 150 L 40 150 Z" fill="#111" opacity=".75" />
      {d.wheels.map((x) => (
        <g key={x} transform={`translate(${x} 150)`}>
          <circle r="38" fill="#0c0c0e" stroke="#1d1d22" strokeWidth="2" />
          <circle r="34" fill="none" stroke="#2a2a30" strokeWidth="5" strokeDasharray="4 4" />
          <g transform={`rotate(${wheelSpin})`}>
            <circle r="21" fill="#3a3a42" />
            {[0, 60, 120, 180, 240, 300].map((a) => <rect key={a} x="-3" y="-20" width="6" height="16" fill="#1a1a1f" transform={`rotate(${a})`} />)}
            <circle r="6" fill="#ff2a36" />
          </g>
        </g>
      ))}
    </svg>
  );
}

export function RearSilhouette({ model, color = '#c0131d', roof }: { model: VehicleModelId; color?: string; roof?: string }) {
  const tall = model === 'tacoma' ? 0 : 6;
  return (
    <svg viewBox="0 0 240 220">
      <ellipse cx="120" cy="206" rx="110" ry="7" fill="#000" opacity=".6" />
      {/* tyres */}
      <rect x="22" y="150" width="36" height="54" rx="10" fill="#0c0c0e" stroke="#222" />
      <rect x="182" y="150" width="36" height="54" rx="10" fill="#0c0c0e" stroke="#222" />
      {/* body */}
      <path d={`M 28 160 L 26 ${100 - tall} Q 30 ${86 - tall} 44 ${84 - tall} L 56 ${36 - tall} Q 60 ${26 - tall} 72 ${26 - tall} L 168 ${26 - tall} Q 180 ${26 - tall} 184 ${36 - tall} L 196 ${84 - tall} Q 210 ${86 - tall} 214 ${100 - tall} L 212 160 Z`} fill={color} />
      {model === 'fj' && <path d={`M 66 ${22 - tall} L 174 ${22 - tall} L 178 ${32 - tall} L 62 ${32 - tall} Z`} fill={roof ?? '#eee'} />}
      <path d={`M 64 ${40 - tall} L 176 ${40 - tall} L 186 ${82 - tall} L 54 ${82 - tall} Z`} fill="#0b0d12" />
      <rect x="30" y="100" width="20" height="26" rx="3" fill="#ff2a36" />
      <rect x="190" y="100" width="20" height="26" rx="3" fill="#ff2a36" />
      {model === 'fj' && <><circle cx="120" cy="120" r="30" fill="#111" stroke="#2a2a30" strokeWidth="5" /><circle cx="120" cy="120" r="12" fill="#3a3a42" /></>}
      {model === 'tacoma' && <rect x="60" y="96" width="120" height="44" rx="4" fill="#000" opacity=".2" />}
      <rect x="30" y="150" width="180" height="16" rx="4" fill="#111" />
      <rect x="70" y="170" width="100" height="10" rx="3" fill="#1a1a1f" />
    </svg>
  );
}
