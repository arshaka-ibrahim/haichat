import { and, asc, desc, eq, inArray, isNull, lte, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { contacts, conversations, messages, modeChanges } from '../db/schema.js';
import type { ModeEvent, ModeState } from '../domain/conversation-mode.js';

export type ConversationRow = typeof conversations.$inferSelect;
export type MessageRow = typeof messages.$inferSelect;

const now = () => new Date().toISOString();

export function getConversation({ db }: Db, id: number): ConversationRow | undefined {
  return db.select().from(conversations).where(eq(conversations.id, id)).get();
}

export function chatIdOf({ db }: Db, conversationId: number): string {
  const row = db
    .select({ chatId: contacts.chatId })
    .from(conversations)
    .innerJoin(contacts, eq(contacts.id, conversations.contactId))
    .where(eq(conversations.id, conversationId))
    .get();
  if (!row) throw new Error(`Percakapan ${conversationId} tidak ditemukan`);
  return row.chatId;
}

/** Kontak + percakapan untuk sebuah chat; dibuat bila belum ada (mode awal: AI). */
export function ensureConversation(d: Db, chatId: string, name?: string): ConversationRow {
  return d.sqlite.transaction(() => {
    let contact = d.db.select().from(contacts).where(eq(contacts.chatId, chatId)).get();
    if (!contact) {
      contact = d.db
        .insert(contacts)
        .values({ chatId, name: name ?? null, createdAt: now() })
        .returning()
        .get();
    } else if (name && contact.name !== name) {
      d.db.update(contacts).set({ name }).where(eq(contacts.id, contact.id)).run();
    }
    const existing = d.db.select().from(conversations).where(eq(conversations.contactId, contact.id)).get();
    if (existing) return existing;
    const t = now();
    return d.db
      .insert(conversations)
      .values({ contactId: contact.id, mode: 'AI', createdAt: t, updatedAt: t })
      .returning()
      .get();
  })();
}

export function findByChannelMessageId({ db }: Db, channelMessageId: string): MessageRow | undefined {
  return db.select().from(messages).where(eq(messages.channelMessageId, channelMessageId)).get();
}

/** Simpan pesan masuk. Pesan yang sama (dikirim ulang oleh kanal) diabaikan: mengembalikan null. */
export function insertInbound(
  d: Db,
  conversationId: number,
  m: {
    channelMessageId: string;
    sender: 'customer' | 'phone';
    type: MessageRow['type'];
    text: string;
    ts: Date;
    mediaName?: string | null;
  },
): MessageRow | null {
  if (findByChannelMessageId(d, m.channelMessageId)) return null;
  const createdAt = m.ts.toISOString();
  const row = d.db
    .insert(messages)
    .values({
      conversationId,
      direction: m.sender === 'customer' ? 'in' : 'out',
      sender: m.sender,
      channelMessageId: m.channelMessageId,
      type: m.type,
      text: m.text,
      mediaName: m.mediaName ?? null,
      status: m.sender === 'customer' ? 'received' : 'sent',
      // Balasan dari HP bukan pesan yang perlu dijawab.
      handledAt: m.sender === 'customer' ? null : createdAt,
      createdAt,
    })
    .returning()
    .get();
  d.db
    .update(conversations)
    .set({
      lastMessageAt: createdAt,
      updatedAt: now(),
      ...(m.sender === 'customer'
        ? { lastInboundAt: createdAt, unreadCount: sql`${conversations.unreadCount} + 1` }
        : {}),
    })
    .where(eq(conversations.id, conversationId))
    .run();
  return row;
}

/** Catat pesan keluar SEBELUM dikirim (status sending), supaya gema dari kanal dikenali sebagai pesan sistem. */
export function insertOutbound(
  d: Db,
  conversationId: number,
  m: {
    channelMessageId: string;
    sender: 'ai' | 'staff' | 'system';
    text: string;
    trace?: unknown;
    mediaName?: string | null;
  },
): MessageRow {
  const createdAt = now();
  const row = d.db
    .insert(messages)
    .values({
      conversationId,
      direction: 'out',
      sender: m.sender,
      channelMessageId: m.channelMessageId,
      type: m.mediaName ? 'image' : 'text',
      text: m.text,
      mediaName: m.mediaName ?? null,
      status: 'sending',
      handledAt: createdAt,
      trace: m.trace ?? null,
      createdAt,
    })
    .returning()
    .get();
  d.db
    .update(conversations)
    .set({ lastMessageAt: createdAt, updatedAt: createdAt })
    .where(eq(conversations.id, conversationId))
    .run();
  return row;
}

export function setMessageStatus({ db }: Db, id: number, status: 'sent' | 'failed'): MessageRow {
  return db.update(messages).set({ status }).where(eq(messages.id, id)).returning().get() as MessageRow;
}

export function unhandledInbound({ db }: Db, conversationId: number): MessageRow[] {
  return db
    .select()
    .from(messages)
    .where(and(eq(messages.conversationId, conversationId), eq(messages.direction, 'in'), isNull(messages.handledAt)))
    .orderBy(asc(messages.id))
    .all();
}

export function markHandled({ db }: Db, ids: number[]) {
  if (ids.length) db.update(messages).set({ handledAt: now() }).where(inArray(messages.id, ids)).run();
}

/** Semua pesan pelanggan yang belum terjawab dianggap ditangani (dibalas staf/HP, atau staf memilih "abaikan"). */
export function markAllHandled({ db }: Db, conversationId: number) {
  db.update(messages)
    .set({ handledAt: now() })
    .where(and(eq(messages.conversationId, conversationId), isNull(messages.handledAt)))
    .run();
}

export function recentMessages({ db }: Db, conversationId: number, limit: number): MessageRow[] {
  return db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(desc(messages.id))
    .limit(limit)
    .all()
    .reverse();
}

export function saveMode(
  { db }: Db,
  conversationId: number,
  state: ModeState & Partial<Pick<ConversationRow, 'waitingSince' | 'remindedAt'>>,
): ConversationRow {
  return db
    .update(conversations)
    .set({ ...state, updatedAt: now() })
    .where(eq(conversations.id, conversationId))
    .returning()
    .get() as ConversationRow;
}

export function logModeChange({ db }: Db, conversationId: number, from: ModeState, to: ModeState, event: ModeEvent) {
  db.insert(modeChanges)
    .values({
      conversationId,
      fromMode: from.mode,
      toMode: to.mode,
      event: event.type,
      reason: event.type === 'ai_handoff' ? event.reason : null,
      userId: event.type === 'staff_takeover' ? event.userId : null,
      createdAt: now(),
    })
    .run();
}

export function clearUnread({ db }: Db, conversationId: number) {
  db.update(conversations).set({ unreadCount: 0 }).where(eq(conversations.id, conversationId)).run();
}

/** Chat yang menunggu staf sejak `cutoff` atau lebih lama dan belum diingatkan. */
export function overdueWaiting({ db }: Db, cutoff: string): number[] {
  return db
    .select({ id: conversations.id })
    .from(conversations)
    .where(
      and(
        eq(conversations.mode, 'MENUNGGU_STAF'),
        lte(conversations.waitingSince, cutoff),
        isNull(conversations.remindedAt),
      ),
    )
    .all()
    .map((r) => r.id);
}

export function markReminded({ db }: Db, conversationId: number, at: string) {
  db.update(conversations).set({ remindedAt: at }).where(eq(conversations.id, conversationId)).run();
}

/** Percakapan mode AI yang masih punya pesan belum terjawab (dipakai saat server mulai ulang). */
export function conversationsWithPending({ db }: Db): number[] {
  return db
    .selectDistinct({ id: conversations.id })
    .from(conversations)
    .innerJoin(messages, eq(messages.conversationId, conversations.id))
    .where(and(eq(conversations.mode, 'AI'), eq(messages.direction, 'in'), isNull(messages.handledAt)))
    .all()
    .map((r) => r.id);
}
