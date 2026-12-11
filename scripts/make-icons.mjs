// Generates PWA PNG icons (gauge with redline needle) with zero dependencies.
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const SS = 3;
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const p = pixel((x + (sx + 0.5) / SS) / size, (y + (sy + 0.5) / SS) / size);
        r += p[0] * p[3]; g += p[1] * p[3]; b += p[2] * p[3]; a += p[3];
      }
      const o = y * (size * 4 + 1) + 1 + x * 4;
      const n = SS * SS;
      raw[o] = a ? r / a : 0; raw[o + 1] = a ? g / a : 0; raw[o + 2] = a ? b / a : 0; raw[o + 3] = (a / n) * 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}
function design(maskable) {
  const s = maskable ? 0.72 : 0.9; // safe zone scaling for maskable
  return (u, v) => {
    const x = (u - 0.5) / s, y = (v - 0.5) / s;
    const BG = [12, 12, 14, 1];
    if (!maskable) {
      // rounded square background
      const q = 0.5 / 0.9, rr = 0.12;
      const dx = Math.max(Math.abs(x) - (q - rr), 0), dy = Math.max(Math.abs(y) - (q - rr), 0);
      if (Math.hypot(dx, dy) > rr) return [0, 0, 0, 0];
    }
    const r = Math.hypot(x, y);
    const ang = Math.atan2(y, x); // -PI..PI, 0 = right
    // gauge arc from 135deg to 405deg (270 sweep), measured clockwise from +x
    let a = ang < 0 ? ang + 2 * Math.PI : ang;
    let t = (a - 0.75 * Math.PI) / (1.5 * Math.PI); if (t < 0) t += 2 * Math.PI / (1.5 * Math.PI);
    const inArc = t >= 0 && t <= 1;
    if (inArc && r > 0.36 && r < 0.43) return t > 0.75 ? [230, 20, 35, 1] : [235, 235, 238, 1];
    // ticks
    if (inArc && r > 0.29 && r < 0.34) { const k = t * 10; if (Math.abs(k - Math.round(k)) < 0.06) return t > 0.75 ? [230, 20, 35, 1] : [150, 150, 155, 1]; }
    // needle towards t = 0.82
    const na = 0.75 * Math.PI + 0.82 * 1.5 * Math.PI;
    const nx = Math.cos(na), ny = Math.sin(na);
    const along = x * nx + y * ny, perp = Math.abs(-x * ny + y * nx);
    if (along > -0.05 && along < 0.38 && perp < 0.022 * (1 - along / 0.5)) return [255, 30, 45, 1];
    if (r < 0.06) return [255, 30, 45, 1];
    if (r < 0.085) return [40, 40, 44, 1];
    return BG;
  };
}
mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', png(192, design(false)));
writeFileSync('public/icons/icon-512.png', png(512, design(false)));
writeFileSync('public/icons/icon-512-maskable.png', png(512, design(true)));
console.log('icons written');
