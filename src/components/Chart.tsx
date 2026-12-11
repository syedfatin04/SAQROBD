import { useEffect, useRef } from 'react';
import { history } from '../lib/history';
import { getMeta } from '../lib/meta';

export const SERIES_COLORS = ['#ff2a36', '#3aa0ff', '#ffb020', '#2bd576', '#c77dff', '#f2f2f2'];

/** Multi-series live time chart; each series is normalised to its own range (shown in legend). */
export function LiveChart({ keys, windowS = 120, height = 260 }: { keys: string[]; windowS?: number; height?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0, dirty = true;
    const unsub = history.subscribe(() => { dirty = true; });
    const draw = () => {
      raf = requestAnimationFrame(draw);
      if (!dirty) return;
      dirty = false;
      const c = ref.current;
      if (!c) return;
      const ctx = c.getContext('2d')!;
      const dpr = devicePixelRatio;
      const w = (c.width = c.clientWidth * dpr), h = (c.height = c.clientHeight * dpr);
      ctx.clearRect(0, 0, w, h);
      // grid
      ctx.strokeStyle = '#1f1f25'; ctx.lineWidth = 1;
      for (let i = 1; i < 4; i++) { const y = (h * i) / 4; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
      for (let i = 1; i < 6; i++) { const x = (w * i) / 6; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
      const now = Date.now();
      const t0 = now - windowS * 1000;
      keys.forEach((k, si) => {
        const b = history.get(k);
        if (!b || b.t.length < 2) return;
        let start = b.t.findIndex((t) => t >= t0);
        if (start < 0) return;
        start = Math.max(0, start - 1);
        const vs = b.v.slice(start);
        const meta = getMeta(k);
        let min = Math.min(...vs), max = Math.max(...vs);
        if (meta && max - min < (meta.max - meta.min) * 0.05) { const mid = (max + min) / 2; const span = (meta.max - meta.min) * 0.05; min = mid - span; max = mid + span; }
        if (max - min < 1e-6) { max += 1; min -= 1; }
        ctx.beginPath();
        for (let i = start; i < b.t.length; i++) {
          const x = ((b.t[i] - t0) / (windowS * 1000)) * w;
          const y = h - ((b.v[i] - min) / (max - min)) * (h * 0.9) - h * 0.05;
          if (i === start) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = SERIES_COLORS[si % SERIES_COLORS.length];
        ctx.lineWidth = 2 * dpr;
        ctx.stroke();
        ctx.fillStyle = SERIES_COLORS[si % SERIES_COLORS.length];
        ctx.font = `${11 * dpr}px system-ui`;
        ctx.fillText(`${max.toFixed(meta?.precision ?? 1)}`, 6 * dpr, (14 + si * 13) * dpr);
      });
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); unsub(); };
  }, [keys, windowS]);
  return <canvas ref={ref} className="chart" style={{ height }} />;
}
