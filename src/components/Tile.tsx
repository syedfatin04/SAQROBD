import { memo, useEffect, useRef } from 'react';
import { useSettings, useValue } from '../store';
import { display, getMeta } from '../lib/meta';
import { history } from '../lib/history';

export function drawSpark(canvas: HTMLCanvasElement | null, key: string, color = '#e3141f', fill = true) {
  if (!canvas) return;
  const b = history.get(key);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = (canvas.width = canvas.clientWidth * devicePixelRatio);
  const h = (canvas.height = canvas.clientHeight * devicePixelRatio);
  ctx.clearRect(0, 0, w, h);
  if (!b || b.v.length < 2) return;
  const n = Math.min(b.v.length, 120);
  const vs = b.v.slice(-n);
  let min = Math.min(...vs), max = Math.max(...vs);
  if (max - min < 1e-6) { max += 1; min -= 1; }
  ctx.beginPath();
  vs.forEach((v, i) => {
    const x = (i / (n - 1)) * w;
    const y = h - ((v - min) / (max - min)) * (h * 0.85) - h * 0.05;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6 * devicePixelRatio;
  ctx.stroke();
  if (fill) {
    ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, color + '55'); g.addColorStop(1, color + '00');
    ctx.fillStyle = g; ctx.fill();
  }
}

/** Redraw a canvas sparkline at most ~4×/s */
export function useSpark(ref: React.RefObject<HTMLCanvasElement | null>, key: string, color?: string) {
  useEffect(() => {
    let last = 0;
    const unsub = history.subscribe(() => {
      const now = performance.now();
      if (now - last < 250) return;
      last = now;
      drawSpark(ref.current, key, color);
    });
    drawSpark(ref.current, key, color);
    return unsub;
  }, [ref, key, color]);
}

interface TileProps { k: string; warn?: number; crit?: number; lowWarn?: number; spark?: boolean; bar?: boolean; onClick?: () => void; big?: boolean }

export const Tile = memo(function Tile({ k, warn, crit, lowWarn, spark = true, bar = true, onClick, big }: TileProps) {
  const v = useValue(k);
  const units = useSettings((s) => s.units);
  const meta = getMeta(k);
  const ref = useRef<HTMLCanvasElement>(null);
  useSpark(ref, k);
  if (!meta) return <div className="tile"><div className="lbl">{k}</div><div className="val">—</div></div>;
  const d = display(meta, v, units);
  const state = v === undefined ? '' : crit !== undefined && v >= crit ? 'crit' : (warn !== undefined && v >= warn) || (lowWarn !== undefined && v <= lowWarn) ? 'warn' : '';
  const pct = Number.isFinite(d.value) ? Math.max(0, Math.min(100, ((d.value - d.min) / (d.max - d.min || 1)) * 100)) : 0;
  return (
    <div className={`tile ${state}`} onClick={onClick} style={{ cursor: onClick ? 'pointer' : undefined }}>
      {spark && <canvas ref={ref} className="spark" />}
      <div className="lbl">{meta.short}</div>
      <div className="val" style={big ? { fontSize: 40 } : undefined}>{d.text}<small>{d.unit}</small></div>
      {bar && <div className="bar"><i style={{ width: `${pct}%` }} /></div>}
    </div>
  );
});
