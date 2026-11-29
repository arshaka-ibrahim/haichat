import { z } from 'zod';

const text = (max: number) => z.string().trim().max(max, `Maksimal ${max} karakter`);

/** Info toko yang boleh dipakai AI untuk menjawab (selain produk). Kosong = AI meneruskan ke admin. */
export const storeDetailsSchema = z.object({
  address: text(500),
  mapsUrl: z
    .string()
    .trim()
    .max(500)
    .refine((u) => u === '' || /^https?:\/\//i.test(u), 'Link peta harus diawali http:// atau https://'),
  contact: text(200),
  payment: text(1000),
  shipping: text(1500),
  notes: text(1500),
});
export type StoreDetails = z.infer<typeof storeDetailsSchema>;

export const emptyStoreDetails: StoreDetails = {
  address: '',
  mapsUrl: '',
  contact: '',
  payment: '',
  shipping: '',
  notes: '',
};

export const weekdays = ['senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu', 'minggu'] as const;
export type Weekday = (typeof weekdays)[number];
export const weekdayLabels: Record<Weekday, string> = {
  senin: 'Senin',
  selasa: 'Selasa',
  rabu: 'Rabu',
  kamis: 'Kamis',
  jumat: 'Jumat',
  sabtu: 'Sabtu',
  minggu: 'Minggu',
};

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Format jam HH:MM');

export const dayHoursSchema = z
  .object({ open: z.boolean(), from: time, to: time })
  .refine((d) => !d.open || d.from < d.to, 'Jam tutup harus setelah jam buka');

export const workingHoursSchema = z.object({
  /** false = dianggap selalu buka. */
  enabled: z.boolean(),
  days: z.record(z.enum(weekdays), dayHoursSchema),
  /** Di luar jam kerja: AI tetap menjawab, atau hanya kirim pesan "di luar jam kerja" lalu chat menunggu staf. */
  outsideHours: z.enum(['ai', 'message']),
});
export type WorkingHours = z.infer<typeof workingHoursSchema>;

export const defaultWorkingHours: WorkingHours = {
  enabled: false,
  days: Object.fromEntries(
    weekdays.map((d) => [d, { open: d !== 'minggu', from: '08:00', to: d === 'sabtu' ? '14:00' : '17:00' }]),
  ) as WorkingHours['days'],
  outsideHours: 'ai',
};

/** Hari & jam setempat di zona waktu toko. */
export function localTime(now: Date, timeZone: string): { day: Weekday; hhmm: string } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const dayIndex = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(get('weekday'));
  return { day: weekdays[dayIndex] ?? 'senin', hhmm: `${get('hour')}:${get('minute')}` };
}

/** Apakah toko sedang buka. Jam kerja nonaktif = selalu buka. */
export function isOpen(hours: WorkingHours, now: Date, timeZone: string): boolean {
  if (!hours.enabled) return true;
  const { day, hhmm } = localTime(now, timeZone);
  const d = hours.days[day];
  return !!d?.open && hhmm >= d.from && hhmm < d.to;
}

export function hoursSummary(hours: WorkingHours): string {
  if (!hours.enabled) return 'Jam kerja tidak diatur';
  return weekdays
    .map((d) => {
      const h = hours.days[d];
      return `${weekdayLabels[d]}: ${h?.open ? `${h.from}-${h.to}` : 'tutup'}`;
    })
    .join(', ');
}

export const faqInputSchema = z.object({
  question: text(300).min(1, 'Pertanyaan wajib diisi'),
  answer: text(2000).min(1, 'Jawaban wajib diisi'),
  active: z.boolean(),
});
export type FaqInput = z.infer<typeof faqInputSchema>;

export const faqSchema = faqInputSchema.extend({ id: z.number().int(), updatedAt: z.string() });
export type Faq = z.infer<typeof faqSchema>;

export const storeInfoSchema = z.object({
  details: storeDetailsSchema,
  hours: workingHoursSchema,
  openNow: z.boolean(),
});
export type StoreInfo = z.infer<typeof storeInfoSchema>;
