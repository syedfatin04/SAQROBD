export type VehicleModelId = 'fj' | '4runner' | 'tacoma';

export interface VehicleProfile {
  id: VehicleModelId;
  name: string;
  tagline: string;
  years: string;
  engine: string;
  displacementL: number;
  cylinders: number;
  tankL: number;
  redline: number;
  /** wheel/tyre diameter in metres (for 3D wheel spin) */
  tyreDiameter: number;
  defaultColor: string;
  roofColor?: string;
  /** typical healthy operating ranges used for alerts */
  coolantMax: number;
  atfMax: number;
  gears: number[];
  finalDrive: number;
}

export const VEHICLES: Record<VehicleModelId, VehicleProfile> = {
  fj: {
    id: 'fj', name: 'FJ Cruiser', tagline: 'Retro-modern trail icon', years: '2007 – 2014 (GSJ15)', engine: '4.0 L 1GR-FE V6',
    displacementL: 4.0, cylinders: 6, tankL: 72, redline: 6000, tyreDiameter: 0.84, defaultColor: '#c4111c', roofColor: '#c4111c', coolantMax: 108, atfMax: 115,
    gears: [3.52, 2.042, 1.4, 1.0, 0.716], finalDrive: 3.727,
  },
  '4runner': {
    id: '4runner', name: '4Runner', tagline: 'Body-on-frame adventure SUV', years: '2010 – 2024 (N280, 5th gen)', engine: '4.0 L 1GR-FE V6',
    displacementL: 4.0, cylinders: 6, tankL: 87, redline: 6000, tyreDiameter: 0.84, defaultColor: '#a9adb3', coolantMax: 108, atfMax: 115,
    gears: [3.52, 2.042, 1.4, 1.0, 0.716], finalDrive: 3.727,
  },
  tacoma: {
    id: 'tacoma', name: 'Tacoma', tagline: 'Mid-size pickup legend', years: '2016 – 2023 (N300, 3rd gen)', engine: '3.5 L 2GR-FKS V6',
    displacementL: 3.5, cylinders: 6, tankL: 80, redline: 6200, tyreDiameter: 0.89, defaultColor: '#0b0b0d', coolantMax: 108, atfMax: 115,
    gears: [3.6, 2.09, 1.49, 1.0, 0.69, 0.58], finalDrive: 3.909,
  },
};

export const ENGINE_OPTIONS: Record<VehicleModelId, { engine: string; displacementL: number; redline: number }[]> = {
  fj: [{ engine: '4.0 L 1GR-FE V6', displacementL: 4.0, redline: 6000 }],
  '4runner': [
    { engine: '4.0 L 1GR-FE V6', displacementL: 4.0, redline: 6000 },
    { engine: '4.7 L 2UZ-FE V8 (4th gen)', displacementL: 4.7, redline: 5800 },
    { engine: '2.4 L T24A-FTS turbo (6th gen)', displacementL: 2.4, redline: 6000 },
  ],
  tacoma: [
    { engine: '3.5 L 2GR-FKS V6', displacementL: 3.5, redline: 6200 },
    { engine: '4.0 L 1GR-FE V6 (2nd gen)', displacementL: 4.0, redline: 6000 },
    { engine: '2.7 L 2TR-FE I4', displacementL: 2.7, redline: 5200 },
    { engine: '2.4 L T24A-FTS turbo (4th gen)', displacementL: 2.4, redline: 6000 },
  ],
};
