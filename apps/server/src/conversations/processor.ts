import { randomBytes } from 'node:crypto';
import { defaultNotificationSettings } from '@haichat/shared';
import type { ChannelAdapter, InboundMessage } from '../channel/types.js';
import type { Db } from '../db/client.js';
import { aiMayReply, type ModeEvent, newOutgoingMessageId, nextMode } from '../domain/conversation-mode.js';
import type { EngineResult } from '../domain/respond.js';
import type { ChatMessage } from '../llm/types.js';
import { MediaStore } from '../media/store.js';
import type { AiActivity, EventBus } from '../realtime/events.js';
import { getSetting } from '../settings.js';
import {
  type ConversationRow,
  chatIdOf,
  conversationsWithPending,
  ensureConversation,
  findByChannelMessageId,
  getConversation,
  insertInbound,
  insertOutbound,
  logModeChange,
  type MessageRow,
  markAllHandled,
  markHandled,
  markReminded,
  overdueWaiting,
  recentMessages,
  saveMode,
  setMessageStatus,
  unhandledInbound,
} from './repo.js';

export type Generate = (ctx: { conversationId: number; history: ChatMessage[] }) => Promise<EngineResult>;

export interface ProcessorOptions {
  db: Db;
  adapter: ChannelAdapter;
  generate: Generate;
  events: EventBus;
  /** Tempat menyimpan gambar masuk. Tanpa ini, gambar dicatat tanpa berkasnya. */
  media?: MediaStore;
  /** Pesan beruntun digabung: tunggu selama ini setelah pesan terakhir sebelum AI mulai. */
  debounceMs?: number;
  /** Jeda baca & mengetik dari humanizer. Tes memakai sleep instan. */
  sleep?: (ms: number) => Promise<void>;
  /** Pesan baku bila AI gagal total (model mati, dsb.). */
  fallbackHandoffMessage?: string;
  historyLimit?: number;
  newMessageId?: () => string;
}

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Pemroses percakapan (ARCHITECTURE §3.2):
 * - pesan pelanggan disimpan, lalu chat dijadwalkan setelah debounce;
 * - satu pemroses aktif per chat; pesan yang masuk saat AI bekerja tidak hilang: setelah selesai, pemroses
 *   mengecek ulang pesan yang belum terjawab dan memprosesnya lagi;
 * - antrean = pesan berstatus belum ditangani di DB, jadi bertahan saat server mulai ulang.
 */
export class ConversationProcessor {
  private readonly timers = new Map<number, NodeJS.Timeout>();
  private readonly running = new Map<number, Promise<void>>();
  private readonly debounceMs: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly newMessageId: () => string;
  private stopped = false;

  constructor(private readonly opts: ProcessorOptions) {
    this.debounceMs = opts.debounceMs ?? 4_000;
    this.sleep = opts.sleep ?? realSleep;
    this.newMessageId = opts.newMessageId ?? (() => newOutgoingMessageId((n) => randomBytes(n).toString('hex')));
  }

  /** Lanjutkan chat yang masih punya pesan belum terjawab (setelah restart). */
  start() {
    for (const id of conversationsWithPending(this.opts.db)) this.schedule(id);
  }

  /** Hentikan jadwal baru dan tunggu proses yang sedang berjalan selesai (sebelum database ditutup). */
  async stop() {
    this.stopped = true;
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear();
    await Promise.allSettled([...this.running.values()]);
  }

  /** Untuk tes: tunggu sampai tidak ada jadwal maupun proses yang berjalan. */
  async idle() {
    while (this.timers.size || this.running.size) {
      await Promise.all([...this.running.values()]);
      await realSleep(this.debounceMs + 5);
    }
  }

  // ---------- Pesan masuk ----------

  async handleInbound(m: InboundMessage) {
    const { db, events } = this.opts;
    if (m.fromMe) {
      const known = findByChannelMessageId(db, m.messageId);
      if (known) {
        // Gema pesan yang dikirim sistem sendiri: bukan balasan manual.
        if (known.status === 'sending') events.emit('message', setMessageStatus(db, known.id, 'sent'));
        return;
      }
      if (findByChannelMessageId(db, m.messageId)) return;
      const conv = ensureConversation(db, m.chatId);
      const row = insertInbound(db, conv.id, {
        channelMessageId: m.messageId,
        sender: 'phone',
        type: m.type,
        text: m.text,
        ts: m.ts,
        mediaName: await this.saveMedia(m),
      });
      if (!row) return;
      events.emit('message', row);
      // Orang membalas langsung dari HP: pesan pelanggan sebelumnya dianggap terjawab dan AI berhenti.
      markAllHandled(db, conv.id);
      this.transition(conv, { type: 'phone_reply' });
      return;
    }

    // Pesan kiriman ulang dari kanal tidak perlu mengunduh gambarnya lagi.
    if (findByChannelMessageId(db, m.messageId)) return;
    const mediaName = await this.saveMedia(m);
    const conv = ensureConversation(db, m.chatId, m.pushName);
    const row = insertInbound(db, conv.id, {
      channelMessageId: m.messageId,
      sender: 'customer',
      type: m.type,
      text: m.text,
      ts: m.ts,
      mediaName,
    });
    if (!row) return;
    events.emit('message', row);
    events.emit('conversation', getConversation(db, conv.id) as ConversationRow);
    if (aiMayReply(conv.mode)) this.schedule(conv.id);
    // JEDA = pemilik membalas dari HP, jadi tidak perlu membunyikan panel.
    else if (conv.mode !== 'JEDA') events.emit('alert', { kind: 'customer', conversationId: conv.id });
  }

  /** Unduh & simpan gambar. Gagal unduh tidak menahan pesan: pesan tetap tercatat sebagai gambar tanpa berkas. */
  private async saveMedia(m: InboundMessage): Promise<string | null> {
    const store = this.opts.media;
    if (!m.media || !store || !MediaStore.isSupported(m.media.mimeType)) return null;
    try {
      return store.save(await m.media.download(), m.media.mimeType);
    } catch {
      return null;
    }
  }

  // ---------- Pengingat ----------

  /**
   * Chat yang menunggu staf melewati batas waktu: staf diingatkan sekali per masa tunggu, dan bila diatur,
   * pelanggan menerima satu pesan tunggu. Dipanggil berkala oleh server.
   */
  async remindWaiting(now = new Date()) {
    if (this.stopped) return;
    const { db, events } = this.opts;
    const s = getSetting(db, 'notifications') ?? defaultNotificationSettings;
    if (s.waitingReminderMinutes <= 0) return;
    const cutoff = new Date(now.getTime() - s.waitingReminderMinutes * 60_000).toISOString();
    for (const id of overdueWaiting(db, cutoff)) {
      markReminded(db, id, now.toISOString());
      events.emit('alert', { kind: 'waiting', conversationId: id });
      if (s.waitingMessage) await this.send(id, 'system', s.waitingMessage);
    }
  }

  // ---------- Aksi staf ----------

  takeOver(conversationId: number, userId: number) {
    const conv = this.mustGet(conversationId);
    this.cancel(conversationId);
    return this.transition(conv, { type: 'staff_takeover', userId });
  }

  /**
   * Kembalikan chat ke AI. Pesan pelanggan yang belum terjawab langsung diproses,
   * kecuali staf memilih "abaikan" (`ignorePending`).
   */
  returnToAi(conversationId: number, opts: { ignorePending?: boolean } = {}) {
    const conv = this.mustGet(conversationId);
    if (opts.ignorePending) markAllHandled(this.opts.db, conversationId);
    const updated = this.transition(conv, { type: 'staff_return' });
    if (unhandledInbound(this.opts.db, conversationId).length) this.schedule(conversationId, 0);
    return updated;
  }

  /** Balasan staf dari inbox. Mengambil alih chat bila masih dipegang AI. */
  async staffReply(conversationId: number, userId: number, text: string): Promise<MessageRow> {
    const conv = this.mustGet(conversationId);
    if (conv.mode !== 'DITANGANI' || conv.assignedUserId !== userId) this.takeOver(conversationId, userId);
    markAllHandled(this.opts.db, conversationId);
    return this.send(conversationId, 'staff', text);
  }

  /** Staf mengirim gambar. null = gambar tidak bisa disimpan (jenis tak didukung, terlalu besar, atau tanpa penyimpanan). */
  async staffReplyImage(
    conversationId: number,
    userId: number,
    image: { bytes: Uint8Array; mimeType: string; caption: string },
  ): Promise<MessageRow | null> {
    const mediaName = this.opts.media?.save(image.bytes, image.mimeType) ?? null;
    if (!mediaName) return null;
    const conv = this.mustGet(conversationId);
    if (conv.mode !== 'DITANGANI' || conv.assignedUserId !== userId) this.takeOver(conversationId, userId);
    markAllHandled(this.opts.db, conversationId);
    return this.send(conversationId, 'staff', image.caption, undefined, { ...image, mediaName });
  }

  // ---------- Penjadwalan ----------

  private schedule(conversationId: number, delay = this.debounceMs) {
    if (this.stopped) return;
    this.cancel(conversationId);
    this.timers.set(
      conversationId,
      setTimeout(() => {
        this.timers.delete(conversationId);
        void this.run(conversationId);
      }, delay),
    );
  }

  private cancel(conversationId: number) {
    const t = this.timers.get(conversationId);
    if (t) clearTimeout(t);
    this.timers.delete(conversationId);
  }

  private run(conversationId: number): Promise<void> {
    // Satu pemroses per chat: bila masih berjalan, cek ulang di akhir proses yang sedang jalan sudah cukup.
    const active = this.running.get(conversationId);
    if (active) return active;
    const p = this.process(conversationId)
      .catch(() => {
        // Kesalahan tak terduga sudah dicatat sebagai aktivitas "gagal" di process().
      })
      .finally(() => {
        this.running.delete(conversationId);
        // Aturan emas 3: setelah AI selesai, selalu cek pesan yang masuk selama AI bekerja.
        const conv = getConversation(this.opts.db, conversationId);
        if (conv && aiMayReply(conv.mode) && unhandledInbound(this.opts.db, conversationId).length) {
          this.schedule(conversationId);
        }
      });
    this.running.set(conversationId, p);
    return p;
  }

  private async process(conversationId: number) {
    const { db, adapter } = this.opts;
    const conv = getConversation(db, conversationId);
    if (!conv || !aiMayReply(conv.mode)) return;
    const pending = unhandledInbound(db, conversationId);
    if (!pending.length) return;
    const chatId = chatIdOf(db, conversationId);

    this.activity(conversationId, { stage: 'membaca' });
    await adapter
      .markRead(
        chatId,
        pending.map((m) => m.channelMessageId).filter((id): id is string => !!id),
      )
      .catch(() => {});

    this.activity(conversationId, { stage: 'menulis' });
    let result: EngineResult;
    try {
      result = await this.opts.generate({ conversationId, history: this.history(conversationId) });
    } catch {
      result = {
        outcome: 'handoff',
        reply: this.opts.fallbackHandoffMessage ?? 'Mohon ditunggu sebentar ya, pesan Anda kami teruskan ke admin.',
        reason: 'AI gagal menjawab (model tidak bisa dihubungi)',
        trace: [],
        attempts: [],
        usage: null,
        model: null,
      };
    }

    // Pesan yang dijawab putaran ini; pesan yang masuk setelah titik ini dijawab di putaran berikutnya.
    markHandled(
      db,
      pending.map((m) => m.id),
    );

    if (result.outcome === 'handoff') {
      await this.send(conversationId, 'system', result.reply);
      this.transition(this.mustGet(conversationId), { type: 'ai_handoff', reason: result.reason });
      this.activity(conversationId, { stage: 'diserahkan', reason: result.reason });
      return;
    }

    await this.sleep(result.readMs);
    const trace = { trace: result.trace, attempts: result.attempts, model: result.model, usage: result.usage };
    for (const [i, bubble] of result.bubbles.entries()) {
      // Staf bisa mengambil alih di tengah balasan: sisa bubble tidak dikirim.
      if (!aiMayReply(this.mustGet(conversationId).mode)) return;
      this.activity(conversationId, { stage: 'mengirim', index: i + 1, total: result.bubbles.length });
      await adapter.setTyping(chatId, true).catch(() => {});
      await this.sleep(bubble.typingMs);
      if (!aiMayReply(this.mustGet(conversationId).mode)) {
        await adapter.setTyping(chatId, false).catch(() => {});
        return;
      }
      const sent = await this.send(conversationId, 'ai', bubble.text, i === 0 ? trace : undefined);
      // Gagal kirim sudah menyerahkan chat ke staf di send(); sisa bubble tidak dikirim.
      if (sent.status === 'failed') return;
    }
    await adapter.setTyping(chatId, false).catch(() => {});
    for (const name of result.images ?? []) {
      if (!aiMayReply(this.mustGet(conversationId).mode)) return;
      const file = this.opts.media?.read(name);
      if (!file) continue;
      // Salinan sendiri untuk pesan ini: foto produk boleh dihapus tanpa merusak riwayat chat.
      const copy = this.opts.media?.save(file.bytes, file.mimeType);
      if (!copy) continue;
      const sent = await this.send(conversationId, 'ai', '', undefined, { ...file, mediaName: copy });
      if (sent.status === 'failed') return;
    }
    this.activity(conversationId, { stage: 'selesai' });
  }

  // ---------- Bantuan ----------

  /**
   * Riwayat untuk model: pelanggan = user, balasan siapa pun dari pihak toko = assistant.
   * Pesan yang belum terjawab selalu diletakkan di akhir. Pesan yang masuk saat AI sedang membalas tersimpan
   * sebelum balasan itu; tanpa diurutkan ulang, riwayat berakhir dengan balasan AI dan model mengira tidak ada
   * yang perlu dijawab.
   */
  private history(conversationId: number): ChatMessage[] {
    const recent = recentMessages(this.opts.db, conversationId, this.opts.historyLimit ?? 30);
    const isPending = (m: MessageRow) => m.direction === 'in' && !m.handledAt;
    const ordered = [...recent.filter((m) => !isPending(m)), ...recent.filter(isPending)].filter(
      (m) => m.type === 'text' || m.sender === 'customer',
    );
    // Hanya 2 gambar pelanggan terbaru yang ikut sebagai gambar (biaya token); gambar lama cukup ditandai.
    // Model yang tidak diizinkan membaca gambar menerima penandanya saja (lihat imageGuard).
    const withImage = new Set(
      ordered
        .filter((m) => m.sender === 'customer' && m.type === 'image' && m.mediaName)
        .slice(-2)
        .map((m) => m.id),
    );
    return ordered.map((m): ChatMessage => {
      if (m.sender !== 'customer') return { role: 'assistant', content: m.text };
      if (m.type === 'text') return { role: 'user', content: m.text };
      const marker = `[pelanggan mengirim ${m.type === 'image' ? 'gambar' : 'pesan jenis lain'}]`;
      const text = m.text ? `${marker} ${m.text}` : marker;
      const file = withImage.has(m.id) && m.mediaName ? this.opts.media?.read(m.mediaName) : null;
      if (!file) return { role: 'user', content: text };
      return {
        role: 'user',
        content: [
          { type: 'text', text },
          { type: 'image', mimeType: file.mimeType, base64: file.bytes.toString('base64') },
        ],
      };
    });
  }

  private async send(
    conversationId: number,
    sender: 'ai' | 'staff' | 'system',
    text: string,
    trace?: unknown,
    image?: { bytes: Uint8Array; mimeType: string; mediaName: string },
  ) {
    const { db, adapter, events } = this.opts;
    const row = insertOutbound(db, conversationId, {
      channelMessageId: this.newMessageId(),
      sender,
      text,
      trace,
      mediaName: image?.mediaName,
    });
    events.emit('message', row);
    try {
      const chatId = chatIdOf(db, conversationId);
      const opts = { messageId: row.channelMessageId as string };
      if (image) await adapter.sendImage(chatId, { bytes: image.bytes, mimeType: image.mimeType, caption: text }, opts);
      else await adapter.sendText(chatId, text, opts);
      const sent = setMessageStatus(db, row.id, 'sent');
      events.emit('message', sent);
      return sent;
    } catch {
      const failed = setMessageStatus(db, row.id, 'failed');
      events.emit('message', failed);
      if (sender !== 'staff') {
        this.transition(this.mustGet(conversationId), {
          type: 'ai_handoff',
          reason: 'Gagal mengirim pesan ke WhatsApp',
        });
        this.activity(conversationId, { stage: 'gagal', reason: 'Gagal mengirim pesan ke WhatsApp' });
      }
      return failed;
    }
  }

  private transition(conv: ConversationRow, event: ModeEvent): ConversationRow {
    const prev = { mode: conv.mode, assignedUserId: conv.assignedUserId, handoffReason: conv.handoffReason };
    const next = nextMode(prev, event);
    if (next.mode !== prev.mode || next.assignedUserId !== prev.assignedUserId) {
      logModeChange(this.opts.db, conv.id, prev, next, event);
    }
    const entersWaiting = next.mode === 'MENUNGGU_STAF' && conv.mode !== 'MENUNGGU_STAF';
    const waiting =
      next.mode !== 'MENUNGGU_STAF'
        ? { waitingSince: null, remindedAt: null }
        : entersWaiting
          ? { waitingSince: new Date().toISOString(), remindedAt: null }
          : {};
    const updated = saveMode(this.opts.db, conv.id, { ...next, ...waiting });
    this.opts.events.emit('conversation', updated);
    if (entersWaiting) this.opts.events.emit('alert', { kind: 'handoff', conversationId: conv.id });
    return updated;
  }

  private activity(conversationId: number, activity: AiActivity) {
    this.opts.events.emit('activity', { conversationId, activity });
  }

  private mustGet(conversationId: number): ConversationRow {
    const conv = getConversation(this.opts.db, conversationId);
    if (!conv) throw new Error(`Percakapan ${conversationId} tidak ditemukan`);
    return conv;
  }
}
