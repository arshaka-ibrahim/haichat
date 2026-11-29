import {
  type Order,
  type OrderSettings,
  orderDetailsSchema,
  orderInputSchema,
  orderSettingsSchema,
  orderStatusChangeSchema,
  orderStatusSchema,
} from '@haichat/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/client.js';
import { HttpError, parseBody, requireEditor, requireUser } from '../http.js';
import { changeOrderStatus, createOrder, getOrder, listOrders, updateOrderDetails } from '../orders/repo.js';
import { getSetting, setSetting } from '../settings.js';

const listQuery = z.object({
  status: orderStatusSchema.optional(),
  conversationId: z.coerce.number().int().positive().optional(),
});

function orderId(params: unknown): number {
  const r = z.coerce
    .number()
    .int()
    .positive()
    .safeParse((params as { id?: string }).id);
  if (!r.success) throw new HttpError(404, 'Pesanan tidak ditemukan');
  return r.data;
}

/** Modul pesanan (opsional, mati bawaan). Semua staf boleh mencatat & memproses pesanan; menyalakan modul hanya pemilik/admin. */
export function orderRoutes(app: FastifyInstance, db: Db) {
  const user = { preHandler: requireUser };
  const settings = (): OrderSettings => getSetting(db, 'orders') ?? { enabled: false };
  const enabled = () => {
    if (!settings().enabled) throw new HttpError(409, 'Modul pesanan belum diaktifkan');
  };
  const who = (req: FastifyRequest) => req.user?.name ?? 'staf';

  app.get('/api/orders/settings', user, async () => settings());
  app.put('/api/orders/settings', { preHandler: requireEditor }, async (req): Promise<OrderSettings> => {
    const value = parseBody(orderSettingsSchema, req.body);
    setSetting(db, 'orders', value);
    return value;
  });

  app.get('/api/orders', user, async (req): Promise<Order[]> => {
    const q = listQuery.safeParse(req.query);
    if (!q.success) throw new HttpError(400, 'Filter tidak valid');
    return listOrders(db, q.data);
  });
  app.get('/api/orders/:id', user, async (req) => getOrder(db, orderId(req.params)));

  app.post('/api/orders', user, async (req): Promise<Order> => {
    enabled();
    return createOrder(db, parseBody(orderInputSchema, req.body), 'staff', who(req));
  });
  app.put(
    '/api/orders/:id',
    user,
    async (req): Promise<Order> => updateOrderDetails(db, orderId(req.params), parseBody(orderDetailsSchema, req.body)),
  );
  app.post(
    '/api/orders/:id/status',
    user,
    async (req): Promise<Order> =>
      changeOrderStatus(db, orderId(req.params), parseBody(orderStatusChangeSchema, req.body), who(req)),
  );
}
