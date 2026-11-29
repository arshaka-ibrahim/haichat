import {
  type ConversationSummary,
  type InboxMessage,
  inboxTabSchema,
  returnToAiSchema,
  staffImageReplySchema,
  staffReplySchema,
} from '@haichat/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  conversationSummary,
  listConversations,
  listMessages,
  toInboxMessage,
} from '../conversations/inbox-queries.js';
import type { ConversationProcessor } from '../conversations/processor.js';
import { clearUnread, getConversation } from '../conversations/repo.js';
import type { Db } from '../db/client.js';
import { HttpError, parseBody, requireUser } from '../http.js';
import { parseDataUrl } from '../media/data-url.js';

const listQuery = z.object({ tab: inboxTabSchema.default('semua'), q: z.string().max(100).optional() });
const messagesQuery = z.object({ before: z.coerce.number().int().positive().optional() });

function convId(params: unknown): number {
  const r = z.coerce
    .number()
    .int()
    .positive()
    .safeParse((params as { id?: string }).id);
  if (!r.success) throw new HttpError(404, 'Percakapan tidak ditemukan');
  return r.data;
}

/** Inbox untuk semua peran (pemilik, admin, agen). */
export function inboxRoutes(app: FastifyInstance, db: Db, processor: ConversationProcessor) {
  const user = { preHandler: requireUser };

  function summaryOr404(id: number): ConversationSummary {
    const s = conversationSummary(db, id);
    if (!s) throw new HttpError(404, 'Percakapan tidak ditemukan');
    return s;
  }

  app.get('/api/conversations', user, async (req): Promise<ConversationSummary[]> => {
    const q = listQuery.safeParse(req.query);
    if (!q.success) throw new HttpError(400, 'Filter tidak valid');
    return listConversations(db, { ...q.data, userId: req.user?.id ?? 0 });
  });

  app.get('/api/conversations/:id', user, async (req) => summaryOr404(convId(req.params)));

  app.get('/api/conversations/:id/messages', user, async (req): Promise<InboxMessage[]> => {
    const id = convId(req.params);
    summaryOr404(id);
    const q = messagesQuery.safeParse(req.query);
    return listMessages(db, id, { before: q.success ? q.data.before : undefined });
  });

  app.post('/api/conversations/:id/read', user, async (req) => {
    const id = convId(req.params);
    clearUnread(db, id);
    return summaryOr404(id);
  });

  app.post('/api/conversations/:id/takeover', user, async (req) => {
    const id = convId(req.params);
    if (!getConversation(db, id)) throw new HttpError(404, 'Percakapan tidak ditemukan');
    processor.takeOver(id, req.user?.id as number);
    return summaryOr404(id);
  });

  app.post('/api/conversations/:id/return', user, async (req) => {
    const id = convId(req.params);
    if (!getConversation(db, id)) throw new HttpError(404, 'Percakapan tidak ditemukan');
    processor.returnToAi(id, parseBody(returnToAiSchema, req.body ?? {}));
    return summaryOr404(id);
  });

  app.post('/api/conversations/:id/reply', user, async (req): Promise<InboxMessage> => {
    const id = convId(req.params);
    if (!getConversation(db, id)) throw new HttpError(404, 'Percakapan tidak ditemukan');
    const { text } = parseBody(staffReplySchema, req.body);
    const row = await processor.staffReply(id, req.user?.id as number, text);
    if (row.status === 'failed')
      throw new HttpError(502, 'Pesan gagal terkirim ke WhatsApp. Periksa koneksi di menu WhatsApp.');
    return toInboxMessage(row);
  });

  app.post(
    '/api/conversations/:id/reply-image',
    { ...user, bodyLimit: 8 * 1024 * 1024 },
    async (req): Promise<InboxMessage> => {
      const id = convId(req.params);
      if (!getConversation(db, id)) throw new HttpError(404, 'Percakapan tidak ditemukan');
      const { image, caption } = parseBody(staffImageReplySchema, req.body);
      const row = await processor.staffReplyImage(id, req.user?.id as number, { ...parseDataUrl(image), caption });
      if (!row) throw new HttpError(400, 'Gambar tidak bisa disimpan. Gunakan JPG, PNG, atau WebP maksimal 5 MB.');
      if (row.status === 'failed')
        throw new HttpError(502, 'Gambar gagal terkirim ke WhatsApp. Periksa koneksi di menu WhatsApp.');
      return toInboxMessage(row);
    },
  );
}
