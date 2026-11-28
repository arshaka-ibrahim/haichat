import { z } from 'zod';

export const whatsappStatusSchema = z.object({
  state: z.enum(['disconnected', 'connecting', 'qr', 'connected']),
  /** Gambar QR (data URL) saat menunggu ditautkan. */
  qrDataUrl: z.string().nullable(),
  phone: z.string().nullable(),
  /** Waktu pesan pelanggan terakhir masuk sejak server menyala. */
  lastInboundAt: z.string().nullable(),
  hasSession: z.boolean(),
});
export type WhatsappStatus = z.infer<typeof whatsappStatusSchema>;
