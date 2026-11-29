import type { ProductInput } from '@haichat/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { ensureConversation } from '../src/conversations/repo.js';
import { type Db, openDb } from '../src/db/client.js';
import { llmConnections } from '../src/db/schema.js';
import { answerWithEngine } from '../src/engine/answer.js';
import { createOrderExecutor, memoryCart } from '../src/engine/order-tools.js';
import type { ChatRequest, ChatResponse, LlmClient } from '../src/llm/types.js';
import { listOrders } from '../src/orders/repo.js';
import { saveProduct } from '../src/products/repo.js';
import { createSecretBox } from '../src/secrets.js';
import { setSetting } from '../src/settings.js';

const kaos: ProductInput = {
  name: 'Kaos Contoh',
  description: '',
  categoryId: null,
  status: 'active',
  options: [{ name: 'Ukuran', values: ['S', 'M'] }],
  variants: [
    { optionValues: { Ukuran: 'S' }, sku: null, price: 45_000, stock: 3, active: true },
    { optionValues: { Ukuran: 'M' }, sku: null, price: 47_000, stock: 0, active: true },
  ],
};

let db: Db;
let s: number;
let m: number;
beforeEach(() => {
  db = openDb(':memory:');
  const p = saveProduct(db, kaos);
  s = p.variants[0]?.id as number;
  m = p.variants[1]?.id as number;
});

const parse = (r: { content: string }) => JSON.parse(r.content);

describe('tool pesanan', () => {
  it('keranjang: menolak stok kurang & varian tak dijual, menghitung subtotal, jumlah 0 menghapus', async () => {
    const run = createOrderExecutor(db, { cart: memoryCart(), conversationId: null });
    expect(parse(await run('keranjang_atur', { varian_id: m, jumlah: 1 })).error).toBe('Stok habis');
    expect(parse(await run('keranjang_atur', { varian_id: s, jumlah: 5 })).error).toBe('Stok hanya 3');
    expect(parse(await run('keranjang_atur', { varian_id: 9999, jumlah: 1 })).error).toMatch(/tidak ditemukan/);
    const added = parse(await run('keranjang_atur', { varian_id: s, jumlah: 2 }));
    expect(added).toEqual({
      keranjang: [{ barang: 'Kaos Contoh (S)', jumlah: 2, harga: 'Rp45.000' }],
      subtotal: 'Rp90.000',
    });
    expect(parse(await run('keranjang_lihat', {})).subtotal).toBe('Rp90.000');
    await run('keranjang_atur', { varian_id: s, jumlah: 0 });
    expect(parse(await run('keranjang_lihat', {})).keranjang).toEqual([]);
  });

  it('varian dengan harga tanya admin tidak bisa masuk keranjang maupun pesanan', async () => {
    const kue = saveProduct(db, {
      ...kaos,
      name: 'Kue Pesanan',
      options: [],
      variants: [{ optionValues: {}, sku: null, price: null, stock: null, active: true }],
    });
    const id = kue.variants[0]?.id as number;
    const run = createOrderExecutor(db, { cart: memoryCart(), conversationId: null });
    expect(parse(await run('keranjang_atur', { varian_id: id, jumlah: 1 })).error).toMatch(/dikonfirmasi admin/);
    expect(parse(await run('keranjang_lihat', {})).keranjang).toEqual([]);

    const { createOrder } = await import('../src/orders/repo.js');
    expect(() =>
      createOrder(
        db,
        {
          conversationId: null,
          customerName: 'Uji',
          phone: '',
          address: '',
          note: '',
          items: [{ variantId: id, quantity: 1 }],
        },
        'staff',
        'Uji',
      ),
    ).toThrow(/belum diisi/);
  });

  it('pesanan_buat: keranjang kosong & data kurang ditolak; berhasil membuat pesanan Baru oleh AI dan mengosongkan keranjang', async () => {
    const conv = ensureConversation(db, '62811@s.whatsapp.net', 'Rina');
    const created: number[] = [];
    const run = createOrderExecutor(db, {
      cart: (await import('../src/engine/order-tools.js')).dbCart(db, conv.id),
      conversationId: conv.id,
      onOrderCreated: (id) => created.push(id),
    });
    expect(parse(await run('pesanan_buat', { nama: 'Rina', alamat: 'Jl. Contoh' })).error).toBe('Keranjang kosong');
    await run('keranjang_atur', { varian_id: s, jumlah: 2 });
    expect(parse(await run('pesanan_buat', { nama: 'Rina' })).error).toMatch(/alamat/);
    const ok = parse(await run('pesanan_buat', { nama: 'Rina', alamat: 'Jl. Contoh 5', catatan: 'warna bebas' }));
    expect(ok).toMatchObject({ ok: true, nomor: '#0001', subtotal: 'Rp90.000' });
    expect(created).toEqual([1]);
    const [order] = listOrders(db);
    expect(order).toMatchObject({
      status: 'BARU',
      createdBy: 'ai',
      conversationId: conv.id,
      customerName: 'Rina',
      address: 'Jl. Contoh 5',
      note: 'warna bebas',
      subtotal: 90_000,
      shippingFee: null,
    });
    expect(parse(await run('keranjang_lihat', {})).keranjang).toEqual([]);
  });

  it('playground: pesanan tidak benar-benar dibuat', async () => {
    const run = createOrderExecutor(db, { cart: memoryCart(), conversationId: null });
    await run('keranjang_atur', { varian_id: s, jumlah: 1 });
    expect(parse(await run('pesanan_buat', { nama: 'Uji', alamat: 'x' })).nomor).toBe('#UJI');
    expect(listOrders(db)).toEqual([]);
  });
});

describe('AI mencatat pesanan lewat engine', () => {
  /** Model tiruan berskrip: memanggil tool satu per satu lalu menjawab dari hasilnya. */
  function scripted(steps: ((req: ChatRequest) => ChatResponse)[]) {
    const seen: ChatRequest[] = [];
    const client: LlmClient = {
      listModels: async () => [],
      chat: async (req) => {
        seen.push(req);
        const step = steps[Math.min(seen.length - 1, steps.length - 1)] as (r: ChatRequest) => ChatResponse;
        return step(req);
      },
    };
    return { client, seen };
  }
  const call = (name: string, args: object): ChatResponse => ({
    content: null,
    toolCalls: [{ id: `c-${name}`, name, arguments: JSON.stringify(args) }],
    usage: null,
    model: 'm',
  });

  it('modul aktif: tool pesanan tersedia, aturan pesanan masuk prompt, pesanan dibuat & staf dikabari', async () => {
    const box = createSecretBox(Buffer.alloc(32, 1));
    db.db
      .insert(llmConnections)
      .values({
        role: 'primary',
        preset: 'custom',
        baseUrl: 'http://model.test/v1',
        apiKeyEncrypted: null,
        model: 'm',
        vision: false,
        updatedAt: '',
      })
      .run();
    const conv = ensureConversation(db, '62812@s.whatsapp.net', 'Budi');
    const notified: number[] = [];

    // Modul mati: tidak ada tool pesanan.
    const off = scripted([() => ({ content: 'Halo Kak', toolCalls: [], usage: null, model: 'm' })]);
    await answerWithEngine(
      { db, box, factory: () => off.client },
      { history: [{ role: 'user', content: 'halo' }], conversationId: conv.id },
    );
    expect(off.seen[0]?.tools?.map((t) => t.name)).not.toContain('pesanan_buat');

    setSetting(db, 'orders', { enabled: true });
    const on = scripted([
      () => call('keranjang_atur', { varian_id: s, jumlah: 2 }),
      () => call('pesanan_buat', { nama: 'Budi', alamat: 'Jl. Contoh 9' }),
      () => ({
        content: 'Pesanan #0001 sudah dicatat Kak, subtotal Rp90.000. Admin akan konfirmasi ongkir dan totalnya.',
        toolCalls: [],
        usage: null,
        model: 'm',
      }),
    ]);
    const { result } = await answerWithEngine(
      { db, box, factory: () => on.client, onOrderCreated: (id) => notified.push(id) },
      { history: [{ role: 'user', content: 'pesan 2 kaos S ya, a.n. Budi, Jl. Contoh 9' }], conversationId: conv.id },
    );
    expect(on.seen[0]?.tools?.map((t) => t.name)).toEqual(
      expect.arrayContaining(['keranjang_atur', 'keranjang_lihat', 'pesanan_buat']),
    );
    expect(on.seen[0]?.messages[0]?.content).toContain('PESANAN:');
    // Subtotal berasal dari hasil tool, jadi lolos pemeriksa harga.
    expect(result).toMatchObject({ outcome: 'reply' });
    expect(result.outcome === 'reply' && result.reply).toContain('Rp90.000');
    expect(listOrders(db)).toHaveLength(1);
    expect(notified).toEqual([conv.id]);
  });
});
