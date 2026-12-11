import type { Transport } from './transports/types';

export interface EcuResponse {
  /** ECU header (e.g. 7E8) or 'ECU' when headers are off */
  header: string;
  /** Payload bytes starting at the service response byte (e.g. 0x41) */
  data: number[];
}

export type LogFn = (dir: 'tx' | 'rx' | 'info' | 'err', text: string) => void;

const ERRORS = ['NO DATA', 'UNABLE TO CONNECT', 'CAN ERROR', 'BUS ERROR', 'BUS BUSY', 'FB ERROR', 'DATA ERROR', 'STOPPED', 'ERR', 'BUFFER FULL', 'ACT ALERT', 'LV RESET', '?'];

export const PROTOCOLS: Record<string, string> = {
  '0': 'Automatic', '1': 'SAE J1850 PWM', '2': 'SAE J1850 VPW', '3': 'ISO 9141-2', '4': 'ISO 14230-4 KWP (5 baud)', '5': 'ISO 14230-4 KWP (fast)',
  '6': 'ISO 15765-4 CAN (11 bit, 500 kbaud)', '7': 'ISO 15765-4 CAN (29 bit, 500 kbaud)', '8': 'ISO 15765-4 CAN (11 bit, 250 kbaud)', '9': 'ISO 15765-4 CAN (29 bit, 250 kbaud)', A: 'SAE J1939 CAN',
};

export class Elm327 {
  private buf = '';
  private pending: { resolve: (s: string) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> } | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  public protocol = '';
  public version = '';
  public isCan = true;
  public headerLen = 3;
  private currentHeader = '';
  private currentFilter = '';
  public closed = false;

  constructor(public transport: Transport, private log: LogFn = () => {}) {
    transport.onData((chunk) => this.onChunk(chunk));
    transport.onDisconnect(() => {
      this.closed = true;
      if (this.pending) { clearTimeout(this.pending.timer); this.pending.reject(new Error('Disconnected')); this.pending = null; }
    });
  }

  private onChunk(chunk: string) {
    this.buf += chunk;
    const idx = this.buf.indexOf('>');
    if (idx >= 0 && this.pending) {
      const resp = this.buf.slice(0, idx);
      this.buf = this.buf.slice(idx + 1);
      const p = this.pending;
      this.pending = null;
      clearTimeout(p.timer);
      p.resolve(resp);
    }
  }

  /** Send a raw command, resolves with the raw text (without the prompt). Commands are serialised. */
  send(cmd: string, timeout = 3000): Promise<string> {
    const run = () =>
      new Promise<string>((resolve, reject) => {
        if (this.closed) return reject(new Error('Disconnected'));
        this.buf = '';
        const timer = setTimeout(() => {
          this.pending = null;
          reject(new Error(`Timeout: ${cmd}`));
        }, timeout);
        this.pending = { resolve, reject, timer };
        this.log('tx', cmd);
        this.transport.write(cmd + '\r').catch((e) => {
          clearTimeout(timer);
          this.pending = null;
          reject(e);
        });
      }).then((r) => {
        const clean = r.replace(/\r+/g, '\n').replace(/\n+/g, '\n').trim();
        this.log('rx', clean);
        return clean;
      });
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  async init(preferredProtocol?: string): Promise<void> {
    // Reset; some clones never answer ATZ properly over BLE, so tolerate a timeout.
    try { await this.send('ATZ', 2500); } catch { /* ignore */ }
    await sleep(300);
    for (const c of ['ATE0', 'ATE0']) { try { await this.send(c, 1500); } catch { /* ignore */ } }
    try { this.version = (await this.send('ATI', 1500)).split('\n').pop() || 'ELM327'; } catch { this.version = 'ELM327'; }
    const setup = ['ATL0', 'ATS0', 'ATH1', 'ATAT1', 'ATST64'];
    for (const c of setup) { try { await this.send(c, 1500); } catch { /* ignore */ } }
    await this.send(`ATSP${preferredProtocol && preferredProtocol !== '0' ? preferredProtocol : '0'}`, 1500).catch(() => {});
    this.currentHeader = '';
    this.currentFilter = '';
  }

  /** Triggers protocol search with 0100. Returns true if the vehicle answered. */
  async connectVehicle(): Promise<boolean> {
    let r = '';
    try { r = await this.send('0100', 15000); } catch { return false; }
    if (!/41\s?00/i.test(r.replace(/\s/g, ''))) {
      // retry once with automatic protocol
      await this.send('ATSP0', 1500).catch(() => {});
      try { r = await this.send('0100', 15000); } catch { return false; }
      if (!/4100/i.test(r.replace(/\s/g, ''))) return false;
    }
    await this.detectProtocol();
    return true;
  }

  async detectProtocol() {
    try {
      const dp = (await this.send('ATDPN', 1500)).replace(/[^0-9A-C]/gi, '').toUpperCase();
      this.protocol = dp.slice(-1);
    } catch { this.protocol = '6'; }
    this.isCan = ['6', '7', '8', '9', 'A', 'B', 'C'].includes(this.protocol);
    this.headerLen = ['7', '9'].includes(this.protocol) ? 8 : 3;
    if (!this.isCan) await this.send('ATH0', 1500).catch(() => {});
  }

  async readVoltage(): Promise<number | null> {
    try {
      const r = await this.send('ATRV', 1500);
      const m = r.match(/(\d+(\.\d+)?)\s*V/i);
      return m ? parseFloat(m[1]) : null;
    } catch { return null; }
  }

  /** Set request header / receive filter for module-specific requests (CAN only). */
  async setHeader(tx: string, rx?: string) {
    if (!this.isCan) return;
    if (tx !== this.currentHeader) {
      await this.send(`ATSH${tx}`, 1500);
      this.currentHeader = tx;
    }
    const filt = rx ?? '';
    if (filt !== this.currentFilter) {
      if (filt) await this.send(`ATCRA${filt}`, 1500);
      else await this.send('ATCRA', 1500).catch(() => this.send('ATAR', 1500));
      this.currentFilter = filt;
    }
  }

  async resetHeader() {
    if (!this.isCan) return;
    await this.setHeader(this.headerLen === 8 ? '18DB33F1' : '7DF');
  }

  /**
   * Sends an OBD/UDS request and returns positive responses per ECU.
   * @param expectedCount optional ELM "responses" hint for faster returns
   */
  async request(cmd: string, timeout = 4000, expectedCount?: number): Promise<{ ok: EcuResponse[]; negative: EcuResponse[]; raw: string; error?: string }> {
    const full = expectedCount ? `${cmd}${expectedCount}` : cmd;
    const raw = await this.send(full, timeout);
    const svc = parseInt(cmd.slice(0, 2), 16);
    const err = ERRORS.find((e) => raw.toUpperCase().split('\n').some((l) => l.trim() === e || (e.length > 3 && l.includes(e))));
    const frames = this.isCan ? parseCan(raw, this.headerLen) : parseLegacy(raw);
    const ok: EcuResponse[] = [];
    const negative: EcuResponse[] = [];
    for (const f of frames) {
      if (f.data[0] === svc + 0x40) ok.push(f);
      else if (f.data[0] === 0x7f && f.data[1] === svc) {
        if (f.data[2] === 0x78) continue; // response pending — ELM keeps waiting
        negative.push(f);
      }
    }
    return { ok, negative, raw, error: ok.length ? undefined : err };
  }

  async close() {
    this.closed = true;
    // fail the in-flight command now instead of waiting for its timeout
    if (this.pending) { clearTimeout(this.pending.timer); this.pending.reject(new Error('Disconnected')); this.pending = null; }
    try { await this.transport.close(); } catch { /* ignore */ }
  }
}

const isHex = (s: string) => /^[0-9A-F]+$/.test(s);

/** Parse CAN responses (headers on, spaces off) with ISO-TP reassembly. */
export function parseCan(raw: string, headerLen: number): EcuResponse[] {
  const byEcu = new Map<string, { len: number; data: number[] }>();
  const out: EcuResponse[] = [];
  for (let line of raw.toUpperCase().split('\n')) {
    line = line.replace(/\s/g, '');
    if (line.length < headerLen + 2 || !isHex(line)) continue;
    const header = line.slice(0, headerLen);
    const bytes = hexBytes(line.slice(headerLen));
    if (!bytes.length) continue;
    const type = bytes[0] >> 4;
    if (type === 0) {
      const len = bytes[0] & 0x0f;
      out.push({ header, data: bytes.slice(1, 1 + len) });
    } else if (type === 1) {
      const len = ((bytes[0] & 0x0f) << 8) + bytes[1];
      byEcu.set(header, { len, data: bytes.slice(2) });
    } else if (type === 2) {
      const e = byEcu.get(header);
      if (e) {
        e.data.push(...bytes.slice(1));
        if (e.data.length >= e.len) {
          out.push({ header, data: e.data.slice(0, e.len) });
          byEcu.delete(header);
        }
      }
    }
  }
  // flush incomplete multi-frames (best effort)
  for (const [header, e] of byEcu) out.push({ header, data: e.data });
  return out;
}

/** Parse non-CAN responses (headers off). Each line is one message. */
export function parseLegacy(raw: string): EcuResponse[] {
  const out: EcuResponse[] = [];
  for (let line of raw.toUpperCase().split('\n')) {
    line = line.replace(/\s/g, '').replace(/^\d:/, '');
    if (line.length < 2 || !isHex(line)) continue;
    out.push({ header: 'ECU', data: hexBytes(line) });
  }
  return out;
}

export function hexBytes(s: string): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < s.length; i += 2) out.push(parseInt(s.slice(i, i + 2), 16));
  return out;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
