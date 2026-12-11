import { Elm327, PROTOCOLS, sleep, type LogFn } from './elm327';
import type { SavedAdapter, Transport } from './transports/types';
import { connectBle, getKnownBleDevices, requestBleDevice, waitForAdvertisement } from './transports/ble';
import { connectSerial, getKnownSerialPorts, matchSavedPort, portInfoKey, requestSerialPort, type SerialPortX } from './transports/serial';
import { createDemoTransport } from './transports/demo';
import { FAST_PIDS, PIDS, STATIC_PIDS, SUPPORT_PIDS, decodeSupportMask, pidKey } from './pids';
import { compileFormula, echoLength } from './customPids';
import { readReadiness, readVehicleInfo } from './dtc';
import { useLive, useSettings } from '../store';
import { history, logger } from '../lib/history';
import { fuelRateLph, estimateGear } from '../lib/fuel';
import { TripTracker } from '../lib/trip';
import { FuelLive } from '../lib/fuelTank';
import { checkAlerts, raise, resetConditions } from '../lib/alerts';
import { notify, resolve } from '../lib/notify';
import { VEHICLES } from '../vehicles';
import { storage } from '../lib/storage';

type Kind = 'ble' | 'serial' | 'demo';

export interface TermLine { dir: 'tx' | 'rx' | 'info' | 'err'; text: string; t: number }

class ObdManager {
  elm: Elm327 | null = null;
  private bleDevice: BluetoothDevice | null = null;
  private serialPort: SerialPortX | null = null;
  private userDisconnected = false;
  /** the connection whose poll loop is running (a stale loop from a previous connection never blocks a new one) */
  private loopElm: Elm327 | null = null;
  private pauseCount = 0;
  private busy = false;
  private supported = new Set<number>();
  private multiPidOk = true;
  private multiFails = 0;
  private pidFails = new Map<number, number>();
  private slowIdx = 0;
  private customIdx = 0;
  private cycle = 0;
  private lastSpeed: { v: number; t: number } | null = null;
  private accelSmooth = 0;
  private trip: TripTracker | null = null;
  private fuel: FuelLive | null = null;
  private lastAlert = 0;
  private lastCycleT = 0;
  /** rolling window for 5-minute average economy */
  private econWin: { t: number; km: number; l: number }[] = [];
  private lifetime: { km: number; l: number } | null = null;
  private lifeLoaded = 0;
  private autoTimer: ReturnType<typeof setInterval> | null = null;
  private connecting = false;
  terminal: TermLine[] = [];
  termListeners = new Set<() => void>();
  logTraffic = false;

  private log: LogFn = (dir, text) => {
    if (!this.logTraffic && (dir === 'tx' || dir === 'rx')) return;
    this.terminal.push({ dir, text, t: Date.now() });
    if (this.terminal.length > 500) this.terminal.splice(0, this.terminal.length - 500);
    this.termListeners.forEach((l) => l());
  };

  get connected() { return !!this.elm && !this.elm.closed; }

  /* ------------------------------------------------------------ */
  /* Connecting                                                    */
  /* ------------------------------------------------------------ */

  /** User-initiated connect (must be called from a tap — opens the browser device picker). */
  async connectNew(kind: Kind) {
    const s = useSettings.getState();
    const vehicle = s.activeVehicle;
    if (!vehicle) throw new Error('Choose a vehicle first');
    this.userDisconnected = false;
    let transport: Transport;
    let saved: SavedAdapter;
    useLive.getState().set({ status: 'connecting', statusText: 'Select your adapter…' });
    try {
      if (kind === 'ble') {
        const dev = await requestBleDevice(s.showAllBle);
        this.bleDevice = dev;
        useLive.getState().set({ statusText: `Connecting to ${dev.name ?? 'adapter'}…` });
        transport = await connectBle(dev);
        saved = { kind: 'ble', id: dev.id, name: dev.name ?? 'BLE OBD' };
      } else if (kind === 'serial') {
        const port = await requestSerialPort();
        this.serialPort = port;
        const all = await getKnownSerialPorts();
        const key = portInfoKey(port.getInfo());
        const idx = all.filter((p) => portInfoKey(p.getInfo()) === key).indexOf(port);
        transport = await connectSerial(port);
        saved = { kind: 'serial', id: `${key}#${Math.max(0, idx)}`, name: transport.name, serialInfo: port.getInfo() };
      } else {
        transport = createDemoTransport(vehicle);
        saved = { kind: 'demo', id: 'demo', name: 'Demo ECU simulator' };
      }
    } catch (e) {
      const msg = (e as Error).message;
      const cancelled = /cancel|no device selected|no port selected/i.test(msg) || (e as Error).name === 'NotFoundError';
      useLive.getState().set({ status: cancelled ? 'idle' : 'error', statusText: cancelled ? 'Not connected' : msg });
      throw e;
    }
    s.updateVehicle(vehicle, { adapter: saved });
    await this.open(transport);
  }

  /** Silent reconnect to the remembered adapter (no user gesture needed when the browser allows it). */
  async autoConnect(): Promise<boolean> {
    if (this.connected || this.connecting) return true;
    const s = useSettings.getState();
    const vehicle = s.activeVehicle;
    if (!vehicle) return false;
    const adapter = s.vehicles[vehicle].adapter;
    if (!adapter) return false;
    this.connecting = true;
    try {
      let transport: Transport | null = null;
      if (adapter.kind === 'demo') transport = createDemoTransport(vehicle);
      else if (adapter.kind === 'serial') {
        let port = this.serialPort;
        if (!port) port = matchSavedPort(await getKnownSerialPorts(), adapter) ?? null;
        if (!port) return false;
        this.serialPort = port;
        useLive.getState().set({ status: 'connecting', statusText: `Reconnecting to ${adapter.name}…` });
        transport = await connectSerial(port, 38400, adapter.name);
      } else {
        let dev = this.bleDevice?.id === adapter.id ? this.bleDevice : null;
        if (!dev) dev = (await getKnownBleDevices()).find((d) => d.id === adapter.id) ?? null;
        if (!dev) return false;
        this.bleDevice = dev;
        useLive.getState().set({ status: 'connecting', statusText: `Looking for ${adapter.name}…` });
        await waitForAdvertisement(dev, 6000);
        transport = await connectBle(dev);
      }
      await this.open(transport);
      return true;
    } catch (e) {
      useLive.getState().set({ status: 'reconnecting', statusText: `Adapter not reachable — retrying (${(e as Error).message})` });
      return false;
    } finally {
      this.connecting = false;
    }
  }

  /** Keeps trying to reconnect in the background while the app is open. */
  startAutoLoop() {
    if (this.autoTimer) return;
    const started = Date.now();
    let last = 0;
    const tick = async (force = false) => {
      const s = useSettings.getState();
      if (!s.autoConnect || this.userDisconnected || this.connected || this.connecting) return;
      if (!s.activeVehicle || !s.vehicles[s.activeVehicle].adapter) return;
      // fast retries for the first 2 minutes after launch / wake (car just started), then every 8 s
      const gap = Date.now() - started < 120000 ? 3000 : 8000;
      if (!force && Date.now() - last < gap) return;
      last = Date.now();
      await this.autoConnect();
    };
    this.kick = () => void tick(true);
    void tick(true);
    this.autoTimer = setInterval(() => void tick(), 1500);
    // react instantly instead of waiting for the next retry
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.kick(); });
    window.addEventListener('focus', () => this.kick());
    window.addEventListener('pageshow', () => this.kick());
    window.addEventListener('online', () => this.kick());
    const serial = (navigator as Navigator & { serial?: EventTarget }).serial;
    serial?.addEventListener?.('connect', () => this.kick()); // a permitted (Bluetooth/USB) port just appeared
  }

  /** Try to (re)connect right now. */
  kick: () => void = () => {};

  canAutoConnectSilently(): Promise<boolean> {
    const s = useSettings.getState();
    const a = s.activeVehicle ? s.vehicles[s.activeVehicle].adapter : undefined;
    if (!a) return Promise.resolve(false);
    if (a.kind === 'demo') return Promise.resolve(true);
    if (a.kind === 'serial') return getKnownSerialPorts().then((p) => p.length > 0);
    return getKnownBleDevices().then((d) => d.some((x) => x.id === a.id));
  }

  private async open(transport: Transport) {
    const live = useLive.getState();
    const s = useSettings.getState();
    const vehicle = s.activeVehicle!;
    const vs = s.vehicles[vehicle];
    const elm = new Elm327(transport, this.log);
    this.elm = elm;
    transport.onDisconnect(() => this.onTransportLost(elm));
    live.set({ status: 'initializing', statusText: 'Initialising adapter…', adapterName: transport.name, adapterKind: transport.kind, demo: transport.kind === 'demo' });
    this.log('info', `Connected to ${transport.name}`);
    if (transport.detail) this.log('info', transport.detail);
    try {
      await elm.init(vs.protocol);
      live.set({ elmVersion: elm.version, statusText: `${elm.version} — contacting the truck…` });
      const ok = await elm.connectVehicle();
      if (!ok) {
        const why = elm.lastVehicleReply ? ` [${elm.lastVehicleReply}]` : '';
        this.log('err', `Vehicle did not answer 0100 on any protocol${why}`);
        live.set({ status: 'no-vehicle', statusText: `Adapter OK — truck not answering. Key to ON / start engine${why}` });
        this.waitForIgnition(elm);
        return;
      }
      await this.afterVehicleConnected(elm);
    } catch (e) {
      this.log('err', (e as Error).message);
      if (!elm.closed) live.set({ status: 'error', statusText: `Init failed: ${(e as Error).message}` });
    }
  }

  private async afterVehicleConnected(elm: Elm327) {
    const live = useLive.getState();
    const s = useSettings.getState();
    const vehicle = s.activeVehicle!;
    if (elm.protocol) s.updateVehicle(vehicle, { protocol: elm.protocol });
    live.set({ protocol: PROTOCOLS[elm.protocol] ?? elm.protocol, statusText: 'Reading supported sensors…' });
    await this.readSupported(elm);
    try {
      const info = await readVehicleInfo(elm);
      if (info.vin) live.set({ vin: info.vin });
    } catch { /* ignore */ }
    try {
      const rd = await readReadiness(elm);
      if (rd) {
        live.set({ mil: rd.mil, dtcCount: rd.dtcCount });
        // silent pop-up + an "active" entry in the bell list until the lamp goes off
        if (rd.mil) notify({ key: 'mil', level: 'warn', title: `Check engine light is ON — ${rd.dtcCount} code(s) stored`, detail: 'Open Codes to read what is stored and what it means.', cooldownMs: 600000 });
        else resolve('mil');
      }
    } catch { /* ignore */ }
    // read static values once
    for (const pid of STATIC_PIDS) if (this.supported.has(pid)) await this.pollSingle(elm, pid).catch(() => {});
    this.fuel?.dispose();
    this.fuel = new FuelLive(vehicle);
    this.trip = new TripTracker(vehicle);
    this.econWin = [];
    void storage.lifetime(vehicle).then((l) => { this.lifetime = { km: l.distanceKm, l: l.fuelL }; });
    await this.trip.resume();
    live.set({ status: 'connected', statusText: 'Live', supported: [...this.supported].sort((a, b) => a - b) });
    raise('conn', 'info', `Connected · ${live.adapterName}`, undefined, 5000);
    window.dispatchEvent(new CustomEvent('obd:vehicle-connected'));
    void this.pollLoop(elm);
  }

  private async waitForIgnition(elm: Elm327) {
    while (!elm.closed && this.elm === elm) {
      await sleep(3000);
      if (elm.closed || this.elm !== elm) return;
      const v = await elm.readVoltage();
      if (v !== null) useLive.getState().setValues({ 'd.batt': v });
      if (await elm.connectVehicle(true).catch(() => false)) {
        await this.afterVehicleConnected(elm);
        return;
      }
    }
  }

  private async readSupported(elm: Elm327) {
    this.supported.clear();
    this.pidFails.clear();
    this.multiPidOk = useSettings.getState().multiPid && elm.isCan;
    for (const base of SUPPORT_PIDS) {
      if (base !== 0 && !this.supported.has(base)) break;
      try {
        const r = await elm.request(`01${base.toString(16).padStart(2, '0').toUpperCase()}`, 4000);
        for (const ecu of r.ok) decodeSupportMask(base, ecu.data.slice(2, 6)).forEach((p) => this.supported.add(p));
      } catch { break; }
    }
    if (!this.supported.size) [0x04, 0x05, 0x0c, 0x0d, 0x0f, 0x10, 0x11].forEach((p) => this.supported.add(p));
  }

  private onTransportLost(elm: Elm327) {
    if (this.elm !== elm) return;
    this.log('err', 'Adapter disconnected');
    this.elm = null;
    void this.trip?.finish();
    this.trip = null;
    this.fuel?.dispose();
    this.fuel = null;
    resetConditions();
    const live = useLive.getState();
    live.set({ status: this.userDisconnected ? 'idle' : 'reconnecting', statusText: this.userDisconnected ? 'Disconnected' : 'Connection lost — reconnecting…', pollHz: 0 });
    if (!this.userDisconnected) {
      raise('lost', 'warn', 'OBD adapter connection lost', undefined, 20000);
      setTimeout(() => this.kick(), 1500);
    }
  }

  async disconnect() {
    this.userDisconnected = true;
    const elm = this.elm;
    this.elm = null;
    await this.trip?.finish();
    this.trip = null;
    this.fuel?.dispose();
    this.fuel = null;
    resetConditions();
    await elm?.close();
    useLive.getState().set({ status: 'idle', statusText: 'Disconnected', pollHz: 0, demo: false });
  }

  /** Drop the connection when the user switches vehicle; auto-connect then picks that vehicle's adapter. */
  async switchVehicle() {
    await this.disconnect();
    this.userDisconnected = false;
    this.bleDevice = null;
    this.serialPort = null;
    this.lastSpeed = null;
    history.clear();
    useLive.getState().set({ values: {}, vin: '', supported: [], mil: false, dtcCount: 0 });
  }

  async forgetAdapter() {
    await this.disconnect();
    const s = useSettings.getState();
    if (s.activeVehicle) s.updateVehicle(s.activeVehicle, { adapter: undefined, protocol: undefined });
    const dev = this.bleDevice as (BluetoothDevice & { forget?: () => Promise<void> }) | null;
    try { await dev?.forget?.(); } catch { /* ignore */ }
    this.bleDevice = null;
    this.serialPort = null;
  }

  /* ------------------------------------------------------------ */
  /* Exclusive access (diagnostics / terminal pause the poller)    */
  /* ------------------------------------------------------------ */
  async exclusive<T>(fn: (elm: Elm327) => Promise<T>): Promise<T> {
    const elm = this.elm;
    if (!elm || elm.closed) throw new Error('Not connected to an OBD adapter');
    this.pauseCount++;
    try {
      while (this.busy) await sleep(20);
      return await fn(elm);
    } finally {
      this.pauseCount--;
    }
  }

  /* ------------------------------------------------------------ */
  /* Polling                                                       */
  /* ------------------------------------------------------------ */
  private slowList(): number[] {
    const fast = new Set(FAST_PIDS);
    const stat = new Set([...STATIC_PIDS, ...SUPPORT_PIDS, 0x01, 0x02, 0x12, 0x13, 0x1d, 0x1e, 0x41, 0x4f, 0x50]);
    return [...this.supported].filter((p) => PIDS.has(p) && !fast.has(p) && !stat.has(p) && (this.pidFails.get(p) ?? 0) < 5);
  }

  private async pollLoop(elm: Elm327) {
    if (this.loopElm === elm) return;
    this.loopElm = elm;
    let emptyCycles = 0;
    let cyclesInWindow = 0;
    let windowStart = Date.now();
    try {
      while (this.elm === elm && !elm.closed) {
        if (this.pauseCount > 0) { await sleep(50); continue; }
        this.busy = true;
        let got = 0;
        try {
          got = await this.runCycle(elm);
        } catch (e) {
          if (elm.closed) break;
          this.log('err', (e as Error).message);
        } finally {
          this.busy = false;
        }
        emptyCycles = got ? 0 : emptyCycles + 1;
        if (emptyCycles >= 6) {
          useLive.getState().set({ status: 'no-vehicle', statusText: 'Vehicle stopped responding (ignition off?)' });
          await this.trip?.finish();
          this.fuel?.flush();
          resetConditions();
          if (this.loopElm === elm) this.loopElm = null;
          void this.waitForIgnition(elm);
          return;
        }
        cyclesInWindow++;
        const now = Date.now();
        if (now - windowStart > 2000) {
          useLive.getState().set({ pollHz: (cyclesInWindow * 1000) / (now - windowStart) });
          cyclesInWindow = 0; windowStart = now;
        }
        await sleep(document.hidden ? 400 : 5);
      }
    } finally {
      if (this.loopElm === elm) this.loopElm = null;
    }
  }

  private async runCycle(elm: Elm327): Promise<number> {
    const s = useSettings.getState();
    const vehicle = s.activeVehicle!;
    const vs = s.vehicles[vehicle];
    const values: Record<string, number> = {};
    this.cycle++;

    const fast = FAST_PIDS.filter((p) => this.supported.has(p) && (this.pidFails.get(p) ?? 0) < 5);
    const slow = this.slowList();
    const slowPick: number[] = [];
    for (let i = 0; i < Math.min(2, slow.length); i++) slowPick.push(slow[(this.slowIdx++) % slow.length]);
    const list = [...fast, ...slowPick];

    if (this.multiPidOk) {
      for (let i = 0; i < list.length; i += 6) {
        const group = list.slice(i, i + 6);
        const n = await this.pollMulti(elm, group, values);
        if (n === 0) {
          if (++this.multiFails >= 3) { this.multiPidOk = false; this.log('info', 'Multi-PID requests not supported — using single requests'); }
          for (const p of group) Object.assign(values, await this.pollSingle(elm, p));
        } else this.multiFails = 0;
      }
    } else {
      for (const p of list) Object.assign(values, await this.pollSingle(elm, p));
    }

    // Toyota enhanced PIDs (one per 4 cycles)
    const customs = vs.customPids.filter((c) => c.enabled);
    if (customs.length && this.cycle % 4 === 0) {
      const c = customs[this.customIdx++ % customs.length];
      try {
        await elm.setHeader(c.header || (elm.headerLen === 8 ? '18DB33F1' : '7DF'), c.rx || undefined);
        const r = await elm.request(c.cmd, 2000);
        const hit = r.ok[0];
        if (hit) {
          const v = compileFormula(c.formula)(hit.data.slice(echoLength(c.cmd)));
          if (Number.isFinite(v)) values[`c.${c.id}`] = v;
        }
      } catch (e) { this.log('err', `${c.name}: ${(e as Error).message}`); }
      finally { await elm.resetHeader().catch(() => {}); }
    }

    // Adapter battery voltage every ~25 cycles if PID 42 is not available
    if (!this.supported.has(0x42) && this.cycle % 25 === 1) {
      const v = await elm.readVoltage();
      if (v !== null) values['d.batt'] = v;
    }

    const got = Object.keys(values).length;
    if (got) this.derive(values, vehicle);
    return got;
  }

  private async pollMulti(elm: Elm327, pids: number[], out: Record<string, number>): Promise<number> {
    const cmd = '01' + pids.map((p) => p.toString(16).padStart(2, '0').toUpperCase()).join('');
    // no 'responses expected' hint here: multi-PID answers are often multi-frame and could be cut short
    const r = await elm.request(cmd, 2500);
    const resp = r.ok.find((x) => x.header === '7E8') ?? r.ok[0];
    if (!resp) return 0;
    let n = 0;
    const d = resp.data;
    let i = 1;
    while (i < d.length) {
      const pid = d[i];
      const def = PIDS.get(pid);
      if (!def) break;
      const bytes = d.slice(i + 1, i + 1 + def.bytes);
      if (bytes.length < def.bytes) break;
      for (const o of def.outputs) {
        const v = o.fn(bytes);
        if (v !== null && Number.isFinite(v)) { out[o.key] = v; n++; }
      }
      i += 1 + def.bytes;
    }
    return n;
  }

  private async pollSingle(elm: Elm327, pid: number): Promise<Record<string, number>> {
    const def = PIDS.get(pid);
    const out: Record<string, number> = {};
    if (!def) return out;
    const fastResp = useSettings.getState().fastResponses && elm.isCan;
    const r = await elm.request(`01${pid.toString(16).padStart(2, '0').toUpperCase()}`, 2500, fastResp ? 1 : undefined);
    const resp = r.ok.find((x) => x.data[1] === pid && (x.header === '7E8' || x.header === 'ECU')) ?? r.ok.find((x) => x.data[1] === pid);
    if (!resp) {
      this.pidFails.set(pid, (this.pidFails.get(pid) ?? 0) + 1);
      return out;
    }
    this.pidFails.delete(pid);
    const bytes = resp.data.slice(2);
    for (const o of def.outputs) {
      const v = o.fn(bytes);
      if (v !== null && Number.isFinite(v)) out[o.key] = v;
    }
    if (pid === 0x42 && out[pidKey(0x42)] !== undefined) out['d.batt'] = out[pidKey(0x42)];
    return out;
  }

  /** Derived metrics computed from raw PIDs */
  private derive(values: Record<string, number>, vehicle: keyof typeof VEHICLES) {
    const live = useLive.getState();
    const all = { ...live.values, ...values };
    const now = Date.now();
    const s = useSettings.getState();
    const vs = s.vehicles[vehicle];
    const prof = VEHICLES[vehicle];
    const dtS = this.lastCycleT ? (now - this.lastCycleT) / 1000 : 0;
    this.lastCycleT = now;

    if (values.p42 !== undefined) values['d.batt'] = values.p42;
    if (values.p0D !== undefined) {
      if (this.lastSpeed && now - this.lastSpeed.t > 150) {
        const a = ((values.p0D - this.lastSpeed.v) / 3.6) / ((now - this.lastSpeed.t) / 1000);
        this.accelSmooth += (a - this.accelSmooth) * 0.35;
        values['d.accel'] = this.accelSmooth;
        values['d.g'] = this.accelSmooth / 9.81;
        this.lastSpeed = { v: values.p0D, t: now };
      } else if (!this.lastSpeed) this.lastSpeed = { v: values.p0D, t: now };
    }
    if (all.p0B !== undefined) values['d.boost'] = all.p0B - (all.p33 ?? 101.3);
    const fr = fuelRateLph(all, vs.displacementL, vs.fuelCorrection);
    if (fr !== null) {
      values['d.fuelRate'] = fr;
      const spd = all.p0D ?? 0;
      values['d.instEcon'] = spd > 3 ? (fr > 0.05 ? Math.min(99, spd / fr) : 99) : NaN;
      if (vs.fuelPrice > 0) values['d.costPerHour'] = fr * vs.fuelPrice;
    }
    if (values['p0C'] !== undefined && all.p0D !== undefined) {
      values['d.gear'] = all['pA4.gear'] ?? estimateGear(all.p0C, all.p0D, prof.tyreDiameter, prof.gears, prof.finalDrive);
    }
    // estimated power (very rough): from MAF using BSFC-ish relation (~ MAF g/s × 1.25 ≈ hp)
    if (all.p10 !== undefined) values['d.hp'] = Math.max(0, all.p10 * 1.25 * (all.p11 && all.p11 > 2 ? 1 : 0));

    // trip / odometer
    if (this.trip && dtS > 0) {
      this.trip.update({ ...all, ...values }, dtS);
      Object.assign(values, this.trip.liveValues());
    }
    // ---- average economy: 5-minute rolling, trip, lifetime ----
    if (dtS > 0 && dtS < 5) {
      const dKm = ((all.p0D ?? 0) * dtS) / 3600;
      const dL = ((values['d.fuelRate'] ?? all['d.fuelRate'] ?? 0) * dtS) / 3600;
      this.econWin.push({ t: now, km: dKm, l: dL });
      while (this.econWin.length && now - this.econWin[0].t > 300_000) this.econWin.shift();
      let km = 0, l = 0;
      for (const e of this.econWin) { km += e.km; l += e.l; }
      if (km > 0.05 && l > 0.005) values['d.econ5'] = Math.min(99, km / l);
    }
    if (now - this.lifeLoaded > 20_000) {
      this.lifeLoaded = now;
      void storage.lifetime(vehicle).then((l) => { this.lifetime = { km: l.distanceKm, l: l.fuelL }; });
    }
    const tKm = this.trip?.trip ? values['trip.km'] ?? 0 : 0, tL = this.trip?.trip ? values['trip.fuel'] ?? 0 : 0;
    if (this.lifetime) {
      const lk = this.lifetime.km + tKm, ll = this.lifetime.l + tL;
      values['life.km'] = lk;
      values['life.fuel'] = ll;
      if (ll > 0.1) values['life.econ'] = lk / ll;
    }
    if (tKm > 0.05 && tL > 0.01) values['trip.l100'] = (tL / tKm) * 100;
    if (vs.fuelPrice > 0) {
      values['trip.cost'] = tL * vs.fuelPrice;
      if (tKm > 0.1) values['trip.costKm'] = (tL * vs.fuelPrice) / tKm;
    }
    // fuel in tank + range (counted from measured fuel burn, see lib/fuelTank.ts)
    if (this.fuel && dtS > 0) Object.assign(values, this.fuel.update({ ...all, ...values }, dtS, this.trip?.pendingKm ?? 0));
    values['d.odo'] = all.pA6 ?? vs.odometerKm;

    for (const [k, v] of Object.entries(values)) if (Number.isFinite(v)) history.push(k, v, now);
    live.setValues(values);
    logger.add(values);
    history.notify();

    if (now - this.lastAlert > 1000) {
      this.lastAlert = now;
      const atf = vs.customPids.find((c) => c.enabled && /atf|trans/i.test(c.name));
      checkAlerts({ ...all, ...values }, atf ? `c.${atf.id}` : undefined);
    }
  }

  /** Raw terminal command (pauses polling) */
  async raw(cmd: string): Promise<string> {
    return this.exclusive(async (elm) => {
      const prev = this.logTraffic;
      this.logTraffic = true;
      try { return await elm.send(cmd, 8000); } finally { this.logTraffic = prev; }
    });
  }
}

export const obd = new ObdManager();
// expose for debugging in devtools
(window as unknown as { obd: ObdManager }).obd = obd;
