import { useEffect, useState } from 'react';
import { useSettings } from '../store';
import { VEHICLES, type VehicleModelId } from '../vehicles';
import { SideSilhouette } from '../components/Silhouette';
import { Logo } from '../components/Icons';
import { storage, type Lifetime } from '../lib/storage';
import { dist, econ, fmt } from '../lib/units';

export function Garage({ onPick }: { onPick: () => void }) {
  const s = useSettings();
  const [life, setLife] = useState<Partial<Record<VehicleModelId, Lifetime>>>({});
  useEffect(() => {
    (Object.keys(VEHICLES) as VehicleModelId[]).forEach(async (id) => {
      const l = await storage.lifetime(id);
      setLife((p) => ({ ...p, [id]: l }));
    });
  }, []);
  return (
    <div className="page">
      <div className="hero">
        <Logo size={56} />
        <div>
          <h1 className="title">Your garage</h1>
          <p className="subtitle">Choose the vehicle this screen is installed in. Each truck keeps its own adapter, gauges, trips and fuel log.</p>
        </div>
      </div>
      <div className="garage">
        {(Object.keys(VEHICLES) as VehicleModelId[]).map((id) => {
          const p = VEHICLES[id];
          const vs = s.vehicles[id];
          const l = life[id];
          const avg = l && l.fuelL > 0.5 ? l.distanceKm / l.fuelL : NaN;
          const e = econ(avg, s.units);
          const odo = dist(vs.odometerKm, s.units);
          return (
            <div key={id} className={`vcard ${s.activeVehicle === id ? 'active' : ''}`} onClick={() => { s.setActive(id); onPick(); }}>
              <div className="row" style={{ alignItems: 'flex-start' }}>
                <div style={{ flex: 1 }}>
                  <div className="muted small" style={{ letterSpacing: '0.18em', textTransform: 'uppercase' }}>Toyota</div>
                  <h2>{vs.nickname || p.name}</h2>
                  <div className="muted small">{vs.year ? `${vs.year} · ` : ''}{vs.engine}</div>
                </div>
                {s.activeVehicle === id && <span className="badge red">Active</span>}
                {vs.adapter && <span className="badge">{vs.adapter.kind === 'demo' ? 'demo' : 'paired'}</span>}
              </div>
              <div className="sil"><SideSilhouette model={id} color={vs.color} roof={vs.roofColor} /></div>
              <div className="stats">
                <div><b className="num">{fmt(odo.value)}</b><span>{odo.unit} odometer</span></div>
                <div><b className="num">{fmt(e.value, 1)}</b><span>{e.unit} avg</span></div>
                <div><b className="num">{l?.trips ?? 0}</b><span>trips</span></div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="card" style={{ marginTop: 18 }}>
        <h3>Where is my data stored?</h3>
        <p className="muted" style={{ margin: 0, lineHeight: 1.6 }}>
          Everything (trips, distance, fuel economy, fill-ups, scans, settings) is saved <b style={{ color: '#fff' }}>locally on this device</b> in the browser's IndexedDB storage.
          Vercel only hosts the app files — no account or server is involved, and the app works offline once installed. Use <b style={{ color: '#fff' }}>Settings → Backup</b> to export a file
          you can import on another screen.
        </p>
      </div>
    </div>
  );
}
