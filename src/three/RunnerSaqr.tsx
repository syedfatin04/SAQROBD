import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useLive } from '../store';
import { bodyGeometry, glassGeometry, type ModelDef } from './models';
import { applyXray, decalMat, flatMat, frontQuad, makeMats, meshTexture, molleTexture, RoofPlatform, Rod, swooshGeometry, textTexture } from './parts';

/**
 * The owner's 4Runner "SAQR", modelled from their photos:
 *  silver 5th gen, TRD Pro grille with white TOYOTA + red/orange/yellow heritage stripes + amber grille lights,
 *  J-style LED headlights, amber fog pods, steel lower bumper with amber LED bar and red winch hook, ditch lights,
 *  platform rack with 8 amber pods + rear work lights, MOLLE panel on the left rear window, black multi-spoke wheels,
 *  rock-slider steps, black "SAQR" + swoosh stripes (and a tailgate stripe), smoked LED tails, hitch with shackle.
 * Coordinates: metres, +x forward, +y up, +z = right-hand side.
 */
const live = () => useLive.getState().values;

function faceX(y: number) {
  if (y <= 0.93) return 2.43;
  if (y <= 1.1) return 2.43 - ((y - 0.93) / 0.17) * 0.05;
  return 2.38 - ((y - 1.1) / 0.08) * 0.23;
}
const hoodY = (x: number) => 1.3 - (0.12 * (x - 1.0)) / 1.15;
/** rear face x at height y (upper tailgate leans forward) */
const rearX = (y: number) => (y <= 1.13 ? -2.43 : -2.43 + ((y - 1.13) / 0.61) * 0.05);

export function RunnerSaqr({ m, color, xray }: { m: ModelDef; color: string; xray: boolean }) {
  const hw = m.width / 2;
  const bodyGeo = useMemo(() => bodyGeometry(m, true), [m]);
  const glassGeo = useMemo(() => glassGeometry(m), [m]);
  const tex = useMemo(() => ({
    toyota: textTexture('TOYOTA', { font: '900 120px "Arial Black", Impact, sans-serif', color: '#f4f4f4', w: 1024, h: 160, bg: '#050506' }),
    mesh: meshTexture('#030304', '#1f2024'),
    saqr: textTexture('SAQR', { font: 'italic 900 210px "Arial Black", Impact, sans-serif', color: '#0b0b0c', w: 1024, h: 256, skew: 0.15 }),
    badge: textTexture('4RUNNER', { font: 'italic 900 110px "Arial Black", Impact, sans-serif', color: '#d7dade', w: 1024, h: 160, bg: '#0b0b0c' }),
    plate: textTexture('SAQR', { font: '900 96px Arial, sans-serif', color: '#111', w: 512, h: 128, bg: '#f4f4f2' }),
    molle: molleTexture(),
  }), []);
  const mats = useMemo(() => {
    const base = makeMats(color, { metalness: 0.55, roughness: 0.34, envMapIntensity: 1.5 });
    return {
      ...base,
      toyota: flatMat(tex.toyota, 0.3, 0.5), mesh: flatMat(tex.mesh, 0.5, 0.5), badge: flatMat(tex.badge, 0.6, 0.35), plate: flatMat(tex.plate, 0, 0.5),
      saqr: decalMat(tex.saqr),
      molle: new THREE.MeshStandardMaterial({ map: tex.molle, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.4 }),
      sRed: new THREE.MeshStandardMaterial({ color: '#d4202a', roughness: 0.4 }),
      sOrange: new THREE.MeshStandardMaterial({ color: '#f2711c', roughness: 0.4 }),
      sYellow: new THREE.MeshStandardMaterial({ color: '#f6c32a', roughness: 0.4 }),
    };
  }, [tex, color]);
  useEffect(() => applyXray(mats, xray, ['red', 'alu', 'sRed', 'sOrange', 'sYellow']), [mats, xray]);
  useFrame(() => {
    const acc = live()['d.accel'] ?? 0;
    const t = acc < -0.8 ? 5 : 0.9;
    mats.smokedTail.emissiveIntensity += (t - mats.smokedTail.emissiveIntensity) * 0.3;
  });
  const geo = useMemo(() => {
    // swoosh: from the rear quarter (under the window, by the tail light), over the rear wheel, down to the rocker
    const line: [number, number][] = [[-2.24, 1.5], [-1.32, 1.17], [-0.36, 0.64]];
    const st = (o0: number, o1: number) => swooshGeometry(line, o0, o1);
    return {
      surround: frontQuad(faceX(1.1) + 0.004, 1.1, 0.53, 2.434, 0.72, 0.45),
      grille: frontQuad(faceX(1.08) + 0.008, 1.08, 0.5, 2.438, 0.74, 0.42),
      toyota: frontQuad(faceX(1.065) + 0.016, 1.065, 0.2, faceX(0.995) + 0.016, 0.995, 0.2),
      plate: frontQuad(2.445, 0.88, 0.15, 2.445, 0.8, 0.15),
      stripeA: st(0, 0.13), stripeG: st(0.17, 0.23), stripeB: st(0.27, 0.39),
    };
  }, []);
  const sides = [-1, 1] as const;
  const fa = m.frontAxle, ra = m.rearAxle;

  return (
    <group>
      <mesh geometry={bodyGeo} material={mats.paint} />
      {xray && <lineSegments><edgesGeometry args={[bodyGeo, 25]} /><lineBasicMaterial color="#ff2a36" transparent opacity={0.55} /></lineSegments>}
      <mesh geometry={glassGeo} material={mats.glass} />
      {m.pillars.map((pl, i) => (
        <mesh key={i} position={[pl.x, 1.6, 0]} material={pl.paint ? mats.paint : mats.trim}><boxGeometry args={[pl.w, 0.42, m.width + 0.012]} /></mesh>
      ))}

      {/* hood scoop */}
      <group position={[1.75, hoodY(1.75), 0]} rotation-z={-0.104}>
        <mesh position-y={0.028} material={mats.paint}><boxGeometry args={[0.56, 0.056, 0.62]} /></mesh>
        <mesh position={[0.282, 0.03, 0]} material={mats.lens}><boxGeometry args={[0.01, 0.04, 0.56]} /></mesh>
      </group>

      {/* ---------- TRD Pro front ---------- */}
      <mesh geometry={geo.surround} material={mats.paint} />
      <mesh geometry={geo.grille} material={mats.mesh} />
      <mesh geometry={geo.toyota} position-z={0.07} material={mats.toyota} />
      {/* heritage stripes beside the letters (left side of the grille) */}
      {([['sRed', -0.25], ['sOrange', -0.3], ['sYellow', -0.35]] as const).map(([k, z]) => (
        <mesh key={k} position={[faceX(1.03) + 0.02, 1.0, z]} rotation-z={0.1} material={mats[k]}><boxGeometry args={[0.012, 0.13, 0.045]} /></mesh>
      ))}
      {/* amber grille lights */}
      {[-0.2, -0.07, 0.07, 0.2].map((z) => <mesh key={z} position={[faceX(1.075) + 0.018, 1.075, z]} material={mats.amberLed}><boxGeometry args={[0.01, 0.014, 0.05]} /></mesh>)}
      <mesh geometry={geo.plate} position-z={0.12} material={mats.plate} />
      {sides.map((sd) => (
        <group key={sd}>
          {/* J-style LED headlight: front face + wrap */}
          <group position={[faceX(1.06) + 0.012, 1.06, sd * 0.71]}>
            <mesh material={mats.lens}><boxGeometry args={[0.03, 0.12, 0.34]} /></mesh>
            {[-0.1, 0, 0.1].map((z) => (
              <group key={z} position={[0.017, 0, sd * z]}>
                <mesh position-y={0.03} material={mats.led}><boxGeometry args={[0.004, 0.01, 0.07]} /></mesh>
                <mesh position={[0, 0, sd * 0.03]} material={mats.led}><boxGeometry args={[0.004, 0.06, 0.01]} /></mesh>
              </group>
            ))}
          </group>
          <mesh position={[2.3, 1.08, sd * (hw + 0.004)]} material={mats.lens}><boxGeometry args={[0.22, 0.09, 0.012]} /></mesh>
          {/* amber fog pods in the bumper corners */}
          <mesh position={[2.44, 0.74, sd * 0.74]} rotation-z={Math.PI / 2} material={mats.trim}><cylinderGeometry args={[0.07, 0.07, 0.03, 24]} /></mesh>
          <mesh position={[2.456, 0.74, sd * 0.74]} rotation-z={Math.PI / 2} material={mats.amber}><cylinderGeometry args={[0.05, 0.05, 0.006, 24]} /></mesh>
          {/* ditch lights at the A-pillar base */}
          <group position={[1.03, 1.37, sd * 0.84]}>
            <mesh material={mats.steel}><boxGeometry args={[0.07, 0.1, 0.1]} /></mesh>
            <mesh position-x={0.036} material={mats.led}><boxGeometry args={[0.004, 0.08, 0.08]} /></mesh>
            <mesh position={[0, -0.07, 0]} material={mats.steel}><boxGeometry args={[0.03, 0.05, 0.03]} /></mesh>
          </group>
          {/* mirrors + handles */}
          <group position={[0.9, 1.43, sd * (hw + 0.12)]}>
            <mesh material={mats.trim}><boxGeometry args={[0.1, 0.17, 0.22]} /></mesh>
          </group>
          {[0.5, -0.6].map((x) => <mesh key={x} position={[x, 1.3, sd * (hw + 0.012)]} material={mats.trim}><boxGeometry args={[0.15, 0.035, 0.02]} /></mesh>)}
          {/* window visors */}
          <mesh position={[-0.45, 1.83, sd * (hw + 0.01)]} material={mats.lens}><boxGeometry args={[1.7, 0.03, 0.03]} /></mesh>
          {/* wheel-arch liners (stock arches) */}
          {[fa, ra].map((ax) => (
            <mesh key={ax} position={[ax, m.bodyBottom, sd * (hw - 0.19)]} rotation-x={Math.PI / 2} material={mats.liner}>
              <cylinderGeometry args={[m.archR - 0.01, m.archR - 0.01, 0.34, 28, 1, true, Math.PI / 2, Math.PI]} />
            </mesh>
          ))}
          {/* rock-slider steps */}
          <mesh position={[0.12, 0.57, sd * (hw + 0.07)]} material={mats.steel}><boxGeometry args={[1.95, 0.05, 0.15]} /></mesh>
          {[-0.55, 0.15, 0.8].map((x) => <mesh key={x} position={[x, 0.6, sd * (hw - 0.01)]} material={mats.steel}><boxGeometry args={[0.05, 0.05, 0.14]} /></mesh>)}
          {/* swoosh stripes */}
          <mesh geometry={geo.stripeA} position-z={sd * (hw + 0.004)} material={mats.decalBlack} />
          <mesh geometry={geo.stripeG} position-z={sd * (hw + 0.004)} material={mats.decalGrey} />
          <mesh geometry={geo.stripeB} position-z={sd * (hw + 0.004)} material={mats.decalBlack} />
          {/* SAQR, rising towards the rear */}
          <mesh position={[-0.7, 1.08, sd * (hw + 0.005)]} rotation={[0, sd > 0 ? 0 : Math.PI, sd > 0 ? -0.42 : 0.42]} material={mats.saqr}><planeGeometry args={[0.6, 0.155]} /></mesh>
          {/* smoked LED tails */}
          <mesh position={[-2.405, 1.31, sd * (hw - 0.08)]} material={mats.smokedTail}><boxGeometry args={[0.06, 0.38, 0.16]} /></mesh>
          <mesh position={[-2.44, 1.38, sd * (hw - 0.08)]} material={mats.tailClear}><boxGeometry args={[0.006, 0.08, 0.12]} /></mesh>
          {/* front lower suspension (red sway-bar links) */}
          <Rod a={[fa + 0.1, 0.42, sd * 0.55]} b={[fa + 0.12, 0.6, sd * 0.5]} r={0.016}><primitive object={mats.red} attach="material" /></Rod>
        </group>
      ))}

      {/* MOLLE panel on the left rear quarter window */}
      <mesh position={[-1.95, 1.6, -(hw + 0.03)]} rotation-y={Math.PI} material={mats.molle}><planeGeometry args={[0.72, 0.42]} /></mesh>
      {[[-1.65, 1.76], [-2.25, 1.76], [-1.65, 1.44], [-2.25, 1.44]].map(([x, y]) => <mesh key={`${x}${y}`} position={[x, y, -(hw + 0.015)]} material={mats.steel}><boxGeometry args={[0.03, 0.03, 0.03]} /></mesh>)}

      {/* steel lower bumper: amber LED bar + red winch hook */}
      <mesh position={[2.47, 0.64, 0]} material={mats.steel}><boxGeometry args={[0.12, 0.14, 1.36]} /></mesh>
      {Array.from({ length: 8 }, (_, i) => -0.42 + i * 0.12).map((z) => <mesh key={z} position={[2.532, 0.67, z]} material={mats.amber}><boxGeometry args={[0.006, 0.025, 0.09]} /></mesh>)}
      <mesh position={[2.54, 0.6, 0]} material={mats.red}><boxGeometry args={[0.03, 0.04, 0.18]} /></mesh>
      <mesh position={[2.5, 0.55, 0]} rotation-z={0.4} material={mats.steel}><boxGeometry args={[0.26, 0.02, 0.9]} /></mesh>

      {/* roof platform + 8 amber pods + rear work lights + spoiler */}
      <RoofPlatform x0={-2.25} x1={0.3} y={1.89} w={1.62} pods={8} podS={0.12} mats={mats} />
      {[-0.45, 0.45].map((z) => <mesh key={z} position={[-2.27, 1.96, z]} material={mats.led}><boxGeometry args={[0.02, 0.04, 0.2]} /></mesh>)}
      <mesh position={[-2.33, 1.83, 0]} rotation-z={0.15} material={mats.paint}><boxGeometry args={[0.22, 0.04, m.width - 0.16]} /></mesh>

      {/* ---------- rear ---------- */}
      <group position={[rearX(1.3) - 0.004, 1.3, 0]} rotation-z={-0.082}>
        <mesh rotation-y={-Math.PI / 2} position-y={-0.06} material={mats.badge}><planeGeometry args={[0.5, 0.075]} /></mesh>
        <mesh rotation-z={Math.PI / 2} position-y={0.05} material={mats.chrome}><torusGeometry args={[0.05, 0.007, 8, 28]} /></mesh>
      </group>
      <mesh position={[rearX(1.17) - 0.006, 1.17, 0]} rotation-y={-Math.PI / 2} material={mats.plate}><planeGeometry args={[0.34, 0.085]} /></mesh>
      {/* tailgate stripe (right side) */}
      <mesh position={[-2.434, 0.95, 0.66]} rotation-y={-Math.PI / 2} material={mats.decalBlack}><planeGeometry args={[0.1, 0.62]} /></mesh>
      {/* silver bumper with black step, hitch + shackle */}
      <mesh position={[-2.48, 0.72, 0]} material={mats.paint}><boxGeometry args={[0.14, 0.12, m.width - 0.04]} /></mesh>
      <mesh position={[-2.52, 0.62, 0]} material={mats.steel}><boxGeometry args={[0.16, 0.1, m.width - 0.24]} /></mesh>
      <mesh position={[-2.63, 0.56, 0]} material={mats.steel}><boxGeometry args={[0.16, 0.06, 0.06]} /></mesh>
      <mesh position={[-2.74, 0.53, 0]} rotation-y={Math.PI / 2} material={mats.alu}><torusGeometry args={[0.04, 0.01, 8, 20]} /></mesh>

      {/* chassis under the lift */}
      {sides.map((sd) => <mesh key={sd} position={[0.05, 0.5, sd * 0.42]} material={mats.steel}><boxGeometry args={[4.3, 0.12, 0.08]} /></mesh>)}
    </group>
  );
}
