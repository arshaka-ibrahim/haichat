import { z } from 'zod';

export const analyticsRangeSchema = z.union([z.literal(1), z.literal(7), z.literal(30)]);
export type AnalyticsRange = z.infer<typeof analyticsRangeSchema>;

export const tokenPricingSchema = z.object({
  /** Rupiah per 1 juta token masukan (prompt). */
  inputPerMillion: z.number().int().min(0).max(100_000_000),
  /** Rupiah per 1 juta token keluaran (jawaban). */
  outputPerMillion: z.number().int().min(0).max(100_000_000),
});
export type TokenPricing = z.infer<typeof tokenPricingSchema>;

export const analyticsSchema = z.object({
  days: analyticsRangeSchema,
  /** Tanggal pertama & terakhir (YYYY-MM-DD, zona waktu toko). */
  from: z.string(),
  to: z.string(),
  conversations: z.number().int(),
  customerMessages: z.number().int(),
  /** Chat yang dijawab sampai tuntas oleh AI: tidak diserahkan, tidak diambil alih, tidak dibalas dari HP. */
  resolvedByAi: z.number().int(),
  handoffs: z.number().int(),
  handoffReasons: z.array(z.object({ reason: z.string(), count: z.number().int() })),
  /** Median detik dari pesan pelanggan sampai dibalas. Null bila belum ada data. */
  responseAiSec: z.number().nullable(),
  responseStaffSec: z.number().nullable(),
  tokens: z.object({ prompt: z.number().int(), completion: z.number().int() }),
  tokensByModel: z.array(z.object({ model: z.string(), prompt: z.number().int(), completion: z.number().int() })),
  /** Rupiah; null bila harga token belum diisi. */
  costEstimate: z.number().int().nullable(),
  pricing: tokenPricingSchema.nullable(),
  daily: z.array(z.object({ date: z.string(), conversations: z.number().int(), handoffs: z.number().int() })),
});
export type Analytics = z.infer<typeof analyticsSchema>;

/** "1 mnt 5 dtk", "45 dtk", "2 jam 3 mnt". */
export interface DurationUnits {
  sec: string;
  min: string;
  hour: string;
}

const idUnits: DurationUnits = { sec: 'dtk', min: 'mnt', hour: 'jam' };

export function formatDuration(sec: number | null, units: DurationUnits = idUnits): string {
  if (sec === null) return '–';
  const s = Math.round(sec);
  if (s < 60) return `${s} ${units.sec}`;
  if (s < 3600) {
    const m = Math.floor(s / 60);
    const r = s % 60;
    return r ? `${m} ${units.min} ${r} ${units.sec}` : `${m} ${units.min}`;
  }
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return m ? `${h} ${units.hour} ${m} ${units.min}` : `${h} ${units.hour}`;
}
