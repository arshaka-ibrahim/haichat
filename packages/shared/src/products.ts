import { z } from 'zod';
import { categoryFieldSchema, categoryFieldsSchema, productAttributesSchema } from './category-fields';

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

export const categoryUpdateSchema = z.object({ name: name('Nama kategori', 60), fields: categoryFieldsSchema });
export type CategoryUpdate = z.infer<typeof categoryUpdateSchema>;

export const categorySchema = z.object({
  id: z.number().int(),
  name: z.string(),
  productCount: z.number().int(),
  fields: z.array(categoryFieldSchema),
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
  /** null = harga tanya admin: AI tidak menyebut harga dan meneruskan ke staf. */
  price: z.number().int('Harga harus bilangan bulat').min(0, 'Harga tidak boleh negatif').nullable(),
  /** null = stok tidak dilacak (selalu dianggap tersedia). */
  stock: z.number().int().min(0, 'Stok tidak boleh negatif').nullable(),
  active: z.boolean(),
});
export type VariantInput = z.infer<typeof variantInputSchema>;

export const MAX_PRODUCT_IMAGES = 5;
/** Nama berkas foto hasil unggah (acak, dibuat server). */
export const productImageNameSchema = z.string().regex(/^[a-f0-9]{32}\.(jpg|png|webp)$/, 'Nama foto tidak valid');

export const productInputSchema = z
  .object({
    name: name('Nama produk', 120),
    description: z.string().trim().max(2000),
    categoryId: z.number().int().nullable(),
    status: productStatusSchema,
    /** Nilai kolom tambahan dari kategori; diperiksa server terhadap kolom kategori. */
    attributes: productAttributesSchema.optional(),
    /** Tidak diisi (mis. dari impor) = foto lama tetap dipakai. */
    images: z.array(productImageNameSchema).max(MAX_PRODUCT_IMAGES, `Maksimal ${MAX_PRODUCT_IMAGES} foto`).optional(),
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
  attributes: productAttributesSchema,
  images: z.array(z.string()),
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
  /** Rentang harga varian yang berharga; null bila semua varian harga tanya admin. */
  minPrice: z.number().int().nullable(),
  maxPrice: z.number().int().nullable(),
  /** Ada varian dengan harga tanya admin. */
  hasAskPrice: z.boolean(),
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
 * Menyusun ulang daftar varian setelah opsi berubah, supaya harga yang sudah diisi tidak hilang:
 * - kombinasi yang sudah ada dipertahankan apa adanya (id, SKU, harga, stok);
 * - kombinasi baru meniru harga varian lama yang paling mirip. Nilai yang baru ditambahkan (mis. ukuran XL)
 *   tidak dianggap bertentangan, jadi "Krem / XL" meniru "Krem / S", bukan varian pertama;
 * - varian yang benar-benar baru tidak mewarisi stok: 0 bila stok dilacak, supaya AI tidak menawarkan barang
 *   yang stoknya belum diisi. SKU tidak pernah disalin.
 */
export function reconcileVariants<V extends VariantInput>(
  options: ProductOption[],
  existing: V[],
): (V | VariantInput)[] {
  const oldValues = new Map<string, Set<string>>();
  for (const v of existing) {
    for (const [k, val] of Object.entries(v.optionValues)) {
      oldValues.set(k, (oldValues.get(k) ?? new Set()).add(val));
    }
  }
  const taken = new Set<V>();

  return variantCombos(options).map((combo) => {
    // Nilai baru pada opsi yang sudah ada (mis. XL): varian ini belum pernah ada.
    const isNew = Object.entries(combo).some(([k, val]) => oldValues.has(k) && !oldValues.get(k)?.has(val));
    let best: V | undefined;
    let bestScore = -1;
    for (const v of existing) {
      let score = 0;
      let conflict = false;
      for (const [k, val] of Object.entries(combo)) {
        if (!(k in v.optionValues)) continue;
        if (v.optionValues[k] === val) score++;
        else if (oldValues.get(k)?.has(val)) conflict = true;
      }
      if (!conflict && score > bestScore) {
        best = v;
        bestScore = score;
      }
    }
    const source = best ?? existing[0];

    if (source && !isNew && !taken.has(source)) {
      taken.add(source);
      return { ...source, optionValues: combo };
    }
    return {
      optionValues: combo,
      sku: null,
      price: source?.price ?? 0,
      stock: source && source.stock !== null ? 0 : null,
      active: true,
    };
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
