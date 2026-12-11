import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { WheelFace } from './models';

/** Sidewall lettering ("YOKOHAMA · GEOLANDAR A/T") drawn around a circle, for a RingGeometry with planar UVs. */
function sidewallTexture(outer: number, rMid: number) {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const x = c.getContext('2d')!;
  const R = (rMid / outer) * 512;
  x.fillStyle = '#e9e9e6';
  x.font = '900 44px "Arial Black", Impact, sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  const arc = (text: string, a0: number, step: number, flip: boolean) => {
    [...text].forEach((ch, i) => {
      const a = a0 + i * step;
      x.save();
      x.translate(512 + R * Math.cos(a), 512 + R * Math.sin(a));
      x.rotate(a + (flip ? -Math.PI / 2 : Math.PI / 2));
      x.fillText(ch, 0, 0);
      x.restore();
    });
  };
  const st = 0.088;
  arc('YOKOHAMA', -Math.PI / 2 - (st * 7) / 2, st, false);
  arc('GEOLANDAR A/T', Math.PI / 2 + (st * 12) / 2, -st, true);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * Off-road tyre + wheel (local frame: axle = +y, sd = outward side).
 *  - beadlock: black 8-spoke with bolted black ring (Tacoma)
 *  - method:   black 10-spoke with a machined silver ring (FJ)
 *  - mesh:     black 15-spoke (4Runner)
 */
export function OffroadWheel({ r, w, sd, face = 'beadlock', whiteLetters }: { r: number; w: number; sd: number; face?: WheelFace; whiteLetters?: boolean }) {
  const rim = 0.235;
  const tyre = useMemo(() => {
    const h = w / 2;
    const pts = [
      [rim, -h + 0.02], [r - 0.07, -h], [r - 0.025, -h + 0.015], [r - 0.004, -h + 0.05], [r, -h + 0.09],
      [r, h - 0.09], [r - 0.004, h - 0.05], [r - 0.025, h - 0.015], [r - 0.07, h], [rim, h - 0.02],
    ].map(([a, b]) => new THREE.Vector2(a, b));
    return new THREE.LatheGeometry(pts, 56);
  }, [r, w]);
  const letters = useMemo(() => (whiteLetters ? sidewallTexture(r - 0.03, (rim + r) / 2 + 0.01) : null), [whiteLetters, r]);
  const lugs = useRef<THREE.InstancedMesh>(null);
  const bolts = useRef<THREE.InstancedMesh>(null);
  const N = 34, ROWS = [-0.115, -0.045, 0.045, 0.115];
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    ROWS.forEach((y, ri) => {
      for (let k = 0; k < N; k++) {
        const shoulder = ri === 0 || ri === 3;
        const a = ((k + (ri % 2 ? 0.5 : 0)) / N) * Math.PI * 2;
        const rr = r + (shoulder ? 0.004 : 0.012);
        o.position.set(rr * Math.cos(a), y * (w / 0.3), rr * Math.sin(a));
        o.rotation.set(0, -a, (ri % 2 ? 0.25 : -0.25) * (shoulder ? 0 : 1));
        o.scale.set(1, shoulder ? 1.25 : 1, 1);
        o.updateMatrix();
        lugs.current?.setMatrixAt(ri * N + k, o.matrix);
      }
    });
    if (lugs.current) lugs.current.instanceMatrix.needsUpdate = true;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      o.position.set(0.212 * Math.cos(a), sd * (w / 2 - 0.004), 0.212 * Math.sin(a));
      o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); o.updateMatrix();
      bolts.current?.setMatrixAt(k, o.matrix);
    }
    if (bolts.current) bolts.current.instanceMatrix.needsUpdate = true;
  }, [r, w, sd]); // eslint-disable-line react-hooks/exhaustive-deps

  const faceY = sd * (w / 2 - 0.045);
  const spokes = face === 'mesh' ? 15 : face === 'method' ? 10 : 8;
  const ringColor = face === 'method' ? '#bfc3c9' : '#141416';
  return (
    <group>
      <mesh geometry={tyre}><meshStandardMaterial color="#17171a" roughness={0.96} side={THREE.DoubleSide} /></mesh>
      {letters && (
        <mesh position-y={sd * (w / 2 - 0.006)} rotation-x={sd > 0 ? -Math.PI / 2 : Math.PI / 2}>
          <ringGeometry args={[rim + 0.02, r - 0.03, 64, 1]} />
          <meshStandardMaterial map={letters} transparent roughness={0.8} depthWrite={false} polygonOffset polygonOffsetFactor={-2} />
        </mesh>
      )}
      <instancedMesh ref={lugs} args={[undefined, undefined, N * ROWS.length]}>
        <boxGeometry args={[0.03, 0.06, 0.05]} />
        <meshStandardMaterial color="#1b1b1e" roughness={0.95} />
      </instancedMesh>
      {/* rim barrel + face */}
      <mesh><cylinderGeometry args={[rim, rim, w - 0.05, 40, 1, true]} /><meshStandardMaterial color="#101012" roughness={0.5} metalness={0.5} side={THREE.DoubleSide} /></mesh>
      <mesh position-y={faceY}><cylinderGeometry args={[rim - 0.01, rim - 0.01, 0.02, 40]} /><meshStandardMaterial color="#0c0c0e" roughness={0.55} metalness={0.4} /></mesh>
      {/* outer ring (bolted beadlock / machined lip) */}
      <mesh position-y={sd * (w / 2 - (face === 'method' ? 0.008 : 0.018))}>
        <cylinderGeometry args={[face === 'method' ? 0.242 : 0.232, face === 'method' ? 0.242 : 0.232, 0.026, 48, 1, false]} />
        <meshStandardMaterial color={ringColor} roughness={face === 'method' ? 0.3 : 0.45} metalness={face === 'method' ? 0.55 : 0.6} />
      </mesh>
      <mesh position-y={sd * (w / 2 - 0.004)}><cylinderGeometry args={[0.192, 0.192, 0.03, 40]} /><meshStandardMaterial color="#09090a" roughness={0.6} metalness={0.3} /></mesh>
      {face !== 'mesh' && (
        <instancedMesh ref={bolts} args={[undefined, undefined, 24]}>
          <cylinderGeometry args={[0.0085, 0.0085, 0.012, 6]} />
          <meshStandardMaterial color={face === 'method' ? '#2a2b30' : '#4a4b52'} metalness={0.9} roughness={0.3} />
        </instancedMesh>
      )}
      {/* radial spokes */}
      {Array.from({ length: spokes }, (_, k) => {
        const a = (k * Math.PI * 2) / spokes;
        const len = 0.19 - 0.06;
        return (
          <mesh key={k} position={[Math.cos(a) * (0.06 + len / 2), faceY + sd * 0.016, Math.sin(a) * (0.06 + len / 2)]} rotation-y={-a}>
            <boxGeometry args={[len, 0.022, face === 'mesh' ? 0.024 : face === 'method' ? 0.038 : 0.045]} />
            <meshStandardMaterial color="#16171a" roughness={0.45} metalness={0.55} />
          </mesh>
        );
      })}
      {/* hub + lug nuts */}
      <mesh position-y={faceY + sd * 0.028}><cylinderGeometry args={[0.065, 0.07, 0.03, 24]} /><meshStandardMaterial color="#1c1c20" metalness={0.7} roughness={0.35} /></mesh>
      {[0, 1, 2, 3, 4, 5].map((k) => (
        <mesh key={k} position={[0.05 * Math.cos((k * Math.PI) / 3), faceY + sd * 0.046, 0.05 * Math.sin((k * Math.PI) / 3)]}><cylinderGeometry args={[0.009, 0.009, 0.014, 6]} /><meshStandardMaterial color="#55565d" metalness={0.9} roughness={0.25} /></mesh>
      ))}
    </group>
  );
}
