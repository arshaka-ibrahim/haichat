import {
  type AlertKind,
  alertIsFor,
  type ConversationSummary,
  type NotificationSettings,
  notificationSettingsSchema,
} from '@haichat/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { navigate } from 'wouter/use-browser-location';
import { t } from '@/i18n';
import { api, errorMessage } from './api';

// ---------- Pilihan per perangkat (disimpan di browser) ----------

export interface DevicePrefs {
  /** Notifikasi sistem (pojok layar) saat tab tidak sedang dilihat. */
  desktop: boolean;
  sound: boolean;
}

const PREFS_KEY = 'haichat.notifikasi';
const defaultPrefs: DevicePrefs = { desktop: false, sound: true };
const listeners = new Set<() => void>();
let prefsCache: DevicePrefs | null = null;

export function getPrefs(): DevicePrefs {
  if (prefsCache) return prefsCache;
  try {
    prefsCache = { ...defaultPrefs, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') };
  } catch {
    prefsCache = defaultPrefs;
  }
  return prefsCache as DevicePrefs;
}

export function setPrefs(patch: Partial<DevicePrefs>) {
  prefsCache = { ...getPrefs(), ...patch };
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefsCache));
  for (const l of listeners) l();
}

export function useDevicePrefs(): DevicePrefs {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getPrefs,
    () => defaultPrefs,
  );
}

export const notificationsSupported = () => typeof window !== 'undefined' && 'Notification' in window;

// ---------- Bunyi ----------

let audio: AudioContext | null = null;

/** Dua nada pendek dibuat langsung di browser, jadi tidak perlu berkas suara. */
export function playChime() {
  try {
    audio ??= new AudioContext();
    const ctx = audio;
    void ctx.resume();
    [880, 1175].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = ctx.currentTime + i * 0.15;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.2, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  } catch {
    // Browser menolak memutar suara sebelum ada interaksi pengguna; abaikan.
  }
}

// ---------- Notifikasi sistem ----------

async function showSystemNotification(title: string, body: string, conversationId: number) {
  const opts: NotificationOptions = { body, tag: `chat-${conversationId}`, icon: '/icon.svg' };
  try {
    const n = new Notification(title, opts);
    n.onclick = () => {
      window.focus();
      navigate(`/inbox/${conversationId}`);
      n.close();
    };
  } catch {
    // Chrome Android hanya mengizinkan notifikasi lewat service worker.
    const reg = await navigator.serviceWorker?.getRegistration();
    await reg?.showNotification(title, opts);
  }
}

// ---------- Penghitung di judul tab ----------

let unseen = 0;
let baseTitle = '';

function updateTitle() {
  if (!baseTitle) baseTitle = document.title.replace(/^\(\d+\) /, '');
  document.title = unseen > 0 ? `(${unseen}) ${baseTitle}` : baseTitle;
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      unseen = 0;
      updateTitle();
    }
  });
}

// ---------- Penanganan alert dari server ----------

/** Teks notifikasi dalam bahasa tampilan. Isi chat sengaja tidak ikut (bisa tampil di layar kunci). */
function alertCopy(kind: AlertKind, c: ConversationSummary): { title: string; body: string } {
  const nama = c.contactName ?? c.contactHandle;
  switch (kind) {
    case 'handoff':
      return { title: t('{nama} menunggu staf', { nama }), body: c.handoffReason ?? t('Diteruskan oleh AI') };
    case 'waiting':
      return { title: t('{nama} masih menunggu', { nama }), body: t('Belum ada staf yang mengambil chat ini') };
    case 'order':
      return { title: t('Pesanan baru dari {nama}', { nama }), body: t('Dicatat AI, menunggu konfirmasi ongkir') };
    default:
      return { title: t('Pesan baru dari {nama}', { nama }), body: t('Pelanggan menulis di chat yang ditangani staf') };
  }
}

const lastShown = new Map<string, number>();
const THROTTLE_MS = 20_000;

/**
 * Dipanggil untuk setiap event `alert`. Pelanggan yang mengirim beberapa bubble beruntun hanya memicu satu
 * notifikasi per 20 detik per chat.
 */
export function handleAlert(kind: AlertKind, c: ConversationSummary, userId: number, now = Date.now()) {
  if (!alertIsFor(kind, c, userId)) return;
  const key = `${kind}:${c.id}`;
  if (now - (lastShown.get(key) ?? Number.NEGATIVE_INFINITY) < THROTTLE_MS) return;
  lastShown.set(key, now);

  const prefs = getPrefs();
  const { title, body } = alertCopy(kind, c);
  const viewingThisChat = !document.hidden && location.pathname === `/inbox/${c.id}`;
  if (viewingThisChat) return;

  if (prefs.sound) playChime();
  if (document.hidden) {
    unseen++;
    updateTitle();
    if (prefs.desktop && notificationsSupported() && Notification.permission === 'granted') {
      void showSystemNotification(title, body, c.id);
    }
    return;
  }
  toast(title, {
    description: body,
    duration: 10_000,
    action: { label: t('Buka'), onClick: () => navigate(`/inbox/${c.id}`) },
  });
}

/** Untuk tes. */
export function resetAlertState() {
  lastShown.clear();
  unseen = 0;
  prefsCache = null;
}

// ---------- Pengaturan server ----------

const settingsKey = ['notifications', 'settings'] as const;

export function useNotificationSettings() {
  return useQuery({
    queryKey: settingsKey,
    queryFn: () => api('/api/notifications/settings', notificationSettingsSchema),
  });
}

export function useSaveNotificationSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: NotificationSettings) =>
      api('/api/notifications/settings', notificationSettingsSchema, { method: 'PUT', body }),
    onSuccess: (s) => {
      qc.setQueryData(settingsKey, s);
      toast.success(t('Pengaturan pengingat disimpan'));
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}
