import {
  type Category,
  type CategoryField,
  type CategoryUpdate,
  cleanAttributes,
  type Product,
  type ProductInput,
  type ProductStatus,
  type ProductSummary,
  type Variant,
  type VariantPatch,
} from '@haichat/shared';
import { and, asc, eq, inArray, or, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { categories, products, variants } from '../db/schema.js';
import { HttpError } from '../http.js';

const now = () => new Date().toISOString();

// ---------- Kategori ----------

export function listCategories({ db }: Db): Category[] {
  return db
    .select({
      id: categories.id,
      name: categories.name,
      productCount: sql<number>`count(${products.id})`,
      fields: categories.fields,
    })
    .from(categories)
    .leftJoin(products, eq(products.categoryId, categories.id))
    .groupBy(categories.id)
    .orderBy(asc(sql`lower(${categories.name})`))
    .all();
}

export function findCategoryByName({ db }: Db, name: string) {
  return db.select().from(categories).where(sql`lower(${categories.name}) = lower(${name})`).get();
}

export function createCategory(d: Db, name: string): Category {
  if (findCategoryByName(d, name)) throw new HttpError(409, `Kategori "${name}" sudah ada`);
  const row = d.db.insert(categories).values({ name, createdAt: now() }).returning().get();
  return { id: row.id, name: row.name, productCount: 0, fields: row.fields };
}

export function renameCategory(d: Db, id: number, name: string) {
  const other = findCategoryByName(d, name);
  if (other && other.id !== id) throw new HttpError(409, `Kategori "${name}" sudah ada`);
  const res = d.db.update(categories).set({ name }).where(eq(categories.id, id)).run();
  if (res.changes === 0) throw new HttpError(404, 'Kategori tidak ditemukan');
}

/**
 * Ubah nama dan kolom tambahan. Kolom yang dihapus tidak menghapus nilainya di produk; nilai itu hanya tidak dipakai lagi,
 * jadi kolom yang dibuat ulang dengan kunci sama akan menampilkan isinya kembali.
 */
export function updateCategory(d: Db, id: number, input: CategoryUpdate) {
  const other = findCategoryByName(d, input.name);
  if (other && other.id !== id) throw new HttpError(409, `Kategori "${input.name}" sudah ada`);
  const res = d.db
    .update(categories)
    .set({ name: input.name, fields: input.fields })
    .where(eq(categories.id, id))
    .run();
  if (res.changes === 0) throw new HttpError(404, 'Kategori tidak ditemukan');
}

export function categoryFields({ db }: Db, categoryId: number | null): CategoryField[] {
  if (categoryId === null) return [];
  return (
    db.select({ fields: categories.fields }).from(categories).where(eq(categories.id, categoryId)).get()?.fields ?? []
  );
}

/** Produk di kategori yang dihapus tetap ada, hanya tanpa kategori. */
export function deleteCategory({ db }: Db, id: number) {
  const res = db.delete(categories).where(eq(categories.id, id)).run();
  if (res.changes === 0) throw new HttpError(404, 'Kategori tidak ditemukan');
}

// ---------- Produk ----------

export interface ProductFilter {
  q?: string;
  categoryId?: number;
  status?: ProductStatus;
}

export function listProducts({ db }: Db, filter: ProductFilter = {}): ProductSummary[] {
  const conds: SQL[] = [];
  if (filter.categoryId !== undefined) conds.push(eq(products.categoryId, filter.categoryId));
  if (filter.status) conds.push(eq(products.status, filter.status));
  if (filter.q?.trim()) {
    const pattern = `%${filter.q.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const skuMatch = db
      .select({ id: variants.productId })
      .from(variants)
      .where(sql`${variants.sku} like ${pattern} escape '\\'`);
    conds.push(
      or(
        sql`${products.name} like ${pattern} escape '\\'`,
        sql`${products.description} like ${pattern} escape '\\'`,
        // Nilai kolom tambahan (JSON) ikut dicari, mis. "katun" menemukan produk berbahan katun.
        sql`${products.attributes} like ${pattern} escape '\\'`,
        inArray(products.id, skuMatch),
      ) as SQL,
    );
  }

  return db
    .select({
      id: products.id,
      name: products.name,
      categoryId: products.categoryId,
      categoryName: categories.name,
      status: products.status,
      variantCount: sql<number>`count(${variants.id})`,
      minPrice: sql<number | null>`min(${variants.price})`,
      maxPrice: sql<number | null>`max(${variants.price})`,
      hasAskPrice: sql<number>`coalesce(max(${variants.id} is not null and ${variants.price} is null), 0)`,
      totalStock: sql<number | null>`sum(${variants.stock})`,
      updatedAt: products.updatedAt,
    })
    .from(products)
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .leftJoin(variants, eq(variants.productId, products.id))
    .where(conds.length ? and(...conds) : undefined)
    .groupBy(products.id)
    .orderBy(asc(sql`lower(${products.name})`))
    .all()
    .map((r) => ({ ...r, hasAskPrice: r.hasAskPrice === 1 }));
}

export function getProduct({ db }: Db, id: number): Product | null {
  const row = db.select().from(products).where(eq(products.id, id)).get();
  if (!row) return null;
  const vs = db.select().from(variants).where(eq(variants.productId, id)).orderBy(asc(variants.position)).all();
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    categoryId: row.categoryId,
    status: row.status,
    attributes: row.attributes,
    images: row.images,
    options: row.options,
    variants: vs.map(toVariant),
    updatedAt: row.updatedAt,
  };
}

function toVariant(v: typeof variants.$inferSelect): Variant {
  return { id: v.id, optionValues: v.optionValues, sku: v.sku, price: v.price, stock: v.stock, active: v.active };
}

/**
 * Simpan produk beserta seluruh variannya (membuat baru bila `id` kosong). Varian dengan id milik produk ini
 * diperbarui, sisanya dibuat baru, dan varian lama yang tidak dikirim dihapus. Input sudah divalidasi skema.
 */
export function saveProduct(d: Db, input: ProductInput, id?: number): Product {
  const { db, sqlite } = d;
  const productId = sqlite.transaction(() => {
    if (input.categoryId !== null) {
      const cat = db.select({ id: categories.id }).from(categories).where(eq(categories.id, input.categoryId)).get();
      if (!cat) throw new HttpError(400, 'Kategori tidak ditemukan');
    }
    const clash = findSkuClash(d, input.variants, id);
    if (clash) throw new HttpError(409, clash);
    const { attributes, error } = cleanAttributes(categoryFields(d, input.categoryId), input.attributes ?? {});
    if (error) throw new HttpError(400, error);

    const values = {
      name: input.name,
      description: input.description,
      categoryId: input.categoryId,
      status: input.status,
      attributes,
      ...(input.images ? { images: [...new Set(input.images)] } : {}),
      options: input.options,
      updatedAt: now(),
    };
    let pid = id;
    if (pid === undefined) {
      pid = db
        .insert(products)
        .values({ ...values, createdAt: values.updatedAt })
        .returning({ id: products.id })
        .get().id;
    } else {
      const res = db.update(products).set(values).where(eq(products.id, pid)).run();
      if (res.changes === 0) throw new HttpError(404, 'Produk tidak ditemukan');
    }
    const productIdValue = pid;

    const existingIds = new Set(
      db
        .select({ id: variants.id })
        .from(variants)
        .where(eq(variants.productId, productIdValue))
        .all()
        .map((r) => r.id),
    );
    const kept = new Set<number>();
    // SKU dikosongkan dulu agar pertukaran SKU antarvarian tidak bentrok dengan indeks unik.
    db.update(variants).set({ sku: null }).where(eq(variants.productId, productIdValue)).run();

    input.variants.forEach((v, position) => {
      const row = {
        position,
        optionValues: v.optionValues,
        sku: v.sku,
        price: v.price,
        stock: v.stock,
        active: v.active,
      };
      if (v.id !== undefined && existingIds.has(v.id) && !kept.has(v.id)) {
        kept.add(v.id);
        db.update(variants).set(row).where(eq(variants.id, v.id)).run();
      } else {
        db.insert(variants)
          .values({ ...row, productId: productIdValue })
          .run();
      }
    });
    const removed = [...existingIds].filter((vid) => !kept.has(vid));
    if (removed.length) db.delete(variants).where(inArray(variants.id, removed)).run();
    return productIdValue;
  })();

  return getProduct(d, productId) as Product;
}

/** Pesan bila salah satu SKU sudah dipakai produk lain, atau null. */
export function findSkuClash({ db }: Db, vs: ProductInput['variants'], productId?: number): string | null {
  const skus = vs.map((v) => v.sku).filter((s): s is string => !!s);
  if (!skus.length) return null;
  const clash = db
    .select({ sku: variants.sku, productName: products.name })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(
      and(
        inArray(
          sql`lower(${variants.sku})`,
          skus.map((s) => s.toLowerCase()),
        ),
        productId === undefined ? undefined : sql`${variants.productId} <> ${productId}`,
      ),
    )
    .get();
  return clash ? `SKU ${clash.sku} sudah dipakai produk "${clash.productName}"` : null;
}

export function patchVariant({ db }: Db, id: number, patch: VariantPatch): Variant {
  const row = db.update(variants).set(patch).where(eq(variants.id, id)).returning().get();
  if (!row) throw new HttpError(404, 'Varian tidak ditemukan');
  db.update(products).set({ updatedAt: now() }).where(eq(products.id, row.productId)).run();
  return toVariant(row);
}

export function deleteProduct({ db }: Db, id: number) {
  const res = db.delete(products).where(eq(products.id, id)).run();
  if (res.changes === 0) throw new HttpError(404, 'Produk tidak ditemukan');
}

export function countProducts({ db }: Db): number {
  return db.select({ n: sql<number>`count(*)` }).from(products).get()?.n ?? 0;
}

export function findProductIdsByName({ db }: Db, names: string[]): Map<string, number> {
  if (!names.length) return new Map();
  const rows = db
    .select({ id: products.id, name: products.name })
    .from(products)
    .where(
      inArray(
        sql`lower(${products.name})`,
        names.map((n) => n.toLowerCase()),
      ),
    )
    .all();
  return new Map(rows.map((r) => [r.name.toLowerCase(), r.id]));
}

/** Semua nama produk (semua status), untuk validator yang mendeteksi produk disebut tanpa dicari. */
export function allProductNames({ db }: Db): string[] {
  return db
    .select({ name: products.name })
    .from(products)
    .all()
    .map((r) => r.name);
}
