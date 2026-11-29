import { z } from 'zod';

export const MAX_CATEGORY_FIELDS = 10;

export const categoryFieldTypeSchema = z.enum(['text', 'number', 'choice']);
export type CategoryFieldType = z.infer<typeof categoryFieldTypeSchema>;
export const categoryFieldTypeLabels: Record<CategoryFieldType, string> = {
  text: 'Teks',
  number: 'Angka',
  choice: 'Pilihan',
};

/** Kolom tambahan per kategori, mis. "Bahan" untuk Kaos atau "Berat" untuk Kopi. */
export const categoryFieldSchema = z
  .object({
    /** Kunci tetap untuk menyimpan nilai, dibuat dari label saat kolom dibuat. */
    key: z.string().regex(/^[a-z0-9_]{1,30}$/, 'Kunci kolom tidak valid'),
    label: z.string().trim().min(1, 'Nama kolom wajib diisi').max(40, 'Nama kolom maksimal 40 karakter'),
    type: categoryFieldTypeSchema,
    choices: z.array(z.string().trim().min(1).max(40)).max(30, 'Maksimal 30 pilihan'),
    unit: z.string().trim().max(10, 'Satuan maksimal 10 karakter'),
  })
  .superRefine((f, ctx) => {
    if (f.type === 'choice' && f.choices.length === 0) {
      ctx.addIssue({ code: 'custom', message: `Kolom "${f.label}" butuh minimal satu pilihan`, path: ['choices'] });
    }
  });
export type CategoryField = z.infer<typeof categoryFieldSchema>;

export const categoryFieldsSchema = z
  .array(categoryFieldSchema)
  .max(MAX_CATEGORY_FIELDS, `Maksimal ${MAX_CATEGORY_FIELDS} kolom per kategori`)
  .superRefine((fields, ctx) => {
    const seen = new Set<string>();
    for (const f of fields) {
      const label = f.label.toLowerCase();
      if (seen.has(f.key) || seen.has(label)) {
        ctx.addIssue({ code: 'custom', message: `Kolom "${f.label}" ganda` });
        return;
      }
      seen.add(f.key);
      seen.add(label);
    }
  });

/** Nilai kolom tambahan sebuah produk: { bahan: 'Katun', berat: '250' }. */
export const productAttributesSchema = z.record(z.string(), z.string().max(200, 'Isi kolom maksimal 200 karakter'));
export type ProductAttributes = z.infer<typeof productAttributesSchema>;

/** "Berat Bersih (gram)" → "berat_bersih_gram". Dipakai sekali saat kolom dibuat. */
export function fieldKeyFromLabel(label: string, taken: string[] = []): string {
  const base =
    label
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 26) || 'kolom';
  let key = base;
  for (let i = 2; taken.includes(key); i++) key = `${base}_${i}`;
  return key;
}

/**
 * Bersihkan nilai sesuai kolom kategori: isian kosong dan kolom yang tidak dikenal dibuang, angka dan pilihan diperiksa.
 * Mengembalikan pesan galat pertama bila ada isian yang tidak sesuai.
 */
export function cleanAttributes(
  fields: CategoryField[],
  attrs: ProductAttributes,
): { attributes: ProductAttributes; error: string | null } {
  const out: ProductAttributes = {};
  for (const f of fields) {
    const raw = attrs[f.key]?.trim() ?? '';
    if (!raw) continue;
    if (f.type === 'number') {
      const n = Number(raw.replace(',', '.'));
      if (!Number.isFinite(n)) return { attributes: out, error: `"${f.label}" harus berupa angka` };
      out[f.key] = String(n);
    } else if (f.type === 'choice') {
      const match = f.choices.find((c) => c.toLowerCase() === raw.toLowerCase());
      if (!match) return { attributes: out, error: `"${f.label}" harus salah satu dari: ${f.choices.join(', ')}` };
      out[f.key] = match;
    } else {
      out[f.key] = raw;
    }
  }
  return { attributes: out, error: null };
}

/** Untuk ditampilkan atau dikirim ke AI: [{ label: 'Berat', value: '250 gram' }]. */
export function describeAttributes(fields: CategoryField[], attrs: ProductAttributes) {
  return fields
    .filter((f) => attrs[f.key])
    .map((f) => ({ label: f.label, value: f.unit ? `${attrs[f.key]} ${f.unit}` : (attrs[f.key] as string) }));
}
