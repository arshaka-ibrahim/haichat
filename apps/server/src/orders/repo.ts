import {
  type Order,
  type OrderDetails,
  type OrderInput,
  type OrderStatus,
  type OrderStatusChange,
  variantLabel,
} from '@haichat/shared';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { orderItems, orders, products, variants } from '../db/schema.js';
import { checkStatusChange, orderTotals, stockEffect } from '../domain/order-state.js';
import { HttpError } from '../http.js';

const now = () => new Date().toISOString();

function toOrder(d: Db, row: typeof orders.$inferSelect): Order {
  const items = d.db.select().from(orderItems).where(eq(orderItems.orderId, row.id)).orderBy(orderItems.id).all();
  return {
    id: row.id,
    status: row.status,
    conversationId: row.conversationId,
    customerName: row.customerName,
    phone: row.phone,
    address: row.address,
    note: row.note,
    items: items.map((i) => ({
      variantId: i.variantId,
      productName: i.productName,
      variantLabel: i.variantLabel,
      price: i.price,
      quantity: i.quantity,
    })),
    subtotal: row.subtotal,
    shippingFee: row.shippingFee,
    total: orderTotals([{ price: row.subtotal, quantity: 1 }], row.shippingFee).total,
    createdBy: row.createdBy,
    history: row.history,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function getOrder(d: Db, id: number): Order {
  const row = d.db.select().from(orders).where(eq(orders.id, id)).get();
  if (!row) throw new HttpError(404, 'Pesanan tidak ditemukan');
  return toOrder(d, row);
}

export function listOrders(d: Db, opts: { status?: OrderStatus; conversationId?: number } = {}): Order[] {
  const conds = [
    opts.status ? eq(orders.status, opts.status) : undefined,
    opts.conversationId ? eq(orders.conversationId, opts.conversationId) : undefined,
  ].filter((c) => c !== undefined);
  return d.db
    .select()
    .from(orders)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(orders.id))
    .limit(300)
    .all()
    .map((r) => toOrder(d, r));
}

/**
 * Catat pesanan baru dari varian yang dipilih. Harga diambil dari katalog saat ini (bukan dari input),
 * dan hanya varian aktif dari produk aktif yang boleh dipesan.
 */
export function createOrder(d: Db, input: OrderInput, createdBy: 'staff' | 'ai', by: string): Order {
  const ids = [...new Set(input.items.map((i) => i.variantId))];
  const rows = d.db
    .select({ variant: variants, productName: products.name, productStatus: products.status })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(inArray(variants.id, ids))
    .all();
  const byId = new Map(rows.map((r) => [r.variant.id, r]));
  const lines = input.items.map((item) => {
    const r = byId.get(item.variantId);
    if (!r) throw new HttpError(400, 'Ada produk yang sudah tidak ada di katalog');
    if (r.productStatus !== 'active' || !r.variant.active) {
      throw new HttpError(400, `${r.productName} sedang tidak dijual`);
    }
    if (r.variant.price === null) {
      throw new HttpError(400, `Harga ${r.productName} belum diisi. Isi harganya dulu di halaman produk.`);
    }
    return {
      variantId: r.variant.id,
      productName: r.productName,
      variantLabel: variantLabel(r.variant.optionValues),
      price: r.variant.price,
      quantity: item.quantity,
    };
  });
  const t = now();
  const id = d.sqlite.transaction(() => {
    const order = d.db
      .insert(orders)
      .values({
        status: 'BARU',
        conversationId: input.conversationId,
        customerName: input.customerName,
        phone: input.phone,
        address: input.address,
        note: input.note,
        subtotal: orderTotals(lines, null).subtotal,
        shippingFee: null,
        createdBy,
        history: [{ status: 'BARU', at: t, by }],
        createdAt: t,
        updatedAt: t,
      })
      .returning({ id: orders.id })
      .get();
    for (const line of lines)
      d.db
        .insert(orderItems)
        .values({ ...line, orderId: order.id })
        .run();
    return order.id;
  })();
  return getOrder(d, id);
}

export function updateOrderDetails(d: Db, id: number, details: OrderDetails): Order {
  const current = getOrder(d, id);
  if (['DIKIRIM', 'SELESAI', 'DIBATALKAN'].includes(current.status)) {
    throw new HttpError(409, 'Data pesanan yang sudah dikirim atau dibatalkan tidak bisa diubah');
  }
  d.db
    .update(orders)
    .set({ ...details, updatedAt: now() })
    .where(eq(orders.id, id))
    .run();
  return getOrder(d, id);
}

/** Ubah status sesuai langkah yang sah, sekaligus menyesuaikan stok varian yang dilacak. */
export function changeOrderStatus(d: Db, id: number, change: OrderStatusChange, by: string): Order {
  return d.sqlite.transaction(() => {
    const current = getOrder(d, id);
    const problem = checkStatusChange({
      from: current.status,
      to: change.status,
      shippingFee: change.shippingFee,
      currentShippingFee: current.shippingFee,
    });
    if (problem) throw new HttpError(409, problem);

    const effect = stockEffect(current.status, change.status);
    const tracked = current.items.filter((i) => i.variantId !== null);
    if (effect === 'reserve') {
      for (const item of tracked) {
        const v = d.db
          .select()
          .from(variants)
          .where(eq(variants.id, item.variantId as number))
          .get();
        if (v && v.stock !== null && v.stock < item.quantity) {
          throw new HttpError(
            409,
            `Stok ${item.productName} ${item.variantLabel} tinggal ${v.stock}`.replace(/\s+/g, ' '),
          );
        }
      }
    }
    if (effect) {
      const sign = effect === 'reserve' ? -1 : 1;
      for (const item of tracked) {
        d.db
          .update(variants)
          .set({ stock: sql`${variants.stock} + ${sign * item.quantity}` })
          .where(and(eq(variants.id, item.variantId as number), sql`${variants.stock} is not null`))
          .run();
      }
    }

    const t = now();
    d.db
      .update(orders)
      .set({
        status: change.status,
        ...(change.shippingFee !== undefined ? { shippingFee: change.shippingFee } : {}),
        history: [...current.history, { status: change.status, at: t, by }],
        updatedAt: t,
      })
      .where(eq(orders.id, id))
      .run();
    return getOrder(d, id);
  })();
}
