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
  /** Pesan pelanggan di percakapan ini. Angka dari sini boleh disebut ulang bila sedang dibantah. */
  customerMessages?: string[];
}

export interface ValidationIssue {
  kind: 'harga' | 'persen' | 'promo' | 'produk' | 'stok';
  detail: string;
}

interface Found {
  value: number;
  index: number;
}

function amountMatches(text: string): Found[] {
  const out: Found[] = [];
  const t = text.toLowerCase();
  for (const m of t.matchAll(/rp\.?\s?(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?/g)) {
    out.push({ value: Number((m[1] ?? '').replace(/\./g, '')), index: m.index });
  }
  for (const m of t.matchAll(/(\d+(?:[.,]\d+)?)\s?(rb|ribu|k|jt|juta)\b/g)) {
    const n = Number((m[1] ?? '').replace(',', '.'));
    const unit = m[2] === 'jt' || m[2] === 'juta' ? 1_000_000 : 1_000;
    out.push({ value: Math.round(n * unit), index: m.index });
  }
  return out.filter((f) => Number.isFinite(f.value) && f.value > 0);
}

/** Membaca semua nominal Rupiah: "Rp45.000", "Rp 45000", "45rb", "45 ribu", "45k", "1,5 juta". */
export function extractAmounts(text: string): number[] {
  return amountMatches(text).map((f) => f.value);
}

function percentMatches(text: string): Found[] {
  return [...text.toLowerCase().matchAll(/(\d+(?:[.,]\d+)?)\s?(%|persen)/g)].map((m) => ({
    value: Number((m[1] ?? '').replace(',', '.')),
    index: m.index,
  }));
}

function extractPercents(text: string): number[] {
  return percentMatches(text).map((f) => f.value);
}

// Penyangkalan yang menandakan angka sedang dibantah. "maaf" dan "tanpa" sengaja tidak termasuk:
// "maaf, diskon 50% hanya untuk member" tetap klaim.
const DENIALS = ['tidak', 'tak', 'belum', 'nggak', 'ngga', 'gak', 'ga', 'enggak', 'bukan'];

/** Ada penyangkalan di klausa yang sama, tidak jauh sebelum posisi `index`. */
function deniedAt(text: string, index: number): boolean {
  const before = text.slice(0, index).toLowerCase();
  // Batas klausa: tanda baca atau baris baru. Titik di dalam angka (Rp85.000) bukan batas.
  const start = Math.max(0, ...[...before.matchAll(/[!?;,\n]|\.(?!\d)/g)].map((m) => m.index + 1));
  const words = before
    .slice(start)
    .split(/[^a-z]+/)
    .filter(Boolean)
    .slice(-6);
  return words.some((w) => DENIALS.includes(w));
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

// Klaim stok tersedia. Hanya sah bila data menyebut jumlah stok.
const STOCK_CLAIM =
  /\b(?:stok(?:nya)?\s+(?:masih\s+)?(?:tersedia|ada|ready|aman|banyak)|ready\s?stoc?k|stok\s+ready|masih\s+tersedia)\b/g;

export function validateReply(input: ValidationInput): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const evidence = [...input.toolOutputs, ...input.previousReplies].join('\n');
  const evidenceLower = evidence.toLowerCase();
  const customerText = (input.customerMessages ?? []).join('\n');
  // Angka yang tidak ada di data hanya boleh muncul bila berasal dari pelanggan dan sedang dibantah,
  // mis. "tidak ada diskon 50%". Bila disebut sebagai fakta ("iya, diskon 50%"), tetap ditolak.
  const quotedAndDenied = (found: Found, fromCustomer: Set<number>) =>
    fromCustomer.has(found.value) && deniedAt(input.reply, found.index);

  const allowedAmounts = new Set(extractAmounts(evidence));
  const customerAmounts = new Set(extractAmounts(customerText));
  const badAmounts = new Set<number>();
  for (const f of amountMatches(input.reply)) {
    if (!allowedAmounts.has(f.value) && !quotedAndDenied(f, customerAmounts)) badAmounts.add(f.value);
  }
  for (const amount of badAmounts) {
    issues.push({ kind: 'harga', detail: `Rp${amount.toLocaleString('id-ID')} tidak ada di data produk` });
  }

  const allowedPercents = new Set(extractPercents(evidence));
  const customerPercents = new Set(extractPercents(customerText));
  const badPercents = new Set<number>();
  for (const f of percentMatches(input.reply)) {
    if (!allowedPercents.has(f.value) && !quotedAndDenied(f, customerPercents)) badPercents.add(f.value);
  }
  for (const p of badPercents) issues.push({ kind: 'persen', detail: `${p}% tidak ada di data toko` });

  const stockKnown = /"stok":"tersedia \(\d+\)"/.test(evidence);
  if (!stockKnown) {
    for (const m of input.reply.toLowerCase().matchAll(STOCK_CLAIM)) {
      if (!deniedAt(input.reply, m.index)) {
        issues.push({ kind: 'stok', detail: `menyebut "${m[0]}" padahal stok produk ini tidak dicatat` });
        break;
      }
    }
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
    'Tulis ulang balasan untuk pelanggan. Pakai hanya harga, varian, dan info yang ada di hasil tool. Jangan menyebut diskon atau promo yang tidak ada di data. Bila stok tidak dicatat, katakan bisa dipesan, bukan stok tersedia. Bila perlu, panggil cari_produk lagi. Bila datanya memang tidak ada, katakan akan dicek ke admin.',
  ].join('\n');
}
