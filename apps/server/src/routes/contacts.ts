import { type Contact, contactUpdateSchema, type QuickReply, quickReplyInputSchema } from '@haichat/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  allTags,
  createQuickReply,
  deleteQuickReply,
  getContact,
  listContacts,
  listQuickReplies,
  updateContact,
  updateQuickReply,
} from '../contacts/repo.js';
import { getConversation } from '../conversations/repo.js';
import type { Db } from '../db/client.js';
import { HttpError, parseBody, requireEditor, requireUser } from '../http.js';
import type { EventBus } from '../realtime/events.js';

function idParam(params: unknown, notFound: string): number {
  const r = z.coerce
    .number()
    .int()
    .positive()
    .safeParse((params as { id?: string }).id);
  if (!r.success) throw new HttpError(404, notFound);
  return r.data;
}

const listQuery = z.object({ q: z.string().max(100).optional(), tag: z.string().max(30).optional() });

/** Kontak boleh diubah semua peran (agen juga perlu mencatat); balasan cepat hanya pemilik & admin. */
export function contactRoutes(app: FastifyInstance, db: Db, events: EventBus) {
  const user = { preHandler: requireUser };
  const editor = { preHandler: requireEditor };

  app.get('/api/contacts', user, async (req): Promise<Contact[]> => {
    const q = listQuery.safeParse(req.query);
    if (!q.success) throw new HttpError(400, 'Filter tidak valid');
    return listContacts(db, q.data);
  });
  app.get('/api/contacts/tags', user, async (): Promise<string[]> => allTags(db));
  app.get('/api/contacts/:id', user, async (req) => getContact(db, idParam(req.params, 'Kontak tidak ditemukan')));
  app.put('/api/contacts/:id', user, async (req): Promise<Contact> => {
    const contact = updateContact(
      db,
      idParam(req.params, 'Kontak tidak ditemukan'),
      parseBody(contactUpdateSchema, req.body),
    );
    // Nama & label tampil di daftar inbox: kabari layar yang sedang terbuka.
    const conv = contact.conversationId ? getConversation(db, contact.conversationId) : undefined;
    if (conv) events.emit('conversation', conv);
    return contact;
  });

  app.get('/api/quick-replies', user, async (): Promise<QuickReply[]> => listQuickReplies(db));
  app.post('/api/quick-replies', editor, async (req) =>
    createQuickReply(db, parseBody(quickReplyInputSchema, req.body)),
  );
  app.put('/api/quick-replies/:id', editor, async (req) =>
    updateQuickReply(
      db,
      idParam(req.params, 'Balasan cepat tidak ditemukan'),
      parseBody(quickReplyInputSchema, req.body),
    ),
  );
  app.delete('/api/quick-replies/:id', editor, async (req) => {
    deleteQuickReply(db, idParam(req.params, 'Balasan cepat tidak ditemukan'));
    return { ok: true };
  });
}
