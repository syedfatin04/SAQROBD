import type { Transport } from './types';
import type { VehicleModelId } from '../../vehicles';
import { VEHICLES } from '../../vehicles';

/**
 * Simulated ELM327 + Toyota ECUs. Speaks the real protocol (CAN 11-bit, headers on, spaces off)
 * so the whole parsing pipeline is exercised. Simulates a looping drive cycle.
 */
const SUPPORTED = [
  0x01, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0b, 0x0c, 0x0d, 0x0e, 0x0f, 0x10, 0x11, 0x13, 0x15, 0x19, 0x1c, 0x1f, 0x20,
  0x21, 0x24, 0x28, 0x2e, 0x2f, 0x30, 0x31, 0x33, 0x3c, 0x3d, 0x40,
  0x41, 0x42, 0x43, 0x44, 0x45, 0x46, 0x47, 0x49, 0x4a, 0x4c, 0x4d, 0x4e, 0x51,
];
const VINS: Record<VehicleModelId, string> = { fj: 'JTEBU11F0DEMO0001', '4runner': 'JTEBU5JRDEMO00001', tacoma: '3TMCZ5ANDEMO00001' };

export function createDemoTransport(vehicle: VehicleModelId): Transport {
  const dataCbs: ((s: string) => void)[] = [];
  const discCbs: (() => void)[] = [];
  const t0 = Date.now();
  const profile = VEHICLES[vehicle];
  let header = '7DF';
  let stored = ['P0171'];
  let pending = ['P0300'];
  let absCodes = [[0x52, 0x41, 0x00, 0x09]]; // C1241 active
  let fuel = 63;
  let lastT = Date.now();
  let closed = false;

  const sim = () => {
    const now = Date.now();
    const dt = (now - lastT) / 1000;
    lastT = now;
    const t = (now - t0) / 1000;
    const cyc = t % 90;
    let speed: number, throttle: number;
    if (cyc < 8) { speed = 0; throttle = 0; }
    else if (cyc < 24) { const k = (cyc - 8) / 16; speed = 105 * Math.sin((k * Math.PI) / 2); throttle = 55 - k * 25; }
    else if (cyc < 44) { speed = 105 + 4 * Math.sin(t / 3); throttle = 22 + 3 * Math.sin(t / 2); }
    else if (cyc < 56) { const k = (cyc - 44) / 12; speed = 105 * (1 - k); throttle = 0; }
    else if (cyc < 62) { speed = 0; throttle = 0; }
    else { const k = (cyc - 62) / 28; speed = 45 * Math.sin(k * Math.PI) + 8 * Math.sin(t); throttle = 18 + 12 * Math.cos(k * Math.PI * 4); }
    speed = Math.max(0, speed);
    const gears = profile.gears;
    const wheelRpm = (speed / 3.6 / (Math.PI * profile.tyreDiameter)) * 60;
    let rpm = 680 + 25 * Math.sin(t * 3);
    let gear = 0;
    if (speed > 3) {
      for (let g = 0; g < gears.length; g++) {
        const r = wheelRpm * gears[g] * profile.finalDrive;
        gear = g + 1;
        if (r < 2200 + throttle * 40) { rpm = Math.max(r, 800); break; }
        rpm = r;
      }
    }
    const warm = Math.min(1, t / 240);
    const coolant = 22 + 68 * warm + (throttle > 40 ? 3 : 0);
    const load = Math.min(100, 18 + throttle * 1.2 + (speed > 0 ? 6 : 0));
    const maf = (rpm / 1000) * (2.2 + load * 0.25) * (profile.displacementL / 4);
    const map = 30 + load * 0.7;
    fuel = Math.max(5, fuel - maf * dt * 0.00004);
    const atf = 25 + 60 * warm + (speed > 80 ? 8 : 0);
    return { speed, rpm, throttle, coolant, load, maf, map, fuel, t, atf, gear, warm };
  };

  const hex = (n: number, w = 2) => Math.max(0, Math.round(n)).toString(16).toUpperCase().padStart(w, '0').slice(-w);

  const pidBytes = (pid: number, s: ReturnType<typeof sim>): number[] | null => {
    const w = (v: number) => [(v >> 8) & 0xff, v & 0xff];
    switch (pid) {
      case 0x01: return [0x81, 0x07, 0x65, 0x00];
      case 0x03: return [s.warm < 0.3 ? 1 : s.throttle === 0 && s.speed > 20 ? 4 : 2, 0];
      case 0x04: return [Math.round((s.load * 255) / 100)];
      case 0x05: return [Math.round(s.coolant + 40)];
      case 0x06: return [128 + Math.round(4 * Math.sin(s.t * 2))];
      case 0x07: return [128 + 5];
      case 0x08: return [128 + Math.round(3 * Math.cos(s.t * 2))];
      case 0x09: return [128 + 4];
      case 0x0b: return [Math.round(s.map)];
      case 0x0c: return w(Math.round(s.rpm * 4));
      case 0x0d: return [Math.round(s.speed)];
      case 0x0e: return [Math.round((12 + s.throttle * 0.2 + 64) * 2)];
      case 0x0f: return [Math.round(32 + 40 + 6 * s.warm)];
      case 0x10: return w(Math.round(s.maf * 100));
      case 0x11: return [Math.round(((14 + s.throttle * 0.8) * 255) / 100)];
      case 0x13: return [0x33];
      case 0x15: return [Math.round((0.45 + 0.3 * Math.sin(s.t * 5)) * 200), 0xff];
      case 0x19: return [Math.round((0.5 + 0.28 * Math.sin(s.t * 4.3)) * 200), 0xff];
      case 0x1c: return [1];
      case 0x1f: return w(Math.round(s.t));
      case 0x21: return w(0);
      case 0x24: case 0x28: return [...w(Math.round((1 + 0.02 * Math.sin(s.t * 3)) * 32768)), ...w(Math.round(3.3 / 8 * 65536))];
      case 0x2e: return [Math.round(20 * s.warm * 2.55)];
      case 0x2f: return [Math.round((s.fuel * 255) / 100)];
      case 0x30: return [42];
      case 0x31: return w(1834);
      case 0x33: return [99];
      case 0x3c: case 0x3d: return w(Math.round((300 + 400 * s.warm + s.load * 2 + 40) * 10));
      case 0x42: return w(Math.round((s.rpm > 300 ? 14.1 + 0.1 * Math.sin(s.t) : 12.5) * 1000));
      case 0x43: return w(Math.round((s.load * 0.9 * 255) / 100));
      case 0x44: return w(Math.round(s.warm < 0.3 ? 0.92 * 32768 : 32768));
      case 0x45: return [Math.round(s.throttle * 2.55)];
      case 0x46: return [32 + 40];
      case 0x47: return [Math.round((s.throttle + 15) * 2.55)];
      case 0x49: return [Math.round((s.throttle * 0.8 + 15) * 2.55)];
      case 0x4a: return [Math.round((s.throttle * 0.4 + 7) * 2.55)];
      case 0x4c: return [Math.round(s.throttle * 2.55)];
      case 0x4d: return w(0);
      case 0x4e: return w(4242);
      case 0x51: return [1];
    }
    return null;
  };

  const frame = (hdr: string, payload: number[]): string[] => {
    const hx = (a: number[]) => a.map((b) => hex(b)).join('');
    if (payload.length <= 7) return [hdr + hex(payload.length, 1).padStart(2, '0') + hx(payload)];
    const lines = [hdr + '1' + hex(payload.length >> 8, 1) + hex(payload.length & 0xff) + hx(payload.slice(0, 6))];
    let seq = 1;
    for (let i = 6; i < payload.length; i += 7, seq++) lines.push(hdr + '2' + hex(seq & 0xf, 1) + hx(payload.slice(i, i + 7)));
    return lines;
  };

  const dtcBytes = (code: string) => {
    const sys = 'PCBU'.indexOf(code[0]);
    const v = parseInt(code.slice(1), 16);
    return [(sys << 6) | (v >> 8), v & 0xff];
  };

  // QA only (localStorage 'demoClone' = '1'): behave like a cheap fake v1.5 chip —
  // automatic protocol search fails, the response-count suffix gives '?', echo stays on, ATZ answers late
  const clone = (() => { try { return localStorage.getItem('demoClone') === '1'; } catch { return false; } })();
  let proto = '0';
  const handle = (cmdRaw: string): string => {
    const cmd = cmdRaw.trim().toUpperCase().replace(/\s/g, '');
    if (!cmd) return '';
    if (clone) {
      if (cmd.startsWith('ATSP')) { proto = cmd.slice(4) || '0'; return 'OK'; }
      if (cmd === 'ATDPN') return proto === '0' ? '0' : proto;
      if (/^[0-9A-F]+$/.test(cmd) && !cmd.startsWith('AT')) {
        if (proto === '0' || proto !== '6') return 'SEARCHING...\rUNABLE TO CONNECT';
        if (cmd.length % 2 === 1) return '?';
      }
    }
    if (cmd.startsWith('AT')) {
      if (cmd === 'ATZ' || cmd === 'ATWS') return '\r\rELM327 v2.1';
      if (cmd === 'ATI') return 'ELM327 v2.1';
      if (cmd === 'ATRV') { const s = sim(); return `${(s.rpm > 300 ? 14.2 : 12.6).toFixed(1)}V`; }
      if (cmd === 'ATDPN') return 'A6';
      if (cmd === 'ATDP') return 'AUTO, ISO 15765-4 (CAN 11/500)';
      if (cmd.startsWith('ATSH')) { header = cmd.slice(4); return 'OK'; }
      return 'OK';
    }
    if (!/^[0-9A-F]+$/.test(cmd)) return '?';
    let req = cmd;
    if (req.length % 2 === 1) req = req.slice(0, -1); // strip response count digit
    const bytes = req.match(/../g)!.map((h) => parseInt(h, 16));
    const svc = bytes[0];
    const s = sim();
    const out: string[] = [];
    const ecm = '7E8';
    const isBroadcast = header === '7DF';
    const isEcm = isBroadcast || header === '7E0';

    if (header === '7B0') {
      // ABS / VSC module
      if (svc === 0x19) return frame('7B8', [0x59, 0x02, 0xff, ...absCodes.flat()]).join('\r');
      if (svc === 0x14) { absCodes = []; return frame('7B8', [0x54]).join('\r'); }
      return frame('7B8', [0x7f, svc, 0x11]).join('\r');
    }
    if (header === '780') {
      if (svc === 0x19) return frame('788', [0x7f, 0x19, 0x11]).join('\r');
      if (svc === 0x18) return frame('788', [0x58, 0x00]).join('\r');
      if (svc === 0x14) return frame('788', [0x54]).join('\r');
      return frame('788', [0x7f, svc, 0x11]).join('\r');
    }
    if (header === '7E1' || header === '701') {
      const rh = header === '7E1' ? '7E9' : '709';
      if (svc === 0x21 && bytes[1] === 0x82) {
        const raw = Math.round((s.atf * 10 + 400) / 0.07);
        return frame(rh, [0x61, 0x82, raw >> 8, raw & 0xff, raw >> 8, raw & 0xff]).join('\r');
      }
      if (svc === 0x22) return frame(rh, [0x62, bytes[1], bytes[2], Math.round(s.atf + 40)]).join('\r');
      if (svc === 0x19) return frame(rh, [0x59, 0x02, 0xff]).join('\r');
      return 'NO DATA';
    }
    if (!isEcm) return 'NO DATA';

    switch (svc) {
      case 0x01: {
        const pids = bytes.slice(1);
        const payload = [0x41];
        for (const pid of pids) {
          if (pid % 0x20 === 0) {
            const mask = [0, 0, 0, 0];
            for (const p of SUPPORTED) if (p > pid && p <= pid + 0x20) { const i = p - pid - 1; mask[i >> 3] |= 0x80 >> (i & 7); }
            if (mask.every((m) => !m) && pid > 0x40) continue;
            payload.push(pid, ...mask);
          } else {
            const b = SUPPORTED.includes(pid) ? pidBytes(pid, s) : null;
            if (b) payload.push(pid, ...b);
          }
        }
        if (payload.length === 1) return 'NO DATA';
        out.push(...frame(ecm, payload));
        break;
      }
      case 0x02: {
        const pid = bytes[1];
        if (pid === 0x02) out.push(...frame(ecm, [0x42, 0x02, 0x00, ...(stored.length ? dtcBytes(stored[0]) : [0, 0])]));
        else { const b = pidBytes(pid, { ...s, speed: 64, rpm: 2150, coolant: 88, load: 41 }); if (!b || !stored.length) return 'NO DATA'; out.push(...frame(ecm, [0x42, pid, 0x00, ...b])); }
        break;
      }
      case 0x03: out.push(...frame(ecm, [0x43, stored.length, ...stored.flatMap(dtcBytes)])); break;
      case 0x07: out.push(...frame(ecm, [0x47, pending.length, ...pending.flatMap(dtcBytes)])); break;
      case 0x0a: out.push(...frame(ecm, [0x4a, 0])); break;
      case 0x04: stored = []; pending = []; out.push(...frame(ecm, [0x44])); break;
      case 0x09: {
        const pid = bytes[1];
        const str = (t: string) => [...t].map((c) => c.charCodeAt(0));
        if (pid === 0x02) out.push(...frame(ecm, [0x49, 0x02, 0x01, ...str(VINS[vehicle])]));
        else if (pid === 0x04) out.push(...frame(ecm, [0x49, 0x04, 0x01, ...str('34715000'.padEnd(16, '\0'))]));
        else if (pid === 0x0a) out.push(...frame(ecm, [0x49, 0x0a, 0x01, ...str('ECM\0-EngineControl\0')]));
        else return 'NO DATA';
        break;
      }
      case 0x21: {
        if (bytes[1] === 0x82) {
          const raw = Math.round((s.atf * 10 + 400) / 0.07);
          out.push(...frame(ecm, [0x61, 0x82, raw >> 8, raw & 0xff, raw >> 8, raw & 0xff]));
        } else return 'NO DATA';
        break;
      }
      case 0x19: out.push(...frame(ecm, [0x59, 0x02, 0xff, ...stored.flatMap((c) => [...dtcBytes(c), 0x00, 0x08])])); break;
      case 0x14: stored = []; out.push(...frame(ecm, [0x54])); break;
      default: return 'NO DATA';
    }
    return out.join('\r');
  };

  return {
    kind: 'demo',
    name: 'Demo ECU simulator',
    id: 'demo',
    async write(data: string) {
      if (closed) throw new Error('closed');
      const cmd = data.replace(/\r/g, '');
      const delay = clone && cmd === 'ATZ' ? 4600 : cmd.startsWith('AT') ? 8 : 18 + Math.random() * 15;
      setTimeout(() => {
        if (closed) return;
        const r = handle(cmd);
        const echo = clone ? cmd + '\r' : '';
        dataCbs.forEach((cb) => cb(echo + r + '\r\r>'));
      }, delay);
    },
    onData: (cb) => dataCbs.push(cb),
    onDisconnect: (cb) => discCbs.push(cb),
    async close() { closed = true; },
  };
}
