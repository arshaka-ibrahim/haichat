import { randomBytes } from 'node:crypto';
import { simulatorInboundSchema } from '@haichat/shared';
import type { FastifyInstance } from 'fastify';
import type { ConversationProcessor } from '../conversations/processor.js';
import { HttpError, parseBody, requireEditor, requireUser } from '../http.js';

function dataUrlMedia(url: string) {
  const [head, data] = url.split(',', 2) as [string, string];
  const mimeType = head.slice(5, head.indexOf(';'));
  return { mimeType, download: async () => new Uint8Array(Buffer.from(data, 'base64')) };
}

/** Panel simulasi pelanggan (hanya aktif bila server dijalankan dengan SIMULATOR=1). */
export function simulatorRoutes(app: FastifyInstance, enabled: boolean, processor: ConversationProcessor) {
  app.get('/api/simulator', { preHandler: requireUser }, async () => ({ enabled }));

  // Gambar dikirim sebagai data URL: batas body dinaikkan dari bawaan 1 MB.
  app.post('/api/simulator/inbound', { preHandler: requireEditor, bodyLimit: 8 * 1024 * 1024 }, async (req) => {
    if (!enabled) throw new HttpError(404, 'Mode simulasi tidak aktif');
    const body = parseBody(simulatorInboundSchema, req.body);
    await processor.handleInbound({
      messageId: `SIM${randomBytes(8).toString('hex').toUpperCase()}`,
      chatId: body.chatId,
      pushName: body.name,
      type: body.image ? 'image' : 'text',
      text: body.text,
      media: body.image ? dataUrlMedia(body.image) : undefined,
      fromMe: false,
      ts: new Date(),
    });
    return { ok: true };
  });
}
