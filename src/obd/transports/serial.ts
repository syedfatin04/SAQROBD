import type { SavedAdapter, Transport } from './types';

/**
 * Classic Bluetooth (SPP / RFCOMM) and USB ELM327 transport via the Web Serial API.
 * Chrome on Android (137+) supports Web Serial over Bluetooth RFCOMM for adapters that are
 * already PAIRED in Android Bluetooth settings (the classic blue "OBDII" ELM327 dongles, Veepeak Mini,
 * OBDLink LX/MX+, Vgate iCar2 BT etc.). Desktop Chrome supports it too (and USB cables).
 */
export const SPP_UUID = '00001101-0000-1000-8000-00805f9b34fb';

// Minimal typings (Web Serial is not in TS DOM lib yet)
interface SerialPortInfoX { usbVendorId?: number; usbProductId?: number; bluetoothServiceClassId?: string | number }
export interface SerialPortX {
  open(o: { baudRate: number; bufferSize?: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  getInfo(): SerialPortInfoX;
  addEventListener(t: 'disconnect', cb: () => void): void;
  removeEventListener(t: 'disconnect', cb: () => void): void;
}
interface SerialX {
  requestPort(o?: unknown): Promise<SerialPortX>;
  getPorts(): Promise<SerialPortX[]>;
}
const serial = () => (navigator as Navigator & { serial?: SerialX }).serial;

export function serialSupported() {
  return typeof navigator !== 'undefined' && !!serial();
}

export async function requestSerialPort(): Promise<SerialPortX> {
  const s = serial();
  if (!s) throw new Error('Web Serial is not available in this browser (needs Chrome 137+ on Android, or desktop Chrome).');
  return s.requestPort({ allowedBluetoothServiceClassIds: [SPP_UUID] });
}

export async function getKnownSerialPorts(): Promise<SerialPortX[]> {
  const s = serial();
  if (!s) return [];
  try { return await s.getPorts(); } catch { return []; }
}

export function portInfoKey(info: SerialPortInfoX): string {
  if (info.bluetoothServiceClassId !== undefined) return `bt:${info.bluetoothServiceClassId}`;
  if (info.usbVendorId !== undefined) return `usb:${info.usbVendorId}:${info.usbProductId}`;
  return 'serial:unknown';
}

export function matchSavedPort(ports: SerialPortX[], saved: SavedAdapter): SerialPortX | undefined {
  // There is no stable per-device id in Web Serial; match on info, fall back to the only/first port.
  const exact = ports.filter((p) => portInfoKey(p.getInfo()) === saved.id.split('#')[0]);
  const idx = Number(saved.id.split('#')[1] ?? 0);
  return exact[idx] ?? exact[0] ?? ports[0];
}

export async function connectSerial(port: SerialPortX, baudRate = 38400, label?: string): Promise<Transport> {
  // Over Bluetooth RFCOMM the baud rate is ignored; for USB adapters 38400 / 115200 are common.
  try {
    await port.open({ baudRate, bufferSize: 4096 });
  } catch (e) {
    // Already open (e.g. after hot reload) — continue
    if (!(e instanceof Error) || !/already open/i.test(e.message)) throw e;
  }
  const info = port.getInfo();
  const dataCbs: ((s: string) => void)[] = [];
  const discCbs: (() => void)[] = [];
  let closed = false;
  const decoder = new TextDecoder();
  const reader = port.readable!.getReader();
  const writer = port.writable!.getWriter();
  const encoder = new TextEncoder();

  (async () => {
    try {
      while (!closed) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) {
          const s = decoder.decode(value);
          dataCbs.forEach((cb) => cb(s));
        }
      }
    } catch { /* stream error => disconnect */ }
    if (!closed) discCbs.forEach((cb) => cb());
  })();

  const onDisc = () => { if (!closed) discCbs.forEach((cb) => cb()); };
  port.addEventListener('disconnect', onDisc);

  const key = portInfoKey(info);
  return {
    kind: 'serial',
    name: label || (info.bluetoothServiceClassId !== undefined ? 'Bluetooth Classic OBD (SPP)' : info.usbVendorId ? 'USB OBD adapter' : 'Serial OBD adapter'),
    id: key,
    async write(data) { await writer.write(encoder.encode(data)); },
    onData: (cb) => dataCbs.push(cb),
    onDisconnect: (cb) => discCbs.push(cb),
    async close() {
      closed = true;
      port.removeEventListener('disconnect', onDisc);
      try { await reader.cancel(); } catch { /* ignore */ }
      try { reader.releaseLock(); } catch { /* ignore */ }
      try { writer.releaseLock(); } catch { /* ignore */ }
      try { await port.close(); } catch { /* ignore */ }
    },
  };
}
