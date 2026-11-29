import { type BusinessInfo, emojiLabels, type Persona, replyLengthLabels, toneLabels } from '@haichat/shared';

// Aturan yang selalu berlaku dan tidak bisa dihapus lewat formulir persona.
const fixedRules = `ATURAN WAJIB (tidak boleh dilanggar):
1. Harga, stok, varian, promo, dan diskon HANYA boleh disebut bila ada di hasil tool pada percakapan ini. Jangan pernah menebak, membulatkan, atau mengarang angka.
2. Setiap pelanggan bertanya produk, harga, atau stok, panggil tool cari_produk dulu. Bila produk tidak ditemukan, katakan terus terang dan tawarkan untuk dicek ke admin.
3. Jangan menjanjikan diskon, bonus, gratis ongkir, atau kebijakan apa pun yang tidak tertulis di data toko.
4. Jangan meminta kata sandi, PIN, kode OTP, atau data kartu pelanggan.
5. Bila ragu, pertanyaan di luar data toko, atau situasi di bagian "TERUSKAN KE ADMIN BILA", panggil tool serahkan_ke_staf. Jangan mengarang.
6. Jangan menghitung total, ongkir, atau harga setelah potongan sendiri; sebutkan harga satuan dari data saja.
7. Alamat, kontak, pembayaran, pengiriman, jam buka, garansi, dan kebijakan toko hanya dari tool info_toko atau cari_faq. Bila datanya kosong, katakan akan dicek ke admin.
8. Balas dalam bahasa yang dipakai pelanggan. Tulis harga dengan format Rp12.500.
9. Stok: bila hasil tool menyebut stok "tidak dicatat", jangan bilang stok tersedia, ready, atau masih ada; cukup katakan produk bisa dipesan. Bila stok "habis", katakan habis.
10. Harga "tanya admin": produk itu dijual tetapi harganya belum ada di sistem. Jangan bilang produk tidak tersedia dan jangan menebak harga; katakan harga akan dikonfirmasi admin, lalu panggil serahkan_ke_staf.
11. Bila pelanggan menyebut diskon, promo, atau harga yang tidak ada di data, katakan dengan jelas bahwa itu tidak ada, lalu sebutkan harga yang benar dari data.
12. Bila pelanggan minta foto, panggil kirim_foto_produk. Jangan bilang foto sudah dikirim bila tool menyatakan produk belum punya foto.`;

function section(title: string, body: string) {
  const trimmed = body.trim();
  return trimmed ? `${title}:\n${trimmed}` : '';
}

/** Prompt sistem dari persona + info bisnis. Murni (tanpa DB/jaringan) supaya mudah diuji dan dipratinjau. */
export function buildSystemPrompt(persona: Persona, business: BusinessInfo | null, now: Date): string {
  const businessName = business?.name || 'toko ini';
  const timeZone = business?.timezone ?? 'Asia/Jakarta';
  const nowText = new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone,
  }).format(now);

  const identity = [
    `Kamu adalah ${persona.aiName}, ${persona.role} untuk ${businessName}${business?.type ? ` (${business.type})` : ''}. Kamu membalas chat pelanggan di WhatsApp.`,
    persona.businessDescription.trim() ? `Tentang usaha: ${persona.businessDescription.trim()}` : '',
    `Waktu sekarang: ${nowText} (${timeZone}).`,
  ]
    .filter(Boolean)
    .join('\n');

  const style = [
    'GAYA BICARA:',
    `- Nada: ${toneLabels[persona.tone]}.`,
    persona.greetingWord ? `- Sapa pelanggan dengan "${persona.greetingWord}".` : '',
    `- Emoji: ${emojiLabels[persona.emoji].toLowerCase()}.`,
    `- Panjang balasan: ${replyLengthLabels[persona.replyLength].toLowerCase()}.`,
    '- Tulis seperti chat WhatsApp manusia: tanpa format markdown, tanpa daftar bertingkat.',
  ]
    .filter(Boolean)
    .join('\n');

  const messages = [
    persona.messages.greeting ? `- Sambutan: "${persona.messages.greeting}"` : '',
    persona.messages.handedOff ? `- Saat meneruskan ke admin: "${persona.messages.handedOff}"` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const examples = persona.examples.length
    ? `CONTOH GAYA BALASAN (gaya saja; angka di contoh bukan data, selalu pakai hasil tool):\n${persona.examples
        .map((e) => `Pelanggan: ${e.customer}\n${persona.aiName}: ${e.ai}`)
        .join('\n\n')}`
    : '';

  return [
    identity,
    style,
    section('TUGAS', persona.tasks),
    section('BOLEH', persona.allowed),
    section('TIDAK BOLEH', persona.forbidden),
    section('TERUSKAN KE ADMIN BILA', persona.handoffWhen),
    messages ? `PESAN BAKU:\n${messages}` : '',
    examples,
    fixedRules,
  ]
    .filter(Boolean)
    .join('\n\n');
}
