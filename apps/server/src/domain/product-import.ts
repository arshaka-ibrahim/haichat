import {
  checkOptionsAndVariants,
  type ImportRow,
  type ImportRowError,
  type OptionValues,
  type ProductOption,
  parseRupiah,
  type VariantInput,
  variantCombos,
  variantKey,
  variantLabel,
} from '@haichat/shared';

export interface PlannedProduct {
  name: string;
  category: string | null;
  description: string;
  options: ProductOption[];
  variants: VariantInput[];
  /** Baris pertama produk ini di file, untuk menunjuk error tingkat produk. */
  line: number;
}

interface ParsedRow {
  line: number;
  product: string;
  category: string;
  description: string;
  optionValues: OptionValues;
  optionNames: string[];
  sku: string | null;
  price: number | null;
  stock: number | null;
}

// Awalan ' dari ekspor (pencegah rumus Excel) dibuang lagi saat impor.
const cell = (row: ImportRow, key: keyof ImportRow) => (row[key] ?? '').trim().replace(/^'(?=[=+\-@])/, '');

/**
 * Mengubah baris CSV (satu baris = satu varian) menjadi rencana produk. Murni: tidak membaca database.
 * Kombinasi opsi yang tidak ada di file dibuat sebagai varian nonaktif, karena model produk butuh semua kombinasi.
 */
export function planImport(rows: ImportRow[]): { products: PlannedProduct[]; errors: ImportRowError[] } {
  const errors: ImportRowError[] = [];
  const parsed: ParsedRow[] = [];

  rows.forEach((row, i) => {
    const line = i + 2;
    if (Object.values(row).every((v) => !v?.trim())) return;
    const result = parseRow(row, line);
    if (typeof result === 'string') errors.push({ line, message: result });
    else parsed.push(result);
  });

  const groups = new Map<string, ParsedRow[]>();
  for (const r of parsed) {
    const key = r.product.toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }

  const products: PlannedProduct[] = [];
  const skuLines = new Map<string, number>();

  for (const group of groups.values()) {
    const first = group[0] as ParsedRow;
    const groupErrors: ImportRowError[] = [];
    const names = first.optionNames;

    const categories = new Set(group.map((r) => r.category).filter(Boolean));
    if (categories.size > 1) {
      groupErrors.push({ line: first.line, message: `Produk "${first.product}" punya lebih dari satu kategori` });
    }

    const valuesByOption = new Map<string, string[]>(names.map((n) => [n, []]));
    const seen = new Map<string, number>();
    const variants: VariantInput[] = [];
    for (const r of group) {
      if (r.optionNames.join('\u0000').toLowerCase() !== names.join('\u0000').toLowerCase()) {
        groupErrors.push({ line: r.line, message: `Nama opsi harus sama dengan baris ${first.line}` });
        continue;
      }
      // Ejaan nama opsi mengikuti baris pertama.
      const values: OptionValues = {};
      r.optionNames.forEach((n, idx) => {
        const canonical = names[idx] as string;
        const value = r.optionValues[n] as string;
        const list = valuesByOption.get(canonical) as string[];
        const existing = list.find((v) => v.toLowerCase() === value.toLowerCase());
        if (!existing) list.push(value);
        values[canonical] = existing ?? value;
      });
      const key = JSON.stringify(names.map((n) => values[n]));
      const dup = seen.get(key);
      if (dup !== undefined) {
        groupErrors.push({ line: r.line, message: `Varian "${variantLabel(values)}" sudah ada di baris ${dup}` });
        continue;
      }
      seen.set(key, r.line);
      if (r.sku) {
        const skuKey = r.sku.toLowerCase();
        const other = skuLines.get(skuKey);
        if (other !== undefined) {
          groupErrors.push({ line: r.line, message: `SKU ${r.sku} sudah dipakai di baris ${other}` });
          continue;
        }
        skuLines.set(skuKey, r.line);
      }
      variants.push({ optionValues: values, sku: r.sku, price: r.price, stock: r.stock, active: true });
    }

    if (groupErrors.length) {
      errors.push(...groupErrors);
      continue;
    }

    const options: ProductOption[] = names.map((n) => ({ name: n, values: valuesByOption.get(n) as string[] }));
    const byKey = new Map(variants.map((v) => [variantKey(options, v.optionValues), v]));
    const template = variants[0] as VariantInput;
    const complete = variantCombos(options).map(
      (combo) =>
        byKey.get(variantKey(options, combo)) ?? {
          optionValues: combo,
          sku: null,
          price: template.price,
          stock: null,
          active: false,
        },
    );
    const problem = checkOptionsAndVariants(options, complete);
    if (problem) {
      errors.push({ line: first.line, message: `Produk "${first.product}": ${problem}` });
      continue;
    }

    products.push({
      name: first.product,
      category: [...categories][0] ?? null,
      description: group.find((r) => r.description)?.description ?? '',
      options,
      variants: complete,
      line: first.line,
    });
  }

  errors.sort((a, b) => a.line - b.line);
  return { products, errors };
}

function parseRow(row: ImportRow, line: number): ParsedRow | string {
  const product = cell(row, 'produk');
  if (!product) return 'Kolom produk wajib diisi';
  if (product.length > 120) return 'Nama produk maksimal 120 karakter';

  const optionNames: string[] = [];
  const optionValues: OptionValues = {};
  for (const i of [1, 2, 3] as const) {
    const name = cell(row, `opsi_${i}`);
    const value = cell(row, `nilai_${i}`);
    if (!name && !value) continue;
    if (!name) return `Kolom opsi_${i} kosong padahal nilai_${i} diisi`;
    if (!value) return `Kolom nilai_${i} wajib diisi untuk opsi "${name}"`;
    if (optionNames.some((n) => n.toLowerCase() === name.toLowerCase())) return `Opsi "${name}" ditulis dua kali`;
    optionNames.push(name);
    optionValues[name] = value;
  }

  // Harga kosong atau "tanya ..." = harga tanya admin (dijual, harganya dikonfirmasi staf).
  const priceText = cell(row, 'harga');
  const askPrice = !priceText || /^tanya(\s|$)/i.test(priceText);
  const price = askPrice ? null : parseRupiah(priceText);
  if (!askPrice && price === null) {
    return `Harga "${priceText}" tidak valid (contoh: 12500 atau Rp12.500; kosongkan bila harga tanya admin)`;
  }

  const stockText = cell(row, 'stok');
  let stock: number | null = null;
  if (stockText) {
    if (!/^\d+$/.test(stockText)) return `Stok "${stockText}" harus bilangan bulat, atau kosong bila tidak dilacak`;
    stock = Number(stockText);
  }

  const sku = cell(row, 'sku') || null;
  if (sku && sku.length > 60) return 'SKU maksimal 60 karakter';

  return {
    line,
    product,
    category: cell(row, 'kategori'),
    description: cell(row, 'deskripsi'),
    optionNames,
    optionValues,
    sku,
    price,
    stock,
  };
}
