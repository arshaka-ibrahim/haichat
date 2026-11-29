import type { RealtimeEvent } from '@haichat/shared';
import type { FastifyInstance } from 'fastify';
import { conversationSummary, toInboxMessage } from '../conversations/inbox-queries.js';
import type { Db } from '../db/client.js';
import type { AppEvents, EventBus } from '../realtime/events.js';

/**
 * WebSocket inbox: meneruskan event pesan, perubahan percakapan, dan aktivitas AI ke semua staf yang login.
 * Hanya mengirim; aksi staf tetap lewat REST supaya validasi & izinnya di satu tempat.
 */
export function realtimeRoutes(app: FastifyInstance, db: Db, events: EventBus) {
  app.get('/api/ws', { websocket: true }, (socket, req) => {
    if (!req.user) {
      socket.close(4401, 'Silakan masuk terlebih dahulu');
      return;
    }
    const send = (e: RealtimeEvent) => {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(e));
    };

    const onMessage = (...[m]: AppEvents['message']) => send({ type: 'message', message: toInboxMessage(m) });
    const onConversation = (...[c]: AppEvents['conversation']) => {
      const summary = conversationSummary(db, c.id);
      if (summary) send({ type: 'conversation', conversation: summary });
    };
    const onActivity = (...[a]: AppEvents['activity']) =>
      send({ type: 'activity', conversationId: a.conversationId, activity: a.activity });
    const onAlert = (...[a]: AppEvents['alert']) => {
      const summary = conversationSummary(db, a.conversationId);
      if (summary) send({ type: 'alert', kind: a.kind, conversation: summary });
    };

    events.on('message', onMessage);
    events.on('conversation', onConversation);
    events.on('activity', onActivity);
    events.on('alert', onAlert);

    // Ping berkala supaya proxy (Caddy, panel hosting) tidak memutus koneksi yang diam.
    const ping = setInterval(() => socket.ping(), 30_000);
    socket.on('close', () => {
      clearInterval(ping);
      events.off('message', onMessage);
      events.off('conversation', onConversation);
      events.off('activity', onActivity);
      events.off('alert', onAlert);
    });
  });
}
