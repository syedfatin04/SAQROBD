import { useEffect, useRef, useState } from 'react';
import { obd } from '../obd/manager';
import { useLive } from '../store';
import { I } from '../components/Icons';

const QUICK = ['ATI', 'ATRV', 'ATDP', '0100', '010C', '0105', '03', '0902', 'ATSH7E0', 'ATSH7DF', 'AT@1', 'STDI'];

export default function Terminal({ onConnect }: { onConnect: () => void }) {
  const [, force] = useState(0);
  const [cmd, setCmd] = useState('');
  const [busy, setBusy] = useState(false);
  const [traffic, setTraffic] = useState(obd.logTraffic);
  const ref = useRef<HTMLDivElement>(null);
  const status = useLive((s) => s.status);
  useEffect(() => {
    const l = () => force((x) => x + 1);
    obd.termListeners.add(l);
    return () => { obd.termListeners.delete(l); };
  }, []);
  useEffect(() => { ref.current?.scrollTo(0, ref.current.scrollHeight); });

  const send = async (c: string) => {
    if (!c.trim()) return;
    setBusy(true);
    try { await obd.raw(c.trim().toUpperCase()); } catch (e) { obd.terminal.push({ dir: 'err', text: (e as Error).message, t: Date.now() }); force((x) => x + 1); }
    setBusy(false);
    setCmd('');
  };

  return (
    <div className="page" style={{ display: 'flex', flexDirection: 'column' }}>
      <div className="section-title">
        <div className="grow"><h1 className="title">Terminal</h1><p className="subtitle">Raw ELM327 / OBD commands · live polling pauses while a command runs</p></div>
        <div className="setting" style={{ border: 0, padding: 0 }}>
          <div className="txt"><b>Log all traffic</b></div>
          <button className={`switch ${traffic ? 'on' : ''}`} onClick={() => { obd.logTraffic = !traffic; setTraffic(!traffic); }} />
        </div>
        <button className="btn ghost" onClick={() => { obd.terminal.length = 0; force((x) => x + 1); }}><I.trash />Clear</button>
      </div>
      <div className="term" ref={ref} style={{ flex: 1 }}>
        {obd.terminal.length === 0 && <span className="dim">{status === 'connected' || status === 'no-vehicle' ? 'Type a command below, e.g. ATRV or 010C' : 'Not connected.'}</span>}
        {obd.terminal.map((l, i) => <div key={i} className={l.dir}>{l.dir === 'tx' ? '> ' : ''}{l.text}</div>)}
      </div>
      <div className="row" style={{ marginTop: 10 }}>
        {QUICK.map((q) => <button key={q} className="chip" onClick={() => send(q)} disabled={busy}>{q}</button>)}
      </div>
      <form className="row" style={{ marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); void send(cmd); }}>
        <input className="input" style={{ flex: 1, fontFamily: 'monospace' }} placeholder="Command…" value={cmd} onChange={(e) => setCmd(e.target.value)} autoCapitalize="characters" />
        {status === 'idle' || status === 'error' ? <button type="button" className="btn primary" onClick={onConnect}><I.bt />Connect</button> : <button className="btn primary" disabled={busy}>{busy ? <div className="spinner" /> : 'Send'}</button>}
      </form>
    </div>
  );
}
