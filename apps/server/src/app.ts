import { existsSync } from 'node:fs';
import { join, sep } from 'node:path';
import fastifyCookie from '@fastify/cookie';
import fastifyRateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import { deleteExpiredSessions } from './auth/sessions.js';
import { generateSetupCode } from './auth/setup-code.js';
import type { AppConfig } from './config.js';
import { openDb } from './db/client.js';
import { HttpError } from './http.js';
import { defaultLlmClientFactory, type LlmClientFactory } from './llm/connections.js';
import { authRoutes } from './routes/auth.js';
import { healthRoutes } from './routes/health.js';
import { llmRoutes } from './routes/llm.js';
import { personaRoutes } from './routes/persona.js';
import { productRoutes } from './routes/products.js';
import { hasOwner, setupRoutes } from './routes/setup.js';
import { createSecretBox, loadSecretKey } from './secrets.js';

export interface BuildOptions {
  logger?: boolean;
  /** Untuk tes: kode setup tetap, bukan acak. */
  setupCode?: string;
  /** Dipanggil saat kode setup dibuat (bawaan: dicetak ke konsol). */
  onSetupCode?: (code: string) => void;
  /** Untuk tes: klien LLM tiruan. */
  llmClientFactory?: LlmClientFactory;
}

export async function buildApp(
  config: Pick<AppConfig, 'dataDir' | 'webDir'> & Partial<Pick<AppConfig, 'trustProxy'>>,
  opts: BuildOptions = {},
) {
  const app = Fastify({ logger: opts.logger ?? false, trustProxy: config.trustProxy ?? false });
  const db = openDb(config.dataDir);
  const secretBox = createSecretBox(loadSecretKey(config.dataDir));

  deleteExpiredSessions(db);
  const cleanup = setInterval(() => deleteExpiredSessions(db), 6 * 3_600_000);
  cleanup.unref();
  app.addHook('onClose', async () => {
    clearInterval(cleanup);
    db.sqlite.close();
  });

  let setupCode: string | null = null;
  if (!hasOwner(db)) {
    setupCode = opts.setupCode ?? generateSetupCode();
    (opts.onSetupCode ?? printSetupCode)(setupCode);
  }

  app.decorateRequest('user', null);
  await app.register(fastifyCookie);
  await app.register(fastifyRateLimit, { global: false });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) return reply.code(err.statusCode).send({ error: err.message });
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status === 429)
      return reply.code(429).send({ error: 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.' });
    if (status < 500) return reply.code(status).send({ error: 'Permintaan tidak valid' });
    req.log.error(err);
    return reply.code(500).send({ error: 'Terjadi kesalahan di server' });
  });

  healthRoutes(app, db);
  authRoutes(app, db);
  productRoutes(app, db);
  const llmFactory = opts.llmClientFactory ?? defaultLlmClientFactory;
  llmRoutes(app, db, secretBox, llmFactory);
  personaRoutes(app, db, secretBox, llmFactory);
  setupRoutes(
    app,
    db,
    () => setupCode,
    () => {
      setupCode = null;
    },
  );

  const webDir = config.webDir;
  if (webDir && existsSync(join(webDir, 'index.html'))) {
    await app.register(fastifyStatic, {
      root: webDir,
      setHeaders: (res, path) => {
        // Nama file di /assets mengandung hash isi, jadi aman disimpan lama. index.html & sw.js selalu dicek ulang.
        res.header(
          'cache-control',
          path.includes(`${sep}assets${sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache',
        );
      },
    });
    // Rute SPA: halaman (path tanpa ekstensi) dijawab index.html, routing diurus React. File yang tidak ada
    // (mis. aset versi lama setelah update) dijawab 404, bukan HTML, supaya browser tidak menampilkan layar kosong.
    app.setNotFoundHandler((req, reply) => {
      const path = req.url.split('?')[0] ?? '';
      const isPage = !path.startsWith('/api/') && !/\.[a-z0-9]+$/i.test(path);
      if (req.method === 'GET' && isPage) {
        return reply.header('cache-control', 'no-cache').sendFile('index.html');
      }
      return reply.code(404).send({ error: 'Tidak ditemukan' });
    });
  }

  return app;
}

function printSetupCode(code: string) {
  console.log(
    [
      '',
      '==================================================',
      `  Kode setup HaiChat: ${code}`,
      '  Masukkan kode ini di halaman pengaturan awal.',
      '  Kode baru dibuat setiap server dinyalakan ulang.',
      '==================================================',
      '',
    ].join('\n'),
  );
}
