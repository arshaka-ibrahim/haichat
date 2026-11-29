import { z } from 'zod';

export const contactSchema = z.object({
  id: z.number().int(),
  /** Nama dari profil WhatsApp pelanggan (bisa berubah sendiri). */
  profileName: z.string().nullable(),
  /** Nama yang diisi staf; diutamakan saat ditampilkan. */
  customName: z.string().nullable(),
  displayName: z.string().nullable(),
  handle: z.string(),
  notes: z.string(),
  tags: z.array(z.string()),
  conversationId: z.number().int().nullable(),
  lastMessageAt: z.string().nullable(),
  createdAt: z.string(),
});
export type Contact = z.infer<typeof contactSchema>;

const tagSchema = z
  .string()
  .trim()
  .min(1)
  .max(30, 'Label maksimal 30 karakter')
  .transform((t) => t.toLowerCase());

export const contactUpdateSchema = z.object({
  customName: z
    .string()
    .trim()
    .max(60, 'Nama maksimal 60 karakter')
    .transform((v) => v || null)
    .nullable(),
  notes: z.string().trim().max(2000, 'Catatan maksimal 2.000 karakter'),
  tags: z
    .array(tagSchema)
    .max(10, 'Maksimal 10 label')
    .transform((t) => [...new Set(t)]),
});
export type ContactUpdate = z.input<typeof contactUpdateSchema>;

export const quickReplySchema = z.object({
  id: z.number().int(),
  shortcut: z.string(),
  text: z.string(),
  updatedAt: z.string(),
});
export type QuickReply = z.infer<typeof quickReplySchema>;

export const quickReplyInputSchema = z.object({
  shortcut: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]{1,30}$/, 'Pintasan hanya huruf kecil, angka, dan tanda minus (maks. 30)'),
  text: z.string().trim().min(1, 'Isi balasan wajib diisi').max(2000),
});
export type QuickReplyInput = z.infer<typeof quickReplyInputSchema>;

/** Ganti `{nama}` dengan nama pelanggan. Tanpa nama, penanda dihapus dan spasi berlebih dirapikan. */
export function fillQuickReply(text: string, vars: { name?: string | null }): string {
  const name = vars.name?.trim() ?? '';
  return text
    .replace(/\{nama\}/gi, name)
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ +([,.!?])/g, '$1')
    .trim();
}

/** Daftar balasan cepat untuk ketikan "/kata": pintasan yang diawali kata itu dulu, lalu yang isinya memuat kata itu. */
export function matchQuickReplies(list: QuickReply[], query: string, limit = 6): QuickReply[] {
  const q = query.trim().toLowerCase();
  if (!q) return list.slice(0, limit);
  const starts = list.filter((r) => r.shortcut.startsWith(q));
  const rest = list.filter(
    (r) => !r.shortcut.startsWith(q) && (r.shortcut.includes(q) || r.text.toLowerCase().includes(q)),
  );
  return [...starts, ...rest].slice(0, limit);
}

/** Teks komposer berupa "/kata" (tanpa spasi) membuka pemilih balasan cepat. Mengembalikan kata pencariannya. */
export function quickReplyQuery(text: string): string | null {
  const m = /^\/([a-z0-9-]*)$/i.exec(text);
  return m ? (m[1] ?? '') : null;
}
