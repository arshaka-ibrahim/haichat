// Pemicu wajib: situasi yang langsung diteruskan ke staf tanpa menunggu keputusan model. Daftar sengaja sempit
// (lebih baik model yang memutuskan lewat tool serahkan_ke_staf daripada salah tangkap kata).

const rules: { reason: string; pattern: RegExp }[] = [
  {
    reason: 'Pelanggan minta refund, retur, atau tukar barang',
    pattern: /\b(refund|retur|uang\s*(saya\s*)?kembali|(balikin|kembalikan)\s+uang|tukar\s+barang)\b/i,
  },
  {
    reason: 'Pelanggan komplain',
    pattern:
      /\b(kecewa|komplain|complain|penipu|nipu|barang(nya)?\s+(rusak|cacat)|(tidak|gak|ga|nggak)\s+sesuai\s+(pesanan|foto|gambar))\b/i,
  },
  {
    reason: 'Pelanggan ingin bicara dengan orang',
    pattern: /\b(admin|orang\s+asli|manusia|cs\s+asli|cs\s+manusia|bukan\s+bot)\b/i,
  },
  {
    reason: 'Pertanyaan grosir atau jumlah besar',
    pattern: /\b(grosir|reseller|borongan|partai\s+besar)\b|\b([5-9]\d|\d{3,})\s?(pcs|lusin|kodi|potong|buah)\b/i,
  },
];

const COMPLAINT_REASON =
  /\b(refund|retur|komplain|complain|keluhan|kecewa|marah|rusak|cacat|tidak\s+sesuai|uang\s+kembali|tukar\s+barang|penipu)/i;

/** Alasan handoff (dari pemicu wajib atau dari model) yang menyangkut komplain atau refund. */
export function isComplaintReason(reason: string): boolean {
  return COMPLAINT_REASON.test(reason);
}

/** Alasan handoff bila pesan pelanggan memenuhi pemicu wajib, atau null. */
export function detectMandatoryHandoff(text: string): string | null {
  return rules.find((r) => r.pattern.test(text))?.reason ?? null;
}
