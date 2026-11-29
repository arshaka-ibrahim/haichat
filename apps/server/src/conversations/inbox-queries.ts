import {
  type AiTrace,
  aiTraceSchema,
  type ConversationSummary,
  type InboxMessage,
  type InboxTab,
} from '@haichat/shared';
import { and, desc, eq, lt, or, type SQL, sql } from 'drizzle-orm';
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core';
import type { Db } from '../db/client.js';
import { contacts, conversations, messages, users } from '../db/schema.js';
import type { MessageRow } from './repo.js';

/** Nomor tampilan dari ID chat: "6281…@s.whatsapp.net" → "+6281…". ID lain ditampilkan apa adanya. */
export function contactHandle(chatId: string): string {
  const pn = /^(\d+)@s\.whatsapp\.net$/.exec(chatId);
  if (pn) return `+${pn[1]}`;
  if (chatId.endsWith('@lid')) return 'ID WhatsApp tersembunyi';
  return chatId;
}

/** Kolom mana pun memuat `q` (tanpa beda huruf besar/kecil). % dan _ di ketikan pengguna dicari apa adanya. */
export function containsText(q: string, columns: SQLiteColumn[]): SQL {
  const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  return or(...columns.map((c) => sql`${c} like ${pattern} escape '\\'`)) as SQL;
}

// Subquery memakai nama tabel lengkap: Drizzle bisa menulis kolom tanpa nama tabel di subquery,
// yang membuat "id" terbaca sebagai kolom tabel yang salah.
const lastText = sql<
  string | null
>`(select m.text from messages m where m.conversation_id = "conversations"."id" order by m.id desc limit 1)`;
const lastSender = sql<
  string | null
>`(select m.sender from messages m where m.conversation_id = "conversations"."id" order by m.id desc limit 1)`;
const pending = sql<number>`(select count(*) from messages m where m.conversation_id = "conversations"."id" and m.direction = 'in' and m.handled_at is null)`;

/** Nama tampilan kontak: isian staf dulu, baru nama profil WhatsApp. */
export const displayName = sql<string | null>`coalesce(${contacts.customName}, ${contacts.name})`;

function baseQuery({ db }: Db) {
  return db
    .select({
      id: conversations.id,
      contactId: contacts.id,
      contactName: displayName,
      contactTags: contacts.tags,
      chatId: contacts.chatId,
      mode: conversations.mode,
      assignedUserId: conversations.assignedUserId,
      assignedUserName: users.name,
      handoffReason: conversations.handoffReason,
      unreadCount: conversations.unreadCount,
      pendingCount: pending,
      lastMessageAt: conversations.lastMessageAt,
      lastMessagePreview: lastText,
      lastMessageSender: lastSender,
    })
    .from(conversations)
    .innerJoin(contacts, eq(contacts.id, conversations.contactId))
    .leftJoin(users, eq(users.id, conversations.assignedUserId));
}

type Row = Awaited<ReturnType<ReturnType<typeof baseQuery>['all']>>[number];

function toSummary(r: Row): ConversationSummary {
  const { chatId, ...rest } = r;
  return { ...rest, contactHandle: contactHandle(chatId), pendingCount: Number(r.pendingCount) };
}

export function listConversations(d: Db, opts: { tab: InboxTab; userId: number; q?: string }): ConversationSummary[] {
  const conds: SQL[] = [];
  if (opts.tab === 'ai') conds.push(eq(conversations.mode, 'AI'));
  if (opts.tab === 'menunggu') conds.push(eq(conversations.mode, 'MENUNGGU_STAF'));
  if (opts.tab === 'saya') {
    conds.push(and(eq(conversations.mode, 'DITANGANI'), eq(conversations.assignedUserId, opts.userId)) as SQL);
  }
  const q = opts.q?.trim();
  if (q) {
    conds.push(containsText(q, [contacts.name, contacts.customName, contacts.chatId, contacts.tags]));
  }
  return baseQuery(d)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(conversations.lastMessageAt))
    .limit(200)
    .all()
    .map(toSummary);
}

export function conversationSummary(d: Db, id: number): ConversationSummary | null {
  const row = baseQuery(d).where(eq(conversations.id, id)).get();
  return row ? toSummary(row) : null;
}

export function toInboxMessage(m: MessageRow): InboxMessage {
  const trace = aiTraceSchema.safeParse(m.trace);
  return {
    id: m.id,
    conversationId: m.conversationId,
    direction: m.direction,
    sender: m.sender,
    type: m.type,
    text: m.text,
    mediaUrl: m.mediaName ? `/api/media/${m.mediaName}` : null,
    status: m.status,
    handled: m.handledAt !== null,
    trace: trace.success ? (trace.data as AiTrace) : null,
    createdAt: m.createdAt,
  };
}

/** Pesan terbaru (urut lama → baru). `before` = id pesan tertua yang sudah dimuat, untuk memuat yang lebih lama. */
export function listMessages({ db }: Db, conversationId: number, opts: { before?: number; limit?: number } = {}) {
  return db
    .select()
    .from(messages)
    .where(and(eq(messages.conversationId, conversationId), opts.before ? lt(messages.id, opts.before) : undefined))
    .orderBy(desc(messages.id))
    .limit(opts.limit ?? 100)
    .all()
    .reverse()
    .map(toInboxMessage);
}
