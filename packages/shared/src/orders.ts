import { z } from 'zod';

export const orderStatusSchema = z.enum(['BARU', 'DIKONFIRMASI', 'DIBAYAR', 'DIKIRIM', 'SELESAI', 'DIBATALKAN']);
export type OrderStatus = z.infer<typeof orderStatusSchema>;

export const orderStatusLabels: Record<OrderStatus, string> = {
  BARU: 'Baru',
  DIKONFIRMASI: 'Dikonfirmasi',
  DIBAYAR: 'Dibayar',
  DIKIRIM: 'Dikirim',
  SELESAI: 'Selesai',
  DIBATALKAN: 'Dibatalkan',
};

/**
 * Langkah pesanan yang sah (aturan emas 5: diputuskan kode, bukan model AI).
 * Dibatalkan masih boleh sampai sebelum dikirim.
 */
export const orderTransitions: Record<OrderStatus, OrderStatus[]> = {
  BARU: ['DIKONFIRMASI', 'DIBATALKAN'],
  DIKONFIRMASI: ['DIBAYAR', 'DIBATALKAN'],
  DIBAYAR: ['DIKIRIM', 'DIBATALKAN'],
  DIKIRIM: ['SELESAI'],
  SELESAI: [],
  DIBATALKAN: [],
};

export const canTransition = (from: OrderStatus, to: OrderStatus) => orderTransitions[from].includes(to);

/** Label tombol untuk langkah berikutnya. */
export const orderActionLabels: Partial<Record<OrderStatus, string>> = {
  DIKONFIRMASI: 'Konfirmasi',
  DIBAYAR: 'Tandai dibayar',
  DIKIRIM: 'Tandai dikirim',
  SELESAI: 'Selesai',
  DIBATALKAN: 'Batalkan',
};

export const orderItemSchema = z.object({
  variantId: z.number().int().nullable(),
  /** Salinan saat pesanan dibuat, supaya pesanan lama tidak berubah bila produk diubah atau dihapus. */
  productName: z.string(),
  variantLabel: z.string(),
  price: z.number().int(),
  quantity: z.number().int(),
});
export type OrderItem = z.infer<typeof orderItemSchema>;

export const orderSchema = z.object({
  id: z.number().int(),
  status: orderStatusSchema,
  conversationId: z.number().int().nullable(),
  customerName: z.string(),
  phone: z.string(),
  address: z.string(),
  note: z.string(),
  items: z.array(orderItemSchema),
  subtotal: z.number().int(),
  /** Diisi staf saat konfirmasi; null = belum ditentukan. */
  shippingFee: z.number().int().nullable(),
  total: z.number().int().nullable(),
  createdBy: z.enum(['staff', 'ai']),
  history: z.array(z.object({ status: orderStatusSchema, at: z.string(), by: z.string() })),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Order = z.infer<typeof orderSchema>;

export const MAX_ORDER_ITEMS = 50;

export const orderInputSchema = z.object({
  conversationId: z.number().int().nullable(),
  customerName: z.string().trim().min(1, 'Nama pemesan wajib diisi').max(100),
  phone: z.string().trim().max(30),
  address: z.string().trim().max(500),
  note: z.string().trim().max(1000),
  items: z
    .array(z.object({ variantId: z.number().int(), quantity: z.number().int().min(1, 'Jumlah minimal 1').max(999) }))
    .min(1, 'Pilih minimal satu produk')
    .max(MAX_ORDER_ITEMS),
});
export type OrderInput = z.infer<typeof orderInputSchema>;

/** Ubah data pemesan & catatan; hanya selama pesanan belum dikirim. */
export const orderDetailsSchema = orderInputSchema.pick({ customerName: true, phone: true, address: true, note: true });
export type OrderDetails = z.infer<typeof orderDetailsSchema>;

export const orderStatusChangeSchema = z.object({
  status: orderStatusSchema,
  /** Wajib saat konfirmasi (boleh 0 untuk ambil sendiri / gratis ongkir). */
  shippingFee: z.number().int().min(0, 'Ongkir tidak boleh negatif').optional(),
});
export type OrderStatusChange = z.infer<typeof orderStatusChangeSchema>;

export const orderSettingsSchema = z.object({ enabled: z.boolean() });
export type OrderSettings = z.infer<typeof orderSettingsSchema>;

export const formatOrderNumber = (id: number) => `#${String(id).padStart(4, '0')}`;
