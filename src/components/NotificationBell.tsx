import { useEffect, useRef, useState } from 'react';
import { useNotifs, type Notif } from '../lib/notify';
import { I } from './Icons';

function ago(t: number) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ' ' + new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function NotificationBell() {
  const items = useNotifs((s) => s.items);
  const markAllRead = useNotifs((s) => s.markAllRead);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const unread = items.filter((x) => !x.read).length;
  const activeCrit = items.some((x) => x.active && x.level === 'crit');
  const activeWarn = items.some((x) => x.active && x.level === 'warn');

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  // reading the list marks it read
  useEffect(() => { if (open && unread) markAllRead(); }, [open, unread, markAllRead]);
  // tick so "x min ago" stays fresh while open
  const [, setTick] = useState(0);
  useEffect(() => { if (!open) return; const t = setInterval(() => setTick((n) => n + 1), 30000); return () => clearInterval(t); }, [open]);

  return (
    <div className="notif" ref={ref}>
      <button className={`iconbtn bell ${activeCrit ? 'crit' : activeWarn ? 'warn' : ''} ${open ? 'on' : ''}`} title="Notifications" aria-label={`Notifications${unread ? `, ${unread} new` : ''}`} onClick={() => setOpen(!open)}>
        <I.bell />
        {unread > 0 && <span className="bell-count">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && <Panel items={items} onClose={() => setOpen(false)} />}
    </div>
  );
}

function Panel({ items, onClose }: { items: Notif[]; onClose: () => void }) {
  const clear = useNotifs((s) => s.clear);
  const remove = useNotifs((s) => s.remove);
  const active = items.filter((x) => x.active).sort((a, b) => rank(b) - rank(a) || b.lastT - a.lastT);
  const past = items.filter((x) => !x.active);
  return (
    <div className="notif-panel" role="dialog" aria-label="Notifications">
      <div className="notif-head">
        <b>Notifications</b>
        <div className="spacer" />
        {past.length > 0 && <button className="btn small ghost" onClick={clear}><I.trash />Clear history</button>}
        <button className="iconbtn" onClick={onClose} aria-label="Close"><I.x /></button>
      </div>
      <div className="notif-body">
        {!items.length && <div className="notif-empty"><I.check />All good — no warnings.<div className="dim small">Overheating, charging, fuel, trims, tilt and check-engine alerts show up here.</div></div>}
        {active.length > 0 && <div className="notif-sec">Active now · {active.length}</div>}
        {active.map((n) => <Item key={n.id} n={n} />)}
        {past.length > 0 && <div className="notif-sec">Earlier</div>}
        {past.map((n) => <Item key={n.id} n={n} onRemove={() => remove(n.id)} />)}
      </div>
    </div>
  );
}

const rank = (n: Notif) => (n.level === 'crit' ? 2 : n.level === 'warn' ? 1 : 0);

function Item({ n, onRemove }: { n: Notif; onRemove?: () => void }) {
  return (
    <div className={`notif-item ${n.level} ${n.active ? 'active' : 'past'}`}>
      <span className="notif-ico">{n.level === 'info' ? <I.info /> : <I.warn />}</span>
      <div className="notif-txt">
        <b>{n.title}</b>
        {n.detail && <div className="muted small">{n.detail}</div>}
        <div className="dim small">
          {n.active ? <span className={`badge ${n.level === 'crit' ? 'red' : n.level === 'warn' ? 'amber' : 'blue'}`}>active</span> : n.resolvedT ? <span className="badge green">resolved</span> : null}
          {' '}{ago(n.t)}{n.count > 1 ? ` · ×${n.count}` : ''}{n.resolvedT ? ` · cleared ${ago(n.resolvedT)}` : ''}{n.vehicle ? ` · ${n.vehicle}` : ''}
        </div>
      </div>
      {onRemove && <button className="iconbtn small-x" onClick={onRemove} aria-label="Remove"><I.x /></button>}
    </div>
  );
}
