import { useMemo } from 'react';
import * as THREE from 'three';

/* Shared building blocks for the owner-specific truck models (Tacoma / FJ / 4Runner "SAQR" builds). */

export function textTexture(text: string, opts: { font: string; color: string; w: number; h: number; bg?: string; stroke?: string; skew?: number }) {
  const c = document.createElement('canvas');
  c.width = opts.w; c.height = opts.h;
  const x = c.getContext('2d')!;
  if (opts.bg) { x.fillStyle = opts.bg; x.fillRect(0, 0, c.width, c.height); }
  x.font = opts.font;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  if (opts.skew) x.setTransform(1, 0, -opts.skew, 1, opts.skew * c.height / 2, 0);
  if (opts.stroke) { x.strokeStyle = opts.stroke; x.lineWidth = 6; x.strokeText(text, c.width / 2, c.height / 2 + 4); }
  x.fillStyle = opts.color;
  x.fillText(text, c.width / 2, c.height / 2 + 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** A quad facing +x (readable from the front): top edge at (xT, yT) half-width hT, bottom at (xB, yB) half-width hB. */
export function frontQuad(xT: number, yT: number, hT: number, xB: number, yB: number, hB: number) {
  const g = new THREE.BufferGeometry();
  const p = [xT, yT, hT, xB, yB, hB, xB, yB, -hB, xT, yT, -hT];
  // the viewer's right is -z, so u runs +z → -z
  const uv = [0, 1, (hT - hB) / (2 * hT), 0, 1 - (hT - hB) / (2 * hT), 0, 1, 1];
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}

export function Rod({ a, b, r, children }: { a: [number, number, number]; b: [number, number, number]; r: number; children: React.ReactNode }) {
  const { pos, quat, len } = useMemo(() => {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
    const d = vb.clone().sub(va);
    return { pos: va.add(vb).multiplyScalar(0.5), quat: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()), len: d.length() };
  }, [a, b]);
  return <mesh position={pos} quaternion={quat}><cylinderGeometry args={[r, r, len, 12]} />{children}</mesh>;
}

export function Tube({ pts, r, children }: { pts: [number, number, number][]; r: number; children: React.ReactNode }) {
  const geo = useMemo(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 64, r, 12, false), [pts, r]);
  return <mesh geometry={geo}>{children}</mesh>;
}

/** Bulged fender flare: half-annulus around the wheel arch, extruded outwards. */
export function flareGeometry(R: number, out = 0.11, depth = 0.08) {
  const s = new THREE.Shape();
  const ro = R + out, ri = R - 0.01;
  s.absarc(0, 0, ro, -0.08, Math.PI + 0.08, false);
  s.absarc(0, 0, ri, Math.PI + 0.08, -0.08, true);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 3, curveSegments: 32 });
  return g;
}

export function extrudeExact(s: THREE.Shape, width: number, bevel: number, size: number) {
  const depth = width - bevel * 2;
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: size, bevelOffset: -size, bevelSegments: 4, curveSegments: 28 });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return g;
}

/** Swoosh stripe following a polyline (x,y); the band spans x-offsets o0..o1 from the line. */
export function swooshGeometry(pts: [number, number][], o0: number, o1: number) {
  const s = new THREE.Shape();
  pts.forEach(([x, y], i) => (i ? s.lineTo(x + o0, y) : s.moveTo(x + o0, y)));
  [...pts].reverse().forEach(([x, y]) => s.lineTo(x + o1, y));
  s.closePath();
  return new THREE.ShapeGeometry(s);
}

/** Parallelogram stripe (bed livery) in the x-y plane. */
export function stripeGeometry(top: [number, number], bot: [number, number], yT: number, yB: number) {
  const s = new THREE.Shape();
  s.moveTo(top[0], yT); s.lineTo(top[1], yT); s.lineTo(bot[1], yB); s.lineTo(bot[0], yB); s.closePath();
  return new THREE.ShapeGeometry(s);
}


/* ---------------- shared materials ---------------- */
export type Mats = ReturnType<typeof makeMats>;

export function makeMats(color: string, paintOpts: Partial<THREE.MeshPhysicalMaterialParameters> = {}) {
  return {
    paint: new THREE.MeshPhysicalMaterial({ color, metalness: 0.15, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 2.4, ...paintOpts }),
    trim: new THREE.MeshStandardMaterial({ color: '#121214', roughness: 0.7, metalness: 0.2 }),
    flare: new THREE.MeshStandardMaterial({ color: '#0d0d0f', roughness: 0.85, metalness: 0.05 }),
    steel: new THREE.MeshStandardMaterial({ color: '#151517', roughness: 0.55, metalness: 0.6 }),
    chrome: new THREE.MeshStandardMaterial({ color: '#c8ccd2', roughness: 0.18, metalness: 1 }),
    red: new THREE.MeshStandardMaterial({ color: '#d0141f', roughness: 0.35, metalness: 0.55 }),
    alu: new THREE.MeshStandardMaterial({ color: '#c3c7cd', roughness: 0.3, metalness: 0.9 }),
    amber: new THREE.MeshStandardMaterial({ color: '#ff8c00', emissive: '#ff6a00', emissiveIntensity: 0.85, roughness: 0.25 }),
    amberLed: new THREE.MeshStandardMaterial({ color: '#ffd27a', emissive: '#ffa21a', emissiveIntensity: 1.6 }),
    led: new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#eaf3ff', emissiveIntensity: 2.6 }),
    drl: new THREE.MeshStandardMaterial({ color: '#ffa630', emissive: '#ff8a00', emissiveIntensity: 2 }),
    lens: new THREE.MeshStandardMaterial({ color: '#0e0f12', roughness: 0.1, metalness: 0.9 }),
    liner: new THREE.MeshStandardMaterial({ color: '#040405', roughness: 1, metalness: 0, side: THREE.DoubleSide }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#1b2230', metalness: 0.95, roughness: 0.03, envMapIntensity: 1.3, transparent: true, opacity: 0.96 }),
    tail: new THREE.MeshStandardMaterial({ color: '#c8101b', emissive: '#ff0a14', emissiveIntensity: 0.9, roughness: 0.2 }),
    smokedTail: new THREE.MeshStandardMaterial({ color: '#3a0a0e', emissive: '#ff0a14', emissiveIntensity: 0.9, roughness: 0.15, metalness: 0.4 }),
    tailClear: new THREE.MeshStandardMaterial({ color: '#d9dce2', roughness: 0.1, metalness: 0.6 }),
    frame: new THREE.MeshStandardMaterial({ color: '#2a2b30', roughness: 0.4, metalness: 0.7, side: THREE.DoubleSide }),
    decalBlack: new THREE.MeshStandardMaterial({ color: '#0b0b0c', roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }),
    decalGrey: new THREE.MeshStandardMaterial({ color: '#6c6f75', roughness: 0.5, metalness: 0.3, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }),
  };
}

/** Transparent decal material (canvas texture with alpha). */
export function decalMat(t: THREE.Texture) {
  return new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.45, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false });
}
/** Opaque textured panel (grille, plate, badges). */
export function flatMat(t: THREE.Texture, metal = 0.2, rough = 0.6) {
  return new THREE.MeshStandardMaterial({ map: t, metalness: metal, roughness: rough, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 });
}

/** X-ray mode: fade every shell material (keeps the listed ones solid). */
export function applyXray(mats: Record<string, THREE.Material>, xray: boolean, keep: string[] = ['red', 'alu']) {
  for (const [k, mat] of Object.entries(mats)) {
    if (keep.includes(k)) continue;
    const mm = mat as THREE.MeshStandardMaterial;
    if (mm.userData.baseOpacity === undefined) { mm.userData.baseOpacity = mm.opacity; mm.userData.baseTransparent = mm.transparent; mm.userData.baseDepth = mm.depthWrite; }
    mm.transparent = xray || mm.userData.baseTransparent;
    mm.opacity = xray ? (k === 'paint' ? 0.12 : 0.06) : mm.userData.baseOpacity;
    mm.depthWrite = xray ? false : mm.userData.baseDepth;
    mm.needsUpdate = true;
  }
}

/* ---------------- textures ---------------- */
/** Random black "shattered" splash graphic (FJ rear quarter). */
export function shardsTexture(color = '#0b0b0c', seed = 7) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const x = c.getContext('2d')!;
  let r = seed;
  const rnd = () => { r = (r * 16807) % 2147483647; return (r - 1) / 2147483646; };
  x.fillStyle = color;
  for (let i = 0; i < 70; i++) {
    // denser towards the rear (left of the canvas = rear when viewed from +z)
    const cx = Math.pow(rnd(), 1.6) * 470 + 20, cy = rnd() * 490 + 10, s = 20 + rnd() * 60 * (1 - cx / 600);
    x.beginPath();
    const n = 3 + Math.floor(rnd() * 3);
    for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2 + rnd(); x.lineTo(cx + Math.cos(a) * s * (0.5 + rnd()), cy + Math.sin(a) * s * (0.5 + rnd())); }
    x.closePath(); x.fill();
  }
  x.fillRect(0, 0, 40, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Black MOLLE panel with slot pattern (alpha holes). */
export function molleTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 192;
  const x = c.getContext('2d')!;
  x.fillStyle = '#101012'; x.fillRect(0, 0, 256, 192);
  x.globalCompositeOperation = 'destination-out';
  for (let row = 0; row < 7; row++) for (let col = 0; col < 6; col++) { x.fillRect(14 + col * 40, 12 + row * 25, 26, 12); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Mesh grille pattern (diamond mesh). */
export function meshTexture(bg = '#030304', line = '#2a2b30') {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const x = c.getContext('2d')!;
  x.fillStyle = bg; x.fillRect(0, 0, 512, 256);
  x.strokeStyle = line; x.lineWidth = 5;
  for (let i = -256; i < 768; i += 26) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 256, 256); x.moveTo(i + 256, 0); x.lineTo(i, 256); x.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/* ---------------- parts ---------------- */
/** Square Baja-style LED pod facing +x (amber "X" lens). */
export function SquarePod({ position, s = 0.15, mats }: { position: [number, number, number]; s?: number; mats: Mats }) {
  return (
    <group position={position}>
      <mesh material={mats.steel}><boxGeometry args={[0.08, s, s]} /></mesh>
      <mesh position-x={0.041} material={mats.amber}><boxGeometry args={[0.004, s * 0.82, s * 0.82]} /></mesh>
      {[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([a, b]) => (
        <mesh key={`${a}${b}`} position={[0.044, a * s * 0.2, b * s * 0.2]} rotation-z={Math.PI / 2} material={mats.amberLed}><cylinderGeometry args={[s * 0.09, s * 0.09, 0.004, 10]} /></mesh>
      ))}
      <mesh position={[-0.05, -s * 0.5, 0]} material={mats.steel}><boxGeometry args={[0.04, 0.04, 0.05]} /></mesh>
    </group>
  );
}

/** Low-profile black platform roof rack with a row of pods across the front. */
export function RoofPlatform({ x0, x1, y, w, pods, podS = 0.14, mats }: { x0: number; x1: number; y: number; w: number; pods: number; podS?: number; mats: Mats }) {
  const len = x1 - x0, cx = (x0 + x1) / 2;
  const span = w - 0.2;
  return (
    <group>
      {[-1, 1].map((sd) => <mesh key={sd} position={[cx, y + 0.03, sd * w / 2]} material={mats.steel}><boxGeometry args={[len, 0.07, 0.04]} /></mesh>)}
      {Array.from({ length: Math.round(len / 0.32) + 1 }, (_, i) => x0 + (i * len) / Math.round(len / 0.32)).map((x) => (
        <mesh key={x} position={[x, y + 0.035, 0]} material={mats.steel}><boxGeometry args={[0.035, 0.025, w]} /></mesh>
      ))}
      {[-1, 1].map((sd) => [x0 + 0.15, cx, x1 - 0.15].map((x) => <mesh key={`${sd}${x}`} position={[x, y - 0.03, sd * (w / 2 - 0.05)]} material={mats.steel}><boxGeometry args={[0.06, 0.07, 0.06]} /></mesh>))}
      {/* light bar mount + pods */}
      <mesh position={[x1 + 0.02, y + 0.06, 0]} material={mats.steel}><boxGeometry args={[0.05, 0.04, w]} /></mesh>
      {Array.from({ length: pods }, (_, i) => -span / 2 + (i * span) / (pods - 1)).map((z) => <SquarePod key={z} position={[x1 + 0.07, y + 0.06 + podS / 2, z]} s={podS} mats={mats} />)}
    </group>
  );
}

/** A decal plane on both body sides that reads correctly from outside. */
export function SideDecal({ x, y, w, h, hw, mat, sides = [-1, 1] }: { x: number; y: number; w: number; h: number; hw: number; mat: THREE.Material; sides?: number[] }) {
  return (
    <>
      {sides.map((sd) => (
        <mesh key={sd} position={[x, y, sd * (hw + 0.004)]} rotation-y={sd > 0 ? 0 : Math.PI} material={mat}><planeGeometry args={[w, h]} /></mesh>
      ))}
    </>
  );
}

/** Decal whose layout is tied to the truck (e.g. "denser at the rear"): mirrors the artwork on the left side so it stays rear-facing. */
export function SideArt({ x, y, w, h, hw, mat, sides = [-1, 1] }: { x: number; y: number; w: number; h: number; hw: number; mat: THREE.Material; sides?: number[] }) {
  return (
    <>
      {sides.map((sd) => (
        <mesh key={sd} position={[x, y, sd * (hw + 0.004)]} material={mat}><planeGeometry args={[w, h]} /></mesh>
      ))}
    </>
  );
}

export function useOnce<T>(f: () => T): T { return useMemo(f, []); } // eslint-disable-line react-hooks/exhaustive-deps
