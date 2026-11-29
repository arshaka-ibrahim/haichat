// Kontrak kanal pesan (ADR 0002). Engine & pemroses hanya mengenal tipe ini, bukan Baileys.

export interface InboundMessage {
  messageId: string;
  chatId: string;
  /** Nama tampilan pengirim, bila ada. */
  pushName?: string;
  type: 'text' | 'image' | 'other';
  /** Untuk gambar: teks keterangan (caption). */
  text: string;
  /** Gambar yang bisa diunduh pemroses. Diunduh saat pesan diproses, bukan saat diterima kanal. */
  media?: { mimeType: string; download: () => Promise<Uint8Array> };
  /** true = dikirim dari nomor bisnis sendiri (oleh sistem, atau orang lewat HP). */
  fromMe: boolean;
  ts: Date;
}

export type ChannelState = 'disconnected' | 'connecting' | 'qr' | 'connected';

export interface ChannelStatus {
  state: ChannelState;
  /** Data QR untuk ditautkan (state = qr). */
  qr?: string;
  /** Nomor yang tertaut, bila sudah tersambung. */
  phone?: string;
}

/** Adapter yang juga bisa dinyalakan, diputus, dan dipantau (untuk halaman koneksi WhatsApp). */
export interface ChannelController extends ChannelAdapter {
  start(): Promise<void>;
  stop(): Promise<void>;
  logout(): Promise<void>;
  hasSession(): boolean;
  /** Waktu pesan pelanggan terakhir masuk: "tersambung" belum tentu pesan benar-benar masuk. */
  lastInboundAt(): Date | null;
}

export interface ChannelAdapter {
  /** `messageId` dibuat pemanggil dan wajib dipakai adapter, supaya gema pesan bisa dikenali. */
  sendText(chatId: string, text: string, opts: { messageId: string }): Promise<void>;
  /** Gambar dari staf, dengan keterangan opsional. */
  sendImage(
    chatId: string,
    image: { bytes: Uint8Array; mimeType: string; caption: string },
    opts: { messageId: string },
  ): Promise<void>;
  markRead(chatId: string, messageIds: string[]): Promise<void>;
  setTyping(chatId: string, on: boolean): Promise<void>;
  status(): ChannelStatus;
}
