import { useEffect, useState } from 'react';
import { useLive, useSettings } from '../store';
import { obd } from '../obd/manager';
import {
  TOYOTA_MODULES, clearModule, clearObdCodes, readFreezeFrame, readObdCodes, readReadiness, readVehicleInfo, scanModule,
  type Dtc, type FreezeFrame, type ModuleScanResult, type Readiness, type VehicleInfo,
} from '../obd/dtc';
import { I } from '../components/Icons';
import { storage, uid, type ScanRecord } from '../lib/storage';
import { VEHICLES } from '../vehicles';
import { DTC_DB, describeDtc } from '../obd/dtcDb';
import { display, getMeta } from '../lib/meta';

type Tab = 'codes' | 'ready' | 'freeze' | 'info' | 'history' | 'coverage';

export default function Diagnostics({ onConnect }: { onConnect: () => void }) {
  const [tab, setTab] = useState<Tab>('codes');
  const status = useLive((s) => s.status);
  const connected = status === 'connected';
  return (
    <div className="page">
      <div className="section-title">
        <div className="grow"><h1 className="title">Diagnostics</h1><p className="subtitle">Engine, transmission, ABS/VSC, SRS and body module trouble codes</p></div>
        {!connected && <button className="btn primary" onClick={onConnect}><I.bt />Connect</button>}
      </div>
      <div className="tabs" style={{ marginBottom: 14 }}>
        {([['codes', 'Trouble codes'], ['ready', 'Readiness'], ['freeze', 'Freeze frame'], ['info', 'Vehicle info'], ['history', 'History'], ['coverage', 'What it scans']] as [Tab, string][]).map(([t, l]) => (
          <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{l}</button>
        ))}
      </div>
      {tab === 'codes' && <Codes connected={connected} />}
      {tab === 'ready' && <ReadinessView connected={connected} />}
      {tab === 'freeze' && <FreezeView connected={connected} />}
      {tab === 'info' && <InfoView connected={connected} />}
      {tab === 'history' && <HistoryView />}
      {tab === 'coverage' && <Coverage />}
    </div>
  );
}

function Codes({ connected }: { connected: boolean }) {
  const vehicle = useSettings((s) => s.activeVehicle!);
  const [obdCodes, setObdCodes] = useState<Dtc[] | null>(null);
  const [modules, setModules] = useState<ModuleScanResult[]>([]);
  const [scanning, setScanning] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const [msg, setMsg] = useState('');

  const scan = async (deep: boolean) => {
    setMsg(''); setModules([]); setObdCodes(null);
    try {
      await obd.exclusive(async (elm) => {
        setScanning('Reading OBD-II codes (stored, pending, permanent)…'); setProgress(5);
        const codes = await readObdCodes(elm);
        setObdCodes(codes);
        const res: ModuleScanResult[] = [];
        if (deep) {
          for (let i = 0; i < TOYOTA_MODULES.length; i++) {
            const m = TOYOTA_MODULES[i];
            setScanning(`Scanning ${m.name}…`);
            setProgress(10 + (i / TOYOTA_MODULES.length) * 88);
            const r = await scanModule(elm, m);
            res.push(r);
            setModules([...res]);
          }
        }
        const all = [...codes, ...res.flatMap((r) => r.dtcs)];
        await storage.saveScan({ id: uid(), vehicle, date: Date.now(), dtcs: all });
        const stored = codes.filter((c) => c.status === 'stored').length;
        useLive.getState().set({ dtcCount: stored, mil: stored > 0 ? useLive.getState().mil : false });
      });
    } catch (e) { setMsg((e as Error).message); }
    setScanning(null); setProgress(100);
  };

  const clearAll = async () => {
    setConfirm(false); setMsg('');
    try {
      await obd.exclusive(async (elm) => {
        setScanning('Clearing engine codes & resetting MIL…');
        const ok = await clearObdCodes(elm);
        for (const r of modules.filter((m) => m.dtcs.length)) {
          setScanning(`Clearing ${r.module.name}…`);
          await clearModule(elm, r.module);
        }
        setMsg(ok ? 'Codes cleared. Readiness monitors have been reset — drive normally for a few days before an inspection.' : 'The ECU did not confirm the clear request. Engine must be OFF with ignition ON for some vehicles.');
        await storage.saveScan({ id: uid(), vehicle, date: Date.now(), dtcs: [], cleared: true });
        useLive.getState().set({ mil: false, dtcCount: 0 });
      });
    } catch (e) { setMsg((e as Error).message); }
    setScanning(null);
    setObdCodes(null); setModules([]);
  };

  const total = (obdCodes?.length ?? 0) + modules.reduce((a, m) => a + m.dtcs.length, 0);

  return (
    <div className="col">
      <div className="row">
        <button className="btn primary" disabled={!connected || !!scanning} onClick={() => scan(true)}><I.search />Full system scan</button>
        <button className="btn" disabled={!connected || !!scanning} onClick={() => scan(false)}><I.engine />Engine codes only</button>
        <div className="spacer" />
        <button className="btn danger" disabled={!connected || !!scanning || total === 0} onClick={() => setConfirm(true)}><I.trash />Clear codes</button>
      </div>
      {scanning && (
        <div className="card" style={{ textAlign: 'center', padding: 30 }}>
          <div className="scan-ring" />
          <div style={{ marginTop: 18, fontWeight: 700 }}>{scanning}</div>
          <div className="tile" style={{ marginTop: 14, padding: 6 }}><div className="bar" style={{ margin: 0 }}><i style={{ width: `${progress}%` }} /></div></div>
        </div>
      )}
      {msg && <div className="card" style={{ borderColor: 'var(--amber)' }}>{msg}</div>}
      {obdCodes && (
        <div className="card">
          <h3><span className="grow">OBD-II powertrain</span><span className={`badge ${obdCodes.length ? 'red' : 'green'}`}>{obdCodes.length ? `${obdCodes.length} code(s)` : 'no codes'}</span></h3>
          <div className="col">{obdCodes.map((d, i) => <DtcRow key={i} d={d} vehicle={vehicle} />)}</div>
          {!obdCodes.length && <div className="muted">No stored, pending or permanent emissions codes.</div>}
        </div>
      )}
      {modules.length > 0 && (
        <div className="card" style={{ padding: 0 }}>
          <h3 style={{ padding: '16px 16px 4px' }}>Modules (Toyota enhanced)</h3>
          {modules.map((r) => (
            <div key={r.module.id}>
              <div className="module-row">
                <div style={{ flex: 1 }}>
                  <b>{r.module.name}</b>
                  <div className="dim small">{r.module.tx}→{r.module.rx}{r.protocol ? ` · ${r.protocol}` : ''}{r.module.note ? ` · ${r.module.note}` : ''}</div>
                </div>
                {!r.responded ? <span className="badge">not present</span> : r.dtcs.length ? <span className="badge red">{r.dtcs.length} code(s)</span> : <span className="badge green">OK</span>}
              </div>
              {r.dtcs.length > 0 && <div className="col" style={{ padding: '0 16px 14px' }}>{r.dtcs.map((d, i) => <DtcRow key={i} d={d} vehicle={vehicle} />)}</div>}
            </div>
          ))}
        </div>
      )}
      {!obdCodes && !scanning && (
        <div className="card empty">
          <I.diag />
          <div>Run a <b>Full system scan</b> to read engine (ECM), transmission, ABS/VSC/TRAC, airbag (SRS), meter, A/C and other modules.</div>
          <div className="small dim" style={{ marginTop: 8 }}>Module coverage depends on your adapter and model year. Engine running or ignition ON.</div>
        </div>
      )}
      <CodeLookup vehicle={vehicle} />
      {confirm && (
        <div className="backdrop" onClick={() => setConfirm(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <h2>Clear all trouble codes?</h2>
            <p className="muted">This turns off the check-engine light, erases freeze-frame data and resets emission readiness monitors. Fix the underlying problem first — the code will return if the fault persists.</p>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn ghost" onClick={() => setConfirm(false)}>Cancel</button>
              <button className="btn primary" onClick={clearAll}><I.trash />Clear codes</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DtcRow({ d, vehicle }: { d: Dtc; vehicle: keyof typeof VEHICLES }) {
  const color = d.status === 'pending' ? 'amber' : d.status === 'history' ? '' : d.status === 'permanent' ? 'blue' : 'red';
  const q = encodeURIComponent(`Toyota ${VEHICLES[vehicle].name} ${d.code.split('-')[0]}`);
  return (
    <div className="dtc">
      <div className="code">{d.code}</div>
      <div>
        <div className="desc">{d.description}</div>
        <div className="row small" style={{ marginTop: 6, gap: 6 }}>
          <span className={`badge ${color}`}>{d.status}</span>
          <span className="dim">{d.module}</span>
          {!d.known && <span className="dim">· generic description</span>}
        </div>
      </div>
      <a className="btn small ghost" href={`https://www.google.com/search?q=${q}`} target="_blank" rel="noreferrer"><I.search />Lookup</a>
    </div>
  );
}

function ReadinessView({ connected }: { connected: boolean }) {
  const [r, setR] = useState<Readiness | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const load = async () => {
    setBusy(true); setErr('');
    try { setR(await obd.exclusive((elm) => readReadiness(elm))); } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  useEffect(() => { if (connected) void load(); }, [connected]);
  const avail = r?.monitors.filter((m) => m.available) ?? [];
  const incomplete = avail.filter((m) => !m.complete).length;
  return (
    <div className="col">
      <div className="row"><button className="btn" onClick={load} disabled={!connected || busy}><I.refresh />Refresh</button>{busy && <div className="spinner" />}</div>
      {err && <div className="card">{err}</div>}
      {r && (
        <>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))' }}>
            <div className="tile"><div className="lbl">Check engine light</div><div className="val" style={{ color: r.mil ? 'var(--amber)' : 'var(--green)' }}>{r.mil ? 'ON' : 'OFF'}</div></div>
            <div className="tile"><div className="lbl">Stored codes</div><div className="val">{r.dtcCount}</div></div>
            <div className="tile"><div className="lbl">Ignition type</div><div className="val" style={{ fontSize: 22 }}>{r.ignition}</div></div>
            <div className="tile"><div className="lbl">Smog check</div><div className="val" style={{ fontSize: 22, color: !r.mil && incomplete <= 1 ? 'var(--green)' : 'var(--amber)' }}>{!r.mil && incomplete <= 1 ? 'Likely pass' : 'Not ready'}</div><div className="muted small">{incomplete} monitor(s) incomplete</div></div>
          </div>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(260px, 100%), 1fr))' }}>
            {r.monitors.map((m) => (
              <div key={m.name} className="mon" style={{ opacity: m.available ? 1 : 0.4 }}>
                <div className="ic" style={{ background: !m.available ? '#222' : m.complete ? 'rgba(43,213,118,.18)' : 'rgba(255,176,32,.18)', color: !m.available ? '#666' : m.complete ? 'var(--green)' : 'var(--amber)' }}>{!m.available ? '–' : m.complete ? '✓' : '!'}</div>
                <div style={{ flex: 1 }}><b>{m.name}</b><div className="small muted">{!m.available ? 'Not supported' : m.complete ? 'Complete' : 'Incomplete'}</div></div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function FreezeView({ connected }: { connected: boolean }) {
  const [ff, setFf] = useState<FreezeFrame | null>(null);
  const [busy, setBusy] = useState(false);
  const units = useSettings((s) => s.units);
  const load = async () => {
    setBusy(true);
    try { setFf(await obd.exclusive((elm) => readFreezeFrame(elm))); } catch { /* ignore */ }
    setBusy(false);
  };
  return (
    <div className="col">
      <div className="row"><button className="btn" onClick={load} disabled={!connected || busy}><I.refresh />Read freeze frame</button>{busy && <div className="spinner" />}</div>
      {ff && !ff.dtc && <div className="card muted">No freeze frame stored (no emission-related fault has set the MIL).</div>}
      {ff?.dtc && (
        <div className="card">
          <h3>Snapshot when <span className="red" style={{ fontSize: 16 }}>{ff.dtc}</span> was set</h3>
          <table className="tbl"><tbody>
            {ff.values.map((v) => {
              const m = getMeta(v.key);
              const d = m ? display(m, v.value, units) : { text: v.value.toFixed(1), unit: v.unit };
              return <tr key={v.key}><td>{v.name}</td><td style={{ textAlign: 'right', fontWeight: 700 }}>{d.text} <span className="muted">{d.unit}</span></td></tr>;
            })}
          </tbody></table>
        </div>
      )}
    </div>
  );
}

function InfoView({ connected }: { connected: boolean }) {
  const live = useLive();
  const [info, setInfo] = useState<VehicleInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    setBusy(true);
    try { setInfo(await obd.exclusive((elm) => readVehicleInfo(elm))); } catch { /* ignore */ }
    setBusy(false);
  };
  return (
    <div className="col">
      <div className="row"><button className="btn" onClick={load} disabled={!connected || busy}><I.refresh />Read ECU info</button>{busy && <div className="spinner" />}</div>
      <div className="card">
        <dl className="kv">
          <dt>VIN</dt><dd>{info?.vin || live.vin || '—'}</dd>
          <dt>Calibration IDs</dt><dd>{info?.calIds?.join(', ') || '—'}</dd>
          <dt>ECU name</dt><dd>{info?.ecuName || '—'}</dd>
          <dt>Protocol</dt><dd>{live.protocol || '—'}</dd>
          <dt>Adapter</dt><dd>{live.adapterName || '—'} · {live.elmVersion || '—'}</dd>
          <dt>Supported PIDs</dt><dd className="small" style={{ fontWeight: 400 }}>{live.supported.map((p) => p.toString(16).toUpperCase().padStart(2, '0')).join(' ') || '—'}</dd>
        </dl>
      </div>
    </div>
  );
}

function HistoryView() {
  const vehicle = useSettings((s) => s.activeVehicle!);
  const [list, setList] = useState<ScanRecord[]>([]);
  useEffect(() => { void storage.scans(vehicle).then(setList); }, [vehicle]);
  if (!list.length) return <div className="card empty">No scans saved yet.</div>;
  return (
    <div className="col">
      {list.map((s) => (
        <div key={s.id} className="card">
          <h3><span className="grow">{new Date(s.date).toLocaleString()}</span>{s.cleared ? <span className="badge blue">cleared</span> : <span className={`badge ${s.dtcs.length ? 'red' : 'green'}`}>{s.dtcs.length} code(s)</span>}</h3>
          {s.dtcs.map((d, i) => <div key={i} className="row small" style={{ padding: '4px 0' }}><b className="red" style={{ fontFamily: 'monospace', minWidth: 80 }}>{d.code}</b><span>{d.description}</span><span className="dim">· {d.module} · {d.status}</span></div>)}
        </div>
      ))}
    </div>
  );
}

function CodeLookup({ vehicle }: { vehicle: keyof typeof VEHICLES }) {
  const [q, setQ] = useState('');
  const code = q.trim().toUpperCase();
  const valid = /^[PCBU][0-3][0-9A-F]{3}$/.test(code);
  const d = valid ? describeDtc(code) : null;
  return (
    <div className="card">
      <h3>Look up any code</h3>
      <div className="row">
        <input className="input" style={{ flex: 1, fontFamily: 'monospace', textTransform: 'uppercase' }} placeholder="e.g. P0171, C1241, B1000, U0100" value={q} maxLength={5} onChange={(e) => setQ(e.target.value)} />
      </div>
      {valid && d && (
        <div style={{ marginTop: 10 }}>
          <DtcRow d={{ code, description: d.text, known: d.known, status: 'history', module: d.known ? 'Built-in database' : 'Generic category' }} vehicle={vehicle} />
        </div>
      )}
      {code.length === 5 && !valid && <div className="muted small" style={{ marginTop: 8 }}>Codes look like a letter (P, C, B or U) followed by 4 characters.</div>}
    </div>
  );
}

function Coverage() {
  const counts = { P: 0, C: 0, B: 0, U: 0 } as Record<string, number>;
  Object.keys(DTC_DB).forEach((k) => { counts[k[0]]++; });
  const rows: [string, string, string, string][] = [
    ['Engine (ECM)', 'Stored, pending, permanent', 'OBD-II modes 03 / 07 / 0A + UDS 19', 'P0xxx, P2xxx, P1xxx (Toyota), U0xxx'],
    ['Transmission (ECT)', 'Stored / active', 'UDS 19 or KWP 18 at 7E1', 'P07xx, P08xx, P09xx, P27xx'],
    ['ABS / VSC / TRAC / A-TRAC', 'Active, stored, history', 'UDS 19 → KWP 18 → KWP 13 → mode 03 at 7B0', 'C0xxx, C1xxx (wheel speed sensors, yaw/G sensor, solenoids, 4WD)'],
    ['SRS airbag', 'Stored / active', 'Same chain at 780', 'B0xxx, B1xxx (squibs, sensors, seat belt)'],
    ['Combination meter', 'Stored', 'Same chain at 7C0', 'B / U codes'],
    ['Air conditioning', 'Stored', 'Same chain at 7C4', 'B14xx and similar'],
    ['Electric power steering', 'Stored', 'Same chain at 7A1 (2024+ Tacoma, 6th-gen 4Runner)', 'C15xx and similar'],
    ['Hybrid system', 'Stored', 'Same chain at 7E2 (i-FORCE MAX)', 'P0Axx, P3xxx'],
  ];
  return (
    <div className="col">
      <div className="card">
        <h3>How codes are read</h3>
        <p className="muted" style={{ margin: 0, lineHeight: 1.7 }}>
          <b style={{ color: '#fff' }}>1. Emissions (OBD-II):</b> the scan asks every engine/transmission computer for <b style={{ color: '#fff' }}>stored</b> (check-engine light), <b style={{ color: '#fff' }}>pending</b> (seen once, not confirmed yet) and <b style={{ color: '#fff' }}>permanent</b> codes, using the standard SAE J1979 requests every 1996+ vehicle must answer.<br />
          <b style={{ color: '#fff' }}>2. Toyota modules:</b> it then addresses each module directly on the CAN bus and tries the Toyota diagnostic languages in order (UDS, then KWP2000, then OBD). The first one the module understands wins, so modules that don't exist on your truck simply show "not present".<br />
          <b style={{ color: '#fff' }}>3. Decoding:</b> the two raw bytes are converted bit-by-bit into the letter + 4-digit code (exactly how the SAE J2012 standard defines it), then matched against the built-in database: <b style={{ color: '#fff' }}>{counts.P} powertrain, {counts.C} chassis, {counts.B} body and {counts.U} network</b> descriptions including Toyota-specific ones. Any code not in the list still shows correctly with its system/category, plus a Lookup button.
        </p>
      </div>
      <div className="card" style={{ overflowX: 'auto' }}>
        <h3>Systems scanned</h3>
        <table className="tbl">
          <thead><tr><th>System</th><th>Code types</th><th>Method</th><th>Typical codes</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r[0]}><td><b>{r[0]}</b></td><td className="muted">{r[1]}</td><td className="small muted">{r[2]}</td><td className="small">{r[3]}</td></tr>)}</tbody>
        </table>
      </div>
      <div className="card">
        <h3>Not possible over a generic OBD adapter</h3>
        <p className="muted small" style={{ margin: 0, lineHeight: 1.7 }}>
          Dealer-only functions from Toyota Techstream: actuator tests, injector/ABS bleeding, key programming, re-flashing, TPMS ID registration, and body-ECU codes that use Toyota's extended CAN addressing (power windows, door locks, smart key).
          Coverage of the modules above also depends on model year and on the adapter: OBDLink/vLinker/Vgate adapters handle module scans best; very cheap clones sometimes only read engine codes.
        </p>
      </div>
    </div>
  );
}
