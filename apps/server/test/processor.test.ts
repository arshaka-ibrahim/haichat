import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ChannelAdapter, InboundMessage } from '../src/channel/types.js';
import { ConversationProcessor, type Generate } from '../src/conversations/processor.js';
import { ensureConversation, getConversation, recentMessages, unhandledInbound } from '../src/conversations/repo.js';
import { type Db, openDb } from '../src/db/client.js';
import { users } from '../src/db/schema.js';
import type { EngineResult } from '../src/domain/respond.js';
import type { ChatMessage } from '../src/llm/types.js';
import { MediaStore } from '../src/media/store.js';
import { type AiActivity, EventBus } from '../src/realtime/events.js';
import { setSetting } from '../src/settings.js';

const CHAT = '6281200000001@s.whatsapp.net';

/** Adapter tiruan: mencatat kiriman, bisa dibuat gagal, dan bisa menjalankan aksi di tengah pengiriman. */
class FakeAdapter implements ChannelAdapter {
  sent: { chatId: string; text: string; messageId: string }[] = [];
  read: string[] = [];
  fail = false;
  onSend?: (text: string) => Promise<void> | void;
  async sendText(chatId: string, text: string, opts: { messageId: string }) {
    await this.onSend?.(text);
    if (this.fail) throw new Error('putus');
    this.sent.push({ chatId, text, messageId: opts.messageId });
  }
  images: { chatId: string; caption: string; bytes: number }[] = [];
  async sendImage(chatId: string, image: { bytes: Uint8Array; caption: string }, opts: { messageId: string }) {
    await this.onSend?.(image.caption);
    if (this.fail) throw new Error('putus');
    this.images.push({ chatId, caption: image.caption, bytes: image.bytes.byteLength });
    this.sent.push({ chatId, text: `[gambar] ${image.caption}`, messageId: opts.messageId });
  }
  async markRead(_chatId: string, ids: string[]) {
    this.read.push(...ids);
  }
  async setTyping() {}
  status() {
    return { state: 'connected' as const };
  }
}

function reply(...bubbles: string[]): EngineResult {
  return {
    outcome: 'reply',
    reply: bubbles.join('\n\n'),
    readMs: 0,
    bubbles: bubbles.map((text) => ({ text, typingMs: 0 })),
    trace: [],
    attempts: [],
    usage: null,
    model: 'tiruan',
  };
}

let db: Db;
let adapter: FakeAdapter;
let events: EventBus;
let generated: ChatMessage[][];
let generate: Generate;
let processor: ConversationProcessor;
let seq = 0;

function inbound(text: string, extra: Partial<InboundMessage> = {}): InboundMessage {
  seq++;
  return { messageId: `IN${seq}`, chatId: CHAT, type: 'text', text, fromMe: false, ts: new Date(), ...extra };
}

function makeProcessor() {
  return new ConversationProcessor({
    db,
    adapter,
    events,
    generate: (ctx) => generate(ctx),
    debounceMs: 10,
    sleep: async () => {},
  });
}

beforeEach(() => {
  db = openDb(':memory:');
  // Staf sungguhan: kolom penanggung jawab chat dijaga foreign key.
  for (const id of [1, 3, 7]) {
    db.db
      .insert(users)
      .values({
        id,
        name: `Staf ${id}`,
        email: `staf${id}@contoh.test`,
        passwordHash: 'x',
        role: 'agent',
        createdAt: '',
      })
      .run();
  }
  adapter = new FakeAdapter();
  events = new EventBus();
  generated = [];
  generate = async ({ history }) => {
    generated.push(history);
    const last = history.at(-1);
    return reply(`Jawaban untuk: ${last && 'content' in last ? last.content : ''}`);
  };
  processor = makeProcessor();
});
afterEach(async () => {
  await processor.stop();
});

const conv = () => ensureConversation(db, CHAT);

describe('pemroses percakapan', () => {
  it('menjawab pesan pelanggan setelah debounce dan menandainya terjawab', async () => {
    await processor.handleInbound(inbound('halo', { pushName: 'Budi Uji' }));
    await processor.idle();
    expect(adapter.sent.map((s) => s.text)).toEqual(['Jawaban untuk: halo']);
    expect(adapter.read).toEqual(['IN1']);
    expect(unhandledInbound(db, conv().id)).toEqual([]);
  });

  it('beberapa bubble beruntun dijawab sekali dengan konteks lengkap', async () => {
    await processor.handleInbound(inbound('kak'));
    await processor.handleInbound(inbound('kaos polos'));
    await processor.handleInbound(inbound('ukuran XL ada?'));
    await processor.idle();
    expect(generated).toHaveLength(1);
    expect(generated[0]?.map((m) => ('content' in m ? m.content : ''))).toEqual([
      'kak',
      'kaos polos',
      'ukuran XL ada?',
    ]);
    expect(adapter.sent).toHaveLength(1);
  });

  it('aturan emas 3: pesan yang masuk saat AI bekerja tetap dijawab setelahnya', async () => {
    let released = false;
    let open = () => {};
    const gate = new Promise<void>((r) => {
      open = r;
    });
    const original = generate;
    generate = async (ctx) => {
      if (!released) {
        released = true;
        await gate;
      }
      return original(ctx);
    };
    await processor.handleInbound(inbound('pertanyaan pertama'));
    await new Promise((r) => setTimeout(r, 30)); // AI sedang "berpikir"
    await processor.handleInbound(inbound('pertanyaan kedua'));
    open();
    await processor.idle();

    expect(adapter.sent.map((s) => s.text)).toEqual([
      'Jawaban untuk: pertanyaan pertama',
      'Jawaban untuk: pertanyaan kedua',
    ]);
    expect(unhandledInbound(db, conv().id)).toEqual([]);
    // Putaran kedua: pesan yang belum terjawab ada di akhir riwayat, setelah balasan AI sebelumnya.
    expect(generated[1]?.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
  });

  it('handoff: AI diam, lalu saat dikembalikan pesan tertunda langsung dijawab', async () => {
    generate = async () => ({
      outcome: 'handoff',
      reply: 'Saya teruskan ke admin ya.',
      reason: 'komplain',
      trace: [],
      attempts: [],
      usage: null,
      model: 'tiruan',
    });
    await processor.handleInbound(inbound('barang rusak'));
    await processor.idle();
    expect(getConversation(db, conv().id)?.mode).toBe('MENUNGGU_STAF');
    expect(adapter.sent.map((s) => s.text)).toEqual(['Saya teruskan ke admin ya.']);

    // Selama menunggu staf, AI tidak menjawab.
    generate = async ({ history }) => reply(`AI kembali: ${history.length} pesan`);
    await processor.handleInbound(inbound('halo? masih ada orang?'));
    await processor.idle();
    expect(adapter.sent).toHaveLength(1);

    processor.returnToAi(conv().id);
    await processor.idle();
    expect(getConversation(db, conv().id)?.mode).toBe('AI');
    expect(adapter.sent).toHaveLength(2);
    expect(unhandledInbound(db, conv().id)).toEqual([]);
  });

  it('kembali ke AI dengan "abaikan": pesan tertunda tidak dijawab', async () => {
    const id = conv().id;
    processor.takeOver(id, 1);
    await processor.handleInbound(inbound('pesan saat staf memegang'));
    processor.returnToAi(id, { ignorePending: true });
    await processor.idle();
    expect(adapter.sent).toEqual([]);
    expect(unhandledInbound(db, id)).toEqual([]);
  });

  it('gema pesan sistem tidak dianggap balasan manual dari HP', async () => {
    await processor.handleInbound(inbound('halo'));
    await processor.idle();
    const echoId = adapter.sent[0]?.messageId as string;
    await processor.handleInbound(inbound('Jawaban untuk: halo', { fromMe: true, messageId: echoId }));
    expect(getConversation(db, conv().id)?.mode).toBe('AI');
    expect(recentMessages(db, conv().id, 10).filter((m) => m.sender === 'phone')).toEqual([]);
  });

  it('balasan manual dari HP menghentikan AI di chat itu (mode JEDA)', async () => {
    await processor.handleInbound(inbound('halo'));
    await processor.handleInbound(inbound('Siap kak, saya bantu', { fromMe: true, messageId: 'DARI-HP' }));
    await processor.idle();
    expect(getConversation(db, conv().id)?.mode).toBe('JEDA');
    expect(adapter.sent).toEqual([]);
    expect(unhandledInbound(db, conv().id)).toEqual([]);
  });

  it('staf mengambil alih di tengah balasan: sisa bubble tidak dikirim', async () => {
    generate = async () => reply('bubble 1', 'bubble 2', 'bubble 3');
    adapter.onSend = (text) => {
      if (text === 'bubble 1') processor.takeOver(conv().id, 7);
    };
    await processor.handleInbound(inbound('tanya'));
    await processor.idle();
    expect(adapter.sent.map((s) => s.text)).toEqual(['bubble 1']);
    expect(getConversation(db, conv().id)).toMatchObject({ mode: 'DITANGANI', assignedUserId: 7 });
  });

  it('balasan staf mengambil alih dan menandai pesan pelanggan terjawab', async () => {
    await processor.handleInbound(inbound('tanya stok'));
    const row = await processor.staffReply(conv().id, 3, 'Ada kak, saya cek dulu');
    await processor.idle();
    expect(row).toMatchObject({ sender: 'staff', status: 'sent' });
    expect(adapter.sent.map((s) => s.text)).toEqual(['Ada kak, saya cek dulu']);
    expect(getConversation(db, conv().id)?.mode).toBe('DITANGANI');
  });

  it('model gagal total: pelanggan diberi pesan baku dan chat diserahkan', async () => {
    generate = async () => {
      throw new Error('model mati');
    };
    await processor.handleInbound(inbound('halo'));
    await processor.idle();
    expect(getConversation(db, conv().id)?.mode).toBe('MENUNGGU_STAF');
    expect(adapter.sent).toHaveLength(1);
  });

  it('gagal mengirim ke WhatsApp: pesan ditandai gagal dan chat diserahkan', async () => {
    adapter.fail = true;
    const activities: AiActivity[] = [];
    events.on('activity', (e) => activities.push(e.activity));
    await processor.handleInbound(inbound('halo'));
    await processor.idle();
    const out = recentMessages(db, conv().id, 10).filter((m) => m.direction === 'out');
    expect(out.map((m) => m.status)).toEqual(['failed']);
    expect(getConversation(db, conv().id)?.mode).toBe('MENUNGGU_STAF');
    expect(activities.at(-1)).toEqual({ stage: 'gagal', reason: 'Gagal mengirim pesan ke WhatsApp' });
  });

  it('pesan yang sama dikirim ulang oleh kanal tidak diproses dua kali', async () => {
    const m = inbound('halo');
    await processor.handleInbound(m);
    await processor.handleInbound(m);
    await processor.idle();
    expect(adapter.sent).toHaveLength(1);
  });

  it('setelah server mulai ulang, pesan yang belum terjawab dilanjutkan', async () => {
    await processor.stop();
    // Pesan tersimpan, tetapi server mati sebelum AI menjawab.
    const before = makeProcessor();
    await before.handleInbound(inbound('pesan sebelum restart'));
    await before.stop();
    expect(adapter.sent).toEqual([]);

    processor = makeProcessor();
    processor.start();
    await processor.idle();
    expect(adapter.sent.map((s) => s.text)).toEqual(['Jawaban untuk: pesan sebelum restart']);
  });

  it('memancarkan aktivitas AI per tahap untuk inbox', async () => {
    const stages: string[] = [];
    events.on('activity', (e) => stages.push(e.activity.stage));
    generate = async () => reply('satu', 'dua');
    await processor.handleInbound(inbound('halo'));
    await processor.idle();
    expect(stages).toEqual(['membaca', 'menulis', 'mengirim', 'mengirim', 'selesai']);
  });
});

describe('notifikasi & pengingat menunggu staf', () => {
  const handoff = async (): Promise<EngineResult> => ({
    outcome: 'handoff',
    reply: 'Saya teruskan ke admin ya.',
    reason: 'komplain',
    trace: [],
    attempts: [],
    usage: null,
    model: 'tiruan',
  });
  const minutesLater = (m: number) => new Date(Date.now() + m * 60_000);

  async function waitingChat() {
    generate = handoff;
    await processor.handleInbound(inbound('barang rusak'));
    await processor.idle();
    return conv().id;
  }

  it('memancarkan alert saat diserahkan dan saat pelanggan menulis di chat yang dipegang manusia', async () => {
    const alerts: string[] = [];
    events.on('alert', (a) => alerts.push(a.kind));
    const id = await waitingChat();
    expect(alerts).toEqual(['handoff']);
    expect(getConversation(db, id)?.waitingSince).not.toBeNull();

    await processor.handleInbound(inbound('halo?'));
    expect(alerts).toEqual(['handoff', 'customer']);

    // Chat mode AI tidak memancarkan alert untuk pesan pelanggan.
    processor.returnToAi(id, { ignorePending: true });
    expect(getConversation(db, id)?.waitingSince).toBeNull();
    generate = async () => reply('oke');
    await processor.handleInbound(inbound('tanya lagi'));
    await processor.idle();
    expect(alerts).toEqual(['handoff', 'customer']);
  });

  it('pengingat berbunyi sekali per masa tunggu, dengan pesan tunggu bila diatur', async () => {
    setSetting(db, 'notifications', {
      waitingReminderMinutes: 10,
      waitingMessage: 'Mohon maaf menunggu, admin segera membalas.',
    });
    const alerts: string[] = [];
    events.on('alert', (a) => alerts.push(a.kind));
    const id = await waitingChat();

    await processor.remindWaiting(minutesLater(5));
    expect(alerts).toEqual(['handoff']);

    await processor.remindWaiting(minutesLater(11));
    await processor.remindWaiting(minutesLater(30));
    expect(alerts).toEqual(['handoff', 'waiting']);
    expect(adapter.sent.map((s) => s.text)).toEqual([
      'Saya teruskan ke admin ya.',
      'Mohon maaf menunggu, admin segera membalas.',
    ]);
    // Pesan tunggu bukan balasan staf: pesan pelanggan tetap menunggu dijawab.
    expect(unhandledInbound(db, id)).toHaveLength(0);
    await processor.handleInbound(inbound('ditunggu ya'));
    expect(unhandledInbound(db, id)).toHaveLength(1);

    // Diambil staf lalu diserahkan lagi: masa tunggu baru, pengingat bisa berbunyi lagi.
    processor.takeOver(id, 3);
    processor.returnToAi(id, { ignorePending: true });
    await processor.handleInbound(inbound('barang rusak lagi'));
    await processor.idle();
    await processor.remindWaiting(minutesLater(11));
    expect(alerts.filter((a) => a === 'waiting')).toHaveLength(2);
  });

  it('pengingat mati bila menit = 0 dan tanpa pesan tunggu tidak mengirim apa pun ke pelanggan', async () => {
    setSetting(db, 'notifications', { waitingReminderMinutes: 0, waitingMessage: 'x' });
    const alerts: string[] = [];
    events.on('alert', (a) => alerts.push(a.kind));
    await waitingChat();
    await processor.remindWaiting(minutesLater(60));
    expect(alerts).toEqual(['handoff']);

    setSetting(db, 'notifications', { waitingReminderMinutes: 5, waitingMessage: '' });
    await processor.remindWaiting(minutesLater(60));
    expect(alerts).toEqual(['handoff', 'waiting']);
    expect(adapter.sent).toHaveLength(1);
  });
});

describe('gambar masuk', () => {
  it('gambar disimpan; gagal unduh tetap mencatat pesan; jenis tak didukung diabaikan', async () => {
    const media = new MediaStore(':memory:');
    processor = new ConversationProcessor({
      db,
      adapter,
      events,
      media,
      generate: (ctx) => generate(ctx),
      debounceMs: 10,
      sleep: async () => {},
    });
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0x00]);
    await processor.handleInbound(
      inbound('foto barang', { type: 'image', media: { mimeType: 'image/jpeg', download: async () => bytes } }),
    );
    await processor.handleInbound(
      inbound('', {
        type: 'image',
        media: { mimeType: 'image/jpeg', download: async () => Promise.reject(new Error('putus')) },
      }),
    );
    await processor.handleInbound(
      inbound('', { type: 'image', media: { mimeType: 'image/gif', download: async () => bytes } }),
    );
    const rows = recentMessages(db, conv().id, 10).filter((m) => m.sender === 'customer');
    expect(rows.map((m) => m.type)).toEqual(['image', 'image', 'image']);
    expect(rows[0]?.mediaName).toMatch(/^[a-f0-9]{32}\.jpg$/);
    expect(media.read(rows[0]?.mediaName as string)?.bytes.equals(Buffer.from(bytes))).toBe(true);
    expect(rows[1]?.mediaName).toBeNull();
    expect(rows[2]?.mediaName).toBeNull();
    await processor.idle();
  });
});

describe('staf mengirim gambar', () => {
  it('gambar disimpan, dikirim lewat kanal dengan keterangan, dan chat diambil alih staf', async () => {
    const media = new MediaStore(':memory:');
    processor = new ConversationProcessor({
      db,
      adapter,
      events,
      media,
      generate: (ctx) => generate(ctx),
      debounceMs: 10,
      sleep: async () => {},
    });
    await processor.handleInbound(inbound('yang ini ada fotonya?'));
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    const row = await processor.staffReplyImage(conv().id, 3, {
      bytes,
      mimeType: 'image/png',
      caption: 'Ini fotonya Kak',
    });
    expect(row).toMatchObject({ sender: 'staff', type: 'image', text: 'Ini fotonya Kak', status: 'sent' });
    expect(media.read(row?.mediaName as string)?.bytes.equals(Buffer.from(bytes))).toBe(true);
    expect(adapter.images).toEqual([{ chatId: CHAT, caption: 'Ini fotonya Kak', bytes: 4 }]);
    expect(getConversation(db, conv().id)).toMatchObject({ mode: 'DITANGANI', assignedUserId: 3 });
    // Pesan pelanggan sebelumnya dianggap terjawab, jadi AI tidak ikut membalas.
    expect(unhandledInbound(db, conv().id)).toEqual([]);
    await processor.idle();
    expect(adapter.sent.filter((s) => !s.text.startsWith('[gambar]'))).toEqual([]);
  });

  it('jenis tidak didukung ditolak tanpa mengirim apa pun; gagal kirim ditandai gagal', async () => {
    const media = new MediaStore(':memory:');
    processor = new ConversationProcessor({
      db,
      adapter,
      events,
      media,
      generate: (ctx) => generate(ctx),
      debounceMs: 10,
      sleep: async () => {},
    });
    const c = conv();
    expect(
      await processor.staffReplyImage(c.id, 3, { bytes: new Uint8Array([1]), mimeType: 'image/gif', caption: '' }),
    ).toBeNull();
    expect(adapter.images).toEqual([]);
    adapter.fail = true;
    const row = await processor.staffReplyImage(c.id, 3, {
      bytes: new Uint8Array([1]),
      mimeType: 'image/jpeg',
      caption: '',
    });
    expect(row?.status).toBe('failed');
  });
});

describe('AI mengirim foto produk', () => {
  it('foto dikirim setelah teks, sebagai salinan; foto yang hilang dilewati', async () => {
    const media = new MediaStore(':memory:');
    const photo = media.save(new Uint8Array([0xff, 0xd8, 0xff, 0x01]), 'image/jpeg') as string;
    processor = new ConversationProcessor({
      db,
      adapter,
      events,
      media,
      generate: async () => ({ ...reply('Ini fotonya Kak'), images: [photo, 'a'.repeat(32).concat('.jpg')] }),
      debounceMs: 10,
      sleep: async () => {},
    });
    await processor.handleInbound(inbound('ada fotonya kak?'));
    await processor.idle();
    expect(adapter.sent.map((s) => s.text)).toEqual(['Ini fotonya Kak', '[gambar] ']);
    expect(adapter.images).toEqual([{ chatId: CHAT, caption: '', bytes: 4 }]);
    const out = recentMessages(db, conv().id, 10).filter((m) => m.type === 'image');
    expect(out).toHaveLength(1);
    // Riwayat chat memakai salinan, jadi foto produk boleh dihapus tanpa merusak chat.
    expect(out[0]?.mediaName).not.toBe(photo);
    media.remove(photo);
    expect(media.read(out[0]?.mediaName as string)).not.toBeNull();
  });
});
