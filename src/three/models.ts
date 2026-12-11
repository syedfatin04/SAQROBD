import * as THREE from 'three';
import type { VehicleModelId } from '../vehicles';

export type WheelFace = 'beadlock' | 'method' | 'mesh';

/**
 * Procedural vehicle geometry (metres; +x = forward, +y = up, z = across).
 * Bodies are extruded side profiles with real wheel-arch cut-outs, sized to each truck's real dimensions.
 */
export interface ModelDef {
  length: number;
  width: number;
  frontAxle: number;
  rearAxle: number;
  tyreR: number;
  bodyBottom: number;
  archR: number;
  profile: [number, number][];
  glass: [number, number][];
  pillars: { x: number; w: number; paint?: boolean }[];
  roofCap?: { x0: number; x1: number; y: number };
  bedCover?: { x0: number; x1: number; y: number };
  hoodScoop?: { x: number; y: number; slope: number };
  flares: boolean;
  roundLights: boolean;
  frontFace: number;
  rearFace: number;
  headlightY: number;
  tailY: [number, number];
  spare: boolean;
  roofRack: boolean;
  roofRails: boolean;
  spoiler: boolean;
  hoodY: number;
  // drivetrain layout for X-ray
  engineX: [number, number];
  tankX: [number, number];
  /** suspension lift (m) — raises drivetrain/exhaust */
  lift?: number;
  /** wheel inset from the body side (m); smaller = wider track */
  track?: number;
  tyreW?: number;
  wheelStyle?: WheelFace | 'stock';
  whiteLetters?: boolean;
  /** a fully custom body component instead of the generic extruded one */
  custom?: 'tacoma-saqr' | 'fj-saqr' | '4runner-saqr';
}

export const MODELS: Record<VehicleModelId, ModelDef> = {
  // Owner's FJ "SAQR #13": red with red roof, mild lift, 33" white-letter Yokohamas on black Method wheels,
  // platform rack + 8 amber pods, snorkel, vented hood, LED halo headlights, steel bumper, pocket flares, race livery.
  fj: {
    length: 4.7, width: 1.9, frontAxle: 1.41, rearAxle: -1.28, tyreR: 0.42, bodyBottom: 0.6, archR: 0.5,
    profile: [[-2.33, 0.6], [-2.35, 1.1], [-2.3, 1.78], [-2.15, 1.85], [0.55, 1.87], [0.8, 1.34], [2.05, 1.24], [2.3, 1.16], [2.36, 1.0], [2.36, 0.6]],
    glass: [[-2.355, 1.4], [-2.31, 1.75], [-2.1, 1.8], [0.58, 1.81], [0.79, 1.38]],
    pillars: [{ x: -0.46, w: 0.09 }, { x: -1.3, w: 0.32, paint: true }, { x: -2.2, w: 0.12, paint: true }],
    roofCap: { x0: -2.15, x1: 0.56, y: 1.87 },
    flares: true, roundLights: true, frontFace: 2.36, rearFace: -2.35, headlightY: 1.08, tailY: [1.0, 1.33], spare: true, roofRack: true, roofRails: false, spoiler: false, hoodY: 1.28,
    engineX: [1.15, 2.0], tankX: [-1.05, -0.3],
    lift: 0.06, track: 0.06, tyreW: 0.3, wheelStyle: 'method', whiteLetters: true, custom: 'fj-saqr',
  },
  // Owner's 4Runner "SAQR": silver 5th gen, TRD Pro grille w/ heritage stripes, 33" A/Ts on black multi-spoke wheels,
  // platform rack + 8 amber pods, ditch lights, MOLLE panel, steel lower bumper w/ LED bar + red winch hook, swoosh livery.
  '4runner': {
    length: 4.86, width: 1.92, frontAxle: 1.51, rearAxle: -1.28, tyreR: 0.42, bodyBottom: 0.6, archR: 0.47,
    profile: [[-2.41, 0.6], [-2.43, 1.13], [-2.38, 1.74], [-2.2, 1.84], [0.35, 1.86], [1.0, 1.3], [2.15, 1.18], [2.38, 1.1], [2.43, 0.93], [2.43, 0.6]],
    glass: [[-2.41, 1.53], [-2.393, 1.72], [-2.2, 1.79], [0.43, 1.81], [0.95, 1.36], [-1.5, 1.38], [-2.0, 1.53]],
    pillars: [{ x: -0.25, w: 0.1 }, { x: -1.47, w: 0.18, paint: true }],
    hoodScoop: { x: 1.75, y: 1.22, slope: -0.104 },
    flares: false, roundLights: false, frontFace: 2.43, rearFace: -2.43, headlightY: 1.06, tailY: [1.12, 1.5], spare: false, roofRack: true, roofRails: false, spoiler: true, hoodY: 1.24,
    engineX: [1.25, 2.1], tankX: [-1.05, -0.3],
    lift: 0.08, track: 0.07, tyreW: 0.3, wheelStyle: 'mesh', custom: '4runner-saqr',
  },
  // Built after the owner's truck "SAQR": gloss-black double cab, 2016+ TRD Pro front, long-travel lift,
  // 35" all-terrains on black beadlocks, amber roof pods, tube bumper + aluminium skid, purple SAQR livery.
  tacoma: {
    length: 5.42, width: 1.91, frontAxle: 1.75, rearAxle: -1.49, tyreR: 0.445, bodyBottom: 0.66, archR: 0.52,
    profile: [[-2.64, 0.66], [-2.66, 1.42], [-0.66, 1.42], [-0.64, 1.94], [-0.52, 1.99], [0.5, 1.99], [1.2, 1.47], [2.35, 1.38], [2.62, 1.32], [2.7, 1.16], [2.72, 0.84], [2.68, 0.66]],
    glass: [[-0.645, 1.53], [-0.635, 1.9], [-0.5, 1.945], [0.47, 1.945], [1.14, 1.5], [-0.645, 1.5]],
    pillars: [],
    flares: true, roundLights: false, frontFace: 2.72, rearFace: -2.66, headlightY: 1.21, tailY: [1.03, 1.4], spare: false, roofRack: false, roofRails: false, spoiler: false, hoodY: 1.41,
    engineX: [1.5, 2.35], tankX: [-1.2, -0.4],
    lift: 0.12, track: 0.02, tyreW: 0.32, wheelStyle: 'beadlock', custom: 'tacoma-saqr',
  },
};

export function bodyGeometry(m: ModelDef, exact = false): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const p = m.profile;
  s.moveTo(p[0][0], p[0][1]);
  for (let i = 1; i < p.length; i++) s.lineTo(p[i][0], p[i][1]);
  const yb = m.bodyBottom;
  for (const ax of [m.frontAxle, m.rearAxle]) {
    s.lineTo(ax + m.archR, yb);
    s.absarc(ax, yb, m.archR, 0, Math.PI, false);
  }
  s.lineTo(p[0][0], p[0][1]);
  const bevel = 0.06;
  const depth = m.width - bevel * 2;
  // exact: the rounded edge stays inside the outline, so parts can sit exactly on the profile
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: 0.045, bevelOffset: exact ? -0.045 : 0, bevelSegments: 4, curveSegments: 28 });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return g;
}

export function glassGeometry(m: ModelDef): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  m.glass.forEach(([x, y], i) => (i === 0 ? s.moveTo(x, y) : s.lineTo(x, y)));
  s.closePath();
  const depth = m.width + 0.004;
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
  g.translate(0, 0, -depth / 2);
  return g;
}

export function gridTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d')!;
  x.fillStyle = '#08080a';
  x.fillRect(0, 0, 256, 256);
  x.strokeStyle = '#3a0a0e';
  x.lineWidth = 3;
  x.strokeRect(0, 0, 256, 256);
  x.strokeStyle = '#1a1a20';
  x.lineWidth = 1;
  for (let i = 64; i < 256; i += 64) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 256); x.moveTo(0, i); x.lineTo(256, i); x.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(30, 30);
  t.anisotropy = 4;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function shadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,0.85)');
  g.addColorStop(0.6, 'rgba(0,0,0,0.45)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/** Map a temperature to a colour ramp blue → green → amber → red */
export function tempColor(t: number | undefined, cold = 40, ok = 85, hot = 105): THREE.Color {
  const c = new THREE.Color();
  if (t === undefined) return c.set('#555');
  if (t < cold) return c.set('#2f7bff');
  if (t < ok) return c.set('#2f7bff').lerp(new THREE.Color('#2bd576'), (t - cold) / (ok - cold));
  if (t < hot) return c.set('#2bd576').lerp(new THREE.Color('#ffb020'), (t - ok) / (hot - ok));
  return c.set('#ff2a36');
}
