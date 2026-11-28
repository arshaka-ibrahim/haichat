import {
  type LlmConnection,
  type LlmSettings,
  type LlmTestResult,
  llmConnectionInputSchema,
  llmProbeRequestSchema,
  llmRoleSchema,
} from '@haichat/shared';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/client.js';
import { HttpError, parseBody, requireOwner } from '../http.js';
import {
  deleteLlmConnection,
  getLlmSettings,
  type LlmClientFactory,
  resolveApiKey,
  saveLlmConnection,
} from '../llm/connections.js';
import { testLlmConnection } from '../llm/test-connection.js';
import { describeLlmError } from '../llm/types.js';
import type { SecretBox } from '../secrets.js';

function parseRole(params: unknown) {
  const r = llmRoleSchema.safeParse((params as { role?: string }).role);
  if (!r.success) throw new HttpError(404, 'Tidak ditemukan');
  return r.data;
}

// Koneksi AI menyangkut API key & tagihan penyedia, jadi hanya pemilik. Server memanggil URL yang diisi pemilik,
// termasuk alamat lokal (Ollama), karena itu memang kebutuhannya.
export function llmRoutes(app: FastifyInstance, db: Db, box: SecretBox, factory: LlmClientFactory) {
  const owner = { preHandler: requireOwner };
  // Uji koneksi memanggil penyedia berbayar: dibatasi supaya tidak bisa dipakai membanjiri.
  const probe = { ...owner, config: { rateLimit: { max: 20, timeWindow: '1 minute' } } };

  app.get('/api/llm', owner, async (): Promise<LlmSettings> => getLlmSettings(db, box));

  app.put('/api/llm/:role', owner, async (req): Promise<LlmConnection> => {
    return saveLlmConnection(db, box, parseRole(req.params), parseBody(llmConnectionInputSchema, req.body));
  });

  app.delete('/api/llm/:role', owner, async (req) => {
    deleteLlmConnection(db, parseRole(req.params));
    return { ok: true };
  });

  app.post('/api/llm/test', probe, async (req): Promise<LlmTestResult> => {
    const body = parseBody(llmProbeRequestSchema, req.body);
    if (!body.model) throw new HttpError(400, 'Model wajib diisi');
    const apiKey = resolveApiKey(db, box, body.role, body);
    return testLlmConnection(factory({ baseUrl: body.baseUrl, apiKey, model: body.model, timeoutMs: 30_000 }));
  });

  app.post('/api/llm/models', probe, async (req) => {
    const body = parseBody(llmProbeRequestSchema, req.body);
    const apiKey = resolveApiKey(db, box, body.role, body);
    try {
      const models = await factory({
        baseUrl: body.baseUrl,
        apiKey,
        model: body.model,
        timeoutMs: 15_000,
      }).listModels();
      return { models };
    } catch (err) {
      throw new HttpError(
        502,
        `Daftar model tidak bisa diambil. ${describeLlmError(err)} Anda tetap bisa mengetik nama model.`,
      );
    }
  });
}
