import {
  type Category,
  categoryInputSchema,
  categoryUpdateSchema,
  type ImportPreview,
  type ImportResult,
  importColumns,
  importRequestSchema,
  type Product,
  type ProductSummary,
  productInputSchema,
  productStatusSchema,
  type Variant,
  variantPatchSchema,
} from '@haichat/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/client.js';
import { HttpError, parseBody, requireEditor, requireUser } from '../http.js';
import { demoProductRows } from '../products/demo-data.js';
import { applyImport, previewImport } from '../products/import-service.js';
import {
  countProducts,
  createCategory,
  deleteCategory,
  deleteProduct,
  getProduct,
  listCategories,
  listProducts,
  patchVariant,
  renameCategory,
  saveProduct,
  updateCategory,
} from '../products/repo.js';

const idParam = z.object({ id: z.coerce.number().int().positive() });
const listQuery = z.object({
  q: z.string().max(100).optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  status: productStatusSchema.optional(),
});

function parseId(params: unknown): number {
  const r = idParam.safeParse(params);
  if (!r.success) throw new HttpError(404, 'Tidak ditemukan');
  return r.data.id;
}

export function productRoutes(app: FastifyInstance, db: Db) {
  // Semua pengguna yang login boleh melihat; hanya pemilik & admin yang boleh mengubah.
  const read = { preHandler: requireUser };
  const write = { preHandler: requireEditor };

  app.get('/api/categories', read, async (): Promise<Category[]> => listCategories(db));

  app.post('/api/categories', write, async (req): Promise<Category> => {
    return createCategory(db, parseBody(categoryInputSchema, req.body).name);
  });

  app.patch('/api/categories/:id', write, async (req) => {
    renameCategory(db, parseId(req.params), parseBody(categoryInputSchema, req.body).name);
    return { ok: true };
  });

  app.put('/api/categories/:id', write, async (req): Promise<Category> => {
    const id = parseId(req.params);
    updateCategory(db, id, parseBody(categoryUpdateSchema, req.body));
    return listCategories(db).find((c) => c.id === id) as Category;
  });

  app.delete('/api/categories/:id', write, async (req) => {
    deleteCategory(db, parseId(req.params));
    return { ok: true };
  });

  app.get('/api/products', read, async (req): Promise<ProductSummary[]> => {
    const q = listQuery.safeParse(req.query);
    if (!q.success) throw new HttpError(400, 'Filter tidak valid');
    return listProducts(db, q.data);
  });

  app.get('/api/products/:id', read, async (req): Promise<Product> => {
    const product = getProduct(db, parseId(req.params));
    if (!product) throw new HttpError(404, 'Produk tidak ditemukan');
    return product;
  });

  app.post('/api/products', write, async (req): Promise<Product> => {
    return saveProduct(db, parseBody(productInputSchema, req.body));
  });

  app.put('/api/products/:id', write, async (req): Promise<Product> => {
    return saveProduct(db, parseBody(productInputSchema, req.body), parseId(req.params));
  });

  app.delete('/api/products/:id', write, async (req) => {
    deleteProduct(db, parseId(req.params));
    return { ok: true };
  });

  app.patch('/api/variants/:id', write, async (req): Promise<Variant> => {
    return patchVariant(db, parseId(req.params), parseBody(variantPatchSchema, req.body));
  });

  // Impor bisa berisi ribuan baris.
  const bigBody = { ...write, bodyLimit: 10 * 1024 * 1024 };

  app.post('/api/products/import/preview', bigBody, async (req): Promise<ImportPreview> => {
    return previewImport(db, parseBody(importRequestSchema, req.body).rows);
  });

  app.post('/api/products/import', bigBody, async (req): Promise<ImportResult> => {
    return applyImport(db, parseBody(importRequestSchema, req.body).rows);
  });

  app.get('/api/products/export.csv', read, async (_req, reply) => {
    reply
      .header('content-type', 'text/csv; charset=utf-8')
      .header('content-disposition', 'attachment; filename="produk-haichat.csv"');
    return exportCsv(db);
  });

  app.post('/api/demo/products', write, async (): Promise<ImportResult> => {
    if (countProducts(db) > 0) throw new HttpError(409, 'Data contoh hanya bisa diisi saat daftar produk masih kosong');
    return applyImport(db, demoProductRows);
  });
}

function csvCell(value: string): string {
  // Cegah injeksi rumus saat file dibuka di Excel/Sheets.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Format sama dengan template impor, satu baris per varian aktif. BOM supaya Excel membaca UTF-8. */
export function exportCsv(db: Db): string {
  const categoryList = listCategories(db);
  const cats = new Map(categoryList.map((c) => [c.id, c.name]));
  // Kolom tambahan semua kategori digabung; kuncinya dipakai sebagai judul supaya bisa diimpor ulang.
  const extraKeys = [...new Set(categoryList.flatMap((c) => c.fields.map((f) => f.key)))];
  const lines = [[...importColumns, ...extraKeys].join(',')];
  for (const summary of listProducts(db)) {
    const p = getProduct(db, summary.id);
    if (!p) continue;
    for (const v of p.variants.filter((x) => x.active)) {
      const opts = p.options.flatMap((o) => [o.name, v.optionValues[o.name] ?? '']);
      while (opts.length < 6) opts.push('');
      const cells = [
        p.categoryId === null ? '' : (cats.get(p.categoryId) ?? ''),
        p.name,
        p.description,
        ...opts,
        v.sku ?? '',
        v.price === null ? '' : String(v.price),
        v.stock === null ? '' : String(v.stock),
        ...extraKeys.map((k) => p.attributes[k] ?? ''),
      ];
      lines.push(cells.map(csvCell).join(','));
    }
  }
  return `﻿${lines.join('\r\n')}\r\n`;
}
