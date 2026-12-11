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

export async function connectBle(device: BluetoothDevice): Promise<Transport> {
  if (!device.gatt) throw new Error('Device has no GATT server');
  const server = await withTimeout(device.gatt.connect(), 12000, 'GATT connect timed out');
  const services = await server.getPrimaryServices();
  let writeChar: BluetoothRemoteGATTCharacteristic | undefined;
  let notifyChar: BluetoothRemoteGATTCharacteristic | undefined;

  // Prefer a service which has both notify & write characteristics.
  for (const svc of services) {
    let chars: BluetoothRemoteGATTCharacteristic[] = [];
    try { chars = await svc.getCharacteristics(); } catch { continue; }
    const n = chars.find((c) => c.properties.notify || c.properties.indicate);
    const w = chars.find((c) => c.properties.write || c.properties.writeWithoutResponse);
    if (n && w) { notifyChar = n; writeChar = w; break; }
    notifyChar ??= n; writeChar ??= w;
  }
  if (!writeChar || !notifyChar) {
    server.disconnect();
    throw new Error('Could not find OBD serial characteristics on this device. Is it an ELM327-compatible BLE adapter?');
  }

  const dataCbs: ((s: string) => void)[] = [];
  const discCbs: (() => void)[] = [];
  const decoder = new TextDecoder();
  notifyChar.addEventListener('characteristicvaluechanged', (ev) => {
    const val = (ev.target as BluetoothRemoteGATTCharacteristic).value;
    if (!val) return;
    const s = decoder.decode(val);
    dataCbs.forEach((cb) => cb(s));
  });
  await notifyChar.startNotifications();
  const onDisc = () => discCbs.forEach((cb) => cb());
  device.addEventListener('gattserverdisconnected', onDisc);

  const wc = writeChar;
  const useNoResp = wc.properties.writeWithoutResponse && !wc.properties.write;
  const encoder = new TextEncoder();

  return {
    kind: 'ble',
    name: device.name || 'BLE OBD adapter',
    id: device.id,
    async write(data: string) {
      const bytes = encoder.encode(data);
      for (let i = 0; i < bytes.length; i += 20) {
        const part = bytes.slice(i, i + 20);
        if (useNoResp) await wc.writeValueWithoutResponse(part);
        else await wc.writeValue(part);
      }
    },
    onData: (cb) => dataCbs.push(cb),
    onDisconnect: (cb) => discCbs.push(cb),
    async close() {
      device.removeEventListener('gattserverdisconnected', onDisc);
      try { await notifyChar!.stopNotifications(); } catch { /* ignore */ }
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
