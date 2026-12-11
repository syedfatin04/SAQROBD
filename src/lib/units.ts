import type { Units } from '../store';
import type { Quantity } from '../obd/pids';

export interface Converted { value: number; unit: string }

export function convert(value: number, unit: string, quantity: Quantity | undefined, u: Units): Converted {
  if (quantity === 'temp' || unit === '°C') {
    return u.temp === 'f' ? { value: value * 1.8 + 32, unit: '°F' } : { value, unit: '°C' };
  }
  if (quantity === 'speed' || unit === 'km/h') {
    return u.speed === 'mph' ? { value: value * 0.621371, unit: 'mph' } : { value, unit: 'km/h' };
  }
  if (quantity === 'distance' || unit === 'km') {
    return u.speed === 'mph' ? { value: value * 0.621371, unit: 'mi' } : { value, unit: 'km' };
  }
  if (quantity === 'pressure' || unit === 'kPa') {
    if (u.pressure === 'psi') return { value: value * 0.145038, unit: 'psi' };
    if (u.pressure === 'bar') return { value: value / 100, unit: 'bar' };
    return { value, unit: 'kPa' };
  }
  return { value, unit };
}

/** economy value from km/L */
export function econ(kml: number | undefined, u: Units): Converted {
  if (kml === undefined || !Number.isFinite(kml) || kml <= 0) return { value: NaN, unit: econUnit(u) };
  if (u.economy === 'l100') return { value: 100 / kml, unit: 'L/100km' };
  if (u.economy === 'mpg') return { value: kml * 2.35215, unit: 'mpg' };
  return { value: kml, unit: 'km/L' };
}
export const econUnit = (u: Units) => (u.economy === 'l100' ? 'L/100km' : u.economy === 'mpg' ? 'mpg' : 'km/L');

export const dist = (km: number, u: Units): Converted => (u.speed === 'mph' ? { value: km * 0.621371, unit: 'mi' } : { value: km, unit: 'km' });
export const vol = (l: number, u: Units): Converted => (u.economy === 'mpg' ? { value: l * 0.264172, unit: 'gal' } : { value: l, unit: 'L' });

export function fmt(v: number | undefined | null, precision = 0): string {
  if (v === undefined || v === null || !Number.isFinite(v)) return '—';
  return v.toFixed(precision);
}

export function fmtDuration(sec: number): string {
  if (!Number.isFinite(sec)) return '—';
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60);
  return h ? `${h}h ${m.toString().padStart(2, '0')}m` : `${m}m ${s.toString().padStart(2, '0')}s`;
}
