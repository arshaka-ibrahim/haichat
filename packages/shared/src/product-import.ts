import { z } from 'zod';

/** Kolom template CSV, satu baris = satu varian. Baris dengan nama produk sama digabung jadi satu produk. */
export const importColumns = [
  'kategori',
  'produk',
  'deskripsi',
  'opsi_1',
  'nilai_1',
  'opsi_2',
  'nilai_2',
  'opsi_3',
  'nilai_3',
  'sku',
  'harga',
  'stok',
] as const;
export type ImportColumn = (typeof importColumns)[number];

export const MAX_IMPORT_ROWS = 5000;

export const importRowSchema = z.record(z.string(), z.string().optional());
export type ImportRow = Partial<Record<ImportColumn, string>>;

export const importRequestSchema = z.object({
  rows: z.array(importRowSchema).min(1, 'File tidak berisi baris data').max(MAX_IMPORT_ROWS),
});

export const importRowErrorSchema = z.object({
  /** Nomor baris di file (baris 1 = judul kolom, data mulai baris 2). */
  line: z.number().int(),
  message: z.string(),
});
export type ImportRowError = z.infer<typeof importRowErrorSchema>;

export const importPreviewSchema = z.object({
  products: z.array(
    z.object({
      name: z.string(),
      category: z.string().nullable(),
      variantCount: z.number().int(),
      action: z.enum(['create', 'update']),
    }),
  ),
  newCategories: z.array(z.string()),
  errors: z.array(importRowErrorSchema),
});
export type ImportPreview = z.infer<typeof importPreviewSchema>;

export const importResultSchema = z.object({ created: z.number().int(), updated: z.number().int() });
export type ImportResult = z.infer<typeof importResultSchema>;
