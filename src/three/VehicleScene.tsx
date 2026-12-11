import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Html, Lightformer, OrbitControls, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { useLive, useSettings } from '../store';
import { useTilt } from '../lib/tilt';
import type { VehicleModelId } from '../vehicles';
import { MODELS, bodyGeometry, glassGeometry, gridTexture, shadowTexture, tempColor, type ModelDef } from './models';
import { storage } from '../lib/storage';
import { TacomaSaqr } from './TacomaSaqr';
import { FjSaqr } from './FjSaqr';
import { RunnerSaqr } from './RunnerSaqr';
import { OffroadWheel } from './wheel';
import { display, getMeta } from '../lib/meta';

export type CamView = 'three' | 'side' | 'front' | 'rear' | 'top' | 'chase';

interface SceneProps {
  model: VehicleModelId;
  color: string;
  roofColor: string;
  xray: boolean;
  labels: boolean;
  view: CamView;
  followTilt: boolean;
  autoRotate?: boolean;
  autoChase?: boolean;
  atfKey?: string;
}

const live = () => useLive.getState().values;

export function VehicleScene(props: SceneProps) {
  const low = useSettings((s) => s.lowPower3d);
  return (
    <Canvas key={low ? 'low' : 'hi'} dpr={low ? 0.85 : [1, 1.6]} camera={{ position: [7.4, 3.1, 7.4], fov: 34, near: 0.1, far: 200 }} gl={{ antialias: !low, powerPreference: low ? 'low-power' : 'high-performance' }}>
      <color attach="background" args={['#070708']} />
      <fog attach="fog" args={['#070708', 14, 40]} />
      <ambientLight intensity={0.55} />
      <hemisphereLight args={['#d8dcff', '#200608', 0.6]} />
      <directionalLight position={[-3, 5, 8]} intensity={0.9} />
      <directionalLight position={[6, 9, 4]} intensity={1.6} />
      <directionalLight position={[-6, 4, -5]} intensity={0.25} color="#ff4a54" />
      <pointLight position={[-4, 1.2, 0]} intensity={8} distance={8} color="#ff1a26" />
      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={3} position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[12, 4, 1]} />
        <Lightformer form="rect" intensity={1.5} position={[6, 2, 0]} rotation-y={-Math.PI / 2} scale={[10, 2, 1]} />
        <Lightformer form="rect" intensity={0.35} color="#ff3040" position={[-6, -0.6, 0]} rotation-y={Math.PI / 2} scale={[10, 1, 1]} />
        {/* long soft panels either side so dark/black paint still shows its body lines */}
        <Lightformer form="rect" intensity={1.6} position={[0, 2.5, 7]} rotation-y={Math.PI} scale={[14, 1.2, 1]} />
        <Lightformer form="rect" intensity={1.6} position={[0, 2.5, -7]} scale={[14, 1.2, 1]} />
        <Lightformer form="rect" intensity={1.1} position={[3, 4, 0]} rotation-x={Math.PI / 2} scale={[2, 8, 1]} />
        <Lightformer form="ring" intensity={1} position={[0, 3, 6]} scale={3} />
      </Environment>
      <DriveWorld width={MODELS[props.model].width} low={low} />
      <Suspense fallback={null}>
        <Vehicle {...props} />
      </Suspense>
      <CameraRig view={props.view} autoRotate={props.autoRotate} autoChase={props.autoChase} />
    </Canvas>
  );
}

/** Visual (smoothed) road speed in m/s and distance travelled — shared by everything that moves */
const motion = { v: 0, dist: 0, t: 0 };
function useMotion() {
  useFrame((st, dt) => {
    const d = Math.min(dt, 0.1);
    const target = (live().p0D ?? 0) / 3.6;
    motion.v += (target - motion.v) * Math.min(1, d * 3);
    if (motion.v < 0.02 && target === 0) motion.v = 0;
    motion.dist += motion.v * d;
    motion.t = st.clock.elapsedTime;
  }, -10);
}

function CameraRig({ view, autoRotate, autoChase }: { view: CamView; autoRotate?: boolean; autoChase?: boolean }) {
  const { camera } = useThree();
  const controls = useRef<React.ComponentRef<typeof OrbitControls>>(null);
  const target = useRef<THREE.Vector3 | null>(null);
  const lastUser = useRef(0);
  const chasing = useRef(false);
  const POS: Record<CamView, [number, number, number]> = {
    three: [7.4, 3.1, 7.4], side: [0, 1.6, 10.5], front: [10, 2.2, 0.01], rear: [-10, 2.6, 0.01], top: [0.01, 12.5, 0.01], chase: [-8.6, 3.2, 4.4],
  };
  useEffect(() => { target.current = new THREE.Vector3(...POS[view]); chasing.current = false; lastUser.current = performance.now(); }, [view]);
  // test hook (only with ?qa in the URL): jump the camera to an exact position
  useEffect(() => {
    if (!location.search.includes('qa')) return;
    (window as unknown as { __cam: (p: [number, number, number]) => void }).__cam = (p) => { target.current = new THREE.Vector3(...p); lastUser.current = performance.now() + 1e9; };
  }, []);
  useFrame((st) => {
    const now = performance.now();
    const driving = motion.v > 2.2;
    // automatically swing behind the truck when it starts driving (unless the user is orbiting)
    if (autoChase && view !== 'chase' && now - lastUser.current > 5000) {
      if (driving && !chasing.current) { chasing.current = true; target.current = new THREE.Vector3(...POS.chase); }
      else if (!driving && chasing.current && motion.v < 0.3) { chasing.current = false; target.current = new THREE.Vector3(...POS[view]); }
    }
    if (target.current) {
      camera.position.lerp(target.current, 0.04);
      if (camera.position.distanceTo(target.current) < 0.05) target.current = null;
    }
    // subtle camera shake at speed
    if (driving && (chasing.current || view === 'chase')) {
      const k = Math.min(1, motion.v / 30) * 0.012;
      camera.position.y += Math.sin(st.clock.elapsedTime * 23) * k;
    }
    controls.current?.update();
  });
  return (
    <OrbitControls ref={controls} target={[0, 0.85, 0]} enablePan={false} minDistance={4} maxDistance={18} maxPolarAngle={Math.PI / 2 - 0.04}
      autoRotate={autoRotate} autoRotateSpeed={0.6} enableDamping
      onStart={() => { lastUser.current = performance.now(); target.current = null; chasing.current = false; }} />
  );
}

function roadTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = '#141417'; x.fillRect(0, 0, 512, 128);
  // asphalt grain
  for (let i = 0; i < 1800; i++) { const g = 20 + Math.random() * 18; x.fillStyle = `rgb(${g},${g},${g + 2})`; x.fillRect(Math.random() * 512, Math.random() * 128, 2, 2); }
  x.fillStyle = '#d8d8dc'; x.fillRect(0, 6, 512, 4); x.fillRect(0, 118, 512, 4);
  x.fillStyle = '#e8b21a'; x.fillRect(0, 60, 180, 4); x.fillRect(256, 60, 180, 4);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const ROAD_LEN = 160, ROAD_TILE = 12, POST_GAP = 12, POSTS = 28, ROCKS = 22, ROCK_GAP = 15;

function DriveWorld({ width, low }: { width: number; low?: boolean }) {
  useMotion();
  const grid = useMemo(gridTexture, []);
  const road = useMemo(() => { const t = roadTexture(); t.repeat.set(ROAD_LEN / ROAD_TILE, 1); return t; }, []);
  const posts = useRef<THREE.InstancedMesh>(null);
  const caps = useRef<THREE.InstancedMesh>(null);
  const rocks = useRef<THREE.InstancedMesh>(null);
  const tmp = useMemo(() => new THREE.Object3D(), []);
  const rockSeed = useMemo(() => Array.from({ length: ROCKS }, () => ({ s: 0.25 + Math.random() * 0.6, z: 6 + Math.random() * 9, r: Math.random() * 6 })), []);
  const roadW = width + 4.2;
  useFrame(() => {
    grid.offset.x = motion.dist / 4;
    road.offset.x = motion.dist / ROAD_TILE;
    const wrap = (x: number, span: number) => ((x % span) + span) % span - span / 2;
    for (let i = 0; i < POSTS; i++) {
      const side = i % 2 ? 1 : -1;
      const x = wrap((Math.floor(i / 2) * POST_GAP * 2) + (side > 0 ? POST_GAP : 0) - motion.dist, POSTS * POST_GAP);
      tmp.position.set(x, 0.45, side * (roadW / 2 + 0.5)); tmp.rotation.set(0, 0, 0); tmp.scale.set(1, 1, 1); tmp.updateMatrix();
      posts.current?.setMatrixAt(i, tmp.matrix);
      tmp.position.y = 0.86; tmp.updateMatrix();
      caps.current?.setMatrixAt(i, tmp.matrix);
    }
    rockSeed.forEach((r, i) => {
      const side = i % 2 ? 1 : -1;
      const x = wrap(i * ROCK_GAP * 0.97 + r.r * 3 - motion.dist, ROCKS * ROCK_GAP);
      tmp.position.set(x, r.s * 0.35, side * r.z); tmp.rotation.set(r.r, r.r * 2, 0); tmp.scale.setScalar(r.s); tmp.updateMatrix();
      rocks.current?.setMatrixAt(i, tmp.matrix);
    });
    if (posts.current) posts.current.instanceMatrix.needsUpdate = true;
    if (caps.current) caps.current.instanceMatrix.needsUpdate = true;
    if (rocks.current) rocks.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.002}>
        <circleGeometry args={[60, 64]} />
        <meshStandardMaterial map={grid} roughness={0.9} metalness={0.1} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.001}>
        <planeGeometry args={[ROAD_LEN, roadW]} />
        <meshStandardMaterial map={road} roughness={0.85} metalness={0.05} />
      </mesh>
      <instancedMesh ref={posts} args={[undefined, undefined, POSTS]}>
        <boxGeometry args={[0.1, 0.9, 0.1]} />
        <meshStandardMaterial color="#d9d9de" roughness={0.5} />
      </instancedMesh>
      <instancedMesh ref={caps} args={[undefined, undefined, POSTS]}>
        <boxGeometry args={[0.12, 0.12, 0.12]} />
        <meshStandardMaterial color="#ff1a26" emissive="#ff0a14" emissiveIntensity={1.4} />
      </instancedMesh>
      <instancedMesh ref={rocks} args={[undefined, undefined, ROCKS]} visible={!low}>
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color="#2a2422" roughness={1} flatShading />
      </instancedMesh>
    </group>
  );
}

/** Exhaust puffs: rate follows rpm & throttle, drift backwards with the road */
function Exhaust({ m }: { m: ModelDef }) {
  const N = 26;
  const ref = useRef<THREE.InstancedMesh>(null);
  const tmp = useMemo(() => new THREE.Object3D(), []);
  const parts = useMemo(() => Array.from({ length: N }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0 })), []);
  const acc = useRef(0);
  useFrame((_, dt) => {
    const d = Math.min(dt, 0.1);
    const v = live();
    const rpm = v.p0C ?? 0;
    const thr = v.p11 ?? 0;
    if (rpm > 300) acc.current += d * (2 + rpm / 900 + thr / 15);
    while (acc.current > 1) {
      acc.current -= 1;
      const p = parts.find((q) => q.life <= 0);
      if (p) { p.life = 1; p.x = m.rearFace - 0.12; p.y = 0.33 + (m.lift ?? 0); p.z = m.width / 2 - 0.45; p.vx = -0.6 - Math.random() * 0.5; p.vy = 0.15 + Math.random() * 0.2; }
    }
    parts.forEach((p, i) => {
      if (p.life > 0) {
        p.life -= d * 0.9;
        p.x += (p.vx - motion.v) * d; p.y += p.vy * d;
        const sc = Math.max(0.001, (1 - p.life) * 0.45 * Math.min(1, p.life * 4));
        tmp.position.set(p.x, p.y, p.z); tmp.scale.setScalar(sc);
      } else { tmp.scale.setScalar(0.0001); }
      tmp.updateMatrix();
      ref.current?.setMatrixAt(i, tmp.matrix);
    });
    if (ref.current) ref.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, N]}>
      <sphereGeometry args={[1, 10, 8]} />
      <meshStandardMaterial color="#8a8a92" transparent opacity={0.16} depthWrite={false} />
    </instancedMesh>
  );
}

function Vehicle(p: SceneProps) {
  const m = MODELS[p.model];
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const hasCustom = useSettings((s) => s.vehicles[p.model].hasCustomModel);
  const [customUrl, setCustomUrl] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null;
    if (hasCustom) storage.getModel(p.model).then((b) => { if (b) { url = URL.createObjectURL(b); setCustomUrl(url); } });
    else setCustomUrl(null);
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [hasCustom, p.model]);

  const pitchSmooth = useRef(0);
  useFrame(() => {
    const v = live();
    const acc = v['d.accel'] ?? 0;
    // squat under acceleration, dive under braking
    let target = THREE.MathUtils.degToRad(Math.max(-2.5, Math.min(2.5, acc * 0.35)));
    let roll = 0;
    if (p.followTilt) {
      const t = useTilt.getState();
      if (t.available) { target += THREE.MathUtils.degToRad(t.pitch); roll = THREE.MathUtils.degToRad(t.roll); }
    }
    pitchSmooth.current += (target - pitchSmooth.current) * 0.08;
    if (body.current) {
      // suspension bounce over road texture + idle engine shake
      const rough = Math.min(1, motion.v / 25);
      const t = motion.t;
      const rpm = v.p0C ?? 0;
      body.current.position.y = rough * (Math.sin(t * 7.1) * 0.006 + Math.sin(t * 12.7 + 1) * 0.004) + (rpm > 300 ? Math.sin(t * rpm * 0.1) * 0.0015 : 0);
      body.current.rotation.z = pitchSmooth.current + rough * Math.sin(t * 5.3) * 0.002;
      body.current.rotation.x += (roll - body.current.rotation.x) * 0.08;
    }
  });

  const shadow = useMemo(shadowTexture, []);
  return (
    <group ref={root}>
      <mesh rotation-x={-Math.PI / 2} position-y={0.003}>
        <planeGeometry args={[m.length + 1.4, m.width + 1.2]} />
        <meshBasicMaterial map={shadow} transparent depthWrite={false} />
      </mesh>
      <group ref={body}>
        {customUrl ? <CustomModel url={customUrl} length={m.length} /> : m.custom === 'tacoma-saqr' ? <TacomaSaqr m={m} color={p.color} xray={p.xray} /> : m.custom === 'fj-saqr' ? <FjSaqr m={m} color={p.color} roofColor={p.roofColor} xray={p.xray} /> : m.custom === '4runner-saqr' ? <RunnerSaqr m={m} color={p.color} xray={p.xray} /> : <ProceduralBody m={m} {...p} />}
        {p.xray && <group position-y={m.lift ?? 0}><Drivetrain m={m} atfKey={p.atfKey} labels={p.labels} /></group>}
        {!p.xray && p.labels && <ExteriorLabels m={m} />}
      </group>
      <Wheels m={m} />
      {!useSettings.getState().lowPower3d && <Exhaust m={m} />}
    </group>
  );
}

function CustomModel({ url, length }: { url: string; length: number }) {
  const gltf = useGLTF(url);
  const obj = useMemo(() => {
    const o = gltf.scene.clone(true);
    const box = new THREE.Box3().setFromObject(o);
    const size = box.getSize(new THREE.Vector3());
    const longest = Math.max(size.x, size.z);
    const s = length / (longest || 1);
    o.scale.setScalar(s);
    if (size.z > size.x) o.rotation.y = Math.PI / 2;
    const box2 = new THREE.Box3().setFromObject(o);
    const c = box2.getCenter(new THREE.Vector3());
    o.position.set(-c.x, -box2.min.y, -c.z);
    return o;
  }, [gltf, length]);
  return <primitive object={obj} />;
}

function ProceduralBody({ m, color, roofColor, xray }: { m: ModelDef } & SceneProps) {
  const bodyGeo = useMemo(() => bodyGeometry(m), [m]);
  const glassGeo = useMemo(() => glassGeometry(m), [m]);
  const brake = useRef<THREE.MeshStandardMaterial>(null);
  const brake2 = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(() => {
    const acc = live()['d.accel'] ?? 0;
    const i = acc < -0.8 ? 5 : 0.9;
    if (brake.current) brake.current.emissiveIntensity += (i - brake.current.emissiveIntensity) * 0.3;
    if (brake2.current) brake2.current.emissiveIntensity = brake.current?.emissiveIntensity ?? i;
  });
  const paint = (
    <meshPhysicalMaterial color={color} metalness={0.4} roughness={0.3} envMapIntensity={1.4} clearcoat={1} clearcoatRoughness={0.08} transparent={xray} opacity={xray ? 0.12 : 1} depthWrite={!xray} />
  );
  const black = <meshStandardMaterial color="#121214" roughness={0.75} metalness={0.2} transparent={xray} opacity={xray ? 0.05 : 1} depthWrite={!xray} />;
  const hw = m.width / 2;
  const fx = m.frontFace, rx = m.rearFace;
  return (
    <group>
      <mesh geometry={bodyGeo}>{paint}</mesh>
      {xray && <lineSegments><edgesGeometry args={[bodyGeo, 25]} /><lineBasicMaterial color="#ff2a36" transparent opacity={0.55} /></lineSegments>}
      <mesh geometry={glassGeo}>
        <meshPhysicalMaterial color="#0a0d14" metalness={0.9} roughness={0.05} transparent opacity={xray ? 0.04 : 0.9} depthWrite={!xray} />
      </mesh>
      {/* pillars */}
      {m.pillars.map((pl, i) => {
        const yTop = 1.74, yBot = 1.28;
        return (
          <mesh key={i} position={[pl.x, (yTop + yBot) / 2, 0]}>
            <boxGeometry args={[pl.w, yTop - yBot, m.width + 0.02]} />
            {pl.paint ? paint : black}
          </mesh>
        );
      })}
      {m.roofCap && (
        <mesh position={[(m.roofCap.x0 + m.roofCap.x1) / 2, m.roofCap.y + 0.015, 0]}>
          <boxGeometry args={[m.roofCap.x1 - m.roofCap.x0, 0.05, m.width - 0.04]} />
          <meshPhysicalMaterial color={roofColor} roughness={0.3} clearcoat={1} transparent={xray} opacity={xray ? 0.12 : 1} />
        </mesh>
      )}
      {m.bedCover && (
        <mesh position={[(m.bedCover.x0 + m.bedCover.x1) / 2, m.bedCover.y + 0.03, 0]}>
          <boxGeometry args={[m.bedCover.x1 - m.bedCover.x0, 0.025, m.width - 0.18]} />
          {black}
        </mesh>
      )}
      {m.hoodScoop && (
        <mesh position={[m.hoodScoop.x, m.hoodScoop.y + 0.05, 0]} rotation-z={m.hoodScoop.slope}>
          <boxGeometry args={[0.55, 0.07, 0.62]} />
          {paint}
        </mesh>
      )}
      {/* bumpers & skid */}
      <mesh position={[fx + 0.03, 0.62, 0]}><boxGeometry args={[0.2, 0.26, m.width + 0.02]} />{black}</mesh>
      <mesh position={[rx - 0.03, 0.6, 0]}><boxGeometry args={[0.18, 0.22, m.width]} />{black}</mesh>
      <mesh position={[m.frontAxle + 0.55, 0.36, 0]} rotation-z={0.25}><boxGeometry args={[0.6, 0.03, 1.0]} /><meshStandardMaterial color="#2a2a30" metalness={0.8} roughness={0.35} /></mesh>
      {/* grille */}
      <mesh position={[fx + 0.012, m.headlightY - 0.02, 0]}>
        <boxGeometry args={[0.03, 0.26, m.width * 0.52]} />
        <meshStandardMaterial color="#060607" roughness={0.6} />
      </mesh>
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[fx + 0.03, m.headlightY - 0.1 + i * 0.08, 0]}>
          <boxGeometry args={[0.015, 0.018, m.width * 0.5]} />
          <meshStandardMaterial color="#3a3a42" metalness={0.9} roughness={0.25} />
        </mesh>
      ))}
      {/* headlights */}
      {[-1, 1].map((sd) => m.roundLights ? (
        <group key={sd} position={[fx + 0.02, m.headlightY, sd * (hw - 0.28)]} rotation-z={Math.PI / 2}>
          <mesh><cylinderGeometry args={[0.12, 0.12, 0.05, 32]} /><meshStandardMaterial color="#fff" emissive="#fff3d6" emissiveIntensity={2.2} /></mesh>
          <mesh position-y={-0.01}><torusGeometry args={[0.13, 0.02, 12, 32]} /><meshStandardMaterial color="#222" metalness={0.8} roughness={0.3} /></mesh>
        </group>
      ) : (
        <mesh key={sd} position={[fx - 0.03, m.headlightY + 0.04, sd * (hw - 0.26)]}>
          <boxGeometry args={[0.12, 0.11, 0.38]} />
          <meshStandardMaterial color="#fff" emissive="#fff3d6" emissiveIntensity={2.2} />
        </mesh>
      ))}
      {/* tail lights */}
      {[-1, 1].map((sd) => (
        <mesh key={sd} position={[rx - 0.015, (m.tailY[0] + m.tailY[1]) / 2, sd * (hw - 0.1)]}>
          <boxGeometry args={[0.04, m.tailY[1] - m.tailY[0], 0.14]} />
          <meshStandardMaterial ref={sd < 0 ? brake : brake2} color="#ff1a26" emissive="#ff0a14" emissiveIntensity={0.9} />
        </mesh>
      ))}
      {/* mirrors */}
      {[-1, 1].map((sd) => {
        const mx = m.glass.reduce((a, g) => Math.max(a, g[0]), -9) - 0.1;
        return (
          <mesh key={sd} position={[mx, 1.32, sd * (hw + 0.1)]}>
            <boxGeometry args={[0.12, 0.17, 0.2]} />
            {black}
          </mesh>
        );
      })}
      {/* rock sliders */}
      {[-1, 1].map((sd) => (
        <mesh key={sd} position={[(m.frontAxle + m.rearAxle) / 2 + (m.bedCover ? 0.6 : 0), 0.5, sd * (hw - 0.02)]}>
          <boxGeometry args={[Math.abs(m.frontAxle - m.rearAxle) - 1.15 - (m.bedCover ? 1.2 : 0), 0.08, 0.14]} />
          {black}
        </mesh>
      ))}
      {/* fender flares */}
      {m.flares && [m.frontAxle, m.rearAxle].flatMap((ax) => [-1, 1].map((sd) => (
        <mesh key={`${ax}${sd}`} position={[ax, m.bodyBottom, sd * (hw + 0.01)]}>
          <torusGeometry args={[m.archR + 0.03, 0.05, 8, 32, Math.PI]} />
          {black}
        </mesh>
      )))}
      {m.spare && (
        <group position={[rx - 0.14, 1.0, 0.25]} rotation-z={Math.PI / 2}>
          <mesh><cylinderGeometry args={[0.38, 0.38, 0.24, 32]} /><meshStandardMaterial color="#141416" roughness={0.9} /></mesh>
          <mesh position-y={-0.125}><cylinderGeometry args={[0.2, 0.2, 0.02, 24]} /><meshStandardMaterial color="#3a3a42" metalness={0.7} roughness={0.3} /></mesh>
        </group>
      )}
      {m.roofRack && (
        <group position={[-0.8, 1.9, 0]}>
          {[-1, 1].map((sd) => <mesh key={sd} position={[0, 0, sd * 0.78]}><boxGeometry args={[2.4, 0.04, 0.04]} /><meshStandardMaterial color="#111" /></mesh>)}
          {[-1.1, -0.4, 0.3, 1.0].map((x) => <mesh key={x} position={[x, 0, 0]}><boxGeometry args={[0.04, 0.04, 1.6]} /><meshStandardMaterial color="#111" /></mesh>)}
        </group>
      )}
      {m.roofRails && [-1, 1].map((sd) => (
        <mesh key={sd} position={[-0.9, 1.81, sd * (hw - 0.12)]}><boxGeometry args={[2.6, 0.04, 0.05]} /><meshStandardMaterial color="#111" metalness={0.4} /></mesh>
      ))}
      {m.spoiler && <mesh position={[rx + 0.06, 1.73, 0]}><boxGeometry args={[0.18, 0.04, m.width - 0.2]} />{black}</mesh>}
    </group>
  );
}

function Wheels({ m }: { m: ModelDef }) {
  const refs = useRef<THREE.Group[]>([]);
  useFrame((_, dt) => {
    const d = (motion.v / m.tyreR) * Math.min(dt, 0.1);
    refs.current.forEach((g) => { if (g) g.rotation.z -= d; });
  });
  const w = m.tyreW ?? 0.3;
  const tread = useMemo(() => new THREE.CylinderGeometry(m.tyreR, m.tyreR, w, 40, 1, true), [m.tyreR, w]);
  const inset = m.track ?? 0.12;
  const positions: [number, number][] = [[m.frontAxle, 1], [m.frontAxle, -1], [m.rearAxle, 1], [m.rearAxle, -1]];
  return (
    <>
      {positions.map(([x, sd], i) => (
        <group key={i} position={[x, m.tyreR, sd * (m.width / 2 - inset)]}>
          <group ref={(el) => { if (el) refs.current[i] = el; }}>
            <group rotation-x={Math.PI / 2}>
              {m.wheelStyle && m.wheelStyle !== 'stock' ? <OffroadWheel r={m.tyreR} w={w} sd={sd} face={m.wheelStyle} whiteLetters={m.whiteLetters} /> : (
                <>
                  <mesh geometry={tread}><meshStandardMaterial color="#121214" roughness={0.95} side={THREE.DoubleSide} /></mesh>
                  {[-0.15, 0.15].map((y) => (
                    <mesh key={y} position-y={y} rotation-x={Math.PI / 2}><torusGeometry args={[m.tyreR - 0.06, 0.06, 10, 36]} /><meshStandardMaterial color="#141416" roughness={0.9} /></mesh>
                  ))}
                  <mesh position-y={sd * 0.12}><cylinderGeometry args={[m.tyreR - 0.13, m.tyreR - 0.13, 0.05, 32]} /><meshStandardMaterial color="#2c2c33" metalness={0.85} roughness={0.28} /></mesh>
                  {[0, 1, 2, 3, 4, 5].map((k) => (
                    <mesh key={k} position-y={sd * 0.15} rotation-y={(k * Math.PI) / 3}>
                      <boxGeometry args={[0.05, 0.03, (m.tyreR - 0.14) * 2]} />
                      <meshStandardMaterial color="#1a1a1f" metalness={0.6} roughness={0.4} />
                    </mesh>
                  ))}
                  <mesh position-y={sd * 0.16}><cylinderGeometry args={[0.06, 0.06, 0.03, 16]} /><meshStandardMaterial color="#ff2a36" emissive="#ff0a14" emissiveIntensity={0.6} /></mesh>
                </>
              )}
            </group>
          </group>
          {/* brake caliper (does not spin) */}
          <mesh position={[0.12, 0.08, -sd * 0.04]}><boxGeometry args={[0.1, 0.16, 0.06]} /><meshStandardMaterial color="#c4101b" metalness={0.4} roughness={0.4} /></mesh>
        </group>
      ))}
    </>
  );
}

/* ---------------- X-ray drivetrain ---------------- */
function Drivetrain({ m, atfKey, labels }: { m: ModelDef; atfKey?: string; labels: boolean }) {
  const engine = useRef<THREE.Mesh>(null);
  const engineMat = useRef<THREE.MeshStandardMaterial>(null);
  const radMat = useRef<THREE.MeshStandardMaterial>(null);
  const transMat = useRef<THREE.MeshStandardMaterial>(null);
  const battMat = useRef<THREE.MeshStandardMaterial>(null);
  const catMat = useRef<THREE.MeshStandardMaterial>(null);
  const fuel = useRef<THREE.Mesh>(null);
  const shafts = useRef<THREE.Mesh[]>([]);
  const ex0 = m.engineX[0], ex1 = m.engineX[1];
  const ecx = (ex0 + ex1) / 2;
  const tx0 = ex0 - 0.85;
  const tcx = tx0 - 0.12;
  useFrame((st) => {
    const v = live();
    const rpm = v.p0C ?? 0;
    if (engine.current) engine.current.position.y = 0.92 + (rpm > 300 ? Math.sin(st.clock.elapsedTime * rpm * 0.05) * 0.003 : 0);
    engineMat.current?.color.copy(tempColor(v.p05));
    engineMat.current?.emissive.copy(tempColor(v.p05)).multiplyScalar(0.35);
    radMat.current?.color.copy(tempColor(v.p05));
    const atf = atfKey ? v[atfKey] : undefined;
    transMat.current?.color.copy(tempColor(atf, 30, 85, 115));
    const b = v['d.batt'];
    battMat.current?.color.set(b === undefined ? '#555' : b < 11.8 ? '#ff2a36' : b < 12.4 ? '#ffb020' : '#2bd576');
    const cat = v.p3C;
    if (catMat.current) { catMat.current.emissiveIntensity = cat ? Math.min(3, Math.max(0, (cat - 200) / 200)) : 0.2; }
    const f = Math.max(0.02, (v.p2F ?? 50) / 100);
    if (fuel.current) { fuel.current.scale.y = f; fuel.current.position.y = 0.32 + (0.26 * f) / 2; }
    const ds = (rpm / 60) * 2 * Math.PI * 0.016;
    shafts.current.forEach((s) => { if (s) { s.rotation.order = 'ZYX'; s.rotation.y += ds; } });
  });
  const metal = <meshStandardMaterial color="#6a6a75" metalness={0.8} roughness={0.35} />;
  return (
    <group>
      {/* radiator */}
      <mesh position={[m.frontFace - 0.18, 0.95, 0]}><boxGeometry args={[0.05, 0.5, m.width * 0.6]} /><meshStandardMaterial ref={radMat} color="#2bd576" transparent opacity={0.85} /></mesh>
      {/* V6 engine */}
      <mesh ref={engine} position={[ecx, 0.92, 0]}>
        <boxGeometry args={[ex1 - ex0, 0.42, 0.62]} />
        <meshStandardMaterial ref={engineMat} color="#2bd576" metalness={0.4} roughness={0.4} />
      </mesh>
      {[-1, 1].map((sd) => (
        <mesh key={sd} position={[ecx, 1.12, sd * 0.24]} rotation-x={sd * 0.5}><boxGeometry args={[ex1 - ex0 - 0.05, 0.12, 0.3]} /><meshStandardMaterial color="#1c1c22" metalness={0.6} /></mesh>
      ))}
      {/* intake */}
      <mesh position={[ecx + 0.1, 1.2, 0]}><boxGeometry args={[0.5, 0.1, 0.3]} /><meshStandardMaterial color="#ff2a36" metalness={0.5} roughness={0.3} /></mesh>
      {/* battery */}
      <mesh position={[ex1 - 0.05, 1.0, -(m.width / 2 - 0.35)]}><boxGeometry args={[0.25, 0.2, 0.18]} /><meshStandardMaterial ref={battMat} color="#2bd576" /></mesh>
      {/* transmission */}
      <mesh position={[tcx + 0.42, 0.72, 0]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.2, 0.13, 0.85, 20]} />
        <meshStandardMaterial ref={transMat} color="#3aa0ff" metalness={0.5} roughness={0.35} />
      </mesh>
      {/* transfer case */}
      <mesh position={[tcx - 0.1, 0.62, 0.08]}><boxGeometry args={[0.28, 0.26, 0.3]} />{metal}</mesh>
      {/* driveshafts */}
      <mesh ref={(e) => { if (e) shafts.current[0] = e; }} position={[(tcx - 0.2 + m.rearAxle) / 2, 0.5, 0.05]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.04, 0.04, Math.abs(tcx - 0.2 - m.rearAxle), 10]} />
        <meshStandardMaterial color="#ffb020" metalness={0.7} roughness={0.3} />
      </mesh>
      <mesh ref={(e) => { if (e) shafts.current[1] = e; }} position={[(tcx + m.frontAxle) / 2, 0.48, 0.18]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.035, 0.035, Math.abs(m.frontAxle - tcx), 10]} />
        <meshStandardMaterial color="#ffb020" metalness={0.7} roughness={0.3} />
      </mesh>
      {/* axles + diffs */}
      <mesh position={[m.rearAxle, m.tyreR - (m.lift ?? 0), 0]} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.05, 0.05, m.width - 0.3, 12]} />{metal}</mesh>
      <mesh position={[m.rearAxle, m.tyreR - (m.lift ?? 0), 0.05]}><sphereGeometry args={[0.16, 20, 16]} />{metal}</mesh>
      <mesh position={[m.frontAxle, m.tyreR - (m.lift ?? 0), 0.18]}><sphereGeometry args={[0.13, 20, 16]} />{metal}</mesh>
      {[-1, 1].map((sd) => (
        <mesh key={sd} position={[m.frontAxle, m.tyreR - (m.lift ?? 0), sd * 0.45]} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.03, 0.03, 0.6, 8]} />{metal}</mesh>
      ))}
      {/* fuel tank (outer + level) */}
      <mesh position={[(m.tankX[0] + m.tankX[1]) / 2, 0.45, -0.25]}>
        <boxGeometry args={[m.tankX[1] - m.tankX[0], 0.28, 0.75]} />
        <meshStandardMaterial color="#888" transparent opacity={0.18} />
      </mesh>
      <mesh ref={fuel} position={[(m.tankX[0] + m.tankX[1]) / 2, 0.45, -0.25]}>
        <boxGeometry args={[m.tankX[1] - m.tankX[0] - 0.03, 0.26, 0.72]} />
        <meshStandardMaterial color="#ffb020" emissive="#ff8a00" emissiveIntensity={0.5} transparent opacity={0.85} />
      </mesh>
      {/* exhaust + catalytic converter */}
      <mesh position={[(ex0 - 0.3 + m.rearFace) / 2, 0.38, 0.55]} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.035, 0.035, Math.abs(ex0 - 0.3 - m.rearFace), 10]} /><meshStandardMaterial color="#555" metalness={0.9} roughness={0.3} /></mesh>
      <mesh position={[ex0 - 0.2, 0.42, 0.55]} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.09, 0.09, 0.4, 16]} /><meshStandardMaterial ref={catMat} color="#552222" emissive="#ff3b00" emissiveIntensity={0.2} metalness={0.6} /></mesh>
      <mesh position={[m.rearAxle - 0.6, 0.42, 0.55]} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.12, 0.12, 0.55, 16]} /><meshStandardMaterial color="#444" metalness={0.8} /></mesh>
      {labels && (
        <>
          <Label pos={[ecx, 1.55, 0]} title="Engine" keys={['p0C', 'p05']} />
          <Label pos={[tcx + 0.4, 1.15, 0]} title="Transmission" keys={atfKey ? ['d.gear', atfKey] : ['d.gear']} />
          <Label pos={[(m.tankX[0] + m.tankX[1]) / 2, 1.0, -0.4]} title="Fuel tank" keys={['p2F', 'd.fuelL']} />
          <Label pos={[ex1 - 0.05, 1.45, -(m.width / 2 - 0.35)]} title="Battery" keys={['d.batt']} />
          <Label pos={[ex0 - 0.2, 0.85, 0.7]} title="Catalyst" keys={['p3C']} />
          <Label pos={[m.frontFace - 0.18, 1.35, 0.5]} title="Intake" keys={['p0F', 'p10']} />
        </>
      )}
    </group>
  );
}

function ExteriorLabels({ m }: { m: ModelDef }) {
  return (
    <>
      <Label pos={[m.frontAxle, 1.5, m.width / 2]} title="Engine" keys={['p0C', 'p05']} />
      <Label pos={[m.rearAxle, 1.15, m.width / 2 + 0.2]} title="Wheels" keys={['p0D']} />
      <Label pos={[(m.tankX[0] + m.tankX[1]) / 2, 2.0, 0]} title="Fuel" keys={['p2F', 'd.instEcon']} />
    </>
  );
}

function Label({ pos, title, keys }: { pos: [number, number, number]; title: string; keys: string[] }) {
  return (
    <Html position={pos} center={false} zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
      <div className="hud-label">
        <span>{title}</span>
        {keys.map((k) => <LabelValue key={k} k={k} />)}
      </div>
    </Html>
  );
}

function LabelValue({ k }: { k: string }) {
  const v = useLive((s) => s.values[k]);
  const units = useSettings((s) => s.units);
  const meta = getMeta(k);
  if (!meta) return null;
  const d = display(meta, v, units);
  return <b>{d.text}<small style={{ fontSize: 10, color: '#8b8b96', marginLeft: 3 }}>{d.unit}</small></b>;
}
