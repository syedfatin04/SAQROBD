/**
 * Fuel-rate estimation, in priority order:
 *  1. PID 5E engine fuel rate (direct)
 *  2. MAF (PID 10) ÷ (stoich AFR × commanded λ) ÷ gasoline density
 *  3. Speed-density from MAP + IAT + RPM + displacement
 * The result is multiplied by a per-vehicle correction learned from fill-ups.
 */
const STOICH = 14.7;
const DENSITY_G_PER_L = 740;
const VE = 0.85;

export function fuelRateLph(v: Record<string, number>, displacementL: number, correction = 1): number | null {
  if (v.p5E !== undefined) return v.p5E * correction;
  const rpm = v.p0C;
  // fuel cut on overrun: closed throttle at high rpm while rolling
  const lambda = v.p44 && v.p44 > 0.5 && v.p44 < 2 ? v.p44 : 1;
  let maf = v.p10;
  if (maf === undefined && v.p0B !== undefined && rpm !== undefined && v.p0F !== undefined) {
    const iatK = v.p0F + 273.15;
    const imap = (rpm * v.p0B) / iatK / 2;
    maf = (imap / 60) * VE * displacementL * (28.97 / 8.314);
  }
  if (maf === undefined) return null;
  if (v.p03 === 4 && (v.p11 ?? 100) < 15 && (v.p0D ?? 0) > 20) return 0; // decel fuel cut (open loop, closed throttle)
  return ((maf * 3600) / (STOICH * lambda) / DENSITY_G_PER_L) * correction;
}

/** Estimate the gear from engine rpm vs road speed */
export function estimateGear(rpm: number, speedKmh: number, tyreDiameterM: number, gears: number[], finalDrive: number): number {
  if (speedKmh < 4 || rpm < 400) return 0;
  const wheelRpm = (speedKmh / 3.6 / (Math.PI * tyreDiameterM)) * 60;
  const overall = rpm / wheelRpm / finalDrive;
  let best = 0, bestErr = Infinity;
  gears.forEach((g, i) => {
    const err = Math.abs(Math.log(overall / g));
    if (err < bestErr) { bestErr = err; best = i + 1; }
  });
  return bestErr < 0.18 ? best : 0; // 0 = slipping / torque converter unlocked
}
