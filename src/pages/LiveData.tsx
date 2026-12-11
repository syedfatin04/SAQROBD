import { memo, useMemo, useRef, useState } from 'react';
import { useLive, useSettings, useValue } from '../store';
import { CATEGORY_LABEL, PIDS } from '../obd/pids';
import { display, getMeta, type Meta } from '../lib/meta';
import { history, logger, download } from '../lib/history';
import { useSpark } from '../components/Tile';
import { LiveChart, SERIES_COLORS } from '../components/Chart';
import { I } from '../components/Icons';
import { availableKeys } from './Gauges';

export default function LiveData() {
  const supported = useLive((s) => s.supported);
  const recording = useLive((s) => s.recording);
  const vs = useSettings((s) => s.vehicles[s.activeVehicle!]);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string[]>(['p0C', 'p0D']);
  const [win, setWin] = useState(120);

  const groups = useMemo(() => {
    const keys = availableKeys(supported.length ? supported : [...PIDS.keys()], vs.customPids.filter((c) => c.enabled).map((c) => c.id));
    const metas = [...new Set(keys)].map(getMeta).filter((m): m is Meta => !!m && m.name.toLowerCase().includes(q.toLowerCase()));
    const g = new Map<string, Meta[]>();
    for (const m of metas) {
      const cat = m.category === 'derived' ? 'Calculated' : m.category === 'trip' ? 'Current trip' : CATEGORY_LABEL[m.category as keyof typeof CATEGORY_LABEL] ?? m.category;
      if (!g.has(cat)) g.set(cat, []);
      g.get(cat)!.push(m);
    }
    return [...g.entries()];
  }, [supported, q, vs.customPids]);

  const toggle = (k: string) => setSel((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p.slice(-(SERIES_COLORS.length - 1)), k]));
  const rec = () => {
    if (!recording) { logger.start(); useLive.getState().set({ recording: true }); }
    else {
      const csv = logger.stop();
      useLive.getState().set({ recording: false });
      download(`obd-log-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.csv`, csv, 'text/csv');
    }
  };

  return (
    <div className="page">
      <div className="section-title">
        <div className="grow"><h1 className="title">Live data</h1><p className="subtitle">{supported.length ? `${supported.length} PIDs supported by this ECU` : 'Connect to see which sensors your ECU supports'}</p></div>
        <button className={`btn ${recording ? 'primary' : ''}`} onClick={rec}>{recording ? <><I.stop />Stop & save CSV</> : <><I.rec style={{ color: 'var(--red2)' }} />Record log</>}</button>
      </div>
      <div className="card" style={{ marginBottom: 14 }}>
        <h3><span className="grow">Graph</span>
          {[60, 120, 300, 900].map((w) => <button key={w} className={`chip ${win === w ? 'on' : ''}`} onClick={() => setWin(w)}>{w < 120 ? `${w}s` : `${w / 60}m`}</button>)}
        </h3>
        <LiveChart keys={sel} windowS={win} height={220} />
        <div className="legend" style={{ marginTop: 10 }}>
          {sel.map((k, i) => <span key={k}><i style={{ background: SERIES_COLORS[i] }} />{getMeta(k)?.name ?? k}</span>)}
          {!sel.length && <span className="muted">Tap sensors below to graph them (up to 6)</span>}
        </div>
      </div>
      <div className="row" style={{ marginBottom: 10 }}>
        <I.search width={20} /><input className="input" placeholder="Search sensors…" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1 }} />
        <button className="btn ghost small" onClick={() => history.clear()}>Reset min/max</button>
      </div>
      {groups.map(([cat, metas]) => (
        <div key={cat} className="card" style={{ marginBottom: 12, padding: 0 }}>
          <h3 style={{ padding: '14px 16px 0' }}>{cat}</h3>
          {metas.map((m) => <Row key={m.key} m={m} sel={sel.indexOf(m.key)} onClick={() => toggle(m.key)} />)}
        </div>
      ))}
    </div>
  );
}

const Row = memo(function Row({ m, sel, onClick }: { m: Meta; sel: number; onClick: () => void }) {
  const v = useValue(m.key);
  const units = useSettings((s) => s.units);
  const ref = useRef<HTMLCanvasElement>(null);
  useSpark(ref, m.key, sel >= 0 ? SERIES_COLORS[sel] : '#e3141f');
  const d = display(m, v, units);
  const st = history.stats(m.key);
  const mn = st ? display(m, st.min, units).text : '—';
  const mx = st ? display(m, st.max, units).text : '—';
  return (
    <div className={`ld-row ${sel >= 0 ? 'sel' : ''}`} onClick={onClick}>
      <div className={`check ${sel >= 0 ? 'on' : ''}`} style={sel >= 0 ? { background: SERIES_COLORS[sel], borderColor: SERIES_COLORS[sel] } : undefined}>{sel >= 0 && <I.check width={14} />}</div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name}</div>
        <div className="dim small">{m.key.startsWith('p') ? `PID 01 ${m.key.slice(1, 3)}` : m.key.startsWith('c.') ? 'Toyota enhanced' : 'calculated'}</div>
      </div>
      <div className="mm">min {mn}<br />max {mx}</div>
      <canvas ref={ref} />
      <div className="v">{d.text}<small>{d.unit}</small></div>
    </div>
  );
});
