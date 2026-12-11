export type TransportKind = 'ble' | 'serial' | 'demo';

export interface Transport {
  kind: TransportKind;
  /** Human readable device name */
  name: string;
  /** Stable id used to auto-reconnect */
  id: string;
  write(data: string): Promise<void>;
  onData(cb: (chunk: string) => void): void;
  onDisconnect(cb: () => void): void;
  close(): Promise<void>;
  /** how the link was set up (shown in the Terminal log) */
  detail?: string;
}

export interface SavedAdapter {
  kind: TransportKind;
  id: string;
  name: string;
  /** For serial: usb vendor/product or bluetooth service class id, used to match getPorts() */
  serialInfo?: { usbVendorId?: number; usbProductId?: number; bluetoothServiceClassId?: string | number };
}
