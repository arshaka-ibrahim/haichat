import { canTransition, type OrderStatus, orderStatusLabels } from '@haichat/shared';

// Langkah pesanan & efeknya pada stok. Murni, supaya aturan bisnis mudah diuji.

export interface StatusChange {
  from: OrderStatus;
  to: OrderStatus;
  shippingFee?: number;
  currentShippingFee: number | null;
}

/** Galat untuk pengguna, atau null bila perubahan sah. */
export function checkStatusChange(c: StatusChange): string | null {
  if (!canTransition(c.from, c.to)) {
    return `Pesanan berstatus ${orderStatusLabels[c.from]} tidak bisa diubah menjadi ${orderStatusLabels[c.to]}`;
  }
  if (c.to === 'DIKONFIRMASI' && c.shippingFee === undefined && c.currentShippingFee === null) {
    return 'Isi ongkir sebelum konfirmasi (0 bila diambil sendiri atau gratis ongkir)';
  }
  return null;
}

/**
 * Stok berkurang saat pesanan dikonfirmasi (bukan saat dicatat, supaya pesanan iseng tidak menahan stok),
 * dan kembali bila pesanan yang sudah dikonfirmasi dibatalkan.
 */
export function stockEffect(from: OrderStatus, to: OrderStatus): 'reserve' | 'release' | null {
  if (to === 'DIKONFIRMASI') return 'reserve';
  if (to === 'DIBATALKAN' && (from === 'DIKONFIRMASI' || from === 'DIBAYAR')) return 'release';
  return null;
}

export function orderTotals(items: { price: number; quantity: number }[], shippingFee: number | null) {
  const subtotal = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  return { subtotal, total: shippingFee === null ? null : subtotal + shippingFee };
}
