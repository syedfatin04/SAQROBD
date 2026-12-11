/**
 * Local persistence on the device (IndexedDB). Nothing is sent to a server:
 * Vercel only serves the static app; your data lives in this browser's storage.
 */
import { get, set, del, keys, createStore } from 'idb-keyval';
import type { VehicleModelId } from '../vehicles';
import type { Dtc } from '../obd/dtc';

const db = createStore('redline-obd', 'data');

export interface Trip {
  id: string;
  vehicle: VehicleModelId;
  start: number;
  end: number;
  distanceKm: number;
  fuelL: number;
  durationS: number;
  idleS: number;
  maxSpeed: number;
  maxRpm: number;
  maxCoolant: number;
  hardBrakes: number;
  hardAccels: number;
  /** downsampled speed trace (one per ~5 s) */
  trace?: number[];
}

export interface FillUp { id: string; vehicle: VehicleModelId; date: number; odometerKm: number; liters: number; pricePerL: number; full: boolean; note?: string; estimatedL?: number }

export interface ScanRecord { id: string; vehicle: VehicleModelId; date: number; dtcs: Dtc[]; cleared?: boolean }

export interface PerfRun { id: string; vehicle: VehicleModelId; date: number; kind: string; seconds: number; distanceM?: number }

export interface Lifetime { distanceKm: number; fuelL: number; engineHours: number; trips: number }

const listKey = (kind: string, v: VehicleModelId) => `${kind}:${v}`;

async function getList<T>(kind: string, v: VehicleModelId): Promise<T[]> {
  return ((await get(listKey(kind, v), db)) as T[] | undefined) ?? [];
}
async function setList<T>(kind: string, v: VehicleModelId, list: T[]) {
  await set(listKey(kind, v), list, db);
}

export const storage = {
  trips: (v: VehicleModelId) => getList<Trip>('trips', v),
  async saveTrip(t: Trip) {
    const list = await getList<Trip>('trips', t.vehicle);
    const i = list.findIndex((x) => x.id === t.id);
    if (i >= 0) list[i] = t; else list.unshift(t);
    await setList('trips', t.vehicle, list.slice(0, 2000));
  },
  async deleteTrip(v: VehicleModelId, id: string) {
    await setList('trips', v, (await getList<Trip>('trips', v)).filter((x) => x.id !== id));
  },
  fillups: (v: VehicleModelId) => getList<FillUp>('fillups', v),
  async saveFillup(f: FillUp) {
    const list = (await getList<FillUp>('fillups', f.vehicle)).filter((x) => x.id !== f.id);
    list.push(f);
    list.sort((a, b) => b.date - a.date);
    await setList('fillups', f.vehicle, list);
  },
  async deleteFillup(v: VehicleModelId, id: string) {
    await setList('fillups', v, (await getList<FillUp>('fillups', v)).filter((x) => x.id !== id));
  },
  scans: (v: VehicleModelId) => getList<ScanRecord>('scans', v),
  async saveScan(s: ScanRecord) {
    const list = await getList<ScanRecord>('scans', s.vehicle);
    list.unshift(s);
    await setList('scans', s.vehicle, list.slice(0, 200));
  },
  perf: (v: VehicleModelId) => getList<PerfRun>('perf', v),
  async savePerf(p: PerfRun) {
    const list = await getList<PerfRun>('perf', p.vehicle);
    list.unshift(p);
    await setList('perf', p.vehicle, list.slice(0, 300));
  },
  async lifetime(v: VehicleModelId): Promise<Lifetime> {
    return ((await get(`life:${v}`, db)) as Lifetime | undefined) ?? { distanceKm: 0, fuelL: 0, engineHours: 0, trips: 0 };
  },
  async addLifetime(v: VehicleModelId, d: Partial<Lifetime>) {
    const l = await storage.lifetime(v);
    const n: Lifetime = {
      distanceKm: l.distanceKm + (d.distanceKm ?? 0), fuelL: l.fuelL + (d.fuelL ?? 0),
      engineHours: l.engineHours + (d.engineHours ?? 0), trips: l.trips + (d.trips ?? 0),
    };
    await set(`life:${v}`, n, db);
    return n;
  },
  async setModel(v: VehicleModelId, blob: Blob | null) {
    if (blob) await set(`model:${v}`, blob, db); else await del(`model:${v}`, db);
  },
  getModel: (v: VehicleModelId) => get(`model:${v}`, db) as Promise<Blob | undefined>,
  async activeTrip(): Promise<Trip | undefined> { return get('activeTrip', db); },
  async setActiveTrip(t: Trip | null) { if (t) await set('activeTrip', t, db); else await del('activeTrip', db); },

  /** Full backup as JSON (models excluded) */
  async exportAll(): Promise<string> {
    const out: Record<string, unknown> = {};
    for (const k of await keys(db)) {
      if (String(k).startsWith('model:')) continue;
      out[String(k)] = await get(k, db);
    }
    out['__settings'] = localStorage.getItem('redline-obd-settings');
    return JSON.stringify({ app: 'saqr-obd', version: 1, exported: new Date().toISOString(), data: out });
  },
  async importAll(json: string) {
    const parsed = JSON.parse(json);
    if (parsed.app !== 'saqr-obd' && parsed.app !== 'redline-obd') throw new Error('Not a SAQR OBD backup file');
    for (const [k, v] of Object.entries(parsed.data as Record<string, unknown>)) {
      if (k === '__settings') { if (typeof v === 'string') localStorage.setItem('redline-obd-settings', v); continue; }
      await set(k, v, db);
    }
  },
  async persist() {
    // Ask the browser not to evict our data under storage pressure.
    try { return await navigator.storage?.persist?.(); } catch { return false; }
  },
};

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
