import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import {
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  makeWASocket,
  useMultiFileAuthState,
  type WASocket,
} from 'baileys';
import { mapWaMessage, reconnectDelayMs } from './baileys-map.js';
import type { ChannelController, ChannelStatus, InboundMessage } from './types.js';

// Baileys menulis log sangat rinci, termasuk isi pesan. Dibungkam supaya data pelanggan tidak masuk log (aturan emas 7).
const silentLogger = {
  level: 'silent',
  child() {
    return silentLogger;
  },
  trace() {},
  debug() {},
  info() {},
  warn() {},
  error() {},
};

export interface BaileysOptions {
  /** Folder sesi (kunci tautan perangkat). */
  authDir: string;
  onMessage: (m: InboundMessage) => void | Promise<void>;
  onStatus?: (s: ChannelStatus) => void;
}

/** Koneksi WhatsApp lewat Baileys (ADR 0002). Satu nomor per instalasi. */
export class BaileysChannel implements ChannelController {
  private sock: WASocket | null = null;
  private current: ChannelStatus = { state: 'disconnected' };
  private attempts = 0;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private wanted = false;
  private lastInbound: Date | null = null;

  constructor(private readonly opts: BaileysOptions) {}

  /** Sudah pernah ditautkan (ada sesi tersimpan), jadi boleh langsung tersambung saat server mulai. */
  hasSession(): boolean {
    const file = join(this.opts.authDir, 'creds.json');
    if (!existsSync(file)) return false;
    try {
      // File sesi juga dibuat saat QR tampil tetapi belum di-scan; yang dihitung hanya yang benar-benar tertaut.
      return JSON.parse(readFileSync(file, 'utf8')).registered === true;
    } catch {
      return false;
    }
  }

  status(): ChannelStatus {
    return this.current;
  }

  lastInboundAt(): Date | null {
    return this.lastInbound;
  }

  async start(): Promise<void> {
    this.wanted = true;
    if (this.sock) return;
    await this.connect();
  }

  async stop(): Promise<void> {
    this.wanted = false;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.sock?.end(undefined);
    this.sock = null;
    this.setStatus({ state: 'disconnected' });
  }

  /** Putuskan tautan di WhatsApp dan hapus sesi; menautkan lagi butuh scan QR baru. */
  async logout(): Promise<void> {
    this.wanted = false;
    try {
      await this.sock?.logout();
    } catch {
      // Sudah terputus: tetap hapus sesi lokal.
    }
    await this.stop();
    rmSync(this.opts.authDir, { recursive: true, force: true });
  }

  async sendText(chatId: string, text: string, opts: { messageId: string }): Promise<void> {
    const sock = this.requireSocket();
    await sock.sendMessage(chatId, { text }, { messageId: opts.messageId });
  }

  async sendImage(
    chatId: string,
    image: { bytes: Uint8Array; mimeType: string; caption: string },
    opts: { messageId: string },
  ): Promise<void> {
    const sock = this.requireSocket();
    await sock.sendMessage(
      chatId,
      { image: Buffer.from(image.bytes), mimetype: image.mimeType, caption: image.caption || undefined },
      { messageId: opts.messageId },
    );
  }

  async markRead(chatId: string, messageIds: string[]): Promise<void> {
    if (!messageIds.length) return;
    await this.requireSocket().readMessages(messageIds.map((id) => ({ remoteJid: chatId, id, fromMe: false })));
  }

  async setTyping(chatId: string, on: boolean): Promise<void> {
    await this.requireSocket().sendPresenceUpdate(on ? 'composing' : 'paused', chatId);
  }

  private requireSocket(): WASocket {
    if (!this.sock || this.current.state !== 'connected') throw new Error('WhatsApp belum tersambung');
    return this.sock;
  }

  private setStatus(s: ChannelStatus) {
    this.current = s;
    this.opts.onStatus?.(s);
  }

  private async connect() {
    this.setStatus({ state: 'connecting' });
    const { state, saveCreds } = await useMultiFileAuthState(this.opts.authDir);
    // Versi protokol terbaru dari server WhatsApp; bila gagal diambil, Baileys memakai versi bawaannya.
    const version = await fetchLatestBaileysVersion()
      .then((v) => v.version)
      .catch(() => undefined);

    const sock = makeWASocket({
      auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, silentLogger) },
      ...(version ? { version } : {}),
      logger: silentLogger,
      browser: ['HaiChat', 'Chrome', '1.0'],
      markOnlineOnConnect: false,
      syncFullHistory: false,
    });
    this.sock = sock;

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (u) => {
      if (u.qr) this.setStatus({ state: 'qr', qr: u.qr });
      if (u.connection === 'open') {
        this.attempts = 0;
        const phone = sock.user?.id?.split(':')[0]?.split('@')[0];
        this.setStatus({ state: 'connected', phone });
      }
      if (u.connection === 'close') {
        this.sock = null;
        const code = (u.lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode;
        if (code === DisconnectReason.loggedOut) {
          // Ditautkan ulang dari HP atau perangkat dihapus: sesi lama tidak berlaku lagi.
          rmSync(this.opts.authDir, { recursive: true, force: true });
          this.wanted = false;
          this.setStatus({ state: 'disconnected' });
          return;
        }
        // Belum pernah ditautkan dan QR kedaluwarsa: berhenti, jangan terus meminta QR baru ke WhatsApp.
        // Pengecualian: restartRequired muncul sesaat setelah QR di-scan dan harus disambung lagi.
        const unpaired = !state.creds.registered && code !== DisconnectReason.restartRequired;
        if (!this.wanted || unpaired) {
          this.wanted = false;
          this.setStatus({ state: 'disconnected' });
          return;
        }
        this.setStatus({ state: 'connecting' });
        const delay = reconnectDelayMs(this.attempts++);
        this.reconnectTimer = setTimeout(() => {
          this.reconnectTimer = null;
          if (this.wanted) void this.connect();
        }, delay);
      }
    });

    sock.ev.on('messages.upsert', ({ messages, type }) => {
      // 'append' = riwayat lama yang disinkronkan, bukan pesan baru.
      if (type !== 'notify') return;
      for (const raw of messages) {
        const m = mapWaMessage(raw);
        if (!m) continue;
        if (m.type === 'image') {
          m.media = {
            mimeType: raw.message?.imageMessage?.mimetype ?? 'image/jpeg',
            download: async () =>
              new Uint8Array(
                await downloadMediaMessage(
                  raw,
                  'buffer',
                  {},
                  { logger: silentLogger, reuploadRequest: sock.updateMediaMessage },
                ),
              ),
          };
        }
        if (!m.fromMe) this.lastInbound = new Date();
        void Promise.resolve(this.opts.onMessage(m)).catch(() => {});
      }
    });
  }
}
