/**
 * Notification center: every serious condition becomes
 *  1. a pop-up toast on screen,
 *  2. an entry in the header bell drop-down (kept on this device), marked
 *     "active" while the condition lasts and "resolved" when it clears,
 *  3. optionally an Android system notification when the app is in the background.
 * Silent by design: no beeps and no voice unless explicitly enabled in Settings.
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useLive, useSettings } from '../store';

export type Level = 'info' | 'warn' | 'crit';

export interface Notif {
  id: string;
  key: string;
  level: Level;
  title: string;
  detail?: string;
  t: number;
  lastT: number;
  count: number;
  active: boolean;
  read: boolean;
  vehicle?: string;
  resolvedT?: number;
}

interface NotifStore {
  items: Notif[];
  push: (n: Omit<Notif, 'id' | 't' | 'lastT' | 'count' | 'read' | 'active'> & { active?: boolean }) => Notif;
  resolve: (key: string) => void;
  markAllRead: () => void;
  clear: () => void;
  remove: (id: string) => void;
}

export const useNotifs = create<NotifStore>()(
  persist(
    (set, get) => ({
      items: [],
      push: (n) => {
        const now = Date.now();
        const open = get().items.find((x) => x.key === n.key && x.active);
        if (open) {
          const upd: Notif = { ...open, level: n.level === 'crit' ? 'crit' : open.level, title: n.title, detail: n.detail, lastT: now, count: open.count + 1, read: false };
          set((s) => ({ items: [upd, ...s.items.filter((x) => x.id !== open.id)] }));
          return upd;
        }
        const item: Notif = { ...n, id: now.toString(36) + Math.random().toString(36).slice(2, 6), t: now, lastT: now, count: 1, read: false, active: n.active ?? true };
        set((s) => ({ items: [item, ...s.items].slice(0, 150) }));
        return item;
      },
      resolve: (key) => {
        if (!get().items.some((x) => x.key === key && x.active)) return;
        set((s) => ({ items: s.items.map((x) => (x.key === key && x.active ? { ...x, active: false, resolvedT: Date.now() } : x)) }));
      },
      markAllRead: () => set((s) => ({ items: s.items.map((x) => (x.read ? x : { ...x, read: true })) })),
      clear: () => set((s) => ({ items: s.items.filter((x) => x.active) })),
      remove: (id) => set((s) => ({ items: s.items.filter((x) => x.id !== id) })),
    }),
    { name: 'saqr-notifications', version: 1 },
  ),
);

const lastToast = new Map<string, number>();

/**
 * Raise a notification. Repeats of an already-active condition update the same entry;
 * the pop-up is shown again only after `cooldownMs`.
 */
export function notify(o: { key: string; level: Level; title: string; detail?: string; cooldownMs?: number; log?: boolean; stays?: boolean }) {
  const now = Date.now();
  const s = useSettings.getState();
  const vehicle = s.activeVehicle ? s.vehicles[s.activeVehicle]?.nickname : undefined;
  if (o.log !== false) useNotifs.getState().push({ key: o.key, level: o.level, title: o.title, detail: o.detail, vehicle, active: o.stays !== false });
  const cd = o.cooldownMs ?? 60_000;
  if ((lastToast.get(o.key) ?? 0) + cd > now) return false;
  lastToast.set(o.key, now);
  useLive.getState().toast(o.level, o.title, o.detail);
  if (o.level !== 'info') void systemNotify(o.key, o.title, o.detail);
  return true;
}

/** Mark a condition as cleared (e.g. coolant back to normal). */
export function resolve(key: string, toastText?: string) {
  const was = useNotifs.getState().items.some((x) => x.key === key && x.active);
  useNotifs.getState().resolve(key);
  lastToast.delete(key);
  if (was && toastText) useLive.getState().toast('info', toastText);
}

/** Android / OS notification shade — only while the app is in the background, always silent. */
async function systemNotify(key: string, title: string, body?: string) {
  if (!useSettings.getState().systemNotifications) return;
  if (document.visibilityState === 'visible') return;
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.ready;
    const opts = { body, tag: key, silent: true, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png' } as NotificationOptions;
    if (reg) await reg.showNotification(`SAQR OBD — ${title}`, opts);
    else new Notification(`SAQR OBD — ${title}`, opts);
  } catch { /* ignore */ }
}

export async function enableSystemNotifications(): Promise<boolean> {
  if (!('Notification' in window)) return false;
  const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  return p === 'granted';
}

// the check-engine entry clears itself once the codes are cleared / the lamp goes off
useLive.subscribe((st, prev) => {
  if (prev.mil && !st.mil) resolve('mil');
});
