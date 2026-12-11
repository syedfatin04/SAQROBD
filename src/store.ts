import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { SavedAdapter } from './obd/transports/types';
import { TOYOTA_PRESETS, type CustomPid } from './obd/customPids';
import { VEHICLES, type VehicleModelId } from './vehicles';

/* ------------------------------------------------------------------ */
/* Live data (not persisted)                                           */
/* ------------------------------------------------------------------ */
export type ConnStatus = 'idle' | 'connecting' | 'initializing' | 'connected' | 'no-vehicle' | 'reconnecting' | 'error';

export interface Toast { id: number; level: 'info' | 'warn' | 'crit'; text: string; detail?: string; t: number }

interface LiveStore {
  values: Record<string, number>;
  status: ConnStatus;
  statusText: string;
  adapterName: string;
  adapterKind: string;
  protocol: string;
  elmVersion: string;
  vin: string;
  supported: number[];
  pollHz: number;
  demo: boolean;
  recording: boolean;
  mil: boolean;
  dtcCount: number;
  toasts: Toast[];
  setValues: (v: Record<string, number>) => void;
  set: (p: Partial<LiveStore>) => void;
  toast: (level: Toast['level'], text: string, detail?: string) => void;
  dismiss: (id: number) => void;
}

let toastId = 1;
export const useLive = create<LiveStore>((set) => ({
  values: {},
  status: 'idle',
  statusText: 'Not connected',
  adapterName: '',
  adapterKind: '',
  protocol: '',
  elmVersion: '',
  vin: '',
  supported: [],
  pollHz: 0,
  demo: false,
  recording: false,
  mil: false,
  dtcCount: 0,
  toasts: [],
  setValues: (v) => set((s) => ({ values: { ...s.values, ...v } })),
  set: (p) => set(p),
  toast: (level, text, detail) => {
    const id = toastId++;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, level, text, detail, t: Date.now() }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })), level === 'crit' ? 15000 : level === 'warn' ? 9000 : 5000);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}));

/** convenience selector hook for a single live value */
export const useValue = (key: string) => useLive((s) => s.values[key]);

/* ------------------------------------------------------------------ */
/* Settings (persisted to localStorage on the device)                  */
/* ------------------------------------------------------------------ */
export interface AlertConfig {
  coolantMax: number;
  atfMax: number;
  battMin: number;
  rpmMax: number;
  speedMax: number;
  rollMax: number;
  pitchMax: number;
  oilMax: number;
  iatMax: number;
  trimMax: number;
  enabled: boolean;
}

export interface VehicleSettings {
  nickname: string;
  year: string;
  engine: string;
  displacementL: number;
  redline: number;
  tankL: number;
  color: string;
  roofColor: string;
  odometerKm: number;
  fuelPrice: number;
  fuelCorrection: number;
  adapter?: SavedAdapter;
  protocol?: string;
  gaugeLayout: string[];
  customPids: CustomPid[];
  alerts: AlertConfig;
  serviceIntervals: { id: string; name: string; everyKm: number; lastKm: number }[];
  hasCustomModel?: boolean;
  dashTiles?: string[];
  /** last known tank level (fill-up, manual set or sender) — the fuel model counts down from here */
  tank?: TankRef;
  /** cumulative fuel burned while connected (from measured flow) */
  fuelTotals?: FuelTotals;
}

export interface TankRef { liters: number; odoKm: number; usedL: number; measuredKm: number; at: number; source: 'fill' | 'partial' | 'manual' | 'sensor'; idleL?: number }
export interface FuelTotals { l: number; km: number; idleL: number }

export interface Units {
  speed: 'kmh' | 'mph';
  temp: 'c' | 'f';
  pressure: 'kpa' | 'psi' | 'bar';
  economy: 'kml' | 'l100' | 'mpg';
}

export interface TiltSettings { pitchOffset: number; rollOffset: number; swap: boolean; invertPitch: boolean; invertRoll: boolean }

interface SettingsStore {
  activeVehicle: VehicleModelId | null;
  vehicles: Record<VehicleModelId, VehicleSettings>;
  units: Units;
  autoConnect: boolean;
  keepAwake: boolean;
  voice: boolean;
  sounds: boolean;
  multiPid: boolean;
  fastResponses: boolean;
  showAllBle: boolean;
  tilt: TiltSettings;
  uiScale: number;
  autoChase: boolean;
  /** lighter 3D for slow head units: lower resolution, no anti-aliasing, no exhaust/roadside detail */
  lowPower3d: boolean;
  /** also show warnings in the Android notification shade while the app is in the background */
  systemNotifications: boolean;
  /** one-time switch to silent alerts */
  silentAlertsV1?: boolean;
  setActive: (v: VehicleModelId | null) => void;
  updateVehicle: (v: VehicleModelId, p: Partial<VehicleSettings>) => void;
  set: (p: Partial<Omit<SettingsStore, 'set' | 'setActive' | 'updateVehicle'>>) => void;
}

export const DEFAULT_DASH_TILES = ['p11', 'p04', 'p0F', 'p0E', 'p2F', 'd.range', 'trip.km', 'd.boost'];
export const DEFAULT_LAYOUT = ['p0C', 'p0D', 'p05', 'd.batt', 'd.boost', 'p11', 'p04', 'p0F', 'p0E', 'p10', 'd.instEcon', 'p2F'];

function defaultVehicle(id: VehicleModelId): VehicleSettings {
  const p = VEHICLES[id];
  return {
    nickname: p.name,
    year: '',
    engine: p.engine,
    displacementL: p.displacementL,
    redline: p.redline,
    tankL: p.tankL,
    color: p.defaultColor,
    roofColor: p.roofColor ?? p.defaultColor,
    odometerKm: 0,
    fuelPrice: 0,
    fuelCorrection: 1,
    gaugeLayout: DEFAULT_LAYOUT,
    customPids: TOYOTA_PRESETS.map((c) => ({ ...c })),
    alerts: { coolantMax: p.coolantMax, atfMax: p.atfMax, battMin: 11.8, rpmMax: p.redline - 200, speedMax: 0, rollMax: 30, pitchMax: 35, oilMax: 130, iatMax: 65, trimMax: 25, enabled: true },
    serviceIntervals: [
      { id: 'oil', name: 'Engine oil & filter', everyKm: 8000, lastKm: 0 },
      { id: 'rot', name: 'Tyre rotation', everyKm: 8000, lastKm: 0 },
      { id: 'air', name: 'Engine air filter', everyKm: 30000, lastKm: 0 },
      { id: 'atf', name: 'Transmission fluid', everyKm: 96000, lastKm: 0 },
      { id: 'diff', name: 'Differential & transfer oil', everyKm: 48000, lastKm: 0 },
      { id: 'cool', name: 'Coolant', everyKm: 160000, lastKm: 0 },
      { id: 'plug', name: 'Spark plugs', everyKm: 190000, lastKm: 0 },
    ],
  };
}

export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      activeVehicle: null,
      vehicles: { fj: defaultVehicle('fj'), '4runner': defaultVehicle('4runner'), tacoma: defaultVehicle('tacoma') },
      units: { speed: 'kmh', temp: 'c', pressure: 'kpa', economy: 'kml' },
      autoConnect: true,
      keepAwake: true,
      voice: false,
      sounds: false,
      silentAlertsV1: true,
      systemNotifications: false,
      multiPid: true,
      fastResponses: true,
      showAllBle: false,
      tilt: { pitchOffset: 0, rollOffset: 0, swap: false, invertPitch: false, invertRoll: false },
      uiScale: 1,
      autoChase: true,
      lowPower3d: false,
      setActive: (v) => set({ activeVehicle: v }),
      updateVehicle: (v, p) => set((s) => ({ vehicles: { ...s.vehicles, [v]: { ...s.vehicles[v], ...p } } })),
      set: (p) => set(p),
    }),
    {
      name: 'redline-obd-settings',
      version: 1,
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<SettingsStore>;
        const vehicles = { ...current.vehicles };
        for (const id of Object.keys(vehicles) as VehicleModelId[]) {
          const saved = p.vehicles?.[id];
          if (saved) {
            // keep new preset PIDs that older saves don't know about
            const ids = new Set(saved.customPids?.map((c) => c.id));
            const customPids = [...(saved.customPids ?? []), ...vehicles[id].customPids.filter((c) => !ids.has(c.id))];
            vehicles[id] = { ...vehicles[id], ...saved, customPids, alerts: { ...vehicles[id].alerts, ...saved.alerts } };
            // the Tacoma model is now built after the owner's gloss-black truck: move the old grey default to black
            if (id === 'tacoma' && saved.color === '#6d6f73') vehicles[id].color = '#0b0b0d';
            // FJ & 4Runner are now modelled after the owner's trucks (red-roof red FJ, silver 4Runner): move untouched defaults
            if (id === 'fj' && saved.color === '#b3121d' && saved.roofColor === '#f2f2f2') { vehicles[id].color = '#c4111c'; vehicles[id].roofColor = '#c4111c'; }
            if (id === '4runner' && saved.color === '#34373e') vehicles[id].color = '#a9adb3';
          }
        }
        // alerts are silent pop-ups + notifications now: switch off old beeps / voice once
        const silent = p.silentAlertsV1 ? {} : { sounds: false, voice: false, silentAlertsV1: true };
        return { ...current, ...p, ...silent, vehicles, units: { ...current.units, ...p.units }, tilt: { ...current.tilt, ...p.tilt } };
      },
    },
  ),
);

export const activeSettings = () => {
  const s = useSettings.getState();
  return s.activeVehicle ? s.vehicles[s.activeVehicle] : null;
};
