import { OUTPUTS, type Category, type Quantity } from '../obd/pids';
import { useSettings, type Units } from '../store';
import { convert, econ } from './units';

export interface Meta {
  key: string;
  name: string;
  short: string;
  unit: string;
  min: number;
  max: number;
  precision: number;
  quantity?: Quantity | 'econ';
  category: Category | 'derived' | 'trip';
  label?: (v: number) => string;
}

const DERIVED: Meta[] = [
  { key: 'd.batt', name: 'Battery voltage', short: 'Battery', unit: 'V', min: 10, max: 16, precision: 1, category: 'derived' },
  { key: 'd.boost', name: 'Boost / vacuum', short: 'Boost', unit: 'kPa', min: -100, max: 150, precision: 0, quantity: 'pressure', category: 'derived' },
  { key: 'd.fuelRate', name: 'Fuel flow', short: 'Fuel flow', unit: 'L/h', min: 0, max: 40, precision: 1, category: 'derived' },
  { key: 'd.instEcon', name: 'Instant economy', short: 'Economy', unit: 'km/L', min: 0, max: 25, precision: 1, quantity: 'econ', category: 'derived' },
  { key: 'd.accel', name: 'Longitudinal acceleration', short: 'Accel', unit: 'm/s²', min: -10, max: 10, precision: 2, category: 'derived' },
  { key: 'd.g', name: 'G-force (longitudinal)', short: 'G', unit: 'g', min: -1, max: 1, precision: 2, category: 'derived' },
  { key: 'd.gear', name: 'Gear (estimated)', short: 'Gear', unit: '', min: 0, max: 6, precision: 0, category: 'derived', label: (v) => (v === 0 ? 'N' : `${v}`) },
  { key: 'd.hp', name: 'Estimated power', short: 'Power', unit: 'hp', min: 0, max: 300, precision: 0, category: 'derived' },
  { key: 'd.fuelL', name: 'Fuel remaining', short: 'Fuel', unit: 'L', min: 0, max: 90, precision: 1, category: 'derived' },
  { key: 'd.range', name: 'Estimated range', short: 'Range', unit: 'km', min: 0, max: 900, precision: 0, quantity: 'distance', category: 'derived' },
  { key: 'd.fuelPct', name: 'Fuel level (estimated)', short: 'Fuel %', unit: '%', min: 0, max: 100, precision: 0, category: 'derived' },
  { key: 'd.rangeLow', name: 'Distance to low-fuel light', short: 'To low fuel', unit: 'km', min: 0, max: 900, precision: 0, quantity: 'distance', category: 'derived' },
  { key: 'd.rangeNow', name: 'Range at current pace', short: 'Range now', unit: 'km', min: 0, max: 900, precision: 0, quantity: 'distance', category: 'derived' },
  { key: 'd.fuelSince', name: 'Fuel used since fill-up', short: 'Used since fill', unit: 'L', min: 0, max: 90, precision: 1, category: 'derived' },
  { key: 'd.kmSince', name: 'Distance since fill-up', short: 'Since fill', unit: 'km', min: 0, max: 1500, precision: 0, quantity: 'distance', category: 'derived' },
  { key: 'd.econSince', name: 'Average since fill-up', short: 'Tank avg', unit: 'km/L', min: 0, max: 25, precision: 1, quantity: 'econ', category: 'derived' },
  { key: 'd.fuelSensorL', name: 'Fuel sender (dash gauge)', short: 'Sender', unit: 'L', min: 0, max: 90, precision: 1, category: 'derived' },
  { key: 'd.odo', name: 'Odometer', short: 'Odometer', unit: 'km', min: 0, max: 1e6, precision: 0, quantity: 'distance', category: 'derived' },
  { key: 'd.costPerHour', name: 'Fuel cost per hour', short: 'Cost/h', unit: '/h', min: 0, max: 50, precision: 2, category: 'derived' },
  { key: 'trip.km', name: 'Trip distance', short: 'Trip', unit: 'km', min: 0, max: 1000, precision: 1, quantity: 'distance', category: 'trip' },
  { key: 'trip.fuel', name: 'Trip fuel used', short: 'Trip fuel', unit: 'L', min: 0, max: 100, precision: 2, category: 'trip' },
  { key: 'trip.econ', name: 'Trip average economy', short: 'Trip avg', unit: 'km/L', min: 0, max: 25, precision: 1, quantity: 'econ', category: 'trip' },
  { key: 'trip.avgSpeed', name: 'Trip average speed', short: 'Avg speed', unit: 'km/h', min: 0, max: 150, precision: 0, quantity: 'speed', category: 'trip' },
  { key: 'd.econ5', name: 'Average economy (last 5 min)', short: '5-min avg', unit: 'km/L', min: 0, max: 25, precision: 1, quantity: 'econ', category: 'derived' },
  { key: 'life.econ', name: 'Overall average economy', short: 'Overall avg', unit: 'km/L', min: 0, max: 25, precision: 1, quantity: 'econ', category: 'trip' },
  { key: 'life.km', name: 'Total tracked distance', short: 'Total dist', unit: 'km', min: 0, max: 1e6, precision: 0, quantity: 'distance', category: 'trip' },
  { key: 'life.fuel', name: 'Total fuel used', short: 'Total fuel', unit: 'L', min: 0, max: 1e5, precision: 1, category: 'trip' },
  { key: 'trip.l100', name: 'Trip consumption', short: 'Trip L/100', unit: 'L/100km', min: 0, max: 30, precision: 1, category: 'trip' },
  { key: 'trip.cost', name: 'Trip fuel cost', short: 'Trip cost', unit: '', min: 0, max: 500, precision: 2, category: 'trip' },
  { key: 'trip.costKm', name: 'Fuel cost per km', short: 'Cost/km', unit: '/km', min: 0, max: 5, precision: 2, category: 'trip' },
  { key: 'trip.time', name: 'Trip time', short: 'Trip time', unit: 's', min: 0, max: 36000, precision: 0, category: 'trip' },
];
const DERIVED_MAP = new Map(DERIVED.map((d) => [d.key, d]));

const SHORT: Record<string, string> = {
  p0C: 'RPM', p0D: 'Speed', p05: 'Coolant', p0F: 'Intake air', p11: 'Throttle', p04: 'Load', p10: 'MAF', p0B: 'MAP', p0E: 'Timing', p2F: 'Fuel level',
  p06: 'STFT B1', p07: 'LTFT B1', p08: 'STFT B2', p09: 'LTFT B2', p46: 'Ambient', p5C: 'Oil temp', p42: 'ECU volts', p33: 'Baro', p3C: 'Cat B1', p3D: 'Cat B2', p49: 'Pedal', p44: 'Lambda cmd',
};

export function getMeta(key: string): Meta | undefined {
  const d = DERIVED_MAP.get(key);
  if (d) return d;
  if (key.startsWith('c.')) {
    const s = useSettings.getState();
    const vs = s.activeVehicle ? s.vehicles[s.activeVehicle] : null;
    const c = vs?.customPids.find((x) => `c.${x.id}` === key);
    if (!c) return undefined;
    return { key, name: c.name, short: c.name.replace(/\s*\(.*\)/, ''), unit: c.unit, min: c.min, max: c.max, precision: 0, quantity: c.quantity === 'temp' ? 'temp' : c.quantity === 'pressure' ? 'pressure' : undefined, category: 'custom' };
  }
  const o = OUTPUTS.get(key);
  if (!o) return undefined;
  return { key, name: o.name, short: SHORT[key] ?? o.name, unit: o.unit, min: o.min, max: o.max, precision: o.precision, quantity: o.quantity, category: o.category, label: o.label };
}

export const allDerivedKeys = () => DERIVED.map((d) => d.key);

/** Convert a raw value into display value & unit according to user units. */
export function display(meta: Meta, v: number | undefined, u: Units): { text: string; unit: string; value: number; min: number; max: number } {
  if (meta.quantity === 'econ') {
    const c = econ(v, u);
    const max = u.economy === 'l100' ? 30 : u.economy === 'mpg' ? 60 : 25;
    return { text: Number.isFinite(c.value) ? c.value.toFixed(1) : '—', unit: c.unit, value: c.value, min: 0, max };
  }
  if (v === undefined || !Number.isFinite(v)) {
    const c = convert(meta.min, meta.unit, meta.quantity as Quantity, u);
    return { text: '—', unit: c.unit, value: NaN, min: c.value, max: convert(meta.max, meta.unit, meta.quantity as Quantity, u).value };
  }
  if (meta.label) return { text: meta.label(v), unit: '', value: v, min: meta.min, max: meta.max };
  if (meta.key === 'trip.time') {
    const h = Math.floor(v / 3600), m = Math.floor((v % 3600) / 60);
    return { text: `${h}:${m.toString().padStart(2, '0')}`, unit: 'h', value: v, min: 0, max: meta.max };
  }
  const c = convert(v, meta.unit, meta.quantity as Quantity, u);
  const mn = convert(meta.min, meta.unit, meta.quantity as Quantity, u).value;
  const mx = convert(meta.max, meta.unit, meta.quantity as Quantity, u).value;
  let p = meta.precision;
  if (c.unit === 'psi' || c.unit === 'bar') p = c.unit === 'bar' ? 2 : 1;
  return { text: c.value.toFixed(p), unit: c.unit, value: c.value, min: mn, max: mx };
}
