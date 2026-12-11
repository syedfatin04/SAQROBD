import { useState } from 'react';
import { I } from './Icons';
import { obd } from '../obd/manager';
import { bleSupported } from '../obd/transports/ble';
import { serialSupported } from '../obd/transports/serial';
import { useLive, useSettings } from '../store';

export function ConnectSheet({ onClose }: { onClose: () => void }) {
  const live = useLive();
  const s = useSettings();
  const vs = s.activeVehicle ? s.vehicles[s.activeVehicle] : null;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const connected = live.status === 'connected' || live.status === 'no-vehicle' || live.status === 'initializing';

  const go = async (kind: 'ble' | 'serial' | 'demo') => {
    setErr(''); setBusy(true);
    try {
      if (obd.connected) await obd.disconnect();
      await obd.connectNew(kind);
      onClose();
    } catch (e) {
      const m = (e as Error).message;
      if (!/cancel|no device selected|no port selected/i.test(m)) setErr(m);
    } finally { setBusy(false); }
  };

  const reconnect = async () => {
    setErr(''); setBusy(true);
    const ok = await obd.autoConnect();
    setBusy(false);
    if (ok) onClose();
    else setErr('Could not reach the saved adapter silently. Make sure it is plugged in and the ignition is on, or pick it again below.');
  };

  return (
    <div className="backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ marginBottom: 14 }}>
          <div style={{ flex: 1 }}>
            <h2>OBD-II connection</h2>
            <div className="muted small">{vs?.nickname} · {live.statusText}</div>
          </div>
          <button className="iconbtn" onClick={onClose}><I.x /></button>
        </div>

        {connected && (
          <div className="card" style={{ marginBottom: 14 }}>
            <dl className="kv">
              <dt>Adapter</dt><dd>{live.adapterName} <span className="badge">{live.adapterKind}</span></dd>
              <dt>Interface</dt><dd>{live.elmVersion || '—'}</dd>
              <dt>Protocol</dt><dd>{live.protocol || '—'}</dd>
              <dt>VIN</dt><dd>{live.vin || '—'}</dd>
              <dt>Sensors</dt><dd>{live.supported.length} supported PIDs · {live.pollHz.toFixed(1)} updates/s</dd>
            </dl>
            <div className="row" style={{ marginTop: 14 }}>
              <button className="btn danger" onClick={async () => { await obd.disconnect(); }}><I.x />Disconnect</button>
              <button className="btn ghost" onClick={async () => { await obd.forgetAdapter(); }}><I.trash />Forget adapter</button>
            </div>
          </div>
        )}

        {!connected && vs?.adapter && (
          <button className="opt" style={{ marginBottom: 12, borderColor: 'var(--red)' }} onClick={reconnect} disabled={busy}>
            <div className="oi"><I.refresh /></div>
            <div style={{ flex: 1 }}><b>Reconnect to {vs.adapter.name}</b><span>Saved for this vehicle · auto-connects when in range</span></div>
            {busy && <div className="spinner" />}
          </button>
        )}

        <div className="col">
          <button className="opt" onClick={() => go('ble')} disabled={busy || !bleSupported()}>
            <div className="oi"><I.bt /></div>
            <div style={{ flex: 1 }}>
              <b>Bluetooth LE adapter</b>
              <span>{bleSupported() ? 'Vgate iCar Pro BLE, OBDLink CX, Veepeak BLE, vLinker MC+/FS, Konnwei, LELink and other BLE ELM327 clones. No pairing needed.' : 'Web Bluetooth not available in this browser.'}</span>
            </div>
          </button>
          <button className="opt" onClick={() => go('serial')} disabled={busy || !serialSupported()}>
            <div className="oi"><I.plug /></div>
            <div style={{ flex: 1 }}>
              <b>Bluetooth Classic / USB adapter</b>
              <span>{serialSupported() ? 'Classic ELM327 (blue "OBDII" dongles), OBDLink LX/MX+, Vgate iCar 2. Pair it first in Android Bluetooth settings (PIN 1234 or 0000).' : 'Web Serial not available — needs Chrome 137+ on Android or desktop Chrome.'}</span>
            </div>
          </button>
          <button className="opt" onClick={() => go('demo')} disabled={busy}>
            <div className="oi"><I.play /></div>
            <div style={{ flex: 1 }}><b>Demo mode</b><span>Simulated ECU with live drive cycle, sample trouble codes and ABS module — try every feature without a vehicle.</span></div>
          </button>
        </div>

        <div className="row" style={{ marginTop: 16, justifyContent: 'space-between' }}>
          <div className="setting" style={{ border: 0, padding: 0, flex: 1 }}>
            <div className="txt"><b>Auto-connect</b><span>Reconnect to the saved adapter whenever the app opens</span></div>
            <button className={`switch ${s.autoConnect ? 'on' : ''}`} onClick={() => s.set({ autoConnect: !s.autoConnect })} />
          </div>
        </div>
        <div className="setting" style={{ border: 0, padding: '8px 0 0' }}>
          <div className="txt"><b>Show all Bluetooth devices</b><span>Use if your adapter doesn't appear in the BLE list</span></div>
          <button className={`switch ${s.showAllBle ? 'on' : ''}`} onClick={() => s.set({ showAllBle: !s.showAllBle })} />
        </div>
        {err && <div className="card" style={{ marginTop: 14, borderColor: 'var(--red)' }}><b className="red">Connection problem</b><div className="small" style={{ marginTop: 6 }}>{err}</div></div>}
      </div>
    </div>
  );
}
