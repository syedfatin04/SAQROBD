import { useEffect, useMemo, useState } from 'react';
import { useSettings, useValue } from '../store';
import { recordFillup } from '../lib/fuelTank';
import { storage, type FillUp, type Lifetime, type Trip } from '../lib/storage';
import { dist, econ, fmt, fmtDuration, vol } from '../lib/units';
import { I } from '../components/Icons';

type Tab = 'trips' | 'fuel' | 'service';

export default function Trips() {
  const [tab, setTab] = useState<Tab>('trips');
  const vehicle = useSettings((s) => s.activeVehicle!);
  const units = useSettings((s) => s.units);
  const vs = useSettings((s) => s.vehicles[vehicle]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [fills, setFills] = useState<FillUp[]>([]);
  const [life, setLife] = useState<Lifetime | null>(null);
  const reload = async () => {
    setTrips(await storage.trips(vehicle));
    setFills(await storage.fillups(vehicle));
    setLife(await storage.lifetime(vehicle));
  };
  useEffect(() => { void reload(); }, [vehicle]);

  const avg = life && life.fuelL > 0.5 ? life.distanceKm / life.fuelL : NaN;
  const bestTank = useMemo(() => {
    const asc = [...fills].sort((a, b) => a.date - b.date);
    let last: FillUp | null = null, l = 0, best = NaN;
    for (const f of asc) { if (last) { l += f.liters; if (f.full) { const k = (f.odometerKm - last.odometerKm) / l; if (k > 0 && !(k <= best)) best = k; } } if (f.full) { last = f; l = 0; } }
    return best;
  }, [fills]);
  const odo = dist(vs.odometerKm, units);
  const tKm = useValue('trip.km');
  const tEcon = useValue('trip.econ');
  const e5 = useValue('d.econ5');
  const lifeLive = useValue('life.econ');
  return (
    <div className="page">
      <div className="section-title">
        <div className="grow"><h1 className="title">Trips & fuel</h1><p className="subtitle">Automatically logged every time you drive · stored on this device</p></div>
      </div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(170px, 100%), 1fr))', marginBottom: 14 }}>
        <Stat label="Odometer" value={fmt(odo.value)} unit={odo.unit} />
        <Stat label="Tracked distance" value={fmt(dist(life?.distanceKm ?? 0, units).value, 1)} unit={odo.unit} />
        <Stat label="Fuel used" value={fmt(vol(life?.fuelL ?? 0, units).value, 1)} unit={vol(0, units).unit} />
        <Stat label="Overall average" value={fmt(econ(lifeLive ?? avg, units).value, 1)} unit={econ(1, units).unit} />
        <Stat label="This trip average" value={fmt(econ(tEcon, units).value, 1)} unit={econ(1, units).unit} />
        <Stat label="Last 5 min average" value={fmt(econ(e5, units).value, 1)} unit={econ(1, units).unit} />
        <Stat label="Best tank" value={fmt(econ(bestTank, units).value, 1)} unit={econ(1, units).unit} />
        <Stat label="Engine hours" value={fmt(life?.engineHours ?? 0, 1)} unit="h" />
        <Stat label="Current trip" value={fmt(dist(tKm ?? 0, units).value, 1)} unit={odo.unit} />
      </div>
      <div className="tabs" style={{ marginBottom: 14 }}>
        <button className={tab === 'trips' ? 'on' : ''} onClick={() => setTab('trips')}>Trips ({trips.length})</button>
        <button className={tab === 'fuel' ? 'on' : ''} onClick={() => setTab('fuel')}>Fill-ups ({fills.length})</button>
        <button className={tab === 'service' ? 'on' : ''} onClick={() => setTab('service')}>Maintenance</button>
      </div>
      {tab === 'trips' && <TripList trips={trips} onChange={reload} />}
      {tab === 'fuel' && <FuelLog fills={fills} trips={trips} onChange={reload} />}
      {tab === 'service' && <Service />}
    </div>
  );
}

function Stat({ label, value, unit }: { label: string; value: string; unit: string }) {
  return <div className="tile"><div className="lbl">{label}</div><div className="val">{value}<small>{unit}</small></div></div>;
}

function TripList({ trips, onChange }: { trips: Trip[]; onChange: () => void }) {
  const units = useSettings((s) => s.units);
  const vehicle = useSettings((s) => s.activeVehicle!);
  const [open, setOpen] = useState<string | null>(null);
  if (!trips.length) return <div className="card empty"><I.trips /><div>No trips yet. A trip starts automatically when the engine runs while connected and ends ~90 s after it stops.</div></div>;
  return (
    <div className="col">
      {trips.map((t) => {
        const d = dist(t.distanceKm, units);
        const e = econ(t.fuelL > 0.02 ? t.distanceKm / t.fuelL : NaN, units);
        return (
          <div key={t.id} className="card" onClick={() => setOpen(open === t.id ? null : t.id)} style={{ cursor: 'pointer' }}>
            <div className="row">
              <div style={{ flex: 1 }}>
                <b>{new Date(t.start).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · {new Date(t.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</b>
                <div className="muted small">{fmtDuration(t.durationS)} · idle {fmtDuration(t.idleS)}</div>
              </div>
              <div style={{ textAlign: 'right' }}><b style={{ fontSize: 22 }} className="num">{fmt(d.value, 1)}</b> <span className="muted">{d.unit}</span></div>
              <div style={{ textAlign: 'right', minWidth: 90 }}><b style={{ fontSize: 22 }} className="num">{fmt(e.value, 1)}</b> <span className="muted small">{e.unit}</span></div>
            </div>
            {open === t.id && (
              <>
                <hr className="sep" />
                {t.trace && t.trace.length > 2 && <Trace data={t.trace} />}
                <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(130px, 100%), 1fr))', marginTop: 10 }}>
                  <Stat label="Fuel used" value={fmt(vol(t.fuelL, units).value, 2)} unit={vol(0, units).unit} />
                  <Stat label="Avg speed" value={fmt(dist(t.durationS ? (t.distanceKm / t.durationS) * 3600 : 0, units).value)} unit={units.speed === 'mph' ? 'mph' : 'km/h'} />
                  <Stat label="Max speed" value={fmt(dist(t.maxSpeed, units).value)} unit={units.speed === 'mph' ? 'mph' : 'km/h'} />
                  <Stat label="Max RPM" value={fmt(t.maxRpm)} unit="rpm" />
                  <Stat label="Max coolant" value={fmt(units.temp === 'f' ? t.maxCoolant * 1.8 + 32 : t.maxCoolant)} unit={units.temp === 'f' ? '°F' : '°C'} />
                  <Stat label="Hard brakes" value={`${t.hardBrakes}`} unit="" />
                  <Stat label="Hard accel." value={`${t.hardAccels}`} unit="" />
                </div>
                <div className="row" style={{ marginTop: 10, justifyContent: 'flex-end' }}>
                  <button className="btn small danger" onClick={async (e) => { e.stopPropagation(); await storage.deleteTrip(vehicle, t.id); onChange(); }}><I.trash />Delete</button>
                </div>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Trace({ data }: { data: number[] }) {
  const max = Math.max(...data, 20);
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * 1000},${100 - (v / max) * 92}`).join(' ');
  return (
    <svg viewBox="0 0 1000 100" preserveAspectRatio="none" style={{ width: '100%', height: 90 }}>
      <polyline points={`0,100 ${pts} 1000,100`} fill="rgba(227,20,31,.18)" stroke="none" />
      <polyline points={pts} fill="none" stroke="#ff2a36" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

interface FillCalc { f: FillUp; kml?: number; km?: number; estL?: number }

function FuelLog({ fills, trips, onChange }: { fills: FillUp[]; trips: Trip[]; onChange: () => void }) {
  const s = useSettings();
  const vehicle = s.activeVehicle!;
  const vs = s.vehicles[vehicle];
  const units = s.units;
  const [form, setForm] = useState<{ odo: string; liters: string; price: string; full: boolean } | null>(null);

  const calc: FillCalc[] = useMemo(() => {
    const asc = [...fills].sort((a, b) => a.date - b.date);
    const out: FillCalc[] = [];
    let lastFull: FillUp | null = null;
    let litersSince = 0;
    for (const f of asc) {
      const c: FillCalc = { f };
      if (lastFull) {
        litersSince += f.liters;
        if (f.full) {
          c.km = f.odometerKm - lastFull.odometerKm;
          c.kml = c.km > 0 ? c.km / litersSince : undefined;
          const est = trips.filter((t) => t.start > lastFull!.date && t.start <= f.date).reduce((a, t) => a + t.fuelL, 0);
          if (est > 1) c.estL = est;
        }
      }
      if (f.full) { lastFull = f; litersSince = 0; }
      out.push(c);
    }
    return out.reverse();
  }, [fills, trips]);

  const withEst = calc.find((c) => c.estL && c.kml);
  const actualL = withEst ? withEst.km! / withEst.kml! : 0;
  const suggested = withEst ? vs.fuelCorrection * (actualL / withEst.estL!) : null;
  const best = Math.max(0, ...calc.map((c) => c.kml ?? 0));

  const save = async () => {
    if (!form) return;
    const odoIn = parseFloat(form.odo), lIn = parseFloat(form.liters);
    if (!Number.isFinite(odoIn) || !Number.isFinite(lIn)) return;
    const km = units.speed === 'mph' ? odoIn / 0.621371 : odoIn;
    const liters = units.economy === 'mpg' ? lIn / 0.264172 : lIn;
    const price = parseFloat(form.price) || 0;
    await recordFillup(vehicle, { odoKm: km, liters, price, full: form.full });
   setForm(null);
    onChange();
  };

  return (
    <div className="col">
      <div className="row">
        <button className="btn primary" onClick={() => setForm({ odo: dist(vs.odometerKm, units).value.toFixed(0), liters: '', price: vs.fuelPrice ? String(vs.fuelPrice) : '', full: true })}><I.plus />Add fill-up</button>
        {suggested && Math.abs(suggested - vs.fuelCorrection) > 0.02 && (
          <div className="card" style={{ flex: 1, padding: 12 }}>
            <b>Calibrate fuel estimate</b>
            <div className="small muted">Your last full tank used {fmt(actualL, 1)} L but the app estimated {fmt(withEst!.estL, 1)} L. Apply a correction factor of ×{suggested.toFixed(3)} so live economy matches the pump.</div>
            <button className="btn small" style={{ marginTop: 8 }} onClick={() => s.updateVehicle(vehicle, { fuelCorrection: Math.max(0.5, Math.min(2, suggested)) })}>Apply ×{suggested.toFixed(3)}</button>
          </div>
        )}
      </div>
      {form && (
        <div className="card">
          <h3>New fill-up</h3>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))' }}>
            <div className="field"><label>Odometer ({units.speed === 'mph' ? 'mi' : 'km'})</label><input className="input" inputMode="decimal" value={form.odo} onChange={(e) => setForm({ ...form, odo: e.target.value })} /></div>
            <div className="field"><label>Fuel added ({units.economy === 'mpg' ? 'gal' : 'L'})</label><input className="input" inputMode="decimal" autoFocus value={form.liters} onChange={(e) => setForm({ ...form, liters: e.target.value })} /></div>
            <div className="field"><label>Price per litre</label><input className="input" inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></div>
            <div className="field"><label>Filled to full?</label><button className={`switch ${form.full ? 'on' : ''}`} style={{ marginTop: 8 }} onClick={() => setForm({ ...form, full: !form.full })} /></div>
          </div>
          <div className="row" style={{ marginTop: 14, justifyContent: 'flex-end' }}>
            <button className="btn ghost" onClick={() => setForm(null)}>Cancel</button>
            <button className="btn primary" onClick={save}><I.check />Save</button>
          </div>
        </div>
      )}
      {calc.length > 1 && (
        <div className="card">
          <h3>Economy per tank ({econ(1, units).unit})</h3>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 140 }}>
            {[...calc].reverse().filter((c) => c.kml).slice(-24).map((c) => {
              const e = econ(c.kml, units);
              return (
                <div key={c.f.id} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                  <span className="small num">{e.value.toFixed(1)}</span>
                  <div style={{ width: '100%', height: `${((c.kml ?? 0) / (best || 1)) * 100}px`, background: 'linear-gradient(180deg,#ff2a36,#6b0a10)', borderRadius: 6 }} />
                  <span className="dim small">{new Date(c.f.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {calc.length === 0 && !form && <div className="card empty"><I.fuel /><div>Log your fill-ups to get real, pump-accurate economy and calibrate the live fuel estimate.</div></div>}
      {calc.map((c) => {
        const e = econ(c.kml, units);
        return (
          <div key={c.f.id} className="card row" style={{ padding: 14 }}>
            <div style={{ flex: 1 }}>
              <b>{new Date(c.f.date).toLocaleDateString()}</b> {!c.f.full && <span className="badge">partial</span>}
              <div className="muted small">{fmt(dist(c.f.odometerKm, units).value)} {dist(0, units).unit} · {fmt(vol(c.f.liters, units).value, 2)} {vol(0, units).unit}{c.f.pricePerL ? ` · ${(c.f.liters * c.f.pricePerL).toFixed(2)} total` : ''}</div>
            </div>
            {c.kml && <div style={{ textAlign: 'right' }}><b style={{ fontSize: 22 }}>{e.value.toFixed(1)}</b> <span className="muted small">{e.unit}</span><div className="dim small">{fmt(dist(c.km ?? 0, units).value)} {dist(0, units).unit}</div></div>}
            <button className="iconbtn" onClick={async () => { await storage.deleteFillup(vehicle, c.f.id); onChange(); }}><I.trash /></button>
          </div>
        );
      })}
    </div>
  );
}

function Service() {
  const s = useSettings();
  const vehicle = s.activeVehicle!;
  const vs = s.vehicles[vehicle];
  const units = s.units;
  const update = (id: string, p: Partial<{ everyKm: number; lastKm: number }>) =>
    s.updateVehicle(vehicle, { serviceIntervals: vs.serviceIntervals.map((x) => (x.id === id ? { ...x, ...p } : x)) });
  return (
    <div className="col">
      <div className="muted small">Due dates are based on the app odometer ({fmt(dist(vs.odometerKm, units).value)} {dist(0, units).unit}). Set it in Settings to match your dash.</div>
      {vs.serviceIntervals.map((it) => {
        const due = it.lastKm + it.everyKm;
        const left = due - vs.odometerKm;
        const pct = Math.max(0, Math.min(100, ((vs.odometerKm - it.lastKm) / it.everyKm) * 100));
        const state = left < 0 ? 'crit' : left < it.everyKm * 0.1 ? 'warn' : '';
        return (
          <div key={it.id} className={`tile ${state}`} style={{ padding: 14 }}>
            <div className="row">
              <div style={{ flex: 1 }}>
                <b style={{ fontSize: 16 }}>{it.name}</b>
                <div className="muted small">every {fmt(dist(it.everyKm, units).value)} {dist(0, units).unit} · last at {fmt(dist(it.lastKm, units).value)}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <b className="num" style={{ fontSize: 20, color: left < 0 ? 'var(--red2)' : undefined }}>{left < 0 ? 'Overdue ' : ''}{fmt(dist(Math.abs(left), units).value)}</b>
                <div className="muted small">{dist(0, units).unit} {left < 0 ? 'over' : 'remaining'}</div>
              </div>
              <button className="btn small" onClick={() => update(it.id, { lastKm: vs.odometerKm })}><I.check />Done now</button>
            </div>
            <div className="bar"><i style={{ width: `${pct}%` }} /></div>
          </div>
        );
      })}
    </div>
  );
}
