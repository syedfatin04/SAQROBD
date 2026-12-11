import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { I, Logo } from './components/Icons';
import { ConnectSheet } from './components/ConnectSheet';
import { NotificationBell } from './components/NotificationBell';
import { useLive, useSettings } from './store';
import { obd } from './obd/manager';
import { startTilt } from './lib/tilt';
import { storage } from './lib/storage';
import { Garage } from './pages/Garage';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Gauges = lazy(() => import('./pages/Gauges'));
const LiveData = lazy(() => import('./pages/LiveData'));
const Diagnostics = lazy(() => import('./pages/Diagnostics'));
const Trips = lazy(() => import('./pages/Trips'));
const Fuel = lazy(() => import('./pages/Fuel'));
const OffRoad = lazy(() => import('./pages/OffRoad'));
const Performance = lazy(() => import('./pages/Performance'));
const Terminal = lazy(() => import('./pages/Terminal'));
const Settings = lazy(() => import('./pages/Settings'));

export type Page = 'garage' | 'dash' | 'gauges' | 'live' | 'diag' | 'fuel' | 'trips' | 'offroad' | 'perf' | 'term' | 'settings';

const NAV: { id: Page; label: string; icon: keyof typeof I }[] = [
  { id: 'garage', label: 'Garage', icon: 'garage' },
  { id: 'dash', label: 'Drive', icon: 'dash' },
  { id: 'gauges', label: 'Gauges', icon: 'gauges' },
  { id: 'live', label: 'Live data', icon: 'live' },
  { id: 'diag', label: 'Codes', icon: 'diag' },
  { id: 'fuel', label: 'Fuel', icon: 'fuel' },
  { id: 'trips', label: 'Trips', icon: 'trips' },
  { id: 'offroad', label: 'Off-road', icon: 'tilt' },
  { id: 'perf', label: 'Perf', icon: 'perf' },
  { id: 'term', label: 'Terminal', icon: 'term' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

export default function App() {
  const active = useSettings((s) => s.activeVehicle);
  const vehicle = useSettings((s) => (s.activeVehicle ? s.vehicles[s.activeVehicle] : null));
  const keepAwake = useSettings((s) => s.keepAwake);
  const uiScale = useSettings((s) => s.uiScale);
  const [page, setPage] = useState<Page>(() => {
    const has = !!useSettings.getState().activeVehicle;
    // launched by the head unit / home-screen icon => go straight to the Drive screen
    if (has && new URLSearchParams(location.search).has('autostart')) return 'dash';
    return (sessionStorage.getItem('page') as Page) || (has ? 'dash' : 'garage');
  });
  const [connectOpen, setConnectOpen] = useState(false);
  const prevActive = useRef(active);

  useEffect(() => { sessionStorage.setItem('page', page); }, [page]);
  useEffect(() => { if (!active) setPage('garage'); }, [active]);
  // the truck just answered => show the Drive screen if we're sitting on the garage
  useEffect(() => {
    const f = () => setPage((p) => (p === 'garage' ? 'dash' : p));
    window.addEventListener('obd:vehicle-connected', f);
    return () => window.removeEventListener('obd:vehicle-connected', f);
  }, []);

  // one-time startup
  useEffect(() => {
    void storage.persist();
    void startTilt();
    obd.startAutoLoop();
  }, []);

  // switching vehicle => drop current connection; auto loop reconnects with that vehicle's adapter
  useEffect(() => {
    if (prevActive.current && prevActive.current !== active) void obd.switchVehicle();
    prevActive.current = active;
  }, [active]);

  // keep the screen on
  useEffect(() => {
    if (!keepAwake || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const req = async () => { try { lock = await navigator.wakeLock.request('screen'); } catch { /* ignore */ } };
    const onVis = () => { if (document.visibilityState === 'visible') void req(); };
    void req();
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); void lock?.release(); };
  }, [keepAwake]);

  const go = (p: Page) => { if (!active && p !== 'garage' && p !== 'settings') return; setPage(p); };

  return (
    <div className="app" style={uiScale !== 1 ? ({ zoom: uiScale } as React.CSSProperties) : undefined}>
      <nav className="nav">
        <div className="brand"><Logo size={42} /></div>
        {NAV.map((n) => {
          const Icon = I[n.icon];
          return (
            <button key={n.id} className={page === n.id ? 'active' : ''} onClick={() => go(n.id)} disabled={!active && n.id !== 'garage' && n.id !== 'settings'} style={!active && n.id !== 'garage' && n.id !== 'settings' ? { opacity: 0.35 } : undefined}>
              <Icon />{n.label}
            </button>
          );
        })}
      </nav>
      <TopBar onVehicle={() => setPage('garage')} onConnect={() => setConnectOpen(true)} vehicleName={vehicle?.nickname} color={vehicle?.color} />
      <main className="main">
        <Suspense fallback={<div className="empty"><div className="spinner" style={{ margin: '40px auto' }} /></div>}>
          {page === 'garage' && <Garage onPick={() => setPage('dash')} />}
          {active && page === 'dash' && <Dashboard onConnect={() => setConnectOpen(true)} />}
          {active && page === 'gauges' && <Gauges />}
          {active && page === 'live' && <LiveData />}
          {active && page === 'diag' && <Diagnostics onConnect={() => setConnectOpen(true)} />}
          {active && page === 'fuel' && <Fuel />}
          {active && page === 'trips' && <Trips />}
          {active && page === 'offroad' && <OffRoad />}
          {active && page === 'perf' && <Performance />}
          {active && page === 'term' && <Terminal onConnect={() => setConnectOpen(true)} />}
          {page === 'settings' && <Settings onConnect={() => setConnectOpen(true)} />}
        </Suspense>
      </main>
      {connectOpen && <ConnectSheet onClose={() => setConnectOpen(false)} />}
      <Toasts />
    </div>
  );
}

function TopBar({ onVehicle, onConnect, vehicleName, color }: { onVehicle: () => void; onConnect: () => void; vehicleName?: string; color?: string }) {
  const status = useLive((s) => s.status);
  const text = useLive((s) => s.statusText);
  const hz = useLive((s) => s.pollHz);
  const mil = useLive((s) => s.mil);
  const dtcCount = useLive((s) => s.dtcCount);
  const demo = useLive((s) => s.demo);
  const recording = useLive((s) => s.recording);
  const [now, setNow] = useState(new Date());
  const [fs, setFs] = useState(false);
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(t); }, []);
  useEffect(() => { const f = () => setFs(!!document.fullscreenElement); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);
  return (
    <header className="topbar">
      <div className="app-title" aria-label="SAQR OBD"><b>SAQR</b><span>OBD</span></div>
      {vehicleName && (
        <div className="vehicle-pill" onClick={onVehicle}>
          <span className="dot" style={{ background: color }} />
          <b>{vehicleName}</b>
        </div>
      )}
      <div className={`status ${status}`} onClick={onConnect}>
        <span className="led" />
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{status === 'connected' ? <>Live<span className="hz"> · {hz.toFixed(1)} Hz</span></> : text}</span>
        {demo && <span className="badge blue">demo</span>}
      </div>
      {mil && <div className="mil"><I.engine width={22} height={22} />{dtcCount}</div>}
      {recording && <span className="badge red" style={{ animation: 'pulse 1s infinite' }}>● REC</span>}
      <div className="spacer" />
      <span className="clock num">{now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
      <NotificationBell />
      <button className={`iconbtn ${fs ? 'on' : ''}`} title="Fullscreen" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}))}><I.full /></button>
    </header>
  );
}

function Toasts() {
  const toasts = useLive((s) => s.toasts);
  const dismiss = useLive((s) => s.dismiss);
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.level}`} onClick={() => dismiss(t.id)}>
          {t.level === 'info' ? <I.info style={{ color: 'var(--green)' }} /> : <I.warn style={{ color: t.level === 'crit' ? 'var(--red2)' : 'var(--amber)' }} />}
          <span className="toast-txt"><b>{t.text}</b>{t.detail && <small>{t.detail}</small>}</span>
        </div>
      ))}
    </div>
  );
}
