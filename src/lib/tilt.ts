/**
 * Inclinometer from the head-unit / phone accelerometer (OBD-II does not report pitch & roll).
 * Assumes the screen faces the driver (rear of the vehicle). Use Calibrate on level ground,
 * and the swap / invert options if your screen is mounted differently.
 * Longitudinal acceleration from OBD speed is subtracted so hard acceleration doesn't read as climbing.
 */
import { create } from 'zustand';
import { useSettings, useLive } from '../store';

interface TiltState { pitch: number; roll: number; available: boolean | null; maxPitch: number; maxRoll: number; rawPitch: number; rawRoll: number }
export const useTilt = create<TiltState>(() => ({ pitch: 0, roll: 0, available: null, maxPitch: 0, maxRoll: 0, rawPitch: 0, rawRoll: 0 }));

let started = false;
let fx = 0, fy = 9.81, fz = 0;
const ALPHA = 0.12;

export async function startTilt() {
  if (started) return;
  started = true;
  const DM = (window as unknown as { DeviceMotionEvent?: { requestPermission?: () => Promise<string> } }).DeviceMotionEvent;
  if (DM?.requestPermission) { try { await DM.requestPermission(); } catch { /* ignore */ } }
  if (!('DeviceMotionEvent' in window)) { useTilt.setState({ available: false }); return; }
  const timeout = setTimeout(() => { if (useTilt.getState().available === null) useTilt.setState({ available: false }); }, 3000);
  window.addEventListener('devicemotion', (e) => {
    const g = e.accelerationIncludingGravity;
    if (!g || g.x === null || g.y === null || g.z === null) return;
    clearTimeout(timeout);
    const angle = (screen.orientation?.angle ?? 0) % 360;
    let sx = g.x!, sy = g.y!;
    if (angle === 90) { sx = g.y!; sy = -g.x!; }
    else if (angle === 180) { sx = -g.x!; sy = -g.y!; }
    else if (angle === 270) { sx = -g.y!; sy = g.x!; }
    let sz = g.z!;
    // compensate vehicle longitudinal acceleration (m/s²) derived from OBD speed
    const acc = useLive.getState().values['d.accel'] ?? 0;
    sz += acc;
    fx += (sx - fx) * ALPHA; fy += (sy - fy) * ALPHA; fz += (sz - fz) * ALPHA;
    const t = useSettings.getState().tilt;
    let rawPitch = (Math.atan2(fz, Math.hypot(fx, fy)) * 180) / Math.PI;
    let rawRoll = (Math.atan2(fx, fy) * 180) / Math.PI;
    if (t.swap) [rawPitch, rawRoll] = [rawRoll, rawPitch];
    let pitch = rawPitch - t.pitchOffset;
    let roll = rawRoll - t.rollOffset;
    if (t.invertPitch) pitch = -pitch;
    if (t.invertRoll) roll = -roll;
    const s = useTilt.getState();
    useTilt.setState({
      pitch, roll, rawPitch, rawRoll, available: true,
      maxPitch: Math.abs(pitch) > Math.abs(s.maxPitch) ? pitch : s.maxPitch,
      maxRoll: Math.abs(roll) > Math.abs(s.maxRoll) ? roll : s.maxRoll,
    });
  });
}

export function calibrateTilt() {
  const s = useTilt.getState();
  const st = useSettings.getState();
  st.set({ tilt: { ...st.tilt, pitchOffset: s.rawPitch, rollOffset: s.rawRoll } });
  useTilt.setState({ maxPitch: 0, maxRoll: 0 });
}

export const resetTiltMax = () => useTilt.setState({ maxPitch: 0, maxRoll: 0 });
