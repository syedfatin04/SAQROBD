import { memo, useMemo, useState } from 'react';
import { useLive, useSettings, useValue, DEFAULT_LAYOUT } from '../store';
import { Gauge } from '../components/Gauge';
import { I } from '../components/Icons';
import { allDerivedKeys, display, getMeta } from '../lib/meta';
import { PIDS } from '../obd/pids';

export function availableKeys(supported: number[], customIds: string[]): string[] {
  const keys: string[] = [...allDerivedKeys()];
  for (const pid of supported) PIDS.get(pid)?.outputs.forEach((o) => keys.push(o.key));
  customIds.forEach((id) => keys.push(`c.${id}`));
  return keys;
}

export default function Gauges() {
  const s = useSettings();
  const id = s.activeVehicle!;
  const vs = s.vehicles[id];
  const supported = useLive((x) => x.supported);
  const [edit, setEdit] = useState(false);
  const [q, setQ] = useState('');
  const layout = vs.gaugeLayout;
  const keys = useMemo(() => {
    const base = availableKeys(supported.length ? supported : [...PIDS.keys()], vs.customPids.filter((c) => c.enabled).map((c) => c.id));
    return [...new Set(base)].filter((k) => getMeta(k));
  }, [supported, vs.customPids]);

  const toggle = (k: string) => {
    const next = layout.includes(k) ? layout.filter((x) => x !== k) : [...layout, k];
    s.updateVehicle(id, { gaugeLayout: next });
  };
  const move = (k: string, d: number) => {
    const i = layout.indexOf(k), j = i + d;
    if (j < 0 || j >= layout.length) return;
    const n = [...layout];
    [n[i], n[j]] = [n[j], n[i]];
    s.updateVehicle(id, { gaugeLayout: n });
  };

  return (
    <div className="page">
      <div className="section-title">
        <div className="grow"><h1 className="title">Gauges</h1><p className="subtitle">{layout.length} gauges · tap Edit to choose any sensor</p></div>
        {edit && <button className="btn ghost" onClick={() => s.updateVehicle(id, { gaugeLayout: DEFAULT_LAYOUT })}>Reset</button>}
        <button className={`btn ${edit ? 'primary' : ''}`} onClick={() => setEdit(!edit)}>{edit ? <><I.check />Done</> : <><I.edit />Edit</>}</button>
      </div>
      {edit && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="row" style={{ marginBottom: 10 }}>
            <I.search width={20} /><input className="input" placeholder="Search sensors…" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1 }} />
          </div>
          <div className="row" style={{ maxHeight: 220, overflowY: 'auto' }}>
            {keys.filter((k) => getMeta(k)!.name.toLowerCase().includes(q.toLowerCase())).map((k) => (
              <button key={k} className={`chip ${layout.includes(k) ? 'on' : ''}`} onClick={() => toggle(k)}>{getMeta(k)!.name}</button>
            ))}
          </div>
        </div>
      )}
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(210px, 100%), 1fr))' }}>
        {layout.map((k, i) => (
          <div key={k} className="card" style={{ padding: 10 }}>
            <GaugeCard k={k} />
            {edit && (
              <div className="row" style={{ justifyContent: 'center', marginTop: 6 }}>
                <button className="btn small" onClick={() => move(k, -1)} disabled={i === 0}>◀</button>
                <button className="btn small danger" onClick={() => toggle(k)}><I.trash /></button>
                <button className="btn small" onClick={() => move(k, 1)} disabled={i === layout.length - 1}>▶</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

const GaugeCard = memo(function GaugeCard({ k }: { k: string }) {
  const v = useValue(k);
  const units = useSettings((s) => s.units);
  const vs = useSettings((s) => s.vehicles[s.activeVehicle!]);
  const meta = getMeta(k);
  if (!meta) return <div className="muted">Unknown sensor {k}</div>;
  const d = display(meta, v, units);
  let red: number | undefined;
  if (k === 'p0C') red = vs.redline;
  if (k === 'p05') red = units.temp === 'f' ? vs.alerts.coolantMax * 1.8 + 32 : vs.alerts.coolantMax;
  const big = Math.max(Math.abs(d.max), Math.abs(d.min));
  return <Gauge value={d.value} min={d.min} max={d.max} label={meta.short} unit={d.unit} text={d.text} redFrom={red} scaleDiv={big >= 2000 ? 1000 : 1} />;
});
