import { useEffect, useRef, useState } from 'react';
import { useLive, useSettings, type Units, type VehicleSettings } from '../store';
import { ENGINE_OPTIONS, VEHICLES } from '../vehicles';
import { I } from '../components/Icons';
import { obd } from '../obd/manager';
import { storage, uid } from '../lib/storage';
import { download } from '../lib/history';
import { compileFormula, echoLength, type CustomPid } from '../obd/customPids';
import { dist } from '../lib/units';
import { enableSystemNotifications } from '../lib/notify';

const COLORS = ['#b3121d', '#1b1b1f', '#f2f2f2', '#6d6f73', '#1d3f8a', '#2f6b8f', '#c7a45a', '#3b4a2c', '#e5662b', '#d9c79f', '#8a0b12', '#4d4f53'];

export default function Settings({ onConnect }: { onConnect: () => void }) {
  const s = useSettings();
  const id = s.activeVehicle;
  const vs = id ? s.vehicles[id] : null;
  const up = (p: Partial<VehicleSettings>) => id && s.updateVehicle(id, p);
  return (
    <div className="page">
      <div className="section-title"><div className="grow"><h1 className="title">Settings</h1><p className="subtitle">{vs ? `Configuring ${vs.nickname}` : 'Pick a vehicle in the Garage to configure it'}</p></div></div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(340px, 100%), 1fr))', alignItems: 'start' }}>
        {id && vs && (
          <div className="card">
            <h3><I.car width={18} />Vehicle</h3>
            <div className="grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div className="field"><label>Nickname</label><input className="input" value={vs.nickname} onChange={(e) => up({ nickname: e.target.value })} /></div>
              <div className="field"><label>Model year</label><input className="input" inputMode="numeric" placeholder={VEHICLES[id].years} value={vs.year} onChange={(e) => up({ year: e.target.value })} /></div>
              <div className="field" style={{ gridColumn: '1 / span 2' }}><label>Engine</label>
                <select className="input" value={vs.engine} onChange={(e) => { const o = ENGINE_OPTIONS[id].find((x) => x.engine === e.target.value)!; up({ engine: o.engine, displacementL: o.displacementL, redline: o.redline }); }}>
                  {ENGINE_OPTIONS[id].map((o) => <option key={o.engine}>{o.engine}</option>)}
                </select>
              </div>
              <NumField label="Fuel tank (L)" value={vs.tankL} onChange={(v) => up({ tankL: v })} />
              <NumField label="Redline (rpm)" value={vs.redline} onChange={(v) => up({ redline: v })} />
              <NumField label={`Odometer (${s.units.speed === 'mph' ? 'mi' : 'km'})`} value={Math.round(dist(vs.odometerKm, s.units).value)} onChange={(v) => {
                const km = s.units.speed === 'mph' ? v / 0.621371 : v;
                // a correction to match the dash is not distance driven: move the fuel reference with it
                up({ odometerKm: km, ...(vs.tank ? { tank: { ...vs.tank, odoKm: vs.tank.odoKm + (km - vs.odometerKm) } } : {}) });
              }} />
              <NumField label="Fuel price / L" value={vs.fuelPrice} step={0.01} onChange={(v) => up({ fuelPrice: v })} />
              <NumField label="Fuel calibration ×" value={vs.fuelCorrection} step={0.001} onChange={(v) => up({ fuelCorrection: v || 1 })} />
            </div>
            <div className="field" style={{ marginTop: 12 }}><label>Body colour</label>
              <div className="row">
                {COLORS.map((c) => <button key={c} onClick={() => up({ color: c })} style={{ width: 34, height: 34, borderRadius: 10, background: c, border: vs.color === c ? '3px solid #fff' : '1px solid #333', cursor: 'pointer' }} />)}
                <input type="color" value={vs.color} onChange={(e) => up({ color: e.target.value })} style={{ width: 40, height: 36, border: 0, background: 'none' }} />
              </div>
            </div>
            {id === 'fj' && (
              <div className="field" style={{ marginTop: 12 }}><label>Roof colour</label>
                <div className="row">{['#f2f2f2', '#1b1b1f', '#b3121d', '#6d6f73'].map((c) => <button key={c} onClick={() => up({ roofColor: c })} style={{ width: 34, height: 34, borderRadius: 10, background: c, border: vs.roofColor === c ? '3px solid #fff' : '1px solid #333' }} />)}<input type="color" value={vs.roofColor} onChange={(e) => up({ roofColor: e.target.value })} style={{ width: 40, height: 36, border: 0, background: 'none' }} /></div>
              </div>
            )}
            <ModelUpload />
          </div>
        )}

        <div className="card">
          <h3><I.bt width={18} />Connection</h3>
          <ConnInfo onConnect={onConnect} />
          <Toggle label="Auto-connect on start" sub="Silently reconnect to the saved adapter & keep retrying" v={s.autoConnect} on={() => s.set({ autoConnect: !s.autoConnect })} />
          <Toggle label="Multi-PID requests" sub="Ask for up to 6 sensors per request (CAN) — 3-5× faster" v={s.multiPid} on={() => s.set({ multiPid: !s.multiPid })} />
          <Toggle label="Fast responses" sub="ELM 'responses expected' hint — disable if values drop out" v={s.fastResponses} on={() => s.set({ fastResponses: !s.fastResponses })} />
          <Toggle label="Show all Bluetooth devices" sub="If your BLE adapter isn't listed in the picker" v={s.showAllBle} on={() => s.set({ showAllBle: !s.showAllBle })} />
          <details style={{ marginTop: 10 }}>
            <summary className="muted" style={{ cursor: 'pointer' }}>Auto-pair tips for Android</summary>
            <ul className="small muted" style={{ lineHeight: 1.7, paddingLeft: 18 }}>
              <li><b>Classic Bluetooth adapters</b>: pair once in Android Settings → Bluetooth, pick it once here; Chrome then reconnects automatically on every start.</li>
              <li><b>BLE adapters</b>: for silent reconnect enable <code>chrome://flags/#enable-web-bluetooth-new-permissions-backend</code> in Chrome, otherwise tap "Reconnect" once per session.</li>
              <li>Install the app (Chrome menu → <i>Add to Home screen / Install app</i>) so it opens full-screen like a native app.</li>
              <li>Only one app can talk to the adapter at a time — close Torque / Car Scanner etc.</li>
            </ul>
          </details>
        </div>

        <AutoStartCard />

        <div className="card">
          <h3><I.gauges width={18} />Units & display</h3>
          <Choice label="Speed & distance" value={s.units.speed} opts={[['kmh', 'km/h · km'], ['mph', 'mph · mi']]} on={(v) => s.set({ units: { ...s.units, speed: v as Units['speed'] } })} />
          <Choice label="Temperature" value={s.units.temp} opts={[['c', '°C'], ['f', '°F']]} on={(v) => s.set({ units: { ...s.units, temp: v as Units['temp'] } })} />
          <Choice label="Pressure" value={s.units.pressure} opts={[['kpa', 'kPa'], ['psi', 'psi'], ['bar', 'bar']]} on={(v) => s.set({ units: { ...s.units, pressure: v as Units['pressure'] } })} />
          <Choice label="Fuel economy" value={s.units.economy} opts={[['kml', 'km/L'], ['l100', 'L/100km'], ['mpg', 'mpg (US)']]} on={(v) => s.set({ units: { ...s.units, economy: v as Units['economy'] } })} />
          <div className="setting">
            <div className="txt"><b>Interface size</b><span>Scale everything up for big dash screens or down for small ones ({Math.round(s.uiScale * 100)}%)</span></div>
            <div className="row" style={{ gap: 6 }}>
              <button className="chip" onClick={() => s.set({ uiScale: Math.max(0.7, +(s.uiScale - 0.1).toFixed(2)) })}>A−</button>
              <button className="chip" onClick={() => s.set({ uiScale: 1 })}>Auto</button>
              <button className="chip" onClick={() => s.set({ uiScale: Math.min(1.6, +(s.uiScale + 0.1).toFixed(2)) })}>A+</button>
            </div>
          </div>
          <Toggle label="Chase camera when driving" sub="3D view swings behind the truck as soon as it moves" v={s.autoChase} on={() => s.set({ autoChase: !s.autoChase })} />
          <Toggle label="Low-power 3D" sub="For slower head units: lower resolution, no anti-aliasing & lighter effects (applies on next screen visit)" v={s.lowPower3d} on={() => s.set({ lowPower3d: !s.lowPower3d })} />
          <Toggle label="Keep screen on" sub="Prevents the head unit from sleeping while the app is open" v={s.keepAwake} on={() => s.set({ keepAwake: !s.keepAwake })} />
        </div>

        {id && vs && (
          <div className="card">
            <h3><I.warn width={18} />Alerts</h3>
            <Toggle label="Warnings enabled" sub="Silent pop-ups + the bell list in the header (overheating, charging, fuel, trims, tilt, check-engine)" v={vs.alerts.enabled} on={() => up({ alerts: { ...vs.alerts, enabled: !vs.alerts.enabled } })} />
            <Toggle label="Android notifications" sub="Also show warnings in the notification shade when another app (maps, music) is in front — silent" v={s.systemNotifications} on={async () => {
              if (s.systemNotifications) return s.set({ systemNotifications: false });
              const ok = await enableSystemNotifications();
              s.set({ systemNotifications: ok });
              if (!ok) useLive.getState().toast('warn', 'Notifications are blocked for this site', 'Allow them in Chrome → Site settings → Notifications.');
            }} />
            <Toggle label="Voice announcements" sub="Off by default" v={s.voice} on={() => s.set({ voice: !s.voice })} />
            <Toggle label="Warning sounds" sub="Off by default" v={s.sounds} on={() => s.set({ sounds: !s.sounds })} />
            <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 8 }}>
              <NumField label="Coolant max °C" value={vs.alerts.coolantMax} onChange={(v) => up({ alerts: { ...vs.alerts, coolantMax: v } })} />
              <NumField label="Trans fluid max °C" value={vs.alerts.atfMax} onChange={(v) => up({ alerts: { ...vs.alerts, atfMax: v } })} />
              <NumField label="Engine oil max °C" value={vs.alerts.oilMax} onChange={(v) => up({ alerts: { ...vs.alerts, oilMax: v } })} />
              <NumField label="Intake air max °C" value={vs.alerts.iatMax} onChange={(v) => up({ alerts: { ...vs.alerts, iatMax: v } })} />
              <NumField label="Fuel trim max ±%" value={vs.alerts.trimMax} onChange={(v) => up({ alerts: { ...vs.alerts, trimMax: v } })} />
              <NumField label="Battery min V" value={vs.alerts.battMin} step={0.1} onChange={(v) => up({ alerts: { ...vs.alerts, battMin: v } })} />
              <NumField label="Over-rev rpm" value={vs.alerts.rpmMax} onChange={(v) => up({ alerts: { ...vs.alerts, rpmMax: v } })} />
              <NumField label="Speed limit km/h (0=off)" value={vs.alerts.speedMax} onChange={(v) => up({ alerts: { ...vs.alerts, speedMax: v } })} />
              <NumField label="Roll warning °" value={vs.alerts.rollMax} onChange={(v) => up({ alerts: { ...vs.alerts, rollMax: v } })} />
              <NumField label="Pitch warning °" value={vs.alerts.pitchMax} onChange={(v) => up({ alerts: { ...vs.alerts, pitchMax: v } })} />
            </div>
          </div>
        )}

        {id && vs && <CustomPids />}

        <div className="card">
          <h3><I.tilt width={18} />Inclinometer</h3>
          <Toggle label="Swap pitch / roll" sub="If the screen is mounted sideways" v={s.tilt.swap} on={() => s.set({ tilt: { ...s.tilt, swap: !s.tilt.swap } })} />
          <Toggle label="Invert pitch" v={s.tilt.invertPitch} on={() => s.set({ tilt: { ...s.tilt, invertPitch: !s.tilt.invertPitch } })} />
          <Toggle label="Invert roll" v={s.tilt.invertRoll} on={() => s.set({ tilt: { ...s.tilt, invertRoll: !s.tilt.invertRoll } })} />
          <button className="btn small ghost" style={{ marginTop: 8 }} onClick={() => s.set({ tilt: { ...s.tilt, pitchOffset: 0, rollOffset: 0 } })}>Reset calibration</button>
        </div>

        <Backup />

        <div className="card">
          <h3><I.info width={18} />About</h3>
          <p className="muted small" style={{ lineHeight: 1.7, margin: 0 }}>
            SAQR OBD v1.0 · ELM327 / STN compatible · SAE J1979 modes 01-0A, UDS & KWP2000 module scan (Toyota addressing).<br />
            Not affiliated with Toyota. Vehicle names are used only to identify your own vehicles. Clearing codes or reading enhanced data is at your own risk.
            Do not interact with the screen while driving.
          </p>
        </div>
      </div>
    </div>
  );
}

function ConnInfo({ onConnect }: { onConnect: () => void }) {
  const live = useLive();
  const vs = useSettings((s) => (s.activeVehicle ? s.vehicles[s.activeVehicle] : null));
  return (
    <div className="row" style={{ marginBottom: 6 }}>
      <div style={{ flex: 1 }}>
        <b>{vs?.adapter ? vs.adapter.name : 'No adapter saved'}</b>
        <div className="muted small">{vs?.adapter ? `${vs.adapter.kind.toUpperCase()} · ${live.statusText}` : 'Connect once and it will be remembered for this vehicle'}</div>
      </div>
      <button className="btn small primary" onClick={onConnect}><I.bt />{vs?.adapter ? 'Manage' : 'Connect'}</button>
      {vs?.adapter && <button className="btn small ghost" onClick={() => obd.forgetAdapter()}>Forget</button>}
    </div>
  );
}

function Toggle({ label, sub, v, on }: { label: string; sub?: string; v: boolean; on: () => void }) {
  return (
    <div className="setting">
      <div className="txt"><b>{label}</b>{sub && <span>{sub}</span>}</div>
      <button className={`switch ${v ? 'on' : ''}`} onClick={on} />
    </div>
  );
}

function Choice({ label, value, opts, on }: { label: string; value: string; opts: [string, string][]; on: (v: string) => void }) {
  return (
    <div className="setting">
      <div className="txt"><b>{label}</b></div>
      <div className="row" style={{ gap: 6 }}>{opts.map(([k, l]) => <button key={k} className={`chip ${value === k ? 'on' : ''}`} onClick={() => on(k)}>{l}</button>)}</div>
    </div>
  );
}

function NumField({ label, value, onChange, step = 1 }: { label: string; value: number; onChange: (v: number) => void; step?: number }) {
  const [txt, setTxt] = useState(String(value));
  useEffect(() => { if (parseFloat(txt) !== value) setTxt(String(value)); }, [value]);
  return (
    <div className="field"><label>{label}</label>
      <input className="input" inputMode="decimal" step={step} value={txt} onChange={(e) => { setTxt(e.target.value); const n = parseFloat(e.target.value); if (Number.isFinite(n)) onChange(n); }} />
    </div>
  );
}

function ModelUpload() {
  const s = useSettings();
  const id = s.activeVehicle!;
  const vs = s.vehicles[id];
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="setting" style={{ marginTop: 10 }}>
      <div className="txt"><b>Custom 3D model</b><span>{vs.hasCustomModel ? 'Using your .glb model' : 'Upload a .glb of your exact truck (e.g. from Sketchfab) to replace the built-in model'}</span></div>
      <input ref={ref} type="file" accept=".glb,.gltf,model/gltf-binary" hidden onChange={async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        await storage.setModel(id, f);
        s.updateVehicle(id, { hasCustomModel: true });
      }} />
      {vs.hasCustomModel
        ? <button className="btn small danger" onClick={async () => { await storage.setModel(id, null); s.updateVehicle(id, { hasCustomModel: false }); }}>Remove</button>
        : <button className="btn small" onClick={() => ref.current?.click()}><I.upload />Upload</button>}
    </div>
  );
}

function CustomPids() {
  const s = useSettings();
  const id = s.activeVehicle!;
  const vs = s.vehicles[id];
  const [edit, setEdit] = useState<CustomPid | null>(null);
  const [test, setTest] = useState<Record<string, string>>({});
  const save = (c: CustomPid) => {
    const exists = vs.customPids.some((x) => x.id === c.id);
    s.updateVehicle(id, { customPids: exists ? vs.customPids.map((x) => (x.id === c.id ? c : x)) : [...vs.customPids, c] });
    setEdit(null);
  };
  const run = async (c: CustomPid) => {
    setTest((t) => ({ ...t, [c.id]: '…' }));
    try {
      const out = await obd.exclusive(async (elm) => {
        await elm.setHeader(c.header || '7DF', c.rx || undefined);
        try {
          const r = await elm.request(c.cmd, 3000);
          if (!r.ok[0]) return `No positive response (${r.error ?? r.raw.slice(0, 40)})`;
          const bytes = r.ok[0].data.slice(echoLength(c.cmd));
          const v = compileFormula(c.formula)(bytes);
          return `${v.toFixed(2)} ${c.unit}  ·  raw ${bytes.map((b) => b.toString(16).padStart(2, '0')).join(' ')}`;
        } finally { await elm.resetHeader(); }
      });
      setTest((t) => ({ ...t, [c.id]: out }));
    } catch (e) { setTest((t) => ({ ...t, [c.id]: (e as Error).message })); }
  };
  return (
    <div className="card" style={{ gridColumn: '1 / -1' }}>
      <h3><span className="grow">Toyota enhanced PIDs (trans temp & more)</span>
        <button className="btn small" onClick={() => setEdit({ id: uid(), name: 'New PID', cmd: '2101', header: '7E0', rx: '7E8', formula: 'A', unit: '', min: 0, max: 255, enabled: true, quantity: 'none' })}><I.plus />Add</button>
      </h3>
      <p className="muted small" style={{ marginTop: 0 }}>Manufacturer PIDs differ by year. Enable one, press <b>Test</b> with the engine warm, and keep the one that reads correctly. Formula variables A, B, C… are the bytes after the echoed PID (Torque-compatible).</p>
      {vs.customPids.map((c) => (
        <div key={c.id} className="module-row" style={{ padding: '12px 0' }}>
          <button className={`switch ${c.enabled ? 'on' : ''}`} onClick={() => save({ ...c, enabled: !c.enabled })} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <b>{c.name}</b>
            <div className="dim small" style={{ fontFamily: 'monospace' }}>{c.header || '7DF'}{c.rx ? `→${c.rx}` : ''} · {c.cmd} · {c.formula} {c.unit}</div>
            {c.note && <div className="muted small">{c.note}</div>}
            {test[c.id] && <div className="small" style={{ color: 'var(--green)', fontFamily: 'monospace' }}>{test[c.id]}</div>}
          </div>
          <button className="btn small" onClick={() => run(c)}>Test</button>
          <button className="iconbtn" onClick={() => setEdit({ ...c })}><I.edit /></button>
          <button className="iconbtn" onClick={() => s.updateVehicle(id, { customPids: vs.customPids.filter((x) => x.id !== c.id) })}><I.trash /></button>
        </div>
      ))}
      {edit && (
        <div className="backdrop" onClick={() => setEdit(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h2>Enhanced PID</h2>
            <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 12 }}>
              <div className="field" style={{ gridColumn: '1 / span 2' }}><label>Name</label><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
              <div className="field"><label>Request (mode + PID)</label><input className="input" value={edit.cmd} onChange={(e) => setEdit({ ...edit, cmd: e.target.value.toUpperCase().replace(/[^0-9A-F]/g, '') })} /></div>
              <div className="field"><label>Unit</label><input className="input" value={edit.unit} onChange={(e) => setEdit({ ...edit, unit: e.target.value })} /></div>
              <div className="field"><label>Header (blank = 7DF)</label><input className="input" value={edit.header} onChange={(e) => setEdit({ ...edit, header: e.target.value.toUpperCase() })} /></div>
              <div className="field"><label>Receive filter (optional)</label><input className="input" value={edit.rx} onChange={(e) => setEdit({ ...edit, rx: e.target.value.toUpperCase() })} /></div>
              <div className="field" style={{ gridColumn: '1 / span 2' }}><label>Formula</label><input className="input" style={{ fontFamily: 'monospace' }} value={edit.formula} onChange={(e) => setEdit({ ...edit, formula: e.target.value.toUpperCase() })} /></div>
              <NumField label="Min" value={edit.min} onChange={(v) => setEdit({ ...edit, min: v })} />
              <NumField label="Max" value={edit.max} onChange={(v) => setEdit({ ...edit, max: v })} />
              <div className="field" style={{ gridColumn: '1 / span 2' }}><label>Treat as</label>
                <div className="row">{(['none', 'temp', 'pressure'] as const).map((q) => <button key={q} className={`chip ${edit.quantity === q ? 'on' : ''}`} onClick={() => setEdit({ ...edit, quantity: q })}>{q === 'none' ? 'plain number' : q === 'temp' ? 'temperature (°C)' : 'pressure (kPa)'}</button>)}</div>
              </div>
            </div>
            <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
              <button className="btn ghost" onClick={() => setEdit(null)}>Cancel</button>
              <button className="btn primary" onClick={() => { try { compileFormula(edit.formula); save(edit); } catch (e) { alert((e as Error).message); } }}><I.check />Save</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Backup() {
  const ref = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState('');
  const [usage, setUsage] = useState('');
  useEffect(() => {
    void navigator.storage?.estimate?.().then((e) => setUsage(`${((e.usage ?? 0) / 1048576).toFixed(1)} MB used`));
  }, []);
  return (
    <div className="card">
      <h3><I.download width={18} />Backup & data</h3>
      <p className="muted small" style={{ marginTop: 0 }}>All data is stored locally on this device ({usage}). Export a backup before clearing browser data or to move to another screen.</p>
      <div className="row">
        <button className="btn" onClick={async () => download(`saqr-obd-backup-${new Date().toISOString().slice(0, 10)}.json`, await storage.exportAll(), 'application/json')}><I.download />Export</button>
        <button className="btn" onClick={() => ref.current?.click()}><I.upload />Import</button>
        <input ref={ref} type="file" accept="application/json,.json" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          try { await storage.importAll(await f.text()); setMsg('Backup restored — reloading…'); setTimeout(() => location.reload(), 800); }
          catch (err) { setMsg((err as Error).message); }
        }} />
      </div>
      {msg && <div className="small" style={{ marginTop: 8 }}>{msg}</div>}
    </div>
  );
}

/** "Start with the car": shows whether silent auto-connect will work here and how to make the head unit launch the app. */
function AutoStartCard() {
  const vehicle = useSettings((s) => (s.activeVehicle ? s.vehicles[s.activeVehicle] : null));
  const autoConnect = useSettings((s) => s.autoConnect);
  const keepAwake = useSettings((s) => s.keepAwake);
  const [silent, setSilent] = useState<boolean | null>(null);
  const installed = typeof matchMedia !== 'undefined' && (matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: standalone)').matches);
  useEffect(() => { void obd.canAutoConnectSilently().then(setSilent); }, [vehicle?.adapter?.id]);
  const a = vehicle?.adapter;
  const rows: [boolean | null, string, string][] = [
    [!!a, 'Adapter remembered', a ? `${a.name} (${a.kind === 'serial' ? 'Classic Bluetooth / USB' : a.kind === 'ble' ? 'Bluetooth LE' : 'demo'})` : 'Connect once from the status pill'],
    [silent, 'Reconnects without a tap', silent ? 'Yes — Chrome remembers permission' : a?.kind === 'ble' ? 'Needs the Chrome flag below (BLE)' : 'Connect once to grant permission'],
    [autoConnect, 'Auto-connect on', autoConnect ? 'Retries every 3 s after launch, then every 8 s' : 'Turn on above'],
    [keepAwake, 'Screen stays on', keepAwake ? 'Yes' : 'Turn on "Keep screen awake"'],
    [installed, 'Installed as an app', installed ? 'Running full-screen' : 'Chrome menu → Install app'],
  ];
  return (
    <div className="card">
      <h3><I.dash width={18} />Start with the car</h3>
      <div className="small muted" style={{ marginBottom: 10 }}>When everything is green: turn the key → head unit opens the app → it finds the adapter and goes live on the Drive screen with no taps.</div>
      {rows.map(([ok, t, sub]) => (
        <div key={t} className="row" style={{ gap: 10, padding: '6px 0', borderTop: '1px solid var(--line, #222)' }}>
          <span style={{ width: 10, height: 10, borderRadius: 5, flex: 'none', background: ok ? 'var(--green)' : ok === null ? '#555' : 'var(--amber)' }} />
          <div className="grow" style={{ minWidth: 0 }}><b className="small">{t}</b><div className="small muted">{sub}</div></div>
        </div>
      ))}
      <details style={{ marginTop: 10 }}>
        <summary className="muted" style={{ cursor: 'pointer' }}>Make the head unit open it automatically</summary>
        <ol className="small muted" style={{ lineHeight: 1.7, paddingLeft: 18 }}>
          <li><b>Install it</b>: open your Vercel link in Chrome → menu ⋮ → <i>Install app</i>. It appears as "SAQR OBD" in the app list.</li>
          <li><b>Head unit setting</b> (easiest): most Android head units have <i>Settings → Factory/Car settings → Auto-start apps after boot / ACC on</i> (also called "Boot start apps" or "Startup app"). Pick <b>SAQR OBD</b> (or Chrome if the app isn't listed).</li>
          <li><b>No such setting?</b> Install a free automation app (MacroDroid or Tasker). Trigger: <i>Device boot</i> or <i>Power connected</i> (ACC on). Action: <i>Launch app → SAQR OBD</i>, or <i>Open website</i> → your Vercel URL with <code>?autostart=1</code>.</li>
          <li>On units that sleep instead of shutting down, the app stays open and reconnects the moment the screen wakes.</li>
          <li>Disable battery optimisation for Chrome (Android Settings → Apps → Chrome → Battery → Unrestricted) so Android doesn't kill it.</li>
          <li><b>Most reliable adapter type</b>: Classic Bluetooth (e.g. OBDLink LX/MX+, Vgate iCar Pro Classic) — Chrome reconnects to it with no flags. BLE adapters need <code>chrome://flags/#enable-web-bluetooth-new-permissions-backend</code> enabled.</li>
          <li>Leave the adapter plugged in: it sleeps with the car and the app wakes it as soon as the ignition is on.</li>
        </ol>
      </details>
    </div>
  );
}
