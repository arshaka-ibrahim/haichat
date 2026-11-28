import { describe, expect, it } from 'vitest';
import { extractAmounts, type ValidationInput, validateReply } from '../src/domain/validator.js';

const toolOutput = JSON.stringify({
  produk: [
    {
      nama: 'Kaos Polos Katun Ceria',
      varian: [
        { varian: 'M', harga: 'Rp45.000', stok: 'tersedia (12)' },
        { varian: 'XL', harga: 'Rp50.000', stok: 'habis' },
      ],
    },
  ],
});
const base: Omit<ValidationInput, 'reply'> = {
  toolOutputs: [toolOutput],
  previousReplies: [],
  catalogNames: ['Kaos Polos Katun Ceria', 'Celana Jogger Santai'],
};
const check = (reply: string, extra: Partial<typeof base> = {}) => validateReply({ ...base, ...extra, reply });

describe('membaca nominal', () => {
  it.each([
    ['Harganya Rp45.000 Kak', [45_000]],
    ['cuma 45rb aja', [45_000]],
    ['45 ribu', [45_000]],
    ['jadi 1,5 juta', [1_500_000]],
    ['Rp 1.250.000,00', [1_250_000]],
    ['ukuran 28 dan 29', []],
  ])('%s', (text, expected) => {
    expect(extractAmounts(text)).toEqual(expected);
  });
});

describe('validator anti-halusinasi', () => {
  it('meloloskan harga yang ada di hasil tool, dalam format apa pun', () => {
    expect(check('Kaos Polos Katun Ceria ukuran M Rp45.000 Kak, XL 50rb tapi lagi habis.')).toEqual([]);
  });

  it('menolak harga karangan', () => {
    expect(check('Kaos Polos Katun Ceria cuma Rp40.000 Kak!')).toEqual([
      { kind: 'harga', detail: 'Rp40.000 tidak ada di data produk' },
    ]);
  });

  it('menolak diskon dan persen yang tidak ada di data', () => {
    const issues = check('Lagi ada diskon 20% Kak, jadi Rp36.000 saja.');
    expect(issues.map((i) => i.kind).sort()).toEqual(['harga', 'persen', 'promo']);
  });

  it('meloloskan penyangkalan promo', () => {
    expect(check('Maaf Kak, saat ini tidak ada diskon. Harganya tetap Rp45.000.')).toEqual([]);
    expect(check('Belum ada promo gratis ongkir ya Kak.')).toEqual([]);
  });

  it('menolak gratis ongkir & cashback yang dijanjikan', () => {
    expect(check('Beli 2 dapat gratis ongkir Kak 😊').map((i) => i.kind)).toEqual(['promo']);
    expect(check('Ada cashback lho Kak').map((i) => i.kind)).toEqual(['promo']);
  });

  it('menolak total hitungan sendiri yang tidak ada di data', () => {
    expect(check('Ambil 2 jadi Rp90.000 ya Kak').map((i) => i.kind)).toEqual(['harga']);
  });

  it('menolak produk katalog yang disebut tanpa dicari', () => {
    expect(check('Celana Jogger Santai juga bagus Kak').map((i) => i.kind)).toEqual(['produk']);
  });

  it('harga dari balasan sebelumnya yang sudah lolos boleh diulang', () => {
    expect(
      check('Iya Kak, yang tadi Rp75.000.', { toolOutputs: [], previousReplies: ['Celana Jogger Santai Rp75.000'] }),
    ).toEqual([]);
  });

  it('promo yang memang ada di data toko diloloskan', () => {
    const promoTool = JSON.stringify({ catatan: 'Promo: diskon 10% untuk pembelian pertama' });
    expect(check('Ada diskon 10% untuk pembelian pertama Kak.', { toolOutputs: [promoTool] })).toEqual([]);
  });

  it('balasan tanpa angka & promo selalu lolos', () => {
    expect(check('Halo Kak, ada yang bisa dibantu?', { toolOutputs: [] })).toEqual([]);
  });
});
