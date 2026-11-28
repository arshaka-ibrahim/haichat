import { type Faq, faqInputSchema, type StoreInfo, storeDetailsSchema, workingHoursSchema } from '@haichat/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/client.js';
import { HttpError, parseBody, requireEditor, requireUser } from '../http.js';
import { setSetting } from '../settings.js';
import { createFaq, deleteFaq, getStoreInfo, listFaqs, updateFaq } from '../store/repo.js';

function faqId(params: unknown): number {
  const r = z.coerce
    .number()
    .int()
    .positive()
    .safeParse((params as { id?: string }).id);
  if (!r.success) throw new HttpError(404, 'FAQ tidak ditemukan');
  return r.data;
}

export function storeRoutes(app: FastifyInstance, db: Db) {
  const read = { preHandler: requireUser };
  const write = { preHandler: requireEditor };

  app.get('/api/store', read, async (): Promise<StoreInfo> => getStoreInfo(db));

  app.put('/api/store/details', write, async (req): Promise<StoreInfo> => {
    setSetting(db, 'store.details', parseBody(storeDetailsSchema, req.body));
    return getStoreInfo(db);
  });

  app.put('/api/store/hours', write, async (req): Promise<StoreInfo> => {
    setSetting(db, 'store.hours', parseBody(workingHoursSchema, req.body));
    return getStoreInfo(db);
  });

  app.get('/api/faqs', read, async (): Promise<Faq[]> => listFaqs(db));
  app.post('/api/faqs', write, async (req): Promise<Faq> => createFaq(db, parseBody(faqInputSchema, req.body)));
  app.put(
    '/api/faqs/:id',
    write,
    async (req): Promise<Faq> => updateFaq(db, faqId(req.params), parseBody(faqInputSchema, req.body)),
  );
  app.delete('/api/faqs/:id', write, async (req) => {
    deleteFaq(db, faqId(req.params));
    return { ok: true };
  });
}
