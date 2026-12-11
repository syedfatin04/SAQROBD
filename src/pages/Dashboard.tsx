import { useMemo, useState } from 'react';
import { DEFAULT_DASH_TILES, useLive, useSettings, useValue } from '../store';
import { VehicleScene, type CamView } from '../three/VehicleScene';
import { Gauge } from '../components/Gauge';
import { Tile } from '../components/Tile';
import { I } from '../components/Icons';
import { VEHICLES } from '../vehicles';
import { useTilt } from '../lib/tilt';
import { convert, econ, econUnit, fmt } from '../lib/units';
import { getMeta } from '../lib/meta';
import { availableKeys } from './Gauges';
import { PIDS } from '../obd/pids';

export default function Dashboard({ onConnect }: { onConnect: () => void }) {
  const s = useSettings();
  const id = s.activeVehicle!;
  const vs = s.vehicles[id];
  const prof = VEHICLES[id];
  const status = useLive((x) => x.status);
  const [xray, setXray] = useState(false);
  const [labels, setLabels] = useState(true);
  const [view, setView] = useState<CamView>('three');
  const [follow, setFollow] = useState(true);
  const [editing, setEditing] = useState<number | null>(null);
  const [editMode, setEditMode] = useState(false);
  const atf = vs.customPids.find((c) => c.enabled && /atf|trans/i.test(c.name));
  const atfKey = atf ? `c.${atf.id}` : undefined;
  const speed = useValue('p0D');
  const tiles = vs.dashTiles ?? DEFAULT_DASH_TILES;

  const tileProps = (k: string) => {
    if (k === 'p05') return { warn: vs.alerts.coolantMax - 8, crit: vs.alerts.coolantMax };
    if (atfKey && k === atfKey) return { warn: vs.alerts.atfMax - 10, crit: vs.alerts.atfMax };
    if (k === 'p2F') return { lowWarn: 12 };
    if (k === 'd.batt') return { lowWarn: 12.2 };
    return {};
  };

  return (
    <div className="page noscroll dashpage" style={{ padding: 0 }}>
      <div className="dash">
        <section className="d-rpm"><RpmGauge redline={vs.redline} /></section>
        <section className="d-scene">
          <VehicleScene model={id} color={vs.color} roofColor={vs.roofColor} xray={xray} labels={labels} view={view} followTilt={follow}
            autoRotate={status !== 'connected' && (speed ?? 0) < 1} autoChase={s.autoChase} atfKey={atfKey} />
          <div className="scene-overlay">
            <div className="scene-title"><b>{vs.nickname}</b><span>{prof.years} · {vs.engine}</span></div>
            <DrivingBadge />
            <div className="scene-tools">
              <button className={`iconbtn ${xray ? 'on' : ''}`} title="X-ray drivetrain" onClick={() => setXray(!xray)}><I.eye /></button>
              <button className={`iconbtn ${labels ? 'on' : ''}`} title="Live labels" onClick={() => setLabels(!labels)}><I.info /></button>
              <button className={`iconbtn ${follow ? 'on' : ''}`} title="Mirror real pitch & roll" onClick={() => setFollow(!follow)}><I.tilt /></button>
              <button className={`iconbtn ${s.autoChase ? 'on' : ''}`} title="Chase camera when driving" onClick={() => s.set({ autoChase: !s.autoChase })}><I.car /></button>
            </div>
            <div className="scene-bottom">
              {(['three', 'chase', 'side', 'front', 'rear', 'top'] as CamView[]).map((v) => (
                <button key={v} className={`chip ${view === v ? 'on' : ''}`} onClick={() => setView(v)}>{v === 'three' ? '3/4' : v}</button>
              ))}
            </div>
            {status !== 'connected' && (
              <div className="scene-connect">
                <button className="btn primary" onClick={onConnect}><I.bt />{status === 'idle' || status === 'error' ? 'Connect OBD' : status === 'no-vehicle' ? 'Waiting for ignition…' : 'Connecting…'}</button>
              </div>
            )}
          </div>
        </section>
        <section className="d-speed"><SpeedBlock /></section>
        <section className="d-econ"><EconomyCard /></section>
        <section className="d-side">
          <Tile k="p05" {...tileProps('p05')} />
          <Tile k="d.batt" lowWarn={12.2} />
          {atfKey ? <Tile k={atfKey} {...tileProps(atfKey)} /> : <TiltTile />}
        </section>
        <section className="d-tiles">
          {tiles.map((k, i) => (
            <div key={`${k}${i}`} className={editMode ? 'tile-edit' : ''} onClick={editMode ? () => setEditing(i) : undefined}>
              {k === 'tilt' ? <TiltTile /> : <Tile k={k} {...tileProps(k)} spark={k !== 'trip.km'} />}
            </div>
          ))}
          <button className={`tile tile-add ${editMode ? 'on' : ''}`} onClick={() => setEditMode(!editMode)} title="Customise tiles">
            {editMode ? <><I.check /><span>Done</span></> : <><I.edit /><span>Edit</span></>}
          </button>
        </section>
      </div>
      {editing !== null && (
        <TilePicker
          current={tiles[editing]}
          atfKey={atfKey}
          onPick={(k) => { const n = [...tiles]; n[editing] = k; s.updateVehicle(id, { dashTiles: n }); setEditing(null); }}
          onRemove={tiles.length > 2 ? () => { s.updateVehicle(id, { dashTiles: tiles.filter((_, j) => j !== editing) }); setEditing(null); } : undefined}
          onAdd={(k) => { s.updateVehicle(id, { dashTiles: [...tiles, k] }); setEditing(null); }}
          onReset={() => { s.updateVehicle(id, { dashTiles: undefined }); setEditing(null); setEditMode(false); }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function TilePicker({ current, atfKey, onPick, onAdd, onRemove, onReset, onClose }: { current: string; atfKey?: string; onPick: (k: string) => void; onAdd: (k: string) => void; onRemove?: () => void; onReset: () => void; onClose: () => void }) {
  const supported = useLive((x) => x.supported);
  const [q, setQ] = useState('');
  const keys = useMemo(() => {
    const base = availableKeys(supported.length ? supported : [...PIDS.keys()], []);
    if (atfKey) base.unshift(atfKey);
    return [...new Set(base)].filter((k) => getMeta(k));
  }, [supported, atfKey]);
  return (
    <div className="backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ marginBottom: 10 }}>
          <h2 style={{ flex: 1 }}>Choose tile</h2>
          <button className="iconbtn" onClick={onClose}><I.x /></button>
        </div>
        <div className="muted small" style={{ marginBottom: 10 }}>Currently: <b style={{ color: '#fff' }}>{current === 'tilt' ? 'Pitch / roll' : getMeta(current)?.name}</b> · tap a sensor to replace it, or hold the "+" option to add another tile</div>
        <input className="input" placeholder="Search sensors…" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 10 }} />
        <div className="row" style={{ maxHeight: '45vh', overflowY: 'auto' }}>
          <button className="chip" onClick={() => onPick('tilt')}>Pitch / roll</button>
          {keys.filter((k) => getMeta(k)!.name.toLowerCase().includes(q.toLowerCase())).map((k) => (
            <span key={k} className="row" style={{ gap: 2 }}>
              <button className={`chip ${k === current ? 'on' : ''}`} onClick={() => onPick(k)}>{getMeta(k)!.name}</button>
              <button className="chip" title="Add as new tile" onClick={() => onAdd(k)}>+</button>
            </span>
          ))}
        </div>
        <div className="row" style={{ marginTop: 14, justifyContent: 'space-between' }}>
          <button className="btn ghost small" onClick={onReset}>Reset to default</button>
          {onRemove && <button className="btn danger small" onClick={onRemove}><I.trash />Remove this tile</button>}
        </div>
      </div>
    </div>
  );
}

function DrivingBadge() {
  const v = useValue('p0D');
  const gear = useValue('d.gear');
  const acc = useValue('d.accel');
  const units = useSettings((s) => s.units);
  if (!v || v < 2) return null;
  const c = convert(v, 'km/h', 'speed', units);
  const state = acc !== undefined && acc < -1 ? 'BRAKING' : acc !== undefined && acc > 0.8 ? 'ACCELERATING' : 'CRUISING';
  return (
    <div className={`driving-badge ${state.toLowerCase()}`}>
      <span className="pulse-dot" />
      <b>{state}</b>
      <span className="num">{Math.round(c.value)} {c.unit}</span>
      {gear ? <span>· gear {gear}</span> : null}
    </div>
  );
}

function RpmGauge({ redline }: { redline: number }) {
  const rpm = useValue('p0C');
  const max = Math.ceil((redline + 1000) / 1000) * 1000;
  const n = 16;
  const lit = rpm ? Math.round((rpm / max) * n) : 0;
  return (
    <div className="card dcard">
      <div className="rpm-strip">
        {Array.from({ length: n }, (_, i) => {
          const r = (i / n) * max;
          const col = r >= redline ? '#ff2a36' : r >= redline * 0.8 ? '#ffb020' : '#2bd576';
          return <i key={i} style={{ background: i < lit ? col : undefined, boxShadow: i < lit ? `0 0 8px ${col}` : undefined }} />;
        })}
      </div>
      <Gauge value={rpm} min={0} max={max} label="RPM" unit="x1000 rpm" scaleDiv={1000} ticks={max / 1000} redFrom={redline} warnFrom={redline * 0.85} text={rpm === undefined ? '—' : Math.round(rpm).toString()} />
    </div>
  );
}

function SpeedBlock() {
  const v = useValue('p0D');
  const gear = useValue('d.gear');
  const units = useSettings((s) => s.units);
  const c = v === undefined ? null : convert(v, 'km/h', 'speed', units);
  return (
    <div className="card dcard speed-card">
      <div className="big-speed">
        <div className="v">{c ? Math.round(c.value) : '0'}</div>
        <div className="u">{units.speed === 'mph' ? 'mph' : 'km/h'}</div>
      </div>
      <div className="row" style={{ justifyContent: 'center', flexWrap: 'nowrap' }}>
        <div className="gear-box">{gear === undefined ? '–' : gear === 0 ? 'N' : gear}</div>
        <div className="muted small">GEAR<br /><span className="dim">estimated</span></div>
      </div>
    </div>
  );
}

/** Instant + average fuel economy panel */
function EconomyCard() {
  const units = useSettings((s) => s.units);
  const price = useSettings((s) => s.vehicles[s.activeVehicle!].fuelPrice);
  const inst = useValue('d.instEcon');
  const trip = useValue('trip.econ');
  const five = useValue('d.econ5');
  const life = useValue('life.econ');
  const rate = useValue('d.fuelRate');
  const tFuel = useValue('trip.fuel');
  const tCost = useValue('trip.cost');
  const speed = useValue('p0D');
  const range = useValue('d.range');
  const i = econ(inst, units);
  const avgRef = life ?? trip;
  // bar: instant relative to overall average (green = better than average)
  const better = Number.isFinite(inst) && avgRef !== undefined ? (inst! >= avgRef) : null;
  const ratio = Number.isFinite(inst) && avgRef ? Math.max(0, Math.min(1, inst! / (avgRef * 2))) : 0;
  const idle = (speed ?? 0) < 3;
  const unit = econUnit(units);
  return (
    <div className="card dcard econ-card">
      <div className="econ-head">
        <span className="lbl">{idle ? 'Fuel flow (idle)' : 'Instant economy'}</span>
        <div className="econ-big num">
          {idle ? fmt(rate, 2) : Number.isFinite(i.value) ? i.value.toFixed(1) : '—'}
          <small>{idle ? 'L/h' : unit}</small>
        </div>
        <div className="econ-bar"><i style={{ width: `${ratio * 100}%`, background: better === null ? undefined : better ? 'var(--green)' : 'var(--amber)' }} /><em /></div>
      </div>
      <div className="econ-grid">
        <Stat label="Trip avg" v={econ(trip, units).value} p={1} />
        <Stat label="5-min avg" v={econ(five, units).value} p={1} />
        <Stat label="Overall" v={econ(life, units).value} p={1} />
        <Stat label="Flow L/h" v={rate} p={1} />
        <Stat label={units.economy === 'mpg' ? 'Trip gal' : 'Trip L'} v={units.economy === 'mpg' ? (tFuel ?? 0) * 0.264172 : tFuel} p={2} />
        {price > 0 ? <Stat label="Trip cost" v={tCost} p={2} /> : <Stat label={units.speed === 'mph' ? 'Range mi' : 'Range km'} v={range !== undefined && units.speed === 'mph' ? range * 0.621371 : range} p={0} />}
      </div>
    </div>
  );
}

function Stat({ label, v, p }: { label: string; v: number | undefined; p: number }) {
  return <div><b className="num">{fmt(v, p)}</b><span>{label}</span></div>;
}

function TiltTile() {
  const t = useTilt();
  return (
    <div className="tile">
      <div className="lbl">Pitch / Roll</div>
      <div className="val">{t.available ? `${t.pitch.toFixed(0)}° / ${t.roll.toFixed(0)}°` : '—'}</div>
      <div className="muted small">{t.available === false ? 'no tilt sensor' : 'inclinometer'}</div>
    </div>
  );
}

