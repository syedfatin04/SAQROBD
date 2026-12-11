import { useEffect, useMemo, useState } from 'react';
import { useLive, useSettings, useValue } from '../store';
import { storage, type FillUp } from '../lib/storage';
import { FACTORY_ECON, LOW_FUEL_FRACTION, loadEconomy, recordFillup, setTankLevel, staticTank, tankEconomies, type EconInfo } from '../lib/fuelTank';
import { dist, econ as econU, fmt, vol } from '../lib/units';
import { I } from '../components/Icons';

const EIGHTHS = ['E', '⅛', '¼', '⅜', '½', '⅝', '¾', '⅞', 'F'];

export default function Fuel() {
  const vehicle = useSettings((s) => s.activeVehicle!);
  const vs = useSettings((s) => s.vehicles[vehicle]);
  const units = useSettings((s) => s.units);
  const status = useLive((s) => s.status);
  const connected = status === 'connected';
  const [info, setInfo] = useState<EconInfo | null>(null);
  const [fills, setFills] = useState<FillUp[]>([]);
  const [form, setForm] = useState<null | 'fill' | 'partial' | 'level'>(null);

  const reload = async () => {
    setInfo(await loadEconomy(vehicle));
    setFills(await storage.fillups(vehicle));
  };
  useEffect(() => { void reload(); }, [vehicle]);

  const f = FACTORY_ECON[vehicle];
  const avg = info?.value ?? f.combined;

  // live values when the truck is connected, otherwise the saved count
  const lL = useValue('d.fuelL'), lRange = useValue('d.range'), lLow = useValue('d.rangeLow'), lNow = useValue('d.rangeNow');
  const lSince = useValue('d.fuelSince'), lKm = useValue('d.kmSince'), lIdle = useValue('d.idleSince'), sender = useValue('d.fuelSensorL');
  const rate = useValue('d.fuelRate'), tripL = useValue('trip.fuel'), tripT = useValue('trip.time');
  const st = useMemo(() => staticTank(vehicle, avg), [vehicle, vs, avg]);
  const useLiveVals = connected && Number.isFinite(lL);
  const known = useLiveVals || st.known;
  const liters = useLiveVals ? lL : st.liters;
  const pct = (liters / vs.tankL) * 100;
  const range = useLiveVals ? lRange : liters * avg;
  const toLow = useLiveVals ? lLow : Math.max(0, liters - vs.tankL * LOW_FUEL_FRACTION) * avg;
  const usedSince = useLiveVals ? lSince : st.usedL;
  const kmSince = useLiveVals ? lKm : st.kmSince;
  const idleSince = useLiveVals ? lIdle : Math.max(0, (vs.fuelTotals?.idleL ?? 0) - (vs.tank?.idleL ?? 0));
  const tankAvg = usedSince > 1 && kmSince > 5 ? kmSince / usedSince : NaN;
  // hours to empty at this drive's average flow (falls back to the live flow)
  const avgLph = tripL && tripT && tripT > 180 ? (tripL / tripT) * 3600 : rate;
  const hoursLeft = avgLph && avgLph > 0.3 ? liters / avgLph : NaN;
  const low = known && pct < LOW_FUEL_FRACTION * 100;

  const d = (km: number) => dist(km, units);
  const du = d(0).unit;
  const vu = vol(0, units).unit;
  const eu = econU(1, units).unit;

  const accuracy = useMemo(() => fills.filter((x) => x.full && x.estimatedL !== undefined).slice(0, 5).map((x) => {
    const predicted = vs.tankL - (x.estimatedL ?? 0);
    return { x, predicted, err: x.liters - predicted };
  }), [fills, vs.tankL]);
  const tanks = useMemo(() => tankEconomies(fills).slice(-12), [fills]);

  const srcLabel = !vs.tank ? 'not set'
    : vs.tank.source === 'fill' ? `counted from full tank · ${new Date(vs.tank.at).toLocaleDateString()}`
    : vs.tank.source === 'partial' ? `counted from part fill · ${new Date(vs.tank.at).toLocaleDateString()}`
    : vs.tank.source === 'manual' ? `counted from gauge reading · ${new Date(vs.tank.at).toLocaleDateString()}`
    : 'from the fuel sender';

  return (
    <div className="page fuel-page">
      <div className="section-title">
        <div className="grow">
          <h1 className="title">Fuel</h1>
          <p className="subtitle">{vs.nickname} · {vs.tankL} L tank · {connected ? 'live — counting every drop burned' : 'saved estimate — connects automatically when you drive'}</p>
        </div>
      </div>

      {!known && (
        <div className="card fuel-setup">
          <h3>How much fuel is in the tank right now?</h3>
          <p className="muted small">Tap what your dash gauge shows, or log a fill-up. From then on SAQR counts the fuel the engine actually burns — idling included — and subtracts it.</p>
          <LevelPicker tankL={vs.tankL} onPick={(l) => setTankLevel(vehicle, l)} />
          <div className="row" style={{ marginTop: 12 }}><button className="btn primary" onClick={() => setForm('fill')}><I.fuel />I just filled up</button></div>
        </div>
      )}

      {known && (
        <div className="fuel-hero">
          <div className={`card fuel-gauge-card ${low ? 'low' : ''}`}>
            <TankGauge pct={pct} sender={Number.isFinite(sender) ? (sender / vs.tankL) * 100 : undefined} />
            <div className="fuel-left">
              <b className="num">{fmt(vol(liters, units).value, 1)}</b><span>{vu}</span>
            </div>
            <div className="muted">{fmt(pct)}% of {fmt(vol(vs.tankL, units).value)} {vu}{low && <span className="badge red" style={{ marginLeft: 8 }}>low fuel</span>}</div>
            <div className="dim small" style={{ marginTop: 4 }}>{srcLabel}</div>
          </div>
          <div className="card fuel-range-card">
            <div className="lbl">Range to empty</div>
            <div className="fuel-range"><b className="num">{fmt(d(range).value)}</b><span>{du}</span></div>
            <div className="muted small">at your average {fmt(econU(avg, units).value, 1)} {eu} ({info?.source ?? 'factory'})</div>
            <hr className="sep" />
            <div className="fuel-lines">
              <Line label="Before low-fuel light" value={`${fmt(d(toLow).value)} ${du}`} warn={toLow < 50} />
              {Number.isFinite(lNow) && connected && <Line label="At the current pace" value={`${fmt(d(lNow).value)} ${du}`} />}
              <Line label={`City driving${info?.cityFromData ? '' : ' (est.)'}`} value={`${fmt(d(liters * (info?.city ?? f.city)).value)} ${du}`} />
              <Line label={`Highway${info?.highwayFromData ? '' : ' (est.)'}`} value={`${fmt(d(liters * (info?.highway ?? f.highway)).value)} ${du}`} />
              {Number.isFinite(hoursLeft) && <Line label="Engine time left at this drive's burn" value={fmtH(hoursLeft)} />}
            </div>
          </div>
        </div>
      )}

      <div className="row wrap" style={{ margin: '14px 0' }}>
        <button className="btn primary" onClick={() => setForm(form === 'fill' ? null : 'fill')}><I.fuel />Filled up</button>
        <button className="btn" onClick={() => setForm(form === 'partial' ? null : 'partial')}><I.plus />Added some fuel</button>
        <button className="btn" onClick={() => setForm(form === 'level' ? null : 'level')}><I.gauges />Set from dash gauge</button>
      </div>

      {(form === 'fill' || form === 'partial') && <FillForm full={form === 'fill'} onDone={() => { setForm(null); void reload(); }} />}
      {form === 'level' && (
        <div className="card">
          <h3>Match your dash gauge</h3>
          <p className="muted small">Park on level ground and tap where the needle sits. Use this if you drove without the adapter connected for a long time.</p>
          <LevelPicker tankL={vs.tankL} current={liters} onPick={(l) => { setTankLevel(vehicle, l); setForm(null); }} />
        </div>
      )}

      {known && (
        <>
          <h3 className="fuel-h">Since {vs.tank?.source === 'fill' ? 'the last fill-up' : 'the last reference'}</h3>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(160px, 100%), 1fr))' }}>
            <Stat label="Distance" value={fmt(d(kmSince).value, 0)} unit={du} />
            <Stat label="Fuel used" value={fmt(vol(usedSince, units).value, 1)} unit={vu} />
            <Stat label="Tank average" value={fmt(econU(tankAvg, units).value, 1)} unit={eu} />
            <Stat label="Burned idling" value={fmt(vol(idleSince, units).value, 1)} unit={vu} />
            {vs.fuelPrice > 0 && <Stat label="Fuel cost" value={fmt(usedSince * vs.fuelPrice, 2)} unit="" />}
            {vs.fuelPrice > 0 && <Stat label="Cost to fill up" value={fmt((vs.tankL - liters) * vs.fuelPrice, 2)} unit="" />}
            <Stat label="To fill the tank" value={fmt(vol(vs.tankL - liters, units).value, 1)} unit={vu} />
            {connected && <Stat label="Fuel flow now" value={fmt(vol(rate ?? NaN, units).value, 1)} unit={`${vu}/h`} />}
          </div>
        </>
      )}

      <div className="fuel-two">
        <div className="card">
          <h3>How the estimate works</h3>
          <ul className="fuel-how">
            <li><b>Starting point:</b> {srcLabel}{vs.tank ? ` — ${fmt(vol(vs.tank.liters, units).value, 1)} ${vu}` : ''}.</li>
            <li><b>Fuel burned:</b> measured from the engine's airflow (MAF) and fuel trim every fraction of a second, idling included{vs.fuelCorrection !== 1 ? `, calibrated ×${vs.fuelCorrection.toFixed(3)} to your pump receipts` : ''}.</li>
            <li><b>Drives without the adapter:</b> odometer distance not seen live is converted with your average {fmt(econU(avg, units).value, 1)} {eu}{st.unmeasuredKm > 1 ? ` (${fmt(d(st.unmeasuredKm).value)} ${du} so far)` : ''}.</li>
            <li><b>Fuel sender:</b> {Number.isFinite(sender) ? `your truck reports ${fmt(vol(sender, units).value, 1)} ${vu}. The count is pulled toward it slowly, only on level ground at a steady speed (it sloshes off-road).` : 'your truck does not report a tank level over OBD, so the count is all there is — log fill-ups to keep it exact.'}</li>
            <li><b>Average for range:</b> {info?.pump ? `pump-measured tanks ${fmt(econU(info.pump, units).value, 1)} ${eu}` : 'no full-to-full tanks yet'}{info?.recent ? ` · last ~300 km ${fmt(econU(info.recent, units).value, 1)} ${eu}` : ''}{info?.source === 'factory' ? ` · factory figure until you drive` : ''}.</li>
          </ul>
        </div>
        <div className="card">
          <h3>Prediction check at the pump</h3>
          {!accuracy.length && <p className="muted small">Each time you fill to full, SAQR compares how much it expected to fit with what the pump actually put in.</p>}
          {accuracy.map(({ x, predicted, err }) => (
            <div key={x.id} className="row fuel-acc">
              <div style={{ flex: 1 }}>
                <b>{new Date(x.date).toLocaleDateString()}</b>
                <div className="muted small">expected {fmt(vol(predicted, units).value, 1)} · pump {fmt(vol(x.liters, units).value, 1)} {vu}</div>
              </div>
              <span className={`badge ${Math.abs(err) < 3 ? 'green' : Math.abs(err) < 7 ? 'amber' : 'red'}`}>{err >= 0 ? '+' : '−'}{fmt(vol(Math.abs(err), units).value, 1)} {vu}</span>
            </div>
          ))}
          {tanks.length > 1 && (
            <>
              <hr className="sep" />
              <div className="lbl">Economy per tank ({eu})</div>
              <div className="fuel-bars">
                {tanks.map((t) => {
                  const best = Math.max(...tanks.map((k) => k.kml));
                  return <div key={t.f.id} title={new Date(t.f.date).toLocaleDateString()}><span className="small num">{fmt(econU(t.kml, units).value, 1)}</span><i style={{ height: `${(t.kml / best) * 70}px` }} /></div>;
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const fmtH = (h: number) => (h >= 1 ? `${Math.floor(h)} h ${Math.round((h % 1) * 60).toString().padStart(2, '0')} min` : `${Math.round(h * 60)} min`);

function Stat({ label, value, unit }: { label: string; value: string; unit: string }) {
  return <div className="tile"><div className="lbl">{label}</div><div className="val">{value}<small>{unit}</small></div></div>;
}

function Line({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return <div className="fuel-line"><span className="muted">{label}</span><b className="num" style={warn ? { color: 'var(--amber)' } : undefined}>{value}</b></div>;
}

/** Semicircular E → F gauge, Toyota-style eighth ticks, red low-fuel zone */
function TankGauge({ pct, sender }: { pct: number; sender?: number }) {
  const cx = 120, cy = 118, r = 92;
  const pt = (p: number, rr = r) => {
    const a = Math.PI * (1 - Math.max(0, Math.min(100, p)) / 100);
    return [cx + rr * Math.cos(a), cy - rr * Math.sin(a)];
  };
  const arc = (p0: number, p1: number, rr = r) => {
    const [x0, y0] = pt(p0, rr), [x1, y1] = pt(p1, rr);
    return `M${x0},${y0} A${rr},${rr} 0 0 1 ${x1},${y1}`;
  };
  const [nx, ny] = pt(pct, r - 16);
  const lowP = LOW_FUEL_FRACTION * 100;
  return (
    <svg viewBox="0 0 240 140" className="tank-gauge" aria-label={`Fuel ${pct.toFixed(0)}%`}>
      <path d={arc(0, 100)} stroke="#1c1c22" strokeWidth="14" fill="none" strokeLinecap="round" />
      <path d={arc(0, lowP)} stroke="#e3141f" strokeWidth="14" fill="none" strokeLinecap="round" />
      {pct > 0.5 && <path d={arc(0, pct)} stroke={pct < lowP ? '#ff2a36' : 'url(#fuelGrad)'} strokeWidth="14" fill="none" strokeLinecap="round" />}
      <defs>
        <linearGradient id="fuelGrad" x1="0" x2="1"><stop offset="0" stopColor="#ff2a36" /><stop offset="0.35" stopColor="#ff8c00" /><stop offset="1" stopColor="#f2f2f2" /></linearGradient>
      </defs>
      {Array.from({ length: 9 }, (_, i) => {
        if (i === 0 || i === 8) return null; // the arc ends mark E and F
        const [x0, y0] = pt(i * 12.5, r - 12), [x1, y1] = pt(i * 12.5, r - (i % 4 === 0 ? 26 : 20));
        return <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} stroke={i === 0 ? '#ff2a36' : '#888'} strokeWidth={i % 2 === 0 ? 3 : 1.5} />;
      })}
      {sender !== undefined && (() => { const [sx, sy] = pt(sender, r + 11); return <circle cx={sx} cy={sy} r="3.5" fill="#3aa0ff"><title>fuel sender</title></circle>; })()}
      <text x={pt(0, r - 40)[0] + 6} y={cy + 2} fill="#ff2a36" fontSize="16" fontWeight="800">E</text>
      <text x={cx} y={cy - r + 44} fill="#888" fontSize="13" fontWeight="700" textAnchor="middle">½</text>
      <text x={pt(100, r - 40)[0] - 16} y={cy + 2} fill="#fff" fontSize="16" fontWeight="800">F</text>
      <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="#ff2a36" strokeWidth="4" strokeLinecap="round" style={{ transition: 'all .6s ease' }} />
      <circle cx={cx} cy={cy} r="8" fill="#111" stroke="#ff2a36" strokeWidth="3" />
    </svg>
  );
}

function LevelPicker({ tankL, current, onPick }: { tankL: number; current?: number; onPick: (l: number) => void }) {
  const units = useSettings((s) => s.units);
  const [v, setV] = useState(() => (current !== undefined && Number.isFinite(current) ? Math.round((current / tankL) * 100) : 50));
  return (
    <div>
      <div className="level-eighths">
        {EIGHTHS.map((e, i) => <button key={e} className={`btn small ${Math.round(v / 12.5) === i ? 'primary' : ''}`} onClick={() => setV(i * 12.5)}>{e}</button>)}
      </div>
      <div className="row" style={{ marginTop: 10, gap: 12 }}>
        <input type="range" min={0} max={100} step={1} value={v} onChange={(e) => setV(+e.target.value)} style={{ flex: 1, accentColor: '#ff2a36' }} />
        <b className="num" style={{ minWidth: 110, textAlign: 'right' }}>{fmt(vol((v / 100) * tankL, units).value, 1)} {vol(0, units).unit}</b>
        <button className="btn primary" onClick={() => onPick((v / 100) * tankL)}><I.check />Set</button>
      </div>
    </div>
  );
}

function FillForm({ full, onDone }: { full: boolean; onDone: () => void }) {
  const vehicle = useSettings((s) => s.activeVehicle!);
  const vs = useSettings((s) => s.vehicles[vehicle]);
  const units = useSettings((s) => s.units);
  const [odo, setOdo] = useState(dist(vs.odometerKm, units).value.toFixed(0));
  const [liters, setLiters] = useState('');
  const [price, setPrice] = useState(vs.fuelPrice ? String(vs.fuelPrice) : '');
  const [isFull, setFull] = useState(full);
  const save = async () => {
    const o = parseFloat(odo), l = parseFloat(liters);
    if (!Number.isFinite(o) || !(l > 0)) return;
    await recordFillup(vehicle, {
      odoKm: units.speed === 'mph' ? o / 0.621371 : o,
      liters: units.economy === 'mpg' ? l / 0.264172 : l,
      price: parseFloat(price) || 0,
      full: isFull,
    });
    onDone();
  };
  return (
    <div className="card">
      <h3>{isFull ? 'Filled to full' : 'Added some fuel'}</h3>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(170px, 100%), 1fr))' }}>
        <div className="field"><label>Fuel added ({vol(0, units).unit})</label><input className="input" inputMode="decimal" autoFocus value={liters} onChange={(e) => setLiters(e.target.value)} /></div>
        <div className="field"><label>Odometer ({dist(0, units).unit})</label><input className="input" inputMode="decimal" value={odo} onChange={(e) => setOdo(e.target.value)} /></div>
        <div className="field"><label>Price per litre</label><input className="input" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
        <div className="field"><label>Filled to full (pump clicked off)?</label><button className={`switch ${isFull ? 'on' : ''}`} style={{ marginTop: 8 }} onClick={() => setFull(!isFull)} /></div>
      </div>
      <div className="row" style={{ marginTop: 14, justifyContent: 'flex-end' }}>
        <button className="btn ghost" onClick={onDone}>Cancel</button>
        <button className="btn primary" onClick={save}><I.check />Save</button>
      </div>
    </div>
  );
}
