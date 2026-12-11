import { useEffect, useState } from 'react';
import { useSettings } from '../store';
import { useTilt, calibrateTilt, resetTiltMax } from '../lib/tilt';
import { RearSilhouette, SideSilhouette } from '../components/Silhouette';
import { I } from '../components/Icons';
import { Tile } from '../components/Tile';

function Dial({ angle, limit, children, label }: { angle: number; limit: number; children: React.ReactNode; label: string }) {
  const crit = Math.abs(angle) >= limit;
  const warn = Math.abs(angle) >= limit * 0.7;
  const col = crit ? '#ff2a36' : warn ? '#ffb020' : '#2bd576';
  return (
    <div className="card" style={{ borderColor: crit ? 'var(--red)' : undefined }}>
      <h3><span className="grow">{label}</span><span className="badge" style={{ color: col }}>{crit ? 'DANGER' : warn ? 'CAUTION' : 'OK'}</span></h3>
      <div className="dial" style={{ position: 'relative', aspectRatio: '1', maxHeight: '46vh', margin: '0 auto' }}>
        <svg viewBox="-110 -110 220 220" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
          <circle r="104" fill="#0b0b0e" stroke="#26262d" strokeWidth="2" />
          {Array.from({ length: 72 }, (_, i) => {
            const a = (i * 5 * Math.PI) / 180;
            const major = i % 6 === 0;
            const r0 = major ? 88 : 94;
            return <line key={i} x1={Math.cos(a) * r0} y1={Math.sin(a) * r0} x2={Math.cos(a) * 101} y2={Math.sin(a) * 101} stroke={major ? '#77777f' : '#3a3a42'} strokeWidth={major ? 2 : 1} />;
          })}
          {[-limit, limit].map((l) => {
            const a = (l * Math.PI) / 180;
            return <line key={l} x1={-Math.cos(a) * 70} y1={-Math.sin(a) * 70} x2={-Math.cos(a) * 104} y2={-Math.sin(a) * 104} stroke="#ff2a36" strokeWidth="3" />;
          })}
          <line x1="-104" y1="0" x2="104" y2="0" stroke="#3a3a42" strokeDasharray="4 6" />
          <g style={{ transform: `rotate(${angle}deg)`, transition: 'transform .12s linear' }}>
            <line x1="-100" y1="0" x2="100" y2="0" stroke={col} strokeWidth="2.5" />
            <circle cx="-100" r="5" fill={col} /><circle cx="100" r="5" fill={col} />
          </g>
        </svg>
        <div style={{ position: 'absolute', inset: '22%', display: 'grid', placeItems: 'center', transform: `rotate(${angle}deg)`, transition: 'transform .12s linear' }}>
          {children}
        </div>
      </div>
      <div className="readout num" style={{ textAlign: 'center', fontSize: 56, fontWeight: 900, color: crit ? 'var(--red2)' : '#fff' }}>{Math.abs(angle).toFixed(1)}<small style={{ fontSize: 22, color: 'var(--muted)' }}>°</small></div>
    </div>
  );
}

export default function OffRoad() {
  const t = useTilt();
  const s = useSettings();
  const vs = s.vehicles[s.activeVehicle!];
  const [heading, setHeading] = useState<number | null>(null);
  const [gps, setGps] = useState<{ alt: number | null; speed: number | null; acc: number } | null>(null);

  useEffect(() => {
    const onOri = (e: DeviceOrientationEvent) => {
      const w = e as DeviceOrientationEvent & { webkitCompassHeading?: number };
      if (w.webkitCompassHeading !== undefined) setHeading(w.webkitCompassHeading);
      else if (e.absolute && e.alpha !== null) setHeading((360 - e.alpha) % 360);
    };
    window.addEventListener('deviceorientationabsolute', onOri as EventListener);
    window.addEventListener('deviceorientation', onOri);
    let watch: number | null = null;
    if ('geolocation' in navigator) {
      watch = navigator.geolocation.watchPosition(
        (p) => setGps({ alt: p.coords.altitude, speed: p.coords.speed, acc: p.coords.accuracy }),
        () => setGps(null),
        { enableHighAccuracy: true, maximumAge: 2000 },
      );
    }
    return () => {
      window.removeEventListener('deviceorientationabsolute', onOri as EventListener);
      window.removeEventListener('deviceorientation', onOri);
      if (watch !== null) navigator.geolocation.clearWatch(watch);
    };
  }, []);

  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return (
    <div className="page">
      <div className="section-title">
        <div className="grow"><h1 className="title">Off-road</h1><p className="subtitle">Inclinometer from the screen's motion sensor · calibrate on level ground</p></div>
        <button className="btn" onClick={resetTiltMax}><I.refresh />Reset max</button>
        <button className="btn primary" onClick={calibrateTilt} disabled={!t.available}><I.check />Calibrate level</button>
      </div>
      {t.available === false && (
        <div className="card" style={{ marginBottom: 14, borderColor: 'var(--amber)' }}>
          <b>No motion sensor detected.</b> <span className="muted">Many Android head units have no accelerometer. A phone or tablet mounted on the dash works, or use a head unit with a G-sensor. OBD-II itself does not report pitch or roll.</span>
        </div>
      )}
      <div className="incl" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))', gap: 16 }}>
        <Dial angle={-t.pitch} limit={vs.alerts.pitchMax} label="Pitch (climb / descent)">
          <div style={{ width: '100%' }}><SideSilhouette model={s.activeVehicle!} color={vs.color} roof={vs.roofColor} /></div>
        </Dial>
        <Dial angle={t.roll} limit={vs.alerts.rollMax} label="Roll (side slope)">
          <div style={{ width: '70%' }}><RearSilhouette model={s.activeVehicle!} color={vs.color} roof={vs.roofColor} /></div>
        </Dial>
      </div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(150px, 100%), 1fr))', marginTop: 14 }}>
        <div className="tile"><div className="lbl">Max pitch</div><div className="val">{Math.abs(t.maxPitch).toFixed(1)}<small>°</small></div></div>
        <div className="tile"><div className="lbl">Max roll</div><div className="val">{Math.abs(t.maxRoll).toFixed(1)}<small>°</small></div></div>
        <div className="tile"><div className="lbl">Heading</div><div className="val">{heading === null ? '—' : `${Math.round(heading)}°`}<small>{heading === null ? '' : dirs[Math.round(heading / 45) % 8]}</small></div></div>
        <div className="tile"><div className="lbl">Altitude (GPS)</div><div className="val">{gps?.alt == null ? '—' : Math.round(s.units.speed === 'mph' ? gps.alt * 3.281 : gps.alt)}<small>{s.units.speed === 'mph' ? 'ft' : 'm'}</small></div></div>
        <Tile k="p0D" />
        <Tile k="p05" />
        <Tile k="d.gear" spark={false} bar={false} />
        <Tile k="p0C" />
      </div>
    </div>
  );
}
