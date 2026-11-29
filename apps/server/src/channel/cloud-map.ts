import { createHmac, timingSafeEqual } from 'node:crypto';

// Bagian murni adapter WhatsApp Cloud API: membaca payload webhook dan memeriksa tanda tangannya.

/** Pesan masuk dari webhook, sebelum diberi fungsi unduh gambar. */
export interface CloudInbound {
  messageId: string;
  /** Format chat dibuat sama dengan Baileys, supaya pelanggan yang sama tetap satu percakapan bila penyedia diganti. */
  chatId: string;
  pushName?: string;
  type: 'text' | 'image' | 'other';
  text: string;
  mediaId?: string;
  mimeType?: string;
  ts: Date;
}

interface WebhookMessage {
  id?: string;
  from?: string;
  timestamp?: string;
  type?: string;
  text?: { body?: string };
  image?: { id?: string; mime_type?: string; caption?: string };
  button?: { text?: string };
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
}

interface WebhookBody {
  object?: string;
  entry?: {
    changes?: {
      field?: string;
      value?: {
        contacts?: { wa_id?: string; profile?: { name?: string } }[];
        messages?: WebhookMessage[];
      };
    }[];
  }[];
}

export const toChatId = (waId: string) => `${waId}@s.whatsapp.net`;
export const toWaId = (chatId: string) => chatId.split('@')[0] ?? chatId;

export function parseCloudWebhook(body: unknown): CloudInbound[] {
  const b = body as WebhookBody;
  if (b?.object !== 'whatsapp_business_account') return [];
  const out: CloudInbound[] = [];
  for (const entry of b.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== 'messages') continue;
      const names = new Map((change.value?.contacts ?? []).map((c) => [c.wa_id, c.profile?.name]));
      for (const m of change.value?.messages ?? []) {
        if (!m.id || !m.from) continue;
        const base = {
          messageId: m.id,
          chatId: toChatId(m.from),
          pushName: names.get(m.from) || undefined,
          ts: m.timestamp ? new Date(Number(m.timestamp) * 1000) : new Date(),
        };
        if (m.type === 'text') out.push({ ...base, type: 'text', text: m.text?.body ?? '' });
        else if (m.type === 'image' && m.image?.id) {
          out.push({
            ...base,
            type: 'image',
            text: m.image.caption ?? '',
            mediaId: m.image.id,
            mimeType: m.image.mime_type ?? 'image/jpeg',
          });
        } else if (m.type === 'button' || m.type === 'interactive') {
          const text = m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? '';
          out.push({ ...base, type: 'text', text });
        } else out.push({ ...base, type: 'other', text: '' });
      }
    }
  }
  return out;
}

/** Header X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(isi mentah, App Secret). */
export function validSignature(raw: Buffer, header: string | undefined, appSecret: string): boolean {
  if (!header?.startsWith('sha256=')) return false;
  const expected = Buffer.from(createHmac('sha256', appSecret).update(raw).digest('hex'));
  const given = Buffer.from(header.slice('sha256='.length));
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** Pesan galat Graph API yang bisa dipahami pemilik toko. */
export function describeGraphError(status: number, body: unknown): string {
  const err = (body as { error?: { code?: number; message?: string } })?.error;
  if (err?.code === 131047) {
    return 'Lewat 24 jam sejak pesan terakhir pelanggan: WhatsApp resmi hanya mengizinkan pesan template';
  }
  if (status === 401 || err?.code === 190) return 'Access token ditolak Meta. Buat token baru lalu simpan ulang';
  return err?.message ? `Meta menolak: ${err.message.slice(0, 200)}` : `Meta menolak (HTTP ${status})`;
}
