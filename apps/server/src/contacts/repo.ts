import type { Contact, ContactUpdate, QuickReply, QuickReplyInput } from '@haichat/shared';
import { asc, desc, eq, sql } from 'drizzle-orm';
import { contactHandle, containsText, displayName } from '../conversations/inbox-queries.js';
import type { Db } from '../db/client.js';
import { contacts, conversations, quickReplies } from '../db/schema.js';
import { HttpError } from '../http.js';

function contactQuery({ db }: Db) {
  return db
    .select({
      id: contacts.id,
      profileName: contacts.name,
      customName: contacts.customName,
      displayName,
      chatId: contacts.chatId,
      notes: contacts.notes,
      tags: contacts.tags,
      conversationId: conversations.id,
      lastMessageAt: conversations.lastMessageAt,
      createdAt: contacts.createdAt,
    })
    .from(contacts)
    .leftJoin(conversations, eq(conversations.contactId, contacts.id));
}

type Row = Awaited<ReturnType<ReturnType<typeof contactQuery>['all']>>[number];

const toContact = ({ chatId, ...r }: Row): Contact => ({ ...r, handle: contactHandle(chatId) });

export function listContacts(d: Db, opts: { q?: string; tag?: string } = {}): Contact[] {
  const q = opts.q?.trim();
  const tag = opts.tag?.trim().toLowerCase();
  const conds = [
    q ? containsText(q, [contacts.name, contacts.customName, contacts.chatId, contacts.notes]) : undefined,
    tag ? sql`exists (select 1 from json_each(${contacts.tags}) where value = ${tag})` : undefined,
  ].filter((c) => c !== undefined);
  return contactQuery(d)
    .where(conds.length ? sql.join(conds, sql` and `) : undefined)
    .orderBy(desc(sql`coalesce(${conversations.lastMessageAt}, ${contacts.createdAt})`))
    .limit(500)
    .all()
    .map(toContact);
}

export function getContact(d: Db, id: number): Contact {
  const row = contactQuery(d).where(eq(contacts.id, id)).get();
  if (!row) throw new HttpError(404, 'Kontak tidak ditemukan');
  return toContact(row);
}

export function updateContact(d: Db, id: number, input: ContactUpdate & { tags: string[] }): Contact {
  const changed = d.db
    .update(contacts)
    .set({
      customName: input.customName ?? null,
      notes: input.notes,
      tags: input.tags,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(contacts.id, id))
    .run().changes;
  if (changed === 0) throw new HttpError(404, 'Kontak tidak ditemukan');
  return getContact(d, id);
}

/** Semua label yang dipakai, untuk saran isian. */
export function allTags({ sqlite }: Db): string[] {
  return sqlite
    .prepare('select distinct value from contacts, json_each(contacts.tags) order by value')
    .all()
    .map((r) => (r as { value: string }).value);
}

const toQuickReply = (r: typeof quickReplies.$inferSelect): QuickReply => ({
  id: r.id,
  shortcut: r.shortcut,
  text: r.text,
  updatedAt: r.updatedAt,
});

export function listQuickReplies({ db }: Db): QuickReply[] {
  return db.select().from(quickReplies).orderBy(asc(quickReplies.shortcut)).all().map(toQuickReply);
}

function assertShortcutFree({ db }: Db, shortcut: string, exceptId?: number) {
  const other = db.select({ id: quickReplies.id }).from(quickReplies).where(eq(quickReplies.shortcut, shortcut)).get();
  if (other && other.id !== exceptId) throw new HttpError(409, `Pintasan /${shortcut} sudah dipakai`);
}

export function createQuickReply(d: Db, input: QuickReplyInput): QuickReply {
  assertShortcutFree(d, input.shortcut);
  const t = new Date().toISOString();
  return toQuickReply(
    d.db
      .insert(quickReplies)
      .values({ ...input, createdAt: t, updatedAt: t })
      .returning()
      .get(),
  );
}

export function updateQuickReply(d: Db, id: number, input: QuickReplyInput): QuickReply {
  assertShortcutFree(d, input.shortcut, id);
  const row = d.db
    .update(quickReplies)
    .set({ ...input, updatedAt: new Date().toISOString() })
    .where(eq(quickReplies.id, id))
    .returning()
    .get();
  if (!row) throw new HttpError(404, 'Balasan cepat tidak ditemukan');
  return toQuickReply(row);
}

export function deleteQuickReply({ db }: Db, id: number) {
  if (db.delete(quickReplies).where(eq(quickReplies.id, id)).run().changes === 0) {
    throw new HttpError(404, 'Balasan cepat tidak ditemukan');
  }
}
