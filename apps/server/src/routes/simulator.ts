import { randomBytes } from 'node:crypto';
import { simulatorInboundSchema } from '@haichat/shared';
import type { FastifyInstance } from 'fastify';
import type { ConversationProcessor } from '../conversations/processor.js';
import { HttpError, parseBody, requireEditor, requireUser } from '../http.js';

/** Panel simulasi pelanggan (hanya aktif bila server dijalankan dengan SIMULATOR=1). */
export function simulatorRoutes(app: FastifyInstance, enabled: boolean, processor: ConversationProcessor) {
  app.get('/api/simulator', { preHandler: requireUser }, async () => ({ enabled }));

  app.post('/api/simulator/inbound', { preHandler: requireEditor }, async (req) => {
    if (!enabled) throw new HttpError(404, 'Mode simulasi tidak aktif');
    const body = parseBody(simulatorInboundSchema, req.body);
    await processor.handleInbound({
      messageId: `SIM${randomBytes(8).toString('hex').toUpperCase()}`,
      chatId: body.chatId,
      pushName: body.name,
      type: 'text',
      text: body.text,
      fromMe: false,
      ts: new Date(),
    });
    return { ok: true };
  });
}
