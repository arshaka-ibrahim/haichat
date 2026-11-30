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

  it('contoh toko kue: varian, stok beragam, dan satu produk harga tanya admin', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/demo/products', headers, payload: { set: 'kue' } });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().created).toBe(6);
    const list = (await app.inject({ method: 'GET', url: '/api/products', headers })).json() as {
      name: string;
      minPrice: number | null;
      hasAskPrice: boolean;
    }[];
    expect(list.find((p) => p.name === 'Brownies Fudgy Senja')).toMatchObject({ minPrice: null, hasAskPrice: true });
    expect(list.find((p) => p.name === 'Kue Ulang Tahun Senja')?.minPrice).toBe(135_000);
  });
});

describe('kolom tambahan per kategori', () => {
  const fields = [
    { key: 'bahan', label: 'Bahan', type: 'choice', choices: ['Katun', 'Polyester'], unit: '' },
    { key: 'berat', label: 'Berat', type: 'number', choices: [], unit: 'gram' },
    { key: 'catatan_cuci', label: 'Catatan cuci', type: 'text', choices: [], unit: '' },
  ];

  async function category() {
    const c = await app.inject({ method: 'POST', url: '/api/categories', headers, payload: { name: 'Kaos' } });
    const id = c.json().id as number;
    const put = await app.inject({
      method: 'PUT',
      url: `/api/categories/${id}`,
      headers,
      payload: { name: 'Kaos', fields },
    });
    expect(put.statusCode, put.body).toBe(200);
    expect(put.json().fields).toHaveLength(3);
    return id;
  }

  it('nilai dibersihkan sesuai jenis kolom; kolom tak dikenal dan isian kosong dibuang', async () => {
    const categoryId = await category();
    const p = await create({
      ...kaos,
      categoryId,
      attributes: { bahan: 'katun', berat: '250,5', catatan_cuci: '  ', asing: 'x' },
    });
    expect(p.attributes).toEqual({ bahan: 'Katun', berat: '250.5' });
  });

  it('isian yang tidak sesuai ditolak dengan pesan jelas', async () => {
    const categoryId = await category();
    const bad = await app.inject({
      method: 'POST',
      url: '/api/products',
      headers,
      payload: { ...kaos, categoryId, attributes: { bahan: 'Sutra' } },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toContain('Katun, Polyester');
    const nan = await app.inject({
      method: 'POST',
      url: '/api/products',
      headers,
      payload: { ...kaos, categoryId, attributes: { berat: 'berat sekali' } },
    });
    expect(nan.json().error).toBe('"Berat" harus berupa angka');
  });

  it('kolom ganda atau pilihan kosong ditolak', async () => {
    const id = (await app.inject({ method: 'POST', url: '/api/categories', headers, payload: { name: 'Topi' } })).json()
      .id as number;
    const dup = await app.inject({
      method: 'PUT',
      url: `/api/categories/${id}`,
      headers,
      payload: { name: 'Topi', fields: [fields[1], { ...fields[1], key: 'berat_2' }] },
    });
    expect(dup.statusCode).toBe(400);
    const noChoice = await app.inject({
      method: 'PUT',
      url: `/api/categories/${id}`,
      headers,
      payload: { name: 'Topi', fields: [{ ...fields[0], choices: [] }] },
    });
    expect(noChoice.statusCode).toBe(400);
  });

  it('AI menerima nilai kolom (dengan satuan) dan pencarian ikut mencocokkan nilai kolom', async () => {
    const { openDb } = await import('../src/db/client.js');
    const { createCatalogExecutor } = await import('../src/engine/catalog-tools.js');
    const repo = await import('../src/products/repo.js');
    const db = openDb(':memory:');
    const cat = repo.createCategory(db, 'Kaos');
    repo.updateCategory(db, cat.id, { name: 'Kaos', fields: fields as never });
    repo.saveProduct(db, { ...kaos, categoryId: cat.id, attributes: { bahan: 'Polyester', berat: '180' } });

    const run = createCatalogExecutor(db);
    const result = run('cari_produk', { kata: 'polyester' });
    const out = JSON.parse((await result).content);
    expect(out.produk[0]).toMatchObject({ nama: 'Kaos Contoh', info: { Bahan: 'Polyester', Berat: '180 gram' } });
    db.sqlite.close();
  });

  it('ekspor menyertakan kolom tambahan dan impor ulang mengisinya kembali', async () => {
    const categoryId = await category();
    await create({ ...kaos, categoryId, attributes: { bahan: 'Katun', berat: '200' } });
    const csv = (await app.inject({ method: 'GET', url: '/api/products/export.csv', headers })).body;
    const [header, first] = csv.replace(/^﻿/, '').trim().split('\r\n');
    expect(header).toContain(',bahan,berat,catatan_cuci');
    expect(first?.endsWith(',Katun,200,')).toBe(true);

    // Impor dengan judul kolom berupa nama kolom ("Berat"), lalu nilai kolom lain yang tidak ada di file tetap.
    const rows = [
      {
        kategori: 'Kaos',
        produk: 'Kaos Contoh',
        opsi_1: 'Ukuran',
        nilai_1: 'S',
        sku: 'KC-S',
        harga: '40000',
        berat: '210',
      },
      { kategori: 'Kaos', produk: 'Kaos Contoh', opsi_1: 'Ukuran', nilai_1: 'M', sku: 'KC-M', harga: '42000' },
    ];
    const res = await app.inject({ method: 'POST', url: '/api/products/import', headers, payload: { rows } });
    expect(res.statusCode, res.body).toBe(200);
    const list = (await app.inject({ method: 'GET', url: '/api/products', headers })).json();
    const p = productSchema.parse(
      (await app.inject({ method: 'GET', url: `/api/products/${list[0].id}`, headers })).json(),
    );
    expect(p.attributes).toEqual({ bahan: 'Katun', berat: '210' });

    const bad = await app.inject({
      method: 'POST',
      url: '/api/products/import/preview',
      headers,
      payload: { rows: [{ ...rows[0], bahan: 'Sutra' }] },
    });
    expect(bad.json().errors[0]).toMatchObject({ line: 2 });
  });
});

describe('foto produk', () => {
  const png = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2]).toString('base64')}`;
  const upload = async () => {
    const res = await app.inject({ method: 'POST', url: '/api/products/images', headers, payload: { image: png } });
    expect(res.statusCode, res.body).toBe(200);
    return (res.json() as { name: string }).name;
  };
  const photo = (name: string) => app.inject({ method: 'GET', url: `/api/media/${name}`, headers });

  it('unggah, simpan di produk, ganti, lalu hapus: foto yang dilepas ikut terhapus', async () => {
    const a = await upload();
    const b = await upload();
    const p = await create({ ...kaos, images: [a, b] });
    expect(p.images).toEqual([a, b]);
    expect((await photo(a)).statusCode).toBe(200);

    const res = await app.inject({
      method: 'PUT',
      url: `/api/products/${p.id}`,
      headers,
      payload: { ...kaos, images: [b] },
    });
    expect(productSchema.parse(res.json()).images).toEqual([b]);
    expect((await photo(a)).statusCode).toBe(404);

    // Simpan tanpa daftar foto (mis. dari impor) tidak menghapus foto.
    await app.inject({ method: 'PUT', url: `/api/products/${p.id}`, headers, payload: kaos });
    expect((await photo(b)).statusCode).toBe(200);

    await app.inject({ method: 'DELETE', url: `/api/products/${p.id}`, headers });
    expect((await photo(b)).statusCode).toBe(404);
  });

  it('menolak foto yang belum diunggah, terlalu banyak, atau bukan gambar', async () => {
    const ghost = `${'b'.repeat(32)}.jpg`;
    const res = await app.inject({
      method: 'POST',
      url: '/api/products',
      headers,
      payload: { ...kaos, images: [ghost] },
    });
    expect(res.statusCode).toBe(400);
    const names = await Promise.all(Array.from({ length: 6 }, upload));
    const tooMany = await app.inject({
      method: 'POST',
      url: '/api/products',
      headers,
      payload: { ...kaos, images: names },
    });
    expect(tooMany.statusCode).toBe(400);
    const gif = await app.inject({
      method: 'POST',
      url: '/api/products/images',
      headers,
      payload: { image: 'data:image/gif;base64,R0lGOD' },
    });
    expect(gif.statusCode).toBe(400);
  });
});
