import { describe, expect, it } from 'vitest';
import { detectMandatoryHandoff, isComplaintReason } from '../src/domain/handoff-triggers.js';
import { humanize, splitBubbles } from '../src/domain/humanizer.js';
import { askPriceProducts, respond } from '../src/domain/respond.js';
import { askPriceMessage } from '../src/engine/answer.js';
import { type ChatRequest, type ChatResponse, type LlmClient, textOf } from '../src/llm/types.js';

const kaosTool = JSON.stringify({
  produk: [{ nama: 'Kaos Polos Katun Ceria', varian: [{ varian: 'M', harga: 'Rp45.000', stok: 'tersedia (12)' }] }],
});

/** Model tiruan: panggilan pertama selalu mencari produk, panggilan berikutnya mengikuti daftar jawaban. */
function model(replies: string[]) {
  const requests: ChatRequest[] = [];
  let reply = 0;
  const client: LlmClient = {
    async chat(req) {
      requests.push(structuredClone({ ...req, signal: undefined }));
      const last = req.messages.at(-1);
      const base: ChatResponse = { content: null, toolCalls: [], usage: null, model: 'tiruan' };
      if (last?.role !== 'tool' && req.tools) {
        return {
          ...base,
          toolCalls: [{ id: `c${requests.length}`, name: 'cari_produk', arguments: '{"kata":"kaos"}' }],
        };
      }
      return { ...base, content: replies[reply++] ?? '' };
    },
    async listModels() {
      return [];
    },
  };
  return { client, requests };
}

function run(client: LlmClient, text: string, extra: { complaintMessage?: string } = {}) {
  return respond({
    ...extra,
    client,
    systemPrompt: 'sistem',
    history: [{ role: 'user', content: text }],
    tools: [{ name: 'cari_produk', description: '', parameters: {} }],
    executeTool: () => ({ content: kaosTool, summary: '1 produk' }),
    catalogNames: ['Kaos Polos Katun Ceria'],
    handedOffMessage: 'Saya teruskan ke admin ya Kak.',
    random: () => 0,
  });
}

describe('respond', () => {
  it('balasan yang sesuai data langsung dikirim, dipecah jadi bubble', async () => {
    const { client } = model(['Kaos Polos Katun Ceria ukuran M Rp45.000 Kak.']);
    const r = await run(client, 'harga kaos?');
    expect(r.outcome).toBe('reply');
    if (r.outcome !== 'reply') return;
    expect(r.bubbles.map((b) => b.text)).toEqual(['Kaos Polos Katun Ceria ukuran M Rp45.000 Kak.']);
    expect(r.readMs).toBe(1_000);
    expect(r.attempts).toEqual([]);
  });

  it('diskon karangan ditolak, model menulis ulang tanpa diskon', async () => {
    const { client, requests } = model([
      'Lagi diskon 20% Kak, jadi cuma Rp36.000!',
      'Maaf Kak, saat ini tidak ada diskon. Harganya Rp45.000.',
    ]);
    const r = await run(client, 'ada diskon nggak kak?');
    expect(r.outcome).toBe('reply');
    expect(r.reply).toBe('Maaf Kak, saat ini tidak ada diskon. Harganya Rp45.000.');
    expect(r.attempts).toHaveLength(1);
    expect(r.attempts[0]?.issues.map((i) => i.kind).sort()).toEqual(['harga', 'persen', 'promo']);
    // Model menerima umpan balik pemeriksa sebelum menulis ulang.
    const feedback = requests
      .flatMap((q) => q.messages)
      .find((m) => m.role === 'user' && textOf(m.content).includes('PEMERIKSA'));
    expect(feedback).toBeDefined();
  });

  it('dua kali mengarang harga: chat diserahkan ke staf dengan pesan baku', async () => {
    const { client } = model(['Cuma Rp40.000 Kak', 'Oke Rp39.000 deh Kak']);
    const r = await run(client, 'harga kaos?');
    expect(r.outcome).toBe('handoff');
    if (r.outcome !== 'handoff') return;
    expect(r.reply).toBe('Saya teruskan ke admin ya Kak.');
    expect(r.reason).toContain('ditolak pemeriksa dua kali');
    expect(r.attempts).toHaveLength(2);
  });

  it('pemicu wajib langsung diserahkan tanpa memanggil model', async () => {
    const { client, requests } = model(['tidak dipakai']);
    const r = await run(client, 'Barangnya rusak, saya mau refund!');
    expect(r.outcome).toBe('handoff');
    expect(requests).toHaveLength(0);
  });

  it('model bisa menyerahkan chat lewat tool serahkan_ke_staf', async () => {
    const client: LlmClient = {
      async chat(req) {
        const handedOff = req.messages.some((m) => m.role === 'tool');
        return {
          content: handedOff ? 'Saya teruskan ya' : null,
          toolCalls: handedOff
            ? []
            : [{ id: 'h', name: 'serahkan_ke_staf', arguments: '{"alasan":"tanya alamat gudang"}' }],
          usage: null,
          model: 'tiruan',
        };
      },
      async listModels() {
        return [];
      },
    };
    const r = await run(client, 'alamat gudangnya di mana?');
    expect(r.outcome).toBe('handoff');
    if (r.outcome === 'handoff') expect(r.reason).toBe('tanya alamat gudang');
  });
});

describe('harga tanya admin', () => {
  const brownies = JSON.stringify({
    produk: [{ nama: 'Fudgy Brownies', varian: [{ harga: 'tanya admin' }], catatan_harga: 'jangan menebak harga' }],
  });
  // Model mencari produk dulu, lalu menyerahkan ke staf dengan alasan yang diberikan.
  const searchThenHandoff = (alasan: string): LlmClient => ({
    async chat(req) {
      const tools = req.messages.filter((m) => m.role === 'tool').length;
      const base = { content: null, usage: null, model: 'tiruan' };
      if (tools === 0)
        return { ...base, toolCalls: [{ id: 's', name: 'cari_produk', arguments: '{"kata":"brownies"}' }] };
      if (tools === 1)
        return { ...base, toolCalls: [{ id: 'h', name: 'serahkan_ke_staf', arguments: JSON.stringify({ alasan }) }] };
      return { ...base, content: 'ok', toolCalls: [] };
    },
    async listModels() {
      return [];
    },
  });
  const ask = (client: LlmClient) =>
    respond({
      client,
      systemPrompt: 'sistem',
      history: [{ role: 'user', content: 'fudgy brownies berapa?' }],
      tools: [{ name: 'cari_produk', description: '', parameters: {} }],
      executeTool: () => ({ content: brownies, summary: '1 produk' }),
      catalogNames: ['Fudgy Brownies'],
      handedOffMessage: 'Saya teruskan ke admin ya Kak.',
      askPriceMessage: (p) => askPriceMessage(p, 'Kak'),
    });

  it('pelanggan diberi tahu produknya ada dan harga dikonfirmasi admin', async () => {
    const r = await ask(searchThenHandoff('Fudgy Brownies berstatus harga tanya admin'));
    expect(r.outcome).toBe('handoff');
    expect(r.reply).toBe('Fudgy Brownies ada, Kak. Harganya dikonfirmasi admin dulu ya, mohon ditunggu sebentar.');
  });

  it('alasan lain tetap memakai pesan serah biasa', async () => {
    const r = await ask(searchThenHandoff('Pelanggan ingin bicara dengan orang'));
    expect(r.reply).toBe('Saya teruskan ke admin ya Kak.');
  });

  it('nama produk diambil dari hasil tool, bukan dari model', () => {
    expect(askPriceProducts([brownies, JSON.stringify({ produk: [{ nama: 'Nastar', varian: [] }] })])).toEqual([
      'Fudgy Brownies',
    ]);
    expect(askPriceMessage(['A', 'B'], '')).toBe(
      'A dan B tersedia. Harganya dikonfirmasi admin dulu ya, mohon ditunggu sebentar.',
    );
  });
});

describe('pesan serah ke staf per alasan', () => {
  const complaintMessage = 'Mohon maaf atas ketidaknyamanannya, Kak.';
  const handoffBy = (alasan: string): LlmClient => ({
    async chat(req) {
      const done = req.messages.some((m) => m.role === 'tool');
      return {
        content: done ? 'ok' : null,
        toolCalls: done ? [] : [{ id: 'h', name: 'serahkan_ke_staf', arguments: JSON.stringify({ alasan }) }],
        usage: null,
        model: 'tiruan',
      };
    },
    async listModels() {
      return [];
    },
  });

  it('refund atau komplain memakai pesan permintaan maaf', async () => {
    const mandatory = await run(model([]).client, 'Barangnya rusak, saya mau refund!', { complaintMessage });
    expect(mandatory.reply).toBe(complaintMessage);
    const byModel = await run(handoffBy('Pelanggan kecewa, kue datang hancur'), 'kuenya hancur', { complaintMessage });
    expect(byModel.reply).toBe(complaintMessage);
  });

  it('alasan lain tetap memakai pesan serah biasa', async () => {
    const grosir = await run(model([]).client, 'mau ambil 100 pcs buat reseller', { complaintMessage });
    expect(grosir.reply).toBe('Saya teruskan ke admin ya Kak.');
    const tanpaPesan = await run(model([]).client, 'saya mau refund');
    expect(tanpaPesan.reply).toBe('Saya teruskan ke admin ya Kak.');
  });

  it.each([
    ['Pelanggan minta refund, retur, atau tukar barang', true],
    ['Pelanggan komplain', true],
    ['barang tidak sesuai foto', true],
    ['Pertanyaan grosir atau jumlah besar', false],
    ['harga tanya admin', false],
  ])('%s → komplain: %s', (reason, expected) => {
    expect(isComplaintReason(reason)).toBe(expected);
  });
});

describe('pemicu handoff wajib', () => {
  it.each([
    ['saya mau refund', true],
    ['kecewa banget barangnya', true],
    ['bisa ngobrol sama admin?', true],
    ['mau ambil 100 pcs buat reseller', true],
    ['kaos ini mudah rusak nggak kak?', false],
    ['ukuran L ada?', false],
    ['beli 2 pcs ya', false],
  ])('%s → %s', (text, expected) => {
    expect(detectMandatoryHandoff(text) !== null).toBe(expected);
  });
});

describe('humanizer', () => {
  it('memecah paragraf menjadi maksimal 3 bubble', () => {
    expect(splitBubbles('Halo Kak.\n\nAda.\n\nUkuran M.\n\nMau pesan?')).toEqual([
      'Halo Kak.',
      'Ada.',
      'Ukuran M.\n\nMau pesan?',
    ]);
  });

  it('paragraf panjang dipecah di akhir kalimat', () => {
    const long = `${'Kaos ini bahan katun combed yang adem dan nyaman dipakai seharian. '.repeat(2)}Ukuran M masih ada Kak. Mau warna apa?`;
    expect(splitBubbles(long)).toHaveLength(2);
  });

  // Kasus nyata: "Rp140." dianggap akhir kalimat dan potongan sebelumnya hilang di WhatsApp.
  const bantahan =
    'Mohon maaf Kak, saat ini tidak ada promo diskon ya. Untuk Puding Ulang Tahun Besar · Full buah harganya Rp140.000 dan produknya bisa dipesan, apakah berminat Kak? 😊';
  const words = (t: string) => t.replace(/\s+/g, ' ').trim();

  it('tidak pernah membuang teks, termasuk harga di atas Rp100.000', () => {
    for (const text of [
      bantahan,
      'Kastengel 800 ml Rp125.000 dan bisa dipesan ya Kak. Untuk Nastar toples 1000 ml harganya Rp85.000. Mau pesan yang mana Kak? Bisa juga dicampur.',
      'Harga Rp1.250.000,00 sudah termasuk kotak. Berat 1.5 kg. Ada lagi yang bisa dibantu Kak?! Terima kasih ya Kak, ditunggu pesanannya.',
      `${'Kalimat tanpa titik yang panjang sekali '.repeat(6)}Rp140.000`,
    ]) {
      const bubbles = splitBubbles(text);
      expect(words(bubbles.join(' '))).toBe(words(text));
    }
  });

  it('harga tidak terpotong dan emoji tidak jadi bubble sendiri', () => {
    const bubbles = splitBubbles(bantahan);
    expect(bubbles.some((b) => b.includes('Rp140.000'))).toBe(true);
    expect(bubbles.every((b) => /[\p{L}\p{N}]/u.test(b))).toBe(true);
    expect(bubbles.at(-1)?.endsWith('😊')).toBe(true);
    expect(splitBubbles('Siap Kak, ditunggu ya.\n\n🙏')).toEqual(['Siap Kak, ditunggu ya.\n\n🙏']);
  });

  it('jeda mengetik mengikuti panjang teks, 1-8 detik', () => {
    const { bubbles } = humanize(`pendek\n\n${'x'.repeat(1000)}`, { random: () => 0.5 });
    expect(bubbles.map((b) => b.typingMs)).toEqual([1_000, 8_000]);
  });
});

describe('foto dari tool', () => {
  it('foto dari kirim_foto_produk ikut di balasan; tidak ikut bila chat diserahkan', async () => {
    const client = (finalTool: string | null): LlmClient => ({
      async chat(req) {
        const tools = req.messages.filter((m) => m.role === 'tool').length;
        const base = { content: null, usage: null, model: 'tiruan' };
        if (tools === 0) return { ...base, toolCalls: [{ id: 'f', name: 'kirim_foto_produk', arguments: '{"id":1}' }] };
        if (tools === 1 && finalTool)
          return { ...base, toolCalls: [{ id: 'h', name: finalTool, arguments: '{"alasan":"minta orang"}' }] };
        return { ...base, content: 'Ini fotonya Kak', toolCalls: [] };
      },
      async listModels() {
        return [];
      },
    });
    const ask = (c: LlmClient) =>
      respond({
        client: c,
        systemPrompt: 'sistem',
        history: [{ role: 'user', content: 'ada fotonya?' }],
        tools: [{ name: 'kirim_foto_produk', description: '', parameters: {} }],
        executeTool: () => ({ content: '{"ok":true}', summary: 'foto', images: ['x.jpg', 'x.jpg', 'y.jpg'] }),
        catalogNames: [],
        handedOffMessage: 'Saya teruskan ke admin ya Kak.',
        random: () => 0,
      });
    const ok = await ask(client(null));
    expect(ok.outcome === 'reply' && ok.images).toEqual(['x.jpg', 'y.jpg']);
    const handed = await ask(client('serahkan_ke_staf'));
    expect(handed.outcome).toBe('handoff');
    expect('images' in handed).toBe(false);
  });
});
