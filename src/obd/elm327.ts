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
  /** a command timed out: its late answer may still arrive and must not be taken as the next one's */
  private stale = false;
  /** at least one command got a real answer (the adapter is alive) */
  public answered = false;
  /** the "responses expected" suffix (e.g. 010C1) — many clones answer '?' to it */
  private fastOk = true;
  private fastVerified = false;
  /** last raw answer to 0100, for diagnosis */
  public lastVehicleReply = '';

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
    const run = async () => {
      if (this.stale) {
        // wait briefly for the previous command's late answer and throw it away
        const t0 = Date.now();
        while (Date.now() - t0 < 700 && !this.buf.includes('>')) await sleep(30);
        this.stale = false;
      }
      return new Promise<string>((resolve, reject) => {
        if (this.closed) return reject(new Error('Disconnected'));
        this.buf = '';
        const timer = setTimeout(() => {
          this.pending = null;
          this.stale = true;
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
        // drop an echoed command line (echo can still be on before ATE0 takes effect)
        let clean = r.replace(/\r+/g, '\n').replace(/\n+/g, '\n').trim();
        const lines = clean.split('\n');
        if (lines.length > 1 && lines[0].replace(/\s/g, '').toUpperCase() === cmd.replace(/\s/g, '').toUpperCase()) clean = lines.slice(1).join('\n').trim();
        this.answered = true;
        this.log('rx', clean);
        return clean;
      });
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  async init(preferredProtocol?: string): Promise<void> {
    // clear any half-typed command, then reset (some clones take >2 s to answer ATZ, some never do over BLE)
    try { await this.send('', 800); } catch { /* ignore */ }
    try { await this.send('ATZ', 4000); } catch { /* ignore */ }
    await sleep(400);
    for (const c of ['ATE0', 'ATE0']) { try { await this.send(c, 1500); } catch { /* ignore */ } }
    try {
      const i = await this.send('ATI', 1500);
      this.version = i.split('\n').map((l) => l.trim()).filter((l) => /ELM|STN|OBD|v\d/i.test(l)).pop() || i.split('\n').pop() || 'ELM327';
    } catch { this.version = 'ELM327'; }
    if (!this.answered) throw new Error('The adapter is not answering commands — unplug it for 10 s, plug it back in and reconnect');
    // ATAT1 + a generous ATST: fake v1.5 chips with ATAT2 / short timeouts miss slow Toyota answers
    const setup = ['ATL0', 'ATS0', 'ATH1', 'ATAT1', 'ATST96'];
    for (const c of setup) { try { await this.send(c, 1500); } catch { /* ignore */ } }
    await this.send(`ATSP${preferredProtocol && /^[1-9A-C]$/i.test(preferredProtocol) ? preferredProtocol : '0'}`, 1500).catch(() => {});
    this.currentHeader = '';
    this.currentFilter = '';
  }

  private async try0100(timeout: number): Promise<boolean> {
    let r = '';
    try { r = await this.send('0100', timeout); } catch { return false; }
    if (/STOPPED|BUS BUSY/i.test(r)) { await sleep(300); try { r = await this.send('0100', timeout); } catch { return false; } }
    this.lastVehicleReply = r.split('\n').filter((l) => l.trim() && !/^SEARCHING/i.test(l)).join(' ').slice(0, 60);
    return /4100[0-9A-F]{8}/i.test(r.replace(/\s/g, ''));
  }

  /**
   * Finds the protocol and checks the vehicle answers 0100.
   * Many clone chips fail the automatic search although the protocol works when set directly,
   * so after the automatic try the CAN protocols (Toyota = 6) are tried one by one.
   * quick = only the cheap attempts (used while waiting for the ignition).
   */
  async connectVehicle(quick = false): Promise<boolean> {
    if (await this.try0100(quick ? 8000 : 15000)) { await this.detectProtocol(); return true; }
    const order = quick ? ['6', '0'] : ['6', '8', '7', '9', '0', '5', '4', '3', '1', '2'];
    for (const p of order) {
      if (this.closed) return false;
      await this.send(`ATSP${p}`, 1500).catch(() => {});
      if (await this.try0100(p === '0' ? 15000 : 6000)) { await this.detectProtocol(); return true; }
    }
    return false;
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
      else {
        // clones without "ATCRA" (no argument) answer '?': ATAR does the same
        const r = await this.send('ATCRA', 1500).catch(() => '?');
        if (r.includes('?')) await this.send('ATAR', 1500).catch(() => {});
      }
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
    const useFast = !!expectedCount && this.fastOk;
    let raw = await this.send(useFast ? `${cmd}${expectedCount}` : cmd, timeout);
    if (useFast && !this.fastVerified) {
      const lines = raw.split('\n').map((l) => l.trim());
      const positive = raw.replace(/\s/g, '').toUpperCase().includes((parseInt(cmd.slice(0, 2), 16) + 0x40).toString(16).toUpperCase() + cmd.slice(2, 4).toUpperCase());
      if (positive) this.fastVerified = true;
      else if (lines.includes('?') || /NO DATA/i.test(raw)) {
        // retry without the suffix: if that works, this chip doesn't understand it
        const plain = await this.send(cmd, timeout);
        if (!/NO DATA|\?/.test(plain)) { this.fastOk = false; this.log('info', 'Adapter does not support the response-count shortcut — using plain requests'); }
        raw = plain;
      }
    }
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
