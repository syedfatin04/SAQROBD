import type { Transport } from './types';

/**
 * Bluetooth Low Energy ELM327 transport (Web Bluetooth).
 * Works with BLE adapters: Vgate iCar Pro BLE, OBDLink CX, Veepeak OBDCheck BLE/BLE+,
 * Konnwei KW902 BLE, LELink, Carista, BlueDriver-style clones, and most "iOS compatible" ELM327s.
 * Characteristics are discovered at runtime because clones differ.
 */
export const BLE_SERVICES: BluetoothServiceUUID[] = [
  0xfff0, // most clones, OBDLink CX
  0xffe0, // HM-10 style clones, Veepeak
  0x18f0, // Vgate iCar Pro BLE
  0xffb0,
  0xfee7,
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2', // Vgate vendor service
  '0000ae30-0000-1000-8000-00805f9b34fb',
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e', // Nordic UART
  '49535343-fe7d-4ae5-8fa9-9fafd205e455', // Microchip ISSC transparent UART
  '0000fff0-0000-1000-8000-00805f9b34fb',
];

const NAME_PREFIXES = [
  'OBD', 'OBDII', 'OBD2', 'Obd', 'V-LINK', 'Vgate', 'IOS-Vlink', 'Android-Vlink', 'VLINK', 'vLinker', 'VEEPEAK', 'Veepeak',
  'OBDLink', 'KONNWEI', 'KW', 'ELM', 'LELink', 'Carista', 'BlueDriver', 'iCar', 'BT-OBD', 'Viecar', 'Torque', 'MX+',
];

export function bleSupported() {
  return typeof navigator !== 'undefined' && !!navigator.bluetooth;
}

export async function requestBleDevice(showAll: boolean): Promise<BluetoothDevice> {
  if (!bleSupported()) throw new Error('Web Bluetooth is not available. Use Chrome on Android/desktop with HTTPS.');
  const opts: RequestDeviceOptions = showAll
    ? { acceptAllDevices: true, optionalServices: BLE_SERVICES }
    : {
        filters: [
          ...BLE_SERVICES.map((s) => ({ services: [s] })),
          ...NAME_PREFIXES.map((namePrefix) => ({ namePrefix })),
        ],
        optionalServices: BLE_SERVICES,
      };
  return navigator.bluetooth.requestDevice(opts);
}

/** Returns previously-permitted devices (Chrome may need chrome://flags/#enable-web-bluetooth-new-permissions-backend). */
export async function getKnownBleDevices(): Promise<BluetoothDevice[]> {
  const bt = navigator.bluetooth as Bluetooth & { getDevices?: () => Promise<BluetoothDevice[]> };
  if (!bt?.getDevices) return [];
  try {
    return await bt.getDevices();
  } catch {
    return [];
  }
}

/** Waits for the device to advertise (it is in range and powered) when supported. */
export async function waitForAdvertisement(device: BluetoothDevice, timeoutMs = 8000): Promise<boolean> {
  const d = device as BluetoothDevice & { watchAdvertisements?: (o?: { signal?: AbortSignal }) => Promise<void> };
  if (!d.watchAdvertisements) return true; // can't tell — just try connecting
  const ac = new AbortController();
  return new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => { ac.abort(); resolve(false); }, timeoutMs);
    const onAdv = () => { clearTimeout(timer); ac.abort(); device.removeEventListener('advertisementreceived', onAdv); resolve(true); };
    device.addEventListener('advertisementreceived', onAdv);
    d.watchAdvertisements!({ signal: ac.signal }).catch(() => { clearTimeout(timer); resolve(true); });
  });
}

const u = (x: number | string) => (typeof x === 'number' ? BluetoothUUID.canonicalUUID(x) : x.toLowerCase());

/** Known ELM327 data channels: [service, write characteristic, notify characteristic] — tried first. */
const KNOWN_PAIRS: [string, string, string][] = [
  [u(0x18f0), u(0x2af1), u(0x2af0)], // Vgate iCar Pro BLE ("IOS-Vlink")
  [u('e7810a71-73ae-499d-8c15-faa9aef0c3f2'), u('bef8d6c9-9c21-4c9e-b632-bd58c1009f9f'), u('bef8d6c9-9c21-4c9e-b632-bd58c1009f9f')], // vLinker / Vgate
  [u(0xfff0), u(0xfff2), u(0xfff1)], // most clones, OBDLink CX
  [u(0xffe0), u(0xffe1), u(0xffe1)], // HM-10 style, Veepeak
  [u('6e400001-b5a3-f393-e0a9-e50e24dcca9e'), u('6e400002-b5a3-f393-e0a9-e50e24dcca9e'), u('6e400003-b5a3-f393-e0a9-e50e24dcca9e')], // Nordic UART
  [u('49535343-fe7d-4ae5-8fa9-9fafd205e455'), u('49535343-8841-43f4-a8d4-ecbe34729bb3'), u('49535343-1e4d-4bd9-ba61-23c647249616')], // Microchip
  [u(0xae30), u(0xae01), u(0xae02)],
  [u(0xffb0), u(0xffb2), u(0xffb1)],
];

interface Chan { svc: string; c: BluetoothRemoteGATTCharacteristic }

/**
 * Connects and finds the characteristic pair the adapter really talks on: clones expose several
 * look-alike services, and picking the wrong one means commands vanish ("vehicle not responding").
 * Every candidate write channel is probed with "ATI" until text comes back on a notify channel.
 */
export async function connectBle(device: BluetoothDevice): Promise<Transport> {
  if (!device.gatt) throw new Error('Device has no GATT server');
  const server = await withTimeout(device.gatt.connect(), 12000, 'GATT connect timed out');
  const services = await withTimeout(server.getPrimaryServices(), 8000, 'Reading BLE services timed out');
  const all: Chan[] = [];
  for (const svc of services) {
    try { for (const c of await svc.getCharacteristics()) all.push({ svc: svc.uuid, c }); } catch { /* restricted service */ }
  }
  const notifies = all.filter((x) => x.c.properties.notify || x.c.properties.indicate);
  const writes = all.filter((x) => x.c.properties.write || x.c.properties.writeWithoutResponse);
  if (!notifies.length || !writes.length) {
    server.disconnect();
    throw new Error('Could not find OBD serial characteristics on this device. Is it an ELM327-compatible BLE adapter?');
  }

  // listen on every notify channel; once the right one is known only its data is passed on
  const decoder = new TextDecoder();
  let active: BluetoothRemoteGATTCharacteristic | null = null;
  let probeBuf = '';
  let probeFrom: BluetoothRemoteGATTCharacteristic | null = null;
  const dataCbs: ((s: string) => void)[] = [];
  const listening: BluetoothRemoteGATTCharacteristic[] = [];
  for (const n of notifies) {
    n.c.addEventListener('characteristicvaluechanged', (ev) => {
      const ch = ev.target as BluetoothRemoteGATTCharacteristic;
      const val = ch.value;
      if (!val) return;
      const s = decoder.decode(val);
      if (!active) { probeBuf += s; probeFrom ??= ch; return; }
      if (ch === active) dataCbs.forEach((cb) => cb(s));
    });
    try { await n.c.startNotifications(); listening.push(n.c); } catch { /* not usable */ }
  }

  // candidate order: known pairs, then writes sharing a service with a notify channel, then everything else
  const rank = (w: Chan) => {
    const k = KNOWN_PAIRS.findIndex(([s, wc]) => s === w.svc && wc === w.c.uuid);
    if (k >= 0) return k;
    return notifies.some((n) => n.svc === w.svc) ? 50 : 100;
  };
  const cands = [...writes].sort((a, b) => rank(a) - rank(b));
  const encoder = new TextEncoder();
  const writeWith = async (c: BluetoothRemoteGATTCharacteristic, noResp: boolean, data: string) => {
    const bytes = encoder.encode(data);
    for (let i = 0; i < bytes.length; i += 20) {
      const part = bytes.slice(i, i + 20);
      if (noResp) await c.writeValueWithoutResponse(part);
      else await c.writeValueWithResponse(part);
    }
  };

  let chosen: { w: Chan; noResp: boolean } | null = null;
  let answered = false;
  outer: for (const w of cands) {
    const modes = [w.c.properties.write ? false : null, w.c.properties.writeWithoutResponse ? true : null].filter((m): m is boolean => m !== null);
    for (const noResp of modes) {
      probeBuf = ''; probeFrom = null;
      try { await writeWith(w.c, noResp, 'ATI\r'); } catch { continue; }
      const t0 = Date.now();
      while (Date.now() - t0 < 1600 && !/[>]|ELM|OK|\?/i.test(probeBuf)) await new Promise((r) => setTimeout(r, 40));
      if (probeBuf.trim() && probeFrom) {
        chosen = { w, noResp };
        active = probeFrom;
        answered = true;
        break outer;
      }
    }
  }
  if (!chosen) {
    // nothing answered: fall back to the first plausible pair so the user still sees the attempt in the Terminal
    const w = cands[0];
    chosen = { w, noResp: !w.c.properties.write };
    active = (notifies.find((n) => n.svc === w.svc) ?? notifies[0]).c;
  }
  // let the probe answer finish, then drop it
  await new Promise((r) => setTimeout(r, 250));
  probeBuf = '';
  for (const c of listening) if (c !== active) c.stopNotifications().catch(() => {});

  const discCbs: (() => void)[] = [];
  const onDisc = () => discCbs.forEach((cb) => cb());
  device.addEventListener('gattserverdisconnected', onDisc);
  const { w, noResp } = chosen;
  const short = (x: string) => (x.startsWith('0000') && x.endsWith('-0000-1000-8000-00805f9b34fb') ? x.slice(4, 8) : x.slice(0, 8));

  return {
    kind: 'ble',
    name: device.name || 'BLE OBD adapter',
    id: device.id,
    detail: `BLE channel: service ${short(w.svc)} · write ${short(w.c.uuid)}${noResp ? ' (no-response)' : ''} · notify ${short(active!.uuid)}${answered ? '' : ' · adapter did not answer the probe'}`,
    write: (data: string) => writeWith(w.c, noResp, data),
    onData: (cb) => dataCbs.push(cb),
    onDisconnect: (cb) => discCbs.push(cb),
    async close() {
      device.removeEventListener('gattserverdisconnected', onDisc);
      try { await active!.stopNotifications(); } catch { /* ignore */ }
      if (device.gatt?.connected) device.gatt.disconnect();
    },
  };
}

function withTimeout<T>(p: Promise<T>, ms: number, msg: string): Promise<T> {
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error(msg)), ms);
    p.then((v) => { clearTimeout(t); res(v); }, (e) => { clearTimeout(t); rej(e); });
  });
}
