import { existsSync } from 'node:fs';
import { join } from 'node:path';
import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import type { AppConfig } from './config.js';
import { openDb } from './db/client.js';
import { healthRoutes } from './routes/health.js';

export async function buildApp(config: Pick<AppConfig, 'dataDir' | 'webDir'>, opts: { logger?: boolean } = {}) {
  const app = Fastify({ logger: opts.logger ?? false });
  const db = openDb(config.dataDir);
  app.addHook('onClose', async () => {
    db.sqlite.close();
  });

  healthRoutes(app, db);

  const webDir = config.webDir;
  if (webDir && existsSync(join(webDir, 'index.html'))) {
    await app.register(fastifyStatic, { root: webDir, wildcard: false });
    // Rute SPA: GET di luar /api dijawab index.html, routing diurus React.
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/')) {
        return reply.sendFile('index.html');
      }
      return reply.code(404).send({ error: 'Tidak ditemukan' });
    });
  }

  return app;
}
