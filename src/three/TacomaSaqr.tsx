import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useLive } from '../store';
import { glassGeometry, type ModelDef } from './models';
import { extrudeExact, flareGeometry, frontQuad, Rod, stripeGeometry, textTexture, Tube } from './parts';

/**
 * The owner's Tacoma "SAQR", modelled from their photos & walk-around video:
 *  - gloss-black double cab, 2016+ TRD Pro front (honeycomb grille, silver TOYOTA bar, LED projector headlights w/ amber strip)
 *  - TRD hood scoop, 7 amber pods on a roof bar
 *  - pre-runner tube bumper, aluminium "TEAM SAQR" skid plate, red long-travel arms & coilovers
 *  - big black fender flares, 35" all-terrains on black beadlocks (wheels are drawn by <Wheels>), side steps
 *  - purple "TEAM SAQR" on the front fenders, purple "SAQR" + twin diagonal stripes on the bed
 *  - open bed with rail caps, 2nd-gen tall tail lights, steel rear bumper + hitch, silver bypass shocks
 * Coordinates: metres, +x forward, +y up, +z = right-hand side.
 */

const PURPLE = '#8f5bff';
const live = () => useLive.getState().values;

/* ---------- canvas textures ---------- */
function honeycombTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const x = c.getContext('2d')!;
  x.fillStyle = '#020203'; x.fillRect(0, 0, 512, 256);
  const r = 11, w = Math.sqrt(3) * r;
  x.strokeStyle = '#26272c'; x.lineWidth = 4;
  for (let row = -1; row < 256 / (r * 1.5) + 1; row++) {
    for (let col = -1; col < 512 / w + 1; col++) {
      const cx = col * w + (row % 2 ? w / 2 : 0), cy = row * r * 1.5;
      x.beginPath();
      for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + (k * Math.PI) / 3; x.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a)); }
      x.closePath(); x.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function brushedTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = '#a9adb4'; x.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 400; i++) { const g = 150 + Math.random() * 60; x.fillStyle = `rgba(${g},${g},${g + 4},0.35)`; x.fillRect(0, Math.random() * 128, 256, 1); }
  x.font = '900 34px "Arial Black", Impact, sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = 'rgba(40,40,46,0.85)';
  x.fillText('TEAM SAQR', 128, 40);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ---------- geometry helpers ---------- */
/** Profile of the front face (x at height y), used to sit parts on the nose. */
function faceX(y: number) {
  if (y >= 1.16) return 2.7 - ((y - 1.16) / 0.16) * 0.08;
  return 2.7 + ((1.16 - y) / 0.32) * 0.02;
}

const BED_FRONT = -0.66;
const BED_BACK = -2.66;
const BED_TOP = 1.42;
const BED_FLOOR = 1.0;

/** Cab + front end (everything ahead of the bed), extruded side profile with the front wheel arch. */
function cabGeometry(m: ModelDef) {
  const s = new THREE.Shape();
  const p = m.profile.filter(([x]) => x > BED_FRONT + 0.001);
  s.moveTo(BED_FRONT, m.bodyBottom);
  s.lineTo(BED_FRONT, 1.94);
  p.forEach(([x, y]) => s.lineTo(x, y));
  s.lineTo(m.frontAxle + m.archR, m.bodyBottom);
  s.absarc(m.frontAxle, m.bodyBottom, m.archR, 0, Math.PI, false);
  s.lineTo(BED_FRONT, m.bodyBottom);
  return extrudeExact(s, m.width, 0.06, 0.045);
}

/** One bed side wall with the rear arch cut out. */
function bedSideGeometry(m: ModelDef) {
  const s = new THREE.Shape();
  s.moveTo(BED_BACK, m.bodyBottom);
  s.lineTo(BED_BACK - 0.0, BED_TOP);
  s.lineTo(BED_FRONT - 0.02, BED_TOP);
  s.lineTo(BED_FRONT - 0.02, m.bodyBottom);
  s.lineTo(m.rearAxle + m.archR, m.bodyBottom);
  s.absarc(m.rearAxle, m.bodyBottom, m.archR, 0, Math.PI, false);
  s.lineTo(BED_BACK, m.bodyBottom);
  return extrudeExact(s, 0.07, 0.012, 0.03);
}

export function TacomaSaqr({ m, color, xray }: { m: ModelDef; color: string; xray: boolean }) {
  const hw = m.width / 2;
  const bodyGeo = useMemo(() => cabGeometry(m), [m]);
  const bedGeo = useMemo(() => bedSideGeometry(m), [m]);
  const glassGeo = useMemo(() => glassGeometry(m), [m]);
  const flareGeo = useMemo(() => flareGeometry(m.archR), [m.archR]);
  const tex = useMemo(() => ({
    honey: honeycombTexture(),
    toyota: textTexture('TOYOTA', { font: '900 120px "Arial Black", Impact, sans-serif', color: '#c9ccd2', w: 1024, h: 160, bg: '#141518' }),
    team: textTexture('TEAM SAQR', { font: '900 110px "Arial Black", Impact, sans-serif', color: PURPLE, w: 1024, h: 160 }),
    saqr: textTexture('SAQR', { font: 'italic 900 200px "Arial Black", Impact, sans-serif', color: PURPLE, w: 1024, h: 256, skew: 0.18 }),
    plate: textTexture('SAQR', { font: '900 96px Arial, sans-serif', color: '#111', w: 512, h: 128, bg: '#f4f4f2' }),
    skid: brushedTexture(),
  }), []);
  const geo = useMemo(() => {
    const gT = 1.27, gB = 0.9;
    return {
      grilleFrame: frontQuad(faceX(gT + 0.03) + 0.004, gT + 0.03, 0.6, faceX(gB - 0.03) + 0.004, gB - 0.03, 0.48),
      grille: frontQuad(faceX(gT) + 0.012, gT, 0.56, faceX(gB) + 0.012, gB, 0.45),
      toyota: frontQuad(faceX(1.13) + 0.03, 1.13, 0.42, faceX(1.05) + 0.03, 1.05, 0.42),
      skid: frontQuad(2.93, 0.83, 0.44, 2.66, 0.4, 0.28),
      plate: frontQuad(2.965, 0.97, 0.17, 2.965, 0.89, 0.17),
      stripeA: stripeGeometry([-2.38, -2.27], [-2.0, -1.89], 1.4, 0.7),
      stripeB: stripeGeometry([-2.58, -2.51], [-2.2, -2.13], 1.4, 0.7),
    };
  }, []);

  // materials (shared; x-ray makes the shell see-through)
  const mats = useMemo(() => {
    const paint = new THREE.MeshPhysicalMaterial({ color, metalness: 0.05, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 4 });
    const trim = new THREE.MeshStandardMaterial({ color: '#121214', roughness: 0.7, metalness: 0.2 });
    const flare = new THREE.MeshStandardMaterial({ color: '#0d0d0f', roughness: 0.85, metalness: 0.05 });
    const steel = new THREE.MeshStandardMaterial({ color: '#151517', roughness: 0.55, metalness: 0.6 });
    const chrome = new THREE.MeshStandardMaterial({ color: '#c8ccd2', roughness: 0.18, metalness: 1 });
    const red = new THREE.MeshStandardMaterial({ color: '#d0141f', roughness: 0.35, metalness: 0.55 });
    const alu = new THREE.MeshStandardMaterial({ color: '#c3c7cd', roughness: 0.3, metalness: 0.9 });
    const purple = new THREE.MeshStandardMaterial({ color: PURPLE, roughness: 0.45, metalness: 0.1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
    const amber = new THREE.MeshStandardMaterial({ color: '#ffa200', emissive: '#ff8a00', emissiveIntensity: 1.5, roughness: 0.25 });
    const amberLed = new THREE.MeshStandardMaterial({ color: '#fff2c0', emissive: '#ffc640', emissiveIntensity: 2.4 });
    const led = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#eaf3ff', emissiveIntensity: 2.6 });
    const drl = new THREE.MeshStandardMaterial({ color: '#ffa630', emissive: '#ff8a00', emissiveIntensity: 2 });
    const lens = new THREE.MeshStandardMaterial({ color: '#0e0f12', roughness: 0.1, metalness: 0.9 });
    const liner = new THREE.MeshStandardMaterial({ color: '#040405', roughness: 1, metalness: 0, side: THREE.DoubleSide });
    const glass = new THREE.MeshPhysicalMaterial({ color: '#1b2230', metalness: 0.95, roughness: 0.03, envMapIntensity: 1.3, transparent: true, opacity: 0.96 });
    const tail = new THREE.MeshStandardMaterial({ color: '#c8101b', emissive: '#ff0a14', emissiveIntensity: 0.9, roughness: 0.2 });
    const tailClear = new THREE.MeshStandardMaterial({ color: '#d9dce2', roughness: 0.1, metalness: 0.6 });
    const decal = (t: THREE.Texture) => new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.45, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false });
    const flat = (t: THREE.Texture, metal = 0.2, rough = 0.6) => new THREE.MeshStandardMaterial({ map: t, metalness: metal, roughness: rough, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 });
    return {
      paint, trim, flare, steel, chrome, red, alu, purple, amber, amberLed, led, drl, lens, liner, glass, tail, tailClear,
      team: decal(tex.team), saqr: decal(tex.saqr), honey: flat(tex.honey, 0.3, 0.7), toyota: flat(tex.toyota, 0.6, 0.35), plate: flat(tex.plate, 0, 0.5), skid: flat(tex.skid, 0.85, 0.35),
      frame: new THREE.MeshStandardMaterial({ color: '#2a2b30', roughness: 0.4, metalness: 0.7, side: THREE.DoubleSide }),
    };
  }, [tex, color]);

  // x-ray: fade every shell material
  useMemo(() => {
    for (const [k, mat] of Object.entries(mats)) {
      if (k === 'red' || k === 'alu') continue;
      const mm = mat as THREE.MeshStandardMaterial;
      if (mm.userData.baseOpacity === undefined) mm.userData.baseOpacity = mm.opacity;
      mm.transparent = xray || mm.userData.baseOpacity < 1 || !!mm.map;
      mm.opacity = xray ? (k === 'paint' ? 0.12 : 0.06) : mm.userData.baseOpacity;
      mm.depthWrite = !xray && !(mm.map && k !== 'honey' && k !== 'toyota' && k !== 'plate' && k !== 'skid');
      mm.needsUpdate = true;
    }
  }, [mats, xray]);

  // brake lights
  useFrame(() => {
    const acc = live()['d.accel'] ?? 0;
    const target = acc < -0.8 ? 5 : 0.9;
    mats.tail.emissiveIntensity += (target - mats.tail.emissiveIntensity) * 0.3;
  });

  const fa = m.frontAxle, ra = m.rearAxle;
  const sides = [-1, 1] as const;

  return (
    <group>
      {/* ---------- shell ---------- */}
      <mesh geometry={bodyGeo} material={mats.paint} />
      {xray && <lineSegments><edgesGeometry args={[bodyGeo, 25]} /><lineBasicMaterial color="#ff2a36" transparent opacity={0.55} /></lineSegments>}
      {xray && sides.map((sd) => <lineSegments key={sd} position-z={sd * (hw - 0.035)}><edgesGeometry args={[bedGeo, 25]} /><lineBasicMaterial color="#ff2a36" transparent opacity={0.55} /></lineSegments>)}
      <mesh geometry={glassGeo} material={mats.glass} />
      {/* open bed: two side walls, floor, wheel tubs, front wall, tailgate */}
      {sides.map((sd) => <mesh key={sd} geometry={bedGeo} position-z={sd * (hw - 0.035)} material={mats.paint} />)}
      <mesh position={[(BED_FRONT + BED_BACK) / 2 - 0.01, BED_FLOOR, 0]} material={mats.liner}><boxGeometry args={[1.94, 0.04, m.width - 0.12]} /></mesh>
      {sides.map((sd) => <mesh key={sd} position={[m.rearAxle, 1.1, sd * (hw - 0.2)]} material={mats.liner}><boxGeometry args={[1.08, 0.2, 0.28]} /></mesh>)}
      <mesh position={[BED_FRONT - 0.045, (BED_FLOOR + BED_TOP) / 2, 0]} material={mats.liner}><boxGeometry args={[0.03, BED_TOP - BED_FLOOR, m.width - 0.12]} /></mesh>
      <mesh position={[BED_BACK + 0.03, (0.7 + BED_TOP) / 2, 0]} material={mats.paint}><boxGeometry args={[0.06, BED_TOP - 0.7, m.width - 0.1]} /></mesh>
      <mesh position={[(BED_FRONT + BED_BACK) / 2, 0.8, 0]} material={mats.liner}><boxGeometry args={[1.9, 0.02, m.width - 0.2]} /></mesh>
      {/* B-pillar + door shut lines + handles */}
      {sides.map((sd) => (
        <group key={sd}>
          <mesh position={[0.04, 1.72, sd * (hw + 0.003)]} material={mats.trim}><boxGeometry args={[0.09, 0.44, 0.006]} /></mesh>
          {[[1.18, 0.76, 1.49], [0.04, 0.72, 1.5], [-0.63, 0.72, 1.5]].map(([x, y0, y1]) => (
            <mesh key={x} position={[x, (y0 + y1) / 2, sd * (hw + 0.002)]} material={mats.lens}><boxGeometry args={[0.008, y1 - y0, 0.004]} /></mesh>
          ))}
          <mesh position={[0.25, 1.5, sd * (hw + 0.004)]} material={mats.trim}><boxGeometry args={[1.82, 0.025, 0.008]} /></mesh>
          {[0.32, -0.5].map((x) => <mesh key={x} position={[x, 1.38, sd * (hw + 0.012)]} material={mats.trim}><boxGeometry args={[0.15, 0.035, 0.02]} /></mesh>)}
          {/* mirror */}
          <group position={[1.1, 1.58, sd * (hw + 0.13)]}>
            <mesh material={mats.trim}><boxGeometry args={[0.1, 0.22, 0.24]} /></mesh>
            <mesh position={[0.02, -0.08, -sd * 0.12]} material={mats.trim}><boxGeometry args={[0.08, 0.05, 0.12]} /></mesh>
          </group>
          {/* fender flares + inner liners */}
          {[fa, ra].map((ax) => (
            <group key={ax}>
              <mesh geometry={flareGeo} material={mats.flare} position={[ax, m.bodyBottom, sd > 0 ? hw - 0.05 : -(hw + 0.03)]} />
              <mesh position={[ax, m.bodyBottom, sd * (hw - 0.19)]} rotation-x={Math.PI / 2} material={mats.liner}>
                <cylinderGeometry args={[m.archR - 0.01, m.archR - 0.01, 0.34, 28, 1, true, Math.PI / 2, Math.PI]} />
              </mesh>
            </group>
          ))}
          {/* side steps */}
          <mesh position={[0.28, 0.62, sd * (hw + 0.07)]} material={mats.steel}><boxGeometry args={[1.78, 0.045, 0.16]} /></mesh>
          {[-0.4, 0.3, 0.95].map((x) => <mesh key={x} position={[x, 0.65, sd * (hw - 0.01)]} material={mats.steel}><boxGeometry args={[0.05, 0.05, 0.14]} /></mesh>)}
          {/* livery: TEAM SAQR on the front fender, SAQR + twin stripes on the bed */}
          <mesh position={[1.76, 1.355, sd * (hw + 0.004)]} rotation-y={sd > 0 ? 0 : Math.PI} material={mats.team}><planeGeometry args={[0.5, 0.078]} /></mesh>
          <mesh position={[-1.6, 1.335, sd * (hw + 0.004)]} rotation-y={sd > 0 ? 0 : Math.PI} material={mats.saqr}><planeGeometry args={[0.7, 0.175]} /></mesh>
          <mesh geometry={geo.stripeA} position-z={sd * (hw + 0.004)} material={mats.purple} />
          <mesh geometry={geo.stripeB} position-z={sd * (hw + 0.004)} material={mats.purple} />
          {/* 2nd-gen tall tail lights (red top, clear lower) wrapping the corner */}
          <mesh position={[-2.6, 1.25, sd * (hw - 0.06)]} material={mats.tail}><boxGeometry args={[0.18, 0.28, 0.13]} /></mesh>
          <mesh position={[-2.6, 1.06, sd * (hw - 0.06)]} material={mats.tailClear}><boxGeometry args={[0.18, 0.1, 0.13]} /></mesh>
          {/* bed rail caps */}
          <mesh position={[-1.66, 1.435, sd * (hw - 0.05)]} material={mats.trim}><boxGeometry args={[1.98, 0.035, 0.11]} /></mesh>
        </group>
      ))}

      {/* ---------- open bed ---------- */}
      <mesh position={[-2.64, 1.435, 0]} material={mats.trim}><boxGeometry args={[0.06, 0.035, m.width - 0.1]} /></mesh>
      <mesh position={[-2.668, 1.33, 0]} material={mats.trim}><boxGeometry args={[0.02, 0.05, 0.24]} /></mesh>
      <mesh position={[-0.65, 1.97, 0]} material={mats.tail}><boxGeometry args={[0.03, 0.04, 0.3]} /></mesh>

      {/* ---------- hood scoop ---------- */}
      <group position={[1.97, 1.41, 0]} rotation-z={-0.078}>
        <mesh position-y={0.03} material={mats.paint}><boxGeometry args={[0.66, 0.06, 0.66]} /></mesh>
        <mesh position={[0.08, 0.07, 0]} material={mats.paint}><boxGeometry args={[0.5, 0.04, 0.6]} /></mesh>
        <mesh position={[0.335, 0.05, 0]} material={mats.lens}><boxGeometry args={[0.02, 0.06, 0.56]} /></mesh>
      </group>

      {/* ---------- roof bar + 7 amber pods ---------- */}
      <group position={[0.52, 0, 0]}>
        <mesh position={[0.02, 2.04, 0]} material={mats.steel}><boxGeometry args={[0.06, 0.05, 1.72]} /></mesh>
        {sides.map((sd) => <mesh key={sd} position={[-0.04, 2.005, sd * 0.84]} material={mats.steel}><boxGeometry args={[0.16, 0.05, 0.05]} /></mesh>)}
        {Array.from({ length: 7 }, (_, i) => -0.72 + i * 0.24).map((z) => (
          <group key={z} position={[0.07, 2.13, z]} rotation-z={-Math.PI / 2}>
            <mesh material={mats.steel}><cylinderGeometry args={[0.088, 0.08, 0.08, 24]} /></mesh>
            <mesh position-y={0.042} material={mats.amber}><cylinderGeometry args={[0.074, 0.074, 0.008, 24]} /></mesh>
            <mesh position-y={0.047} material={mats.amberLed}><cylinderGeometry args={[0.022, 0.022, 0.004, 12]} /></mesh>
            <mesh position={[0, -0.01, 0]} rotation-x={Math.PI / 2} material={mats.steel}><boxGeometry args={[0.04, 0.03, 0.1]} /></mesh>
          </group>
        ))}
      </group>

      {/* ---------- TRD Pro front ---------- */}
      <mesh geometry={geo.grilleFrame} material={mats.frame} />
      <mesh geometry={geo.grille} material={mats.honey} />
      <mesh geometry={geo.toyota} material={mats.toyota} />
      {/* lower fascia + chrome accents under the headlights */}
      <mesh position={[2.715, 0.83, 0]} material={mats.trim}><boxGeometry args={[0.06, 0.14, 1.55]} /></mesh>
      {sides.map((sd) => (
        <group key={sd}>
          {/* swept LED headlight */}
          {/* front face of the headlight, from the grille corner out to the fender */}
          <group position={[faceX(1.21) + 0.012, 1.21, sd * 0.765]} rotation-x={sd * 0.12}>
            <mesh material={mats.lens}><boxGeometry args={[0.03, 0.13, 0.36]} /></mesh>
            {[-0.08, 0.06].map((z) => (
              <mesh key={z} position={[0.016, 0.012, sd * z]} rotation-z={Math.PI / 2} material={mats.led}><cylinderGeometry args={[0.033, 0.033, 0.01, 20]} /></mesh>
            ))}
            <mesh position={[0.017, 0.056, 0]} material={mats.led}><boxGeometry args={[0.006, 0.01, 0.32]} /></mesh>
            <mesh position={[0.017, -0.048, sd * 0.03]} material={mats.drl}><boxGeometry args={[0.006, 0.016, 0.28]} /></mesh>
            <mesh position={[0.012, -0.085, 0]} material={mats.chrome}><boxGeometry args={[0.02, 0.022, 0.38]} /></mesh>
          </group>
          {/* ...and the part that sweeps back along the fender */}
          <group position={[2.55, 1.225, sd * (hw + 0.004)]}>
            <mesh material={mats.lens}><boxGeometry args={[0.26, 0.11, 0.012]} /></mesh>
            <mesh position={[0.02, -0.04, sd * 0.007]} material={mats.drl}><boxGeometry args={[0.2, 0.014, 0.004]} /></mesh>
            <mesh position={[0.0, 0.035, sd * 0.007]} material={mats.led}><boxGeometry args={[0.18, 0.008, 0.004]} /></mesh>
          </group>
          {/* front suspension: red upper arms + coilovers, black lower arms */}
          <Rod a={[fa - 0.18, 0.86, sd * 0.32]} b={[fa, 0.82, sd * 0.72]} r={0.022}><primitive object={mats.red} attach="material" /></Rod>
          <Rod a={[fa + 0.16, 0.86, sd * 0.32]} b={[fa, 0.82, sd * 0.72]} r={0.022}><primitive object={mats.red} attach="material" /></Rod>
          <Rod a={[fa - 0.04, 0.44, sd * 0.62]} b={[fa - 0.08, 1.04, sd * 0.5]} r={0.055}><primitive object={mats.red} attach="material" /></Rod>
          <Rod a={[fa - 0.04, 0.42, sd * 0.62]} b={[fa - 0.08, 1.06, sd * 0.5]} r={0.022}><primitive object={mats.chrome} attach="material" /></Rod>
          <Rod a={[fa - 0.22, 0.42, sd * 0.3]} b={[fa, 0.4, sd * 0.76]} r={0.03}><primitive object={mats.steel} attach="material" /></Rod>
          <Rod a={[fa + 0.22, 0.42, sd * 0.3]} b={[fa, 0.4, sd * 0.76]} r={0.03}><primitive object={mats.steel} attach="material" /></Rod>
          {/* rear: bypass shocks with reservoirs + leaf pack */}
          <Rod a={[ra + 0.16, 0.5, sd * 0.6]} b={[ra + 0.2, 0.96, sd * 0.6]} r={0.045}><primitive object={mats.alu} attach="material" /></Rod>
          <Rod a={[ra + 0.27, 0.58, sd * 0.6]} b={[ra + 0.28, 0.92, sd * 0.6]} r={0.032}><primitive object={mats.alu} attach="material" /></Rod>
          <mesh position={[ra, 0.53, sd * 0.5]} material={mats.steel}><boxGeometry args={[1.35, 0.05, 0.07]} /></mesh>
        </group>
      ))}

      {/* pre-runner tube bumper */}
      <Tube r={0.03} pts={[[2.48, 0.99, -0.93], [2.78, 0.92, -0.9], [2.93, 0.87, -0.6], [2.96, 0.86, 0], [2.93, 0.87, 0.6], [2.78, 0.92, 0.9], [2.48, 0.99, 0.93]]}><primitive object={mats.steel} attach="material" /></Tube>
      {[-1, 1].map((sd) => (
        <group key={sd}>
          <Tube r={0.026} pts={[[2.93, 0.86, sd * 0.44], [2.82, 0.62, sd * 0.36], [2.62, 0.42, sd * 0.28]]}><primitive object={mats.steel} attach="material" /></Tube>
          <Tube r={0.024} pts={[[2.94, 0.86, sd * 0.22], [2.8, 0.8, sd * 0.24], [2.6, 0.76, sd * 0.3]]}><primitive object={mats.steel} attach="material" /></Tube>
        </group>
      ))}
      <mesh geometry={geo.skid} material={mats.skid} />
      <mesh geometry={geo.plate} position-z={-0.32} material={mats.plate} />

      {/* ---------- rear steel bumper + hitch + plate ---------- */}
      <mesh position={[-2.75, 0.69, 0]} material={mats.steel}><boxGeometry args={[0.2, 0.2, m.width - 0.08]} /></mesh>
      <mesh position={[-2.75, 0.82, 0]} material={mats.trim}><boxGeometry args={[0.22, 0.04, m.width - 0.04]} /></mesh>
      <mesh position={[-2.9, 0.56, 0]} material={mats.steel}><boxGeometry args={[0.14, 0.07, 0.07]} /></mesh>
      <mesh position={[-2.97, 0.56, 0]} material={mats.chrome}><sphereGeometry args={[0.035, 12, 10]} /></mesh>
      <mesh position={[-2.668, 1.12, 0]} rotation-y={-Math.PI / 2} material={mats.plate}><planeGeometry args={[0.36, 0.09]} /></mesh>

      {/* ---------- chassis visible under the lift ---------- */}
      {sides.map((sd) => <mesh key={sd} position={[0.1, 0.58, sd * 0.44]} material={mats.steel}><boxGeometry args={[4.6, 0.12, 0.08]} /></mesh>)}
      <Rod a={[ra, m.tyreR, -0.8]} b={[ra, m.tyreR, 0.8]} r={0.06}><primitive object={mats.steel} attach="material" /></Rod>
      <mesh position={[ra, m.tyreR, 0.1]} material={mats.steel}><sphereGeometry args={[0.16, 20, 14]} /></mesh>
    </group>
  );
}
