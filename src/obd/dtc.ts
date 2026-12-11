import { Elm327, type EcuResponse } from './elm327';
import { describeDtc } from './dtcDb';
import { PIDS } from './pids';

export interface Dtc {
  code: string;
  description: string;
  known: boolean;
  status: 'stored' | 'pending' | 'permanent' | 'active' | 'history';
  module: string;
  raw?: string;
}

export interface ModuleDef {
  id: string;
  name: string;
  tx: string;
  rx: string;
  /** Extra notes */
  note?: string;
}

/** Toyota 11-bit CAN diagnostic addresses. Not every vehicle has every module. */
export const TOYOTA_MODULES: ModuleDef[] = [
  { id: 'ecm', name: 'Engine (ECM)', tx: '7E0', rx: '7E8' },
  { id: 'tcm', name: 'Transmission (ECT)', tx: '7E1', rx: '7E9' },
  { id: 'abs', name: 'ABS / VSC / TRAC / A-TRAC', tx: '7B0', rx: '7B8' },
  { id: 'srs', name: 'SRS Airbag', tx: '780', rx: '788' },
  { id: 'meter', name: 'Combination meter', tx: '7C0', rx: '7C8' },
  { id: 'hvac', name: 'Air conditioning', tx: '7C4', rx: '7CC' },
  { id: 'eps', name: 'Electric power steering', tx: '7A1', rx: '7A9', note: '2024+ Tacoma / 6th gen 4Runner' },
  { id: 'hv', name: 'Hybrid control (i-FORCE MAX)', tx: '7E2', rx: '7EA', note: 'Hybrid models only' },
];

export function decodeDtc(b1: number, b2: number): string {
  const sys = 'PCBU'[b1 >> 6];
  const d1 = (b1 >> 4) & 0x03;
  const rest = (((b1 & 0x0f) << 8) | b2).toString(16).toUpperCase().padStart(3, '0');
  return `${sys}${d1}${rest}`;
}

function mk(code: string, status: Dtc['status'], module: string): Dtc {
  const d = describeDtc(code);
  return { code, description: d.text, known: d.known, status, module };
}

/** Parse a Mode 03/07/0A response. */
export function parseObdDtcs(responses: EcuResponse[], isCan: boolean, status: Dtc['status'], moduleName: (hdr: string) => string): Dtc[] {
  const out: Dtc[] = [];
  const seen = new Set<string>();
  for (const r of responses) {
    const bytes = r.data.slice(isCan ? 2 : 1);
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      if (bytes[i] === 0 && bytes[i + 1] === 0) continue;
      const code = decodeDtc(bytes[i], bytes[i + 1]);
      const key = r.header + code;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(mk(code, status, moduleName(r.header)));
    }
  }
  return out;
}

export const ecuName = (hdr: string) => {
  const m = TOYOTA_MODULES.find((x) => x.rx === hdr);
  if (m) return m.name;
  if (hdr === 'ECU') return 'Engine / OBD';
  if (/^18DAF1/.test(hdr)) return `ECU ${hdr.slice(6)}`;
  return `ECU ${hdr}`;
};

export async function readObdCodes(elm: Elm327): Promise<Dtc[]> {
  await elm.resetHeader();
  const all: Dtc[] = [];
  const modes: [string, Dtc['status']][] = [['03', 'stored'], ['07', 'pending'], ['0A', 'permanent']];
  for (const [mode, status] of modes) {
    try {
      const r = await elm.request(mode, 6000);
      all.push(...parseObdDtcs(r.ok, elm.isCan, status, ecuName));
    } catch { /* ignore */ }
  }
  return all;
}

export async function clearObdCodes(elm: Elm327): Promise<boolean> {
  await elm.resetHeader();
  const r = await elm.request('04', 8000);
  return r.ok.length > 0;
}

export interface ModuleScanResult {
  module: ModuleDef;
  responded: boolean;
  protocol?: 'UDS' | 'KWP' | 'OBD';
  dtcs: Dtc[];
  error?: string;
}

/** Enhanced scan of one module (CAN only). Tries UDS 19 02, KWP 18, KWP 13 and OBD 03. */
export async function scanModule(elm: Elm327, m: ModuleDef): Promise<ModuleScanResult> {
  if (!elm.isCan) return { module: m, responded: false, dtcs: [], error: 'Enhanced scan requires a CAN vehicle' };
  const res: ModuleScanResult = { module: m, responded: false, dtcs: [] };
  try {
    await elm.setHeader(m.tx, m.rx);
    // 1) UDS ReadDTCInformation – reportDTCByStatusMask
    let r = await elm.request('1902AF', 3000);
    if (r.ok.length) {
      res.responded = true; res.protocol = 'UDS';
      const d = r.ok[0].data; // 59 02 availMask [DTC(3) status(1)]*
      for (let i = 3; i + 3 < d.length; i += 4) {
        const code = decodeDtc(d[i], d[i + 1]);
        const ft = d[i + 2];
        const st = d[i + 3];
        if (!d[i] && !d[i + 1]) continue;
        const status: Dtc['status'] = st & 0x01 ? 'active' : st & 0x08 ? 'stored' : st & 0x04 ? 'pending' : 'history';
        const dtc = mk(code, status, m.name);
        if (ft) dtc.code = `${code}-${ft.toString(16).toUpperCase().padStart(2, '0')}`;
        res.dtcs.push(dtc);
      }
      return res;
    }
    if (r.negative.length) res.responded = true;
    // 2) KWP2000 ReadDTCByStatus (Toyota)
    r = await elm.request('1800FF00', 3000);
    if (r.ok.length) {
      res.responded = true; res.protocol = 'KWP';
      const d = r.ok[0].data; // 58 count [DTC(2) status(1)]*
      for (let i = 2; i + 2 < d.length; i += 3) {
        if (!d[i] && !d[i + 1]) continue;
        const st = d[i + 2];
        res.dtcs.push(mk(decodeDtc(d[i], d[i + 1]), st & 0x40 ? 'active' : 'stored', m.name));
      }
      return res;
    }
    if (r.negative.length) res.responded = true;
    // 3) KWP ReadDiagnosticTroubleCodes
    r = await elm.request('13', 3000);
    if (r.ok.length) {
      res.responded = true; res.protocol = 'KWP';
      const d = r.ok[0].data; // 53 count [DTC(2)]*
      for (let i = 2; i + 1 < d.length; i += 2) {
        if (!d[i] && !d[i + 1]) continue;
        res.dtcs.push(mk(decodeDtc(d[i], d[i + 1]), 'stored', m.name));
      }
      return res;
    }
    if (r.negative.length) res.responded = true;
    // 4) OBD mode 03 addressed to module (works on many Toyota ABS/SRS units)
    r = await elm.request('03', 3000);
    if (r.ok.length) {
      res.responded = true; res.protocol = 'OBD';
      res.dtcs.push(...parseObdDtcs(r.ok, true, 'stored', () => m.name));
      try {
        const p = await elm.request('07', 3000);
        res.dtcs.push(...parseObdDtcs(p.ok, true, 'pending', () => m.name));
      } catch { /* ignore */ }
    }
    if (!res.responded) res.error = 'No response';
  } catch (e) {
    res.error = (e as Error).message;
  } finally {
    await elm.resetHeader().catch(() => {});
  }
  return res;
}

export async function clearModule(elm: Elm327, m: ModuleDef): Promise<boolean> {
  try {
    await elm.setHeader(m.tx, m.rx);
    for (const cmd of ['14FFFFFF', '14FF00', '04']) {
      const r = await elm.request(cmd, 5000);
      if (r.ok.length) return true;
    }
    return false;
  } finally {
    await elm.resetHeader().catch(() => {});
  }
}

export interface Monitor { name: string; available: boolean; complete: boolean }
export interface Readiness { mil: boolean; dtcCount: number; ignition: 'spark' | 'compression'; monitors: Monitor[] }

export function parseReadiness(d: number[]): Readiness {
  // d = [A, B, C, D]
  const [A, B, C, D] = d;
  const compression = !!(B & 0x08);
  const monitors: Monitor[] = [
    { name: 'Misfire', available: !!(B & 0x01), complete: !(B & 0x10) },
    { name: 'Fuel system', available: !!(B & 0x02), complete: !(B & 0x20) },
    { name: 'Components', available: !!(B & 0x04), complete: !(B & 0x40) },
  ];
  const names = compression
    ? ['NMHC catalyst', 'NOx/SCR monitor', '—', 'Boost pressure', '—', 'Exhaust gas sensor', 'PM filter', 'EGR/VVT system']
    : ['Catalyst', 'Heated catalyst', 'Evaporative system', 'Secondary air system', 'A/C refrigerant', 'Oxygen sensor', 'Oxygen sensor heater', 'EGR / VVT system'];
  names.forEach((n, i) => {
    if (n === '—') return;
    monitors.push({ name: n, available: !!(C & (1 << i)), complete: !(D & (1 << i)) });
  });
  return { mil: !!(A & 0x80), dtcCount: A & 0x7f, ignition: compression ? 'compression' : 'spark', monitors };
}

export async function readReadiness(elm: Elm327): Promise<Readiness | null> {
  await elm.resetHeader();
  const r = await elm.request('0101', 4000);
  const ecm = r.ok.find((x) => x.header === '7E8' || x.header === 'ECU' || x.header.endsWith('10')) ?? r.ok[0];
  if (!ecm) return null;
  return parseReadiness(ecm.data.slice(2, 6));
}

export interface FreezeFrame { dtc: string | null; values: { key: string; name: string; value: number; unit: string; label?: string }[] }

export async function readFreezeFrame(elm: Elm327): Promise<FreezeFrame> {
  await elm.resetHeader();
  const ff: FreezeFrame = { dtc: null, values: [] };
  const r = await elm.request('020200', 4000);
  const d = r.ok[0]?.data;
  if (d && d.length >= 5 && (d[3] || d[4])) ff.dtc = decodeDtc(d[3], d[4]);
  if (!ff.dtc) return ff;
  for (const pid of [0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0b, 0x0c, 0x0d, 0x0e, 0x0f, 0x10, 0x11, 0x1f, 0x42, 0x46]) {
    const def = PIDS.get(pid)!;
    try {
      const pr = await elm.request(`02${pid.toString(16).padStart(2, '0').toUpperCase()}00`, 2500);
      const pd = pr.ok[0]?.data;
      if (!pd || pd[1] !== pid) continue;
      const bytes = pd.slice(3);
      for (const o of def.outputs) {
        const v = o.fn(bytes);
        if (v !== null && Number.isFinite(v)) ff.values.push({ key: o.key, name: o.name, value: v, unit: o.unit, label: o.label?.(v) });
      }
    } catch { /* skip */ }
  }
  return ff;
}

export interface VehicleInfo { vin?: string; calIds?: string[]; ecuName?: string; cvn?: string[] }

function ascii(bytes: number[]) {
  return bytes.filter((b) => b >= 0x20 && b < 0x7f).map((b) => String.fromCharCode(b)).join('').trim();
}

export async function readVehicleInfo(elm: Elm327): Promise<VehicleInfo> {
  await elm.resetHeader();
  const info: VehicleInfo = {};
  const grab = async (cmd: string) => {
    const r = await elm.request(cmd, 5000);
    if (!r.ok.length) return null;
    if (elm.isCan) return r.ok.find((x) => x.header === '7E8') ?? r.ok[0];
    // legacy: concat each line minus [49 PID seq]
    return { header: 'ECU', data: [0x49, parseInt(cmd.slice(2), 16), 1, ...r.ok.flatMap((x) => x.data.slice(3))] };
  };
  try {
    const v = await grab('0902');
    if (v) info.vin = ascii(v.data.slice(3)).replace(/[^A-HJ-NPR-Z0-9]/g, '').slice(-17);
  } catch { /* ignore */ }
  try {
    const c = await grab('0904');
    if (c) {
      const raw = c.data.slice(3);
      info.calIds = [];
      for (let i = 0; i < raw.length; i += 16) { const s = ascii(raw.slice(i, i + 16)); if (s) info.calIds.push(s); }
    }
  } catch { /* ignore */ }
  try {
    const n = await grab('090A');
    if (n) info.ecuName = ascii(n.data.slice(3)).replace(/\0/g, '');
  } catch { /* ignore */ }
  return info;
}
