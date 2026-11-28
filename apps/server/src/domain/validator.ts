// Pemeriksa balasan AI sebelum dikirim (aturan emas 1): angka harga, persentase, promo, dan nama produk di balasan
// harus berasal dari data. Murni: hanya membandingkan teks, tanpa DB atau LLM.

export interface ValidationInput {
  reply: string;
  /** Hasil tool pada giliran ini (JSON mentah). */
  toolOutputs: string[];
  /** Balasan AI sebelumnya di percakapan yang sama (sudah lolos validasi saat dikirim). */
  previousReplies: string[];
  /** Semua nama produk di katalog, untuk mendeteksi produk yang disebut tanpa dicari dulu. */
  catalogNames: string[];
}

export interface ValidationIssue {
  kind: 'harga' | 'persen' | 'promo' | 'produk';
  detail: string;
}

/** Membaca semua nominal Rupiah: "Rp45.000", "Rp 45000", "45rb", "45 ribu", "45k", "1,5 juta". */
export function extractAmounts(text: string): number[] {
  const out: number[] = [];
  const t = text.toLowerCase();
  for (const m of t.matchAll(/rp\.?\s?(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?/g)) {
    out.push(Number((m[1] ?? '').replace(/\./g, '')));
  }
  for (const m of t.matchAll(/(\d+(?:[.,]\d+)?)\s?(rb|ribu|k|jt|juta)\b/g)) {
    const n = Number((m[1] ?? '').replace(',', '.'));
    const unit = m[2] === 'jt' || m[2] === 'juta' ? 1_000_000 : 1_000;
    out.push(Math.round(n * unit));
  }
  return out.filter((n) => Number.isFinite(n) && n > 0);
}

function extractPercents(text: string): number[] {
  return [...text.toLowerCase().matchAll(/(\d+(?:[.,]\d+)?)\s?(%|persen)/g)].map((m) =>
    Number((m[1] ?? '').replace(',', '.')),
  );
}

const PROMO_WORDS = [
  'diskon',
  'promo',
  'potongan harga',
  'potongan',
  'cashback',
  'gratis ongkir',
  'free ongkir',
  'voucher',
  'bonus',
  'buy 1 get 1',
];
const NEGATIONS = ['tidak', 'tak', 'belum', 'nggak', 'ngga', 'gak', 'ga', 'enggak', 'bukan', 'tanpa', 'maaf'];

/** Kata promo yang disebut secara positif (bukan "tidak ada diskon"). */
function positivePromoWords(text: string): string[] {
  const t = text.toLowerCase();
  const found: string[] = [];
  for (const word of PROMO_WORDS) {
    let idx = t.indexOf(word);
    while (idx !== -1) {
      // Lihat ±4 kata sebelum kata promo untuk menangkap penyangkalan.
      const before = t
        .slice(Math.max(0, idx - 40), idx)
        .split(/[^a-z]+/)
        .filter(Boolean)
        .slice(-4);
      if (!before.some((w) => NEGATIONS.includes(w))) {
        found.push(word);
        break;
      }
      idx = t.indexOf(word, idx + word.length);
    }
  }
  // "potongan harga" juga cocok dengan "potongan"; cukup laporkan sekali.
  return found.filter((w) => !(w === 'potongan' && found.includes('potongan harga')));
}

export function validateReply(input: ValidationInput): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const evidence = [...input.toolOutputs, ...input.previousReplies].join('\n');
  const evidenceLower = evidence.toLowerCase();
  const allowedAmounts = new Set(extractAmounts(evidence));

  for (const amount of new Set(extractAmounts(input.reply))) {
    if (!allowedAmounts.has(amount)) {
      issues.push({
        kind: 'harga',
        detail: `Rp${amount.toLocaleString('id-ID')} tidak ada di data produk`,
      });
    }
  }

  const allowedPercents = new Set(extractPercents(evidence));
  for (const p of new Set(extractPercents(input.reply))) {
    if (!allowedPercents.has(p)) issues.push({ kind: 'persen', detail: `${p}% tidak ada di data toko` });
  }

  for (const word of positivePromoWords(input.reply)) {
    if (!evidenceLower.includes(word)) {
      issues.push({ kind: 'promo', detail: `menyebut "${word}" padahal tidak ada di data toko` });
    }
  }

  const replyLower = input.reply.toLowerCase();
  for (const name of input.catalogNames) {
    const n = name.toLowerCase();
    if (n.length >= 4 && replyLower.includes(n) && !evidenceLower.includes(n)) {
      issues.push({ kind: 'produk', detail: `menyebut "${name}" tanpa mencari datanya dulu` });
    }
  }
  return issues;
}

/** Umpan balik untuk model saat balasannya ditolak, supaya menulis ulang hanya dari data. */
export function rewriteInstruction(issues: ValidationIssue[]): string {
  return [
    'PEMERIKSA MENOLAK BALASANMU karena:',
    ...issues.map((i) => `- ${i.detail}`),
    'Tulis ulang balasan untuk pelanggan. Pakai hanya harga, varian, dan info yang ada di hasil tool. Jangan menyebut diskon atau promo yang tidak ada di data. Bila perlu, panggil cari_produk lagi. Bila datanya memang tidak ada, katakan akan dicek ke admin.',
  ].join('\n');
}
