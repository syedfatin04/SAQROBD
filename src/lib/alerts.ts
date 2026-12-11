import { useSettings } from '../store';
import { useTilt } from './tilt';
import { notify, resolve, type Level } from './notify';

let ctx: AudioContext | null = null;

/** Only when "Warning sounds" is switched on in Settings (off by default). */
export function beep(freq = 880, ms = 180, times = 2) {
  if (!useSettings.getState().sounds) return;
  try {
    ctx ??= new AudioContext();
    for (let i = 0; i < times; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'square'; o.frequency.value = freq;
      const t0 = ctx.currentTime + i * (ms / 1000) * 1.6;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + ms / 1000);
      o.connect(g).connect(ctx.destination);
      o.start(t0); o.stop(t0 + ms / 1000 + 0.02);
    }
  } catch { /* ignore */ }
}

/** Only when "Voice announcements" is switched on in Settings (off by default). */
export function speak(text: string) {
  if (!useSettings.getState().voice || !('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 1.05;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

/**
 * One-off alert (pop-up + notification list). Info-level messages only pop up.
 * silent = never beep / speak even if sounds are enabled.
 */
export function raise(id: string, level: Level, text: string, voice?: string, cooldownMs = 60000, silent = false, detail?: string) {
  const shown = notify({ key: id, level, title: text, detail, cooldownMs, log: level !== 'info', stays: false });
  if (!shown || silent) return;
  if (level !== 'info') beep(level === 'crit' ? 1200 : 880, 160, level === 'crit' ? 3 : 2);
  if (voice) speak(voice);
}

/* ------------------------------------------------------------------ */
/* Conditions with hold time + hysteresis                              */
/* ------------------------------------------------------------------ */
interface CondState { since: number; clearSince: number; active: boolean; lastRemind: number }
const conds = new Map<string, CondState>();

/**
 * on: the condition is present; off: it has clearly gone (hysteresis).
 * Fires once after `holdMs` of `on`, reminds every `remindMs` while still on,
 * resolves after `off` has held for 5 s.
 */
function cond(key: string, on: boolean, off: boolean, holdMs: number, level: Level, title: () => string, detail: () => string, opts: { remindMs?: number; clearText?: string; voice?: string } = {}) {
  const now = Date.now();
  let c = conds.get(key);
  if (!c) { c = { since: 0, clearSince: 0, active: false, lastRemind: 0 }; conds.set(key, c); }
  if (on) {
    c.clearSince = 0;
    c.since ||= now;
    if (!c.active && now - c.since >= holdMs) {
      c.active = true; c.lastRemind = now;
      notify({ key, level, title: title(), detail: detail(), cooldownMs: 0 });
      if (level !== 'info') beep(level === 'crit' ? 1200 : 880, 160, level === 'crit' ? 3 : 2);
      if (opts.voice) speak(opts.voice);
    } else if (c.active && opts.remindMs && now - c.lastRemind > opts.remindMs) {
      c.lastRemind = now;
      notify({ key, level, title: title(), detail: detail(), cooldownMs: 0 });
    }
  } else {
    c.since = 0;
    if (c.active && off) {
      c.clearSince ||= now;
      if (now - c.clearSince > 5000) { c.active = false; c.clearSince = 0; resolve(key, opts.clearText); }
    } else if (!off) c.clearSince = 0;
  }
}

/** Mark all live conditions as over (adapter disconnected / engine off). */
export function resetConditions() {
  for (const [key, c] of conds) if (c.active) resolve(key);
  conds.clear();
}

let runSince = 0, stoppedSince = 0;

/** Evaluate thresholds against the latest values. Called by the poll loop ~1×/s. */
export function checkAlerts(v: Record<string, number>, atfKey?: string) {
  const s = useSettings.getState();
  const vs = s.activeVehicle ? s.vehicles[s.activeVehicle] : null;
  if (!vs || !vs.alerts.enabled) return;
  const a = vs.alerts;
  const now = Date.now();
  const rpm = v.p0C ?? 0, speed = v.p0D ?? 0;
  const running = rpm > 400;
  if (running) { runSince ||= now; stoppedSince = 0; } else { stoppedSince ||= now; if (now - stoppedSince > 10_000) runSince = 0; }
  const runMin = runSince ? (now - runSince) / 60000 : 0;
  const has = (k: string) => v[k] !== undefined && Number.isFinite(v[k]);
  const f0 = (n: number) => n.toFixed(0);

  // ---- engine coolant ----
  if (has('p05')) {
    const c = v.p05;
    cond('coolant', c >= a.coolantMax, c < a.coolantMax - 3, 3000, 'crit',
      () => `Engine overheating — coolant ${f0(c)}°C`,
      () => 'Pull over safely, let it idle with the A/C off and heater on full, or switch off. Do not open the radiator cap hot.',
      { remindMs: 120_000, clearText: 'Coolant temperature back to normal', voice: 'Warning. Engine coolant temperature is high.' });
    cond('coolantHot', c >= a.coolantMax - 6 && c < a.coolantMax, c < a.coolantMax - 9, 15_000, 'warn',
      () => `Engine running hot — coolant ${f0(c)}°C`,
      () => `Normal is about 85–95°C. Ease off the load (towing / climbing / slow crawling) and watch it. Limit ${a.coolantMax}°C.`);
    cond('coolantCold', running && runMin > 15 && speed > 20 && c < 70, c > 78, 60_000, 'warn',
      () => `Engine not warming up — coolant only ${f0(c)}°C`,
      () => 'After 15 minutes of driving it should be 85–95°C. Usually a thermostat stuck open — costs fuel and heater output.');
  }
  // ---- engine oil ----
  if (has('p5C')) {
    const o = v.p5C;
    cond('oil', o >= a.oilMax, o < a.oilMax - 5, 5000, 'crit', () => `Engine oil too hot — ${f0(o)}°C`, () => 'Reduce load and let the engine cool. Sustained oil temperatures this high break the oil down.', { remindMs: 180_000, clearText: 'Oil temperature back to normal' });
    cond('oilHot', o >= a.oilMax - 10 && o < a.oilMax, o < a.oilMax - 14, 20_000, 'warn', () => `Engine oil hot — ${f0(o)}°C`, () => `Limit ${a.oilMax}°C.`);
  }
  // ---- transmission ----
  if (atfKey && has(atfKey)) {
    const t = v[atfKey];
    cond('atf', t >= a.atfMax, t < a.atfMax - 4, 5000, 'crit', () => `Transmission fluid too hot — ${f0(t)}°C`,
      () => 'Use a lower gear (or 4-Lo off-road) to keep the converter locked, reduce speed / load, or stop and idle in Park to cool.',
      { remindMs: 180_000, clearText: 'Transmission temperature back to normal', voice: 'Warning. Transmission temperature is high.' });
    cond('atfHot', t >= a.atfMax - 10 && t < a.atfMax, t < a.atfMax - 14, 20_000, 'warn', () => `Transmission warm — ${f0(t)}°C`, () => `Limit ${a.atfMax}°C. Ease off if you are towing or crawling.`);
  }
  // ---- intake air / catalyst / outside ----
  if (has('p0F')) cond('iat', running && v.p0F >= a.iatMax, v.p0F < a.iatMax - 7, 30_000, 'warn', () => `Intake air very hot — ${f0(v.p0F)}°C`, () => 'Heat soak: the engine pulls timing and loses power. Check the intake / snorkel isn\'t drawing hot under-hood air.');
  if (has('p3C')) cond('cat', v.p3C >= 900, v.p3C < 820, 5000, 'crit', () => `Catalytic converter overheating — ${f0(v.p3C)}°C`, () => 'Often a misfire dumping unburnt fuel. Reduce load; check for a flashing check-engine light. Don\'t park on dry grass.', { remindMs: 180_000, clearText: 'Catalyst temperature back to normal' });
  if (has('p46')) cond('ice', v.p46 <= 3, v.p46 >= 5, 30_000, 'info', () => `Near freezing outside — ${f0(v.p46)}°C`, () => 'Watch for ice on bridges and shaded roads.');

  // ---- electrical ----
  const batt = v['d.batt'];
  if (batt !== undefined && batt > 5) {
    cond('batt', !running && batt < a.battMin, batt > a.battMin + 0.3, 10_000, 'warn', () => `Battery low — ${batt.toFixed(1)} V`, () => 'A healthy battery rests at 12.4–12.7 V. Accessories or a dash cam may be draining it.');
    cond('charge', running && runMin > 0.5 && batt < 12.8, batt > 13.2, 20_000, 'warn', () => `Not charging — ${batt.toFixed(1)} V with engine running`, () => 'Should be 13.5–14.8 V. Check the alternator, belt and battery terminals. Turn off big loads (lights bar, winch, fridge).', { remindMs: 600_000, clearText: 'Charging voltage back to normal' });
    cond('chargeCrit', running && batt < 12.0, batt > 12.6, 15_000, 'crit', () => `Battery draining while driving — ${batt.toFixed(1)} V`, () => 'The alternator is not keeping up. You may only have limited time before the engine stalls.', { remindMs: 300_000 });
    cond('overv', batt > 15.2, batt < 14.9, 10_000, 'warn', () => `Charging voltage too high — ${batt.toFixed(1)} V`, () => 'Possible voltage-regulator fault — can damage the battery and electronics.');
  }

  // ---- fuel trims (vacuum leak / fuel delivery / MAF) ----
  const warm = (v.p05 ?? 0) > 70;
  for (const [bank, st, lt] of [[1, 'p06', 'p07'], [2, 'p08', 'p09']] as const) {
    if (!has(lt)) continue;
    const total = v[lt] + (v[st] ?? 0);
    cond(`trim${bank}`, running && warm && Math.abs(total) >= a.trimMax, Math.abs(total) < a.trimMax - 7, 60_000, 'warn',
      () => `Fuel trim bank ${bank} at ${total > 0 ? '+' : ''}${f0(total)}% — running ${total > 0 ? 'lean' : 'rich'}`,
      () => total > 0 ? 'Usually a vacuum / intake leak, a dirty MAF sensor or weak fuel pressure.' : 'Usually a leaking injector, high fuel pressure or a sensor fault.');
  }

  // ---- driving events ----
  if (has('p0C') && v.p0C >= a.rpmMax) raise('rpm', 'warn', `Over-rev: ${f0(v.p0C)} rpm`, undefined, 10000);
  if (a.speedMax > 0 && has('p0D') && v.p0D > a.speedMax) raise('speed', 'warn', `Speed limit ${a.speedMax} km/h exceeded`, 'Slow down.', 30000);
  const t = useTilt.getState();
  if (t.available) {
    cond('roll', Math.abs(t.roll) >= a.rollMax, Math.abs(t.roll) < a.rollMax - 5, 0, 'crit', () => `Side angle ${f0(Math.abs(t.roll))}° — rollover risk!`, () => 'Turn downhill if you can, keep the wheel straight, don\'t stop on the side slope.', { voice: 'Caution. Side angle critical.' });
    cond('pitch', Math.abs(t.pitch) >= a.pitchMax, Math.abs(t.pitch) < a.pitchMax - 5, 0, 'warn', () => `Steep ${t.pitch > 0 ? 'climb' : 'descent'} — ${f0(Math.abs(t.pitch))}°`, () => 'Go straight up / down the fall line, low range, steady throttle.');
  }
}
