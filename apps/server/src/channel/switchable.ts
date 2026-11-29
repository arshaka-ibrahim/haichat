import type { ChannelController, ChannelStatus } from './types.js';

/**
 * Meneruskan semua panggilan ke kanal yang sedang dipilih (Baileys atau Cloud API). Pemroses percakapan memegang
 * objek ini, jadi penyedia bisa diganti tanpa menyalakan ulang server.
 */
export class SwitchableChannel implements ChannelController {
  constructor(private active: ChannelController) {}

  get current(): ChannelController {
    return this.active;
  }

  /** Kanal lama dihentikan (sesinya tetap tersimpan) sebelum kanal baru dipakai. */
  async use(next: ChannelController): Promise<void> {
    if (next === this.active) return;
    await this.active.stop().catch(() => {});
    this.active = next;
  }

  start() {
    return this.active.start();
  }
  stop() {
    return this.active.stop();
  }
  logout() {
    return this.active.logout();
  }
  hasSession() {
    return this.active.hasSession();
  }
  lastInboundAt() {
    return this.active.lastInboundAt();
  }
  status(): ChannelStatus {
    return this.active.status();
  }
  sendText(...args: Parameters<ChannelController['sendText']>) {
    return this.active.sendText(...args);
  }
  sendImage(...args: Parameters<ChannelController['sendImage']>) {
    return this.active.sendImage(...args);
  }
  markRead(...args: Parameters<ChannelController['markRead']>) {
    return this.active.markRead(...args);
  }
  setTyping(...args: Parameters<ChannelController['setTyping']>) {
    return this.active.setTyping(...args);
  }
}
