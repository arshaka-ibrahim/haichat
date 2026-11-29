import { type Order, orderSchema, type ProductInput, productSchema } from '@haichat/shared';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkStatusChange, orderTotals, stockEffect } from '../src/domain/order-state.js';
import { owner, sessionCookie, TEST_SETUP_CODE, testApp } from './helpers.js';

describe('langkah pesanan', () => {
  it('hanya langkah yang sah yang diterima', () => {
    expect(checkStatusChange({ from: 'BARU', to: 'DIKIRIM', currentShippingFee: 0 })).toMatch(/tidak bisa diubah/);
    expect(checkStatusChange({ from: 'DIKIRIM', to: 'DIBATALKAN', currentShippingFee: 0 })).toMatch(/tidak bisa/);
    expect(checkStatusChange({ from: 'SELESAI', to: 'BARU', currentShippingFee: 0 })).not.toBeNull();
    expect(checkStatusChange({ from: 'DIBAYAR', to: 'DIKIRIM', currentShippingFee: 10_000 })).toBeNull();
  });

  it('konfirmasi wajib menyebut ongkir (boleh 0)', () => {
    expect(checkStatusChange({ from: 'BARU', to: 'DIKONFIRMASI', currentShippingFee: null })).toMatch(/ongkir/);
    expect(
      checkStatusChange({ from: 'BARU', to: 'DIKONFIRMASI', shippingFee: 0, currentShippingFee: null }),
    ).toBeNull();
  });

  it('stok berkurang saat dikonfirmasi dan kembali bila pesanan terkonfirmasi dibatalkan', () => {
    expect(stockEffect('BARU', 'DIKONFIRMASI')).toBe('reserve');
    expect(stockEffect('BARU', 'DIBATALKAN')).toBeNull();
    expect(stockEffect('DIBAYAR', 'DIBATALKAN')).toBe('release');
    expect(stockEffect('DIBAYAR', 'DIKIRIM')).toBeNull();
  });

  it('total = subtotal + ongkir; tanpa ongkir total belum ada', () => {
    expect(orderTotals([{ price: 45_000, quantity: 2 }], null)).toEqual({ subtotal: 90_000, total: null });
    expect(orderTotals([{ price: 45_000, quantity: 2 }], 12_000)).toEqual({ subtotal: 90_000, total: 102_000 });
  });
});

describe('API pesanan', () => {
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
    description: '',
    categoryId: null,
    status: 'active',
    options: [{ name: 'Ukuran', values: ['S', 'M'] }],
    variants: [
      { optionValues: { Ukuran: 'S' }, sku: null, price: 45_000, stock: 5, active: true },
      { optionValues: { Ukuran: 'M' }, sku: null, price: 47_000, stock: null, active: true },
    ],
  };

  async function product(input: ProductInput = kaos) {
    const res = await app.inject({ method: 'POST', url: '/api/products', headers, payload: input });
    return productSchema.parse(res.json());
  }
  const enable = () => app.inject({ method: 'PUT', url: '/api/orders/settings', headers, payload: { enabled: true } });
  const create = (payload: Record<string, unknown>) =>
    app.inject({ method: 'POST', url: '/api/orders', headers, payload });
  const status = (id: number, payload: Record<string, unknown>) =>
    app.inject({ method: 'POST', url: `/api/orders/${id}/status`, headers, payload });
  const stockOf = async (productId: number) =>
    productSchema.parse((await app.inject({ method: 'GET', url: `/api/products/${productId}`, headers })).json())
      .variants[0]?.stock;

  const base = { conversationId: null, customerName: 'Bu Rina', phone: '0812', address: 'Jl. Contoh 1', note: '' };

  it('modul mati: pesanan tidak bisa dicatat', async () => {
    const p = await product();
    const res = await create({ ...base, items: [{ variantId: p.variants[0]?.id, quantity: 1 }] });
    expect(res.statusCode).toBe(409);
    expect((await app.inject({ method: 'GET', url: '/api/orders/settings', headers })).json()).toEqual({
      enabled: false,
    });
  });

  it('alur lengkap: harga dari katalog, konfirmasi dengan ongkir mengurangi stok, batal mengembalikan stok', async () => {
    await enable();
    const p = await product();
    const [s, m] = p.variants;
    const res = await create({
      ...base,
      items: [
        { variantId: s?.id, quantity: 2 },
        { variantId: m?.id, quantity: 1 },
      ],
    });
    expect(res.statusCode, res.body).toBe(200);
    const order: Order = orderSchema.parse(res.json());
    expect(order).toMatchObject({
      status: 'BARU',
      subtotal: 137_000,
      shippingFee: null,
      total: null,
      createdBy: 'staff',
    });
    expect(order.items.map((i) => [i.variantLabel, i.price, i.quantity])).toEqual([
      ['S', 45_000, 2],
      ['M', 47_000, 1],
    ]);
    expect(await stockOf(p.id)).toBe(5);

    expect((await status(order.id, { status: 'DIKONFIRMASI' })).statusCode).toBe(409);
    const confirmed = orderSchema.parse(
      (await status(order.id, { status: 'DIKONFIRMASI', shippingFee: 15_000 })).json(),
    );
    expect(confirmed).toMatchObject({ status: 'DIKONFIRMASI', shippingFee: 15_000, total: 152_000 });
    expect(await stockOf(p.id)).toBe(3);

    expect((await status(order.id, { status: 'SELESAI' })).statusCode).toBe(409);
    await status(order.id, { status: 'DIBAYAR' });
    const cancelled = orderSchema.parse((await status(order.id, { status: 'DIBATALKAN' })).json());
    expect(cancelled.history.map((h) => h.status)).toEqual(['BARU', 'DIKONFIRMASI', 'DIBAYAR', 'DIBATALKAN']);
    expect(cancelled.history[1]?.by).toBe(owner.name);
    expect(await stockOf(p.id)).toBe(5);

    // Pesanan yang dibatalkan tidak bisa diubah lagi.
    const edit = await app.inject({
      method: 'PUT',
      url: `/api/orders/${order.id}`,
      headers,
      payload: { ...base, note: 'x' },
    });
    expect(edit.statusCode).toBe(409);
  });

  it('stok tidak cukup saat konfirmasi ditolak; produk nonaktif tidak bisa dipesan', async () => {
    await enable();
    const p = await product();
    const order = orderSchema.parse(
      (await create({ ...base, items: [{ variantId: p.variants[0]?.id, quantity: 9 }] })).json(),
    );
    const res = await status(order.id, { status: 'DIKONFIRMASI', shippingFee: 0 });
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe('Stok Kaos Contoh S tinggal 5');

    const draft = await product({ ...kaos, name: 'Draf', status: 'draft' });
    const blocked = await create({ ...base, items: [{ variantId: draft.variants[0]?.id, quantity: 1 }] });
    expect(blocked.statusCode).toBe(400);
  });

  it('pesanan lama tetap memakai harga saat dipesan walau harga produk berubah', async () => {
    await enable();
    const p = await product();
    const order = orderSchema.parse(
      (await create({ ...base, items: [{ variantId: p.variants[0]?.id, quantity: 1 }] })).json(),
    );
    await app.inject({
      method: 'PUT',
      url: `/api/products/${p.id}`,
      headers,
      payload: { ...kaos, variants: kaos.variants.map((v, i) => ({ ...v, id: p.variants[i]?.id, price: 99_000 })) },
    });
    const again = orderSchema.parse(
      (await app.inject({ method: 'GET', url: `/api/orders/${order.id}`, headers })).json(),
    );
    expect(again.items[0]?.price).toBe(45_000);
    const list = (await app.inject({ method: 'GET', url: '/api/orders?status=BARU', headers })).json();
    expect(list).toHaveLength(1);
  });
});
