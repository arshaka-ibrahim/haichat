import { formatOrderNumber, formatRupiah, variantLabel } from '@haichat/shared';
import { eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/client.js';
import { carts, products, variants } from '../db/schema.js';
import type { ToolExecutor, ToolResult } from '../domain/agent.js';
import { HttpError } from '../http.js';
import type { ToolDefinition } from '../llm/types.js';
import { createOrder } from '../orders/repo.js';

// Pesanan lewat AI (ADR 0007 bagian 2). Urutannya dijaga kode: barang masuk keranjang dulu, ringkasan diambil dari
// keranjang, baru pesanan dibuat berstatus Baru. Ongkir, total, dan konfirmasi tetap oleh staf.

export const orderTools: ToolDefinition[] = [
  {
    name: 'keranjang_atur',
    description:
      'Mengatur jumlah satu varian di keranjang pelanggan. jumlah 0 = hapus dari keranjang. varian_id diambil dari hasil cari_produk atau detail_produk.',
    parameters: {
      type: 'object',
      properties: {
        varian_id: { type: 'number', description: 'varian_id dari hasil cari_produk' },
        jumlah: { type: 'number', description: 'Jumlah barang (0 untuk menghapus)' },
      },
      required: ['varian_id', 'jumlah'],
    },
  },
  {
    name: 'keranjang_lihat',
    description: 'Isi keranjang pelanggan beserta harga dan subtotal. Pakai untuk menyebut ringkasan pesanan.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'pesanan_buat',
    description:
      'Membuat pesanan dari isi keranjang. Hanya setelah pelanggan menyetujui ringkasan keranjang dan menyebutkan nama serta alamat kirim. Ongkir dan total akhir dikonfirmasi admin, bukan oleh AI.',
    parameters: {
      type: 'object',
      properties: {
        nama: { type: 'string', description: 'Nama pemesan' },
        alamat: { type: 'string', description: 'Alamat kirim lengkap, atau "ambil di toko"' },
        catatan: { type: 'string', description: 'Catatan pesanan, boleh kosong' },
      },
      required: ['nama', 'alamat'],
    },
  },
];

export const ORDER_TOOL_NAMES = new Set(orderTools.map((t) => t.name));

/** Aturan tambahan untuk prompt sistem saat modul pesanan aktif. */
export const ORDER_RULES = [
  'PESANAN: bila pelanggan ingin memesan, masukkan barang ke keranjang dengan keranjang_atur, lalu sebutkan ringkasan',
  'dari keranjang_lihat. Minta nama dan alamat kirim, minta pelanggan menyetujui ringkasan, baru panggil pesanan_buat.',
  'Jangan menyebut ongkir atau total akhir: sampaikan bahwa admin akan mengonfirmasi ongkir dan total.',
].join(' ');

export interface CartLine {
  variantId: number;
  quantity: number;
}

/** Penyimpanan keranjang: per percakapan di DB, atau di memori untuk playground. */
export interface CartStore {
  get(): CartLine[];
  set(lines: CartLine[]): void;
}

export function dbCart({ db }: Db, conversationId: number): CartStore {
  return {
    get: () => db.select().from(carts).where(eq(carts.conversationId, conversationId)).get()?.items ?? [],
    set: (lines) => {
      const row = { conversationId, items: lines, updatedAt: new Date().toISOString() };
      db.insert(carts).values(row).onConflictDoUpdate({ target: carts.conversationId, set: row }).run();
    },
  };
}

export function memoryCart(): CartStore {
  let lines: CartLine[] = [];
  return { get: () => lines, set: (next) => (lines = next) };
}

const result = (content: object, summary: string): ToolResult => ({ content: JSON.stringify(content), summary });

function describeCart(d: Db, lines: CartLine[]) {
  if (!lines.length) return { items: [], subtotal: 0 };
  const rows = d.db
    .select({ variant: variants, name: products.name })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(
      inArray(
        variants.id,
        lines.map((l) => l.variantId),
      ),
    )
    .all();
  const byId = new Map(rows.map((r) => [r.variant.id, r]));
  const items = lines.flatMap((l) => {
    const r = byId.get(l.variantId);
    if (!r || r.variant.price === null) return [];
    const price = r.variant.price;
    const label = variantLabel(r.variant.optionValues);
    return [{ ...l, name: label ? `${r.name} (${label})` : r.name, price }];
  });
  return { items, subtotal: items.reduce((s, i) => s + i.price * i.quantity, 0) };
}

export function createOrderExecutor(
  d: Db,
  opts: {
    cart: CartStore;
    /** null = playground: pesanan tidak benar-benar dibuat. */
    conversationId: number | null;
    onOrderCreated?: (orderId: number) => void;
  },
): ToolExecutor {
  return (name, args): ToolResult => {
    switch (name) {
      case 'keranjang_atur': {
        const a = z
          .object({ varian_id: z.coerce.number().int(), jumlah: z.coerce.number().int().min(0).max(999) })
          .safeParse(args);
        if (!a.success) return result({ error: 'varian_id dan jumlah harus angka' }, 'argumen tidak valid');
        const row = d.db
          .select({ variant: variants, name: products.name, status: products.status })
          .from(variants)
          .innerJoin(products, eq(products.id, variants.productId))
          .where(eq(variants.id, a.data.varian_id))
          .get();
        if (row?.status !== 'active' || !row.variant.active) {
          return result(
            { error: 'Varian tidak ditemukan atau tidak dijual. Cari ulang dengan cari_produk.' },
            'varian tidak ada',
          );
        }
        if (a.data.jumlah > 0 && row.variant.price === null) {
          return result(
            {
              error: 'Harga varian ini dikonfirmasi admin, jadi belum bisa dimasukkan ke keranjang. Serahkan ke admin.',
            },
            `harga tanya admin: ${row.name}`,
          );
        }
        if (a.data.jumlah > 0 && row.variant.stock !== null && row.variant.stock < a.data.jumlah) {
          return result(
            { error: row.variant.stock === 0 ? 'Stok habis' : `Stok hanya ${row.variant.stock}` },
            `stok kurang: ${row.name}`,
          );
        }
        const others = opts.cart.get().filter((l) => l.variantId !== a.data.varian_id);
        opts.cart.set(
          a.data.jumlah > 0 ? [...others, { variantId: a.data.varian_id, quantity: a.data.jumlah }] : others,
        );
        const cart = describeCart(d, opts.cart.get());
        return result(
          {
            keranjang: cart.items.map((i) => ({ barang: i.name, jumlah: i.quantity, harga: formatRupiah(i.price) })),
            subtotal: formatRupiah(cart.subtotal),
          },
          `keranjang: ${cart.items.length} barang`,
        );
      }
      case 'keranjang_lihat': {
        const cart = describeCart(d, opts.cart.get());
        return result(
          cart.items.length
            ? {
                keranjang: cart.items.map((i) => ({
                  barang: i.name,
                  jumlah: i.quantity,
                  harga: formatRupiah(i.price),
                  jumlah_harga: formatRupiah(i.price * i.quantity),
                })),
                subtotal: formatRupiah(cart.subtotal),
                catatan: 'Subtotal belum termasuk ongkir. Ongkir dan total dikonfirmasi admin.',
              }
            : { keranjang: [], catatan: 'Keranjang masih kosong.' },
          cart.items.length ? `keranjang ${formatRupiah(cart.subtotal)}` : 'keranjang kosong',
        );
      }
      case 'pesanan_buat': {
        const a = z
          .object({
            nama: z.string().trim().min(1).max(100),
            alamat: z.string().trim().min(1).max(500),
            catatan: z.string().trim().max(1000).optional(),
          })
          .safeParse(args);
        if (!a.success) return result({ error: 'Nama dan alamat kirim wajib diisi' }, 'data pemesan kurang');
        const lines = opts.cart.get();
        if (!lines.length) return result({ error: 'Keranjang kosong' }, 'keranjang kosong');
        if (opts.conversationId === null) {
          opts.cart.set([]);
          return result(
            { ok: true, nomor: '#UJI', catatan: 'Mode uji playground: pesanan tidak benar-benar dibuat.' },
            'pesanan uji (tidak disimpan)',
          );
        }
        try {
          const order = createOrder(
            d,
            {
              conversationId: opts.conversationId,
              customerName: a.data.nama,
              phone: '',
              address: a.data.alamat,
              note: a.data.catatan ?? '',
              items: lines,
            },
            'ai',
            'AI',
          );
          opts.cart.set([]);
          opts.onOrderCreated?.(order.id);
          return result(
            {
              ok: true,
              nomor: formatOrderNumber(order.id),
              subtotal: formatRupiah(order.subtotal),
              catatan: 'Pesanan tercatat dan menunggu konfirmasi admin untuk ongkir dan total akhir.',
            },
            `pesanan ${formatOrderNumber(order.id)} dibuat`,
          );
        } catch (err) {
          const message = err instanceof HttpError ? err.message : 'Pesanan gagal dibuat';
          return result({ error: message }, `pesanan gagal: ${message}`);
        }
      }
      default:
        return result({ error: `Tool ${name} tidak dikenal` }, `tool tidak dikenal: ${name}`);
    }
  };
}
