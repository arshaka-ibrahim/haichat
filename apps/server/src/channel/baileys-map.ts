import type { InboundMessage } from './types.js';

/** Bentuk minimal pesan Baileys yang dibaca; sengaja tidak mengimpor tipe Baileys supaya mudah diuji. */
export interface WaMessageLike {
  key?: { remoteJid?: string | null; fromMe?: boolean | null; id?: string | null } | null;
  pushName?: string | null;
  messageTimestamp?: number | bigint | { toNumber(): number } | null;
  message?: {
    conversation?: string | null;
    extendedTextMessage?: { text?: string | null } | null;
    imageMessage?: { caption?: string | null } | null;
    protocolMessage?: unknown;
    reactionMessage?: unknown;
  } | null;
}

/** Hanya chat pribadi yang dibalas: grup, status, siaran, dan newsletter diabaikan. */
export function isPrivateChat(jid: string): boolean {
  return /@(s\.whatsapp\.net|lid)$/.test(jid);
}

function timestamp(ts: WaMessageLike['messageTimestamp']): Date {
  if (ts == null) return new Date();
  const seconds = typeof ts === 'object' ? ts.toNumber() : Number(ts);
  return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : new Date();
}

/** Ubah pesan Baileys menjadi pesan kanal. null = bukan pesan chat yang perlu diproses. */
export function mapWaMessage(m: WaMessageLike): InboundMessage | null {
  const jid = m.key?.remoteJid;
  const id = m.key?.id;
  if (!jid || !id || !isPrivateChat(jid) || !m.message) return null;
  // Pesan sistem (hapus, edit, kunci enkripsi) dan reaksi bukan pertanyaan pelanggan.
  if (m.message.protocolMessage || m.message.reactionMessage) return null;

  const text = m.message.conversation ?? m.message.extendedTextMessage?.text ?? null;
  let type: InboundMessage['type'] = 'text';
  let body = text ?? '';
  if (text == null) {
    if (m.message.imageMessage) {
      type = 'image';
      body = m.message.imageMessage.caption ?? '';
    } else {
      type = 'other';
      body = '';
    }
  }

  return {
    messageId: id,
    chatId: jid,
    pushName: m.pushName ?? undefined,
    type,
    text: body,
    fromMe: !!m.key?.fromMe,
    ts: timestamp(m.messageTimestamp),
  };
}

/** Jeda sambung ulang bertahap: 1, 2, 5, 10, 30, lalu 60 detik. */
export function reconnectDelayMs(attempt: number): number {
  const steps = [1_000, 2_000, 5_000, 10_000, 30_000, 60_000];
  return steps[Math.min(attempt, steps.length - 1)] as number;
}

/**
 * Sesi sudah tertaut ke HP. `registered` hanya true untuk penautan lewat kode; penautan lewat QR
 * meninggalkan `registered: false` tetapi mengisi `me` setelah QR di-scan.
 */
export function isPaired(creds: { registered?: boolean; me?: { id?: string } | null }): boolean {
  return creds.registered === true || !!creds.me?.id;
}
