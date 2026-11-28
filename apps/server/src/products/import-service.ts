import { type ImportPreview, type ImportResult, type ImportRow, variantKey } from '@haichat/shared';
import type { Db } from '../db/client.js';
import { type PlannedProduct, planImport } from '../domain/product-import.js';
import { HttpError } from '../http.js';
import {
  createCategory,
  findCategoryByName,
  findProductIdsByName,
  findSkuClash,
  getProduct,
  saveProduct,
} from './repo.js';

interface Analysis {
  plans: PlannedProduct[];
  existing: Map<string, number>;
  preview: ImportPreview;
}

function analyze(d: Db, rows: ImportRow[]): Analysis {
  const { products, errors } = planImport(rows);
  const existing = findProductIdsByName(
    d,
    products.map((p) => p.name),
  );
  for (const p of products) {
    const clash = findSkuClash(d, p.variants, existing.get(p.name.toLowerCase()));
    if (clash) errors.push({ line: p.line, message: clash });
  }
  errors.sort((a, b) => a.line - b.line);

  const newCategories = [
    ...new Map(
      products
        .map((p) => p.category)
        .filter((c): c is string => !!c && !findCategoryByName(d, c))
        .map((c) => [c.toLowerCase(), c]),
    ).values(),
  ];

  return {
    plans: products,
    existing,
    preview: {
      products: products.map((p) => ({
        name: p.name,
        category: p.category,
        variantCount: p.variants.length,
        action: existing.has(p.name.toLowerCase()) ? 'update' : 'create',
      })),
      newCategories,
      errors,
    },
  };
}

export function previewImport(d: Db, rows: ImportRow[]): ImportPreview {
  return analyze(d, rows).preview;
}

/** Produk yang sudah ada (nama sama) diganti opsi & variannya; deskripsi kosong di file tidak menghapus yang lama. */
export function applyImport(d: Db, rows: ImportRow[]): ImportResult {
  return d.sqlite.transaction(() => {
    const { plans, existing, preview } = analyze(d, rows);
    if (preview.errors.length) {
      throw new HttpError(400, `Masih ada ${preview.errors.length} baris bermasalah. Perbaiki file lalu coba lagi.`);
    }
    const result = { created: 0, updated: 0 };
    for (const p of plans) {
      let categoryId: number | null = null;
      if (p.category) categoryId = (findCategoryByName(d, p.category) ?? createCategory(d, p.category)).id;

      const id = existing.get(p.name.toLowerCase());
      const current = id === undefined ? null : getProduct(d, id);
      const idsByKey = new Map(current?.variants.map((v) => [variantKey(p.options, v.optionValues), v.id]) ?? []);
      saveProduct(
        d,
        {
          name: p.name,
          description: p.description || current?.description || '',
          categoryId,
          status: current?.status ?? 'active',
          options: p.options,
          variants: p.variants.map((v) => ({ ...v, id: idsByKey.get(variantKey(p.options, v.optionValues)) })),
        },
        id,
      );
      if (id === undefined) result.created++;
      else result.updated++;
    }
    return result;
  })();
}
