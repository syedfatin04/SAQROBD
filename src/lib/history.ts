/** Ring buffers of recent samples for sparklines & charts (kept outside React). */
const MAX = 900;
const buffers = new Map<string, { t: number[]; v: number[] }>();
const listeners = new Set<() => void>();

export const history = {
  push(key: string, v: number, t = Date.now()) {
    let b = buffers.get(key);
    if (!b) { b = { t: [], v: [] }; buffers.set(key, b); }
    b.t.push(t); b.v.push(v);
    if (b.t.length > MAX) { b.t.splice(0, b.t.length - MAX); b.v.splice(0, b.v.length - MAX); }
  },
  get(key: string) { return buffers.get(key); },
  stats(key: string) {
    const b = buffers.get(key);
    if (!b || !b.v.length) return null;
    let min = Infinity, max = -Infinity, sum = 0;
    for (const x of b.v) { if (x < min) min = x; if (x > max) max = x; sum += x; }
    return { min, max, avg: sum / b.v.length };
  },
  clear() { buffers.clear(); },
  notify() { listeners.forEach((l) => l()); },
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
};

/* ---------------- CSV data logger ---------------- */
let rows: Record<string, number>[] = [];
let columns = new Set<string>();
export const logger = {
  active: false,
  start() { rows = []; columns = new Set(); logger.active = true; },
  add(values: Record<string, number>) {
    if (!logger.active) return;
    const row = { time: Date.now(), ...values };
    Object.keys(row).forEach((k) => columns.add(k));
    rows.push(row);
    if (rows.length > 200000) rows.shift();
  },
  stop(): string {
    logger.active = false;
    const cols = ['time', ...[...columns].filter((c) => c !== 'time').sort()];
    const lines = [cols.join(',')];
    for (const r of rows) lines.push(cols.map((c) => (c === 'time' ? new Date(r.time).toISOString() : r[c] ?? '')).join(','));
    return lines.join('\n');
  },
  count: () => rows.length,
};

export function download(name: string, content: string | Blob, type = 'text/plain') {
  const blob = typeof content === 'string' ? new Blob([content], { type }) : content;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
