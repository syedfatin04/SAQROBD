/**
 * SAE J1979 / ISO 15031-5 Service 01 PID definitions.
 * Values are decoded into metric base units (°C, km/h, kPa, g/s, L/h, V, %).
 */
export type Category = 'engine' | 'fuel' | 'air' | 'temp' | 'oxygen' | 'emissions' | 'electrical' | 'drivetrain' | 'diagnostic' | 'custom';

export type Quantity = 'temp' | 'speed' | 'pressure' | 'distance' | 'flow' | 'none';

export interface Output {
  key: string;
  name: string;
  unit: string;
  min: number;
  max: number;
  precision: number;
  quantity?: Quantity;
  fn: (b: number[]) => number | null;
  /** optional enum label formatter */
  label?: (v: number) => string;
}

export interface PidDef {
  pid: number;
  bytes: number;
  category: Category;
  outputs: Output[];
}

const A = (b: number[]) => b[0];
const AB = (b: number[]) => b[0] * 256 + b[1];
const CD = (b: number[]) => b[2] * 256 + b[3];
const BC = (b: number[]) => b[1] * 256 + b[2];
const pct = (x: number) => (x * 100) / 255;
const trim = (x: number) => ((x - 128) * 100) / 128;
const s16 = (x: number) => (x > 32767 ? x - 65536 : x);

const hex = (n: number) => n.toString(16).toUpperCase().padStart(2, '0');
export const pidKey = (pid: number, sub?: string) => `p${hex(pid)}${sub ? '.' + sub : ''}`;

function single(pid: number, bytes: number, category: Category, name: string, unit: string, min: number, max: number, precision: number, fn: Output['fn'], quantity?: Quantity, label?: Output['label']): PidDef {
  return { pid, bytes, category, outputs: [{ key: pidKey(pid), name, unit, min, max, precision, fn, quantity, label }] };
}

const FUEL_SYS: Record<number, string> = {
  0: 'Off', 1: 'Open loop (cold)', 2: 'Closed loop', 4: 'Open loop (load/decel)', 8: 'Open loop (fault)', 16: 'Closed loop (fault)',
};
const FUEL_TYPES = ['N/A', 'Gasoline', 'Methanol', 'Ethanol', 'Diesel', 'LPG', 'CNG', 'Propane', 'Electric', 'Bifuel gasoline', 'Bifuel methanol', 'Bifuel ethanol', 'Bifuel LPG', 'Bifuel CNG', 'Bifuel propane', 'Bifuel electric', 'Bifuel elec/combustion', 'Hybrid gasoline', 'Hybrid ethanol', 'Hybrid diesel', 'Hybrid electric', 'Hybrid elec/combustion', 'Hybrid regenerative', 'Bifuel diesel'];
export const OBD_STANDARDS: Record<number, string> = {
  1: 'OBD-II (CARB)', 2: 'OBD (EPA)', 3: 'OBD and OBD-II', 4: 'OBD-I', 5: 'Not OBD compliant', 6: 'EOBD (Europe)', 7: 'EOBD and OBD-II', 8: 'EOBD and OBD', 9: 'EOBD, OBD and OBD II', 10: 'JOBD (Japan)', 11: 'JOBD and OBD II', 12: 'JOBD and EOBD', 13: 'JOBD, EOBD, and OBD II', 17: 'EMD', 18: 'EMD+', 19: 'HD OBD-C', 20: 'HD OBD', 21: 'WWH OBD', 23: 'HD EOBD-I', 24: 'HD EOBD-I N', 25: 'HD EOBD-II', 26: 'HD EOBD-II N', 28: 'OBDBr-1', 29: 'OBDBr-2', 30: 'KOBD', 31: 'IOBD I', 32: 'IOBD II', 33: 'HD EOBD-IV',
};

const defs: PidDef[] = [
  { pid: 0x03, bytes: 2, category: 'fuel', outputs: [{ key: pidKey(3), name: 'Fuel system status', unit: '', min: 0, max: 16, precision: 0, fn: A, label: (v) => FUEL_SYS[v] ?? `0x${hex(v)}` }] },
  single(0x04, 1, 'engine', 'Calculated engine load', '%', 0, 100, 1, (b) => pct(A(b))),
  single(0x05, 1, 'temp', 'Coolant temperature', '°C', -40, 130, 0, (b) => A(b) - 40, 'temp'),
  single(0x06, 1, 'fuel', 'Short term fuel trim B1', '%', -25, 25, 1, (b) => trim(A(b))),
  single(0x07, 1, 'fuel', 'Long term fuel trim B1', '%', -25, 25, 1, (b) => trim(A(b))),
  single(0x08, 1, 'fuel', 'Short term fuel trim B2', '%', -25, 25, 1, (b) => trim(A(b))),
  single(0x09, 1, 'fuel', 'Long term fuel trim B2', '%', -25, 25, 1, (b) => trim(A(b))),
  single(0x0a, 1, 'fuel', 'Fuel pressure', 'kPa', 0, 765, 0, (b) => A(b) * 3, 'pressure'),
  single(0x0b, 1, 'air', 'Intake manifold pressure', 'kPa', 0, 255, 0, A, 'pressure'),
  single(0x0c, 2, 'engine', 'Engine RPM', 'rpm', 0, 8000, 0, (b) => AB(b) / 4),
  single(0x0d, 1, 'drivetrain', 'Vehicle speed', 'km/h', 0, 220, 0, A, 'speed'),
  single(0x0e, 1, 'engine', 'Timing advance', '°', -64, 64, 1, (b) => A(b) / 2 - 64),
  single(0x0f, 1, 'temp', 'Intake air temperature', '°C', -40, 100, 0, (b) => A(b) - 40, 'temp'),
  single(0x10, 2, 'air', 'Mass air flow', 'g/s', 0, 300, 2, (b) => AB(b) / 100, 'flow'),
  single(0x11, 1, 'engine', 'Throttle position', '%', 0, 100, 1, (b) => pct(A(b))),
  { pid: 0x1c, bytes: 1, category: 'diagnostic', outputs: [{ key: pidKey(0x1c), name: 'OBD standard', unit: '', min: 0, max: 255, precision: 0, fn: A, label: (v) => OBD_STANDARDS[v] ?? `${v}` }] },
  single(0x1f, 2, 'engine', 'Run time since start', 's', 0, 65535, 0, AB),
  single(0x21, 2, 'diagnostic', 'Distance with MIL on', 'km', 0, 65535, 0, AB, 'distance'),
  single(0x22, 2, 'fuel', 'Fuel rail pressure (rel.)', 'kPa', 0, 5177, 1, (b) => AB(b) * 0.079, 'pressure'),
  single(0x23, 2, 'fuel', 'Fuel rail gauge pressure', 'kPa', 0, 655350, 0, (b) => AB(b) * 10, 'pressure'),
  single(0x2c, 1, 'emissions', 'Commanded EGR', '%', 0, 100, 1, (b) => pct(A(b))),
  single(0x2d, 1, 'emissions', 'EGR error', '%', -100, 100, 1, (b) => trim(A(b))),
  single(0x2e, 1, 'emissions', 'Commanded EVAP purge', '%', 0, 100, 1, (b) => pct(A(b))),
  single(0x2f, 1, 'fuel', 'Fuel tank level', '%', 0, 100, 1, (b) => pct(A(b))),
  single(0x30, 1, 'diagnostic', 'Warm-ups since codes cleared', '', 0, 255, 0, A),
  single(0x31, 2, 'diagnostic', 'Distance since codes cleared', 'km', 0, 65535, 0, AB, 'distance'),
  single(0x32, 2, 'emissions', 'EVAP vapor pressure', 'Pa', -8192, 8192, 1, (b) => s16(AB(b)) / 4),
  single(0x33, 1, 'air', 'Barometric pressure', 'kPa', 0, 255, 0, A, 'pressure'),
  single(0x3c, 2, 'temp', 'Catalyst temp B1S1', '°C', -40, 1000, 0, (b) => AB(b) / 10 - 40, 'temp'),
  single(0x3d, 2, 'temp', 'Catalyst temp B2S1', '°C', -40, 1000, 0, (b) => AB(b) / 10 - 40, 'temp'),
  single(0x3e, 2, 'temp', 'Catalyst temp B1S2', '°C', -40, 1000, 0, (b) => AB(b) / 10 - 40, 'temp'),
  single(0x3f, 2, 'temp', 'Catalyst temp B2S2', '°C', -40, 1000, 0, (b) => AB(b) / 10 - 40, 'temp'),
  single(0x42, 2, 'electrical', 'Control module voltage', 'V', 0, 18, 2, (b) => AB(b) / 1000),
  single(0x43, 2, 'engine', 'Absolute load', '%', 0, 200, 1, (b) => (AB(b) * 100) / 255),
  single(0x44, 2, 'fuel', 'Commanded air-fuel ratio (λ)', 'λ', 0.5, 1.5, 3, (b) => (AB(b) * 2) / 65536),
  single(0x45, 1, 'engine', 'Relative throttle position', '%', 0, 100, 1, (b) => pct(A(b))),
  single(0x46, 1, 'temp', 'Ambient air temperature', '°C', -40, 60, 0, (b) => A(b) - 40, 'temp'),
  single(0x47, 1, 'engine', 'Absolute throttle B', '%', 0, 100, 1, (b) => pct(A(b))),
  single(0x48, 1, 'engine', 'Absolute throttle C', '%', 0, 100, 1, (b) => pct(A(b))),
  single(0x49, 1, 'engine', 'Accelerator pedal D', '%', 0, 100, 1, (b) => pct(A(b))),
  single(0x4a, 1, 'engine', 'Accelerator pedal E', '%', 0, 100, 1, (b) => pct(A(b))),
  single(0x4b, 1, 'engine', 'Accelerator pedal F', '%', 0, 100, 1, (b) => pct(A(b))),
  single(0x4c, 1, 'engine', 'Commanded throttle actuator', '%', 0, 100, 1, (b) => pct(A(b))),
  single(0x4d, 2, 'diagnostic', 'Time run with MIL on', 'min', 0, 65535, 0, AB),
  single(0x4e, 2, 'diagnostic', 'Time since codes cleared', 'min', 0, 65535, 0, AB),
  { pid: 0x51, bytes: 1, category: 'fuel', outputs: [{ key: pidKey(0x51), name: 'Fuel type', unit: '', min: 0, max: 255, precision: 0, fn: A, label: (v) => FUEL_TYPES[v] ?? `${v}` }] },
  single(0x52, 1, 'fuel', 'Ethanol fuel %', '%', 0, 100, 1, (b) => pct(A(b))),
  single(0x53, 2, 'emissions', 'Abs. EVAP vapor pressure', 'kPa', 0, 330, 2, (b) => AB(b) / 200, 'pressure'),
  single(0x54, 2, 'emissions', 'EVAP vapor pressure (wide)', 'Pa', -32768, 32767, 0, (b) => s16(AB(b))),
  single(0x55, 2, 'oxygen', 'Short term secondary O2 trim B1', '%', -100, 100, 1, (b) => trim(A(b))),
  single(0x56, 2, 'oxygen', 'Long term secondary O2 trim B1', '%', -100, 100, 1, (b) => trim(A(b))),
  single(0x57, 2, 'oxygen', 'Short term secondary O2 trim B2', '%', -100, 100, 1, (b) => trim(A(b))),
  single(0x58, 2, 'oxygen', 'Long term secondary O2 trim B2', '%', -100, 100, 1, (b) => trim(A(b))),
  single(0x59, 2, 'fuel', 'Fuel rail absolute pressure', 'kPa', 0, 655350, 0, (b) => AB(b) * 10, 'pressure'),
  single(0x5a, 1, 'engine', 'Relative accelerator pedal', '%', 0, 100, 1, (b) => pct(A(b))),
  single(0x5b, 1, 'electrical', 'Hybrid battery remaining', '%', 0, 100, 1, (b) => pct(A(b))),
  single(0x5c, 1, 'temp', 'Engine oil temperature', '°C', -40, 160, 0, (b) => A(b) - 40, 'temp'),
  single(0x5d, 2, 'fuel', 'Fuel injection timing', '°', -210, 302, 1, (b) => AB(b) / 128 - 210),
  single(0x5e, 2, 'fuel', 'Engine fuel rate', 'L/h', 0, 100, 2, (b) => AB(b) / 20),
  single(0x61, 1, 'engine', 'Driver demand torque', '%', -125, 130, 0, (b) => A(b) - 125),
  single(0x62, 1, 'engine', 'Actual engine torque', '%', -125, 130, 0, (b) => A(b) - 125),
  single(0x63, 2, 'engine', 'Engine reference torque', 'Nm', 0, 65535, 0, AB),
  single(0x66, 5, 'air', 'MAF sensor A', 'g/s', 0, 300, 2, (b) => BC(b) / 32, 'flow'),
  single(0x67, 3, 'temp', 'Coolant temp sensor 1', '°C', -40, 130, 0, (b) => b[1] - 40, 'temp'),
  single(0x68, 7, 'temp', 'Intake air temp sensor 1', '°C', -40, 100, 0, (b) => b[1] - 40, 'temp'),
  single(0x6c, 5, 'engine', 'Commanded throttle (rel.)', '%', 0, 100, 1, (b) => pct(b[1])),
  single(0x6f, 3, 'air', 'Turbo compressor inlet pressure', 'kPa', 0, 255, 0, (b) => b[1], 'pressure'),
  single(0x70, 10, 'air', 'Commanded boost pressure', 'kPa', 0, 400, 1, (b) => BC(b) * 0.03125, 'pressure'),
  single(0x73, 5, 'air', 'Exhaust pressure', 'kPa', 0, 655, 1, (b) => BC(b) * 0.01, 'pressure'),
  single(0x74, 5, 'air', 'Turbocharger RPM', 'rpm', 0, 250000, 0, (b) => BC(b) * 10),
  single(0x77, 5, 'temp', 'Charge air cooler temp', '°C', -40, 200, 0, (b) => b[1] - 40, 'temp'),
  single(0x78, 9, 'temp', 'Exhaust gas temp B1S1', '°C', -40, 1100, 0, (b) => BC(b) / 10 - 40, 'temp'),
  single(0x79, 9, 'temp', 'Exhaust gas temp B2S1', '°C', -40, 1100, 0, (b) => BC(b) / 10 - 40, 'temp'),
  single(0x7f, 13, 'engine', 'Total engine run time', 'h', 0, 1e6, 1, (b) => ((b[1] << 24) + (b[2] << 16) + (b[3] << 8) + b[4]) / 3600),
  single(0x84, 1, 'temp', 'Manifold surface temp', '°C', -40, 200, 0, (b) => A(b) - 40, 'temp'),
  single(0x8e, 1, 'engine', 'Engine friction torque', '%', -125, 130, 0, (b) => A(b) - 125),
  single(0xa2, 2, 'fuel', 'Cylinder fuel rate', 'mg/st', 0, 2048, 1, (b) => AB(b) / 32),
  {
    pid: 0xa4, bytes: 4, category: 'drivetrain', outputs: [
      { key: pidKey(0xa4, 'gear'), name: 'Transmission gear', unit: '', min: 0, max: 10, precision: 0, fn: (b) => (b[1] >> 4) & 0x0f, label: (v) => (v === 0 ? 'N' : `${v}`) },
      { key: pidKey(0xa4, 'ratio'), name: 'Transmission gear ratio', unit: ':1', min: 0, max: 10, precision: 3, fn: (b) => CD(b) / 1000 },
    ],
  },
  single(0xa6, 4, 'drivetrain', 'Odometer (ECU)', 'km', 0, 2e6, 1, (b) => ((b[0] * 2 ** 24) + (b[1] << 16) + (b[2] << 8) + b[3]) / 10, 'distance'),
];

// Narrowband O2 sensors 0x14-0x1B
for (let i = 0; i < 8; i++) {
  const pid = 0x14 + i;
  const bank = i < 4 ? 1 : 2, sensor = (i % 4) + 1;
  defs.push({
    pid, bytes: 2, category: 'oxygen', outputs: [
      { key: pidKey(pid, 'v'), name: `O2 B${bank}S${sensor} voltage`, unit: 'V', min: 0, max: 1.275, precision: 3, fn: (b) => b[0] / 200 },
      { key: pidKey(pid, 't'), name: `O2 B${bank}S${sensor} fuel trim`, unit: '%', min: -100, max: 100, precision: 1, fn: (b) => (b[1] === 0xff ? null : trim(b[1])) },
    ],
  });
}
// Wideband O2 (A/F) sensors: voltage 0x24-0x2B, current 0x34-0x3B
for (let i = 0; i < 8; i++) {
  const bank = i < 4 ? 1 : 2, sensor = (i % 4) + 1;
  defs.push({
    pid: 0x24 + i, bytes: 4, category: 'oxygen', outputs: [
      { key: pidKey(0x24 + i, 'l'), name: `A/F B${bank}S${sensor} lambda`, unit: 'λ', min: 0, max: 2, precision: 3, fn: (b) => (AB(b) * 2) / 65536 },
      { key: pidKey(0x24 + i, 'v'), name: `A/F B${bank}S${sensor} voltage`, unit: 'V', min: 0, max: 8, precision: 3, fn: (b) => (CD(b) * 8) / 65536 },
    ],
  });
  defs.push({
    pid: 0x34 + i, bytes: 4, category: 'oxygen', outputs: [
      { key: pidKey(0x34 + i, 'l'), name: `A/F B${bank}S${sensor} lambda (I)`, unit: 'λ', min: 0, max: 2, precision: 3, fn: (b) => (AB(b) * 2) / 65536 },
      { key: pidKey(0x34 + i, 'ma'), name: `A/F B${bank}S${sensor} current`, unit: 'mA', min: -128, max: 128, precision: 2, fn: (b) => CD(b) / 256 - 128 },
    ],
  });
}

export const PIDS: Map<number, PidDef> = new Map(defs.map((d) => [d.pid, d]));

/** All outputs indexed by key */
export const OUTPUTS: Map<string, Output & { pid: number; category: Category }> = new Map();
for (const d of defs) for (const o of d.outputs) OUTPUTS.set(o.key, { ...o, pid: d.pid, category: d.category });

/** PIDs to poll on every cycle (if supported) */
export const FAST_PIDS = [0x0c, 0x0d, 0x11, 0x04, 0x10, 0x0b, 0x5e, 0xa4];
/** PIDs that never change during a drive — read once */
export const STATIC_PIDS = [0x1c, 0x51, 0x63, 0x30, 0x31, 0x21, 0x4d, 0x4e, 0xa6];
/** Bitmask PIDs */
export const SUPPORT_PIDS = [0x00, 0x20, 0x40, 0x60, 0x80, 0xa0, 0xc0];

export function decodeSupportMask(base: number, bytes: number[]): number[] {
  const res: number[] = [];
  for (let i = 0; i < 32; i++) {
    const byte = bytes[i >> 3] ?? 0;
    if (byte & (0x80 >> (i & 7))) res.push(base + i + 1);
  }
  return res;
}

export const CATEGORY_LABEL: Record<Category, string> = {
  engine: 'Engine', fuel: 'Fuel', air: 'Air & Boost', temp: 'Temperatures', oxygen: 'Oxygen / A/F', emissions: 'Emissions', electrical: 'Electrical', drivetrain: 'Drivetrain', diagnostic: 'Diagnostic counters', custom: 'Toyota enhanced',
};
