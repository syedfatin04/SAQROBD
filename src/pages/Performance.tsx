import { useEffect, useRef, useState } from 'react';
import { useLive, useSettings, useValue } from '../store';
import { storage, uid, type PerfRun } from '../lib/storage';
import { I } from '../components/Icons';
import { convert } from '../lib/units';

interface Test { id: string; name: string; from: number; to: number; dist?: number }
const TESTS_METRIC: Test[] = [
  { id: '0-100', name: '0–100 km/h', from: 0, to: 100 },
  { id: '0-60k', name: '0–60 km/h', from: 0, to: 60 },
  { id: '80-120', name: '80–120 km/h', from: 80, to: 120 },
  { id: '100-0', name: '100–0 km/h braking', from: 100, to: 0 },
  { id: '400m', name: '400 m', from: 0, to: 999, dist: 400 },
];
const MPH = 1.609344;
const TESTS_IMP: Test[] = [
  { id: '0-60', name: '0–60 mph', from: 0, to: 60 * MPH },
  { id: '0-30', name: '0–30 mph', from: 0, to: 30 * MPH },
  { id: '50-70', name: '50–70 mph', from: 50 * MPH, to: 70 * MPH },
  { id: '60-0', name: '60–0 mph braking', from: 60 * MPH, to: 0 },
  { id: '1/4', name: '¼ mile', from: 0, to: 999, dist: 402.3 },
];

type Phase = 'idle' | 'armed' | 'running' | 'done';

export default function Performance() {
  const units = useSettings((s) => s.units);
  const vehicle = useSettings((s) => s.activeVehicle!);
  const tests = units.speed === 'mph' ? TESTS_IMP : TESTS_METRIC;
  const [test, setTest] = useState<Test>(tests[0]);
  const [phase, setPhase] = useState<Phase>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [runs, setRuns] = useState<PerfRun[]>([]);
  const st = useRef({ t0: 0, dist: 0, lastT: 0, lastV: 0 });
  const speed = useValue('p0D');
  const hz = useLive((s) => s.pollHz);

  useEffect(() => { void storage.perf(vehicle).then(setRuns); }, [vehicle]);
  useEffect(() => { setTest(tests[0]); }, [units.speed]);

  useEffect(() => {
    return useLive.subscribe((s, prev) => {
      const v = s.values.p0D, pv = prev.values.p0D;
      if (v === undefined || v === pv && phase !== 'running') return;
      const now = Date.now();
      const r = st.current;
      if (phase === 'armed') {
        const decel = test.from > test.to;
        const started = decel ? (pv ?? 0) >= test.from && v < test.from : (test.from === 0 ? v > 0.5 : (pv ?? 0) < test.from && v >= test.from);
        if (started) {
          // interpolate crossing time
          r.t0 = now; r.dist = 0; r.lastT = now; r.lastV = v;
          setPhase('running');
        } else if (decel && v > test.from) { /* waiting */ }
      } else if (phase === 'running') {
        const dt = (now - r.lastT) / 1000;
        r.dist += (((v + r.lastV) / 2) / 3.6) * dt;
        r.lastT = now; r.lastV = v;
        const decel = test.from > test.to;
        const finished = test.dist ? r.dist >= test.dist : decel ? v <= Math.max(test.to, 0.5) : v >= test.to;
        const secs = (now - r.t0) / 1000;
        if (finished) {
          setElapsed(secs); setPhase('done');
          const run: PerfRun = { id: uid(), vehicle, date: Date.now(), kind: test.name, seconds: secs, distanceM: r.dist };
          void storage.savePerf(run).then(() => storage.perf(vehicle).then(setRuns));
        } else if (secs > 60) setPhase('idle');
      }
    });
  }, [phase, test, vehicle]);

  useEffect(() => {
    if (phase !== 'running') return;
    const t = setInterval(() => setElapsed((Date.now() - st.current.t0) / 1000), 50);
    return () => clearInterval(t);
  }, [phase]);

  const sp = speed === undefined ? null : convert(speed, 'km/h', 'speed', units);
  const best = runs.filter((r) => r.kind === test.name).sort((a, b) => a.seconds - b.seconds)[0];
  return (
    <div className="page">
      <div className="section-title">
        <div className="grow"><h1 className="title">Performance</h1><p className="subtitle">Timed with OBD speed at {hz.toFixed(1)} Hz · only on closed roads / private property</p></div>
      </div>
      <div className="row" style={{ marginBottom: 14 }}>
        {tests.map((t) => <button key={t.id} className={`chip ${test.id === t.id ? 'on' : ''}`} onClick={() => { setTest(t); setPhase('idle'); setElapsed(0); }}>{t.name}</button>)}
      </div>
      <div className="card" style={{ textAlign: 'center', padding: 30 }}>
        <div className="muted" style={{ letterSpacing: '0.2em', textTransform: 'uppercase' }}>{test.name}</div>
        <div className={`perf-time ${phase === 'running' ? 'running' : ''}`}>{elapsed.toFixed(2)}<span style={{ fontSize: '0.3em', color: 'var(--muted)' }}>s</span></div>
        <div style={{ fontSize: 28, fontWeight: 800, margin: '6px 0 18px' }} className="num">{sp ? Math.round(sp.value) : '—'} <span className="muted" style={{ fontSize: 16 }}>{units.speed === 'mph' ? 'mph' : 'km/h'}</span></div>
        {phase === 'idle' || phase === 'done' ? (
          <button className="btn primary" style={{ minWidth: 220, minHeight: 60, fontSize: 18 }} onClick={() => { setElapsed(0); setPhase('armed'); }}><I.play />Arm timer</button>
        ) : phase === 'armed' ? (
          <div className="col" style={{ alignItems: 'center' }}>
            <div className="badge amber" style={{ fontSize: 14, padding: '8px 14px' }}>{test.from > test.to ? `Reach ${Math.round(convert(test.from, 'km/h', 'speed', units).value)} then brake` : test.from === 0 ? 'Come to a stop, then launch' : `Accelerate through ${Math.round(convert(test.from, 'km/h', 'speed', units).value)}`}</div>
            <button className="btn ghost" onClick={() => setPhase('idle')}>Cancel</button>
          </div>
        ) : <button className="btn danger" onClick={() => setPhase('idle')}><I.stop />Abort</button>}
        {best && <div className="muted" style={{ marginTop: 16 }}>Personal best: <b style={{ color: '#fff' }}>{best.seconds.toFixed(2)} s</b> · {new Date(best.date).toLocaleDateString()}</div>}
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <h3>History</h3>
        {runs.length === 0 ? <div className="muted">No runs yet.</div> : (
          <table className="tbl">
            <thead><tr><th>Date</th><th>Test</th><th style={{ textAlign: 'right' }}>Time</th><th style={{ textAlign: 'right' }}>Distance</th></tr></thead>
            <tbody>{runs.slice(0, 50).map((r) => <tr key={r.id}><td>{new Date(r.date).toLocaleString()}</td><td>{r.kind}</td><td style={{ textAlign: 'right', fontWeight: 700 }}>{r.seconds.toFixed(2)} s</td><td style={{ textAlign: 'right' }} className="muted">{r.distanceM ? `${Math.round(r.distanceM)} m` : ''}</td></tr>)}</tbody>
          </table>
        )}
      </div>
    </div>
  );
}
