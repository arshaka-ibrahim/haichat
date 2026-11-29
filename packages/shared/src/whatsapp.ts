import { z } from 'zod';

export const whatsappStatusSchema = z.object({
  state: z.enum(['disconnected', 'connecting', 'qr', 'connected']),
  /** Gambar QR (data URL) saat menunggu ditautkan. */
  qrDataUrl: z.string().nullable(),
  phone: z.string().nullable(),
  /** Waktu pesan pelanggan terakhir masuk sejak server menyala. */
  lastInboundAt: z.string().nullable(),
  hasSession: z.boolean(),
  provider: z.enum(['baileys', 'cloud']),
});
export type WhatsappStatus = z.infer<typeof whatsappStatusSchema>;

/** Baileys = tautkan lewat QR (tidak resmi). cloud = WhatsApp Cloud API resmi dari Meta. */
export const whatsappProviderSchema = z.enum(['baileys', 'cloud']);
export type WhatsappProvider = z.infer<typeof whatsappProviderSchema>;

export const DEFAULT_GRAPH_API_VERSION = 'v26.0';

/** Isian pengaturan Cloud API. Token & App Secret kosong = pakai yang tersimpan. */
export const cloudConfigInputSchema = z.object({
  phoneNumberId: z
    .string()
    .trim()
    .regex(/^\d{5,30}$/, 'Phone number ID berupa angka, lihat di WhatsApp Manager / App Dashboard'),
  apiVersion: z
    .string()
    .trim()
    .regex(/^v\d{2}\.\d$/, 'Format versi seperti v26.0'),
  accessToken: z.string().trim().max(1000).optional(),
  appSecret: z.string().trim().max(200).optional(),
});
export type CloudConfigInput = z.infer<typeof cloudConfigInputSchema>;

/** Yang ditampilkan ke pemilik: rahasia tidak pernah dikirim balik. */
export const cloudConfigViewSchema = z.object({
  phoneNumberId: z.string(),
  apiVersion: z.string(),
  hasAccessToken: z.boolean(),
  hasAppSecret: z.boolean(),
  /** Diisi di kolom "Verify token" saat mendaftarkan webhook di Meta. */
  verifyToken: z.string(),
});
export type CloudConfigView = z.infer<typeof cloudConfigViewSchema>;

export const whatsappSettingsSchema = z.object({
  provider: whatsappProviderSchema,
  cloud: cloudConfigViewSchema.nullable(),
});
export type WhatsappSettings = z.infer<typeof whatsappSettingsSchema>;
