import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useLive } from '../store';
import { bodyGeometry, glassGeometry, type ModelDef } from './models';
import { applyXray, decalMat, flareGeometry, flatMat, frontQuad, makeMats, meshTexture, RoofPlatform, shardsTexture, SideArt, SideDecal, textTexture, Tube } from './parts';
import { OffroadWheel } from './wheel';

/**
 * The owner's FJ Cruiser "SAQR #13", modelled from their photos:
 *  red body + red roof, black platform rack with 8 amber pods, snorkel (right A-pillar), vented hood with amber LED strip,
 *  round LED halo headlights + LED side markers, black steel bumper with mesh inserts & amber fogs, bolt-on pocket flares,
 *  side steps, black "13" + sponsor logos + shattered graphic + "TEAM SAQR", black Method wheels w/ silver ring on
 *  white-letter Yokohamas, spare on the rear door, smoked LED tails, hitch.
 * Coordinates: metres, +x forward, +y up, +z = right-hand side.
 */
const live = () => useLive.getState().values;

/** x of the nose at height y */
function faceX(y: number) {
  if (y <= 1.0) return 2.36;
  return 2.36 - ((y - 1.0) / 0.16) * 0.06;
}
/** hood surface height at x */
const hoodY = (x: number) => 1.34 - (0.1 * (x - 0.8)) / 1.25;

export function FjSaqr({ m, color, roofColor, xray }: { m: ModelDef; color: string; roofColor: string; xray: boolean }) {
  const hw = m.width / 2;
  const bodyGeo = useMemo(() => bodyGeometry(m, true), [m]);
  const glassGeo = useMemo(() => glassGeometry(m), [m]);
  const flareGeo = useMemo(() => flareGeometry(m.archR, 0.13, 0.09), [m.archR]);
  const tex = useMemo(() => ({
    toyota: textTexture('TOYOTA', { font: '900 120px "Arial Black", Impact, sans-serif', color: '#f2f2f2', w: 1024, h: 160, bg: '#060607' }),
    mesh: meshTexture(),
    n13: textTexture('13', { font: 'italic 900 360px "Arial Black", Impact, sans-serif', color: '#0b0b0c', w: 512, h: 400, stroke: '#2a0a0c' }),
    sponsors: textTexture('HURRICANE   Airaid   METHOD   ICON', { font: 'italic 900 96px "Arial Black", Impact, sans-serif', color: '#0b0b0c', w: 2048, h: 140 }),
    team: textTexture('TEAM SAQR', { font: '900 110px "Arial Black", Impact, sans-serif', color: '#0b0b0c', w: 1024, h: 160 }),
    shards: shardsTexture(),
    plate: textTexture('SAQR 13', { font: '900 84px Arial, sans-serif', color: '#111', w: 512, h: 128, bg: '#f4f4f2' }),
  }), []);
  const mats = useMemo(() => {
    const base = makeMats(color);
    return {
      ...base,
      roof: new THREE.MeshPhysicalMaterial({ color: roofColor, metalness: 0.15, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 2.4 }),
      toyota: flatMat(tex.toyota, 0.3, 0.5), mesh: flatMat(tex.mesh, 0.5, 0.5), plate: flatMat(tex.plate, 0, 0.5),
      n13: decalMat(tex.n13), sponsors: decalMat(tex.sponsors), team: decalMat(tex.team), shards: decalMat(tex.shards),
      halo: new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#dfeaff', emissiveIntensity: 3 }),
    };
  }, [tex, color, roofColor]);
  useEffect(() => applyXray(mats, xray), [mats, xray]);
  useFrame(() => {
    const acc = live()['d.accel'] ?? 0;
    const t = acc < -0.8 ? 5 : 0.9;
    mats.smokedTail.emissiveIntensity += (t - mats.smokedTail.emissiveIntensity) * 0.3;
  });
  const geo = useMemo(() => ({
    grille: frontQuad(faceX(1.17) + 0.006, 1.17, 0.44, faceX(0.97) + 0.006, 0.97, 0.44),
    toyota: frontQuad(faceX(1.11) + 0.012, 1.11, 0.2, faceX(1.04) + 0.012, 1.04, 0.2),
    bMesh: frontQuad(2.575, 0.88, 0.3, 2.575, 0.7, 0.26),
    plate: frontQuad(2.582, 0.84, 0.16, 2.582, 0.75, 0.16),
  }), []);
  const sides = [-1, 1] as const;
  const fa = m.frontAxle, ra = m.rearAxle;
  const rx = m.rearFace;

  return (
    <group>
      <mesh geometry={bodyGeo} material={mats.paint} />
      {xray && <lineSegments><edgesGeometry args={[bodyGeo, 25]} /><lineBasicMaterial color="#ff2a36" transparent opacity={0.55} /></lineSegments>}
      <mesh geometry={glassGeo} material={mats.glass} />
      {/* pillars: thin black B-pillar, wide body-colour C-pillar (FJ signature), D-pillar */}
      {m.pillars.map((pl, i) => (
        <mesh key={i} position={[pl.x, 1.605, 0]} material={pl.paint ? mats.paint : mats.trim}><boxGeometry args={[pl.w, 0.41, m.width + 0.012]} /></mesh>
      ))}
      {m.roofCap && <mesh position={[(m.roofCap.x0 + m.roofCap.x1) / 2, m.roofCap.y + 0.005, 0]} material={mats.roof}><boxGeometry args={[m.roofCap.x1 - m.roofCap.x0, 0.03, m.width - 0.05]} /></mesh>}

      {/* ---------- hood: 3 vents each side, centre scoop, amber LED strip on the lip ---------- */}
      {sides.map((sd) => [1.38, 1.55, 1.72].map((x) => (
        <mesh key={`${sd}${x}`} position={[x, hoodY(x) + 0.006, sd * 0.56]} rotation-z={-0.08} material={mats.lens}><boxGeometry args={[0.08, 0.012, 0.3]} /></mesh>
      )))}
      <group position={[1.7, hoodY(1.7), 0]} rotation-z={-0.08}>
        <mesh position-y={0.025} material={mats.paint}><boxGeometry args={[0.5, 0.05, 0.42]} /></mesh>
        <mesh position={[0.252, 0.03, 0]} material={mats.lens}><boxGeometry args={[0.01, 0.035, 0.36]} /></mesh>
      </group>
      {Array.from({ length: 6 }, (_, i) => -0.3 + i * 0.12).map((z) => (
        <mesh key={z} position={[2.06, 1.243, z]} material={mats.amberLed}><boxGeometry args={[0.025, 0.012, 0.035]} /></mesh>
      ))}

      {/* ---------- front: black grille w/ white TOYOTA, round halo headlights, LED side markers ---------- */}
      <mesh geometry={geo.grille} material={mats.mesh} />
      <mesh geometry={geo.toyota} material={mats.toyota} />
      {sides.map((sd) => (
        <group key={sd}>
          <group position={[faceX(1.08) + 0.012, 1.08, sd * 0.6]} rotation-z={Math.PI / 2}>
            <mesh material={mats.lens}><cylinderGeometry args={[0.13, 0.13, 0.03, 32]} /></mesh>
            <mesh position-y={-0.017} rotation-x={Math.PI / 2} material={mats.halo}><torusGeometry args={[0.095, 0.012, 10, 40]} /></mesh>
            <mesh position-y={-0.018} material={mats.led}><cylinderGeometry args={[0.04, 0.04, 0.01, 20]} /></mesh>
            <mesh position-y={-0.012} rotation-x={Math.PI / 2} material={mats.steel}><torusGeometry args={[0.135, 0.014, 10, 40]} /></mesh>
          </group>
          {/* sequential LED side marker on the fender corner */}
          <group position={[2.22, 1.09, sd * (hw + 0.004)]}>
            <mesh material={mats.lens}><boxGeometry args={[0.24, 0.08, 0.012]} /></mesh>
            <mesh position={[0, 0.022, sd * 0.007]} material={mats.led}><boxGeometry args={[0.2, 0.01, 0.004]} /></mesh>
            <mesh position={[0.02, -0.02, sd * 0.007]} material={mats.drl}><boxGeometry args={[0.16, 0.012, 0.004]} /></mesh>
          </group>
          <mesh position={[faceX(1.08) + 0.01, 1.08, sd * 0.84]} material={mats.lens}><boxGeometry args={[0.02, 0.08, 0.1]} /></mesh>
          <mesh position={[faceX(1.08) + 0.022, 1.08, sd * 0.84]} material={mats.drl}><boxGeometry args={[0.004, 0.012, 0.08]} /></mesh>
        </group>
      ))}

      {/* black steel winch bumper with mesh inserts, plate, amber fogs, skid */}
      <mesh position={[2.46, 0.8, 0]} material={mats.steel}><boxGeometry args={[0.22, 0.28, 1.5]} /></mesh>
      {sides.map((sd) => (
        <group key={sd}>
          <mesh position={[2.38, 0.8, sd * 0.86]} rotation-y={sd * 0.5} material={mats.steel}><boxGeometry args={[0.2, 0.26, 0.32]} /></mesh>
          {/* corner opening: silver trim + amber fog pod */}
          <mesh position={[2.575, 0.78, sd * 0.56]} material={mats.chrome}><boxGeometry args={[0.012, 0.12, 0.2]} /></mesh>
          <mesh position={[2.58, 0.78, sd * 0.56]} material={mats.lens}><boxGeometry args={[0.01, 0.1, 0.18]} /></mesh>
          <mesh position={[2.59, 0.78, sd * 0.56]} rotation-z={Math.PI / 2} material={mats.amber}><cylinderGeometry args={[0.035, 0.035, 0.02, 20]} /></mesh>
        </group>
      ))}
      <mesh position={[2.572, 0.79, 0]} material={mats.chrome}><boxGeometry args={[0.01, 0.2, 0.64]} /></mesh>
      <mesh geometry={geo.bMesh} material={mats.mesh} />
      <mesh geometry={geo.plate} material={mats.plate} />
      <mesh position={[2.42, 0.6, 0]} rotation-z={0.5} material={mats.steel}><boxGeometry args={[0.32, 0.025, 1.1]} /></mesh>
      {sides.map((sd) => <mesh key={sd} position={[2.6, 0.72, sd * 0.2]} material={mats.steel}><boxGeometry args={[0.05, 0.05, 0.06]} /></mesh>)}

      {/* snorkel up the right A-pillar */}
      <Tube r={0.045} pts={[[1.12, 1.16, hw + 0.05], [0.98, 1.34, hw + 0.075], [0.74, 1.64, hw + 0.075], [0.6, 1.86, hw + 0.06]]}><primitive object={mats.trim} attach="material" /></Tube>
      <mesh position={[0.62, 1.93, hw + 0.06]} rotation-z={-0.15} material={mats.trim}><boxGeometry args={[0.2, 0.13, 0.12]} /></mesh>
      <mesh position={[0.725, 1.935, hw + 0.06]} material={mats.lens}><boxGeometry args={[0.02, 0.09, 0.1]} /></mesh>

      {sides.map((sd) => (
        <group key={sd}>
          {/* square off-road mirrors */}
          <group position={[0.6, 1.5, sd * (hw + 0.17)]}>
            <mesh material={mats.trim}><boxGeometry args={[0.08, 0.24, 0.2]} /></mesh>
            <mesh position={[-0.042, 0.06, 0]} rotation-z={Math.PI / 2} material={mats.chrome}><cylinderGeometry args={[0.025, 0.025, 0.01, 16]} /></mesh>
            <mesh position={[0.02, -0.1, -sd * 0.12]} material={mats.trim}><boxGeometry args={[0.05, 0.04, 0.14]} /></mesh>
          </group>
          {/* door handles */}
          {[0.25].map((x) => <mesh key={x} position={[x, 1.3, sd * (hw + 0.012)]} material={mats.trim}><boxGeometry args={[0.15, 0.035, 0.02]} /></mesh>)}
          {/* pocket flares with bolts + liners */}
          {[fa, ra].map((ax) => (
            <group key={ax}>
              <mesh geometry={flareGeo} material={mats.flare} position={[ax, m.bodyBottom, sd > 0 ? hw - 0.05 : -(hw + 0.04)]} />
              {[0.25, 0.6, 0.95, 1.3, 1.65, 2.0, 2.35, 2.7, 2.95].map((a) => (
                <mesh key={a} position={[ax + Math.cos(a) * (m.archR + 0.08), m.bodyBottom + Math.sin(a) * (m.archR + 0.08), sd * (hw + 0.075)]} rotation-x={Math.PI / 2} material={mats.chrome}>
                  <cylinderGeometry args={[0.011, 0.011, 0.012, 8]} />
                </mesh>
              ))}
              <mesh position={[ax, m.bodyBottom, sd * (hw - 0.19)]} rotation-x={Math.PI / 2} material={mats.liner}>
                <cylinderGeometry args={[m.archR - 0.01, m.archR - 0.01, 0.34, 28, 1, true, Math.PI / 2, Math.PI]} />
              </mesh>
            </group>
          ))}
          {/* side steps */}
          <mesh position={[0.07, 0.56, sd * (hw + 0.08)]} material={mats.steel}><boxGeometry args={[1.6, 0.04, 0.14]} /></mesh>
          {[-0.45, 0.6].map((x) => <mesh key={x} position={[x, 0.59, sd * (hw + 0.08)]} material={mats.trim}><boxGeometry args={[0.32, 0.015, 0.12]} /></mesh>)}
          {[-0.5, 0.1, 0.6].map((x) => <mesh key={x} position={[x, 0.59, sd * (hw - 0.01)]} material={mats.steel}><boxGeometry args={[0.05, 0.05, 0.14]} /></mesh>)}
          {/* smoked LED tail lights */}
          <mesh position={[rx - 0.01, 1.17, sd * (hw - 0.08)]} material={mats.smokedTail}><boxGeometry args={[0.05, 0.33, 0.15]} /></mesh>
          <mesh position={[rx - 0.032, 1.2, sd * (hw - 0.08)]} material={mats.led}><boxGeometry args={[0.004, 0.012, 0.12]} /></mesh>
        </group>
      ))}

      {/* livery */}
      <SideDecal x={0.12} y={1.02} w={0.42} h={0.33} hw={hw} mat={mats.n13} />
      <SideDecal x={-0.1} y={0.74} w={1.3} h={0.09} hw={hw} mat={mats.sponsors} />
      <SideDecal x={1.68} y={1.19} w={0.4} h={0.062} hw={hw} mat={mats.team} />
      <SideArt x={-1.72} y={1.32} w={1.15} h={1.0} hw={hw} mat={mats.shards} />

      {/* roof platform + 8 amber pods */}
      <RoofPlatform x0={-2.15} x1={0.5} y={1.9} w={1.64} pods={8} podS={0.13} mats={mats} />

      {/* ---------- rear: spare on the door, bumper, hitch, plate ---------- */}
      <group position={[rx - 0.17, 1.05, -0.12]} rotation-z={Math.PI / 2}>
        <OffroadWheel r={0.4} w={0.26} sd={1} face="method" whiteLetters />
      </group>
      <mesh position={[rx - 0.03, 1.05, -0.12]} material={mats.steel}><boxGeometry args={[0.06, 0.2, 0.2]} /></mesh>
      <mesh position={[rx - 0.05, 0.68, 0]} material={mats.steel}><boxGeometry args={[0.18, 0.22, m.width - 0.04]} /></mesh>
      <mesh position={[rx - 0.12, 0.78, 0]} material={mats.trim}><boxGeometry args={[0.1, 0.02, m.width - 0.3]} /></mesh>
      <mesh position={[rx - 0.2, 0.55, 0]} material={mats.steel}><boxGeometry args={[0.16, 0.06, 0.06]} /></mesh>
      <mesh position={[rx - 0.29, 0.6, 0]} material={mats.chrome}><sphereGeometry args={[0.035, 12, 10]} /></mesh>
      <mesh position={[rx - 0.012, 0.93, 0.5]} rotation-y={-Math.PI / 2} material={mats.plate}><planeGeometry args={[0.32, 0.08]} /></mesh>

      {/* chassis under the lift */}
      {sides.map((sd) => <mesh key={sd} position={[0.05, 0.5, sd * 0.42]} material={mats.steel}><boxGeometry args={[4.0, 0.12, 0.08]} /></mesh>)}
    </group>
  );
}
