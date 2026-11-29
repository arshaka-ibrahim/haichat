import type { ChannelController, ChannelStatus } from './types.js';

/**
 * Kanal simulasi (SIMULATOR=1): berperilaku seperti WhatsApp yang tersambung tanpa nomor sungguhan.
 * Pesan "pelanggan" dikirim dari panel simulasi di inbox, balasan hanya tercatat di HaiChat.
 * Untuk mencoba, demo, dan rekaman layar dengan data fiktif.
 */
export class SimulatorChannel implements ChannelController {
  status(): ChannelStatus {
    return { state: 'connected', phone: 'simulasi' };
  }
  hasSession() {
    return true;
  }
  lastInboundAt() {
    return null;
  }
  async start() {}
  async stop() {}
  async logout() {}
  async sendText() {}
  async sendImage() {}
  async markRead() {}
  async setTyping() {}
}
