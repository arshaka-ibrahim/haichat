import { z } from 'zod';
import type { ConversationSummary } from './inbox';

export const notificationSettingsSchema = z.object({
  /** Chat menunggu staf lebih lama dari ini → staf diingatkan lagi. 0 = mati. */
  waitingReminderMinutes: z.number().int().min(0).max(240, 'Maksimal 240 menit'),
  /** Dikirim sekali ke pelanggan saat pengingat berbunyi. Kosong = tidak mengirim apa pun. */
  waitingMessage: z.string().trim().max(500, 'Maksimal 500 karakter'),
});
export type NotificationSettings = z.infer<typeof notificationSettingsSchema>;

export const defaultNotificationSettings: NotificationSettings = { waitingReminderMinutes: 10, waitingMessage: '' };

/**
 * - `handoff`: AI menyerahkan chat ke staf.
 * - `waiting`: chat sudah menunggu staf melewati batas waktu.
 * - `customer`: pelanggan menulis di chat yang dipegang manusia.
 * - `order`: AI mencatat pesanan baru yang perlu dikonfirmasi staf.
 */
export const alertKindSchema = z.enum(['handoff', 'waiting', 'customer', 'order']);
export type AlertKind = z.infer<typeof alertKindSchema>;

/** Teks notifikasi. Isi chat sengaja tidak ikut, karena notifikasi bisa tampil di layar kunci. */
export function alertText(kind: AlertKind, c: ConversationSummary): { title: string; body: string } {
  const who = c.contactName ?? c.contactHandle;
  if (kind === 'handoff') return { title: `${who} menunggu staf`, body: c.handoffReason ?? 'Diteruskan oleh AI' };
  if (kind === 'waiting') return { title: `${who} masih menunggu`, body: 'Belum ada staf yang mengambil chat ini' };
  if (kind === 'order') return { title: `Pesanan baru dari ${who}`, body: 'Dicatat AI, menunggu konfirmasi ongkir' };
  return { title: `Pesan baru dari ${who}`, body: 'Pelanggan menulis di chat yang ditangani staf' };
}

/** Notifikasi `customer` hanya untuk staf yang memegang chat; bila belum dipegang siapa pun, untuk semua staf. */
export function alertIsFor(kind: AlertKind, c: ConversationSummary, userId: number): boolean {
  if (kind !== 'customer') return true;
  return c.assignedUserId === null || c.assignedUserId === userId;
}
