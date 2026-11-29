import { type Analytics, analyticsRangeSchema, type TokenPricing, tokenPricingSchema } from '@haichat/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getAnalytics } from '../analytics/service.js';
import type { Db } from '../db/client.js';
import { HttpError, parseBody, requireEditor } from '../http.js';
import { setSetting } from '../settings.js';

const query = z.object({ days: z.coerce.number().pipe(analyticsRangeSchema).default(7) });

/** Analitik untuk pemilik & admin. */
export function analyticsRoutes(app: FastifyInstance, db: Db) {
  const editor = { preHandler: requireEditor };
  app.get('/api/analytics', editor, async (req): Promise<Analytics> => {
    const q = query.safeParse(req.query);
    if (!q.success) throw new HttpError(400, 'Rentang hanya 1, 7, atau 30 hari');
    return getAnalytics(db, q.data.days);
  });
  app.put('/api/analytics/pricing', editor, async (req): Promise<TokenPricing> => {
    const value = parseBody(tokenPricingSchema, req.body);
    setSetting(db, 'analytics.pricing', value);
    return value;
  });
}
