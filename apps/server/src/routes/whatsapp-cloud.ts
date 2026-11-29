import { randomBytes } from 'node:crypto';
import {
  type CloudConfigView,
  cloudConfigInputSchema,
  type WhatsappProvider,
  type WhatsappSettings,
  whatsappProviderSchema,
} from '@haichat/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { CloudChannel, CloudConfig } from '../channel/cloud.js';
import { validSignature } from '../channel/cloud-map.js';
import type { SwitchableChannel } from '../channel/switchable.js';
import type { ChannelController } from '../channel/types.js';
import type { Db } from '../db/client.js';
import { settings } from '../db/schema.js';
import { HttpError, parseBody, requireOwner } from '../http.js';
import type { SecretBox } from '../secrets.js';
import { getSetting, setSetting } from '../settings.js';
import { whatsappStatus } from './whatsapp.js';

/** Pengaturan Cloud API di DB. Token & App Secret dienkripsi (ADR 0005). */
export interface StoredCloudConfig {
  phoneNumberId: string;
  apiVersion: string;
  accessTokenSealed: string | null;
  appSecretSealed: string | null;
  verifyToken: string;
}

export const providerOf = (db: Db): WhatsappProvider => getSetting(db, 'whatsapp.provider') ?? 'baileys';

/** Konfigurasi siap pakai untuk adapter; null bila belum lengkap atau kunci enkripsi berubah. */
export function readCloudConfig(db: Db, box: SecretBox): CloudConfig | null {
  const s = getSetting(db, 'whatsapp.cloud');
  if (!s?.accessTokenSealed) return null;
  try {
    return { phoneNumberId: s.phoneNumberId, apiVersion: s.apiVersion, accessToken: box.decrypt(s.accessTokenSealed) };
  } catch {
    return null;
  }
}

function appSecretOf(db: Db, box: SecretBox): string | null {
  const sealed = getSetting(db, 'whatsapp.cloud')?.appSecretSealed;
  if (!sealed) return null;
  try {
    return box.decrypt(sealed);
  } catch {
    return null;
  }
}

function view(db: Db): CloudConfigView | null {
  const s = getSetting(db, 'whatsapp.cloud');
  if (!s) return null;
  return {
    phoneNumberId: s.phoneNumberId,
    apiVersion: s.apiVersion,
    hasAccessToken: !!s.accessTokenSealed,
    hasAppSecret: !!s.appSecretSealed,
    verifyToken: s.verifyToken,
  };
}

export function whatsappCloudRoutes(
  app: FastifyInstance,
  deps: {
    db: Db;
    box: SecretBox;
    channel: SwitchableChannel;
    cloud: CloudChannel;
    baileys: ChannelController;
  },
) {
  const { db, box, channel, cloud, baileys } = deps;
  const owner = { preHandler: requireOwner };
  const current = (): WhatsappSettings => ({ provider: providerOf(db), cloud: view(db) });

  // Webhook dari Meta: tanpa login, jadi keasliannya diperiksa lewat tanda tangan App Secret pada isi mentah.
  app.register(async (scope) => {
    scope.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));

    scope.get('/api/whatsapp/cloud/webhook', async (req, reply) => {
      const q = req.query as Record<string, string | undefined>;
      const expected = getSetting(db, 'whatsapp.cloud')?.verifyToken;
      if (q['hub.mode'] === 'subscribe' && expected && q['hub.verify_token'] === expected) {
        return reply.type('text/plain').send(q['hub.challenge'] ?? '');
      }
      throw new HttpError(403, 'Verify token tidak cocok');
    });

    scope.post('/api/whatsapp/cloud/webhook', { bodyLimit: 2 * 1024 * 1024 }, async (req) => {
      const secret = appSecretOf(db, box);
      const raw = req.body as Buffer;
      const signature = req.headers['x-hub-signature-256'];
      if (!secret || !validSignature(raw, typeof signature === 'string' ? signature : undefined, secret)) {
        throw new HttpError(401, 'Tanda tangan webhook tidak valid');
      }
      // Pesan yang datang saat penyedia lain dipilih tidak diproses, tapi tetap dijawab 200 supaya Meta tidak mengulang.
      if (providerOf(db) !== 'cloud') return { ok: true, received: 0 };
      let body: unknown;
      try {
        body = JSON.parse(raw.toString('utf8'));
      } catch {
        throw new HttpError(400, 'Isi webhook bukan JSON');
      }
      return { ok: true, received: await cloud.receive(body) };
    });
  });

  app.get('/api/whatsapp/settings', owner, async (): Promise<WhatsappSettings> => current());

  app.put('/api/whatsapp/cloud', owner, async (req): Promise<WhatsappSettings> => {
    const input = parseBody(cloudConfigInputSchema, req.body);
    const prev = getSetting(db, 'whatsapp.cloud');
    const accessTokenSealed = input.accessToken ? box.encrypt(input.accessToken) : (prev?.accessTokenSealed ?? null);
    const appSecretSealed = input.appSecret ? box.encrypt(input.appSecret) : (prev?.appSecretSealed ?? null);
    if (!accessTokenSealed) throw new HttpError(400, 'Access token wajib diisi');
    if (!appSecretSealed) throw new HttpError(400, 'App Secret wajib diisi, dipakai untuk memeriksa keaslian webhook');
    setSetting(db, 'whatsapp.cloud', {
      phoneNumberId: input.phoneNumberId,
      apiVersion: input.apiVersion,
      accessTokenSealed,
      appSecretSealed,
      verifyToken: prev?.verifyToken ?? randomBytes(18).toString('base64url'),
    });
    return current();
  });

  app.delete('/api/whatsapp/cloud', owner, async (): Promise<WhatsappSettings> => {
    if (providerOf(db) === 'cloud') {
      await channel.use(baileys);
      setSetting(db, 'whatsapp.provider', 'baileys');
    }
    await cloud.stop();
    db.db.delete(settings).where(eqKey('whatsapp.cloud')).run();
    return current();
  });

  app.put('/api/whatsapp/provider', owner, async (req) => {
    const { provider } = parseBody(z.object({ provider: whatsappProviderSchema }), req.body);
    if (provider === 'cloud' && !readCloudConfig(db, box)) {
      throw new HttpError(409, 'Isi pengaturan WhatsApp Cloud API terlebih dahulu');
    }
    await channel.use(provider === 'cloud' ? cloud : baileys);
    setSetting(db, 'whatsapp.provider', provider);
    return whatsappStatus(channel, provider);
  });
}

const eqKey = (key: string) => eq(settings.key, key);
