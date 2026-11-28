import { type Product, type ProductInput, productSchema, productSummarySchema } from '@haichat/shared';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { owner, sessionCookie, TEST_SETUP_CODE, testApp } from './helpers.js';

let app: FastifyInstance;
let headers: { cookie: string };

beforeEach(async () => {
  app = await testApp();
  const res = await app.inject({
    method: 'POST',
    url: '/api/setup/owner',
    payload: { ...owner, setupCode: TEST_SETUP_CODE },
  });
  headers = { cookie: sessionCookie(res) };
});
afterEach(() => app.close());

const kaos: ProductInput = {
  name: 'Kaos Contoh',
  description: 'Kaos katun untuk uji',
  categoryId: null,
  status: 'active',
  options: [{ name: 'Ukuran', values: ['S', 'M'] }],
  variants: [
    { optionValues: { Ukuran: 'S' }, sku: 'KC-S', price: 40_000, stock: 5, active: true },
    { optionValues: { Ukuran: 'M' }, sku: 'KC-M', price: 42_000, stock: null, active: true },
  ],
};

async function create(input: ProductInput = kaos): Promise<Product> {
  const res = await app.inject({ method: 'POST', url: '/api/products', headers, payload: input });
  expect(res.statusCode, res.body).toBe(200);
  return productSchema.parse(res.json());
}

describe('produk', () => {
  it('wajib login', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/products' });
    expect(res.statusCode).toBe(401);
  });

  it('membuat produk bervarian dan menampilkan ringkasannya', async () => {
    await create();
    const list = (await app.inject({ method: 'GET', url: '/api/products', headers })).json();
    const summary = productSummarySchema.parse(list[0]);
    expect(summary).toMatchObject({ variantCount: 2, minPrice: 40_000, maxPrice: 42_000, totalStock: 5 });
  });

  it('menolak varian yang tidak sesuai opsi', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/products',
      headers,
      payload: { ...kaos, variants: kaos.variants.slice(0, 1) },
    });
    expect(res.statusCode).toBe(400);
  });

  it('menolak SKU yang dipakai produk lain', async () => {
    await create();
    const res = await app.inject({
      method: 'POST',
      url: '/api/products',
      headers,
      payload: { ...kaos, name: 'Kaos Lain' },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toContain('KC-S');
  });

  it('memperbarui produk dengan mempertahankan id varian yang ada', async () => {
    const p = await create();
    const [s, m] = p.variants;
    const updated = productSchema.parse(
      (
        await app.inject({
          method: 'PUT',
          url: `/api/products/${p.id}`,
          headers,
          payload: {
            ...kaos,
            options: [{ name: 'Ukuran', values: ['S', 'M', 'L'] }],
            variants: [
              // SKU S dan M ditukar: tidak boleh bentrok dengan indeks unik.
              { ...s, sku: 'KC-M', price: 41_000 },
              { ...m, sku: 'KC-S' },
              { optionValues: { Ukuran: 'L' }, sku: null, price: 45_000, stock: 2, active: true },
            ],
          },
        })
      ).json(),
    );
    expect(updated.variants.map((v) => v.id).slice(0, 2)).toEqual([s?.id, m?.id]);
    expect(updated.variants[0]).toMatchObject({ sku: 'KC-M', price: 41_000 });
    expect(updated.variants).toHaveLength(3);
  });

  it('mengubah harga satu varian langsung dari tabel', async () => {
    const p = await create();
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/variants/${p.variants[0]?.id}`,
      headers,
      payload: { price: 39_000, stock: 0 },
    });
    expect(res.json()).toMatchObject({ price: 39_000, stock: 0 });
  });

  it('mencari produk lewat nama, deskripsi, atau SKU', async () => {
    await create();
    for (const q of ['kaos', 'katun', 'kc-m']) {
      const list = (await app.inject({ method: 'GET', url: `/api/products?q=${q}`, headers })).json();
      expect(list, q).toHaveLength(1);
    }
    const none = (await app.inject({ method: 'GET', url: '/api/products?q=100%25', headers })).json();
    expect(none).toHaveLength(0);
  });

  it('menghapus kategori tanpa menghapus produknya', async () => {
    const cat = (
      await app.inject({ method: 'POST', url: '/api/categories', headers, payload: { name: 'Kaos Anak' } })
    ).json();
    const dupe = await app.inject({ method: 'POST', url: '/api/categories', headers, payload: { name: 'kaos anak' } });
    expect(dupe.statusCode).toBe(409);

    const p = await create({ ...kaos, categoryId: cat.id });
    await app.inject({ method: 'DELETE', url: `/api/categories/${cat.id}`, headers });
    const after = productSchema.parse(
      (await app.inject({ method: 'GET', url: `/api/products/${p.id}`, headers })).json(),
    );
    expect(after.categoryId).toBeNull();
  });
});

describe('impor & ekspor', () => {
  const rows = [
    {
      kategori: 'Kaos Anak',
      produk: 'Kaos Contoh',
      opsi_1: 'Ukuran',
      nilai_1: 'S',
      sku: 'KC-S',
      harga: '40000',
      stok: '5',
    },
    { kategori: 'Kaos Anak', produk: 'Kaos Contoh', opsi_1: 'Ukuran', nilai_1: 'M', sku: 'KC-M', harga: '42.000' },
    { produk: 'Topi Contoh', harga: 'Rp25.000', stok: '3' },
  ];

  it('pratinjau melaporkan produk baru, kategori baru, dan baris bermasalah', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/products/import/preview',
      headers,
      payload: { rows: [...rows, { produk: 'Rusak', harga: 'gratis' }] },
    });
    const preview = res.json();
    expect(preview.products).toHaveLength(2);
    expect(preview.newCategories).toEqual(['Kaos Anak']);
    expect(preview.errors).toEqual([{ line: 5, message: expect.stringContaining('Harga') }]);
  });

  it('menolak impor bila masih ada error', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/products/import',
      headers,
      payload: { rows: [{ produk: 'Rusak', harga: 'gratis' }] },
    });
    expect(res.statusCode).toBe(400);
  });

  it('impor lalu ekspor menghasilkan data yang sama, dan impor ulang memperbarui', async () => {
    const first = await app.inject({ method: 'POST', url: '/api/products/import', headers, payload: { rows } });
    expect(first.json()).toEqual({ created: 2, updated: 0 });

    const csv = (await app.inject({ method: 'GET', url: '/api/products/export.csv', headers })).body;
    expect(csv).toContain('Kaos Contoh');
    expect(csv).toContain('KC-M');
    expect(csv.split('\r\n').filter(Boolean)).toHaveLength(4);

    const again = await app.inject({
      method: 'POST',
      url: '/api/products/import',
      headers,
      payload: { rows: rows.map((r) => (r.sku === 'KC-S' ? { ...r, harga: '38000' } : r)) },
    });
    expect(again.json()).toEqual({ created: 0, updated: 2 });
    const list = (await app.inject({ method: 'GET', url: '/api/products?q=KC-S', headers })).json();
    expect(list[0].minPrice).toBe(38_000);
  });

  it('ekspor mencegah rumus Excel di sel', async () => {
    await create({ ...kaos, name: '=HYPERLINK("x")', variants: kaos.variants.map((v) => ({ ...v, sku: null })) });
    const csv = (await app.inject({ method: 'GET', url: '/api/products/export.csv', headers })).body;
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  });

  it('data contoh hanya bisa diisi saat produk masih kosong', async () => {
    const first = await app.inject({ method: 'POST', url: '/api/demo/products', headers });
    expect(first.statusCode).toBe(200);
    expect(first.json().created).toBeGreaterThan(3);

    // Jumlah produk per kategori harus sesuai data contoh (Kaos Anak berisi dua produk).
    const cats = (await app.inject({ method: 'GET', url: '/api/categories', headers })).json();
    expect(cats.find((c: { name: string }) => c.name === 'Kaos Anak').productCount).toBe(2);
    const second = await app.inject({ method: 'POST', url: '/api/demo/products', headers });
    expect(second.statusCode).toBe(409);
  });
});
