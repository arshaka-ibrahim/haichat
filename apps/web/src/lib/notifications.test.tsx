import type { ConversationSummary } from '@haichat/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const toast = vi.fn();
vi.mock('sonner', () => ({
  toast: Object.assign((...a: unknown[]) => toast(...a), { success: vi.fn(), error: vi.fn() }),
}));

const { handleAlert, resetAlertState, setPrefs } = await import('./notifications');

const conv = (extra: Partial<ConversationSummary> = {}): ConversationSummary => ({
  id: 5,
  contactId: 1,
  contactName: 'Rina Contoh',
  contactTags: [],
  contactHandle: '+6281200000077',
  mode: 'MENUNGGU_STAF',
  assignedUserId: null,
  assignedUserName: null,
  handoffReason: 'Pelanggan minta refund',
  unreadCount: 1,
  pendingCount: 1,
  lastMessageAt: null,
  lastMessagePreview: 'isi chat rahasia',
  lastMessageSender: 'customer',
  ...extra,
});

const shown: { title: string; body?: string }[] = [];
class FakeNotification {
  static permission = 'granted';
  onclick: (() => void) | null = null;
  constructor(title: string, opts?: NotificationOptions) {
    shown.push({ title, body: opts?.body });
  }
  close() {}
}

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
}

beforeEach(() => {
  localStorage.clear();
  resetAlertState();
  shown.length = 0;
  toast.mockClear();
  vi.stubGlobal('Notification', FakeNotification);
  document.title = 'HaiChat';
  setHidden(false);
});
afterEach(() => vi.unstubAllGlobals());

describe('notifikasi alert', () => {
  it('tab terlihat: tampil sebagai toast dengan tombol Buka', () => {
    handleAlert('handoff', conv(), 1);
    expect(toast).toHaveBeenCalledWith(
      'Rina Contoh menunggu staf',
      expect.objectContaining({ description: 'Pelanggan minta refund' }),
    );
  });

  it('tab tersembunyi: notifikasi sistem tanpa isi chat, dan penghitung di judul tab', () => {
    setPrefs({ desktop: true });
    setHidden(true);
    handleAlert('handoff', conv(), 1);
    handleAlert('waiting', conv({ id: 6 }), 1);
    expect(shown).toEqual([
      { title: 'Rina Contoh menunggu staf', body: 'Pelanggan minta refund' },
      { title: 'Rina Contoh masih menunggu', body: 'Belum ada staf yang mengambil chat ini' },
    ]);
    expect(JSON.stringify(shown)).not.toContain('rahasia');
    expect(document.title).toBe('(2) HaiChat');

    setHidden(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(document.title).toBe('HaiChat');
  });

  it('notifikasi sistem tidak muncul bila belum diaktifkan di perangkat ini', () => {
    setHidden(true);
    handleAlert('handoff', conv(), 1);
    expect(shown).toEqual([]);
  });

  it('pesan pelanggan di chat staf lain tidak dikabarkan ke saya', () => {
    handleAlert('customer', conv({ mode: 'DITANGANI', assignedUserId: 9 }), 1);
    expect(toast).not.toHaveBeenCalled();
    handleAlert('customer', conv({ mode: 'DITANGANI', assignedUserId: 1 }), 1);
    expect(toast).toHaveBeenCalledTimes(1);
  });

  it('bubble beruntun dari chat yang sama hanya memicu satu notifikasi per 20 detik', () => {
    const c = conv({ mode: 'DITANGANI', assignedUserId: 1 });
    handleAlert('customer', c, 1, 1_000);
    handleAlert('customer', c, 1, 5_000);
    expect(toast).toHaveBeenCalledTimes(1);
    handleAlert('customer', c, 1, 22_000);
    expect(toast).toHaveBeenCalledTimes(2);
  });

  it('pesanan baru dari AI tampil dengan judul yang jelas', () => {
    handleAlert('order', conv({ mode: 'AI' }), 1);
    expect(toast).toHaveBeenCalledWith(
      'Pesanan baru dari Rina Contoh',
      expect.objectContaining({ description: 'Dicatat AI, menunggu konfirmasi ongkir' }),
    );
  });
});
