import { storage, uid, type Trip } from './storage';
import { useSettings } from '../store';
import type { VehicleModelId } from '../vehicles';

/** Auto trip detection + odometer / fuel accumulation. */
export class TripTracker {
  trip: Trip | null = null;
  private lastSave = 0;
  private engineOffSince = 0;
  private lastAccelEvt = 0;
  private traceAcc = 0;
  private unsavedKm = 0;

  constructor(private vehicle: VehicleModelId) {}

  /** km driven but not yet written to the saved odometer */
  get pendingKm() { return this.unsavedKm; }

  async resume() {
    const t = await storage.activeTrip();
    if (t && t.vehicle === this.vehicle && Date.now() - t.end < 5 * 60 * 1000) this.trip = t;
    else if (t) await this.finalize(t);
  }

  update(v: Record<string, number>, dtS: number) {
    const rpm = v.p0C ?? 0, speed = v.p0D ?? 0;
    const running = rpm > 300 || speed > 0;
    const now = Date.now();
    if (!running) {
      if (this.trip) {
        this.engineOffSince ||= now;
        if (now - this.engineOffSince > 90_000) void this.finish();
      }
      return;
    }
    this.engineOffSince = 0;
    if (!this.trip) {
      this.trip = { id: uid(), vehicle: this.vehicle, start: now, end: now, distanceKm: 0, fuelL: 0, durationS: 0, idleS: 0, maxSpeed: 0, maxRpm: 0, maxCoolant: 0, hardBrakes: 0, hardAccels: 0, trace: [] };
    }
    const t = this.trip;
    const dt = Math.min(dtS, 5);
    const dKm = (speed * dt) / 3600;
    t.distanceKm += dKm;
    this.unsavedKm += dKm;
    t.fuelL += ((v['d.fuelRate'] ?? 0) * dt) / 3600;
    t.durationS += dt;
    if (speed < 1) t.idleS += dt;
    t.maxSpeed = Math.max(t.maxSpeed, speed);
    t.maxRpm = Math.max(t.maxRpm, rpm);
    if (v.p05 !== undefined) t.maxCoolant = Math.max(t.maxCoolant, v.p05);
    const acc = v['d.accel'] ?? 0;
    if (now - this.lastAccelEvt > 3000) {
      if (acc < -3.5) { t.hardBrakes++; this.lastAccelEvt = now; }
      else if (acc > 3.0) { t.hardAccels++; this.lastAccelEvt = now; }
    }
    this.traceAcc += dt;
    if (this.traceAcc >= 5) { this.traceAcc = 0; t.trace = [...(t.trace ?? []), Math.round(speed)].slice(-2000); }
    t.end = now;
    if (now - this.lastSave > 15_000) this.save();
  }

  private save() {
    this.lastSave = Date.now();
    if (this.trip) void storage.setActiveTrip(this.trip);
    if (this.unsavedKm > 0) {
      const s = useSettings.getState();
      const vs = s.vehicles[this.vehicle];
      s.updateVehicle(this.vehicle, { odometerKm: vs.odometerKm + this.unsavedKm });
      this.unsavedKm = 0;
    }
  }

  liveValues(): Record<string, number> {
    const t = this.trip;
    if (!t) return {};
    return {
      'trip.km': t.distanceKm,
      'trip.fuel': t.fuelL,
      'trip.time': t.durationS,
      'trip.econ': t.fuelL > 0.02 ? t.distanceKm / t.fuelL : NaN,
      'trip.avgSpeed': t.durationS > 0 ? (t.distanceKm / t.durationS) * 3600 : 0,
    };
  }

  async finish() {
    const t = this.trip;
    this.save();
    this.trip = null;
    if (t) await this.finalize(t);
  }

  private async finalize(t: Trip) {
    await storage.setActiveTrip(null);
    if (t.distanceKm < 0.05 && t.durationS < 60) return;
    await storage.saveTrip(t);
    await storage.addLifetime(t.vehicle, { distanceKm: t.distanceKm, fuelL: t.fuelL, engineHours: t.durationS / 3600, trips: 1 });
  }
}
