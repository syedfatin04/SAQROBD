/**
 * Fuel-in-tank model.
 *
 * Toyota fuel senders are slow, non-linear and slosh around off-road, and many
 * 1GR/2GR trucks don't report PID 2F at all. So the tank level is *counted*:
 *
 *   litres left = reference level (last fill-up / manual set / sender)
 *               − fuel actually burned since then (measured from MAF/fuel rate,
 *                 idling included, with the pump calibration factor applied)
 *               − km driven without the adapter connected ÷ your real average km/L
 *
 * When the truck does report a sender value, the count is pulled slowly toward
 * the (smoothed, level-ground only) sender reading so it can never drift far.
 * Every full fill-up re-anchors the count and shows how close the prediction was.
 */
import { useLive, useSettings, type FuelTotals, type TankRef, type VehicleSettings } from '../store';
import { storage, uid, type FillUp, type Trip } from './storage';
import { useTilt } from './tilt';
import { notify, resolve } from './notify';
import type { VehicleModelId } from '../vehicles';

/** Toyota's low-fuel lamp comes on at roughly 1/8 tank */
export const LOW_FUEL_FRACTION = 0.125;

/** EPA combined / city / highway (km/L) — only used until your own data exists */
export const FACTORY_ECON: Record<VehicleModelId, { combined: number; city: number; highway: number }> = {
  fj: { combined: 7.2, city: 6.8, highway: 8.1 },
  '4runner': { combined: 7.2, city: 6.8, highway: 8.1 },
  tacoma: { combined: 8.5, city: 7.7, highway: 9.4 },
};

const ZERO: FuelTotals = { l: 0, km: 0, idleL: 0 };

export interface EconInfo {
  /** km/L used for range */
  value: number;
  source: 'pump + recent' | 'pump' | 'recent driving' | 'lifetime' | 'factory';
  pump?: number;
  recent?: number;
  life?: number;
  city: number;
  highway: number;
  cityFromData: boolean;
  highwayFromData: boolean;
}

/** full-to-full tank economies, oldest first */
export function tankEconomies(fills: FillUp[]): { f: FillUp; kml: number; km: number; liters: number }[] {
  const asc = [...fills].sort((a, b) => a.date - b.date);
  const out: { f: FillUp; kml: number; km: number; liters: number }[] = [];
  let lastFull: FillUp | null = null, l = 0;
  for (const f of asc) {
    if (lastFull) {
      l += f.liters;
      if (f.full) {
        const km = f.odometerKm - lastFull.odometerKm;
        if (km > 20 && l > 2) out.push({ f, kml: km / l, km, liters: l });
      }
    }
    if (f.full) { lastFull = f; l = 0; }
  }
  return out;
}

function econOf(trips: Trip[], pred: (t: Trip) => boolean, maxKm: number, minKm: number): number | undefined {
  let km = 0, l = 0;
  for (const t of trips) {
    if (t.fuelL < 0.05 || t.distanceKm < 0.3 || !pred(t)) continue;
    km += t.distanceKm; l += t.fuelL;
    if (km >= maxKm) break;
  }
  return km >= minKm && l > 0.5 ? km / l : undefined;
}

/** The km/L the range is based on: your pump-measured tanks blended with how you've driven lately. */
export async function loadEconomy(vehicle: VehicleModelId): Promise<EconInfo> {
  const [fills, trips, life] = await Promise.all([storage.fillups(vehicle), storage.trips(vehicle), storage.lifetime(vehicle)]);
  const f = FACTORY_ECON[vehicle];
  const tanks = tankEconomies(fills).slice(-3);
  const pump = tanks.length ? tanks.reduce((a, t) => a + t.km, 0) / tanks.reduce((a, t) => a + t.liters, 0) : undefined;
  const recent = econOf(trips, () => true, 300, 15); // trips are newest-first
  const lifeE = life.distanceKm > 50 && life.fuelL > 3 ? life.distanceKm / life.fuelL : undefined;
  const avgSpd = (t: Trip) => (t.durationS > 0 ? (t.distanceKm / t.durationS) * 3600 : 0);
  const city = econOf(trips, (t) => avgSpd(t) < 40, 400, 10);
  const highway = econOf(trips, (t) => avgSpd(t) >= 65, 600, 20);
  let value: number, source: EconInfo['source'];
  if (pump && recent) { value = pump * 0.6 + recent * 0.4; source = 'pump + recent'; }
  else if (pump) { value = pump; source = 'pump'; }
  else if (recent) { value = recent; source = 'recent driving'; }
  else if (lifeE) { value = lifeE; source = 'lifetime'; }
  else { value = f.combined; source = 'factory'; }
  // the ratio between your own city/highway and your average carries over to the factory split
  const k = value / f.combined;
  return {
    value, source, pump, recent, life: lifeE,
    city: city ?? f.city * k, highway: highway ?? f.highway * k,
    cityFromData: !!city, highwayFromData: !!highway,
  };
}

export interface TankEstimate {
  known: boolean;
  liters: number;
  pct: number;
  /** litres gone since the reference (measured + estimated) */
  usedL: number;
  measuredL: number;
  kmSince: number;
  unmeasuredKm: number;
  ref?: TankRef;
}

export function computeTank(vs: VehicleSettings, odoKm: number, totals: FuelTotals, econKml: number, offsetL = 0): TankEstimate {
  const ref = vs.tank;
  if (!ref) return { known: false, liters: NaN, pct: NaN, usedL: 0, measuredL: 0, kmSince: 0, unmeasuredKm: 0 };
  const measuredL = Math.max(0, totals.l - ref.usedL);
  const kmSince = Math.max(0, odoKm - ref.odoKm);
  const measuredKm = Math.max(0, totals.km - ref.measuredKm);
  const unmeasuredKm = Math.max(0, kmSince - measuredKm);
  const unmeasuredL = unmeasuredKm / Math.max(2, econKml);
  const liters = Math.max(0, Math.min(vs.tankL, ref.liters - measuredL - unmeasuredL + offsetL));
  return {
    known: true, liters, pct: (liters / vs.tankL) * 100, usedL: Math.max(0, ref.liters - liters),
    measuredL, kmSince, unmeasuredKm, ref,
  };
}

/* ------------------------------------------------------------------ */
/* Live side: runs inside the OBD poll loop                             */
/* ------------------------------------------------------------------ */
let live: FuelLive | null = null;
export const liveFuel = () => live;

export class FuelLive {
  econ: EconInfo;
  private pending: FuelTotals = { ...ZERO };
  private lastFlush = Date.now();
  private lastEconLoad = 0;
  private senderEma: number | null = null;
  private offset = 0;
  constructor(private vehicle: VehicleModelId) {
    const f = FACTORY_ECON[vehicle];
    this.econ = { value: f.combined, source: 'factory', city: f.city, highway: f.highway, cityFromData: false, highwayFromData: false };
    live = this;
    void this.reloadEcon();
  }

  async reloadEcon() {
    this.lastEconLoad = Date.now();
    try { this.econ = await loadEconomy(this.vehicle); } catch { /* keep previous */ }
  }

  totals(): FuelTotals {
    const t = useSettings.getState().vehicles[this.vehicle].fuelTotals ?? ZERO;
    return { l: t.l + this.pending.l, km: t.km + this.pending.km, idleL: t.idleL + this.pending.idleL };
  }

  /** called once per poll cycle; returns live values */
  update(v: Record<string, number>, dtS: number, pendingOdoKm: number): Record<string, number> {
    const now = Date.now();
    const vs = useSettings.getState().vehicles[this.vehicle];
    const rpm = v.p0C ?? 0, speed = v.p0D ?? 0;
    const dt = Math.min(dtS, 5);
    const fr = v['d.fuelRate'];
    if ((rpm > 300 || speed > 0) && fr !== undefined && Number.isFinite(fr)) {
      const dL = (fr * dt) / 3600;
      this.pending.l += dL;
      this.pending.km += (speed * dt) / 3600;
      if (speed < 1) this.pending.idleL += dL;
    }
    const totals = this.totals();
    const odo = vs.odometerKm + pendingOdoKm;

    // ---- fuel sender (PID 2F), only trusted on level ground at steady speed ----
    const out: Record<string, number> = {};
    if (v.p2F !== undefined && Number.isFinite(v.p2F)) {
      const senderL = (v.p2F / 100) * vs.tankL;
      const tilt = useTilt.getState();
      const level = !tilt.available || (Math.abs(tilt.pitch) < 4 && Math.abs(tilt.roll) < 4);
      const steady = Math.abs(v['d.accel'] ?? 0) < 0.6 && level;
      if (this.senderEma === null) this.senderEma = senderL;
      else if (steady) this.senderEma += (senderL - this.senderEma) * Math.min(1, dt / 90);
      out['d.fuelSensorL'] = this.senderEma;
      if (!vs.tank) {
        // nothing logged yet: start counting from the sender
        useSettings.getState().updateVehicle(this.vehicle, { tank: { liters: this.senderEma, odoKm: odo, usedL: totals.l, measuredKm: totals.km, at: now, source: 'sensor', idleL: totals.idleL } });
      } else if (steady && speed < 130) {
        const model = computeTank(vs, odo, totals, this.econ.value).liters;
        // the count is trusted right after a fill-up; the sender gets more say as the counting error can grow
        const tau = vs.tank.source === 'fill' ? 1800 : 600;
        this.offset += ((this.senderEma - model) - this.offset) * Math.min(1, dt / tau);
      }
    }

    const est = computeTank(useSettings.getState().vehicles[this.vehicle], odo, totals, this.econ.value, this.offset);
    if (est.known) {
      const e = this.econ.value;
      out['d.fuelL'] = est.liters;
      out['d.fuelPct'] = est.pct;
      out['d.range'] = est.liters * e;
      out['d.rangeLow'] = Math.max(0, est.liters - vs.tankL * LOW_FUEL_FRACTION) * e;
      const pace = Number.isFinite(v['d.econ5']) ? v['d.econ5'] : Number.isFinite(v['trip.econ']) ? v['trip.econ'] : NaN;
      if (Number.isFinite(pace) && pace > 1) out['d.rangeNow'] = est.liters * Math.min(pace, 25);
      out['d.fuelSince'] = est.usedL;
      out['d.kmSince'] = est.kmSince;
      if (est.usedL > 1 && est.kmSince > 5) out['d.econSince'] = est.kmSince / est.usedL;
      out['d.idleSince'] = Math.max(0, totals.idleL - (vs.tank?.idleL ?? 0));
      if (est.pct < LOW_FUEL_FRACTION * 100 && speed > 0) {
        const crit = est.liters * e < 40;
        notify({ key: 'lowfuel', level: crit ? 'crit' : 'warn', title: `${crit ? 'Fuel very low' : 'Low fuel'} — about ${est.liters.toFixed(0)} L / ${(est.liters * e).toFixed(0)} km left`, detail: 'Range is based on your average economy — it drops faster off-road or towing.', cooldownMs: crit ? 10 * 60_000 : 30 * 60_000 });
      } else if (est.pct > LOW_FUEL_FRACTION * 100 + 3) resolve('lowfuel');
    }
    if (now - this.lastFlush > 15_000) this.flush();
    if (now - this.lastEconLoad > 5 * 60_000) void this.reloadEcon();
    return out;
  }

  /** persist the counters (and fold the sender correction into the reference) */
  flush() {
    this.lastFlush = Date.now();
    const s = useSettings.getState();
    const vs = s.vehicles[this.vehicle];
    const totals = this.totals();
    this.pending = { ...ZERO };
    const p: Partial<VehicleSettings> = { fuelTotals: totals };
    if (vs.tank && Math.abs(this.offset) > 0.05) {
      p.tank = { ...vs.tank, liters: Math.max(0, Math.min(vs.tankL, vs.tank.liters + this.offset)) };
      this.offset = 0;
    }
    s.updateVehicle(this.vehicle, p);
  }

  resetOffset() { this.offset = 0; }

  dispose() {
    this.flush();
    if (live === this) live = null;
  }
}

/* ------------------------------------------------------------------ */
/* Actions from the UI                                                 */
/* ------------------------------------------------------------------ */
function snapshot(vehicle: VehicleModelId) {
  const l = live;
  l?.flush();
  l?.resetOffset();
  const vs = useSettings.getState().vehicles[vehicle];
  return { vs, totals: vs.fuelTotals ?? ZERO };
}

/** The current estimate when no live connection is running. */
export function staticTank(vehicle: VehicleModelId, econKml: number): TankEstimate {
  const vs = useSettings.getState().vehicles[vehicle];
  return computeTank(vs, vs.odometerKm, vs.fuelTotals ?? ZERO, econKml);
}

/** "I filled up": logs the fill-up and re-anchors the tank. Returns the predicted litres left before the fill. */
export async function recordFillup(vehicle: VehicleModelId, p: { odoKm: number; liters: number; price: number; full: boolean }): Promise<FillUp> {
  const econ = live?.econ.value ?? (await loadEconomy(vehicle)).value;
  const { vs, totals } = snapshot(vehicle);
  const odo = Math.max(vs.odometerKm, p.odoKm);
  const before = computeTank(vs, odo, totals, econ);
  const estimatedL = before.known ? before.liters : undefined;
  const after = p.full ? vs.tankL : Math.min(vs.tankL, (estimatedL ?? 0) + p.liters);
  const fill: FillUp = { id: uid(), vehicle, date: Date.now(), odometerKm: p.odoKm, liters: p.liters, pricePerL: p.price, full: p.full, estimatedL };
  await storage.saveFillup(fill);
  useSettings.getState().updateVehicle(vehicle, {
    odometerKm: odo,
    ...(p.price ? { fuelPrice: p.price } : {}),
    tank: { liters: after, odoKm: odo, usedL: totals.l, measuredKm: totals.km, at: Date.now(), source: p.full ? 'fill' : 'partial', idleL: totals.idleL },
  });
  void live?.reloadEcon();
  useLive.getState().toast('info', p.full ? `Tank set to full (${vs.tankL} L)` : `Added ${p.liters.toFixed(1)} L — about ${after.toFixed(0)} L in the tank`);
  return fill;
}

/** "My gauge shows …": sets the level by hand */
export function setTankLevel(vehicle: VehicleModelId, liters: number) {
  const { vs, totals } = snapshot(vehicle);
  useSettings.getState().updateVehicle(vehicle, {
    tank: { liters: Math.max(0, Math.min(vs.tankL, liters)), odoKm: vs.odometerKm, usedL: totals.l, measuredKm: totals.km, at: Date.now(), source: 'manual', idleL: totals.idleL },
  });
}
