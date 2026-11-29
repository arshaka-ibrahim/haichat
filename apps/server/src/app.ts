import { existsSync } from 'node:fs';
import { join, sep } from 'node:path';
import fastifyCookie from '@fastify/cookie';
import fastifyRateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import fastifyWebsocket from '@fastify/websocket';
import Fastify from 'fastify';
import { deleteExpiredSessions } from './auth/sessions.js';
import { generateSetupCode } from './auth/setup-code.js';
import { BaileysChannel } from './channel/baileys.js';
import { CloudChannel } from './channel/cloud.js';
import { SimulatorChannel } from './channel/simulator.js';
import { SwitchableChannel } from './channel/switchable.js';
import type { ChannelController, ChannelStatus, InboundMessage } from './channel/types.js';
import { UnavailableChannel } from './channel/unavailable.js';
import type { AppConfig } from './config.js';
import { ConversationProcessor } from './conversations/processor.js';
import { openDb } from './db/client.js';
import { answerWithEngine, outsideHoursResult } from './engine/answer.js';
import { HttpError } from './http.js';
import { defaultLlmClientFactory, type LlmClientFactory } from './llm/connections.js';
import { MediaStore } from './media/store.js';
import { EventBus } from './realtime/events.js';
import { analyticsRoutes } from './routes/analytics.js';
import { authRoutes } from './routes/auth.js';
import { backupRoutes } from './routes/backup.js';
import { contactRoutes } from './routes/contacts.js';
import { healthRoutes } from './routes/health.js';
import { inboxRoutes } from './routes/inbox.js';
import { llmRoutes } from './routes/llm.js';
import { mediaRoutes } from './routes/media.js';
import { notificationRoutes } from './routes/notifications.js';
import { orderRoutes } from './routes/orders.js';
import { personaRoutes } from './routes/persona.js';
import { productRoutes } from './routes/products.js';
import { realtimeRoutes } from './routes/realtime.js';
import { hasOwner, setupRoutes } from './routes/setup.js';
import { simulatorRoutes } from './routes/simulator.js';
import { storeRoutes } from './routes/store.js';
import { whatsappRoutes } from './routes/whatsapp.js';
import { providerOf, readCloudConfig, whatsappCloudRoutes } from './routes/whatsapp-cloud.js';
import { createSecretBox, loadSecretKey } from './secrets.js';
import { getSetting } from './settings.js';

export interface BuildOptions {
  logger?: boolean;
  /** Untuk tes: kode setup tetap, bukan acak. */
  setupCode?: string;
  /** Dipanggil saat kode setup dibuat (bawaan: dicetak ke konsol). */
  onSetupCode?: (code: string) => void;
  /** Untuk tes: klien LLM tiruan. */
  llmClientFactory?: LlmClientFactory;
  /** Untuk tes: kanal tiruan pengganti WhatsApp. */
  /** Untuk tes: fetch tiruan untuk WhatsApp Cloud API. */
  cloudFetch?: typeof fetch;
  channelFactory?: (handlers: {
    onMessage: (m: InboundMessage) => Promise<void>;
    onStatus: (s: ChannelStatus) => void;
  }) => ChannelController;
  /** Jeda gabung pesan beruntun (bawaan 4 detik). */
  debounceMs?: number;
  /** Untuk tes: jeda baca & mengetik instan. */
  sleep?: (ms: number) => Promise<void>;
  /** Mulai ulang setelah pemulihan backup. Bawaan: berhenti dengan rapi (SIGTERM), lalu Docker menyalakan lagi. */
  restart?: () => void;
  /** Seberapa sering chat yang menunggu staf diperiksa untuk pengingat (bawaan 30 detik). */
  reminderIntervalMs?: number;
}

export async function buildApp(
  config: Pick<AppConfig, 'dataDir' | 'webDir'> & Partial<Pick<AppConfig, 'trustProxy' | 'simulator'>>,
  opts: BuildOptions = {},
) {
  const app = Fastify({ logger: opts.logger ?? false, trustProxy: config.trustProxy ?? false });
  const db = openDb(config.dataDir, (msg) => app.log.info(msg));
  const secretBox = createSecretBox(loadSecretKey(config.dataDir));
  const llmFactory = opts.llmClientFactory ?? defaultLlmClientFactory;
  const events = new EventBus();
  const media = new MediaStore(config.dataDir);

  // Kanal & pemroses saling membutuhkan: pesan masuk diteruskan ke pemroses lewat closure.
  let processor: ConversationProcessor | null = null;
  const handlers = {
    onMessage: async (m: InboundMessage) => {
      await processor?.handleInbound(m);
    },
    onStatus: (_s: ChannelStatus) => {},
  };
  const baseChannel: ChannelController =
    opts.channelFactory?.(handlers) ??
    (config.simulator
      ? new SimulatorChannel()
      : config.dataDir === ':memory:'
        ? new UnavailableChannel()
        : new BaileysChannel({ authDir: join(config.dataDir, 'wa'), ...handlers }));
  const cloud = new CloudChannel({
    config: () => readCloudConfig(db, secretBox),
    onMessage: handlers.onMessage,
    fetch: opts.cloudFetch,
  });
  // Mode simulasi selalu memakai kanal simulasi; selain itu penyedia mengikuti pengaturan pemilik.
  const channel = new SwitchableChannel(!config.simulator && providerOf(db) === 'cloud' ? cloud : baseChannel);
  processor = new ConversationProcessor({
    db,
    adapter: channel,
    events,
    media,
    debounceMs: opts.debounceMs,
    sleep: opts.sleep,
    generate: async ({ conversationId, history }) =>
      outsideHoursResult(db) ??
      (
        await answerWithEngine(
          {
            db,
            box: secretBox,
            factory: llmFactory,
            onOrderCreated: (id) => events.emit('alert', { kind: 'order', conversationId: id }),
          },
          { history, conversationId },
        )
      ).result,
  });

  deleteExpiredSessions(db);
  const cleanup = setInterval(() => deleteExpiredSessions(db), 6 * 3_600_000);
  cleanup.unref();
  const reminders = setInterval(() => {
    processor?.remindWaiting().catch((err) => app.log.warn({ err: (err as Error).message }, 'Pengingat gagal'));
  }, opts.reminderIntervalMs ?? 30_000);
  reminders.unref();
  app.addHook('onClose', async () => {
    clearInterval(cleanup);
    clearInterval(reminders);
    // Pemroses & WhatsApp berhenti dulu, baru database ditutup.
    await processor?.stop();
    await channel.stop().catch(() => {});
    db.sqlite.close();
  });
  app.addHook('onReady', async () => {
    processor?.start();
    // Sudah pernah ditautkan: sambungkan lagi otomatis setelah server mulai ulang.
    if (channel.hasSession() && getSetting(db, 'setup.completedAt')) {
      channel.start().catch((err) => app.log.warn({ err: (err as Error).message }, 'WhatsApp gagal tersambung'));
    }
  });

  let setupCode: string | null = null;
  if (!hasOwner(db)) {
    setupCode = opts.setupCode ?? generateSetupCode();
    (opts.onSetupCode ?? printSetupCode)(setupCode);
  }

  app.decorateRequest('user', null);
  await app.register(fastifyCookie);
  await app.register(fastifyRateLimit, { global: false });
  await app.register(fastifyWebsocket);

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
  productRoutes(app, db, media);
  storeRoutes(app, db);
  llmRoutes(app, db, secretBox, llmFactory);
  personaRoutes(app, db, secretBox, llmFactory);
  whatsappRoutes(app, db, channel);
  whatsappCloudRoutes(app, { db, box: secretBox, channel, cloud, baileys: baseChannel });
  inboxRoutes(app, db, processor);
  contactRoutes(app, db, events);
  notificationRoutes(app, db);
  orderRoutes(app, db);
  analyticsRoutes(app, db);
  mediaRoutes(app, media);
  backupRoutes(app, db, config.dataDir, opts.restart ?? (() => process.kill(process.pid, 'SIGTERM')));
  realtimeRoutes(app, db, events);
  simulatorRoutes(app, !!config.simulator, processor);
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
