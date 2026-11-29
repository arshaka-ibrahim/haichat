import {
  defaultWorkingHours,
  emptyStoreDetails,
  type Faq,
  type FaqInput,
  isOpen,
  type StoreInfo,
} from '@haichat/shared';
import { asc, eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { faqs } from '../db/schema.js';
import { HttpError } from '../http.js';
import { getSetting } from '../settings.js';

export function getStoreInfo(d: Db, now = new Date()): StoreInfo {
  const hours = getSetting(d, 'store.hours') ?? defaultWorkingHours;
  const timezone = getSetting(d, 'business')?.timezone ?? 'Asia/Jakarta';
  return {
    details: getSetting(d, 'store.details') ?? emptyStoreDetails,
    hours,
    openNow: isOpen(hours, now, timezone),
  };
}

const toFaq = (r: typeof faqs.$inferSelect): Faq => ({
  id: r.id,
  question: r.question,
  answer: r.answer,
  active: r.active,
  updatedAt: r.updatedAt,
});

export function listFaqs({ db }: Db, opts: { activeOnly?: boolean } = {}): Faq[] {
  return db
    .select()
    .from(faqs)
    .where(opts.activeOnly ? eq(faqs.active, true) : undefined)
    .orderBy(asc(faqs.id))
    .all()
    .map(toFaq);
}

export function createFaq({ db }: Db, input: FaqInput): Faq {
  const t = new Date().toISOString();
  return toFaq(
    db
      .insert(faqs)
      .values({ ...input, createdAt: t, updatedAt: t })
      .returning()
      .get(),
  );
}

export function updateFaq({ db }: Db, id: number, input: FaqInput): Faq {
  const row = db
    .update(faqs)
    .set({ ...input, updatedAt: new Date().toISOString() })
    .where(eq(faqs.id, id))
    .returning()
    .get();
  if (!row) throw new HttpError(404, 'FAQ tidak ditemukan');
  return toFaq(row);
}

export function deleteFaq({ db }: Db, id: number) {
  if (db.delete(faqs).where(eq(faqs.id, id)).run().changes === 0) throw new HttpError(404, 'FAQ tidak ditemukan');
}
