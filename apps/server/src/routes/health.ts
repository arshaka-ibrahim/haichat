import type { HealthResponse } from '@haichat/shared';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/client.js';
import { appVersion } from '../version.js';

export function healthRoutes(app: FastifyInstance, { sqlite }: Db) {
  app.get('/api/health', async (): Promise<HealthResponse> => {
    let db: HealthResponse['db'] = 'ok';
    try {
      sqlite.prepare('select 1').get();
    } catch {
      db = 'error';
    }
    return { status: 'ok', version: appVersion, db, uptimeSeconds: Math.floor(process.uptime()) };
  });
}
