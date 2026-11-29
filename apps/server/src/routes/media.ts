import type { FastifyInstance } from 'fastify';
import { HttpError, requireUser } from '../http.js';
import type { MediaStore } from '../media/store.js';

/** Gambar chat hanya untuk staf yang login; tidak di-cache bersama (proxy) karena berisi data pelanggan. */
export function mediaRoutes(app: FastifyInstance, store: MediaStore) {
  app.get('/api/media/:name', { preHandler: requireUser }, async (req, reply) => {
    const file = store.read((req.params as { name: string }).name);
    if (!file) throw new HttpError(404, 'Gambar tidak ditemukan');
    return reply
      .header('content-type', file.mimeType)
      .header('cache-control', 'private, max-age=86400')
      .header('x-content-type-options', 'nosniff')
      .send(file.bytes);
  });
}
