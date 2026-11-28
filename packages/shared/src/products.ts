import { z } from 'zod';

export const MAX_OPTIONS = 3;
export const MAX_OPTION_VALUES = 30;
export const MAX_VARIANTS = 200;

export const productStatusSchema = z.enum(['active', 'draft', 'archived']);
export type ProductStatus = z.infer<typeof productStatusSchema>;
export const productStatusLabels: Record<ProductStatus, string> = {
  active: 'Aktif',
  draft: 'Draf',
  archived: 'Diarsipkan',
};

const name = (label: string, max = 100) =>
  z.string().trim().min(1, `${label} wajib diisi`).max(max, `${label} maksimal ${max} karakter`);

export const categoryInputSchema = z.object({ name: name('Nama kategori', 60) });
export type CategoryInput = z.infer<typeof categoryInputSchema>;

export const categorySchema = z.object({
  id: z.number().int(),
  name: z.string(),
  productCount: z.number().int(),
});
export type Category = z.infer<typeof categorySchema>;

export const productOptionSchema = z.object({
  name: name('Nama opsi', 40),
  values: z
    .array(name('Nilai opsi', 40))
    .min(1, 'Setiap opsi butuh minimal satu nilai')
    .max(MAX_OPTION_VALUES, `Maksimal ${MAX_OPTION_VALUES} nilai per opsi`),
});
export type ProductOption = z.infer<typeof productOptionSchema>;

/** Nilai opsi sebuah varian, mis. { Ukuran: 'M', Warna: 'Merah' }. Produk tanpa opsi = {}. */
export const optionValuesSchema = z.record(z.string(), z.string());
export type OptionValues = z.infer<typeof optionValuesSchema>;

export const variantInputSchema = z.object({
  /** Ada bila varian sudah tersimpan; varian baru tanpa id. */
  id: z.number().int().optional(),
  optionValues: optionValuesSchema,
  sku: z
    .string()
    .trim()
    .max(60)
    .transform((s) => (s === '' ? null : s))
    .nullable(),
  price: z.number().int('Harga harus bilangan bulat').min(0, 'Harga tidak boleh negatif'),
  /** null = stok tidak dilacak (selalu dianggap tersedia). */
  stock: z.number().int().min(0, 'Stok tidak boleh negatif').nullable(),
  active: z.boolean(),
});
export type VariantInput = z.infer<typeof variantInputSchema>;

export const productInputSchema = z
  .object({
    name: name('Nama produk', 120),
    description: z.string().trim().max(2000),
    categoryId: z.number().int().nullable(),
    status: productStatusSchema,
    options: z.array(productOptionSchema).max(MAX_OPTIONS, `Maksimal ${MAX_OPTIONS} opsi`),
    variants: z.array(variantInputSchema).min(1).max(MAX_VARIANTS, `Maksimal ${MAX_VARIANTS} varian`),
  })
  .superRefine((p, ctx) => {
    const problem = checkOptionsAndVariants(p.options, p.variants);
    if (problem) ctx.addIssue({ code: 'custom', message: problem, path: ['variants'] });
  });
export type ProductInput = z.infer<typeof productInputSchema>;

export const variantSchema = variantInputSchema.extend({
  id: z.number().int(),
  sku: z.string().nullable(),
});
export type Variant = z.infer<typeof variantSchema>;

export const productSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  description: z.string(),
  categoryId: z.number().int().nullable(),
  status: productStatusSchema,
  options: z.array(productOptionSchema),
  variants: z.array(variantSchema),
  updatedAt: z.string(),
});
export type Product = z.infer<typeof productSchema>;

export const productSummarySchema = z.object({
  id: z.number().int(),
  name: z.string(),
  categoryId: z.number().int().nullable(),
  categoryName: z.string().nullable(),
  status: productStatusSchema,
  variantCount: z.number().int(),
  minPrice: z.number().int(),
  maxPrice: z.number().int(),
  /** null bila tidak ada varian yang dilacak stoknya. */
  totalStock: z.number().int().nullable(),
  updatedAt: z.string(),
});
export type ProductSummary = z.infer<typeof productSummarySchema>;

export const variantPatchSchema = z
  .object({
    price: variantInputSchema.shape.price,
    stock: variantInputSchema.shape.stock,
    active: z.boolean(),
  })
  .partial();
export type VariantPatch = z.infer<typeof variantPatchSchema>;

/** Kunci stabil sebuah kombinasi nilai opsi, urut sesuai urutan opsi. */
export function variantKey(options: ProductOption[], values: OptionValues): string {
  return JSON.stringify(options.map((o) => values[o.name] ?? null));
}

/** Semua kombinasi nilai opsi (perkalian kartesius). Tanpa opsi = satu kombinasi kosong. */
export function variantCombos(options: ProductOption[]): OptionValues[] {
  return options.reduce<OptionValues[]>(
    (combos, option) => combos.flatMap((c) => option.values.map((v) => ({ ...c, [option.name]: v }))),
    [{}],
  );
}

export function variantLabel(values: OptionValues): string {
  const parts = Object.values(values);
  return parts.length ? parts.join(' / ') : 'Standar';
}

/**
 * Menyusun ulang daftar varian setelah opsi berubah. Tiap kombinasi baru mewarisi harga, stok, dan status dari
 * varian lama yang nilainya paling cocok (tidak ada nilai yang bertentangan), jadi menambah ukuran XL atau opsi
 * Warna tidak menghapus harga yang sudah diisi. SKU hanya diwarisi sekali supaya tidak dobel.
 */
export function reconcileVariants<V extends VariantInput>(
  options: ProductOption[],
  existing: V[],
): (V | VariantInput)[] {
  const skuTaken = new Set<V>();
  return variantCombos(options).map((combo) => {
    let best: V | undefined;
    let bestScore = -1;
    for (const v of existing) {
      let score = 0;
      let conflict = false;
      for (const [k, val] of Object.entries(combo)) {
        if (!(k in v.optionValues)) continue;
        if (v.optionValues[k] === val) score++;
        else conflict = true;
      }
      if (!conflict && score > bestScore) {
        best = v;
        bestScore = score;
      }
    }
    if (!best) {
      const template = existing[0];
      return {
        optionValues: combo,
        sku: null,
        price: template?.price ?? 0,
        stock: template?.stock ?? null,
        active: true,
      };
    }
    if (skuTaken.has(best)) {
      // Salinan kedua dari varian yang sama adalah varian baru: tanpa id dan SKU.
      const { id: _id, ...rest } = best as V & { id?: number };
      return { ...rest, optionValues: combo, sku: null };
    }
    skuTaken.add(best);
    return { ...best, optionValues: combo };
  });
}

/** Pesan masalah pertama, atau null bila opsi & varian konsisten. */
export function checkOptionsAndVariants(options: ProductOption[], variants: VariantInput[]): string | null {
  const optionNames = options.map((o) => o.name.toLowerCase());
  if (new Set(optionNames).size !== optionNames.length) return 'Nama opsi tidak boleh sama';
  for (const o of options) {
    const vals = o.values.map((v) => v.toLowerCase());
    if (new Set(vals).size !== vals.length) return `Nilai opsi "${o.name}" tidak boleh sama`;
  }
  const combos = variantCombos(options);
  if (combos.length > MAX_VARIANTS) return `Kombinasi opsi menghasilkan lebih dari ${MAX_VARIANTS} varian`;

  const expected = new Set(combos.map((c) => variantKey(options, c)));
  const seen = new Set<string>();
  for (const v of variants) {
    const keys = Object.keys(v.optionValues);
    if (keys.length !== options.length || keys.some((k) => !options.some((o) => o.name === k))) {
      return 'Nilai opsi varian tidak sesuai dengan daftar opsi';
    }
    const key = variantKey(options, v.optionValues);
    if (!expected.has(key)) return `Varian "${variantLabel(v.optionValues)}" tidak ada di daftar opsi`;
    if (seen.has(key)) return `Varian "${variantLabel(v.optionValues)}" muncul dua kali`;
    seen.add(key);
  }
  if (seen.size !== expected.size) return 'Ada kombinasi opsi yang belum punya varian';

  const skus = variants.map((v) => v.sku?.toLowerCase()).filter(Boolean);
  if (new Set(skus).size !== skus.length) return 'SKU tidak boleh sama dalam satu produk';
  return null;
}
