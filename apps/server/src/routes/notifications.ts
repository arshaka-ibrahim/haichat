import { defaultNotificationSettings, type NotificationSettings, notificationSettingsSchema } from '@haichat/shared';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/client.js';
import { parseBody, requireEditor, requireUser } from '../http.js';
import { getSetting, setSetting } from '../settings.js';

export function notificationRoutes(app: FastifyInstance, db: Db) {
  app.get(
    '/api/notifications/settings',
    { preHandler: requireUser },
    async (): Promise<NotificationSettings> => getSetting(db, 'notifications') ?? defaultNotificationSettings,
  );
  app.put('/api/notifications/settings', { preHandler: requireEditor }, async (req): Promise<NotificationSettings> => {
    const value = parseBody(notificationSettingsSchema, req.body);
    setSetting(db, 'notifications', value);
    return value;
  });
}
