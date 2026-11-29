import type { WhatsappProvider, WhatsappStatus } from '@haichat/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import QRCode from 'qrcode';
import type { ChannelController } from '../channel/types.js';
import type { Db } from '../db/client.js';
import { llmConnections } from '../db/schema.js';
import { HttpError, requireOwner } from '../http.js';
import { getSetting } from '../settings.js';

export async function whatsappStatus(channel: ChannelController, provider: WhatsappProvider): Promise<WhatsappStatus> {
  const s = channel.status();
  return {
    state: s.state,
    qrDataUrl: s.state === 'qr' && s.qr ? await QRCode.toDataURL(s.qr, { margin: 1, width: 280 }) : null,
    phone: s.phone ?? null,
    lastInboundAt: channel.lastInboundAt()?.toISOString() ?? null,
    hasSession: channel.hasSession(),
    provider,
  };
}

export function whatsappRoutes(app: FastifyInstance, db: Db, channel: ChannelController) {
  const owner = { preHandler: requireOwner };

  const status = () => whatsappStatus(channel, getSetting(db, 'whatsapp.provider') ?? 'baileys');

  app.get('/api/whatsapp', owner, async (): Promise<WhatsappStatus> => status());

  app.post('/api/whatsapp/connect', owner, async (): Promise<WhatsappStatus> => {
    // Pernyataan risiko hanya untuk Baileys (tidak resmi); Cloud API resmi tidak membutuhkannya.
    const baileys = (getSetting(db, 'whatsapp.provider') ?? 'baileys') === 'baileys';
    if (baileys && !getSetting(db, 'whatsapp.riskAcknowledgedAt')) {
      throw new HttpError(409, 'Setujui pernyataan risiko WhatsApp di pengaturan awal terlebih dahulu');
    }
    // Tanpa model AI, setiap pelanggan hanya akan menerima pesan "diteruskan ke admin".
    const primary = db.db.select().from(llmConnections).where(eq(llmConnections.role, 'primary')).get();
    if (!primary) throw new HttpError(409, 'Hubungkan Model AI terlebih dahulu, supaya pesan pelanggan bisa dijawab');
    try {
      await channel.start();
    } catch (err) {
      throw new HttpError(503, `WhatsApp tidak bisa dinyalakan: ${(err as Error).message}`);
    }
    return status();
  });

  app.post('/api/whatsapp/logout', owner, async (): Promise<WhatsappStatus> => {
    await channel.logout();
    return status();
  });
}
