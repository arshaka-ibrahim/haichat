import type { ChannelController, ChannelStatus } from './types.js';

/** Dipakai bila tidak ada folder data (mis. database di memori untuk tes): WhatsApp tidak bisa dinyalakan. */
export class UnavailableChannel implements ChannelController {
  status(): ChannelStatus {
    return { state: 'disconnected' };
  }
  hasSession() {
    return false;
  }
  lastInboundAt() {
    return null;
  }
  async start() {
    throw new Error('WhatsApp tidak tersedia di mode ini');
  }
  async stop() {}
  async logout() {}
  async sendText(): Promise<void> {
    throw new Error('WhatsApp tidak tersedia');
  }
  async sendImage(): Promise<void> {
    throw new Error('WhatsApp tidak tersedia');
  }
  async markRead() {}
  async setTyping() {}
}
